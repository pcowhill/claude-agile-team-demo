import { gunzipSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { sampleExportedFrame, sampleExportedGrid } from './decodedFrame'
import type { SampleRect } from './decodedFrame'
import { chooseFromFileMenu } from './fileMenu'
import { chooseFromFrameMenu } from './frameMenu'
import { expectNoHorizontalScroll, expectWithin } from './layout'
import { ADD_SHAPES, ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page

/**
 * Shape groups (#683, the approved design #681): rectangles and ellipses
 * drawn on the output frame. The unit tests pin the drawing routine's calls;
 * these read pixels, because only a real canvas shows that the export, the
 * preview, Save frame and the GIF plugin all draw the same thing.
 *
 * The fixture is a blue colour slate, so the project composes at the 640×360
 * fallback frame and every sample point is a known pixel. Exported frames
 * are sampled from the end of the file, as the other export specs do,
 * because export overhead only ever pads the front.
 */

interface Rgb {
  r: number
  g: number
  b: number
}

const SLATE = { r: 0, g: 0, b: 204 }
const BORDER = { r: 0xe5, g: 0x39, b: 0x35 }
const GREEN = { r: 0, g: 255, b: 0 }

const group = (index = 1) => `shape group at position ${index}`
const shape = (kind: string, index: number, groupIndex = 1) =>
  `${kind} ${index} of ${group(groupIndex)}`

async function setField(page: Page, name: string, value: string): Promise<void> {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
  await expect(field).toHaveValue(value)
}

async function addShape(page: Page, groupIndex: number, kind: 'Rectangle' | 'Ellipse' | 'Arrow' | 'Badge') {
  await page.getByRole('button', { name: `Add a shape to ${group(groupIndex)}` }).click()
  await page.getByRole('menuitem', { name: kind, exact: true }).click()
}

/** A 3 s blue slate: the frame everything below is drawn on. */
async function blueSlate(page: Page): Promise<void> {
  await chooseFromAddMenu(page, ADD_SLATE)
  await setField(page, 'Duration of Color slate at position 1 in seconds', '3')
  await page.getByLabel('Color of Color slate at position 1').fill('#0000cc')
}

async function exportOnce(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadPromise
  return await readFile(await download.path())
}

/**
 * The parity fixture: one group, shown from 1.5 s to the end of the 3 s
 * slate, holding a red-bordered ellipse with a transparent centre and a
 * half-opaque green rectangle with no border.
 *
 * Geometry at 640×360: the ellipse's box is x 0.3–0.7, y 0.3–0.7, so its
 * top border is centred on (320, 108) and, at 20 px, spans y 98–118. The
 * rectangle covers x 0.05–0.25, y 0.05–0.25.
 */
async function parityFixture(page: Page): Promise<void> {
  await blueSlate(page)
  await chooseFromAddMenu(page, ADD_SHAPES)
  await setField(page, `Start time of ${group()} in seconds`, '1.5')
  await setField(page, `Duration of ${group()} in seconds`, '10')
  const ellipse = shape('Ellipse', 1)
  await setField(page, `Left edge of ${ellipse} (0 to 1)`, '0.3')
  await setField(page, `Top edge of ${ellipse} (0 to 1)`, '0.3')
  await setField(page, `Width of ${ellipse} (fraction of frame width)`, '0.4')
  await setField(page, `Height of ${ellipse} (fraction of frame height)`, '0.4')
  await setField(page, `Border thickness of ${ellipse} in pixels`, '20')
  await addShape(page, 1, 'Rectangle')
  const rectangle = shape('Rectangle', 2)
  await setField(page, `Left edge of ${rectangle} (0 to 1)`, '0.05')
  await setField(page, `Top edge of ${rectangle} (0 to 1)`, '0.05')
  await setField(page, `Width of ${rectangle} (fraction of frame width)`, '0.2')
  await setField(page, `Height of ${rectangle} (fraction of frame height)`, '0.2')
  await setField(page, `Border thickness of ${rectangle} in pixels`, '0')
  await page.getByLabel(`Fill colour of ${rectangle}`).fill('#00ff00')
  await setField(page, `Fill opacity of ${rectangle} (percent)`, '50')
}

/** The sample points, as fractions of the frame. */
const POINTS: Record<'border' | 'inside' | 'filled', SampleRect> = {
  // Centred on the ellipse's top border, well inside its 20 px.
  border: { x: 0.49, y: 104 / 360, width: 0.02, height: 8 / 360 },
  // The ellipse's centre: its transparent middle.
  inside: { x: 0.47, y: 0.47, width: 0.06, height: 0.06 },
  // The middle of the half-opaque rectangle.
  filled: { x: 0.1, y: 0.1, width: 0.1, height: 0.1 },
}

/** What a point over the slate reads once a shape colour lands at `alpha`. */
const over = (color: { r: number; g: number; b: number }, alpha: number) => ({
  r: color.r * alpha + SLATE.r * (1 - alpha),
  g: color.g * alpha + SLATE.g * (1 - alpha),
  b: color.b * alpha + SLATE.b * (1 - alpha),
})

/** Within `tolerance` per channel: lossy video moves a colour a little. */
function expectColor(
  actual: { r: number; g: number; b: number },
  expected: { r: number; g: number; b: number },
  tolerance: number,
  what: string,
): void {
  const where = `${what}: read ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)} ±${tolerance}`
  expect(Math.abs(actual.r - expected.r), where).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.g - expected.g), where).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.b - expected.b), where).toBeLessThanOrEqual(tolerance)
}

