import type {
  AudioTrack,
  ColorAdjustments,
  RemapEffect,
  TextOverlay,
  TimelineEntry,
  TimelineState,
  TransitionType,
  VideoOverlay,
} from './timeline'
import { colorFilterFor } from './colorAdjustments'
import { overlayPlacedAt } from './overlayMove'
import { overlayOutputDuration } from './videoOverlay'
import {
  audioTracksOf,
  boundaryTransitions,
  effectiveDuration,
  entryOutputDuration,
  isSlateEntry,
  isStillEntry,
  remapsForEntry,
  markersOf,
  remapsOf,
  shapeGroupsOf,
  textsOf,
  totalDuration,
  isImageOverlay,
  videoOverlaysOf,
} from './timeline'
import { TEXT_LINE_HEIGHT, loadTextFonts, textActiveAt, textFontStack, textMotionAt } from './textOverlay'
import { hasRightToLeft, typedStretches } from './typewriter'
import type { FontRegistry } from './textOverlay'
import { drawShapeGroups, shorterSidePixels } from './shapes'
import { outputTimeAtSource, playingPosition, rateAtSourceTime, remapPlaybackAt } from './remap'
import type { RemapSpec } from './remap'
import {
  LAST_INSTANT,
  audioTrackPlaybackAt,
  entryStartTime,
  insideEnd,
  locateInSequence,
  videoOverlayPlaybackAt,
} from './playback'
import {
  audioTrackGainAt,
  mixFactorAt,
  mixFactors,
  trackMixFactorAt,
  videoEntryGain,
  videoEntryGainAt,
  videoOverlayGainAt,
} from './gain'
import { orientationTransform, orientedDimensions } from './orientation'
import type { Orientation } from './orientation'
import { croppedDimensions, cropSourceRect } from './crop'
import type { RedactablePicture, RedactionRegion } from './redaction'
import { createSourceRedactor, drawRedactions, hasBlurRedaction } from './redaction'
import { createPictureClock, createPictureSpans, hasNoSound, isSoundOver, loadPictureTimes, shownTime } from './pictureTime'
import type { PictureSpan } from './pictureTime'
import { drawSpotlights } from './spotlight'
import type { Crop } from './crop'
import { createBlockAverager } from './blockAverage'
import { BACKDROP_BUFFER_WIDTH, backdropBlurRadius, backdropRect } from './backgroundFill'
import type { BackgroundFill } from './backgroundFill'
import { inscribedEllipse, roundedCornerRadius } from './shapeMask'
import type { ShapeMask } from './shapeMask'
import type { OverlayBorder } from './overlayBorder'
import type { OverlayShadow } from './overlayShadow'
import { shadowRgba } from './overlayShadow'
import { transitionLayerSpec, transitionRegistry, windRevealPolygons } from './transitionRender'
import { drawSequenceFade, sequenceFadeAlphaAt } from './sequenceFade'
import { drawProgressBar } from './progressBar'
import { canvasFrameSize } from './frameSize'
import type { SourceDimensions } from './frameSize'
import { overlayZoomAt, zoomAt } from './zoom'
import { channelOffsetFilterUrl } from './channelOffsetFilter'
import { exportSlices, slicesFilterUrl } from './slicesFilter'
import { overlayPictureLookAt, pictureFilterFunctions, pictureLookAt, timelineHasPictureFilters } from './pictureLook'
import { pixelateBlock, pixelateGrid, textureTile, textureTileKey, vignetteStops } from './pictureEffect'
import type { PictureFilter, PictureLayer, PictureLook, TextureLayer } from './pictureEffect'
import type { ZoomState } from './zoom'
import { rateControlledCandidates, recorderOptions, recorderOvershoot, sizeLimitBitrates } from './sizeLimit'
import type { SizeLimitBitrates } from './sizeLimit'
import { connectSound } from './cleanUpVoice'
import { attachBoost, capturedElementsHonourPlaybackRate, intendedCleanUp, intendedGain, playsSound, setMediaGain } from './mediaGain'
import { cueInStep, keepInStep, leaveStep } from './keepInStep'
import { changeRate } from './changeRate'
import { createSteadyClock } from './steadyClock'
import { createFrameScheduler, createWorkerTimer } from './frameScheduler'
import { firstPicture, nextPicture, readDuePictures } from './presentedFrame'

/**
 * Recorder MIME types in preference order. WebM is the only container
 * MediaRecorder produces across browsers; VP9 beats VP8 where available.
 */
export const EXPORT_MIME_CANDIDATES: readonly string[] = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
]

/**
 * The same preference order for recordings that carry an audio track. Naming
 * only a video codec makes some browsers drop the audio track, so the codec
 * list has to spell out Opus — the only audio codec WebM carries in practice.
 */
export const EXPORT_MIME_CANDIDATES_WITH_AUDIO: readonly string[] = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
]

/**
 * MP4 preference order (#114): H.264 (avc1) is the mainstream plays-anywhere
 * codec, with AAC (mp4a) then Opus audio. The bare container type comes last
 * so browsers that record MP4 but not H.264 (Chromium builds without
 * proprietary codecs record VP9/Opus into the MP4 container) still export a
 * genuine MP4 rather than none at all.
 */
export const EXPORT_MP4_MIME_CANDIDATES: readonly string[] = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
]

export const EXPORT_MP4_MIME_CANDIDATES_WITH_AUDIO: readonly string[] = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,opus',
  'video/mp4',
]

/**
 * The container an export records into: the MIME candidates the recorder
 * may use and the label failures name. The registered export formats
 * (`exportFormats.ts`, #196) supply one per format; the pipeline itself
 * knows no format list.
 */
export interface ExportContainer {
  /** Human-readable name, used in error messages. */
  label: string
  candidates: readonly string[]
  candidatesWithAudio: readonly string[]
}

/** The default container: WebM, the one MediaRecorder records everywhere. */
export const WEBM_CONTAINER: ExportContainer = {
  label: 'WebM',
  candidates: EXPORT_MIME_CANDIDATES,
  candidatesWithAudio: EXPORT_MIME_CANDIDATES_WITH_AUDIO,
}

/**
 * Audio-only preference order (#245): Opus in WebM — the audio half of the
 * default video container, recordable wherever WebM video is. The recording
 * always carries audio (an audio-only export without audio is refused), so
 * both candidate roles use this one list.
 */
export const EXPORT_AUDIO_MIME_CANDIDATES: readonly string[] = [
  'audio/webm;codecs=opus',
  'audio/webm',
]

/** The audio-only container (#245): the project's mixed soundtrack alone. */
export const AUDIO_WEBM_CONTAINER: ExportContainer = {
  label: 'WebM audio',
  candidates: EXPORT_AUDIO_MIME_CANDIDATES,
  candidatesWithAudio: EXPORT_AUDIO_MIME_CANDIDATES,
}

export const EXPORT_FRAME_RATE = 30

/** Thrown when the browser lacks the APIs the export needs. */
export class ExportUnsupportedError extends Error {}

/** Thrown when the export is aborted via its AbortSignal. */
export class ExportCanceledError extends Error {
  constructor() {
    super('Export canceled.')
  }
}

/**
 * `promise`, unless `signal` aborts first: then ExportCanceledError at once
 * (#1223). The export's setup waits on things that do not watch the signal
 * — a font loading, the audio output starting, which Firefox can take about
 * 2 s over and which is bounded only at AUDIO_START_TIMEOUT_MS — and a
 * Cancel that landed in that wait was held until it ended. `release` gets
 * whatever `promise` resolves to after the abort has won, so what it built
 * (an audio graph) is still torn down.
 */
export function unlessAborted<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
  release?: (value: T) => void,
): Promise<T> {
  if (signal === undefined) return promise
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      promise.then(
        (value) => release?.(value),
        () => {},
      )
      reject(new ExportCanceledError())
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

/** First supported candidate MIME type, or null when none is. */
export function pickExportMimeType(
  isSupported: (type: string) => boolean,
  candidates: readonly string[] = EXPORT_MIME_CANDIDATES,
): string | null {
  return candidates.find((type) => isSupported(type)) ?? null
}

/**
 * The output frame an export derives (#179/#274): a manual override (the
 * export modal's fields) wins outright — it applies to that one export,
 * whatever the project's canvas says — and otherwise the frame is the shared
 * rule the preview stage uses: the sources' dimensions composed with the
 * project's canvas preset (`canvasFrameSize`, #176/#273). This is the single
 * seam the pipeline sizes its canvas by, so preview and export cannot derive
 * different shapes from the same project.
 */
export function exportOutputFrame(
  timeline: TimelineState,
  sourceDims: Iterable<SourceDimensions>,
  override?: SourceDimensions,
): SourceDimensions {
  return override ?? canvasFrameSize(sourceDims, timeline.canvasPreset)
}

export interface FitRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Aspect-fit rectangle for drawing a source frame centered inside a target
 * (letterboxing/pillarboxing). A degenerate source fills the whole target.
 */
export function fitRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): FitRect {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { x: 0, y: 0, width: targetWidth, height: targetHeight }
  }
  const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight)
  const width = sourceWidth * scale
  const height = sourceHeight * scale
  return { x: (targetWidth - width) / 2, y: (targetHeight - height) / 2, width, height }
}

/**
 * Maps a frame-space rectangle through a zoom (#65): scale about the zoom's
 * centre so that the visible region — the frame divided by `scale`, centred
 * on (`centerX`, `centerY`) — lands exactly on the frame edges. Formally each
 * frame fraction p maps to 0.5 + scale·(p − centre) per axis: the same
 * mapping the preview's CSS transform applies (#64), with all easing already
 * baked into the ZoomState by zoomAt (#63). One uniform scale multiplies
 * both axes, so the rectangle's aspect ratio is preserved by construction,
 * and because the reducer clamps the centre to keep the region inside the
 * frame, mapping the full frame always covers the full frame — nothing
 * beyond a frame edge is ever pulled into view.
 */
export function zoomRect(
  rect: FitRect,
  zoom: ZoomState,
  frameWidth: number,
  frameHeight: number,
): FitRect {
  const { scale, centerX, centerY } = zoom
  return {
    x: frameWidth / 2 + scale * (rect.x - centerX * frameWidth),
    y: frameHeight / 2 + scale * (rect.y - centerY * frameHeight),
    width: rect.width * scale,
    height: rect.height * scale,
  }
}

/**
 * Maps a rectangle through an overlay's zoom (#699): `zoomRect`'s mapping,
 * with the overlay's placement `box` standing in for the frame — each box
 * fraction p maps to 0.5 + scale·(p − centre) per axis — so the region the
 * zoom shows fills the box. The identity zoom returns `rect` itself, so an
 * overlay that is not zooming draws exactly as before.
 */
export function zoomRectWithin(rect: FitRect, zoom: ZoomState, box: FitRect): FitRect {
  const { scale, centerX, centerY } = zoom
  if (scale === 1) return rect
  return {
    x: box.x + box.width / 2 + scale * (rect.x - box.x - centerX * box.width),
    y: box.y + box.height / 2 + scale * (rect.y - box.y - centerY * box.height),
    width: rect.width * scale,
    height: rect.height * scale,
  }
}

/**
 * Scales a frame-space rectangle about the frame centre (#181): a cross-zoom
 * magnifies a whole transition layer — card and fitted clip together — the
 * way the preview's outermost CSS `scale()` (transform-origin centre) does.
 * Scale 1 returns the rect unchanged (same object), so every non-cross-zoom
 * draw is untouched.
 */
export function scaleRectAboutCenter(
  rect: FitRect,
  scale: number,
  frameWidth: number,
  frameHeight: number,
): FitRect {
  if (scale === 1) return rect
  return {
    x: frameWidth / 2 + scale * (rect.x - frameWidth / 2),
    y: frameHeight / 2 + scale * (rect.y - frameHeight / 2),
    width: rect.width * scale,
    height: rect.height * scale,
  }
}

/**
 * Where an overlay video layer's frame lands on the export canvas (#146),
 * in pixels. The placement rectangle resolves exactly as the preview's
 * stage positioning (#145): `x`/`y`/`width`/`height` are fractions of the
 * whole output frame. The clip then letterboxes *within* that rectangle
 * (aspect preserved — the preview's `object-fit: contain`), so the returned
 * rect is the drawn picture itself; the gutters are simply not drawn,
 * leaving the base composition visible — the transparent-gutter rule.
 */
export function overlayDestRect(
  overlay: Pick<VideoOverlay, 'x' | 'y' | 'width' | 'height'>,
  sourceWidth: number,
  sourceHeight: number,
  frameWidth: number,
  frameHeight: number,
): FitRect {
  const left = overlay.x * frameWidth
  const top = overlay.y * frameHeight
  const fitted = fitRect(
    sourceWidth,
    sourceHeight,
    overlay.width * frameWidth,
    overlay.height * frameHeight,
  )
  return { x: left + fitted.x, y: top + fitted.y, width: fitted.width, height: fitted.height }
}

/**
 * An overlay's visible picture on a frame of `frameWidth` × `frameHeight`
 * (#791): the source's kept region (crop, #256) in its oriented shape
 * (#233), letterboxed inside the placement rectangle — `overlayDestRect`
 * given the dimensions the picture actually has. This is the overlay's
 * outline: its shape mask, border and shadow are drawn on it, so a crop
 * that narrows the picture narrows them too, and the transparent gutters
 * the letterbox leaves stay empty. Where the picture fills its rectangle
 * (the common case) it IS the rectangle. The export calls it in canvas
 * pixels and the preview in the frame's own units, so both trace one
 * outline.
 */
export function overlayPictureRect(
  overlay: Pick<VideoOverlay, 'x' | 'y' | 'width' | 'height' | 'crop' | 'orientation'>,
  sourceWidth: number,
  sourceHeight: number,
  frameWidth: number,
  frameHeight: number,
): FitRect {
  const shown = orientedDimensions(
    croppedDimensions({ width: sourceWidth, height: sourceHeight }, overlay.crop),
    overlay.orientation,
  )
  return overlayDestRect(overlay, shown.width, shown.height, frameWidth, frameHeight)
}

/**
 * Traces an overlay's shape mask (#266/#267) as a canvas path over its
 * outline in canvas pixels — the visible picture, `overlayPictureRect`
 * (#791) — the geometry the preview clips with (`maskClipPath` maps the
 * same shared rule to CSS), consumed here as path arguments so the two
 * renderers cut the same silhouette. The caller begins the path and decides
 * what to do with it (the export fills it as a `destination-in` alpha mask).
 */
export function traceShapeMask(
  context: CanvasRenderingContext2D,
  mask: ShapeMask,
  outline: FitRect,
): void {
  if (mask.kind === 'ellipse') {
    const shape = inscribedEllipse(outline)
    context.ellipse(shape.cx, shape.cy, shape.rx, shape.ry, 0, 0, 2 * Math.PI)
    return
  }
  context.roundRect(
    outline.x,
    outline.y,
    outline.width,
    outline.height,
    roundedCornerRadius(outline, mask.radius),
  )
}

/**
 * An overlay's border (#697) into `scratch`, then onto `context`: the
 * silhouette — the outline (the visible picture, `overlayPictureRect`,
 * #791), or the shape its mask cuts from it — stroked at
 * twice the thickness, centred on the path, with the silhouette's inside
 * then removed by a `destination-out` fill. What remains is the outside
 * offset of the shape, so the picture keeps every pixel. A filled path's
 * edge alpha survives the composite, which is why the inside is removed
 * this way rather than by an engine `clip()` (the #261 risk). The preview
 * calls this same routine on a frame-sized canvas (`OverlayBorderLayer`).
 */
export function drawOverlayBorder(
  context: CanvasRenderingContext2D,
  scratchBuffer: { canvas: CanvasImageSource; context: CanvasRenderingContext2D },
  border: OverlayBorder,
  mask: ShapeMask | undefined,
  outline: FitRect,
  frameWidth: number,
  frameHeight: number,
): void {
  const scratch = scratchBuffer.context
  const trace = () => {
    scratch.beginPath()
    if (mask === undefined) scratch.rect(outline.x, outline.y, outline.width, outline.height)
    else traceShapeMask(scratch, mask, outline)
  }
  scratch.clearRect(0, 0, frameWidth, frameHeight)
  trace()
  scratch.lineWidth = 2 * shorterSidePixels(border.thickness, frameWidth, frameHeight)
  scratch.lineJoin = 'miter'
  scratch.strokeStyle = border.color
  scratch.stroke()
  scratch.globalCompositeOperation = 'destination-out'
  scratch.fillStyle = '#fff'
  trace()
  scratch.fill()
  scratch.globalCompositeOperation = 'source-over'
  context.drawImage(scratchBuffer.canvas, 0, 0)
}

/**
 * The overlap of two rectangles (#872): where an overlay's zoomed picture
 * and its placed rectangle both are, the part of the picture that shows.
 * Empty (zero size, at the first's corner) when they do not meet.
 */
export function intersectRects(a: FitRect, b: FitRect): FitRect {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const right = Math.min(a.x + a.width, b.x + b.width)
  const bottom = Math.min(a.y + a.height, b.y + b.height)
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : { x: a.x, y: a.y, width: 0, height: 0 }
}

/** A full-frame scratch canvas and its context, as the overlay draws take them. */
export interface ScratchBuffer {
  canvas: CanvasImageSource
  context: CanvasRenderingContext2D
}

/**
 * An overlay's drop shadow (#698) onto `context`, drawn under its border and
 * picture. Three steps, each chosen so both renderers agree and no engine's
 * antialiasing of `clip()` decides an edge (the #261 risk):
 *
 * 1. `silhouette` gets the overlay's silhouette, opaque: its outline (the
 *    visible picture, `overlayPictureRect`, #791) or the shape its mask
 *    cuts from it, filled, and — with a border —
 *    stroked at twice the border's thickness, which grows it to the
 *    bordered outline `drawOverlayBorder` paints.
 * 2. `shadow` gets that silhouette drawn **once**, with the canvas shadow
 *    set, from far off the canvas: only its shadow lands, shifted back by
 *    the offset. One draw casts one shadow, so the fill and the stroke
 *    never compound their alpha where they overlap.
 * 3. The silhouette is removed from the shadow (`destination-out`), so the
 *    shadow lies only outside the overlay, as a CSS `box-shadow` does: a
 *    transparent still never shows it through. Since #791 the outline is
 *    the picture, so a letterboxed or cropped picture casts from its own
 *    edges and the shadow can fall in the gutters beside it.
 *
 * Blur is `shadowBlur`, which every engine draws (canvas `filter` is not
 * universal). The preview calls this same routine on a frame-sized canvas
 * (`OverlayShadowLayer`).
 */
export function drawOverlayShadow(
  context: CanvasRenderingContext2D,
  silhouetteBuffer: ScratchBuffer,
  shadowBuffer: ScratchBuffer,
  shadow: OverlayShadow,
  mask: ShapeMask | undefined,
  border: OverlayBorder | undefined,
  outline: FitRect,
  frameWidth: number,
  frameHeight: number,
): void {
  const silhouette = silhouetteBuffer.context
  silhouette.clearRect(0, 0, frameWidth, frameHeight)
  silhouette.beginPath()
  if (mask === undefined) silhouette.rect(outline.x, outline.y, outline.width, outline.height)
  else traceShapeMask(silhouette, mask, outline)
  silhouette.fillStyle = '#000'
  silhouette.fill()
  const grow = border === undefined ? 0 : shorterSidePixels(border.thickness, frameWidth, frameHeight)
  if (border !== undefined) {
    silhouette.lineWidth = 2 * grow
    silhouette.lineJoin = 'miter'
    silhouette.strokeStyle = '#000'
    silhouette.stroke()
  }
  const target = shadowBuffer.context
  target.clearRect(0, 0, frameWidth, frameHeight)
  // Only the bordered silhouette's box casts, so the engine blurs that box
  // rather than the whole frame — once per overlay per exported frame.
  const left = Math.max(0, Math.floor(outline.x - grow - 1))
  const top = Math.max(0, Math.floor(outline.y - grow - 1))
  const right = Math.min(frameWidth, Math.ceil(outline.x + outline.width + grow + 1))
  const bottom = Math.min(frameHeight, Math.ceil(outline.y + outline.height + grow + 1))
  if (right > left && bottom > top) {
    // Far enough left that the silhouette itself is wholly off the canvas;
    // the shadow offset brings its shadow back to where it falls.
    const away = 2 * frameWidth + 1
    target.save()
    target.shadowColor = shadowRgba(shadow.color, shadow.opacity)
    target.shadowBlur = shorterSidePixels(shadow.blur, frameWidth, frameHeight)
    target.shadowOffsetX = away + shorterSidePixels(shadow.offsetX, frameWidth, frameHeight)
    target.shadowOffsetY = shorterSidePixels(shadow.offsetY, frameWidth, frameHeight)
    const width = right - left
    const height = bottom - top
    target.drawImage(silhouetteBuffer.canvas, left, top, width, height, left - away, top, width, height)
    target.restore()
  }
  target.globalCompositeOperation = 'destination-out'
  target.drawImage(silhouetteBuffer.canvas, 0, 0)
  target.globalCompositeOperation = 'source-over'
  context.drawImage(shadowBuffer.canvas, 0, 0)
}

/**
 * The overlay video layers covering `sequenceTime`, in add order — the
 * stacking order (#145): a later overlay draws on top of an earlier one,
 * exactly as the preview's later DOM sibling paints on top. The window
 * math is the audio-track helper the preview uses (offset + trim,
 * half-open), applied structurally.
 */
export function activeVideoOverlays(
  timeline: TimelineState,
  sequenceTime: number,
): VideoOverlay[] {
  // Both overlay kinds (#294/#295) are judged by the same window test: a
  // still's window is stored as inPoint 0 / outPoint duration, so
  // videoOverlayPlaybackAt reads it correctly with no branch of its own
  // (a still carries no remaps, #700). What
  // differs is where the picture comes from — a replay element for a video
  // layer, a decoded <img> for a still — which is the composer's business,
  // not this function's.
  return videoOverlaysOf(timeline).filter(
    (overlay) => videoOverlayPlaybackAt(overlay, sequenceTime).shouldPlay,
  )
}

/**
 * One text overlay resolved against a concrete canvas resolution (#142) —
 * everything `fillText` needs, in pixels. The resolution rules are the
 * preview's exactly (#139): the type size is the overlay's `size` fraction of
 * the frame **height** (width plays no part), the block's centre sits on
 * (`x`·width, `y`·height), only explicit newlines break lines, each line is
 * centred horizontally, and lines are TEXT_LINE_HEIGHT type-sizes apart —
 * so the same overlay occupies the same frame fractions over the preview
 * stage and the export canvas, whatever their pixel sizes.
 */
export interface TextDraw {
  /** The content, split on its explicit newlines — one fillText call each. */
  lines: readonly string[]
  /** Canvas font shorthand: style, weight, px size, the curated stack. */
  font: string
  color: string
  /** Canvas x of every line's centre, px (lines centre horizontally). */
  x: number
  /** Canvas y of the first line's centre, px: the middle of its line box, not of its letters. */
  firstLineY: number
  /** Distance between adjacent line centres, px. */
  lineHeight: number
  /** Fade envelope value at the draw's instant (#177) — the globalAlpha. */
  opacity: number
  /**
   * The beginning of each line that shows while the text is typed (#1423);
   * a line not reached yet has none. Absent when every line is whole.
   */
  typedLines?: readonly string[]
}

/**
 * The canvas `font` shorthand one overlay is drawn with at a frame height:
 * style, weight, the type size in px (the `size` fraction of the frame
 * height, #139), the curated stack. The weight is always spelled out —
 * canvas font parsing rejects partial shorthands in some engines, and an
 * explicit string is deterministic. Exported on its own because it is also
 * what the text block must be *measured* with (#424): a handle drawn on a
 * box measured under any other font string would sit beside the text rather
 * than on it.
 */
export function textCanvasFont(
  text: Pick<TextOverlay, 'size' | 'font' | 'bold' | 'italic'>,
  frameHeight: number,
): string {
  const size = text.size * frameHeight
  return `${text.italic ? 'italic ' : ''}${text.bold ? 700 : 400} ${size}px ${textFontStack(text.font)}`
}

/**
 * Resolves one overlay's draw parameters against a frame size (#142) at a
 * sequence instant — the instant feeds the entrance (#1422) and the fades
 * (#177), computed by the same `textMotionAt` the preview sets as CSS
 * transform and opacity. The scale is folded into the type size and the line
 * step, both about the block's centre, which is what a transform there does.
 */
export function textDraw(
  text: TextOverlay,
  frameWidth: number,
  frameHeight: number,
  sequenceTime: number,
): TextDraw {
  const { offsetY, scale, opacity, typed } = textMotionAt(text, sequenceTime)
  const size = text.size * scale
  const lineHeight = size * frameHeight * TEXT_LINE_HEIGHT
  const lines = text.content.split('\n')
  return {
    lines,
    font: textCanvasFont({ ...text, size }, frameHeight),
    color: text.color,
    x: text.x * frameWidth,
    // The block of n lines is centred on y: its height is n·lineHeight, and
    // the first line's centre sits half of (n−1) line steps above the middle.
    firstLineY: (text.y + offsetY) * frameHeight - ((lines.length - 1) * lineHeight) / 2,
    lineHeight,
    opacity,
    ...(typed === undefined ? {} : { typedLines: typed.split('\n') }),
  }
}

/**
 * Draws one overlay's lines as the preview's line boxes hold them (#1437).
 * A browser centres the font's ascent and descent in a line's height, so
 * the baseline stands half their difference below the line's centre. How
 * far that is differs from font to font: `textBaseline = 'middle'` is the
 * middle of the em square instead, and drew the letters up to 8 % of the
 * type size above where the preview shows them. A browser whose canvas does
 * not report the font's box falls back to that.
 *
 * A line part-way through being typed (#1423) is drawn from where the whole
 * line starts, so its letters do not move as more of them come. One with
 * letters written right to left is drawn whole and cut to the part that is
 * typed (#1443): its beginning may stand anywhere in it, and an Arabic
 * letter's shape depends on the one after it.
 */
export function drawTextLines(
  context: Pick<
    CanvasRenderingContext2D,
    | 'font'
    | 'fillStyle'
    | 'textAlign'
    | 'textBaseline'
    | 'measureText'
    | 'fillText'
    | 'save'
    | 'restore'
    | 'beginPath'
    | 'rect'
    | 'clip'
  >,
  text: TextDraw,
  stretchesOf = typedStretches,
): void {
  context.font = text.font
  context.fillStyle = text.color
  // Before measuring: the font's box is measured from the current baseline.
  context.textBaseline = 'alphabetic'
  const { fontBoundingBoxAscent, fontBoundingBoxDescent } = context.measureText('x')
  let baseline = (fontBoundingBoxAscent - fontBoundingBoxDescent) / 2
  if (!Number.isFinite(baseline)) {
    context.textBaseline = 'middle'
    baseline = 0
  }
  const widthOf = (part: string) => context.measureText(part).width
  text.lines.forEach((line, lineIndex) => {
    const y = text.firstLineY + lineIndex * text.lineHeight + baseline
    const typed = text.typedLines === undefined ? line : (text.typedLines[lineIndex] ?? '')
    if (typed === line) {
      context.textAlign = 'center'
      context.fillText(line, text.x, y)
      return
    }
    if (typed === '') return
    const width = widthOf(line)
    const left = text.x - width / 2
    if (!hasRightToLeft(line)) {
      context.textAlign = 'left'
      context.fillText(typed, left, y)
      return
    }
    context.save()
    context.beginPath()
    for (const [from, to] of stretchesOf(line, typed, text.font)) {
      // Tall enough for any mark above or below the line: only the sides cut.
      context.rect(left + from * width, y - 2 * text.lineHeight, (to - from) * width, 4 * text.lineHeight)
    }
    context.clip()
    context.textAlign = 'center'
    context.fillText(line, text.x, y)
    context.restore()
  })
}

