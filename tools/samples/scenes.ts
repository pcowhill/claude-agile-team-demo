import { textWidth } from './bitmapFont.ts'
import { ease, mix, Raster, textHeight } from './raster.ts'
import type { Rgb } from './raster.ts'
import { SAMPLE_RATE } from '../sounds/recipes.ts'

/**
 * The Sample media set (#1305, as the customer approved it on #1301): three
 * clips and two stills, each drawn frame by frame in code. A clip is a
 * function from time to a frame; the generator (`generateSamples.ts`) calls
 * it once per frame and hands the frames to FFmpeg.
 */

/** Every sample clip's frame size and rate. */
export const CLIP_WIDTH = 1280
export const CLIP_HEIGHT = 720
export const FPS = 30

export interface SampleClip {
  id: string
  name: string
  seconds: number
  /** Draws the frame at `t` seconds into `frame`, which holds the previous frame's pixels. */
  draw: (frame: Raster, t: number) => void
  /** Mono samples in −1…1 at `SAMPLE_RATE`, for a clip with sound. */
  audio?: () => Float32Array
}

export interface SampleImage {
  id: string
  name: string
  render: () => Raster
}

// ---------------------------------------------------------------- Screen demo

const BLUE: Rgb = [59, 124, 255]
const INK: Rgb = [33, 37, 46]
const MUTED: Rgb = [107, 114, 128]
const WHITE: Rgb = [255, 255, 255]

const WINDOW = { x: 140, y: 70, width: 1000, height: 580 }
const TITLE_BAR = 44
const SIDEBAR_WIDTH = 240
const SIDEBAR_ITEMS = ['INBOX', 'DRAFTS', 'IDEAS', 'ARCHIVE']
const itemTop = (index: number) => WINDOW.y + TITLE_BAR + 36 + index * 48
const FIELD = { x: 432, y: 250, width: 656, height: 60 }
const SAVE = { x: 960, y: 562, width: 128, height: 48 }
const TYPED = 'THIS CLIP IS MADE FOR ZOOMS.'
const TYPING_START = 5.3
const KEY_SECONDS = 0.25
/** Where the pointer is at each moment; it eases from one to the next. */
const POINTER_PATH: readonly (readonly [number, number, number])[] = [
  [0, 980, 520],
  [0.6, 980, 520],
  [2.6, 236, itemTop(2) + 8],
  [3.4, 236, itemTop(2) + 8],
  [4.8, 620, FIELD.y + 32],
  [5.4, 620, FIELD.y + 32],
  [6.2, 760, 360],
  [12.6, 760, 360],
  [14.4, SAVE.x + 64, SAVE.y + 26],
  [15.2, SAVE.x + 64, SAVE.y + 26],
  [17.2, 700, 440],
  [17.6, 700, 440],
  [19.4, 540, 480],
  [20, 540, 480],
]
const CLICKS = [2.8, 5, 14.8]

/** The pointer's tip at `t` seconds. */
export function pointerAt(t: number): [number, number] {
  for (let index = 1; index < POINTER_PATH.length; index++) {
    const [end, x1, y1] = POINTER_PATH[index]
    if (t <= end) {
      const [start, x0, y0] = POINTER_PATH[index - 1]
      const u = ease(t, start, end)
      return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u]
    }
  }
  const [, x, y] = POINTER_PATH[POINTER_PATH.length - 1]
  return [x, y]
}

/** How much of `TYPED` shows at `t` seconds. */
export const typedAt = (t: number) =>
  t < TYPING_START ? '' : TYPED.slice(0, Math.min(TYPED.length, Math.floor((t - TYPING_START) / KEY_SECONDS) + 1))

