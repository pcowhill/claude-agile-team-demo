import { execSync } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'

// Not to be merged (#1597): how late what stands for long starts, on its own and in an export.
const files = (info: TestInfo) => {
  try { execSync('which ffmpeg') } catch { execSync('sudo apt-get update && sudo apt-get install -y --no-install-recommends ffmpeg', { timeout: 300_000 }) }
  const make = (name: string, args: string) => {
    const path = info.outputPath(name)
    execSync(`ffmpeg -hide_banner -loglevel error -y ${args} ${path}`)
    return path
  }
  const tone = '-f lavfi -i "sine=440:r=48000:d=60"'
  const paths: Record<string, string> = {
    video: make('v.webm', `-f lavfi -i "testsrc2=s=1920x1080:r=30:d=60" ${tone} -c:v libvpx -deadline realtime -cpu-used 8 -b:v 4M -g 250 -keyint_min 250 -auto-alt-ref 0 -threads 4 -pix_fmt yuv420p -c:a libopus`),
    opus: make('a.webm', `${tone} -c:a libopus`),
    mp3: make('a.mp3', `${tone} -c:a libmp3lame`),
    wav: make('a.wav', tone),
    m4a: make('a.m4a', `${tone} -c:a aac`),
  }
  const server = createServer((q, response) => {
    const path = paths[q.url!.slice(1)]
    response.setHeader('access-control-allow-origin', '*')
    response.setHeader('content-type', path.endsWith('webm') ? 'video/webm' : path.endsWith('mp3') ? 'audio/mpeg' : path.endsWith('wav') ? 'audio/wav' : 'audio/mp4')
    response.setHeader('content-length', statSync(path).size)
    createReadStream(path).pipe(response)
  }).listen(0)
  return { server, from: `http://localhost:${(server.address() as AddressInfo).port}/` }
}
const said = async (page: Page, name: string, row: string) => console.log(`@@ ${page.context().browser()!.browserType().name()} ${name}: ${row}`)

