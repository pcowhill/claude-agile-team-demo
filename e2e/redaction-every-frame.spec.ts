import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { scanExportedFrames } from './decodedFrame'
import type { BandAverage } from './decodedFrame'
import { chooseFromFrameMenu } from './frameMenu'
import { holdSeeks, waitsForSeeks } from './holdSeeks'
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
/** The same with a tone (`speed-few-pictures.spec.ts` says how it was made). */
const ONE_SOUND = 'one-a-second-sound.webm'
/**
 * A VP8 file in two passes, whose middle is red up to 1.8 s, green from there,
 * and blue from the picture at 2.4 s on. The one before that is from 2.067 s,
 * and between them, at 2.1 s, the file has one that is never shown: from there
 * on Firefox can show the blue one (#1509). Pictures come 0.07 to 0.33 s apart.
 * Made with `ffmpeg -f lavfi -i "testsrc2=s=160x90:r=30:d=6" -vf "$F" -fps_mode
 * vfr -c:v libvpx -b:v 60k -auto-alt-ref 1 -lag-in-frames 16 -g 400`, once with
 * `-pass 1` and once with `-pass 2`, where F is
 * `drawbox=$B:color=red,drawbox=$B:color=lime:enable='gt(t,1.7)',drawbox=$B:color=blue:enable='gt(t,2.2)',select='(not(mod(n,9))+not(mod(n,31)))*not(eq(n,63))'`
 * and B `x=iw/4:y=ih/4:w=iw/2:h=ih/2:t=fill`.
 */
const HIDDEN = 'hidden-picture.webm'
/**
 * The same pictures, with a tone: Firefox's clock then goes on while a picture
 * stands, and not from one picture to the next. Made from that file with
 * `-f lavfi -i sine=f=300:r=48000:d=6 -c:v copy -c:a libopus -b:a 16k -shortest`.
 */
const HIDDEN_SOUND = 'hidden-picture-sound.webm'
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
async function addOverlay(page: Page, name = NAME) {
  const overlay = `overlay ${name} at position 1`
  await chooseFromAddMenu(page, ADD_SLATE)
  await setField(page, `Duration of ${SLATE} in seconds`, 3)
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

test('a redaction covers an overlay in every frame, as it appears and leaves and in a range that starts and ends in its Pauses (#1468)', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await importClip(page)
  await addOverlay(page)
  // The measurement sees the overlay where nothing covers it yet. A recorded
  // file ends when its last picture begins, so this one is a picture short of
  // 0.4 s, and up to 0.1 s short on a busy machine (#1486).
  const bare = await uncovered(page, { start: '0:01', end: '0:01.4' })
  expect(bare.read).toBeGreaterThan(5)
  expect(bare.frames.length).toBe(bare.read)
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
 * green stood uncovered at one end or the other (#1460). With a `start` of its
 * own the region hides what comes after the green.
 */
async function coverTheGreen(page: Page, end = 4, name = NAME, start = 2) {
  await importClip(page, name)
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  await chooseClipAction(page, name, 'Add as overlay')
  const overlay = `overlay ${name} at position 1`
  for (const position of [`${name} at position 1`, overlay]) {
    await setField(page, `Trim out point of ${position} in seconds`, 4.3)
    // 0.8 s of red first: in Firefox the region comes on about 0.1 s early.
    await setField(page, `Trim in point of ${position} in seconds`, 1.2)
    await cover(page, position, [start, end], '#000000')
  }
  await setField(page, `Start time of ${overlay} in seconds`, 0.3)
  for (const [field, percent] of Object.entries({ 'Left edge': 50, 'Top edge': 0, Width: 50, Height: 100 })) {
    const of = ['Left edge', 'Width'].includes(field) ? 'width' : 'height'
    await setField(page, `${field} of ${overlay} (percent of frame ${of})`, percent)
  }
}

/** `coverTheGreen`, with the clip twice, on a page kept busy from here on. */
async function hideTheGreen(page: Page) {
  await coverTheGreen(page)
  await chooseRowAction(page, `${NAME} at position 1`, 'Duplicate')
  await page.evaluate(() => {
    setInterval(() => {
      const from = performance.now()
      while (performance.now() - from < 40);
    }, 80)
  })
}

/** No green, and the picture itself before and after it: the region is not simply always on. */
function expectNoGreen(colours: BandAverage[], where: string) {
  expect(colours.filter(({ g }) => g > 40), `green in ${where}`).toEqual([])
  expect(colours.filter(({ r }) => r > 120).length, `red in ${where}`).toBeGreaterThan(2)
  expect(colours.filter(({ b }) => b > 120).length, `blue in ${where}`).toBeGreaterThan(2)
}

test('an export covers what appears and goes in the middle of a clip and of an overlay, on a busy page (#1460)', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000)
  await hideTheGreen(page)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile(await (await downloadPromise).path())

  // Read on a page of its own: the first one is still busy.
  const scan = await scanExportedFrames(await context.newPage(), exported, {
    clip: { x: 0.1, y: 0.2, width: 0.3, height: 0.6 },
    overlay: { x: 0.6, y: 0.45, width: 0.3, height: 0.1 },
  }, 1 / 60)
  expect(scan.duration).toBeGreaterThan(5.8)
  for (const part of ['clip', 'overlay'] as const) {
    expectNoGreen(scan.frames.map(({ time, bands }) => ({ time, ...bands[part] })), `the ${part}`)
  }
})

/**
 * Plays the Preview to its end, and gives the middle of the clip and of the
 * overlay as they are on the screen: the visible ones of a layer's video and
 * its canvases, drawn over each other right after each frame of the page.
 */
async function seenInPreview(page: Page): Promise<Record<'clip' | 'overlay', BandAverage[]>> {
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
          // Measurement for #1585, not to be merged.
          const video = card.querySelector('video')!
          const slider = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
          ;((window as unknown as { log: string[] }).log ??= []).push(`${layer[0]} ${Math.round(performance.now())} head ${Number(slider.value).toFixed(2)} clock ${video.currentTime.toFixed(3)}${video.paused ? 'p' : ''}${video.seeking ? 's' : ''} ${a < 255 ? 'none' : r > 120 ? 'red' : b > 120 ? 'blue' : g > 40 ? 'GREEN' : 'covered'}`)
          if (a === 255) seen[layer].push({ r, g, b })
        }
      })
    }
    look()
  })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 15_000 })
  return await page.evaluate(() => (window as unknown as { seen: Record<'clip' | 'overlay', BandAverage[]> }).seen)
}

