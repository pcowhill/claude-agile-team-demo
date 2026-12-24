import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { chooseFromFrameMenu } from './frameMenu'
import { openPicture } from './pictureDisclosure'
import { chooseEffect, chooseRowAction } from './timelineRowMenu'
import { scanExportedFrames } from './decodedFrame'
type Page = import('@playwright/test').Page
const name = 'trim-colours.webm'
const set = async (page: Page, field: string, value: number) => {
  const input = page.getByRole('spinbutton', { name: field, exact: true })
  await input.fill(String(value)); await input.blur()
}
async function add(page: Page) {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) }])
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
}
test('handover', async ({ page }) => {
  test.setTimeout(120_000)
  await add(page)
  const a = `${name} at position 1`, b = `${name} at position 2`
  await set(page, `Trim out point of ${a} in seconds`, 2.2)
  await set(page, `Trim in point of ${a} in seconds`, 0.2)
  await chooseRowAction(page, a, 'Duplicate')
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  await chooseEffect(page, b, 'Pause')
  await set(page, `Pause 1 position of ${b} in seconds`, 0.5)
  await set(page, `Pause 1 hold of ${b} in seconds`, 0.5)
  console.log('total', await page.getByTestId('timeline-total').textContent(), await page.getByRole('list', { name: 'Sequence' }).innerText())
  await page.evaluate(() => {
    const pause = HTMLMediaElement.prototype.pause
    const log: string[] = []
    Object.assign(window, { log })
    HTMLMediaElement.prototype.pause = function () { log.push(`${Math.round(performance.now())} pause at ${this.currentTime.toFixed(4)}${this.seeking ? ' seeking' : ''}`); pause.call(this) }
    const busy = () => { const t = performance.now(); while (performance.now() - t < 60) { /* */ } setTimeout(busy, 10) }
    if (Math.random() < 0.5) { busy(); log.push('BUSY') }
  })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await readFile(await (await d).path())
  const scan = await scanExportedFrames(page, file, { whole: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 60)
  console.log('HANDOVER expected 3.5, got', scan.duration, await page.evaluate(() => (window as unknown as { log: string[] }).log.slice(-6).join(' | ')))
})

test('loopwrap', async ({ page }) => {
  await add(page)
  const position = `${name} at position 1`
  await set(page, `Trim out point of ${position} in seconds`, 2)
  await set(page, `Trim in point of ${position} in seconds`, 1.2)
  await chooseEffect(page, position, 'Pause')
  await set(page, `Pause 1 position of ${position} in seconds`, 0.2)
  await set(page, `Pause 1 hold of ${position} in seconds`, 0.5)
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  await seek.fill('0.7')
  await page.getByTestId('preview-mark-in').click()
  await seek.fill('1.2')
  await page.getByTestId('preview-mark-out').click()
  await seek.fill('0.7')
  await page.getByTestId('preview-loop').click()
  await seek.evaluate((slider: HTMLInputElement) => {
    const seen: [number, number][] = []
    Object.assign(window, { seen })
    const look = () => { requestAnimationFrame(look); seen.push([Math.round(performance.now()), Number(slider.value)]) }
    look()
  })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await page.waitForTimeout(5000)
  const seen = await page.evaluate(() => (window as unknown as { seen: [number, number][] }).seen)
  console.log('LOOP min after start', Math.min(...seen.slice(5).map(([, v]) => v)), 'frames under 0.69:', seen.slice(5).filter(([, v]) => v < 0.69).length, 'of', seen.length, JSON.stringify(seen.filter((x, i) => i > 0 && x[1] < seen[i - 1][1])))
})

test('lowfps', async ({ page }) => {
  test.setTimeout(120_000)
  const ten = 'zz-ten.webm'
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name: ten, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', ten)) }])
  await page.getByRole('button', { name: `Add ${ten} to timeline` }).click()
  const position = `${ten} at position 1`
  await set(page, `Trim out point of ${position} in seconds`, 3.5)
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${position}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${position}`).fill('#000000')
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) {
    await set(page, `Redaction region 1 ${side} of ${position} (percent)`, percent)
  }
  // The last green picture is from 2.9 s, inside the region, and stands to 3 s.
  await set(page, `Redaction region 1 end of ${position} in seconds`, 2.92)
  await set(page, `Redaction region 1 start of ${position} in seconds`, 2)
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  await seek.fill('0'); await seek.fill('2.98')
  await page.waitForTimeout(800)
  const shot = (await page.getByTestId('preview-frame').screenshot()).toString('base64')
  const savedPromise = page.waitForEvent('download')
  await chooseFromFrameMenu(page, 'preview-save-frame')
  const saved = (await readFile(await (await savedPromise).path())).toString('base64')
  const read = (b64: string) => page.evaluate(async (b) => {
    const image = new Image(); image.src = `data:image/png;base64,${b}`; await image.decode()
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height
    const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0)
    return [...context.getImageData(image.width / 2, image.height / 2, 1, 1).data.slice(0, 3)].join(',')
  }, b64)
  const preview = await read(shot), file = await read(saved)
  await chooseEffect(page, position, 'Pause')
  await set(page, `Pause 1 position of ${position} in seconds`, 2.98)
  await set(page, `Pause 1 hold of ${position} in seconds`, 0.5)
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const scan = await scanExportedFrames(page, await readFile(await (await d).path()), { whole: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 60)
  const green = scan.frames.filter(({ bands: { whole } }) => whole.g > 40).map(({ time }) => time.toFixed(2))
  console.log('LOWFPS preview', preview, 'saved', file, 'export green frames', green.length, green[0], green.at(-1), 'of', scan.frames.length)
})
