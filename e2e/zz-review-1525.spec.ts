import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
type Row = [number, number, number]
for (const busy of [false, true]) test(`adjacent transitions busy ${busy}`, async ({ page }) => {
  test.setTimeout(120_000)
  const N = 'trim-colours.webm'
  const set = async (f: string, v: number) => { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name: N, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', N)) }])
  for (const p of [1, 2, 3]) {
    await page.getByRole('button', { name: `Add ${N} to timeline` }).click()
    await set(`Trim out point of ${N} at position ${p} in seconds`, 2.2); await set(`Trim in point of ${N} at position ${p} in seconds`, 0.2)
  }
  for (const p of [1, 2]) await page.getByRole('button', { name: `Add transition between position ${p} and ${p + 1}` }).click()
  await page.evaluate(() => Object.assign(window, { __t: [] }))
  if (busy) await page.evaluate(() => { const b = () => { const t = performance.now(); while (performance.now() - t < 60); setTimeout(b, 10) }; b() })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  await (await d).path()
  const t = await page.evaluate(() => (window as unknown as { __t: Row[] }).__t)
  const ms = (x: number) => Math.round(x * 1000)
  const out = [1, 2].map((k) => {
    const i = t.findIndex((r) => r[2] === k)
    // Back: the step at the handover. Ahead: how much more the time moves than the wall clock, at the handover.
    return `h${k} at=${ms(t[i - 1][1])} step=${ms(t[i][1] - t[i - 1][1])} wall=${Math.round(t[i][0] - t[i - 1][0])}`
  })
  console.log(`ADJ ${test.info().project.name} busy=${busy} ${out.join(' ')} last=${ms(t.at(-1)![1])} took=${Math.round(t.at(-1)![0] - t[0][0])}`)
  expect(t.length).toBeGreaterThan(10)
})