/** Averages a region of the preview's shape canvas, composited over the slate. */
async function samplePreviewShapes(page: Page, rect: SampleRect): Promise<Rgb> {
  return await page.getByTestId('preview-shapes').evaluate(
    (canvas, { rect, slate }) => {
      const element = canvas as HTMLCanvasElement
      const context = element.getContext('2d')!
      const x = Math.floor(rect.x * element.width)
      const y = Math.floor(rect.y * element.height)
      const w = Math.max(1, Math.floor(rect.width * element.width))
      const h = Math.max(1, Math.floor(rect.height * element.height))
      const data = context.getImageData(x, y, w, h).data
      let r = 0
      let g = 0
      let b = 0
      const pixels = data.length / 4
      for (let index = 0; index < data.length; index += 4) {
        const alpha = data[index + 3] / 255
        r += data[index] * alpha + slate.r * (1 - alpha)
        g += data[index + 1] * alpha + slate.g * (1 - alpha)
        b += data[index + 2] * alpha + slate.b * (1 - alpha)
      }
      return { r: r / pixels, g: g / pixels, b: b / pixels }
    },
    { rect, slate: SLATE },
  )
}

/** Decodes an image (a PNG, or a GIF's first frame) and averages a region. */
async function sampleImage(
  page: Page,
  bytes: Buffer,
  mime: string,
  rect: SampleRect,
): Promise<Rgb> {
  return await page.evaluate(
    async ({ base64, mime, rect }) => {
      const image = new Image()
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('the image failed to decode'))
        image.src = `data:${mime};base64,${base64}`
      })
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const x = Math.floor(rect.x * canvas.width)
      const y = Math.floor(rect.y * canvas.height)
      const w = Math.max(1, Math.floor(rect.width * canvas.width))
      const h = Math.max(1, Math.floor(rect.height * canvas.height))
      const data = context.getImageData(x, y, w, h).data
      let r = 0
      let g = 0
      let b = 0
      const pixels = data.length / 4
      for (let index = 0; index < data.length; index += 4) {
        r += data[index]
        g += data[index + 1]
        b += data[index + 2]
      }
      return { r: r / pixels, g: g / pixels, b: b / pixels }
    },
    { base64: bytes.toString('base64'), mime, rect },
  )
}

test('the export draws each shape where the preview and Save frame draw it, inside the group window only (#683)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await parityFixture(page)

  const exported = await exportOnce(page)
  // Inside the window: 0.5 s from the end of a 3 s sequence, past 1.5 s.
  const border = await sampleExportedFrame(page, exported, 0.5, POINTS.border)
  const inside = await sampleExportedFrame(page, exported, 0.5, POINTS.inside)
  const filled = await sampleExportedFrame(page, exported, 0.5, POINTS.filled)
  expectColor(border, BORDER, 45, 'export, on the ellipse border')
  expectColor(inside, SLATE, 30, 'export, inside the ellipse (transparent centre)')
  expectColor(filled, over(GREEN, 0.5), 40, 'export, inside the half-opaque rectangle')
  // Outside the window: near the start, where only the slate (or leading
  // padding) can be, the border point carries no red.
  const before = await sampleExportedFrame(page, exported, border.duration - 0.5, POINTS.border)
  expect(before.r, `before the window the border point reads ${JSON.stringify(before)}`).toBeLessThan(60)

  // The preview, at an instant inside the window, draws the same shapes at
  // the same points (its canvas holds the shapes alone; composited over the
  // slate here, which is what the picture beneath it shows).
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('2.5')
  await expect(page.getByTestId('preview-shapes')).toBeVisible()
  await expect
    .poll(async () => (await samplePreviewShapes(page, POINTS.border)).r, {
      message: 'the preview draws the border',
    })
    .toBeGreaterThan(180)
  const previewBorder = await samplePreviewShapes(page, POINTS.border)
  const previewInside = await samplePreviewShapes(page, POINTS.inside)
  const previewFilled = await samplePreviewShapes(page, POINTS.filled)
  expectColor(previewBorder, border, 45, 'preview vs export, on the border')
  expectColor(previewInside, inside, 30, 'preview vs export, inside the ellipse')
  expectColor(previewFilled, filled, 40, 'preview vs export, inside the rectangle')
  // Before the window the preview draws no shapes at all.
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0.5')
  await expect(page.getByTestId('preview-shapes')).toHaveCount(0)

  // Save frame at 2.5 s: the PNG is composed by the export's own routine,
  // and lossless, so it reads the same points against the export.
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('2.5')
  const downloadPromise = page.waitForEvent('download')
  await chooseFromFrameMenu(page, 'preview-save-frame')
  const png = await readFile(await (await downloadPromise).path())
  expectColor(await sampleImage(page, png, 'image/png', POINTS.border), BORDER, 20, 'PNG, on the border')
  expectColor(await sampleImage(page, png, 'image/png', POINTS.inside), SLATE, 10, 'PNG, inside')
  expectColor(
    await sampleImage(page, png, 'image/png', POINTS.filled),
    over(GREEN, 0.5),
    10,
    'PNG, inside the rectangle',
  )
})

/**
 * The arrow fixture (#684): one group from 1.5 s on the 3 s blue slate,
 * holding only a red arrow from (0.2, 0.5) to (0.8, 0.5), 20 px thick, head
 * at the tip at the medium size.
 *
 * Geometry at 640×360: the shaft runs along y = 180 from x = 128, 20 px
 * thick (y 170–190). The head is 4.5 × 20 = 90 px long, from its base at
 * x = 422 to the tip at x = 512, and 90 px wide at its base, so at x = 470
 * it spans y 159–201: wider than the shaft.
 */
