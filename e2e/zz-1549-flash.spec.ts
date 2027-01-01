import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { tapPreviewSound } from './previewSound'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect } from './timelineRowMenu'

/** #1641's review, not to be merged: what an overlay's new element shows before it stands where it is due. `joins.webm` is red until 0.8 s and green after. */
for (const how of ['segment', 'segment while playing', 'undo and redo'] as const) test(`flash ${how}`, async ({ page }) => {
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
  if (how !== 'undo and redo') { await field.fill('2'); await field.blur() }
  await page.getByRole('button', { name: 'Play preview' }).click()
  const overlay = page.getByTestId('preview-overlay-0')
  await expect.poll(() => overlay.evaluate((media: HTMLMediaElement) => media.currentTime)).toBeGreaterThan(1)
  if (how !== 'segment while playing') await page.getByRole('button', { name: 'Pause preview' }).click()
  await page.evaluate(() => {
    const find = () => document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')
    const first = find()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const log: string[] = []
    Object.assign(window, { log })
    const from = performance.now()
    const look = () => {
      const media = find()
      context.clearRect(0, 0, 1, 1)
      if (media !== null && media.readyState >= 1) context.drawImage(media, 0, 0, 1, 1)
      const [r, g, , a] = context.getImageData(0, 0, 1, 1).data
      const line = `${media === null ? 'gone' : media === first ? 'old' : 'new'} ready ${media?.readyState} ${media?.seeking ? 'seeking' : ''} ${media?.currentTime.toFixed(1)} ${a === 0 ? 'nothing' : r > 100 ? 'RED' : g > 30 ? 'green' : 'dark'}`
      if (log.length === 0 || !log[log.length - 1].endsWith(line)) log.push(`${(performance.now() - from).toFixed(0)}: ${line}`)
      if (performance.now() - from < 3000) requestAnimationFrame(look)
    }
    look()
  })
  if (how === 'undo and redo') {
    await page.keyboard.press('Control+z')
    await page.waitForTimeout(100)
    await page.keyboard.press('Control+y')
  } else await chooseEffect(page, row, 'Speed segment')
  await page.waitForTimeout(3000)
  const log = await page.evaluate(() => (window as { log?: string[] }).log!)
  console.log(`F ${test.info().project.name} ${how} ${log.some((line) => line.includes('new') && line.includes('RED')) ? 'RED' : 'clean'} ${log.some((l) => l.includes('new')) ? 'new' : 'same'} | ${log.filter((l) => l.includes('new') || l.includes('gone')).slice(0, 14).join(' | ')}`)
})
