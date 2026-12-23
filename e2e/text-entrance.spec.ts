import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { presentedExportedFrame } from './decodedFrame'
import { expectNoHorizontalScroll, expectWithin } from './layout'
import { chooseRowAction } from './timelineRowMenu'
import { ADD_PROGRESS_BAR, ADD_SHAPES, ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page

/**
 * A text overlay's entrance (#1422): *Slide up* and *Pop*, in the exported
 * file and in the Preview, measured from the picture alone and at the same
 * moments.
 *
 * The fixture is a 5 s black slate with two white titles, "HH" at the left
 * sliding up and "HH" at the right popping, both entering over 3 s from
 * 0.5 s. A white progress bar (#1292) along the bottom is the clock: its
 * filled edge says which moment of the video a frame holds. An export is
 * recorded in real time, so the frame at a file time can have been drawn a
 * few frames from that sequence time; the bar in the frame says which it
 * was, and the Preview is then taken to that moment, rather than the two
 * being compared at times that only should agree.
 */
const SECONDS = 5
const STARTS = 0.5
const ENTRANCE = 3
/** A quarter of the frame's height, so a step in the picture is many pixels. */
const SIZE = 0.25
const BAR_FRACTION = 0.03

/**
 * How far the export's place and size may be from the Preview's, as a
 * fraction of the frame's height; a correct app gives 0. Each edge is read
 * to a whole pixel, 1/360 of the height in the export and near that in the
 * Preview, the codec blurs the export's by about one more, and the bar
 * places the moment to a pixel, 8 ms. Over 70 runs in CI, 40 in Firefox and
 * 30 in Chromium, the most was 1.3 px of 360 for a place and 1.4 for a size.
 * The tolerance is 3.6.
 */
const PLACE_TOLERANCE = 0.01
/** Two frames' opacity: 8-bit levels through the codec, and the 8 ms, 0.3 %. */
const OPACITY_TOLERANCE = 0.05

const text = (index: number) => `text overlay at position ${index}`

interface Title {
  /** The middle of the glyphs, in fractions of the frame's height. */
  middle: number
  /** Their height, in the same. */
  height: number
  /** How bright they are, against white. */
  opacity: number
}
interface Reading {
  /** The moment of the video the bar shows. */
  time: number
  left: Title | null
  right: Title | null
}

/** Reads the bar and both titles from a PNG of the frame, in one page read. */
async function readFrame(page: Page, png: Buffer): Promise<Reading> {
  return await page.evaluate(
    async ({ base64, bar, seconds }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const { width, height } = bitmap
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, width, height)
      const level = (x: number, y: number) => data[(y * width + x) * 4 + 1]
      const barRow = height - Math.ceil((bar * height) / 2)
      let edge = 0
      for (let x = 0; x < width; x++) if (level(x, barRow) > 127) edge = x + 1
      // Each title is alone in its half, above the bar. The Preview's frame
      // has rounded corners with the panel showing through, so the margins
      // are left out: a title at an eighth of its strength is no brighter.
      const title = (from: number, to: number) => {
        const top = Math.floor(height * 0.05)
        const bottom = Math.floor(height * 0.9)
        let peak = 0
        for (let y = top; y < bottom; y++) for (let x = from; x < to; x++) peak = Math.max(peak, level(x, y))
        if (peak < 20) return null
        let first = bottom
        let last = 0
        for (let y = top; y < bottom; y++) {
          for (let x = from; x < to; x++) {
            if (level(x, y) <= peak / 2) continue
            first = Math.min(first, y)
            last = y
            break
          }
        }
        return { middle: (first + last + 1) / 2 / height, height: (last + 1 - first) / height, opacity: peak / 255 }
      }
      const [half, margin] = [Math.floor(width / 2), Math.floor(width * 0.05)]
      return { time: (edge / width) * seconds, left: title(margin, half), right: title(half, width - margin) }
    },
    { base64: png.toString('base64'), bar: BAR_FRACTION, seconds: SECONDS },
  )
}

/**
 * Where a title's block stands: its centre, in fractions of the frame's
 * height. The middle of capital letters is not the middle of their line, by
 * a share of the type size that differs from font to font. The placed title,
 * whose centre is 0.5, says what the share is, so it is taken out at every
 * size. That a still text stands at one height in both pictures is
 * text-height.spec.ts's to measure (#1437).
 */
const centreOf = (title: Title, placed: Title) => title.middle - ((placed.middle - 0.5) * title.height) / placed.height

