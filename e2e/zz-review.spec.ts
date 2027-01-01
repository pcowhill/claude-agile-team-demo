import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { holdSeeks } from './holdSeeks'

/** Review of #1615. Blue, from 3 s on, is hidden, all of it. So none may ever be seen. */
type Case = { what: string; inPoint?: number; remaps: (from: number) => object[]; busy?: number; lands?: boolean }
const speed = (start: number, end: number, factor: number) => ({ id: `s${start}`, entryId: 'b', kind: 'speed', start, end, factor })
const CASES: Case[] = [
  ...[60, 150].flatMap((busy) => [
    { what: `busy ${busy}, 1x to 0.5x at 2.2`, inPoint: 1.7, busy, remaps: () => [speed(0.5, 1.4, 0.5)] },
    { what: `busy ${busy}, 1x to 0.5x at 2.6`, inPoint: 1.7, busy, remaps: () => [speed(0.9, 1.4, 0.5)] },
    { what: `busy ${busy}, 8x to 1x at 2.2`, inPoint: 1.2, busy, remaps: () => [speed(0, 1, 8)] },
  ]),
  { what: 'a Pause at 2.3, then 0.5x', inPoint: 1.7, remaps: () => [{ id: 'p', entryId: 'b', kind: 'pause', at: 0.6, hold: 0.5 }, speed(0.6, 1.4, 0.5)] },
  { what: '8x to 4x to 1x', inPoint: 1.2, remaps: () => [speed(0, 0.8, 8), speed(0.8, 1.2, 4)] },
  { what: '8x to 0.5x', inPoint: 1.2, remaps: () => [speed(0, 1, 8), speed(1, 1.9, 0.5)] },
  { what: '1x to 0.5x, 0.05 s later to 0.25x', inPoint: 1.7, remaps: () => [speed(0.5, 0.55, 0.5), speed(0.55, 1.4, 0.25)] },
  ...[1.9, 2.1, 2.3].flatMap((inPoint) => [0.5, 0.25].map((factor) => (
    { what: `lands late at ${inPoint} in a clip at ${factor}x`, inPoint, lands: true, remaps: (from: number) => [speed(0, 3.15 - from, factor)] }))),
]
for (const file of ['one-a-second-sound', 'one-a-second']) for (const { what, inPoint = 1.7, remaps, busy = 0, lands = false } of CASES) {
  test(`review ${file} ${what}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'firefox')
    test.setTimeout(120_000)
    await page.goto('./')
    const video = (await readFile(join('e2e', 'fixtures', `${file}.webm`))).toString('base64')
    if (lands) await holdSeeks(page, 1200)
    const { base64, rates } = await page.evaluate(async ({ video, inPoint, remaps, busy, lands }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const rates: string[] = []
      const rate = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!
      Object.defineProperty(HTMLVideoElement.prototype, 'playbackRate', { ...rate, set(this: HTMLVideoElement, to: number) { if (to !== this.playbackRate) rates.push(`${to}@${this.currentTime.toFixed(2)}${this.paused ? 'p' : ''}`); rate.set!.call(this, to) } })
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const entry = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint, outPoint })
      const redactions = [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start: 3, end: 5, style: 'solid', color: '#000000' }]
      const entries = [...(lands ? [entry('a', 0.1, 0.95)] : []), { ...entry('b', inPoint, 3.2), redactions }]
      const transitions = lands ? [{ id: 't', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.8 }] : []
      const timer = busy > 0 ? setInterval(() => { const since = performance.now(); while (performance.now() - since < busy); }, busy + 20) : undefined
      const result = (await exportTimeline({ entries, transitions, remaps } as unknown as Parameters<typeof exportTimeline>[0])) as unknown as Blob | { blob: Blob }
      clearInterval(timer)
      const blob = result instanceof Blob ? result : result.blob
      let binary = ''
      for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte)
      return { base64: btoa(binary), rates }
    }, { video, inPoint, remaps: remaps(inPoint), busy, lands })
    const scan = await scanExportedFrames(page, Buffer.from(base64, 'base64'), { whole: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 } }, 1 / 60)
    const blue = scan.frames.filter(({ bands: { whole: { r, g, b } } }) => b > 40 && b > r + 20 && b > g + 20)
    console.log(`MEASURED ${file} ${what}: blue ${blue.length} [${blue.map(({ time }) => time.toFixed(2)).join(' ')}] lasts ${scan.duration.toFixed(2)} rates ${rates.join(' ')}`)
  })
}
