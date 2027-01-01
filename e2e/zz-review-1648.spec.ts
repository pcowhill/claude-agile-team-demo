import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { TimelineEntry, TimelineState, TimelineTransition } from '../src/lib/timeline'
import type { VideoOverlay } from '../src/lib/videoOverlay'
import { holdSeeks, seeksHeld } from './holdSeeks'
import { chooseEffect, chooseRowAction } from "./timelineRowMenu"
import { ADD_TEXT, chooseFromAddMenu } from "./timelineMenu"

type Page = import('@playwright/test').Page

/**
 * Every layer the Preview draws a redacted picture in, paused and on every
 * frame while it plays (#1500). It is what `redaction-every-pixel.spec.ts`
 * and `redaction-every-frame.spec.ts` are for the export (#1468): the
 * Preview draws with elements of its own, and it is where someone checks
 * that a thing is hidden.
 *
 * **A new way to draw a picture is added here too**: a look goes into
 * `LOOKS`, `CLIP_LOOKS` or `OVERLAY_LOOKS`.
 *
 * The projects are written as files and opened, since setting a hundred
 * things through the rows would take minutes. There are two kinds:
 * - **Covered.** Every picture is red and has a blue Solid over all of it
 *   for all of its time, so anything red is a picture without its
 *   redaction, whichever moment it is from.
 * - **Timed.** `trim-colours.webm` is red to 2 s, green to 4 s and blue from
 *   there, and a region covers exactly the green, so green is what a region
 *   let go of too early or came to too late.
 *
 * Paused, the screen itself is read. While it plays, a screenshot is too
 * slow, so each layer's elements are drawn over each other right after each
 * frame of the page. That does not see what CSS does to them, such as a
 * filter; the paused reading does.
 */

const VIDEO = 'trim-colours.webm'
/**
 * Ten pictures a second, as a webcam in poor light makes: red, green from 2 s and
 * blue from 3 s. Made with `ffmpeg -f lavfi -i "color=red:s=320x180:r=10:d=2[a];
 * color=lime:s=320x180:r=10:d=1[b];color=blue:s=320x180:r=10:d=2[c];
 * [a][b][c]concat=n=3" -c:v libvpx -pix_fmt yuv420p ten-a-second.webm`.
 */
const TEN = 'ten-a-second.webm'
/** One picture a second, the one from 2 s green (`redaction-every-frame.spec.ts` says how it was made). */
const ONE = 'one-a-second.webm'
type Kind = 'still' | 'video'

interface Look {
  /** What the clip or the overlay carries. */
  has?: Partial<TimelineEntry & VideoOverlay>
  zoomed?: boolean
  /** A picture effect, at its strongest. */
  effect?: string
}
const LOOKS: Record<string, Look> = {
  plain: {},
  coloured: { has: { colorAdjustments: { brightness: 130, saturation: 60 } } },
  'with glitch': { effect: 'glitch' },
  'with blur': { effect: 'blur' },
  'with chromatic aberration': { effect: 'chromatic-aberration' },
  'with pixelate': { effect: 'pixelate' },
  cropped: { has: { crop: { left: 0.13, right: 0.56 } } },
  'cropped, turned and zoomed, with glitch': {
    has: { crop: { left: 0.13, top: 0.07, right: 0.26 }, orientation: { rotation: 270 } }, zoomed: true, effect: 'glitch',
  },
}
const CLIP_LOOKS: Record<string, Look> = {
  ...LOOKS,
  'with a blurred fill': { has: { crop: { left: 0.13, right: 0.56 }, backgroundFill: { kind: 'blur' } } },
  'turned, with a blurred fill and pixelate': {
    has: { orientation: { rotation: 90 }, backgroundFill: { kind: 'blur' } }, effect: 'pixelate',
  },
}
const OVERLAY_LOOKS: Record<string, Look> = {
  ...LOOKS,
  'in a circle, zoomed, with blur': {
    has: { shapeMask: { kind: 'ellipse' } }, zoomed: true, effect: 'blur',
  },
}
/** A zoom for as long as `piece` lasts. */
const zoomOf = ({ from, to }: Piece) => ({
  start: 0, rampIn: 0.1, hold: to - from - 0.2, rampOut: 0.1, scale: 1.7, centerX: 0.31, centerY: 0.43,
})
/** The picture effect of `piece`, for as long as it lasts. Its strength is `open`'s to fill in. */
const effectOf = ({ from, to, look }: Piece) => ({ start: 0, end: to - from, type: look.effect!, params: {} })

