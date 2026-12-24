import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

/** Measurement for #1457: what says which picture a playing <video> shows? The clip is red to 2 s, then green. */
for (const block of [0, 40, 150]) {
  test(`shown time, blocked ${block}`, async ({ page }, testInfo) => {
    await page.goto('./')
    const b64 = (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64')
    const result = await page.evaluate(
      async ({ b64, block }) => {
        const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
        const video = document.createElement('video')
        video.src = url
        video.muted = true
        await new Promise((r) => video.addEventListener('loadeddata', r, { once: true }))
        video.currentTime = 1.5
        await new Promise((r) => video.addEventListener('seeked', r, { once: true }))
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1
        const c = canvas.getContext('2d', { willReadFrequently: true })!
        const colour = () => {
          c.drawImage(video, 0, 0, 1, 1)
          const d = c.getImageData(0, 0, 1, 1).data
          return d[0] > 100 ? 'red' : d[1] > 60 ? 'GREEN' : 'other'
        }
        const stamp = () => {
          try {
            const frame = new VideoFrame(video)
            const t = frame.timestamp
            frame.close()
            return t === null ? 'null' : (t / 1e6).toFixed(3)
          } catch (error) {
            return String(error).slice(0, 80)
          }
        }
        let media = NaN
        const watch = () =>
          video.requestVideoFrameCallback?.((_, m) => {
            media = m.mediaTime
            watch()
          })
        watch()
        if (block > 0) setInterval(() => { const f = performance.now(); while (performance.now() - f < block); }, block * 2)
        const rows: string[] = []
        let cost = 0
        await video.play()
        await new Promise<void>((resolve) => {
          const tick = () => {
            const clock = video.currentTime
            const before = stamp()
            const seen = colour()
            const t0 = performance.now()
            const after = stamp()
            cost += performance.now() - t0
            rows.push(`${clock.toFixed(3)} ${seen} vf ${before}/${after} rvfc ${media.toFixed(3)}`)
            if (clock > 2.3) resolve()
            else requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        })
        const first = rows.findIndex((r) => r.includes('GREEN'))
        return { rvfc: 'requestVideoFrameCallback' in video, vf: typeof VideoFrame, cost: cost / rows.length, rows: rows.slice(Math.max(0, first - 4), first + 4) }
      },
      { b64, block },
    )
    console.log(`[${testInfo.project.name}] shown time, blocked ${block}: ${JSON.stringify(result)}`)
    expect(result.rows.length).toBeGreaterThan(0)
  })
}
