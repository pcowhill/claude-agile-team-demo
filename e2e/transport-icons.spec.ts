import { expect, test } from '@playwright/test'
import { sineWav } from './sineWav'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

/**
 * The transport's icons sit centred in their buttons (#1195, from the
 * customer's #1194: "the play icon, the pause icon, and the << and the >>
 * icons … are a little lower than what I would expect").
 *
 * Those four were text characters (▶ ⏸ ⏮ ⏭) that most text fonts lack, so
 * a fallback symbol font drew them, and its ascent and baseline placed the
 * ink: low on the customer's machine, centred in CI's Chromium. They are
 * now inline SVGs centred by the button's flex box, so no font metric
 * places them. CI cannot draw Apple's or Windows' symbol fonts, so the
 * platform is proxied: a test-only stylesheet changes what a font could
 * change (family, size, line height), and the icons must not move.
 *
 * The ink is measured from pixels: each button's screenshot, scanned for
 * rows that differ from the button's own background. The border's rows
 * and columns are left out of the scan.
 */

/** How far, in px, the ink's centre may sit from the button's centre. */
const TOLERANCE = 1

/**
 * The button's height, and the first and last rows of ink inside its
 * border, from its screenshot. A pixel is ink when its colour is far from
 * the background, which is the most common colour inside the border.
 */
async function inkRows(page: Page, button: Locator): Promise<{ centre: number; first: number; last: number }> {
  // The page's own screenshot, clipped to whole pixels around the button,
  // so the button's centre is known to a fraction of a pixel within it
  // (an element screenshot rounds a fractional box by itself).
  const box = (await button.boundingBox())!
  const top = Math.floor(box.y)
  const left = Math.floor(box.x)
  const png = await page.screenshot({
    animations: 'disabled',
    clip: { x: left, y: top, width: Math.ceil(box.x + box.width) - left, height: Math.ceil(box.y + box.height) - top },
  })
  const centre = box.y + box.height / 2 - top
  const border = await button.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      top: Math.ceil(parseFloat(style.borderTopWidth)),
      bottom: Math.ceil(parseFloat(style.borderBottomWidth)),
      left: Math.ceil(parseFloat(style.borderLeftWidth)),
      right: Math.ceil(parseFloat(style.borderRightWidth)),
    }
  })
  const rows = await page.evaluate(
    async ({ base64, border }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
      // The rounded corners and the border are not the background; one
      // more pixel in from each edge leaves the corners' antialiasing out.
      const x0 = border.left + 1
      const x1 = width - border.right - 1
      const y0 = border.top + 1
      const y1 = height - border.bottom - 1
      const counts = new Map<string, number>()
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4
          const key = `${data[i]},${data[i + 1]},${data[i + 2]}`
          counts.set(key, (counts.get(key) ?? 0) + 1)
        }
      }
      const background = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number)
      let first = -1
      let last = -1
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4
          const distance =
            Math.abs(data[i] - background[0]) + Math.abs(data[i + 1] - background[1]) + Math.abs(data[i + 2] - background[2])
          if (distance > 96) {
            if (first < 0) first = y
            last = y
            break
          }
        }
      }
      return { first, last }
    },
    { base64: png.toString('base64'), border },
  )
  return { centre, ...rows }
}

/** The ink's centre lies within TOLERANCE px of the button's centre. */
async function expectInkCentred(page: Page, button: Locator, what: string): Promise<number> {
  const { centre, first, last } = await inkRows(page, button)
  expect(first, `${what}: no ink found in its button`).toBeGreaterThanOrEqual(0)
  // Rows first..last are lit, so the ink spans first to last + 1 in px.
  const offset = (first + last + 1) / 2 - centre
  expect(
    Math.abs(offset),
    `${what}: ink rows ${first}–${last}, button centre at ${centre.toFixed(2)}, ink centre ${offset > 0 ? 'below' : 'above'} the button's by ${Math.abs(offset)} px`,
  ).toBeLessThanOrEqual(TOLERANCE)
  return offset
}

const transportButton = (page: Page, name: string) =>
  page.locator('.preview-controls').getByRole('button', { name, exact: true })

/** A slate on the timeline, so the transport renders with its jump buttons. */
async function withSequence(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  await expect(transportButton(page, 'Play preview')).toBeVisible()
}

/**
 * What a platform's symbol font could do to a line of text, done with the
 * fonts CI has: another family with other metrics, a larger size, and a
 * line height far from `normal`.
 */
const FONT_PROXY = `
  .preview-controls > button {
    font-family: 'DejaVu Serif', 'Times New Roman', serif !important;
    font-size: 17px !important;
    line-height: 2.5 !important;
  }
`

test.describe('Transport icons are centred in their buttons (#1195)', () => {
  test('at 1280×720, the sequence transport and the source transport each centre every icon', async ({ page }) => {
    await withSequence(page)
    const names = ['Play preview', 'Jump to previous cut', 'Jump to next cut', 'Mark in', 'Mark out', 'Loop playback']
    for (const name of names) await expectInkCentred(page, transportButton(page, name), name)

    // Pause, while playing. The slate is a few seconds long; the pause
    // button is measured, then pressed, before it ends.
    await transportButton(page, 'Play preview').click()
    const pause = transportButton(page, 'Pause preview')
    await expect(pause).toBeVisible()
    await expectInkCentred(page, pause, 'Pause preview')
    await pause.click()

    // The source transport: a library clip previewing.
    await page
      .getByTestId('clip-file-input')
      .setInputFiles([{ name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(20) }])
    await page.getByRole('button', { name: 'Preview tone.wav' }).click()
    const playSource = page.getByRole('button', { name: 'Play source' })
    await expect(playSource).toBeVisible()
    await expectInkCentred(page, playSource, 'Play source')
    await playSource.click()
    const pauseSource = page.getByRole('button', { name: 'Pause source' })
    await expect(pauseSource).toBeVisible()
    await expectInkCentred(page, pauseSource, 'Pause source')
    await pauseSource.click()
  })

  test('another font family, size and line height move neither the icons nor the buttons (platform proxy)', async ({
    page,
  }) => {
    await withSequence(page)
    const names = ['Play preview', 'Jump to previous cut', 'Jump to next cut', 'Loop playback']
    const heights = new Map<string, number>()
    for (const name of names) heights.set(name, (await transportButton(page, name).boundingBox())!.height)

    await page.addStyleTag({ content: FONT_PROXY })
    // The proxy reached the buttons: their computed font changed.
    await expect
      .poll(() => transportButton(page, 'Play preview').evaluate((element) => getComputedStyle(element).fontSize))
      .toBe('17px')

    for (const name of names) {
      const button = transportButton(page, name)
      await expectInkCentred(page, button, `${name} (font proxy)`)
      expect((await button.boundingBox())!.height, `${name} keeps its height under the font proxy`).toBeCloseTo(
        heights.get(name)!,
        1,
      )
    }
    await transportButton(page, 'Play preview').click()
    await expectInkCentred(page, transportButton(page, 'Pause preview'), 'Pause preview (font proxy)')
    await transportButton(page, 'Pause preview').click()

    await page
      .getByTestId('clip-file-input')
      .setInputFiles([{ name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(20) }])
    await page.getByRole('button', { name: 'Preview tone.wav' }).click()
    const playSource = page.getByRole('button', { name: 'Play source' })
    await expect(playSource).toBeVisible()
    await expectInkCentred(page, playSource, 'Play source (font proxy)')
  })
})