/** A Solid over all of a picture, from `start` to `end` in its source. */
const solid = (start: number, end: number, color: string) => ({
  id: 'r', left: 0, top: 0, width: 1, height: 1, start, end, style: 'solid' as const, color,
})

/** A piece of a source: which one, from where to where. */
interface Piece {
  name: string
  kind: Kind
  from: number
  to: number
  look: Look
  region?: ReturnType<typeof solid>
  /** Pauses, in seconds of the source. */
  pauses?: { at: number; hold: number }[]
  /** From when in the source it plays faster, and by how much. */
  fast?: { after: number; factor: number }
  source?: string
}

const remapSpecs = ({ pauses = [], fast, from, to }: Piece) => [
  ...pauses.map(({ at, hold }, index) => ({ id: `p${index}`, kind: 'pause' as const, at: at - from, hold })),
  ...(fast === undefined ? [] : [{ id: 's', kind: 'speed' as const, start: fast.after - from, end: to - from, factor: fast.factor }]),
]

/** What a clip and an overlay of `piece` have in common. */
const placed = ({ name, kind, from, to, look, region, source = VIDEO }: Piece) => ({
  name, url: '', ...(kind === 'still'
    ? { clipId: 'still', kind: 'image' as const, duration: to - from, inPoint: 0, outPoint: to - from }
    : { clipId: source, duration: source === VIDEO ? 6 : 5, inPoint: from, outPoint: to }),
  ...look.has, ...(region === undefined ? {} : { redactions: [region] }),
})

/** `pieces` one after the other on the Video track, with a crossfade of `overlap` seconds between them. */
function clips(pieces: readonly Piece[], overlap = 0): TimelineState {
  const id = (index: number) => `e${index}`
  return {
    entries: pieces.map((piece, index) => ({ id: id(index), ...placed(piece) })),
    transitions: overlap === 0 ? [] : pieces.slice(1).map((_, index): TimelineTransition => (
      { beforeId: id(index), afterId: id(index + 1), type: 'crossfade', duration: overlap })),
    zooms: pieces.flatMap((piece, index) => (piece.look.zoomed ? [{ id: `z${index}`, entryId: id(index), ...zoomOf(piece) }] : [])),
    pictureEffects: pieces.flatMap((piece, index) =>
      piece.look.effect === undefined ? [] : [{ id: `f${index}`, entryId: id(index), ...effectOf(piece) }]),
    remaps: pieces.flatMap((piece, index) => remapSpecs(piece).map((remap) => ({ ...remap, id: `${remap.id}-${index}`, entryId: id(index) }))),
  }
}

/** `pieces` one after the other as overlays, each `gap` after the last, over a blue slate. */
function overlays(pieces: readonly Piece[], gap = 0.1): TimelineState {
  let offset = gap
  const videoOverlays = pieces.map((piece, index) => {
    const { look, from, to, pauses = [] } = piece
    const at = offset
    offset += to - from + pauses.reduce((sum, { hold }) => sum + hold, 0) + gap
    return {
      id: `o${index}`, offset: at, x: 0.1, y: 0.1, width: 0.8, height: 0.8, ...placed(piece),
      ...(look.zoomed ? { zooms: [{ id: 'z', ...zoomOf(piece) }] } : {}),
      ...(look.effect === undefined ? {} : { pictureEffects: [{ id: 'f', ...effectOf(piece) }] }),
      ...(remapSpecs(piece).length === 0 ? {} : { remaps: remapSpecs(piece) }),
    }
  })
  return {
    entries: [{
      id: 'base', clipId: 'slate', name: 'Color slate', url: '', kind: 'slate', color: '#0000ff',
      duration: offset, inPoint: 0, outPoint: offset,
    }],
    videoOverlays,
  }
}

