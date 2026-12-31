import { execSync } from 'node:child_process'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'

/** How long real files take to seek (#1588). Not to be merged. */
export const FILES = [
  { name: 'hd-1s', size: '1920x1080', gop: 30, seconds: 60, rate: '4M' },
  { name: 'hd-8s', size: '1920x1080', gop: 250, seconds: 60, rate: '4M' },
  { name: 'uhd-1s', size: '3840x2160', gop: 30, seconds: 30, rate: '12M' },
  { name: 'uhd-8s', size: '3840x2160', gop: 250, seconds: 30, rate: '12M' },
  { name: 'hd-one', size: '1920x1080', gop: 99999, seconds: 30, rate: '4M' },
]
const summary = (times: number[]) => {
  const sorted = [...times].sort((a, b) => a - b)
  return { n: sorted.length, median: Math.round(sorted[Math.floor(sorted.length / 2)]), p90: Math.round(sorted[Math.floor(sorted.length * 0.9)]), max: Math.round(sorted.at(-1)!) }
}
/** Key frames of the video, by the simple blocks' flag. */
const keyFrames = (path: string) =>
  Number(execSync(`ffprobe -v error -select_streams v -show_entries packet=flags -of csv=p=0 ${path} | grep -c K`).toString())

test.describe.configure({ mode: 'serial' })
test.beforeAll(() => {
  test.setTimeout(900_000)
  try { execSync('which ffmpeg') } catch { execSync('sudo apt-get update && sudo apt-get install -y --no-install-recommends ffmpeg', { timeout: 600_000 }) }
})

const seeks = async (page: import('@playwright/test').Page, url: string, count: number) =>
  await page.evaluate(async ({ url, count }) => {
    const blob = url.startsWith('blob:') ? null : await (await fetch(url)).blob()
    const video = document.createElement('video')
    video.muted = true
    video.style.width = '640px'
    video.src = blob === null ? url : URL.createObjectURL(blob)
    document.body.prepend(video)
    await new Promise((resolve) => { video.onloadeddata = resolve })
    if (!Number.isFinite(video.duration)) {
      video.currentTime = 1e6
      await new Promise((resolve) => { video.onseeked = resolve })
    }
    const length = Number.isFinite(video.duration) ? video.duration : video.currentTime
    const times: number[] = []
    let seed = 7
    for (let i = 0; i < count; i++) {
      seed = (seed * 16807) % 2147483647
      const from = performance.now()
      await new Promise((resolve) => {
        video.onseeked = resolve
        video.currentTime = (seed / 2147483647) * (length - 0.5)
      })
      times.push(performance.now() - from)
      await new Promise((resolve) => setTimeout(resolve, 30))
    }
    video.remove()
    return times
  }, { url, count })

// The app asks for the first of these that the browser supports (recording.ts,
// VIDEO_ONLY_MIME_CANDIDATES); '' is what the first measurement recorded.
const APP = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
for (const asked of ['app', 'none']) for (const [width, height] of [[1920, 1080], [3840, 2160]]) {
  test(`seeks in what the browser records itself, ${height}, ${asked}`, async ({ page, browserName }, info) => {
    test.setTimeout(900_000)
    await page.goto('./')
    const base64 = await page.evaluate(async ({ width, height, types }) => {
      const mimeType = types.find((type) => MediaRecorder.isTypeSupported(type))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.style.width = '320px'
      document.body.prepend(canvas)
      const context = canvas.getContext('2d')!
      const recorder = new MediaRecorder(canvas.captureStream(30), { ...(mimeType === undefined ? {} : { mimeType }), videoKeyFrameIntervalDuration: 1000 } as MediaRecorderOptions)
      const chunks: Blob[] = []
      recorder.ondataavailable = ({ data }) => chunks.push(data)
      const stopped = new Promise((resolve) => { recorder.onstop = resolve })
      recorder.start(1000)
      const start = performance.now()
      await new Promise<void>((resolve) => {
        const draw = () => {
          const elapsed = (performance.now() - start) / 1000
          context.fillStyle = '#fff'
          context.fillRect(0, 0, width, height)
          context.fillStyle = '#222'
          context.font = `${height / 36}px monospace`
          for (let row = 0; row < 30; row++) context.fillText(`${Math.floor(elapsed * 2) + row}  const export size limit bitrate recorder frame chapter range`, 20, (row + 1) * height / 30)
          context.fillStyle = '#d03030'
          context.fillRect((Math.sin(elapsed) * 0.4 + 0.5) * width, (Math.cos(elapsed) * 0.4 + 0.5) * height, 20, 28)
          if (elapsed > 30) resolve()
          else requestAnimationFrame(draw)
        }
        draw()
      })
      recorder.stop()
      await stopped
      canvas.remove()
      const blob = new Blob(chunks, { type: recorder.mimeType })
      Object.assign(window, { url: URL.createObjectURL(blob), type: recorder.mimeType })
      const reader = new FileReader()
      return await new Promise<string>((resolve) => { reader.onload = () => resolve(String(reader.result).split(',').at(-1)!); reader.readAsDataURL(blob) })
    }, { width, height, types: asked === 'app' ? APP : [] })
    const path = info.outputPath('own.webm')
    const { writeFileSync } = await import('node:fs')
    writeFileSync(path, Buffer.from(base64, 'base64'))
    const packets = execSync(`ffprobe -v error -select_streams v -show_entries packet=pts_time,flags -of csv=p=0 ${path}`).toString().trim().split('\n')
    const [url, type] = await page.evaluate(() => { const w = window as unknown as { url: string; type: string }; return [w.url, w.type] })
    const times = await seeks(page, url, 40)
    expect(readFileSync(path).length).toBeGreaterThan(0)
    console.log(`SEEKS ${JSON.stringify({ browser: browserName, name: `own-${height}-${asked}`, type, pictures: packets.length, keys: packets.filter((line) => line.includes('K')).map((line) => Number(line.split(',')[0]).toFixed(1)).join(' '), ...summary(times) })}`)
  })
}
