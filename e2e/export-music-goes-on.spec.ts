import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/**
 * Music in an export that goes on from one track to the next, as after a split
 * or with Repeat, where it is ahead of the video (#1636). The first track ends
 * by its own clock (#1546), and the next one must not wait for the video. So
 * it is with the sound of an overlay that is split (#1642).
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
  /** Where in the file it is, in seconds. The pieces follow one another in it otherwise. */
  at?: number
  anotherFile?: true
  /** The speed that it plays at, as an overlay. */
  factor?: number
}

/** Exports the tone in `pieces`, as tracks or as overlays, and reads for how long it is heard, and its holes: how long each is, and after how much of the tone. */
async function exportPieces(page: Page, join_: Join, pieces: Piece[], as: 'tracks' | 'overlays' = 'tracks') {
  await page.goto('./')
  const { seekMs, firstEnds } = JOINS[join_]
  await holdSeeks(page, seekMs)
  const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const { levels, early } = await page.evaluate(
    async ({ tone, silent, crossfade, firstEnds, pieces, as }) => {
      const load = async <T>(path: string) => (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
      const { exportTimeline } = await load<typeof import('../src/lib/exportVideo')>('src/lib/exportVideo.ts')
      const { totalDuration } = await load<typeof import('../src/lib/timeline')>('src/lib/timeline.ts')
      const urlOf = (base64: string) =>
        URL.createObjectURL(
          new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }),
        )
      const [toneUrl, anotherUrl] = [urlOf(tone), urlOf(tone)]
      const clip = { clipId: 's', name: 's', url: urlOf(silent), kind: 'video', duration: 9.7 }
      // `tone-changes.webm` has one tone from 2 s to its end (`export-past-out.spec.ts`).
      const layers = pieces.map(({ from, to, late = 0, at = 2.5 + from, anotherFile, factor = 1 }, n) => ({
        id: `t${n}`,
        clipId: 't',
        name: 't',
        url: anotherFile ? anotherUrl : toneUrl,
        duration: 5.008,
        offset: 0.1 + from + late,
        inPoint: at,
        outPoint: at + (to - from) * factor,
        ...(factor === 1 ? {} : { remaps: [{ id: 'r', kind: 'speed', start: 0, end: (to - from) * factor, factor }] }),
      }))
      const timeline = {
        entries: [
          { ...clip, id: 'a', inPoint: 0.8, outPoint: firstEnds },
          { ...clip, id: 'b', inPoint: 5, outPoint: 7 },
        ],
        transitions: crossfade ? [{ id: 'x', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.3 }] : [],
        ...(as === 'tracks'
          ? { audioTracks: layers }
          : { videoOverlays: layers.map((layer) => ({ ...layer, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 })) }),
      } as unknown as Parameters<typeof exportTimeline>[0]
      // How long before its place in the video each piece starts.
      const early: number[] = []
      let now = 0
      const { play } = HTMLMediaElement.prototype
      HTMLMediaElement.prototype.play = function () {
        const n = layers.findIndex(({ url, inPoint }) => url === this.src && Math.abs(inPoint - this.currentTime) < 0.01)
        if (n >= 0) early[n] ??= layers[n].offset - now
        return play.call(this)
      }
      const length = totalDuration(timeline)
      const file = await exportTimeline(timeline, { onProgress: (fraction) => (now = fraction * length) })
      const audio = new AudioContext({ sampleRate: 48000 })
      const samples = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      // Every 10 ms, 1 being the file's.
      const levels = Array.from({ length: Math.floor(samples.length / 480) }, (_, index) => {
        const part = samples.subarray(index * 480, (index + 1) * 480)
        return Math.sqrt((2 * part.reduce((sum, sample) => sum + sample * sample, 0)) / part.length) / 0.3
      })
      return { levels, early }
    },
    {
      tone: await fixture('tone-changes.webm'),
      silent: await fixture('joins-silent.webm'),
      crossfade: join_ === 'crossfade',
      firstEnds,
      pieces,
      as,
    },
  )
  const loud = levels.map((level) => level > 0.3)
  const holes: { after: number; seconds: number }[] = []
  for (let n = loud.indexOf(true); n < loud.lastIndexOf(true); n++) {
    if (!loud[n]) {
      const from = n
      while (!loud[n]) n++
      holes.push({ after: loud.slice(0, from).filter(Boolean).length / 100, seconds: (n - from) / 100 })
    }
  }
  const heard = levels.filter((level) => level > 0.5).length / 100
  console.log(`${test.info().title}: heard for ${heard.toFixed(2)} s, holes of ${holes.map(({ after, seconds }) => `${seconds} after ${after}`).join(', ') || 'none'}, started early by ${early.map((seconds) => seconds.toFixed(2)).join(' ')}`)
  return { heard, holes, early }
}

