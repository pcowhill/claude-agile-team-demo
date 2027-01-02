import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { TimelineEntry, TimelineState, TimelineTransition } from '../src/lib/timeline'
import type { VideoOverlay } from '../src/lib/videoOverlay'
import { holdSeeks, waitsForSeeks } from './holdSeeks'
import { openPicture } from './pictureDisclosure'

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
    const seeking = { looks: 0 }
    Object.assign(window, { seen, seeking })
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
        if ([...document.querySelectorAll<HTMLVideoElement>('.preview-frame video')].some((video) => video.seeking)) seeking.looks++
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

/** In how many frames `watch` has looked while a clip was being sought, since the last time. `seenSince` has none of them where no layer was on. */
const looksWhileSeeking = (page: Page) =>
  page.evaluate(() => {
    const { seeking } = window as unknown as { seeking: { looks: number } }
    const { looks } = seeking
    seeking.looks = 0
    return looks
  })

/** Plays from there to the end, and returns what `watch` read. */
async function played(page: Page, from = 0): Promise<Seen[]> {
  await seekTo(page, from)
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

for (const [what, { pieces, timeline, moments }] of Object.entries(CASES)) {
  test(`the paused Preview shows nothing of the covered picture of ${what} (#1500)`, async ({ page }) => {
    test.setTimeout(240_000)
    const read = async (pieces: readonly Piece[]) => {
      await open(page, timeline(pieces))
      const reds: Record<string, number> = {}
      for (const [index, piece] of pieces.entries()) {
        for (const time of moments(index, index === pieces.length - 1)) {
          await seekTo(page, time)
          reds[`${index}: ${piece.name}, at ${time.toFixed(2)} s`] = (await onScreen(page)).red
        }
      }
      return Object.entries(reds)
    }
    // The measurement sees every picture where nothing covers it.
    expect((await read(bare(pieces))).filter(([, red]) => red < 100)).toEqual([])
    expect((await read(pieces)).filter(([, red]) => red > 10)).toEqual([])
  })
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

for (const [what, looks, length, project, step] of [
  ['a clip, over transitions', CLIP_LOOKS, LENGTH, (pieces: readonly Piece[]) => clips(pieces, OVERLAP), LENGTH - OVERLAP],
  ['a clip, over cuts', CLIP_LOOKS, 0.6, (pieces: readonly Piece[]) => clips(pieces), 0.6],
  ['an overlay, as it appears and leaves', OVERLAY_LOOKS, 0.6, (pieces: readonly Piece[]) => overlays(pieces, GAP), 0.6 + GAP],
] as const) {
  test(`no frame of the Preview shows a covered picture of ${what} (#1500)`, async ({ page }) => {
    test.setTimeout(180_000)
    // The measurement sees a still and a video where nothing covers them.
    await open(page, project(bare(covered({ plain: {} }, length))))
    await watch(page)
    const uncovered = await played(page)
    expect(uncovered.length).toBeGreaterThan(20)
    expect(uncovered.filter(isRed).length / uncovered.length).toBeGreaterThan(0.9)

    const pieces = covered(looks, length)
    await open(page, project(pieces))
    await watch(page)
    const seen = await played(page)
    // It read nearly all of them. Not each one: a slow machine in CI drew 15
    // frames a second, and stood still for a moment as it began to play. Each
    // is read in the paused Preview.
    const unread = pieces.filter((_, index) => seen.filter((frame) =>
      isBlue(frame) && frame.time > index * step + 0.1 && frame.time < index * step + length).length < 3)
    expect(found(seen, isRed)).toEqual({})
    expect(unread.length, unread.map(({ name }) => name).join(', ')).toBeLessThanOrEqual(pieces.length / 4)
  })
}

/** The looks whose picture is drawn in different ways, for what only a video can get wrong. */
const TIMED: Record<string, Look> = {
  plain: {},
  'with glitch': LOOKS['with glitch'],
  'with pixelate': LOOKS['with pixelate'],
  cropped: LOOKS.cropped,
}
const TIMED_CLIPS = { ...TIMED, 'with a blurred fill': CLIP_LOOKS['with a blurred fill'] }

/**
 * Red, the covered green and blue, once for each look. The region ends 0.02 s
 * before the green does, and the picture is held after that, on the last
 * green one (#1488).
 */
const timed = (looks: Record<string, Look>) => Object.entries(looks).map(([name, look]): Piece => ({
  name, kind: 'video', from: 1.4, to: 4.6, look, region: solid(2, 3.98, '#000000'), pauses: [{ at: 3.99, hold: 0.3 }],
}))

for (const [what, timeline] of [
  // The region starts in the transition that brings the clip in, and ends in the one after it.
  ['a clip, over transitions', clips(timed(TIMED_CLIPS), 0.7)],
  ['an overlay', overlays(timed(TIMED))],
] as const) {
  // A seek cues each overlay to its start while it is not on. In Firefox one
  // that was hidden meanwhile then began with a picture from later in its file,
  // in 92 of 180 plays (#1647). The first clip or overlay is on at 0.3 s.
  for (const { when, seeks, from } of [
    { when: 'as it opened', seeks: [], from: 0 },
    { when: 'after a seek', seeks: [0.05], from: 0 },
    { when: 'from inside it, after a seek', seeks: [0.05], from: 0.3 },
  ]) {
    test(`no frame of the Preview shows what a region covers for a part of ${what} and in a Pause at its end, played ${when} (#1500)`, async ({ page }) => {
      test.setTimeout(120_000)
      await open(page, timeline)
      await watch(page)
      for (const time of seeks) await seekTo(page, time)
      const seen = await played(page, from)
      expect(found(seen, isGreen)).toEqual({})
      expect(seen.filter(isRed).length).toBeGreaterThan(20)
      expect(seen.filter(isBlue).length).toBeGreaterThan(10)
    })
  }
}

// Review probe for #1666, not to be merged.
const PROBE: Record<string, Look> = {
  'in a circle, zoomed': { has: { shapeMask: { kind: 'ellipse' } }, zoomed: true },
  'small, in the corner': { has: { x: 0.95, y: 0.95, width: 0.05, height: 0.05 } as never },
  'turned': { has: { orientation: { rotation: 90 } } },
  'with a move': { has: { x: 0, y: 0, width: 0.3, height: 0.3, moves: [{ id: 'm', start: 0.2, glide: 0.5, x: 0.6, y: 0.6, width: 0.3, height: 0.3 }] } as never },
}
for (const flow of ['after a seek', 'after a jump while it plays', 'a second time', 'with another overlay over all of it, after a seek'] as const) {
  test(`review probe: no green of an overlay, played ${flow}`, async ({ page }) => {
    test.setTimeout(150_000)
    const timeline = overlays(timed(PROBE))
    if (flow.startsWith('with another')) {
      timeline.videoOverlays = [...timeline.videoOverlays!, {
        id: 'top', offset: 0, x: 0, y: 0, width: 1, height: 1,
        ...placed({ name: 'top', kind: 'still', from: 0, to: 15, look: {} }),
      } as VideoOverlay]
    }
    await open(page, timeline)
    await watch(page)
    await seekTo(page, 0.05)
    let seen: Seen[]
    if (flow === 'after a jump while it plays') {
      await seekTo(page, 0)
      await seenSince(page)
      await page.getByRole('button', { name: 'Play preview' }).click()
      await page.waitForTimeout(700)
      await seek(page).fill('3.3')
      await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 90_000 })
      seen = await seenSince(page)
    } else {
      seen = await played(page)
      if (flow === 'a second time') {
        expect(found(seen, isGreen), 'the first time').toEqual({})
        seen = await played(page)
      }
    }
    const green = found(seen, isGreen)
    console.log(`PROBE ${flow}: ${JSON.stringify(green)}, ${seen.length} readings, ${seen.filter(isRed).length} red, ${seen.filter(isBlue).length} blue`)
    expect(green).toEqual({})
    expect(seen.filter(isBlue).length).toBeGreaterThan(10)
  })
}