for (const [what, busy] of [['kept busy', true], ['left alone', false]] as const) {
  for (const out of [4.3, 5]) {
    test(`the Preview covers it too, while it plays (#1460), ${what}, Out at ${out}`, async ({ page }) => {
      if (busy) await hideTheGreen(page)
      else {
        await coverTheGreen(page)
        await chooseRowAction(page, `${NAME} at position 1`, 'Duplicate')
      }
      await setField(page, `Trim out point of overlay ${NAME} at position 1 in seconds`, out)
      const seen = await seenInPreview(page)
      const log = (await page.evaluate(() => (window as unknown as { log: string[] }).log)).filter((line) => line.startsWith('o'))
      const clockOf = (line: string) => parseFloat(line.split('clock ')[1])
      const after = log.slice(log.findIndex((line) => clockOf(line) >= 3.5))
      const first = after.find((line) => line.endsWith('blue'))
      const at = (line: string) => Number(line.split(' ')[1])
      const tail = after.filter((line) => clockOf(line) > 3.9)
      const gap = Math.max(...tail.slice(1).map((line, n) => at(line) - at(tail[n])))
      console.log(`MEASURE ${what} ${out}: blue ${log.filter((line) => line.endsWith('blue')).length}, first at ${first === undefined ? 'never' : clockOf(first)}, longest gap ${gap} ms`)
      expectNoGreen(seen.clip, 'the clip')
      expectNoGreen(seen.overlay, 'the overlay')
    })
  }
}

