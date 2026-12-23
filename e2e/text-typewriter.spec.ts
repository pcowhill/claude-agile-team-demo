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

/** How a picture part-way through the typing compares with the finished one. */
interface Compared {
  /** The stretches of lit columns over the picture's whole height: letters, or a few of them joined. */
  letters: Letter[]
  /** The share of the lit pixels that are dark in the finished text: ink of another shape, or in another place. */
  strayInk: number
}

async function compareWithFinished(page: Page, part: Buffer, whole: Buffer): Promise<Compared> {
  return await page.evaluate(
    async (pictures) => {
      const [a, b] = await Promise.all(
        pictures.map(async (base64) => {
          const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
          const canvas = document.createElement('canvas')
          canvas.width = bitmap.width
          canvas.height = bitmap.height
          const context = canvas.getContext('2d')!
          context.drawImage(bitmap, 0, 0)
          return context.getImageData(0, 0, bitmap.width, bitmap.height)
        }),
      )
      const margin = Math.floor(a.width * 0.05)
      const letters: [number, number][] = []
      let from: number | null = null
      let lit = 0
      let stray = 0
      for (let x = margin; x < a.width - margin; x++) {
        let any = false
        for (let y = margin; y < a.height - margin; y++) {
          const at = (y * a.width + x) * 4 + 1
          any ||= a.data[at] > 127
          // Well clear of the grey of an edge, which two drawings may shade differently.
          if (a.data[at] <= 170) continue
          lit++
          if (b.data[at] < 85) stray++
        }
        if (any && from === null) from = x
        if (!any && from !== null) {
          letters.push([from / a.width, x / a.width])
          from = null
        }
      }
      return { letters, strayInk: stray / lit }
    },
    [part, whole].map((png) => png.toString('base64')),
  )
}

test('beside a number or a bracket, and in Arabic, what is typed stands as the finished text has it (#1443)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  await typedTitle(page, 'A')
  const content = page.getByRole('textbox', { name: `Content of ${TEXT}` })
  const preview = page.getByTestId('preview-text-0')
  const pictures = async () => {
    const shown = await page.getByTestId('preview-frame').screenshot()
    const downloadPromise = page.waitForEvent('download')
    await chooseFromFrameMenu(page, 'preview-save-frame')
    return { preview: shown, saved: await readFile((await (await downloadPromise).path())!) }
  }
  const measured: string[] = []
  // `typed` of the text's characters show `progress` through the entrance:
  // by default, in the middle of the last one's turn.
  // The last typed Arabic letters are ones whose ink stays within their own
  // width: a reh's tip does not, and the export cuts it (`typedStretches`).
  for (const { what, text, typed, progress = (typed - 0.5) / text.length } of [
    { what: 'a Hebrew word before a number', text: '\u05d7\u05dd\u05d4\u05ea 25', typed: 3 },
    { what: 'an Arabic word before a number', text: '\u0628\u0627\u0628 25', typed: 3 },
    { what: 'a number between two Hebrew words', text: '\u05d7\u05dd 25 \u05d4\u05ea', typed: 4 },
    { what: 'a bracketed Hebrew word', text: '\u05d7\u05dd (\u05d4\u05ea)', typed: 5 },
    { what: 'an Arabic word whose letters join', text: '\u0645\u0631\u062d\u0628\u0627', typed: 3 },
    // Three letters, the second of them two characters; as four, only the lam would show here.
    { what: 'a lam and an alef, drawn as one shape', text: '\u0633\u0644\u0627\u0645', typed: 3, progress: 0.4 },
  ]) {
    await content.fill(text)
    await content.blur()
    await seekTo(page, STARTS + ENTRANCE + 0.5)
    await expect(preview).toHaveText(text)
    await expect(preview.locator('.preview-text-untyped')).toHaveCount(0)
    const whole = await pictures()
    await seekTo(page, STARTS + ENTRANCE * progress)
    await expect(preview.locator('.preview-text-untyped')).toHaveText(text.slice(typed))
    const part = await pictures()

    const read = {
      preview: await compareWithFinished(page, part.preview, whole.preview),
      saved: await compareWithFinished(page, part.saved, whole.saved),
    }
    const off = apart(read.saved.letters, read.preview.letters)
    measured.push(`${what}: ${(off * 640).toFixed(2)} px of 640, stray ${read.preview.strayInk.toFixed(4)} / ${read.saved.strayInk.toFixed(4)}`)
    for (const [name, png] of Object.entries({ ...part, 'finished-saved': whole.saved })) {
      await test.info().attach(`${what}, ${name}`, { body: png, contentType: 'image/png' })
    }
    expect.soft(read.saved.letters.length, `${what}: stretches of ink`).toBe(read.preview.letters.length)
    expect.soft(off, `${what}: the saved frame against the Preview`).toBeLessThan(PLACE_TOLERANCE)
    expect.soft(read.saved.strayInk, `${what}: ink the finished text does not have there`).toBeLessThan(0.01)
  }
  console.log(`[${browserName}] typed beside: ${measured.join('; ')}`)
})
