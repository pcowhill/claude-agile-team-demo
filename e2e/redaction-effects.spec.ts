import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { chooseFromFileMenu } from './fileMenu'
import { chooseFromFrameMenu } from './frameMenu'
import { openPicture } from './pictureDisclosure'
import { chooseEffect } from './timelineRowMenu'

type Page = import('@playwright/test').Page

/**
 * A redaction under a picture effect (#1479). An effect moves pixels: a
 * Glitch tears bands of the picture sideways, and a Pixelate's blocks and a
 * Blur reach past a region's edge. Given the picture without its redactions,
 * they brought what a region hides out beside it.
 *
 * These read the Preview, and a frame saved from it. What the export draws,
 * with every effect, is in `redaction-every-pixel.spec.ts`.
 */

const NAME = 'page.png'
const POSITION = `${NAME} at position 1`
const LABEL = 'label.png'
const OVERLAY = `overlay ${LABEL} at position 1`

/** A white page, 1280×720, with a small black block at its middle, or none. */
async function whitePage(page: Page, block: boolean): Promise<Buffer> {
  const url = await page.evaluate((block) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const paint = canvas.getContext('2d')!
    paint.fillStyle = '#fff'
    paint.fillRect(0, 0, 1280, 720)
    paint.fillStyle = '#000'
    if (block) paint.fillRect(608, 338, 64, 44)
    return canvas.toDataURL()
  }, block)
  return Buffer.from(url.split(',')[1], 'base64')
}

/** The darkest channel in the middle of a picture: 60 % of its width, 40 % of its height. */
async function darkest(page: Page, png: Buffer): Promise<number> {
  return await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(
      Math.round(canvas.width * 0.2), Math.round(canvas.height * 0.3),
      Math.round(canvas.width * 0.6), Math.round(canvas.height * 0.4),
    )
    let least = 255
    for (let at = 0; at < data.length; at++) if (at % 4 !== 3) least = Math.min(least, data[at])
    return least
  }, png.toString('base64'))
}

async function fill(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}

async function enableVisualEffects(page: Page) {
  await chooseFromFileMenu(page, 'Plugins…')
  const dialog = page.getByRole('dialog', { name: 'Plugins' })
  await dialog.getByRole('button', { name: 'Enable Visual effects' }).click()
  await expect(dialog.getByRole('button', { name: 'Disable Visual effects' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
}

/**
 * Covers the block with a white Solid region, 20 px of the page larger on
 * each side: 4 px on the screen, on the overlay. Firefox shrinks an image
 * with a filter that reaches 2 to 3 px of the screen past an edge, so with
 * 10 px the block left a ring of 253 round the region, with no effect at
 * all (#1479 has the measurement). With 20 it reads 255.
 */
async function hideBlock(page: Page, position: string) {
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${position}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${position}`).fill('#ffffff')
  for (const [side, percent] of Object.entries({ left: 45.9, top: 44.2, width: 8.1, height: 11.7 })) {
    await fill(page, `Redaction region 1 ${side} of ${position} (percent)`, percent)
  }
}

for (const kind of ['a clip', 'an overlay'] as const) {
  test(`the Preview and a saved frame show nothing of it either, on ${kind} (#1479)`, async ({ page }) => {
    test.setTimeout(120_000)
    // Large, so that the region's margin is 4 px on the screen on an overlay too.
    await page.setViewportSize({ width: 1600, height: 1000 })
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: NAME, mimeType: 'image/png', buffer: await whitePage(page, kind === 'a clip') },
      { name: LABEL, mimeType: 'image/png', buffer: await whitePage(page, true) },
    ])
    await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
    if (kind === 'an overlay') await chooseClipAction(page, LABEL, 'Add as overlay')
    const position = kind === 'a clip' ? POSITION : OVERLAY
    // The whole frame is read for a clip, the overlay's card for an overlay.
    const shown = page.getByTestId(kind === 'a clip' ? 'preview-frame' : 'preview-overlay-card-0')
    const preview = async () => darkest(page, await shown.screenshot())
    await expect.poll(preview, { message: 'the block, before the region' }).toBeLessThan(120)
    await hideBlock(page, position)
    await expect.poll(preview, { message: 'no effect yet' }).toBe(255)

    await enableVisualEffects(page)
    const seek = page.getByRole('slider', { name: 'Seek within sequence' })
    for (const [effect, settings] of [
      ['Glitch', { 'intensity of # (percent)': 100, 'frequency of # (percent)': 100 }],
      // 20 blocks across, so that two meet in the middle of the hidden one.
      ['Pixelate', { 'block size of # in pixels': 96 }],
    ] as const) {
      await chooseEffect(page, position, effect)
      for (const [name, value] of Object.entries(settings)) await fill(page, `${effect} 1 ${name.replace('#', position)}`, value)
      for (const time of ['0.2', '0.7', '1', '1.4']) {
        await seek.fill(time)
        // Two frames, so that what the seek changed is on the screen.
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
        expect(await preview(), `the Preview, ${effect}, ${time} s`).toBe(255)
      }
      if (kind === 'a clip') {
        const savedPromise = page.waitForEvent('download')
        await chooseFromFrameMenu(page, 'preview-save-frame')
        const saved = await readFile(await (await savedPromise).path())
        expect(await darkest(page, saved), `the saved frame, ${effect}`).toBe(255)
      }
      await page.getByRole('button', { name: `Remove ${effect.toLowerCase()} 1 from ${position}` }).click()
    }
  })
}

test('the Preview follows a video under a redaction and an effect (#1479)', async ({ page }) => {
  await page.goto('./')
  const name = 'trim-colours.webm'
  // Red up to 2 s, green from there (`trim-frames.spec.ts`).
  const buffer = await readFile(join('e2e', 'fixtures', name))
  await page.getByTestId('clip-file-input').setInputFiles([{ name, mimeType: 'video/webm', buffer }])
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  const position = `${name} at position 1`
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await enableVisualEffects(page)
  await chooseEffect(page, position, 'Blur')
  await fill(page, `Blur 1 end of ${position} in seconds`, 4)
  const picture = page.getByTestId('preview-redacted-picture')
  await expect(picture).toBeVisible()
  const colour = () =>
    picture.evaluate((element) => {
      const canvas = element as HTMLCanvasElement
      const [r, g] = canvas.getContext('2d')!.getImageData(5, 5, 1, 1).data
      return r > g + 60 ? 'red' : g > r + 60 ? 'green' : `${r}, ${g}`
    })
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  await seek.fill('1')
  await expect.poll(colour).toBe('red')
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect.poll(colour, { timeout: 15_000 }).toBe('green')
})
