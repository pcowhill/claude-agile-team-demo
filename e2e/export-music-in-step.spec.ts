import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks, seeksHeld } from './holdSeeks'
import { tonesWav } from './previewSound'

/**
 * The video stands for a moment at each cut, Pause and transition of an
 * export, and the music beside the clips plays on. Each time that it was a
 * quarter of a second ahead it was sought back, so that much of it was heard
 * twice (#1562). The video makes up for it instead, at the next one. All the
 * clips here are muted: what is heard is the music alone, a steady tone.
 *
 * A clip after a cut is cued while the one before it plays, so that a slow
 * seek is no gap (#1575). `seek` is how long each seek is held back, in
 * milliseconds. `holdSeeks` says which files take that long.
 */
const KINDS = [
  { kind: '20 cuts', length: 14.7, seek: 0 },
  { kind: '20 cuts', length: 14.7, seek: 100 },
  { kind: '20 cuts', length: 14.7, seek: 200 },
  { kind: '20 Pauses', length: 10.4, seek: 0 },
  { kind: '10 transitions', length: 11.4, seek: 0 },
  // The page stands for 0.4 s as it draws, three times, as it did every 5 s on
  // one of CI's machines with a 1920×1080 file (#1563).
  { kind: 'a clip that is slow to draw', length: 4.4, seek: 0 },
  // The same once in each transition, where the clip that comes in is drawn
  // first: on a later tick of the first one, and as it arrives in the others.
  { kind: 'transitions to clips that are slow to draw', length: 4.9, seek: 0 },
] as const

for (const { kind, length, seek } of KINDS) {
  test(`the music goes through an export with ${kind}${seek ? ` to clips that take ${seek / 1000} s to seek` : ''} once, in step with the picture (#1562)`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    if (seek > 0) await holdSeeks(page, seek)
    const { total, lasted, sought, held, quietest, median } = await page.evaluate(async ({ video, music, kind }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const { totalDuration } = (await import(
        /* @vite-ignore */ new URL('src/lib/timeline.ts', document.baseURI).href
      )) as typeof import('../src/lib/timeline')
      const urlOf = (base64: string, type: string) =>
        URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type }))
      const url = urlOf(video, 'video/webm')
      const musicUrl = urlOf(music, 'audio/wav')
      const clip = (index: number, inPoint: number, seconds: number) => ({
        id: `${index}`, clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint, outPoint: inPoint + seconds, muted: true,
      })
      const clips = (count: number, seconds: number) =>
        Array.from({ length: count }, (_, index) => clip(index, index % 2 ? 0.5 : 3, seconds))
      const made = {
        '20 cuts': { entries: clips(21, 0.7) },
        '20 Pauses': {
          entries: [clip(0, 0.2, 4.4)],
          remaps: Array.from({ length: 20 }, (_, index) => ({ id: `p${index}`, entryId: '0', kind: 'pause', at: 0.2 * (index + 1), hold: 0.3 })),
        },
        'a clip that is slow to draw': { entries: [clip(0, 0.2, 4.4)] },
        'transitions to clips that are slow to draw': {
          entries: clips(4, 1.9),
          transitions: Array.from({ length: 3 }, (_, index) => ({ id: `t${index}`, beforeId: `${index}`, afterId: `${index + 1}`, type: 'crossfade', duration: 0.9 })),
        },
        '10 transitions': {
          entries: clips(11, 1.4),
          transitions: Array.from({ length: 10 }, (_, index) => ({ id: `t${index}`, beforeId: `${index}`, afterId: `${index + 1}`, type: 'crossfade', duration: 0.4 })),
        },
      }[kind]
      const timeline = {
        ...made,
        audioTracks: [{ id: 'm', clipId: 'm', name: 'music', url: musicUrl, duration: 20, offset: 0, inPoint: 0, outPoint: 20 }],
      } as unknown as Parameters<typeof exportTimeline>[0]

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
      const held: number[] = []
      if (kind.endsWith('slow to draw')) {
        const { drawImage } = CanvasRenderingContext2D.prototype
        // The clip that is drawn first in a tick, and in how many ticks it has
        // been. No transition leads to the first one of all.
        let first: unknown = null
        let ticks = Infinity
        let isNewTick = true
        const isDue = (now: number) =>
          kind === 'a clip that is slow to draw' ? now > Math.max(started, ...held) + 700
            : ticks === (held.length === 0 ? 5 : 1)
        CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...drawn: unknown[]) {
          const from = performance.now()
          if (drawn[0] instanceof HTMLVideoElement && started > 0 && isNewTick) {
            isNewTick = false
            queueMicrotask(() => (isNewTick = true))
            if (first !== null && drawn[0] !== first) ticks = 0
            first = drawn[0]
            ticks++
            if (held.length < 3 && isDue(from)) {
              while (performance.now() < from + 400);
              held.push(performance.now())
            }
          }
          ;(drawImage as (...drawn: unknown[]) => void).apply(this, drawn)
        } as typeof drawImage
      }
      const { start, stop } = MediaRecorder.prototype
      MediaRecorder.prototype.start = function (...slice) {
        started = performance.now()
        start.apply(this, slice)
      }
      MediaRecorder.prototype.stop = function () {
        lasted = (performance.now() - started) / 1000
        stop.call(this)
      }
      const file = await exportTimeline(timeline)

      // How loud the tone is in each 10 ms, but for the file's first and last
      // moments.
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(await file.arrayBuffer())
      await context.close()
      const samples = buffer.getChannelData(0)
      const size = Math.round(buffer.sampleRate / 100)
      const loudness: number[] = []
      for (let at = 20 * size; at + 20 * size < samples.length; at += size) {
        loudness.push(Math.sqrt(samples.subarray(at, at + size).reduce((sum, sample) => sum + sample * sample, 0) / size))
      }
      loudness.sort((a, b) => a - b)
      return { total: totalDuration(timeline), lasted, sought, held: held.length, quietest: loudness[0], median: loudness[loudness.length >> 1] }
    }, {
      video: (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64'),
      music: tonesWav([440], 0.2, 20).toString('base64'),
      kind,
    })
    expect(total).toBeCloseTo(length, 5)
    if (seek > 0) expect(await seeksHeld(page), 'the clips that were sought').toBeGreaterThanOrEqual(20)
    if (kind.endsWith('slow to draw')) expect(held, 'the times that the page stood').toBe(3)
    expect(sought, 'the times that the music was sought, and by how many seconds').toEqual([])
    // As far as the music is ahead at the end, and the time that the recorder
    // takes.
    expect(lasted - total, 'seconds longer than the video').toBeLessThan(0.2)
    expect(lasted - total, 'seconds longer than the video').toBeGreaterThan(-0.1)
    expect(quietest / median, 'the quietest moment of the tone').toBeGreaterThan(0.7)
  })
}

