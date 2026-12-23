import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { presentedExportedFrame } from './decodedFrame'
import { chooseFromFrameMenu } from './frameMenu'
import { ADD_PROGRESS_BAR, ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page

/**
 * A text overlay's *Typewriter* entrance (#1423), in the exported file and
 * in the Preview, read from the picture alone.
 *
 * The fixture is a black slate with one white title of two lines, whose
 * letters each stand apart from the next, so a letter is a run of lit
 * columns. As in text-entrance.spec.ts, a white progress bar along the
 * bottom is the clock: it says which moment an exported frame holds, and the
 * Preview is taken to that moment.
 */
const SECONDS = 7.5
const STARTS = 0.5
const ENTRANCE = 6
/**
 * Nine letters, two thirds of a second each. A quarter, half and three
 * quarters of the entrance are then in the middle of one, never within a
 * sixth of a second of the next.
 */
const FIRST_LINE = 'HIMHI'
const SECOND_LINE = 'MIHI'
const LETTERS = FIRST_LINE.length + SECOND_LINE.length
const BAR_FRACTION = 0.03
/**
 * How far a letter's edge may be from where it is in the finished text, and
 * from the other picture's, as a fraction of the frame's width. A correct
 * app gives 0; each edge is read to a whole pixel, 1/640 in the export,
 * which the codec blurs by about one more.
 */
const PLACE_TOLERANCE = 0.006

const TEXT = 'text overlay at position 1'

/** A letter's left and right edges, in fractions of the frame's width. */
type Letter = [left: number, right: number]
interface Reading {
  /** How far across the frame the bar is filled. */
  bar: number
  lines: [Letter[], Letter[]]
}

/** The bar, and the letters of the frame's upper and lower half, from a PNG of the frame. */
async function readFrame(page: Page, png: Buffer): Promise<Reading> {
  return await page.evaluate(
    async ({ base64, bar }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const { width, height } = bitmap
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, width, height)
      const lit = (x: number, y: number) => data[(y * width + x) * 4 + 1] > 127
      const barRow = height - Math.ceil((bar * height) / 2)
      let edge = 0
      for (let x = 0; x < width; x++) if (lit(x, barRow)) edge = x + 1
      // The Preview's frame has rounded corners that the panel shows through.
      const margin = Math.floor(width * 0.05)
      const letters = (top: number, bottom: number) => {
        const found: [number, number][] = []
        let from: number | null = null
        for (let x = margin; x < width - margin; x++) {
          let any = false
          for (let y = Math.floor(top * height); y < Math.floor(bottom * height) && !any; y++) any = lit(x, y)
          if (any && from === null) from = x
          if (!any && from !== null) {
            found.push([from / width, x / width])
            from = null
          }
        }
        return found
      }
      return { bar: edge / width, lines: [letters(0.05, 0.5), letters(0.5, 0.9)] as [Letter[], Letter[]] }
    },
    { base64: png.toString('base64'), bar: BAR_FRACTION },
  )
}

async function setField(page: Page, name: string, value: string) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
}

/** The slate with a title typed over it. */
async function typedTitle(page: Page, content: string) {
  // Tall, so the Preview's frame is near the export's 360 lines.
  await page.setViewportSize({ width: 1600, height: 1100 })
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  await setField(page, 'Duration of Color slate at position 1 in seconds', String(SECONDS))
  await page.getByLabel('Color of Color slate at position 1').fill('#000000')
  await chooseFromAddMenu(page, ADD_TEXT)
  await page.getByRole('textbox', { name: `Content of ${TEXT}` }).fill(content)
  await page.getByRole('textbox', { name: `Content of ${TEXT}` }).blur()
  await setField(page, `Start time of ${TEXT} in seconds`, String(STARTS))
  await setField(page, `Duration of ${TEXT} in seconds`, '10')
  await setField(page, `Size of ${TEXT} (fraction of frame height)`, '0.25')
  await page.getByRole('combobox', { name: `Entrance of ${TEXT}` }).selectOption('typewriter')
  await setField(page, `Entrance time of ${TEXT} in seconds`, String(ENTRANCE))
}

const seekTo = async (page: Page, seconds: number) =>
  // As the slider writes it: "0.90" is refused where "0.9" is taken.
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(Number(seconds.toFixed(2))))

const apart = (a: Letter[], b: Letter[]) =>
  Math.max(0, ...a.flatMap((letter, index) => letter.map((edge, side) => Math.abs(edge - b[index][side]))))

