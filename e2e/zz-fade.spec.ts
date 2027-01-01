import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/** #1634's review: how a fade-out ends in an export, in a track or an overlay that is ahead of the video. Not to be merged. */
for (const ms of [0, 150, 650]) for (const kind of ['track', 'overlay', 'overlayFast'] as const) for (const join_ of ['cut', 'crossfade', 'waitInFade', 'videoFade'] as const) for (const end of ['trimmed', 'untrimmed'] as const) {
  test(`fade ${kind} ${join_} ${end} ${ms}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    await page.goto('./')
    if (ms > 0) await holdSeeks(page, ms)
    const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const r = await page.evaluate(async ({ tone, silent, kind, join_, end }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const toneUrl = urlOf(tone), silentUrl = urlOf(silent)
      const quiet = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 's', name: 's', url: silentUrl, kind: 'video', duration: 9.7, inPoint, outPoint })
      // All within one tone: 0.5 to 1.7 s of 500 Hz, or the file's last 1.2 s of 2600 Hz.
      const outPoint = end === 'trimmed' ? 1.7 : 5.008
      const fast = kind === 'overlayFast'
      const loud = { id: 'm', clipId: 't', name: 't', url: toneUrl, duration: 5.008, offset: 0.1, inPoint: outPoint - (fast ? 1.5 : 1.2), outPoint, ...(join_ === 'videoFade' ? {} : { fadeOut: 0.5 }) }
      const over = { ...loud, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4, ...(fast ? { remaps: [{ id: 'r', kind: 'speed', start: 0.2, end: 0.8, factor: 2 }] } : {}) }
      const made = {
        entries: [quiet('a', 0.8, join_ === 'cut' ? 1.3 : join_ === 'waitInFade' ? 1.85 : 1.7), quiet('c', 5, join_ === 'videoFade' ? 5.7 : 7)],
        transitions: join_ === 'cut' || join_ === 'waitInFade' ? [] : [{ id: 'x', beforeId: 'a', afterId: 'c', type: 'crossfade', duration: 0.3 }],
        ...(join_ === 'videoFade' ? { fadeToBlack: { duration: 0.5, withSound: true } } : {}),
        audioTracks: kind === 'track' ? [loud] : [],
        videoOverlays: kind === 'track' ? [] : [over],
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
    }, { tone: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm'), kind, join_, end })
    const last = r.findLastIndex((level) => level > 0.03)
    // The steepest fall within 30 ms. A fade over 0.5 s falls by 0.06 there.
    let drop = 0
    for (let n = 60; n < r.length; n++) drop = Math.max(drop, r[n - 3] - r[n])
    console.log(`F ${info.project.name} ${kind} ${join_} ${end} ${ms} drop ${drop.toFixed(2)} ends ${(last / 100).toFixed(2)} tail ${r.slice(Math.max(0, last - 40), last + 4).filter((_, i) => i % 2 === 0).map((l) => l.toFixed(2)).join(' ')}`)
    expect(r.length).toBeGreaterThan(0)
  })
}
