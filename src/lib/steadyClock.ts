/**
 * Where a playing media element stands, between the steps of its clock
 * (#1533).
 *
 * Firefox moves an element's `currentTime` on only every 40 ms, while it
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

/** How long (seconds) Firefox leaves `currentTime` as it is, at 1×. An element that is held up is taken to have played on for that long at most. */
const STEP = 0.04

/** Whether this browser's clock goes in steps. `mozCaptureStream` is Firefox's marker, as in `mediaGain.ts`. */
const goesInSteps = () => typeof HTMLMediaElement !== 'undefined' && 'mozCaptureStream' in HTMLMediaElement.prototype

/** A clock for a caller to keep, and to read on every frame. */
export type SteadyClock = (element: ClockTarget, now?: number) => number

/**
 * The clock never goes back while the element plays on, and never says more
 * than one step past `currentTime`. For an element that is paused, seeking or
 * at its end it says `currentTime`.
 */
export function createSteadyClock(inSteps = goesInSteps()): SteadyClock {
  const way = (globalThis as unknown as { __way?: string }).__way
  if (way === 'main') return (element) => element.currentTime
  if (way === 'fix') return fixedClock(inSteps)

  /** `since` is when the clock came to `time`, as far as is known, and `said` what was last answered. */
  const seen = new WeakMap<ClockTarget, { time: number; since: number; read: number; said: number }>()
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
    // It stepped at some moment since the last read: where the steps before
    // put it, if that is within.
    const since = last === undefined ? now
      : time === last.time ? last.since
        : Math.min(now, Math.max(last.read, last.since + ((time - last.time) / rate) * 1000))
    const stands = time + Math.min((now - since) / 1000, STEP) * rate
    // A step can be a few milliseconds shorter than the others.
    const said = last !== undefined && last.said - time <= STEP * rate ? Math.max(stands, last.said) : stands
    seen.set(element, { time, since, read: now, said })
    return said
  }
}

function fixedClock(inSteps: boolean): SteadyClock {
  const seen = new WeakMap<ClockTarget, { time: number; base: number; since: number; rate: number; read: number; said: number }>()
  return (element, now = performance.now()) => {
    const time = element.currentTime
    if (!inSteps || element.paused === true || element.seeking === true || element.ended === true) {
      seen.delete(element)
      return time
    }
    const rate = element.playbackRate || 1
    const known = seen.get(element)
    const last = known !== undefined && time >= known.time ? known : undefined
    let base = time
    let since = now
    if (last !== undefined) {
      base = last.base
      since = last.since
      if (rate !== last.rate) {
        base = last.said
        since = last.read
      }
      if (time !== last.time) {
        since = Math.min(now, Math.max(last.read, since + ((time - base) / rate) * 1000))
        base = time
      }
    }
    const stands = Math.min(base + ((now - since) / 1000) * rate, time + STEP)
    const said = Math.max(stands, last?.said ?? stands)
    seen.set(element, { time, base, since, rate, read: now, said })
    return said
  }
}
