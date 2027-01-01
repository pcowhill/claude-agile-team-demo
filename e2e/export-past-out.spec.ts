import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { holdSeeks, seeksHeld } from './holdSeeks'

/**
 * How long a track and an overlay are heard in an export (#1546): neither past
 * the Out point, where the sound that was trimmed away begins, nor the last of
 * them twice. And its fade-out ends with it. Each is ahead of the video here as it ends, by some 0.15 s: the
 * second clip's seek takes 0.65 s, and the first is on for 0.5 s only.
 *
 * `tone-changes.webm` has 500 Hz until 2 s, and 2600 Hz from there on:
 *
 *   ffmpeg -f lavfi -i "testsrc=size=160x90:rate=30:duration=5" \
 *     -f lavfi -i "aevalsrc='0.3*sin(2*PI*t*if(lt(t,2),500,2600))':s=48000:d=5" \
 *     -c:v libvpx -b:v 60k -g 30 -auto-alt-ref 0 -c:a libopus -b:a 48k tone-changes.webm
 */

const SEEK_MS = 650
/** The length of `tone-changes.webm`, as a browser reads it. */
const FILE_ENDS = 5.008
/** How long each of them plays, in seconds of the video. */
const PLAYS = 0.7

// The speed segment has the overlay's sound come through a twin in Firefox (#700).
const KINDS = ['a track', 'an overlay', 'an overlay with a speed segment'] as const
type Kind = (typeof KINDS)[number]
type End = 'trimmed' | 'untrimmed'

/**
 * Exports a video in which `kind` is ahead as it ends, and reads for how many
 * seconds each tone is heard, and the level every 10 ms, 1 being the file's.
 * `fade` is 0.5 s long and its own, or the video's, which then ends with it.
 */
async function exportAhead(page: Page, kind: Kind, end: End, fade?: 'own' | 'video') {
  await page.goto('./')
  await holdSeeks(page, SEEK_MS)
  const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const files = { tones: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm') }
  const heard = await page.evaluate(
    async ({ files, kind, duration, outPoint, plays, fade }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) =>
        URL.createObjectURL(
          new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }),
        )
      const silent = { clipId: 's', name: 's', url: urlOf(files.silent), kind: 'video', duration: 9.7 }
      const fadeOut = fade === 'own' ? 0.5 : undefined
      const tones = { id: 't', clipId: 't', name: 't', url: urlOf(files.tones), duration, offset: 0.1, outPoint, fadeOut }
      const overlay = { ...tones, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 }
      // Not from its start on: an overlay that starts fast is now and then sought there (#1633).
      const fast = { id: 'f', kind: 'speed', start: 0.2, end: 2 * plays - 0.2, factor: 2 }
      const timeline = {
        entries: [
          { ...silent, id: 'a', inPoint: 0.8, outPoint: 1.3 },
          { ...silent, id: 'b', inPoint: 5, outPoint: fade === 'video' ? 4.6 + plays : 7 },
        ],
        ...(fade === 'video' ? { fadeToBlack: { duration: 0.5, withSound: true } } : {}),
        audioTracks: kind === 'a track' ? [{ ...tones, inPoint: outPoint - plays }] : [],
        videoOverlays: {
          'a track': [],
          'an overlay': [{ ...overlay, inPoint: outPoint - plays }],
          'an overlay with a speed segment': [{ ...overlay, inPoint: outPoint - (2 * plays - 0.2), remaps: [fast] }],
        }[kind],
      }
      const file = await exportTimeline(timeline as unknown as Parameters<typeof exportTimeline>[0])
      const audio = new AudioContext({ sampleRate: 48000 })
      const samples = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      // For how many seconds `hz` is on: read over 10 ms, every 2 ms.
      const secondsOf = (hz: number) => {
        const size = 480
        const turn = 2 * Math.cos((2 * Math.PI * hz) / 48000)
        let on = 0
        for (let at = 0; at + size <= samples.length; at += 96) {
          let one = 0
          let two = 0
          for (let n = at; n < at + size; n++) [one, two] = [samples[n] + turn * one - two, one]
          const level = (2 * Math.sqrt(Math.max(0, one * one + two * two - turn * one * two))) / size
          if (level > 0.15) on++
        }
        return on * 0.002
      }
      const levels = Array.from({ length: Math.floor(samples.length / 480) }, (_, index) => {
        const part = samples.subarray(index * 480, (index + 1) * 480)
        return Math.sqrt((2 * part.reduce((sum, sample) => sum + sample * sample, 0)) / part.length) / 0.3
      })
      return { low: secondsOf(500), high: secondsOf(2600), levels }
    },
    { files, kind, duration: FILE_ENDS, outPoint: end === 'trimmed' ? 2 : FILE_ENDS, plays: PLAYS, fade },
  )
  expect(await seeksHeld(page)).toBeGreaterThan(0)
  return heard
}

for (const end of ['trimmed', 'untrimmed'] as const) {
  for (const kind of KINDS) {
    test(`${kind} that is ahead of the video, its end ${end}, is heard to its Out point and no longer (#1546)`, async ({ page }) => {
      const heard = await exportAhead(page, kind, end)
      const [kept, trimmed] = end === 'trimmed' ? [heard.low, heard.high] : [heard.high, heard.low]
      // Exactly 0. One is stopped at a frame of the video, which is every 0.017 s,
      // and the browser can be a few milliseconds in stopping it.
      expect(trimmed, 'seconds of what is trimmed away').toBeLessThan(0.05)
      // Exactly PLAYS. A reading is right to 0.01 s at each end, and in Firefox an
      // overlay with a speed segment can begin up to 0.08 s late (#1569).
      expect(kept, 'seconds of what is kept').toBeGreaterThan(PLAYS - 0.15)
      expect(kept, 'seconds of what is kept').toBeLessThan(PLAYS + 0.05)
    })
  }
}

// Its gain went by the video, so the fade still had 0.15 s to go as the sound
// ended, and broke off at a third of the volume.
for (const [kind, end, fade] of [
  ...KINDS.flatMap((kind) => (['trimmed', 'untrimmed'] as const).map((end) => [kind, end, 'own'] as const)),
  ['a track', 'trimmed', 'video'],
  ['an overlay', 'trimmed', 'video'],
] as const) {
  test(`${fade === 'own' ? 'the fade-out' : 'the fade to black with sound'} over ${kind} that is ahead of the video, its end ${end}, ends in silence (#1546)`, async ({ page }) => {
    const { levels } = await exportAhead(page, kind, end, fade)
    expect(Math.max(...levels)).toBeGreaterThan(0.9)
    // How loud it is 0.04 to 0.02 s before it is heard for the last time. It is
    // 0.08 in a fade of 0.5 s that is over as the sound ends, and a gain that
    // is set 0.05 s late on a busy machine makes it 0.18. Only the end
    // counts: on such a machine the wait can be longer than the 0.25 s that
    // the sound may play on for, and it stands for the rest of it.
    const last = levels.findLastIndex((level) => level > 0.02)
    const before = Math.max(...levels.slice(last - 4, last - 1))
    expect(before, levels.map((level) => level.toFixed(2)).join(' ')).toBeLessThan(0.25)
  })
}
