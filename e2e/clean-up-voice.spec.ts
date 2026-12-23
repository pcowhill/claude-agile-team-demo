import { readFile } from 'node:fs/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * Clean up voice (#1417, step 1 of the approved #1295): a sound passes
 * through a low cut and notches at the mains frequency, in the export and
 * in the preview (`src/lib/cleanUpVoice.ts`). This step adds no control, so
 * each test saves its project, writes `cleanUpHz` into the file as step 2's
 * switch will store it, and opens it again.
 *
 * Every measurement is of two tones played together, one at the mains
 * frequency and one at 1 kHz, standing for the hum and the voice. Each
 * tone's level is read by correlating the sound with that frequency, over
 * a whole number of its periods.
 */

const VOICE_HZ = 1000
/** Each tone's peak. The two together stay well clear of full scale. */
const AMPLITUDE = 0.25
const RATE = 48000

/** A mono 16-bit WAV of the hum and the voice together. */
function humAndVoiceWav(hum: number, seconds: number): Buffer {
  const count = seconds * RATE
  const buffer = Buffer.alloc(44 + count * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + count * 2, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(RATE, 24)
  buffer.writeUInt32LE(RATE * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(count * 2, 40)
  for (let index = 0; index < count; index++) {
    const at = (2 * Math.PI * index) / RATE
    const sample = AMPLITUDE * (Math.sin(at * hum) + Math.sin(at * VOICE_HZ))
    buffer.writeInt16LE(Math.round(sample * 0x7fff), 44 + index * 2)
  }
  return buffer
}

/** A WebM recorded in the page whose own sound is the hum and the voice together. */
async function humAndVoiceWebm(page: Page, hum: number, durationMs: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ hum, voice, amplitude, duration }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const ctx = canvas.getContext('2d')!
      const stream = canvas.captureStream(30)
      const audio = new AudioContext()
      if (audio.state === 'suspended') await audio.resume()
      const destination = audio.createMediaStreamDestination()
      const gain = audio.createGain()
      gain.gain.value = amplitude
      gain.connect(destination)
      for (const frequency of [hum, voice]) {
        const oscillator = audio.createOscillator()
        oscillator.frequency.value = frequency
        oscillator.connect(gain)
        oscillator.start()
      }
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
      const start = performance.now()
      await new Promise<void>((resolve) => {
        const draw = () => {
          ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          if (performance.now() - start > duration) resolve()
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
    { hum, voice: VOICE_HZ, amplitude: AMPLITUDE, duration: durationMs },
  )
  return Buffer.from(base64, 'base64')
}

/** The hum's and the voice's levels in dB of full scale. */
interface Levels {
  hum: number
  voice: number
}

/** The two tones' levels in a decoded file, over `seconds` from each of `starts`. */
async function levelsIn(page: Page, media: Buffer, hum: number, starts: number[], seconds: number): Promise<Levels[]> {
  return await page.evaluate(
    async ({ base64, frequencies, starts, seconds }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const context = new AudioContext()
      try {
        const buffer = await context.decodeAudioData(bytes.buffer)
        const samples = buffer.getChannelData(0)
        const rate = buffer.sampleRate
        return starts.map((start) => {
          const from = Math.round(start * rate)
          const count = Math.round(seconds * rate)
          if (from + count > samples.length) throw new Error(`the file ends at ${samples.length / rate} s`)
          const [hum, voice] = frequencies.map((frequency) => {
            let re = 0
            let im = 0
            for (let index = 0; index < count; index++) {
              const at = (2 * Math.PI * frequency * index) / rate
              re += samples[from + index] * Math.cos(at)
              im += samples[from + index] * Math.sin(at)
            }
            return 20 * Math.log10((2 * Math.hypot(re, im)) / count + 1e-9)
          })
          return { hum, voice }
        })
      } finally {
        await context.close()
      }
    },
    { base64: media.toString('base64'), frequencies: [hum, VOICE_HZ], starts, seconds },
  )
}

type StoredElement = { cleanUpHz?: number }
type StoredTimeline = { entries: StoredElement[]; audioTracks: StoredElement[] }

/** Saves the project with its media, lets `change` edit the stored timeline, and opens the result. */
async function reopenWith(page: Page, change: (timeline: StoredTimeline) => void) {
  await chooseFromFileMenu(page, 'Save As…')
  const modeDialog = page.getByRole('dialog', { name: 'Save project' })
  await modeDialog.getByRole('radio', { name: 'Embed media in the project file' }).check()
  const downloadPromise = page.waitForEvent('download')
  await modeDialog.getByRole('button', { name: 'Save…' }).click()
  const saved = await readFile((await (await downloadPromise).path())!)
  const document = JSON.parse(gunzipSync(saved).toString('utf8'))
  change(document.timeline)
  document.schemaVersion = 42
  // The name shows in the header once the project is open: what to wait for.
  document.timeline.title = 'Cleaned up'
  await page.getByTestId('project-file-input').setInputFiles([
    {
      name: 'cleaned.bvep',
      mimeType: 'application/gzip',
      buffer: gzipSync(Buffer.from(JSON.stringify(document), 'utf8')),
    },
  ])
  await expect(page).toHaveTitle(/Cleaned up/)
}

/** Forces the anchor-download save path, and gives the page the activation an AudioContext needs. */
async function openEditor(page: Page) {
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
}

/** A slate of `seconds` with the hum and the voice under it, on an audio track that outlasts it. */
async function slateOverVoice(page: Page, hum: number, seconds: number) {
  await openEditor(page)
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', { name: 'Duration of Color slate at position 1 in seconds' })
  await duration.fill(String(seconds))
  await duration.blur()
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'voice.wav', mimeType: 'audio/wav', buffer: humAndVoiceWav(hum, seconds + 1) }])
  await page.getByRole('button', { name: 'Add voice.wav to timeline' }).click()
}