/** The still parts of the screen demo: the desktop and the window's frame. */
function screenBackdrop(): Raster {
  const base = new Raster(CLIP_WIDTH, CLIP_HEIGHT)
  const top: Rgb = [47, 59, 82]
  const bottom: Rgb = [29, 37, 53]
  base.paint((_x, y) => mix(top, bottom, y / CLIP_HEIGHT))
  const { x, y, width, height } = WINDOW
  base.roundedRect(x + width / 2, y + height / 2 + 8, width + 16, height + 16, 18, [0, 0, 0], 0.3)
  base.roundedRect(x + width / 2, y + height / 2, width, height, 10, [247, 248, 250])
  base.roundedRect(x + width / 2, y + TITLE_BAR / 2 + 8, width, TITLE_BAR + 16, 10, [228, 231, 236])
  base.rect(x, y + TITLE_BAR, width, 16, [247, 248, 250])
  base.rect(x, y + TITLE_BAR, SIDEBAR_WIDTH, height - TITLE_BAR - 10, [236, 239, 244])
  base.roundedRect(x + SIDEBAR_WIDTH / 2, y + height - 20, SIDEBAR_WIDTH, 40, 10, [236, 239, 244])
  base.rect(x + SIDEBAR_WIDTH - 20, y + height - 40, 20, 40, [236, 239, 244])
  const dots: readonly Rgb[] = [[237, 106, 94], [245, 191, 79], [98, 197, 84]]
  dots.forEach((colour, index) => base.circle(x + 26 + index * 24, y + TITLE_BAR / 2, 7, colour))
  const title = 'SAMPLE NOTES'
  base.text(title, x + (width - textWidth(title, 2)) / 2, y + (TITLE_BAR - textHeight(2)) / 2, 2, MUTED)
  base.text('NEW NOTE', 432, 150, 4, INK)
  base.text('TYPE BELOW, THEN SAVE.', 432, 202, 2, MUTED)
  base.text('DETAILS', 432, 350, 2, MUTED)
  base.text('PHONE: 555-0100', 432, 384, 3, INK)
  base.text('CODE: 7G4-K2P-9QX', 432, 426, 3, INK)
  base.text('DUE: FRIDAY', 432, 468, 3, INK)
  return base
}

/** The arrow pointer, its tip at (x, y): a white edge round a black arrow. */
function drawPointer(frame: Raster, x: number, y: number): void {
  const arrow: [number, number][] = [
    [0, 0],
    [0, 24],
    [6.5, 18.5],
    [10.5, 27.5],
    [14.5, 25.5],
    [10.5, 17],
    [18, 17],
  ]
  const outline = arrow.map(([px, py]): [number, number] => [x + px * 1.12 - 1.6, y + py * 1.12 - 2])
  frame.polygon(outline, WHITE)
  frame.polygon(
    arrow.map(([px, py]): [number, number] => [x + px, y + py]),
    [16, 16, 16],
  )
}

let screenBase: Raster | undefined

function drawScreenDemo(frame: Raster, t: number): void {
  screenBase ??= screenBackdrop()
  frame.pixels.set(screenBase.pixels)

  // The sidebar: Inbox is selected until the first click selects Ideas.
  const selected = t >= CLICKS[0] ? 2 : 0
  SIDEBAR_ITEMS.forEach((item, index) => {
    const top = itemTop(index)
    if (index === selected) frame.roundedRect(WINDOW.x + SIDEBAR_WIDTH / 2, top + 7, SIDEBAR_WIDTH - 24, 36, 6, [214, 228, 255])
    frame.text(item, WINDOW.x + 32, top, 2, index === selected ? BLUE : INK)
  })

  // The text field, focused by the second click, and the typing.
  const focused = t >= CLICKS[1]
  frame.roundedRect(FIELD.x + FIELD.width / 2, FIELD.y + FIELD.height / 2, FIELD.width, FIELD.height, 6, focused ? BLUE : [195, 201, 212])
  frame.roundedRect(FIELD.x + FIELD.width / 2, FIELD.y + FIELD.height / 2, FIELD.width - 4, FIELD.height - 4, 5, WHITE)
  const typed = typedAt(t)
  frame.text(typed, FIELD.x + 16, FIELD.y + 20, 3, INK)
  const typing = t >= TYPING_START && t < TYPING_START + TYPED.length * KEY_SECONDS
  if (focused && (typing || (t * 2) % 1 < 0.5)) {
    frame.rect(FIELD.x + 16 + textWidth(typed, 3) + (typed === '' ? 0 : 4), FIELD.y + 16, 3, 28, INK)
  }

  // Save, pressed for a moment by the third click, then the note's toast.
  const pressed = t >= CLICKS[2] && t < CLICKS[2] + 0.2
  frame.roundedRect(SAVE.x + SAVE.width / 2, SAVE.y + SAVE.height / 2, SAVE.width, SAVE.height, 8, pressed ? [36, 92, 204] : BLUE)
  frame.text('SAVE', SAVE.x + (SAVE.width - textWidth('SAVE', 2)) / 2, SAVE.y + 17, 2, WHITE)
  const toast = Math.min(ease(t, CLICKS[2] + 0.3, CLICKS[2] + 0.6), 1 - ease(t, 18.4, 18.8))
  if (toast > 0) {
    const label = 'NOTE SAVED'
    const width = textWidth(label, 2) + 48
    frame.roundedRect(640, 604, width, 40, 8, INK, 0.92 * toast)
    frame.text(label, 640 - textWidth(label, 2) / 2, 597, 2, WHITE, toast)
  }

  // Each click shows as a ring growing from the pointer's tip.
  const [x, y] = pointerAt(t)
  for (const click of CLICKS) {
    const u = (t - click) / 0.4
    if (u >= 0 && u <= 1) frame.ring(x, y, 6 + 28 * u, 4, BLUE, 0.7 * (1 - u))
  }
  drawPointer(frame, x, y)
}

