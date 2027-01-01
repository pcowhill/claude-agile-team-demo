import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'

for (const name of ['zz-num-sound.webm', 'zz-num-ends17.webm', 'zz-num-ends05.webm']) for (const muted of [true, false]) {
  test(`probe ${name} ${muted}`, async ({ page, browserName }) => {
    test.setTimeout(400_000)
    const base64 = (await readFile(new URL(`./fixtures/${name}`, import.meta.url))).toString('base64')
    await page.goto('./')
    await page.mouse.click(5, 5)
    const lines = await page.evaluate(async ({ base64, muted }) => {
      const video = document.createElement('video')
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      video.muted = muted
      video.style.cssText = 'position:fixed;left:0;top:0;width:320px;z-index:9999'
      document.body.append(video)
      await new Promise((done) => video.addEventListener('loadeddata', done, { once: true }))
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const seek = async (to: number) => {
        video.currentTime = to
        await new Promise((done) => video.addEventListener('seeked', done, { once: true }))
      }
      const lines: string[] = []
      for (const way of ['none', 'zero 0', 'zero 5', 'zero 10', 'zero 20', 'zero 40', 'seek', 'zero 20 seek']) {
        const came: string[] = []
        for (let round = 0; round < 6; round++) {
          video.pause()
          video.playbackRate = 1
          await seek(0)
          await seek(1.2)
          await video.play()
          while (video.currentTime < 2.2) await frame()
          const began = performance.now()
          video.playbackRate = 8
          const again = () => { if (way.includes('seek')) video.currentTime = Math.max(2.2, video.currentTime) }
          if (way.startsWith('zero')) queueMicrotask(() => {
            video.playbackRate = 0
            setTimeout(() => { video.playbackRate = 8; again() }, Number(way.split(' ')[1]))
          })
          else again()
          let clockAt = -1, pictureAt = -1
          while (performance.now() - began < 1100 && (pictureAt < 0 || clockAt < 0)) {
            const now = performance.now() - began
            if (clockAt < 0 && video.currentTime >= 3.02) clockAt = now
            context.drawImage(video, 0, 0, 1, 1)
            const picture = Math.round(((context.getImageData(0, 0, 1, 1).data[0] * 219) / 255 - 4) / 25)
            if (pictureAt < 0 && picture >= 3) pictureAt = now
            await frame()
          }
          came.push(`${pictureAt.toFixed(0)}/${clockAt.toFixed(0)}`)
        }
        lines.push(`${way}: ${came.join(' ')}`)
      }
      return lines
    }, { base64, muted })
    for (const line of lines) console.log(`PROBE ${browserName} ${name}${muted ? ' muted' : ''} ${line}`)
  })
}
