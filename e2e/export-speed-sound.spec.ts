import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { tonesWebm } from './previewSound'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect } from './timelineRowMenu'

// Measuring only (#1434): what an export's sound is through a speed segment.

const STEPS = [400, 520, 680, 880, 1150, 1500, 1950, 2500]
const STEP = 0.5

async function steppedWebm(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ steps, step }) => {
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
      ctx.fillRect(0, 0, 320, 180)
      const from = audio.currentTime
      steps.forEach((hz, index) => oscillator.frequency.setValueAtTime(hz, from + index * step))
      oscillator.start(from)
      const start = performance.now()
      await new Promise<void>((resolve) => {
        const draw = () => {
          ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          if (performance.now() - start > (steps.length * step + 0.3) * 1000) resolve()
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
    { steps: STEPS, step: STEP },
  )
  return Buffer.from(base64, 'base64')
}

/** Runs of one step (or '-', silence; '?', a tone that is no step) as [what, from, to, dB]. */
async function runsOf(page: Page, media: Buffer) {
  return await page.evaluate(
    async ({ base64, steps }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(bytes.buffer)
      await context.close()
      const samples = buffer.getChannelData(0)
      const rate = buffer.sampleRate
      const size = Math.round(0.04 * rate)
      const runs: [string, number, number, number][] = []
      for (let at = 0; at + size <= samples.length; at += Math.round(0.01 * rate)) {
        let energy = 0
        for (let i = at; i < at + size; i++) energy += samples[i] ** 2
        const rms = Math.sqrt(energy / size)
        const amplitudes = steps.map((hz) => {
          let re = 0
          let im = 0
          for (let i = 0; i < size; i++) {
            const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)
            re += w * samples[at + i] * Math.cos((2 * Math.PI * hz * i) / rate)
            im += w * samples[at + i] * Math.sin((2 * Math.PI * hz * i) / rate)
          }
          return (4 * Math.hypot(re, im)) / size
        })
        const best = Math.max(...amplitudes)
        const what = rms < 0.005 ? '-' : best > rms * 0.9 ? String(amplitudes.indexOf(best)) : '?'
        const middle = (at + size / 2) / rate
        const last = runs[runs.length - 1]
        const db = 20 * Math.log10(Math.max(rms, 1e-6))
        if (last !== undefined && last[0] === what) {
          last[2] = middle
          last[3] = Math.max(last[3], db)
        } else runs.push([what, middle, middle, db])
      }
      return { seconds: buffer.duration, runs }
    },
    { base64: media.toString('base64'), steps: STEPS },
  )
}
const shown = ({ seconds, runs }: Awaited<ReturnType<typeof runsOf>>) =>
  `${seconds.toFixed(2)}s ` + runs.map(([what, from, to, db]) => `${what}:${from.toFixed(2)}-${to.toFixed(2)}(${db.toFixed(0)})`).join(' ')

const setField = async (page: Page, name: string, value: string) => {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
  await expect(field).toHaveValue(value)
}

async function exportFile(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await readFile(await (await downloadPromise).path())
  await page.keyboard.press('Escape')
  return file
}

const segment = async (page: Page, row: string, n: number, from: string, to: string, factor: string) => {
  await chooseEffect(page, row, 'Speed segment')
  await setField(page, `Speed segment ${n} factor of ${row}`, factor)
  await setField(page, `Speed segment ${n} end of ${row} in seconds`, to)
  await setField(page, `Speed segment ${n} start of ${row} in seconds`, from)
}

for (const mode of ['follow', 'direct']) {
  for (const kind of ['entry', 'overlay', 'after silent']) {
    test(`measure ${mode} ${kind}`, async ({ page, browserName }) => {
      test.setTimeout(60_000)
      await page.addInitScript((mode) => {
        ;(window as { speedSound?: string }).speedSound = mode
        delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
      }, mode)
      await page.goto('./')
      await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
      const clip = await steppedWebm(page)
      const files = [{ name: 'steps.webm', mimeType: 'video/webm', buffer: clip }]
      if (kind === 'after silent')
        files.push({ name: 'silent.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [], 0, 1500) })
      await page.getByTestId('clip-file-input').setInputFiles(files)
      let row = 'steps.webm at position 1'
      if (kind === 'overlay') {
        await chooseFromAddMenu(page, ADD_SLATE)
        await setField(page, 'Duration of Color slate at position 1 in seconds', '4')
        await chooseClipAction(page, 'steps.webm', 'Add as overlay')
        row = 'overlay steps.webm at position 1'
      } else {
        if (kind === 'after silent') {
          await page.getByRole('button', { name: 'Add silent.webm to timeline' }).click()
          await setField(page, 'Trim out point of silent.webm at position 1 in seconds', '1')
          await segment(page, 'silent.webm at position 1', 1, '0', '1', '0.5')
          row = 'steps.webm at position 2'
        }
        await page.getByRole('button', { name: 'Add steps.webm to timeline' }).click()
      }
      await segment(page, row, 1, '0', '1', '0.5')
      await segment(page, row, 2, '2', '4', '2')
      const total = await page.getByTestId('timeline-total').textContent()
      const file = await exportFile(page)
      console.log(`M|${browserName}|${mode}|${kind}|${total}|source ${shown(await runsOf(page, clip))}`)
      console.log(`M|${browserName}|${mode}|${kind}|${total}|export ${shown(await runsOf(page, file))}`)
    })
  }
}