/**
 * The overlays to draw on the frame at `sequenceTime`, resolved to draw
 * parameters, in add order — the stacking order (#139): a later overlay's
 * fillText lands on top of an earlier one's, exactly as the preview's later
 * DOM sibling paints on top.
 */
export function activeTextDraws(
  timeline: TimelineState,
  sequenceTime: number,
  frameWidth: number,
  frameHeight: number,
): TextDraw[] {
  return textsOf(timeline)
    .filter((text) => textActiveAt(text, sequenceTime))
    .map((text) => textDraw(text, frameWidth, frameHeight, sequenceTime))
}

/** The videos that have a redaction, whose pictures' times must be known to place it (#1496). */
export function redactedVideoUrls(timeline: TimelineState): Set<string> {
  return new Set(
    [
      ...timeline.entries.filter((entry) => !isStillEntry(entry)),
      ...videoOverlaysOf(timeline).filter((overlay) => !isImageOverlay(overlay)),
    ].filter(({ redactions }) => (redactions ?? []).length > 0).map(({ url }) => url),
  )
}

/**
 * Whether any entry or video overlay carries color adjustments (#195) —
 * the condition under which the export needs canvas `filter` support at
 * all. An adjustment-free timeline must export exactly as before #195,
 * filter-capable browser or not.
 */
export function timelineHasBlurRedaction(timeline: TimelineState): boolean {
  return (
    timeline.entries.some((entry) => hasBlurRedaction(entry.redactions)) ||
    videoOverlaysOf(timeline).some((overlay) => hasBlurRedaction(overlay.redactions))
  )
}

export function timelineHasColorAdjustments(timeline: TimelineState): boolean {
  return (
    timeline.entries.some((entry) => entry.colorAdjustments !== undefined) ||
    videoOverlaysOf(timeline).some((overlay) => overlay.colorAdjustments !== undefined)
  )
}

/**
 * Feature check for canvas 2D `filter` (#195): browsers without support
 * (canvas filters are newer than the rest of the 2D API) expose no `filter`
 * property, and a set that does not stick is equally unusable. Probed by
 * assigning a known-valid filter and reading it back; the context's prior
 * value is restored either way.
 */
export function canvasSupportsColorFilter(context: CanvasRenderingContext2D): boolean {
  if (typeof context.filter !== 'string') return false
  const previous = context.filter
  context.filter = 'grayscale(100%)'
  const supported = context.filter !== 'none' && context.filter !== ''
  context.filter = previous
  return supported
}

/**
 * Runs `draw` with the layer's color adjustments (#195) set as the
 * context's `filter` — the same canonical string the preview sets as the
 * element's CSS filter (`colorFilterFor`, #192/#66 pattern) — and resets
 * the filter afterwards, so the next layer never inherits it. The identity
 * set draws with the context untouched: an unadjusted layer's draw calls
 * are byte-for-byte the pre-#195 ones, whether or not the browser supports
 * canvas filters at all.
 */
export function withLayerColorFilter(
  context: CanvasRenderingContext2D,
  adjustments: ColorAdjustments | undefined,
  draw: () => void,
): void {
  const filter = colorFilterFor(adjustments)
  if (filter === 'none') {
    draw()
    return
  }
  context.filter = filter
  try {
    draw()
  } finally {
    context.filter = 'none'
  }
}

/**
 * Runs `draw` with a picture effect's filters (#862) appended to whatever
 * `filter` the context carries (the entry's colour adjustments, set by
 * `withLayerColorFilter`), and puts that filter back afterwards. The same
 * functions, in the same order, as the preview's CSS `filter` on the media
 * element. `card` is the frame-shaped card after the transition's scale
 * and offset (cross-zoom and push, #181), where the preview's card lies
 * once its transform applies to its filter too: a blur's radius is
 * `radius * card.width` px, a channel offset's shift (#870) `offset *
 * card.width` px, and slices' bands (#871) shares of the card's height
 * and width. No filters, or only shifts that round to nothing, draws
 * with the context untouched.
 *
 * `draw` draws the source onto the context it is given, which is
 * `context` itself unless the look pixelates (#871, step 3b). Then the
 * source is drawn, with the context's transform and every other filter,
 * into a scratch the size of the card; that is downscaled into
 * `pixelateGrid`'s columns × rows; and the small buffer is drawn back over
 * the card with smoothing off, at the context's alpha, blend and clip. So
 * every block is one colour, and pixelate applies after the look's other
 * filters. What the caller draws after `draw` (redactions, spotlights,
 * layers) stays sharp, as it does under a blur.
 *
 * `pixelateArea` is where the blocks go, the card unless the caller says
 * otherwise. A zoomed overlay (#999) passes the part of its zoomed picture
 * that shows, which reaches past its outline into the letterbox gutters.
 * The blocks keep the card's size there, and the other filters still size
 * from the card.
 */
export function withPictureFilters(
  context: CanvasRenderingContext2D,
  filters: readonly PictureFilter[],
  card: { x: number; y: number; width: number; height: number },
  draw: (target: CanvasRenderingContext2D) => void,
  pixelateArea: { x: number; y: number; width: number; height: number } = card,
): void {
  if (filters.length === 0) {
    draw(context)
    return
  }
  const grid = pixelateAreaGrid(filters, card, pixelateArea)
  if (grid !== null && typeof document !== 'undefined') {
    // Into a pixelate scratch, the area's top-left is the scratch's origin,
    // so slices' bands are taken from the card's top less the area's.
    drawPixelated(
      context,
      pixelateArea,
      grid,
      withFilterFunctions(context.filter, filters, { ...card, y: card.y - pixelateArea.y }),
      draw,
    )
    return
  }
  const previous = context.filter
  const filter = withFilterFunctions(previous, filters, card)
  if (filter === previous) {
    draw(context)
    return
  }
  context.filter = filter
  try {
    draw(context)
  } finally {
    context.filter = previous
  }
}

/**
 * The grid a look's pixelate draws over `area` (#871), or null when it
 * does not pixelate. The block is a share of `card`'s width, so an area
 * other than the card (a zoomed overlay's visible picture, #999) keeps the
 * card's block size: the block is rescaled to a share of the area's
 * width. Shared with the preview's overlay pixelate canvas (#872), so the
 * two draw the same grid.
 */
export function pixelateAreaGrid(
  filters: readonly PictureFilter[],
  card: { width: number },
  area: { width: number; height: number },
): { columns: number; rows: number } | null {
  const block = pixelateBlock(filters)
  const areaBlock =
    block === undefined || area === card || !(area.width > 0) ? block : (block * card.width) / area.width
  return areaBlock === undefined ? null : pixelateGrid(areaBlock, area.width, area.height)
}

/**
 * Where an overlay's pixelate draws its blocks (#999): what of its picture
 * shows. Unzoomed, that is the `outline` itself. Zoomed, the picture is
 * magnified to `dest` inside the `placed` rectangle and fills the
 * letterbox gutters too, so the area is the zoomed picture inside the
 * rectangle, the same area the overlay's filter clip shows. Shared by the
 * export and the preview (#872).
 */
export function overlayPixelateArea(outline: FitRect, dest: FitRect, placed: FitRect, zoom: ZoomState): FitRect {
  return zoom.scale === 1 ? outline : intersectRects(dest, placed)
}

/**
 * A look's filter functions (#862) for a canvas draw onto `card`, joined.
 * A channel offset (#870) and slices (#871) are SVG filters in the page,
 * in canvas px, horizontal on the frame however the source was turned:
 * the canvas filters what was drawn, after the draw's own transform.
 * Pixelate (#871) writes nothing: it is drawn by downscaling.
 */
function cardFilterFunctions(
  filters: readonly PictureFilter[],
  card: { y: number; width: number; height: number },
): string {
  return pictureFilterFunctions(
    filters,
    card.width,
    'px',
    1,
    // The shift is rounded to whole canvas px, ratio 1 (#980).
    (offset) =>
      typeof document === 'undefined' ? null : channelOffsetFilterUrl(document, { dx: offset * card.width, dy: 0 }, 1),
    (bands) => (typeof document === 'undefined' ? null : slicesFilterUrl(document, exportSlices(bands, card))),
  ).join(' ')
}

/**
 * `previous` (a context's `filter`: the colour adjustments, or `none`)
 * with a look's filter functions for `card` appended, as
 * `withPictureFilters` sets it.
 */
export function withFilterFunctions(
  previous: string,
  filters: readonly PictureFilter[],
  card: { y: number; width: number; height: number },
): string {
  const functions = cardFilterFunctions(filters, card)
  return functions === '' ? previous : previous === 'none' || previous === '' ? functions : `${previous} ${functions}`
}

/**
 * The pixelate draw's two scratch canvases (#871): the card at full size,
 * then its `pixelateGrid` buffer. Kept between frames, as the texture
 * tiles are, and resized only when the card or the grid changes.
 */
const pixelateScratch: { card?: HTMLCanvasElement; grid?: HTMLCanvasElement } = {}

/** Shrinks the card into the grid, on two more canvases kept the same way (#1476). */
const averageBlocks = createBlockAverager()

function sizedScratch(slot: 'card' | 'grid', width: number, height: number): CanvasRenderingContext2D | null {
  const canvas = pixelateScratch[slot] ?? document.createElement('canvas')
  pixelateScratch[slot] = canvas
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const scratch = canvas.getContext('2d')
  if (scratch === null) return null
  scratch.setTransform(1, 0, 0, 1, 0, 0)
  scratch.clearRect(0, 0, width, height)
  return scratch
}

/**
 * Draws `draw`'s source pixelated (#871, step 3b) over `card`: into a
 * card-sized scratch under the context's transform moved to the card's
 * corner and under `filter`, then averaged into the `grid` buffer, then
 * back over the card with smoothing off. A card that
 * reaches past the frame (a push, a cross-zoom) is drawn whole, so its
 * edge blocks average only its own picture. Where the picture does not
 * cover the card (a letterboxed source), the blocks along its edge are
 * partly transparent, as the downscale averages them with nothing.
 */
function drawPixelated(
  context: CanvasRenderingContext2D,
  card: { x: number; y: number; width: number; height: number },
  grid: { columns: number; rows: number },
  filter: string,
  draw: (target: CanvasRenderingContext2D) => void,
): void {
  const transform = context.getTransform()
  const small = pixelatedCard(
    card,
    grid,
    {
      a: transform.a,
      b: transform.b,
      c: transform.c,
      d: transform.d,
      e: transform.e - card.x,
      f: transform.f - card.y,
    },
    filter,
    { enabled: context.imageSmoothingEnabled, quality: context.imageSmoothingQuality },
    draw,
  )
  if (small === null) {
    draw(context)
    return
  }
  context.save()
  try {
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.filter = 'none'
    context.imageSmoothingEnabled = false
    context.drawImage(small, card.x, card.y, card.width, card.height)
  } finally {
    context.restore()
  }
}

/**
 * The pixelate draw's first two steps (#871), shared by the export's
 * `drawPixelated` and the preview's pixelate canvas so that both average
 * the same pixels the same way: `draw` draws the source into a scratch
 * `card` in size, under `transform` (the card's top-left at its origin),
 * `filter` and the given smoothing, and that scratch is averaged into
 * `grid`'s columns × rows (`blockAverage.ts`). Returns the grid's canvas,
 * one pixel per block, valid until the next call; null without a 2D
 * context.
 */
export function pixelatedCard(
  card: { width: number; height: number },
  grid: { columns: number; rows: number },
  transform: { a: number; b: number; c: number; d: number; e: number; f: number },
  filter: string,
  smoothing: { enabled: boolean; quality: ImageSmoothingQuality },
  draw: (target: CanvasRenderingContext2D) => void,
): HTMLCanvasElement | null {
  const full = sizedScratch('card', Math.max(1, Math.ceil(card.width)), Math.max(1, Math.ceil(card.height)))
  const small = full === null ? null : sizedScratch('grid', grid.columns, grid.rows)
  if (full === null || small === null) return null
  full.setTransform(transform.a, transform.b, transform.c, transform.d, transform.e, transform.f)
  full.imageSmoothingEnabled = smoothing.enabled
  full.imageSmoothingQuality = smoothing.quality
  full.filter = filter === '' ? 'none' : filter
  draw(full)
  full.filter = 'none'
  const all = { x: 0, y: 0, width: card.width, height: card.height }
  return averageBlocks(small, full.canvas, all, grid) ? small.canvas : null
}

/**
 * Draws a picture effect's layers (#862) over `card`, the entry's
 * frame-shaped card after its transition's scale and offset: the box the
 * preview's layer element fills. Each layer draws in the look's order, at
 * full alpha, source-over: the caller makes sure that composes as the
 * preview's card does.
 *
 * - A vignette is a radial gradient on an ellipse of the card's own
 *   aspect, through its corners, as CSS's `radial-gradient(ellipse
 *   farthest-corner)` is, with the stops both renderers take from
 *   `vignetteStops`.
 * - Grain, scratches, dust, scanlines and the tracking band (#870) are each their `textureTile` for the
 *   card's aspect, put on a canvas of the tile's size and stretched over
 *   the card with smoothing, as the preview's canvas element is stretched
 *   over its box.
 */
export function drawPictureLayers(
  context: CanvasRenderingContext2D,
  layers: readonly PictureLayer[],
  card: { x: number; y: number; width: number; height: number },
): void {
  if (card.width <= 0 || card.height <= 0) return
  for (const layer of layers) {
    context.save()
    context.globalAlpha = 1
    context.globalCompositeOperation = 'source-over'
    if (layer.kind !== 'vignette') {
      context.imageSmoothingEnabled = true
      const tile = textureCanvas(layer, card.width / card.height)
      context.drawImage(tile, card.x, card.y, card.width, card.height)
    } else {
      // A circle in a space squashed to the card's aspect is the ellipse.
      context.translate(card.x + card.width / 2, card.y + card.height / 2)
      context.scale(1, card.height / card.width)
      const radius = (card.width / 2) * Math.SQRT2
      const gradient = context.createRadialGradient(0, 0, 0, 0, 0, radius)
      for (const stop of vignetteStops(layer)) {
        gradient.addColorStop(stop.offset, `rgba(0, 0, 0, ${stop.alpha})`)
      }
      context.fillStyle = gradient
      context.fillRect(-card.width / 2, -card.width / 2, card.width, card.width)
    }
    context.restore()
  }
}

/**
 * The last tile drawn of each texture kind, by its inputs: the export draws
 * the same pattern for every frame of a texture step (24 a second against
 * 30 or 60 frames), so a step's tile is built once. One per kind, so Old
 * film's grain, scratches and dust do not evict one another every frame.
 */
const textureCache = new Map<TextureLayer['kind'], { key: string; canvas: HTMLCanvasElement }>()

/** A canvas holding `textureTile`'s pixels for `layer` at `aspect`, reused while they are the same. */
function textureCanvas(layer: TextureLayer, aspect: number): HTMLCanvasElement {
  const key = textureTileKey(layer, aspect)
  const cached = textureCache.get(layer.kind)
  if (cached?.key === key) return cached.canvas
  const tile = textureTile(layer, aspect)
  const canvas = cached?.canvas ?? document.createElement('canvas')
  canvas.width = tile.width
  canvas.height = tile.height
  canvas.getContext('2d')!.putImageData(new ImageData(tile.data as Uint8ClampedArray<ArrayBuffer>, tile.width, tile.height), 0, 0)
  textureCache.set(layer.kind, { key, canvas })
  return canvas
}

/**
 * Runs `draw` with the context transformed for the layer's orientation
 * (#233) — the same shared rule (`orientationTransform`, #232) the preview
 * maps to a CSS transform, mapped here to the equivalent canvas transform.
 * `dest` is where the *oriented* picture lands on the canvas: the fit of
 * the oriented dimensions after zoom/transition mapping — the preview's
 * layer-card media box. `draw` receives the rectangle to paint the
 * unrotated source pixels into: centred on `dest` and transposed for a
 * quarter turn (the preview's swapped media box — the two letterbox ratios
 * are the same two numbers, so contain-of-rotated equals rotate-of-contained).
 *
 * The transforms compose so the flip applies in the source's own space
 * first, then the rotation — the shared rule's fixed order (a canvas
 * `translate`·`rotate`·`scale` maps drawn content scale-first, exactly as
 * CSS `rotate() scale()` applies right-to-left).
 *
 * The identity orientation calls `draw` with `dest` itself and the context
 * untouched, so an orientation-free layer's draw calls are byte-for-byte
 * the pre-#233 ones.
 */
export function withLayerOrientation(
  context: CanvasRenderingContext2D,
  orientation: Orientation | undefined,
  dest: FitRect,
  draw: (drawRect: FitRect) => void,
): void {
  if (orientation === undefined) {
    draw(dest)
    return
  }
  const { rotation, scaleX, scaleY } = orientationTransform(orientation)
  const swaps = rotation === 90 || rotation === 270
  const drawWidth = swaps ? dest.height : dest.width
  const drawHeight = swaps ? dest.width : dest.height
  context.save()
  try {
    context.translate(dest.x + dest.width / 2, dest.y + dest.height / 2)
    if (rotation !== 0) context.rotate((rotation * Math.PI) / 180)
    if (scaleX !== 1 || scaleY !== 1) context.scale(scaleX, scaleY)
    draw({ x: -drawWidth / 2, y: -drawHeight / 2, width: drawWidth, height: drawHeight })
  } finally {
    context.restore()
  }
}

/**
 * Draws a layer's source pixels into `drawRect`, honoring the layer's crop
 * (#256): a cropped layer draws only its kept source rectangle
 * (`cropSourceRect` — the shared rule from #255, the same geometry the
 * preview clips to), scaled to fill the destination box, whose shape the
 * cropped dimensions already determined upstream of the fit. A crop-free
 * layer keeps the 5-argument draw, so its calls are byte-for-byte the
 * pre-#256 ones.
 */
export function drawLayerSource(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  crop: Crop | undefined,
  sourceWidth: number,
  sourceHeight: number,
  drawRect: FitRect,
): void {
  if (crop === undefined) {
    context.drawImage(source, drawRect.x, drawRect.y, drawRect.width, drawRect.height)
    return
  }
  const src = cropSourceRect(crop, { width: sourceWidth, height: sourceHeight })
  context.drawImage(
    source,
    src.x,
    src.y,
    src.width,
    src.height,
    drawRect.x,
    drawRect.y,
    drawRect.width,
    drawRect.height,
  )
}

/**
 * One layer of a composited frame: what to draw (a playing <video> replay
 * or a still's <img>, #140), its intrinsic size, and the layer's current
 * source-clip time (the element clock for video, the export's wall clock
 * for a still) — which is what its zoom is evaluated at.
 */
export interface LayerFrame {
  source: CanvasImageSource
  sourceWidth: number
  sourceHeight: number
  time: number
  /** The source times its picture can be from, for its redactions (#1460). Left out for a still. */
  shown?: readonly PictureSpan[]
}

/** The incoming clip's frame to composite over the outgoing one, if any. */
export interface OverlayFrame {
  layer: LayerFrame
  /** Timeline index of the incoming entry (owns any zoom on this layer). */
  index: number
  type: TransitionType
  progress: number
}

/**
 * The single-frame composition, factored (#237): everything that turns "the
 * timeline at a sequence time, with these decoded sources" into pixels on
 * the shared canvas — base layer fit/zoom/crop/orientation/color, transition
 * compositing, overlay video layers, text. `exportTimeline` builds one for
 * its real-time loop and the frame snapshot (`frameSnapshot.ts`) builds one
 * for a single instant, so the two can never re-derive composition
 * independently (#66).
 */
export interface FrameComposerOptions {
  context: CanvasRenderingContext2D
  /** Output frame dimensions — the canvas size. */
  width: number
  height: number
  timeline: TimelineState
  /** Decoded <img> per still entry URL (#140). */
  stillSources: ReadonlyMap<string, HTMLImageElement>
  /** One replay element per overlay video layer (#146), in add order. */
  overlayReplays: readonly { overlay: VideoOverlay; element: HTMLVideoElement }[]
  /**
   * Where the exported window ends, in sequence seconds, for the real-time
   * loop: no video overlay then shows a picture from after it, or from after
   * its own Out point (#1457). Left out by the single-instant snapshot,
   * whose elements stand still where they were sought.
   */
  windowEnd?: number
  /** Injectable for tests (jsdom has no canvas rendering) — creates the
   * composition's off-screen buffers: the blur backdrop's downscaled buffer
   * (#260) and an overlay layer's last-frame stand-in (#319). */
  createCanvas?: () => HTMLCanvasElement
}

export interface FrameComposer {
  drawFrame: (
    layer: LayerFrame,
    entryIndex: number,
    sequenceTime: number,
    overlay?: OverlayFrame | null,
  ) => void
  videoFrame: (element: HTMLVideoElement) => LayerFrame
  /**
   * `videoFrame`, holding the last good picture across a stall (#635), and
   * from `end` on (source seconds): once the element shows a picture from
   * there or after it, the last one from before is drawn, at the source time
   * that one was taken (#1457). `redacted` says that the layer has
   * redactions, so that the picture's own time is needed too (#1460).
   */
  heldVideoFrame: (element: HTMLVideoElement, end?: number, redacted?: boolean) => LayerFrame
  /**
   * Drops the picture held of this element, for when it goes on to another
   * clip: one of the same file would otherwise stand in with the picture of
   * the clip before, without that clip's redactions (#1535).
   */
  forgetPicture: (element: HTMLVideoElement) => void
  stillFrame: (entry: TimelineEntry, time: number) => LayerFrame
  /**
   * Copies each overlay replay element's current picture into its stand-in
   * (#898), so the first frame, at `sequenceTime`, has one to fall back on.
   * Call it once the overlays are cued and before the first frame is drawn.
   */
  holdOverlayFrames: (sequenceTime: number) => void
}

/** A canvas holding a copy of an element's picture, and what it was copied from. */
interface StandIn {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  src: string
  time: number
  /** The source times the picture can be from (#1460). */
  shown: readonly PictureSpan[]
}

/** What to draw for a video layer, its intrinsic size and its source time. */
interface ReplayPicture {
  source: CanvasImageSource
  width: number
  height: number
  time: number
  /** The source times the picture can be from (#1460). */
  shown: readonly PictureSpan[]
  /** The element shows a picture from past its end; this is the last one from before (#1457). */
  pastEnd?: boolean
}

/**
 * How close to its end (source seconds) an element's picture is checked
 * (#1457). Far more than a picture was ever seen to run ahead of its clock.
 */
const NEAR_END = 1

/** A source with no more than this (seconds) after an end has no picture that starts there. */
const SOURCE_TAIL = 0.01

/**
 * The source time, relative to the in-point, at which a clip's picture must
 * stop when `into` output seconds of it are shown (#1457): the last instant
 * inside, since a frame that starts at the end itself is trimmed away. In a
 * Pause the picture stands on the paused instant, so that one still shows,
 * unless it is the end.
 */
export function lastSourceInstant(trimmed: number, effects: readonly RemapSpec[], into: number): number {
  const last = remapPlaybackAt(trimmed, effects, into - LAST_INSTANT)
  if (last.hold === null) return last.sourceTime
  return Math.min(last.sourceTime + LAST_INSTANT, trimmed - LAST_INSTANT)
}

/**
 * Whether anything is drawn over or under an entry's picture as part of its
 * card. Such a card has to be composed whole before it fades or blends
 * (#1462), and before it is cut or moved: at an edge that covers a share `c`
 * of a pixel, a picture drawn at `c` and then a redaction at `c` leave
 * `c × (1 − c)` of the picture (#1467). A picture alone can be drawn at the
 * blend's alpha, or through the cut, directly.
 */
function coversPicture(entry: TimelineEntry | undefined, look: Pick<PictureLook, 'layers'>): boolean {
  return (
    look.layers.length > 0 ||
    (entry?.redactions ?? []).length > 0 ||
    (entry?.spotlights ?? []).length > 0 ||
    entry?.backgroundFill !== undefined
  )
}

