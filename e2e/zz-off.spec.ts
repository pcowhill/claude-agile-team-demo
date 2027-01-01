import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
// A measurement for #1640, not to be merged.
const CLIP = 'overlay-colours.webm'
test('off', async ({ page }) => {
  await page.goto('./')
  const buffer = await readFile(`e2e/fixtures/${CLIP}`)
  await page.getByTestId('clip-file-input').setInputFiles([{ name: CLIP, mimeType: 'video/webm', buffer }])
  const add = page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true })
  await add.click()
  await add.click()
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('4.5')
  await page.waitForTimeout(800)
  await expect(page.getByTestId('preview-video-incoming')).toHaveCount(1)
  await page.evaluate(() => {
    const log: string[] = []
    Object.assign(window, { log })
    const from = performance.now()
    const look = () => {
      const line = document.querySelector('[data-testid="preview-video-incoming"]') ? 'on' : 'off'
      if (log.length === 0 || !log[log.length - 1].endsWith(line)) log.push(`${(performance.now() - from).toFixed(0)} ${line}`)
      requestAnimationFrame(look)
    }
    look()
  })
  const volume = page.getByRole('spinbutton', { name: `Volume of ${CLIP} at position 1 (0 to 4)`, exact: true })
  for (const v of ['0.9', '0.8', '0.7', '0.6']) { await volume.fill(v); await volume.blur(); await page.waitForTimeout(500) }
  console.log('PROBE', await page.evaluate(() => (window as never as { log: string[] }).log.join(' | ')))
})
test('pause', async ({ page }) => {
  await page.goto('./')
  const buffer = await readFile(`e2e/fixtures/${CLIP}`)
  await page.getByTestId('clip-file-input').setInputFiles([{ name: CLIP, mimeType: 'video/webm', buffer }])
  await page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true }).click()
  await chooseClipAction(page, CLIP, 'Add as overlay')
  const out: string[] = []
  for (let n = 0; n < 5; n++) {
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0.5')
    await page.getByRole('button', { name: 'Play preview' }).click()
    await page.waitForTimeout(1000 + 37 * n)
    await page.getByRole('button', { name: 'Pause preview' }).click()
    const times = () => page.evaluate(() => ['preview-video', 'preview-overlay-0'].map((id) => document.querySelector<HTMLVideoElement>(`[data-testid="${id}"]`)!.currentTime.toFixed(3)).join('/'))
    const first = await times()
    await page.waitForTimeout(300)
    out.push(`${first} > ${await times()} at ${await page.getByRole('slider', { name: 'Seek within sequence' }).inputValue()}`)
  }
  console.log('PROBE clip/overlay', out.join(' | '))
})
