// Not to be merged: review of #1600.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { scanExportedFrames } from './decodedFrame'
import type { BandAverage } from './decodedFrame'
import { holdSeeks, seeksHeld } from './holdSeeks'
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
/** Ten pictures a second, green from 2 to 3 s (`redaction-every-layer.spec.ts` says how it was made). */
const TEN = 'ten-a-second.webm'
/**
 * One picture a second, the one from 2 s green: a screen recording can have
 * pictures that stand this long, while nothing moves. Made with `ffmpeg -f lavfi
 * -i "color=red:s=320x180:r=1:d=5" -vf "drawbox=t=fill:color=0x00ff00:enable='between(t,1.5,2.5)',
 * drawbox=t=fill:color=0x0000ff:enable='gt(t,2.5)'" -c:v libvpx -b:v 200k -r 1 one-a-second.webm`.
 */
const ONE = 'one-a-second.webm'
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
  await setField(page, `Pause ${index} hold of ${position} in seconds`, 5.2)
}

async function importClip(page: Page, name = NAME) {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) },
  ])
}

/** The frames of an export that are not blue, of the whole video or of `range`, and how many were read. */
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
    read: scan.frames.length,
    frames: scan.frames
      .filter(({ bands: { whole } }) => !isBlue(whole))
      .map(({ time, bands: { whole } }) => ({ time, ...whole })),
  }
}

/**
 * A blue slate, and the clip over all of it from 0.5 s on, covered: the
 * overlay appears and leaves in the middle of the video.
 */
async function addOverlay(page: Page, name = NAME) {
  const overlay = `overlay ${name} at position 1`
  await chooseFromAddMenu(page, ADD_SLATE)
  await setField(page, `Duration of ${SLATE} in seconds`, 13)
  await page.getByLabel(`Color of ${SLATE}`).fill('#0000ff')
  await chooseClipAction(page, name, 'Add as overlay')
  await trim(page, overlay)
  await setField(page, `Start time of ${overlay} in seconds`, 0.5)
  for (const [field, percent] of Object.entries({
    'Left edge': 0, 'Top edge': 0, Width: 100, Height: 100,
  })) {
    const of = ['Left edge', 'Width'].includes(field) ? 'width' : 'height'
    await setField(page, `${field} of ${overlay} (percent of frame ${of})`, percent)
  }
}

/**
 * A region from where the picture turns green, at 2 s, to where it turns
 * blue, at 4 s: green is what it hides. Two clips have it, and an overlay
 * over the right half, from 0.3 s on. The picture a <video> shows runs ahead of
 * its clock on a busy page, and behind it now and then, so a frame or two of
 * green stood uncovered at one end or the other (#1460).
 */
async function coverTheGreen(page: Page, end = 4, name = NAME) {
  await importClip(page, name)
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  await chooseClipAction(page, name, 'Add as overlay')
  const overlay = `overlay ${name} at position 1`
  for (const position of [`${name} at position 1`, overlay]) {
    await setField(page, `Trim out point of ${position} in seconds`, 4.3)
    // 0.8 s of red first: in Firefox the region comes on about 0.1 s early.
    await setField(page, `Trim in point of ${position} in seconds`, 1.2)
    await cover(page, position, [2, end], '#000000')
  }
  await setField(page, `Start time of ${overlay} in seconds`, 0.3)
  for (const [field, percent] of Object.entries({ 'Left edge': 50, 'Top edge': 0, Width: 50, Height: 100 })) {
    const of = ['Left edge', 'Width'].includes(field) ? 'width' : 'height'
    await setField(page, `${field} of ${overlay} (percent of frame ${of})`, percent)
  }
}

/** No green, and the picture itself before and after it: the region is not simply always on. */
function expectNoGreen(colours: BandAverage[], where: string) {
  expect(colours.filter(({ g }) => g > 40), `green in ${where}`).toEqual([])
  expect(colours.filter(({ r }) => r > 120).length, `red in ${where}`).toBeGreaterThan(2)
  expect(colours.filter(({ b }) => b > 120).length, `blue in ${where}`).toBeGreaterThan(2)
}