async function arrowFixture(page: Page): Promise<void> {
  await blueSlate(page)
  await chooseFromAddMenu(page, ADD_SHAPES)
  await setField(page, `Start time of ${group()} in seconds`, '1.5')
  await setField(page, `Duration of ${group()} in seconds`, '10')
  await addShape(page, 1, 'Arrow')
  await page.getByRole('button', { name: `Remove ${shape('Ellipse', 1)}` }).click()
  const arrow = shape('Arrow', 1)
  await setField(page, `Tail x of ${arrow} (0 to 1)`, '0.2')
  await setField(page, `Tail y of ${arrow} (0 to 1)`, '0.5')
  await setField(page, `Tip x of ${arrow} (0 to 1)`, '0.8')
  await setField(page, `Tip y of ${arrow} (0 to 1)`, '0.5')
  await setField(page, `Border thickness of ${arrow} in pixels`, '20')
  await expect(page.getByRole('combobox', { name: `Arrow heads of ${arrow}` })).toHaveValue('tip')
}

const ARROW_POINTS: Record<'shaft' | 'head' | 'beyond', SampleRect> = {
  // On the shaft, well inside its 20 px.
  shaft: { x: 248 / 640, y: 176 / 360, width: 16 / 640, height: 8 / 360 },
  // Inside the head, 12–18 px off the axis: outside the shaft's 10 px
  // half-width, so only the head's triangle can colour it.
  head: { x: 466 / 640, y: 162 / 360, width: 8 / 640, height: 6 / 360 },
  // Just beyond the tip, on the axis: the arrow ends at x = 512.
  beyond: { x: 522 / 640, y: 176 / 360, width: 10 / 640, height: 8 / 360 },
}

test('an arrow draws its shaft and head in the border colour and stops at the tip, in the export, preview and Save frame (#684)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await arrowFixture(page)

  const exported = await exportOnce(page)
  const shaft = await sampleExportedFrame(page, exported, 0.5, ARROW_POINTS.shaft)
  const head = await sampleExportedFrame(page, exported, 0.5, ARROW_POINTS.head)
  const beyond = await sampleExportedFrame(page, exported, 0.5, ARROW_POINTS.beyond)
  expectColor(shaft, BORDER, 45, 'export, on the shaft')
  expectColor(head, BORDER, 45, "export, inside the head's triangle")
  expectColor(beyond, SLATE, 30, 'export, just beyond the tip')

  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('2.5')
  await expect(page.getByTestId('preview-shapes')).toBeVisible()
  await expect
    .poll(async () => (await samplePreviewShapes(page, ARROW_POINTS.shaft)).r, {
      message: 'the preview draws the shaft',
    })
    .toBeGreaterThan(180)
  expectColor(await samplePreviewShapes(page, ARROW_POINTS.shaft), shaft, 45, 'preview vs export, shaft')
  expectColor(await samplePreviewShapes(page, ARROW_POINTS.head), head, 45, 'preview vs export, head')
  expectColor(await samplePreviewShapes(page, ARROW_POINTS.beyond), beyond, 30, 'preview vs export, beyond the tip')

  const downloadPromise = page.waitForEvent('download')
  await chooseFromFrameMenu(page, 'preview-save-frame')
  const png = await readFile(await (await downloadPromise).path())
  expectColor(await sampleImage(page, png, 'image/png', ARROW_POINTS.shaft), BORDER, 20, 'PNG, on the shaft')
  expectColor(await sampleImage(page, png, 'image/png', ARROW_POINTS.head), BORDER, 20, 'PNG, inside the head')
  expectColor(await sampleImage(page, png, 'image/png', ARROW_POINTS.beyond), SLATE, 10, 'PNG, beyond the tip')

  // A line (no head): the same off-axis point is no longer coloured.
  await page.getByRole('combobox', { name: `Arrow heads of ${shape('Arrow', 1)}` }).selectOption('none')
  await expect
    .poll(async () => (await samplePreviewShapes(page, ARROW_POINTS.head)).r, {
      message: "a line has no head's triangle to colour the off-axis point",
    })
    .toBeLessThan(30)
  expectColor(await samplePreviewShapes(page, ARROW_POINTS.shaft), BORDER, 45, 'a line still draws its shaft')
})

/**
 * The line-style fixture (#688), all 16 px thick at 640×360:
 * - a dashed rectangle, x 0.1–0.9 (64–576 px), y 0.1–0.3: its top border is
 *   centred on y = 36;
 * - a dotted rectangle with the same box at y 0.7–0.9: top border on y = 252;
 * - a dashed arrow along y = 0.5 (180 px) from x 64 to its tip at 576. Its
 *   medium head is 4.5 × 16 = 72 px long, so the shaft ends at x = 504.
 */
async function lineStyleFixture(page: Page): Promise<void> {
  await blueSlate(page)
  await chooseFromAddMenu(page, ADD_SHAPES)
  await setField(page, `Start time of ${group()} in seconds`, '1.5')
  await setField(page, `Duration of ${group()} in seconds`, '10')
  await addShape(page, 1, 'Rectangle')
  await addShape(page, 1, 'Rectangle')
  await addShape(page, 1, 'Arrow')
  await page.getByRole('button', { name: `Remove ${shape('Ellipse', 1)}` }).click()
  const boxes: [string, string, string][] = [
    [shape('Rectangle', 1), '0.1', 'dashed'],
    [shape('Rectangle', 2), '0.7', 'dotted'],
  ]
  for (const [name, top, lineStyle] of boxes) {
    await setField(page, `Left edge of ${name} (0 to 1)`, '0.1')
    await setField(page, `Top edge of ${name} (0 to 1)`, top)
    await setField(page, `Width of ${name} (fraction of frame width)`, '0.8')
    await setField(page, `Height of ${name} (fraction of frame height)`, '0.2')
    await setField(page, `Border thickness of ${name} in pixels`, '16')
    await page.getByRole('combobox', { name: `Line style of ${name}` }).selectOption(lineStyle)
  }
  const arrow = shape('Arrow', 3)
  await setField(page, `Tail x of ${arrow} (0 to 1)`, '0.1')
  await setField(page, `Tail y of ${arrow} (0 to 1)`, '0.5')
  await setField(page, `Tip x of ${arrow} (0 to 1)`, '0.9')
  await setField(page, `Tip y of ${arrow} (0 to 1)`, '0.5')
  await setField(page, `Border thickness of ${arrow} in pixels`, '16')
  await page.getByRole('combobox', { name: `Line style of ${arrow}` }).selectOption('dashed')
}

