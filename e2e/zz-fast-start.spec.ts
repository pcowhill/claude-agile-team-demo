import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
/** #1612: does an export end whose clip goes to a high speed? One clip of 1 to 4 s of the file, from `start` on at `factor`. */
for (const name of ['zz-30-silent', 'zz-moves-160-silent', 'zz-still-720-silent', 'zz-720-silent', 'zz-still-1080-silent', 'zz-30'])
  for (const [start, factor] of [[0, 8], [0.3, 8], [0.3, 4], [0.3, 2], [0.3, 16]] as const) test(`ends ${name} ${start} ${factor}`, async ({ page, browserName }) => {
    test.setTimeout(60_000)
    await page.goto('./')
    const video = (await readFile(join('e2e', 'fixtures', `${name}.webm`))).toString('base64')
    const said = await page.evaluate(async ({ video, start, factor }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const abort = new AbortController()
      let fraction = 0
      const began = performance.now()
      const done = exportTimeline({
        entries: [{ id: 'g', clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint: 1, outPoint: 4 }],
        remaps: [{ id: 'f', entryId: 'g', kind: 'speed', start, end: 3, factor }],
      } as unknown as Parameters<typeof exportTimeline>[0], { signal: abort.signal, onProgress: (now: number) => { fraction = now } }).then(() => `ended after ${((performance.now() - began) / 1000).toFixed(1)}`, (error: Error) => `failed: ${error.message}`)
      const said = await Promise.race([done, new Promise<string>((stop) => setTimeout(() => stop(`STANDS at ${fraction.toFixed(2)}`), 15_000))])
      abort.abort()
      return said
    }, { video, start, factor })
    console.log(`MEASURED ${browserName} ${name} ${factor}x from ${start}: ${said}`)
  })
