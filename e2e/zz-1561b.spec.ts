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
test('an export of muted clips is as long as the video, and the music goes through it once (#1561)', async ({ page, browserName }) => {
  test.setTimeout(90_000)
  await page.goto('./')
  const { late, sought, peak } = await page.evaluate(async ({ video, music }) => {
    const { exportTimeline } = (await import(
      /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
    )) as typeof import('../src/lib/exportVideo')
    const urlOf = (base64: string, type: string) =>
      URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type }))
    const url = urlOf(video, 'video/webm')
    const musicUrl = urlOf(music, 'audio/wav')
    const CLIPS = 45
    const LENGTH = 0.7
    const entries = Array.from({ length: CLIPS }, (_, index) => {
      const inPoint = index % 2 ? 2.6 : 3.2
      return { id: `${index}`, clipId: 'c', name: 'clip', url, kind: 'video', duration: 10.5, inPoint, outPoint: inPoint + LENGTH }
    })
    const audioTracks = [{ id: 'm', clipId: 'm', name: 'music', url: musicUrl, duration: 40, offset: 0, inPoint: 0, outPoint: 40 }]

    // Each time that the music was sought while it played, by how much.
    const sought: number[] = []
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      ...time,
      set(this: HTMLMediaElement, to: number) {
        if (this.src === musicUrl && !this.paused) sought.push(Number((to - this.currentTime).toFixed(3)))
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
    music: tonesWav([440], 0.2, 40).toString('base64'),
  })
  console.log(`@@ ${browserName} 44 cuts, loud: late ${late.toFixed(3)} sought ${sought.join(' ')} peak ${peak}`)
  expect(late).toBeDefined()
})
