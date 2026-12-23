import { expect, test } from '@playwright/test'
import { sineWav } from './sineWav'

/** Measurement for #1417, never to merge: does an element routed into Web Audio play at its rate (#611)? */
test('probe', async ({ page, browser, browserName }) => {
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  const wav = sineWav(12).toString('base64')
  const measured = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }))
    const run = async (routed: boolean, rate: number) => {
      const audio = new Audio(url)
      let context: AudioContext | null = null
      if (routed) {
        context = new AudioContext()
        context.createMediaElementSource(audio).connect(context.destination)
        await context.resume()
      }
      audio.playbackRate = rate
      await audio.play()
      await new Promise((resolve) => setTimeout(resolve, 500))
      const from = audio.currentTime
      const at = performance.now()
      await new Promise((resolve) => setTimeout(resolve, 2000))
      const played = (audio.currentTime - from) / ((performance.now() - at) / 1000)
      audio.pause()
      await context?.close()
      return Number(played.toFixed(3))
    }
    const out: Record<string, number> = {}
    for (const rate of [0.5, 1, 2]) {
      out[`plain ${rate}`] = await run(false, rate)
      out[`routed ${rate}`] = await run(true, rate)
    }
    return out
  }, wav)
  console.log(`PROBE ${browserName} ${browser.version()} ${JSON.stringify(measured)}`)
  expect(measured['plain 1']).toBeGreaterThan(0.5)
})
