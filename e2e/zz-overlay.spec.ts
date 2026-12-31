import { execSync } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from '@playwright/test'

// Not to be merged (#1575): cuts between places of a real file, with music.
const FILES = [
  { name: 'hd-1s', size: '1920x1080', gop: 30, rate: '4M' },
  { name: 'hd-8s', size: '1920x1080', gop: 250, rate: '4M' },
  { name: 'uhd-1s', size: '3840x2160', gop: 30, rate: '12M' },
  { name: 'uhd-8s', size: '3840x2160', gop: 250, rate: '12M' },
]
for (const { name, size, gop, rate } of FILES) test(`overlay ${name}`, async ({ page, browserName }, info) => {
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
  const row = await page.evaluate(async ({ from }) => {
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const url = URL.createObjectURL(await (await fetch(from)).blob())
    const over = URL.createObjectURL(await (await fetch(from)).blob())
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    const out: string[] = []
    for (const at of [1, 3, 8, 12]) {
      let seeks = 0, began = 0, playing: HTMLMediaElement | null = null
      const { play } = HTMLMediaElement.prototype
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) { if (this === playing) seeks++; d.set!.call(this, v) } })
      HTMLMediaElement.prototype.play = function () { if (this.src === over && !playing) { playing = this; began = performance.now() } return play.call(this) }
      let moved = 0
      const behind: number[] = []
      let done = false
      const look = () => {
        if (done) return
        if (playing) {
          const ran = d.get!.call(playing) - 23
          if (!moved && ran > 0.001) moved = performance.now()
          behind.push((performance.now() - began) / 1000 - ran)
        }
        requestAnimationFrame(look)
      }
      look()
      await exportTimeline({
        entries: [{ id: 'e', clipId: 'c', name: 'c', url, kind: 'video', duration: 60, inPoint: 0, outPoint: at + 4, muted: true }],
        videoOverlays: [{ id: 'o', clipId: 'o', name: 'o', url: over, duration: 60, offset: at, inPoint: 23, outPoint: 26, muted: true, x: 0.25, y: 0.25, width: 0.5, height: 0.5 }],
      })
      done = true
      HTMLMediaElement.prototype.play = play
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', d)
      out.push(`at ${at} s: moves after ${Math.round(moved - began)}, sought ${seeks}, behind after 1 s ${Math.round(1000 * (behind[60] ?? NaN))}`)
    }
    return out.join('; ')
  }, { from: `http://localhost:${(server.address() as AddressInfo).port}/` })
  server.close()
  console.log(`@@ ${browserName} OVERLAY ${name}: ${row}`)
})
