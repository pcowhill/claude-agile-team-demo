import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'

/** Review of #1507, not for merging: what Firefox's own number does above 2x, and a VP8 file with hidden pictures. */
test('PROBE spans at speed, and hidden pictures', async ({ page }) => {
  await page.goto('./')
  const files = Object.fromEntries(await Promise.all(['ten-a-second.webm', 'zz-hidden.webm'].map(async (name) =>
    [name, (await readFile(join('e2e', 'fixtures', name))).toString('base64')])))
  const out = await page.evaluate(async (files) => {
    const { createPictureSpans, loadPictureTimes } = await import(/* @vite-ignore */ new URL('src/lib/pictureTime.ts', document.baseURI).href) as typeof import('../src/lib/pictureTime')
    const lines: string[] = []
    const load = async (name: string) => {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(files[name]), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      const video = document.createElement('video')
      video.muted = true
      video.src = url
      document.body.append(video)
      await new Promise((done) => video.addEventListener('loadeddata', done, { once: true }))
      await loadPictureTimes([url])
      return video
    }
    const seek = async (video: HTMLVideoElement, to: number) => {
      video.currentTime = to
      await new Promise((done) => video.addEventListener('seeked', done, { once: true }))
      await new Promise((done) => setTimeout(done, 200))
    }
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const stamp = (video: HTMLVideoElement) => { const f = new VideoFrame(video); const t = f.timestamp; f.close(); return t }
    const ten = await load('ten-a-second.webm')
    const read = createPictureSpans()
    for (const rate of [1, 2, 2.5, 4, 8, 16]) {
      ten.playbackRate = rate
      for (const to of [0.48, 1.18, 1.98, 2.98]) {
        await seek(ten, to)
        lines.push(`rate ${rate} at ${to}: stamp ${stamp(ten)} spans ${JSON.stringify(read(ten, to))}`)
      }
    }
    // The picture on show, as a checksum, just before the hidden picture's time and after it.
    const hidden = await load('zz-hidden.webm')
    canvas.width = 320; canvas.height = 180
    const sum = () => { context.drawImage(hidden, 0, 0); return context.getImageData(0, 0, 320, 180).data.reduce((h, v) => (h * 31 + v) >>> 0, 7) }
    for (const to of [5.65, 5.71, 5.72, 5.74, 5.9, 5.99, 6.05]) {
      await seek(hidden, to)
      lines.push(`hidden at ${to}: picture ${sum()} spans ${JSON.stringify(createPictureSpans()(hidden, to))}`)
    }
    return lines
  }, files)
  for (const line of out) console.log(`P|${line}`)
})