async function setField(page: Page, name: string, value: string) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
}

async function addTitle(page: Page, index: number, x: number, entrance: string) {
  await chooseFromAddMenu(page, ADD_TEXT)
  await page.getByRole('textbox', { name: `Content of ${text(index)}` }).fill('HH')
  await page.getByRole('textbox', { name: `Content of ${text(index)}` }).blur()
  await setField(page, `Start time of ${text(index)} in seconds`, String(STARTS))
  await setField(page, `Duration of ${text(index)} in seconds`, '10')
  await setField(page, `Centre X of ${text(index)} (0 to 1)`, String(x))
  await setField(page, `Size of ${text(index)} (fraction of frame height)`, String(SIZE))
  await page.getByRole('checkbox', { name: `Bold ${text(index)}` }).check()
  await page.getByRole('combobox', { name: `Entrance of ${text(index)}` }).selectOption(entrance)
  await setField(page, `Entrance time of ${text(index)} in seconds`, String(ENTRANCE))
}

test('Slide up rises into place as it fades in, and Pop grows past its size and back, alike in the export and the Preview (#1422)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  // Tall, so the Preview's frame is near the export's 360 lines.
  await page.setViewportSize({ width: 1600, height: 1100 })
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  await setField(page, 'Duration of Color slate at position 1 in seconds', String(SECONDS))
  await page.getByLabel('Color of Color slate at position 1').fill('#000000')
  await addTitle(page, 1, 0.25, 'slide-up')
  await addTitle(page, 2, 0.75, 'pop')
  await chooseFromAddMenu(page, ADD_PROGRESS_BAR)
  await setField(page, 'Progress bar thickness (percent of frame height)', String(BAR_FRACTION * 100))
  await page.getByLabel('Progress bar colour').fill('#ffffff')
  await page.getByLabel('Progress bar track colour').fill('#000000')

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile((await (await downloadPromise).path())!)
  await page.keyboard.press('Escape')

  const at = (progress: number) => STARTS + progress * ENTRANCE
  const moments = {
    // Early, when Pop is still small.
    early: at(0.15),
    halfway: at(0.5),
    // The top of Pop's overshoot.
    over: at(0.58),
    // Well after the entrance: every title in its place, at its size.
    placed: at(1) + 0.75,
  }
  const readings: Record<string, { export: Reading; preview: Reading }> = {}
  for (const [moment, seconds] of Object.entries(moments)) {
    const frame = await presentedExportedFrame(page, exported, { fromEndSeconds: SECONDS - seconds })
    await test.info().attach(`export, ${moment}`, { body: frame.png, contentType: 'image/png' })
    const fromExport = await readFrame(page, frame.png)
    // The frame is one near the moment asked for, or the names mean nothing.
    expect(Math.abs(fromExport.time - seconds), `the export's frame for ${moment}`).toBeLessThan(0.3)

    const seek = page.getByRole('slider', { name: 'Seek within sequence' })
    // As the slider writes it: "0.90" is refused where "0.9" is taken.
    await seek.fill(String(Number(fromExport.time.toFixed(2))))
    let preview: Reading | undefined
    await expect
      .poll(
        async () => {
          const png = await page.getByTestId('preview-frame').screenshot()
          preview = await readFrame(page, png)
          return Math.abs(preview.time - fromExport.time)
        },
        { message: `the Preview at the export's moment, ${moment}` },
      )
      .toBeLessThan(0.02)
    await test.info().attach(`preview, ${moment}`, {
      body: await page.getByTestId('preview-frame').screenshot(),
      contentType: 'image/png',
    })
    readings[moment] = { export: fromExport, preview: preview! }
  }
  console.log(`[${browserName}] text entrance: ${JSON.stringify(readings)}`)

  for (const where of ['export', 'preview'] as const) {
    const read = (moment: string) => readings[moment][where]
    const placed = read('placed')
    expect(placed.left!.opacity, `${where}: the slid title at full strength`).toBeGreaterThan(0.95)
    // Both titles share a centre and a size, so once the entrances are over
    // the two halves of the frame hold the same picture.
    expect(Math.abs(placed.left!.middle - placed.right!.middle), `${where}: both in place`).toBeLessThanOrEqual(0.003)
    expect(Math.abs(placed.left!.height - placed.right!.height), `${where}: both at size`).toBeLessThanOrEqual(0.003)
    expect(Math.abs(placed.left!.middle - 0.5), `${where}: centred on 0.5`).toBeLessThan(0.02)

    // Slide up: lower and partly see-through halfway, its size unchanged.
    const halfway = read('halfway').left!
    expect(centreOf(halfway, placed.left!) - 0.5, `${where}: below its place halfway`).toBeGreaterThan(0.03)
    expect(halfway.opacity, `${where}: see-through halfway`).toBeGreaterThan(0.35)
    expect(halfway.opacity, `${where}: see-through halfway`).toBeLessThan(0.65)
    expect(Math.abs(halfway.height - placed.left!.height), `${where}: Slide up keeps its size`).toBeLessThan(PLACE_TOLERANCE)

    // Pop: smaller early, larger for a moment, in its place throughout.
    expect(read('early').right!.height / placed.right!.height, `${where}: small early`).toBeLessThan(0.9)
    expect(read('over').right!.height / placed.right!.height, `${where}: past its size`).toBeGreaterThan(1.03)
    expect(Math.abs(centreOf(read('early').right!, placed.right!) - 0.5), `${where}: Pop stays put`).toBeLessThan(
      PLACE_TOLERANCE,
    )
  }
  for (const [moment, { export: fromExport, preview }] of Object.entries(readings)) {
    for (const side of ['left', 'right'] as const) {
      const [a, b] = [fromExport[side]!, preview[side]!]
      const { placed } = readings
      const apart = centreOf(a, placed.export[side]!) - centreOf(b, placed.preview[side]!)
      expect(Math.abs(apart), `${moment}, ${side}: the place agrees`).toBeLessThan(PLACE_TOLERANCE)
      expect(Math.abs(a.height - b.height), `${moment}, ${side}: the size agrees`).toBeLessThan(PLACE_TOLERANCE)
      expect(Math.abs(a.opacity - b.opacity), `${moment}, ${side}: the opacity agrees`).toBeLessThan(OPACITY_TOLERANCE)
    }
  }
})