test('alone', async ({ page }, info) => {
  test.setTimeout(900_000)
  const { server, from } = files(info)
  await page.goto('./')
  for (const [tag, file] of [['video', 'video'], ['audio', 'video'], ['audio', 'opus'], ['audio', 'mp3'], ['audio', 'wav'], ['audio', 'm4a']]) {
    const row = await page.evaluate(async ({ from, tag, file }) => {
      const url = URL.createObjectURL(await (await fetch(from + file)).blob())
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
      const out: string[] = []
      for (const [stand, again] of [[2, 0], [7, 0], [5, 0.5], [7, 2], [7, 3]]) {
        const took: string[] = []
        for (const at of [7.5, 23, 40]) {
          const v = document.createElement(tag) as HTMLMediaElement
          v.muted = true; v.preload = 'auto'; v.src = url
          await new Promise((r, no) => { v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', () => no(new Error('no ' + file)), { once: true }) })
          v.currentTime = at
          await new Promise((r) => v.addEventListener('seeked', r, { once: true }))
          await wait(stand * 1000)
          let seek = 0
          if (again) {
            const t = performance.now()
            const landed = new Promise((r) => v.addEventListener('seeked', () => r((seek = performance.now() - t)), { once: true }))
            v.currentTime = v.currentTime
            await wait(again * 1000)
            await landed
          }
          const t0 = performance.now()
          await v.play()
          while (v.currentTime <= at + 0.001 && performance.now() - t0 < 5000) await wait(2)
          took.push(`${Math.round(performance.now() - t0)}${again ? `(${Math.round(seek)})` : ''}`)
          v.pause(); v.removeAttribute('src'); v.load()
        }
        out.push(`${stand}${again ? `+${again}` : ''} s: ${took.join('/')}`)
      }
      return out.join(', ')
    }, { from, tag, file }).catch((error) => String(error).slice(0, 80))
    await said(page, `ALONE <${tag}> ${file}`, row)
  }
  server.close()
})

for (const what of ['overlay', 'overlay-first', 'overlay-pause', 'overlay-twin', 'clip-pause', 'clip-pause-twin', 'track-video', 'track-opus', 'track-mp3', 'track-wav']) test(`export ${what}`, async ({ page }, info) => {
  test.setTimeout(600_000)
  const { server, from } = files(info)
  await page.goto('./')
  const row = await page.evaluate(async ({ from, what }) => {
    const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const load = async (name: string) => URL.createObjectURL(await (await fetch(from + name)).blob())
    const url = await load('video')
    const over = await load(what.startsWith('track-') ? what.slice(6) : 'video')
    const watched = what.startsWith('clip') ? url : over
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    const { play } = HTMLMediaElement.prototype
    const out: string[] = []
    for (const at of what === 'overlay-first' ? [0.5, 2, 4, 5] : [8, 12]) {
      // Of each element of the watched file: when it was last started, how long until its clock moved, and what was sought since.
      const starts = new Map<HTMLMediaElement, { began: number; from: number; moved: number; behind: number; seeks: string[] }>()
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) {
        if (starts.has(this) && !this.paused) starts.get(this)!.seeks.push((v - d.get!.call(this)).toFixed(2))
        d.set!.call(this, v)
      } })
      HTMLMediaElement.prototype.play = function () {
        if (this.src === watched && this.paused) starts.set(this, { began: performance.now(), from: d.get!.call(this), moved: 0, behind: NaN, seeks: [] })
        return play.call(this)
      }
      let done = false
      const look = () => {
        if (done) return
        for (const [element, start] of starts) {
          const ran = d.get!.call(element) - start.from
          const passed = (performance.now() - start.began) / 1000
          if (!start.moved && ran > 0.001) start.moved = passed
          if (passed < 1) start.behind = passed - ran
        }
        requestAnimationFrame(look)
      }
      look()
      const base = (seconds: number) => ({ id: 'e', clipId: 'c', name: 'c', url, kind: 'video', duration: 60, inPoint: 0, outPoint: seconds, muted: true })
      const overlay = (offset: number, remaps?: unknown[]) => ({ id: 'o', clipId: 'o', name: 'o', url: over, duration: 60, offset, inPoint: 23, outPoint: 26, x: 0.25, y: 0.25, width: 0.5, height: 0.5, ...(remaps ? { remaps } : {}) })
      const pause = { id: 'p', entryId: 'e', kind: 'pause', at: 1, hold: at }
      const t0 = performance.now()
      let recorded = 0
      const { start } = MediaRecorder.prototype
      MediaRecorder.prototype.start = function (...a) { recorded = performance.now(); return start.apply(this, a) }
      await exportTimeline(
        what === 'overlay' || what === 'overlay-first' ? { entries: [base(at + 4)], videoOverlays: [overlay(at)] }
        : what === 'overlay-pause' ? { entries: [base(at + 4)], videoOverlays: [overlay(0.5, [{ id: 'q', kind: 'pause', at: 1, hold: at }])] }
        : what === 'overlay-twin' ? { entries: [base(at + 4)], videoOverlays: [overlay(at, [{ id: 'q', kind: 'speed', start: 2, end: 2.5, factor: 2 }])] }
        : what === 'clip-pause' ? { entries: [base(3)], remaps: [pause] }
        : what === 'clip-pause-twin' ? { entries: [base(4)], remaps: [pause, { id: 's', entryId: 'e', kind: 'speed', start: 3, end: 3.5, factor: 2 }] }
        : { entries: [base(at + 4)], audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: over, duration: 60, offset: at, inPoint: 23, outPoint: 26 }] },
      )
      done = true
      const lasted = (performance.now() - recorded) / 1000
      MediaRecorder.prototype.start = start
      HTMLMediaElement.prototype.play = play
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', d)
      out.push(`${at} s (before ${((recorded - t0) / 1000).toFixed(1)}, lasted ${lasted.toFixed(2)}): ${[...starts].map(([e, s]) => `<${e.localName}> moves after ${s.moved.toFixed(3)}, behind ${s.behind.toFixed(2)}, sought [${s.seeks.join(' ')}]`).join(' & ')}`)
    }
    return out.join('; ')
  }, { from, what }).catch((error) => String(error).slice(0, 300))
  server.close()
  await said(page, `EXPORT ${what}`, row)
})