/** A run of one class along a sampled row: border (`true`) or slate. */
interface Run {
  border: boolean
  start: number
  length: number
}

/** A row of 1 px cells classified by red, which the border has and the slate lacks. */
function runsOf(cells: { r: number }[]): Run[] {
  const runs: Run[] = []
  cells.forEach((cell, x) => {
    const border = cell.r > 0xe5 / 2
    const last = runs[runs.length - 1]
    if (last !== undefined && last.border === border) last.length += 1
    else runs.push({ border, start: x, length: 1 })
  })
  return runs
}

test('a dashed or dotted border alternates border and slate along its edge, and a dashed arrow keeps a solid head (#688)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await lineStyleFixture(page)
  const exported = await exportOnce(page)
  const THICKNESS = 16
  /** One row of 640 one-pixel cells, 4 px tall, centred on `y` px. */
  const row = async (y: number) =>
    runsOf(
      (await sampleExportedGrid(page, exported, 0.5, { x: 0, y: (y - 2) / 360, width: 1, height: 4 / 360 }, 640, 1))
        .cells[0],
    )
  // The runs between the corners: the first and last border runs meet the
  // side borders, so only those between them have a known length.
  const interior = (runs: Run[]) => {
    const border = runs.filter((run) => run.border)
    const first = runs.indexOf(border[0])
    const last = runs.indexOf(border[border.length - 1])
    return runs.slice(first + 1, last)
  }
  // Lossy video softens each edge of a run by a pixel or two, and the
  // classification splits a softened edge at half the border's red, so a
  // run may read up to ±5 px (0.3 of the thickness) from its drawn length.
  const TOLERANCE = 5
  const expectRuns = (runs: Run[], dash: number, gap: number, what: string) => {
    const where = `${what}: ${JSON.stringify(runs.map((run) => `${run.border ? 'B' : '-'}${run.length}`))}`
    expect(runs.filter((run) => run.border).length, where).toBeGreaterThanOrEqual(3)
    expect(runs.filter((run) => !run.border).length, where).toBeGreaterThanOrEqual(3)
    for (const run of runs) {
      expect(Math.abs(run.length - (run.border ? dash : gap) * THICKNESS), where).toBeLessThanOrEqual(TOLERANCE)
    }
  }
  const dashed = interior(await row(36))
  const dotted = interior(await row(252))
  // Dashes 3 thicknesses on 2 off (48/32 px); dots 1 on 1 (16/16 px).
  expectRuns(dashed, 3, 2, 'the dashed top edge')
  expectRuns(dotted, 1, 1, 'the dotted top edge')

  // The arrow's axis: a dashed shaft from x 64, then the head, solid from
  // its base at 504 to the tip at 576 — longer than any dash could be.
  const axis = (await row(180)).filter((run) => run.start >= 60 && run.start < 600)
  const where = JSON.stringify(axis.map((run) => `${run.border ? 'B' : '-'}${run.start}+${run.length}`))
  const head = axis.filter((run) => run.border).pop()!
  expect(Math.abs(head.start + head.length - 576), `the head ends at the tip: ${where}`).toBeLessThanOrEqual(TOLERANCE)
  expect(head.length, `the head is solid for its 72 px: ${where}`).toBeGreaterThanOrEqual(72 - TOLERANCE)
  const shaft = axis.filter((run) => run.start + run.length <= head.start)
  expect(shaft.filter((run) => !run.border).length, `the shaft has gaps: ${where}`).toBeGreaterThanOrEqual(4)
  expectRuns(shaft.slice(1, -1), 3, 2, 'the dashed shaft')
})

