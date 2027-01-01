import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { ownRate, tapLevels, tapPreviewSound, tonesWav, tonesWebm } from './previewSound'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect } from './timelineRowMenu'

/**
 * What the preview's boost (#692) sounds like, and that the element behind it
 * still plays at the rate it is asked for. A boosted element is routed into
 * Web Audio, and in Firefox a routed element playing a file with no sound
 * ignores its `playbackRate` (#611). So Firefox's preview routes an audio
 * track and a video overlay, which play one file each and only once that
 * file is known to have sound, and never the two elements the sequence's
 * entries share (#1428).
 */

const TONE = 440
/** Quiet enough that twice as loud stays clear of full scale. */
const AMPLITUDE = 0.2

const setField = async (page: Page, name: string, value: string) => {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
  await expect(field).toHaveValue(value)
}

/** An editor with one slate of `seconds`, ready to have its sound heard. */
async function slateOf(page: Page, seconds: number) {
  await tapPreviewSound(page)
  await page.goto('./')
  // A click first: the page's user activation, which an AudioContext needs.
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await chooseFromAddMenu(page, ADD_SLATE)
  await setField(page, 'Duration of Color slate at position 1 in seconds', String(seconds))
}

async function addTrack(page: Page, seconds: number) {
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'tone.wav', mimeType: 'audio/wav', buffer: tonesWav([TONE], AMPLITUDE, seconds) }])
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
}

async function addOverlay(page: Page, seconds: number) {
  const buffer = await tonesWebm(page, [TONE], AMPLITUDE, seconds * 1000)
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'tone.webm', mimeType: 'video/webm', buffer }])
  await chooseClipAction(page, 'tone.webm', 'Add as overlay')
}

const KINDS = [
  ['an audio track', addTrack, 'preview-audio-0', 'audio track tone.wav at position 1'],
  ['a video overlay', addOverlay, 'preview-overlay-0', 'overlay tone.webm at position 1'],
] as const

const play = (page: Page) => page.getByRole('button', { name: 'Play preview' }).click()
const pause = (page: Page) => page.getByRole('button', { name: 'Pause preview' }).click()
const seek = (page: Page, time: string) => page.getByRole('slider', { name: 'Seek within sequence' }).fill(time)
const reviewSpeed = (page: Page, rate: string) =>
  page.getByRole('combobox', { name: 'Review speed' }).selectOption(rate)

for (const [what, add, testId, row] of KINDS) {
  test(`the preview plays ${what} at Volume 2 twice as loud as at Volume 1 (#1428)`, async ({ page, browserName }) => {
    test.setTimeout(60_000)
    await slateOf(page, 6)
    await add(page, 6)
    const element = page.getByTestId(testId)

    /** The tone's level while the preview plays: the loudest reading, since a gap can only lower one. */
    const levelPlaying = async () => {
      await seek(page, '0')
      await play(page)
      await expect.poll(() => element.evaluate((media: HTMLMediaElement) => media.currentTime)).toBeGreaterThan(1)
      let loudest = -Infinity
      await expect
        .poll(async () => {
          loudest = Math.max(loudest, (await tapLevels(page, [TONE]))?.[0] ?? -Infinity)
          return await element.evaluate((media: HTMLMediaElement) => media.currentTime)
        })
        .toBeGreaterThan(3)
      await pause(page)
      return loudest
    }

    // At 2 first: an element is routed, and so heard here, once it is raised.
    await setField(page, `Volume of ${row} (0 to 4)`, '2')
    const atTwo = await levelPlaying()
    await expect(element).toHaveAttribute('data-boost', '2')
    await setField(page, `Volume of ${row} (0 to 4)`, '1')
    const atOne = await levelPlaying()
    await expect(element).toHaveAttribute('data-boost', '1')
    console.log(`[${browserName}] preview, ${what}: Volume 1 ${atOne.toFixed(2)} dB, Volume 2 ${atTwo.toFixed(2)} dB`)
    // 20·log10(2) = 6.02 dB.
    expect(Math.abs(atTwo - atOne - 6.02), `${atTwo.toFixed(2)} dB against ${atOne.toFixed(2)} dB`).toBeLessThan(1)
  })
}

