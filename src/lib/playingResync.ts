/**
 * Keeping a playing media element on the sequence's position without a loop
 * of re-seeks (#1247).
 *
 * The Preview plays each audio track on its own element and, every frame,
 * re-seeks one whose clock has strayed more than a tolerance from the
 * position the sequence publishes (#103). That assumes an element's clock
 * runs soon after it is started or seeked. In Firefox in CI it often does
 * not: an element's first start there can take from half a second to more
 * than a second before its clock moves, and re-seeking it in the meantime,
 * every time it falls a tolerance (¼ s) behind, kept it from ever starting.
 * The track then moved only by the corrections, heard as a stutter every
 * ~¼ s. A bare element seeked while it plays resumes in 20–124 ms there, so
 * it is the re-seeks of a clock that has not started yet that make the loop
 * (#1121's and #1247's measurements).
 *
 * Two rules end that loop. Both leave an element whose clock runs at once
 * exactly as before:
 *
 * - **No stacked seeks.** After a seek or a start, the element is not seeked
 *   again until its clock has moved, while the sequence just plays on. A
 *   jump of the sequence itself (the user seeks, or the rate changes)
 *   re-cues at once, as before, and an element that has still not moved
 *   after `RESUME_WAIT_MAX` is seeked again.
 * - **Aim ahead by the measured delay.** When a drift seek's clock does move,
 *   the wall time it stayed frozen is remembered, capped at `DELAY_MAX`, and
 *   the element's next drift seek aims that much ahead (times the rate), so
 *   a machine whose seeks resume slowly lands where the sequence has got to
 *   rather than a delay behind it. A start is not a drift seek: its delay is
 *   a one-off, and aiming later seeks by it would overshoot.
 */

/** Anything with a media clock: a media element, or a test's stand-in. */
export interface MediaClock {
  currentTime: number
}

/** What the correction remembers about one element between frames. */
export interface ResyncMemory {
  /** The element's last seek or start, while its clock has not yet moved. */
  pending: {
    /** Wall time of the seek, in seconds. */
    at: number
    /** The element's clock straight after the seek. */
    from: number
    /** The playback rate it was seeked at. */
    rate: number
    /** Whether its delay is one the next drift seek should aim ahead by. */
    learn: boolean
  } | null
  /** Wall seconds the clock stayed frozen after the last drift seek. */
  delay: number
  /** The sequence position and wall time of the previous call. */
  last: { source: number; at: number } | null
}

/**
 * Longest the correction waits for a clock that has not moved, in wall
 * seconds. Above the slowest starts measured in Firefox CI (a bare element's
 * first play took up to 1.02 s, #1247), so a slow start is not cut short;
 * short enough that a stuck element is still seeked again.
 */
export const RESUME_WAIT_MAX = 2

/**
 * Largest delay a drift seek aims ahead by, in wall seconds. A seek of a
 * playing element resumed within 124 ms in Firefox CI and within 45 ms in
 * Chromium (#1247), so this only bounds a freak measurement.
 */
export const DELAY_MAX = 0.5

/**
 * How far, in seconds of source, the clock must move off the seek's position
 * to count as running. Smaller than one frame of advance at the slowest
 * review rate (0.5× at 60 Hz is 8 ms), and far above a float's noise.
 */
const MOVED_EPSILON = 0.001

export function newResyncMemory(): ResyncMemory {
  return { pending: null, delay: 0, last: null }
}

/**
 * Seeks `element` to `target` and waits for its clock to move. `source` is
 * the sequence's source position the seek answers (`target` itself unless
 * the seek aims ahead); `learn` says whether the wait measures the delay
 * later drift seeks aim ahead by — true for a drift seek, false for a start.
 */
export function seekWatched(
  element: MediaClock,
  memory: ResyncMemory,
  target: number,
  source: number,
  rate: number,
  now: number,
  learn = false,
): void {
  element.currentTime = target
  memory.pending = { at: now, from: element.currentTime, rate, learn }
  memory.last = { source, at: now }
}

/**
 * The per-frame drift check for an element that is playing: seeks it when
 * its clock is more than `tolerance` seconds of source from `sourceTime`, but
 * not while it has not yet moved since its last seek or start (above). `now`
 * is wall time in seconds and `rate` the element's playback rate. Returns
 * whether it seeked.
 */
export function resyncPlaying(
  element: MediaClock,
  memory: ResyncMemory,
  sourceTime: number,
  rate: number,
  now: number,
  tolerance: number,
): boolean {
  const { pending, last } = memory
  memory.last = { source: sourceTime, at: now }
  if (pending) {
    const elapsed = Math.max(0, now - pending.at)
    const moved = element.currentTime - pending.from
    if (moved > MOVED_EPSILON) {
      // Running: the time it stayed frozen is what has elapsed less what it
      // has played since it moved.
      if (pending.learn) {
        memory.delay = Math.min(DELAY_MAX, Math.max(0, elapsed - moved / pending.rate))
      }
      memory.pending = null
    } else if (moved < -MOVED_EPSILON) {
      // Moved back, which playing never does: something else seeked it.
      // Nothing to learn; correct it as any stray.
      memory.pending = null
    } else {
      // Still frozen. Wait while the sequence only plays on since the
      // previous frame — forward, by no more than the frame's wall time at
      // the rate allows — and the wait has not run out.
      const step = last ? sourceTime - last.source : 0
      const span = last ? Math.max(0, now - last.at) : 0
      const playedOn = rate === pending.rate && step >= -MOVED_EPSILON && step <= span * rate + tolerance
      if (playedOn && elapsed < RESUME_WAIT_MAX) return false
      memory.pending = null
    }
  }
  if (Math.abs(element.currentTime - sourceTime) <= tolerance) return false
  seekWatched(element, memory, sourceTime + memory.delay * rate, sourceTime, rate, now, true)
  return true
}
