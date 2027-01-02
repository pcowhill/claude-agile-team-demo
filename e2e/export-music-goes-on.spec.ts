import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { holdSeeks, seeksHeld } from './holdSeeks'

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
  anotherFile?: true
  /** The speed that it plays at, as an overlay: all of it, or after its first `at1x` seconds. */
  factor?: number
  at1x?: number
}

/** Exports the tone in `pieces`, as tracks or as overlays, and reads for how long it is heard, and its holes: how long each is, and after how much of the tone. */
async function exportPieces(page: Page, join_: Join, pieces: Piece[], as: 'tracks' | 'overlays' = 'tracks') {
  await page.goto('./')
  const { seekMs, firstEnds } = JOINS[join_]
  await holdSeeks(page, seekMs)
  const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const levels = await page.evaluate(
    async ({ tone, silent, crossfade, firstEnds, pieces, as }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) =>
        URL.createObjectURL(
          new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }),
        )
      const [toneUrl, anotherUrl] = [urlOf(tone), urlOf(tone)]
      const clip = { clipId: 's', name: 's', url: urlOf(silent), kind: 'video', duration: 9.7 }
      // `tone-changes.webm` has one tone from 2 s to its end (`export-past-out.spec.ts`).
      const layers = pieces.map(({ from, to, late = 0, anotherFile, factor = 1, at1x = 0 }, n) => ({
        id: `t${n}`,
        clipId: 't',
        name: 't',
        url: anotherFile ? anotherUrl : toneUrl,
        duration: 5.008,
        offset: 0.1 + from + late,
        inPoint: 2.5 + from,
        outPoint: 2.5 + from + at1x + (to - from - at1x) * factor,
        ...(factor === 1 ? {} : { remaps: [{ id: 'r', kind: 'speed', start: at1x, end: at1x + (to - from - at1x) * factor, factor }] }),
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
      as,
    },
  )
  expect(await seeksHeld(page)).toBeGreaterThan(0)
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
  console.log(`${test.info().title}: heard for ${heard.toFixed(2)} s, holes of ${holes.map(({ after, seconds }) => `${seconds} after ${after}`).join(', ') || 'none'}`)
  return { heard, holes }
}

/** The tone cut into pieces at these moments. */
const cutAt = (...at: number[]): Piece[] =>
  [0, ...at].map((from, n) => ({ from, to: at[n] ?? MUSIC }))

/** The tone split at 1.1 s, and played at `factor` from there on, for as long as without. */
const thenAt = (factor: number): Piece[] => [{ from: 0, to: 1.1 }, { from: 1.1, to: MUSIC, factor }]

