import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { openPicture } from './pictureDisclosure'
const A = 'trim-colours.webm'
const B = 'zz-long.webm'
for (const start of [2, 4, 6, 8]) for (const mode of ['main', 'pr', 'fix']) test(`late ${start} ${mode}`, async ({ page }) => {
  test.setTimeout(120_000)
  const set = async (f: string, v: number) => { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles(await Promise.all([A, B].map(async (name) => ({ name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) }))))
  await page.getByRole('button', { name: `Add ${A} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${B} to timeline` }).click()
  await set(`Trim out point of ${A} at position 1 in seconds`, 1.9)
  const b = `${B} at position 2`
  await set(`Trim out point of ${b} in seconds`, start + 3)
  await set(`Trim in point of ${b} in seconds`, start)
  await openPicture(page, b)
  await page.getByRole('button', { name: `Add a redaction region on ${b}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${b}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${b}`).fill('#000000')
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) await set(`Redaction region 1 ${side} of ${b} (percent)`, percent)
  await set(`Redaction region 1 end of ${b} in seconds`, start + 0.2)
  await set(`Redaction region 1 start of ${b} in seconds`, start)
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  await page.evaluate((m) => { Object.assign(window, { __mode: m, __in: [] }) }, mode)
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  const scan = await scanExportedFrames(page, await readFile(await (await d).path()), { w: { x: 0.1, y: 0.4, width: 0.8, height: 0.4 } }, 1 / 60)
  const seen = await page.evaluate(() => (window as unknown as { __in: string[] }).__in)
  const leaks = scan.frames.filter(({ bands: { w } }) => w.g > 25).map(({ time, bands: { w } }) => `${time.toFixed(2)}=${Math.round(w.g)}`)
  console.log('LATE', `${start} ${mode} dur=${scan.duration.toFixed(2)} n=${scan.frames.length} leaks=${leaks.length} [${leaks.join(' ')}] | ${seen.join(' ')}`)
  expect(scan.frames.length).toBeGreaterThan(10)
})
