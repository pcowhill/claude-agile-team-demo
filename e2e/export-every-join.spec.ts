import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { holdSeeks, seeksHeld } from './holdSeeks'
import { heardIn } from './previewSound'
import { ADD_PROGRESS_BAR, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect } from './timelineRowMenu'

/**
 * An export from clip to clip, with every kind of clip (#1555). Each fix of
 * how an export goes from one clip to the next was right for the clips it was
 * tested with, and wrong for another kind: one without sound, one whose sound
 * ends first, one that plays where an earlier clip of its file has played, or
 * one in a video with a speed segment.
 *
 * So every video here is four clips of one file: a cut, a transition, and a
 * second transition, whose clip comes in on the element that played the
 * second clip. What is checked in it holds whatever the clips are.
 *
 * To add a kind of clip, make its file as below and name it in FILES.
 */

/**
 * The files have four stretches to keep, CLIPS, with 0.8 s before and between
 * them to trim away. What is trimmed away is red, with a tone of 2600 Hz.
 * What is kept has green only, a step more in each stretch, and a tone of its
 * own. A stretch's tone begins 0.1 s before its picture and ends 0.15 s after
 * it, as Firefox stops a sound up to 0.11 s late anywhere (#1546).
 *
 *   green='60*between(N,24,53)+120*between(N,78,113)+180*between(N,138,188)+240*between(N,213,290)'
 *   tone='500*between(t,0.7,1.95)+900*between(t,2.5,3.95)+1300*between(t,4.5,6.45)+1700*between(t,7,9.85)'
 *   picture="color=black:size=320x180:rate=30,format=gbrp,geq=r='255*not($green)':g='$green':b=0"
 *   sound="aevalsrc='0.3*sin(2*PI*t*($tone+2600*not($tone)))':s=48000"
 *   as='-c:v libvpx -b:v 60k -g 30 -auto-alt-ref 0 -c:a libopus -b:a 24k'
 *   ffmpeg -f lavfi -i "$picture" -f lavfi -i "$sound" $as -t 10.5 joins.webm
 *   ffmpeg -f lavfi -i "$picture" $as -t 9.7 joins-silent.webm
 *   ffmpeg -f lavfi -i "$picture" -f lavfi -i "$sound" -af atrim=end=5.3 $as -t 9.7 joins-sound-ends-first.webm
 *
 * The sound of the last ends 0.7 s into the third clip. It and the silent one
 * end where the fourth clip does: a clock that stops for good in Firefox does
 * so near the end of its file (#1544).
 */
const FILES = [
  { kind: 'with sound', name: 'joins.webm', heard: 4 },
  { kind: 'without sound', name: 'joins-silent.webm', heard: 0 },
  { kind: 'whose sound ends before the picture', name: 'joins-sound-ends-first.webm', heard: 2 },
] as const
const CLIPS = [
  { from: 0.8, to: 1.8 },
  { from: 2.6, to: 3.8 },
  { from: 4.6, to: 6.3 },
  { from: 7.1, to: 9.7 },
] as const
/** How long the transitions into the third and the fourth clip are. */
const TRANSITIONS = [0.6, 1]
const TONES = [500, 900, 1300, 1700]
const TRIMMED_TONE = 2600

const SEEKS = [
  { how: 'that seek at once', ms: 0 },
  // Its clip lands while the transition lasts, behind its place.
  { how: 'that take 0.2 s to seek', ms: 200 },
  // Its clip lands after the transition's end.
  { how: 'that take 1.2 s to seek', ms: 1200 },
] as const

const setField = async (page: Page, name: string, value: number) => {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value.toFixed(1))
  await field.blur()
}

