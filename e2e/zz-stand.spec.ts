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
for (const { name, size, gop, rate } of FILES) test(`stand ${name}`, async ({ page, browserName }, info) => {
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
    const url = URL.createObjectURL(await (await fetch(from)).blob())
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const out: string[] = []
    for (const stand of [1, 3, 4, 4.5, 5.5, 7, 10]) {
      const took: number[] = []
      for (const at of [7.5, 23, 40]) {
        const v = document.createElement('video')
        v.muted = true; v.preload = 'auto'; v.src = url
        await new Promise((r) => v.addEventListener('loadeddata', r, { once: true }))
        v.currentTime = at
        await new Promise((r) => v.addEventListener('seeked', r, { once: true }))
        await wait(stand * 1000)
        const t0 = performance.now()
        await v.play()
        while (v.currentTime <= at + 0.001 && performance.now() - t0 < 5000) await wait(2)
        took.push(Math.round(performance.now() - t0))
        v.pause(); v.removeAttribute('src'); v.load()
      }
      out.push(`${stand} s: ${took.join('/')}`)
    }
    return out.join(', ')
  }, { from: `http://localhost:${(server.address() as AddressInfo).port}/` })
  server.close()
  console.log(`@@ ${browserName} STAND ${name}: ${row}`)
})
