import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { TimelineEntry, TimelineState, TimelineTransition } from '../src/lib/timeline'
import type { VideoOverlay } from '../src/lib/videoOverlay'
import { holdSeeks, seeksHeld } from './holdSeeks'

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


// Not to be merged: measured for the review of #1567. A click on the slider, near where a transition begins, while the Preview plays.
for (const [length, transition] of [[3, 1]]) for (const off of [4]) for (const press of [-1, 0, 15, 30, 45, 60, 80]) test(`press ${press} ${off}`, async ({ page, browserName }) => {
  test.setTimeout(400_000)
  for (let k = 0; k < 5; k++) {
    await open(page, clips([
      { name: 'one', kind: 'video', from: 0, to: length, look: {} },
      { name: 'two', kind: 'video', from: 0, to: length, look: {} },
    ], transition))
    const total = 2 * length - transition
    await seekTo(page, 0)
    await page.getByRole('button', { name: 'Play preview' }).click()
    await page.waitForTimeout(400)
    const box = (await seek(page).boundingBox())!
    await page.evaluate(() => {
      const log: string[] = []
      Object.assign(window, { log })
      const t0 = performance.now()
      for (const name of ['loadstart', 'loadedmetadata', 'seeking', 'seeked', 'playing', 'pause']) document.addEventListener(name, (event) => {
        const v = event.target as HTMLVideoElement
        log.push(`${Math.round(performance.now() - t0)} ${name} ${[...document.querySelectorAll('.preview-frame video')].indexOf(v)} ${v.currentTime.toFixed(2)}`)
      }, true)
    })
    const thumb = 16
    const x = box.x + thumb / 2 + ((length - transition) / total) * (box.width - thumb) + off, y = box.y + box.height / 2
    // -1: let go exactly while the clip's file loads.
    if (press < 0) await page.evaluate(({ x, y }) => {
      const videos = [...document.querySelectorAll('.preview-frame video')]
      videos[1].addEventListener('loadstart', () => {
        document.querySelector('input[aria-label="Seek within sequence"]')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y }))
      }, { once: true })
    }, { x, y })
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.waitForTimeout(press < 0 ? 200 : press)
    if (press >= 0) await page.mouse.up()
    const values: number[] = []
    let shown = false
    for (let n = 0; n < 40; n++) {
      await page.waitForTimeout(250)
      values.push(Number(await seek(page).inputValue()))
      shown ||= (await page.getByTestId('preview-video-incoming-card').count()) > 0
      if (await page.getByRole('button', { name: 'Play preview' }).isVisible()) break
    }
    if (press < 0) await page.mouse.up()
    const log = await page.evaluate(() => (window as unknown as { log: string[] }).log)
    console.log(`@@ ${browserName} press ${press} #${k} ${values.at(-1)! >= total - 0.05 ? 'played on' : 'STUCK'} at ${values.at(-1)} of ${total}, transition shown ${shown}; from ${values[0]}; ${log.slice(0, 14).join(' | ')}`)
  }
})