for (const width of [1280, 360]) {
  test(`the Entrance menu and its time stay inside the row and the Inspector at ${width}px (#1422)`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('./')
    // Populated (development.md): a slate, a shape group, a subtitle-length
    // text and the one under test.
    await chooseFromAddMenu(page, ADD_SLATE)
    await chooseFromAddMenu(page, ADD_SHAPES)
    await chooseFromAddMenu(page, ADD_TEXT)
    await chooseFromAddMenu(page, ADD_TEXT)
    const row = page.getByRole('list', { name: 'Text overlays' }).locator('> li').nth(1)
    const entrance = `Entrance of ${text(2)}`
    /** The menu, its time and the fade-out, each inside `box`, for each entrance. */
    const check = async (scope: ReturnType<Page['locator']>, what: string) => {
      for (const choice of ['fade', 'slide-up', 'pop', 'typewriter']) {
        await scope.getByRole('combobox', { name: entrance }).selectOption(choice)
        const time = choice === 'fade' ? `Fade-in of ${text(2)} in seconds` : `Entrance time of ${text(2)} in seconds`
        for (const control of [
          scope.getByRole('combobox', { name: entrance }),
          scope.getByRole('spinbutton', { name: time }),
          scope.getByRole('spinbutton', { name: `Fade-out of ${text(2)} in seconds` }),
        ]) {
          await expectWithin(control, scope, { axis: 'x', what: `${what}, ${choice}, at ${width}px` })
        }
        // The menu and its time are one item, so a narrow row never starts a
        // line with "over", away from what it says the length of.
        const [menu, box] = await Promise.all([
          scope.getByRole('combobox', { name: entrance }).boundingBox(),
          scope.getByRole('spinbutton', { name: time }).boundingBox(),
        ])
        const middle = ({ y, height }: { y: number; height: number }) => y + height / 2
        expect(Math.abs(middle(menu!) - middle(box!)), `${what}, ${choice}: the time beside the menu`).toBeLessThanOrEqual(3)
        await expectNoHorizontalScroll(page, `${what}, ${choice}`)
      }
    }
    await check(row, 'the text row')
    await row.scrollIntoViewIfNeeded()
    await page.screenshot({ path: testInfo.outputPath(`text-row-${width}.png`) })

    await chooseRowAction(page, text(2), 'Properties')
    const inspector = page.getByRole('region', { name: 'Inspector', exact: true })
    await expect(inspector).toBeVisible()
    await check(inspector, 'the Inspector')
    await inspector.getByRole('combobox', { name: entrance }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: testInfo.outputPath(`text-inspector-${width}.png`) })
  })
}
