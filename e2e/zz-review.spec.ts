import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { tonesWav } from './previewSound'

for (const kind of ['mixed', 'fades', 'fast', 'fast-transitions'] as const) {
  test(`probe ${kind}`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.goto('./')
    const result = await page.evaluate(async ({ video, music, kind }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const { totalDuration } = (await import(/* @vite-ignore */ new URL('src/lib/timeline.ts', document.baseURI).href)) as typeof import('../src/lib/timeline')
      const urlOf = (base64: string, type: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type }))
      const url = urlOf(video, 'video/webm')
      const musicUrl = urlOf(music, 'audio/wav')
      const c = document.createElement('canvas'); c.width = 320; c.height = 180; c.getContext('2d')!.fillRect(0, 0, 320, 180)
      const png = URL.createObjectURL(await new Promise<Blob>((r) => c.toBlob((b) => r(b!))))
      const IN = [0.8, 2.6, 4.6, 7.1]
      const clip = (i: number, seconds: number, extra = {}) => ({ id: `${i}`, clipId: 'c', name: 'clip', url, kind: 'video', duration: 9.7, inPoint: IN[i % 4], outPoint: IN[i % 4] + seconds, muted: true, ...extra })
      const still = (i: number) => ({ id: `${i}`, clipId: 's', name: 'still', url: png, kind: 'image', duration: 0.6, inPoint: 0, outPoint: 0.6 })
      const N = (n: number) => Array.from({ length: n }, (_, i) => i)
      const made = {
        mixed: {
          entries: N(30).map((i) => (i % 7 === 3 ? still(i) : clip(i, 0.9))),
          remaps: [
            ...N(30).filter((i) => i % 6 === 1 && i % 7 !== 3).map((i) => ({ id: `p${i}`, entryId: `${i}`, kind: 'pause', at: 0.45, hold: 0.3 })),
            ...N(30).filter((i) => i % 6 === 4 && i % 7 !== 3).map((i) => ({ id: `s${i}`, entryId: `${i}`, kind: 'speed', start: 0.3, end: 0.8, factor: 2 })),
          ],
          transitions: N(29).filter((i) => i % 5 === 2).map((i) => ({ id: `t${i}`, beforeId: `${i}`, afterId: `${i + 1}`, type: 'crossfade', duration: 0.3 })),
        },
        fades: { entries: N(20).map((i) => clip(i, 0.8, i % 2 ? {} : { muted: false, fadeOut: 0.3 })) },
        fast: { entries: N(24).map((i) => clip(i, 1)), remaps: N(24).map((i) => ({ id: `s${i}`, entryId: `${i}`, kind: 'speed', start: 0, end: 1, factor: i % 2 ? 8 : 2 })) },
        'fast-transitions': {
          entries: N(20).map((i) => clip(i, i % 2 ? 2 : 0.8)).map((e, i) => (i % 2 ? { ...e, inPoint: 7.1, outPoint: 9.5 } : e)),
          remaps: N(20).filter((i) => i % 2).map((i) => ({ id: `s${i}`, entryId: `${i}`, kind: 'speed', start: 0, end: 2.4, factor: 4 })),
          transitions: N(19).filter((i) => i % 2 === 0).map((i) => ({ id: `t${i}`, beforeId: `${i}`, afterId: `${i + 1}`, type: 'crossfade', duration: 0.25 })),
        },
      }[kind]
      const timeline = { ...made, audioTracks: [{ id: 'm', clipId: 'm', name: 'music', url: musicUrl, duration: 60, offset: 0, inPoint: 0, outPoint: 60 }] } as unknown as Parameters<typeof exportTimeline>[0]
      const sought: number[] = []
      const videoSeeksPlaying: number[] = []
      const ends: number[] = []
      const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time, set(this: HTMLMediaElement, to: number) {
        if (!this.paused && !recording.over) (this.src === musicUrl ? sought : videoSeeksPlaying).push(+(to - this.currentTime).toFixed(3))
        time.set!.call(this, to)
      } })
      const { start, stop, } = MediaRecorder.prototype
      const { pause } = HTMLMediaElement.prototype
      const recording = { over: false }
      HTMLMediaElement.prototype.pause = function () {
        if (!this.paused && this instanceof HTMLVideoElement && !recording.over) ends.push(+this.currentTime.toFixed(3))
        pause.call(this)
      }
      let started = 0, lasted = 0
      MediaRecorder.prototype.start = function (...s) { started = performance.now(); start.apply(this, s) }
      MediaRecorder.prototype.stop = function () { recording.over = true; lasted = (performance.now() - started) / 1000; stop.call(this) }
      await exportTimeline(timeline)
      return { kind, over: +(lasted - totalDuration(timeline)).toFixed(3), sought, videoSeeksPlaying, ends }
    }, {
      video: (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64'),
      music: tonesWav([440], 0.2, 60).toString('base64'),
      kind,
    })
    console.log('PROBE ' + JSON.stringify(result))
  })
}