export function createFrameComposer(options: FrameComposerOptions): FrameComposer {
  const { context, width, height, timeline, stillSources, overlayReplays } = options
  // The sequence's length, for its end fades (#1232): the timeline is fixed
  // for the composer's life, so it is summed once rather than per frame.
  const sequenceTotal = totalDuration(timeline)
  // The chapter markers' times, for the progress bar's ticks (#1292): fixed
  // for the composer's life like the length above.
  const progressBarMarkerTimes = markersOf(timeline).map((marker) => marker.time)
  const createCanvas = options.createCanvas ?? (() => document.createElement('canvas'))

  /**
   * A video layer's frame, drawn from the element itself, whatever its
   * readiness. The single-instant snapshot (`frameSnapshot.ts`) uses this:
   * it waits for its sought frame to be presented (#276) and re-seeks one
   * element across renders of different instants, so a held frame from an
   * earlier render would be the wrong picture there. The real-time export
   * loop uses `heldVideoFrame` below. A redaction goes by the picture here
   * too (#1488), so that a saved frame hides what the Preview hides there.
   */
  const videoFrame = (element: HTMLVideoElement): LayerFrame => ({
    source: element,
    sourceWidth: element.videoWidth,
    sourceHeight: element.videoHeight,
    time: element.currentTime,
    shown: readSpans(element, readClock(element)),
  })

  /**
   * The export loop's base or transition layer frame: the element itself
   * while it can supply a picture, otherwise the last one it did (#635) —
   * the stand-in overlays have had since #319, through the same
   * `replayPicture`.
   *
   * #323 had concluded the base needed none: `drawFrame` clears to black
   * before drawing it, but in **Chromium** a seeking element paints its
   * retained picture, so a stalled base still drew. Measured there on a real
   * export whose primary was seeked throughout: 54 of 175 base draws had the
   * element below `HAVE_CURRENT_DATA`, and 0 of 86 presented frames were
   * black. **Firefox** does not: an element at `readyState` 1 mid-seek paints
   * nothing, so those frames recorded black. Instrumented under Firefox 153,
   * every black base draw (11 of 11 and 39 of 39, in two exports) was at
   * `readyState` 1, and a seeking element at `readyState` 4 painted
   * normally. `e2e/export-base-readiness.spec.ts` holds the property in both
   * browsers.
   *
   * What #324 warned against still holds: never *skip* or blank the layer
   * when the element is unready. Replacing its picture with an empty canvas
   * is what recorded 28 black frames of 85 in Chromium. Only a held copy of
   * the last good frame is safe.
   *
   * An element that has never decoded a frame of its current source has no
   * stand-in; it is drawn as before, and paints nothing, since there is
   * nothing truthful to hold.
   */
  const heldVideoFrame = (element: HTMLVideoElement, end = Infinity, redacted = false): LayerFrame => {
    const picture = replayPicture(element, end, redacted)
    if (picture === null) return videoFrame(element)
    return {
      source: picture.source,
      sourceWidth: picture.width,
      sourceHeight: picture.height,
      time: Math.min(picture.pastEnd ? picture.time : element.currentTime, end),
      shown: picture.shown,
    }
  }

  /**
   * A cleared frame-size scratch canvas, made on first use, on which a card
   * with more than its picture on it is composed whole (`coversPicture`)
   * before it is faded, blended, moved or cut (#862, #1462, #1467). One is
   * enough: each card is drawn onto the frame before the next is composed.
   */
  let cardScratchContext: CanvasRenderingContext2D | null = null
  const cardScratch = (): CanvasRenderingContext2D => {
    if (cardScratchContext === null) {
      cardScratchContext = createCanvas().getContext('2d')
      if (cardScratchContext === null) {
        // As for the slates below: never draw nothing silently.
        throw new ExportUnsupportedError('This browser cannot draw canvas graphics.')
      }
    }
    const { canvas } = cardScratchContext
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    cardScratchContext.clearRect(0, 0, width, height)
    return cardScratchContext
  }

  /**
   * A full-frame canvas per slate color (#143), created on first use. Sized
   * to the output frame so fitRect fills it edge to edge — a slate is the
   * whole picture, never letterboxed — while flowing through the same
   * LayerFrame draw path (transitions, slides, zooms) as every other source.
   */
  const slateSources = new Map<string, HTMLCanvasElement>()
  const slateSource = (color: string): HTMLCanvasElement => {
    const existing = slateSources.get(color)
    if (existing !== undefined) return existing
    const slate = document.createElement('canvas')
    slate.width = width
    slate.height = height
    const slateContext = slate.getContext('2d')
    if (slateContext === null) {
      // The main canvas's 2d context was already verified above; a browser
      // that granted one and refuses another is not a real case, but never
      // draw nothing silently.
      throw new ExportUnsupportedError('This browser cannot draw canvas graphics.')
    }
    slateContext.fillStyle = color
    slateContext.fillRect(0, 0, width, height)
    slateSources.set(color, slate)
    return slate
  }

  const stillFrame = (entry: TimelineEntry, time: number): LayerFrame => {
    if (isSlateEntry(entry)) {
      return { source: slateSource(entry.color as string), sourceWidth: width, sourceHeight: height, time }
    }
    const image = stillSources.get(entry.url) as HTMLImageElement
    return {
      source: image,
      sourceWidth: image.naturalWidth,
      sourceHeight: image.naturalHeight,
      time,
    }
  }

  /**
   * The blur backdrop's downscaled scratch buffer (#260), created on first
   * use — a fill-free timeline never touches it. The same fixed buffer
   * width the preview samples into (#259, `BACKDROP_BUFFER_WIDTH`), so both
   * renderers blur a copy of identical resolution; the buffer mirrors the
   * frame's aspect, so stretching it over the card never distorts.
   */
  let backdropBuffer: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } | null =
    null
  /**
   * The masked-overlay scratch buffer (#267): a full-frame canvas a masked
   * overlay paints into so the mask can cut it with a `destination-in` fill
   * before it composites — the antialias-safe technique #261 called for,
   * since a filled path's edge alpha survives the composite while engine
   * `clip()` antialiasing is not guaranteed. Created on first use — a
   * mask-free timeline never allocates it — and shared by every masked
   * overlay, each compositing before the next paints.
   */
  let maskBuffer: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } | null = null
  const maskScratch = () => {
    if (maskBuffer === null) {
      const buffer = createCanvas()
      buffer.width = width
      buffer.height = height
      const bufferContext = buffer.getContext('2d')
      if (bufferContext === null) {
        // The main canvas's 2d context was already verified; a browser that
        // granted one and refuses another is not a real case, but never
        // draw nothing silently.
        throw new ExportUnsupportedError('This browser cannot draw canvas graphics.')
      }
      maskBuffer = { canvas: buffer, context: bufferContext }
    }
    return maskBuffer
  }
  /**
   * The drop-shadow buffer (#698): `drawOverlayShadow` casts the shadow into
   * it from the silhouette `maskScratch` holds, then composites it. Created
   * on first use, so a shadow-free timeline never allocates it.
   */
  let shadowBuffer: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } | null = null
  const shadowScratch = () => {
    if (shadowBuffer === null) {
      const buffer = createCanvas()
      buffer.width = width
      buffer.height = height
      const bufferContext = buffer.getContext('2d')
      if (bufferContext === null) {
        throw new ExportUnsupportedError('This browser cannot draw canvas graphics.')
      }
      shadowBuffer = { canvas: buffer, context: bufferContext }
    }
    return shadowBuffer
  }
  /**
   * Whether this context's `filter` works, probed on the first blur draw
   * (canvas filter support is one feature — the #195 color probe answers
   * for blur too). Where it doesn't, the backdrop degrades visibly to the
   * unblurred downscaled copy (#260) — its 192px buffer stretched over the
   * frame is already soft — rather than refusing or silently drawing wrong
   * geometry; the picture and placement stay the preview's.
   */
  let backdropBlurSupported: boolean | null = null

  /**
   * Whether this context can blur, for redaction regions (#492) — the same
   * one-feature probe as the colour filter, memoized so a frame with
   * several blur regions probes once. The export and the frame snapshot
   * refuse a blur-carrying timeline up front where this is false, so this
   * exists for the paths that reach a draw anyway: `drawRedactions` fills
   * such a region solid rather than leaving it readable.
   */
  let redactionBlurSupportedMemo: boolean | null = null
  const redactionBlurSupported = (): boolean => {
    if (redactionBlurSupportedMemo === null) {
      redactionBlurSupportedMemo = canvasSupportsColorFilter(context)
    }
    return redactionBlurSupportedMemo
  }

  const redactSource = createSourceRedactor(createCanvas)
  /**
   * The picture a look's filters are given (#1479): with its redactions
   * already on it when there are any filters, since a filter can move what
   * a region hides out from under it. Without one, it is the layer's own.
   */
  const pictureForLook = (
    look: PictureLook,
    picture: RedactablePicture,
    regions: readonly RedactionRegion[] | undefined,
    sourceTime: number,
    shown: readonly PictureSpan[] | undefined,
  ): RedactablePicture =>
    look.filters.length === 0
      ? picture
      : redactSource(picture, { regions, sourceTime, shown, blurSupported: redactionBlurSupported() })

  /**
   * An entry's background-fill backdrop (#260): what the preview renders as
   * the layer card's first child (#259), drawn here under the fitted media.
   * The backdrop is the card's own face — the full frame mapped through the
   * same zoom and transition scale/offset chain the fitted media rides — so
   * it moves, scales, and fades with its entry exactly as the preview's
   * card-child backdrop does. A fitted picture already covering the frame
   * leaves no bars to fill: matching-aspect entries draw no backdrop at
   * all, keeping their frames byte-identical to fill-free ones.
   */
  const drawLayerBackdrop = (
    target: CanvasRenderingContext2D,
    fill: BackgroundFill | undefined,
    layer: LayerFrame,
    crop: Crop | undefined,
    orientation: Orientation | undefined,
    fitted: FitRect,
    zoom: ZoomState,
    transitionScale: number,
    offsetX: number,
    offsetY: number,
    redactions: readonly RedactionRegion[] | undefined,
  ) => {
    if (fill === undefined) return
    if (fitted.width >= width - 0.001 && fitted.height >= height - 0.001) return
    const frameRect = { x: 0, y: 0, width, height }
    const zoomedCard = zoom.scale === 1 ? frameRect : zoomRect(frameRect, zoom, width, height)
    const card = scaleRectAboutCenter(zoomedCard, transitionScale, width, height)
    const dest = { x: card.x + offsetX, y: card.y + offsetY, width: card.width, height: card.height }
    if (fill.kind === 'color') {
      target.fillStyle = fill.color
      target.fillRect(dest.x, dest.y, dest.width, dest.height)
      return
    }
    // A source with no decodable dimensions has no picture to blur; the
    // frame's own black stays, exactly as the preview's not-ready skip.
    if (layer.sourceWidth <= 0 || layer.sourceHeight <= 0) return
    if (backdropBuffer === null) {
      const buffer = createCanvas()
      const bufferContext = buffer.getContext('2d')
      if (bufferContext === null) {
        // The main canvas's 2d context was already verified; a browser that
        // granted one and refuses another is not a real case, but never
        // draw nothing silently.
        throw new ExportUnsupportedError('This browser cannot draw canvas graphics.')
      }
      backdropBuffer = { canvas: buffer, context: bufferContext }
    }
    const { canvas: buffer, context: bufferContext } = backdropBuffer
    const bufferHeight = Math.max(1, Math.round((BACKDROP_BUFFER_WIDTH * height) / width))
    if (buffer.width !== BACKDROP_BUFFER_WIDTH) buffer.width = BACKDROP_BUFFER_WIDTH
    if (buffer.height !== bufferHeight) buffer.height = bufferHeight
    // The buffer composes exactly as the preview's backdrop canvas (#259):
    // the shared crop rule then orientation, into the shared cover-fit
    // overscan rectangle — the same picture, at the same buffer resolution.
    const dims = orientedDimensions(
      croppedDimensions({ width: layer.sourceWidth, height: layer.sourceHeight }, crop),
      orientation,
    )
    const rect = backdropRect(dims, { width: BACKDROP_BUFFER_WIDTH, height: bufferHeight })
    withLayerOrientation(bufferContext, orientation, rect, (drawRect) => {
      drawLayerSource(
        bufferContext,
        layer.source,
        crop,
        layer.sourceWidth,
        layer.sourceHeight,
        drawRect,
      )
      // The backdrop is a cover-fit copy of this entry's own picture (#259),
      // so an unredacted one would show — softened, but shown — exactly what
      // the region in front of it hides (#492). It is redacted at the same
      // point in the same chain as the fitted media below.
      drawRedactions({
        context: bufferContext,
        source: layer.source,
        regions: redactions,
        sourceTime: layer.time,
        shown: layer.shown,
        crop,
        sourceWidth: layer.sourceWidth,
        sourceHeight: layer.sourceHeight,
        drawRect,
        createCanvas,
        blurSupported: backdropBlurSupported ?? true,
      })
    })
    if (backdropBlurSupported === null) {
      backdropBlurSupported = canvasSupportsColorFilter(context)
    }
    if (backdropBlurSupported) {
      // The shared strength (#259): the blur fraction of the drawn card's
      // shorter side — the frame's when unzoomed, scaling with the card
      // under zooms and cross-zooms exactly as the preview's CSS transform
      // scales its rendered blur. An incoming transition layer's backdrop
      // draws inside its entry's color filter (#218): the blur composes
      // BEFORE that filter (canvas filter lists apply left to right — the
      // preview's card filter wraps the already-blurred backdrop child),
      // and the active filter is restored afterwards, never wiped — the
      // media drawn next still carries its color adjustments.
      const previous = target.filter
      const blur = `blur(${backdropBlurRadius({ width: dest.width, height: dest.height })}px)`
      target.filter = previous === 'none' || previous === '' ? blur : `${blur} ${previous}`
      try {
        target.drawImage(buffer, dest.x, dest.y, dest.width, dest.height)
      } finally {
        target.filter = previous
      }
    } else {
      target.drawImage(buffer, dest.x, dest.y, dest.width, dest.height)
    }
  }

  /**
   * The last picture each replay element supplied: overlays since #319, and
   * the base and transition layers since #635 (see `heldVideoFrame`).
   *
   * The export used to *skip* an overlay layer whose element was below
   * `HAVE_CURRENT_DATA`, which deleted the layer from that frame's output
   * and let the base show through — the color slate covering an overlay for
   * a frame that the customer reported in #317. Drawing the layer from a
   * copy of its last supplied frame instead is what fixed it.
   *
   * **What the skip cost, measured** (#324, on real exports with the
   * element seeked throughout, the way `alignReplayClock` snaps a drifted
   * clock): with the skip, 34 of 82 presented frames lost the overlay; with
   * this stand-in, 0 of 84.
   *
   * **Why it is kept, which is not what #319 and #322 said.** Both claimed
   * `drawImage` of an element below `HAVE_CURRENT_DATA` draws nothing. That
   * is false, and #323 was filed and closed on the strength of it: an
   * element that has already decoded a frame paints its *retained* frame
   * while seeking — measured at `readyState` 1, full alpha — exactly as a
   * <video> in the DOM does. Deleting the skip and drawing the element live
   * would therefore also have fixed #319 (measured: 0 of 87 frames lost).
   * So this stand-in is not repairing a `drawImage` limitation; it is making
   * the composition independent of a browser detail the export would
   * otherwise lean on implicitly — that a media element keeps a paintable
   * frame across a seek, which nothing specifies it must.
   *
   * That is a real but modest benefit against one canvas copy per overlay
   * per frame (0.02 ms for a 320×180 source, 0.43 ms at 720p, 1.23 ms at
   * 1080p, of a 33 ms budget at 30 fps). Weigh those numbers, not the
   * `drawImage` claim, if this is ever revisited — and note that dropping it
   * needs the `videoWidth === 0` guard below kept in some form, since an
   * element that has never decoded anything genuinely does paint nothing.
   *
   * Keyed by element, so a layer's stand-in follows its own replay element
   * and is re-made if the source's intrinsic size ever changes. The base's
   * replay element is re-pointed at each sequence entry's source in turn, so
   * a stand-in also records the source it was copied from and stands in only
   * for that one: a held frame of the previous clip is not this clip's frame.
   */
  const standIns = new Map<HTMLVideoElement, StandIn>()
  /** A second canvas per element, for `pictureNearEnd`'s copies (#1457). */
  const spares = new Map<HTMLVideoElement, StandIn>()
  const readClock = createPictureClock()
  const readSpans = createPictureSpans()

  /** Where each overlay's picture stops, in its source's seconds (#1457). */
  const overlayEnds = new Map<string, number>(
    options.windowEnd === undefined
      ? []
      : overlayReplays.map(({ overlay }) => [
          overlay.id,
          overlay.inPoint +
            lastSourceInstant(
              overlay.outPoint - overlay.inPoint,
              overlay.remaps ?? [],
              Math.min(overlayOutputDuration(overlay), options.windowEnd! - overlay.offset),
            ),
        ]),
  )

  /**
   * The replay element for a video overlay layer. Absent only if a caller
   * built a replay list that disagrees with the timeline, which the draw
   * loop treats as nothing to draw rather than an error — the same posture
   * as an element that has never decoded a frame.
   */
  const replayElementFor = (layer: VideoOverlay): HTMLVideoElement | null =>
    overlayReplays.find(({ overlay }) => overlay.id === layer.id)?.element ?? null

  /**
   * What to draw for a **still** overlay layer (#295): its decoded <img>,
   * with the natural size to measure crop and placement against — the same
   * source and the same intrinsic-size rule a still sequence entry uses
   * (#140), read from the shared `stillSources` map by URL.
   *
   * Null when the image is missing or has not decoded, matching the video
   * path's "nothing truthful to draw, so skip" rule. A still cannot stall
   * mid-export the way a replay element can — it is loaded before recording
   * starts and never seeks — so it needs no stand-in and no last-frame
   * memory (#319 exists for elements that lose their picture; an <img>
   * does not).
   */
  const overlayStillPicture = (
    layer: VideoOverlay,
  ): { source: CanvasImageSource; width: number; height: number } | null => {
    const image = stillSources.get(layer.url)
    if (image === undefined || image.naturalWidth === 0 || image.naturalHeight === 0) return null
    return { source: image, width: image.naturalWidth, height: image.naturalHeight }
  }

  /** The last picture `replayPicture` drew from the element's current source, and its source time. */
  const heldPicture = (element: HTMLVideoElement): ReplayPicture | null => {
    const standIn = standIns.get(element)
    if (standIn === undefined || standIn.src !== element.currentSrc) return null
    return { source: standIn.canvas, width: standIn.canvas.width, height: standIn.canvas.height, time: standIn.time, shown: standIn.shown }
  }

  /**
   * Copies the element's current picture into its canvas in `copies`, which
   * is made anew when the picture's size changes. Null when the browser
   * refuses the canvas a context.
   */
  const copyPicture = (
    copies: Map<HTMLVideoElement, StandIn>,
    element: HTMLVideoElement,
    clock: number,
    redacted: boolean,
  ): StandIn | null => {
    let copy = copies.get(element)
    if (
      copy === undefined ||
      copy.canvas.width !== element.videoWidth ||
      copy.canvas.height !== element.videoHeight
    ) {
      const canvas = createCanvas()
      canvas.width = element.videoWidth
      canvas.height = element.videoHeight
      const copyContext = canvas.getContext('2d')
      if (copyContext === null) return null
      copy = { canvas, context: copyContext, src: '', time: 0, shown: [] }
      copies.set(element, copy)
    }
    const { canvas, context: onto } = copy
    const draw = () => onto.drawImage(element, 0, 0, canvas.width, canvas.height)
    // Asking a browser for its picture's time costs a little, so only then.
    if (redacted) copy.shown = readSpans(element, clock, draw)
    else {
      draw()
      copy.shown = []
    }
    copy.src = element.currentSrc
    copy.time = element.currentTime
    return copy
  }

  /**
   * What to draw for a video layer this frame, with the intrinsic size to
   * measure its crop and placement against: the element itself while it can
   * supply a picture, otherwise the last one it did. Given an `end`, never a
   * picture from there or after it (`pictureNearEnd`).
   *
   * A `redacted` layer is drawn from the copy (#1460): the copy is what
   * `shown` was read of, and the element can be a picture further on by the
   * time it is drawn. That goes for a paused one too (#1513): the picture it
   * was sought to can come on between the two.
   *
   * Null only for an element that has never decoded a frame. That case is
   * the one where `drawImage` really does paint nothing (measured: alpha 0),
   * so there is nothing truthful to draw and skipping remains right.
   */
  const replayPicture = (element: HTMLVideoElement, end = Infinity, redacted = false): ReplayPicture | null => {
    // Read on every frame, since it learns from how the clock moves.
    const clock = readClock(element)
    if (
      element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      element.videoWidth > 0 &&
      element.videoHeight > 0
    ) {
      // A source that ends here too has no later picture to keep out.
      const checked = element.currentTime > end - NEAR_END && !(element.duration <= end + SOURCE_TAIL)
      if (checked) return pictureNearEnd(element, end, clock, redacted)
      // Refresh the stand-in from the frame about to be drawn, so the next
      // frame the element cannot supply one has the true previous picture
      // rather than a stale or empty one. A browser that granted the output
      // canvas a 2d context and refuses another is not a real case; the live
      // element is drawn and carries no stand-in rather than failing an
      // export over the fallback path.
      const copy = copyPicture(standIns, element, clock, redacted)
      const live = livePicture(element, copy, clock, redacted)
      return redacted ? (heldPicture(element) ?? live) : live
    }
    return heldPicture(element)
  }

  const livePicture = (
    element: HTMLVideoElement,
    copy: StandIn | null,
    clock: number,
    redacted: boolean,
  ): ReplayPicture => ({
    source: element,
    width: element.videoWidth,
    height: element.videoHeight,
    time: element.currentTime,
    shown: copy?.shown ?? (redacted ? readSpans(element, clock) : []),
  })

  /**
   * `replayPicture` close to where the element's picture must stop (#1457).
   * The picture an element shows runs ahead of its `currentTime`: up to
   * 48 ms, measured in both browsers, so the clock alone lets a trimmed-away
   * picture through. It can also change between two calls. So the picture is
   * copied first and asked for its time after: a playing element only goes
   * forward, so when the answer is before the end, the copy is too, and the
   * copy is what is drawn.
   *
   * A paused element's picture does not move on, so it is drawn itself, as
   * away from the end. It has just been cued, and the first draw after a
   * seek can still paint black or the picture from before it (#276, #1131);
   * that way it is not also the only draw. The same goes for an element
   * nothing was held of yet. A `redacted` one is always drawn from the copy,
   * as in `replayPicture`.
   */
  const pictureNearEnd = (
    element: HTMLVideoElement,
    end: number,
    clock: number,
    redacted: boolean,
  ): ReplayPicture => {
    const held = heldPicture(element)
    const pastEnd = () => (shownTime(element) ?? clock) >= end
    // Nothing held means nothing of this source was drawn yet: the picture
    // it was cued to is the only one there is.
    if (held !== null && pastEnd()) return { ...held, pastEnd: true }
    const copy = copyPicture(spares, element, clock, redacted)
    const live = livePicture(element, copy, clock, redacted)
    if (copy === null) return live
    if (held !== null && pastEnd()) return { ...held, pastEnd: true }
    const previous = standIns.get(element)
    standIns.set(element, copy)
    if (previous === undefined) spares.delete(element)
    else spares.set(element, previous)
    return !redacted && (element.paused || held === null) ? live : (heldPicture(element) ?? live)
  }

  /**
   * Seeds every overlay's stand-in from the frame its element was cued to
   * (#898). `replayPicture` makes a stand-in only when it draws the live
   * element, so before this an overlay had none until its first drawn
   * frame. That left the first frame exposed. On a sequence that opens on a
   * slate or still, the export's first tick syncs the overlays before it
   * draws, and that sync assigns a paused element's `currentTime` as it
   * starts playback. Even an assignment of the time it already holds
   * starts a seek, so the element dropped to `HAVE_METADATA`. Measured in
   * Chromium: readyState 4 → 1, seeking true, on the same tick. Firefox kept
   * readyState 4 through the same seek (CI run 45477374749). The layer had
   * never been drawn, so Chromium skipped it: the customer's export opened
   * without its overlays for two frames (#896). A sequence that opens on a video
   * draws its first frame before any sync, which seeded the stand-ins and
   * hid the gap.
   *
   * The cued frame is the right picture only where it is the frame due at
   * the export's first instant. `exportTimeline` cues each overlay to that
   * frame: the in-point for a whole-sequence export or an overlay that
   * starts later, and the frame partway in for a range export (#385) that
   * opens inside the overlay (#901). The check stays, so an element cued
   * anywhere else holds nothing: a frame or two of the wrong picture would
   * be no better than none. The tolerance is the export's own for a
   * playing overlay (`AUDIO_DRIFT_EPSILON`). An element whose cue never
   * reached a decoded frame is skipped as well, as `replayPicture` skips
   * it.
   */
  const holdOverlayFrames = (sequenceTime: number) => {
    for (const { overlay, element } of overlayReplays) {
      const due = videoOverlayPlaybackAt(overlay, sequenceTime).sourceTime
      if (Math.abs(element.currentTime - due) <= AUDIO_DRIFT_EPSILON) {
        replayPicture(element, Infinity, (overlay.redactions ?? []).length > 0)
      }
    }
  }

  const drawFrame = (
    layer: LayerFrame,
    entryIndex: number,
    sequenceTime: number,
    overlay: OverlayFrame | null = null,
  ) => {
    context.fillStyle = '#000'
    context.fillRect(0, 0, width, height)
    // The frame's own aspect reaches the rule (#857): a pattern reveal that
    // keeps its proportions is drawn from it, exactly as the preview does.
    const spec =
      overlay !== null
        ? transitionLayerSpec(overlay.type, overlay.progress, transitionRegistry, width / height)
        : null
    // The entry's orientation (#233): the fit sees the oriented shape — a
    // quarter-turned clip letterboxes like a portrait source — and the draw
    // below rotates/flips the source pixels into that box, exactly the
    // preview's card/media split (#232). Slates never carry one (#232).
    const outgoingOrientation = timeline.entries[entryIndex]?.orientation
    // The entry's crop (#256): the fit sees the kept region's shape — crop
    // before orientation, the shared rule's fixed order (#255) — and the
    // draw below paints only the kept source rectangle into that box.
    const outgoingCrop = timeline.entries[entryIndex]?.crop
    const outgoingDims = orientedDimensions(
      croppedDimensions({ width: layer.sourceWidth, height: layer.sourceHeight }, outgoingCrop),
      outgoingOrientation,
    )
    const rect = fitRect(outgoingDims.width, outgoingDims.height, width, height)
    // Each layer's zoom (#65) at its own source time: applied per layer,
    // before the transition compositing, so a zoomed clip can be either side
    // of a transition. The identity zoom leaves the fitted rect untouched —
    // a zoomless timeline draws exactly as before.
    const zoom = zoomAt(timeline, entryIndex, layer.time)
    // The entry's picture effects (#862) at the same source time: filters
    // on the source draw below, layers over the card after it.
    const outgoingLook = pictureLookAt(timeline, entryIndex, layer.time)
    const zoomed = zoom.scale === 1 ? rect : zoomRect(rect, zoom, width, height)
    // Cross-zoom (#181) scales the outgoing layer about the frame centre —
    // the same outermost scale the preview's transform applies. Scale 1 (all
    // other types) leaves the rect untouched.
    const dest = scaleRectAboutCenter(zoomed, spec?.outgoingScale ?? 1, width, height)
    // The outgoing card (#862): the frame after the transition's scale and
    // offset, where the preview's card lies once its transform applies. Its
    // picture effect's filters size from it, and its layers draw over it.
    const scaledCard = scaleRectAboutCenter({ x: 0, y: 0, width, height }, spec?.outgoingScale ?? 1, width, height)
    // Pushes (#181) move the outgoing layer off the frame; every other type
    // has zero outgoing offsets.
    const outgoingOffset = {
      x: (spec?.outgoingOffsetXFraction ?? 0) * width,
      y: (spec?.outgoingOffsetYFraction ?? 0) * height,
    }
    // A clip with something on it moves as one picture: it is composed where
    // it stands and then drawn at its offset, so that an edge that lands
    // between two pixels shows nothing of what a redaction hides (#1467).
    const outgoingCovered = coversPicture(timeline.entries[entryIndex], outgoingLook)
    const outgoingApart = outgoingCovered && (outgoingOffset.x !== 0 || outgoingOffset.y !== 0)
    const outgoingContext = outgoingApart ? cardScratch() : context
    const outgoingShift = outgoingApart ? { x: 0, y: 0 } : outgoingOffset
    const outgoingCard = {
      ...scaledCard,
      x: scaledCard.x + outgoingShift.x,
      y: scaledCard.y + outgoingShift.y,
    }
    // A clip that fades is faded with everything on it, as one picture. Drawn
    // at the fade's alpha one after another, a redaction would leave some of
    // what it covers showing (#1462). The outgoing clip is the first thing
    // over the black stage, so it is drawn in full and black is then drawn
    // over it at the rest of the fade: the same `alpha × card`.
    const outgoingAlpha = spec?.outgoingAlpha ?? 1
    const fadedAfter = outgoingAlpha < 1 && outgoingCovered
    context.globalAlpha = fadedAfter ? 1 : outgoingAlpha
    // The entry's background fill (#260) draws under its fitted media,
    // outside the color filter below — the preview's base-layer filter
    // applies to the media element alone, not its backdrop sibling (#259).
    drawLayerBackdrop(
      outgoingContext,
      timeline.entries[entryIndex]?.backgroundFill,
      layer,
      outgoingCrop,
      outgoingOrientation,
      rect,
      zoom,
      spec?.outgoingScale ?? 1,
      outgoingShift.x,
      outgoingShift.y,
      timeline.entries[entryIndex]?.redactions,
    )
    // The entry's color adjustments (#195): the same canonical filter string
    // the preview sets as the element's CSS filter (#192), applied to
    // exactly this layer's draw.
    withLayerColorFilter(outgoingContext, timeline.entries[entryIndex]?.colorAdjustments, () => {
      withLayerOrientation(
        outgoingContext,
        outgoingOrientation,
        {
          x: dest.x + outgoingShift.x,
          y: dest.y + outgoingShift.y,
          width: dest.width,
          height: dest.height,
        },
        (drawRect) => {
          const picture = pictureForLook(
            outgoingLook,
            { source: layer.source, width: layer.sourceWidth, height: layer.sourceHeight },
            timeline.entries[entryIndex]?.redactions,
            layer.time,
            layer.shown,
          )
          withPictureFilters(outgoingContext, outgoingLook.filters, outgoingCard, (target) => {
            drawLayerSource(target, picture.source, outgoingCrop, picture.width, picture.height, drawRect)
          })
          // Redactions (#492) paint over the picture inside the same
          // orientation transform and the same colour filter, so they ride
          // every zoom, transition and rotation the layer does.
          //
          // Spotlights (#532) dim around their regions AFTER the redactions,
          // in the same transform, so a redacted area outside every lit
          // region is dimmed with the rest of the picture (#663). The order
          // costs no privacy: `drawSpotlights` only fills dark over what is
          // already on the canvas and never re-samples the source, so the
          // dim cannot re-reveal what a redaction hides. Every layer path
          // below, and the preview's `RegionOverlay`, keeps this order.
          drawRedactions({
            context: outgoingContext,
            source: layer.source,
            regions: timeline.entries[entryIndex]?.redactions,
            sourceTime: layer.time,
            shown: layer.shown,
            crop: outgoingCrop,
            sourceWidth: layer.sourceWidth,
            sourceHeight: layer.sourceHeight,
            drawRect,
            createCanvas,
            blurSupported: redactionBlurSupported(),
          })
          drawSpotlights({
            context: outgoingContext,
            regions: timeline.entries[entryIndex]?.spotlights,
            sourceTime: layer.time,
            crop: outgoingCrop,
            sourceWidth: layer.sourceWidth,
            sourceHeight: layer.sourceHeight,
            drawRect,
            createCanvas,
            blurSupported: redactionBlurSupported(),
          })
        },
      )
    })
    if (outgoingLook.layers.length > 0) {
      // The outgoing entry's effect layers (#862) over its card: the frame
      // after the transition's scale and offset, which is where the
      // preview's layer element sits once the card's transform applies.
      drawPictureLayers(outgoingContext, outgoingLook.layers, outgoingCard)
    }
    if (outgoingApart) context.drawImage(outgoingContext.canvas, outgoingOffset.x, outgoingOffset.y)
    if (fadedAfter) {
      context.globalAlpha = 1 - outgoingAlpha
      context.fillStyle = '#000'
      context.fillRect(0, 0, width, height)
    }
    if (overlay !== null && spec !== null) {
      // The incoming entry's orientation (#233) and crop (#256), exactly as
      // the outgoing's.
      const incomingOrientation = timeline.entries[overlay.index]?.orientation
      const incomingCrop = timeline.entries[overlay.index]?.crop
      const incomingDims = orientedDimensions(
        croppedDimensions(
          { width: overlay.layer.sourceWidth, height: overlay.layer.sourceHeight },
          incomingCrop,
        ),
        incomingOrientation,
      )
      const incoming = fitRect(incomingDims.width, incomingDims.height, width, height)
      const incomingZoom = zoomAt(timeline, overlay.index, overlay.layer.time)
      const incomingLook = pictureLookAt(timeline, overlay.index, overlay.layer.time)
      const incomingZoomed =
        incomingZoom.scale === 1 ? incoming : zoomRect(incoming, incomingZoom, width, height)
      // Cross-zoom's incoming scale (#181), about the frame centre, applied
      // outside the entry's own zoom — the preview composes its transforms
      // the same way. The card (backing, reveal clip, ellipse) scales with
      // its content, so every card-space region below maps through the same
      // scale-then-offset the fitted clip does.
      const incomingScale = spec.incomingScale
      const incomingDest = scaleRectAboutCenter(incomingZoomed, incomingScale, width, height)
      const card = scaleRectAboutCenter(
        { x: 0, y: 0, width, height },
        incomingScale,
        width,
        height,
      )
      const incomingOffset = { x: spec.incomingOffsetXFraction * width, y: spec.incomingOffsetYFraction * height }
      context.globalAlpha = spec.incomingAlpha
      // `lighter` sums the two layers, making the crossfade a true dissolve
      // over the black stage (see transitionLayerSpec).
      context.globalCompositeOperation = spec.additive ? 'lighter' : 'source-over'
      // A zoomed rect reaches beyond the frame; on a backed card that spill
      // must not cover the outgoing clip outside the card's own slice of the
      // frame, so clip to the card region — the same region the preview cuts
      // with clip-path (#64). Unbacked (crossfade) layers spill only past the
      // canvas edges, which clip by themselves.
      const clipToCard = incomingZoom.scale !== 1 && spec.incomingBacking
      // A wipe's reveal rectangle (#181), in the card's own space (equal to
      // frame space while the card is unoffset, travelling with it
      // otherwise) — the same region the preview cuts with clip-path.
      const clipToReveal = spec.incomingClip !== null
      // An iris's reveal ellipse (#181), likewise card-space — the same
      // region the preview masks with a radial gradient.
      const clipToEllipse = spec.incomingEllipse !== null
      // A pattern's reveal polygons (#857), likewise card-space — the same
      // union the preview masks with an SVG path.
      const clipToPolygons = spec.incomingPolygons !== null
      if (clipToCard || clipToReveal || clipToEllipse || clipToPolygons) context.save()
      if (clipToCard) {
        context.beginPath()
        context.rect(
          card.x + incomingOffset.x,
          card.y + incomingOffset.y,
          card.width,
          card.height,
        )
        context.clip()
      }
      if (spec.incomingClip !== null) {
        // Successive clips intersect, exactly as the preview folds the
        // reveal into the zoom's inset.
        const reveal = scaleRectAboutCenter(
          {
            x: spec.incomingClip.x * width,
            y: spec.incomingClip.y * height,
            width: spec.incomingClip.width * width,
            height: spec.incomingClip.height * height,
          },
          incomingScale,
          width,
          height,
        )
        context.beginPath()
        context.rect(
          reveal.x + spec.incomingOffsetXFraction * width,
          reveal.y + spec.incomingOffsetYFraction * height,
          reveal.width,
          reveal.height,
        )
        context.clip()
      }
      if (spec.incomingEllipse !== null) {
        // The iris (#181): the incoming card paints only inside the centred
        // ellipse (or, inverted, only outside it — the full-frame rect plus
        // the ellipse under the even-odd rule). Radii are fractions of the
        // frame dimensions, matching the preview's radial-gradient mask.
        const { radiusFraction, invert } = spec.incomingEllipse
        context.beginPath()
        if (invert) context.rect(0, 0, width, height)
        context.ellipse(
          width / 2 + spec.incomingOffsetXFraction * width,
          height / 2 + spec.incomingOffsetYFraction * height,
          radiusFraction * incomingScale * width,
          radiusFraction * incomingScale * height,
          0,
          0,
          2 * Math.PI,
        )
        context.clip(invert ? 'evenodd' : 'nonzero')
      }
      if (spec.incomingPolygons !== null) {
        // The pattern reveal (#857): every polygon in one path, filled
        // under the non-zero rule — `windRevealPolygons` winds them all
        // the same way, so overlapping pieces join instead of cutting
        // holes, exactly as the preview's SVG mask fills them. Points map
        // through the card's scale about the centre and its offset, as the
        // reveal rectangle above does.
        context.beginPath()
        for (const polygon of windRevealPolygons(spec.incomingPolygons)) {
          polygon.forEach((point, index) => {
            const x =
              width / 2 + (point.x * width - width / 2) * incomingScale +
              spec.incomingOffsetXFraction * width
            const y =
              height / 2 + (point.y * height - height / 2) * incomingScale +
              spec.incomingOffsetYFraction * height
            if (index === 0) context.moveTo(x, y)
            else context.lineTo(x, y)
          })
          context.closePath()
        }
        context.clip('nonzero')
      }
      // What is on the incoming card (its redactions, spotlights, background
      // fill and effect layers, #862) belongs to it before it blends, moves
      // or is cut. While it blends (a crossfade's sum, a cross-zoom's
      // fade-in), a redaction drawn straight over the canvas would blend too:
      // black added to the picture it covers hides nothing (#1462), and a
      // darkening would darken the outgoing clip under it. Along the edge of
      // a reveal, or of a card between two pixels, picture and redaction
      // would each cover a share of the pixel and leave some of the picture
      // showing, a line that sweeps over all of it as the edge moves (#1467).
      // So the card is composed alone first, at full alpha, where it stands,
      // and then drawn once: at its offset, through the clips above, at the
      // transition's alpha and blend, as the preview composes its card
      // element before it masks, moves and blends it.
      const cut = clipToCard || clipToReveal || clipToEllipse || clipToPolygons
      const incomingApart =
        coversPicture(timeline.entries[overlay.index], incomingLook) &&
        (spec.incomingAlpha < 1 || spec.additive || cut || incomingOffset.x !== 0 || incomingOffset.y !== 0)
      const incomingContext = incomingApart ? cardScratch() : context
      const incomingShift = incomingApart ? { x: 0, y: 0 } : incomingOffset
      // The card once its offset applies too (#862): where its picture
      // effect's filters size from and its layers draw.
      const incomingCard = { ...card, x: card.x + incomingShift.x, y: card.y + incomingShift.y }
      // The incoming entry's own color adjustments (#195) cover its whole
      // card — backing included — exactly as the preview's CSS filter covers
      // the element's background along with its pixels (#192/#218).
      withLayerColorFilter(incomingContext, timeline.entries[overlay.index]?.colorAdjustments, () => {
        if (spec.incomingBacking) {
          // The incoming layer is a full-frame card (#74): black backing the
          // size of the whole frame, moving with the clip fitted inside it.
          incomingContext.fillStyle = '#000'
          incomingContext.fillRect(incomingCard.x, incomingCard.y, incomingCard.width, incomingCard.height)
        }
        // The incoming entry's background fill (#260), over the backing and
        // under the fitted media — the preview's card stacking (#259). It
        // sits inside this color filter because the preview's incoming
        // filter covers the whole card, children included (#218).
        drawLayerBackdrop(
          incomingContext,
          timeline.entries[overlay.index]?.backgroundFill,
          overlay.layer,
          incomingCrop,
          incomingOrientation,
          incoming,
          incomingZoom,
          incomingScale,
          incomingShift.x,
          incomingShift.y,
          timeline.entries[overlay.index]?.redactions,
        )
        withLayerOrientation(
          incomingContext,
          incomingOrientation,
          {
            x: incomingDest.x + incomingShift.x,
            y: incomingDest.y + incomingShift.y,
            width: incomingDest.width,
            height: incomingDest.height,
          },
          (drawRect) => {
            const picture = pictureForLook(
              incomingLook,
              {
                source: overlay.layer.source,
                width: overlay.layer.sourceWidth,
                height: overlay.layer.sourceHeight,
              },
              timeline.entries[overlay.index]?.redactions,
              overlay.layer.time,
              overlay.layer.shown,
            )
            withPictureFilters(incomingContext, incomingLook.filters, incomingCard, (target) => {
              drawLayerSource(target, picture.source, incomingCrop, picture.width, picture.height, drawRect)
            })
            drawRedactions({
              context: incomingContext,
              source: overlay.layer.source,
              regions: timeline.entries[overlay.index]?.redactions,
              sourceTime: overlay.layer.time,
              shown: overlay.layer.shown,
              crop: incomingCrop,
              sourceWidth: overlay.layer.sourceWidth,
              sourceHeight: overlay.layer.sourceHeight,
              drawRect,
              createCanvas,
              blurSupported: redactionBlurSupported(),
            })
            drawSpotlights({
              context: incomingContext,
              regions: timeline.entries[overlay.index]?.spotlights,
              sourceTime: overlay.layer.time,
              crop: incomingCrop,
              sourceWidth: overlay.layer.sourceWidth,
              sourceHeight: overlay.layer.sourceHeight,
              drawRect,
              createCanvas,
              blurSupported: redactionBlurSupported(),
            })
          },
        )
      })
      if (incomingLook.layers.length > 0) {
        drawPictureLayers(incomingContext, incomingLook.layers, incomingCard)
      }
      if (incomingApart) context.drawImage(incomingContext.canvas, incomingOffset.x, incomingOffset.y)
      if (cut) context.restore()
      context.globalCompositeOperation = 'source-over'
    }
    if (spec !== null && spec.veil !== null) {
      // A fade-through-color's veil (#181): a full-frame color layer above
      // the transition's two clips, beneath overlay video layers and text —
      // the same stacking the preview's veil element has.
      context.globalAlpha = spec.veil.alpha
      context.fillStyle = spec.veil.color
      context.fillRect(0, 0, width, height)
    }
    context.globalAlpha = 1
    // Overlay video layers (#146) composite above the fully composed base
    // frame — the preview's stacking order (#145): base video/still layers
    // (transitions and zooms apply to those), then overlay layers in add
    // order, then text. Each clip letterboxes within its placement rectangle
    // and the gutters are simply not drawn (the base stays visible — the
    // transparent-gutter rule). An element that has never supplied a frame
    // is skipped rather than drawn black, matching the late-engage rule
    // above; one that supplied a frame earlier repeats it (#319).
    const activeOverlays = activeVideoOverlays(timeline, sequenceTime)
    if (activeOverlays.length > 0) {
      // Driven by the overlays themselves rather than the replay list, so
      // the two kinds (#294/#295) interleave in add order — the preview's
      // stacking. For a video-only timeline this iterates exactly the
      // replays it used to, in the same order, so those draw calls stay
      // byte-identical.
      for (const layer of activeOverlays) {
        // A still overlay's picture is its decoded <img> (#295), the same
        // source a still sequence entry draws from and keyed the same way,
        // so one image used as both an entry and an overlay decodes once.
        // A video layer's comes from its replay element: one that
        // momentarily cannot supply a frame draws the last one it did
        // (#319), so a seek, a re-buffer or a decode stall costs the layer a
        // repeated frame instead of deleting it from the output. The skip
        // this replaced is what caused #317; see `standIns` above for what
        // is and is not true about `drawImage` here (#324).
        const element = isImageOverlay(layer) ? null : replayElementFor(layer)
        const picture: (RedactablePicture & { shown?: readonly PictureSpan[] }) | null = isImageOverlay(layer)
          ? overlayStillPicture(layer)
          : element === null
            ? null
            : replayPicture(element, overlayEnds.get(layer.id), (layer.redactions ?? []).length > 0)
        if (picture === null) continue
        const { shown } = picture
        // The overlay's orientation (#233): the oriented shape letterboxes
        // within the placement rectangle — the preview's swapped media box
        // at rectangle scale — and the draw rotates/flips into that box.
        // Its crop (#256) shapes the box first, crop before orientation
        // (#255), and the draw paints only the kept source rectangle. That
        // letterboxed picture is the overlay's outline (#791): the shape
        // mask, border and shadow below are all drawn on it.
        // Its Moves (#834): the placement at this moment of its window, which
        // everything below — outline, mask, border, shadow — is drawn on.
        const at = overlayPlacedAt(layer, sequenceTime)
        const outline = overlayPictureRect(at, picture.width, picture.height, width, height)
        const placed = {
          x: at.x * width,
          y: at.y * height,
          width: at.width * width,
          height: at.height * height,
        }
        // The overlay's own source clock, through its speed segments and
        // pauses (#700) — the instant its replay element is driven to. In
        // a Pause at its end that is its last moment, with everything that
        // is on it then (#1463), not the Out point, where that has closed.
        const layerTime = insideEnd(videoOverlayPlaybackAt(layer, sequenceTime).sourceTime, layer)
        // The overlay's own zoom (#699) magnifies its picture inside the
        // placed rectangle: the letterboxed picture box is mapped through
        // the zoom about the rectangle, and everything drawn against it —
        // the picture, its redactions and spotlights — follows, as they
        // follow a zoomed sequence entry. Identity returns `dest` itself.
        const layerZoom = overlayZoomAt(layer, layerTime)
        const dest = zoomRectWithin(outline, layerZoom, placed)
        // The overlay's picture effects (#872), read in its on-screen time
        // (`overlayPictureLookAt`). Their card is the outline, the overlay's
        // own picture: a blur's radius and a channel offset's shift size
        // from its width, and a vignette or grain covers it, never the
        // frame around it. An effect-free overlay gets `NO_PICTURE_LOOK`
        // and draws exactly as before.
        const look = overlayPictureLookAt(layer, sequenceTime, layerTime)
        // Where a pixelate (#999) draws its blocks: what of the picture
        // shows. Unzoomed, that is the outline itself. Zoomed, the picture
        // is magnified inside the placed rectangle and fills the letterbox
        // gutters too, so the blocks cover the zoomed picture inside the
        // rectangle, the same area the filter clip below shows. Their size
        // stays a share of the outline's width, so a zoom does not magnify
        // them, as an entry's stay the frame's size inside its zoom.
        const pixelateArea = overlayPixelateArea(outline, dest, placed, layerZoom)
        // The overlay's own color adjustments (#195), independent of the
        // base layers' — exactly the preview's per-element filter (#192).
        const paintPicture = (target: CanvasRenderingContext2D) => {
          withLayerColorFilter(target, layer.colorAdjustments, () => {
            withLayerOrientation(target, layer.orientation, dest, (drawRect) => {
              // The look's filters (#872) on the source draw alone, as on a
              // sequence entry: the redactions and spotlights drawn after
              // it stay sharp under a blur.
              const drawn = pictureForLook(look, picture, layer.redactions, layerTime, shown)
              withPictureFilters(
                target,
                look.filters,
                outline,
                (filtered) => {
                  drawLayerSource(filtered, drawn.source, layer.crop, drawn.width, drawn.height, drawRect)
                },
                pixelateArea,
              )
              // The overlay's own source clock — the same one that decided
              // it is on screen at all (`videoOverlayPlaybackAt`), so a
              // window is read identically here and in the preview.
              drawRedactions({
                context: target,
                source: picture.source,
                regions: layer.redactions,
                sourceTime: layerTime,
                shown,
                crop: layer.crop,
                sourceWidth: picture.width,
                sourceHeight: picture.height,
                drawRect,
                createCanvas,
                blurSupported: redactionBlurSupported(),
              })
              drawSpotlights({
                context: target,
                regions: layer.spotlights,
                sourceTime: layerTime,
                crop: layer.crop,
                sourceWidth: picture.width,
                sourceHeight: picture.height,
                drawRect,
                createCanvas,
                blurSupported: redactionBlurSupported(),
              })
            })
          })
        }
        // A zoomed picture is larger than its rectangle, so it is clipped to
        // it (#699); an unzoomed one never is, so its draw calls — and the
        // output of every zoom-free project — stay exactly as they were.
        //
        // A filtered picture (#872) is clipped to what of it shows — the
        // outline, or, zoomed, the zoomed picture inside the rectangle — so
        // a blur's spread, a channel offset's fringe or a slice's shift
        // never reaches the frame around the overlay: the effect covers the
        // overlay's own picture and nothing else.
        const filterClip = look.filters.length > 0 ? intersectRects(dest, placed) : null
        const paintOverlay = (target: CanvasRenderingContext2D) => {
          if (layerZoom.scale === 1 && filterClip === null) {
            paintPicture(target)
          } else {
            const clip = filterClip ?? placed
            target.save()
            target.beginPath()
            target.rect(clip.x, clip.y, clip.width, clip.height)
            target.clip()
            // A zoom moves the picture under this edge, so with a redaction
            // on it the picture is composed whole and cut once (#1467).
            if ((layer.redactions ?? []).length > 0 || (layer.spotlights ?? []).length > 0) {
              const apart = cardScratch()
              paintPicture(apart)
              target.drawImage(apart.canvas, 0, 0)
            } else {
              paintPicture(target)
            }
            target.restore()
          }
          // The look's layers (#872) over the outline, after the picture
          // and its regions, as an entry's go over its card. Drawn source-
          // over onto the same target, so with a shape mask they are cut
          // with the picture, and a vignette darkens the overlay's edges —
          // inside its circle, say — never the frame's.
          if (look.layers.length > 0) drawPictureLayers(target, look.layers, outline)
        }
        // The drop shadow (#698) goes first, under the border and the
        // picture; it lies only outside the bordered silhouette, so neither
        // is darkened by it. A shadow-free overlay makes no extra calls.
        if (layer.shadow !== undefined) {
          drawOverlayShadow(
            context,
            maskScratch(),
            shadowScratch(),
            layer.shadow,
            layer.shapeMask,
            layer.border,
            outline,
            width,
            height,
          )
        }
        // The border (#697) sits outside the silhouette, under the picture,
        // so the picture's own antialiased edge lands on it. A border-free
        // overlay makes no extra calls.
        if (layer.border !== undefined) {
          drawOverlayBorder(
            context,
            maskScratch(),
            layer.border,
            layer.shapeMask,
            outline,
            width,
            height,
          )
        }
        if (layer.shapeMask === undefined) {
          // Mask-free overlays draw exactly as before #267 — same target,
          // same calls — so their output stays byte-identical.
          paintOverlay(context)
          continue
        }
        // Shape mask (#267): paint the layer into the scratch buffer, cut it
        // to the shared rule's silhouette with a filled path composited
        // `destination-in` — antialias-safe, unlike engine `clip()`, whose
        // hard edge is the risk #261 flagged — and composite the cut result.
        // The mask shapes the overlay's outline — the visible picture
        // (#791), which the preview's card clip-path insets to as well — so
        // an ellipse is inscribed in what a crop kept, not in the gutters.
        const scratch = maskScratch()
        scratch.context.clearRect(0, 0, width, height)
        paintOverlay(scratch.context)
        scratch.context.globalCompositeOperation = 'destination-in'
        scratch.context.fillStyle = '#fff'
        scratch.context.beginPath()
        traceShapeMask(scratch.context, layer.shapeMask, outline)
        scratch.context.fill()
        scratch.context.globalCompositeOperation = 'source-over'
        context.drawImage(scratch.canvas, 0, 0)
      }
    }
    // Shape groups (#683) draw above every picture layer and below text
    // (#681 §4, approved answer 2a): an annotation on the output frame, so —
    // like text — outside every zoom and slide above. The one routine the
    // preview's canvas calls too, so the two cannot disagree.
    drawShapeGroups(context, shapeGroupsOf(timeline), sequenceTime, width, height)
    // The progress bar (#1292) goes above the shapes and below text, so a
    // subtitle placed low is not hidden by it (#1237). It measures the
    // whole sequence, so a marked-range export draws it against the
    // sequence's length, as the end fades are. Nothing without a bar.
    drawProgressBar(
      context,
      timeline.progressBar,
      progressBarMarkerTimes,
      sequenceTime,
      sequenceTotal,
      width,
      height,
    )
    // Text overlays (#142) draw last, above the composed frame — the
    // preview's documented stacking order (#139): video/still layers first
    // (transitions and zooms apply to those), then overlays in add order.
    // An overlay annotates the output frame; it never zooms or slides with a
    // clip, so it is deliberately outside every transform above.
    const texts = activeTextDraws(timeline, sequenceTime, width, height)
    if (texts.length > 0) {
      for (const text of texts) {
        // The entrance and the fades (#177, #1422): the same textMotionAt
        // opacity the preview sets in CSS, applied as the draw's alpha.
        context.globalAlpha = text.opacity
        drawTextLines(context, text)
      }
      context.globalAlpha = 1
    }
    // The sequence's end fades (#1232) go over everything, text included:
    // the composed frame is taken toward black, after the transitions on
    // its first or last boundary are drawn. The same rule the Preview's
    // black layer reads. A frame outside both fades draws nothing here.
    drawSequenceFade(context, sequenceFadeAlphaAt(timeline, sequenceTime, sequenceTotal), width, height)
  }

  const forgetPicture = (element: HTMLVideoElement) => void standIns.delete(element)

  return { drawFrame, videoFrame, heldVideoFrame, forgetPicture, stillFrame, holdOverlayFrames }
}

