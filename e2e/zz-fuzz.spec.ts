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

/** Each look, as a still and as a video, one after the other; the first one as two of each. */
function covered(looks: Record<string, Look>, length: number): Piece[] {
  const piece = ([name, look]: [string, Look], kind: Kind): Piece => (
    { name: `${kind} ${name}`, kind, from: kind === 'still' ? 0 : 0.2, to: (kind === 'still' ? 0 : 0.2) + length, look, region: solid(0, 6, '#0000ff') })
  const [first, ...rest] = Object.entries(looks)
  return [piece(first, 'still'), piece(first, 'still'), piece(first, 'video'), piece(first, 'video'),
    ...rest.flatMap((look) => [piece(look, 'still'), piece(look, 'video')])]
}
const bare = (pieces: readonly Piece[]) => pieces.map((piece) => ({ ...piece, region: undefined }))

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


// Not to be merged: random clicks, seeks, pauses and Loop over transitions; then the Preview has to reach its end.
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const BLACK = solid(0, 6, '#000000')
const PIECES: Piece[] = [
  { name: 'covered', kind: 'video', from: 0.2, to: 1.7, look: {}, region: BLACK },
  { name: 'green', kind: 'video', from: 2.1, to: 3.9, look: {} },
  { name: 'blue', kind: 'video', from: 4.1, to: 5.8, look: {} },
  { name: 'covered from 0', kind: 'video', from: 0, to: 1.6, look: {}, region: BLACK },
  { name: 'other file', kind: 'video', from: 2.2, to: 3.8, look: {}, source: TEN },
  { name: 'other file, covered from 0', kind: 'video', from: 0, to: 1.8, look: {}, source: TEN, region: BLACK },
  { name: 'covered still', kind: 'still', from: 0, to: 1.5, look: {}, region: BLACK },
  { name: 'pause at start', kind: 'video', from: 2.1, to: 3.8, look: {}, pauses: [{ at: 2.1, hold: 0.4 }] },
  { name: 'pause at end', kind: 'video', from: 2.1, to: 3.8, look: {}, pauses: [{ at: 3.8, hold: 0.4 }] },
  { name: 'fast', kind: 'video', from: 2.1, to: 3.9, look: {}, fast: { after: 2.6, factor: 1.5 } },
  { name: 'to the file\'s end', kind: 'video', from: 4.2, to: 6, look: {} },
]
const CASES = [[1300, 2, 2, 22762], [1300, 1, 0, 25116],
  ...[0, 200, 1300].flatMap((hold) => Array.from({ length: 6 }, (_, seed) => [hold, seed, -1, 0]))]