/** Opens a project of `timeline`, with the media it can use, as a saved file of it would open. */
async function open(page: Page, timeline: TimelineState) {
  await page.goto('./')
  const file = await page.evaluate(async ({ timeline, videos }) => {
    const load = async <T>(path: string) => (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
    const { serializeProject } = await load<typeof import('../src/lib/projectFile')>('src/lib/projectFile.ts')
    const { pictureEffectRegistry } = await load<typeof import('../src/lib/pictureEffect')>('src/lib/pictureEffect.ts')
    if (!pictureEffectRegistry.list().some(({ id }) => id === 'glitch')) {
      (await load<{ activate(): void }>('src/plugins/visualEffects/index.ts')).activate()
    }
    const strongest = <T extends { type: string }>(effect: T) => ({
      ...effect,
      params: Object.fromEntries(pictureEffectRegistry.list().find(({ id }) => id === effect.type)!.params.map(({ key, max }) => [key, max])),
    })
    const filled = {
      ...timeline,
      pictureEffects: (timeline.pictureEffects ?? []).map(strongest),
      videoOverlays: (timeline.videoOverlays ?? []).map((overlay) => (
        overlay.pictureEffects === undefined ? overlay : { ...overlay, pictureEffects: overlay.pictureEffects.map(strongest) })),
    }
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const paint = canvas.getContext('2d')!
    paint.fillStyle = '#ff0000'
    paint.fillRect(0, 0, 320, 180)
    const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const media = new Map([
      ['still', { bytes: bytes(canvas.toDataURL().split(',')[1]), mimeType: 'image/png' }],
      ...Object.entries(videos).map(([name, { base64 }]) => [name, { bytes: bytes(base64), mimeType: 'video/webm' }] as const),
    ])
    const clips = [
      { id: 'still', name: 'red.png', duration: 0, url: '', kind: 'image' as const, width: 320, height: 180 },
      ...Object.entries(videos).map(([name, { duration }]) => ({ id: name, name, duration, url: '', kind: 'video' as const })),
    ]
    const saved = await serializeProject({ clips, failures: [] }, filled, media)
    return btoa(Array.from(saved, (byte) => String.fromCharCode(byte)).join(''))
  }, {
    timeline,
    videos: Object.fromEntries(await Promise.all([[VIDEO, 6], [TEN, 5], [ONE, 5]].map(async ([name, duration]) =>
      [name, { base64: (await readFile(join('e2e', 'fixtures', String(name)))).toString('base64'), duration: Number(duration) }] as const))),
  })
  await page.getByTestId('project-file-input').setInputFiles([
    { name: 'layers.bvep', mimeType: 'application/gzip', buffer: Buffer.from(file, 'base64') },
  ])
  await expect(page.getByRole('slider', { name: 'Seek within sequence' })).toBeVisible()
}

const seek = (page: Page) => page.getByRole('slider', { name: 'Seek within sequence' })

/** Moves the playhead while paused, and waits until the new picture and what lies on it have come on. */
async function seekTo(page: Page, time: number) {
  await seek(page).fill(String(Number(time.toFixed(2))))
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll<HTMLVideoElement>('.preview-frame video')].every((video) => !video.seeking && (video.src === '' || video.readyState >= 2)),
  )).toBe(true)
  // A `seeked` can come before its picture (#276).
  await page.waitForTimeout(100)
}

/** How much red and green the screen has: the most of each in any pixel of the Preview, off its border. */
async function onScreen(page: Page): Promise<{ red: number; green: number }> {
  const png = await page.getByTestId('preview-frame').screenshot()
  return await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth - 16
    canvas.height = image.naturalHeight - 16
    const context = canvas.getContext('2d')!
    context.drawImage(image, -8, -8)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let red = 0
    let green = 0
    for (let at = 0; at < data.length; at += 4) {
      red = Math.max(red, data[at])
      green = Math.max(green, data[at + 1])
    }
    return { red, green }
  }, png.toString('base64'))
}

