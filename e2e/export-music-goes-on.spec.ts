import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { holdSeeks, seeksHeld } from './holdSeeks'

/**
 * Music in an export that goes on from one track to the next, as after a split
 * or with Repeat, where it is ahead of the video (#1636). The first track ends
 * by its own clock (#1546), and the next one must not wait for the video.
 *
 * It is one steady tone of 1.9 s, from 0.1 s into the video on, over two clips
 * that meet at 0.5 s in a cut, or from 0.6 to 0.9 s in a crossfade. Each makes
 * it some 0.15 s ahead from there on: the crossfade with seeks of 0.15 s, and
 * the cut with seeks of 0.65 s, which is waited for.
 */
const MUSIC = 1.9

const JOINS = { cut: { seekMs: 650, firstEnds: 1.3 }, crossfade: { seekMs: 150, firstEnds: 1.7 } } as const
type Join = keyof typeof JOINS

/** A piece of the tone: from where to where in it, and how much later than that it starts. */
interface Piece {
  from: number
  to: number
  late?: number
  anotherFile?: true
}

/** Exports the tone in `pieces` and reads for how long it is heard, and its holes, each as where it is and how long. */
async function exportPieces(page: Page, join_: Join, pieces: Piece[]) {
  await page.goto('./')
  const { seekMs, firstEnds } = JOINS[join_]
  await holdSeeks(page, seekMs)
  const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const levels = await page.evaluate(
    async ({ tone, silent, crossfade, firstEnds, pieces }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) =>
        URL.createObjectURL(
          new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }),
        )
      const [toneUrl, anotherUrl] = [urlOf(tone), urlOf(tone)]
      const clip = { clipId: 's', name: 's', url: urlOf(silent), kind: 'video', duration: 9.7 }
      const timeline = {
        entries: [
          { ...clip, id: 'a', inPoint: 0.8, outPoint: firstEnds },
          { ...clip, id: 'b', inPoint: 5, outPoint: 7 },
        ],
        transitions: crossfade ? [{ id: 'x', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.3 }] : [],
        // `tone-changes.webm` has one tone from 2 s on (`export-past-out.spec.ts`).
        audioTracks: pieces.map(({ from, to, late = 0, anotherFile }, n) => ({
          id: `t${n}`,
          clipId: 't',
          name: 't',
          url: anotherFile ? anotherUrl : toneUrl,
          duration: 5.008,
          offset: 0.1 + from + late,
          inPoint: 2.5 + from,
          outPoint: 2.5 + to,
        })),
      }
      const file = await exportTimeline(timeline as unknown as Parameters<typeof exportTimeline>[0])
      const audio = new AudioContext({ sampleRate: 48000 })
      const samples = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      // Every 10 ms, 1 being the file's.
      return Array.from({ length: Math.floor(samples.length / 480) }, (_, index) => {
        const part = samples.subarray(index * 480, (index + 1) * 480)
        return Math.sqrt((2 * part.reduce((sum, sample) => sum + sample * sample, 0)) / part.length) / 0.3
      })
    },
    {
      tone: await fixture('tone-changes.webm'),
      silent: await fixture('joins-silent.webm'),
      crossfade: join_ === 'crossfade',
      firstEnds,
      pieces,
    },
  )
  expect(await seeksHeld(page)).toBeGreaterThan(0)
  const loud = levels.map((level) => level > 0.3)
  const holes: number[] = []
  for (let n = loud.indexOf(true); n < loud.lastIndexOf(true); n++) {
    if (!loud[n]) {
      const from = n
      while (!loud[n]) n++
      holes.push((n - from) / 100)
    }
  }
  const heard = levels.filter((level) => level > 0.5).length / 100
  console.log(`${test.info().title}: heard for ${heard.toFixed(2)} s, holes of ${holes.join(', ') || 'none'}`)
  return { heard, holes }
}

/** The tone cut into pieces at these moments. */
const cutAt = (...at: number[]): Piece[] =>
  [0, ...at].map((from, n) => ({ from, to: at[n] ?? MUSIC }))

for (const [join_, name, pieces] of [
  ['crossfade', 'split after it', cutAt(1.1)],
  ['cut', 'split after it', cutAt(1.1)],
  // The export waits for the second clip from 0.4 to 0.55 s into the tone.
  ['cut', 'split within the wait for it', cutAt(0.45)],
  // The first ends about as the wait does, and as the music has to stop soon.
  ['cut', 'split as the wait for it is over', cutAt(0.57)],
  // Each is over before the video is at its start.
  ['crossfade', 'in pieces of 0.19 s', cutAt(...Array.from({ length: 9 }, (_, n) => 0.19 * (n + 1)))],
] as const) {
  test(`music that is ahead after a ${join_} goes on without a hole, ${name} (#1636)`, async ({ page }) => {
    const { heard, holes } = await exportPieces(page, join_, pieces)
    // Exactly 0. The next track is started at a frame of the video, and the
    // browser takes some milliseconds to start it: 0.04 s at most in 450 exports
    // in CI. Without the fix it is 0.10 s and more.
    expect(Math.max(0, ...holes), 'the longest hole').toBeLessThan(0.08)
    // Exactly MUSIC: nothing is heard twice either. Each start puts the rest off
    // by the milliseconds that it takes, under 0.02 s in Firefox, where the track
    // before it is heard for as long once it is stopped. Firefox reads up to
    // 0.06 s too much of one whole track too.
    expect(heard).toBeGreaterThan(MUSIC - 0.1)
    expect(heard).toBeLessThan(MUSIC + 0.11 + 0.02 * (pieces.length - 1))
  })
}

// These start with the video, which comes there some 0.15 s later.
for (const [name, second, exactly] of [
  ['another file', { from: 1.1, to: MUSIC, anotherFile: true }, 0.15],
  ['a piece that starts 0.1 s later', { from: 1.1, to: MUSIC, late: 0.1 }, 0.25],
] as const) {
  test(`music that is ahead is followed by ${name} no sooner than the video is there (#1636)`, async ({ page }) => {
    const { holes } = await exportPieces(page, 'crossfade', [{ from: 0, to: 1.1 }, second])
    expect(holes).toHaveLength(1)
    expect(holes[0], 'the hole').toBeGreaterThan(exactly - 0.1)
    expect(holes[0], 'the hole').toBeLessThan(exactly + 0.1)
  })
}
