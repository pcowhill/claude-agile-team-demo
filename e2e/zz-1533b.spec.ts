import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { tonesWav } from './previewSound'
const N = Number(process.env.N ?? 4)
for (const steady of [false, true]) for (const kind of ['cuts', 'files', 'pauses', 'joins', 'twins'] as const) test(`grow ${kind} ${steady}`, async ({ page, browserName }) => {
  test.setTimeout(400_000)
  await page.goto('./')
  const files = await Promise.all(['trim-colours.webm', 'one-a-second.webm'].map(async (n) => (await readFile(join('e2e', 'fixtures', n))).toString('base64')))
  const wav = tonesWav([440], 0.2, 30).toString('base64')
  const out = await page.evaluate(async ({ files, wav, kind, steady, N }) => {
    Object.assign(window, { __steady: steady, __nudge: steady })
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const { totalDuration } = (await import(new URL('src/lib/timeline.ts', document.baseURI).href)) as any
    const url = (b: string, type: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type }))
    const [colours, still] = files.map((f) => url(f, 'video/webm')); const music = url(wav, 'audio/wav')
    const e = (k: number, a: number, b: number, u = colours) => ({ id: `e${k}`, clipId: u, name: 'c', url: u, kind: 'video', duration: 5, inPoint: a, outPoint: b })
    const cuts = (n: number, len: number) => Array.from({ length: n }, (_, k) => e(k, k % 2 ? 0.5 : 3, (k % 2 ? 0.5 : 3) + len))
    const state: any = { entries: cuts(11, 0.7), audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: music, duration: 30, offset: 0, inPoint: 0, outPoint: 30 }] }
    if (kind === 'files') state.entries = state.entries.map((x: any, k: number) => ({ ...x, url: k % 2 ? colours : still }))
    if (kind === 'pauses') { state.entries = [e(0, 0.2, 4.6)]; state.remaps = Array.from({ length: 10 }, (_, k) => ({ id: `p${k}`, entryId: 'e0', kind: 'pause', at: 0.4 * (k + 1), hold: 0.3 })) }
    if (kind === 'joins') { state.entries = cuts(7, 1.4); state.transitions = Array.from({ length: 6 }, (_, k) => ({ id: `t${k}`, beforeId: `e${k}`, afterId: `e${k + 1}`, type: 'crossfade', duration: 0.4 })) }
    if (kind === 'twins') state.remaps = [{ id: 's', entryId: 'e10', kind: 'speed', start: 0.3, end: 0.6, factor: 2 }]
    const total = totalDuration(state)
    // How often the music is sought while it plays, and how far.
    let jumps: number[] = [], times: number[] = [], rates = 0, ahead = 0
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) { if (this instanceof HTMLAudioElement && this.src === music && !this.paused) jumps.push(Math.round((v - d.get!.call(this)) * 1000)); d.set!.call(this, v) } })
    const r = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!
    Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', { ...r, set(v) { if (this instanceof HTMLAudioElement && this.src === music) rates++; r.set!.call(this, v) } })
    const { start, stop } = MediaRecorder.prototype
    MediaRecorder.prototype.start = function (...a: any) { times = [performance.now()]; return start.apply(this, a) }
    MediaRecorder.prototype.stop = function () { times.push(performance.now()); return stop.call(this) }
    const rows: string[] = []
    for (let k = 0; k < N; k++) {
      jumps = []; rates = 0
      await exportTimeline(state)
      rows.push(`${Math.round(times[1] - times[0] - total * 1000)}(${jumps.join(',')};${rates})`)
    }
    return `total ${total.toFixed(2)}  longer by ms (music jumps; rate changes): ${rows.join('  ')}`
  }, { files, wav, kind, steady, N })
  console.log(`== ${browserName} ${kind} ${steady ? 'STEADY' : 'main'}: ${out}`)
})
