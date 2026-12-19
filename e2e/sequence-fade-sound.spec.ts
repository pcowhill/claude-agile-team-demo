import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { sineWav } from './sineWav'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * The end fades' **With sound** (#1234, step 3 of the approved #1081): ticked,
 * the whole mix fades with the picture. A 3 s slate over a 440 Hz tone,
 * with a 1 s fade in from black and a 1 s fade out to black. The tone's
 * file runs past the slate (`TONE_SECONDS`), so it sounds for the whole 3 s.
 *
 * - **The Preview**: the tone's element plays at its Volume times the
 *   shared fade gain, read at scrubbed positions as `audio-gain.spec.ts`
 *   reads a track's own fades.
 * - **The export**: the mix as the More export formats plugin writes it to
 *   a WAV, as `export-wav.spec.ts` does. With sound, the RMS level of the
 *   file's first and last 0.1 s is at least 20 dB below the level over 1.2
 *   to 1.8 s. Unticked, the first and last 0.1 s **of the tone's sound** are
 *   within 1 dB of it (`soundSpan`): the track starts and stops a few
 *   milliseconds inside the recording, which is not a fade. Firefox's CI
 *   run on `0af0e21` read 24 ms of it, 1.20 dB over the file's first 0.1 s.
 */

const SECONDS = 3
/**
 * The tone outlasts the slate, so it is still sounding when the export
 * stops: a tone ending with the sequence can end a few milliseconds before
 * the recording does, which would put silence in the last 0.1 s that no
 * fade put there. The sequence, and the file, are the slate's 3 s.
 */
const TONE_SECONDS = 4
const VOLUME = 0.8
const SLATE = 'Color slate at position 1'
const TONE = 'audio track tone.wav at position 1'

/** The slate, the tone under it at `VOLUME`, and both fades at 1 s, unticked. */
async function slateOverTone(page: Page): Promise<void> {
  await page.goto('./')
  // A click first gives the page the user activation an AudioContext needs.
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', { name: `Duration of ${SLATE} in seconds` })
  await duration.fill(String(SECONDS))
  await duration.blur()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(TONE_SECONDS) },
  ])
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
  const volume = page.getByRole('spinbutton', { name: `Volume of ${TONE} (0 to 4)` })
  await volume.fill(String(VOLUME))
  await volume.blur()
  await page.getByRole('button', { name: '+ Fade in from black' }).click()
  await page.getByRole('button', { name: '+ Fade out to black' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Fade in from black duration in seconds' })).toHaveValue('1')
  await expect(page.getByRole('spinbutton', { name: 'Fade out to black duration in seconds' })).toHaveValue('1')
}

const withSound = (page: Page, end: 'in from black' | 'out to black') =>
  page.getByRole('checkbox', { name: `Fade ${end} with sound` })

/** The left channel of a 16-bit PCM WAV with the canonical 44-byte header, and its rate. */
function wavSamples(bytes: Buffer): { left: Int16Array; sampleRate: number } {
  expect(bytes.subarray(0, 4).toString('latin1')).toBe('RIFF')
  expect(bytes.subarray(36, 40).toString('latin1')).toBe('data')
  expect(bytes.readUInt16LE(34)).toBe(16)
  const channels = bytes.readUInt16LE(22)
  const frames = bytes.readUInt32LE(40) / (2 * channels)
  const left = new Int16Array(frames)
  for (let frame = 0; frame < frames; frame++) left[frame] = bytes.readInt16LE(44 + frame * 2 * channels)
  return { left, sampleRate: bytes.readUInt32LE(24) }
}

/** RMS level over [from, to) seconds, in dBFS; -Infinity for digital silence. */
function rmsDb({ left, sampleRate }: { left: Int16Array; sampleRate: number }, from: number, to: number): number {
  const start = Math.max(0, Math.floor(from * sampleRate))
  const end = Math.min(left.length, Math.floor(to * sampleRate))
  let sum = 0
  for (let index = start; index < end; index++) sum += (left[index] / 32768) ** 2
  return 20 * Math.log10(Math.sqrt(sum / (end - start)))
}

/**
 * Below this, a sample is silence: -40 dBFS, against the tone's 0.4 peak
 * (half scale at Volume 0.8).
 */
const SILENCE_FLOOR = 0.01

/**
 * The seconds from the file's first sample above `SILENCE_FLOOR` to its
 * last: where the tone sounds. The track's own start and stop latency
 * around the recording falls outside it (#1234).
 */
function soundSpan({ left, sampleRate }: { left: Int16Array; sampleRate: number }): { onset: number; offset: number } {
  const loud = (index: number) => Math.abs(left[index] / 32768) > SILENCE_FLOOR
  let first = 0
  while (first < left.length && !loud(first)) first++
  let last = left.length - 1
  while (last > first && !loud(last)) last--
  return { onset: first / sampleRate, offset: (last + 1) / sampleRate }
}

interface WavLevels {
  /** RMS over the file's first and last 0.1 s, and over 1.2 to 1.8 s, in dBFS. */
  first: number
  middle: number
  last: number
  /** RMS over the first and last 0.1 s of the tone's sound (`soundSpan`), in dBFS. */
  soundFirst: number
  soundLast: number
  /** Seconds of silence before the sound starts, and after it stops. */
  lead: number
  tail: number
  seconds: number
}

/** Exports the timeline as WAV through the enabled plugin; the file's levels at its two ends and middle. */
async function exportWavLevels(page: Page): Promise<WavLevels> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('radio', { name: 'WAV audio (uncompressed)' }).check()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('sequence-export.wav')
  const wav = wavSamples(await readFile((await download.path()) as string))
  const seconds = wav.left.length / wav.sampleRate
  const { onset, offset } = soundSpan(wav)
  return {
    first: rmsDb(wav, 0, 0.1),
    middle: rmsDb(wav, 1.2, 1.8),
    last: rmsDb(wav, seconds - 0.1, seconds),
    soundFirst: rmsDb(wav, onset, onset + 0.1),
    soundLast: rmsDb(wav, offset - 0.1, offset),
    lead: onset,
    tail: seconds - offset,
    seconds,
  }
}

