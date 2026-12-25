import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { holdSeeks, seeksHeld } from './holdSeeks'
import { tonesWav, tonesWebm } from './previewSound'
import { chooseEffect } from './timelineRowMenu'

/**
 * What is heard of a track and an overlay in an export that waits for its
 * next clip (#1543). The picture stands still in such a wait, and they must
 * neither be heard twice for it nor from past their Out points.
 *
 * Each of them has tones of its own, so all are read from one file. The music
 * and the overlay go up a tone every quarter of a second, so a tone says
 * which part of them is playing.
 */

const STEP = 0.25
const STEPS = 24
const MUSIC = Array.from({ length: STEPS }, (_, index) => 400 + 150 * index)
const OVERLAY = Array.from({ length: STEPS }, (_, index) => 6000 + 200 * index)
/** The one tone of the track that is trimmed. */
const VOICE = 4600
/** The clips' own sound, which nothing here asks about. */
const CLIPS = 5300

/** A WAV that plays `tones` one after another, STEP seconds each. */
function steppedWav(tones: readonly number[]): Buffer {
  const parts = tones.map((hz) => tonesWav([hz], 0.2, STEP))
  const sound = Buffer.concat(parts.map((part) => part.subarray(44)))
  const header = Buffer.from(parts[0].subarray(0, 44))
  header.writeUInt32LE(36 + sound.length, 4)
  header.writeUInt32LE(sound.length, 40)
  return Buffer.concat([header, sound])
}

/** A video whose sound is the same steps. */
async function steppedWebm(page: Page, tones: readonly number[]): Promise<Buffer> {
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
      gain.gain.value = 0.2
      gain.connect(destination)
      const oscillator = audio.createOscillator()
      oscillator.connect(gain)
      stream.addTrack(destination.stream.getAudioTracks()[0])
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' })
      const chunks: Blob[] = []
      recorder.ondataavailable = (event) => chunks.push(event.data)
      const stopped = new Promise((resolve) => (recorder.onstop = resolve))
      recorder.start()
      const from = audio.currentTime
      tones.forEach((hz, index) => oscillator.frequency.setValueAtTime(hz, from + index * step))
      oscillator.start(from)
      const start = performance.now()
      await new Promise<void>((resolve) => {
        const draw = () => {
          ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          if (performance.now() - start > tones.length * step * 1000) resolve()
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
    { tones, step: STEP },
  )
  return Buffer.from(base64, 'base64')
}

/**
 * For each of `sounds`, a list of tones, which of them is heard in each 40 ms
 * window of a file, 10 ms apart: its place in the list, or -1 for none.
 */
async function heardIn(page: Page, media: Buffer, sounds: number[][]): Promise<number[][]> {
  return await page.evaluate(
    async ({ base64, sounds }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(bytes.buffer)
      await context.close()
      const samples = buffer.getChannelData(0)
      const rate = buffer.sampleRate
      const size = Math.round(0.04 * rate)
      const amplitude = (start: number, hz: number) => {
        let re = 0
        let im = 0
        for (let index = 0; index < size; index++) {
          const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size)
          const phase = (2 * Math.PI * hz * index) / rate
          re += hann * samples[start + index] * Math.cos(phase)
          im += hann * samples[start + index] * Math.sin(phase)
        }
        return (4 * Math.hypot(re, im)) / size
      }
      return sounds.map((tones) => {
        const heard: number[] = []
        for (let start = 0; start + size <= samples.length; start += Math.round(0.01 * rate)) {
          const amplitudes = tones.map((hz) => amplitude(start, hz))
          const loudest = Math.max(...amplitudes)
          heard.push(loudest < 0.05 ? -1 : amplitudes.indexOf(loudest))
        }
        return heard
      })
    },
    { base64: media.toString('base64'), sounds },
  )
}

/** The steps as they are heard one after another, silences and moments under 30 ms left out. */
const order = (heard: number[]) => {
  const runs: { step: number; windows: number }[] = []
  for (const step of heard) {
    if (runs.at(-1)?.step === step) runs.at(-1)!.windows++
    else runs.push({ step, windows: 1 })
  }
  return runs.filter(({ step, windows }) => step >= 0 && windows >= 3).map(({ step }) => step)
}

/** How long the step heard longest is on, in seconds. */
const longest = (heard: number[]) => Math.max(...Array.from({ length: STEPS }, (_, step) => heard.filter((at) => at === step).length)) * 0.01

const setField = async (page: Page, name: string, value: string) => {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
  await expect(field).toHaveValue(value)
}

const add = (page: Page, name: string) => page.getByRole('button', { name: `Add ${name} to timeline` }).click()

async function exportFile(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  return await readFile(await (await downloadPromise).path())
}

async function importFiles(page: Page) {
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'first.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [CLIPS], 0.1, 2200) },
    { name: 'second.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [CLIPS], 0.1, 3500) },
    { name: 'over.webm', mimeType: 'video/webm', buffer: await steppedWebm(page, OVERLAY) },
    { name: 'music.wav', mimeType: 'audio/wav', buffer: steppedWav(MUSIC) },
    { name: 'voice.wav', mimeType: 'audio/wav', buffer: tonesWav([VOICE], 0.2, 6) },
  ])
}