test('a jump of the playhead and a cut leave nothing of what a region covers (#1490, #1500)', async ({ page }) => {
  test.setTimeout(120_000)
  // The second clip has no region, and is the same video from where it is blue.
  await open(page, clips([
    { name: 'covered', kind: 'video', from: 1.4, to: 3, look: {}, region: solid(2, 4, '#000000') },
    { name: 'bare', kind: 'video', from: 4.2, to: 5.2, look: {} },
  ]))
  await watch(page)
  // Paused, from inside the region to before it, and to the other clip.
  for (let round = 0; round < 6; round++) {
    for (const to of [0.2, 2]) {
      await seekTo(page, 1.2)
      await seekTo(page, to)
    }
  }
  const paused = await seenSince(page)
  expect(paused.filter((frame) => isRed(frame) || isBlue(frame)).length).toBeGreaterThan(20)
  expect(found(paused, isGreen), 'paused').toEqual({})
  // Playing: over the cut, and back from inside the region to before it.
  for (let round = 0; round < 3; round++) {
    await seekTo(page, 1)
    await page.getByRole('button', { name: 'Play preview' }).click()
    await expect.poll(async () => Number(await seek(page).inputValue())).toBeGreaterThan(1.2)
    await seek(page).fill('0.1')
    await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 15_000 })
  }
  const playing = await seenSince(page)
  expect(playing.filter(isRed).length).toBeGreaterThan(20)
  expect(playing.filter(isBlue).length).toBeGreaterThan(20)
  expect(found(playing, isGreen), 'playing').toEqual({})
})

