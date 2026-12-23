/**
 * Keeping a playing media element in step with the sequence, in the preview
 * (#1439) and in an export (#1445).
 *
 * An audio track, a video overlay and a transition's incoming clip each run
 * on their own clock while they play, and one that strays more than a
 * tolerance from where the sequence is gets seeked back. A seek takes time,
 * though, and the sequence does not wait for it. Where one takes longer than
 * the tolerance, two things used to go wrong. The element read as late again
 * before its seek was done, and a second seek threw the first away, and so
 * on: it never played again. Measured in Firefox on a loaded machine (#1439),
 * an overlay that fell behind once was still seeking 3.4 s later, its picture
 * frozen and its sound gone. And a seek that did finish landed as far behind
 * as it had taken.
 *
 * So a seek in flight is left to finish, and a correction aims ahead by as
 * long as the element's last seek took.
 */

/** What a correction needs of a media element. */
export interface StepTarget {
  currentTime: number
  readonly seeking?: boolean
}

/** The most a correction aims ahead, in seconds: a longer seek says more about that moment than about the next one. */
export const MAX_SEEK_LEAD = 2

interface Seek {
  /** When it was asked for, in ms, and where the sequence had the element then. */
  at: number
  sourceTime: number
  /** How long it took, in seconds, once it is done. */
  took?: number
}

const lastSeeks = new WeakMap<StepTarget, Seek>()

/** Seeks an element that starts to play, noting the seek for the corrections that may follow. */
export function cueInStep(element: StepTarget, sourceTime: number, now = performance.now()): void {
  element.currentTime = sourceTime
  lastSeeks.set(element, { at: now, sourceTime })
}

/**
 * Seeks a playing element back to `sourceTime` if it has strayed more than
 * `tolerance` source seconds from it, playing at `rate`. Asked on every
 * frame. A seek still in flight is left alone as long as the sequence is
 * where it was heading; if the sequence has jumped since, by a scrub or
 * Loop's wrap, that seek is of no use and a new one replaces it.
 *
 * `latest` is as far as a correction may aim, for a clip coming in through a
 * transition: when that ends the clip becomes the sequence's own clock, seek
 * in flight or not. Aimed past that point, a correction would skip what lies
 * between: an export measured lost a second of the clip (#1445).
 */
export function keepInStep(
  element: StepTarget,
  sourceTime: number,
  tolerance: number,
  rate: number,
  latest = Infinity,
  now = performance.now(),
): void {
  const last = lastSeeks.get(element)
  const since = last === undefined ? 0 : (now - last.at) / 1000
  if (element.seeking) {
    if (last !== undefined && Math.abs(sourceTime - (last.sourceTime + since * rate)) <= tolerance) return
  } else if (last !== undefined) {
    last.took ??= since
  }
  if (Math.abs(element.currentTime - sourceTime) <= tolerance) return
  const lead = Math.min(last?.took ?? 0, MAX_SEEK_LEAD) * rate
  element.currentTime = Math.max(sourceTime, Math.min(sourceTime + lead, latest))
  lastSeeks.set(element, { at: now, sourceTime })
}

/** Forgets an element's last seek when it stops playing, so that the time it stands still is not taken for a slow seek. */
export function leaveStep(element: StepTarget): void {
  lastSeeks.delete(element)
}
