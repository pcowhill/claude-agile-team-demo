import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { scanExportedFrames } from './decodedFrame'
import type { BandAverage } from './decodedFrame'
import { chooseFromFrameMenu } from './frameMenu'
import { openPicture } from './pictureDisclosure'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect, chooseRowAction } from './timelineRowMenu'

type Page = import('@playwright/test').Page

/**
 * Every frame of an exported file, over the moments at which what is on a
 * picture can come apart from the picture (#1468): cuts, the first and last
 * frame, a Pause at a clip's start and end, and a range that starts or ends
 * inside one, for a clip and for an overlay.
 *
 * `trim-colours.webm` is red up to 2 s and green from there. It is trimmed
 * to 1 → 2 s and a blue region covers all of it for exactly that time, so
 * every frame has to be blue: red is the picture without its redaction, and
 * green is what was trimmed away.
 *
 * The ways a picture can be *drawn* are `redaction-every-pixel.spec.ts`.
 *
 * Not here: #1460, a region that starts where something appears in the
 * middle of a clip. It takes a page kept busy and shows a frame or two of
 * some exports, so its own test comes with its fix.
 */

const NAME = 'trim-colours.webm'
const SLATE = 'Color slate at position 1'
const OVERLAY = `overlay ${NAME} at position 1`

const isBlue = ({ r, g, b }: BandAverage) => r <= 20 && g <= 20 && b >= 200

async function setField(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}

/** Trims `position` to its red second, before the colour changes. */
async function trim(page: Page, position: string) {
  await setField(page, `Trim out point of ${position} in seconds`, 2)
  await setField(page, `Trim in point of ${position} in seconds`, 1)
}

