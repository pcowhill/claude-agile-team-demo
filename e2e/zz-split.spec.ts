import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/** #1636: what is heard where one track of music goes on in the next, as after a split or in Repeat, and the first is ahead of the video. Not to be merged. */
for (const kind of ['tracks', 'overlays'] as const) for (const ms of [0, 150, 650]) for (const join_ of ['cut', 'crossfade'] as const) for (const split of ['whole', '0.45', '0.6', '0.8', '1.1', 'short']) {
  test(`split ${kind} ${join_} ${ms} ${split}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    await page.goto('./')
    if (ms > 0) await holdSeeks(page, ms)
    const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const r = await page.evaluate(async ({ tone, silent, join_, split, kind }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const toneUrl = urlOf(tone), silentUrl = urlOf(silent)
      const quiet = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 's', name: 's', url: silentUrl, kind: 'video', duration: 9.7, inPoint, outPoint })
      // One steady tone of 2600 Hz for 1.9 s, whole, or split 1.1 s into it.
      const music = { id: 'm', clipId: 't', name: 't', url: toneUrl, duration: 5.008, offset: 0.1, inPoint: 2.5, outPoint: 4.4 }
      // Split once, or in pieces of 0.19 s.
      const at = split === 'whole' ? [] : split === 'short' ? Array.from({ length: 9 }, (_, n) => 0.19 * (n + 1)) : [Number(split)]
      const ends = [0, ...at, 1.9]
      const parts = ends.slice(1).map((end, n) => ({ ...music, id: `m${n}`, offset: 0.1 + ends[n], inPoint: 2.5 + ends[n], outPoint: 2.5 + end }))
      const made = {
        entries: [quiet('a', 0.8, join_ === 'cut' ? 1.3 : 1.7), quiet('c', 5, 7)],
        transitions: join_ === 'cut' ? [] : [{ id: 'x', beforeId: 'a', afterId: 'c', type: 'crossfade', duration: 0.3 }],
        audioTracks: kind === 'tracks' ? parts : [],
        videoOverlays: kind === 'tracks' ? [] : parts.map((part) => ({ ...part, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 })),
      }
      const file = await exportTimeline(made as unknown as Parameters<typeof exportTimeline>[0])
      const audio = new AudioContext({ sampleRate: 48000 })
      const data = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      const levels: number[] = []
      for (let at = 0; at + 480 <= data.length; at += 480) {
        let sum = 0
        for (let n = at; n < at + 480; n++) sum += data[n] * data[n]
        levels.push(Math.sqrt((2 * sum) / 480) / 0.3)
      }
      return levels
    }, { tone: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm'), join_, split, kind })
    // Each hole in the sound: where it is and how long, in seconds.
    const first = r.findIndex((level) => level > 0.5), last = r.findLastIndex((level) => level > 0.5)
    const holes: string[] = []
    for (let n = first; n < last; n++) if (r[n] < 0.3) { const from = n; while (r[n] < 0.3) n++; holes.push(`${(from / 100).toFixed(2)}+${((n - from) / 100).toFixed(2)}`) }
    console.log(`S ${info.project.name} ${kind} ${join_} ${ms} ${split} heard ${(r.filter((level) => level > 0.5).length / 100).toFixed(2)} holes ${holes.join(' ') || '-'}`)
    expect(r.length).toBeGreaterThan(0)
  })
}