test('Typewriter shows the same letters in the export and the Preview, each where it stands in the finished text (#1423)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  await typedTitle(page, `${FIRST_LINE}\n${SECOND_LINE}`)
  await chooseFromAddMenu(page, ADD_PROGRESS_BAR)
  await setField(page, 'Progress bar thickness (percent of frame height)', String(BAR_FRACTION * 100))
  await page.getByLabel('Progress bar colour').fill('#ffffff')
  await page.getByLabel('Progress bar track colour').fill('#000000')

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile((await (await downloadPromise).path())!)
  await page.keyboard.press('Escape')

  const readings: Record<string, { time: number; export: Reading; preview: Reading }> = {}
  for (const [moment, progress] of [
    ['a quarter', 0.25],
    ['half', 0.5],
    ['three quarters', 0.75],
    ['finished', 1.1],
  ] as const) {
    const seconds = STARTS + progress * ENTRANCE
    const frame = await presentedExportedFrame(page, exported, { fromEndSeconds: SECONDS - seconds })
    await test.info().attach(`export, ${moment}`, { body: frame.png, contentType: 'image/png' })
    const fromExport = await readFrame(page, frame.png)
    const time = fromExport.bar * SECONDS
    expect(Math.abs(time - seconds), `the export's frame for ${moment}`).toBeLessThan(0.3)

    await seekTo(page, time)
    let preview: Reading | undefined
    await expect
      .poll(
        async () => {
          preview = await readFrame(page, await page.getByTestId('preview-frame').screenshot())
          return Math.abs(preview.bar * SECONDS - time)
        },
        { message: `the Preview at the export's moment, ${moment}` },
      )
      .toBeLessThan(0.03)
    readings[moment] = { time, export: fromExport, preview: preview! }
  }

  const finished = readings.finished
  let furthest = 0
  for (const [moment, reading] of Object.entries(readings)) {
    const typed = Math.min(Math.floor(((reading.time - STARTS) / ENTRANCE) * LETTERS) + 1, LETTERS)
    const [first, second] = [Math.min(typed, FIRST_LINE.length), Math.max(typed - FIRST_LINE.length, 0)]
    for (const where of ['export', 'preview'] as const) {
      const { lines } = reading[where]
      expect(lines.map((line) => line.length), `${where}, ${moment}: letters on each line`).toEqual([first, second])
      for (const index of [0, 1]) {
        const moved = apart(lines[index], finished[where].lines[index])
        const between = apart(reading.export.lines[index], reading.preview.lines[index])
        furthest = Math.max(furthest, moved, between)
        expect(moved, `${where}, ${moment}, line ${index + 1}: where the finished text has them`).toBeLessThan(PLACE_TOLERANCE)
        expect(between, `${moment}, line ${index + 1}: the export against the Preview`).toBeLessThan(PLACE_TOLERANCE)
      }
    }
  }
  console.log(
    `[${browserName}] typewriter: ${Object.entries(readings)
      .map(([moment, { time, export: { lines } }]) => `${moment} (${time.toFixed(2)} s) ${lines[0].length}+${lines[1].length}`)
      .join(', ')}; furthest ${(furthest * 640).toFixed(2)} px of 640`,
  )
})

test('a word written right to left is typed from its right end, in a saved frame as in the Preview (#1423)', async ({
  page,
  browserName,
}) => {
  // "HI", then four Hebrew letters: seven letters with the space.
  await typedTitle(page, 'HI \u05d7\u05dd\u05d4\u05ea')
  const shown = async () => (await readFrame(page, await page.getByTestId('preview-frame').screenshot())).lines[0]
  const saved = async () => {
    const downloadPromise = page.waitForEvent('download')
    await chooseFromFrameMenu(page, 'preview-save-frame')
    return (await readFrame(page, await readFile((await (await downloadPromise).path())!))).lines[0]
  }
  await seekTo(page, STARTS + ENTRANCE + 0.5)
  await expect.poll(async () => (await shown()).length).toBeGreaterThan(3)
  const whole = { preview: await shown(), saved: await saved() }
  // Four and a half sevenths in: "HI", the space and two Hebrew letters.
  await seekTo(page, STARTS + (ENTRANCE * 4.5) / 7)
  await expect(page.getByTestId('preview-text-0').locator('.preview-text-untyped')).toHaveText('\u05d4\u05ea')
  const part = { preview: await shown(), saved: await saved() }
  console.log(`[${browserName}] right to left: ${JSON.stringify({ whole, part })}`)
  for (const where of ['preview', 'saved'] as const) {
    // The first Hebrew letter is the line's last from the left, and it is
    // there before the ones to its left are.
    const [right, end] = [part[where].at(-1)!, whole[where].at(-1)!]
    expect(Math.abs(right[1] - end[1]), `${where}: typed from the right end`).toBeLessThan(PLACE_TOLERANCE)
    expect(part[where].length, `${where}: some still to come`).toBeLessThan(whole[where].length)
  }
  expect(part.saved.length).toBe(part.preview.length)
  expect(apart(part.saved, part.preview), 'the saved frame against the Preview').toBeLessThan(PLACE_TOLERANCE)
})
