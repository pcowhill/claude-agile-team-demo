import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'

/** Review of #1608: green is hidden up to 3 s, where the clip goes on to blue. From `from` on it plays at `factor`, and at `before` for the 0.2 s before. */
type Part = { from: number; factor: number; before?: number }
const GROUPS: { file: string; what: string; joins?: boolean; parts: Part[] }[] = [
  { file: 'zz-15', what: '15/s to 8x', parts: [2.88, 2.9, 2.91, 2.93, 2.94, 2.95, 2.96].map((from) => ({ from, factor: 8 })) },
  { file: 'zz-15', what: '15/s to 3x', parts: [2.9, 2.92, 2.935, 2.95].map((from) => ({ from, factor: 3 })) },
  { file: 'zz-24', what: '24/s to 8x', parts: [2.92, 2.93, 2.945, 2.96, 2.97, 2.98].map((from) => ({ from, factor: 8 })) },
  { file: 'zz-30', what: '30/s 0.25x to 1x', parts: [2.94, 2.96, 2.97, 2.98].map((from) => ({ from, factor: 1, before: 0.25 })) },
  { file: 'zz-30', what: '30/s 0.5x to 8x', parts: [2.94, 2.96, 2.97, 2.98].map((from) => ({ from, factor: 8, before: 0.5 })) },
  { file: 'zz-10', what: '10/s 0.5x to 2x', parts: [2.88, 2.91, 2.94, 2.96].map((from) => ({ from, factor: 2, before: 0.5 })) },
  { file: 'zz-10', what: '10/s to 8x in a crossfade', joins: true, parts: [2.88, 2.91, 2.94, 2.96].map((from) => ({ from, factor: 8 })) },
  { file: 'one-a-second-sound', what: '1/s to 8x in a crossfade', joins: true, parts: [2.9, 2.95].map((from) => ({ from, factor: 8 })) },
]
const shown = process.env.ZZ_BARE === '1'
for (const { file, what, joins = false, parts } of GROUPS) {
  test(`review2 ${what}`, async ({ page, browserName }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    const video = (await readFile(join('e2e', 'fixtures', `${file}.webm`))).toString('base64')
    const { base64, ups } = await page.evaluate(async ({ video, joins, parts, shown }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const entry = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint, outPoint })
      const entries: object[] = []
      const remaps: object[] = []
      const transitions: object[] = []
      const ups: number[] = []
      let at = 0
      parts.forEach(({ from, factor, before = 1 }, index) => {
        const start = 2.3
        if (joins) {
          entries.push(entry(`r${index}`, 0.3, 1.6))
          transitions.push({ id: `t${index}`, beforeId: `r${index}`, afterId: `g${index}`, type: 'crossfade', duration: 0.8 })
          at += 1.3 - 0.8
        }
        entries.push({ ...entry(`g${index}`, start, 3.9), ...(shown ? {} : { redactions: [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start: 0, end: 3, style: 'solid', color: '#000000' }] }) })
        const slow = before === 1 ? 0 : 0.2
        if (slow > 0) remaps.push({ id: `b${index}`, entryId: `g${index}`, kind: 'speed', start: from - slow - start, end: from - start, factor: before })
        if (factor !== 1) remaps.push({ id: `f${index}`, entryId: `g${index}`, kind: 'speed', start: from - start, end: 3.1 - start, factor })
        const up = at + (from - slow - start) + slow / before
        ups.push(up)
        at = up + (3.1 - from) / factor + 0.8
      })
      const result = (await exportTimeline({ entries, remaps, transitions } as unknown as Parameters<typeof exportTimeline>[0])) as unknown as Blob | { blob: Blob }
      const blob = result instanceof Blob ? result : result.blob
      let binary = ''
      for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte)
      return { base64: btoa(binary), ups }
    }, { video, joins, parts, shown })
    const scan = await scanExportedFrames(page, Buffer.from(base64, 'base64'), { whole: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 } }, 1 / 60)
    const green = scan.frames.filter(({ bands: { whole: { r, g, b } } }) => g > 40 && g > r + 20 && g > b + 20)
    const blue = scan.frames.filter(({ bands: { whole: { r, g, b } } }) => b > 120 && b > r + 40 && b > g + 40)
    console.log(`MEASURED ${browserName} ${what}: green ${green.length} [${green.map(({ time }) => time.toFixed(2)).join(' ')}] blue ${blue.length} ups ${ups.map((up) => up.toFixed(2)).join(' ')} lasts ${scan.duration.toFixed(2)}`)
  })
}
