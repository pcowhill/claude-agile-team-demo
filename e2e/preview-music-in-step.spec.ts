import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { TimelineEntry, TimelineState } from '../src/lib/timeline'
import { holdSeeks, waitsForSeeks } from './holdSeeks'
import { tonesWav } from './previewSound'

type Page = import('@playwright/test').Page

/**
 * The Preview's playhead stands while it waits for a clip that is being
 * sought, and an audio track and an overlay play on. Each time that one was a
 * quarter of a second ahead it was sought back, so that the same quarter of a
 * second was heard again and again, for as long as the wait lasted (#1566). It
 * stands instead until the playhead is there. `export-music-in-step.spec.ts`
 * and `export-wait-sound.spec.ts` have the same for an export.
 */

const clip = (index: number, length: number): TimelineEntry => {
  const inPoint = index % 2 ? 0.5 : 3
  return { id: `${index}`, clipId: 'clip', name: 'clip', url: '', duration: 6, inPoint, outPoint: inPoint + length, muted: true }
}
const clips = (count: number, length: number) => Array.from({ length: count }, (_, index) => clip(index, length))
const crossfades = (...durations: number[]) => durations.map((duration, index) => (
  { beforeId: `${index}`, afterId: `${index + 1}`, type: 'crossfade', duration } as const))

/** Opens a project of `timeline`, with an audio track and an overlay with sound beside it from its start to its end. */
async function open(page: Page, timeline: TimelineState) {
  await page.goto('./')
  const file = await page.evaluate(async ({ timeline, files }) => {
    const { serializeProject } = (await import(
      /* @vite-ignore */ new URL('src/lib/projectFile.ts', document.baseURI).href
    )) as typeof import('../src/lib/projectFile')
    const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const media = new Map(files.map(({ id, mimeType, base64 }) => [id, { bytes: bytes(base64), mimeType }]))
    const clips = [
      { id: 'clip', name: 'clip.webm', duration: 6, url: '', kind: 'video' as const },
      { id: 'over', name: 'over.webm', duration: 10.5, url: '', kind: 'video' as const },
      { id: 'music', name: 'music.wav', duration: 20, url: '', kind: 'audio' as const },
    ]
    const saved = await serializeProject({ clips, failures: [] }, {
      ...timeline,
      audioTracks: [{ id: 'music', clipId: 'music', name: 'music', url: '', duration: 20, offset: 0, inPoint: 0, outPoint: 20 }],
      videoOverlays: [{
        id: 'over', clipId: 'over', name: 'over', url: '', duration: 10.5, offset: 0, inPoint: 0, outPoint: 10.5,
        x: 0.6, y: 0.6, width: 0.3, height: 0.3,
      }],
    }, media)
    return btoa(Array.from(saved, (byte) => String.fromCharCode(byte)).join(''))
  }, {
    timeline,
    files: [
      { id: 'clip', mimeType: 'video/webm', base64: (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64') },
      { id: 'over', mimeType: 'video/webm', base64: (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64') },
      { id: 'music', mimeType: 'audio/wav', base64: tonesWav([440], 0.1, 20).toString('base64') },
    ],
  })
  await page.getByTestId('project-file-input').setInputFiles([
    { name: 'music.bvep', mimeType: 'application/gzip', buffer: Buffer.from(file, 'base64') },
  ])
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll<HTMLMediaElement>('[data-testid="preview-video"], [data-testid="preview-overlay-0"], audio')]
      .filter(({ readyState, seeking }) => readyState >= 2 && !seeking).length,
  )).toBe(3)
}

/** What one frame of the page had. */
interface Frame {
  now: number
  /** The playhead, in seconds of the sequence, which the track and the overlay are on from its start. */
  at: number
  music: number
  overlay: number
  plays: boolean
}

/** Plays it all with each seek of a clip held back for `seek` ms, and the overlay's as they are. */
async function played(page: Page, seek: number): Promise<{ frames: Frame[]; back: string[] }> {
  const time = await page.evaluateHandle(() => Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!)
  if (seek > 0) await holdSeeks(page, seek)
  await time.evaluate((time) => {
    const slider = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
    const elements = { music: document.querySelector('audio')!, overlay: document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')! }
    const seen = { frames: [] as Frame[], back: [] as string[] }
    Object.assign(window, { seen })
    for (const [name, element] of Object.entries(elements)) {
      Object.defineProperty(element, 'currentTime', { ...time, configurable: true,
        set(to: number) {
          const from = element.currentTime
          if (!element.paused && to < from) seen.back.push(`${name} from ${from.toFixed(2)} to ${to.toFixed(2)}, at ${Number(slider.value).toFixed(2)}`)
          time.set!.call(element, to)
        },
      })
    }
    const look = () => {
      requestAnimationFrame(look)
      const plays = document.querySelector('button[aria-label="Pause preview"]') !== null
      if (plays) seen.frames.push({ now: performance.now() / 1000, at: Number(slider.value), music: elements.music.currentTime, overlay: elements.overlay.currentTime, plays: !elements.music.paused })
    }
    look()
  })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 60_000 })
  return page.evaluate(() => (window as unknown as { seen: { frames: Frame[]; back: string[] } }).seen)
}

