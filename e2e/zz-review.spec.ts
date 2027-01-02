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

/**
 * Only the sound of the next overlay starts early (#1642). `trim-colours.webm`
 * is red up to 2 s and then green, which a region covers here in black. The
 * overlay is red for its first 0.15 s, and up to 0.25 s ahead as it comes on.
 */
for (const join_ of ['crossfade','cut'] as const) for (const factor of [0.5,1,1.5,2,4]) for (const covered of [false, true])
test(`probe ${join_} at ${factor} ${covered ? 'covered' : 'open'}`, async ({
  page,
}) => {
  await page.goto('./')
  await holdSeeks(page, JOINS[join_].seekMs)
  const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const read = async (covered: boolean) => page.evaluate(
    async ({ colours, silent, firstEnds, covered, factor, join_ }) => {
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
        transitions: join_ === 'crossfade' ? [{ id: 'x', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.3 }] : [],
        videoOverlays: [
          { ...overlay, id: 'first', x: 0, offset: 0.1, inPoint: 4.5, outPoint: 5.6 },
          {
            ...overlay, id: 'next', x: 0.5, offset: 1.2, inPoint: 2 - 0.15 * factor, outPoint: 2 - 0.15 * factor + 1.15 * factor, ...(factor === 1 ? {} : { remaps: [{ id: 's', kind: 'speed', start: 0, end: 1.15 * factor, factor }] }),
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
      const file = await exportTimeline(timeline, {
        onProgress: (fraction) => {
          const [canvas] = captured
          const [r, g, b] = canvas.getContext('2d')!.getImageData(canvas.width * 0.7, canvas.height * 0.5, 1, 1).data
          seen.push({ time: fraction * length, r, g, b })
        },
      })
      HTMLCanvasElement.prototype.captureStream = captureStream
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
      return { seen, longest }
    },
    { colours: await fixture('trim-colours.webm'), silent: await fixture('joins-silent.webm'), firstEnds: JOINS[join_].firstEnds, covered, factor, join_ },
  )
  const out: string[] = []
  let bad = 0
  {
    const { seen, longest } = await read(covered)
    const before = seen.filter(({ time, r }) => time < 1.199 && r > 60).length
    const after = seen.filter(({ time }) => time > 1.201 && time < 2.1)
    const green = after.filter(({ g, r }) => g > 60 && r < 60)
    const red = after.filter(({ r }) => r > 60)
    out.push(`${covered ? 'covered' : 'open'}: silence ${longest.toFixed(2)}, red before ${before}, frames after ${after.length}, red ${red.length}, green ${green.length}`)
    if (covered && green.length > 0) bad += green.length
    bad += before
  }
  console.log(`PROBE ${join_} ${factor} | ${out.join(' | ')}`)
  expect(bad).toBe(0)
})
