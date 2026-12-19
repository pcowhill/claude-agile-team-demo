import { readFile } from 'node:fs/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { frameAt, scanExportedFrames } from './decodedFrame'
import type { ScannedFrame } from './decodedFrame'
import { chooseFromFileMenu } from './fileMenu'
import { chooseFromFrameMenu } from './frameMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * Fade in from black and fade out to black (#1232, step 1 of the approved
 * #1081): the two fades drawn in the export, in **Save frame** and in the
 * Preview. This step adds no control, so each test saves its project,
 * writes the fades into the file (as a later step's controls would store
 * them) and opens it again.
 *
 * Brightness is the mean of R, G and B over the whole frame, 0 to 255, the
 * measure `visual-effects.spec.ts` uses. A white slate is 255 and black 0,
 * so a fade's level reads directly as a fraction of 255.
 */

/** Forces the anchor-download save path, as visual-effects.spec.ts does. */
async function gotoForSaving(page: Page) {
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await page.goto('./')
}

/** Adds a slate of the given colour and length at the end of the sequence. */
async function addSlate(page: Page, position: number, color: string, seconds: number) {
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', {
    name: `Duration of Color slate at position ${position} in seconds`,
  })
  await duration.fill(String(seconds))
  await duration.blur()
  await page.getByLabel(`Color of Color slate at position ${position}`).fill(color)
}

/**
 * Saves the timeline as a references-only project, writes the fades into
 * the file at the version that carries them (39), and opens it again. A
 * slate references no media, so the project opens with no re-link.
 */
async function reopenWithFades(
  page: Page,
  fades: { fadeFromBlack?: { duration: number }; fadeToBlack?: { duration: number } },
  total: string,
) {
  await chooseFromFileMenu(page, 'Save As…')
  const modeDialog = page.getByRole('dialog', { name: 'Save project' })
  await modeDialog.getByRole('radio', { name: 'Store references only' }).check()
  const downloadPromise = page.waitForEvent('download')
  await modeDialog.getByRole('button', { name: 'Save…' }).click()
  const saved = await readFile((await (await downloadPromise).path())!)
  const document = JSON.parse(gunzipSync(saved).toString('utf8'))
  Object.assign(document.timeline, fades)
  document.schemaVersion = Math.max(document.schemaVersion, 39)
  const project = gzipSync(Buffer.from(JSON.stringify(document), 'utf8'))
  await page
    .getByTestId('project-file-input')
    .setInputFiles([{ name: 'fades.bvep', mimeType: 'application/gzip', buffer: project }])
  await expect(page.getByTestId('timeline-total')).toHaveText(total)
}

async function exportOnce(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadPromise
  return await readFile(await download.path())
}

interface Channels {
  r: number
  g: number
  b: number
  mean: number
}

/**
 * Mean R, G, B and brightness of a PNG's inner 80% (a tenth trimmed from
 * each side). The Preview's screenshot carries a pixel or two of the
 * frame's antialiased edge, which read 252.6 on a white frame where the
 * inside reads 255 (local Chromium); trimmed, the screenshot and the saved
 * PNG are measured over the same picture.
 */
async function channelsOfPng(page: Page, png: Buffer): Promise<Channels> {
  return await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const x = Math.round(bitmap.width * 0.1)
    const y = Math.round(bitmap.height * 0.1)
    const data = ctx.getImageData(x, y, bitmap.width - 2 * x, bitmap.height - 2 * y).data
    let r = 0
    let g = 0
    let b = 0
    for (let index = 0; index < data.length; index += 4) {
      r += data[index]
      g += data[index + 1]
      b += data[index + 2]
    }
    const pixels = data.length / 4
    return { r: r / pixels, g: g / pixels, b: b / pixels, mean: (r + g + b) / 3 / pixels }
  }, png.toString('base64'))
}

/**
 * Seeks the Preview, waits until its fade layer shows the opacity the
 * instant calls for (no layer at all for 0), and samples a screenshot of
 * the composed frame. The wait is the retrying matcher, never a read
 * straight after the seek (`quality-and-ci.md`).
 */
async function previewAt(page: Page, seconds: number, fadeOpacity: number): Promise<Channels> {
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(seconds))
  const fade = page.getByTestId('preview-sequence-fade')
  if (fadeOpacity === 0) await expect(fade).toHaveCount(0)
  else await expect(fade).toHaveCSS('opacity', String(fadeOpacity))
  const png = await page.getByTestId('preview-frame').screenshot()
  await test.info().attach(`preview at ${seconds} s`, { body: png, contentType: 'image/png' })
  return await channelsOfPng(page, png)
}