test('a transition into a later clip of the same file never shows a redacted one before it (#1535)', async ({ page }) => {
  test.setTimeout(90_000)
  // Three clips of one file: red with a blue region over all of it, green,
  // and blue. The export's two elements take turns, so the third clip is on
  // the one that played the first.
  await importClip(page)
  const add = page.getByRole('button', { name: `Add ${NAME} to timeline` })
  for (let count = 0; count < 3; count++) await add.click()
  const [first, second, third] = [1, 2, 3].map((position) => `${NAME} at position ${position}`)
  await trim(page, first)
  await setField(page, `Trim out point of ${second} in seconds`, 3.9)
  await setField(page, `Trim in point of ${second} in seconds`, 2.1)
  await setField(page, `Trim in point of ${third} in seconds`, 4.1)
  await cover(page, first)
  for (const [before, after] of [[1, 2], [2, 3]]) {
    await page.getByRole('button', { name: `Add transition between position ${before} and ${after}` }).click()
  }
  // The third clip's Pause has begun by the time its element is ready, so it
  // is sought again at once. In a recording with few key frames a seek takes
  // long; here every one is made to say so for 0.2 s.
  await pause(page, third, 1, 0.1)
  await page.evaluate(() => {
    const proto = HTMLMediaElement.prototype
    const until = new WeakMap<HTMLMediaElement, number>()
    const property = (name: string) => Object.getOwnPropertyDescriptor(proto, name)!
    const [time, ready, seeking] = ['currentTime', 'readyState', 'seeking'].map(property)
    const slow = (element: HTMLMediaElement) => performance.now() < (until.get(element) ?? 0)
    Object.defineProperties(proto, {
      currentTime: { ...time, set(value: number) { until.set(this, performance.now() + 200); time.set!.call(this, value) } },
      readyState: { ...ready, get() { return slow(this) ? Math.min(ready.get!.call(this), HTMLMediaElement.HAVE_METADATA) : ready.get!.call(this) } },
      seeking: { ...seeking, get() { return slow(this) || seeking.get!.call(this) } },
    })
  })
  const { read, frames } = await uncovered(page)
  expect(read).toBeGreaterThan(60)
  // Green gives way to blue in the second transition, and no frame has red.
  expect(frames.some(({ g }) => g > 200)).toBe(true)
  expect(frames.filter(({ r }) => r > 20)).toEqual([])
})

test('a clip that is not there when its transition ends never shows a redacted one before it (#1539)', async ({ page }) => {
  test.setTimeout(120_000)
  // As above, without the Pause: red with a blue region over all of it, green, and blue.
  await importClip(page)
  const add = page.getByRole('button', { name: `Add ${NAME} to timeline` })
  for (let count = 0; count < 3; count++) await add.click()
  const [first, second, third] = [1, 2, 3].map((position) => `${NAME} at position ${position}`)
  await trim(page, first)
  await setField(page, `Trim out point of ${second} in seconds`, 3.9)
  await setField(page, `Trim in point of ${second} in seconds`, 2.1)
  await setField(page, `Trim in point of ${third} in seconds`, 4.1)
  await cover(page, first)
  for (const [before, after] of [[1, 2], [2, 3]]) {
    await page.getByRole('button', { name: `Add transition between position ${before} and ${after}` }).click()
  }
  await holdSeeks(page)
  const { read, duration, frames } = await uncovered(page)
  const waits = await waitsForSeeks(page)
  expect(waits.filter((seconds) => seconds > 1).length, `both clips took longer than their transition of 1 s, of ${waits.join(', ')} s`).toBeGreaterThanOrEqual(2)
  expect(read).toBeGreaterThan(60)
  // Green, and then the third clip's blue to the end. No frame has red.
  expect(frames.some(({ g }) => g > 200)).toBe(true)
  expect(Math.max(...frames.map(({ time }) => time))).toBeLessThan(duration - 0.5)
  expect(frames.filter(({ r }) => r > 20)).toEqual([])
})

test('a redaction covers a clip that a transition brings in late, while it is sought again (#1535)', async ({ page }) => {
  test.setTimeout(90_000)
  await importClip(page)
  await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
  // Red to the end, and long enough to be playing when the transition begins.
  await setField(page, `Trim out point of ${NAME} at position 1 in seconds`, 1.9)
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: ONE, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', ONE)) },
  ])
  await page.getByRole('button', { name: `Add ${ONE} to timeline` }).click()
  const incoming = `${ONE} at position 2`
  await setField(page, `Trim in point of ${incoming} in seconds`, 2.9)
  // It comes in on the last of the green picture, which is covered. The next is blue.
  await cover(page, incoming, [2, 2.99], '#000000')
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  // In a recording with few key frames a seek takes long; here every one is
  // made to last 0.35 s, and the element plays on from then. The clip is then
  // that late when it is there, so it is sought again at once, to the blue
  // picture. Firefox says that it has a picture for a moment more, and that is
  // still the green one.
  await page.evaluate(() => {
    const SEEK_MS = 350
    const proto = HTMLMediaElement.prototype
    const sought = new WeakMap<HTMLMediaElement, number>()
    const waiting = new WeakMap<HTMLMediaElement, number>()
    const property = (name: string) => Object.getOwnPropertyDescriptor(proto, name)!
    const [time, ready, seeking, paused] = ['currentTime', 'readyState', 'seeking', 'paused'].map(property)
    const { play, pause } = proto
    const since = (element: HTMLMediaElement) => performance.now() - (sought.get(element) ?? -Infinity)
    const later = (element: HTMLMediaElement) => {
      pause.call(element)
      clearTimeout(waiting.get(element))
      waiting.set(element, window.setTimeout(() => {
        waiting.delete(element)
        void play.call(element)
      }, SEEK_MS - since(element)))
    }
    const again: number[] = []
    Object.assign(window, { again })
    Object.defineProperties(proto, {
      currentTime: { ...time, set(value: number) {
        const { paused: stands } = this
        if (!stands) again.push(value)
        sought.set(this, performance.now())
        time.set!.call(this, value)
        if (!stands) later(this)
      } },
      readyState: { ...ready, get() {
        const real = ready.get!.call(this)
        return since(this) > 10 && since(this) < SEEK_MS ? Math.min(real, HTMLMediaElement.HAVE_METADATA) : real
      } },
      seeking: { ...seeking, get() { return since(this) < SEEK_MS || seeking.get!.call(this) } },
      paused: { ...paused, get() { return !waiting.has(this) && paused.get!.call(this) } },
    })
    proto.play = function (this: HTMLMediaElement) {
      if (since(this) >= SEEK_MS) return play.call(this)
      later(this)
      return Promise.resolve()
    }
    proto.pause = function (this: HTMLMediaElement) {
      clearTimeout(waiting.get(this))
      waiting.delete(this)
      pause.call(this)
    }
  })
  const { frames } = await uncovered(page)
  const again = await page.evaluate(() => (window as unknown as { again: number[] }).again)
  expect(again.filter((time) => time > 3), 'seeks to the blue picture').not.toEqual([])
  expect(frames.filter(({ g }) => g > 20), 'green in the export').toEqual([])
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