/** The four clips, and a progress bar. Returns how long the video is, in seconds. */
async function build(page: Page, name: string, speed: boolean): Promise<number> {
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) },
  ])
  for (const [index, { from, to }] of CLIPS.entries()) {
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
    await setField(page, `Trim out point of ${name} at position ${index + 1} in seconds`, to)
    await setField(page, `Trim in point of ${name} at position ${index + 1} in seconds`, from)
  }
  for (const [index, seconds] of TRANSITIONS.entries()) {
    const between = `between position ${index + 2} and ${index + 3}`
    await page.getByRole('button', { name: `Add transition ${between}` }).click()
    await setField(page, `Transition duration ${between} in seconds`, seconds)
  }
  if (speed) {
    // In Firefox, one anywhere has all of the clips' sound come through
    // elements of their own (#611).
    const row = `${name} at position 4`
    await chooseEffect(page, row, 'Speed segment')
    await setField(page, `Speed segment 1 factor of ${row}`, 2)
    await setField(page, `Speed segment 1 end of ${row} in seconds`, 1.6)
    await setField(page, `Speed segment 1 start of ${row} in seconds`, 1.2)
  }
  // It is as full as the video has got, so it says what the time is in each frame.
  await chooseFromAddMenu(page, ADD_PROGRESS_BAR)
  await setField(page, 'Progress bar thickness (percent of frame height)', 5)
  const total = speed ? 4.7 : 4.9
  const slider = page.getByRole('slider', { name: 'Seek within sequence' })
  await expect.poll(async () => Number(await slider.getAttribute('max'))).toBeCloseTo(total, 3)
  return total
}

interface Frame {
  red: number
  green: number
  /** How full the progress bar is, of 1. */
  bar: number
}

/**
 * Reads every frame of the export as the recorder films it, off the canvas
 * that it is drawn on. Reading them back from the file takes Firefox half a
 * minute for each.
 */
