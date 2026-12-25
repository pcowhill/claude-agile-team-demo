import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { ADD_PROGRESS_BAR, chooseFromAddMenu } from './timelineMenu'
type Page = import('@playwright/test').Page
async function make(page: Page) {
  const N = 'trim-colours.webm'
  const set = async (f: string, v: number) => { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name: N, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', N)) }])
  for (const p of [1, 2]) {
    await page.getByRole('button', { name: `Add ${N} to timeline` }).click()
    await set(`Trim out point of ${N} at position ${p} in seconds`, 2.2); await set(`Trim in point of ${N} at position ${p} in seconds`, 0.2)
  }
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  await chooseFromAddMenu(page, ADD_PROGRESS_BAR)
  await set('Progress bar thickness (percent of frame height)', 5)
}
const work = (page: Page) => page.evaluate(() => { const w = window as unknown as { idle?: boolean }; const b = () => { if (w.idle) return; const t = performance.now(); while (performance.now() - t < 60); setTimeout(b, 10) }; b() })
for (const busy of [false, true]) test(`export busy ${busy}`, async ({ page }) => {
  test.setTimeout(120_000)
  await make(page)
  await page.evaluate(() => {
    const seen: HTMLMediaElement[] = []; const at: [number, number, boolean][] = []; Object.assign(window, { at })
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () { if (this instanceof HTMLVideoElement && !this.isConnected && !seen.includes(this)) seen.push(this); return play.call(this) }
    const look = () => { if (seen[1]) at.push([performance.now(), seen[1].currentTime, seen[1].paused]); setTimeout(look, 5) }; look()
  })
  if (busy) await work(page)
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await readFile(await (await d).path())
  // The longest that the incoming clip's clock stands once it has moved, before it ends.
  const stood = await page.evaluate(() => {
    const w = window as unknown as { idle?: boolean; at: [number, number, boolean][] }; w.idle = true
    const end = w.at.findIndex(([, , paused], i) => paused && i > 0 && w.at[i - 1][1] > 1.5); const at = end < 0 ? w.at : w.at.slice(0, end)
    let from = at.findIndex(([, t]) => t > at[0][1] + 0.05), longest = 0
    for (let i = from + 1; i < at.length; i++) if (at[i][1] !== at[from][1]) { longest = Math.max(longest, at[i][0] - at[from][0]); from = i }
    return Math.round(longest)
  })
  const { duration, frames } = await scanExportedFrames(page, file, { bar: { x: 0, y: 0.97, width: 1, height: 0.02 } }, 1 / 60)
  const times = frames.map(({ bands: { bar } }) => (bar.b / 255) * 3)
  const back = Math.max(...times.map((t, i) => Math.max(0, ...times.slice(0, i)) - t))
  let stands = 0
  for (let i = 0, from = 0; i < times.length; i++) { if (times[i] > times[from] + 0.013) from = i; if (times[i] > 1.9 && times[i] < 2.2) stands = Math.max(stands, i - from) }
  console.log(`STEP ${test.info().project.name} busy=${busy} back=${Math.round(back * 1000)} file=${Math.round((duration - 3) * 1000)} clipStood=${stood} videoStood=${Math.round(stands * 1000 / 60)}`)
  expect(duration).toBeGreaterThan(1)
})
test('preview', async ({ page }) => {
  await make(page)
  await page.evaluate(() => {
    const at: number[] = []; Object.assign(window, { at })
    const s = document.querySelector('input[type=range][aria-label="Seek within sequence"]') as HTMLInputElement
    Object.assign(window, { label: s?.getAttribute('aria-label') })
    const look = () => { at.push(Number(s.value)); requestAnimationFrame(look) }; look()
  })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await page.waitForTimeout(4000)
  const { at, label } = await page.evaluate(() => { const w = window as unknown as { at: number[]; label: string }; return { at: w.at, label: w.label } })
  let most = 0, back = 0, where = 0
  for (const t of at) { if (most - t > back && t > 0.5) { back = most - t; where = t } most = Math.max(most, t) }
  console.log(`PREVIEW ${test.info().project.name} ${label} back=${Math.round(back * 1000)} at=${where.toFixed(2)} to=${most.toFixed(2)}`)
})