for (const { what, timeline, seek } of [
  { what: '16 cuts', timeline: { entries: clips(17, 0.6) }, seek: 0 },
  { what: 'cuts to clips that take 1.3 s to seek', timeline: { entries: clips(3, 1.8) }, seek: 1300 },
  { what: 'transitions to clips that take 1.3 s to seek', timeline: { entries: clips(3, 2), transitions: crossfades(1, 1) }, seek: 1300 },
]) {
  test(`an audio track and an overlay play once in the Preview, over ${what} (#1566)`, async ({ page }) => {
    test.setTimeout(90_000)
    await open(page, timeline)
    const { frames, back } = await played(page, seek)
    const total = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
    // The overlay is put on its last picture as the play ends.
    const on = frames.filter(({ at }) => at < total - 0.1)
    const stood = on.at(-1)!.now - on[0].now - on.at(-1)!.at
    // It gets a frame further ahead than it may, and CI's Firefox has frames of 0.2 s at its cuts, and a clock that goes in steps.
    const frame = Math.max(...on.slice(1).map(({ now }, index) => now - on[index].now))
    const ends = Object.fromEntries((['music', 'overlay'] as const).map((name) => [name, {
      back: Math.max(...on.slice(1).map((frame, index) => on[index][name] - frame[name])),
      ahead: Math.max(...on.map((frame) => frame[name] - frame.at)),
      end: on.at(-1)![name] - on.at(-1)!.at,
    }]))
    console.log(`${what}: the playhead stood for ${stood.toFixed(2)} s, longest frame ${frame.toFixed(2)} s; ${JSON.stringify(ends)}; sought back ${back.length} times`)
    if (seek > 0) expect((await waitsForSeeks(page)).filter((seconds) => seconds > 1), 'the clips that were waited for').toHaveLength(3)
    expect(stood, 'seconds that the playhead stood').toBeGreaterThan(seek > 0 ? 3 : 0.25)
    expect(back, 'what was sought back as it played').toEqual([])
    for (const [name, { back, ahead, end }] of Object.entries(ends)) {
      expect(back, `seconds of the ${name} that came twice`).toBeLessThan(0.05)
      expect(ahead, `seconds that the ${name} was ahead`).toBeLessThan(0.25 + frame + 0.1)
      // 0.8 s and more after the last wait. Among the quick cuts there is always one just before.
      if (seek > 0) expect(Math.abs(end), `seconds between the ${name} and the playhead in the end`).toBeLessThan(0.15)
    }
  })
}

/**
 * The music was stopped as such a clip took over from a transition, until that
 * had caught up. The clip here is over before it has, and the music stayed off
 * through the slate that follows.
 */
test('the music plays on through a slate after a clip that had still to catch up (#1632)', async ({ page }) => {
  test.setTimeout(90_000)
  const slate: TimelineEntry = { id: '2', clipId: 'slate', name: 'Color slate', url: '', kind: 'slate', color: '#0000ff', duration: 3, inPoint: 0, outPoint: 3 }
  await open(page, { entries: [clip(0, 1.8), clip(1, 1.01), slate], transitions: crossfades(1, 0.01) })
  const { frames } = await played(page, 1300)
  const inSlate = frames.filter(({ at }) => at > 2.2 && at < 4.5)
  console.log(`slate, frames with music: ${inSlate.filter(({ plays }) => plays).length} of ${inSlate.length}`)
  expect((await waitsForSeeks(page)).filter((seconds) => seconds > 1), 'the clips that were waited for').toHaveLength(2)
  expect(inSlate.length).toBeGreaterThan(20)
  expect(inSlate.filter(({ plays }) => !plays), 'frames in the slate without music').toEqual([])
  expect(Math.max(...inSlate.map(({ at, music }) => Math.abs(music - at))), 'seconds between the music and the playhead').toBeLessThan(0.3)
})