async function watchFrames(page: Page) {
  await page.evaluate(() => {
    const seen: Frame[] = []
    Object.assign(window, { seen })
    let over = false
    const { stop } = MediaRecorder.prototype
    MediaRecorder.prototype.stop = function () {
      over = true
      stop.call(this)
    }
    const { captureStream } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.captureStream = function (frameRate) {
      const { width, height } = this
      const copy = document.createElement('canvas')
      copy.width = width
      copy.height = 2
      const context = copy.getContext('2d', { willReadFrequently: true })!
      const look = () => {
        if (over) return
        // A row through the picture, and one through the bar.
        context.drawImage(this, 0, Math.floor(height / 2), width, 1, 0, 0, width, 1)
        context.drawImage(this, 0, Math.floor(height * 0.98), width, 1, 0, 1, width, 1)
        const { data } = context.getImageData(0, 0, width, 2)
        const sum = [0, 0, 0]
        for (let x = 0; x < width; x++) {
          sum[0] += data[4 * x]
          sum[1] += data[4 * x + 1]
          sum[2] += data[4 * (width + x) + 2]
        }
        seen.push({ red: sum[0] / width, green: sum[1] / width, bar: sum[2] / width / 255 })
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
      return captureStream.call(this, frameRate)
    }
  })
  return () => page.evaluate(() => (window as unknown as { seen: Frame[] }).seen)
}

/** By how much each value is under the highest one before it, at most. */
const furthestBack = (values: number[]) => {
  let highest = -Infinity
  return Math.max(...values.map((value) => (highest = Math.max(highest, value)) - value))
}

for (const { kind, name, heard } of FILES) {
  for (const speed of [false, true]) {
    for (const { how, ms } of SEEKS) {
      test(`clips ${kind} ${how} follow one another in an export${speed ? ', with a speed segment' : ''} (#1555)`, async ({ page }) => {
        test.setTimeout(90_000)
        const total = await build(page, name, speed)
        if (ms > 0) await holdSeeks(page, ms)
        const framesSeen = await watchFrames(page)
        await page.evaluate(() => {
          const all: HTMLMediaElement[] = []
          const log: string[] = []
          Object.assign(window, { mediaLog: log })
          const { play } = HTMLMediaElement.prototype
          HTMLMediaElement.prototype.play = function () {
            if (!all.includes(this)) all.push(this)
            return play.call(this)
          }
          let last = ''
          const look = () => {
            const line = all.map((m, i) => `${m.tagName[0]}${i}${m.paused ? 'p' : ''}${m.seeking ? 's' : ''}@${m.currentTime.toFixed(2)}`).join(' ')
            if (line !== last && all.some((m) => !m.paused)) log.push(`${Math.round(performance.now())}: ${line}`)
            last = line
            requestAnimationFrame(look)
          }
          requestAnimationFrame(look)
        })
        const download = page.waitForEvent('download', { timeout: 40_000 }).catch(() => null)
        await page.getByRole('button', { name: 'Export Project…' }).click()
        await page.getByRole('button', { name: 'Export', exact: true }).click()
        const ended = await download
        expect(ended, 'the file of the export, which ends').not.toBeNull()
        const file = await readFile(await ended!.path())
        if (ms > 0) expect(await seeksHeld(page)).toBeGreaterThan(2)

        const frames = await framesSeen()
        const { duration } = await scanExportedFrames(page, file, {}, Infinity)
        const sounds = await heardIn(page, file, [[TRIMMED_TONE], ...TONES.map((hz) => [hz])])
        if (sounds[0].some((at) => at === 0)) {
          console.log(`HEARD ${sounds[0].map((at, i) => (at === 0 ? (i * 0.01).toFixed(2) : '')).filter(Boolean).join(' ')}`)
          console.log((await page.evaluate(() => (window as unknown as { mediaLog: string[] }).mediaLog)).map((l) => `ML ${l}`).join('\n'))
        }
        const [trimmed, ...clips] = sounds.map((loud) => loud.filter((at) => at === 0).length * 0.01)
        const times = frames.map(({ bar }) => bar * total)
        // In Chromium, the last frame before the second clip can be the picture
        // that its element had before, trimmed away or not: in 1 of some 1000
        // exports (#1515). That is two or three of the frames seen here.
        const second = frames.findIndex(({ green }) => green > 90)
        const old = test.info().project.name === 'chromium' ? 3 : 0
        const pictures = frames.filter((_, index) => index < second - old || index >= second)
        const red = pictures.map((frame) => frame.red)
        const green = pictures.map((frame) => frame.green)
        console.log(`JOIN ${test.info().project.name} ${name} ${speed} ${ms} dur=${duration.toFixed(2)}/${total} red=${Math.max(...red).toFixed(0)} gback=${furthestBack(green).toFixed(1)} tback=${furthestBack(times).toFixed(3)} last=${times.at(-1)!.toFixed(2)} trimmed=${Math.round(trimmed * 100)} clips=${clips.map((c) => Math.round(c * 100))} frames=${frames.length}`)

        // All of it, and no more than each clip's wait longer (#1533).
        expect.soft(duration, 'seconds of the file').toBeGreaterThan(total - 0.2)
        expect.soft(duration, 'seconds of the file').toBeLessThan(total + 4 * (ms / 1000) + 1)
        const inEach = `the time in each frame: ${times.map((time) => time.toFixed(2)).join(' ')}`
        // To the end, but for the last frames of a machine that is held up.
        expect.soft(times.at(-1), inEach).toBeGreaterThan(total - 0.4)
        // Exactly 0. A pixel of the bar is 0.02 s.
        expect.soft(furthestBack(times), inEach).toBeLessThan(0.03)
        // Exactly 0, but for the codec of the file played. A crossfade only ever
        // turns greener, so an earlier clip, or none, takes green away.
        expect.soft(furthestBack(green), `green in each frame: ${green.map(Math.round).join(' ')}`).toBeLessThan(6)
        // Exactly 0, but for that codec.
        expect.soft(Math.max(...red), `red in each frame, the parts trimmed away: ${red.map(Math.round).join(' ')}`).toBeLessThan(10)
        // Exactly 0. In this one case Firefox can be up to 0.12 s over (#1558).
        const early = test.info().project.name === 'firefox' && speed && ms === 200 ? 0.15 : 0
        expect.soft(trimmed, 'seconds of the tone that is trimmed away').toBeLessThanOrEqual(early)
        for (const [index, seconds] of clips.entries()) {
          if (index < heard) expect.soft(seconds, `seconds of the sound of clip ${index + 1}`).toBeGreaterThan(0.5)
          else if (kind === 'without sound') expect.soft(seconds, `seconds of the sound of clip ${index + 1}`).toBe(0)
        }
      })
    }
  }
}
