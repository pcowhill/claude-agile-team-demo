import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'
import { tonesWav } from './previewSound'

// Not to be merged (#1562): how far the music strays from the picture, both ways in turn in one page.
const N = Number(process.env.N ?? 6)
for (const [kind, n] of [['cuts', 20], ['joins', 10]] as [string, number][]) for (const ms of [50, 100, 200]) for (const w of ['main', 'fix']) test(`${kind} held ${ms} ${w}`, async ({ page, browserName }) => {
  test.setTimeout(900_000)
  await page.goto('./')
  await holdSeeks(page, ms)
  const files = await Promise.all(['trim-colours.webm', 'joins.webm'].map(async (f) => (await readFile(join('e2e', 'fixtures', f))).toString('base64')))
  const rows = await page.evaluate(async ({ files, wav, kind, n, N, w }) => {
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const { totalDuration } = (await import(new URL('src/lib/timeline.ts', document.baseURI).href)) as any
    const url = (b: string, type: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type }))
    const [colours, joins] = files.map((f) => url(f, 'video/webm')); const music = url(wav, 'audio/wav')
    const loud = kind === 'cuts loud'
    const e = (k: number, a: number, b: number) => ({ id: `e${k}`, clipId: 'c', name: 'c', url: loud ? joins : colours, kind: 'video', duration: 5, inPoint: a, outPoint: b, ...(loud ? {} : { muted: true }) })
    const cuts = (m: number, len: number) => Array.from({ length: m }, (_, k) => e(k, k % 2 ? 0.5 : 3, (k % 2 ? 0.5 : 3) + len))
    const state: any = { entries: cuts(n + 1, 0.7), audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: music, duration: 40, offset: 0, inPoint: 0, outPoint: 40 }] }
    if (kind === 'pauses') { state.entries = [e(0, 0.2, 4.6)]; state.remaps = Array.from({ length: n }, (_, k) => ({ id: `p${k}`, entryId: 'e0', kind: 'pause', at: 0.2 * (k + 1), hold: 0.3 })) }
    if (kind === 'joins') { state.entries = cuts(n + 1, 1.4); state.transitions = Array.from({ length: n }, (_, k) => ({ id: `t${k}`, beforeId: `e${k}`, afterId: `e${k + 1}`, type: 'crossfade', duration: 0.4 })) }
    if (kind === 'twins') state.remaps = [{ id: 's', entryId: `e${n}`, kind: 'speed', start: 0.3, end: 0.6, factor: 2 }]
    if (kind === 'over') { delete state.audioTracks; state.videoOverlays = [{ id: 'o', clipId: 'o', name: 'o', url: joins, duration: 10.5, offset: 0, inPoint: 0, outPoint: 10.4, x: 0.5, y: 0.5, width: 0.3, corner: 'top-right', size: 0.3 }] }
    const total = totalDuration(state)
    let jumps: number[] = [], times: number[] = []
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    let overlay: any
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () { if (kind === 'over' && this.src === joins) overlay = this; return play.call(this) }
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) { if ((kind === 'over' ? this === overlay : this.src === music) && !this.paused) jumps.push(Math.round((v - d.get!.call(this)) * 1000)); d.set!.call(this, v) } })
    const { start, stop } = MediaRecorder.prototype
    MediaRecorder.prototype.start = function (...a: any) { times = [performance.now()]; return start.apply(this, a) }
    MediaRecorder.prototype.stop = function () { times.push(performance.now()); return stop.call(this) }
    const rows: string[] = []
    for (let k = 0; k < N; k++) {
      const way = w
      const ahead: number[] = []
      Object.assign(window, { __way: way, __ahead: ahead })
      jumps = []
      await exportTimeline(state)
      const last = ahead.slice(-10).reduce((a, b) => a + b, 0) / 10
      rows.push(`${way} late ${Math.round(times[1] - times[0] - total * 1000)} sought ${jumps.length}(${jumps.join(',')}) ahead ${Math.round(Math.min(...ahead) * 1000)}..${Math.round(Math.max(...ahead) * 1000)} end ${Math.round(last * 1000)}`)
    }
    return rows
  }, { files, wav: tonesWav([440], 0.2, 40).toString('base64'), kind, n, N: 1, w })
  for (const row of rows) console.log(`@@ ${browserName} ${kind} held ${ms}: ${row}`)
})
