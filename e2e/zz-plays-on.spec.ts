import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { holdSeeks } from './holdSeeks'
/** #1605: a clip that lands late in a transition is played on to its place at 4x, and then at 1x. Its next picture, blue, is from 4 s, and is never due. */
for (const from of [1.2, 1.5, 1.8]) test(`plays on ${from}`, async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const video = (await readFile(join('e2e', 'fixtures', 'zz-stands.webm'))).toString('base64')
  await holdSeeks(page, 1200)
  const { base64, rates } = await page.evaluate(async ({ video, from }) => {
    const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
    const rates: string[] = []
    const rate = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!
    Object.defineProperty(HTMLVideoElement.prototype, 'playbackRate', { ...rate, set(this: HTMLVideoElement, to: number) { if (to !== this.playbackRate) rates.push(`${to}@${this.currentTime.toFixed(2)}`); rate.set!.call(this, to) } })
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
    const entry = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 'c', name: 'clip', url, kind: 'video', duration: 6, inPoint, outPoint })
    const entries = [entry('a', 0.1, 0.95), entry('b', from, 3.9)]
    const result = (await exportTimeline({ entries,
      transitions: [{ id: 't', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.8 }],
      remaps: [{ id: 'r', entryId: 'b', kind: 'speed', start: 3.8 - from, end: 3.9 - from, factor: 2 }],
    } as unknown as Parameters<typeof exportTimeline>[0])) as unknown as Blob | { blob: Blob }
    const blob = result instanceof Blob ? result : result.blob
    let binary = ''
    for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte)
    return { base64: btoa(binary), rates }
  }, { video, from })
  const scan = await scanExportedFrames(page, Buffer.from(base64, 'base64'), { whole: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 } }, 1 / 60)
  const blue = scan.frames.filter(({ bands: { whole: { b } } }) => b > 40)
  console.log(`MEASURED ${browserName} plays on ${from}: file ${blue.length} [${blue.map(({ time }) => time.toFixed(2)).join(' ')}] rates ${rates.join(' ')} lasts ${scan.duration.toFixed(2)}`)
})
