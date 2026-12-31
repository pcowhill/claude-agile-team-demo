import { execSync } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from '@playwright/test'
import { tonesWav } from './previewSound'

// Not to be merged (#1575): cuts between places of a real file, with music.
const FILES = [
  { name: 'hd-1s', size: '1920x1080', gop: 30, rate: '4M' },
  { name: 'hd-8s', size: '1920x1080', gop: 250, rate: '4M' },
  { name: 'uhd-1s', size: '3840x2160', gop: 30, rate: '12M' },
  { name: 'uhd-8s', size: '3840x2160', gop: 250, rate: '12M' },
]
for (const { name, size, gop, rate } of FILES) test(`real-long ${name}`, async ({ page, browserName }, info) => {
  test.setTimeout(700_000)
  try { execSync('which ffmpeg') } catch { execSync('sudo apt-get update && sudo apt-get install -y --no-install-recommends ffmpeg', { timeout: 300_000 }) }
  const path = info.outputPath(`${name}.webm`)
  execSync(`ffmpeg -hide_banner -loglevel error -y -f lavfi -i "testsrc2=s=${size}:r=30:d=60" -c:v libvpx -deadline realtime -cpu-used 8 -b:v ${rate} -g ${gop} -keyint_min ${gop} -auto-alt-ref 0 -threads 4 -pix_fmt yuv420p ${path}`)
  const server = createServer((_q, response) => {
    response.setHeader('access-control-allow-origin', '*')
    response.setHeader('content-type', 'video/webm')
    response.setHeader('content-length', statSync(path).size)
    createReadStream(path).pipe(response)
  }).listen(0)
  await page.goto('./')
  const row = await page.evaluate(async ({ from, wav }) => {
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const url = URL.createObjectURL(await (await fetch(from)).blob())
    const music = URL.createObjectURL(new Blob([Uint8Array.from(atob(wav), (c) => c.charCodeAt(0))], { type: 'audio/wav' }))
    const places = [[3, 2], [23, 7], [5, 20], [40, 7], [15, 20], [48, 2], [31, 2]]
    const entries = places.map(([at, long], k) => ({ id: `e${k}`, clipId: 'c', name: 'c', url, kind: 'video', duration: 60, inPoint: at, outPoint: at + long, muted: true }))
    const total = places.reduce((sum, [, long]) => sum + long, 0)
    const state = { entries, audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: music, duration: 70, offset: 0, inPoint: 0, outPoint: 70 }] }
    const jumps: number[] = []
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) { if (this.src === music && !this.paused) jumps.push(Math.round((v - d.get!.call(this)) * 1000)); d.set!.call(this, v) } })
    let began = 0, lasted = 0
    const times: number[] = []
    const { start, stop } = MediaRecorder.prototype
    MediaRecorder.prototype.start = function (...a: any) { began = performance.now(); return start.apply(this, a) }
    MediaRecorder.prototype.stop = function () { lasted = performance.now() - began; return stop.call(this) }
    // Each new picture, as the canvas shows it.
    let last = ''
    let over = false
    const { captureStream } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.captureStream = function (r: any) {
      const copy = document.createElement('canvas'); copy.width = 64; copy.height = 36
      const c = copy.getContext('2d', { willReadFrequently: true })!
      const look = () => {
        if (over) return
        c.drawImage(this, 0, 0, 64, 36)
        const { data } = c.getImageData(0, 0, 64, 36)
        let h = 0; for (let i = 0; i < data.length; i += 4) h = (h * 31 + data[i] + 7 * data[i + 1] + 13 * data[i + 2]) | 0
        if (`${h}` !== last) { last = `${h}`; times.push(performance.now()) }
        requestAnimationFrame(look)
      }
      look()
      return captureStream.call(this, r)
    }
    await exportTimeline(state)
    over = true
    const gaps = times.slice(2).map((t, i) => ({ at: (times[i + 1] - began) / 1000, long: Math.round(t - times[i + 1]) }))
    // The longest standstill near each cut, by the number of seconds that the clip after it was cued for.
    let at = 0
    const cuts = places.slice(0, -1).map(([, long]) => {
      at += long
      return `after ${long} s: ${Math.max(...gaps.filter((g) => g.at > at - 0.8 && g.at < at + 3).map((g) => g.long))}`
    })
    return `late ${Math.round(lasted - 1000 * total)} pictures ${times.length} of ${30 * total}; at cuts ${cuts.join(', ')}; music sought ${jumps.join(',') || 'never'}`
  }, { from: `http://localhost:${(server.address() as AddressInfo).port}/`, wav: tonesWav([440], 0.2, 70).toString('base64') })
  server.close()
  console.log(`@@ ${browserName} ${name}: ${row}`)
})
