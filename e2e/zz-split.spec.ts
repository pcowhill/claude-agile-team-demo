import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/** #1634's second review: what is heard where one track of music goes on in the next, as after a split, and the first is ahead of the video. Not to be merged. */
for (const ms of [0, 150, 650]) for (const join_ of ['cut', 'crossfade'] as const) for (const split of [false, true]) {
  test(`split ${join_} ${split} ${ms}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    await page.goto('./')
    if (ms > 0) await holdSeeks(page, ms)
    const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const r = await page.evaluate(async ({ tone, silent, join_, split }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const toneUrl = urlOf(tone), silentUrl = urlOf(silent)
      const quiet = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 's', name: 's', url: silentUrl, kind: 'video', duration: 9.7, inPoint, outPoint })
      // One steady tone of 2600 Hz for 1.9 s, whole, or split 1.1 s into it.
      const music = { id: 'm', clipId: 't', name: 't', url: toneUrl, duration: 5.008, offset: 0.1, inPoint: 2.5, outPoint: 4.4 }
      const made = {
        entries: [quiet('a', 0.8, join_ === 'cut' ? 1.3 : 1.7), quiet('c', 5, 7)],
        transitions: join_ === 'cut' ? [] : [{ id: 'x', beforeId: 'a', afterId: 'c', type: 'crossfade', duration: 0.3 }],
        audioTracks: split ? [{ ...music, outPoint: 3.6 }, { ...music, id: 'n', offset: 1.2, inPoint: 3.6 }] : [music],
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
    }, { tone: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm'), join_, split })
    // Each hole in the sound: where it is and how long, in seconds.
    const first = r.findIndex((level) => level > 0.5), last = r.findLastIndex((level) => level > 0.5)
    const holes: string[] = []
    for (let n = first; n < last; n++) if (r[n] < 0.3) { const from = n; while (r[n] < 0.3) n++; holes.push(`${(from / 100).toFixed(2)}+${((n - from) / 100).toFixed(2)}`) }
    console.log(`S ${info.project.name} ${join_} ${split ? 'split' : 'whole'} ${ms} heard ${(r.filter((level) => level > 0.5).length / 100).toFixed(2)} holes ${holes.join(' ') || '-'}`)
    expect(r.length).toBeGreaterThan(0)
  })
}
