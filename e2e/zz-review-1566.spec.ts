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
async function open(page: Page, timeline: TimelineState, over: object = {}, track: object = {}) {
  await page.goto('./')
  const file = await page.evaluate(async ({ timeline, files, over, track }) => {
    const { serializeProject } = (await import(
      /* @vite-ignore */ new URL('src/lib/projectFile.ts', document.baseURI).href
    )) as typeof import('../src/lib/projectFile')
    const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const media = new Map(files.map(({ id, mimeType, base64 }) => [id, { bytes: bytes(base64), mimeType }]))
    const clips = [
      { id: 'clip', name: 'clip.webm', duration: 6, url: '', kind: 'video' as const },
      { id: 'over', name: 'over.webm', duration: 5, url: '', kind: 'video' as const },
      { id: 'music', name: 'music.wav', duration: 20, url: '', kind: 'audio' as const },
    ]
    const saved = await serializeProject({ clips, failures: [] }, {
      ...timeline,
      audioTracks: [{ id: 'music', clipId: 'music', name: 'music', url: '', duration: 20, offset: 0, inPoint: 0, outPoint: 20, ...track }],
      videoOverlays: [{
        id: 'over', clipId: 'over', name: 'over', url: '', duration: 5, offset: 0, inPoint: 0, outPoint: 5,
        x: 0.6, y: 0.6, width: 0.3, height: 0.3, ...over,
      }],
    }, media)
    return btoa(Array.from(saved, (byte) => String.fromCharCode(byte)).join(''))
  }, {
    timeline, over, track,
    files: [
      { id: 'clip', mimeType: 'video/webm', base64: (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64') },
      { id: 'over', mimeType: 'video/webm', base64: (await readFile(join('e2e', 'fixtures', 'overlay-colours.webm'))).toString('base64') },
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


interface Frame { now: number; at: number; music: number; musicPlays: boolean; over: number; overPlays: boolean; shows: string }
async function watch(page: Page, seek: number) {
  const time = await page.evaluateHandle(() => Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!)
  if (seek > 0) await holdSeeks(page, seek)
  await time.evaluate((time) => {
    const slider = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
    const music = document.querySelector('audio')!, over = document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')!
    const seen = { frames: [] as Frame[], seeks: [] as string[] }
    Object.assign(window, { seen })
    for (const [name, element] of [['music', music], ['over', over]] as const) {
      Object.defineProperty(element, 'currentTime', { ...time, configurable: true, set(to: number) {
        seen.seeks.push(`${name}${element.paused ? ' (paused)' : ''} ${element.currentTime.toFixed(2)}>${to.toFixed(2)} @${Number(slider.value).toFixed(2)}`)
        time.set!.call(element, to)
      } })
    }
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
    const c = canvas.getContext('2d', { willReadFrequently: true })!
    const look = () => {
      requestAnimationFrame(look)
      if (document.querySelector('button[aria-label="Pause preview"]') === null) return
      setTimeout(() => {
        const card = document.querySelector('.preview-overlay-video:not(.preview-overlay-hidden)')
        let shows = '-'
        if (card) {
          c.clearRect(0, 0, 1, 1)
          for (const drawn of card.querySelectorAll<HTMLVideoElement | HTMLCanvasElement>('video, canvas')) {
            const { visibility, opacity } = getComputedStyle(drawn)
            if (visibility === 'hidden' || opacity === '0') continue
            const [w, h] = drawn instanceof HTMLVideoElement ? [drawn.videoWidth, drawn.videoHeight] : [drawn.width, drawn.height]
            if (w > 0 && h > 0) c.drawImage(drawn, w * 0.45, h * 0.45, w * 0.1, h * 0.1, 0, 0, 1, 1)
          }
          const [r, g, b] = c.getImageData(0, 0, 1, 1).data
          shows = (r > 90 ? 'r' : '') + (g > 60 ? 'g' : '') + (b > 90 ? 'b' : '') || 'k'
        }
        seen.frames.push({ now: performance.now() / 1000, at: Number(slider.value), music: music.currentTime, musicPlays: !music.paused, over: over.currentTime, overPlays: !over.paused, shows })
      })
    }
    look()
  })
}
const result = (page: Page) => page.evaluate(() => (window as unknown as { seen: { frames: Frame[]; seeks: string[] } }).seen)
async function toEnd(page: Page) {
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 60_000 })
}
/** Runs of the same colour and playing state: how long each. */
function runs(frames: Frame[]) {
  const out: string[] = []
  for (let i = 0; i < frames.length;) {
    let j = i
    while (j + 1 < frames.length && frames[j + 1].shows === frames[i].shows && frames[j + 1].overPlays === frames[i].overPlays && frames[j + 1].musicPlays === frames[i].musicPlays) j++
    const end = frames[Math.min(j + 1, frames.length - 1)]
    if (end.now - frames[i].now > 0.03) out.push(`${frames[i].shows}${frames[i].overPlays ? '' : ' over-stands'}${frames[i].musicPlays ? '' : ' music-stands'} ${(end.now - frames[i].now).toFixed(2)}s @${frames[i].at.toFixed(2)}-${end.at.toFixed(2)} over ${frames[i].over.toFixed(2)}-${end.over.toFixed(2)} music ${frames[i].music.toFixed(2)}-${end.music.toFixed(2)}`)
    i = j + 1
  }
  return out
}
const redaction = { id: 'r', left: 0, top: 0, width: 1, height: 1, style: 'solid' as const, color: '#0000ff' }
for (const { what, over, track, entries, rate } of [
  { what: 'A: overlay Out at the colour change, just after a cut', over: { outPoint: 1 }, entries: clips(3, 0.95) },
  { what: 'B: overlay with a Pause just after a cut', over: { remaps: [{ id: 'p', kind: 'pause', at: 1, hold: 0.5 }] }, entries: clips(3, 0.95) },
  { what: 'C: overlay in a 2x segment', over: { remaps: [{ id: 'p', kind: 'speed', start: 0.5, end: 3.5, factor: 2 }] }, entries: clips(3, 0.95) },
  { what: 'C2: raised overlay in a 2x segment (twin)', over: { volume: 2, remaps: [{ id: 'p', kind: 'speed', start: 0.5, end: 3.5, factor: 2 }] }, entries: clips(3, 0.95) },
  { what: 'D: redaction on green', over: { redactions: [{ ...redaction, start: 1, end: 2 }] }, entries: clips(3, 0.95) },
  { what: 'E: review 2x', over: {}, rate: '2', entries: clips(3, 1.5) },
  { what: 'F: review 0.5x', over: {}, rate: '0.5', entries: clips(3, 0.95) },
  { what: 'G: track and overlay start just after a cut', over: { offset: 1 }, track: { offset: 1 }, entries: clips(3, 0.95) },
  { what: 'H: raised music, raised overlay', over: { volume: 2 }, track: { volume: 2, cleanUpHz: 50 }, entries: clips(3, 0.95) },
] as { what: string; over: object; track?: object; entries: TimelineEntry[]; rate?: string }[]) {
  test(`probe ${what}`, async ({ page }) => {
    test.setTimeout(90_000)
    await open(page, { entries }, over, track)
    if (rate) await page.getByTestId('preview-review-speed').selectOption(rate)
    await watch(page, 1300)
    await toEnd(page)
    const { frames, seeks } = await result(page)
    console.log(`== ${what}\n${runs(frames).join('\n')}\nseeks: ${seeks.join('; ')}\nwaits: ${(await waitsForSeeks(page)).map((s) => s.toFixed(2))}`)
  })
}
test('probe I: seek back a little, pause and play, during the wait', async ({ page }) => {
  test.setTimeout(90_000)
  await open(page, { entries: clips(3, 1.8) })
  await watch(page, 1300)
  await page.getByRole('button', { name: 'Play preview' }).click()
  const slider = page.getByRole('slider', { name: 'Seek within sequence' })
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(1.75)
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Pause preview' }).click()
  await page.waitForTimeout(200)
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(3.55)
  await page.waitForTimeout(600)
  await slider.fill('3.4')
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 60_000 })
  const { frames, seeks } = await result(page)
  console.log(`== I\n${runs(frames).join('\n')}\nseeks: ${seeks.join('; ')}`)
})
test('probe J: Loop marked inside the slate after a clip that had still to catch up', async ({ page }) => {
  test.setTimeout(90_000)
  const slate: TimelineEntry = { id: '2', clipId: 'slate', name: 'Color slate', url: '', kind: 'slate', color: '#0000ff', duration: 3, inPoint: 0, outPoint: 3 }
  await open(page, { entries: [clip(0, 1.8), clip(1, 1.01), slate], transitions: crossfades(1, 0.01) })
  const slider = page.getByRole('slider', { name: 'Seek within sequence' })
  for (const [at, key] of [['0.5', 'i'], ['3', 'o']]) {
    await slider.fill(at)
    await page.evaluate(() => (document.activeElement as HTMLElement).blur())
    await page.keyboard.press(key)
  }
  await slider.fill('0.5')
  await page.getByRole('button', { name: 'Loop playback' }).click()
  await watch(page, 1300)
  await page.getByRole('button', { name: 'Play preview' }).click()
  await page.waitForTimeout(14_000)
  const { frames } = await result(page)
  const wraps = frames.flatMap((frame, i) => i > 0 && frame.at < frames[i - 1].at ? [`${frames[i - 1].at.toFixed(2)}>${frame.at.toFixed(2)}`] : [])
  console.log(`== J wraps: ${wraps.join(' ')}; furthest ${Math.max(...frames.map(({ at }) => at)).toFixed(2)}`)
})