/**
 * Within a quarter of the rate asked. A routed element that ignored its rate
 * would play at 1×, twice the 0.5 or half the 2, or be re-seeked all the way
 * and read 0.
 */
const expectRate = (rate: number, asked: number, what: string) => {
  expect(rate, what).toBeGreaterThan(asked * 0.75)
  expect(rate, what).toBeLessThan(asked * 1.25)
}

test('a raised track keeps a 2× Review speed, and a raised overlay that and its own 0.5× segment (#1428)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(90_000)
  await slateOf(page, 12)
  await addTrack(page, 12)
  await addOverlay(page, 5)
  for (const [, , , row] of KINDS) await setField(page, `Volume of ${row} (0 to 4)`, '2')
  const [track, overlay] = KINDS.map(([, , testId]) => page.getByTestId(testId))

  await reviewSpeed(page, '2')
  await play(page)
  const [trackAtTwo, overlayAtTwo] = await Promise.all([ownRate(track), ownRate(overlay)])
  await pause(page)

  // The default segment: the overlay's first 2 s, at 0.5×.
  await reviewSpeed(page, '1')
  await chooseEffect(page, KINDS[1][3], 'Speed segment')
  await expect(
    page.getByRole('spinbutton', { name: `Speed segment 1 factor of ${KINDS[1][3]}`, exact: true }),
  ).toHaveValue('0.5')
  await seek(page, '0')
  await play(page)
  const overlayAtHalf = await ownRate(overlay)
  await pause(page)

  // Raised through Web Audio throughout, or the rates say nothing. With its
  // segment the overlay's sound goes there through another element in Firefox (#1549).
  await expect(track).toHaveAttribute('data-boost', '2')
  await expect(overlay).toHaveAttribute('data-boost', '2')
  const read = [trackAtTwo, overlayAtTwo, overlayAtHalf].map((rate) => rate.toFixed(2)).join(', ')
  console.log(`[${browserName}] routed: track asked 2, overlay asked 2, overlay asked 0.5: ${read}`)
  expectRate(trackAtTwo, 2, 'the track at a 2× Review speed')
  expectRate(overlayAtTwo, 2, 'the overlay at a 2× Review speed')
  expectRate(overlayAtHalf, 0.5, 'the overlay in its 0.5× segment')
})

