import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'

/** #1605: how early does a region come on that begins 0.05 to 0.6 s after a clip slows down? The black part should last 0.8 s. */
const GROUPS = ['zz-30', 'one-a-second'].flatMap((file) => [[8, 1], [4, 1], [2, 1], [1, 0.5]].flatMap(([before, after]) => [0.05, 0.2, 0.4, 0.6].map((later) => ({
  file, what: `${file} ${before}x to ${after}x, region ${later} s of the file later`, joins: false, before, after, ats: [2.7 - later] }))))
const shown = process.env.ZZ_BARE === '1'
for (const { file, what, joins, before, after, ats } of GROUPS) {
  test(`early ${what}.`, async ({ page, browserName }) => {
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
        entries.push({ ...entry(`g${index}`, start, 2.7 + 0.8 * after), ...(shown ? {} : { redactions: [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start: 2.7, end: 5, style: 'solid', color: '#000000' }] }) })
        if (before !== 1) remaps.push({ id: `b${index}`, entryId: `g${index}`, kind: 'speed', start: 0, end: at - start, factor: before })
        if (after !== 1) remaps.push({ id: `f${index}`, entryId: `g${index}`, kind: 'speed', start: at - start, end: 2.7 + 0.8 * after - start, factor: after })
      })
      const result = (await exportTimeline({ entries, remaps, transitions } as unknown as Parameters<typeof exportTimeline>[0])) as unknown as Blob | { blob: Blob }
      const blob = result instanceof Blob ? result : result.blob
      let binary = ''
      for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte)
      return btoa(binary)
    }, { video, joins, before, after, ats, shown })
    const scan = await scanExportedFrames(page, Buffer.from(base64, 'base64'), { whole: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 } }, 1 / 60)
    const runs: number[][] = []
    scan.frames.forEach(({ time, bands: { whole: { r, g, b } } }, index) => {
      if (index < 4 || r + g + b >= 60) return
      const last = runs.at(-1)
      if (last !== undefined && time - last[1] < 0.03) last[1] = time
      else runs.push([time, time])
    })
    console.log(`MEASURED ${browserName} early ${what}: black at the end for ${(scan.duration - runs.at(-1)![0]).toFixed(2)}, before for ${runs.slice(0, -1).map(([from, to]) => `${(to - from + 1 / 60).toFixed(2)}@-${(scan.duration - from).toFixed(2)}`).join(' ')}`)
  })
}
