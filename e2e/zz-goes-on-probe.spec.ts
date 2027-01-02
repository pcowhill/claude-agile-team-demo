import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

// A measurement for the review of #1643, not to be merged.
interface Case {
  name: string
  join: 'cut' | 'crossfade'
  /** How much later than in export-music-goes-on.spec.ts all of it is. */
  later?: number
  /** Each [starts at, in, out, more], the first at 0.1 + later. */
  tracks?: [number, number, number, object?][]
  overlays?: [number, number, number, object?][]
  range?: [number, number]
  seekMs?: number
  /** Of another tone file, over it. */
  voice?: [number, number, number, object?]
}
const SPLIT: Case['tracks'] = [[0, 2.5, 3.6], [1.1, 3.6, 4.4]]
const speed = (start: number, end: number, factor: number) => ({ id: `s${start}`, kind: 'speed', start, end, factor })
const CASES: Case[] = ([
  ...(['crossfade', 'cut'] as const).flatMap((join): Case[] => [
    { name: 'whole, late', join, later: 6, tracks: [[0, 2.5, 4.4]] },
    { name: 'split, late', join, later: 6, tracks: SPLIT },
    { name: 'split within the wait, late', join, later: 6, tracks: [[0, 2.5, 2.95], [0.45, 2.95, 4.4]] },
    { name: 'to the end of the file, then again', join, tracks: [[0, 3.9, 5.008], [1.108, 2.5, 3.3]] },
    { name: 'to the end of the file, then again, late', join, later: 6, tracks: [[0, 3.9, 5.008], [1.108, 2.5, 3.3]] },
    { name: 'to the end of the file within the wait, then again', join, tracks: [[0, 4.558, 5.008], [0.45, 2.5, 3.9]] },
    { name: 'the second is first in the list', join, tracks: [SPLIT[1], SPLIT[0]] },
    { name: 'second fades out', join, tracks: [SPLIT[0], [1.1, 3.6, 4.4, { fadeOut: 0.5 }]] },
    { name: 'cleaned up', join, tracks: SPLIT.map(([a, b, c]) => [a, b, c, { cleanUpHz: 80 }]) },
    { name: 'range ends 0.1 s after the split', join, tracks: SPLIT, range: [0, 1.3] },
    { name: 'range ends at the split', join, tracks: SPLIT, range: [0, 1.2] },
  ]),
  { name: 'overlay, 4x to 0.5x, faded at its end', join: 'crossfade', seekMs: 150, overlays: [[0, 2.2, 4.0, { fadeOut: 0.5, remaps: [speed(0.2, 1.4, 4)] }]] },
  { name: 'overlay, 4x to 0.25x after the join', join: 'crossfade', seekMs: 150, overlays: [[0.6, 2.2, 4.9, { remaps: [speed(0.2, 2.4, 4), speed(2.4, 2.7, 0.25)] }]] },
] as Case[]).filter((c) => c.name.startsWith('to the end'))

for (const { name, join: kind, later = 0, tracks = [], overlays = [], range, seekMs } of CASES) {
  test(`${kind}: ${name}`, async ({ page }) => {
    await page.goto('./')
    await holdSeeks(page, seekMs ?? (kind === 'cut' ? 650 : 150))
    const fixture = async (file: string) => (await readFile(join('e2e', 'fixtures', file))).toString('base64')
    const levels = await page.evaluate(
      async ({ tone, silent, kind, later, tracks, overlays, range }) => {
        const { exportTimeline } = (await import(
          /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
        )) as typeof import('../src/lib/exportVideo')
        const urlOf = (base64: string) =>
          URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
        const clip = { clipId: 's', name: 's', url: urlOf(silent), kind: 'video', duration: 9.7 }
        const url = urlOf(tone)
        const layer = ([at, inPoint, outPoint, more]: [number, number, number, object?], n: number) => ({
          id: `t${n}`, clipId: 't', name: 't', url, duration: 5.008, offset: 0.1 + later + at, inPoint, outPoint, ...more,
        })
        const timeline = {
          entries: [
            { ...clip, id: 'a', inPoint: 0.8, outPoint: later + (kind === 'cut' ? 1.3 : 1.7) },
            { ...clip, id: 'b', inPoint: 5, outPoint: 7.5 },
          ],
          transitions: kind === 'cut' ? [] : [{ id: 'x', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.3 }],
          audioTracks: tracks.map(layer),
          videoOverlays: overlays.map(layer).map((o) => ({ ...o, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 })),
        }
        const file = await exportTimeline(
          timeline as unknown as Parameters<typeof exportTimeline>[0],
          (range ? { range: { start: range[0], end: range[1] } } : {}) as never,
        )
        const audio = new AudioContext({ sampleRate: 48000 })
        const samples = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
        await audio.close()
        return Array.from({ length: Math.floor(samples.length / 480) }, (_, i) => {
          const part = samples.subarray(i * 480, (i + 1) * 480)
          return Math.sqrt((2 * part.reduce((sum, s) => sum + s * s, 0)) / part.length) / 0.3
        })
      },
      { tone: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm'), kind, later, tracks, overlays, range },
    )
    const loud = levels.map((l) => l > 0.3)
    const holes: string[] = []
    for (let n = loud.indexOf(true); n < loud.lastIndexOf(true); n++)
      if (!loud[n]) {
        const from = n
        while (!loud[n]) n++
        holes.push(`${((n - from) / 100).toFixed(2)}@${(from / 100).toFixed(2)}`)
      }
    console.log(`FAR ${test.info().repeatEachIndex} ${kind}: ${name} | ${(await page.evaluate(() => (window as never as { far?: string[] }).far ?? [])).join(' ')}`)
    const last = levels.findLastIndex((l) => l > 0.02)
    console.log(
      `PROBE ${kind}: ${name} | heard ${(levels.filter((l) => l > 0.5).length / 100).toFixed(2)} of file ${(levels.length / 100).toFixed(2)} | from ${(loud.indexOf(true) / 100).toFixed(2)} | holes ${holes.join(' ') || '-'} | last ${levels.slice(last - 5, last + 1).map((l) => l.toFixed(2)).join(' ')}`,
    )
    expect(levels.length).toBeGreaterThan(0)
  })
}
