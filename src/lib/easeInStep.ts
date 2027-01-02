/**
 * Easing an audio track of the Preview into step with the picture (#1645).
 *
 * A browser takes a while to start a sound: in Firefox a track came up to
 * 0.2 s after a clip without sound, which starts at once, and in Chromium up
 * to 0.13 s. Under a clip with sound, which has to wait for the same, it was
 * up to 0.09 s early or late in Firefox, and most often within 0.05 s (CI runs
 * 53221622539, 53226232958 and 53226390903).
 * It stayed that far off until the next pause, since `keepInStep` seeks only
 * what is further off. Starting a track without the seek that it gets as it
 * plays changed nothing of that, and a seek to correct it would be a gap.
 *
 * So the track plays a little faster or slower until it is in step. The
 * browser keeps its pitch.
 */

/** What is read of a track's element. */
export interface EaseTarget {
  readonly currentTime: number
  readonly seeking?: boolean
}

/** By how much of its rate a track is faster or slower meanwhile. What is 0.15 s off takes 1.5 s. */
export const EASE = 0.1

/**
 * How far off (seconds of the sequence) a track may be before it is eased, and
 * how far once it is. Under a clip with sound Firefox leaves many at 0.04 s,
 * and easing those gained nothing: once its rate has been changed, a track is
 * heard some 0.03 s further on than its clock says there (CI run 53225283822).
 * So one that was late is not brought nearer than that.
 */
const STARTS_AT = 0.045
const STOPS_AT = 0.03

/**
 * For how long (ms) a track is watched before anything is done. Firefox moves
 * both clocks on in steps of 0.04 s (`steadyClock.ts`), so a single reading
 * can be as far off as that. Their mean over some steps is not.
 */
const WATCHED_MS = 250

interface Watched {
  rate: number
  readings: { at: number; off: number }[]
  /** 1 while the track is ahead and plays slower, -1 while it is behind and plays faster. */
  easing: -1 | 0 | 1
}

const watched = new WeakMap<EaseTarget, Watched>()

/**
 * The rate that a playing track is to be given on this frame, with the
 * sequence at `sourceTime` in its file and playing at `rate`. To be asked on
 * every frame.
 */
export function easedRate(element: EaseTarget, sourceTime: number, rate: number, now = performance.now()): number {
  let known = watched.get(element)
  const last = known?.readings.at(-1)
  // What was read before a pause or a seek says nothing about now.
  if (known === undefined || known.rate !== rate || element.seeking === true || last === undefined || now - last.at > WATCHED_MS) {
    known = { rate, readings: [], easing: 0 }
    watched.set(element, known)
  }
  if (element.seeking === true) return rate
  known.readings.push({ at: now, off: (element.currentTime - sourceTime) / rate })
  if (now - known.readings[0].at < WATCHED_MS) return rate * (1 - known.easing * EASE)
  while (now - known.readings[1].at >= WATCHED_MS) known.readings.shift()
  const off = known.readings.reduce((sum, reading) => sum + reading.off, 0) / known.readings.length
  if (known.easing * off < STOPS_AT) known.easing = Math.abs(off) > STARTS_AT ? (off > 0 ? 1 : -1) : 0
  return rate * (1 - known.easing * EASE)
}
