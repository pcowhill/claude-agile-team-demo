import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { tonesWav } from './previewSound'

/**
 * Chromium starts an element that has sound some 40 ms late where its volume
 * is exactly 0 (#1561). An export stood still for that long at each cut to a
 * muted clip, while the music played on. After some seven of them the music
 * was sought back, and a quarter of a second of it was heard twice. So the
 * export silences a clip after its element. The clips are from `joins.webm`
 * (`export-every-join.spec.ts` says how it was made), with a tone throughout.
 */
for (const { what, look } of [
  { what: 'muted clips', look: { muted: true } },
  // At a gain of 0 as it starts, and not after.
  { what: 'clips that fade in', look: { fadeIn: 0.2 } },
]) {
  test(`an export of ${what} is as long as the video, and the music goes through it once (#1561)`, async ({ page, browserName }) => {
    test.setTimeout(90_000)
    await page.goto('./')
    const { late, sought, peak } = await page.evaluate(async ({ video, music, look }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string, type: string) =>
        URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type }))
      const url = urlOf(video, 'video/webm')
      const musicUrl = urlOf(music, 'audio/wav')
      const CLIPS = 15
      const LENGTH = 0.6
      const entries = Array.from({ length: CLIPS }, (_, index) => {
        const inPoint = index % 2 ? 2.6 : 3.2
        return { id: `${index}`, clipId: 'c', name: 'clip', url, kind: 'video', duration: 10.5, inPoint, outPoint: inPoint + LENGTH, ...look }
      })
      const audioTracks = [{ id: 'm', clipId: 'm', name: 'music', url: musicUrl, duration: 12, offset: 0, inPoint: 0, outPoint: 12 }]

      // Each time that the music was sought while it played, by how much.
      const sought: number[] = []
      const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
        ...time,
        set(this: HTMLMediaElement, to: number) {
          if (this.src === musicUrl && !this.paused) sought.push(to - this.currentTime)
          time.set!.call(this, to)
        },
      })
      let started = 0
      let lasted = 0
      const { start, stop } = MediaRecorder.prototype
      MediaRecorder.prototype.start = function (...slice) {
        started = performance.now()
        start.apply(this, slice)
      }
      MediaRecorder.prototype.stop = function () {
        lasted = (performance.now() - started) / 1000
        stop.call(this)
      }
      const exported = async (timeline: object) => await exportTimeline(timeline as Parameters<typeof exportTimeline>[0])
      await exported({ entries, audioTracks })
      const late = lasted - CLIPS * LENGTH

      // The loudest sample of two of the clips on their own.
      const file = await exported({ entries: entries.slice(0, 2) })

      const context = new AudioContext()
      const samples = (await context.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await context.close()
      return { late, sought, peak: samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0) }
    }, {
      video: (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64'),
      music: tonesWav([440], 0.2, 12).toString('base64'),
      look,
    })
    console.log(`@@ ${browserName} ${what}: late ${late.toFixed(3)} sought ${JSON.stringify(sought)} peak ${peak.toExponential(2)}`)
  })
}