/**
 * A region ends just before its last green picture gives way to the next
 * one, and the picture is held between the two: it is still the green one,
 * whose own time is inside. The clock alone said that the region was over,
 * and the green stood there for the rest of the Pause.
 */
for (const { name, end, at, what } of [
  { name: NAME, end: 3.98, at: 3.99, what: 'thirty pictures a second (#1488)' },
  // The last green one is from 2.9 s, and stands to 3 s.
  { name: TEN, end: 2.92, at: 2.98, what: 'ten pictures a second (#1500)' },
  // The green one stands from 2 to 3 s.
  { name: ONE, end: 2.2, at: 2.9, what: 'one picture a second (#1506)' },
]) {
  test(`a redaction covers a clip and an overlay for a whole Pause just past its end, at ${what}`, async ({ page }) => {
    test.setTimeout(120_000)
    await coverTheGreen(page, end, name)
    const overlay = `overlay ${name} at position 1`
    // From the start, so that its last pictures are not cut off with the clip's.
    await setField(page, `Start time of ${overlay} in seconds`, 0)
    for (const position of [`${name} at position 1`, overlay]) await pause(page, position, 1, Number((at - 1.2).toFixed(2)))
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

for (const { name, end, from = 2.2, where } of [
  { name: ONE, end: 2.2, where: 'from its end on (#1508)' },
  // Firefox left the green picture on past 3 s, where the next one begins (#1511).
  { name: ONE_SOUND, end: 3, where: 'from 0.8 s before its end on, with sound (#1511)' },
  { name: ONE_SOUND, end: 3, from: 2.95, where: 'from 0.05 s before its end on, with sound (#1511)' },
]) {
  test(`a redaction covers the last picture of a clip and of an overlay that play at 8× ${where}`, async ({ page, browserName }) => {
    test.setTimeout(120_000)
    await coverTheGreen(page, end, name)
    const overlay = `overlay ${name} at position 1`
    await setField(page, `Start time of ${overlay} in seconds`, 0)
    for (const position of [`${name} at position 1`, overlay]) {
      await chooseEffect(page, position, 'Speed segment')
      await setField(page, `Speed segment 1 end of ${position} in seconds`, 3.1)
      await setField(page, `Speed segment 1 start of ${position} in seconds`, Number((from - 1.2).toFixed(2)))
      await setField(page, `Speed segment 1 factor of ${position}`, 8)
    }
    // 1 s at 1×, and 2.1 s at 8×: 0.1 s of it is the green picture. Or 1.75 s and 1.35 s, of which 0.006 s is.
    await expect(page.getByTestId('timeline-total')).toHaveText(from === 2.2 ? '0:01' : '0:02')
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const scan = await scanExportedFrames(page, await readFile(await (await downloadPromise).path()), {
      clip: { x: 0.1, y: 0.2, width: 0.3, height: 0.6 },
      overlay: { x: 0.6, y: 0.45, width: 0.3, height: 0.1 },
    }, 1 / 60)
    expect(scan.duration).toBeGreaterThan(1.1)
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
    const seen = await seenInPreview(page)
    for (const part of ['clip', 'overlay'] as const) {
      const colours = scan.frames.map(({ time, bands }) => ({ time, ...bands[part] }))
      // In Firefox the clock can stand for most of the 0.16 s that are left, and the region with it (#1610).
      if (browserName === 'chromium') expectNoGreen(colours, `the ${part}`)
      expect(colours.filter(({ g }) => g > 40), `green in the ${part}`).toEqual([])
      expect(colours.filter(({ r }) => r > 120).length, `red in the ${part}`).toBeGreaterThan(20)
      expect(seen[part].filter(({ r }) => r > 120).length, `red in the ${part} in the Preview`).toBeGreaterThan(2)
      // With sound, Firefox's Preview can leave it uncovered for a frame or two at this rate (#1604).
      if (browserName === 'firefox' && name === ONE_SOUND) continue
      expect(seen[part].filter(({ g }) => g > 40), `green in the ${part} in the Preview`).toEqual([])
    }
  })
}

// Firefox let the blue picture from 3 s flash up when it would have come at the speed before, so up to 0.8 s early.
for (const { name, sound } of [{ name: ONE, sound: 'without sound' }, { name: ONE_SOUND, sound: 'with sound' }]) {
  for (const { factor, start, end, lasts, slows } of [
    { factor: 0.5, start: 1, end: 1.9, lasts: '0:03', slows: 'from 1× to 0.5×' },
    { factor: 8, start: 0, end: 1, lasts: '0:01', slows: 'from 8× to 1×' },
  ]) {
    test(`a redaction covers the next picture of a clip and of an overlay that slow down before it, ${slows}, ${sound} (#1605)`, async ({ page }) => {
      test.setTimeout(120_000)
      await coverTheGreen(page, 4.3, name, 3)
      const overlay = `overlay ${name} at position 1`
      await setField(page, `Start time of ${overlay} in seconds`, 0)
      for (const position of [`${name} at position 1`, overlay]) {
        await setField(page, `Trim out point of ${position} in seconds`, 3.5)
        await chooseEffect(page, position, 'Speed segment')
        await setField(page, `Speed segment 1 end of ${position} in seconds`, end)
        await setField(page, `Speed segment 1 start of ${position} in seconds`, start)
        await setField(page, `Speed segment 1 factor of ${position}`, factor)
      }
      await expect(page.getByTestId('timeline-total')).toHaveText(lasts)
      const downloadPromise = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Export Project…' }).click()
      await page.getByRole('button', { name: 'Export', exact: true }).click()
      const scan = await scanExportedFrames(page, await readFile(await (await downloadPromise).path()), {
        clip: { x: 0.1, y: 0.2, width: 0.3, height: 0.6 },
        overlay: { x: 0.6, y: 0.45, width: 0.3, height: 0.1 },
      }, 1 / 60)
      await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
      const seen = await seenInPreview(page)
      for (const part of ['clip', 'overlay'] as const) {
        for (const [colours, where] of [
          [scan.frames.map(({ time, bands }) => ({ time, ...bands[part] })), `the ${part}`],
          [seen[part], `the ${part} in the Preview`],
        ] as const) {
          expect(colours.filter(({ b }) => b > 40), `blue in ${where}`).toEqual([])
          // At 8× Firefox can be past the 0.8 s of green by the time it is told to slow down.
          const isBare = ({ r, g }: { r: number; g: number }) => g > 120 || (factor === 8 && r > 120)
          expect(colours.filter(isBare).length, `uncovered in ${where}`).toBeGreaterThan(2)
        }
      }
    })
  }
}

// A clip that a transition brings in, and that takes longer to seek than it lasts, is played on to its place at 1× and
// goes on from there at its own speed. Firefox then let its next picture come when it would have at 1×.
for (const { goes, parts, outPoint, hides } of [
  // Blue came 0.7 s of the file early, before its region: in 15 of 25 such exports with sound, and in 3 without.
  { goes: 'slower', parts: [[0, 0.6, 0.25]], outPoint: 2.5, hides: 'the blue that comes next' },
  // Green stayed to the clip's end, after its region: in all 25 with sound. Without, the clip never got to the blue.
  { goes: 'faster', parts: [[0, 0.175, 0.25], [0.175, 2.2, 4]], outPoint: 4.1, hides: 'the green on show' },
] as const) {
  for (const { name, sound } of [{ name: ONE, sound: 'without sound' }, { name: ONE_SOUND, sound: 'with sound' }]) {
    test(`a redaction covers ${hides} where a clip ${sound} lands late in a transition and goes on ${goes} (#1616)`, async ({ page }) => {
      test.setTimeout(120_000)
      await page.goto('./')
      const video = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
      await holdSeeks(page, 1200)
      const { base64, rates } = await page.evaluate(async ({ video, parts, outPoint, goes }) => {
        const { exportTimeline } = (await import(
          /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
        )) as typeof import('../src/lib/exportVideo')
        const url = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
        const clip = (id: string, inPoint: number, outPoint: number) =>
          ({ id, clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint, outPoint })
        const [start, end] = goes === 'slower' ? [3, 5] : [2, 3]
        const redactions = [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start, end, style: 'solid', color: '#000000' }]
        // Three times over, as it did not go wrong every time.
        const times = [0, 1, 2]
        const rates: number[] = []
        const rate = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!
        Object.defineProperty(HTMLVideoElement.prototype, 'playbackRate', {
          ...rate,
          set(this: HTMLVideoElement, to: number) {
            if (!this.paused && to !== 0 && to !== rates.at(-1)) rates.push(to)
            rate.set!.call(this, to)
          },
        })
        const blob = await exportTimeline({
          entries: times.flatMap((time) => [clip(`a${time}`, 0.1, 0.95), { ...clip(`b${time}`, 1.9, outPoint), redactions }]),
          transitions: times.map((time) => ({ id: `t${time}`, beforeId: `a${time}`, afterId: `b${time}`, type: 'crossfade', duration: 0.8 })),
          remaps: times.flatMap((time) => parts.map(([start, end, factor]) =>
            ({ id: `${time} ${start}`, entryId: `b${time}`, kind: 'speed', start, end, factor }))),
        } as unknown as Parameters<typeof exportTimeline>[0])
        let binary = ''
        for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte)
        return { base64: btoa(binary), rates }
      }, { video, parts, outPoint, goes })
      // It was played on to its place.
      expect(rates.filter((rate) => rate === 1).length, `the speeds: ${rates.join(' ')}`).toBeGreaterThanOrEqual(3)
      const { frames } = await scanExportedFrames(page, Buffer.from(base64, 'base64'), { whole: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 } }, 1 / 60)
      const colours = frames.map(({ time, bands: { whole } }) => ({ time, ...whole }))
      const [hidden, shown] = goes === 'slower' ? (['b', 'g'] as const) : (['g', 'b'] as const)
      expect(colours.filter((colour) => colour[hidden] > 40), hides).toEqual([])
      expect(colours.filter((colour) => colour[shown] > 120).length, 'what is not hidden').toBeGreaterThan(20)
    })
  }
}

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

