import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks, seeksHeld } from './holdSeeks'

/**
 * How long a track and an overlay are heard in an export (#1546): neither past
 * the Out point, where the sound that was trimmed away begins, nor the last of
 * them twice. Each is ahead of the video here as it ends, by some 0.15 s: the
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

for (const end of ['trimmed', 'untrimmed'] as const) {
  // The speed segment has the overlay's sound come through a twin in Firefox (#700).
  for (const kind of ['a track', 'an overlay', 'an overlay with a speed segment'] as const) {
    test(`${kind} that is ahead of the video, its end ${end}, is heard to its Out point and no longer (#1546)`, async ({ page }) => {
      await page.goto('./')
      await holdSeeks(page, SEEK_MS)
      const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
      const files = { tones: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm') }
      const heard = await page.evaluate(
        async ({ files, kind, duration, outPoint, plays }) => {
          const { exportTimeline } = (await import(
            /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
          )) as typeof import('../src/lib/exportVideo')
          const urlOf = (base64: string) =>
            URL.createObjectURL(
              new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }),
            )
          const silent = { clipId: 's', name: 's', url: urlOf(files.silent), kind: 'video', duration: 9.7 }
          const tones = { id: 't', clipId: 't', name: 't', url: urlOf(files.tones), duration, offset: 0.1, outPoint }
          const overlay = { ...tones, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 }
          // Not from its start on: an overlay that starts fast is now and then sought there (#1633).
          const fast = { id: 'f', kind: 'speed', start: 0.2, end: 2 * plays - 0.2, factor: 2 }
          const timeline = {
            entries: [
              { ...silent, id: 'a', inPoint: 0.8, outPoint: 1.3 },
              { ...silent, id: 'b', inPoint: 5, outPoint: 7 },
            ],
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
          return { low: secondsOf(500), high: secondsOf(2600) }
        },
        { files, kind, duration: FILE_ENDS, outPoint: end === 'trimmed' ? 2 : FILE_ENDS, plays: PLAYS },
      )
      expect(await seeksHeld(page)).toBeGreaterThan(0)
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
