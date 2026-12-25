import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseEffect } from './timelineRowMenu'
import { scanExportedFrames } from './decodedFrame'
type Page = import('@playwright/test').Page
const A = 'trim-colours.webm'
async function make(page: Page, B: string) {
  const set = async (f: string, v: number) => { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles(await Promise.all([A, B].map(async (name) => ({ name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) }))))
  await page.getByRole('button', { name: `Add ${A} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${B} to timeline` }).click()
  await set(`Trim out point of ${A} at position 1 in seconds`, 2.2)
  const b = `${B} at position 2`
  await set(`Trim out point of ${b} in seconds`, 3.2)
  await set(`Trim in point of ${b} in seconds`, 0.2)
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  await chooseEffect(page, b, 'Pause')
  await set(`Pause 1 position of ${b} in seconds`, 0.4)
  await set(`Pause 1 hold of ${b} in seconds`, 0.4)
}
for (const B of ['ten-a-second.webm', 'one-a-second.webm', 'overlay-colours.webm']) for (const old of [false, true]) test(`incoming ${B} old=${old}`, async ({ page }) => {
  test.setTimeout(120_000)
  await make(page, B)
  await page.evaluate((o) => { Object.assign(window, { __old: o, __in: [] }) }, old)
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  const scan = await scanExportedFrames(page, await readFile(await (await d).path()), { w: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 10)
  const seen = await page.evaluate(() => (window as unknown as { __in: string[] }).__in)
  const drawn = (s: string) => 'DE'.includes(s.split(':')[1][0])
  const first = seen.findIndex(drawn)
  const empty = seen.filter((x) => x.includes(':E')).length
  const gone = seen.slice(first).filter((s) => !drawn(s))
  const without = seen.slice(first).filter((s) => s.includes(':D') && Number(s.split(':')[1][1]) < 2).length
  const seekingBeforeLanded = seen.slice(first, 6).filter((s) => drawn(s) && s.includes('s')).length
  console.log('INCOMING', `${B} old=${old} file=${scan.duration.toFixed(3)} EMPTY=${empty} ticks=${seen.length} firstAt=${seen[first]} goneAfter=${gone.length} held=${without} early=${seekingBeforeLanded} ${gone.join(' ')} | ${seen.slice(0, 5).join(' ')}`)
  expect(first).toBeGreaterThanOrEqual(0)
})
