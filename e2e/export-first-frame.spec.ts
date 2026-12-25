import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

/**
 * The first picture that an export draws of a clip it has just cued. In
 * Chromium `loadeddata` and `seeked` now and then come before the picture, and
 * the export then opened on a black frame (#1461), on a picture that is
 * trimmed away, or on the right one without its redaction (#1513). That was up
 * to 3 in 100 exports, so this makes 300 of each, three at a time, of a tenth
 * of a second each, and takes the frames as the GIF and PNG formats do.
 */
const EXPORTS = 300

for (const { what, name, from, region, expected } of [
  // Its first picture is red.
  { what: 'opens on its first picture, with nothing trimmed (#1461)', name: 'trim-colours.webm', from: 0, region: null, expected: 'red' },
  // Red until 2 s; the one from then is green, and on show to 3 s. The region
  // ended before the In point, but it covers that picture (#1506).
  {
    what: 'opens on the picture at its In point, with its redaction (#1513)',
    name: 'one-a-second.webm', from: 2.4, region: { start: 2, end: 2.2 }, expected: 'blue',
  },
]) {
  test(`an exported clip ${what}`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.goto('./')
    const base64 = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const opened = await page.evaluate(async ({ base64, from, region, total }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const entry = {
        id: 'a', clipId: 'c', name: 'clip', url, kind: 'video' as const, duration: 5, inPoint: from, outPoint: from + 0.5,
        ...(region === null ? {} : {
          redactions: [{ id: 'r', left: 0, top: 0, width: 1, height: 1, ...region, style: 'solid' as const, color: '#0000ff' }],
        }),
      }
      const tally: Record<string, number> = {}
      const one = async () => {
        let first: string | null = null
        await exportTimeline({ entries: [entry] } as unknown as Parameters<typeof exportTimeline>[0], {
          range: { start: 0, end: 0.1 },
          sink: {
            frame: (canvas) => {
              if (first !== null) return
              const [r, g, b] = canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data
              first = r + g + b < 30 ? 'black' : r > 100 ? 'red' : g > 60 ? 'green' : b > 100 ? 'blue' : `${r}, ${g}, ${b}`
            },
            finish: () => Promise.resolve(new Blob()),
          },
        })
        tally[first ?? 'none'] = (tally[first ?? 'none'] ?? 0) + 1
      }
      let left = total
      await Promise.all(Array.from({ length: 3 }, async () => {
        while (left-- > 0) await one()
      }))
      return tally
    }, { base64, from, region, total: EXPORTS })
    expect(opened).toEqual({ [expected]: EXPORTS })
  })
}
