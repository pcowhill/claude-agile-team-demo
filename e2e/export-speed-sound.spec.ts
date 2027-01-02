import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { holdSeeks, recordedFor } from './holdSeeks'
import { tonesWebm } from './previewSound'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect } from './timelineRowMenu'

/**
 * What an exported file sounds like through speed segments (#1434). The clip
 * holds a different tone for each half second, so the tone heard at a moment
 * of the file says which part of the clip is playing there, and at its own
 * pitch: a tone slowed like a tape would be none of these.
 *
 * In Firefox this sound comes through the export's audio twins (#611), since
 * a captured element playing a silent file there loses its rate.
 */

/** Whole periods apart in the analysis window, and none half or twice another. */
const TONES = [400, 520, 680, 880, 1150, 1500, 1950, 2500]
const STEP = 0.5

/** A WebM whose sound is TONES, STEP seconds each. */
async function steppedWebm(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ tones, step }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const ctx = canvas.getContext('2d')!
      const stream = canvas.captureStream(30)
      const audio = new AudioContext()
      if (audio.state === 'suspended') await audio.resume()
      const destination = audio.createMediaStreamDestination()
      const gain = audio.createGain()
      gain.gain.value = 0.3
      gain.connect(destination)
      const oscillator = audio.createOscillator()
      oscillator.connect(gain)
      stream.addTrack(destination.stream.getAudioTracks()[0])
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' })
      const chunks: Blob[] = []
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      const stopped = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve()
      })
      recorder.start()
      const from = audio.currentTime
      tones.forEach((hz, index) => oscillator.frequency.setValueAtTime(hz, from + index * step))
      oscillator.start(from)
      const start = performance.now()
      await new Promise<void>((resolve) => {
        const draw = () => {
          ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          if (performance.now() - start > (tones.length * step + 0.3) * 1000) resolve()
          else requestAnimationFrame(draw)
        }
        draw()
      })
      recorder.stop()
      await stopped
      await audio.close()
      const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer())
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      return btoa(binary)
    },
    { tones: TONES, step: STEP },
  )
  return Buffer.from(base64, 'base64')
}

interface Heard {
  /** The middle of the time the tone is heard, in seconds into the file. */
  middle: number
  /** How long it is heard, in seconds. */
  seconds: number
  /** Its typical level, in dB of full scale. */
  level: number
}

/**
 * Where in a file each of TONES is heard: of 40 ms windows 10 ms apart, the
 * ones that hold that tone and nothing else to speak of. The middle is the
 * median window, so a stray one does not move it: at a change of rate,
 * Firefox repeats some 10 to 20 ms of what came before.
 */
async function heardIn(page: Page, media: Buffer): Promise<{ seconds: number; tones: Heard[] }> {
  return await page.evaluate(
    async ({ base64, tones }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(bytes.buffer)
      await context.close()
      const samples = buffer.getChannelData(0)
      const rate = buffer.sampleRate
      const size = Math.round(0.04 * rate)
      const windows: { at: number; level: number }[][] = tones.map(() => [])
      for (let start = 0; start + size <= samples.length; start += Math.round(0.01 * rate)) {
        let energy = 0
        for (let index = start; index < start + size; index++) energy += samples[index] ** 2
        const rms = Math.sqrt(energy / size)
        if (rms < 0.005) continue
        const amplitudes = tones.map((hz) => {
          let re = 0
          let im = 0
          for (let index = 0; index < size; index++) {
            const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size)
            const phase = (2 * Math.PI * hz * index) / rate
            re += hann * samples[start + index] * Math.cos(phase)
            im += hann * samples[start + index] * Math.sin(phase)
          }
          return (4 * Math.hypot(re, im)) / size
        })
        const loudest = Math.max(...amplitudes)
        // A sine's amplitude is 1.41 times its RMS, so this is a window that is mostly one tone.
        if (loudest < rms * 0.9) continue
        windows[amplitudes.indexOf(loudest)].push({ at: (start + size / 2) / rate, level: 20 * Math.log10(loudest) })
      }
      const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? NaN
      return {
        seconds: buffer.duration,
        tones: windows.map((held) => ({
          middle: median(held.map(({ at }) => at)),
          seconds: held.length * 0.01,
          level: median(held.map(({ level }) => level)),
        })),
      }
    },
    { base64: media.toString('base64'), tones: TONES },
  )
}

const setField = async (page: Page, name: string, value: string) => {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
  await expect(field).toHaveValue(value)
}

async function addSegment(page: Page, row: string, index: number, [start, end, factor]: readonly number[]) {
  await chooseEffect(page, row, 'Speed segment')
  await setField(page, `Speed segment ${index} factor of ${row}`, String(factor))
  await setField(page, `Speed segment ${index} end of ${row} in seconds`, String(end))
  await setField(page, `Speed segment ${index} start of ${row} in seconds`, String(start))
}

async function exportFile(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  return await readFile(await (await downloadPromise).path())
}

/** The clip's segments, and with them where the middle of each tone but the first and last falls, from the clip's start. */
const SEGMENTS = [
  [0, 1, 0.5],
  [2, 4, 2],
] as const
const EXPECTED = [
  { tone: 1, middle: 1.5, seconds: 1 },
  { tone: 2, middle: 2.25, seconds: 0.5 },
  { tone: 3, middle: 2.75, seconds: 0.5 },
  { tone: 4, middle: 3.125, seconds: 0.25 },
  { tone: 5, middle: 3.375, seconds: 0.25 },
  { tone: 6, middle: 3.625, seconds: 0.25 },
]