/** Covers all of `position` in blue from its In to its Out. */
async function cover(page: Page, position: string) {
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${position}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${position}`).fill('#0000ff')
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) {
    await setField(page, `Redaction region 1 ${side} of ${position} (percent)`, percent)
  }
  await setField(page, `Redaction region 1 end of ${position} in seconds`, 2)
  await setField(page, `Redaction region 1 start of ${position} in seconds`, 1)
}

/** Adds the `index`th Pause, half a second long, `at` seconds into the trimmed picture. */
async function pause(page: Page, position: string, index: number, at: number) {
  await chooseEffect(page, position, 'Pause')
  await setField(page, `Pause ${index} position of ${position} in seconds`, at)
  await setField(page, `Pause ${index} hold of ${position} in seconds`, 0.5)
}

async function importClip(page: Page) {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: NAME, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', NAME)) },
  ])
}

/** The frames of an export that are not blue, of the whole video or of `range`. */
async function uncovered(page: Page, range?: { start: string; end: string }) {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  if (range !== undefined) {
    await page.getByTestId('export-range-start').fill(range.start)
    await page.getByTestId('export-range-end').fill(range.end)
    await expect(page.getByTestId('export-scope-custom')).toBeChecked()
    await expect(page.getByTestId('export-range-error')).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile(await (await downloadPromise).path())
  const scan = await scanExportedFrames(page, exported, { whole: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 60)
  return {
    duration: scan.duration,
    frames: scan.frames
      .filter(({ bands: { whole } }) => !isBlue(whole))
      .map(({ time, bands: { whole } }) => ({ time, ...whole })),
  }
}

test('a redaction covers a clip in every frame, at cuts, in Pauses at its ends and in a range from one to the other (#1468)', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await importClip(page)
  await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
  const first = `${NAME} at position 1`
  await trim(page, first)
  await cover(page, first)
  await pause(page, first, 1, 0)
  await pause(page, first, 2, 1)
  await chooseRowAction(page, first, 'Duplicate')
  await expect(page.getByTestId('timeline-total')).toHaveText('0:04')

  const whole = await uncovered(page)
  expect(whole.duration).toBeGreaterThan(3.7)
  expect(whole.frames, 'the whole video').toEqual([])
  const range = await uncovered(page, { start: '0:00.25', end: '0:03.75' })
  expect(range.duration).toBeGreaterThan(3.2)
  expect(range.frames, 'from inside the first Pause to inside the last').toEqual([])
})

/**
 * A blue slate, and the clip over all of it from 0.5 s on, covered: the
 * overlay appears and leaves in the middle of the video.
 */
async function addOverlay(page: Page) {
  await chooseFromAddMenu(page, ADD_SLATE)
  await setField(page, `Duration of ${SLATE} in seconds`, 3)
  await page.getByLabel(`Color of ${SLATE}`).fill('#0000ff')
  await chooseClipAction(page, NAME, 'Add as overlay')
  await trim(page, OVERLAY)
  await setField(page, `Start time of ${OVERLAY} in seconds`, 0.5)
  for (const [field, percent] of Object.entries({
    'Left edge': 0, 'Top edge': 0, Width: 100, Height: 100,
  })) {
    const of = ['Left edge', 'Width'].includes(field) ? 'width' : 'height'
    await setField(page, `${field} of ${OVERLAY} (percent of frame ${of})`, percent)
  }
}

test('a redaction covers an overlay in every frame, as it appears and leaves and in a range that starts and ends in its Pauses (#1468)', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await importClip(page)
  await addOverlay(page)
  // The measurement sees the overlay where nothing covers it yet.
  const bare = await uncovered(page, { start: '0:01', end: '0:01.4' })
  expect(bare.frames.length).toBeGreaterThan(20)
  await cover(page, OVERLAY)
  await pause(page, OVERLAY, 1, 0)
  await pause(page, OVERLAY, 2, 0.5)

  const whole = await uncovered(page)
  expect(whole.duration).toBeGreaterThan(2.7)
  expect(whole.frames, 'the whole video').toEqual([])
  // On screen: held 0.5 to 1 s, playing to 1.5 s, held to 2 s, playing to 2.5 s.
  const range = await uncovered(page, { start: '0:00.75', end: '0:01.75' })
  expect(range.duration).toBeGreaterThan(0.8)
  expect(range.frames, 'from inside the first Pause to inside the second').toEqual([])
})

test('a redaction covers an overlay in a Pause at its end (#1463)', async ({ page }) => {
  test.setTimeout(120_000)
  await importClip(page)
  await addOverlay(page)
  await cover(page, OVERLAY)
  await pause(page, OVERLAY, 1, 1)
  const { duration, frames } = await uncovered(page)
  expect(duration).toBeGreaterThan(2.7)
  expect(frames).toEqual([])
})

/** The mean colour of the middle of a PNG, off the Preview's rounded border. */
async function middle(page: Page, png: Buffer): Promise<BandAverage> {
  return await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')!
    context.imageSmoothingQuality = 'high'
    canvas.width = canvas.height = 1
    const { naturalWidth: width, naturalHeight: height } = image
    context.drawImage(image, width * 0.2, height * 0.2, width * 0.6, height * 0.6, 0, 0, 1, 1)
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data
    return { r, g, b }
  }, png.toString('base64'))
}

/** The Preview and a saved frame, at the playhead's place now, are both blue. */
async function expectCovered(page: Page) {
  const shown = async () => middle(page, await page.getByTestId('preview-frame').screenshot())
  await expect.poll(async () => isBlue(await shown()), { message: 'the Preview' }).toBe(true)
  const savedPromise = page.waitForEvent('download')
  await chooseFromFrameMenu(page, 'preview-save-frame')
  const saved = await middle(page, await readFile(await (await savedPromise).path()))
  expect(isBlue(saved), 'the saved frame').toBe(true)
}

test('a redaction covers a clip in a Pause at its end and at the end of the video, in the Preview and a saved frame (#1458)', async ({
  page,
}) => {
  await importClip(page)
  await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
  const position = `${NAME} at position 1`
  await trim(page, position)
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  // The measurement sees the clip there, and the clip itself: at its Out
  // point the picture is the green that was trimmed away.
  await seek.fill('1')
  const shown = async () => middle(page, await page.getByTestId('preview-frame').screenshot())
  await expect.poll(shown, { message: 'the Preview, uncovered' }).toMatchObject({ g: 0 })
  expect((await shown()).r).toBeGreaterThan(200)
  await cover(page, position)
  await expectCovered(page)
  await pause(page, position, 1, 1)
  for (const time of ['1.25', '1.5']) {
    await seek.fill(time)
    await expectCovered(page)
  }
  // Where the playhead stops by itself, after playing through the Pause.
  await seek.fill('0.7')
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible()
  await expect(seek).toHaveValue('1.5')
  await expectCovered(page)
})

test('a redaction covers an overlay in a Pause at its end and at the end of the video, in the Preview and a saved frame (#1458)', async ({
  page,
}) => {
  await importClip(page)
  await addOverlay(page)
  // Black under it, so that blue is the overlay there and covered.
  await page.getByLabel(`Color of ${SLATE}`).fill('#000000')
  await cover(page, OVERLAY)
  await pause(page, OVERLAY, 1, 1)
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  // On screen from 0.5 to 2 s, held from 1.5 s on.
  await seek.fill('1.75')
  await expectCovered(page)
  // The slate now ends with the overlay, which stays on to the last moment.
  await setField(page, `Duration of ${SLATE} in seconds`, 2)
  await seek.fill('2')
  await expectCovered(page)
})