/**
 * An alternative destination for the composed frames (#198, ADR 0003): a
 * format that does not encode through MediaRecorder — the GIF plugin is the
 * concrete case — receives every frame the shared pipeline draws, from
 * exactly the same composition (`drawFrame`: transitions, zooms, remaps,
 * overlay layers, text) the WebM/MP4 recording captures, and produces the
 * finished Blob itself. The playback still runs in real time; the sink
 * decides which frames to keep (e.g. sampling down to a GIF-friendly rate).
 * A sink-driven export is soundless by definition — audio capture is
 * skipped — because no sink-based format with sound exists; growing sound
 * support here without a concrete format would violate the ADR 0003
 * scope-creep guard.
 */
export interface ExportFrameSink {
  /**
   * Called once per composed frame with the shared canvas and the frame's
   * sequence time in output seconds. The canvas is reused — read it now,
   * never keep a reference across calls.
   */
  frame: (canvas: HTMLCanvasElement, sequenceTime: number) => void
  /** Called after the sequence has fully played; produces the export. */
  finish: () => Promise<Blob>
}

/**
 * A span of the sequence to export (#385): output seconds from the start of
 * the whole edit, the currency of `locateInSequence`. The export renders only
 * `[start, end)` — everything else about the pipeline (formats, settings,
 * sinks, audio mix) applies unchanged to the narrowed window.
 */
export interface ExportRange {
  start: number
  end: number
}

/**
 * Clamps a requested range into the sequence, or null when no range was
 * requested (export everything). The marks were set against some earlier
 * timeline state, so both ends clamp into [0, total]; a range that collapses
 * under the clamp (it lies entirely past the current sequence) refuses the
 * export honestly rather than producing an empty file.
 */
export function resolveExportRange(total: number, range: ExportRange | undefined): ExportRange | null {
  if (range === undefined) return null
  const start = Math.min(Math.max(range.start, 0), total)
  const end = Math.min(Math.max(range.end, 0), total)
  if (end - start <= 0) {
    throw new Error('The marked range lies outside the current sequence — clear or re-set the marks.')
  }
  return { start, end }
}

/**
 * How long the exported file plays, in output seconds (#726, for the Size
 * limit's bitrate): the export's own window, by the same rule the
 * pipeline uses (`resolveExportRange`). That is the whole sequence, or the
 * requested range clamped into it. The
 * sequence's length is `totalDuration`, which already counts speed
 * segments, pauses and transition overlaps. Clip lengths are not the
 * answer: a 2× segment halves the time its source covers.
 */
export function exportedDuration(timeline: TimelineState, range?: ExportRange | null): number {
  const total = totalDuration(timeline)
  const window = resolveExportRange(total, range ?? undefined)
  return window === null ? total : window.end - window.start
}

/**
 * The export range a pair of transport marks (#385) currently offers, or null
 * when they offer none: both marks set, the in mark strictly before the out
 * mark, and the in mark inside the sequence; the out mark clamps to the
 * current total so marks set before a shortening edit still export what
 * remains. One rule shared by the seek bar's highlight, the export modal's
 * range option, and the export itself, so they can never disagree.
 */
export function markedExportRange(
  markIn: number | null,
  markOut: number | null,
  total: number,
): ExportRange | null {
  if (markIn === null || markOut === null || total <= 0) return null
  if (markIn >= markOut || markIn >= total) return null
  return { start: markIn, end: Math.min(markOut, total) }
}

/**
 * Overall export progress for a frame at `sequenceTime`, measured against
 * the exported window (#385) — for a whole-sequence export the window is
 * [0, total] and this is the old sequenceTime/total fraction. Pure so the
 * normalization is testable outside the real-time loop.
 */
export function exportProgressFraction(
  sequenceTime: number,
  windowStart: number,
  windowEnd: number,
): number {
  return (sequenceTime - windowStart) / (windowEnd - windowStart)
}

/**
 * Where a range export starts playing: the entry under the range's start and
 * the output seconds into it — `locateInSequence`'s own resolution (#385), so
 * a start mid-transition lands in the *outgoing* entry (the loop's overlap
 * compositing then renders the blend, exactly what the preview shows there)
 * and a start on a hard-cut boundary lands at the later entry's first
 * instant. The output-seconds currency means remaps resolve through the same
 * `initialRemapReplay` call every transition handover already uses.
 */
export function exportRangeCue(
  timeline: TimelineState,
  rangeStart: number,
): { index: number; outputInto: number } {
  const location = locateInSequence(timeline, rangeStart)
  if (location === null) return { index: 0, outputInto: 0 }
  return {
    index: location.index,
    outputInto: Math.max(0, rangeStart - entryStartTime(timeline, location.index)),
  }
}