/**
 * At a cut and at a jump, both clips play in one element. Until the seek is
 * over it shows the clip before, whose redactions the next one does not have
 * (#1565). What is covered here is green, which is on nothing else.
 */
for (const { what, look, source } of [
  { what: 'the same file', look: 'plain', source: VIDEO },
  { what: 'the same file, with a blurred fill,', look: 'with a blurred fill', source: VIDEO },
  { what: 'another file', look: 'plain', source: TEN },
]) {
  test(`a cut and a jump to a clip of ${what} that is slow to seek show nothing of what the clip before covers (#1565)`, async ({ page }) => {
    test.setTimeout(120_000)
    await open(page, clips([
      { name: 'covered', kind: 'video', from: 2.2, to: 3.4, look: {}, region: solid(2, 4, '#000000') },
      { name: 'bare', kind: 'video', from: 4.1, to: 4.9, look: CLIP_LOOKS[look], source },
      { name: 'still', kind: 'still', from: 0, to: 0.5, look: {} },
      { name: 'bare again', kind: 'video', from: 4.1, to: 4.9, look: CLIP_LOOKS[look], source },
    ]))
    await holdSeeks(page)
    await watch(page)
    const seen = await played(page)
    const waits = await waitsForSeeks(page)
    expect(waits.filter((seconds) => seconds > 1).length, `as the play began, at the cut and after the still, of ${waits.join(', ')} s`).toBeGreaterThanOrEqual(3)
    expect(found(seen, isGreen)).toEqual({})
    expect(seen.filter((frame) => isBlue(frame) && frame.time > 1.3 && frame.time < 2).length).toBeGreaterThan(5)
    // Paused: to the next clip, over another on the way, and over a still.
    const jumps = [[1.6], [2.9, 1.6], [2.2, 2.9]]
    for (const jump of jumps) {
      await seek(page).fill('0.6')
      await page.waitForTimeout(1700)
      await seenSince(page)
      await looksWhileSeeking(page)
      for (const to of jump) {
        await seek(page).fill(String(to))
        await page.waitForTimeout(200)
      }
      await page.waitForTimeout(1700)
      const paused = await seenSince(page)
      expect(await looksWhileSeeking(page), `looks while it was sought, to ${jump.join(' and ')} s`).toBeGreaterThan(5)
      expect(found(paused, isGreen), `paused, to ${jump.join(' and ')} s`).toEqual({})
      expect(paused.slice(-5).filter(isBlue).length, `at ${jump.at(-1)} s`).toBeGreaterThan(0)
    }
  })
}