// In Firefox a routed element plays at 1× once its file's sound is over, here
// after 1 s, so another one carries the sound there. One that is in the graph
// already as it gets its segment is replaced.
for (const before of ['raised', 'raised and played'] as const) {
  test(`an overlay that was ${before} before it got a 2× segment keeps in step once its sound is over (#1549)`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(60_000)
    await slateOf(page, 4)
    const buffer = await readFile(join('e2e', 'fixtures', 'sound-ends-first.webm'))
    await page.getByTestId('clip-file-input').setInputFiles([{ name: 'tone.webm', mimeType: 'video/webm', buffer }])
    await chooseClipAction(page, 'tone.webm', 'Add as overlay')
    const [, , testId, row] = KINDS[1]
    const element = page.getByTestId(testId)
    await setField(page, `Volume of ${row} (0 to 4)`, '2')
    // The page's audio engine starts with the first raised play, which can take a
    // second in CI's Firefox: longer than the tone.
    const startTheEngine = async () => {
      await play(page)
      const clock = () => page.evaluate(() => (window as { heardPreview?: AnalyserNode }).heardPreview?.context.currentTime)
      await expect.poll(clock).toBeGreaterThan(0)
      await pause(page)
      await expect(element).toHaveAttribute('data-boost', '2')
    }
    if (before === 'raised and played') await startTheEngine()
    await chooseEffect(page, row, 'Speed segment')
    await setField(page, `Speed segment 1 factor of ${row}`, '2')
    await setField(page, `Speed segment 1 end of ${row} in seconds`, '3.4')
    await setField(page, `Speed segment 1 start of ${row} in seconds`, '1.2')
    if (before === 'raised') await startTheEngine()
    await seek(page, '0')

    await play(page)
    const { furthest, loudest, after } = await page.evaluate(async (testId) => {
      const overlay = document.querySelector<HTMLVideoElement>(`[data-testid="${testId}"]`)!
      const sequence = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
      const samples = new Float32Array(32768)
      let furthest = 0
      let loudest = 0
      let after = 0
      for (let at = 0; at < 2.2; ) {
        await new Promise(requestAnimationFrame)
        at = Number(sequence.value)
        // The segment begins at 1.2 s, and plays 2.2 s of the file in 1.1 s.
        if (at > 0.3) furthest = Math.max(furthest, Math.abs(overlay.currentTime - (at < 1.2 ? at : 1.2 + (at - 1.2) * 2)))
        const { heardPreview } = window as { heardPreview?: AnalyserNode }
        // The last of them are the newest.
        heardPreview?.getFloatTimeDomainData(samples)
        const level = Math.max(...samples.subarray(-1024))
        if (at > 0.3 && at < 0.9) loudest = Math.max(loudest, level)
        if (at > 1.3) after = Math.max(after, level)
      }
      return { furthest, loudest, after }
    }, testId)
    await expect(element).toHaveAttribute('data-boost', '2')
    console.log(`[${browserName}] ${before}: ${furthest.toFixed(2)} s off at most, as loud as ${loudest.toFixed(2)}, then ${after.toFixed(3)}`)
    // Exactly 0, but for the clocks' steps, which are 0.04 s each in Firefox and
    // 0.08 at 2x. An element at 1x is 0.25 s behind before it is sought, and 0.5 at 2x.
    expect(furthest, 'seconds from where it is due').toBeLessThan(0.3)
    // 0.25: the file's tone is at 0.125.
    expect(loudest, 'the tone at Volume 2').toBeGreaterThan(0.2)
    expect(loudest, 'the tone at Volume 2').toBeLessThan(0.3)
    // The element that carries the sound is sought on and on by then.
    expect(after, 'what is heard once the tone is over').toBeLessThan(0.01)
    await pause(page)
  })
}

test('a silent clip after a raised one plays its 0.5× segment and a 2× Review speed at that rate (#1428)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'tone.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [TONE], AMPLITUDE, 1200) },
    { name: 'silent.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [], 0, 8000) },
  ])
  await page.getByRole('button', { name: 'Add tone.webm to timeline' }).click()
  await page.getByRole('button', { name: 'Add silent.webm to timeline' }).click()
  await setField(page, 'Volume of tone.webm at position 1 (0 to 4)', '2')
  // The default segment: the silent clip's first 2 s, at 0.5×, so 4 s long.
  await chooseEffect(page, 'silent.webm at position 2', 'Speed segment')
  const video = page.getByTestId('preview-video')

  // Through the raised clip and on into the silent one.
  await play(page)
  await expect.poll(() => video.evaluate((media: HTMLVideoElement) => media.volume)).toBe(1)
  if (browserName === 'firefox') await expect(video).not.toHaveAttribute('data-boost')
  else await expect(video).toHaveAttribute('data-boost', '2')
  await expect.poll(() => video.evaluate((media: HTMLVideoElement) => media.playbackRate)).toBe(0.5)
  const atHalf = await ownRate(video)
  await pause(page)

  // Past the segment, 1.2 s + 4 s, at the clip's own speed.
  await seek(page, '5.5')
  await reviewSpeed(page, '2')
  await play(page)
  const atTwo = await ownRate(video)
  await pause(page)
  console.log(`[${browserName}] silent after a raised clip, asked 0.5 and 2: ${atHalf.toFixed(2)}, ${atTwo.toFixed(2)}`)
  expectRate(atHalf, 0.5, 'the silent clip in its 0.5× segment')
  expectRate(atTwo, 2, 'the silent clip at a 2× Review speed')
})
