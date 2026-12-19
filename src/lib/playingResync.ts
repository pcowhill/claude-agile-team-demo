/**
 * Keeping a playing media element on the sequence's position without a loop
 * of re-seeks (#1247).
 *
 * The Preview plays each audio track on its own element and, every frame,
 * re-seeks one whose clock has strayed more than a tolerance from the
 * position the sequence publishes (#103). That assumes an element's clock
 * runs again soon after a seek. In Firefox in CI it measurably does not: the
 * clock stays frozen for longer than the tolerance (250 ms of wall time)
 * after a seek, with the element neither `seeking` nor short of data. By the
 * time it could resume it has fallen a tolerance behind and is seeked again,
 * so the track moves only by the corrections, every ~¼ s, and is heard as a
 * stutter (#1121's measurements).
 *
 * Two rules end that loop, and both are no-ops for an element whose clock
 * resumes at once, which is what Chromium measures:
 *
 * - **No stacked seeks.** After a seek, the element is not seeked again until
 *   its clock has moved off the position the seek left it on, while the
 *   sequence has meanwhile only played on. A seek of the sequence itself (a
 *   jump of the published position) re-cues at once, as before, and an
 *   element that never resumes is seeked again after `RESUME_WAIT_MAX`.
 * - **Aim ahead by the measured delay.** When the clock does move off, the
 *   wall time it stayed frozen is remembered, capped at `RESUME_WAIT_MAX`.
 *   The element's next drift seek aims that much ahead (times the rate), so
 *   it resumes where the sequence has got to instead of a delay behind it.
 */

/** Anything with a media clock: a media element, or a test's stand-in. */
export interface MediaClock {
  currentTime: number
}

/** What the correction remembers about one element between frames. */
export interface ResyncMemory {
  /** The element's last seek, while its clock has not yet moved off it. */
  pending: {
    /** Wall time of the seek, in seconds. */
    at: number
    /** The element's clock straight after the seek. */
    from: number
    /** The sequence's source position at the seek, and its rate. */
    source: number
    rate: number
  } | null
  /** Wall seconds the clock stayed frozen after the last seek it resumed from. */
  delay: number
}

/**
 * Longest the correction waits for a frozen clock, in wall seconds, and so
 * the largest delay it aims ahead by. Long enough for the freezes measured in
 * Firefox CI (#1247), whose length was hidden by the re-seeks but which the
 * bare control element shows are not usually indefinite; short enough that a
 * stuck element is still corrected about once a second.
 */
export const RESUME_WAIT_MAX = 1

/**
 * How far, in seconds of source, the clock must move off the seek's position
 * to count as running. Smaller than one frame of advance at the slowest
 * review rate (0.5× at 60 Hz is 8 ms), and far above a float's noise.
 */
const MOVED_EPSILON = 0.001

export function newResyncMemory(): ResyncMemory {
  return { pending: null, delay: 0 }
}

/**
 * Seeks `element` to `target` and starts waiting for its clock to resume.
 * `source` is the sequence's source position the seek answers, which is
 * `target` itself unless the seek aimed ahead.
 */
export function seekWatched(
  element: MediaClock,
  memory: ResyncMemory,
  target: number,
  source: number,
  rate: number,
  now: number,
): void {
  element.currentTime = target
  memory.pending = { at: now, from: element.currentTime, source, rate }
}

/**
 * The per-frame drift check for an element that is playing: seeks it when
 * its clock is more than `tolerance` seconds of source from `sourceTime`, but
 * not while it is still frozen on its previous seek (above). `now` is wall
 * time in seconds and `rate` the element's playback rate. Returns whether it
 * seeked.
 */
export function resyncPlaying(
  element: MediaClock,
  memory: ResyncMemory,
  sourceTime: number,
  rate: number,
  now: number,
  tolerance: number,
): boolean {
  const pending = memory.pending
  if (pending) {
    const elapsed = Math.max(0, now - pending.at)
    const moved = element.currentTime - pending.from
    if (moved > MOVED_EPSILON) {
      // Running again: the time it stayed frozen is what has elapsed less
      // what it has played since it resumed.
      memory.delay = Math.min(RESUME_WAIT_MAX, Math.max(0, elapsed - moved / pending.rate))
      memory.pending = null
    } else if (moved < -MOVED_EPSILON) {
      // Moved back, which playing never does: something else seeked it.
      // Nothing to learn; correct it as any stray.
      memory.pending = null
    } else {
      // Still frozen. Wait, unless the sequence did something other than
      // play on from the seek (it was seeked, or its rate changed), or the
      // wait has run out.
      const playedOn =
        rate === pending.rate &&
        Math.abs(sourceTime - (pending.source + elapsed * pending.rate)) <= tolerance
      if (playedOn && elapsed < RESUME_WAIT_MAX) return false
      memory.pending = null
    }
  }
  if (Math.abs(element.currentTime - sourceTime) <= tolerance) return false
  seekWatched(element, memory, sourceTime + memory.delay * rate, sourceTime, rate, now)
  return true
}
