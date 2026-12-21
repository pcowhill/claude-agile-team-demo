import { readFile } from 'node:fs/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { presentedExportedFrame } from './decodedFrame'
import { chooseFromFileMenu } from './fileMenu'
import { chooseFromFrameMenu } from './frameMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * The progress bar (#1292, from the approved #1237): drawn in Save frame,
 * in the export and in the Preview by one routine. This step adds no
 * control, so the test saves its project, writes the bar and two chapter
 * markers into the file (as #1293's controls will store them) and opens it
 * again, as `sequence-fades.spec.ts` did for the end fades.
 *
 * The picture is an 8 s blue slate. The bar is white over an opaque black
 * track, so along its centre row each pixel reads as one of three colours:
 * white where it is filled, black where it is not, and the slate's blue in
 * a tick's gap. The filled edge is one past the last white pixel. 2% of
 * the frame's height is used rather than the 1% default: a slate-only
 * project exports at 640×360, where 1% is 4 px and 2% is 7, so the centre
 * row has three pixels of bar above and below it after the codec.
 */

const SECONDS = 8
/** Chapter markers at 15% and 60% of the sequence: one inside the filled part at 25%, one in the track. */
const MARKERS = [
  { id: 'm1', time: 1.2, name: 'Setup' },
  { id: 'm2', time: 4.8, name: 'Results' },
]
const BAR = {
  position: 'bottom',
  thickness: 0.02,
  color: '#ffffff',
  trackColor: '#000000',
  trackOpacity: 1,
  chapterTicks: true,
}
/** 25%, 50% and 75% of the sequence. */
const INSTANTS = [2, 4, 6] as const

/**
 * Save frame draws the exact instant into a lossless PNG: its edge is at
 * t / T of the width to within the antialiased pixel either side.
 */
const SAVED_TOLERANCE = 2
/**
 * The export is a real-time recording: its frame nearest a file time can
 * have been drawn a frame or two away from that sequence time under load
 * (#370), and at 8 s across 640 px the bar moves 2.7 px a frame at 30 fps.
 * A quarter of a second, 20 px at 640, covers that with room and is still
 * an eighth of the 160 px between two sampled instants. The same bound
 * holds the export to Save frame at each instant. Measured locally in
 * Chromium: the export's edge 2 px behind Save frame's at each instant.
 */
const EXPORT_TOLERANCE_SECONDS = 0.25
/**
 * The Preview draws the bar on its own canvas at the frame's displayed
 * size, so its edge is compared as a fraction of the width: within 1%.
 */
const PREVIEW_TOLERANCE = 0.01

/** Forces the anchor-download save path, as visual-effects.spec.ts does. */
async function gotoForSaving(page: Page) {
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await page.goto('./')
}

/**
 * Saves the timeline as a references-only project, writes the bar and the
 * markers into the file at the version that carries a bar (41), and opens
 * it again. A slate references no media, so it opens with no re-link.
 */
async function reopenWithBar(page: Page) {
  await chooseFromFileMenu(page, 'Save As…')
  const modeDialog = page.getByRole('dialog', { name: 'Save project' })
  await modeDialog.getByRole('radio', { name: 'Store references only' }).check()
  const downloadPromise = page.waitForEvent('download')
  await modeDialog.getByRole('button', { name: 'Save…' }).click()
  const saved = await readFile((await (await downloadPromise).path())!)
  const document = JSON.parse(gunzipSync(saved).toString('utf8'))
  Object.assign(document.timeline, { progressBar: BAR, markers: MARKERS })
  document.schemaVersion = Math.max(document.schemaVersion, 41)
  const project = gzipSync(Buffer.from(JSON.stringify(document), 'utf8'))
  await page
    .getByTestId('project-file-input')
    .setInputFiles([{ name: 'progress-bar.bvep', mimeType: 'application/gzip', buffer: project }])
  await expect(page.getByTestId('timeline-total')).toHaveText('0:08')
}

/** What the bar's centre row reads in a PNG of a frame. */
interface BarRow {
  width: number
  height: number
  /** One past the last white pixel: the filled edge, in pixels. */
  edge: number
  /** The colour at each fraction asked for, as `white`, `black`, `blue` or `other`. */
  at: Record<string, string>
}

/**
 * Reads the bar's centre row of a PNG of the frame (the bar is
 * `BAR.thickness` of its height, along the bottom) in one page read.
 */
async function barRow(page: Page, png: Buffer, fractions: readonly number[]): Promise<BarRow> {
  return await page.evaluate(
    async ({ base64, thickness, fractions }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const barHeight = Math.max(1, Math.round(thickness * bitmap.height))
      const row = bitmap.height - Math.ceil(barHeight / 2)
      const data = context.getImageData(0, row, bitmap.width, 1).data
      const classify = (x: number) => {
        const index = Math.min(bitmap.width - 1, Math.max(0, Math.round(x))) * 4
        const [r, g, b] = [data[index], data[index + 1], data[index + 2]]
        if (r > 160 && g > 160 && b > 160) return 'white'
        if (r < 90 && g < 90 && b < 90) return 'black'
        if (b > 140 && r < 110 && g < 110) return 'blue'
        return `other(${r},${g},${b})`
      }
      let edge = 0
      for (let x = 0; x < bitmap.width; x++) if (classify(x) === 'white') edge = x + 1
      const at: Record<string, string> = {}
      for (const fraction of fractions) at[String(fraction)] = classify(fraction * bitmap.width)
      return { width: bitmap.width, height: bitmap.height, edge, at }
    },
    { base64: png.toString('base64'), thickness: BAR.thickness, fractions },
  )
}

/** Saves the playhead's frame through the export's composer (Save frame). */
async function savedFrame(page: Page, seconds: number): Promise<Buffer> {
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(seconds))
  await expect(page.getByRole('slider', { name: 'Seek within sequence' })).toHaveValue(String(seconds))
  const downloadPromise = page.waitForEvent('download')
  await chooseFromFrameMenu(page, 'preview-save-frame')
  const saved = await readFile((await (await downloadPromise).path())!)
  await test.info().attach(`saved frame at ${seconds} s`, { body: saved, contentType: 'image/png' })
  return saved
}

