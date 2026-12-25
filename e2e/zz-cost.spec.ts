import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'
import { tonesWebm } from './previewSound'
import { scanExportedFrames } from './decodedFrame'
test('cost with sound', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  const files = [['first.webm', 2000], ['second.webm', 3500]] as const
  await page.getByTestId('clip-file-input').setInputFiles(await Promise.all(files.map(async ([name, ms]) => ({ name, mimeType: 'video/webm', buffer: await tonesWebm(page, [440], 0.2, ms) }))))
  for (const [name] of files) await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  const inPoint = page.getByRole('spinbutton', { name: 'Trim in point of second.webm at position 2 in seconds' })
  await inPoint.fill('1'); await inPoint.blur()
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  await holdSeeks(page)
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const { duration } = await scanExportedFrames(page, await readFile(await (await d).path()), {})
  console.log(`COST ${test.info().project.name} ${duration.toFixed(2)}`)
})