// ------------------------------------------------------------- Moving shapes

interface Drifter {
  kind: 'circle' | 'square' | 'ring'
  size: number
  x: number
  y: number
  vx: number
  vy: number
  spin: number
  colour: Rgb
}

const DRIFTERS: readonly Drifter[] = [
  { kind: 'circle', size: 180, x: 200, y: 160, vx: 70, vy: 40, spin: 0, colour: [255, 196, 87] },
  { kind: 'square', size: 150, x: 900, y: 220, vx: -55, vy: 65, spin: 0.6, colour: [84, 214, 186] },
  { kind: 'ring', size: 200, x: 640, y: 520, vx: 45, vy: -50, spin: 0, colour: [255, 255, 255] },
  { kind: 'circle', size: 90, x: 1100, y: 560, vx: -90, vy: -35, spin: 0, colour: [255, 112, 150] },
  { kind: 'square', size: 100, x: 380, y: 560, vx: 80, vy: -70, spin: -0.9, colour: [130, 170, 255] },
  { kind: 'circle', size: 120, x: 560, y: 120, vx: -40, vy: 55, spin: 0, colour: [180, 255, 120] },
]

/** `value` folded back and forth between `low` and `high`, as a shape bouncing off the frame's edges. */
export function bounce(value: number, low: number, high: number): number {
  const span = high - low
  const folded = (((value - low) % (2 * span)) + 2 * span) % (2 * span)
  return low + (folded <= span ? folded : 2 * span - folded)
}

function drawMovingShapes(frame: Raster, t: number): void {
  // A diagonal gradient whose colours drift over the clip.
  const phase = Math.sin((2 * Math.PI * t) / 15)
  const from = mix([58, 28, 113], [29, 59, 110], 0.5 + 0.5 * phase)
  const to = mix([215, 109, 119], [255, 175, 123], 0.5 - 0.5 * phase)
  const span = CLIP_WIDTH + CLIP_HEIGHT
  const ramp = Array.from({ length: span }, (_, s) => mix(from, to, s / span))
  frame.paint((x, y) => ramp[x + y])
  for (const shape of DRIFTERS) {
    const half = shape.size / 2
    const x = bounce(shape.x + shape.vx * t, half, CLIP_WIDTH - half)
    const y = bounce(shape.y + shape.vy * t, half, CLIP_HEIGHT - half)
    if (shape.kind === 'circle') frame.circle(x, y, half, shape.colour, 0.85)
    else if (shape.kind === 'ring') frame.ring(x, y, half - 10, 20, shape.colour, 0.8)
    else frame.roundedRect(x, y, shape.size * 0.72, shape.size * 0.72, 14, shape.colour, 0.85, shape.spin * t)
  }
}

// ----------------------------------------------------------------- Countdown

const COUNTDOWN_SECONDS = 10
const DIAL_RADIUS = 250