for (const { kind, name, end, last, after, what } of (['clip', 'overlay'] as const).flatMap((kind) => [
  { kind, name: NAME, end: 3.98, last: 3.99, after: 4.05, what: '(#1488)' },
  // The last green picture is from 2.9 s, and stands to 3 s.
  { kind, name: TEN, end: 2.92, last: 2.98, after: 3.1, what: 'at ten pictures a second (#1496)' },
  { kind, name: ONE, end: 2.2, last: 2.9, after: 3.1, what: 'at one picture a second (#1506)' },
])) {
  test(`the paused Preview and a saved frame hide the same picture of a redacted ${kind}, just past the region ${what}`, async ({
    page,
  }) => {
    await importClip(page, name)
    const position = kind === 'clip' ? `${name} at position 1` : `overlay ${name} at position 1`
    if (kind === 'clip') {
      await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
    } else {
      await addOverlay(page, name)
      await setField(page, `Duration of ${SLATE} in seconds`, 4)
    }
    await setField(page, `Trim out point of ${position} in seconds`, 4.3)
    await setField(page, `Trim in point of ${position} in seconds`, 1.2)
    await cover(page, position, [2, end], '#000000')
    const appears = kind === 'clip' ? 0 : 0.5
    /** The Preview and a saved frame at `time` seconds into the source. */
    const both = async (time: number) => {
      // From far off: a paused overlay does not follow a step under 0.25 s.
      await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
      await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(Number((appears + time - 1.2).toFixed(2))))
      // Longer than a picture takes to come on, and than #1460's fix covered.
      await page.waitForTimeout(600)
      const preview = await middle(page, await page.getByTestId('preview-frame').screenshot())
      const savedPromise = page.waitForEvent('download')
      await chooseFromFrameMenu(page, 'preview-save-frame')
      const saved = await middle(page, await readFile(await (await savedPromise).path()))
      return [preview, saved].map(({ r, g, b }) => (g > 40 ? 'green' : b > 120 ? 'blue' : r > 120 ? 'red' : 'covered'))
    }
    expect(await both(1.9), 'before the region').toEqual(['red', 'red'])
    expect(await both(last), 'on its last picture').toEqual(['covered', 'covered'])
    expect(await both(after), 'on the pictures after it').toEqual(['blue', 'blue'])
  })
}