for (const [join_, name, pieces, as = 'tracks'] of [
  ['crossfade', 'split after it', cutAt(1.1)],
  ['cut', 'split after it', cutAt(1.1)],
  // The export waits for the second clip from 0.4 to 0.55 s into the tone.
  ['cut', 'split within the wait for it', cutAt(0.45)],
  // The first ends about as the wait does, and as the music has to stop soon.
  ['cut', 'split as the wait for it is over', cutAt(0.57)],
  // Each is over before the video is at its start.
  ['crossfade', 'in pieces of 0.19 s', cutAt(...Array.from({ length: 9 }, (_, n) => 0.19 * (n + 1)))],
  ['crossfade', 'split after it', cutAt(1.1), 'overlays'],
  ['cut', 'split after it', cutAt(1.1), 'overlays'],
  ['cut', 'split within the wait for it', cutAt(0.45), 'overlays'],
  // The sound of one with a speed segment comes from a twin in Firefox.
  ['crossfade', 'split after it and slow from there on', thenAt(0.5), 'overlays'],
  ['cut', 'split after it and fast from there on', thenAt(1.5), 'overlays'],
] as const) {
  const what = as === 'tracks' ? 'music that is' : 'the sound of an overlay that is'
  test(`${what} ahead after a ${join_} goes on without a hole, ${name} (${as === 'tracks' ? '#1636' : '#1642'})`, async ({ page }) => {
    const { heard, holes } = await exportPieces(page, join_, pieces, as)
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

// As far ahead as the one before it, it would be sought back where it slows
// down, and be silent for as long as that takes, or for good (#1635).
for (const join_ of ['crossfade', 'cut'] as const) {
  test(`the sound of an overlay that is ahead after a ${join_} is followed by one that slows down later no sooner than the video is there (#1642)`, async ({ page }) => {
    // Not slower: at 0.3x Firefox leaves dips of 0.01 to 0.03 s in a steady tone.
    const slowsDown = { from: 1.1, to: MUSIC, factor: 0.5, at1x: 0.3 }
    const { heard, holes } = await exportPieces(page, join_, [{ from: 0, to: 1.1 }, slowsDown], 'overlays')
    // The hole at the split is there, for what the first one was ahead by.
    const atSplit = holes.filter(({ after }) => Math.abs(after - 1.1) < 0.045)
    expect(atSplit).toHaveLength(1)
    expect(atSplit[0].seconds, 'the hole').toBeGreaterThan(0.05)
    expect(atSplit[0].seconds, 'the hole').toBeLessThan(0.3)
    // And all of it is heard after that.
    expect(heard, 'how long the tone is heard').toBeGreaterThan(MUSIC - 0.1)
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
      const { play, pause } = HTMLMediaElement.prototype
      const plays: string[] = []
      const gaps: [number, number][] = []
      let busy: { at: number; ms: number } | null = { at: 0.5 + 0.7 * Math.random(), ms: 80 + 320 * Math.random() }
      const at_ = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...at_, set(value: number) {
        if (this.src === overlay.url && seen.length > 1 && !this.paused) plays.push(`SEEK ${this.currentTime.toFixed(2)}>${value.toFixed(2)}@${(seen.at(-1)?.time ?? 0).toFixed(2)}`)
        at_.set!.call(this, value)
      } })
      let tick = performance.now()
      HTMLMediaElement.prototype.pause = function () {
        if (this.src === overlay.url && !this.paused) plays.push(`stop ${this.currentTime.toFixed(2)}@${(seen.at(-1)?.time ?? 0).toFixed(2)}`)
        pause.call(this)
      }
      HTMLMediaElement.prototype.play = function () {
        if (this.src === overlay.url && Math.abs(this.currentTime - 1.85) < 0.01) began = Math.min(began, seen.at(-1)?.time ?? 0)
        if (this.src === overlay.url && this.paused) plays.push(`play ${this.currentTime.toFixed(2)}@${(seen.at(-1)?.time ?? 0).toFixed(2)}`)
        return play.call(this)
      }
      const file = await exportTimeline(timeline, {
        onProgress: (fraction) => {
          const [canvas] = captured
          const [r, g, b] = canvas.getContext('2d')!.getImageData(canvas.width * 0.7, canvas.height * 0.5, 1, 1).data
          seen.push({ time: fraction * length, r, g, b })
          const now = performance.now()
          gaps.push([fraction * length, now - tick])
          if (busy !== null && fraction * length > busy.at) {
            while (performance.now() - now < busy.ms) { /* held up */ }
            plays.push(`BUSY ${busy.ms.toFixed(0)}@${busy.at.toFixed(2)}`)
            busy = null
          }
          tick = now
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
      let ends = 0
      const log: string[] = []
      for (let at = 0.3 * 48000; at < 1.8 * 48000; at += 480) {
        silence = samples.subarray(at, at + 480).some((sample) => Math.abs(sample) > 0.03) ? 0 : silence + 0.01
        if (silence > longest) [longest, ends] = [silence, at / 48000]
      }
      log.push(`silence ends at ${ends.toFixed(2)}; plays ${plays.join(' ')}; longest tick ${Math.max(...gaps.map(([, g]) => g)).toFixed(0)} ms at ${gaps.sort((a, b) => b[1] - a[1])[0][0].toFixed(2)}`)
      return { seen, longest, began, log }
    },
    { colours: await fixture('trim-colours.webm'), silent: await fixture('joins-silent.webm'), firstEnds: JOINS.crossfade.firstEnds, covered },
  )
  for (const covered of [false, true]) {
    // A page for each: `holdSeeks` holds them for one export, and the overlay is
    // not ahead without (#1652).
    await page.goto('./')
    await holdSeeks(page, Number(process.env.HOLD ?? JOINS.crossfade.seekMs))
    const { seen, longest, began, log } = await read(covered)
    console.log(`${covered ? 'covered' : 'open'}: began at ${began.toFixed(3)} s, longest silence ${longest.toFixed(2)} s; ${log.join()}`)
    // It did start early, and its sound goes on. Not ahead, it starts at 1.2 s.
    expect(began, 'where the video is as it starts').toBeLessThan(1.15)
    expect(longest, 'the longest silence').toBeLessThan(0.08)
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
})
