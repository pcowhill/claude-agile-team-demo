import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

/** Review of #1620: 1920×1080 files with one keyframe, a new colour every 0.5 s, on a page kept busy. */
for (const file of ['vp8.webm', 'vp9.webm', 'h264.mp4']) {
  for (const busy of [0, 40]) {
    test(`${file}, page busy ${busy} ms of each frame`, async ({ page, browserName }) => {
      test.setTimeout(300_000)
      await page.goto('./')
      const video = (await readFile(join('e2e', 'fixtures', 'zz', file))).toString('base64')
      const out = await page.evaluate(async ({ video, busy, type }) => {
        const load = async (file: string) => await import(/* @vite-ignore */ new URL(`src/lib/${file}.ts`, document.baseURI).href)
        const { snapshotTimelineFrame } = (await load('frameSnapshot')) as typeof import('../src/lib/frameSnapshot')
        const { captureVideoThumbnail } = (await load('thumbnails')) as typeof import('../src/lib/thumbnails')
        const { captureTrimFrames } = (await load('trimFrames')) as typeof import('../src/lib/trimFrames')
        const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))], { type }))
        const canvas = document.body.appendChild(document.createElement('canvas'))
        const context = canvas.getContext('2d')!
        let frames = 0
        const draw = () => {
          context.fillStyle = `rgb(${frames++ % 255}, 0, 0)`
          context.fillRect(0, 0, 300, 150)
          const until = performance.now() + busy
          while (performance.now() < until);
          requestAnimationFrame(draw)
        }
        requestAnimationFrame(draw)
        const colour = async (src: string | null) => {
          if (src === null) return -1
          const image = new Image()
          image.src = src
          await image.decode()
          const point = document.createElement('canvas')
          point.width = point.height = 1
          const pixel = point.getContext('2d', { willReadFrequently: true })!
          pixel.drawImage(image, image.width * 0.2, image.height / 2, 1, 1, 0, 0, 1, 1)
          const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data
          return (r > 127 ? 1 : 0) + (g > 127 ? 2 : 0) + (b > 127 ? 4 : 0)
        }
        const wrong: string[] = []
        const read = { saved: 0, thumbnail: 0, strip: 0 }
        const check = async (what: keyof typeof read, src: string | null, time: number) => {
          read[what]++
          const got = await colour(src)
          if (got !== Math.floor(time * 2) + 1) wrong.push(`${what} ${got} at ${time}`)
        }
        const clip = { id: 'a', clipId: 'c', name: 'clip', url, kind: 'video', duration: 3.5, inPoint: 0, outPoint: 3.5 }
        const timeline = { entries: [clip], transitions: [], videoOverlays: [] } as unknown as
          Parameters<typeof snapshotTimelineFrame>[0]
        const times = [0, 0.25, 0.75, 1.25, 3.25, 2.25, 1.75, 2.75]
        const started = performance.now()
        for (let round = 0; round < 24 && performance.now() - started < 200_000; round++) {
          const time = times[round % times.length]
          const saved = URL.createObjectURL(await snapshotTimelineFrame(timeline, time))
          await check('saved', saved, time)
          URL.revokeObjectURL(saved)
          await check('thumbnail', await captureVideoThumbnail(url, time), time)
          if (round % 4 === 0) {
            const strip = await captureTrimFrames(url, times)
            for (const [i, src] of strip.entries()) await check('strip', src, times[i])
          }
        }
        return { wrong, read, ms: Math.round(performance.now() - started), frames }
      }, { video, busy, type: file.endsWith('mp4') ? 'video/mp4' : 'video/webm' })
      console.log(`READ ${browserName} ${file} busy ${busy}: ${JSON.stringify(out)}`)
      expect(out.wrong).toEqual([])
    })
  }
}