export interface ExportOptions {
  /** Target container; MIME candidates are picked within it only (#114). */
  container?: ExportContainer
  /**
   * Record only the mixed audio (#245): the recorder gets the audio capture
   * track alone — no canvas video track — so the file is the project's
   * soundtrack in an audio container. The replay/composition loop runs
   * unchanged (it is what drives the mix's gains and timing), and audio
   * capture becomes a requirement: where Web Audio is unavailable the
   * export refuses rather than falling back to video-only.
   */
  audioOnly?: boolean
  /**
   * Frame sink replacing the MediaRecorder capture (#198): when present the
   * pipeline records nothing itself — it hands every composed frame to the
   * sink and returns `sink.finish()`. See {@link ExportFrameSink}.
   */
  sink?: ExportFrameSink
  /**
   * Audio sink replacing the MediaRecorder capture for an audio-only export
   * (#269) — the audio counterpart of `sink`. When present the pipeline
   * attaches it to the same Web Audio mix graph the recorder would have
   * recorded (#245), runs the replay loop unchanged (the loop is what drives
   * the mix's gains and timing), and returns `finish()`'s blob; MediaRecorder
   * is never involved. Only meaningful together with `audioOnly` — the
   * caller is a format that encodes the mixed soundtrack itself.
   */
  audioSink?: ExportAudioSink
  /** Called with overall progress in [0, 1] while the sequence records. */
  onProgress?: (fraction: number) => void
  /** Aborting rejects the export with ExportCanceledError. */
  signal?: AbortSignal
  /** Frames per second for the recording; EXPORT_FRAME_RATE when absent. */
  frameRate?: number
  /**
   * Output frame override (#179). Absent means the automatic rule — the
   * sources' largest dimensions composed with the project's canvas preset
   * via `canvasFrameSize` (#176/#274), exactly the frame the preview stage
   * shows. When present, it wins over the preset too: a manual size applies
   * to that one export, whatever the project's canvas says (#179 semantics
   * unchanged). Either way sources letterbox/pillarbox into the frame
   * through the same `fitRect` path, and everything fractional (overlay
   * rectangles, text positions and sizes, zoom centres) resolves against it
   * unchanged.
   */
  frame?: SourceDimensions
  /**
   * Export only this span of the sequence (#385), in output seconds — see
   * {@link ExportRange}. Ends clamp into the sequence; boundary semantics are
   * playback's (a start mid-transition exports the blend). Absent means the
   * whole sequence, exactly as before.
   */
  range?: ExportRange
  /**
   * The Size limit (#726), in bytes: the recorder is given the bitrates that
   * aim the file under it (`sizeLimitBitrates`), worked out from the
   * exported window's duration, so a range or a chapter is sized by its own
   * length. Absent means no limit: the recorder gets the MIME type alone and
   * the browser picks the bitrate, exactly as before. Only the recorder
   * honours it; a sink (#198) or an audio sink (#269) is its own encoder.
   */
  sizeLimitBytes?: number
  /**
   * The rates to give the recorder under `sizeLimitBytes`, instead of
   * working them out from it: **Export again smaller** (#727) re-runs an
   * over-limit export at rates scaled down from what the first run was
   * given (`smallerBitrates`). Ignored without `sizeLimitBytes`.
   */
  bitrates?: SizeLimitBitrates
  /**
   * Told the rates a size-limited recording was given, once the recorder is
   * created (#727): they depend on whether a sound track was actually
   * captured, which only the pipeline knows, and **Export again smaller**
   * scales down from exactly these.
   */
  onBitrates?: (bitrates: SizeLimitBitrates) => void
  /** Injectable for tests (jsdom never fires media events). */
  createVideo?: () => HTMLVideoElement
  /** Injectable for tests (jsdom never fires media events). */
  createAudio?: () => HTMLAudioElement
  /** Injectable for tests (jsdom never fires image load events). */
  createImage?: () => HTMLImageElement
  /** The fonts text resolves through (#859); tests pass their own registry. */
  fonts?: FontRegistry
  /** Injectable for tests (jsdom has no Web Audio). */
  createAudioContext?: () => AudioContext | null
  /**
   * Whether a captured element plays at its playback rate (#611). Absent
   * means {@link capturedElementsHonourPlaybackRate}; injectable for tests.
   */
  capturedRateHonoured?: boolean
  /**
   * For how long a paused element stays ready to play, in seconds (#1597).
   * Absent means {@link readyFor}; injectable for tests.
   */
  readyFor?: number
}

/** An audio track to record, plus the teardown for the graph behind it. */
export interface AudioCapture {
  track: MediaStreamTrack
  dispose: () => Promise<void>
}

/**
 * An audio sink replacing MediaRecorder for an audio-only export (#269) —
 * the audio counterpart of {@link ExportFrameSink} (#198). A format that
 * encodes the mixed soundtrack itself (MP3) supplies one; the pipeline wires
 * it into the same mix graph the recorder records (#245), so the sink hears
 * exactly the mix an audio-WebM export would have carried — same elements,
 * same per-frame gain sync, no separate re-mix.
 */
export interface ExportAudioSink {
  /**
   * Joins the mix graph once it exists: `mix` carries every sample the
   * recorder would have received. Called before playback starts. Awaited:
   * a sink may load what its tap needs first (an AudioWorklet module, #926),
   * and one that fails leaves the export without audio capture. The sink
   * must not route anything audible to `context.destination` — the graph is
   * deliberately kept away from the speakers (see `createAudioCapture`).
   */
  attach: (context: AudioContext, mix: AudioNode) => void | Promise<void>
  /**
   * The exported window's playback starts now (#908). The graph has been
   * running since `attach`, through the waits for the context and for the
   * sources to load and cue, so the sink keeps only what it hears from here,
   * and only `windowSeconds` of it: the file is the window, sample for
   * sample, however long the setup took. Called once, as the window's first
   * entry starts to play.
   */
  begin: (windowSeconds: number) => void
  /**
   * Stops capturing, waiting out samples still in flight; called once the
   * sequence has fully played, before the graph is torn down — a tap that
   * detached only at `finish()` would find the context already closed and
   * lose its last buffer.
   */
  stop: () => Promise<void>
  /** Produces the export from the captured audio. */
  finish: () => Promise<Blob>
}

/**
 * The stream the recorder records (#245), as a pure decision: an audio-only
 * export records the mixed audio track alone — the canvas is never captured,
 * so the file carries no video track — while a video export records the
 * canvas stream with the audio track added when one was captured. The
 * audio-only caller guarantees a track exists (the pipeline refuses an
 * audio-only export without audio capture before reaching here).
 */
export function recorderStream(
  audioOnly: boolean,
  captureCanvas: () => MediaStream,
  audioTrack: MediaStreamTrack | null,
  createStream: (tracks: MediaStreamTrack[]) => MediaStream = (tracks) => new MediaStream(tracks),
): MediaStream {
  if (audioOnly) {
    if (audioTrack === null) {
      throw new ExportUnsupportedError('An audio-only export requires captured audio.')
    }
    return createStream([audioTrack])
  }
  const stream = captureCanvas()
  if (audioTrack !== null) stream.addTrack(audioTrack)
  return stream
}

function defaultAudioContext(): AudioContext | null {
  return typeof AudioContext === 'undefined' ? null : new AudioContext()
}

/**
 * How long `createAudioCapture` waits for a suspended context to start, and
 * for its clock then to run (#774), before it gives up on sound and exports
 * video only (#596), in ms.
 *
 * A browser whose audio backend cannot open an output device (a machine
 * with no sound device, or a sound server that is down) leaves `resume()`
 * pending forever: it neither resolves nor rejects, so an unbounded wait
 * held the export at 0% with no message. A context that can start normally
 * does so before the user notices any wait. The bound is generous on
 * purpose, to leave room for a slow output device to open: cutting off a
 * context that would have worked silently drops the export's sound, which
 * is worse than the wait. And five seconds is still short next to an
 * export, which runs in real time.
 */
export const AUDIO_START_TIMEOUT_MS = 5000

/**
 * The window over which the export checks that the audio clock keeps pace
 * with the wall clock before it records (#774), in ms. A playing output
 * passes in one window, so this is all the wait costs in the normal case.
 */
export const AUDIO_CLOCK_WINDOW_MS = 100

/**
 * Whether `context.currentTime` runs at least half as fast as the wall
 * clock over one AUDIO_CLOCK_WINDOW_MS before `deadline` (a `Date.now()`
 * instant) (#774). Reporting `running` is not enough, and neither is the
 * clock having moved: Chromium playing to a sound server rendered ~0.01 s
 * at once and then held its clock for about 1.5–2 s (#618's measurement).
 * Recording through that stall gave an empty file for a short export, and
 * sound out of line with the picture for a longer one.
 */
async function clockRunsBy(context: AudioContext, deadline: number): Promise<boolean> {
  let wall = Date.now()
  let clock = context.currentTime
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, AUDIO_CLOCK_WINDOW_MS))
    const nowWall = Date.now()
    const nowClock = context.currentTime
    if (nowClock - clock >= (nowWall - wall) / 1000 / 2) return true
    if (nowWall >= deadline) return false
    wall = nowWall
    clock = nowClock
  }
}

/**
 * Whether `promise` settles (either way) within `ms`. The timer is cleared
 * once it does, so a context that starts promptly leaves nothing pending.
 */
function settlesWithin(promise: Promise<unknown>, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms)
    const settled = () => {
      clearTimeout(timer)
      resolve(true)
    }
    promise.then(settled, settled)
  })
}

/**
 * The events after which an element may newly hold a decoded frame at its
 * position. `loadeddata` fires only the first time a load reaches
 * `HAVE_CURRENT_DATA`, so an element that already had a frame and dropped
 * below it (a seek in flight) announces its return with the others.
 */
const CURRENT_DATA_EVENTS = ['loadeddata', 'canplay', 'seeked', 'playing'] as const

/**
 * How long a cue waits for its element's first decoded frame before going
 * on without it (#612), in ms. A decodable clip gets there in well under a
 * second; the bound only matters for a source that never does.
 */
export const CURRENT_DATA_TIMEOUT_MS = 3000

/**
 * Resolves once `element` holds a decoded frame at its current position
 * (`readyState >= HAVE_CURRENT_DATA`), at once if it already does (#612).
 * Rejects if the element errors, or with `onAbort()`'s error when `signal`
 * aborts.
 *
 * `loadedmetadata` is not enough before an element's first draw. The export
 * cues each replay before the recorder starts, and a cue that needs no seek
 * (an overlay or entry starting at 0) used to stop at `loadedmetadata`. That
 * left the element at `HAVE_METADATA`. Chromium usually decodes the first
 * frame before the first draw anyway, but Firefox often does not, and
 * `drawImage` of such an element draws nothing. With no earlier frame to hold
 * (#319), the first exported frames lost the layer: an overlay blinked in a
 * frame or two late. Firefox also drops a seek issued at `HAVE_METADATA`
 * (#615), and a dropped seek fires no `seeked`, so the cue waits for this
 * before it seeks as well.
 *
 * The wait is bounded by `timeoutMs`, after which it resolves anyway: the
 * export then proceeds as it did before this wait existed, which costs at
 * most a frame or two of the layer. A source that never yields a frame must
 * not hold the export at 0% (the same reasoning as #596).
 */
export function untilCurrentData(
  element: HTMLMediaElement,
  signal?: AbortSignal,
  onAbort: () => Error = () => new Error('aborted'),
  timeoutMs = CURRENT_DATA_TIMEOUT_MS,
): Promise<void> {
  if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => settle(), timeoutMs)
    const settle = (error?: Error) => {
      clearTimeout(timer)
      for (const name of CURRENT_DATA_EVENTS) element.removeEventListener(name, onEvent)
      element.removeEventListener('error', onError)
      signal?.removeEventListener('abort', onAborted)
      if (error) reject(error)
      else resolve()
    }
    const onEvent = () => {
      if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) settle()
    }
    const onError = () => settle(new Error('A source clip failed to load during export.'))
    const onAborted = () => settle(onAbort())
    if (signal?.aborted) {
      settle(onAbort())
      return
    }
    for (const name of CURRENT_DATA_EVENTS) element.addEventListener(name, onEvent)
    element.addEventListener('error', onError, { once: true })
    signal?.addEventListener('abort', onAborted, { once: true })
  })
}

/**
 * Routes the replay elements' audio — the video replays and one <audio>
 * element per timeline audio track (#105) — into one MediaStream track that
 * can be recorded alongside the canvas video. All elements feed the same
 * destination, so everything playing at once — two video replays inside a
 * transition overlap, audio tracks over either — reaches the recorder mixed;
 * each element's `volume` attribute still applies on its way into the graph,
 * which is what the export's gain control (crossfades, track fades, mutes)
 * rides on.
 *
 * The graph is deliberately *not* connected to `context.destination`: taking
 * an element's audio into Web Audio detaches it from the speakers, and
 * leaving it that way is what keeps a 30-second export from playing the whole
 * sequence out loud. A source without audio still yields a track — a silent
 * one — so exports stay uniform whether or not the clips have sound.
 *
 * Returns null when Web Audio is unavailable, refuses an element, or does not
 * start within AUDIO_START_TIMEOUT_MS (#596) — where starting means its clock
 * keeps pace with the wall clock, not only that it reports `running` (#774). The caller treats that as
 * "export video only" rather than as a failure.
 */
export async function createAudioCapture(
  elements: readonly HTMLMediaElement[],
  createContext: () => AudioContext | null = defaultAudioContext,
  /**
   * A PCM tap on the mix (#269): with one, the elements feed a mix bus that
   * fans out to the stream destination *and* to the tap, so the tap hears
   * exactly the mix the recorder would. Without one the graph is unchanged
   * from #245 — elements straight into the destination.
   */
  tap?: (context: AudioContext, mix: AudioNode) => void | Promise<void>,
): Promise<AudioCapture | null> {
  let context: AudioContext | null = null
  try {
    context = createContext()
    if (context === null) return null
    const destination = context.createMediaStreamDestination()
    let mixInto: AudioNode = destination
    if (tap !== undefined) {
      const bus = context.createGain()
      bus.connect(destination)
      await tap(context, bus)
      mixInto = bus
    }
    for (const element of elements) {
      // Each element plays through its own boost (#692): the part of its
      // gain above 1, which its `volume` cannot carry. At 1 — every gain a
      // project with no Volume above 1 asks for — it is the identity, so
      // the mix is the one recorded before. The filters of a sound that is
      // cleaned up (#1417) go in ahead of it.
      attachBoost(element, connectSound(context, element, mixInto))
    }
    // Autoplay policy starts contexts suspended; a suspended context feeds
    // the recorder nothing. The wait is bounded (#596): a browser that
    // cannot start audio never settles resume(), and the export would
    // otherwise hang at 0%. Past the bound this is the same video-only
    // fallback as a context that fails outright.
    // One bound covers both waits below: the context starting, and its clock
    // then running (#774).
    const deadline = Date.now() + AUDIO_START_TIMEOUT_MS
    if (context.state === 'suspended') {
      const resuming = context.resume()
      if (!(await settlesWithin(resuming, AUDIO_START_TIMEOUT_MS))) {
        throw new Error('The audio context did not start.')
      }
      // Settled in time: a rejection still takes the fallback, as before.
      await resuming
    }
    // `running` is not playing (#774): the recorder starts only once the
    // clock keeps pace, or the export would record through a stalled output.
    if (!(await clockRunsBy(context, deadline))) {
      throw new Error('The audio clock did not start.')
    }
    const track = destination.stream.getAudioTracks()[0] ?? null
    if (track === null) throw new Error('No audio track was produced.')
    const owned = context
    return {
      track,
      dispose: async () => {
        track.stop()
        try {
          await owned.close()
        } catch {
          // A context that is already closed needs no teardown.
        }
      },
    }
  } catch {
    // Closed, but not awaited: a context that never started (#596) may
    // never settle close() either, and the fallback does not depend on it.
    try {
      context?.close().catch(() => {})
    } catch {
      // Ignore: we are already on the video-only fallback path.
    }
    return null
  }
}

/**
 * How far an audio track element's clock may drift from the export clock
 * before it is snapped back, in seconds — the same tolerance the preview
 * player uses (#103): element clocks wander a few tens of milliseconds, and
 * re-seeking every frame would stutter the very audio being recorded.
 */
export const AUDIO_DRIFT_EPSILON = 0.25

/**
 * Whether the file that an element has played something of has sound. Gecko
 * says so (`playsSound`), and the others how much sound they have read.
 */
const hasSound = (element: HTMLMediaElement) =>
  playsSound(element) || ((element as { webkitAudioDecodedByteCount?: number }).webkitAudioDecodedByteCount ?? 0) > 0

/**
 * How far a paused track element may sit from where it should start before
 * starting it takes a seek, in seconds (#908). The tick that starts a track
 * comes a frame or so after the track's start, so the clock is always a
 * little past the cue; within this, the element starts from the cue rather
 * than seeking those milliseconds first.
 */
const START_SEEK_EPSILON = 0.05

/**
 * How far a frozen element may sit from a pause's instant (#700), in
 * seconds: a hold shows one frame, so it is cued to that frame rather than
 * left wherever the drift tolerance above would allow — up to 0.25 s is
 * several frames of the wrong picture. Once cued it stays, so this seeks
 * once per hold, not per frame.
 */
export const HOLD_SEEK_EPSILON = 0.001

/**
 * Stops an element on the instant a Pause holds, and keeps it within
 * `tolerance` of it. Asked on every frame of the hold.
 *
 * It seeks once as the element stops, even where that stands on the instant
 * already. In Firefox, a clip without sound that plays into the export's
 * audio graph goes on counting while it is paused: played on with no seek in
 * between, it has skipped as much of the clip as the Pause lasted (#1510).
 */
function holdAt(
  element: Pick<OverlayReplayElement, 'currentTime' | 'paused' | 'pause'>,
  instant: number,
  tolerance = HOLD_SEEK_EPSILON,
): void {
  const stops = !element.paused
  if (stops) element.pause()
  const stands = element.currentTime
  const strayed = Math.abs(stands - instant) > tolerance
  if (stops || strayed) element.currentTime = strayed ? instant : stands
}

/** The element surface syncTrackReplay drives (an HTMLAudioElement in production). */
export interface TrackReplayElement {
  volume: number
  currentTime: number
  readonly paused: boolean
  /**
   * Whether the element has played to its media's end (#1335). Optional so
   * a test double that never ends needs no field it never reads.
   */
  readonly ended?: boolean
  /** Whether a seek is still in flight (#1445). Optional for the same reason. */
  readonly seeking?: boolean
  play(): Promise<void>
  pause(): void
}

/**
 * Aligns one audio track's replay element with the export clock (#105) —
 * the export-side counterpart of the preview's per-frame track sync (#103),
 * driven from the same shared helpers so the two renders cannot drift: the
 * element's volume is set to `audioTrackGainAt` (volume × volume changes ×
 * fade envelope, 0 outside the window, #1025) every call, which is what
 * renders fades and a change's ramps as continuous ramps in the recording,
 * and `audioTrackPlaybackAt` decides playing state
 * and source position. Elements are cued exactly when their window starts;
 * while playing they keep their own clock unless it drifts audibly.
 * `duckFactor` is the shared mix factor at this instant — ducking (#241)
 * and the end fades' sound (#1234), 1 when neither applies; the caller
 * exempts duck-enabled tracks from the ducking via `trackMixFactorAt`,
 * exactly as the preview does. `heardTime` is the moment of the sequence
 * that the element's sound is from, which the gain goes by: an element can be
 * ahead of the clock, and its fade-out must end with it (#1546).
 */
export function syncTrackReplay(
  track: AudioTrack,
  element: TrackReplayElement,
  sequenceTime: number,
  duckFactor = 1,
  heardTime = sequenceTime,
): void {
  const { shouldPlay, sourceTime } = audioTrackPlaybackAt(track, sequenceTime)
  setMediaGain(element, audioTrackGainAt(track, heardTime) * duckFactor, track.cleanUpHz)
  alignReplayClock(element, shouldPlay, sourceTime)
}

/**
 * An overlay's replay element (#146): a track replay that can also change
 * rate, for the overlay's speed segments (#700). Optional so a remap-free
 * test double needs no field it never reads.
 */
export interface OverlayReplayElement extends TrackReplayElement {
  playbackRate?: number
}

/**
 * Aligns an overlay video layer's replay element with the export clock
 * (#146) — the export-side counterpart of the preview's `syncVideoOverlays`
 * (#145), and the same clock discipline as the audio tracks above: the
 * overlay's window helper decides playing state and source position, and
 * the element free-runs within the drift tolerance. Gain is the overlay's
 * own volume × mute × fade envelope (`videoOverlayGainAt`, #220 — applied
 * every frame, as the preview does, so fades record as continuous ramps),
 * ducked with the rest of the mix by `duckFactor` (#241).
 *
 * Speed segments and pauses (#700): inside a segment the element plays at
 * the segment's factor, and the drift tolerance scales with it, as the
 * preview's does with the review rate (#522); on a pause plateau it is
 * paused on the frozen instant. A remap-free overlay's rate is always 1,
 * so it plays exactly as before. `heardTime` is as `syncTrackReplay` has it.
 */
export function syncOverlayReplay(
  overlay: VideoOverlay,
  element: OverlayReplayElement,
  sequenceTime: number,
  duckFactor = 1,
  heardTime = sequenceTime,
): void {
  const { shouldPlay, sourceTime: due, rate, holding } = videoOverlayPlaybackAt(overlay, sequenceTime)
  const sourceTime = holding ? insideEnd(due, overlay) : due
  setMediaGain(element, videoOverlayGainAt(overlay, heardTime) * duckFactor, overlay.cleanUpHz)
  const playing = shouldPlay && !holding
  if (playing) changeRate(element, rate)
  if (holding) holdAt(element, sourceTime)
  const drift = holding ? HOLD_SEEK_EPSILON : AUDIO_DRIFT_EPSILON * (playing ? rate : 1)
  alignReplayClock(element, playing, sourceTime, drift, playing ? rate : 1)
}

/**
 * The shared clock discipline of syncTrackReplay, syncOverlayReplay and
 * syncAudioTwin. A playing element that strays is brought back as the
 * preview brings one back (`keepInStep`, #1439). Seeking it on every frame
 * it read as late never ended where a seek takes longer than the tolerance:
 * an overlay held up for half a second stayed frozen and silent for the
 * rest of the file (#1445).
 */
function alignReplayClock(
  element: TrackReplayElement,
  shouldPlay: boolean,
  sourceTime: number,
  drift = AUDIO_DRIFT_EPSILON,
  rate = 1,
): void {
  if (shouldPlay) {
    if (element.paused) {
      const due = Math.abs(element.currentTime - sourceTime) <= START_SEEK_EPSILON
      // Played to its media's end a moment before the clock leaves its
      // window (#1335): the source can finish at 2.000 s with the clock at
      // 1.997 s. It has nothing left to play there, and play() on an ended
      // element restarts it from 0, so the export would carry the source's
      // first instants after its end, until the next tick paused it. 32 of
      // 300 Chromium exports did, measured on #1334.
      if (due && element.ended === true) return
      // Cued already (the pipeline cues every track and overlay to the
      // window's start before playback, and the paused branch below keeps
      // it there): start it where it stands. A seek of a few milliseconds would hold the start
      // until the seek lands, which put a track's first sound one or two
      // frames late in the export (#908).
      if (!due) cueInStep(element, sourceTime)
      // play() rejects (AbortError) when interrupted by pause — an expected
      // outcome, matching the video replay elements.
      element.play().catch(() => {})
    } else {
      keepInStep(element, sourceTime, drift, rate)
    }
  } else {
    leaveStep(element)
    if (!element.paused) element.pause()
    // Keep the paused element cued to the position (its in-point while the
    // clock is before the window) so starting is only ever a play().
    if (Math.abs(element.currentTime - sourceTime) > drift) {
      element.currentTime = sourceTime
    }
  }
}

// Whether a captured element honours its playbackRate (#611) lives with the
// rest of the element-into-Web-Audio rules since the preview asks it too (#692).
export { capturedElementsHonourPlaybackRate } from './mediaGain'

/**
 * Whether any speed segment on the timeline's **sequence entries** plays at
 * other than 1× (#611). An overlay's segments (#700) are asked separately,
 * per overlay, by `overlayChangesRate`: each replay gets a twin only when
 * its own clock changes rate.
 */
export function timelineChangesRate(timeline: TimelineState): boolean {
  return remapsOf(timeline).some((remap) => remap.kind === 'speed' && remap.factor !== 1)
}

/** Whether one overlay's own speed segments (#700) play at other than 1×. */
export function overlayChangesRate(overlay: Pick<VideoOverlay, 'remaps'>): boolean {
  return (overlay.remaps ?? []).some((remap) => remap.kind === 'speed' && remap.factor !== 1)
}

/** The videos of the overlays that can have to stand while the next clip is waited for. */
function waitingVideoUrls(timeline: TimelineState): string[] {
  return timeline.entries.length < 2 ? []
    : videoOverlaysOf(timeline).filter((overlay) => !isImageOverlay(overlay)).map(({ url }) => url)
}

/** The videos with a speed segment that plays at other than 1×. */
function changingRateVideoUrls(timeline: TimelineState): Set<string> {
  const entries = timeline.entries.filter(
    (entry) => !isStillEntry(entry) && overlayChangesRate({ remaps: remapsForEntry(timeline, entry.id) }),
  )
  const overlays = videoOverlaysOf(timeline).filter((overlay) => !isImageOverlay(overlay) && overlayChangesRate(overlay))
  return new Set([...entries, ...overlays].map(({ url }) => url))
}

/** The replay element an audio twin follows (#611): its picture and its clock. */
export interface AudioTwinSource {
  readonly currentSrc: string
  readonly currentTime: number
  readonly paused: boolean
  readonly seeking?: boolean
  readonly playbackRate: number
  readonly volume: number
}

/** The captured element that carries a replay's sound in its place (#611). */
export interface AudioTwinElement extends TrackReplayElement {
  src: string
  playbackRate: number
}

/**
 * Keeps an audio twin in step with its replay element (#611), once a frame.
 *
 * Where a captured element can ignore its rate (see
 * {@link capturedElementsHonourPlaybackRate}), the base replays stay out of
 * the audio graph, so their picture plays at the remapped rate, and each one
 * gets a twin that is in the graph and carries its sound. The twin follows
 * the replay's source, gain, rate and clock, within a drift tolerance that
 * scales with the rate as an overlay's does, so it is not re-seeked every
 * frame.
 *
 * The twin is captured too, but only a file with **no sound** loses its rate
 * that way (#1428), and such a twin has nothing to be heard. Measured in
 * Firefox 153 (#1434): through 0.5× and 2× segments the export's sound kept
 * its pitch and its level and stayed in step. A replay in the graph itself
 * would do as well for a file with sound, but the base replays play one clip
 * after another, and a silent one's picture then ran at 1×.
 */
export function syncAudioTwin(replay: AudioTwinSource, twin: AudioTwinElement): void {
  if (replay.currentSrc === '') return
  if (twin.src !== replay.currentSrc) twin.src = replay.currentSrc
  // The replay's gain, not its `volume`: above 1 the volume stops at 1 and
  // the rest is a boost (#692), which the twin carries in the graph. So
  // are the filters of a cleaned-up sound (#1417).
  setMediaGain(twin, intendedGain(replay), intendedCleanUp(replay))
  const rate = replay.playbackRate
  // At 0 it stands for a moment (`changeRate`), and its sound plays on.
  if (rate === 0) return
  if (twin.playbackRate !== rate) twin.playbackRate = rate
  // A replay that seeks says already that it is where it will land, and stands
  // until it does. A twin that played on meanwhile stayed ahead by as long,
  // which is within the tolerance: up to 0.22 s, to past the clip's Out point
  // (#1558). So it stands there too, and starts with the replay.
  const seeks = replay.seeking === true
  alignReplayClock(
    twin,
    !replay.paused && !seeks,
    replay.currentTime,
    seeks ? START_SEEK_EPSILON : AUDIO_DRIFT_EPSILON * rate,
    rate,
  )
}

/**
 * Matches the preview player's boundary tolerance: the video clock advances
 * in discrete steps, so an exact out-point comparison would record frames
 * past the trim.
 */
export const OUT_POINT_EPSILON = 0.02

