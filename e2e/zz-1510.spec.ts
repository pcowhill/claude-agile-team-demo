import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { scanExportedFrames } from './decodedFrame'
import { chooseEffect } from './timelineRowMenu'
type Page = import('@playwright/test').Page
async function set(page: Page, f: string, v: number) { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
for (const [name, at, both] of [['one-a-second.webm', 2.9, true], ['one-a-second.webm', 2.9, false], ['ten-a-second.webm', 2.33, false]] as const) for (const force of [false, true]) {
  test(`export ${name} ${at} ${both} ${force}`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([{ name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) }])
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
    const clip = `${name} at position 1`, overlay = `overlay ${name} at position 1`
    for (const p of both ? [clip, overlay] : [clip]) {
      if (p === overlay) await chooseClipAction(page, name, 'Add as overlay')
      await set(page, `Trim out point of ${p} in seconds`, 4.3); await set(page, `Trim in point of ${p} in seconds`, 1.2)
      if (p === overlay) await set(page, `Start time of ${overlay} in seconds`, 0)
      await chooseEffect(page, p, 'Pause'); await set(page, `Pause 1 position of ${p} in seconds`, Number((at - 1.2).toFixed(2))); await set(page, `Pause 1 hold of ${p} in seconds`, 0.5)
    }
    await page.evaluate((force) => Object.assign(window, { __force: force }), force)
    const d = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
    const scan = await scanExportedFrames(page, await readFile(await (await d).path()), { w: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 10)
    const w = await page.evaluate(() => { const w = window as unknown as { __c: number[]; __o: number[] }; return JSON.stringify([w.__c, w.__o]) })
    console.log('X', name, at, 'both', both, 'force', force, 'over', Math.round(scan.duration * 1000 - 3600), w)
  })
}
