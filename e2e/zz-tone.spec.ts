import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { tonesWav } from './previewSound'

/**
 * The video stands for a moment at each cut, Pause and transition of an
 * export, and the music beside the clips plays on. Each time that it was a
 * quarter of a second ahead it was sought back, so that much of it was heard
 * twice (#1562). The video makes up for it instead, at the next one. All the
 * clips here are muted: what is heard is the music alone, a steady tone.
 */
const KINDS = [
  { kind: '20 cuts', length: 14.7 },
  { kind: '20 Pauses', length: 10.4 },
  { kind: '10 transitions', length: 11.4 },
] as const

for (const { kind, length } of KINDS) {
  test(`the music goes through an export with ${kind} once, in step with the picture (#1562)`, async ({ page }) => {
    test.setTimeout(120_000)
    page.on('console', (m) => m.text().startsWith('TONE') && console.log('@@ ' + m.text()))
    await page.goto('./')
    const { total, lasted, sought, quietest, median } = await page.evaluate(async ({ video, music, kind }) => {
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

      // How loud the tone is in each 10 ms, but for the file's first and last moments.
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(await file.arrayBuffer())
      await context.close()
      const samples = buffer.getChannelData(0)
      const size = Math.round(buffer.sampleRate / 100)
      const loudness: number[] = []
      for (let at = 20 * size; at + 20 * size < samples.length; at += size) {
        loudness.push(Math.sqrt(samples.subarray(at, at + size).reduce((sum, sample) => sum + sample * sample, 0) / size))
      }
      const w = 2 * Math.cos((2 * Math.PI * 440) / buffer.sampleRate)
      let odd = 0
      for (let j = 20 * size; j + 20 * size < samples.length; j++) odd = Math.max(odd, Math.abs(samples[j] - w * samples[j - 1] + samples[j - 2]))
      const pitch: number[] = []
      for (let at = 20 * size; at + 25 * size < samples.length; at += 5 * size) { const up: number[] = []; for (let j = at + 1; j < at + 5 * size; j++) if (samples[j - 1] < 0 && samples[j] >= 0) up.push(j - samples[j] / (samples[j] - samples[j - 1])); pitch.push(((up.length - 1) * buffer.sampleRate) / (up[up.length - 1] - up[0])) }
      console.log('TONE', kind, 'sought', sought.length, 'quietest', (Math.min(...loudness) / [...loudness].sort((a, b) => a - b)[loudness.length >> 1]).toFixed(3), 'click', (odd / 0.2).toFixed(3), 'pitch', Math.min(...pitch).toFixed(2), Math.max(...pitch).toFixed(2))
      loudness.sort((a, b) => a - b)
      return { total: totalDuration(timeline), lasted, sought, quietest: loudness[0], median: loudness[loudness.length >> 1] }
    }, {
      video: (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64'),
      music: tonesWav([440], 0.2, 20).toString('base64'),
      kind,
    })
    expect(total).toBeCloseTo(length, 5)
    expect(sought, 'the times that the music was sought, and by how many seconds').toEqual([])
    // As far as the music is ahead at the end, and the time that the recorder takes.
    expect(lasted - total, 'seconds longer than the video').toBeLessThan(0.2)
    expect(lasted - total, 'seconds longer than the video').toBeGreaterThan(-0.1)
    expect(quietest / median, 'the quietest moment of the tone').toBeGreaterThan(0.7)
  })
}
