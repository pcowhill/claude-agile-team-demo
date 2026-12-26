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


// Not to be merged (#1558): how far each twin is from its clip, both ways in turn.
for (const { how, ms } of SEEKS) {
  test(`twins ${how}`, async ({ page, browserName }) => {
    test.setTimeout(400_000)
    await build(page, 'joins.webm', true)
    if (ms > 0) await holdSeeks(page, ms)
    for (const way of ['main', 'fix', 'fix', 'main', 'main', 'fix']) {
      await page.evaluate((way) => {
        Object.assign(window, { __way: way, __twins: [] })
        const { holding } = window as any
        if (holding) holding.over = false
      }, way)
      const download = page.waitForEvent('download', { timeout: 60_000 })
      await page.getByRole('button', { name: 'Export Project…' }).click()
      await page.getByRole('button', { name: 'Export', exact: true }).click()
      const file = await readFile(await (await download).path())
      const log = await page.evaluate(() => (window as any).__twins as [number, number, number, number, string, string][])
      await page.keyboard.press('Escape')
      const sounds = await heardIn(page, file, [[TRIMMED_TONE], ...TONES.map((hz) => [hz])])
      const heard = sounds.map((loud) => (loud.filter((at) => at === 0).length * 0.01).toFixed(2))
      const parts: string[] = []
      for (const which of [0, 1]) {
        let run: [number, number, number, number, string, string][] = []
        const end = () => {
          const ahead = run.filter(([at]) => at > run[0][0] + 250).map(([, , r, t]) => t - r).sort((a, b) => a - b)
          if (ahead.length > 5) parts.push(`${run[0][2].toFixed(1)}-${run.at(-1)![2].toFixed(1)}:${Math.round(ahead[ahead.length >> 1] * 1000)}`)
          run = []
        }
        for (const row of log.filter(([, i]) => i === which)) {
          if (row[4] === '-') run.push(row)
          else if (run.length > 0) end()
        }
        if (run.length > 0) end()
      }
      console.log(`@@ ${browserName} ${ms} ${way} trimmed ${heard[0]} tones ${heard.slice(1).join(' ')} ahead ${parts.join(' ')}`)
    }
  })
}