/** Saves the playhead's frame through the export's composer (Save frame). */
async function savedFrame(page: Page, label: string): Promise<Channels> {
  const downloadPromise = page.waitForEvent('download')
  await chooseFromFrameMenu(page, 'preview-save-frame')
  const saved = await readFile((await (await downloadPromise).path())!)
  await test.info().attach(`saved frame ${label}`, { body: saved, contentType: 'image/png' })
  return await channelsOfPng(page, saved)
}

const FULL = { x: 0, y: 0, width: 1, height: 1 }
const brightness = (frame: ScannedFrame) => (frame.bands.full.r + frame.bands.full.g + frame.bands.full.b) / 3

/** At most this bright reads as black: a fade's black end, after the codec. */
const NEAR_BLACK = 30
/**
 * At most this bright reads as black for the file's **last** frame. The
 * first frame is drawn at 0 s exactly, but the last is drawn a frame
 * period or more before the sequence's end, and a 1 s fade-out still lets
 * 8.5 through per frame at 30 fps. Measured 16, 17, 22 and 23 in four
 * runs of this spec alone, 30 in a loaded 30-spec run, and 30 again in
 * CI's Chromium shard of #1236, whose file ran 3.945 s of the 4. 51 is 20% of
 * full, the frame 0.2 s before the end, and still far below the 255 a
 * missing fade-out would leave.
 */
const NEAR_BLACK_LAST = 51
/** At least this bright reads as the white slate at full brightness. */
const FULL_WHITE = 225
/**
 * Between the two, strictly: what a frame part-way through a fade must
 * read. The ideal half-way value is 127.5; the band is wide because the
 * export is a real-time recording whose frames can land a frame or two
 * off their nominal time under load (#370), and a 1 s fade moves 8.5 a
 * frame at 30 fps.
 */
const BETWEEN = { above: 60, below: 195 }
/**
 * How far the export's frame at 0.5 s may read from **Save frame** at
 * 0.5 s. Save frame draws the exact instant; the export's frame nearest
 * 0.5 s is the recorder's, which can be two frames off under load (two
 * frames of a 1 s fade are 17), plus the codec's error on a flat grey
 * (a few levels). 25 covers both with room, and is still far below the
 * 127 a missing fade would leave.
 */
const EXPORT_PARITY = 25
/**
 * How far the Preview may read from Save frame at the same instant. Both
 * draw the same alpha over the same white, one in CSS and one on a
 * canvas, so they differ only by rounding: 3 of 255.
 */
const PREVIEW_PARITY = 3

