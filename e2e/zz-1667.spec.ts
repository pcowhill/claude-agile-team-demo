import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { sineWav } from './sineWav'

/**
 * The export's Size limit (#726): a file size the export aims under, by
 * giving the recorder a bitrate worked out from the limit and the exported
 * duration. The recorder treats that as a target, so the evidence is the
 * downloaded file's own size.
 */

/**
 * Records a screen-like WebM in the browser: a page of dark text on white,
 * scrolling a line at a time, with a line being typed and a cursor that
 * moves. That is the content the limit is for (a screen recording). A flat
 * colour would compress to almost nothing whatever the bitrate, and prove
 * nothing.
 */
async function recordScreenLikeWebm(
  page: Page,
  { seconds, width, height }: { seconds: number; width: number; height: number },
): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ seconds, width, height }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
      const chunks: Blob[] = []
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      const stopped = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve()
      })
      const lineHeight = Math.round(height / 24)
      const words = 'const export size limit bitrate recorder frame chapter range sound picture'.split(' ')
      const line = (n: number) =>
        `${String(n).padStart(4, ' ')}  ` +
        Array.from({ length: 9 }, (_, i) => words[(n * 7 + i * 3) % words.length]).join(' ')
      recorder.start()
      const start = performance.now()
      await new Promise<void>((resolve) => {
        const draw = () => {
          const elapsed = (performance.now() - start) / 1000
          const typed = Math.floor(elapsed * 12)
          const top = Math.floor(typed / 40)
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, width, height)
          ctx.fillStyle = '#1e1e1e'
          ctx.font = `${Math.round(lineHeight * 0.7)}px monospace`
          for (let row = 0; row < 22; row++) {
            const text = line(top + row)
            ctx.fillText(row === 21 ? text.slice(0, typed % 40) : text, 12, (row + 1) * lineHeight)
          }
          ctx.fillStyle = '#d03030'
          ctx.fillRect(
            (Math.sin(elapsed) * 0.4 + 0.5) * width,
            (Math.cos(elapsed * 0.7) * 0.4 + 0.5) * height,
            14,
            20,
          )
          if (elapsed > seconds) resolve()
          else requestAnimationFrame(draw)
        }
        draw()
      })
      recorder.stop()
      await stopped
      const buffer = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()
      let binary = ''
      for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
      return btoa(binary)
    },
    { seconds, width, height },
  )
  return Buffer.from(base64, 'base64')
}

/**
 * A WAV of a wavering noise under two tones, which takes Opus all of the rate
 * that it is asked for. A silent sound takes next to none, and what the limit
 * reserves for it then hides how far over the picture comes out (#955).
 */
function noiseWav(seconds: number, rate = 48_000): Buffer {
  const samples = Buffer.alloc(seconds * rate * 2)
  for (let i = 0; i < seconds * rate; i++) {
    const wave = (hertz: number) => Math.sin((2 * Math.PI * hertz * i) / rate)
    const noise = (0.3 + 0.2 * wave(3)) * (Math.random() * 2 - 1)
    samples.writeInt16LE(Math.round((noise + 0.3 * wave(440) + 0.2 * wave(1210)) * 0x5000), i * 2)
  }
  const header = sineWav(0, rate)
  header.writeUInt32LE(36 + samples.length, 4)
  header.writeUInt32LE(samples.length, 40)
  return Buffer.concat([header, samples])
}

/** Imports the clip and puts it on the timeline `times` times. */
async function placeClip(page: Page, webm: Buffer, times: number) {
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'screen.webm', mimeType: 'video/webm', buffer: webm }])
  const add = page.getByRole('button', { name: 'Add screen.webm to timeline', exact: true })
  for (let i = 0; i < times; i++) await add.click()
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(times)
}

/** Opens the export dialog with a Custom limit of `megabytes`, or none. */
async function openExport(page: Page, megabytes: number | null) {
  await page.getByRole('button', { name: 'Export Project…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export project' })
  if (megabytes !== null) {
    await dialog.getByRole('combobox', { name: 'Export size limit' }).selectOption('custom')
    await dialog.getByRole('spinbutton', { name: 'Custom size limit in MB' }).fill(String(megabytes))
    await expect(dialog.getByTestId('export-limit-estimate')).toBeVisible()
  }
  return dialog
}

/** Presses Export and returns the downloaded file's bytes. */
async function exportBytes(page: Page): Promise<Buffer> {
  const download = page.waitForEvent('download', { timeout: 380_000 })
  await page
    .getByRole('dialog', { name: 'Export project' })
    .getByRole('button', { name: 'Export', exact: true })
    .click()
  return readFile(await (await download).path())
}



for (const { times, width, height, megabytes } of [
  { times: 1, width: 1280, height: 720, megabytes: 0.463 },
  { times: 1, width: 1280, height: 720, megabytes: 0.713 },
  { times: 1, width: 1280, height: 720, megabytes: 0.963 },
  { times: 1, width: 1280, height: 720, megabytes: 1.213 },
  { times: 1, width: 1280, height: 720, megabytes: 1.547 },
  { times: 4, width: 1280, height: 720, megabytes: 2.853 },
  { times: 4, width: 1280, height: 720, megabytes: 4.853 },
  { times: 4, width: 1920, height: 1080, megabytes: 3.12 },
  { times: 4, width: 1920, height: 1080, megabytes: 5.353 },
  { times: 4, width: 1920, height: 1080, megabytes: 9.853 },
  { times: 4, width: 640, height: 360, megabytes: 1.353 },
  { times: 4, width: 640, height: 360, megabytes: 1.853 },
  { times: 14, width: 1280, height: 720, megabytes: 10 },
]) {
  test(`probe ${megabytes} MB for ${12 * times} s at ${width}x${height}`, async ({ page, browserName }) => {
    test.setTimeout(400_000)
    await page.goto('./')
    await page.evaluate(() => {
      const Recorder = MediaRecorder
      Object.assign(window, { asked: [] as unknown[] })
      window.MediaRecorder = class extends Recorder {
        constructor(stream: MediaStream, options?: MediaRecorderOptions) { super(stream, options); (window as any).asked.push(options) }
      } as typeof MediaRecorder
    })
    await placeClip(page, await recordScreenLikeWebm(page, { seconds: 12, width, height }), times)
    await page.getByTestId('clip-file-input').setInputFiles([{ name: 'noise.wav', mimeType: 'audio/wav', buffer: noiseWav(12 * times) }])
    await page.getByRole('button', { name: 'Add noise.wav to timeline', exact: true }).click()
    const total = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
    const dialog = await openExport(page, megabytes)
    const says = await dialog.getByTestId('export-limit-estimate').textContent()
    const file = await exportBytes(page)
    const options = await page.evaluate(() => (window as any).asked.at(-1))
    const picture = (file.length * 8 / total - 128_000) / options.videoBitsPerSecond
    console.log(`[${browserName}] PROBE2 ${width}x${height} ${total.toFixed(1)} s, ${megabytes} MB, asked ${Math.round(options.videoBitsPerSecond / 1000)}: ${(file.length / 1e6).toFixed(2)} MB, ${(file.length / megabytes / 1e4).toFixed(1)} %, picture x${picture.toFixed(2)} | ${says}`)
  })
}