function drawCountdown(frame: Raster, t: number): void {
  const cx = CLIP_WIDTH / 2
  const cy = CLIP_HEIGHT / 2
  frame.paint(() => [27, 27, 31])
  // The sweep: a lighter sector that goes once round the dial each second.
  const sweep = (t % 1) * 2 * Math.PI
  const inner = DIAL_RADIUS - 12
  frame.shape(
    (x, y) => {
      const angle = (Math.atan2(x - cx, cy - y) + 2 * Math.PI) % (2 * Math.PI)
      const edge = Math.hypot(x - cx, y - cy) - inner
      return angle <= sweep ? edge : Math.max(edge, 1)
    },
    [cx - inner, cy - inner, cx + inner, cy + inner],
    [58, 58, 70],
  )
  frame.rect(0, cy - 1, CLIP_WIDTH, 2, [208, 208, 208], 0.35)
  frame.rect(cx - 1, 0, 2, CLIP_HEIGHT - 72, [208, 208, 208], 0.35)
  frame.ring(cx, cy, DIAL_RADIUS, 8, [208, 208, 208])
  frame.ring(cx, cy, DIAL_RADIUS - 40, 3, [208, 208, 208], 0.5)
  const number = String(COUNTDOWN_SECONDS - Math.floor(t))
  const scale = 28
  frame.text(number, cx - textWidth(number, scale) / 2, cy - textHeight(scale) / 2, scale, WHITE)
  const label = 'SAMPLE COUNTDOWN'
  frame.text(label, cx - textWidth(label, 2) / 2, CLIP_HEIGHT - 48, 2, [150, 150, 160])
}

/** A soft tone on each whole second: 660 Hz, 5 ms in, then a 120 ms decay. */
function countdownTones(): Float32Array {
  const out = new Float32Array(COUNTDOWN_SECONDS * SAMPLE_RATE)
  const length = Math.round(0.6 * SAMPLE_RATE)
  for (let second = 0; second < COUNTDOWN_SECONDS; second++) {
    const start = second * SAMPLE_RATE
    for (let index = 0; index < length && start + index < out.length; index++) {
      const time = index / SAMPLE_RATE
      const envelope = Math.min(1, time / 0.005) * Math.exp(-time / 0.12)
      out[start + index] += 0.35 * envelope * Math.sin(2 * Math.PI * 660 * time)
    }
  }
  return out
}

// -------------------------------------------------------------------- Stills

function renderLogo(): Raster {
  const logo = new Raster(640, 240)
  logo.circle(120, 120, 96, BLUE)
  logo.circle(120, 120, 78, [92, 148, 255])
  logo.polygon(
    [
      [98, 78],
      [98, 162],
      [166, 120],
    ],
    WHITE,
  )
  logo.text('SAMPLE', 250, 62, 10, [24, 39, 75])
  logo.text('MEDIA', 252, 152, 5, MUTED)
  return logo
}

function renderBackdrop(): Raster {
  const width = 1920
  const height = 1080
  const backdrop = new Raster(width, height)
  const top: Rgb = [18, 32, 64]
  const bottom: Rgb = [70, 36, 96]
  const glows: readonly (readonly [number, number, number, Rgb])[] = [
    [420, 300, 520, [64, 140, 255]],
    [1500, 760, 620, [255, 120, 160]],
    [1180, 220, 380, [90, 220, 200]],
  ]
  backdrop.paint((x, y) => {
    let colour = mix(top, bottom, y / height)
    for (const [gx, gy, radius, glow] of glows) {
      const d = Math.hypot(x - gx, y - gy) / radius
      if (d < 1.5) colour = mix(colour, glow, 0.45 * Math.exp(-d * d * 2.2))
    }
    return colour
  })
  return backdrop
}

// ----------------------------------------------------------------- The set

export const CLIPS: readonly SampleClip[] = [
  { id: 'screen-demo', name: 'Screen demo', seconds: 20, draw: drawScreenDemo },
  { id: 'moving-shapes', name: 'Moving shapes', seconds: 15, draw: drawMovingShapes },
  { id: 'countdown', name: 'Countdown', seconds: COUNTDOWN_SECONDS, draw: drawCountdown, audio: countdownTones },
]

export const IMAGES: readonly SampleImage[] = [
  { id: 'logo', name: 'Logo', render: renderLogo },
  { id: 'backdrop', name: 'Backdrop', render: renderBackdrop },
]
