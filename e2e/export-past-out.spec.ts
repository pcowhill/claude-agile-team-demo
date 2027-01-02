import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/**
 * The video's own fade to black with sound, over a track and an overlay that
 * are ahead of the video as it ends (#1546): it goes by where they are, as
 * their own fade-outs do. Each is ahead by some 0.15 s here: the second clip's
 * seek takes 0.65 s, and the first is on for 0.5 s only. What else becomes of
 * a sound that is ahead is in `export-every-sound.spec.ts`.
 *
 * `tone-changes.webm` has 500 Hz until 2 s, and 2600 Hz from there on:
 *
 *   ffmpeg -f lavfi -i "testsrc=size=160x90:rate=30:duration=5" \
 *     -f lavfi -i "aevalsrc='0.3*sin(2*PI*t*if(lt(t,2),500,2600))':s=48000:d=5" \
 *     -c:v libvpx -b:v 60k -g 30 -auto-alt-ref 0 -c:a libopus -b:a 48k tone-changes.webm
 */

const SEEK_MS = 650
/** How long each of them plays, in seconds of the video. */
const PLAYS = 0.7

/** Exports the video that fades with its sound, and reads the level every 10 ms, 1 being the file's, and by how much `kind` was ahead. */
async function exportFade(page: Page, kind: 'a track' | 'an overlay') {
  await page.goto('./')
  await holdSeeks(page, SEEK_MS)
  const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const files = { tones: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm') }
  return await page.evaluate(
    async ({ files, kind, plays }) => {
      const { exportTimeline } = (await import(
        /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
      )) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) =>
        URL.createObjectURL(
          new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }),
        )
      const silent = { clipId: 's', name: 's', url: urlOf(files.silent), kind: 'video', duration: 9.7 }
      const tones = { id: 't', clipId: 't', name: 't', url: urlOf(files.tones), duration: 5.008, offset: 0.1, inPoint: 2 - plays, outPoint: 2 }
      const timeline = {
        entries: [
          { ...silent, id: 'a', inPoint: 0.8, outPoint: 1.3 },
          { ...silent, id: 'b', inPoint: 5, outPoint: 4.6 + plays },
        ],
        fadeToBlack: { duration: 0.5, withSound: true },
        audioTracks: kind === 'a track' ? [tones] : [],
        videoOverlays: kind === 'an overlay' ? [{ ...tones, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 }] : [],
      }
      // By how many seconds the tone is ahead of the video, in each frame of the second clip in which it plays.
      const ahead: number[] = []
      const elements = new Set<HTMLMediaElement>()
      const { play } = HTMLMediaElement.prototype
      HTMLMediaElement.prototype.play = function () {
        if (this.src === tones.url) elements.add(this)
        return play.call(this)
      }
      const file = await exportTimeline(timeline as unknown as Parameters<typeof exportTimeline>[0], {
        onProgress: (fraction) => {
          const into = fraction * (0.1 + plays) - 0.1
          for (const { currentTime, paused, seeking } of elements) {
            if (into > 0.45 && !paused && !seeking) ahead.push(currentTime - tones.inPoint - into)
          }
        },
      })
      const audio = new AudioContext({ sampleRate: 48000 })
      const samples = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      const levels = Array.from({ length: Math.floor(samples.length / 480) }, (_, index) => {
        const part = samples.subarray(index * 480, (index + 1) * 480)
        return Math.sqrt((2 * part.reduce((sum, sample) => sum + sample * sample, 0)) / part.length) / 0.3
      })
      return { levels, ahead }
    },
    { files, kind, plays: PLAYS },
  )
}

// Its gain went by the video, so the fade still had 0.15 s to go as the sound
// ended, and broke off at a third of the volume.
for (const kind of ['a track', 'an overlay'] as const) {
  test(`the fade to black with sound over ${kind} that is ahead of the video ends in silence (#1546)`, async ({ page }) => {
    // A page that is held up for a moment can end the lead (#1652), so there are three tries.
    let levels: number[] = []
    let isAhead = false
    for (let tries = 0; tries < 3 && !isAhead; tries++) {
      const read = await exportFade(page, kind)
      levels = read.levels
      isAhead = read.ahead.length > 0 && Math.min(...read.ahead) > 0.05
      console.log(`ahead by ${read.ahead.map((seconds) => seconds.toFixed(2)).join(' ') || 'nothing'}`)
    }
    expect(isAhead, `whether ${kind} was ahead as the video ended, in one of three exports`).toBe(true)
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