for (const file of ['still being read', 'one that cannot be read'] as const) {
  test(`a redaction covers a picture that stands long while the times of its file are not known: ${file} (#1514)`, async ({
    page, browserName,
  }) => {
    test.setTimeout(60_000)
    // Zeros after the end: a browser plays the file as before, and the app
    // finds no element there, so it knows none of the picture times.
    const name = 'recording.webm'
    const bytes = await readFile(join('e2e', 'fixtures', ONE))
    const buffer = file === 'still being read' ? bytes : Buffer.concat([bytes, Buffer.alloc(64)])
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([{ name, mimeType: 'video/webm', buffer }])
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
    const position = `${name} at position 1`
    await setField(page, `Trim out point of ${position} in seconds`, 4.3)
    await setField(page, `Trim in point of ${position} in seconds`, 1.2)
    if (file === 'still being read') {
      await page.evaluate(() => {
        const read = window.fetch
        const ready = new Promise<void>((resolve) => Object.assign(window, { letRead: resolve }))
        window.fetch = async (...request) => {
          await ready
          return read(...request)
        }
      })
    }
    // The green picture is from 2 s, and stands to 3 s.
    await cover(page, position, [2, 2.2], '#000000')
    const at = async (time: number) => {
      await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(Number((time - 1.2).toFixed(2))))
      // Longer than a picture takes to come on.
      await page.waitForTimeout(600)
    }
    const colour = async (png: Buffer) => {
      const { r, g, b } = await middle(page, png)
      return g > 40 ? 'green' : b > 120 ? 'blue' : r > 120 ? 'red' : 'covered'
    }
    const preview = async () => colour(await page.getByTestId('preview-frame').screenshot())
    // Chromium says which picture it shows, so it needs no times.
    const past = browserName === 'chromium' ? 'blue' : 'covered'
    await at(1.9)
    expect(await preview(), 'before the region').toBe('red')
    await at(2.9)
    expect(await preview(), 'on the last of the picture').toBe('covered')
    await at(3.1)
    expect(await preview(), 'on the next picture').toBe(past)
    if (file === 'still being read') {
      await page.evaluate(() => (window as unknown as { letRead: () => void }).letRead())
      await expect.poll(preview, { message: 'on the next picture, once the file is read' }).toBe('blue')
      return
    }
    const saved = async () => {
      const downloadPromise = page.waitForEvent('download')
      await chooseFromFrameMenu(page, 'preview-save-frame')
      return colour(await readFile(await (await downloadPromise).path()))
    }
    expect(await saved(), 'the saved frame on the next picture').toBe(past)
    await at(2.9)
    expect(await saved(), 'the saved frame on the last of the picture').toBe('covered')
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const scan = await scanExportedFrames(page, await readFile(await (await downloadPromise).path()), {
      whole: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
    }, 1 / 30)
    const colours = scan.frames.map(({ time, bands: { whole } }) => ({ time, ...whole }))
    expect(colours.filter(({ g }) => g > 40), 'green in the export').toEqual([])
    expect(colours.filter(({ r }) => r > 120).length, 'red in the export').toBeGreaterThan(10)
  })
}

