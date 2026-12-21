/**
 * The progress bar (#1292, from the approved suggestion #1237): one bar per
 * project, drawn along the bottom or the top of the frame, that fills from
 * left to right as the sequence plays. With chapter ticks on, a short gap
 * is cut in the bar at each chapter marker (#487), so a viewer sees the
 * sections of a tutorial as well as how far through it they are.
 *
 * One routine draws it, `drawProgressBar`, and both renderers call it: the
 * Preview on a frame-sized canvas, and the export's composer (`drawFrame`,
 * which **Save frame** shares) on its own canvas. So the three cannot drift
 * apart, as `drawShapeGroups` keeps shapes from drifting (#683).
 *
 * It measures the whole sequence: at sequence time *t* of a sequence *T*
 * seconds long, the filled width is *t / T* of the frame's width, however
 * the timeline is later cut, trimmed or extended. A marked-range export is
 * drawn against the whole sequence too, as the end fades and the chapter
 * list treat a range (#1237).
 *
 * In the stack it sits above the picture, the overlay layers and the shape
 * groups, and below text and subtitles, so a subtitle placed low is not
 * hidden by it. The sequence's end fades (#1232) darken it with
 * everything else.
 *
 * This module imports only types from `timeline.ts`, which imports its
 * validation, so the two do not form a cycle of values.
 */

/** Where the bar runs: along the frame's bottom edge or its top edge. */
export type ProgressBarPosition = 'bottom' | 'top'

/** The project's progress bar (#1292): saved with the timeline, like the end fades. */
export interface ProgressBar {
  position: ProgressBarPosition
  /** The bar's height as a fraction of the frame's height, `MIN_..` to `MAX_PROGRESS_BAR_THICKNESS`. */
  thickness: number
  /** The filled part's colour, lowercase #rrggbb. */
  color: string
  /** The unfilled part's colour, lowercase #rrggbb. */
  trackColor: string
  /** The unfilled part's opacity, 0..1; 0 is a transparent track, which draws nothing. */
  trackOpacity: number
  /** Whether a gap is cut at each chapter marker. Drawn only while the project has markers. */
  chapterTicks: boolean
}

/** The thinnest bar (#1237): 0.5% of the frame's height, still several pixels at 720p. */
export const MIN_PROGRESS_BAR_THICKNESS = 0.005
/** The thickest bar: a tenth of the frame's height, well past any bar a video carries. */
export const MAX_PROGRESS_BAR_THICKNESS = 0.1

/**
 * A new bar (#1237's defaults, the team's colours): along the bottom, 1% of
 * the frame's height, white over a 40% black track, with chapter ticks on.
 * White on a darkened strip reads on bright and dark pictures alike.
 */
export const DEFAULT_PROGRESS_BAR: ProgressBar = {
  position: 'bottom',
  thickness: 0.01,
  color: '#ffffff',
  trackColor: '#000000',
  trackOpacity: 0.4,
  chapterTicks: true,
}

/**
 * The width of the gap cut at a chapter marker, as a fraction of the
 * frame's width: 0.5%, about 6 px at 1280 and 10 px at 1920. Never under
 * `MIN_TICK_GAP_PIXELS`, so a small frame still shows one.
 */
export const PROGRESS_BAR_TICK_GAP = 0.005
/** The narrowest tick gap, in pixels. */
export const MIN_TICK_GAP_PIXELS = 2

const HEX_COLOR = /^#[0-9a-f]{6}$/i

/**
 * Whether a value is a progress bar the model can store: every field present
 * and of its type, the thickness finite (it is clamped, not refused, by
 * `normalizeProgressBar`), the colours #rrggbb in either case, the track's
 * opacity within 0..1.
 */
export function isValidProgressBar(value: unknown): value is ProgressBar {
  if (typeof value !== 'object' || value === null) return false
  const bar = value as Record<string, unknown>
  return (
    (bar.position === 'bottom' || bar.position === 'top') &&
    typeof bar.thickness === 'number' &&
    Number.isFinite(bar.thickness) &&
    typeof bar.color === 'string' &&
    HEX_COLOR.test(bar.color) &&
    typeof bar.trackColor === 'string' &&
    HEX_COLOR.test(bar.trackColor) &&
    typeof bar.trackOpacity === 'number' &&
    bar.trackOpacity >= 0 &&
    bar.trackOpacity <= 1 &&
    typeof bar.chapterTicks === 'boolean'
  )
}

/**
 * A valid bar in the form the state keeps: its fields listed (so no stray
 * key is carried), the thickness clamped into its range, the colours
 * lowercase.
 */
