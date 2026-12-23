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

for (const [H, VW, VH] of [[360, 3200, 2200], [1080, 3200, 2200], [2160, 3200, 2200], [2160, 1600, 1100]]) test(`${H} ${VW} a text stands at the same height in a saved frame as in the Preview, in each core font and a Font pack face (#1437)`, async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  // Very large, for a Preview frame of about 1050 px: the browser lays its
  // lines out in whole CSS pixels, up to 2 px from their exact place, and on
  // a 450 px frame that alone reads as 1.3 px of the saved frame's 360.
  await page.setViewportSize({ width: VW, height: VH })
  await page.goto('./')
  const still = await page.evaluate((h) => { const c = document.createElement('canvas'); c.width = (h * 16) / 9; c.height = h; c.getContext('2d')!.fillRect(0, 0, c.width, h); return c.toDataURL('image/png').split(',')[1] }, H)
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'black.png', mimeType: 'image/png', buffer: Buffer.from(still, 'base64') }])
  await page.getByRole('button', { name: 'Add black.png to timeline' }).click()
  await chooseFromAddMenu(page, ADD_TEXT)
  const size = page.getByRole('spinbutton', { name: `Size of ${TEXT} (fraction of frame height)` })
  await size.fill(String(SIZE))
  await size.blur()
  await chooseFromFileMenu(page, 'Plugins…')
  await page.getByRole('button', { name: 'Enable Font pack' }).click()
  await page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close' }).click()

  const apart: Record<string, number> = {}
  for (const font of ['Sans-serif', 'Serif', 'Monospace', 'Display', 'Silkscreen', 'Caveat', 'Zilla Slab', 'Bebas Neue']) {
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
      apart[`${font}, ${lines}`] = ((saved.top + saved.bottom - preview.top - preview.bottom) / 2) * 360
      if (content === 'HH')
        console.log(`METRICS ${H} ${font} ` + JSON.stringify(await page.getByTestId('preview-text-0').evaluate((p, H) => {
          const pr = p.getBoundingClientRect(), px = parseFloat(getComputedStyle(p).fontSize)
          const mark = document.createElement('span')
          mark.style.cssText = 'display:inline-block;width:0;height:0'
          p.appendChild(mark)
          const base = mark.getBoundingClientRect().bottom - (pr.top + pr.height / 2)
          mark.remove()
          const c = document.createElement('canvas').getContext('2d')!
          const m = (size: number) => { c.font = `400 ${size}px ${getComputedStyle(p).fontFamily}`; const t = c.measureText('x'); return [t.fontBoundingBoxAscent, t.fontBoundingBoxDescent, (t.fontBoundingBoxAscent - t.fontBoundingBoxDescent) / 2 / size] }
          return { px, base: base / px, preview: m(px), saved: m(H / 4) }
        }, H)))
      const heights = [preview, saved].map(({ top, bottom }) => bottom - top)
      expect(Math.abs(heights[0] - heights[1]) * 360, `${font}, ${lines}: the letters' height`).toBeLessThan(1.5)
    }
  }
  console.log(
    `[${browserName} ${H} ${VW}] saved frame against the Preview, px of 360: ${Object.entries(apart)
      .map(([what, px]) => `${what} ${px.toFixed(2)}`)
      .join('; ')}`,
  )
})
