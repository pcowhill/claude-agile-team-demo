/**
 * Per-element redaction regions (#492): rectangles that hide part of a
 * clip's picture for a window of its own source time — blurred, pixelated,
 * or filled with a solid colour. The product records the customer's screen
 * (#225, #388), and a real recording almost always shows something the
 * viewer should not see; the alternatives before this were re-recording,
 * cropping the region away with whatever sits beside it (#255), or covering
 * it with an opaque overlay that is neither shaped to the source nor timed.
 *
 * This module is the shared rule (#66 pattern): `redactionRects` maps one
 * stored region to the source-pixel rectangle to sample and the destination
 * rectangle to paint for BOTH renderers, and `drawRedactions` is the single
 * canvas implementation the export (`exportVideo.ts`), the frame snapshot
 * (`frameSnapshot.ts`) and the GIF plugin all render through — so what
 * plays is what exports, and a redaction can never be dropped by one
 * surface while another shows it.
 *
 * **The rectangle lives in the source's own frame, before orientation
 * (#232) and crop (#255)** — the crop editor's convention (#423). A region
 * names the pixels of the recording it hides, so rotating, flipping,
 * cropping or trimming the clip afterwards keeps the mask on the thing it
 * was placed over instead of sliding off it. The canvas transform that
 * orients the picture is the same one the mask is drawn inside, so
 * orientation costs this module nothing: `redactionRects` handles crop, and
 * rotation composes for free.
 *
 * **The time window lives in the element's own source seconds**, like the
 * In and Out fields, for the same reason: trimming an element must not move
 * the mask off the moment it hides.
 *
 * **No fade edges.** #489 floated them and #492 dropped them deliberately:
 * a mask that fades in reveals what it hides while it fades, which is the
 * one thing a redaction must never do.
 */

import { createBlockAverager } from './blockAverage'
import type { Crop } from './crop'
import { cropSourceRect } from './crop'
import type { PictureSpan } from './pictureTime'

/**
 * How a region hides what is under it.
 *
 * `pixelate` is the default for a new region (`DEFAULT_REDACTION_STYLE`),
 * since a soft blur over small text can be partly reversed. The averages of a
 * coarse pixelate hold much less, but not nothing: they can be compared with
 * those of a guess, the more so where the picture moves under the blocks and
 * gives new ones every frame (#1476). Only `solid` leaves nothing.
 */
export type RedactionStyle = 'blur' | 'pixelate' | 'solid'

/**
 * One stored region. Unlike `crop` or `orientation`, a region has no
 * identity value — it exists or it does not — so every field is required
 * and the "absent behaves as identity" rule applies one level up: the
 * element's `redactions` key is absent when no region exists, which is what
 * keeps redaction-free project files byte-identical (#492).
 */
export interface RedactionRegion {
  /** Stable per region, so the UI and undo can address one of several. */
  id: string
  /** Left edge as a fraction of the source frame's width, in [0, 1). */
  left: number
  /** Top edge as a fraction of the source frame's height, in [0, 1). */
  top: number
  /** Width as a fraction of the source frame's width, in (0, 1]. */
  width: number
  /** Height as a fraction of the source frame's height, in (0, 1]. */
  height: number
  /** Window start, in seconds into the element's own source. */
  start: number
  /** Window end, in seconds into the element's own source; always > start. */
  end: number
  style: RedactionStyle
  /**
   * Blur radius in **source** pixels, present exactly when `style` is
   * 'blur'. Source pixels rather than output pixels so the strength means
   * the same thing whatever the region is scaled to on the way to the
   * frame — `drawRedactions` scales it to the destination itself.
   */
  strength?: number
  /**
   * Pixelate block size in **source** pixels, present exactly when `style`
   * is 'pixelate'. Anchoring the grid in source space is what keeps a
   * pixelated region looking identical in the preview and in a 4K export.
   */
  blockSize?: number
  /**
   * Fill colour as lowercase `#rrggbb`, present exactly when `style` is
   * 'solid'. Defaults to black (`DEFAULT_REDACTION_COLOR`) — the customer
   * asked for "a full color redacting (defaulting to black)" (#489).
   */
  color?: string
}

/**
 * The smallest fraction of either axis a region may cover. A region smaller
 * than this hides nothing legible and is almost always a mis-drag; the
 * clamping idiom is crop's `MIN_KEPT_FRACTION`. Shared with spotlight
 * regions (#532) through `normalizeRegionBox` below.
 */