export function normalizeProgressBar(bar: ProgressBar): ProgressBar {
  return {
    position: bar.position,
    thickness: Math.min(MAX_PROGRESS_BAR_THICKNESS, Math.max(MIN_PROGRESS_BAR_THICKNESS, bar.thickness)),
    color: bar.color.toLowerCase(),
    trackColor: bar.trackColor.toLowerCase(),
    trackOpacity: bar.trackOpacity,
    chapterTicks: bar.chapterTicks,
  }
}

/** Whether two bars draw the same: every field equal. */
export function progressBarsEqual(a: ProgressBar, b: ProgressBar): boolean {
  return (
    a.position === b.position &&
    a.thickness === b.thickness &&
    a.color === b.color &&
    a.trackColor === b.trackColor &&
    a.trackOpacity === b.trackOpacity &&
    a.chapterTicks === b.chapterTicks
  )
}

/** A horizontal stretch of the bar, in pixels from the frame's left edge. */
export interface ProgressBarSpan {
  from: number
  to: number
}

/** Where the bar is drawn on one frame, in pixels. */
export interface ProgressBarGeometry {
  /** The bar's top edge. */
  top: number
  /** The bar's height: its thickness, rounded to whole pixels, at least 1. */
  height: number
  /** The filled width, from the left edge: (t / T) of the frame's width. */
  filled: number
  /** The bar's stretches left to right, between the tick gaps: the whole width when there are none. */
  spans: ProgressBarSpan[]
  /** Each tick gap's centre, left to right. */
  ticks: number[]
}

/**
 * The bar's geometry at sequence time `time` of a sequence `total` seconds
 * long, on a `width` × `height` frame. `null` for an empty sequence, which
 * has no progress to show. A tick is cut at each marker strictly inside
 * the sequence, while ticks are on: one at 0 would only nick the bar's
 * start, and one at or past the end is off the bar.
 */
export function progressBarGeometry(
  bar: ProgressBar,
  markerTimes: readonly number[],
  time: number,
  total: number,
  width: number,
  height: number,
): ProgressBarGeometry | null {
  if (!(total > 0) || !(width > 0) || !(height > 0)) return null
  const barHeight = Math.max(1, Math.round(bar.thickness * height))
  const top = bar.position === 'top' ? 0 : height - barHeight
  const progress = time > 0 ? Math.min(time / total, 1) : 0
  const ticks = bar.chapterTicks
    ? markerTimes
        .filter((marker) => marker > 0 && marker < total)
        .map((marker) => (marker / total) * width)
        .sort((a, b) => a - b)
    : []
  const gap = Math.max(MIN_TICK_GAP_PIXELS, PROGRESS_BAR_TICK_GAP * width)
  const spans: ProgressBarSpan[] = []
  let from = 0
  for (const tick of ticks) {
    const to = Math.max(from, tick - gap / 2)
    if (to > from) spans.push({ from, to })
    from = Math.max(from, Math.min(width, tick + gap / 2))
  }
  if (width > from) spans.push({ from, to: width })
  return { top, height: barHeight, filled: progress * width, spans, ticks }
}

/**
 * Draws the project's bar on a composed frame: each stretch between the
 * tick gaps, its filled part in the bar's colour and the rest in the
 * track's colour at the track's opacity. Draws nothing without a bar, so
 * a project without one is drawn with exactly the calls it always was.
 * The gaps draw nothing, so the picture shows through them.
 */
export function drawProgressBar(
  context: CanvasRenderingContext2D,
  bar: ProgressBar | undefined,
  markerTimes: readonly number[],
  time: number,
  total: number,
  width: number,
  height: number,
): void {
  if (bar === undefined) return
  const geometry = progressBarGeometry(bar, markerTimes, time, total, width, height)
  if (geometry === null) return
  const { top, height: barHeight, filled, spans } = geometry
  context.save()
  context.globalCompositeOperation = 'source-over'
  context.globalAlpha = 1
  context.fillStyle = bar.color
  for (const span of spans) {
    const end = Math.min(span.to, filled)
    if (end > span.from) context.fillRect(span.from, top, end - span.from, barHeight)
  }
  if (bar.trackOpacity > 0) {
    context.globalAlpha = bar.trackOpacity
    context.fillStyle = bar.trackColor
    for (const span of spans) {
      const start = Math.max(span.from, filled)
      if (span.to > start) context.fillRect(start, top, span.to - start, barHeight)
    }
  }
  context.restore()
}
