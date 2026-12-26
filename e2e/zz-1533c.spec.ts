import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { tonesWav } from './previewSound'
// Not to be merged (#1533).
async function run(page: Page, kind: string, n: number, N: number, sound = false) {
  const files = await Promise.all(['trim-colours.webm', 'one-a-second.webm', 'joins.webm'].map(async (f) => (await readFile(join('e2e', 'fixtures', f))).toString('base64')))
  const wav = tonesWav([440], 0.2, 40).toString('base64')
  return await page.evaluate(async ({ files, wav, kind, n, N, sound }) => {
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const { totalDuration } = (await import(new URL('src/lib/timeline.ts', document.baseURI).href)) as any
    const url = (b: string, type: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type }))
    const [colours, , joins] = files.map((f) => url(f, 'video/webm')); const music = url(wav, 'audio/wav')
    const e = (k: number, a: number, b: number) => ({ id: `e${k}`, clipId: 'c', name: 'c', url: colours, kind: 'video', duration: 5, inPoint: a, outPoint: b, ...(sound ? { muted: true } : {}) })
    const cuts = (m: number, len: number) => Array.from({ length: m }, (_, k) => e(k, k % 2 ? 0.5 : 3, (k % 2 ? 0.5 : 3) + len))
    const state: any = { entries: cuts(n + 1, 0.7), audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: music, duration: 40, offset: 0, inPoint: 0, outPoint: 40 }] }
    if (kind === 'pauses') { state.entries = [e(0, 0.2, 4.6)]; state.remaps = Array.from({ length: n }, (_, k) => ({ id: `p${k}`, entryId: 'e0', kind: 'pause', at: 0.2 * (k + 1), hold: 0.3 })) }
    if (kind === 'joins') { state.entries = cuts(n + 1, 1.4); state.transitions = Array.from({ length: n }, (_, k) => ({ id: `t${k}`, beforeId: `e${k}`, afterId: `e${k + 1}`, type: 'crossfade', duration: 0.4 })) }
    if (kind === 'twins') state.remaps = [{ id: 's', entryId: `e${n}`, kind: 'speed', start: 0.3, end: 0.6, factor: 2 }]
    if (kind === 'over') state.videoOverlays = [{ id: 'o', clipId: 'o', name: 'o', url: joins, duration: 10.5, offset: 0, inPoint: 0, outPoint: 10.4, x: 0.5, y: 0.5, width: 0.3, corner: 'top-right', size: 0.3 }]
    const total = totalDuration(state)
    let jumps: number[] = [], times: number[] = [], rates = 0
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    const watched = kind === 'over' ? joins : music
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) { if (this.src === watched && !this.paused) jumps.push(Math.round((v - d.get!.call(this)) * 1000)); d.set!.call(this, v) } })
    const r = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!
    Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', { ...r, set(v) { if (this.src === music) rates++; r.set!.call(this, v) } })
    const { start, stop } = MediaRecorder.prototype
    MediaRecorder.prototype.start = function (...a: any) { times = [performance.now()]; return start.apply(this, a) }
    MediaRecorder.prototype.stop = function () { times.push(performance.now()); return stop.call(this) }
    const rows: string[] = []
    for (let k = 0; k < N; k++) {
      jumps = []; rates = 0
      const blob: Blob = await exportTimeline(state)
      let row = `${Math.round(times[1] - times[0] - total * 1000)}(${jumps.join(',')};${rates})`
      if (sound) {
        const context = new OfflineAudioContext(1, 48000, 48000)
        const x = (await context.decodeAudioData(await blob.arrayBuffer())).getChannelData(0)
        // A steady tone of 440 Hz: how loud each 5 ms is, its pitch in each 50 ms, and what a sine cannot be.
        const from = x.findIndex((v) => Math.abs(v) > 0.05) + 4800, to = x.length - 9600
        const w = 2 * Math.cos((2 * Math.PI * 440) / 48000)
        const loud: number[] = [], pitch: number[] = [], odd: number[] = []
        for (let at = from; at + 240 < to; at += 240) {
          let sum = 0, most = 0
          for (let j = at; j < at + 240; j++) { sum += x[j] ** 2; most = Math.max(most, Math.abs(x[j] - w * x[j - 1] + x[j - 2])) }
          loud.push(Math.sqrt(sum / 240)); odd.push(most)
        }
        for (let at = from; at + 2400 < to; at += 2400) { let up: number[] = []; for (let j = at + 1; j < at + 2400; j++) if (x[j - 1] < 0 && x[j] >= 0) up.push(j - x[j] / (x[j] - x[j - 1])); pitch.push(((up.length - 1) * 48000) / (up[up.length - 1] - up[0])) }
        const s = [...loud].sort((a, b) => a - b), mid = s[s.length >> 1], o = [...odd].sort((a, b) => a - b)
        row += ` loud/mid min ${(s[0] / mid).toFixed(2)} under.7 ${loud.filter((v) => v < 0.7 * mid).length} over1.15 ${loud.filter((v) => v > 1.15 * mid).length}; pitch ${Math.min(...pitch).toFixed(1)}..${Math.max(...pitch).toFixed(1)}; odd mid ${(o[o.length >> 1] / mid).toFixed(4)} top5 ${o.slice(-5).map((v) => (v / mid).toFixed(3)).join(',')} |`
      }
      rows.push(row)
    }
    return rows.join('  ')
  }, { files, wav, kind, n, N, sound })
}
for (const [kind, ns] of [['cuts', [1, 5, 10, 20]], ['twins', [1, 10, 20]], ['pauses', [1, 5, 10, 20]], ['joins', [1, 5, 10]], ['over', [14]]] as const) test(kind, async ({ page, browserName }) => {
  test.setTimeout(400_000)
  await page.goto('./')
  for (const n of ns) console.log(`@@ ${browserName} ${kind} ${n}: ${await run(page, kind, n, 2)}`)
})
test('sound', async ({ page, browserName }) => {
  test.setTimeout(400_000)
  await page.goto('./')
  console.log(`@@ ${browserName} sound: ${await run(page, 'cuts', 14, 3, true)}`)
})
