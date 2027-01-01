import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

/**
 * The time of an export goes by the clock of the clip that is on (#1533).
 * Firefox moves that clock on only every 40 ms. The export stood still in
 * between, and passed the end of each clip and each Pause by up to as much. So
 * it came out longer at each, and the music, which plays on, got ahead of the
 * picture. By how much depends on the machine too (#1562), so this asks only
 * for the time that each frame is given.
 *
 * At another speed the clock moves on by as much of the clip, so more seldom
 * in a slow part. And where a fast part ended, the time once went back into
 * it, and the clip was set to play fast again (#1564).
 */
for (const { what, clips = 1, pauses = 0, speed = 1 } of [
  { what: 'over seven cuts', clips: 8 },
  { what: 'over eight Pauses', pauses: 8 },
  { what: 'through four parts at 0.25×', speed: 0.25 },
  { what: 'through four parts at 10×', speed: 10 },
]) {
  test(`${what}, an export’s time moves on with each frame (#1533)`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    const video = (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64')
    const { stood, speeds } = await page.evaluate(async ({ video, clips, pauses, speed }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const entries = Array.from({ length: clips }, (_, index) => {
        const from = clips === 1 ? 0.2 : index % 2 ? 0.5 : 3
        return { id: `${index}`, clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint: from, outPoint: from + (clips === 1 ? 4 : 0.7) }
      })
      const remaps = [
        ...Array.from({ length: pauses }, (_, index) => ({ id: `${index}`, entryId: '0', kind: 'pause', at: 0.4 * (index + 1), hold: 0.3 })),
        ...(speed === 1 ? [] : [0.3, 1.2, 2.1, 3]).map((start) => ({ id: `${start}`, entryId: '0', kind: 'speed', start, end: start + (speed < 1 ? 0.3 : 0.6), factor: speed })),
      ]
      // Each change of a playing clip's speed. Where it goes up, Firefox's
      // stands at 0 for a moment and goes on at the same one (`changeRate`).
      const speeds: number[] = []
      let beforeStanding = 1
      const rate = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!
      Object.defineProperty(HTMLVideoElement.prototype, 'playbackRate', {
        ...rate,
        set(this: HTMLVideoElement, to: number) {
          const now = this.playbackRate || beforeStanding
          if (to === 0) beforeStanding = now
          else if (!this.paused && to !== now) speeds.push(to)
          rate.set!.call(this, to)
        },
      })

      const EXPORTS = 3
      let told = 0
      let same = 0
      for (let count = 0; count < EXPORTS; count++) {
        let before = -1
        await exportTimeline({ entries, remaps } as unknown as Parameters<typeof exportTimeline>[0], {
          onProgress: (fraction) => {
            told++
            if (fraction === before) same++
            before = fraction
          },
        })
      }
      return { stood: same / told, speeds }
    }, { video, clips, pauses, speed })
    // 0.02 at most, and 0.36 or more where the clock is taken as Firefox tells it.
    expect(stood, 'share of the frames with the time of the one before').toBeLessThan(0.25)
    // Each of the four parts is begun and left once, in each of the three exports.
    expect(speeds).toEqual(speed === 1 ? [] : Array.from({ length: 3 * 4 }, () => [speed, 1]).flat())
  })
}
