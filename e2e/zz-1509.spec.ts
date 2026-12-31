import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'

// Not to be merged (#1509): what Firefox shows of a picture before its time where a clip ends or is trimmed before it.
for (const [what, inPoint, outPoint] of [['out before it', 1.2, 2.3], ['cut to it', 1.2, 2.4]] as const) test(`trimmed ${what}`, async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const video = (await readFile(join('e2e', 'fixtures', 'hidden-picture.webm'))).toString('base64')
  for (let k = 0; k < 5; k++) {
    const file = await page.evaluate(async ({ video, inPoint, outPoint }) => {
      const { exportTimeline } = await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      const made = await exportTimeline({ entries: [{ id: 'e', clipId: 'c', name: 'c', url, kind: 'video', duration: 6, inPoint, outPoint }] })
      const blob: Blob = made instanceof Blob ? made : made.blob
      return btoa([...new Uint8Array(await blob.arrayBuffer())].map((b) => String.fromCharCode(b)).join(''))
    }, { video, inPoint, outPoint })
    const scan = await scanExportedFrames(page, Buffer.from(file, 'base64'), { middle: { x: 0.35, y: 0.35, width: 0.3, height: 0.3 } }, 1 / 60)
    const blue = scan.frames.filter(({ bands: { middle } }) => middle.b > 120)
    console.log(`@@ ${browserName} ${what}: ${scan.duration.toFixed(2)} s, blue in ${blue.length} of ${scan.frames.length}, from ${blue[0]?.time.toFixed(2)}`)
  }
})