/**
 * In Firefox an element that has stood for some 4.5 s takes as long to start
 * as to seek (`CUE_AHEAD`). Where a clip was cued as the one before it began,
 * 7 s and more before the cut, the cut was a longer gap than without any cue.
 */
test('the clip after a cut is cued shortly before it, however long the one before it is (#1575)', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const stood = await page.evaluate(async (video) => {
    const { exportTimeline } = (await import(
      /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
    )) as typeof import('../src/lib/exportVideo')
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
    const clip = (id: string, inPoint: number, outPoint: number) => ({
      id, clipId: 'c', name: 'clip', url, kind: 'video', duration: 10.5, inPoint, outPoint,
    })
    // How long each clip has stood where it was cued to when it is played, in seconds.
    const stood: number[] = []
    const cued = new WeakMap<HTMLMediaElement, number>()
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLVideoElement && this.paused) stood.push((performance.now() - (cued.get(this) ?? NaN)) / 1000)
      return play.call(this)
    }
    await exportTimeline(
      { entries: [clip('a', 0.5, 7.5), clip('b', 2, 9), clip('c', 6, 7)] } as unknown as Parameters<typeof exportTimeline>[0],
      {
        createVideo: () => {
          const element = document.createElement('video')
          element.addEventListener('seeked', () => cued.set(element, performance.now()))
          return element
        },
      },
    )
    return stood
  }, (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64'))
  expect(stood, 'the clips played').toHaveLength(3)
  for (const seconds of stood.slice(1)) {
    expect(seconds, 'seconds that a clip has stood before its cut').toBeGreaterThan(1)
    expect(seconds, 'seconds that a clip has stood before its cut').toBeLessThan(4)
  }
})
