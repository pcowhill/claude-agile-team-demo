import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'

/** #1605: blue is hidden from 3 s on, all of it. From `at` on the clip plays slower. So no blue may ever be seen. */
const FILES = { 'one-a-second-sound': [2.2, 2.5, 2.8], 'one-a-second': [2.2, 2.5, 2.8], 'zz-10': [2.91, 2.925, 2.94, 2.95], 'zz-10-silent': [2.91, 2.925, 2.94, 2.95], 'zz-30': [2.968, 2.97, 2.975, 2.98], 'zz-30-silent': [2.968, 2.97, 2.975, 2.98] }
const GROUPS = Object.entries(FILES).flatMap(([file, ats]) => [[1, 0.5], [1, 0.1], [8, 1], [2, 0.5]].flatMap(([before, after]) =>
  [false, ...(before === 1 && after === 0.5 ? [true] : [])].map((joins) => ({
    file, what: `${file} ${before}x to ${after}x${joins ? ' in a crossfade' : ''}`, joins, before, after,
    ats: file.startsWith('one') && after === 0.1 ? [2.85, 2.9] : ats }))))
const shown = process.env.ZZ_BARE === '1'
for (const { file, what, joins, before, after, ats } of GROUPS) {
  test(`many ${what}.`, async ({ page, browserName }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    const video = (await readFile(join('e2e', 'fixtures', `${file}.webm`))).toString('base64')
    const base64 = await page.evaluate(async ({ video, joins, before, after, ats, shown }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const entry = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint, outPoint })
      const entries: object[] = [], remaps: object[] = [], transitions: object[] = []
      ats.forEach((at, index) => {
        const start = Math.max(0.1, at - 0.5 * before)
        if (joins) {
          entries.push(entry(`r${index}`, 0.3, 1.6))
          transitions.push({ id: `t${index}`, beforeId: `r${index}`, afterId: `g${index}`, type: 'crossfade', duration: 0.8 })
        }
        entries.push({ ...entry(`g${index}`, start, 3.2), ...(shown ? {} : { redactions: [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start: 3, end: 5, style: 'solid', color: '#000000' }] }) })
        if (before !== 1) remaps.push({ id: `b${index}`, entryId: `g${index}`, kind: 'speed', start: 0, end: at - start, factor: before })
        if (after !== 1) remaps.push({ id: `f${index}`, entryId: `g${index}`, kind: 'speed', start: at - start, end: 3.1 - start, factor: after })
      })
      const result = (await exportTimeline({ entries, remaps, transitions } as unknown as Parameters<typeof exportTimeline>[0])) as unknown as Blob | { blob: Blob }
      const blob = result instanceof Blob ? result : result.blob
      let binary = ''
      for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte)
      return btoa(binary)
    }, { video, joins, before, after, ats, shown })
    const scan = await scanExportedFrames(page, Buffer.from(base64, 'base64'), { whole: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 } }, 1 / 60)
    const green = scan.frames.filter(({ bands: { whole: { r, g, b } } }) => g > 120 && g > r + 20 && g > b + 20)
    const blue = scan.frames.filter(({ bands: { whole: { r, g, b } } }) => b > 40 && b > r + 20 && b > g + 20)
    console.log(`MEASURED ${browserName} many ${what}: file ${blue.length} [${blue.map(({ time }) => time.toFixed(2)).join(' ')}] green ${green.length} lasts ${scan.duration.toFixed(2)}`)
  })
}