for (const [where, transition, segment] of [
  ['at a cut', false, false],
  ['after a transition', true, false],
  // In Firefox, that has the overlay's sound come through a twin (#700).
  ['at a cut, with a speed segment in the overlay', false, true],
] as const) {
  test(`while the next clip is waited for ${where}, no track or overlay is heard twice, or past its Out point (#1543)`, async ({ page }) => {
    test.setTimeout(120_000)
    await importFiles(page)
    await add(page, 'first.webm')
    await add(page, 'second.webm')
    await setField(page, 'Trim out point of first.webm at position 1 in seconds', '1.9')
    await setField(page, 'Trim in point of second.webm at position 2 in seconds', '1')
    if (transition) await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
    await add(page, 'music.wav')
    await add(page, 'voice.wav')
    await setField(page, 'Trim out point of audio track voice.wav at position 2 in seconds', '1.95')
    await chooseClipAction(page, 'over.webm', 'Add as overlay')
    if (segment) {
      // Past the end of the video, where it changes nothing else.
      const row = 'overlay over.webm at position 1'
      await chooseEffect(page, row, 'Speed segment')
      await setField(page, `Speed segment 1 factor of ${row}`, '2')
      await setField(page, `Speed segment 1 end of ${row} in seconds`, '5.5')
      await setField(page, `Speed segment 1 start of ${row} in seconds`, '5')
    }
    await holdSeeks(page)
    const [music, voice, overlay] = await heardIn(page, await exportFile(page), [MUSIC, [VOICE], OVERLAY])
    expect(await seeksHeld(page)).toBeGreaterThan(0)
    for (const [name, heard] of [['the music', music], ['the overlay', overlay]] as const) {
      const steps = order(heard)
      // To 3.4 s of the sequence at least, and no step after a later one.
      expect(steps.at(-1), name).toBeGreaterThan(transition ? 9 : 12)
      expect(steps, name).toEqual([...steps].sort((a, b) => a - b))
      // A step that the wait falls in is heard in two parts, each up to 0.04 s longer to a window.
      expect(longest(heard), name).toBeLessThan(STEP + 0.1)
    }
    const spoken = voice.filter((at) => at === 0).length * 0.01
    // 1.95 s, and up to 0.04 s for the windows. Firefox stops a track up to
    // 0.1 s late anywhere, with nothing to wait for too (measured for #1543).
    // One that stopped only for being ahead would be on to 2.15 s.
    expect(spoken).toBeGreaterThan(1.85)
    expect(spoken).toBeLessThan(2.1)
  })
}

