import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { tapPreviewSound, tonesWebm } from './previewSound'
import { chooseEffect } from './timelineRowMenu'

/** #1549, not to be merged: for how long an overlay's picture is away as it gets its segment after a raised play. */
for (const volume of ['1', '2']) test(`away v${volume}`, async ({ page }) => {
  test.setTimeout(60_000)
  await tapPreviewSound(page)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'base.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [], 0, 3500) },
    { name: 'over.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [440], 0.2, 3500) },
  ])
  await page.getByRole('button', { name: 'Add base.webm to timeline' }).click()
  await chooseClipAction(page, 'over.webm', 'Add as overlay')
  const row = 'overlay over.webm at position 1'
  const field = page.getByRole('spinbutton', { name: `Volume of ${row} (0 to 4)`, exact: true })
  await field.fill(volume)
  await field.blur()
  await page.getByRole('button', { name: 'Play preview' }).click()
  const overlay = page.getByTestId('preview-overlay-0')
  await expect.poll(() => overlay.evaluate((media: HTMLMediaElement) => media.currentTime)).toBeGreaterThan(1)
  await page.getByRole('button', { name: 'Pause preview' }).click()
  await page.evaluate(() => {
    const find = () => document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')
    const first = find()
    const at = first!.currentTime
    Object.assign(window, { at })
    let from = -1, changed = false
    const look = () => {
      const media = find()
      if (media !== first) changed = true
      const there = media !== null && media.readyState >= 2 && !media.seeking && media.currentTime > 0.5
      if (!there && from < 0) from = performance.now()
      if (there && from >= 0) { Object.assign(window, { away: (performance.now() - from).toFixed(0) }); return }
      Object.assign(window, { away: from < 0 ? `none${changed ? ' new' : ''}` : 'still' })
      requestAnimationFrame(look)
    }
    look()
  })
  await chooseEffect(page, row, 'Speed segment')
  await page.waitForTimeout(1500)
  const state = () => page.evaluate(() => {
    const media = document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')!
    return `at ${media.currentTime.toFixed(2)} was ${(window as { at?: number }).at!.toFixed(2)} ready ${media.readyState} seeking ${media.seeking} sequence ${document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!.value} error ${media.error?.code}`
  })
  const paused = await state()
  const slider = page.getByRole('slider', { name: 'Seek within sequence' })
  const now = await slider.inputValue()
  await slider.fill('0.2')
  await slider.fill(now)
  await page.waitForTimeout(700)
  const sought = await state()
  console.log(`A ${test.info().project.name} v${volume} away ${await page.evaluate(() => (window as { away?: string }).away)} | ${paused} | sought again: ${sought}`)
})
