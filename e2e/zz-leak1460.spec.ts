import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { scanExportedFrames } from './decodedFrame'
import type { BandAverage } from './decodedFrame'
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

/** Covers all of `position` from `start` to `end`, in blue from its In to its Out if not told. */
async function cover(page: Page, position: string, [start, end] = [1, 2], colour = '#0000ff') {
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${position}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${position}`).fill(colour)
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) {
    await setField(page, `Redaction region 1 ${side} of ${position} (percent)`, percent)
  }
  await setField(page, `Redaction region 1 end of ${position} in seconds`, end)
  await setField(page, `Redaction region 1 start of ${position} in seconds`, start)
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

/**
 * A region from where the picture turns green, at 2 s, to where it turns
 * blue, at 4 s: green is what it hides. Two clips have it, and an overlay
 * over the right half, from 0.3 s on. The picture a <video> shows runs ahead of
 * its clock on a busy page, and behind it now and then, so a frame or two of
 * green stood uncovered at one end or the other (#1460). The page is kept
 * busy from here on.
 */
async function hideTheGreen(page: Page, busy: number) {
  await importClip(page)
  await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
  await chooseClipAction(page, NAME, 'Add as overlay')
  for (const position of [`${NAME} at position 1`, OVERLAY]) {
    await setField(page, `Trim out point of ${position} in seconds`, 4.3)
    await setField(page, `Trim in point of ${position} in seconds`, 1.7)
    await cover(page, position, [2, 4], '#000000')
  }
  await setField(page, `Start time of ${OVERLAY} in seconds`, 0.3)
  for (const [field, percent] of Object.entries({ 'Left edge': 50, 'Top edge': 0, Width: 50, Height: 100 })) {
    const of = ['Left edge', 'Width'].includes(field) ? 'width' : 'height'
    await setField(page, `${field} of ${OVERLAY} (percent of frame ${of})`, percent)
  }
  await chooseRowAction(page, `${NAME} at position 1`, 'Duplicate')
  if (busy > 0) await page.evaluate(() => {
    setInterval(() => {
      const from = performance.now()
      while (performance.now() - from < 40);
    }, 80)
  })
}

/** No green, and the picture itself before and after it: the region is not simply always on. */
function expectNoGreen(colours: BandAverage[], where: string) {
  console.log(`LEAK ${test.info().project.name} ${test.info().title.slice(0, 18)} ${where}: ${colours.filter(({ g }) => g > 40).length} of ${colours.length}`)
  expect.soft(colours.filter(({ g }) => g > 40), `green in ${where}`).toEqual([])
  expect(colours.filter(({ r }) => r > 120).length, `red in ${where}`).toBeGreaterThan(2)
  expect(colours.filter(({ b }) => b > 120).length, `blue in ${where}`).toBeGreaterThan(2)
}

for (const busy of [0, 40]) {
test(`${busy} ms: an export covers what appears and goes in the middle of a clip and of an overlay, on a busy page (#1460)`, async ({
  page,
  context,
}) => {
  test.setTimeout(180_000)
  await hideTheGreen(page, busy)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile(await (await downloadPromise).path())

  // Read on a page of its own: the first one is still busy.
  const scan = await scanExportedFrames(await context.newPage(), exported, {
    clip: { x: 0.1, y: 0.2, width: 0.3, height: 0.6 },
    overlay: { x: 0.6, y: 0.45, width: 0.3, height: 0.1 },
  }, 1 / 60)
  expect(scan.duration).toBeGreaterThan(4.8)
  for (const part of ['clip', 'overlay'] as const) {
    expectNoGreen(scan.frames.map(({ time, bands }) => ({ time, ...bands[part] })), `the ${part}`)
  }
})

test(`${busy} ms: the Preview covers it too, while it plays (#1460)`, async ({ page }) => {
  await hideTheGreen(page, busy)
  // What is on the screen: the visible ones of a layer's video and its
  // canvases, drawn over each other right after each frame of the page.
  await page.evaluate(() => {
    type Colour = { r: number; g: number; b: number }
    const seen: Record<'clip' | 'overlay', Colour[]> = { clip: [], overlay: [] }
    Object.assign(window, { seen })
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const layers = { clip: '.preview-video:not(.preview-video-idle)', overlay: '.preview-overlay-video:not(.preview-overlay-hidden)' }
    const look = () => {
      requestAnimationFrame(look)
      setTimeout(() => {
        for (const layer of ['clip', 'overlay'] as const) {
          const card = document.querySelector(layers[layer])
          if (card === null) continue
          context.clearRect(0, 0, 1, 1)
          for (const drawn of card.querySelectorAll<HTMLVideoElement | HTMLCanvasElement>('video, canvas')) {
            const { visibility, opacity } = getComputedStyle(drawn)
            if (visibility === 'hidden' || opacity === '0') continue
            const [width, height] = drawn instanceof HTMLVideoElement ? [drawn.videoWidth, drawn.videoHeight] : [drawn.width, drawn.height]
            if (width > 0 && height > 0) context.drawImage(drawn, width * 0.45, height * 0.45, width * 0.1, height * 0.1, 0, 0, 1, 1)
          }
          const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
          if (a === 255) seen[layer].push({ r, g, b })
          if (layer === 'overlay') {
            const v = card.querySelector('video')!
            const w = window as unknown as { trace: string[] }
            w.trace ??= []
            w.trace.push(`${Math.round(performance.now())}:${v.currentTime.toFixed(3)}${v.paused ? 'P' : ''}${v.seeking ? 'S' : ''}r${v.readyState}${a < 255 ? '-' : r > 120 ? 'R' : b > 120 ? 'B' : g > 40 ? 'G' : '#'}`)
          }
        }
      })
    }
    look()
  })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 15_000 })
  const seen = await page.evaluate(() => (window as unknown as { seen: Record<'clip' | 'overlay', BandAverage[]> }).seen)
  const trace = await page.evaluate(() => (window as unknown as { trace: string[] }).trace)
  const firstCover = trace.findIndex((t) => t.endsWith('#'))
  console.log(`TRACE ${test.info().project.name} ${busy} red ${seen.overlay.filter(({ r }) => r > 120).length} ${trace.slice(Math.max(0, firstCover - 24), firstCover + 2).join(' ')}`)
  expectNoGreen(seen.clip, 'the clip')
  expectNoGreen(seen.overlay, 'the overlay')
})

}