test('a white slate exports, saves and previews black at its ends and full between (#1232)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await gotoForSaving(page)
  await addSlate(page, 1, '#ffffff', 4)
  await expect(page.getByTestId('timeline-total')).toHaveText('0:04')
  await reopenWithFades(page, { fadeFromBlack: { duration: 1 }, fadeToBlack: { duration: 1 } }, '0:04')

  // Save frame and the Preview at the fade-in's middle, its end and the
  // fade-out's middle.
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  const saved: Record<string, Channels> = {}
  const previewed: Record<string, Channels> = {}
  for (const [seconds, opacity] of [
    [0.5, 0.5],
    [1.5, 0],
    [3.5, 0.5],
  ] as const) {
    previewed[seconds] = await previewAt(page, seconds, opacity)
    await expect(seek).toHaveValue(String(seconds))
    saved[seconds] = await savedFrame(page, `at ${seconds} s`)
  }

  // The Preview's fade layer covers exactly the frame (#1232): its box is
  // the frame's, to the pixel, so no edge of the picture escapes the fade
  // and nothing outside the frame darkens. 1px for subpixel rounding.
  await seek.fill('0.5')
  const layer = page.getByTestId('preview-sequence-fade')
  await expect(layer).toHaveCSS('opacity', '0.5')
  const layerBox = (await layer.boundingBox())!
  const frameBox = (await page.getByTestId('preview-frame').boundingBox())!
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(layerBox[key] - frameBox[key]), `the fade layer's ${key}`).toBeLessThanOrEqual(1)
  }

  const exported = await exportOnce(page)
  const scan = await scanExportedFrames(page, exported, { full: FULL })
  const at = (seconds: number) => brightness(frameAt(scan, seconds))
  const readings = {
    duration: scan.duration,
    export: {
      '0': at(0),
      '0.5': at(0.5),
      '1.5': at(1.5),
      'end - 1.5': at(scan.duration - 1.5),
      'end - 0.5': at(scan.duration - 0.5),
      last: brightness(scan.frames[scan.frames.length - 1]),
    },
    saved: Object.fromEntries(Object.entries(saved).map(([key, value]) => [key, value.mean])),
    previewed: Object.fromEntries(Object.entries(previewed).map(([key, value]) => [key, value.mean])),
  }
  await test.info().attach('measured brightness', {
    body: JSON.stringify(readings, null, 2),
    contentType: 'application/json',
  })
  console.log('sequence fades, measured brightness:', JSON.stringify(readings))

  // The export: black, part-way, full, and the same mirrored at the end.
  expect(scan.duration).toBeGreaterThan(4 * 0.6)
  expect(scan.duration).toBeLessThan(4 + 1)
  expect(readings.export['0']).toBeLessThan(NEAR_BLACK)
  expect(readings.export['0.5']).toBeGreaterThan(BETWEEN.above)
  expect(readings.export['0.5']).toBeLessThan(BETWEEN.below)
  expect(readings.export['1.5']).toBeGreaterThan(FULL_WHITE)
  expect(readings.export['end - 1.5']).toBeGreaterThan(FULL_WHITE)
  expect(readings.export['end - 0.5']).toBeGreaterThan(BETWEEN.above)
  expect(readings.export['end - 0.5']).toBeLessThan(BETWEEN.below)
  expect(readings.export.last).toBeLessThan(NEAR_BLACK_LAST)

  // Save frame draws the exact instant: half at 0.5 s and 3.5 s, full at 1.5 s.
  expect(saved[0.5].mean).toBeGreaterThan(127.5 - PREVIEW_PARITY)
  expect(saved[0.5].mean).toBeLessThan(127.5 + PREVIEW_PARITY)
  expect(saved[3.5].mean).toBeCloseTo(saved[0.5].mean, 0)
  expect(saved[1.5].mean).toBeGreaterThan(FULL_WHITE)

  // Parity: the Preview and the export agree with Save frame at 0.5 s.
  for (const seconds of [0.5, 1.5, 3.5] as const) {
    expect(Math.abs(previewed[seconds].mean - saved[seconds].mean)).toBeLessThan(PREVIEW_PARITY)
  }
  expect(Math.abs(readings.export['0.5'] - saved[0.5].mean)).toBeLessThan(EXPORT_PARITY)
})

test('a crossfade on the first boundary still renders, with the fade-in drawn on top of it (#1232)', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await gotoForSaving(page)
  // A 1 s red slate then a 2 s blue one, crossfading over [0.5, 1) s.
  await addSlate(page, 1, '#ff0000', 1)
  await addSlate(page, 2, '#0000ff', 2)
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  const duration = page.getByRole('spinbutton', {
    name: 'Transition duration between position 1 and 2 in seconds',
  })
  await duration.fill('0.5')
  await duration.blur()
  await expect(page.getByTestId('timeline-total')).toHaveText('0:03')
  await reopenWithFades(page, { fadeFromBlack: { duration: 1 } }, '0:03')
  await expect(
    page.getByRole('combobox', { name: 'Transition type between position 1 and 2' }),
  ).toHaveValue('crossfade')

  // At 0.75 s the crossfade is half-way (red and blue at 127.5 each) and
  // the fade-in three quarters in, so each channel reads 127.5 × 0.75.
  const expected = 255 * 0.5 * 0.75
  const previewed = await previewAt(page, 0.75, 0.25)
  const saved = await savedFrame(page, 'at 0.75 s')
  await test.info().attach('measured channels', {
    body: JSON.stringify({ expected, previewed, saved }, null, 2),
    contentType: 'application/json',
  })
  console.log('crossfade under the fade-in, measured channels:', JSON.stringify({ expected, previewed, saved }))
  for (const channels of [saved, previewed]) {
    expect(Math.abs(channels.r - expected)).toBeLessThan(PREVIEW_PARITY)
    expect(Math.abs(channels.b - expected)).toBeLessThan(PREVIEW_PARITY)
    expect(channels.g).toBeLessThan(PREVIEW_PARITY)
  }
})