test('shapes draw below text, and the later-starting of two overlapping groups is on top (#683)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await blueSlate(page)

  // Group 1, added first but starting at 1 s: a red box. Group 2, added
  // second but starting at 0 s: a green box under the red one, and a black
  // box on the right. List order and start order disagree, so the sample
  // below tells the stacking rule (later start on top, #681 §4) from add
  // order.
  await chooseFromAddMenu(page, ADD_SHAPES)
  await setField(page, `Start time of ${group(1)} in seconds`, '1')
  await setField(page, `Duration of ${group(1)} in seconds`, '10')
  await addShape(page, 1, 'Rectangle')
  await page.getByRole('button', { name: `Remove ${shape('Ellipse', 1, 1)}` }).click()
  await chooseFromAddMenu(page, ADD_SHAPES)
  await setField(page, `Start time of ${group(2)} in seconds`, '0')
  await setField(page, `Duration of ${group(2)} in seconds`, '10')
  await addShape(page, 2, 'Rectangle')
  await addShape(page, 2, 'Rectangle')
  await page.getByRole('button', { name: `Remove ${shape('Ellipse', 1, 2)}` }).click()
  for (const [name, x, y, w, h, fill] of [
    [shape('Rectangle', 1, 1), '0.05', '0.3', '0.35', '0.4', '#ff0000'],
    [shape('Rectangle', 1, 2), '0.05', '0.3', '0.35', '0.4', '#00ff00'],
    [shape('Rectangle', 2, 2), '0.55', '0.2', '0.4', '0.6', '#000000'],
  ] as const) {
    await setField(page, `Left edge of ${name} (0 to 1)`, x)
    await setField(page, `Top edge of ${name} (0 to 1)`, y)
    await setField(page, `Width of ${name} (fraction of frame width)`, w)
    await setField(page, `Height of ${name} (fraction of frame height)`, h)
    await setField(page, `Border thickness of ${name} in pixels`, '0')
    await page.getByLabel(`Fill colour of ${name}`).fill(fill)
    await setField(page, `Fill opacity of ${name} (percent)`, '100')
  }

  // White text centred on the black box, a quarter of the frame tall.
  await chooseFromAddMenu(page, ADD_TEXT)
  await setField(page, 'Duration of text overlay at position 1 in seconds', '10')
  await setField(page, 'Centre X of text overlay at position 1 (0 to 1)', '0.75')
  await setField(page, 'Size of text overlay at position 1 (fraction of frame height)', '0.25')

  const exported = await exportOnce(page)
  const boxCentre = { x: 0.15, y: 0.45, width: 0.15, height: 0.1 }
  expectColor(
    await sampleExportedFrame(page, exported, 0.5, boxCentre),
    { r: 255, g: 0, b: 0 },
    50,
    'the later-starting red box is on top of the green one',
  )

  // The text is drawn over the black box: whitish pixels inside the box.
  // Were the shapes drawn above the text, the box would read solid black.
  const textRegion = { x: 0.6, y: 0.4, width: 0.3, height: 0.2 }
  const sample = await sampleExportedFrame(page, exported, 0.5, textRegion)
  // A solid black box averages near 0; white glyphs over part of it lift
  // every channel together.
  expect(
    Math.min(sample.r, sample.g, sample.b),
    `the text region over the black box reads ${JSON.stringify(sample)}`,
  ).toBeGreaterThan(25)
})

/**
 * The badge fixture (#689): one badge alone in a group shown from 1.5 s,
 * centred on the 640×360 frame, 120 px across (radius 60), showing 7 in
 * white on the default red disc.
 */
async function badgeFixture(page: Page): Promise<void> {
  await blueSlate(page)
  await chooseFromAddMenu(page, ADD_SHAPES)
  await setField(page, `Start time of ${group()} in seconds`, '1.5')
  await setField(page, `Duration of ${group()} in seconds`, '10')
  await addShape(page, 1, 'Badge')
  await page.getByRole('button', { name: `Remove ${shape('Ellipse', 1)}` }).click()
  const badge = shape('Badge', 1)
  await setField(page, `Centre X of ${badge} (0 to 1)`, '0.5')
  await setField(page, `Centre Y of ${badge} (0 to 1)`, '0.5')
  await setField(page, `Diameter of ${badge} in pixels`, '120')
  await setField(page, `Number of ${badge}`, '7')
}

/**
 * Where the digit's stroke is thickest, from a **rendered reference**
 * rather than a guess (#689's criterion): the same digit, in the same font
 * string at the same size and place as the badge draws it, set alone on a
 * 640×360 canvas in this browser, which resolves the font stack to the same
 * face the export does. Returns the pixel whose surrounding square of fully
 * inked pixels is largest — the middle of the stroke — and that square's
 * half-side, so a sample there stays on the digit.
 */
async function digitInterior(page: Page): Promise<{ x: number; y: number; reach: number }> {
  return await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 360
    const context = canvas.getContext('2d')!
    // badgeFont(72) in src/lib/shapes.ts: one digit is 0.6 of the 120 px
    // diameter, on the alphabetic baseline BADGE_DIGIT_DROP (0.358) of the
    // font size below the centre.
    context.font = '700 72px Arial, Helvetica, sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'alphabetic'
    context.fillStyle = '#ffffff'
    context.fillText('7', 320, 180 + 72 * 0.358)
    const alpha = context.getImageData(0, 0, 640, 360).data
    const inked = (x: number, y: number) => alpha[(y * 640 + x) * 4 + 3] === 255
    let best = { x: 0, y: 0, reach: -1 }
    for (let y = 120; y < 240; y++) {
      for (let x = 260; x < 380; x++) {
        let reach = 0
        grow: while (reach < 12) {
          const next = reach + 1
          for (let dy = -next; dy <= next; dy++) {
            for (let dx = -next; dx <= next; dx++) {
              if (!inked(x + dx, y + dy)) break grow
            }
          }
          reach = next
        }
        if (inked(x, y) && reach > best.reach) best = { x, y, reach }
      }
    }
    return best
  })
}

