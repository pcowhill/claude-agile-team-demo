import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { holdSeeks, seeksHeld } from './holdSeeks'
import { tonesWav, tonesWebm } from './previewSound'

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


async function spy(page: Page) {
  await page.evaluate(() => {
    const log: string[] = []; const from = performance.now(); Object.assign(window, { log })
    const ids: HTMLMediaElement[] = []
    const note = (e: HTMLMediaElement, what: string) => {
      if (e.isConnected) return
      if (!ids.includes(e)) ids.push(e)
      log.push(`${Math.round(performance.now() - from)}${e instanceof HTMLVideoElement ? 'v' : 'a'}${ids.indexOf(e)}:${what}@${e.currentTime.toFixed(3)}`)
    }
    const p = HTMLMediaElement.prototype; const { play, pause } = p
    p.play = function () { note(this, 'play'); return play.call(this) }
    p.pause = function () { if (!this.paused) note(this, 'pause'); pause.call(this) }
    const time = Object.getOwnPropertyDescriptor(p, 'currentTime')!
    Object.defineProperty(p, 'currentTime', { ...time, set(v: number) { note(this, `set${v.toFixed(3)}`); time.set!.call(this, v) } })
  })
}
const logged = (page: Page) => page.evaluate(() => (window as unknown as { log: string[] }).log.join(' '))
const runs = (heard: number[]) => { const out: string[] = []; let n = 0; heard.forEach((v, i) => { n++; if (heard[i + 1] !== v) { out.push(`${v < 0 ? 'Q' : v}x${n}`); n = 0 } }); return out.join(' ') }

for (const out of ['1', '2']) test(`diag cut ${out}`, async ({ page }) => {
  test.setTimeout(120_000)
  await importFiles(page)
  await add(page, 'first.webm'); await add(page, 'second.webm')
  await setField(page, 'Trim out point of first.webm at position 1 in seconds', '1.9')
  await setField(page, 'Trim in point of second.webm at position 2 in seconds', '1')
  await add(page, 'music.wav'); await add(page, 'voice.wav')
  await setField(page, 'Trim out point of audio track voice.wav at position 2 in seconds', out)
  await holdSeeks(page); await spy(page)
  const [, voice] = await heardIn(page, await exportFile(page), [MUSIC, [VOICE]])
  console.log(`DIAG ${test.info().project.name} voice-${out} over=${(voice.filter((v) => v === 0).length / 100 - Number(out)).toFixed(2)} | ${runs(voice)} | ${await logged(page)} ; ${await seeksHeld(page)}`)
})
test('diag quick', async ({ page }) => {
  test.setTimeout(120_000)
  await importFiles(page)
  for (let position = 1; position <= 3; position++) {
    const name = position % 2 === 1 ? 'first.webm' : 'second.webm'
    await add(page, name)
    await setField(page, `Trim out point of ${name} at position ${position} in seconds`, '1.4')
    await setField(page, `Trim in point of ${name} at position ${position} in seconds`, '0.7')
  }
  await add(page, 'music.wav'); await spy(page)
  const [music] = await heardIn(page, await exportFile(page), [MUSIC])
  const [first, last] = [music.findIndex((step) => step >= 0), music.findLastIndex((step) => step >= 0)]
  console.log(`DIAG ${test.info().project.name} quick quiet=${music.slice(first, last).filter((v) => v < 0).length} back=${JSON.stringify(order(music)) !== JSON.stringify([...order(music)].sort((a, b) => a - b))} longest=${longest(music).toFixed(2)} | ${runs(music)} | ${await logged(page)}`)
})