async function exportOnce(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadPromise
  return await readFile(await download.path())
}

test('the bar fills to 25%, 50% and 75% at those instants, alike in Save frame, the export and the Preview, with a gap at each chapter (#1292)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await gotoForSaving(page)
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', { name: 'Duration of Color slate at position 1 in seconds' })
  await duration.fill(String(SECONDS))
  await duration.blur()
  await page.getByLabel('Color of Color slate at position 1').fill('#0000ff')
  await expect(page.getByTestId('timeline-total')).toHaveText('0:08')
  await reopenWithBar(page)

  const tickFractions = MARKERS.map((marker) => marker.time / SECONDS)
  const readings: Record<string, unknown> = {}

  // Save frame: the exact instant, lossless.
  const saved: Record<number, BarRow> = {}
  for (const seconds of INSTANTS) {
    saved[seconds] = await barRow(page, await savedFrame(page, seconds), tickFractions)
  }
  readings.saved = saved

  // The Preview's bar canvas covers exactly the frame (a geometry check on
  // the new layer): 1px for subpixel rounding.
  const layer = page.getByTestId('preview-progress-bar')
  await expect(layer).toBeVisible()
  const layerBox = (await layer.boundingBox())!
  const frameBox = (await page.getByTestId('preview-frame').boundingBox())!
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(layerBox[key] - frameBox[key]), `the bar layer's ${key}`).toBeLessThanOrEqual(1)
  }

  // The Preview: its frame's screenshot, polled until the canvas has
  // repainted for the seek (never one read straight after it).
  const previewed: Record<number, number> = {}
  for (const seconds of INSTANTS) {
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(seconds))
    await expect
      .poll(async () => {
        const row = await barRow(page, await page.getByTestId('preview-frame').screenshot(), [])
        previewed[seconds] = row.edge / row.width
        return Math.abs(previewed[seconds] - seconds / SECONDS)
      })
      .toBeLessThanOrEqual(PREVIEW_TOLERANCE)
  }
  await test.info().attach('preview at 6 s', {
    body: await page.getByTestId('preview-frame').screenshot(),
    contentType: 'image/png',
  })
  readings.previewed = previewed

  // The export: the presented frame at each instant, as a lossless PNG.
  const exported = await exportOnce(page)
  const fromExport: Record<number, BarRow> = {}
  for (const seconds of INSTANTS) {
    const frame = await presentedExportedFrame(page, exported, { atSeconds: seconds })
    await test.info().attach(`exported frame at ${seconds} s`, { body: frame.png, contentType: 'image/png' })
    fromExport[seconds] = await barRow(page, frame.png, tickFractions)
  }
  readings.exported = fromExport
  await test.info().attach('measured bar rows', {
    body: JSON.stringify(readings, null, 2),
    contentType: 'application/json',
  })
  console.log('progress bar, measured:', JSON.stringify(readings))

  for (const seconds of INSTANTS) {
    const expected = (seconds / SECONDS) * saved[seconds].width
    // Save frame: at t / T of the width.
    expect(Math.abs(saved[seconds].edge - expected), `Save frame's edge at ${seconds} s`).toBeLessThanOrEqual(
      SAVED_TOLERANCE,
    )
    // The export: at t / T within a quarter-second's travel, and with Save frame.
    const exportTolerance = (EXPORT_TOLERANCE_SECONDS / SECONDS) * fromExport[seconds].width
    expect(fromExport[seconds].width).toBe(saved[seconds].width)
    expect(Math.abs(fromExport[seconds].edge - expected), `the export's edge at ${seconds} s`).toBeLessThanOrEqual(
      exportTolerance,
    )
    expect(
      Math.abs(fromExport[seconds].edge - saved[seconds].edge),
      `the export against Save frame at ${seconds} s`,
    ).toBeLessThanOrEqual(exportTolerance)
    // Each tick is a gap that shows the picture, in the filled part and in the track.
    for (const fraction of tickFractions) {
      expect(saved[seconds].at[String(fraction)], `Save frame's tick at ${fraction} at ${seconds} s`).toBe('blue')
      expect(fromExport[seconds].at[String(fraction)], `the export's tick at ${fraction} at ${seconds} s`).toBe('blue')
    }
  }
  // Beside a tick the bar is drawn: the tick is a gap, not a bar that stops.
  const beside = await barRow(page, await savedFrame(page, 4), tickFractions.map((fraction) => fraction + 0.01))
  expect(Object.values(beside.at)).toEqual(['white', 'black'])
})
