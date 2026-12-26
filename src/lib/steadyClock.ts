/**
 * Where a playing media element stands, between the steps of its clock
 * (#1533).
 *
 * Firefox moves an element's `currentTime` on only every 40 ms at 1x, while it
 * plays steadily: measured in CI run 51874308775, at the start of 960 clips.
 * An export that went by it alone passed each clip's end and each Pause by up
 * to such a step, and took a clip that had started for one that stood still.
 * So the export came out longer at each of them, by a frame and more, and the
 * music, which plays on, got ahead of the picture until it was sought back
 * and heard twice.
 *
 * Chromium's `currentTime` moves at each frame, and is taken as it is.
 */

/** What is read of a media element. */
export interface ClockTarget {
  readonly currentTime: number
  readonly paused?: boolean
  readonly seeking?: boolean
  readonly ended?: boolean
  readonly playbackRate?: number
}

/**
 * How far (seconds of the clip) Firefox moves `currentTime` on at a time. It
 * is as much at 0.25x, where that is every 160 ms, as at 2x, where it is every
 * 20 ms: measured in CI run 51885532126. An element that is held up is taken
 * to have played on for that far at most.
 */
const STEP = 0.04

/** Whether this browser's clock goes in steps. `mozCaptureStream` is Firefox's marker, as in `mediaGain.ts`. */
const goesInSteps = () => typeof HTMLMediaElement !== 'undefined' && 'mozCaptureStream' in HTMLMediaElement.prototype

/** A clock for a caller to keep, and to read on every frame. */
export type SteadyClock = (element: ClockTarget, now?: number) => number

/**
 * The clock never goes back while the element plays on, also where its rate
 * changes, and runs ahead of `currentTime` by one step at most. For an element
 * that is paused, seeking or at its end it says `currentTime`.
 */
export function createSteadyClock(inSteps = goesInSteps()): SteadyClock {
  if ((globalThis as unknown as { __way?: string }).__way === 'main') return (element) => element.currentTime
  /**
   * What was last read of an element, `time` at `read`, and `said` of it. It
   * has played at `rate` since it stood at `from`, which was at `since`, as
   * far as is known.
   */
  const seen = new WeakMap<
    ClockTarget,
    { time: number; read: number; said: number; rate: number; from: number; since: number }
  >()
  return (element, now = performance.now()) => {
    const time = element.currentTime
    if (!inSteps || element.paused === true || element.seeking === true || element.ended === true) {
      seen.delete(element)
      return time
    }
    const rate = element.playbackRate || 1
    const known = seen.get(element)
    // Back is a seek that is over already.
    const last = known !== undefined && time >= known.time ? known : undefined
    let from = time
    let since = now
    if (last !== undefined) {
      // The export changes the rate as it reads the clock. What is ahead of
      // `currentTime` by then was played at the rate before, and stays.
      const changed = rate !== last.rate
      from = changed ? last.said : last.from
      since = changed ? last.read : last.since
      if (time !== last.time) {
        // It stepped at some moment since the last read: where the steps
        // before put it, if that is within.
        since = Math.min(now, Math.max(last.read, since + ((time - from) / rate) * 1000))
        from = time
      }
    }
    const stands = Math.min(from + ((now - since) / 1000) * rate, time + STEP)
    // A step can be a few milliseconds shorter than the others.
    const said = Math.max(stands, last?.said ?? stands)
    seen.set(element, { time, read: now, said, rate, from, since })
    return said
  }
}
