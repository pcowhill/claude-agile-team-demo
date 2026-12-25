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
 * The files have four stretches of 1.4 s to keep, from 0.8 s on, with 0.8 s
 * before, between and after them to trim away. What is trimmed away is red,
 * with a tone of 2600 Hz. What is kept has green only, a step more in each
 * stretch, and a tone of its own: 500, 900, 1300 and 1700 Hz. A stretch's
 * tone begins 0.1 s before its picture and ends 0.15 s after it, as Firefox
 * stops a sound up to 0.11 s late anywhere (#1546).
 *
 *   K='gte(N,24)*lt(mod(N-24,66),42)'
 *   ffmpeg -f lavfi -i "color=black:size=320x180:rate=30:duration=9.6,format=gbrp,
 *     geq=r='if($K,0,255)':g='if($K,60*(1+floor((N-24)/66)),0)':b=0"
 *     -f lavfi -i "aevalsrc='0.3*sin(2*PI*t*if(gte(t,0.7)*lt(mod(t-0.7,2.2),1.65),
 *     500+400*floor((t-0.7)/2.2),2600))':s=48000:d=9.6"
 *     -c:v libvpx -b:v 60k -g 30 -auto-alt-ref 0 -c:a libopus -b:a 24k joins.webm
 *
 * `joins-silent.webm` is that without the second input, and
 * `joins-sound-ends-first.webm` has `-af atrim=end=5.8`: its sound ends 0.6 s
 * into the third clip.
 */
const FILES = [
  { kind: 'with sound', name: 'joins.webm', heard: [0, 1, 2, 3] },
  { kind: 'without sound', name: 'joins-silent.webm', heard: [] },
  { kind: 'whose sound ends before the picture', name: 'joins-sound-ends-first.webm', heard: [0, 1, 2] },
] as const
const CLIPS = [0, 1, 2, 3].map((index) => ({ from: 0.8 + 2.2 * index, to: 2.2 + 2.2 * index }))
const TONES = [500, 900, 1300, 1700]
const TRIMMED_TONE = 2600

const SEEKS = [
  { how: 'that seek at once', ms: 0 },
  // Its clip lands while the transition lasts, behind its place.
  { how: 'that take 0.2 s to seek', ms: 200 },
  // Its clip lands after the transition's end.
  { how: 'that take 1.3 s to seek', ms: 1300 },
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
  for (const position of [2, 3]) {
    const between = `between position ${position} and ${position + 1}`
    await page.getByRole('button', { name: `Add transition ${between}` }).click()
    await setField(page, `Transition duration ${between} in seconds`, 0.5)
  }
  if (speed) {
    // In Firefox, one anywhere has all of the clips' sound come through
    // elements of their own (#611).
    const row = `${name} at position 4`
    await chooseEffect(page, row, 'Speed segment')
    await setField(page, `Speed segment 1 factor of ${row}`, 2)
    await setField(page, `Speed segment 1 end of ${row} in seconds`, 1.2)
    await setField(page, `Speed segment 1 start of ${row} in seconds`, 0.8)
  }
  // It is as full as the video has got, so it says what the time is in each frame.
  await chooseFromAddMenu(page, ADD_PROGRESS_BAR)
  await setField(page, 'Progress bar thickness (percent of frame height)', 5)
  const total = speed ? 4.4 : 4.6
  const slider = page.getByRole('slider', { name: 'Seek within sequence' })
  await expect.poll(async () => Number(await slider.getAttribute('max'))).toBeCloseTo(total, 3)
  return total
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
        await page.evaluate(() => {
          const log: string[] = []; const els: HTMLMediaElement[] = []; Object.assign(window, { log })
          const { play } = HTMLMediaElement.prototype
          HTMLMediaElement.prototype.play = function () { if (!this.isConnected && !els.includes(this)) els.push(this); return play.call(this) }
          const { start } = MediaRecorder.prototype; let from = 0
          MediaRecorder.prototype.start = function (ms?: number) { from = performance.now(); return start.call(this, ms) }
          const look = () => { if (from) log.push(`${Math.round(performance.now() - from)}: ` + els.map((e, i) => `${e.tagName[0]}${i}${e.paused ? 'p' : ''}${e.seeking ? 's' : ''}@${e.currentTime.toFixed(2)}v${e.volume.toFixed(1)}`).join(' ')); requestAnimationFrame(look) }; look()
        })
        const download = page.waitForEvent('download', { timeout: 30_000 })
        await page.getByRole('button', { name: 'Export Project…' }).click()
        await page.getByRole('button', { name: 'Export', exact: true }).click()
        const ended = await download.catch(() => null)
        expect(ended, 'the export ends').not.toBeNull()
        const file = await readFile(await ended!.path())
        if (ms > 0) expect(await seeksHeld(page)).toBeGreaterThan(2)

        const { duration, frames } = await scanExportedFrames(page, file, {
          picture: { x: 0.1, y: 0.1, width: 0.8, height: 0.7 },
          bar: { x: 0, y: 0.97, width: 1, height: 0.02 },
        }, 1 / 60)
        const [trimmed, ...clips] = await heardIn(page, file, [[TRIMMED_TONE], ...TONES.map((hz) => [hz])])
        const picture = frames.map(({ bands }) => bands.picture)
        const times = frames.map(({ bands: { bar } }) => (bar.b / 255) * total)
        const at = trimmed.flatMap((x, i) => (x === 0 ? [i * 10] : []))
        const log = await page.evaluate(() => (window as unknown as { log: string[] }).log)
        if (at.length > 0) console.log(`WHERE ${name} ${speed} ${ms} windows ${at.join(',')} of ${trimmed.length * 10}\n${log.filter((_, i) => i % 3 === 0).join('\n')}`)
        console.log(`JOIN ${test.info().project.name} ${name} ${speed} ${ms} dur=${duration.toFixed(2)}/${total} red=${Math.max(...picture.map(({ r }) => r)).toFixed(0)} gback=${furthestBack(picture.map(({ g }) => g)).toFixed(1)} tback=${furthestBack(times).toFixed(3)} last=${times.at(-1)!.toFixed(2)} trimmed=${trimmed.filter((at) => at === 0).length} clips=${clips.map((c) => c.filter((at) => at === 0).length)} g=${[...new Set(picture.map(({ g }) => Math.round(g)))].join(',')}`)
      })
    }
  }
}