/** What one frame of the page had on one layer. */
interface Seen {
  /** The playhead, in seconds. */
  time: number
  /** `picture`, or `backdrop` for the blurred copy behind it. */
  part: string
  /** The layer's card. */
  layer: string
  /** Its video's clock then, for whoever reads a failure. */
  clock: string
  r: number
  g: number
  b: number
}

/**
 * From here on, reads each layer after every frame of the page: its picture
 * with what lies on it, and the blurred copy behind it.
 */
async function watch(page: Page) {
  await page.evaluate(() => {
    const seen: Seen[] = []
    Object.assign(window, { seen })
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const slider = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
    const cards = '.preview-video:not(.preview-video-idle), .preview-overlay-video:not(.preview-overlay-hidden)'
    const loadedImages = () => new Set([...document.querySelectorAll('img')].filter((image) => image.complete && image.naturalWidth > 0))
    const frame = () => {
      requestAnimationFrame(frame)
      // An image that loads after this was not in this frame.
      const loaded = loadedImages()
      setTimeout(() => {
        for (const card of document.querySelectorAll<HTMLElement>(cards)) {
          const parts: Record<string, HTMLElement[]> = { backdrop: [], picture: [] }
          for (const drawn of card.querySelectorAll<HTMLElement>('img, video, canvas')) {
            const { visibility, opacity } = getComputedStyle(drawn)
            if (visibility === 'hidden' || opacity === '0') continue
            parts[drawn.classList.contains('preview-backfill') ? 'backdrop' : 'picture'].push(drawn)
          }
          const video = parts.picture.length === 0 ? null : card.querySelector('video')
          const clock = video === null ? '' : `, ${video.seeking ? 'seeking' : video.paused ? 'paused' : 'playing'} at ${video.currentTime.toFixed(3)}`
          for (const [part, elements] of Object.entries(parts)) {
            context.clearRect(0, 0, 1, 1)
            for (const drawn of elements as (HTMLImageElement | HTMLVideoElement | HTMLCanvasElement)[]) {
              if (drawn instanceof HTMLImageElement && !loaded.has(drawn)) continue
              const [width, height] = drawn instanceof HTMLVideoElement ? [drawn.videoWidth, drawn.videoHeight]
                : drawn instanceof HTMLImageElement ? [drawn.naturalWidth, drawn.naturalHeight] : [drawn.width, drawn.height]
              if (width > 0 && height > 0) context.drawImage(drawn, width * 0.45, height * 0.45, width * 0.1, height * 0.1, 0, 0, 1, 1)
            }
            const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
            if (a > 0) seen.push({ time: Number(slider.value), part, layer: card.dataset.testid ?? '', clock, r, g, b })
          }
        }
      })
    }
    frame()
  })
}

/** What `watch` has read since the last time. */
const seenSince = (page: Page) =>
  page.evaluate(() => (window as unknown as { seen: Seen[] }).seen.splice(0))

/** Plays from the start to the end, and returns what `watch` read. */
async function played(page: Page): Promise<Seen[]> {
  await seekTo(page, 0)
  await seenSince(page)
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 90_000 })
  return await seenSince(page)
}

/** Each look, as a still and as a video, one after the other; the first one as two of each. */
function covered(looks: Record<string, Look>, length: number): Piece[] {
  const piece = ([name, look]: [string, Look], kind: Kind): Piece => (
    { name: `${kind} ${name}`, kind, from: kind === 'still' ? 0 : 0.2, to: (kind === 'still' ? 0 : 0.2) + length, look, region: solid(0, 6, '#0000ff') })
  const [first, ...rest] = Object.entries(looks)
  return [piece(first, 'still'), piece(first, 'still'), piece(first, 'video'), piece(first, 'video'),
    ...rest.flatMap((look) => [piece(look, 'still'), piece(look, 'video')])]
}
const bare = (pieces: readonly Piece[]) => pieces.map((piece) => ({ ...piece, region: undefined }))

