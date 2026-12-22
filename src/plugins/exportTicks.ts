import { resolveExportRange } from '../lib/exportVideo'
import type { ExportRange } from '../lib/exportVideo'
import { totalDuration } from '../lib/timeline'
import type { TimelineState } from '../lib/timeline'

/**
 * The timing rules the frame-based exports share: Animated GIF (`gif/`),
 * and Animated WebP, Animated PNG and the PNG image sequence
 * (`moreFormats/`). The pipeline runs on the wall clock and composes a frame
 * whenever the page gets round to it, so each format keeps frames on a fixed
 * grid of ticks and takes its times from the grid, not from the frames.
 *
 * The grid starts at the exported window's start, not at the sequence's
 * 0:00. A marked range begins wherever the playhead stood: on a grid from
 * 0:00, its first frame went on the tick before it and its last one held to
 * the tick after its end, which made it up to a tick too long (#1360).
 */

/**
 * The exported window, by the pipeline's own rule, so an animation lasts
 * exactly as long (#1357) and a PNG sequence has a file for every tick
 * before its end (#904's review). A range that collapses throws, with the
 * message the pipeline would give; `encode` is async, so that rejects.
 */
export function exportWindow(timeline: TimelineState, range: ExportRange | undefined): ExportRange {
  const total = totalDuration(timeline)
  return resolveExportRange(total, range) ?? { start: 0, end: total }
}

/**
 * The grid tick a frame `seconds` after the grid's start falls on, at
 * `frameRate`. The epsilon keeps a time that lands exactly on a tick, such
 * as 0.7 s at 20 fps (0.7 × 20 = 13.999…), on that tick.
 */
export function tickAt(seconds: number, frameRate: number): number {
  return Math.floor(seconds * frameRate + 1e-6)
}

/**
 * The last tick of a window's grid, counted from 0 at its start, that starts
 * before its end. The window `[start, end)` is half-open, so a tick exactly
 * at `end` is not in it. The epsilon is `tickAt`'s, so 0.7 s at 20 fps ends
 * on tick 13.
 */
export function lastTickIn(window: ExportRange, frameRate: number): number {
  return Math.ceil((window.end - window.start) * frameRate - 1e-6) - 1
}

/**
 * The tick to keep a frame at `sequenceTime` on, given the last one kept,
 * or null when it is not kept: its tick has a frame already, or lies at or
 * after the window's end. Ticks count from the window's start, or from the
 * sequence's when none is given. The pipeline runs on the wall clock and its
 * last frame is the first composed at or after that end, late by however long
 * the page was busy: kept, it would make the animation outlast the video
 * (#1357, 2200 ms for a 2 s export). The first frame can be late too, so
 * it goes on the window's first tick, 0, and is always kept.
 */
export function tickToKeep(
  sequenceTime: number,
  lastKept: number | undefined,
  frameRate: number,
  window: ExportRange | undefined,
): number | null {
  const tick = tickAt(sequenceTime - (window?.start ?? 0), frameRate)
  if (lastKept === undefined) return window === undefined ? tick : 0
  if (tick <= lastKept) return null
  return window !== undefined && tick > lastTickIn(window, frameRate) ? null : tick
}

/**
 * Each kept frame's duration in milliseconds, from the grid ticks the
 * frames were kept on (strictly increasing). A frame lasts until the next
 * kept frame's tick, so a tick the real-time pipeline skipped holds the
 * frame before it rather than shortening the animation, which plays for as
 * long as the exported stretch did. The last frame lasts until the
 * `window`'s end, or one tick when none is given.
 * Times are rounded on the grid's running clock, not per frame, so a rate
 * that does not divide 1000 ms still keeps exact time overall.
 */
export function tickDurations(ticks: readonly number[], frameRate: number, window?: ExportRange): number[] {
  const at = (tick: number) => Math.round((tick * 1000) / frameRate)
  return ticks.map((tick, index) => {
    const last = window === undefined ? tick : lastTickIn(window, frameRate)
    const next = index + 1 < ticks.length ? ticks[index + 1] : last + 1
    return at(next) - at(tick)
  })
}