test('an exported badge shows its fill at the disc edge and its number colour inside the digit (#689)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await badgeFixture(page)
  const interior = await digitInterior(page)
  // A bold 72 px digit's stroke is several pixels wide in every engine.
  expect(interior.reach, `the reference digit's widest point: ${JSON.stringify(interior)}`).toBeGreaterThanOrEqual(2)

  const exported = await exportOnce(page)
  // 0.5 s from the end of the 3 s slate: 2.5 s, inside the group's window.
  // Just inside the disc's left edge (x 260–380), level with its centre and
  // clear of the digit, which sits within x 300–340.
  const edge = await sampleExportedFrame(page, exported, 0.5, {
    x: 264 / 640,
    y: 176 / 360,
    width: 6 / 640,
    height: 8 / 360,
  })
  expectColor(edge, BORDER, 45, "export, just inside the badge's edge (its fill)")
  // A 3×3 square at the reference's thickest point of the digit.
  const digit = await sampleExportedFrame(page, exported, 0.5, {
    x: (interior.x - 1) / 640,
    y: (interior.y - 1) / 360,
    width: 3 / 640,
    height: 3 / 360,
  })
  expectColor(digit, { r: 255, g: 255, b: 255 }, 60, `export, inside the digit at ${interior.x}, ${interior.y}`)
  // Outside the disc, the slate.
  const outside = await sampleExportedFrame(page, exported, 0.5, {
    x: 240 / 640,
    y: 176 / 360,
    width: 8 / 640,
    height: 8 / 360,
  })
  expectColor(outside, SLATE, 30, 'export, just outside the badge')
  // The readings, so each engine's CI log carries its own measurement.
  const round = (rgb: Rgb) => [rgb.r, rgb.g, rgb.b].map((value) => Math.round(value)).join(',')
  console.log(
    `[${browserName}] badge: digit interior ${interior.x},${interior.y} (reach ${interior.reach}); ` +
      `export edge ${round(edge)}, digit ${round(digit)}, outside ${round(outside)}`,
  )

  // The preview draws the same disc: its edge reads the fill.
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('2.5')
  await expect(page.getByTestId('preview-shapes')).toBeVisible()
  await expect
    .poll(async () => (await samplePreviewShapes(page, { x: 264 / 640, y: 176 / 360, width: 6 / 640, height: 8 / 360 })).r, {
      message: "the preview draws the badge's disc",
    })
    .toBeGreaterThan(180)
})

/**
 * The draw-on fixture (#690): a group from 1.5 s to the end of the 3 s
 * slate, entering by *Draw on* over 1 s, holding
 * - an arrow along y = 0.8 (288 px) from x 128 to its tip at 512, 20 px
 *   thick: its head is 90 px long, so its shaft runs x 128–422;
 * - an ellipse in the box x 0.35–0.65, y 0.1–0.6 (x 224–416, y 36–216),
 *   with a 16 px border and no fill.
 *
 * Halfway through the draw-on (2.0 s, one second before the end) the shaft
 * has grown to x 275 and the ellipse's border has been traced from its top
 * through its right side to its bottom.
 */
async function drawOnFixture(page: Page): Promise<void> {
  await blueSlate(page)
  await chooseFromAddMenu(page, ADD_SHAPES)
  await setField(page, `Start time of ${group()} in seconds`, '1.5')
  await setField(page, `Duration of ${group()} in seconds`, '10')
  const ellipse = shape('Ellipse', 1)
  await setField(page, `Left edge of ${ellipse} (0 to 1)`, '0.35')
  await setField(page, `Top edge of ${ellipse} (0 to 1)`, '0.1')
  await setField(page, `Width of ${ellipse} (fraction of frame width)`, '0.3')
  await setField(page, `Height of ${ellipse} (fraction of frame height)`, '0.5')
  await setField(page, `Border thickness of ${ellipse} in pixels`, '16')
  await addShape(page, 1, 'Arrow')
  const arrow = shape('Arrow', 2)
  await setField(page, `Tail x of ${arrow} (0 to 1)`, '0.2')
  await setField(page, `Tail y of ${arrow} (0 to 1)`, '0.8')
  await setField(page, `Tip x of ${arrow} (0 to 1)`, '0.8')
  await setField(page, `Tip y of ${arrow} (0 to 1)`, '0.8')
  await setField(page, `Border thickness of ${arrow} in pixels`, '20')
  await page.getByRole('combobox', { name: `Entrance of ${group()}` }).selectOption('draw-on')
  // A group with no fade-in to carry over draws on over a second.
  await expect(page.getByRole('spinbutton', { name: `Draw-on time of ${group()} in seconds` })).toHaveValue('1')
}

/** Sample points for the draw-on fixture, on the arrow's axis and the ellipse's border line. */
const DRAW_ON_POINTS: Record<'quarter' | 'threeQuarters' | 'head' | 'top' | 'right' | 'bottomLeft', SampleRect> = {
  // 25 % and 75 % along the shaft (x 128–422): x 201.5 and 348.5.
  quarter: { x: 197 / 640, y: 284 / 360, width: 10 / 640, height: 8 / 360 },
  threeQuarters: { x: 344 / 640, y: 284 / 360, width: 10 / 640, height: 8 / 360 },
  // Inside the head, off the shaft's 10 px half-width: only the head colours it.
  head: { x: 466 / 640, y: 272 / 360, width: 8 / 640, height: 4 / 360 },
  // The ellipse's border line (centre 320, 126; radii 96, 90) at its top,
  // its right, and its bottom-left, 3π/4 round from the right. The trace
  // starts exactly at the top with a square end, so the top's sample sits
  // just clockwise of it (x 326–334), where the border has been drawn.
  top: { x: 326 / 640, y: 33 / 360, width: 8 / 640, height: 6 / 360 },
  right: { x: 413 / 640, y: 122 / 360, width: 6 / 640, height: 8 / 360 },
  bottomLeft: { x: 249 / 640, y: 187 / 360, width: 6 / 640, height: 6 / 360 },
}

