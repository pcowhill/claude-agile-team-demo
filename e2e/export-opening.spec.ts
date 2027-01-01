import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks, seeksHeld } from './holdSeeks'

/**
 * How an exported file begins (#1593). The clip that it opens on was sought
 * once the recorder ran. So the file opened on a still, silent picture for as
 * long as that took, with each clip that is trimmed at its start, and was as
 * much longer than the video. The clip is cued before the recorder starts.
 *
 * Its seek is held back for a second here. The clip is from `joins.webm`
 * (`export-every-join.spec.ts` says how it was made), with a tone throughout.
 */
const SEEK = 1

for (const { what, length, range, remaps } of [
  { what: 'a clip that is trimmed at its start', length: 1.2, range: null, remaps: [] },
  { what: 'a range that begins inside a clip', length: 0.8, range: { start: 0.3, end: 1.1 }, remaps: [] },
  // In Firefox the sound comes through an element of its own then (#611).
  {
    what: 'a clip with a speed segment',
    length: 1.1, range: null, remaps: [{ id: 's', entryId: 'e', kind: 'speed', start: 0.8, end: 1, factor: 2 }],
  },
]) {
  test(`a file that opens on ${what} begins with its sound, however long that takes to seek (#1593)`, async ({ page }) => {
    await page.goto('./')
    await holdSeeks(page, SEEK * 1000)
    const { begins, sound, recorded } = await page.evaluate(async ({ video, range, remaps }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const timeline = {
        entries: [{ id: 'e', clipId: 'c', name: 'clip', url, kind: 'video', duration: 10.5, inPoint: 2.6, outPoint: 3.8 }],
        remaps,
      } as unknown as Parameters<typeof exportTimeline>[0]
      let started = 0
      let recorded = 0
      const { start, stop } = MediaRecorder.prototype
      MediaRecorder.prototype.start = function (...slice) {
        started = performance.now()
        start.apply(this, slice)
      }
      MediaRecorder.prototype.stop = function () {
        recorded = (performance.now() - started) / 1000
        stop.call(this)
      }
      const file = await exportTimeline(timeline, { range: range ?? undefined })
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(await file.arrayBuffer())
      await context.close()
      const begins = buffer.getChannelData(0).findIndex((sample) => Math.abs(sample) > 0.05) / buffer.sampleRate
      return { begins, sound: buffer.duration, recorded }
    }, { video: (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64'), range, remaps })
    expect(await seeksHeld(page)).toBeGreaterThan(0)
    expect(begins, 'when its sound begins').toBeGreaterThanOrEqual(0)
    expect(begins, 'when its sound begins').toBeLessThan(0.1)
    expect(recorded - length, 'seconds longer than the video').toBeLessThan(0.15)
    expect(sound - length, 'seconds of sound longer than the video').toBeLessThan(0.15)
  })
}