/** An edit cues the clip under the playhead anew, but not behind a still (#1582). */
test('a redaction that a clip is given while the playhead is on a still is on it until the next one shows (#1582)', async ({ page }) => {
  await open(page, clips([
    { name: 'covered', kind: 'video', from: 2.2, to: 3.4, look: {}, region: solid(2, 4, '#000000') },
    { name: 'still', kind: 'still', from: 0, to: 0.5, look: {} },
    { name: 'bare', kind: 'video', from: 4.1, to: 4.9, look: {} },
  ]))
  await openPicture(page, 'covered at position 1')
  await page.getByRole('button', { name: 'Remove redaction region 1 of covered at position 1' }).click()
  await seekTo(page, 0.6)
  await seekTo(page, 1.4)
  await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
  await expect(page.getByRole('button', { name: 'Remove redaction region 1 of covered at position 1' })).toBeVisible()
  await holdSeeks(page)
  await watch(page)
  await seek(page).fill('2')
  await page.waitForTimeout(2000)
  const seen = await seenSince(page)
  expect(await looksWhileSeeking(page), 'looks while it was sought').toBeGreaterThan(5)
  expect(found(seen, isGreen)).toEqual({})
  expect(seen.slice(-5).filter(isBlue).length).toBeGreaterThan(0)
})

/**
 * The clip that comes in uses the element that played the clip before the last
 * one. Until its seek is over, that one's picture is still on there (#1541).
 * The first clip ends well before the red does, so what it leaves is red.
 */
for (const { what, transition } of [
  { what: 'a transition', transition: 1 },
  { what: 'a transition that is over before a frame is drawn in it', transition: 0.001 },
]) {
  test(`${what} into a clip that is slow to seek shows nothing of an earlier clip (#1541)`, async ({ page }) => {
    test.setTimeout(120_000)
    await open(page, clips([
      { name: 'covered', kind: 'video', from: 0.2, to: 1.7, look: {}, region: solid(0, 6, '#000000') },
      { name: 'green', kind: 'video', from: 2.1, to: 3.9, look: {} },
      { name: 'blue', kind: 'video', from: 4.1, to: 5.8, look: {} },
    ], transition))
    await holdSeeks(page)
    await watch(page)
    const seen = await played(page)
    const waits = await waitsForSeeks(page)
    expect(waits.filter((seconds) => seconds > 1).length, `as the play began, and both clips that come in, of ${waits.join(', ')} s`).toBeGreaterThanOrEqual(3)
    expect(found(seen, isRed)).toEqual({})
    // Each of the others was on, up to where the video ends.
    expect(seen.filter(isGreen).length).toBeGreaterThan(20)
    expect(seen.filter((frame) => isBlue(frame) && frame.time > 5 - 2 * transition - 0.5).length).toBeGreaterThan(5)
    if (transition < 1) return

    // Paused, from the second clip into the transition to the third.
    await seekTo(page, 0.3)
    await page.getByRole('button', { name: 'Play preview' }).click()
    await expect.poll(async () => Number(await seek(page).inputValue()), { timeout: 15_000 }).toBeGreaterThan(1.55)
    await page.getByRole('button', { name: 'Pause preview' }).click()
    await seenSince(page)
    await looksWhileSeeking(page)
    await seekTo(page, 1.9)
    const paused = await seenSince(page)
    expect(paused.length).toBeGreaterThan(20)
    expect(await looksWhileSeeking(page), 'looks while it was sought').toBeGreaterThan(5)
    expect(found(paused, isRed), 'paused').toEqual({})
    expect(paused.slice(-10).some((frame) => frame.layer === 'preview-video-incoming-card' && isBlue(frame))).toBe(true)
  })
}

/**
 * A click on the slider near a transition seeks twice: as it is pressed, and
 * to the transition's start as it is let go. Where the clip that comes in is
 * still loading then, the second one is where that clip begins, and at 0 it
 * takes no seek. The Preview once waited for one for ever (#1567).
 */
