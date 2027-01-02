import { execSync } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from '@playwright/test'
import { tonesWav } from './previewSound'

// A measurement for #1563, not to be merged: the clocks around each seek of the music.
const FILES = [
  { name: 'hd-1s', size: '1920x1080', gop: 30, rate: '4M' },
  { name: 'uhd-1s', size: '3840x2160', gop: 30, rate: '12M' },
]
for (const { name, size, gop, rate } of FILES) test(`clocks ${name}`, async ({ page, browserName }, info) => {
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
  const rows = await page.evaluate(async ({ from, wav }) => {
    // eslint-disable-next-line
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const url = URL.createObjectURL(await (await fetch(from)).blob())
    const music = URL.createObjectURL(new Blob([Uint8Array.from(atob(wav), (c) => c.charCodeAt(0))], { type: 'audio/wav' }))
    const places = [[3, 2], [23, 7], [5, 20], [40, 7], [15, 20], [48, 2], [31, 2]]
    const entries = places.map(([at, long], k) => ({ id: `e${k}`, clipId: 'c', name: 'c', url, kind: 'video', duration: 60, inPoint: at, outPoint: at + long, muted: true }))
    const state = { entries, audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: music, duration: 70, offset: 0, inPoint: 0, outPoint: 70 }] }
    const jumps: { at: number; by: number }[] = []
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    let track: HTMLMediaElement | undefined
    const videos: HTMLVideoElement[] = []
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) { if (this.src === music && !this.paused) jumps.push({ at: performance.now(), by: Math.round((v - d.get!.call(this)) * 1000) }); d.set!.call(this, v) } })
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () {
      if (this.src === music) track = this
      else if (this instanceof HTMLVideoElement && !videos.includes(this)) videos.push(this)
      return play.call(this)
    }
    let context: AudioContext | undefined
    const { createMediaElementSource } = AudioContext.prototype
    AudioContext.prototype.createMediaElementSource = function (e) { context = this; return createMediaElementSource.call(this, e) }
    const samples: { t: number; v: number; m: number; c: number; f: number }[] = []
    let over = false
    const began = performance.now()
    // Each call on a canvas that took long, and whether the music was first read after it in the same task.
    const slow: string[] = []
    for (const [proto, names] of [
      [CanvasRenderingContext2D.prototype, ['drawImage', 'getImageData', 'putImageData', 'fillRect', 'fillText', 'clearRect', 'save', 'restore']],
      [HTMLMediaElement.prototype, ['play', 'pause']],
    ] as const) for (const name of names) {
      // eslint-disable-next-line
      const own = (proto as any)[name]
      // eslint-disable-next-line
      ;(proto as any)[name] = function (...args: unknown[]) {
        const t = performance.now()
        const result = own.apply(this, args)
        if (performance.now() - t > 120) slow.push(`${((t - began) / 1000).toFixed(1)}:${name} ${Math.round(performance.now() - t)}`)
        return result
      }
    }
    const look = () => {
      const playing = videos.find((v) => !v.paused && !v.seeking)
      samples.push({ t: performance.now(), v: playing ? d.get!.call(playing) : NaN, m: track ? d.get!.call(track) : NaN, c: context?.currentTime ?? NaN, f: playing?.getVideoPlaybackQuality().totalVideoFrames ?? 0 })
      if (!over) requestAnimationFrame(look)
    }
    look()
    await exportTimeline(state)
    over = true
    const rows = [`jumps ${jumps.length}: ${jumps.map(({ at, by }) => `${((at - began) / 1000).toFixed(1)}:${by}`).join(' ')}; longest frame ${Math.round(Math.max(...samples.slice(1).map((s, i) => s.t - samples[i].t)))} ms`]
    // How often the clip's clock stood by more than 0.1 s against the page's, whether or not the music was sought.
    const stands: string[] = []
    for (let i = 0; i < samples.length; i++) {
      let j = i
      while (j + 1 < samples.length && samples[j + 1].v === samples[i].v) j++
      if (samples[j].t - samples[i].t > 100) {
        const k = samples.findIndex((s) => s.t > samples[j].t + 300)
        const next = samples[k < 0 ? samples.length - 1 : k]
        stands.push(`${((samples[i].t - began) / 1000).toFixed(1)} v=${samples[i].v.toFixed(2)} for ${Math.round(samples[j].t - samples[i].t)}, music went ${Math.round(1000 * (samples[j].m - samples[i].m))} audio ${Math.round(1000 * (samples[j].c - samples[i].c))}; 0.3 s on ${Math.round(1000 * (next.v - samples[j].v))} of ${Math.round(next.t - samples[j].t)}`)
      }
      i = j
    }
    rows.push(`slow calls ${slow.length}: ${slow.slice(0, 30).join(' ')}; long frames ${samples.slice(1).filter((s, i) => s.t - samples[i].t > 120).map((s) => `${((s.t - began) / 1000).toFixed(1)}`).slice(0, 40).join(' ')}`)
    rows.push(`stands ${stands.length}: ${stands.slice(0, 12).join(' | ')}`)
    for (const { at, by } of jumps.slice(0, 2)) {
      const near = samples.filter((s) => s.t > at - 900 && s.t < at + 700).filter((_, i) => i % 3 === 0)
      const o = near[0]
      rows.push(`by ${by}: t/video/music/audio/frames ${near.map((s) => [Math.round(s.t - at), Math.round(1000 * (s.v - o.v)), Math.round(1000 * (s.m - o.m)), Math.round(1000 * (s.c - o.c)), s.f - o.f].join('/')).join(' ')}`)
    }
    return rows
  }, { from: `http://localhost:${(server.address() as AddressInfo).port}/`, wav: tonesWav([440], 0.2, 70).toString('base64') })
  server.close()
  rows.unshift(execSync('lscpu | grep "Model name"; uptime').toString().replace(/\s+/g, ' '))
  for (const row of rows) console.log(`@@ ${browserName} ${name}: ${row}`)
})
