import { expect } from '@playwright/test'

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

/**
 * Sounds made of known tones, and what the preview plays of them (#1417,
 * #1428): the files a spec imports, a tap on what the page sends to the
 * speakers through Web Audio, and an element's own playing rate.
 */

const RATE = 48000

/** A mono 16-bit WAV of `tones` together, each `amplitude` of full scale. */
export function tonesWav(tones: readonly number[], amplitude: number, seconds: number): Buffer {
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
    const sample = tones.reduce((sum, hz) => sum + amplitude * Math.sin(at * hz), 0)
    buffer.writeInt16LE(Math.round(sample * 0x7fff), 44 + index * 2)
  }
  return buffer
}

/** A WebM recorded in the page whose own sound is `tones` together; with none, it has no sound at all. */
export async function tonesWebm(
  page: Page,
  tones: readonly number[],
  amplitude: number,
  durationMs: number,
): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ tones, amplitude, duration }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const ctx = canvas.getContext('2d')!
      const stream = canvas.captureStream(30)
      let audio: AudioContext | undefined
      if (tones.length > 0) {
        audio = new AudioContext()
        if (audio.state === 'suspended') await audio.resume()
        const destination = audio.createMediaStreamDestination()
        const gain = audio.createGain()
        gain.gain.value = amplitude
        gain.connect(destination)
        for (const frequency of tones) {
          const oscillator = audio.createOscillator()
          oscillator.frequency.value = frequency
          oscillator.connect(gain)
          oscillator.start()
        }
        stream.addTrack(destination.stream.getAudioTracks()[0])
      }
      const mimeType = tones.length > 0 ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8'
      const recorder = new MediaRecorder(stream, { mimeType })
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
      await audio?.close()
      const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer())
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      return btoa(binary)
    },
    { tones, amplitude, duration: durationMs },
  )
  return Buffer.from(base64, 'base64')
}

/**
 * For each of `sounds`, a list of tones, which of them is heard in each 40 ms
 * window of a file, 10 ms apart: its place in the list, or -1 for none.
 */
export async function heardIn(page: Page, media: Buffer, sounds: number[][]): Promise<number[][]> {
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

/** Listens in on whatever the page sends to the speakers through Web Audio. Before `goto`. */
export async function tapPreviewSound(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, target: AudioNode) => AudioNode
    const heard = window as { heardPreview?: AnalyserNode }
    AudioNode.prototype.connect = function (this: AudioNode, target: AudioNode) {
      if (target instanceof AudioDestinationNode) {
        if (heard.heardPreview === undefined) {
          heard.heardPreview = this.context.createAnalyser()
          heard.heardPreview.fftSize = 32768
          heard.heardPreview.smoothingTimeConstant = 0
        }
        // Each element that is routed has a way of its own to the speakers.
        if (heard.heardPreview.context === this.context) connect.call(this, heard.heardPreview)
      }
      return connect.call(this, target)
    } as typeof AudioNode.prototype.connect
  })
}

/** The levels, in dB, of `tones` in the last 0.7 s the page sent to the speakers; null when it has sent nothing. */
export const tapLevels = (page: Page, tones: readonly number[]): Promise<number[] | null> =>
  page.evaluate((tones) => {
    const analyser = (window as { heardPreview?: AnalyserNode }).heardPreview
    if (analyser === undefined) return null
    const bins = new Float32Array(analyser.frequencyBinCount)
    analyser.getFloatFrequencyData(bins)
    const width = analyser.context.sampleRate / analyser.fftSize
    return tones.map((hz) => Math.max(...bins.slice(Math.floor(hz / width) - 1, Math.ceil(hz / width) + 2)))
  }, tones)

/**
 * The rate an element's own clock runs at while it plays, in source seconds
 * per second: the fastest whole second in the next `ms` in which it was not
 * re-seeked. The preview re-seeks a track or an overlay that drifts 0.25 s
 * away, so an element at the wrong rate still keeps up, and its clock has to
 * be read between the seeks. The fastest second, because Firefox's audio
 * output can stand still for a moment in CI (#1247), which slows a clock and
 * never speeds one up. A whole second, because `currentTime` moves in steps:
 * over 0.4 s, Firefox's read 0.60 to 0.65 for 0.5 (#1428). 0 when there was
 * no such second, as when the element is re-seeked all the way.
 */
export async function ownRate(element: Locator, ms = 2000): Promise<number> {
  await expect.poll(() => element.evaluate((media: HTMLMediaElement) => media.paused)).toBe(false)
  return await element.evaluate(
    (media: HTMLMediaElement, ms) =>
      new Promise<number>((resolve) => {
        let seeks = 0
        const onSeeking = () => seeks++
        media.addEventListener('seeking', onSeeking)
        const read = () => ({ at: performance.now() / 1000, time: media.currentTime, seeks, paused: media.paused })
        const samples = [read()]
        const id = setInterval(() => samples.push(read()), 20)
        setTimeout(() => {
          clearInterval(id)
          media.removeEventListener('seeking', onSeeking)
          let fastest = 0
          for (const from of samples) {
            const to = samples.find((sample) => sample.at - from.at >= 1)
            if (to === undefined || to.seeks !== from.seeks || from.paused || to.paused) continue
            fastest = Math.max(fastest, (to.time - from.time) / (to.at - from.at))
          }
          resolve(fastest)
        }, ms)
      }),
    ms,
  )
}
