import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
const B = 'zz-hand.webm'
test('real slow file, near its end', async ({ page }) => {
  test.setTimeout(150_000)
  const set = async (f: string, v: number) => { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
  await page.goto('./')
  const buffer = await readFile(join('e2e', 'fixtures', B))
  await page.getByTestId('clip-file-input').setInputFiles([{ name: B, mimeType: 'video/webm', buffer }])
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: `Add ${B} to timeline` }).click()
  const end = await page.evaluate(async (b64) => { const v = document.createElement('video'); v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])); await new Promise((r) => (v.onloadedmetadata = r)); return v.duration }, buffer.toString('base64'))
  const start = Math.floor((end - 2.1) * 10) / 10
  const at = [[0, 1.9], [4, 6.5], [start, start + 2]]
  for (const [i, [from, to]] of at.entries()) { await set(`Trim out point of ${B} at position ${i + 1} in seconds`, to); await set(`Trim in point of ${B} at position ${i + 1} in seconds`, from) }
  for (const [x, y] of [[1, 2], [2, 3]]) await page.getByRole('button', { name: `Add transition between position ${x} and ${y}` }).click()
  const t = Date.now()
  const d = page.waitForEvent('download', { timeout: 60_000 }).then(() => 'done', () => 'HUNG')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const how = await d
  console.log(`REAL ${test.info().project.name} end=${end.toFixed(2)} start=${start} ${how} after ${((Date.now() - t) / 1000).toFixed(1)} s`)
  expect(how).toBe('done')
})
