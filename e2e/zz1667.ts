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
  { seconds, width, height, moving }: { seconds: number; width: number; height: number; moving: boolean },
): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ seconds, width, height, moving }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 8_000_000 })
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
          if (moving) {
            // Like footage of a hand-held camera: shapes that drift, and grain.
            const sky = ctx.createLinearGradient(0, 0, width, height)
            sky.addColorStop(0, `hsl(${200 + 20 * Math.sin(elapsed)} 60% 60%)`)
            sky.addColorStop(1, '#335533')
            ctx.fillStyle = sky
            ctx.fillRect(0, 0, width, height)
            for (let i = 0; i < 40; i++) {
              ctx.fillStyle = `hsl(${(i * 47) % 360} 45% ${30 + (i % 5) * 10}%)`
              ctx.beginPath()
              ctx.ellipse(
                ((i * 137 + elapsed * (40 + i * 5)) % (width * 1.2)) - width * 0.1,
                ((i * 91) % height) + Math.sin(elapsed * 1.3 + i) * height * 0.06,
                width * 0.06, height * 0.09, elapsed * 0.3 + i, 0, 7)
              ctx.fill()
            }
            for (let i = 0; i < 1500; i++) {
              ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.25)'
              ctx.fillRect(Math.random() * width, Math.random() * height, 3, 3)
            }
          }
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
    { seconds, width, height, moving },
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
  const download = page.waitForEvent('download', { timeout: 90_000 })
  await page
    .getByRole('dialog', { name: 'Export project' })
    .getByRole('button', { name: 'Export', exact: true })
    .click()
  return readFile(await (await download).path())
}

/** How many frames of each track a WebM or a fragmented MP4 holds. */
function framesIn(file: Buffer): Record<number, number> {
  const frames: Record<number, number> = {}
  const add = (track: number, n: number) => (frames[track] = (frames[track] ?? 0) + n)
  if (file.toString('latin1', 4, 8) === 'ftyp') {
    const walk = (from: number, to: number) => {
      let track = 0
      for (let at = from; at + 8 <= to; ) {
        let size = file.readUInt32BE(at)
        const type = file.toString('latin1', at + 4, at + 8)
        let head = 8
        if (size === 1) { size = Number(file.readBigUInt64BE(at + 8)); head = 16 }
        if (size < 8) break
        if (type === 'moof' || type === 'traf') walk(at + head, at + size)
        if (type === 'tfhd') track = file.readUInt32BE(at + head + 4)
        if (type === 'trun') add(track, file.readUInt32BE(at + head + 4))
        at += size
      }
    }
    walk(0, file.length)
    return frames
  }
  const vint = (at: number, keep: boolean): [number, number] => {
    let length = 1
    while (length < 9 && !(file[at] & (0x80 >> (length - 1)))) length++
    let value = keep ? file[at] : file[at] & (0xff >> length)
    let ones = !keep && value === 0xff >> length
    for (let i = 1; i < length; i++) { value = value * 256 + file[at + i]; ones &&= file[at + i] === 0xff }
    return [ones ? -1 : value, length]
  }
  for (let at = 0; at < file.length; ) {
    const [id, a] = vint(at, true)
    const [size, b] = vint(at + a, false)
    at += a + b
    if (id === 0xa3) add(vint(at, false)[0], 1)
    // The Segment, each Cluster and each BlockGroup are gone into.
    if (id === 0x18538067 || id === 0x1f43b675 || id === 0xa0) continue
    if (id === 0xa1) add(vint(at, false)[0], 1)
    if (size < 0) break
    at += size
  }
  return frames
}


interface Row { width: number; height: number; fps: number; moving?: boolean; bpp: number[] }
const ROWS: Row[] = [
  { width: 1280, height: 720, fps: 30, bpp: [0.005, 0.01, 0.02, 0.025, 0.03, 0.04, 0.06] },
  { width: 640, height: 360, fps: 30, bpp: [0.01, 0.016, 0.02, 0.025, 0.03, 0.04, 0.06] },
  { width: 1920, height: 1080, fps: 30, bpp: [0.005, 0.01, 0.02, 0.03] },
  { width: 1280, height: 720, fps: 60, bpp: [0.005, 0.01, 0.015, 0.02, 0.03] },
  { width: 1280, height: 720, fps: 15, bpp: [0.01, 0.02, 0.03, 0.04] },
  { width: 1280, height: 720, fps: 30, moving: true, bpp: [0.005, 0.01, 0.02, 0.03, 0.06] },
  { width: 640, height: 360, fps: 30, moving: true, bpp: [0.01, 0.03] },
]
export function measure(format: 'MP4' | 'WebM') {
for (const { width, height, fps, moving = false, bpp } of ROWS) {
  test(`asked ${width}x${height} at ${fps} fps ${moving ? 'moving' : 'text'}`, async ({ page }) => {
    test.setTimeout(900_000)
    await page.goto('./')
    console.log(`ZZ browser ${page.context().browser()?.version()}`)
    await page.evaluate(() => {
      delete (window as unknown as Record<string, unknown>).showSaveFilePicker
      const Recorder = MediaRecorder
      Object.assign(window, { zzRate: 0, zzType: '' })
      window.MediaRecorder = class extends Recorder {
        constructor(stream: MediaStream, options?: MediaRecorderOptions) {
          const w = window as unknown as { zzRate: number; zzType: string }
          super(stream, w.zzRate > 0 ? { ...options, videoBitsPerSecond: w.zzRate } : options)
          w.zzType = this.mimeType
        }
      } as typeof MediaRecorder
    })
    await placeClip(page, await recordScreenLikeWebm(page, { seconds: 12, width, height, moving }), 2)
    await page.getByTestId('clip-file-input').setInputFiles([{ name: 'noise.wav', mimeType: 'audio/wav', buffer: noiseWav(24) }])
    await page.getByRole('button', { name: 'Add noise.wav to timeline', exact: true }).click()
    const total = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
    for (const asked of process.env.ZZ_QUICK ? bpp.slice(1, 3) : bpp) {
      await page.evaluate((rate) => Object.assign(window, { zzRate: rate }), Math.round(asked * width * height * fps))
      await page.getByRole('button', { name: 'Export Project…' }).click()
      const dialog = page.getByRole('dialog', { name: 'Export project' })
      if (format === 'MP4') await dialog.getByRole('radio', { name: 'MP4' }).check()
      await dialog.getByRole('combobox', { name: 'Export size limit' }).selectOption('100')
      await dialog.getByRole('spinbutton', { name: 'Export frame rate in frames per second' }).fill(String(fps))
      const file = await exportBytes(page)
      const type = await page.evaluate(() => (window as unknown as { zzType: string }).zzType)
      const pixels = width * height * fps
      const kbps = (file.length * 8) / total / 1000
      console.log(
        `ZZ ${format} ${type} ${width}x${height} ${fps} ${moving ? 'moving' : 'text'} asked ${asked} over ${(((kbps - 128) * 1000) / pixels - asked).toFixed(4)} ` +
          `askedKbps ${Math.round((asked * pixels) / 1000)} fileKbps ${Math.round(kbps)} frames ${JSON.stringify(framesIn(file))} in ${total.toFixed(1)} s`,
      )
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toBeHidden()
    }
  })
}
}
