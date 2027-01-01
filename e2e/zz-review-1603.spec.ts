import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { readPictureTimes } from '../src/lib/filePictureTimes'
import { createPictureClock, createPictureSpans, loadPictureTimes } from '../src/lib/pictureTime'

interface Sample { now: number; time: number; seeking: boolean; paused: boolean; code: number }

for (const name of ['zz-many.webm', 'zz-many-sound.webm']) {
  test(`probe ${name}`, async ({ page, browserName }) => {
    test.setTimeout(240_000)
    const bytes = await readFile(new URL(`./fixtures/${name}`, import.meta.url))
    const [{ shown, hidden }] = (await readPictureTimes({
      size: bytes.length, read: async (offset, length) => new Uint8Array(bytes.subarray(offset, offset + length)),
    }))!
    await page.goto('/')
    const runs = await page.evaluate(async (base64) => {
      const video = document.createElement('video')
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      video.volume = 0.01
      video.style.cssText = 'position:fixed;left:0;top:0;width:320px;z-index:9999'
      document.body.append(video)
      await new Promise((done) => video.addEventListener('loadeddata', done, { once: true }))
      const canvas = document.createElement('canvas')
      canvas.width = 3
      canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      const sample = () => {
        const now = performance.now()
        const { currentTime: time, seeking, paused } = video
        for (let k = 0; k < 3; k++) context.drawImage(video, 80 + 54 * k + 14, 60, 24, 60, k, 0, 1, 1)
        const data = context.getImageData(0, 0, 3, 1).data
        let code = 0
        for (let k = 2; k >= 0; k--) code = code * 5 + Math.min(4, Math.max(0, Math.round((data[4 * k] - 16) / 52.4)))
        return { now, time, seeking, paused, code }
      }
      const seek = async (to: number) => {
        video.currentTime = to
        await new Promise((done) => video.addEventListener('seeked', done, { once: true }))
      }
      const paused = []
      for (let to = 0.02; to < 11.6; to += 0.04) {
        await seek(0)
        await seek(to)
        await new Promise((done) => setTimeout(done, 60))
        paused.push(sample())
      }
      const playing = []
      for (const [from, rate] of [[0, 1], [2.3, 1], [5.5, 2], [0, 0.5], [0, 2]]) {
        await seek(0)
        await seek(from)
        video.playbackRate = rate
        const samples: ReturnType<typeof sample>[] = []
        await video.play()
        await new Promise<void>((done) => {
          const until = performance.now() + 9000
          const step = () => {
            samples.push(sample())
            if (video.ended || performance.now() > until) done()
            else requestAnimationFrame(step)
          }
          requestAnimationFrame(step)
        })
        video.pause()
        playing.push({ rate, samples })
      }
      return [{ rate: 1, samples: paused }, ...playing]
    }, bytes.toString('base64'))

    const url = `data:video/webm;base64,${bytes.toString('base64')}`
    await loadPictureTimes([url], true)
    const realNow = performance.now.bind(performance)
    const last = (times: number[], t: number) => times.filter((x) => x <= t + 1e-6).at(-1) ?? 0
    let bad = 0
    try {
      for (const [run, { rate, samples }] of runs.entries()) {
        const clock = createPictureClock()
        const spansOf = createPictureSpans()
        let early = 0, late = 0, wrong = 0, earlyHidden = 0
        const notes: string[] = []
        for (const { now, time, seeking, paused, code } of samples as Sample[]) {
          performance.now = () => now
          // Paused samples are each of their own element: every one comes long after its seek.
          const element = { currentTime: time, seeking, paused, playbackRate: rate, currentSrc: url,
            ...(browserName === 'firefox' ? { mozCaptureStream: () => {} } : {}) } as unknown as HTMLVideoElement
          shared.at = element
          const spans = run === 0 ? createPictureSpans()(element, createPictureClock()(element)) : spansOf(proxy, clock(proxy))
          const pictures = shown.filter((t) => Math.round(t * 30) % 125 === code)
          const picture = pictures.sort((a, b) => Math.abs(a - time) - Math.abs(b - time))[0]
          if (picture === undefined) { wrong++; continue }
          const due = last(shown, time)
          if (picture > due) { early++; if (last(hidden, time) > due) earlyHidden++ }
          if (picture < due) late++
          if (!spans.some(({ from, to }) => to >= picture - 0.0006 && from <= picture + 0.0006)) {
            bad++
            notes.push(`${time.toFixed(3)}: ${picture.toFixed(3)} not in ${spans.map(({ from, to }) => `${from.toFixed(3)}-${to.toFixed(3)}`).join(',')}`)
          }
        }
        console.log(`PROBE ${browserName} ${name} ${run === 0 ? 'paused' : `playing ${rate}x`}: ${samples.length} samples, early ${early} (${earlyHidden} after a hidden one), late ${late}, unread ${wrong}, outside the spans ${notes.length} ${notes.slice(0, 12).join(' | ')}`)
      }
    } finally {
      performance.now = realNow
    }
    expect(bad).toBe(0)
  })
}

/** One element to the readers, which know elements by identity, with the state of the sample at hand. */
const shared: { at: HTMLVideoElement | null } = { at: null }
const proxy = new Proxy({} as HTMLVideoElement, {
  get: (_, key) => Reflect.get(shared.at!, key),
  has: (_, key) => Reflect.has(shared.at!, key),
})
