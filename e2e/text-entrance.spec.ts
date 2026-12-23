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
 * moments. And its exit (#1424): the same, played backwards.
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
/** For the exit's test: how long the titles show, and how long each way takes, a quarter of a second in place between. */
const SHOWN = 4.25
const EXIT = 2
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

/** A black slate for `SECONDS`, for the titles and the clock to be read against. */
async function addBackground(page: Page) {
  // Tall, so the Preview's frame is near the export's 360 lines.
  await page.setViewportSize({ width: 1600, height: 1100 })
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  await setField(page, 'Duration of Color slate at position 1 in seconds', String(SECONDS))
  await page.getByLabel('Color of Color slate at position 1').fill('#000000')
}

/** The clock: a white progress bar along the bottom of a black frame. */
async function addClock(page: Page) {
  await chooseFromAddMenu(page, ADD_PROGRESS_BAR)
  await setField(page, 'Progress bar thickness (percent of frame height)', String(BAR_FRACTION * 100))
  await page.getByLabel('Progress bar colour').fill('#ffffff')
  await page.getByLabel('Progress bar track colour').fill('#000000')
}

async function exportVideo(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile((await (await downloadPromise).path())!)
  await page.keyboard.press('Escape')
  return exported
}

/** The export's frame near `seconds`; the reading says which moment it holds. */
async function readExport(page: Page, exported: Buffer, seconds: number, moment: string): Promise<Reading> {
  const frame = await presentedExportedFrame(page, exported, { fromEndSeconds: SECONDS - seconds })
  await test.info().attach(`export, ${moment}`, { body: frame.png, contentType: 'image/png' })
  const reading = await readFrame(page, frame.png)
  // The frame is one near the moment asked for, or the names mean nothing.
  expect(Math.abs(reading.time - seconds), `the export's frame for ${moment}`).toBeLessThan(0.3)
  return reading
}

/** The Preview, taken to `seconds`. */
async function readPreview(page: Page, seconds: number, moment: string): Promise<Reading> {
  // As the slider writes it: "0.90" is refused where "0.9" is taken.
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(Number(seconds.toFixed(2))))
  let preview: Reading | undefined
  let png: Buffer | undefined
  await expect
    .poll(
      async () => {
        png = await page.getByTestId('preview-frame').screenshot()
        preview = await readFrame(page, png)
        return Math.abs(preview.time - seconds)
      },
      { message: `the Preview at ${seconds} s, ${moment}` },
    )
    .toBeLessThan(0.02)
  await test.info().attach(`preview, ${moment}`, { body: png!, contentType: 'image/png' })
  return preview!
}

async function addTitle(page: Page, index: number, x: number, entrance: string, exit?: string) {
  await chooseFromAddMenu(page, ADD_TEXT)
  await page.getByRole('textbox', { name: `Content of ${text(index)}` }).fill('HH')
  await page.getByRole('textbox', { name: `Content of ${text(index)}` }).blur()
  await setField(page, `Start time of ${text(index)} in seconds`, String(STARTS))
  // One that leaves is gone a quarter of a second before the slate ends.
  await setField(page, `Duration of ${text(index)} in seconds`, exit === undefined ? '10' : String(SHOWN))
  await setField(page, `Centre X of ${text(index)} (0 to 1)`, String(x))
  await setField(page, `Size of ${text(index)} (fraction of frame height)`, String(SIZE))
  await page.getByRole('checkbox', { name: `Bold ${text(index)}` }).check()
  await page.getByRole('combobox', { name: `Entrance of ${text(index)}` }).selectOption(entrance)
  await setField(page, `Entrance time of ${text(index)} in seconds`, String(exit === undefined ? ENTRANCE : EXIT))
  if (exit === undefined) return
  await page.getByRole('combobox', { name: `Exit of ${text(index)}` }).selectOption(exit)
  await setField(page, `Exit time of ${text(index)} in seconds`, String(EXIT))
}

