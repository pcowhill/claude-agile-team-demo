import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { sineWav } from './sineWav'

/**
 * An audio track in the Preview is in step with the picture soon after each
 * play (#1645). A browser takes a while to start a sound, and a clip without
 * sound does not wait for that: the track stayed 0.07 to 0.13 s behind in
 * Chromium until the next pause, and up to 0.17 s in Firefox.
 */
test('an audio track gets into step with a clip without sound after each play (#1645)', async ({ page }) => {
  await page.goto('./')
  const name = 'joins-silent.webm' // 9.7 s
  await page.getByTestId('clip-file-input').setInputFiles([
    { name, mimeType: 'video/webm', buffer: await readFile(`e2e/fixtures/${name}`) },
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(9) },
  ])
  await page.getByRole('button', { name: `Add ${name} to timeline`, exact: true }).click()
  await page.getByRole('button', { name: 'Add tone.wav to timeline', exact: true }).click()
  for (const from of ['2.5', '1', '0']) {
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill(from)
    await expect.poll(() => page.getByTestId('preview-video').evaluate((video: HTMLVideoElement) => video.seeking)).toBe(false)
    await page.getByRole('button', { name: 'Play preview' }).click()
    // The mean of a quarter of a second, as Firefox moves each clock on by
    // 0.04 s at a time, until it is within 0.05 s, and that of a second later.
    const { first, offs } = await page.evaluate(async () => {
      const of = (id: string) => document.querySelector<HTMLMediaElement>(`[data-testid="${id}"]`)!
      const [clip, track] = [of('preview-video'), of('preview-audio-0')]
      const mean = async () => {
        const offs: number[] = []
        for (const since = performance.now(); performance.now() - since < 250; ) {
          await new Promise(requestAnimationFrame)
          offs.push(track.currentTime - clip.currentTime)
        }
        return offs.reduce((sum, off) => sum + off, 0) / offs.length
      }
      const begun = clip.currentTime
      while (clip.currentTime < begun + 0.2) await new Promise(requestAnimationFrame)
      const offs = [await mean()]
      while (Math.abs(offs.at(-1)!) > 0.05 && clip.currentTime < begun + 4) offs.push(await mean())
      await new Promise((resolve) => setTimeout(resolve, 1000))
      return { first: offs[0], offs: [offs.at(-1)!, await mean()] }
    })
    console.log(`from ${from}: ${first.toFixed(3)} s at first, then ${offs.map((off) => off.toFixed(3)).join(', ')}`)
    for (const off of offs) expect(Math.abs(off), `how far the track is from the clip, from ${from} s`).toBeLessThan(0.05)
    await page.getByRole('button', { name: 'Pause preview' }).click()
  }
})