/** The tone cut into pieces at these moments. */
const cutAt = (...at: number[]): Piece[] =>
  [0, ...at].map((from, n) => ({ from, to: at[n] ?? MUSIC }))

/** The tone split at 1.1 s, and played at `factor` from there on, for as long as without. */
const thenAt = (factor: number): Piece[] => [{ from: 0, to: 1.1 }, { from: 1.1, to: MUSIC, factor }]

/** From there to the end of its file, and then from 2.5 s of it on, as with Repeat to end of video. */
const ITS_LENGTH = 5.008
const again = (at: number): Piece[] => [{ from: 0, to: ITS_LENGTH - at, at }, { from: ITS_LENGTH - at, to: MUSIC, at: 2.5 }]

for (const [join_, name, pieces, as = 'tracks'] of [
  // One that is split after it is in `export-every-sound.spec.ts`, of every kind.
  // The export waits for the second clip from 0.4 to 0.55 s into the tone.
  ['cut', 'split within the wait for it', cutAt(0.45)],
  // The first ends about as the wait does, and as the music has to stop soon.
  ['cut', 'split as the wait for it is over', cutAt(0.57)],
  // Each is over before the video is at its start.
  ['crossfade', 'in pieces of 0.19 s', cutAt(...Array.from({ length: 9 }, (_, n) => 0.19 * (n + 1)))],
  // The file has a picture, and Chromium says up to 0.25 s late that one has ended (#1644).
  ['crossfade', 'repeated from the end of its file', again(3.9)],
  ['cut', 'repeated from the end of its file', again(3.9)],
  ['cut', 'repeated from the end of its file within the wait for it', again(4.558)],
  ['cut', 'split within the wait for it', cutAt(0.45), 'overlays'],
  // The sound of one with a speed segment comes from a twin in Firefox.
  ['cut', 'split after it and fast from there on', thenAt(1.5), 'overlays'],
] as const) {
  const what = as === 'tracks' ? 'music that is' : 'the sound of an overlay that is'
  test(`${what} ahead after a ${join_} goes on without a hole, ${name} (${as === 'tracks' ? '#1636' : '#1642'})`, async ({ page }) => {
    // The last one starts early, by what the one before is ahead. A page that is
    // held up for a moment can end the lead (#1652), so there are three tries.
    let read = await exportPieces(page, join_, pieces, as)
    const isAhead = () => read.early[pieces.length - 1] > 0.03
    for (let tries = 1; tries < 3 && !isAhead(); tries++) read = await exportPieces(page, join_, pieces, as)
    expect(isAhead(), `whether the last piece started early, in one of three exports: ${read.early.join(', ')}`).toBe(true)
    const { heard, holes } = read
    // A wait of over 0.25 s has all sound stand for its rest, split or not
    // (#1594). The cut's is as long in 1 or 2 of 100 exports in Firefox, and the
    // sound then stands after 0.62 to 0.65 s of the tone. A hole at a split
    // comes 0.03 s after it at most.
    const atSplits = holes.filter(({ after }) => pieces.some(({ from }) => Math.abs(after - from) < 0.045))
    // Exactly 0. The next track is started at a frame of the video, and the
    // browser takes some milliseconds to start it: 0.04 s at most in 450 exports
    // in CI. Without the fix it is 0.10 s and more.
    expect(Math.max(0, ...atSplits.map(({ seconds }) => seconds)), 'the longest hole at a split').toBeLessThan(0.08)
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
    expect(holes[0].seconds, 'the hole').toBeGreaterThan(exactly - 0.1)
    expect(holes[0].seconds, 'the hole').toBeLessThan(exactly + 0.1)
  })
}

/**
 * Only the sound of the next overlay starts early (#1642). `trim-colours.webm`
 * is red up to 2 s and then green, which a region covers here in black. The
 * overlay is red for its first 0.15 s, and up to 0.25 s ahead as it comes on.
 */
