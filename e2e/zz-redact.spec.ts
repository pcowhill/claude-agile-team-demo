import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { openPicture } from './pictureDisclosure'
import { chooseEffect } from './timelineRowMenu'
type Page = import('@playwright/test').Page
async function setField(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}
for (const [name, from] of [['one-a-second-sound.webm', 2.2], ['one-a-second.webm', 2.2], ['zz-ten-sound.webm', 2.82], ['zz-thirty-sound.webm', 2.94]] as const) {
  test(`redaction ${name}`, async ({ page, browserName }) => {
    test.setTimeout(90_000)
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([
      { name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) },
    ])
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
    const row = `${name} at position 1`
    await setField(page, `Trim out point of ${row} in seconds`, 4.3)
    await setField(page, `Trim in point of ${row} in seconds`, 1.2)
    await chooseEffect(page, row, 'Speed segment')
    await setField(page, `Speed segment 1 factor of ${row}`, 8)
    await setField(page, `Speed segment 1 end of ${row} in seconds`, 3.1)
    await setField(page, `Speed segment 1 start of ${row} in seconds`, Number((from - 1.2).toFixed(2)))
    await openPicture(page, row)
    await page.getByRole('button', { name: `Add a redaction region on ${row}` }).click()
    await page.getByRole('combobox', { name: `Redaction region 1 style of ${row}` }).selectOption('Solid')
    await page.getByLabel(`Redaction region 1 colour of ${row}`).fill('#000000')
    for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) {
      await setField(page, `Redaction region 1 ${side} of ${row} (percent)`, percent)
    }
    await setField(page, `Redaction region 1 end of ${row} in seconds`, 3)
    await setField(page, `Redaction region 1 start of ${row} in seconds`, 2)
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const scan = await scanExportedFrames(page, await readFile(await (await downloadPromise).path()),
      { whole: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 } }, 1 / 60)
    const green = scan.frames.filter(({ bands: { whole: { r, g, b } } }) => g > 40 && g > r + 20 && g > b + 20)
    console.log(`MEASURED ${browserName} ${name}: green in ${green.length} samples of the file at ${green.map(({ time }) => time.toFixed(2)).join(' ')}`)
    expect(scan.duration).toBeGreaterThan(1)
  })
}
