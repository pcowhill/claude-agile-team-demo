import { playsSound } from './mediaGain'
import { loadPictureTimes, nextPictureAfter, PICTURE_LEAD } from './pictureTime'
import { createSteadyClock } from './steadyClock'

/** What is changed of a media element, and read of it. */
export interface RateTarget {
  playbackRate?: number
  currentTime: number
  readonly currentSrc?: string
  readonly paused?: boolean
  readonly seeking?: boolean
}

/**
 * For how long (ms) a rate of 0 has Firefox plan anew. At 0 ms, one task of
 * the page, it did not in 3 of 180 times, and at 5 to 40 ms it always did, in
 * 180 each (CI run 53073443211). In an export, with more for it to do, 10 ms
 * was too short in 1 of 60 (CI run 53074379656).
 */
const STANDS_MS = 20

/**
 * How much later (seconds) than it should a picture has to come on for that to
 * be worth it. One that came 0.038 or 0.044 s late showed what a redaction
 * that ended before it hides in 16 of 75 exports, and one that came 0.026 s
 * late in none of 50 (CI run 53081721561). A clip of 30 pictures a second that
 * goes up from 1x never gets there, not even at 16x.
 */
const WORTH_STANDING = 0.032
/** The same for a seek: most take less (`e2e/holdSeeks.ts`, #1607). */
const WORTH_A_SEEK = 0.25

/**
 * Where an element is between the steps of Firefox's clock: `currentTime` can
 * be 0.04 s old, and the picture after that be on already.
 */
const clock = createSteadyClock()

/**
 * Sets the rate of an element that may be playing. To be called on every
 * frame that it plays, also where the rate stays: that tells where the element
 * is, and `playbackRate` can be 0 for a moment after this.
 *
 * Firefox has planned when the next picture comes on, and does not plan anew
 * when the rate goes up. So the picture on show stays for as long as it would
 * have at the rate before (#1511). Measured with a picture a second, going
 * from 1x to 8x (CI runs 53071178674 and 53071732152): the next one came on
 * after 0.8 s, not 0.1. Two things have it plan anew, and the next picture
 * then comes on time:
 *
 * - **With sound**: a rate of 0 for a moment. A seek would too, but halted an
 *   element that is heard for up to 1.9 s.
 * - **Without**: only a seek, to where the element is. Until its next picture
 *   is on, such an element's clock stands as well, so an export came out
 *   longer by as much.
 *
 * Each halts the element, so it is done only where the picture would come
 * late enough, which the file says.
 * It is not done where the rate goes down, and the next picture can then flash
 * up too early (#1605).
 */
export function changeRate(element: RateTarget, rate: number): void {
  const at = clock(element)
  const before = element.playbackRate ?? 1
  if (before === rate) return
  const isPlanned = 'mozCaptureStream' in element && !element.paused && !element.seeking
  // `planAnew` has it at 0, and sets it itself.
  if (isPlanned && before === 0) return
  element.playbackRate = rate
  if (isPlanned && rate > before) void planAnew(element, before, rate, at)
}

/**
 * This goes on once the caller is through with its frame, so what else it sets
 * by the element's rate there, as the sound of its twin, goes by the new one.
 */
async function planAnew(element: RateTarget, before: number, rate: number, at: number): Promise<void> {
  const src = element.currentSrc ?? ''
  const since = performance.now()
  await loadPictureTimes([src])
  const gone = (performance.now() - since) / 1000
  /** The picture after `from`, and how much too late it would come if it is the one that Firefox waits for. */
  const nextAfter = (from: number) => {
    const next = nextPictureAfter(src, from)
    return next === null ? null : { from, next, late: (next - from) / before - Math.max((next - from) / rate, gone) }
  }
  const due = nextAfter(at)
  // The picture can be ahead of the clock, so that one can be on already, and
  // Firefox waits for the one after it.
  const then = due !== null && due.next - at <= PICTURE_LEAD ? nextAfter(due.next) : null
  const isSame = element.currentSrc === src && element.playbackRate === rate && !element.paused && !element.seeking
  if (due === null || !isSame) return
  const { from, next, late } = then !== null && then.late > due.late ? then : due
  if (playsSound(element as unknown as HTMLMediaElement)) {
    if (late <= WORTH_STANDING) return
    element.playbackRate = 0
    setTimeout(() => {
      if (element.playbackRate === 0) element.playbackRate = rate
    }, STANDS_MS)
  } else if (late > WORTH_A_SEEK) {
    element.currentTime = Math.max(element.currentTime, Math.min(next, from + gone * rate))
  }
}