async function exportAudio(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('radio', { name: 'Audio only (WebM/Opus)' }).check()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  return await readFile((await (await downloadPromise).path())!)
}

const shown = ({ hum, voice }: Levels) => `hum ${hum.toFixed(1)} dB, voice ${voice.toFixed(1)} dB`

for (const mains of [50, 60]) {
  test(`an exported track cleaned up at ${mains} Hz loses its hum and keeps its voice (#1417)`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(90_000)
    await slateOverVoice(page, mains, 3)
    // Clear of the recorder's first and last moments and of the filters
    // settling, over whole periods of both mains frequencies.
    const [before] = await levelsIn(page, await exportAudio(page), mains, [1], 1)
    await reopenWith(page, ({ audioTracks }) => {
      audioTracks[0].cleanUpHz = mains
    })
    const [after] = await levelsIn(page, await exportAudio(page), mains, [1], 1)
    console.log(`[${browserName}] export, ${mains} Hz: before ${shown(before)}; cleaned up ${shown(after)}`)
    // The hum was really there to remove.
    expect(before.hum).toBeGreaterThan(-20)
    expect(before.hum - after.hum, 'how far the hum fell').toBeGreaterThanOrEqual(20)
    expect(Math.abs(after.voice - before.voice), 'how far the voice moved').toBeLessThan(1)
  })
}