test('Slide up rises into place as it fades in, and Pop grows past its size and back, alike in the export and the Preview (#1422)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  await addBackground(page)
  await addTitle(page, 1, 0.25, 'slide-up')
  await addTitle(page, 2, 0.75, 'pop')
  await addClock(page)
  const exported = await exportVideo(page)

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
    const fromExport = await readExport(page, exported, seconds, moment)
    readings[moment] = { export: fromExport, preview: await readPreview(page, fromExport.time, moment) }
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

test('Slide down and Pop leave as Slide up and Pop arrive, played backwards, in the export and the Preview (#1424)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  await addBackground(page)
  await addTitle(page, 1, 0.25, 'slide-up', 'slide-down')
  await addTitle(page, 2, 0.75, 'pop', 'pop')
  await addClock(page)
  const exported = await exportVideo(page)

  const ends = STARTS + SHOWN
  const placed = await readPreview(page, STARTS + SHOWN / 2, 'in place')
  /**
   * How much of the exit is left to run: a fifth, where Slide down is nearly
   * gone and Pop is well under its size, and three fifths, the top of Pop's
   * swell.
   */
  const readings = []
  for (const part of [0.2, 0.6]) {
    const moment = `${part} of the exit left`
    const leaving = await readExport(page, exported, ends - part * EXIT, moment)
    const left = ends - leaving.time
    readings.push({
      moment,
      left,
      leaving,
      previewLeaving: await readPreview(page, leaving.time, `${moment}, leaving`),
      // The entrance, as long after its start as that frame is before the end.
      arriving: await readPreview(page, STARTS + left, `${moment}, arriving`),
    })
  }
  console.log(`[${browserName}] text exit: ${JSON.stringify({ placed, readings })}`)

  for (const { moment, left, leaving, previewLeaving, arriving } of readings) {
    // The exit is under way: lower and see-through, and the other off its size.
    expect(left, `${moment}: during the exit`).toBeLessThan(EXIT)
    expect(centreOf(leaving.left!, placed.left!) - 0.5, `${moment}: Slide down is below its place`).toBeGreaterThan(0.02)
    expect(leaving.left!.opacity, `${moment}: Slide down is see-through`).toBeLessThan(0.75)
    expect(Math.abs(leaving.right!.height / placed.right!.height - 1), `${moment}: Pop is off its size`).toBeGreaterThan(0.02)
    for (const side of ['left', 'right'] as const) {
      const entrance = arriving[side]!
      for (const [where, { [side]: read }] of [['export', leaving], ['Preview', previewLeaving]] as const) {
        const what = `${moment}, ${side}, ${where}`
        const apart = centreOf(read!, placed[side]!) - centreOf(entrance, placed[side]!)
        expect(Math.abs(apart), `${what}: the entrance's place`).toBeLessThan(PLACE_TOLERANCE)
        expect(Math.abs(read!.height - entrance.height), `${what}: the entrance's size`).toBeLessThan(PLACE_TOLERANCE)
        expect(Math.abs(read!.opacity - entrance.opacity), `${what}: the entrance's opacity`).toBeLessThan(OPACITY_TOLERANCE)
      }
    }
  }
})

for (const width of [1280, 360]) {
  test(`the Entrance and Exit menus and their times stay inside the row and the Inspector at ${width}px (#1422, #1424)`, async ({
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
    /** Both menus and their times, each inside `box`, for each entrance with its exit. */
    const check = async (scope: ReturnType<Page['locator']>, what: string) => {
      for (const [arrives, leaves] of [['fade', 'fade'], ['slide-up', 'slide-down'], ['pop', 'pop'], ['typewriter', 'typewriter']]) {
        for (const [menuName, choice, timeName] of [
          [entrance, arrives, arrives === 'fade' ? 'Fade-in' : 'Entrance time'],
          [`Exit of ${text(2)}`, leaves, leaves === 'fade' ? 'Fade-out' : 'Exit time'],
        ]) {
          const menu = scope.getByRole('combobox', { name: menuName })
          const time = scope.getByRole('spinbutton', { name: `${timeName} of ${text(2)} in seconds` })
          await menu.selectOption(choice)
          await expect(time).toBeVisible()
          for (const control of [menu, time]) {
            await expectWithin(control, scope, { axis: 'x', what: `${what}, ${menuName}, ${choice}, at ${width}px` })
          }
          // The menu and its time are one item, so a narrow row never starts a
          // line with "over", away from what it says the length of.
          const [menuBox, timeBox] = await Promise.all([menu.boundingBox(), time.boundingBox()])
          const middle = ({ y, height }: { y: number; height: number }) => y + height / 2
          expect(
            Math.abs(middle(menuBox!) - middle(timeBox!)),
            `${what}, ${menuName}, ${choice}: the time beside the menu`,
          ).toBeLessThanOrEqual(3)
        }
        await expectNoHorizontalScroll(page, `${what}, ${arrives} and ${leaves}`)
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