test('the picture of an overlay whose sound has gone on from the one before comes on at its start, with its redaction (#1642)', async ({
  page,
}) => {
  test.setTimeout(60_000) // For up to six exports of 2.4 s.
  const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const read = async (covered: boolean) => page.evaluate(
    async ({ colours, silent, firstEnds, covered }) => {
      const load = async <T>(path: string) => (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
      const { exportTimeline } = await load<typeof import('../src/lib/exportVideo')>('src/lib/exportVideo.ts')
      const { totalDuration } = await load<typeof import('../src/lib/timeline')>('src/lib/timeline.ts')
      const urlOf = (base64: string) =>
        URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const clip = { clipId: 's', name: 's', url: urlOf(silent), kind: 'video', duration: 9.7 }
      const overlay = { clipId: 'c', name: 'c', url: urlOf(colours), kind: 'video', duration: 6, y: 0.1, width: 0.4, height: 0.8 }
      const timeline = {
        entries: [
          { ...clip, id: 'a', inPoint: 0.8, outPoint: firstEnds },
          { ...clip, id: 'b', inPoint: 5, outPoint: 7 },
        ],
        transitions: [{ id: 'x', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.3 }],
        videoOverlays: [
          { ...overlay, id: 'first', x: 0, offset: 0.1, inPoint: 4.5, outPoint: 5.6 },
          {
            ...overlay, id: 'next', x: 0.5, offset: 1.2, inPoint: 1.85, outPoint: 3,
            redactions: covered ? [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start: 2, end: 4, style: 'solid', color: '#000000' }] : [],
          },
        ],
      } as unknown as Parameters<typeof exportTimeline>[0]
      // The frames as they are drawn, in the middle of the next overlay.
      const { captureStream } = HTMLCanvasElement.prototype
      const captured: HTMLCanvasElement[] = []
      HTMLCanvasElement.prototype.captureStream = function (...rate) {
        captured.push(this)
        return captureStream.apply(this, rate)
      }
      const length = totalDuration(timeline)
      const seen: { time: number; r: number; g: number; b: number }[] = []
      // Where the video is as the next overlay starts to play, from its In point.
      let began = Infinity
      const { play } = HTMLMediaElement.prototype
      HTMLMediaElement.prototype.play = function () {
        if (this.src === overlay.url && Math.abs(this.currentTime - 1.85) < 0.01) began = Math.min(began, seen.at(-1)?.time ?? 0)
        return play.call(this)
      }
      const file = await exportTimeline(timeline, {
        onProgress: (fraction) => {
          const [canvas] = captured
          const [r, g, b] = canvas.getContext('2d')!.getImageData(canvas.width * 0.7, canvas.height * 0.5, 1, 1).data
          seen.push({ time: fraction * length, r, g, b })
        },
      })
      HTMLCanvasElement.prototype.captureStream = captureStream
      HTMLMediaElement.prototype.play = play
      const audio = new AudioContext({ sampleRate: 48000 })
      const samples = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      // The longest silence in the overlays' sound, in steps of 10 ms.
      let silence = 0
      let longest = 0
      for (let at = 0.3 * 48000; at < 1.8 * 48000; at += 480) {
        silence = samples.subarray(at, at + 480).some((sample) => Math.abs(sample) > 0.03) ? 0 : silence + 0.01
        longest = Math.max(longest, silence)
      }
      return { seen, longest, began }
    },
    { colours: await fixture('trim-colours.webm'), silent: await fixture('joins-silent.webm'), firstEnds: JOINS.crossfade.firstEnds, covered },
  )
  for (const covered of [false, true]) {
    // A page that is held up for a moment can end the lead: the overlay is then
    // sought back, or stands (1 of 180 exports in CI, #1652). So there are three
    // tries, each in a page of its own, as `holdSeeks` holds them for one export.
    // Not ahead, the next overlay starts at 1.2 s.
    let isAhead = false
    for (let tries = 0; tries < 3 && !isAhead; tries++) {
      await page.goto('./')
      await holdSeeks(page, JOINS.crossfade.seekMs)
      const { seen, longest, began } = await read(covered)
      console.log(`${covered ? 'covered' : 'open'}: began at ${began.toFixed(3)} s, longest silence ${longest.toFixed(2)} s`)
      // It started early, and its sound went on.
      isAhead = began < 1.15 && longest < 0.08
      // What is seen has to be right in each of them.
      const before = seen.filter(({ time }) => time < 1.199)
      const after = seen.filter(({ time }) => time > 1.201 && time < 2.1)
      expect(before.length).toBeGreaterThan(10)
      expect(after.length).toBeGreaterThan(10)
      // The clips under it have no red, and green of 180 at most.
      expect(before.filter(({ r }) => r > 60)).toEqual([])
      const green = after.filter(({ g }) => g > 60)
      if (covered) expect(green).toEqual([])
      else expect(green.length, 'green without the region').toBeGreaterThan(10)
    }
    expect(isAhead, 'whether the next overlay started early, in one of three exports').toBe(true)
  }
})