export const MIN_REGION_FRACTION = 0.01

/** A new region's style, per #492 — see `RedactionStyle`. */
export const DEFAULT_REDACTION_STYLE: RedactionStyle = 'pixelate'

/** A new blur region's radius, in source pixels. */
export const DEFAULT_BLUR_STRENGTH = 12

/**
 * A new pixelate region's block size, in source pixels — coarse enough to
 * destroy body text in a 720p screen recording, where a line of text is
 * around 15 px tall.
 */
export const DEFAULT_PIXELATE_BLOCK = 16

/** A new solid region's colour: black, per the customer's #489 comment. */
export const DEFAULT_REDACTION_COLOR = '#000000'

/** The largest blur radius or block size a region may store, in source pixels. */
export const MAX_REDACTION_STRENGTH = 400

/**
 * The shortest window a stored region may have. A region whose end is
 * dragged back past its start collapses to this rather than to nothing, so
 * it stays visible and editable instead of vanishing from the picture while
 * still listed in the fields. Shared with spotlight regions (#532) through
 * `normalizeRegionBox` below.
 */
export const MIN_WINDOW_SECONDS = 0.01

/**
 * Where a freshly added region starts: a centred rectangle big enough to
 * see and grab, small enough that it is obviously meant to be moved. The
 * visual editor (#493) drags from exactly this.
 */
export const DEFAULT_REGION_RECT = { left: 0.35, top: 0.4, width: 0.3, height: 0.2 }

/** Lowercase `#rrggbb`, the stored colour form shared with slates (#143). */
const HEX_COLOR = /^#[0-9a-f]{6}$/

/**
 * Slack for the pixelate block count: a region's source rectangle comes out
 * of a fraction multiplication, so a rectangle meant to be exactly one
 * block wide measures 64.00000000000003 px. Far smaller than any block a
 * user can ask for, and far larger than the dust it absorbs.
 */