test('a redaction covers a picture that Firefox shows before its own time, in the Preview, a saved frame and an export (#1509)', async ({
  page, browserName,
}) => {
  test.setTimeout(180_000)
  await importClip(page, HIDDEN)
  await page.getByRole('button', { name: `Add ${HIDDEN} to timeline` }).click()
  await chooseClipAction(page, HIDDEN, 'Add as overlay')
  const overlay = `overlay ${HIDDEN} at position 1`
  for (const position of [`${HIDDEN} at position 1`, overlay]) {
    await setField(page, `Trim out point of ${position} in seconds`, 3)
    await setField(page, `Trim in point of ${position} in seconds`, 1.2)
    await cover(page, position, [2.4, 3], '#000000')
  }
  for (const [field, percent] of Object.entries({ 'Left edge': 50, 'Top edge': 0, Width: 50, Height: 100 })) {
    const of = ['Left edge', 'Width'].includes(field) ? 'width' : 'height'
    await setField(page, `${field} of ${overlay} (percent of frame ${of})`, percent)
  }
  // Inside the coloured middle: of the clip, whose right half is under the overlay, and of that.
  const bands = {
    clip: { x: 0.3, y: 0.3, width: 0.15, height: 0.4 },
    overlay: { x: 0.68, y: 0.42, width: 0.14, height: 0.16 },
  }
  const colourOf = ({ r, g, b }: BandAverage) =>
    (b > 120 ? 'blue' : g > 120 ? 'green' : r > 120 ? 'red' : r + g + b < 60 ? 'covered' : `${r}, ${g}, ${b}`)
  const colours = async (png: Buffer) => {
    const read = await page.evaluate(async ({ base64, bands }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')!
      canvas.width = canvas.height = 1
      const { naturalWidth: w, naturalHeight: h } = image
      return bands.map(({ x, y, width, height }) => {
        context.drawImage(image, x * w, y * h, width * w, height * h, 0, 0, 1, 1)
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data
        return { r, g, b }
      })
    }, { base64: png.toString('base64'), bands: Object.values(bands) })
    return read.map(colourOf)
  }

  const early = browserName === 'firefox' ? 'covered' : 'green'
  for (const [time, colour] of [[1.7, 'red'], [2.03, 'green'], [2.14, early], [2.25, early], [2.35, early], [2.5, 'covered']] as const) {
    // From far off: a paused overlay does not follow a step under 0.25 s.
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(Number((time - 1.2).toFixed(2))))
    // Longer than a picture takes to come on.
    await page.waitForTimeout(600)
    expect(await colours(await page.getByTestId('preview-frame').screenshot()), `the Preview at ${time} s`).toEqual([colour, colour])
  }

  /** Of frames in which none may be blue, how many are uncovered. */
  const noBlue = (seen: BandAverage[], where: string) => {
    const colours = seen.map(colourOf)
    expect(colours.length, `frames of ${where}`).toBeGreaterThan(5)
    expect(colours.filter((colour) => colour === 'blue'), `blue in ${where}`).toEqual([])
    return colours.filter((colour) => colour === 'red' || colour === 'green').length
  }
  const exported = async (start?: string) => {
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    if (start !== undefined) {
      await page.getByTestId('export-range-start').fill(start)
      await page.getByTestId('export-range-end').fill('0:01.8')
      await expect(page.getByTestId('export-range-error')).toHaveCount(0)
    }
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    return await scanExportedFrames(page, await readFile(await (await downloadPromise).path()), bands, 1 / 60)
  }
  // From the start, and from 2.25 s of the file, where Firefox shows the blue picture after the seek.
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
  const played = await seenInPreview(page)
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('1.05')
  const playedFromThere = await seenInPreview(page)
  const whole = await exported()
  const fromThere = await exported('0:01.05')
  expect(whole.duration).toBeGreaterThan(1.5)
  for (const layer of ['clip', 'overlay'] as const) {
    const of = (scan: typeof whole) => scan.frames.map((frame) => frame.bands[layer])
    noBlue(playedFromThere[layer], `the ${layer} in the Preview, from there`)
    noBlue(of(fromThere), `the ${layer} in the file, from there`)
    // The region is not simply always on. Red and green are counted together,
    // for 0.9 s: of the green alone, from 1.8 to 2.1 s, a slow machine drew two frames.
    expect(noBlue(played[layer], `the ${layer} in the Preview`), `uncovered: the ${layer} in the Preview`).toBeGreaterThan(5)
    expect(noBlue(of(whole), `the ${layer} in the file`), `uncovered: the ${layer} in the file`).toBeGreaterThan(5)
  }
  // Last: after a saved frame, Firefox can stop drawing the page (#1568).
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('1.05')
  const savedPromise = page.waitForEvent('download')
  await chooseFromFrameMenu(page, 'preview-save-frame')
  expect(await colours(await readFile(await (await savedPromise).path())), 'a saved frame at 2.25 s').toEqual([early, early])
})

test('a redaction that ends before a picture that is never shown covers the one before it for as long as it is on (#1509)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await importClip(page, HIDDEN_SOUND)
  await page.getByRole('button', { name: `Add ${HIDDEN_SOUND} to timeline` }).click()
  const clip = `${HIDDEN_SOUND} at position 1`
  await setField(page, `Trim out point of ${clip} in seconds`, 3)
  await setField(page, `Trim in point of ${clip} in seconds`, 1.2)
  // All that is green. The last picture of it is from 2.067 s, and is on up to 2.4 s when the video plays on to there.
  await cover(page, clip, [1.8, 2.09], '#000000')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const scan = await scanExportedFrames(page, await readFile(await (await downloadPromise).path()),
    { clip: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 } }, 1 / 60)
  expectNoGreen(scan.frames.map(({ time, bands }) => ({ time, ...bands.clip })), 'the file')
  const { clip: seen } = await seenInPreview(page)
  expectNoGreen(seen, 'the Preview')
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
