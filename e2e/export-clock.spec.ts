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
 */
for (const { what, clips, pauses } of [
  { what: 'over seven cuts', clips: 8, pauses: 0 },
  { what: 'over eight Pauses', clips: 1, pauses: 8 },
]) {
  test(`${what}, an export’s time moves on with each frame (#1533)`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    const video = (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64')
    const stood = await page.evaluate(async ({ video, clips, pauses }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const entries = Array.from({ length: clips }, (_, index) => {
        const from = pauses > 0 ? 0.2 : index % 2 ? 0.5 : 3
        return { id: `${index}`, clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint: from, outPoint: from + (pauses > 0 ? 3.6 : 0.7) }
      })
      const remaps = Array.from({ length: pauses }, (_, index) => ({ id: `${index}`, entryId: '0', kind: 'pause', at: 0.4 * (index + 1), hold: 0.3 }))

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
      return same / told
    }, { video, clips, pauses })
    // 0.02 at most, and 0.36 to 0.59 where the clock is taken as Firefox tells it.
    expect(stood, 'share of the frames with the time of the one before').toBeLessThan(0.25)
  })
}
