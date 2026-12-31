import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * Records a screen-like WebM in the browser: a page of dark text on white,
 * scrolling a line at a time, with a line being typed and a cursor that
 * moves. That is the content the limit is for (a screen recording). A flat
 * colour would compress to almost nothing whatever the bitrate, and prove
 * nothing.
 */
async function recordScreenLikeWebm(
  page: Page,
  { seconds, width, height, camera }: { seconds: number; width: number; height: number; camera: boolean },
): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ seconds, width, height, camera }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm', videoBitsPerSecond: 6_000_000 })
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
      const noise = document.createElement('canvas')
      noise.width = 320
      noise.height = 180
      const noisy = noise.getContext('2d')!
      const grain = Array.from({ length: 8 }, () => {
        const data = noisy.createImageData(320, 180)
        for (let at = 0; at < data.data.length; at += 4) {
          const level = Math.random() * 255
          data.data.set([level, level, level, 26], at)
        }
        return data
      })
      let count = 0
      const film = (elapsed: number) => {
        const pan = elapsed * 60
        for (let i = 0; i < 9; i++) {
          const shade = ctx.createLinearGradient(0, 0, width, height)
          shade.addColorStop(0, `hsl(${(i * 40 + pan) % 360} 60% 40%)`)
          shade.addColorStop(1, `hsl(${(i * 70 + 90) % 360} 50% 65%)`)
          ctx.fillStyle = shade
          ctx.fillRect(((i * 190 + pan * (1 + i / 4)) % (width + 200)) - 200, (i % 3) * height / 3, 200, height / 3)
        }
        noisy.putImageData(grain[count++ % 8], 0, 0)
        ctx.drawImage(noise, 0, 0, width, height)
      }
      recorder.start()
      const start = performance.now()
      await new Promise<void>((resolve) => {
        const draw = () => {
          const elapsed = (performance.now() - start) / 1000
          if (camera) {
            film(elapsed)
            if (elapsed > seconds) resolve()
            else requestAnimationFrame(draw)
            return
          }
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
    { seconds, width, height, camera },
  )
  return Buffer.from(base64, 'base64')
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
async function openExport(page: Page, megabytes: number | null, fps?: string) {
  await page.getByRole('button', { name: 'Export Project…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export project' })
  if (fps !== undefined) await dialog.getByRole('spinbutton', { name: /frame rate/i }).fill(fps)
  if (megabytes !== null) {
    await dialog.getByRole('combobox', { name: 'Export size limit' }).selectOption('custom')
    await dialog.getByRole('spinbutton', { name: 'Custom size limit in MB' }).fill(String(megabytes))
    await expect(dialog.getByTestId('export-limit-estimate')).toBeVisible()
  }
  return dialog
}

/** Presses Export and returns the downloaded file's bytes. */
async function exportBytes(page: Page): Promise<Buffer> {
  const download = page.waitForEvent('download', { timeout: 180_000 })
  await page
    .getByRole('dialog', { name: 'Export project' })
    .getByRole('button', { name: 'Export', exact: true })
    .click()
  return readFile(await (await download).path())
}


/** Noise that comes and goes, as loud as speech over music: Opus has to spend its rate on it. */
function noiseWav(seconds: number): Buffer {
  const rate = 48000
  const count = seconds * rate
  const buffer = Buffer.alloc(44 + count * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + count * 2, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(rate, 24)
  buffer.writeUInt32LE(rate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(count * 2, 40)
  for (let i = 0; i < count; i++) {
    const level = 0.3 + 0.2 * Math.sin((2 * Math.PI * 3 * i) / rate)
    const tone = Math.sin((2 * Math.PI * 440 * i) / rate) * 0.3 + Math.sin((2 * Math.PI * 1210 * i) / rate) * 0.2
    buffer.writeInt16LE(Math.round((level * (Math.random() * 2 - 1) + tone) * 0x5000), 44 + i * 2)
  }
  return buffer
}

/** The bytes of each track's blocks in a WebM, and its last block's time. */
function blocks(file: Buffer) {
  const bytes: Record<number, number> = {}
  let cluster = 0
  let last = 0
  let firstPicture = 0
  const read = (at: number, end: number) => {
    while (at < end) {
      if (file[at] === 0) {
        console.log(`MEASURE unread from ${at} of ${end}`)
        return
      }
      const idLength = Math.clz32(file[at]) - 23
      const id = file.readUIntBE(at, idLength)
      at += idLength
      const sizeLength = Math.clz32(file[at]) - 23
      let size = file[at] & (0xff >> sizeLength)
      let unknown = size === 0xff >> sizeLength
      for (let i = 1; i < sizeLength; i++) {
        size = size * 256 + file[at + i]
        unknown &&= file[at + i] === 0xff
      }
      at += sizeLength
      if (id === 0x18538067 || id === 0x1f43b675 || id === 0xa0) {
        if (unknown) continue
        read(at, Math.min(end, at + size))
      } else if (id === 0xe7) cluster = file.readUIntBE(at, size)
      else if (id === 0xa3 || id === 0xa1) {
        const track = file[at] & 0x7f
        bytes[track] = (bytes[track] ?? 0) + size - 4
        if (firstPicture === 0 && size > 2000) firstPicture = size
        last = Math.max(last, cluster + file.readInt16BE(at + 1))
      }
      at += size
    }
  }
  read(0, file.length)
  return { bytes, last: last / 1000, firstPicture }
}

/** The limits are given as what the picture is asked for, in kbit/s; the sound has 128 on top. */
const CASES: { what: string; height: number; seconds: number; times: number; sound: boolean; rates: number[]; fps?: string }[] = [
  { what: 'screen', height: 720, seconds: 4, times: 1, sound: true, rates: [300, 800, 1500] },
  { what: 'screen', height: 720, seconds: 12, times: 1, sound: true, rates: [150, 300, 450, 600, 800] },
  { what: 'screen', height: 1080, seconds: 12, times: 1, sound: true, rates: [340, 675, 1350, 1800] },
  { what: 'screen', height: 360, seconds: 12, times: 1, sound: true, rates: [75, 150] },
  { what: 'camera', height: 720, seconds: 12, times: 1, sound: true, rates: [300, 800, 1500, 4000] },
  { what: 'screen', height: 720, seconds: 12, times: 1, sound: true, rates: [300], fps: '15' },
  { what: 'screen', height: 720, seconds: 12, times: 1, sound: true, rates: [600], fps: '60' },
  { what: 'screen', height: 720, seconds: 15, times: 6, sound: true, rates: [300] },
  { what: 'camera', height: 720, seconds: 15, times: 8, sound: true, rates: [2500] },
]
for (const { what, height, seconds, times, sound, rates, fps } of CASES) {
  test(`${what}, ${height}, ${seconds * times} s${sound ? ', with sound' : ''}${fps ?? ''}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'firefox')
    test.setTimeout(600_000)
    await page.goto('./')
    await placeClip(page, await recordScreenLikeWebm(page, { seconds, width: height * 16 / 9, height, camera: what === 'camera' }), times)
    if (sound) {
      await page.getByTestId('clip-file-input').setInputFiles([{ name: 'noise.wav', mimeType: 'audio/wav', buffer: noiseWav(seconds * times) }])
      await page.getByRole('button', { name: 'Add noise.wav to timeline', exact: true }).click()
    }
    await page.waitForTimeout(500)
    const length = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
    for (const rate of rates) {
      const limitBytes = Math.ceil(((rate + 128) * 1000 * length) / 8 / 0.9)
      const dialog = await openExport(page, limitBytes / 1_000_000, fps)
      const file = await exportBytes(page)
      const { bytes, last, firstPicture } = blocks(file)
      const [video, audio] = Object.values(bytes).sort((a, b) => b - a)
      console.log(`MEASURE ${JSON.stringify({
        browser: browserName, what: `${what} ${height}${fps ?? ''}`, nominal: seconds * times, length: Number(length.toFixed(2)), sound, rate, ofLimit: Number(((file.length / limitBytes) * 100).toFixed(1)),
        video: Math.round((video * 8) / length / 1000), audio: Math.round((audio * 8) / length / 1000), rest: file.length - video - audio, last, firstPicture, tracks: bytes,
      })}`)
      await dialog.getByRole('button', { name: /^(Cancel|Close|Done)$/ }).first().click()
      await expect(dialog).toBeHidden()
    }
  })
}
