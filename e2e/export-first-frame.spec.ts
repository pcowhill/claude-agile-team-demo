import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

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

interface Clip {
  name: string
  from: number
  to: number
}

/**
 * Exports `clips` one after the other, `times` over, three at a time. Returns
 * how often the last clip opened on each colour, and how long the cut to it
 * took, in the middle (ms).
 */
async function cuts(page: Page, clips: Clip[], times: number) {
  const names = [...new Set(clips.map(({ name }) => name))]
  const files = await Promise.all(
    names.map(async (name) => [name, (await readFile(join('e2e', 'fixtures', name))).toString('base64')] as const))
  return await page.evaluate(async ({ clips, files, times }) => {
    const { exportTimeline } = (await import(
      /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
    )) as typeof import('../src/lib/exportVideo')
    const urls = new Map(files.map(([name, base64]) => [name, URL.createObjectURL(
      new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))]))
    // The last clip has a white mark in the corner, which tells its frames from
    // the last one of the clip before.
    const mark = { id: 'r', left: 0, top: 0, width: 0.2, height: 0.2, start: 0, end: 5, style: 'solid', color: '#ffffff' }
    const entries = clips.map(({ name, from, to }, index) => ({
      id: `${index}`, clipId: name, name, url: urls.get(name)!, kind: 'video', duration: 5, inPoint: from, outPoint: to,
      ...(index === clips.length - 1 ? { redactions: [mark] } : {}),
    }))
    const tally: Record<string, number> = {}
    const gaps: number[] = []
    const one = async () => {
      let opened: string | null = null
      let last = performance.now()
      await exportTimeline({ entries } as unknown as Parameters<typeof exportTimeline>[0], {
        sink: {
          frame: (canvas) => {
            const context = canvas.getContext('2d')!
            const now = performance.now()
            if (opened === null && context.getImageData(canvas.width * 0.1, canvas.height * 0.1, 1, 1).data[1] > 200) {
              const [r, g, b] = context.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data
              opened = r + g + b < 30 ? 'black' : r > 100 ? 'red' : g > 60 ? 'green' : 'blue'
              gaps.push(now - last)
            }
            last = now
          },
          finish: () => Promise.resolve(new Blob()),
        },
      })
      tally[opened ?? 'none'] = (tally[opened ?? 'none'] ?? 0) + 1
    }
    let left = times
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (left-- > 0) await one()
    }))
    return { tally, gap: gaps.sort((a, b) => a - b)[gaps.length >> 1] }
  }, { clips, files, times })
}

test('a cut within one recording shows nothing of the clip before (#1515)', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('./')
  // Each of its pictures stands for a second: red from 1 s, blue from 3 s.
  const { tally } = await cuts(page, [
    { name: 'one-a-second.webm', from: 1.2, to: 1.4 },
    { name: 'one-a-second.webm', from: 3.4, to: 3.5 },
  ], EXPORTS)
  expect(tally).toEqual({ blue: EXPORTS })
})

test('a cut into the first picture of another recording takes no longer than any other (#1517)', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'only Chromium is waited for')
  test.setTimeout(120_000)
  await page.goto('./')
  const before = { name: 'trim-colours.webm', from: 4.5, to: 4.7 }
  // That picture is on already, for a second, so no other one comes.
  const first = await cuts(page, [before, { name: 'one-a-second.webm', from: 0.5, to: 0.6 }], 60)
  const other = await cuts(page, [before, { name: 'one-a-second.webm', from: 2.5, to: 2.6 }], 60)
  expect(first.tally).toEqual({ red: 60 })
  // It waited for 60 ms in vain. The middle one of 60, so that a busy moment does not count.
  expect(first.gap, `ms at the cut; ${other.gap} at another`).toBeLessThan(other.gap + 30)
})