for (const [hold, seed, first, salt] of CASES) test(`fuzz hold ${hold} seed ${seed} ${first}`, async ({ page, browserName }) => {
  const repeat = first < 0 ? Math.floor(Math.random() * 1e6) : first
  test.setTimeout(400_000)
  const random = rng(seed * 1000 + hold + repeat * 77_777 + salt)
  const pick = <T,>(of: readonly T[]) => of[Math.floor(random() * of.length)]
  const pieces = Array.from({ length: 4 }, () => pick(PIECES))
  const transition = pick([0.001, 0.3, 0.6, 0.6])
  const said = `${browserName} hold ${hold} seed ${seed}.${repeat} [${pieces.map(({ name }) => name).join(' > ')}] ${transition}`
  await open(page, clips(pieces, transition))
  await page.evaluate(() => {
    const log: string[] = []
    Object.assign(window, { log })
    const which = (v: HTMLVideoElement) => [...document.querySelectorAll('.preview-frame video')].indexOf(v)
    const say = (what: string, v: HTMLVideoElement) => {
      const { paused, seeking, readyState, currentTime, ended, error } = v
      if (which(v) >= 0) log.push(`${Math.round(performance.now())} ${which(v)} ${what} [t ${currentTime.toFixed(3)}${paused ? ' paused' : ''}${seeking ? ' seeking' : ''}${ended ? ' ended' : ''} rs${readyState}${error ? ' ERR ' + error.message : ''}]`)
    }
    Object.assign(window, { say })
    for (const name of ['loadstart', 'loadedmetadata', 'seeking', 'seeked', 'playing', 'play', 'pause', 'waiting', 'stalled', 'error', 'ended']) document.addEventListener(name, (event) => say(`(${name})`, event.target as HTMLVideoElement), true)
    const proto = HTMLMediaElement.prototype
    const time = Object.getOwnPropertyDescriptor(proto, 'currentTime')!
    Object.defineProperty(proto, 'currentTime', { ...time, set(v) { say(`native time=${v.toFixed(3)}`, this); time.set!.call(this, v) } })
    const { play, pause } = proto
    proto.play = function () { say('native play', this as HTMLVideoElement); return play.call(this).catch((e: Error) => { say(`play failed ${e.name}`, this as HTMLVideoElement); throw e }) }
    proto.pause = function () { say('native pause', this as HTMLVideoElement); pause.call(this) }
  })
  if (hold > 0) await holdSeeks(page, hold)
  await watch(page)
  const max = Number(await seek(page).getAttribute('max'))
  const playButton = page.getByRole('button', { name: 'Play preview' })
  const did: string[] = []
  const box = (await seek(page).boundingBox())!
  const press = async (time: number, ms: number) => {
    await page.mouse.move(box.x + 8 + (time / max) * (box.width - 16), box.y + box.height / 2)
    await page.mouse.down()
    if (ms > 0) await page.waitForTimeout(ms)
    await page.mouse.up()
  }
  let stuck = 0
  for (let round = 0; round < 3; round++) {
    for (let step = 0; step < 6; step++) {
      const what = pick(['click', 'click', 'fill', 'toggle', 'key', 'drag'])
      const time = Number((random() * max).toFixed(2))
      did.push(`${what} ${time}`)
      if (what === 'click') await press(time, pick([0, 0, 20, 60]))
      else if (what === 'fill') await seek(page).fill(String(time))
      else if (what === 'toggle') await page.getByRole('button', { name: /^(Play|Pause) preview$/ }).click()
      else if (what === 'key') { await seek(page).press(pick(['ArrowRight', 'ArrowLeft'])) }
      else {
        await page.mouse.move(box.x + 8 + (time / max) * (box.width - 16), box.y + box.height / 2)
        await page.mouse.down()
        await page.mouse.move(box.x + 8 + ((max - time) / max) * (box.width - 16), box.y + box.height / 2, { steps: 5 })
        await page.mouse.up()
      }
      await page.waitForTimeout(pick([0, 30, 200, 700]))
    }
    await page.mouse.move(5, 5)
    if (await playButton.isVisible()) await playButton.click()
    let last = -1
    let since = Date.now()
    while (!(await playButton.isVisible())) {
      const now = Number(await seek(page).inputValue())
      if (now !== last) { last = now; since = Date.now() }
      if (Date.now() - since > 9000) { stuck++; console.log('@@ LOG ' + (await page.evaluate(() => { const w = window as any; for (const v of document.querySelectorAll('.preview-frame video')) w.say('NOW', v); return w.log.slice(-70) as string[] })).join(' | ')); console.log(`@@ STUCK ${said} at ${now} of ${max} after ${did.join(', ')}`); break }
      await page.waitForTimeout(100)
    }
    if (stuck > 0) break
    const at = Number(await seek(page).inputValue())
    if (at < max - 0.05) { stuck++; console.log(`@@ STOPPED ${said} at ${at} of ${max} after ${did.join(', ')}`); break }
  }
  const incoming = (await seenSince(page)).filter(({ layer }) => layer === 'preview-video-incoming-card')
  const red = found(incoming, isRed)
  console.log(`@@ ${stuck > 0 ? 'HANG' : 'ok'} ${said}: incoming ${incoming.length}, red ${JSON.stringify(red)}`)
  expect.soft(red, did.join(', ')).toEqual({})
  expect(stuck, did.join(', ')).toBe(0)
})

test('ended', async ({ page, browserName }) => {
  await page.goto('./')
  const video = (await readFile(join('e2e', 'fixtures', VIDEO))).toString('base64')
  const read = await page.evaluate(async (video) => {
    const v = document.createElement('video')
    v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    v.muted = true
    await new Promise((r) => (v.onloadeddata = r))
    const out: string[] = []
    for (let k = 0; k < 20; k++) {
      v.currentTime = 5.8
      await v.play()
      await new Promise((r) => (v.onended = r))
      const before = v.ended
      v.currentTime = 1.2
      const at = v.ended
      v.play().catch(() => {})
      const after = v.ended
      let later = 0
      for (let n = 0; n < 5; n++) { await new Promise(requestAnimationFrame); if (v.ended) later++ }
      v.pause()
      out.push(`${before},${at},${after},${later}`)
    }
    return [...new Set(out)]
  }, video)
  console.log(`@@ ended ${browserName} ${read.join(' | ')}`)
})

for (const hold of [0, 200, 1300]) for (const transition of [0.001, 0.6]) test(`loop ${hold} ${transition}`, async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await open(page, clips([PIECES[0], PIECES[1], PIECES[2]], transition))
  if (hold > 0) await holdSeeks(page, hold)
  await watch(page)
  await page.getByRole('button', { name: /^Loop/ }).first().click()
  await page.getByRole('button', { name: 'Play preview' }).click()
  let wraps = 0, last = 0
  const until = Date.now() + (hold > 1000 ? 40_000 : 20_000)
  while (Date.now() < until) {
    const now = Number(await seek(page).inputValue())
    if (now < last - 2) wraps++
    last = now
    await page.waitForTimeout(50)
  }
  const incoming = (await seenSince(page)).filter(({ layer }) => layer === 'preview-video-incoming-card')
  console.log(`@@ loop ${browserName} ${hold} ${transition} wraps ${wraps} incoming ${incoming.length} red ${JSON.stringify(found(incoming, isRed))}`)
  expect(wraps).toBeGreaterThan(1)
})