const LENGTH = 0.9
const OVERLAP = 0.3
const GAP = 0.1
const CASES = {
  'a clip, in every look and on both sides of a transition': {
    pieces: covered(CLIP_LOOKS, LENGTH),
    timeline: (pieces: readonly Piece[]) => clips(pieces, OVERLAP),
    // Alone, and as the transition out of it starts and ends.
    moments: (index: number, last: boolean) => (last ? [0.45] : [0.45, 0.65, 0.85]).map((at) => index * (LENGTH - OVERLAP) + at),
  },
  'an overlay, in every look': {
    pieces: covered(OVERLAY_LOOKS, 0.6),
    timeline: (pieces: readonly Piece[]) => overlays(pieces, GAP),
    moments: (index: number) => [GAP + index * (0.6 + GAP) + 0.3],
  },
}

const isRed = ({ r }: Seen) => r > 60
const isGreen = ({ g }: Seen) => g > 60
const isBlue = ({ b }: Seen) => b > 120

/** Where `seen` has a colour that has to be hidden: in which frames of which layer, up to ten of each. */
function found(seen: readonly Seen[], isBare: (frame: Seen) => boolean): Record<string, string> {
  const layers: Record<string, string[]> = {}
  for (const { layer, part, time, clock } of seen.filter(isBare)) (layers[`${layer}, ${part}`] ??= []).push(`${time} s${clock}`)
  return Object.fromEntries(Object.entries(layers).map(([where, frames]) =>
    [where, `${frames.length} frames: ${frames.slice(0, 10).join('; ')}`]))
}
const out = (o: unknown) => console.log('R1648 ' + JSON.stringify(o))
const play = (page: Page) => page.getByRole('button', { name: 'Play preview' }).click()
const pausePlay = (page: Page) => page.getByRole('button', { name: 'Pause preview' }).click()
const undo = (page: Page) => page.getByRole('button', { name: 'Undo last timeline edit' }).click()
const at = async (page: Page) => Number(await seek(page).inputValue())
async function field(page: Page, name: string, value: string) {
  const f = page.getByRole('spinbutton', { name, exact: true })
  await f.fill(value); await f.blur()
}
const green = (piece: Partial<Piece>): Piece => ({ name: 'timed', kind: 'video', from: 1.4, to: 4.6, look: {}, region: solid(2, 3.98, '#000000'), ...piece })

// A: pause and go on, again and again, over the moment the region begins.
for (const [what, timeline, upTo] of [
  ['overlay from 0', overlays([green({})], 0), 2.9],
  ['overlay from 0.1', overlays([green({})], 0.1), 2.9],
  ['transition', clips([green({ name: 'one' }), green({ name: 'two' })], 1.5), 4.4],
] as const) test(`A pause and resume: ${what}`, async ({ page }) => {
  test.setTimeout(120_000)
  await open(page, timeline)
  await watch(page)
  let bad = 0, rounds = 0
  for (let wait = 120; wait < 600; wait += 60) {
    await page.waitForTimeout(150)
    await play(page)
    await page.waitForTimeout(wait)
    if (await page.getByRole('button', { name: 'Pause preview' }).count() === 0) break
    await pausePlay(page)
    await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible()
    rounds++
    if (await at(page) > upTo) break
  }
  const seen = await seenSince(page)
  const f = found(seen, isGreen)
  bad = Object.keys(f).length
  out({ A: what, rounds, bad, f, frames: seen.length, red: seen.filter(isRed).length })
})