/**
 * How much of a clip a cut may give, in seconds, to bring the video back in
 * step with the music beside it (#1562): a clip ends by as much more before
 * its Out point, or the next one starts by as much later. A cut takes some 5
 * to 35 ms, which the next clip needs to seek and to start, and the music
 * plays on meanwhile. So this pays for one cut, with two frames at most.
 */
const CUT_GIVES = 0.04

/** The same for a Pause, which is shorter or longer by it. */
const PAUSE_GIVES = 0.1

/**
 * The same for a transition, whose incoming clip starts by as much further on,
 * while hardly anything of it shows. It is as long as the slowest seeks that
 * it pays for.
 */
const TRANSITION_GIVES = 0.2

/**
 * How long before a cut the clip after it is cued, in seconds of the video
 * (#1575). Longer than nearly every seek takes (`e2e/holdSeeks.ts`), and well
 * under the time after which Firefox no longer has a paused element ready to
 * play. One that has stood for up to 4 s starts there within 0.05 s. One that
 * has stood for 4.5 s and more took 0.35 to 0.57 s with a key frame every
 * 8.3 s, as long as a seek, and does not say that it is seeking (measured in
 * CI run 53037674595; in Chromium it makes no difference).
 */
const CUE_AHEAD = 3

/**
 * For how long a paused element stays ready to play, in seconds: in Firefox
 * for 4 s and a little more (`CUE_AHEAD`), a video's as well as a sound's
 * (#1597). In Chromium for as long as it stands.
 */
const readyFor = () => (capturedElementsHonourPlaybackRate() ? Infinity : 4)

/**
 * In how many seconds of the video a track or an overlay plays that stands at
 * `sequenceTime`: at its start, or at the end of a Pause of its own.
 */
function playsIn(layer: Pick<VideoOverlay, 'offset' | 'inPoint' | 'outPoint' | 'remaps'>, sequenceTime: number): number {
  const into = sequenceTime - layer.offset
  if (into < 0) return -into
  const { hold } = remapPlaybackAt(layer.outPoint - layer.inPoint, layer.remaps ?? [], into)
  return hold === null ? Infinity : hold.outputEnd - into
}

/** How far the music may be behind before a cut waits for it, in seconds (#1562). */
const BEHIND_AT_CUT = 0.03

/**
 * Tolerance (seconds) between the incoming replay element's clock and the
 * source position the remapped mapping expects during a transition overlap
 * (#144) — the export-side twin of the preview's constant (#141): with the
 * playback rate driven every frame the drift stays tiny, so only visible
 * strays re-seek.
 */
export const VIDEO_DRIFT_EPSILON = 0.25

/**
 * Keeps a transition's incoming clip on the source position its mapping
 * gives this frame (#144): playing at the mapping's rate and brought back
 * when it strays, or frozen inside a pause plateau. `handoverAt` is where
 * its source stands when the overlap ends: no correction aims past it, since
 * the clip is the export's clock from then on (#1445).
 */
export function syncIncomingReplay(
  element: OverlayReplayElement,
  inPoint: number,
  inState: Pick<ReturnType<typeof remapPlaybackAt>, 'sourceTime' | 'rate' | 'hold'>,
  handoverAt: number,
  play: () => Promise<void> = () => element.play(),
): void {
  const expected = inPoint + inState.sourceTime
  if (inState.hold !== null) {
    leaveStep(element)
    holdAt(element, expected, VIDEO_DRIFT_EPSILON)
    return
  }
  changeRate(element, inState.rate)
  if (element.paused) {
    cueInStep(element, expected)
    play().catch(() => {})
  } else {
    keepInStep(element, expected, VIDEO_DRIFT_EPSILON, inState.rate, handoverAt)
  }
}

/**
 * Where a transition ends and its incoming clip becomes the export's clock:
 * puts the clip on `relSource`, where its mapping stands, if a pause lies
 * between its own clock and there (#1494). The transition has held that
 * pause, up to `VIDEO_DRIFT_EPSILON` before its instant, and a clip left
 * there would cross it and hold it again. Any other clip plays on from where
 * it is, since a seek would halt it.
 */
function passHeldPauses(
  element: Pick<OverlayReplayElement, 'currentTime'>,
  entry: Pick<TimelineEntry, 'inPoint' | 'outPoint'>,
  effects: readonly RemapEffect[],
  relSource: number,
): void {
  const clock = element.currentTime - entry.inPoint
  if (relSource - clock <= HOLD_SEEK_EPSILON) return
  if (effects.some((effect) => effect.kind === 'pause' && clock < effect.at && effect.at <= relSource)) {
    element.currentTime = insideEnd(entry.inPoint + relSource, entry)
  }
}

/**
 * A pause plateau in progress on the replaying entry (#144): the element is
 * frozen on `at` while the export's wall clock advances the entry's output
 * position from `outputNow` to `outputEnd` — the same still-clock pattern the
 * preview uses for holds (#141). All fields are seconds; `at` is relative to
 * the entry's in-point, the output fields are into the entry.
 */
export interface RemapHoldState {
  at: number
  outputEnd: number
  outputNow: number
}

/** Per-entry replay state the remap driver advances frame by frame (#144). */
export interface RemapReplayState {
  hold: RemapHoldState | null
  /**
   * The last observed source position relative to the in-point, for
   * detecting that the element's clock crossed a pause instant between
   * frames — the preview's detection (#141), shared semantics.
   */
  lastRelSource: number
}

/** What the replay element should do this frame (#144). */
export type RemapReplayAction =
  /** Keep playing; carry this playback rate (1 outside every segment). */
  | { kind: 'play'; rate: number }
  /** Stay paused, frozen on `relSource` (relative to the in-point). */
  | { kind: 'freeze'; relSource: number }
  /** A hold just ended mid-entry: resume playing from the frozen instant. */
  | { kind: 'resume'; rate: number }
  /** The entry has fully played out — source consumed, no hold pending. */
  | { kind: 'finished' }

export interface RemapReplayFrame {
  state: RemapReplayState
  /** Output seconds into the entry this frame represents. */
  outputInto: number
  action: RemapReplayAction
}

/**
 * The replay state an entry starts from `outputInto` output seconds in
 * (#144): entry start (0) or however far a transition overlap already
 * carried it. Inside a pause plateau the element belongs frozen on the
 * returned `relSource` with a hold pending; otherwise it belongs playing
 * from there at `rate`.
 */
export function initialRemapReplay(
  trimmed: number,
  effects: readonly RemapEffect[],
  outputInto: number,
): { state: RemapReplayState; relSource: number; rate: number } {
  const at = remapPlaybackAt(trimmed, effects, outputInto)
  return {
    state: {
      hold: at.hold
        ? {
            at: at.sourceTime,
            outputEnd: at.hold.outputEnd,
            outputNow: Math.min(Math.max(outputInto, at.hold.outputStart), at.hold.outputEnd),
          }
        : null,
      lastRelSource: at.sourceTime,
    },
    relSource: at.sourceTime,
    rate: at.rate,
  }
}

/**
 * Advances one entry's remapped replay by one frame (#144) — the pure
 * schedule the export loop drives its element with, mirroring the preview's
 * tick (#141): outside a pause the element clock is authoritative and maps
 * to output through the entry's effects (the active segment's factor as its
 * playback rate); crossing a pause instant between frames freezes the
 * element on that exact instant while wall time (`dt` per frame) advances
 * the output position through the hold; when a plateau ends the position is
 * re-resolved, so back-to-back plateaus (two pauses at one instant) chain
 * into their combined hold rather than being skipped. An entry with no
 * effects reduces exactly to the pre-remap math: rate 1, output = source,
 * finished at the trimmed length.
 *
 * `elementRelSource` is the element clock relative to the entry's in-point
 * (ignored while a hold freezes the element); `dt` is wall seconds since the
 * previous frame (only consumed by holds). Effects must be normalized, as
 * everywhere else.
 */
export function advanceRemapReplay(
  trimmed: number,
  effects: readonly RemapEffect[],
  state: RemapReplayState,
  elementRelSource: number,
  elementEnded: boolean,
  dt: number,
  /** How long before its Out point the clip ends, in source seconds. */
  early = OUT_POINT_EPSILON,
): RemapReplayFrame {
  if (state.hold !== null) {
    const outputNow = state.hold.outputNow + Math.max(0, dt)
    if (outputNow < state.hold.outputEnd) {
      return {
        state: { hold: { ...state.hold, outputNow }, lastRelSource: state.lastRelSource },
        outputInto: outputNow,
        action: { kind: 'freeze', relSource: state.hold.at },
      }
    }
    // Plateau over. Re-resolve rather than assume playback: a second pause
    // at the same instant plateaus again immediately (#153 documents the
    // preview skipping this; the export renders the model's combined hold).
    const done = state.hold.outputEnd
    const resolved = remapPlaybackAt(trimmed, effects, done)
    if (resolved.hold !== null && resolved.hold.outputEnd > done) {
      return {
        state: {
          hold: { at: resolved.sourceTime, outputEnd: resolved.hold.outputEnd, outputNow: done },
          lastRelSource: resolved.sourceTime,
        },
        outputInto: done,
        action: { kind: 'freeze', relSource: resolved.sourceTime },
      }
    }
    const ended = { hold: null, lastRelSource: state.hold.at }
    if (state.hold.at >= trimmed - OUT_POINT_EPSILON || elementEnded) {
      // An end-of-entry pause: the source is consumed, nothing to resume.
      return { state: ended, outputInto: done, action: { kind: 'finished' } }
    }
    return {
      state: ended,
      outputInto: done,
      action: { kind: 'resume', rate: rateAtSourceTime(effects, state.hold.at) },
    }
  }
  const { relSource, outputInto } = playingPosition(trimmed, effects, elementRelSource, state.lastRelSource)
  const sourceDone = relSource >= trimmed - early || elementEnded
  // Crossing a pause instant between frames starts its hold. An
  // end-of-entry pause is reached through `sourceDone` — element clocks
  // stop just short of the exact out-point.
  const crossed = effects.find(
    (effect) =>
      effect.kind === 'pause' &&
      effect.at > state.lastRelSource &&
      (effect.at <= relSource || sourceDone),
  )
  if (crossed !== undefined && crossed.kind === 'pause') {
    const outputStart = outputTimeAtSource(trimmed, effects, crossed.at)
    return {
      state: {
        hold: { at: crossed.at, outputEnd: outputStart + crossed.hold, outputNow: outputStart },
        lastRelSource: crossed.at,
      },
      outputInto: outputStart,
      action: { kind: 'freeze', relSource: crossed.at },
    }
  }
  if (sourceDone) {
    return { state: { hold: null, lastRelSource: relSource }, outputInto, action: { kind: 'finished' } }
  }
  return {
    state: { hold: null, lastRelSource: relSource },
    outputInto,
    action: { kind: 'play', rate: rateAtSourceTime(effects, relSource) },
  }
}


/**
 * Exports the timeline — each entry from its in-point to its out-point, in
 * order, with transitions blending adjacent entries — to a single video Blob
 * in the requested container format (WebM by default, #114).
 *
 * Approach: replay the sequence through off-DOM <video> elements, draw each
 * frame onto a canvas, and record the canvas stream with MediaRecorder. The
 * elements' audio is captured through Web Audio and recorded as a second
 * track, so trims apply to sound and picture alike — both come from the same
 * playback between the entry's in- and out-points. A transition overlap
 * (#41) plays two entries at once, so there are two replay elements where
 * there is a clip after the first: during the overlap the incoming clip's frame is
 * composited over the outgoing one per the effect, the two audio streams
 * crossfade via the elements' volumes, and at the boundary the elements swap
 * roles so the incoming clip never has to be re-cued (the same handover the
 * preview player performs). At a cut they swap roles too, and the next clip
 * has been cued by then (#1575). Timeline audio tracks replay through one
 * off-DOM <audio> element each, mixed into the same capture (#105); every
 * element volume — entry volume/mute, transition ramps, track volume and
 * fades — comes from the shared gain functions (#104), so the recording
 * carries the same mix the preview plays. This re-encodes in real time (a
 * ~30 s sequence takes ~30 s) but works entirely client-side with broadly
 * supported APIs.
 */
