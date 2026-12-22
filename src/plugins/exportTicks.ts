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
 * The grid tick a frame at `sequenceTime` falls on, at `frameRate`. The
 * epsilon keeps a time that lands exactly on a tick, such as 0.7 s at
 * 20 fps (0.7 × 20 = 13.999…), on that tick.
 */
export function tickAt(sequenceTime: number, frameRate: number): number {
  return Math.floor(sequenceTime * frameRate + 1e-6)
}

/**
 * The last tick of `frameRate`'s grid that starts before `end`: the window
 * `[start, end)` is half-open, so a tick exactly at `end` is not in it. The
 * epsilon is `tickAt`'s, so 0.7 s at 20 fps ends on tick 13.
 */
export function lastTickBefore(end: number, frameRate: number): number {
  return Math.ceil(end * frameRate - 1e-6) - 1
}

/**
 * The tick to keep a frame at `sequenceTime` on, given the last one kept,
 * or null when it is not kept: its tick has a frame already, or lies at or
 * after the window's end. The pipeline runs on the wall clock and its last
 * frame is the first composed at or after that end, late by however long
 * the page was busy: kept, it would make the animation outlast the video
 * (#1357, 2200 ms for a 2 s export). The first frame can be late too, so
 * it goes on the window's first tick and is always kept.
 */
export function tickToKeep(
  sequenceTime: number,
  lastKept: number | undefined,
  frameRate: number,
  window: ExportRange | undefined,
): number | null {
  const tick = tickAt(sequenceTime, frameRate)
  if (lastKept === undefined) return window === undefined ? tick : tickAt(window.start, frameRate)
  if (tick <= lastKept) return null
  return window !== undefined && tick > lastTickBefore(window.end, frameRate) ? null : tick
}

/**
 * Each kept frame's duration in milliseconds, from the grid ticks the
 * frames were kept on (strictly increasing). A frame lasts until the next
 * kept frame's tick, so a tick the real-time pipeline skipped holds the
 * frame before it rather than shortening the animation, which plays for as
 * long as the exported stretch did. The last frame lasts until the
 * window's `end`, or one tick when none is given.
 * Times are rounded on the grid's running clock, not per frame, so a rate
 * that does not divide 1000 ms still keeps exact time overall.
 */
export function tickDurations(ticks: readonly number[], frameRate: number, end?: number): number[] {
  const at = (tick: number) => Math.round((tick * 1000) / frameRate)
  return ticks.map((tick, index) => {
    const last = end === undefined ? tick : lastTickBefore(end, frameRate)
    const next = index + 1 < ticks.length ? ticks[index + 1] : last + 1
    return at(next) - at(tick)
  })
}