test('With sound is unticked on a new fade, and ticked the Preview plays the tone at its Volume times the fade (#1234)', async ({
  page,
}) => {
  await slateOverTone(page)
  await expect(withSound(page, 'in from black')).not.toBeChecked()
  await expect(withSound(page, 'out to black')).not.toBeChecked()

  const track = page.getByTestId('preview-audio-0')
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  /** The tone element's volume once a scrub to `seconds` has applied, read by a retrying poll. */
  const expectVolumeAt = async (seconds: number, volume: number) => {
    await seek.fill(String(seconds))
    await expect
      .poll(() => track.evaluate((element: HTMLAudioElement) => element.volume))
      .toBeCloseTo(volume, 5)
  }

  // Unticked: the picture fades, the sound does not.
  await expectVolumeAt(0.5, VOLUME)
  await expectVolumeAt(2.5, VOLUME)

  // Ticked: half way through each 1 s fade, half the Volume; between them, all of it.
  await withSound(page, 'in from black').check()
  await withSound(page, 'out to black').check()
  await expectVolumeAt(0.5, VOLUME * 0.5)
  await expectVolumeAt(0.25, VOLUME * 0.25)
  await expectVolumeAt(1.5, VOLUME)
  await expectVolumeAt(2.5, VOLUME * 0.5)
  await expectVolumeAt(2.75, VOLUME * 0.25)

  // Unticking the fade-in leaves the fade-out's sound alone.
  await withSound(page, 'in from black').uncheck()
  await expectVolumeAt(0.5, VOLUME)
  await expectVolumeAt(2.5, VOLUME * 0.5)
})

test('the WAV export fades the tone with the picture when With sound is ticked, and leaves it level when not (#1234)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(180_000)
  await slateOverTone(page)
  await chooseFromFileMenu(page, 'Plugins…')
  await page.getByRole('button', { name: 'Enable More export formats' }).click()
  await expect(page.getByRole('button', { name: 'Disable More export formats' })).toBeVisible()
  await page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close' }).click()

  // Unticked: the first and last 0.1 s of the tone's sound are within 1 dB
  // of the middle. Measured from where the tone starts and stops, not from
  // the file's ends: the silence the track's start and stop latency leaves
  // there (24 ms in one Firefox CI run) would read as a fade that is not
  // one. That latency is bounded below, so the windows stay at the ends.
  const level = await exportWavLevels(page)
  console.log(
    `[${browserName}] without sound: ${level.seconds.toFixed(3)} s; RMS first 0.1 s ${level.first.toFixed(2)} dBFS, ` +
      `1.2-1.8 s ${level.middle.toFixed(2)} dBFS, last 0.1 s ${level.last.toFixed(2)} dBFS; ` +
      `sound from ${(level.lead * 1000).toFixed(1)} ms to ${(level.tail * 1000).toFixed(1)} ms before the end, ` +
      `its first 0.1 s ${level.soundFirst.toFixed(2)} dBFS, its last 0.1 s ${level.soundLast.toFixed(2)} dBFS`,
  )
  expect(level.middle, 'the tone is audible in the middle').toBeGreaterThan(-30)
  expect(Math.abs(level.seconds - SECONDS), 'the file lasts the sequence, not the tone').toBeLessThanOrEqual(0.05)
  expect(level.lead, 'the tone starts within 0.1 s of the file').toBeLessThanOrEqual(0.1)
  expect(level.tail, 'the tone sounds until within 0.1 s of the end').toBeLessThanOrEqual(0.1)
  expect(Math.abs(level.soundFirst - level.middle), 'first 0.1 s of sound against the middle, unticked').toBeLessThanOrEqual(1)
  expect(Math.abs(level.soundLast - level.middle), 'last 0.1 s of sound against the middle, unticked').toBeLessThanOrEqual(1)

  // Ticked: both ends at least 20 dB below the middle.
  await withSound(page, 'in from black').check()
  await withSound(page, 'out to black').check()
  const faded = await exportWavLevels(page)
  console.log(
    `[${browserName}] with sound: ${faded.seconds.toFixed(3)} s; RMS first 0.1 s ${faded.first.toFixed(2)} dBFS, ` +
      `1.2-1.8 s ${faded.middle.toFixed(2)} dBFS, last 0.1 s ${faded.last.toFixed(2)} dBFS`,
  )
  expect(faded.middle, 'the tone is audible in the middle').toBeGreaterThan(-30)
  expect(Math.abs(faded.middle - level.middle), 'the middle is untouched by the fades').toBeLessThanOrEqual(1)
  expect(faded.middle - faded.first, 'first 0.1 s below the middle, with sound').toBeGreaterThanOrEqual(20)
  expect(faded.middle - faded.last, 'last 0.1 s below the middle, with sound').toBeGreaterThanOrEqual(20)
})
