import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { tapPreviewSound } from './previewSound'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect } from './timelineRowMenu'

/**
 * #1641's review, not to be merged: what an overlay shows as it gets a new element, and what it stays on. `joins.webm` is
 * green from 0.8 to 1.77 s, and red before that and for some time after. `seek` is the same move without a new element.
 */
for (const how of ['segment', 'seek'] as const) test(`flash ${how}`, async ({ page }) => {
  test.setTimeout(60_000)
  await tapPreviewSound(page)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await chooseFromAddMenu(page, ADD_SLATE)
  const buffer = await readFile(join('e2e', 'fixtures', 'joins.webm'))
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'over.webm', mimeType: 'video/webm', buffer }])
  await chooseClipAction(page, 'over.webm', 'Add as overlay')
  const row = 'overlay over.webm at position 1'
  const field = page.getByRole('spinbutton', { name: `Volume of ${row} (0 to 4)`, exact: true })
  await field.fill('2')
  await field.blur()
  const slider = page.getByRole('slider', { name: 'Seek within sequence' })
  await page.getByRole('button', { name: 'Play preview' }).click()
  const overlay = page.getByTestId('preview-overlay-0')
  await expect.poll(() => overlay.evaluate((media: HTMLMediaElement) => media.currentTime)).toBeGreaterThan(0.3)
  await page.getByRole('button', { name: 'Pause preview' }).click()
  await slider.fill('2.4')
  await page.waitForTimeout(700)
  await page.evaluate(() => {
    const find = () => document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')
    const first = find()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const log: string[] = []
    Object.assign(window, { log })
    const from = performance.now()
    let watched: HTMLVideoElement | null = null
    const look = () => {
      const media = find()
      if (media !== null && media !== watched) {
        watched = media
        const shown = (_: number, { mediaTime }: { mediaTime: number }) => {
          log.push(`${(performance.now() - from).toFixed(0)}: ${media === first ? 'old' : 'new'} PRESENTS ${mediaTime.toFixed(2)}`)
          media.requestVideoFrameCallback?.(shown)
        }
        media.requestVideoFrameCallback?.(shown)
      }
      context.clearRect(0, 0, 1, 1)
      if (media !== null && media.readyState >= 1) context.drawImage(media, 0, 0, 1, 1)
      const [r, g, , a] = context.getImageData(0, 0, 1, 1).data
      const line = `${media === null ? 'gone' : media === first ? 'old' : 'new'} ready ${media?.readyState} ${media?.seeking ? 'seeking' : ''} ${media?.currentTime.toFixed(2)} ${a === 0 ? 'nothing' : r > 100 ? 'RED' : g > 30 ? 'green' : 'dark'}`
      if (log.length === 0 || !log[log.length - 1].endsWith(line)) log.push(`${(performance.now() - from).toFixed(0)}: ${line}`)
      if (performance.now() - from < 2500) requestAnimationFrame(look)
    }
    look()
  })
  if (how === 'segment') await chooseEffect(page, row, 'Speed segment')
  else await slider.fill('1.2')
  await page.waitForTimeout(2500)
  const log = await page.evaluate(() => (window as { log?: string[] }).log!)
  // What is on the screen in the end, and not only what the element gives.
  const shot = (await overlay.screenshot()).toString('base64')
  const [r, g] = await page.evaluate(async (shot) => {
    const image = new Image()
    image.src = `data:image/png;base64,${shot}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d')!
    context.drawImage(image, image.width / 2, image.height / 2, 1, 1, 0, 0, 1, 1)
    return [...context.getImageData(0, 0, 1, 1).data]
  }, shot)
  const ends = r > 100 ? 'RED' : g > 30 ? 'green' : 'dark'
  const flash = how === 'segment' && log.slice(0, -1).some((line) => line.includes('new ready') && line.includes('RED'))
  console.log(`G ${test.info().project.name} ${how} ends ${ends} ${flash ? 'FLASH' : 'no-flash'} | ${log.filter((l) => how === 'seek' || l.includes('new')).slice(-9).join(' | ')}`)
})
