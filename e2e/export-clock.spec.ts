import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { tonesWav } from './previewSound'

/**
 * The time of an export goes by the clock of the clip that is on (#1533).
 * Firefox moves that clock on only every 40 ms. The export stood still in
 * between, and passed the end of each clip and each Pause by up to as much. So
 * it came out longer at each, and the music got ahead of the picture until it
 * was sought back, and a part of it was heard twice.
 */
for (const { what, clips, pauses } of [
  { what: 'over seven cuts', clips: 8, pauses: 0 },
  { what: 'over eight Pauses', clips: 1, pauses: 8 },
]) {
  test(`${what}, an export’s time moves on with each frame, and no music is heard twice (#1533)`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    const video = (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64')
    const music = tonesWav([440], 0.2, 20).toString('base64')
    const { jumps, stood } = await page.evaluate(async ({ video, music, clips, pauses }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string, type: string) =>
        URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type }))
      const url = urlOf(video, 'video/webm')
      const track = { id: 'm', clipId: 'm', name: 'music', url: urlOf(music, 'audio/wav'), duration: 20, offset: 0, inPoint: 0, outPoint: 20 }
      const entries = Array.from({ length: clips }, (_, index) => {
        const from = pauses > 0 ? 0.2 : index % 2 ? 0.5 : 3
        return { id: `${index}`, clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint: from, outPoint: from + (pauses > 0 ? 3.6 : 0.7) }
      })
      const remaps = Array.from({ length: pauses }, (_, index) => ({ id: `${index}`, entryId: '0', kind: 'pause', at: 0.4 * (index + 1), hold: 0.3 }))

      // How far the music is sought while it plays, in each export: what is heard twice.
      const jumps: number[][] = []
      const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time,
        set(value: number) {
          if (this.src === track.url && !this.paused) jumps.at(-1)!.push(value - time.get!.call(this))
          time.set!.call(this, value)
        },
      })
      const EXPORTS = 3
      let told = 0
      let same = 0
      for (let count = 0; count < EXPORTS; count++) {
        jumps.push([])
        let before = -1
        await exportTimeline({ entries, audioTracks: [track], remaps } as unknown as Parameters<typeof exportTimeline>[0], {
          onProgress: (fraction) => {
            told++
            if (fraction === before) same++
            before = fraction
          },
        })
      }
      return { jumps, stood: same / told }
    }, { video, music, clips, pauses })
    // About 0.05, and 0.6 where the clock is taken as Firefox tells it.
    console.log('STOOD', stood)
    expect(stood, 'share of the frames with the time of the one before').toBeLessThan(0.25)
    // None. In 1 of 240 exports in Chromium it jumped back and forth once (#1563).
    const heardTwice = jumps.filter((each) => each.length > 0)
    expect(heardTwice.length, `seconds that the music is sought by: ${JSON.stringify(jumps)}`).toBeLessThan(2)
  })
}