const BLOCK_EPSILON = 1e-6

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/** A plain rectangle. Structurally `FitRect`, without the import cycle. */
export interface RedactionRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The fields every per-element region carries: an identity, a rectangle in
 * source fractions, and a window in source seconds. Redaction regions
 * (#492) and spotlight regions (#532) differ in what they *do* with that
 * box and in nothing else about it, so the three functions below are the
 * one place those rules live — the alternative is two copies that agree
 * until somebody fixes only one of them.
 */
export interface RegionBox {
  id: string
  left: number
  top: number
  width: number
  height: number
  start: number
  end: number
}

/**
 * Whether a region's box is acceptable as **stored** input: inside the
 * source frame, with real extent, and a window that is ordered and
 * non-empty. The strict half of the split the module comment describes.
 */
export function isValidRegionBox(region: RegionBox): boolean {
  if (typeof region.id !== 'string' || region.id === '') return false
  const fractions = [region.left, region.top, region.width, region.height]
  if (!fractions.every((value) => typeof value === 'number' && Number.isFinite(value))) return false
  if (region.left < 0 || region.top < 0) return false
  if (region.width <= 0 || region.height <= 0) return false
  if (region.left + region.width > 1 || region.top + region.height > 1) return false
  if (typeof region.start !== 'number' || !Number.isFinite(region.start)) return false
  if (typeof region.end !== 'number' || !Number.isFinite(region.end)) return false
  return region.start >= 0 && region.end > region.start
}

/**
 * Whether a region's box is acceptable as **editing** input: an id and
 * seven finite numbers. Ranges are not rejected — they clamp in
 * `normalizeRegionBox`, because a dragged handle or a typed percent
 * routinely overshoots and snapping back is the established behaviour of
 * every other adjustment.
 */
export function isAcceptableRegionBox(region: RegionBox): boolean {
  if (typeof region.id !== 'string' || region.id === '') return false
  const numbers = [region.left, region.top, region.width, region.height, region.start, region.end]
  return numbers.every((value) => typeof value === 'number' && Number.isFinite(value))
}

/**
 * The canonical stored box: clamped inside the source frame at no less than
 * `MIN_REGION_FRACTION` on each axis, and the window ordered and at least
 * `MIN_WINDOW_SECONDS` long — an inverted or empty window would do nothing,
 * and the floor keeps a region that exists visible for at least an instant
 * rather than silently vanishing from the picture while still listed in the
 * fields.
 */
export function normalizeRegionBox(region: RegionBox): RegionBox {
  const width = clamp(region.width, MIN_REGION_FRACTION, 1)
  const height = clamp(region.height, MIN_REGION_FRACTION, 1)
  const left = clamp(region.left, 0, 1 - width)
  const top = clamp(region.top, 0, 1 - height)
  const start = Math.max(0, region.start)
  const end = Math.max(region.end, start + MIN_WINDOW_SECONDS)
  return { id: region.id, left, top, width, height, start, end }
}

/**
 * Whether a region is acceptable as **stored** input — the strict check the
 * project-file path refuses by (#492), as distinct from the reducer's
 * clamping (`normalizeRedactionRegion`). A file is someone else's data and
 * a silently clamped redaction is a redaction that may no longer cover what
 * it was drawn over, so a malformed one is refused rather than repaired;
 * the editing path clamps instead, like every other adjustment.
 */
export function isValidRedactionRegion(region: RedactionRegion): boolean {
  if (!isValidRegionBox(region)) return false
  if (region.style !== 'blur' && region.style !== 'pixelate' && region.style !== 'solid') {
    return false
  }
  if (region.style === 'blur') {
    if (typeof region.strength !== 'number' || !Number.isFinite(region.strength)) return false
    if (region.strength < 0 || region.strength > MAX_REDACTION_STRENGTH) return false
  } else if (region.strength !== undefined) return false
  if (region.style === 'pixelate') {
    if (typeof region.blockSize !== 'number' || !Number.isFinite(region.blockSize)) return false
    if (region.blockSize < 1 || region.blockSize > MAX_REDACTION_STRENGTH) return false
  } else if (region.blockSize !== undefined) return false
  if (region.style === 'solid') {
    if (typeof region.color !== 'string' || !HEX_COLOR.test(region.color)) return false
  } else if (region.color !== undefined) return false
  return true
}

/** Whether every region is valid and no two share an id (#492's file rule). */
export function areValidRedactions(regions: readonly RedactionRegion[]): boolean {
  if (!regions.every(isValidRedactionRegion)) return false
  return new Set(regions.map((region) => region.id)).size === regions.length
}

/**
 * Whether a region is acceptable as **editing** input — the loose check the
 * reducer uses, exactly as `isValidCrop` is loose where `asCrop` is strict.
 * Ranges are not rejected here; they clamp (`normalizeRedactionRegion`),
 * because a dragged handle or a typed percent routinely overshoots and
 * snapping back is the established behaviour of every other adjustment. A
 * *file* is someone else's data and gets the strict check instead, since a
 * region that silently moved on open would no longer cover what it hides.
 */
export function isAcceptableRedactionInput(region: RedactionRegion): boolean {
  if (!isAcceptableRegionBox(region)) return false
  if (region.style !== 'blur' && region.style !== 'pixelate' && region.style !== 'solid') {
    return false
  }
  for (const value of [region.strength, region.blockSize]) {
    if (value !== undefined && !(typeof value === 'number' && Number.isFinite(value))) return false
  }
  return region.color === undefined || typeof region.color === 'string'
}

/** The editing-path counterpart of `areValidRedactions`: loose, ids unique. */
export function areAcceptableRedactionInputs(regions: readonly RedactionRegion[]): boolean {
  if (!regions.every(isAcceptableRedactionInput)) return false
  return new Set(regions.map((region) => region.id)).size === regions.length
}

/**
 * The canonical stored form of one region: the rectangle clamped inside the
 * source frame at no less than `MIN_REGION_FRACTION` on each axis, the
 * window ordered and non-empty, and exactly the one style parameter the
 * style uses — so the same visible result is never stored two ways, and
 * switching a region's style cannot leave a stale radius behind to
 * reappear later.
 */
export function normalizeRedactionRegion(region: RedactionRegion): RedactionRegion {
  const base = { ...normalizeRegionBox(region), style: region.style }
  switch (region.style) {
    case 'blur':
      return {
        ...base,
        strength: clamp(region.strength ?? DEFAULT_BLUR_STRENGTH, 0, MAX_REDACTION_STRENGTH),
      }
    case 'pixelate':
      return {
        ...base,
        blockSize: clamp(region.blockSize ?? DEFAULT_PIXELATE_BLOCK, 1, MAX_REDACTION_STRENGTH),
      }
    case 'solid': {
      const color = region.color ?? ''
      return { ...base, color: HEX_COLOR.test(color) ? color : DEFAULT_REDACTION_COLOR }
    }
  }
}

/**
 * The canonical stored list: every region normalized, order preserved (it
 * is paint order, and overlapping regions are explicitly allowed). An empty
 * list is `undefined` — the caller stores no `redactions` key at all, which
 * is what keeps redaction-free project files byte-identical (#492).
 */
export function normalizeRedactions(
  regions: readonly RedactionRegion[] | undefined,
): RedactionRegion[] | undefined {
  if (regions === undefined || regions.length === 0) return undefined
  return regions.map(normalizeRedactionRegion)
}

/** Structural equality over stored (normalized) region lists. */
export function redactionsEqual(
  a: readonly RedactionRegion[] | undefined,
  b: readonly RedactionRegion[] | undefined,
): boolean {
  const left = a ?? []
  const right = b ?? []
  if (left.length !== right.length) return false
  return left.every((region, index) => {
    const other = right[index]
    return (
      other !== undefined &&
      region.id === other.id &&
      region.left === other.left &&
      region.top === other.top &&
      region.width === other.width &&
      region.height === other.height &&
      region.start === other.start &&
      region.end === other.end &&
      region.style === other.style &&
      region.strength === other.strength &&
      region.blockSize === other.blockSize &&
      region.color === other.color
    )
  })
}

/**
 * The regions covering a given moment of the element's own source, in paint
 * order. The window is half-open at the end (`start <= t < end`) so two
 * regions that abut at a second never both paint on the boundary frame.
 *
 * `shown` is when a playing video's picture is from, which is not when its
 * clock says (`pictureTime.ts`, #1460). A region that covers any of it is on
 * too, so near a boundary two abutting regions can both be: better a frame
 * covered twice than one not at all.
 */
export function activeRedactions(
  regions: readonly RedactionRegion[] | undefined,
  sourceTime: number,
  shown: readonly PictureSpan[] = [],
): RedactionRegion[] {
  if (regions === undefined || regions.length === 0) return []
  return regions.filter(
    ({ start, end }) =>
      (sourceTime >= start && sourceTime < end) ||
      shown.some(({ from, to }) => to >= start && from < end),
  )
}

/** Whether any region in the list blurs — the canvas-`filter` condition (#492). */
export function hasBlurRedaction(regions: readonly RedactionRegion[] | undefined): boolean {
  return (regions ?? []).some((region) => region.style === 'blur')
}

/**
 * One region's geometry for a layer being drawn: `source` is the rectangle
 * of source pixels the region covers, and `dest` is where those pixels land
 * in the space `drawLayerSource` paints into — the caller's `drawRect`,
 * which is already inside the orientation transform, so a rotated or
 * flipped layer needs nothing extra here.
 *
 * Crop is what this has to reconcile: the layer draws only its kept source
 * rectangle (`cropSourceRect`) stretched across `drawRect`, so a region is
 * placed relative to the *kept* rectangle and clipped to it. A region lying
 * entirely in cropped-away source returns `undefined` — nothing to paint —
 * and one straddling the crop edge is trimmed to the part still on screen,
 * which is the honest reading of "hide these source pixels" when some of
 * them are no longer shown.
 */
export function redactionRects(
  // Only the rectangle is read, so this takes just the rectangle: spotlight
  // regions (#532) are placed in the same space against the same crop and
  // reuse this rather than carrying a second copy of the reconciliation.
  region: Pick<RedactionRegion, 'left' | 'top' | 'width' | 'height'>,
  crop: Crop | undefined,
  sourceWidth: number,
  sourceHeight: number,
  drawRect: RedactionRect,
): { source: RedactionRect; dest: RedactionRect } | undefined {
  if (!(sourceWidth > 0) || !(sourceHeight > 0)) return undefined
  const kept = cropSourceRect(crop, { width: sourceWidth, height: sourceHeight })
  if (!(kept.width > 0) || !(kept.height > 0)) return undefined
  // The region in source pixels, then clipped to the kept rectangle.
  const x0 = Math.max(region.left * sourceWidth, kept.x)
  const y0 = Math.max(region.top * sourceHeight, kept.y)
  const x1 = Math.min((region.left + region.width) * sourceWidth, kept.x + kept.width)
  const y1 = Math.min((region.top + region.height) * sourceHeight, kept.y + kept.height)
  if (!(x1 > x0) || !(y1 > y0)) return undefined
  // Fractions of the kept rectangle map straight onto the destination box,
  // because that box is exactly where the kept rectangle is drawn.
  const u0 = (x0 - kept.x) / kept.width
  const v0 = (y0 - kept.y) / kept.height
  const u1 = (x1 - kept.x) / kept.width
  const v1 = (y1 - kept.y) / kept.height
  return {
    source: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
    dest: {
      x: drawRect.x + u0 * drawRect.width,
      y: drawRect.y + v0 * drawRect.height,
      width: (u1 - u0) * drawRect.width,
      height: (v1 - v0) * drawRect.height,
    },
  }
}

/** What `drawRedactions` needs to paint one layer's regions. */
export interface DrawRedactionsOptions {
  context: CanvasRenderingContext2D
  /** The layer's source pixels — re-sampled for blur and pixelate. */
  source: CanvasImageSource
  regions: readonly RedactionRegion[] | undefined
  /** The moment of the element's own source this frame shows. */
  sourceTime: number
  /** The source times the picture itself can be from, for a playing video (`activeRedactions`). */
  shown?: readonly PictureSpan[]
  crop: Crop | undefined
  sourceWidth: number
  sourceHeight: number
  /** Where the layer's picture was just drawn — `drawLayerSource`'s rect. */
  drawRect: RedactionRect
  /** Injected for tests, as the export's own buffers are (#492). */
  createCanvas?: () => HTMLCanvasElement
  /**
   * Whether the context can blur. Blur regions are skipped when it cannot —
   * the export and the frame snapshot refuse such a timeline up front
   * (`exportVideo.ts`, `frameSnapshot.ts`) rather than letting a frame slip
   * out unredacted, so reaching a skip here means a caller the refusal does
   * not guard; drawing the region unblurred would be the silent failure the
   * refusal exists to prevent, so it is filled solid instead.
   */
  blurSupported?: boolean
}

/**
 * Paints every region covering this frame, over a layer's already-drawn
 * picture, inside whatever transform the caller has established.
 *
 * - **solid** fills the destination rectangle.
 * - **pixelate** redraws the region's own source pixels through a buffer
 *   sized in whole blocks, with smoothing off, so the grid is anchored in
 *   source space and looks the same at every output resolution. Each block
 *   is the average of all it covers, never a pixel of it
 *   (`blockAverage.ts`, #1476).
 * - **blur** redraws the region's own source pixels through the context's
 *   `filter`, clipped to the destination rectangle so the blur cannot bleed
 *   past the region's edge and smear what it was meant to leave alone. The
 *   radius is given in source pixels and scaled to the destination here.
 *   What is blurred reaches `BLUR_MARGIN` radii past the region on every
 *   side, over the picture's own edge too (`blurSource`, #1472).
 *
 * Where a region reaches the picture's own edge, it is painted out to whole
 * pixels there (`coverPictureEdge`, #1472).
 *
 * What a blur or the blocks are made of is opaque, also where the picture
 * is see-through (`fillBacking`, #1475).
 *
 * Every style re-draws from the *source* rather than reading the canvas
 * back, which is what makes this correct under a rotation, a flip, a zoom
 * or a transition: the pixels sampled are the ones the region names, no
 * matter what the surrounding transform is doing.
 */
export function drawRedactions(options: DrawRedactionsOptions): void {
  const {
    context,
    source,
    regions,
    sourceTime,
    crop,
    sourceWidth,
    sourceHeight,
    drawRect,
    blurSupported = true,
  } = options
  const active = activeRedactions(regions, sourceTime, options.shown)
  if (active.length === 0) return
  const createCanvas = options.createCanvas ?? (() => document.createElement('canvas'))
  let buffer: Buffer | null = null
  const average = createBlockAverager(createCanvas)
  for (const region of active) {
    const rects = redactionRects(region, crop, sourceWidth, sourceHeight, drawRect)
    if (rects === undefined) continue
    const { source: src } = rects
    const kept = cropSourceRect(crop, { width: sourceWidth, height: sourceHeight })
    const dest = coverPictureEdge(context, rects.dest, drawRect)
    if (!(Math.abs(dest.width) > 0) || !(Math.abs(dest.height) > 0)) continue
    const samples = region.style === 'pixelate' || (region.style === 'blur' && blurSupported)
    if (samples && buffer === null) buffer = makeBuffer(createCanvas)
    // Without a canvas to sample through, a region is filled rather than
    // left readable, as a blur is where the context cannot blur.
    const fill = () => {
      const previousFilter = context.filter
      context.save()
      try {
        // A filter left set by the layer's colour adjustments would tint
        // the mask; a redaction is not part of the picture being graded.
        context.filter = 'none'
        context.fillStyle = region.style === 'solid' ? (region.color ?? DEFAULT_REDACTION_COLOR) : DEFAULT_REDACTION_COLOR
        context.fillRect(dest.x, dest.y, dest.width, dest.height)
      } finally {
        context.restore()
        context.filter = previousFilter
      }
    }
    if (!samples || buffer === null) {
      fill()
      continue
    }
    if (region.style === 'pixelate') {
      const blockSize = Math.max(1, region.blockSize ?? DEFAULT_PIXELATE_BLOCK)
      // The block count is a ceiling with a hair of slack, because the
      // source rectangle is computed from fractions and lands on
      // 64.00000000000003 rather than 64 — a bare ceiling then yields one
      // extra sliver block, which is visible: a region exactly N blocks
      // wide would be pixelated on an N+1 grid, and where the source
      // changes colour at a block boundary the sliver reads as a seam.
      const blocks = (extent: number) => Math.max(1, Math.ceil(extent / blockSize - BLOCK_EPSILON))
      const columns = blocks(src.width)
      const rows = blocks(src.height)
      const { canvas, context: bufferContext } = buffer
      if (canvas.width !== columns) canvas.width = columns
      if (canvas.height !== rows) canvas.height = rows
      bufferContext.filter = 'none'
      // One buffer pixel per block, the average of what it covers, and the
      // un-smoothed upscale paints it back as a flat square.
      if (!average(bufferContext, source, src, { columns, rows }, fillBacking)) {
        fill()
        continue
      }
      const previousFilter = context.filter
      const previousSmoothing = context.imageSmoothingEnabled
      context.save()
      try {
        context.filter = 'none'
        context.imageSmoothingEnabled = false
        context.drawImage(canvas, 0, 0, columns, rows, dest.x, dest.y, dest.width, dest.height)
      } finally {
        context.restore()
        context.filter = previousFilter
        context.imageSmoothingEnabled = previousSmoothing
      }
      continue
    }
    // blur
    const radius = Math.max(0, region.strength ?? DEFAULT_BLUR_STRENGTH)
    // The radius is in source pixels; the region is scaled by
    // dest.width / src.width on its way to the frame, so the drawn radius
    // scales with it — a 12 px blur means the same amount of hiding
    // whatever the export's resolution is.
    const scale = Math.abs(rects.dest.width) / src.width
    const drawnRadius = radius * scale
    const place = blurSource(buffer, source, src, kept, radius, scale)
    const scaleX = rects.dest.width / src.width
    const scaleY = rects.dest.height / src.height
    const previousFilter = context.filter
    context.save()
    try {
      context.beginPath()
      context.rect(dest.x, dest.y, dest.width, dest.height)
      context.clip()
      context.filter = drawnRadius > 0 ? `blur(${drawnRadius}px)` : 'none'
      context.drawImage(
        buffer.canvas,
        rects.dest.x + (place.x - src.x) * scaleX,
        rects.dest.y + (place.y - src.y) * scaleY,
        place.width * scaleX,
        place.height * scaleY,
      )
    } finally {
      context.restore()
      context.filter = previousFilter
    }
  }
}

/** A layer's picture and its size, as a draw takes them. */
export interface RedactablePicture {
  source: CanvasImageSource
  width: number
  height: number
}

/** The longest side of the copy `createSourceRedactor` draws: a larger picture is copied smaller. */
const REDACTED_COPY_SIDE = 4096

/**
 * Puts a layer's regions on a copy of its picture, for a picture effect to
 * filter (#1479). An effect can move pixels: Glitch tears bands of the
 * picture sideways, and a pixelate's blocks and a blur reach past a
 * region's edge. Given the picture itself, it would bring what a region
 * hides out beside it, where `drawRedactions`, which paints the region
 * where it lies, does not cover it. The caller still calls that after the
 * effect, so the region itself stays sharp.
 *
 * A region is drawn whole, also where the picture is cropped (#1468): a crop
 * that ends between two pixels still shows some of the pixel past its edge,
 * and an effect moved that line of the hidden picture out beside the region.
 *
 * The returned function gives the picture back as it is when no region
 * covers it now. The copy is one canvas, valid until the next call.
 */
export function createSourceRedactor(
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): (
  picture: RedactablePicture,
  options: Pick<DrawRedactionsOptions, 'regions' | 'sourceTime' | 'shown' | 'blurSupported'>,
) => RedactablePicture {
  let canvas: HTMLCanvasElement | null = null
  return (picture, options) => {
    const { source, width: sourceWidth, height: sourceHeight } = picture
    if (!(sourceWidth > 0) || !(sourceHeight > 0)) return picture
    if (activeRedactions(options.regions, options.sourceTime, options.shown).length === 0) return picture
    const scale = Math.min(1, REDACTED_COPY_SIDE / Math.max(sourceWidth, sourceHeight))
    const width = Math.max(1, Math.round(sourceWidth * scale))
    const height = Math.max(1, Math.round(sourceHeight * scale))
    canvas ??= createCanvas()
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    const copy = { source: canvas, width, height }
    const context = canvas.getContext('2d')
    // Left empty then: no picture is better than one with its regions gone.
    if (context === null) return copy
    context.clearRect(0, 0, width, height)
    context.drawImage(source, 0, 0, width, height)
    drawRedactions({
      ...options,
      context,
      source,
      sourceWidth,
      sourceHeight,
      crop: undefined,
      drawRect: { x: 0, y: 0, width, height },
      createCanvas,
    })
    return copy
  }
}

/**
 * How far past a region the picture given to its blur reaches, in radii.
 * A blur mixes in the transparent pixels past the end of what it is given,
 * so near that end its result lets the sharp picture under it show. Three
 * radii (a canvas blur's radius is its standard deviation) leave 0.1 % of it.
 */
const BLUR_MARGIN = 3

/** A drawn radius above this is blurred from a smaller copy: nobody can tell, and it is no larger than it need be. */
const BLUR_DETAIL_RADIUS = 16

/**
 * Fills `buffer` with what a blur region is blurred from (#1472): the source
 * around `region`, `BLUR_MARGIN` radii further on every side, opaque all
 * over. The picture often ends sooner, since what people hide is so often at
 * the top of a recording. From there on its mirror image continues it.
 * It ends at the crop: what was cropped away is not brought back, blurred.
 *
 * Returns the source rectangle the whole buffer stands for, which reaches
 * past the source where the picture was continued.
 */
function blurSource(
  { canvas, context }: Buffer,
  source: CanvasImageSource,
  region: RedactionRect,
  kept: RedactionRect,
  radius: number,
  scale: number,
): RedactionRect {
  const margin = radius * BLUR_MARGIN
  const left = Math.max(kept.x, region.x - margin)
  const top = Math.max(kept.y, region.y - margin)
  const right = Math.min(kept.x + kept.width, region.x + region.width + margin)
  const bottom = Math.min(kept.y + kept.height, region.y + region.height + margin)
  const detail = scale * Math.min(1, BLUR_DETAIL_RADIUS / Math.max(radius * scale, BLUR_DETAIL_RADIUS))
  // Whole buffer pixels for the picture, so that its last row is opaque.
  const columns = Math.max(1, Math.round((right - left) * detail))
  const rows = Math.max(1, Math.round((bottom - top) * detail))
  const perColumn = (right - left) / columns
  const perRow = (bottom - top) / rows
  const pad = (missing: number, per: number) => Math.max(0, Math.ceil(missing / per - BLOCK_EPSILON))
  const padLeft = pad(left - (region.x - margin), perColumn)
  const padTop = pad(top - (region.y - margin), perRow)
  const padRight = pad(region.x + region.width + margin - right, perColumn)
  const padBottom = pad(region.y + region.height + margin - bottom, perRow)
  const width = padLeft + columns + padRight
  const height = padTop + rows + padBottom
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  context.filter = 'none'
  fillBacking(context, width, height)
  context.imageSmoothingEnabled = true
  context.drawImage(source, left, top, right - left, bottom - top, padLeft, padTop, columns, rows)
  // Rows first, then columns over the full height, so corners are filled too.
  context.imageSmoothingEnabled = false
  mirrorOutwards(padTop, rows, height, (from, onto, count, turn) => {
    context.setTransform(1, 0, 0, -1, 0, turn)
    context.drawImage(canvas, 0, from, width, count, 0, turn - onto - count, width, count)
  })
  mirrorOutwards(padLeft, columns, width, (from, onto, count, turn) => {
    context.setTransform(-1, 0, 0, 1, turn, 0)
    context.drawImage(canvas, from, 0, count, height, turn - onto - count, 0, count, height)
  })
  context.setTransform(1, 0, 0, 1, 0, 0)
  return {
    x: left - padLeft * perColumn,
    y: top - padTop * perRow,
    width: width * perColumn,
    height: height * perRow,
  }
}

/**
 * Calls `copy` until the `extent` pixels from `start` on have been mirrored
 * out to 0 and to `size`: each time `count` pixels at `from` go to `onto`,
 * turned about the line at `turn / 2`. What is copied doubles, so a picture
 * much smaller than its margin takes a few calls.
 */
function mirrorOutwards(
  start: number,
  extent: number,
  size: number,
  copy: (from: number, onto: number, count: number, turn: number) => void,
): void {
  let end = start + extent
  while (start > 0) {
    const count = Math.min(start, end - start)
    copy(start, start - count, count, 2 * start)
    start -= count
  }
  while (end < size) {
    const count = Math.min(size - end, end)
    copy(end - count, end, count, 2 * end)
    end += count
  }
}

/**
 * `dest` with each side that lies on the picture's own edge moved out to the
 * next whole pixel of the canvas (#1472). An edge between two pixels covers
 * a share `c` of a pixel: the picture is drawn there at `c`, and a redaction
 * at `c` over it leaves `c × (1 − c)` of the picture. A side inside the
 * picture stays where it is, so it still moves smoothly under a zoom.
 */
function coverPictureEdge(
  context: CanvasRenderingContext2D,
  dest: RedactionRect,
  picture: RedactionRect,
): RedactionRect {
  const { a, b, c, d, e, f } = context.getTransform()
  // Which canvas axis each side lies along: a layer turns by quarters only.
  const turned = Math.abs(a) < Math.abs(b)
  const outward = (at: number, along: number, offset: number, side: -1 | 1) => {
    const pixel = at * along + offset
    const out = side * Math.sign(along) < 0 ? Math.floor(pixel + PIXEL_EPSILON) : Math.ceil(pixel - PIXEL_EPSILON)
    return (out - offset) / along
  }
  const [xAlong, xOffset, yAlong, yOffset] = turned ? [b, f, c, e] : [a, e, d, f]
  if (xAlong === 0 || yAlong === 0) return dest
  const near = (one: number, other: number) => Math.abs(one - other) < PIXEL_EPSILON
  const right = dest.x + dest.width
  const bottom = dest.y + dest.height
  const x0 = near(dest.x, picture.x) ? outward(dest.x, xAlong, xOffset, -1) : dest.x
  const y0 = near(dest.y, picture.y) ? outward(dest.y, yAlong, yOffset, -1) : dest.y
  const x1 = near(right, picture.x + picture.width) ? outward(right, xAlong, xOffset, 1) : right
  const y1 = near(bottom, picture.y + picture.height) ? outward(bottom, yAlong, yOffset, 1) : bottom
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

/** Slack for a side that arithmetic put a hair off a whole pixel. */
const PIXEL_EPSILON = 1e-3

interface Buffer {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
}

/**
 * Fills a buffer that a blur or the blocks are sampled into with the default
 * mask colour, before the picture is drawn there (#1475). Those are painted
 * over the picture, so where a still with a transparent background made them
 * see-through, its sharp letters stayed readable under them. The backing is
 * in the buffer and not on the frame, so an opaque picture's region is drawn
 * exactly as it would be without one, along its edges too.
 */
function fillBacking(context: CanvasRenderingContext2D, width: number, height: number): void {
  context.fillStyle = DEFAULT_REDACTION_COLOR
  context.fillRect(0, 0, width, height)
}

function makeBuffer(createCanvas: () => HTMLCanvasElement): Buffer | null {
  const canvas = createCanvas()
  const context = canvas.getContext('2d')
  if (context === null) return null
  return { canvas, context }
}
