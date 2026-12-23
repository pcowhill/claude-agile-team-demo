import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { chooseFromFrameMenu } from './frameMenu'
import { ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page

/**
 * A text overlay stands at the same height in the exported picture as in
 * the Preview (#1437). The Preview centres the browser's line box on the
 * text's place. A canvas has no line box, so the export works out where the
 * letters stand in one (`drawTextLines`). Fonts differ in that, so each core
 * font is measured, and the Font pack face that was furthest out, on one
 * line and on two.
 *
 * Save frame draws with the export's own composer and writes a PNG, so no
 * codec stands between the drawing and the reading.
 */

const TEXT = 'text overlay at position 1'
/** A quarter of the frame's height a line, so a gap is many pixels. */
const SIZE = 0.25
/** The saved frame's height, and what the readings are in pixels of. */
const LINES = 1080

interface Extent {
  /** The letters' top and bottom edges, in fractions of the frame's height. */
  top: number
  bottom: number
}

/**
 * Where the white letters of a picture start and end. An edge is placed
 * within its row of pixels by how bright the row is. `frame` says which part
 * of the picture the frame is, in pixels down from its top.
 */
async function lettersIn(page: Page, png: Buffer, frame?: { from: number; height: number }): Promise<Extent> {
  return await page.evaluate(
    async ({ base64, frame }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const { width, height } = bitmap
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, width, height)
      // The Preview's frame has rounded corners that the panel shows through.
      const margin = Math.floor(width * 0.05)
      const rows = Array.from({ length: height }, (_, y) => {
        let brightest = 0
        for (let x = margin; x < width - margin; x++) brightest = Math.max(brightest, data[(y * width + x) * 4 + 1])
        return brightest / 255
      })
      const first = rows.findIndex((level) => level > 0.95)
      const last = rows.findLastIndex((level) => level > 0.95)
      const { from, height: tall } = frame ?? { from: 0, height }
      return { top: (first - rows[first - 1] - from) / tall, bottom: (last + 1 + rows[last + 1] - from) / tall }
    },
    { base64: png.toString('base64'), frame },
  )
}

/** The Preview's letters. Its frame starts and ends between pixels, so it is cut out with a pixel to spare. */
async function lettersInPreview(page: Page): Promise<Extent> {
  const box = (await page.getByTestId('preview-frame').boundingBox())!
  const [x, y] = [Math.floor(box.x), Math.floor(box.y)]
  const clip = { x, y, width: Math.ceil(box.width) + 1, height: Math.ceil(box.height) + 1 }
  return await lettersIn(page, await page.screenshot({ clip }), { from: box.y - y, height: box.height })
}

async function lettersInSavedFrame(page: Page): Promise<Extent> {
  const downloadPromise = page.waitForEvent('download')
  await chooseFromFrameMenu(page, 'preview-save-frame')
  return await lettersIn(page, await readFile((await (await downloadPromise).path())!))
}

test('a text stands at the same height in a saved frame as in the Preview, in each core font and a Font pack face (#1437)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  // Very large, for a Preview frame of about 1050 px. The browser lays its
  // lines out in whole CSS pixels, up to 2 px from their exact place, and in
  // a 450 px frame that alone is up to 4 px of 1080.
  await page.setViewportSize({ width: 3200, height: 2200 })
  await page.goto('./')
  // A black picture gives the frame its size. A canvas reports a font's box
  // in whole pixels, which on a slate's 360 lines is a coarser reading.
  const black = await page.evaluate((height) => {
    const canvas = document.createElement('canvas')
    canvas.width = (height * 16) / 9
    canvas.height = height
    canvas.getContext('2d')!.fillRect(0, 0, canvas.width, height)
    return canvas.toDataURL('image/png').split(',')[1]
  }, LINES)
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'black.png', mimeType: 'image/png', buffer: Buffer.from(black, 'base64') }])
  await page.getByRole('button', { name: 'Add black.png to timeline' }).click()
  await chooseFromAddMenu(page, ADD_TEXT)
  const size = page.getByRole('spinbutton', { name: `Size of ${TEXT} (fraction of frame height)` })
  await size.fill(String(SIZE))
  await size.blur()
  await chooseFromFileMenu(page, 'Plugins…')
  await page.getByRole('button', { name: 'Enable Font pack' }).click()
  await page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close' }).click()

  const apart: Record<string, number> = {}
  for (const font of ['Sans-serif', 'Serif', 'Monospace', 'Display', 'Silkscreen']) {
    await page.getByRole('combobox', { name: `Font of ${TEXT}` }).selectOption({ label: font })
    for (const [lines, content] of [
      ['one line', 'HH'],
      ['two lines', 'HH\nHH'],
    ]) {
      const field = page.getByRole('textbox', { name: `Content of ${TEXT}` })
      await field.fill(content)
      await field.blur()
      await expect.poll(() => page.getByTestId('preview-text-0').evaluate((shown) => shown.textContent)).toBe(content)
      // The pack's face downloads when it is first shown. Then two frames, for it to be painted.
      await expect
        .poll(() => page.getByTestId('preview-text-0').evaluate((shown) => document.fonts.check(`40px ${getComputedStyle(shown).fontFamily}`)))
        .toBe(true)
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const [preview, saved] = [await lettersInPreview(page), await lettersInSavedFrame(page)]
      // In pixels of the saved frame, down from where the Preview has them.
      apart[`${font}, ${lines}`] = ((saved.top + saved.bottom - preview.top - preview.bottom) / 2) * LINES
      // The same letters in both, at one size.
      const heights = [preview, saved].map(({ top, bottom }) => bottom - top)
      expect(Math.abs(heights[0] - heights[1]) * LINES, `${font}, ${lines}: the letters' height`).toBeLessThan(5)
    }
  }
  console.log(
    `[${browserName}] saved frame against the Preview, px of ${LINES}: ${Object.entries(apart)
      .map(([what, px]) => `${what} ${px.toFixed(2)}`)
      .join('; ')}`,
  )
  // 0 when the app is right. Measured under 1. The bound is the Preview's
  // grid, 2 CSS px of its 1050; the em square's middle, which the export drew
  // on before, was 18 to 22 px out in all of these but Monospace.
  for (const [what, px] of Object.entries(apart)) {
    expect(Math.abs(px), `${what}: how far from the Preview's height, in px of ${LINES}`).toBeLessThan(2)
  }
})