test('at ordinary cuts with a speed segment in the video, no muted part is heard, and a clip starts with its sound cued (#1540)', async ({ page }) => {
  test.setTimeout(120_000)
  // How often a sound element is sought in the very moment in which it is
  // started: the seek then keeps it silent for longer than the cut takes.
  await page.addInitScript(() => {
    const counts = { late: 0, pauses: [] as string[] }
    const { pause } = HTMLMediaElement.prototype
    let clip = 0
    HTMLMediaElement.prototype.pause = function () {
      if (this instanceof HTMLVideoElement && !this.paused) clip = this.currentTime
      if (this instanceof HTMLAudioElement && !this.paused) {
        const at = this.currentTime
        pause.call(this)
        const before = clip
        setTimeout(() => counts.pauses.push(`${before.toFixed(3)}/${at.toFixed(3)}/${this.currentTime.toFixed(3)}`), 0)
        return
      }
      pause.call(this)
    }
    Object.assign(window, { counts })
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    const { play } = HTMLMediaElement.prototype
    const sought = new WeakMap<HTMLMediaElement, number>()
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time,
      set(value: number) {
        sought.set(this, performance.now())
        time.set!.call(this, value)
      },
    })
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLAudioElement && this.played.length > 0 && performance.now() - (sought.get(this) ?? -Infinity) < 2) counts.late++
      return play.call(this)
    }
  })
  await importFiles(page)
  // Four parts that a clip was split in, the last of them muted, and two from elsewhere in it.
  const parts = [['0', '0.5'], ['0.5', '1'], ['1', '1.4'], ['1.4', '2.25'], ['3.5', '4.2'], ['2.75', '3.8']]
  for (const [index, [from, to]] of parts.entries()) {
    await add(page, 'over.webm')
    await setField(page, `Trim out point of over.webm at position ${index + 1} in seconds`, to)
    await setField(page, `Trim in point of over.webm at position ${index + 1} in seconds`, from)
  }
  await page.getByRole('checkbox', { name: 'Mute over.webm at position 4' }).check()
  // In Firefox, that has the clips' sound come through twins (#611).
  const row = 'over.webm at position 6'
  await chooseEffect(page, row, 'Speed segment')
  await setField(page, `Speed segment 1 factor of ${row}`, '2')
  await setField(page, `Speed segment 1 end of ${row} in seconds`, '0.9')
  await setField(page, `Speed segment 1 start of ${row} in seconds`, '0.6')
  const [heard] = await heardIn(page, await exportFile(page), [OVERLAY])
  // The muted part is from 0.15 s into step 5 to the end of step 8, as Firefox
  // stops up to 0.1 s late anywhere (#1546). The others are from 10 on.
  const steps = order(heard)
  const { pauses } = await page.evaluate(() => (window as unknown as { counts: { pauses: string[] } }).counts)
  console.log(`MUTED ${test.info().project.name} six=${heard.filter((step) => step === 6).length} five=${heard.filter((step) => step === 5).length} clip/twin/after ${pauses.join(' ')}`)
  expect([...new Set(steps)].slice(0, 6)).toEqual([0, 1, 2, 3, 4, 5])
  expect(heard.filter((step) => step >= 6 && step <= 8)).toEqual([])
  expect(steps.at(-1)).toBeGreaterThan(13)
  // Of the two cuts to elsewhere, a busy machine can be late at one.
  const late = await page.evaluate(() => (window as unknown as { counts: { late: number } }).counts.late)
  expect(late).toBeLessThan(2)
})

test('music plays on over cuts between clips that are quick to seek (#1543)', async ({ page }) => {
  test.setTimeout(120_000)
  // How long after a clip was stopped the music was, in milliseconds. It is
  // stopped with the last clip too, as the export ends.
  await page.addInitScript(() => {
    const stops: number[] = []
    Object.assign(window, { stops })
    const { pause } = HTMLMediaElement.prototype
    let clip = -Infinity
    HTMLMediaElement.prototype.pause = function () {
      if (this instanceof HTMLVideoElement && !this.paused) clip = performance.now()
      if (this instanceof HTMLAudioElement && !this.paused) stops.push(performance.now() - clip)
      pause.call(this)
    }
  })
  await importFiles(page)
  for (let position = 1; position <= 3; position++) {
    const name = position % 2 === 1 ? 'first.webm' : 'second.webm'
    await add(page, name)
    await setField(page, `Trim out point of ${name} at position ${position} in seconds`, '1.4')
    await setField(page, `Trim in point of ${name} at position ${position} in seconds`, '0.7')
  }
  await add(page, 'music.wav')
  const [music] = await heardIn(page, await exportFile(page), [MUSIC])
  const steps = music.slice(music.findIndex((step) => step >= 0), music.findLastIndex((step) => step >= 0) + 1)
  expect(steps.length).toBeGreaterThan(180)
  // No silence after which it goes on from where it was. In Firefox the music
  // gets ahead at each cut, and now and then jumps back a step or more with a
  // short silence, which is another fault (#1533).
  const gaps = steps.flatMap((step, at) => {
    if (step >= 0 || steps[at - 1] < 0) return []
    const next = steps.slice(at).find((later) => later >= 0)!
    return next >= steps[at - 1] ? [`after ${steps[at - 1]}, then ${next}`] : []
  })
  const stops = await page.evaluate(() => (window as unknown as { stops: number[] }).stops)
  console.log(`STOPS ${test.info().project.name} ${stops.map(Math.round).join(' ')} gaps=${gaps.length} ${music.map((step) => (step < 0 ? '.' : step.toString(36))).join('')}`)
  // On a busy machine a cut can take longer than the 0.25 s for which the
  // music plays on, and then it does stop.
  const waited = stops.slice(0, -1)
  expect(waited.filter((ms) => ms < 240)).toEqual([])
  expect(gaps.length, gaps.join('; ')).toBeLessThanOrEqual(waited.length)
})
