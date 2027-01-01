import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/** #1546: how long what is trimmed away, 2600 Hz from 2 s on, is heard in an export after the Out point at 2 s. */
const KINDS = ['track', 'overlay', 'overlayFast', 'overlayFastEnd', 'cut', 'cutTwin', 'cutFast', 'transition', 'end', 'trackPause', 'plain', 'plainOverlay', 'trackWait', 'overlayWait', 'overlayFastWait', 'trackWhole', 'overlayWhole', 'overlayFastWhole'] as const

for (const ms of [0, 650, 720]) for (const kind of KINDS) {
  test(`past ${kind} ${ms}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    await page.goto('./')
    if (ms > 0) await holdSeeks(page, ms)
    const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const result = await page.evaluate(async ({ tone, silent, kind }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const toneUrl = urlOf(tone), silentUrl = urlOf(silent)
      // A track of its own file, as a WAV.
      const rate = 48000
      const samples = new Int16Array(5 * rate).map((_, n) => 0.3 * 32767 * Math.sin((2 * Math.PI * n * (n < 2 * rate ? 500 : 2600)) / rate))
      const head = new DataView(new ArrayBuffer(44))
      const text = (at: number, what: string) => [...what].forEach((char, i) => head.setUint8(at + i, char.charCodeAt(0)))
      text(0, 'RIFF'); head.setUint32(4, 36 + samples.byteLength, true); text(8, 'WAVEfmt '); head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true)
      head.setUint32(24, rate, true); head.setUint32(28, 2 * rate, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true); text(36, 'data'); head.setUint32(40, samples.byteLength, true)
      const wavUrl = URL.createObjectURL(new Blob([head, samples], { type: 'audio/wav' }))
      const quiet = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 's', name: 's', url: silentUrl, kind: 'video', duration: 9.7, inPoint, outPoint })
      const loud = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 't', name: 't', url: toneUrl, kind: 'video', duration: 5, inPoint, outPoint })
      const clips = [quiet('a', 0.8, 1.3), quiet('b', 3, 3.5), quiet('c', 5, 7)]
      const over = { offset: 0.1, x: 0.5, y: 0.5, width: 0.4, height: 0.4 }
      const made = {
        track: { entries: clips, audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: wavUrl, duration: 5, offset: 0.1, inPoint: 0.8, outPoint: 2 }] },
        trackPause: { entries: clips, remaps: [{ id: 'p', entryId: 'b', kind: 'pause', at: 0.2, hold: 0.3 }], audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: wavUrl, duration: 5, offset: 0.1, inPoint: 0.8, outPoint: 2 }] },
        plain: { entries: [quiet('a', 0.8, 3)], audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: wavUrl, duration: 5, offset: 0, inPoint: 1, outPoint: 2 }] },
        plainOverlay: { entries: [quiet('a', 0.8, 3)], videoOverlays: [{ ...loud('o', 1, 2), ...over, offset: 0 }] },
        trackWait: { entries: [quiet('a', 0.8, 1.3), quiet('c', 5, 7)], audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: wavUrl, duration: 5, offset: 0.1, inPoint: 1.3, outPoint: 2 }] },
        overlayWait: { entries: [quiet('a', 0.8, 1.3), quiet('c', 5, 7)], videoOverlays: [{ ...loud('o', 1.3, 2), ...over }] },
        overlayFastWait: { entries: [quiet('a', 0.8, 1.3), quiet('c', 5, 7)], videoOverlays: [{ ...loud('o', 0.6, 2), ...over, remaps: [{ id: 'r', kind: 'speed', start: 0, end: 1.4, factor: 2 }] }] },
        trackWhole: { entries: [quiet('a', 0.8, 1.3), quiet('c', 5, 7)], audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: wavUrl, duration: 5, offset: 0.1, inPoint: 4.3, outPoint: 5 }] },
        overlayWhole: { entries: [quiet('a', 0.8, 1.3), quiet('c', 5, 7)], videoOverlays: [{ ...loud('o', 4.3, 5), ...over }] },
        overlayFastWhole: { entries: [quiet('a', 0.8, 1.3), quiet('c', 5, 7)], videoOverlays: [{ ...loud('o', 3.6, 5), ...over, remaps: [{ id: 'r', kind: 'speed', start: 0, end: 1.4, factor: 2 }] }] },
        overlay: { entries: clips, videoOverlays: [{ ...loud('o', 0.8, 2), ...over }] },
        overlayFast: { entries: clips, videoOverlays: [{ ...loud('o', 0.2, 2), ...over, remaps: [{ id: 'r', kind: 'speed', start: 0, end: 1.2, factor: 2 }] }] },
        overlayFastEnd: { entries: clips, videoOverlays: [{ ...loud('o', 0.2, 2), ...over, remaps: [{ id: 'r', kind: 'speed', start: 0.6, end: 1.8, factor: 2 }] }] },
        cut: { entries: [quiet('a', 0.8, 1.3), loud('b', 0.8, 2), quiet('c', 5, 6)] },
        cutTwin: { entries: [quiet('a', 0.8, 1.3), loud('b', 0.8, 2), quiet('c', 5, 6)], remaps: [{ id: 'r', entryId: 'c', kind: 'speed', start: 0.5, end: 1, factor: 2 }] },
        cutFast: { entries: [quiet('a', 0.8, 1.3), loud('b', 0.2, 2), quiet('c', 5, 6)], remaps: [{ id: 'r', entryId: 'b', kind: 'speed', start: 0.6, end: 1.8, factor: 2 }] },
        transition: { entries: [quiet('a', 0.8, 1.3), loud('b', 0.8, 2), quiet('c', 5, 6)], transitions: [{ id: 'x', beforeId: 'b', afterId: 'c', type: 'crossfade', duration: 0.3 }] },
        end: { entries: [quiet('a', 0.8, 1.3), loud('b', 0.8, 2)] },
      }[kind]
      const file = await exportTimeline(made as unknown as Parameters<typeof exportTimeline>[0])
      const audio = new AudioContext({ sampleRate: 48000 })
      const buffer = await audio.decodeAudioData(await file.arrayBuffer())
      await audio.close()
      const data = buffer.getChannelData(0)
      // How much of `hz` each 10 ms holds, every 2 ms: 1 is the tone as it was made.
      const heard = (hz: number) => {
        const size = 480, hop = 96, coefficient = 2 * Math.cos((2 * Math.PI * hz) / 48000)
        const levels: number[] = []
        for (let at = 0; at + size <= data.length; at += hop) {
          let one = 0, two = 0
          for (let n = at; n < at + size; n++) { const now = data[n] + coefficient * one - two; two = one; one = now }
          levels.push((2 * Math.sqrt(Math.max(0, one * one + two * two - coefficient * one * two))) / size / 0.3)
        }
        return levels
      }
      const on = (levels: number[]) => levels.flatMap((level, index) => (level > 0.5 ? [index * 2] : []))
      return { kept: on(heard(500)), past: on(heard(2600)), fast: on(heard(1000)), pastFast: on(heard(5200)) }
    }, { tone: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm'), kind })
    console.log(`P ${info.project.name} ${kind} ${ms} past ${2 * result.past.length} pastFast ${2 * result.pastFast.length} kept ${2 * result.kept.length} fast ${2 * result.fast.length} from ${result.kept[0]} to ${result.kept.at(-1)} past at ${result.past[0] ?? '-'} to ${result.past.at(-1) ?? '-'}`)
    expect(result.kept.length + result.past.length).toBeGreaterThan(0)
  })
}