for (const slow of [0, 1300]) {
  test(`${slow} ms: a clip with long Pauses`, async ({ page }) => {
    test.setTimeout(240_000)
    await importClip(page)
    await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
    const first = `${NAME} at position 1`
    await trim(page, first)
    await cover(page, first)
    await pause(page, first, 1, 0)
    await pause(page, first, 2, 0.5)
    await chooseRowAction(page, first, 'Duplicate')
    if (slow) await holdSeeks(page, slow)
    const whole = await uncovered(page)
    console.log(`@@ clip ${slow}: ${whole.duration} s, ${whole.read} read, ${whole.frames.length} not blue, seeks ${slow ? await seeksHeld(page) : '-'}`)
    expect(whole.duration).toBeGreaterThan(20)
    expect(whole.frames).toEqual([])
  })
  for (const start of [0.5, 6]) test(`${slow} ms: an overlay from ${start} s with long Pauses`, async ({ page }) => {
    test.setTimeout(240_000)
    await importClip(page)
    await addOverlay(page)
    await setField(page, `Start time of ${OVERLAY} in seconds`, start)
    await cover(page, OVERLAY)
    await pause(page, OVERLAY, 1, 0)
    if (start < 1) await pause(page, OVERLAY, 2, 0.5)
    if (slow) await holdSeeks(page, slow)
    const whole = await uncovered(page)
    console.log(`@@ overlay ${start} ${slow}: ${whole.duration} s, ${whole.read} read, ${whole.frames.length} not blue, seeks ${slow ? await seeksHeld(page) : '-'}`)
    expect(whole.duration).toBeGreaterThan(12)
    expect(whole.frames).toEqual([])
  })
}
for (const { name, end, at, what } of [
  { name: NAME, end: 3.98, at: 3.99, what: 'thirty pictures a second (#1488)' },
  // The last green one is from 2.9 s, and stands to 3 s.
  { name: TEN, end: 2.92, at: 2.98, what: 'ten pictures a second (#1500)' },
  // The green one stands from 2 to 3 s.
  { name: ONE, end: 2.2, at: 2.9, what: 'one picture a second (#1506)' },
]) {
  for (const slow of [0, 1300]) test(`${slow} ms: a redaction covers a clip and an overlay for a whole Pause just past its end, at ${what}`, async ({ page }) => {
    test.setTimeout(240_000)
    await coverTheGreen(page, end, name)
    const overlay = `overlay ${name} at position 1`
    // From the start, so that its last pictures are not cut off with the clip's.
    await setField(page, `Start time of ${overlay} in seconds`, 0)
    for (const position of [`${name} at position 1`, overlay]) await pause(page, position, 1, Number((at - 1.2).toFixed(2)))
    if (slow) await holdSeeks(page, slow)
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const scan = await scanExportedFrames(page, await readFile(await (await downloadPromise).path()), {
      clip: { x: 0.1, y: 0.2, width: 0.3, height: 0.6 },
      overlay: { x: 0.6, y: 0.45, width: 0.3, height: 0.1 },
    }, 1 / 60)
    expect(scan.duration).toBeGreaterThan(3.4)
    for (const part of ['clip', 'overlay'] as const) {
      expectNoGreen(scan.frames.map(({ time, bands }) => ({ time, ...bands[part] })), `the ${part}`)
    }
  })
}

test('a seek to where it stands does not move it', async ({ page }) => {
  test.setTimeout(400_000)
  await page.goto('./')
  const row = await page.evaluate(async (video) => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const v = document.createElement('video')
    v.muted = true
    v.src = url
    await new Promise((r) => v.addEventListener('loadeddata', r, { once: true }))
    const seek = async (to: number) => {
      const done = new Promise((r) => v.addEventListener('seeked', r, { once: true }))
      v.currentTime = to
      await done
      return v.currentTime
    }
    let moved = 0
    let off = 0
    let n = 0
    const worst: string[] = []
    const from = performance.now()
    while (performance.now() - from < 60_000 && n < 3000) {
      const to = n % 2 ? Math.random() * 4.5 : Math.floor(Math.random() * 130) / 30
      const x = await seek(to)
      const y = await seek(v.currentTime + 0)
      n++
      if (x !== to) off++
      if (y !== x) { moved++; if (worst.length < 5) worst.push(`${to} ${x} ${y}`) }
    }
    let grid = 0
    const moves: string[] = []
    for (; grid < 4500 && performance.now() - from < 200_000; grid++) {
      // Whole milliseconds, on which the pictures of a WebM begin.
      const to = ((grid * 7) % 4500) / 1000
      const x = await seek(to)
      const y = await seek(v.currentTime + 0)
      if (y !== x) moves.push(`${to} ${x} ${y}`)
    }
    return `of ${grid} whole milliseconds ${moves.length} moved: ${moves.slice(0, 5).join('; ')}. ${n} places, ${off} read otherwise than asked, ${moved} moved by the second seek: ${worst.join('; ')}`
  }, (await readFile(join('e2e', 'fixtures', NAME))).toString('base64'))
  console.log(`@@ ${row}`)
})