test('a Draw on entrance grows an arrow from its tail and traces an ellipse from its top, then draws them whole (#690)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await drawOnFixture(page)

  const exported = await exportOnce(page)
  // Halfway through the draw-on: 2.0 s, one second before the end.
  const halfway = async (point: SampleRect) => await sampleExportedFrame(page, exported, 1, point)
  expectColor(await halfway(DRAW_ON_POINTS.quarter), BORDER, 45, 'halfway, 25 % along the shaft')
  expectColor(await halfway(DRAW_ON_POINTS.threeQuarters), SLATE, 30, 'halfway, 75 % along the shaft')
  expectColor(await halfway(DRAW_ON_POINTS.head), SLATE, 30, 'halfway, where the head will be')
  expectColor(await halfway(DRAW_ON_POINTS.top), BORDER, 45, "halfway, the ellipse's top")
  expectColor(await halfway(DRAW_ON_POINTS.right), BORDER, 45, "halfway, the ellipse's right")
  expectColor(await halfway(DRAW_ON_POINTS.bottomLeft), SLATE, 30, "halfway, the ellipse's bottom-left")

  // After the draw-on (2.8 s): everything, head included, as with no entrance.
  const after = async (point: SampleRect) => await sampleExportedFrame(page, exported, 0.2, point)
  for (const name of ['quarter', 'threeQuarters', 'head', 'top', 'right', 'bottomLeft'] as const) {
    expectColor(await after(DRAW_ON_POINTS[name]), BORDER, 45, `after the draw-on, ${name}`)
  }

  // The preview draws through the same routine: halfway, the same split.
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('2')
  await expect
    .poll(async () => (await samplePreviewShapes(page, DRAW_ON_POINTS.quarter)).r, {
      message: 'the preview has drawn the first part of the shaft',
    })
    .toBeGreaterThan(180)
  expectColor(await samplePreviewShapes(page, DRAW_ON_POINTS.threeQuarters), SLATE, 30, 'preview, 75 % along the shaft')
  expectColor(await samplePreviewShapes(page, DRAW_ON_POINTS.bottomLeft), SLATE, 30, "preview, the ellipse's bottom-left")
})

test('the GIF plugin draws shape groups too (#683)', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await chooseFromFileMenu(page, 'Plugins…')
  await page.getByRole('button', { name: 'Enable GIF export' }).click()
  await expect(page.getByRole('button', { name: 'Disable GIF export' })).toBeVisible()
  await page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close' }).click()

  await blueSlate(page)
  await setField(page, 'Duration of Color slate at position 1 in seconds', '1')
  await chooseFromAddMenu(page, ADD_SHAPES)
  await setField(page, `Duration of ${group()} in seconds`, '10')
  const ellipse = shape('Ellipse', 1)
  // A large solid-red ellipse in the middle: the first GIF frame carries it.
  await setField(page, `Left edge of ${ellipse} (0 to 1)`, '0.25')
  await setField(page, `Top edge of ${ellipse} (0 to 1)`, '0.25')
  await setField(page, `Width of ${ellipse} (fraction of frame width)`, '0.5')
  await setField(page, `Height of ${ellipse} (fraction of frame height)`, '0.5')
  await page.getByLabel(`Fill colour of ${ellipse}`).fill('#ff0000')
  await setField(page, `Fill opacity of ${ellipse} (percent)`, '100')

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('radio', { name: 'Animated GIF' }).check()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const gif = await readFile(await (await downloadPromise).path())
  // An Image decodes a GIF's first frame; the group covers it from 0 s.
  const middle = await sampleImage(page, gif, 'image/gif', { x: 0.45, y: 0.45, width: 0.1, height: 0.1 })
  const corner = await sampleImage(page, gif, 'image/gif', { x: 0.02, y: 0.02, width: 0.08, height: 0.08 })
  expectColor(middle, { r: 255, g: 0, b: 0 }, 50, 'GIF, inside the red ellipse')
  expectColor(corner, SLATE, 50, 'GIF, outside the ellipse')
})

test('an arrow end typed onto the other end stays, with a note inside the row at 360px, and a save meanwhile opens (#706)', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 360, height: 900 })
  // Saving downloads, as save.spec.ts's first test does.
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await page.goto('./')
  // Populated (development.md): a slate and a group holding an arrow.
  await blueSlate(page)
  await chooseFromAddMenu(page, ADD_SHAPES)
  await addShape(page, 1, 'Arrow')
  const name = shape('Arrow', 2)
  const arrow = page.getByRole('listitem', { name })
  // A new arrow runs (0.35, 0.5) → (0.65, 0.5). Tip x 0.35 puts the tip on
  // the tail: the field keeps 0.35 (setField asserts it), and a note says why.
  await setField(page, `Tip x of ${name} (0 to 1)`, '0.35')
  const note = arrow.getByRole('note')
  await expect(note).toContainText('The tail and tip are at the same point')
  const row = page.getByRole('list', { name: 'Shape groups' }).locator('> li').first()
  await expectWithin(note, arrow, { axis: 'x', what: 'the zero-length note' })
  await expectWithin(arrow, row, { axis: 'x', what: 'the arrow with its note' })
  // A note that widened its row would widen the timeline with it, so only
  // the column's own scroll can see that (as in the layout test below).
  await expectNoHorizontalScroll(page, 'with the zero-length note showing')
  await arrow.screenshot({ path: testInfo.outputPath('arrow-zero-length-note-360.png') })

  // A save now writes the arrow as it was, not the draft, and it opens.
  await chooseFromFileMenu(page, 'Save As…')
  const modeDialog = page.getByRole('dialog', { name: 'Save project' })
  await modeDialog.getByRole('radio', { name: 'Store references only' }).check()
  const downloadPromise = page.waitForEvent('download')
  await modeDialog.getByRole('button', { name: 'Save…' }).click()
  const projectBytes = await readFile((await (await downloadPromise).path())!)
  const saved = JSON.parse(gunzipSync(projectBytes).toString('utf8'))
  expect(saved.timeline.shapeGroups[0].shapes[1]).toMatchObject({ kind: 'arrow', tailX: 0.35, tipX: 0.65 })

  // Tip y 0.8 gives the arrow a length: both ends apply, and the note goes.
  await setField(page, `Tip y of ${name} (0 to 1)`, '0.8')
  await expect(note).toHaveCount(0)
  await expect(page.getByRole('spinbutton', { name: `Tip x of ${name} (0 to 1)`, exact: true })).toHaveValue('0.35')

  // The file saved while the draft showed opens, with the arrow it held.
  // (The unsaved-changes question belongs to File ▾ › Open Project…; the
  // input itself opens directly, as in open.spec.ts.)
  await page
    .getByTestId('project-file-input')
    .setInputFiles([{ name: 'arrow.bvep', mimeType: 'application/gzip', buffer: projectBytes }])
  await expect(page.getByRole('spinbutton', { name: `Tip x of ${name} (0 to 1)`, exact: true })).toHaveValue('0.65')
  await expect(page.getByRole('spinbutton', { name: `Tip y of ${name} (0 to 1)`, exact: true })).toHaveValue('0.5')
})

