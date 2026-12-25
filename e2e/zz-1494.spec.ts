import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseEffect, chooseRowAction } from './timelineRowMenu'
import { scanExportedFrames } from './decodedFrame'
type Page = import('@playwright/test').Page
async function make(page: Page) {
  const N = 'trim-colours.webm', a = `${N} at position 1`, b = `${N} at position 2`
  const set = async (f: string, v: number) => { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name: N, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', N)) }])
  await page.getByRole('button', { name: `Add ${N} to timeline` }).click()
  await set(`Trim out point of ${a} in seconds`, 2.2); await set(`Trim in point of ${a} in seconds`, 0.2)
  await chooseRowAction(page, a, 'Duplicate')
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  await chooseEffect(page, b, 'Pause'); await set(`Pause 1 position of ${b} in seconds`, 0.5); await set(`Pause 1 hold of ${b} in seconds`, 0.5)
}
for (const busy of [false, true]) test(`natural export, busy ${busy}`, async ({ page }) => {
  test.setTimeout(120_000)
  await make(page)
  if (busy) await page.evaluate(() => { const b = () => { const t = performance.now(); while (performance.now() - t < 60); setTimeout(b, 10) }; b() })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  const scan = await scanExportedFrames(page, await readFile(await (await d).path()), { w: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 10)
  console.log('NATURAL', busy, scan.duration.toFixed(3))
  expect(scan.duration).toBeLessThan(4)
})
test('preview', async ({ page }) => {
  await make(page)
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  await seek.evaluate((s: HTMLInputElement) => { const seen: number[] = []; Object.assign(window, { seen }); const l = () => { requestAnimationFrame(l); seen.push(Number(s.value)) }; l() })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(seek).toHaveValue('3.5', { timeout: 20000 })
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen)
  console.log('PREVIEW back by', Math.max(0, ...seen.map((t, i) => i ? seen[i - 1] - t : 0)).toFixed(3))
})