// B: edits with slow seeks, and with quick ones.
for (const hold of [0, 600]) test(`B edits at ${hold}`, async ({ page }) => {
  test.setTimeout(120_000)
  await open(page, overlays([green({})], 0))
  await seekTo(page, 2.8)
  if (hold > 0) await holdSeeks(page, hold)
  await watch(page)
  const O = 'overlay timed at position 1'
  const names = await page.getByRole('spinbutton').evaluateAll((e) => e.map((x) => x.getAttribute('aria-label')))
  const name = (p: RegExp) => names.find((n) => p.test(n ?? '') && /overlay/.test(n ?? ''))!
  const settle = () => page.waitForTimeout(hold + 400)
  for (const [what, edit] of [
    ['speed', () => chooseEffect(page, O, 'Speed segment')],
    ['start', () => field(page, name(/^Start time/), '1')],
    ['in', () => field(page, name(/^Trim in/), '0.5')],
  ] as const) {
    await edit(); await settle()
    const a = await page.evaluate(() => document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')?.currentTime)
    await undo(page); await settle()
    const b = await page.evaluate(() => document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')?.currentTime)
    const seen = await seenSince(page)
    out({ B: what, hold, a, b, f: found(seen, isGreen), frames: seen.length })
  }
})

// C: inside a transition, edits of the clip that comes in, slow and quick.
for (const hold of [0, 600]) test(`C transition edits at ${hold}`, async ({ page }) => {
  test.setTimeout(120_000)
  await open(page, clips([green({ name: 'one', from: 4.1, to: 5.9, region: undefined }), green({ name: 'two' })], 1.2))
  await seekTo(page, 1.5)
  if (hold > 0) await holdSeeks(page, hold)
  await watch(page)
  const names = await page.getByRole('spinbutton').evaluateAll((e) => e.map((x) => x.getAttribute('aria-label')))
  const name = (p: RegExp) => names.find((n) => p.test(n ?? ''))!
  const settle = () => page.waitForTimeout(hold + 400)
  const where = () => page.evaluate(() => [...document.querySelectorAll<HTMLVideoElement>('.preview-frame video')].map((v) => `${v.dataset.testid}:${v.currentTime.toFixed(2)}`).join(' '))
  for (const [what, edit] of [
    ['text', () => chooseFromAddMenu(page, ADD_TEXT)],
    ['in of two to green', () => field(page, name(/^Trim in point of two/), '2')],
    ['in of two to red', () => field(page, name(/^Trim in point of two/), '0.2')],
    ['out of one', () => field(page, name(/^Trim out point of one/), '5.7')],
  ] as const) {
    await edit(); await settle(); const a = await where()
    await undo(page); await settle(); const b = await where()
    const seen = await seenSince(page)
    out({ C: what, hold, a, b, f: found(seen, isGreen), incoming: seen.filter((s) => s.layer.includes('incoming')).length, frames: seen.length })
  }
  // Edit while it plays, inside the transition.
  await seekTo(page, 0.5); await page.waitForTimeout(hold * 2)
  await play(page)
  await expect.poll(() => at(page)).toBeGreaterThan(0.9)
  await chooseFromAddMenu(page, ADD_TEXT); await settle()
  const t = await at(page); const edited = await where()
  await seekTo(page, 0); await settle(); await seek(page).fill(String(t)); await settle()
  out({ C: 'edit while playing', hold, t, edited, sought: await where(), f: found(await seenSince(page), isGreen) })
})

// D: what a pause does to the overlay, with sound and a base video.
test('D pause', async ({ page }) => {
  await open(page, { ...clips([green({ name: 'base', region: undefined, from: 0, to: 6 })]), videoOverlays: overlays([green({ from: 0, to: 6, region: undefined })], 0).videoOverlays })
  const rows: unknown[] = []
  for (const wait of [300, 500, 700, 900]) {
    await play(page); await page.waitForTimeout(wait)
    const r = await page.evaluate(async () => {
      const o = document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')!, v = document.querySelector<HTMLVideoElement>('[data-testid="preview-video"]')!
      const s = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
      document.querySelector<HTMLButtonElement>('button[aria-label="Pause preview"]')!.click()
      const before = o.currentTime, base = v.currentTime
      await new Promise((r) => setTimeout(r, 500))
      return { before, base, after: o.currentTime, baseAfter: v.currentTime, playhead: Number(s.value) }
    })
    rows.push(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Number(v.toFixed(3))])))
  }
  out({ D: rows })
})
