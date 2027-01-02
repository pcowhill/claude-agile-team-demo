import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

// Measurement for #1524, not to be merged: for how long the clock of a bare
// element, which the app knows nothing of, stands after play().
for (const [what, muted] of [['with its sound', false], ['muted', true]] as const) {
  test(`a bare video's first plays, ${what}`, async ({ page }) => {
    await page.goto('./')
    const base64 = (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64')
    await page.evaluate(({ base64, muted }) => {
      const video = document.createElement('video')
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      video.muted = muted
      video.id = 'bare'
      video.style.cssText = 'position: fixed; left: 0; top: 0; width: 320px; z-index: 9999'
      document.body.append(video)
      const waits: Promise<number>[] = []
      Object.assign(window, { waits })
      video.addEventListener('click', () => {
        const from = performance.now()
        const at = video.currentTime
        waits.push(video.play().then(() => new Promise((done) => {
          const look = () => (video.currentTime > at + 0.02 ? done(Math.round(performance.now() - from)) : requestAnimationFrame(look))
          look()
        })))
      })
    }, { base64, muted })
    await expect.poll(() => page.evaluate(() => document.querySelector<HTMLVideoElement>('#bare')!.readyState)).toBe(4)
    const read: number[] = []
    for (let n = 0; n < 3; n++) {
      await page.locator('#bare').click()
      read.push(await page.evaluate((n) => (window as unknown as { waits: Promise<number>[] }).waits[n], n))
      await page.waitForTimeout(400)
      await page.evaluate(() => document.querySelector<HTMLVideoElement>('#bare')!.pause())
      await page.waitForTimeout(1000)
    }
    console.log(`MEASURE bare ${what}: its clock moved after ${read.join(', ')} ms`)
  })
}