export async function exportTimeline(
  timeline: TimelineState,
  options: ExportOptions = {},
): Promise<Blob> {
  const { entries } = timeline
  if (entries.length === 0) {
    throw new Error('The timeline is empty — add clips before exporting.')
  }
  // A sink-driven export (#198) records nothing itself, so it does not need
  // MediaRecorder at all — its requirement is the canvas, checked below. An
  // audio-sink export (#269) encodes its own audio the same way.
  const sink = options.sink
  const audioSink = options.audioSink
  if (sink === undefined && audioSink === undefined && typeof MediaRecorder === 'undefined') {
    throw new ExportUnsupportedError('This browser does not support recording video (MediaRecorder).')
  }

  const {
    onProgress,
    signal,
    frameRate = EXPORT_FRAME_RATE,
    container = WEBM_CONTAINER,
    audioOnly = false,
  } = options
  // A font that is not a system stack (a plugin's webfont, #859) must have
  // loaded before the canvas draws with it, or `fillText` silently draws
  // the fallback face for the frames before it arrives. So the fonts the
  // timeline's text uses load before anything is created or drawn; the
  // core fonts need nothing, and an audio-only file draws no text at all.
  if (!audioOnly) {
    await unlessAborted(
      loadTextFonts(
        textsOf(timeline).map((text) => text.font),
        options.fonts,
      ),
      signal,
    )
    await unlessAborted(loadPictureTimes(redactedVideoUrls(timeline)), signal)
    // Firefox needs them where a clip speeds up too (`changeRate`, #1511), and
    // has to know of an overlay when its sound is over (`stop`, #1552), and
    // whether it has any (`capturedOverlays`, #1672).
    if (!capturedElementsHonourPlaybackRate()) {
      await unlessAborted(loadPictureTimes([...changingRateVideoUrls(timeline), ...waitingVideoUrls(timeline)]), signal)
    }
  }
  const boundaries = boundaryTransitions(timeline)
  // At a cut the export waits for the clip's first picture, and for no longer
  // than it takes if it knows when the file's pictures begin (#1515, #1517).
  const cutTo = entries.filter((entry, index) => index > 0 && boundaries[index - 1] === undefined && !isStillEntry(entry))
  await unlessAborted(readDuePictures(new Set(cutTo.map(({ url }) => url))), signal)
  const createVideo = options.createVideo ?? (() => document.createElement('video'))
  const createImage = options.createImage ?? (() => new Image())
  // The second replay element exists only where a clip will need it: the one
  // that a transition brings in, or the one after a cut, which is cued there
  // while the clip before it plays (#1575).
  const replays = cutTo.length > 0 || boundaries.some((transition) => transition !== undefined)
    ? [createVideo(), createVideo()]
    : [createVideo()]
  for (const replay of replays) {
    replay.playsInline = true
    replay.preload = 'auto'
  }

  // One replay element per timeline audio track (#105), mixed into the same
  // capture as the video replays. Created before the capture because an
  // element can join the graph only at construction time.
  const createAudio = options.createAudio ?? (() => document.createElement('audio'))
  const trackReplays = audioTracksOf(timeline).map((track) => {
    const element = createAudio()
    element.preload = 'auto'
    return { track, element }
  })

  // One replay element per overlay video layer (#146): its picture is drawn
  // onto the canvas each frame and its audio joins the same capture as
  // everything else, honoring the overlay's volume/mute via the per-frame
  // sync below. Unlike the audio tracks, overlays must play even without
  // Web Audio — the picture is the point — so they follow the base replays'
  // mute rule rather than the tracks' skip rule.
  const overlayReplays = videoOverlaysOf(timeline)
    // Still overlays are drawn, but never replayed (#294/#295): an <img>
    // has nothing to seek and no audio to mix, and handing an image URL to
    // a <video> would stall the export on a source that can never load. So
    // they are absent from this list on purpose — which is also what makes
    // "a still contributes no audio source" true by construction, since
    // every audio path below is fed from these elements. The composer
    // reaches their pictures through `stillSources` instead.
    .filter((overlay) => !isImageOverlay(overlay))
    .map((overlay) => {
      const element = createVideo()
      element.playsInline = true
      element.preload = 'auto'
      return { overlay, element }
    })

  const capturedRateHonoured = options.capturedRateHonoured ?? capturedElementsHonourPlaybackRate()
  // Where a captured element can ignore its playback rate (#611), a timeline
  // with a speed segment keeps the base replays out of the audio graph, so
  // their picture plays at the remapped rate, and gives each one an audio
  // twin that joins the graph in its place (see syncAudioTwin). An <audio>
  // element is enough: it decodes the same file's sound without its frames.
  const audioTwins =
    sink === undefined &&
    !capturedRateHonoured &&
    timelineChangesRate(timeline)
      ? replays.map(() => {
          const twin = createAudio()
          twin.preload = 'auto'
          return twin
        })
      : []
  // The same, per overlay (#700): an overlay whose own speed segments change
  // its rate keeps its replay out of the graph, so its picture plays at the
  // remapped rate, and gets a twin carrying its sound. Null for every other
  // overlay, whose replay joins the graph itself as before.
  const overlayTwins = overlayReplays.map(({ overlay }) => {
    if (
      sink !== undefined ||
      capturedRateHonoured ||
      !overlayChangesRate(overlay)
    ) {
      return null
    }
    const twin = createAudio()
    twin.preload = 'auto'
    return twin
  })
  // The overlays that are in the audio graph themselves, and not by a twin. In
  // Firefox one without sound goes on counting in it while it is stopped
  // (#1510), and outside it it does not. So one that is known to have none
  // stays out: nothing of it could be heard (#1672).
  const capturedOverlays = new Set<HTMLMediaElement>(
    overlayReplays
      .filter(({ overlay }, i) => sink === undefined && overlayTwins[i] === null && (capturedRateHonoured || !hasNoSound(overlay.url)))
      .map(({ element }) => element),
  )

  // A sink-driven export (#198) is soundless (see ExportFrameSink): no audio
  // graph is built, which also leaves the replays muted below — the export
  // never sounds from the speakers.
  // A Cancel during the audio start ends the export at once (#1223): the
  // start can hold for seconds, and a graph that finishes starting after the
  // Cancel is disposed of as soon as it does.
  const audioCapture = sink !== undefined
    ? null
    : await unlessAborted(
        createAudioCapture(
          [
            ...(audioTwins.length > 0 ? audioTwins : replays),
            ...overlayReplays.flatMap(({ element }, index) => overlayTwins[index] ?? (capturedOverlays.has(element) ? element : [])),
            ...trackReplays.map(({ element }) => element),
          ],
          options.createAudioContext,
          // An audio sink (#269) taps the same graph the recorder records.
          audioSink === undefined ? undefined : audioSink.attach,
        ),
        signal,
        (capture) => void capture?.dispose(),
      )
  // An audio-only export (#245) exists to carry the mix: without Web Audio
  // there is nothing to record, so it refuses rather than silently falling
  // back to the video-only path (which for this format would be an empty
  // recording).
  if (audioOnly && audioCapture === null) {
    throw new ExportUnsupportedError(
      'This browser cannot capture audio for an audio-only export (Web Audio is unavailable, or its output could not start).',
    )
  }
  for (const replay of [...replays, ...overlayReplays.map(({ element }) => element)]) {
    // Muting an element silences its Web Audio output too, so the replays can
    // only stay muted when there is no audio to capture. Nothing reaches the
    // speakers either way: createAudioCapture leaves the graph unconnected.
    replay.muted = audioCapture === null
  }
  // Twinned replays are outside the graph (#611), so unmuted they would play
  // from the speakers: their sound reaches the file through the twins. An
  // overlay without sound has none to play, and is muted with them. The
  // twins play only when there is a graph to hold them, for the same reason.
  for (const replay of audioTwins.length > 0 ? replays : []) replay.muted = true
  for (const { element } of overlayReplays) if (!capturedOverlays.has(element)) element.muted = true
  const recordedTwins = audioCapture === null ? [] : audioTwins
  const recordedOverlayTwins = audioCapture === null ? [] : overlayTwins
  // Without Web Audio there is nothing to record the tracks into — and,
  // unconnected to any graph, playing them would sound from the speakers —
  // so the video-only fallback leaves them untouched.
  const recordedTracks = audioCapture === null ? [] : trackReplays

  // A sink is its own encoder (#198), and so is an audio sink (#269): no
  // recorder MIME type to negotiate for either.
  const candidates = audioCapture === null ? container.candidates : container.candidatesWithAudio
  const mimeType = sink !== undefined || audioSink !== undefined
    ? null
    : pickExportMimeType(
        (type) => MediaRecorder.isTypeSupported(type),
        // A Size limit (#726) needs a codec that holds its bitrate: VP8
        // ahead of VP9 (see `rateControlledCandidates`).
        options.sizeLimitBytes === undefined ? candidates : rateControlledCandidates(candidates),
      )
  if (sink === undefined && audioSink === undefined && mimeType === null) {
    await audioCapture?.dispose()
    throw new ExportUnsupportedError(`This browser cannot encode ${container.label} video.`)
  }

  const canceled = () => new ExportCanceledError()
  const throwIfAborted = () => {
    if (signal?.aborted) throw canceled()
  }

  /** Resolves on `name`; rejects on the element erroring or the signal aborting. */
  const waitForEvent = (element: HTMLMediaElement, name: string) =>
    new Promise<void>((resolve, reject) => {
      const settle = (result?: Error) => {
        element.removeEventListener(name, onDone)
        element.removeEventListener('error', onError)
        signal?.removeEventListener('abort', onAbort)
        if (result) reject(result)
        else resolve()
      }
      const onDone = () => settle()
      const onError = () => settle(new Error('A source clip failed to load during export.'))
      const onAbort = () => settle(canceled())
      element.addEventListener(name, onDone, { once: true })
      element.addEventListener('error', onError, { once: true })
      signal?.addEventListener('abort', onAbort, { once: true })
    })

  const loadSource = async (element: HTMLMediaElement, url: string) => {
    if (element.src !== url) {
      const loaded = waitForEvent(element, 'loadedmetadata')
      element.src = url
      await loaded
    }
  }

  /**
   * Loads `url` into `element` and leaves it holding a decoded frame at
   * `sourceTime`, so the first draw from it has a picture (#612). It waits
   * for that frame before seeking as well as after, because Firefox drops a
   * seek issued while the element has only metadata (#615). In Chromium the
   * events come before the picture now and then, so it is waited for too
   * (`firstPicture`, #1461, #1513). An element that has played is seeked
   * even where it stands there already: it has been paused since, as while a
   * photo showed, and would skip that time in Firefox (see `holdAt`).
   * `patient` is as in `nextPicture`.
   */
  const cueTo = async (element: HTMLMediaElement, url: string, sourceTime: number, patient = false) => {
    await loadSource(element, url)
    await untilCurrentData(element, signal, canceled)
    await firstPicture(element)
    if (element.played.length > 0 || Math.abs(element.currentTime - sourceTime) > 0.001) {
      const next = nextPicture(element, sourceTime, patient)
      const seeked = waitForEvent(element, 'seeked')
      element.currentTime = sourceTime
      await seeked
      await untilCurrentData(element, signal, canceled)
      await next()
    }
    stoodSince.set(element, performance.now())
  }

  /** Since when each element stands, as far as `keepReady` knows. */
  const stoodSince = new WeakMap<HTMLMediaElement, number>()
  const staysReady = options.readyFor ?? readyFor()

  /**
   * Asked on every frame: has an element that stands play on time in
   * `seconds` (#1597). In Firefox one that has stood for long takes as long
   * to start as to seek, and more with the file of a recording: an overlay or
   * a track that began later than some 4.5 s started a quarter of a second
   * late, was sought, and could stay frozen or silent for seconds. So it is
   * cued again where it stands, `CUE_AHEAD` before it plays.
   */
  const keepReady = (element: HTMLMediaElement, seconds: number) => {
    const now = performance.now()
    const since = element.paused && !element.seeking ? (stoodSince.get(element) ?? now) : now
    const isDue = seconds <= CUE_AHEAD && (now - since) / 1000 + seconds > staysReady
    // To where it is already, which is a seek all the same.
    if (isDue) element.currentTime = element.currentTime + 0
    stoodSince.set(element, isDue ? now : since)
  }

  const releaseVideos = () => {
    for (const replay of [
      ...replays,
      ...audioTwins,
      ...overlayTwins.filter((twin) => twin !== null),
      ...overlayReplays.map(({ element }) => element),
      ...trackReplays.map(({ element }) => element),
    ]) {
      replay.pause()
      replay.removeAttribute('src')
      replay.load()
    }
  }

  /** Tears down the replay elements and the audio graph feeding the recorder. */
  const releaseAll = async () => {
    releaseVideos()
    await audioCapture?.dispose()
  }

  /** Decoded <img> per still entry's URL (#140), loaded before recording. */
  const stillSources = new Map<string, HTMLImageElement>()
  const loadStill = (url: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const image = createImage()
      const settle = (error?: Error) => {
        image.onload = null
        image.onerror = null
        signal?.removeEventListener('abort', onAbort)
        if (error) reject(error)
        else resolve(image)
      }
      const onAbort = () => settle(canceled())
      image.onload = () => settle()
      image.onerror = () => settle(new Error('A source clip failed to load during export.'))
      signal?.addEventListener('abort', onAbort, { once: true })
      image.src = url
    })

  // Output frame size: the shared rule (frameSize.ts, #176) over every real
  // source in the sequence, composed with the project's canvas preset
  // (#273/#274) — the same rule the preview sizes its stage by, so the
  // frame's shape and every fractional overlay/text/zoom coordinate resolve
  // identically in both renderers. Loading every source here also validates that each one is
  // decodable before the recorder starts. Image stills (#140) load through
  // an <img> — a <video> cannot decode them — and keep it for the draw loop.
  // Slates (#143) have no media at all: nothing to load, no intrinsic size —
  // they fill whatever frame the real sources (or the fallback) decide.
  // Dimensions are probed once per URL but contributed once per *entry*,
  // cropped (#255/#256) then oriented (#232/#233): a cropped entry presents
  // its kept region and a quarter-turned entry swapped dimensions to the
  // frame rule, exactly as the preview computes its stage.
  const total = totalDuration(timeline)
  // The exported window (#385): the whole sequence, or the requested range
  // clamped into it. Everything below keeps publishing *absolute* sequence
  // time — overlays, audio tracks, ducking, and sinks are sequence-anchored —
  // so a range changes only where playback starts, where it stops, and what
  // progress is measured against. Resolved before the sources load, because
  // the overlays are cued to the window's start (#901).
  const range = resolveExportRange(total, options.range)
  const windowStart = range?.start ?? 0
  const windowEnd = range?.end ?? total
  const startCue = range === null ? { index: 0, outputInto: 0 } : exportRangeCue(timeline, windowStart)

  /** Cues the clip of entry `index` to where it stands `outputInto` seconds into the entry, and returns that. */
  const cueEntry = async (element: HTMLVideoElement, index: number, outputInto: number, patient = false) => {
    const entry = entries[index]
    const { relSource } = initialRemapReplay(effectiveDuration(entry), remapsForEntry(timeline, entry.id), outputInto)
    const due = insideEnd(entry.inPoint + relSource, entry)
    await cueTo(element, entry.url, due, patient)
    return due
  }

  const urlDims = new Map<string, SourceDimensions>()
  try {
    for (const url of new Set(
      entries.filter((entry) => !isStillEntry(entry)).map((entry) => entry.url),
    )) {
      throwIfAborted()
      await loadSource(replays[0], url)
      urlDims.set(url, { width: replays[0].videoWidth, height: replays[0].videoHeight })
    }
    for (const url of new Set(
      entries.filter((entry) => entry.kind === 'image').map((entry) => entry.url),
    )) {
      throwIfAborted()
      const image = await loadStill(url)
      stillSources.set(url, image)
      urlDims.set(url, { width: image.naturalWidth, height: image.naturalHeight })
    }
    // Still overlay layers (#295) decode the same way and share the same
    // map, keyed by URL, so an image used as both a sequence entry and an
    // overlay loads once. Deliberately NOT contributed to `urlDims`: the
    // output frame is decided by the sequence's own sources (#176), and an
    // overlay's fractional rectangle resolves against whatever frame those
    // produce — a watermark must never reshape the output.
    for (const url of new Set(
      videoOverlaysOf(timeline)
        .filter(isImageOverlay)
        .map((overlay) => overlay.url),
    )) {
      throwIfAborted()
      if (stillSources.has(url)) continue
      stillSources.set(url, await loadStill(url))
    }
    // Load the track sources up front too: it validates each one is
    // decodable before the recorder starts, and makes starting a track
    // mid-record a plain play() rather than a load. Each is cued to where
    // the window finds it — its in-point if it has not begun, partway in
    // for a range that opens inside it — because starting a paused track
    // within START_SEEK_EPSILON of its position skips the seek (#908): a
    // track left at 0 with a head trimmed by less than that would play the
    // trimmed-off audio, and run that much late for its whole length.
    for (const { track, element } of recordedTracks) {
      throwIfAborted()
      await cueTo(element, track.url, audioTrackPlaybackAt(track, windowStart).sourceTime)
    }
    // Overlay layers (#146) load and cue up front: it validates each source
    // decodes, and the element holds the right first frame from the very
    // first draw. That frame is the one due at the window's start (#901):
    // the in-point for a whole-sequence export or an overlay that has not
    // begun yet, and the frame partway in for a range that opens inside the
    // overlay. Cued to the in-point there, the first tick's sync had to seek
    // it, and the layer was missing until the seek landed. Overlay
    // dimensions deliberately play no part in the output frame size —
    // placement is fractional (#145).
    for (const { overlay, element } of overlayReplays) {
      throwIfAborted()
      const { sourceTime, holding } = videoOverlayPlaybackAt(overlay, windowStart)
      await cueTo(element, overlay.url, holding ? insideEnd(sourceTime, overlay) : sourceTime)
    }
    // And the clip that the export opens on (#1593). Cued once the recorder
    // ran, the file opened on a still, silent picture for as long as the clip
    // took to seek. Last, so that it has stood for no longer than it must.
    throwIfAborted()
    const opening = entries[startCue.index]
    if (!isStillEntry(opening)) {
      const due = await cueEntry(replays[0], startCue.index, startCue.outputInto)
      // Its sound too, where a twin carries it. That is a help and no more: the
      // twin is brought in step as it plays.
      if (recordedTwins.length > 0) await settlesWithin(cueTo(recordedTwins[0], opening.url, due), CURRENT_DATA_TIMEOUT_MS)
      throwIfAborted()
    }
  } catch (error) {
    await releaseAll()
    throw error
  }
  const sourceDims = entries.flatMap((entry) => {
    if (isSlateEntry(entry)) return []
    const dims = urlDims.get(entry.url)
    return dims === undefined
      ? []
      : [orientedDimensions(croppedDimensions(dims, entry.crop), entry.orientation)]
  })
  const { width, height } = exportOutputFrame(timeline, sourceDims, options.frame)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  // A sink reads the canvas directly (#198), and an audio-only export never
  // captures the canvas (#245); only the video recorder path needs the
  // canvas to be capturable as a stream.
  if (
    context === null ||
    (sink === undefined && !audioOnly && typeof canvas.captureStream !== 'function')
  ) {
    await releaseAll()
    throw new ExportUnsupportedError('This browser cannot capture canvas video.')
  }
  // Per-clip color adjustments (#195) render through the context's `filter`,
  // probed once up front. The rule: an export must never silently produce
  // unadjusted frames the preview showed adjusted (#66 parity) — a browser
  // whose canvas cannot filter fails loudly instead, and only when the
  // timeline actually carries an adjustment.
  if (timelineHasColorAdjustments(timeline) && !canvasSupportsColorFilter(context)) {
    await releaseAll()
    throw new ExportUnsupportedError(
      'This browser cannot render color adjustments when exporting (canvas filters are unsupported). ' +
        'Reset the color adjustments, or export from a browser that supports canvas filters.',
    )
  }
  // The same rule for a picture effect with a filter (#862), such as the
  // Visual effects plugin's Blur, or Old film's sepia and flicker (#870): a
  // file without the filter the preview showed would break the parity the
  // shared rule exists for.
  if (timelineHasPictureFilters(timeline) && !canvasSupportsColorFilter(context)) {
    await releaseAll()
    throw new ExportUnsupportedError(
      'This browser cannot render a picture effect such as Blur or Old film when exporting ' +
        '(canvas filters are unsupported). Remove those effects, or export from a browser that ' +
        'supports canvas filters.',
    )
  }
  // The same rule for a blur redaction (#492), and it matters more: an
  // export that quietly dropped a blur would publish the very thing the
  // user marked to hide. Pixelate and solid need no filter, so a browser
  // without one can still export them — only blur refuses, and only when
  // the timeline actually carries one.
  if (timelineHasBlurRedaction(timeline) && !canvasSupportsColorFilter(context)) {
    await releaseAll()
    throw new ExportUnsupportedError(
      'This browser cannot render a blurred redaction when exporting (canvas filters are ' +
        'unsupported). Switch the redaction to Pixelate or Solid, or export from a browser that ' +
        'supports canvas filters.',
    )
  }

  /**
   * Autoplay policy can still refuse unmuted playback. Falling back to a
   * muted replay costs that element's audio (the graph goes silent with the
   * element) but keeps the export itself working.
   */
  const playReplay = async (element: HTMLVideoElement) => {
    try {
      await element.play()
    } catch (error) {
      if (element.muted) throw error
      element.muted = true
      await element.play()
    }
  }

  const { drawFrame, heldVideoFrame, forgetPicture, stillFrame, holdOverlayFrames } = createFrameComposer({
    context,
    width,
    height,
    windowEnd,
    timeline,
    stillSources,
    overlayReplays,
  })

  // Duck windows (#241) and the end fades' sound (#1234), resolved once —
  // the timeline is fixed for the export's duration. Every gain assignment
  // below multiplies in the shared mix factor, exactly as the preview's rAF
  // loop does, so the recording ducks and fades identically to what the
  // preview played.
  const mixing = mixFactors(timeline)

  /**
   * Where entry `index`'s picture stops, in its source's seconds (#1457):
   * its Out point, or the exported window's end where that comes first.
   */
  const pictureEnd = (index: number): number => {
    const entry = entries[index]
    const shown = Math.min(
      entryOutputDuration(entry, remapsOf(timeline)),
      windowEnd - entryStartTime(timeline, index),
    )
    return entry.inPoint + lastSourceInstant(effectiveDuration(entry), remapsForEntry(timeline, entry.id), shown)
  }

  /**
   * Starts the incoming clip mid-overlap without blocking the draw loop. The
   * target position is computed at the moment playback can actually start
   * (metadata permitting), compensating for however far the outgoing entry
   * has advanced past the overlap's start by then (`elapsedInOverlap` reads
   * the outgoing clock — element or wall, #140, in *output* seconds, #144) —
   * so a slow metadata load degrades sync gracefully instead of drifting the
   * whole overlap. The incoming entry's remap effects resolve that elapsed
   * output to a source instant and rate; inside a pause plateau the element
   * is cued to the frozen frame and left paused — the per-frame overlap sync
   * plays it when the plateau ends. `landed` is called once the element shows
   * the picture sought (`nextPicture`), which can be after `seeked`. It is
   * cued `lead` seconds further on than the overlap is, as the music is ahead
   * by then (`soundAhead`), unless a Pause would come to stand there.
   */
  const engageIncoming = (
    element: HTMLVideoElement,
    elapsedInOverlap: () => number,
    lead: () => number,
    next: TimelineEntry,
    landed: () => void,
  ) => {
    const start = () => {
      const intoAt = (elapsed: number) =>
        remapPlaybackAt(effectiveDuration(next), remapsForEntry(timeline, next.id), Math.max(0, elapsed))
      const led = intoAt(elapsedInOverlap() + lead())
      const into = led.hold === null ? led : intoAt(elapsedInOverlap())
      const instant = insideEnd(next.inPoint + into.sourceTime, next)
      // The outgoing clip is on meanwhile, so waiting in vain leaves no gap.
      const sought = nextPicture(element, instant, true)
      element.addEventListener('seeked', () => void sought().then(landed), { once: true })
      cueInStep(element, instant)
      if (into.hold === null) {
        element.playbackRate = into.rate
        playReplay(element).catch(() => {})
      }
    }
    if (element.src === next.url && element.readyState > 0) {
      start()
    } else {
      element.addEventListener('loadedmetadata', start, { once: true })
      if (element.src !== next.url) element.src = next.url
    }
  }

  // Every overlay is cued by now to the frame due at the window's start:
  // keep a copy before the first tick's sync can start a seek (#898, #901).
  holdOverlayFrames(windowStart)
  // The recorder exists only without a sink (#198) or audio sink (#269): a
  // sink-driven export takes its frames straight from the shared canvas
  // below, and an audio sink already sits on the mix graph.
  let recorder: MediaRecorder | null = null
  const chunks: Blob[] = []
  let stopped: Promise<void> = Promise.resolve()
  if (sink === undefined && audioSink === undefined) {
    // The audio-only decision is the shared pure rule (#245): the recorder
    // gets just the mixed audio track, or the canvas stream plus audio.
    const stream = recorderStream(
      audioOnly,
      () => canvas.captureStream(frameRate),
      audioCapture?.track ?? null,
    )
    try {
      // The Size limit (#726) is sized by what this recording carries: the
      // window being exported, and whether a sound track was captured.
      // Export again smaller (#727) brings its own rates.
      let bitrates: SizeLimitBitrates | null = null
      if (options.sizeLimitBytes !== undefined) {
        if (options.bitrates !== undefined) {
          bitrates = options.bitrates
        } else {
          const limited = sizeLimitBitrates({
            limitBytes: options.sizeLimitBytes,
            durationSeconds: windowEnd - windowStart,
            audio: audioCapture !== null,
            audioOnly,
            overshoot: recorderOvershoot({ width, height, frameRate }, mimeType),
          })
          if (!limited.ok) throw new ExportUnsupportedError(limited.error)
          bitrates = limited.bitrates
        }
      }
      recorder = new MediaRecorder(stream, recorderOptions(mimeType as string, bitrates))
      if (bitrates !== null) options.onBitrates?.(bitrates)
    } catch (error) {
      // A rejected track combination must not strand the audio context, which
      // holds a rendering thread until it is closed.
      await releaseAll()
      throw error
    }
    const started = recorder
    started.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    stopped = new Promise<void>((resolve) => {
      started.onstop = () => resolve()
    })
    started.start()
  }

  // A handover can leave the raw fraction a hair behind where the outgoing
  // clip left off (the two elements are never perfectly in sync); publish a
  // monotonic value so the progress bar never steps backwards.
  let reported = 0
  const reportProgress = (fraction: number) => {
    reported = Math.max(reported, Math.min(fraction, 1))
    onProgress?.(reported)
  }

  let primary = replays[0]
  let secondary: HTMLVideoElement | null = replays[1] ?? null
  // Where the clip that is on stands, which is the export's own clock (#1533).
  const clock = createSteadyClock()
  // Each tick is requested from an animation frame or a worker timer,
  // whichever fires first, so a hidden tab still draws every frame and
  // reaches each entry boundary on time (#1073).
  const frames = createFrameScheduler(1000 / frameRate)

  // Stops the tracks and overlays in a wait. A hidden tab holds the page's own
  // timers back for a second (#1073), so it runs in a worker.
  const standByTimer = recordedTracks.length + overlayReplays.length > 0 ? createWorkerTimer() : null
  /** Where the tracks and overlays that a wait has stopped stand, in source seconds. */
  const stoodBy = new Map<HTMLMediaElement, number>()
  /** The tracks, the overlays and their twins that have played to their Out points, before the video came there. */
  const playedOut = new Set<HTMLMediaElement>()

  /** The tracks and overlays that have started before the video is at their start, since the one before them had played out (`goOn`). */
  const wentOn = new Set<HTMLMediaElement>()

  /** What plays beside the clips, and the overlays' twins. */
  const besides: HTMLMediaElement[] = [
    ...recordedTracks.map(({ element }) => element),
    ...overlayReplays.map(({ element }) => element),
    ...recordedOverlayTwins.filter((twin) => twin !== null),
  ]

  /**
   * Where a track is due, with the video at `sequenceTime`. One that has gone
   * on from the track before it plays already, and is due as far before its In
   * point as the video is before its start. So it counts as ahead by as much as
   * that one was, in all that asks how far ahead a track is.
   */
  const trackDue = (track: AudioTrack, element: HTMLMediaElement, sequenceTime: number) =>
    sequenceTime < track.offset && wentOn.has(element)
      ? { shouldPlay: true, sourceTime: track.inPoint + sequenceTime - track.offset }
      : audioTrackPlaybackAt(track, sequenceTime)

  /** The same for an overlay, which can start with a speed segment. */
  const overlayDue = (overlay: VideoOverlay, element: HTMLMediaElement, sequenceTime: number) => {
    if (sequenceTime >= overlay.offset || !wentOn.has(element)) return videoOverlayPlaybackAt(overlay, sequenceTime)
    const start = videoOverlayPlaybackAt(overlay, overlay.offset)
    return { ...start, sourceTime: start.sourceTime + (sequenceTime - overlay.offset) * start.rate }
  }

  /**
   * Whether the sound of `layer`, which has played out at `end` with the video
   * at `sequenceTime`, goes on in `next`, which stands ready.
   */
  const goesOnIn = (
    layer: { url: string },
    end: number,
    { url, offset }: { url: string; offset: number },
    next: HTMLMediaElement,
    sequenceTime: number,
  ) =>
    url === layer.url &&
    Math.abs(offset - end) < 1 / frameRate &&
    offset > sequenceTime &&
    // Nothing of it is in the file otherwise.
    offset < windowEnd &&
    next.paused &&
    !next.seeking &&
    !wentOn.has(next)

  /**
   * Starts the track in which the music of `track` goes on, as after a split or
   * with Repeat, now that `track` has played out with the video at
   * `sequenceTime`, and returns it. It was ahead of the video by up to
   * `AUDIO_DRIFT_EPSILON`, and until the video was there too the music was
   * silent (#1636). That is for another part of the same file. Another sound
   * starts with the picture, a voice for instance that begins at the cut where
   * the music ends.
   */
  const goOn = (track: AudioTrack, sequenceTime: number) => {
    const end = track.offset + effectiveDuration(track)
    const next = recordedTracks.find(({ track: other, element }) => goesOnIn(track, end, other, element, sequenceTime))
    if (next === undefined) return null
    wentOn.add(next.element)
    next.element.play().catch(() => {})
    setTrackGain(next.track, next.element, sequenceTime)
    return next
  }

  /**
   * The same for an overlay, whose sound can come from a twin (#1642). Only its
   * sound starts early: the picture comes on with the video, at its own start.
   * It is then as far ahead as its sound, as an overlay's is anyway, and so it
   * skips as much. So that is not for two of which one is not heard, and not
   * for one that opens on a Pause, which is silent. Nor for one that is slower
   * later on than it starts: what it is ahead by in its file stays the same, and
   * there it would be too much, so it would be sought back (#1635).
   */
  const goOnOverlay = (overlay: VideoOverlay, played: HTMLMediaElement, sequenceTime: number) => {
    const isHeard = ({ muted, volume }: VideoOverlay) => muted !== true && volume !== 0
    if (audioCapture === null || !isHeard(overlay) || !hasSound(played)) return null
    const end = overlay.offset + overlayOutputDuration(overlay)
    const canLead = (other: VideoOverlay) => {
      const { holding, rate } = videoOverlayPlaybackAt(other, other.offset)
      const segments = (other.remaps ?? []).filter((remap) => remap.kind === 'speed')
      // What no segment covers plays at 1x.
      const rest = segments.reduce((left, { start, end }) => left - (end - start), other.outPoint - other.inPoint)
      return !holding && rate <= Math.min(rest > 0.001 ? 1 : Infinity, ...segments.map(({ factor }) => factor))
    }
    const index = overlayReplays.findIndex(
      ({ overlay: other, element }) =>
        goesOnIn(overlay, end, other, element, sequenceTime) && isHeard(other) && canLead(other),
    )
    if (index < 0) return null
    const next = { ...overlayReplays[index], twin: recordedOverlayTwins[index] ?? null }
    wentOn.add(next.element)
    readUnseen(next.overlay, next.element)
    next.element.playbackRate = videoOverlayPlaybackAt(next.overlay, next.overlay.offset).rate
    next.element.play().catch(() => {})
    setOverlayGain(next.overlay, next.element, next.twin, sequenceTime)
    if (next.twin !== null) syncAudioTwin(next.element, next.twin)
    return next
  }

  /**
   * Reads the picture of an overlay that plays and is not on yet. Which of its
   * redactions cover a picture is told by how its clock has moved
   * (`createPictureClock`), from its first one in the file on.
   */
  const readUnseen = ({ redactions = [] }: VideoOverlay, element: HTMLVideoElement) => {
    if (redactions.length > 0) heldVideoFrame(element, Infinity, true)
  }

  /**
   * Stops an element where it stands, `forGood` if it does not go on again. In
   * Firefox an overlay in the audio graph that has no sound left needs a seek
   * for that (`holdAt`), as where its sound ends before the picture does
   * (#1552). Where its file is slow to seek, it is behind after the wait, and
   * is sought again. So one without any sound is not in the graph (#1672), and
   * one that has sound left is not sought: seconds of it would be lost. It is
   * ahead once that has ended, and is sought back then, in the silence (#1674).
   */
  const stop = (element: HTMLMediaElement, forGood: boolean) => {
    leaveStep(element)
    const isCaptured = audioCapture !== null && capturedOverlays.has(element)
    const hasSoundLeft = playsSound(element) && (forGood || !isSoundOver(element.currentSrc, element.currentTime))
    if (capturedRateHonoured || hasSoundLeft || !isCaptured) element.pause()
    else holdAt(element, element.currentTime)
  }

  /**
   * Whether an element has played to the end of its file. Of a file with a
   * picture, Chromium says `ended` up to 0.25 s later than that, and nothing is
   * heard until then (#1644). Its clock stands at the end meanwhile.
   */
  const isAtEnd = (element: HTMLMediaElement) => element.ended || element.currentTime >= element.duration

  /**
   * Whether an element has played to `end`, its Out point, and stops it once it
   * has (#1546). It can be up to `AUDIO_DRIFT_EPSILON` ahead of the video, and
   * stopped only when that had passed the end, it was heard for as much longer.
   * So it goes by its own clock, and then has nothing more to play. With
   * nothing trimmed from its end there is nothing to keep out of the file: it
   * plays to its last sound, and is not started again for what the video has
   * left of it. In a Pause it stands anyway, and plays on after.
   */
  const hasPlayedOut = (element: HTMLMediaElement, end: number, due: { shouldPlay: boolean; holding?: boolean }) => {
    if (!due.shouldPlay || due.holding === true) {
      playedOut.delete(element)
      return false
    }
    if (playedOut.has(element)) return true
    if (!isAtEnd(element)) {
      if (element.paused || element.seeking || end >= element.duration || clock(element) < end) return false
      stop(element, true)
    }
    playedOut.add(element)
    return true
  }

  /**
   * How far an element is ahead of the video, in seconds of the video; less
   * than 0 where it is behind, and null where it does not play. `due` is where
   * the video has it.
   */
  const aheadBy = (
    element: HTMLMediaElement,
    due: { shouldPlay: boolean; sourceTime: number; rate?: number; holding?: boolean },
  ): number | null => {
    const plays = due.shouldPlay && due.holding !== true
    if (!plays || element.paused || element.seeking || isAtEnd(element)) return null
    return (clock(element) - due.sourceTime) / (due.rate ?? 1)
  }

  /**
   * The moment of the sequence that the sound of a track or an overlay is
   * from, with the video at `sequenceTime`. Its gain goes by this: it can be
   * up to `AUDIO_DRIFT_EPSILON` ahead, and by as much again in a wait, and as
   * it stops at its own Out point, its fade-out, or the video's, would
   * otherwise break off at up to half of the volume and more (#1546). One that
   * is behind goes by the video, which ends it.
   */
  const heardAt = (element: HTMLMediaElement, due: Parameters<typeof aheadBy>[1], sequenceTime: number) =>
    sequenceTime + Math.max(aheadBy(element, due) ?? 0, 0)

  /** Sets a track's gain where no `syncTrackReplay` does: in a wait, and as it goes on after one. */
  const setTrackGain = (track: AudioTrack, element: HTMLMediaElement, sequenceTime: number) => {
    const heard = heardAt(element, trackDue(track, element, sequenceTime), sequenceTime)
    setMediaGain(element, audioTrackGainAt(track, heard) * trackMixFactorAt(track, mixing, sequenceTime, heard), track.cleanUpHz)
  }

  /** The same for an overlay, whose sound can come from its `twin`. */
  const setOverlayGain = (overlay: VideoOverlay, element: HTMLMediaElement, twin: HTMLMediaElement | null, sequenceTime: number) => {
    const heard = heardAt(twin ?? element, overlayDue(overlay, element, sequenceTime), sequenceTime)
    setMediaGain(element, videoOverlayGainAt(overlay, heard) * mixFactorAt(mixing, sequenceTime, heard), overlay.cleanUpHz)
  }

  /**
   * Called as the export begins to wait for a clip, with the picture standing
   * still. No tick runs meanwhile, so what plays beside the clips would play
   * on, jump back once the clip is there, and be heard twice, or be heard from
   * past its Out point (#1543). So each stops at its Out point, or once it is
   * as far ahead as it may stray. Until then it plays on, since a clip that is
   * quick to seek, as most are, must not leave a gap in the music at each cut.
   * `standsBy` has it go on when the video has caught up with it. Its gain goes
   * on with it: the video stands at `sequenceTime`.
   */
  const standBy = (sequenceTime: number) => {
    const from = performance.now()
    const until = from + 1000 * AUDIO_DRIFT_EPSILON
    interface Replay {
      element: HTMLMediaElement
      end: number
      twin: HTMLAudioElement | null
      setGain: () => void
      /** Starts the one that its sound goes on in, if there is one. */
      goOn: () => Replay | null
    }
    const ofTrack = (track: AudioTrack, element: HTMLMediaElement): Replay => ({
      element,
      end: track.outPoint,
      twin: null,
      setGain: () => setTrackGain(track, element, sequenceTime),
      goOn: () => {
        const next = goOn(track, sequenceTime)
        return next && ofTrack(next.track, next.element)
      },
    })
    const ofOverlay = (overlay: VideoOverlay, element: HTMLMediaElement, twin: HTMLAudioElement | null): Replay => ({
      element,
      end: overlay.outPoint,
      twin,
      setGain: () => setOverlayGain(overlay, element, twin, sequenceTime),
      goOn: () => {
        const next = goOnOverlay(overlay, element, sequenceTime)
        return next && ofOverlay(next.overlay, next.element, next.twin)
      },
    })
    /**
     * When it stops: at its Out point, or `until`. One that plays to the end of
     * its file says itself that it is there (`isAtEnd`), and is asked that
     * every few milliseconds from the moment `asked` on.
     */
    const withStop = (replay: Replay, now: number) => {
      const { element, end } = replay
      const ends = now + (1000 * (end - clock(element, now))) / (element.playbackRate || 1)
      return end >= element.duration
        ? { ...replay, endsHere: false, at: until, asked: ends }
        : { ...replay, endsHere: ends <= until, at: Math.min(ends, until), asked: Infinity }
    }
    const stops = [
      ...recordedTracks.map(({ track, element }) => ofTrack(track, element)),
      ...overlayReplays.map(({ overlay, element }, i) => ofOverlay(overlay, element, recordedOverlayTwins[i] ?? null)),
    ]
      .filter(({ element }) => !element.paused)
      .map((replay) => withStop(replay, from))
    const stopDue = () => {
      const isOver = ({ element, at }: (typeof stops)[number]) => at <= performance.now() || isAtEnd(element)
      for (let i = stops.findIndex(isOver); i >= 0; i = stops.findIndex(isOver)) {
        const [{ element, twin, endsHere, goOn }] = stops.splice(i, 1)
        // With its Out point reached, it has no rest to give when the video goes on.
        const isDone = endsHere || isAtEnd(element)
        if (isDone) playedOut.add(element)
        else stoodBy.set(element, element.currentTime)
        stop(element, isDone)
        if (twin !== null) syncAudioTwin(element, twin)
        // The one after it plays for what is left of the time, however little:
        // the wait may be over any moment, and the music then plays on.
        const now = performance.now()
        const next = isDone && now < until ? goOn() : null
        if (next !== null) stops.push(withStop(next, now))
      }
      for (const { twin, setGain, element } of stops) {
        setGain()
        if (twin !== null) setMediaGain(twin, intendedGain(element), intendedCleanUp(element))
      }
      // The clock may have gone on since: the timer takes a negative delay as none.
      const now = performance.now()
      const first = Math.min(...stops.map(({ at, asked }) => Math.min(at, Math.max(asked, now + 4))))
      if (stops.length > 0) standByTimer?.arm(Math.min(1000 / frameRate, Math.max(0, first - now)), stopDue)
    }
    stopDue()
  }

  /**
   * Whether an element that a wait has stopped needs no sync at this tick: the
   * video is not where it stands yet, or has just got there and it plays on.
   * That takes no seek, however late the tick is: where one is slow, an
   * element sought here would fall behind, and be sought again.
   */
  const standsBy = (element: HTMLMediaElement, due: { shouldPlay: boolean; sourceTime: number; holding?: boolean }) => {
    const stands = stoodBy.get(element)
    if (stands === undefined) return false
    const plays = due.shouldPlay && due.holding !== true
    if (plays && due.sourceTime < stands) return true
    stoodBy.delete(element)
    if (!plays || isAtEnd(element) || due.sourceTime - stands > AUDIO_DRIFT_EPSILON) return false
    element.play().catch(() => {})
    return true
  }

  /**
   * How far the sound beside the clips is ahead of the video as it stands at
   * `sequenceTime`, in seconds; less than 0 where it is behind. The video
   * stands for a moment at each cut, Pause and transition, and the music does
   * not. Sought back each time that it is `AUDIO_DRIFT_EPSILON` ahead, it was
   * heard twice for as long (#1562). So the video makes up for it instead, a
   * little at each cut and Pause, where it is not seen. Read off what plays:
   * with nothing beside the clips, nothing has to be made up for.
   */
  const soundAhead = (sequenceTime: number): number => {
    for (const { track, element } of recordedTracks) {
      const by = aheadBy(element, trackDue(track, element, sequenceTime))
      if (by !== null) return by
    }
    for (const { overlay, element } of overlayReplays) {
      const by = aheadBy(element, overlayDue(overlay, element, sequenceTime))
      if (by !== null) return by
    }
    return 0
  }

  /** Has the twins of the base replays play or stand as those do now. */
  const syncTwins = () => recordedTwins.forEach((twin, i) => syncAudioTwin(replays[i], twin))

  /**
   * Cues the clip of entry `index`, which comes after a cut, in the element
   * that is free while the entry before it plays, `CUE_AHEAD` before its end
   * (#1575). So the cut has only to start it. A seek there is a gap, and
   * where one took 0.1 s the music beside the clips was ahead by a quarter of
   * a second every few cuts.
   */
  const cueAhead = async (element: HTMLVideoElement, index: number) => {
    const { url } = entries[index]
    const due = await cueEntry(element, index, 0, true)
    // Its sound stands there too, where a twin carries it. Not sooner: until
    // the clip has loaded, `syncAudioTwin` gives the twin the file from before.
    const twin = recordedTwins[replays.indexOf(element)]
    if (twin !== undefined) {
      if (twin.src !== url) twin.src = url
      twin.currentTime = due
    }
  }

  /** Resolves once `isSo` says so, asked as often as a frame is drawn. Rejects as `waitForEvent` does. */
  const until = async (element: HTMLMediaElement, isSo: () => boolean) => {
    while (!isSo()) {
      throwIfAborted()
      if (element.error) throw new Error('A source clip failed to load during export.')
      await new Promise<void>((resolve) => frames.request(resolve))
    }
  }

  /**
   * Resolves once an element that `engageIncoming` has cued stands there with
   * its picture on: `hasLanded` says that it is. Should that never come, 0.2 s
   * without a seek under way are enough.
   */
  const untilLanded = (element: HTMLMediaElement, hasLanded: () => boolean) => {
    let since = performance.now()
    return until(element, () => {
      if (element.seeking || element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        since = performance.now()
        return false
      }
      return hasLanded() || performance.now() - since > 200
    })
  }

  /**
   * Whether the base replays play at the rate they are given. In Firefox one
   * in the audio graph does not once its file has no sound left to play, be
   * it that it never had any (#1428): it plays at 1x. And once it has been
   * given 4x, its clock stops for good later on, at 1x again too, so it is
   * never given that (measured for #1544).
   */
  const keepsRate =
    (options.capturedRateHonoured ?? capturedElementsHonourPlaybackRate()) || audioCapture === null || audioTwins.length > 0

  /**
   * Brings a paused element forward to `sourceTime` by playing, unheard, and
   * at 4x until it is close where it can. Where a seek is slow that is quicker
   * than another, at 1x too. Resolves to whether it got there: a clock that
   * stands for a second is not waited for any longer (#1544).
   */
  const playOnTo = async (element: HTMLVideoElement, sourceTime: number, cleanUp: TimelineEntry['cleanUpHz']) => {
    setMediaGain(element, 0, cleanUp)
    element.playbackRate = keepsRate ? 4 : 1
    await playReplay(element)
    let at = element.currentTime
    let since = performance.now()
    let isThere = false
    await until(element, () => {
      const left = sourceTime - element.currentTime
      if (left < 0.25) changeRate(element, 1)
      if (element.currentTime !== at) {
        at = element.currentTime
        since = performance.now()
      }
      isThere = left <= 0 || element.ended
      return isThere || performance.now() - since > 1000
    })
    return isThere
  }

  try {
    // True while `primary` is already playing the entry, carried over from
    // the previous boundary's transition handover.
    let continuing = false
    // Seconds of the upcoming still already shown inside the previous
    // boundary's overlap (#140) — its wall clock starts that far in.
    let stillCarryover = 0
    // The cue of the next clip after a cut, under way or done, in `secondary`.
    let cued: Promise<void> | null = null
    // Replay state carried across a transition handover into a remapped
    // entry (#144): where the incoming element landed in the mapping, and
    // any pause plateau it landed inside of.
    let carriedState: RemapReplayState = { hold: null, lastRelSource: 0 }
    // Where the sequence stood at the last tick.
    let reachedTime = 0
    // How far the sound beside the clips was ahead of it then.
    let ahead = 0
    // Set inside the tick when the window's end is reached (#385): the entry
    // loop then stops before any handover work for a boundary the export
    // never plays through.
    let reachedWindowEnd = false
    // The audio sink's window opens with the first sound the window can
    // make (#908): as the first entry's element is told to play, or, where
    // it plays nothing yet, at its first tick, where the tracks start.
    let windowBegun = false
    const beginWindow = () => {
      if (windowBegun) return
      windowBegun = true
      audioSink?.begin(windowEnd - windowStart)
    }
    for (let index = startCue.index; index < entries.length; index++) {
      const entry = entries[index]
      const still = isStillEntry(entry)
      const overlap = boundaries[index]
      const next = overlap !== undefined ? entries[index + 1] : undefined
      // The entry's remap effects (#144). Stills carry none by the model's
      // invariant (#138), so their pre-remap wall-clock path is untouched.
      const effects = still ? [] : remapsForEntry(timeline, entry.id)
      const trimmed = effectiveDuration(entry)
      // Where entry `index` begins in the sequence, and how much output the
      // entry occupies — both remap-aware since #150.
      const startTime = entryStartTime(timeline, index)
      const outDuration = entryOutputDuration(entry, remapsOf(timeline))
      // Where the entry's picture stops, and the incoming one's (#1457).
      const end = pictureEnd(index)
      const redacted = (entry.redactions ?? []).length > 0
      const incomingEnd = next === undefined ? Infinity : pictureEnd(index + 1)
      const incomingRedacted = (next?.redactions ?? []).length > 0
      // A still has no element clock (#140): the export's own wall clock
      // stands in for it, starting where the entry starts (or however far
      // into it the previous overlap already showed it). The recording is
      // real-time either way — the canvas stream captures as time passes —
      // so wall time is exactly the rate the still must advance at.
      // A range's first entry starts however far into it the window begins
      // (#385) — 0 for a whole-sequence export and for every later entry.
      const startInto = index === startCue.index ? startCue.outputInto : 0
      // Where a transition handed over to the entry. Its clip can stand behind
      // that, by up to `VIDEO_DRIFT_EPSILON`, as in Firefox, which is slow to
      // start one. Its clock is the export's from there on, and read as it is,
      // everything placed on the timeline went back by as much (#1525). So the
      // sequence stands until the clip has caught up. The clip plays on: a
      // seek would halt it, and at another rate Firefox can stop it for good
      // (#1544).
      const takenOverInto = continuing ? reachedTime - startTime : -Infinity
      const stillStartedAt = performance.now()
      const stillBase = entry.inPoint + (continuing ? stillCarryover : startInto)
      const sourceTimeNow = () =>
        still ? stillBase + (performance.now() - stillStartedAt) / 1000 : primary.currentTime
      let replayState: RemapReplayState = continuing ? carriedState : { hold: null, lastRelSource: 0 }
      if (!continuing && !still) {
        // `startInto` is nonzero only for a range's first entry (#385): the
        // cue then resolves through the same initialRemapReplay call a
        // transition handover uses, so remaps map exactly as playback does.
        const initial = initialRemapReplay(trimmed, effects, startInto)
        replayState = initial.state
        // The first one was cued before the recorder started.
        const isFirst = index === startCue.index
        if (!isFirst) standBy(reachedTime)
        if (cued !== null && secondary !== null) {
          const incoming = secondary
          secondary = primary
          primary = incoming
          await cued
          cued = null
          // What it showed before, whose redactions are not this clip's.
          forgetPicture(primary)
          // Read while it stands, or its clock would go on from the clip that
          // it played before (`createSteadyClock`).
          clock(primary)
        } else if (!isFirst) {
          await cueTo(primary, entry.url, insideEnd(entry.inPoint + initial.relSource, entry))
        }
        throwIfAborted()
        // The entry's gain at its start (#104/#220): volume × mute × fade
        // envelope at the cue point, no ramp outside a transition. The draw
        // loop below re-applies it every frame, which is what records a
        // fade-in as a continuous ramp.
        setMediaGain(
          primary,
          videoEntryGainAt(entry, remapsOf(timeline), startInto, outDuration) * mixFactorAt(mixing, startTime + startInto),
          entry.cleanUpHz,
        )
        // The cue point is `startInto` output seconds into the entry.
        drawFrame(heldVideoFrame(primary, end, redacted), index, startTime + startInto)
        sink?.frame(canvas, startTime + startInto)
        if (replayState.hold === null) {
          // The rate at the cue point (#144): 1 for an unremapped entry,
          // the segment's factor when the entry starts inside one.
          primary.playbackRate = initial.rate
          // In Chromium a clip ends a few milliseconds early more often than
          // it starts late, and the music falls behind (#1562).
          if (index > startCue.index && soundAhead(startTime) < -BEHIND_AT_CUT) {
            const since = performance.now()
            await until(primary, () => soundAhead(startTime) >= 0 || performance.now() - since >= 1000 * CUT_GIVES)
          }
          beginWindow()
          await playReplay(primary)
        } else if (!primary.paused) {
          // The entry opens on a pause plateau: hold the frozen first frame;
          // the draw loop advances the hold and resumes playback after it.
          primary.pause()
        }
      }
      // Preload the incoming clip's metadata while the outgoing entry plays,
      // so engaging the overlap is a quick seek rather than a full load.
      // Assigning src is non-blocking — the frames keep drawing below.
      // (An incoming still needs no element: its <img> is already decoded.)
      if (
        next !== undefined &&
        !isStillEntry(next) &&
        secondary !== null &&
        secondary.src !== next.url
      ) {
        secondary.src = next.url
      }
      // The overlap opens where the entry's remaining *output* equals the
      // transition's duration (#144) — for an entry without effects, exactly
      // the old source-time math.
      const overlapStartOut = overlap !== undefined ? outDuration - overlap.duration : Infinity
      let engaged = false
      // Whether the incoming clip has shown its own picture in this overlap,
      // and whether its element has had that since it was cued.
      let arrived = false
      let landed = false
      // Where the incoming clip's source stands when the overlap ends and it
      // becomes the export's clock.
      const handoverAt =
        overlap === undefined || next === undefined
          ? 0
          : next.inPoint +
            remapPlaybackAt(effectiveDuration(next), remapsForEntry(timeline, next.id), overlap.duration).sourceTime
      // The last moment of the entry that is drawn, in output seconds into
      // it (#1457): just inside its own end or the window's, whichever is
      // first. Ticks run on the wall clock, so the one that ends the entry
      // can land past that end, where the picture is trimmed away and every
      // redaction, text and overlay that lasts to the end is already gone.
      // A clip's own picture stops at `end`, in source seconds.
      const lastInto = Math.min(outDuration, windowEnd - startTime) - LAST_INSTANT
      // Whether another entry comes after it in the export. The last one is
      // not cut short: nothing after it could be out of step.
      const endsAtCut = index + 1 < entries.length && startTime + outDuration < windowEnd
      // The element to cue the clip after that cut in, if one comes after it.
      const free = endsAtCut && overlap === undefined && !isStillEntry(entries[index + 1]) ? secondary : null
      // The frame loop's latest output position into the entry, read by the
      // engage closure below (it fires on a later metadata load).
      let lastOutputInto = 0
      // Draw every frame until the entry has played out its remapped output
      // (or the source's actual end), compositing the incoming clip once the
      // overlap window opens.
      standByTimer?.cancel()
      await new Promise<void>((resolve, reject) => {
        let lastNow = performance.now()
        const tick = () => {
          if (signal?.aborted) {
            reject(canceled())
            return
          }
          const now = performance.now()
          const dt = (now - lastNow) / 1000
          lastNow = now
          // All clocks are read at one moment, before anything is drawn. A draw
          // can hold the page up, for 0.4 s and more on some machines, and what
          // plays plays on. Chromium says of an element where it is as it is
          // first read in a task, and keeps to that for the rest of it. So
          // music that was first read after such a draw was ahead of the clip
          // by as much, and was sought back, and forward a tick later (#1563).
          for (const element of besides) void element.currentTime
          // The entry's position this frame, in output seconds into it —
          // what the sequence position and transition progress are measured
          // in (#144). For an effect-free entry it equals the source elapsed.
          let outputInto: number
          let finished: boolean
          // The clip gives its last moment for the time that the music is ahead.
          const early =
            OUT_POINT_EPSILON + (endsAtCut ? Math.min(Math.max(ahead, 0), CUT_GIVES, trimmed / 10) * (still ? 1 : primary.playbackRate) : 0)
          if (still) {
            const sourceTime = sourceTimeNow()
            outputInto = sourceTime - entry.inPoint
            finished = sourceTime >= entry.outPoint - early
          } else {
            const held = replayState.hold !== null
            const frame = advanceRemapReplay(
              trimmed,
              effects,
              replayState,
              clock(primary) - entry.inPoint,
              primary.ended,
              dt,
              early,
            )
            replayState = frame.state
            outputInto = frame.outputInto
            if (!held && replayState.hold !== null) {
              // The Pause is as much shorter as the music is ahead, or longer.
              const { outputNow, outputEnd } = replayState.hold
              const given = Math.min(Math.max(ahead, -PAUSE_GIVES), PAUSE_GIVES, (outputEnd - outputNow) / 2)
              replayState = { ...replayState, hold: { ...replayState.hold, outputNow: outputNow + given } }
              outputInto += Math.max(given, 0)
            } else if (replayState.hold !== null) {
              outputInto = Math.max(outputInto, lastOutputInto)
            }
            finished = frame.action.kind === 'finished'
            switch (frame.action.kind) {
              case 'play':
                changeRate(primary, frame.action.rate)
                // A handover can land exactly on a plateau's end, leaving the
                // element frozen there — playing is always right outside a hold.
                if (primary.paused) playReplay(primary).catch(() => {})
                break
              case 'freeze': {
                // Entering (or holding) a pause plateau: freeze the element on
                // the exact configured instant. Setting currentTime reflects
                // synchronously, so this seeks once, not every frame.
                holdAt(primary, insideEnd(entry.inPoint + frame.action.relSource, entry))
                break
              }
              case 'resume':
                primary.playbackRate = frame.action.rate
                playReplay(primary).catch(() => {})
                break
            }
          }
          outputInto = Math.max(outputInto, takenOverInto)
          lastOutputInto = outputInto
          if (free !== null && cued === null && (finished || outDuration - outputInto <= CUE_AHEAD)) {
            cued = cueAhead(free, index + 1)
            // Its failure ends the export at the cut, where it is waited for.
            cued.catch(() => {})
          }
          const sequenceTime = startTime + outputInto
          reachedTime = sequenceTime
          // The shared mix factor at this frame — ducking (#241) and the end
          // fades' sound (#1234): the clips' own gains in this tick, the
          // transition's incoming side included, ride it, exactly as the
          // preview does. In it, the fades of the overlays and the tracks go
          // by where their sound is (`heardAt`).
          const mixFactor = mixFactorAt(mixing, sequenceTime)
          // The entry's own gain every frame (#220): its fade envelope
          // records as a continuous ramp, exactly as the preview renders it.
          // Inside a transition overlap the branches below re-set it with
          // the crossfade ramp.
          if (!still) setMediaGain(primary, videoEntryGainAt(entry, remapsOf(timeline), outputInto, outDuration) * mixFactor, entry.cleanUpHz)
          let overlayFrame: OverlayFrame | null = null
          if (overlap !== undefined && next !== undefined && outputInto >= overlapStartOut) {
            const progress = Math.min((outputInto - overlapStartOut) / overlap.duration, 1)
            if (isStillEntry(next)) {
              // An incoming still is always ready (#140): compose its <img>
              // per the effect. It has no audio, so only the outgoing
              // entry's gain ramps. (A still carries no remaps, so output
              // elapsed is exactly its source elapsed.)
              if (!still) {
                setMediaGain(
                  primary,
                  videoEntryGainAt(entry, remapsOf(timeline), outputInto, outDuration, 1 - progress) * mixFactor,
                  entry.cleanUpHz,
                )
              }
              overlayFrame = {
                layer: stillFrame(next, next.inPoint + (outputInto - overlapStartOut)),
                index: index + 1,
                type: overlap.type,
                progress,
              }
            } else if (secondary !== null) {
              if (!engaged) {
                engaged = true
                // The incoming entry starts at the foot of its ramp — which is
                // 0 whatever its volume, and stays 0 throughout if it is muted.
                setMediaGain(secondary, videoEntryGain(next, 0), next.cleanUpHz)
                engageIncoming(
                  secondary,
                  () => lastOutputInto - overlapStartOut,
                  () => Math.min(Math.max(ahead, 0), TRANSITION_GIVES, overlap.duration / 2),
                  next,
                  () => (landed = true),
                )
              }
              // Until the incoming element has the picture it was cued to, keep
              // drawing (and sounding) the outgoing clip alone — a late engage
              // shortens the effect rather than blending against black or
              // dropping audio. An element that seeks can still show the picture
              // from before, which is not the clip's: at first in Firefox, and
              // now and then for a moment after the seek in Chromium (#1513).
              // From then on the clip stays: a later seek takes its picture
              // away in Firefox, and `heldVideoFrame` has the last one (#1535).
              if (!arrived && landed && secondary.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !secondary.seeking) {
                arrived = true
                // The sync below can start a seek at once, so the picture there
                // now is held first, with the time it is from. In Firefox it
                // stays on show as that seek begins, and read only then it
                // counts as one from where the seek goes, whose redactions can
                // be others.
                forgetPicture(secondary)
                heldVideoFrame(secondary, incomingEnd, incomingRedacted)
              }
              if (arrived) {
                // The incoming entry's remap state this far into the overlap
                // (#144): where its source should stand, at what rate — or
                // frozen inside a pause plateau. Its element free-runs between
                // frames; the mapping is authoritative, so a clock that strays
                // visibly is snapped back — the preview's drift correction
                // (#141), against the remapped mapping.
                const inState = remapPlaybackAt(
                  effectiveDuration(next),
                  remapsForEntry(timeline, next.id),
                  outputInto - overlapStartOut,
                )
                const incoming = secondary
                syncIncomingReplay(incoming, next.inPoint, inState, handoverAt, () => playReplay(incoming))
                // Read here already, so that it is right from the handover on.
                clock(incoming)
                // The transition crossfade rides each entry's own gain (#104),
                // so a muted or half-volume entry stays that way mid-effect —
                // fade envelopes included (#220), each over its own window.
                if (!still) {
                  setMediaGain(
                  primary,
                  videoEntryGainAt(entry, remapsOf(timeline), outputInto, outDuration, 1 - progress) * mixFactor,
                  entry.cleanUpHz,
                )
                }
                setMediaGain(
                  secondary,
                  videoEntryGainAt(
                    next,
                    remapsOf(timeline),
                    outputInto - overlapStartOut,
                    entryOutputDuration(next, remapsOf(timeline)),
                    progress,
                  ) * mixFactor,
                  next.cleanUpHz,
                )
                overlayFrame = {
                  layer: heldVideoFrame(secondary, incomingEnd, incomingRedacted),
                  index: index + 1,
                  type: overlap.type,
                  progress,
                }
              }
            }
          }
          // Overlay layers align with the export clock before the frame is
          // drawn (#146), the way the preview syncs them before painting
          // (#145): windows open and close on time, drifted clocks snap
          // back, and gain applies every frame. Sequence-anchored like the
          // audio tracks below, so pause holds and remaps never move them.
          overlayReplays.forEach(({ overlay, element }, i) => {
            const due = overlayDue(overlay, element, sequenceTime)
            const twin = recordedOverlayTwins[i] ?? null
            const hadPlayedOut = playedOut.has(element)
            if (hasPlayedOut(element, overlay.outPoint, due)) {
              // As for the tracks below.
              if (!hadPlayedOut) goOnOverlay(overlay, element, sequenceTime)
              return
            }
            if (standsBy(element, due)) {
              if (!element.paused) setOverlayGain(overlay, element, twin, sequenceTime)
              return
            }
            if (sequenceTime < overlay.offset && due.shouldPlay) {
              // It has gone on from the one before it, and is in step with that.
              changeRate(element, due.rate)
              setOverlayGain(overlay, element, twin, sequenceTime)
              readUnseen(overlay, element)
              return
            }
            const heard = heardAt(twin ?? element, due, sequenceTime)
            syncOverlayReplay(overlay, element, sequenceTime, mixFactorAt(mixing, sequenceTime, heard), heard)
          })
          // A still's layer time is its clock read above (inPoint + output
          // elapsed — stills carry no remaps); a video draws its element.
          // Neither is drawn from past the end (`lastInto`).
          const drawnInto = Math.min(outputInto, lastInto)
          drawFrame(
            still ? stillFrame(entry, entry.inPoint + drawnInto) : heldVideoFrame(primary, end, redacted),
            index,
            startTime + drawnInto,
            overlayFrame,
          )
          // A frame sink (#198) sees exactly what the recorder would have:
          // the same canvas, right after the same composition.
          sink?.frame(canvas, sequenceTime)
          // Every frame re-syncs the audio tracks against the export clock,
          // exactly as the preview's rAF loop does (#105): windows open and
          // close on time and fades record as continuous ramps — the clock
          // keeps advancing through pause holds (#144), so sequence-anchored
          // tracks are unaffected by remaps, matching the #141 decision.
          // A still, or an entry opening on a pause plateau, has started
          // nothing before its first tick: the tracks start here (#908).
          beginWindow()
          for (const recorded of recordedTracks) {
            const due = trackDue(recorded.track, recorded.element, sequenceTime)
            const hadPlayedOut = playedOut.has(recorded.element)
            if (hasPlayedOut(recorded.element, recorded.track.outPoint, due)) {
              // Only as it ends: after a wait in which it did, the next starts with the video.
              if (!hadPlayedOut) goOn(recorded.track, sequenceTime)
              continue
            }
            if (standsBy(recorded.element, due)) {
              // Not while it stands: it is heard for a moment more in Firefox
              // once it is paused, and where the video is, a fade is louder.
              if (!recorded.element.paused) setTrackGain(recorded.track, recorded.element, sequenceTime)
              continue
            }
            if (sequenceTime < recorded.track.offset && due.shouldPlay) {
              // It has gone on from the track before it, and is in step with that.
              setTrackGain(recorded.track, recorded.element, sequenceTime)
              continue
            }
            const heard = heardAt(recorded.element, due, sequenceTime)
            syncTrackReplay(
              recorded.track,
              recorded.element,
              sequenceTime,
              trackMixFactorAt(recorded.track, mixing, sequenceTime, heard),
              heard,
            )
          }
          // The base replays' sound, where it is carried by twins (#611):
          // after this frame's play/pause/rate and gain decisions above, so
          // each twin follows what its replay does now.
          syncTwins()
          // And the overlays' twins (#700), after their replays' sync above.
          recordedOverlayTwins.forEach((twin, i) => {
            if (twin === null) return
            const { overlay, element } = overlayReplays[i]
            // It can be ahead of its replay, as that can be of the video.
            if (!hasPlayedOut(twin, overlay.outPoint, overlayDue(overlay, element, sequenceTime))) syncAudioTwin(element, twin)
          })
          // What stands now and will play: a clip in a Pause, and the overlays
          // and the tracks. Each has a twin where that carries its sound.
          const { hold } = replayState
          replays.forEach((element, i) => {
            const seconds = element === primary && hold !== null ? hold.outputEnd - hold.outputNow : Infinity
            keepReady(element, seconds)
            if (recordedTwins.length > 0) keepReady(recordedTwins[i], seconds)
          })
          overlayReplays.forEach(({ overlay, element }, i) => {
            const seconds = playsIn(overlay, sequenceTime)
            const twin = recordedOverlayTwins[i] ?? null
            keepReady(element, seconds)
            if (twin !== null) keepReady(twin, seconds)
          })
          for (const { track, element } of recordedTracks) keepReady(element, playsIn(track, sequenceTime))
          // Progress is measured against the exported window (#385) — for a
          // whole-sequence export that is [0, total], the old fraction.
          reportProgress(exportProgressFraction(sequenceTime, windowStart, windowEnd))
          ahead = soundAhead(sequenceTime)
          if (sequenceTime >= windowEnd) {
            // The window ends here (#385): this frame — drawn and handed to
            // the sink above — is the last one. Checked before `finished` so
            // a range ending exactly on a cut stops here instead of playing
            // into the next entry. The recorder stops when the loop unwinds,
            // so the file's tail is this instant. (For a whole-sequence
            // export this fires at most on the final entry's last frame,
            // where stopping is what would happen anyway.)
            reachedWindowEnd = true
            resolve()
            return
          }
          if (finished) {
            resolve()
            return
          }
          frames.request(tick)
        }
        frames.request(tick)
      })
      if (reachedWindowEnd) break
      if (overlap !== undefined && next !== undefined && isStillEntry(next)) {
        // Handover into a still (#140): nothing plays the incoming entry —
        // its wall clock simply starts however far the overlap carried it.
        if (!still) primary.pause()
        syncTwins()
        stillCarryover = overlap.duration
        continuing = true
      } else if (overlap !== undefined && next !== undefined && secondary !== null) {
        // Transition handover: the incoming entry keeps playing in what
        // becomes the primary element; the outgoing element is freed for the
        // next boundary. (The clamp in timeline.ts guarantees overlaps never
        // chain, so the freed element is always idle when next needed.)
        if (!still) primary.pause()
        // The incoming entry leaves its ramp for its own gain at the
        // handover point — overlap.duration output seconds in (#220); the
        // paused outgoing element's volume is set again when it is next cued.
        setMediaGain(
          secondary,
          videoEntryGainAt(next, remapsOf(timeline), overlap.duration, entryOutputDuration(next, remapsOf(timeline))) *
            mixFactorAt(mixing, startTime + outDuration),
          next.cleanUpHz,
        )
        const incoming = secondary
        secondary = primary
        primary = incoming
        // Where the handover lands in the incoming entry's mapping (#144):
        // `overlap.duration` output seconds in. For an unremapped entry this
        // is the identity — source elapsed equals output elapsed, no hold.
        const landing = initialRemapReplay(
          effectiveDuration(next),
          remapsForEntry(timeline, next.id),
          overlap.duration,
        )
        if (!arrived) {
          // The incoming clip is not there yet: the overlap was shorter than
          // a frame, or its file is slow to load or to seek. Its element may
          // still show the clip it played before, whose redactions are not
          // this one's (#1539). So the last frame stands, as at a cut, until
          // the clip is where the handover lands. The outgoing clip's sound
          // stops too, where a twin carries it.
          forgetPicture(primary)
          primary.pause()
          syncTwins()
          standBy(reachedTime)
          const due = insideEnd(next.inPoint + landing.relSource, next)
          if (engaged) await untilLanded(primary, () => landed)
          // Its seek took longer than the overlap, and another would again.
          // A Pause stands on one exact picture, which takes a seek. A file
          // that has only just loaded was cued to about here.
          const behind = due - primary.currentTime
          const playsOn = engaged && landing.state.hold === null && behind > -VIDEO_DRIFT_EPSILON && behind <= overlap.duration
          if (!playsOn || !(await playOnTo(primary, due, next.cleanUpHz))) {
            primary.pause()
            await cueTo(primary, next.url, due, true)
          }
          if (landing.state.hold === null) {
            changeRate(primary, landing.rate)
            await playReplay(primary)
          } else if (!primary.paused) {
            // The handover lands inside a pause plateau: stay frozen; the
            // next entry's draw loop advances the hold and resumes after it.
            primary.pause()
          }
        } else {
          passHeldPauses(primary, next, remapsForEntry(timeline, next.id), landing.relSource)
        }
        carriedState = landing.state
        stillCarryover = 0
        continuing = true
      } else {
        // The clip's sound stops at its Out point too, where a twin carries
        // it, however long the next clip is waited for (#1540).
        if (!still) primary.pause()
        syncTwins()
        stillCarryover = 0
        continuing = false
      }
    }
  } finally {
    frames.dispose()
    standByTimer?.dispose()
    releaseVideos()
    recorder?.stop()
    await stopped
    // Before the graph is torn down, so the audio sink's in-flight samples
    // land (#269) — the same reason the recorder flushes before disposal.
    await audioSink?.stop()
    // After the recorder has flushed, so the tail of the audio survives.
    await audioCapture?.dispose()
  }

  onProgress?.(1)
  // A sink is its own encoder (#198): the export is whatever it produces.
  if (sink !== undefined) return sink.finish()
  // So is an audio sink (#269): the captured mix, in the sink's own format.
  if (audioSink !== undefined) return audioSink.finish()
  // The recorder may refine the requested type (a bare `video/mp4` request
  // comes back with the codecs it actually chose), so the saved Blob carries
  // what was really encoded (#114).
  const finished = recorder as MediaRecorder
  return new Blob(chunks, { type: finished.mimeType || (mimeType as string) })
}