test('a clip is cleaned up only while it plays, across a cut and a transition (#1417)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  await openEditor(page)
  const webm = await humAndVoiceWebm(page, 50, 2500)
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'talk.webm', mimeType: 'video/webm', buffer: webm }])
  const add = page.getByRole('button', { name: 'Add talk.webm to timeline' })
  await add.click()
  await add.click()
  await add.click()
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(3)
  // Three 2 s entries of the one clip: cleaned up, as recorded, cleaned up.
  // The first two meet in a cut, so one element plays both. The last two
  // meet in a 0.5 s crossfade, where one element hands over to another.
  await reopenWith(page, (timeline) => {
    const stored = timeline as StoredTimeline & {
      entries: { id: string; inPoint: number; outPoint: number }[]
      transitions: unknown[]
    }
    for (const entry of stored.entries) Object.assign(entry, { inPoint: 0.2, outPoint: 2.2 })
    stored.entries[0].cleanUpHz = 50
    stored.entries[2].cleanUpHz = 50
    stored.transitions = [
      { beforeId: stored.entries[1].id, afterId: stored.entries[2].id, type: 'crossfade', duration: 0.5 },
    ]
  })
  // The entries play over 0 to 2 s, 2 to 4 s and 3.5 to 5.5 s.
  const [first, second, third] = await levelsIn(page, await exportAudio(page), 50, [0.8, 2.6, 4.3], 0.8)
  console.log(`[${browserName}] cut and crossfade: ${[first, second, third].map(shown).join('; ')}`)
  expect(second.hum, 'the hum of the entry left as recorded').toBeGreaterThan(-20)
  expect(second.hum - first.hum, 'the first entry, cleaned up').toBeGreaterThanOrEqual(20)
  expect(second.hum - third.hum, 'the third entry, cleaned up').toBeGreaterThanOrEqual(20)
  for (const cleaned of [first, third]) {
    expect(Math.abs(cleaned.voice - second.voice), 'how far the voice moved').toBeLessThan(1.5)
  }
})

test('the preview plays the same filters where it can route a sound, and the plain sound where it cannot (#1417)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(60_000)
  // Listens in on whatever the page sends to the speakers through Web Audio.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, target: AudioNode) => AudioNode
    const heard = window as { heardPreview?: AnalyserNode }
    AudioNode.prototype.connect = function (this: AudioNode, target: AudioNode) {
      if (target instanceof AudioDestinationNode && heard.heardPreview === undefined) {
        const analyser = this.context.createAnalyser()
        analyser.fftSize = 32768
        analyser.smoothingTimeConstant = 0
        heard.heardPreview = analyser
        connect.call(this, analyser)
      }
      return connect.call(this, target)
    } as typeof AudioNode.prototype.connect
  })
  await slateOverVoice(page, 50, 6)
  /** How far the hum stands above the voice in the last 0.7 s the preview played; null before there is a voice. */
  const humOverVoice = () =>
    page.evaluate((voiceHz) => {
      const analyser = (window as { heardPreview?: AnalyserNode }).heardPreview
      if (analyser === undefined) return null
      const bins = new Float32Array(analyser.frequencyBinCount)
      analyser.getFloatFrequencyData(bins)
      const width = analyser.context.sampleRate / analyser.fftSize
      const peak = (hz: number) => Math.max(...bins.slice(Math.floor(hz / width) - 1, Math.ceil(hz / width) + 2))
      return peak(voiceHz) > -30 ? peak(50) - peak(voiceHz) : null
    }, VOICE_HZ)
  const play = page.getByRole('button', { name: 'Play preview' })
  const track = page.getByTestId('preview-audio-0')
  const playing = () => track.evaluate((audio: HTMLAudioElement) => !audio.paused && audio.currentTime > 0.2)

  // Not cleaned up, the sound never enters a graph.
  await play.click()
  await expect.poll(playing).toBe(true)
  expect(await humOverVoice()).toBeNull()
  await page.getByRole('button', { name: 'Pause preview' }).click()

  await reopenWith(page, ({ audioTracks }) => {
    audioTracks[0].cleanUpHz = 50
  })
  await play.click()
  await expect.poll(playing).toBe(true)
  if (browserName === 'firefox') {
    // Its preview routes nothing, since a routed clip with no sound ignores
    // `playbackRate` there (#611), so it plays the sound as recorded. #1428
    // is about routing the sounds that can be.
    expect(await page.evaluate(() => 'heardPreview' in window)).toBe(false)
    return
  }
  // The two tones are equally loud as recorded, so this is what the filters took.
  await expect
    .poll(async () => (await humOverVoice()) ?? 0, { message: 'the hum against the voice, in dB' })
    .toBeLessThanOrEqual(-20)
  console.log(`[${browserName}] preview: the hum is ${(await humOverVoice())?.toFixed(1)} dB against the voice`)
})