for (const [where, transition] of [['after a transition (#1539)', true], ['at a cut (#1540)', false]] as const) test(`a clip is not heard past its Out point while the next one is waited for ${where}`, async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  const files = [
    { name: 'steps.webm', mimeType: 'video/webm', buffer: await steppedWebm(page) },
    { name: 'silent.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [], 0, 2500) },
  ]
  await page.getByTestId('clip-file-input').setInputFiles(files)
  for (const { name } of files) await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  // The first four tones, and the last of them not to its end.
  await setField(page, 'Trim out point of steps.webm at position 1 in seconds', '1.9')
  // So that the cut takes a seek.
  await setField(page, 'Trim in point of silent.webm at position 2 in seconds', '0.4')
  // With a segment anywhere in the video, Firefox's sound comes through twins.
  await addSegment(page, 'silent.webm at position 2', 1, [1.5, 2, 2])
  if (transition) await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  const total = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
  // The cut is at 1.9 s, and its clip is cued as the export begins (#1575).
  await holdSeeks(page, transition ? 1300 : 3000)
  const { tones } = await heardIn(page, await exportFile(page))
  // Some 0.7 s after the transition, and 1.2 s at the cut.
  expect((await recordedFor(page)) - total, 'seconds that the next clip was waited for').toBeGreaterThan(0.25)
  expect(tones[1].seconds, 'the second tone').toBeGreaterThan(0.3)
  for (const [index, { seconds }] of tones.entries()) {
    if (index > 3) expect(seconds, `${TONES[index]} Hz, from after the Out point`).toBeLessThan(0.1)
  }
})

for (const [what, place] of [
  ['a clip', 'entry'],
  ['a video overlay', 'overlay'],
  ['a clip after a silent one', 'after silent'],
] as const) {
  test(`the export plays the sound of ${what} through 0.5× and 2× segments, in step and at its pitch (#1434)`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(120_000)
    await page.addInitScript(() => {
      delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
    })
    await page.goto('./')
    // A click first: the page's user activation, which an AudioContext needs.
    await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
    const clip = await steppedWebm(page)
    const files = [{ name: 'steps.webm', mimeType: 'video/webm', buffer: clip }]
    if (place === 'after silent') {
      files.push({ name: 'silent.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [], 0, 1500) })
    }
    await page.getByTestId('clip-file-input').setInputFiles(files)

    let row = 'steps.webm at position 1'
    let before = 0
    if (place === 'overlay') {
      await chooseFromAddMenu(page, ADD_SLATE)
      await setField(page, 'Duration of Color slate at position 1 in seconds', '4')
      await chooseClipAction(page, 'steps.webm', 'Add as overlay')
      row = 'overlay steps.webm at position 1'
    } else {
      if (place === 'after silent') {
        await page.getByRole('button', { name: 'Add silent.webm to timeline' }).click()
        await setField(page, 'Trim out point of silent.webm at position 1 in seconds', '1')
        await addSegment(page, 'silent.webm at position 1', 1, [0, 1, 0.5])
        row = 'steps.webm at position 2'
        before = 2
      }
      await page.getByRole('button', { name: 'Add steps.webm to timeline' }).click()
    }
    for (const [index, segment] of SEGMENTS.entries()) await addSegment(page, row, index + 1, segment)

    const source = await heardIn(page, clip)
    const heard = await heardIn(page, await exportFile(page))
    const readings = EXPECTED.map(({ tone, middle, seconds }) => ({
      hz: TONES[tone],
      middle: heard.tones[tone].middle,
      // From the first of these tones on, so that what comes before the
      // sound in the file (the recorder's start) is not counted here.
      late: heard.tones[tone].middle - heard.tones[1].middle - (middle - EXPECTED[0].middle),
      longer: heard.tones[tone].seconds / seconds,
      louder: heard.tones[tone].level - source.tones[tone].level,
    }))
    const shown = readings.map(
      ({ hz, late, longer, louder }) => `${hz} Hz ${late.toFixed(2)} s ×${longer.toFixed(2)} ${louder.toFixed(1)} dB`,
    )
    console.log(
      `[${browserName}] ${place}: ${heard.seconds.toFixed(2)} s, first at ${readings[0].middle.toFixed(2)} s; ${shown.join(', ')}`,
    )
    // Not early: the silent clip's 0.5× segment run at 1× would bring the
    // sound a second forward. Late is not checked, since the export starts
    // when the clip does, and Chromium takes up to 0.4 s to start one at 0.5×.
    expect(readings[0].middle, 'when the sound comes').toBeGreaterThan(before + EXPECTED[0].middle - 0.5)
    for (const { hz, late, longer, louder } of readings) {
      expect(Math.abs(late), `${hz} Hz, how late`).toBeLessThan(0.25)
      expect(longer, `${hz} Hz, how long against what the segments give`).toBeGreaterThan(0.7)
      expect(longer, `${hz} Hz, how long against what the segments give`).toBeLessThan(1.3)
      expect(Math.abs(louder), `${hz} Hz, how loud against the clip`).toBeLessThan(2)
    }
  })
}
