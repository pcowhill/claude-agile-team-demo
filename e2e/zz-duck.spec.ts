import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/** #1634's second review: when music comes back up at the end of a voice that lowers it, where the music is ahead of the video. Not to be merged. */
for (const ms of [0, 150, 650]) for (const kind of ['track', 'overlay'] as const) for (const join_ of ['cut', 'crossfade'] as const) for (const voice of ['after', 'across'] as const) {
  test(`duck ${kind} ${join_} ${voice} ${ms}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    await page.goto('./')
    if (ms > 0) await holdSeeks(page, ms)
    const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const r = await page.evaluate(async ({ tone, silent, kind, join_, voice }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const toneUrl = urlOf(tone), silentUrl = urlOf(silent)
      const quiet = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 's', name: 's', url: silentUrl, kind: 'video', duration: 9.7, inPoint, outPoint })
      // The music is 500 Hz, and plays from before the join. The voice is 2600 Hz.
      const music = { id: 'm', clipId: 't', name: 't', url: toneUrl, duration: 5.008, offset: 0.1, inPoint: 0, outPoint: 1.95 }
      const at = voice === 'after' ? 1.1 : 0.3
      const speech = { id: 'v', clipId: 't', name: 't', url: toneUrl, duration: 5.008, offset: at, inPoint: 2.5, outPoint: 2.5 + 1.6 - at, duck: true }
      const made = {
        entries: [quiet('a', 0.8, join_ === 'cut' ? 1.3 : 1.7), quiet('c', 5, 7)],
        transitions: join_ === 'cut' ? [] : [{ id: 'x', beforeId: 'a', afterId: 'c', type: 'crossfade', duration: 0.3 }],
        audioTracks: kind === 'track' ? [music, speech] : [speech],
        videoOverlays: kind === 'track' ? [] : [{ ...music, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 }],
      }
      const file = await exportTimeline(made as unknown as Parameters<typeof exportTimeline>[0])
      const audio = new AudioContext({ sampleRate: 48000 })
      const data = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      const levelsOf = (hz: number) => {
        const turn = 2 * Math.cos((2 * Math.PI * hz) / 48000)
        const levels: number[] = []
        for (let from = 0; from + 480 <= data.length; from += 480) {
          let one = 0, two = 0
          for (let n = from; n < from + 480; n++) [one, two] = [data[n] + turn * one - two, one]
          levels.push((2 * Math.sqrt(Math.max(0, one * one + two * two - turn * one * two))) / 480 / 0.3)
        }
        return levels
      }
      return { music: levelsOf(500), voice: levelsOf(2600) }
    }, { tone: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm'), kind, join_, voice })
    const last = r.voice.findLastIndex((level) => level > 0.5)
    const first = r.voice.findIndex((level) => level > 0.5)
    // How loud the music is in the voice's last 0.04 to 0.01 s, and for how long it is up while the voice is on. Right is 0.25 and 0.
    const end = Math.max(...r.music.slice(last - 4, last))
    const up = r.voice.filter((level, n) => level > 0.5 && n > first + 3 && n < last && r.music[n] > 0.35).length
    console.log(`D ${info.project.name} ${kind} ${join_} ${voice} ${ms} end ${end.toFixed(2)} up ${(up / 100).toFixed(2)} tail ${r.music.slice(last - 30, last + 30).filter((_, i) => i % 3 === 0).map((l) => l.toFixed(2)).join(' ')}`)
    expect(r.music.length).toBeGreaterThan(0)
  })
}
