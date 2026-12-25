import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { openPicture } from './pictureDisclosure'
const B = 'zz-hand.webm'
for (const start of [10, 19]) test(`handover ${start}`, async ({ page }) => {
  test.setTimeout(150_000)
  const set = async (f: string, v: number) => { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name: B, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', B)) }])
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: `Add ${B} to timeline` }).click()
  const at = [[0, 1.9], [4, 6.5], [start, start + 2]]
  for (const [i, [from, to]] of at.entries()) { await set(`Trim out point of ${B} at position ${i + 1} in seconds`, to); await set(`Trim in point of ${B} at position ${i + 1} in seconds`, from) }
  const b = `${B} at position 1`
  await openPicture(page, b)
  await page.getByRole('button', { name: `Add a redaction region on ${b}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${b}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${b}`).fill('#000000')
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) await set(`Redaction region 1 ${side} of ${b} (percent)`, percent)
  for (const [x, y] of [[1, 2], [2, 3]]) await page.getByRole('button', { name: `Add transition between position ${x} and ${y}` }).click()
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  const scan = await scanExportedFrames(page, await readFile(await (await d).path()), { w: { x: 0.1, y: 0.4, width: 0.8, height: 0.4 } }, 1 / 60)
  const f = scan.frames.map(({ time, bands: { w } }) => ({ time, ...w }))
  const red = f.filter(({ r }) => r > 25)
  const black = f.filter(({ time, r, g, b }) => time > 2.2 && r + g + b < 40)
  console.log('HAND', `${start} dur=${scan.duration.toFixed(2)} red=${red.length} max=${Math.round(Math.max(0, ...red.map(({ r }) => r)))} from=${red[0]?.time.toFixed(2)} to=${red.at(-1)?.time.toFixed(2)} black=${black.length} ${black[0]?.time.toFixed(2)}..${black.at(-1)?.time.toFixed(2)}`)
  expect(f.length).toBeGreaterThan(10)
})