for (const { what, from } of [{ what: 'from its start', from: 0 }, { what: 'trimmed', from: 2.1 }]) {
  test(`let go at a transition while the clip that comes in loads, ${what}, the Preview plays on through it (#1541)`, async ({ page }) => {
    await open(page, clips([
      { name: 'blue', kind: 'video', from: 4.1, to: 5.8, look: {} },
      { name: 'loads', kind: 'video', from, to: from + 1.7, look: {} },
    ], 1))
    await watch(page)
    await seekTo(page, 0)
    await page.getByRole('button', { name: 'Play preview' }).click()
    await page.evaluate(() => {
      const slider = document.querySelector('input[aria-label="Seek within sequence"]')!
      const letGo = () => {
        slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
        Object.assign(window, { letGoAt: (slider as HTMLInputElement).value })
      }
      document.querySelectorAll('.preview-frame video')[1].addEventListener('loadstart', letGo, { once: true })
    })
    // 0.05 s into the transition, which is from 0.7 s to 1.7 s of 2.4 s. The slider's thumb is 16 px wide.
    const box = (await seek(page).boundingBox())!
    await page.mouse.move(box.x + 8 + (0.75 / 2.4) * (box.width - 16), box.y + box.height / 2)
    await page.mouse.down()
    await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 15_000 })
    await page.mouse.up()
    expect(await page.evaluate(() => (window as unknown as { letGoAt?: string }).letGoAt)).toBeDefined()
    const incoming = (await seenSince(page)).filter(({ layer }) => layer === 'preview-video-incoming-card')
    expect(incoming.length).toBeGreaterThan(5)
    // The file begins red, which is trimmed away in the second case.
    if (from > 0) expect(found(incoming, isRed)).toEqual({})
  })
}

/** The last green picture, from 2.9 s or from 2 s, is on show to 3 s, for longer than its region. */
for (const { rate, source, end } of [
  { rate: 'ten pictures a second (#1500)', source: TEN, end: 2.92 },
  { rate: 'one picture a second (#1506)', source: ONE, end: 2.2 },
]) {
  for (const [what, timeline] of Object.entries({
    'a clip': (piece: Piece) => clips([piece]),
    'an overlay': (piece: Piece) => overlays([piece], 0),
  })) {
    const piece: Piece = { name: 'few', kind: 'video', source, from: 1.5, to: 3.5, look: {}, region: solid(2, end, '#000000') }
    test(`the Preview covers the last picture of a region of ${what} with ${rate}`, async ({ page }) => {
      await open(page, timeline(piece))
      await seekTo(page, 1.3)
      await seekTo(page, 0.2)
      expect((await onScreen(page)).red, 'before the region').toBeGreaterThan(120)
      await seekTo(page, 1.48)
      // Longer than a picture takes to come on.
      await page.waitForTimeout(600)
      expect((await onScreen(page)).green, 'at 2.98 s').toBeLessThanOrEqual(10)
      await watch(page)
      const seen = await played(page)
      expect(seen.filter(isRed).length).toBeGreaterThan(5)
      expect(found(seen, isGreen)).toEqual({})
    })

    if (source === TEN) continue
    // Above 2×, Firefox's number for a picture was taken for its time.
    test(`the Preview covers the last picture of a region of ${what} that plays at 8× (#1508)`, async ({ page }) => {
      const fast = { ...piece, to: 4.8, fast: { after: end, factor: 8 } }
      await open(page, timeline({ ...fast, region: undefined }))
      await watch(page)
      // The measurement sees that picture at 8×, where nothing covers it.
      expect((await played(page)).filter((frame) => isGreen(frame) && frame.time > end - 1.5).length).toBeGreaterThan(0)
      await open(page, timeline(fast))
      await watch(page)
      const seen = await played(page)
      expect(seen.filter(isRed).length).toBeGreaterThan(5)
      expect(found(seen, isGreen)).toEqual({})
    })
  }
}
