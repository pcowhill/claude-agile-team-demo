import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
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

async function silences(page: Page, media: Buffer): Promise<{ gaps: string[]; total: number; seconds: number; order: string }> {
  return await page.evaluate(async ({ base64, tones }) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const context = new AudioContext()
    const buffer = await context.decodeAudioData(bytes.buffer)
    await context.close()
    const samples = buffer.getChannelData(0)
    const rate = buffer.sampleRate
    const step = Math.round(0.005 * rate)
    const quiet: boolean[] = []
    for (let start = 0; start + step <= samples.length; start += step) {
      let energy = 0
      for (let index = start; index < start + step; index++) energy += samples[index] ** 2
      quiet.push(Math.sqrt(energy / step) < 0.03)
    }
    const from = quiet.indexOf(false), to = quiet.lastIndexOf(false)
    const gaps: string[] = []
    let total = 0
    for (let at = from; at <= to; at++) {
      if (!quiet[at]) continue
      let end = at
      while (quiet[end]) end++
      gaps.push(`${(at * 0.005).toFixed(2)}+${((end - at) * 5)}ms`)
      total += (end - at) * 5
      at = end
    }
    const size = Math.round(0.04 * rate)
    const order: number[] = []
    for (let start = 0; start + size <= samples.length; start += Math.round(0.02 * rate)) {
      const a = tones.map((hz) => { let re = 0, im = 0; for (let i = 0; i < size; i++) { const p = (2 * Math.PI * hz * i) / rate, h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size); re += h * samples[start + i] * Math.cos(p); im += h * samples[start + i] * Math.sin(p) } return (4 * Math.hypot(re, im)) / size })
      const m = Math.max(...a)
      order.push(m < 0.1 ? -1 : a.indexOf(m))
    }
    return { gaps, total, seconds: buffer.duration, order: order.map((t) => (t < 0 ? '.' : String(t))).join('') }
  }, { base64: media.toString('base64'), tones: TONES })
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


for (const [what, trims, segment] of [
  ['split', [[0, 0.7], [0.7, 1.4], [1.4, 2.1], [2.1, 2.8], [2.8, 3.8]], true],
  ['jumps', [[0, 0.7], [2, 2.7], [1, 1.7], [3, 3.7], [0.5, 1.5]], true],
  ['split, no twins', [[0, 0.7], [0.7, 1.4], [1.4, 2.1], [2.1, 2.8], [2.8, 3.8]], false],
] as const) test(`own sound over cuts: ${what}`, async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'steps.webm', mimeType: 'video/webm', buffer: await steppedWebm(page) }])
  for (const [i, [from, to]] of trims.entries()) {
    await page.getByRole('button', { name: 'Add steps.webm to timeline' }).click()
    await setField(page, `Trim out point of steps.webm at position ${i + 1} in seconds`, String(to))
    await setField(page, `Trim in point of steps.webm at position ${i + 1} in seconds`, String(from))
  }
  if (segment) await addSegment(page, 'steps.webm at position 5', 1, [0.6, 0.9, 2])
  const { gaps, total, seconds, order } = await silences(page, await exportFile(page))
  console.log(`OWN ${test.info().project.name} ${what} total=${total}ms of ${seconds.toFixed(2)} s gaps=${gaps.join(',')} | ${order}`)
  expect(seconds).toBeGreaterThan(3)
})