for (const width of [1280, 360]) {
  test(`an expanded shape group stays inside the timeline at ${width}px (#683, #684, #689, #690)`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('./')
    // Populated (development.md): a slate, a text row and a four-shape
    // group with every kind's fields showing — the widest the row gets today.
    await blueSlate(page)
    await chooseFromAddMenu(page, ADD_TEXT)
    await chooseFromAddMenu(page, ADD_SHAPES)
    await addShape(page, 1, 'Rectangle')
    await addShape(page, 1, 'Arrow')
    await addShape(page, 1, 'Badge')
    const row = page.getByRole('list', { name: 'Shape groups' }).locator('> li').first()
    const timeline = page.getByRole('region', { name: 'Timeline List' })
    await expectWithin(row, timeline, { axis: 'x', what: 'the shape group row' })
    for (const name of [shape('Ellipse', 1), shape('Rectangle', 2), shape('Arrow', 3), shape('Badge', 4)]) {
      await expectWithin(page.getByRole('listitem', { name }), row, { axis: 'x', what: name })
      // Each field on its own (#688 added Line): an item that overflows a
      // wrapping row keeps its own box, so the row's box alone cannot see it.
      await expectWithin(page.getByRole('combobox', { name: `Line style of ${name}` }), row, {
        axis: 'x',
        what: `the Line field of ${name}`,
      })
    }
    // An arrow's end point (#684) is one item: its "Tail" label, x box and y
    // box share a line, so a narrow row never strands a y box away from its x.
    const arrow = page.getByRole('listitem', { name: shape('Arrow', 3) })
    for (const end of ['Tail', 'Tip']) {
      const tops = await Promise.all(
        ['x', 'y'].map(async (axis) => {
          const box = await arrow
            .getByRole('spinbutton', { name: `${end} ${axis} of ${shape('Arrow', 3)} (0 to 1)` })
            .boundingBox()
          return box!.y
        }),
      )
      expect(Math.abs(tops[0] - tops[1]), `${end} x and y on one line at ${width}px`).toBeLessThanOrEqual(2)
    }
    // A badge's centre (#689) is one item in the same way, and its Number
    // colour swatch stays inside the row.
    const badge = shape('Badge', 4)
    const centreTops = await Promise.all(
      ['X', 'Y'].map(async (axis) => {
        const box = await page.getByRole('spinbutton', { name: `Centre ${axis} of ${badge} (0 to 1)` }).boundingBox()
        return box!.y
      }),
    )
    expect(Math.abs(centreTops[0] - centreTops[1]), `Centre X and Y on one line at ${width}px`).toBeLessThanOrEqual(2)
    for (const control of [
      page.getByRole('spinbutton', { name: `Diameter of ${badge} in pixels` }),
      page.getByRole('spinbutton', { name: `Number of ${badge}` }),
      page.getByLabel(`Number colour of ${badge}`),
    ]) {
      await expectWithin(control, row, { axis: 'x', what: `a field of ${badge}` })
    }
    // The entrance (#690), in both its shapes: Fade with its Fade in field,
    // and Draw on with its draw-on time in that field's place.
    for (const entrance of ['fade', 'draw-on']) {
      await page.getByRole('combobox', { name: `Entrance of ${group()}` }).selectOption(entrance)
      const lead = entrance === 'fade' ? `Fade-in of ${group()} in seconds` : `Draw-on time of ${group()} in seconds`
      for (const control of [
        page.getByRole('combobox', { name: `Entrance of ${group()}` }),
        page.getByRole('spinbutton', { name: lead }),
        page.getByRole('spinbutton', { name: `Fade-out of ${group()} in seconds` }),
      ]) {
        await expectWithin(control, row, { axis: 'x', what: `a timing field (${entrance}) at ${width}px` })
      }
      // A control that widens the row widens the timeline with it, so only
      // the column's own scroll can see that; it is measured per entrance.
      await expectNoHorizontalScroll(page, `with an expanded shape group (${entrance})`)
    }
    if (width === 1280) {
      await row.screenshot({ path: testInfo.outputPath(`shape-group-row-${width}.png`) })
    }

    // A name of the user's own (#687) can be any length; the row's main line
    // ellipsizes it rather than pushing ⋯ and ✕ out of the row.
    await page.getByRole('button', { name: `More actions for ${group()}` }).click()
    await page.getByRole('menuitem', { name: 'Rename…' }).click()
    const input = page.getByRole('textbox', { name: `New name for ${group()}` })
    await input.fill('Arrows and boxes pointing at the export settings in the second half of the demo')
    await input.press('Enter')
    const name = row.locator('.shape-group-main .clip-name')
    await expect(name).toHaveText(/^Arrows and boxes/)
    await expectWithin(name, row, { axis: 'x', what: 'the renamed group name' })
    for (const control of [`More actions for ${group()}`, `Remove ${group()} from timeline`]) {
      await expectWithin(page.getByRole('button', { name: control }), row, { axis: 'x', what: control })
    }
    await expectNoHorizontalScroll(page, 'with a long shape group name')
  })
}
