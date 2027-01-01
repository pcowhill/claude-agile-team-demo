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
 * How far (seconds of the file) ahead of the clock a picture may come on too
 * early. A redaction covers those within `PICTURE_LEAD` of it, and the clock
 * can be up to 26 ms older than the picture. A clip of 30 pictures a second
 * that goes down from 1x to 0.5x never gets there.
 */
const WORTH_STANDING_EARLY = 0.02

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
 * when the rate changes. Where that goes up, the picture on show stays for as
 * long as it would have at the rate before (#1511). Measured with a picture a
 * second, going from 1x to 8x (CI runs 53071178674 and 53071732152): the next
 * one came on after 0.8 s, not 0.1. Two things have it plan anew, and the next
 * picture then comes on time:
 *
 * - **With sound**: a rate of 0 for a moment. A seek would too, but halted an
 *   element that is heard for up to 1.9 s.
 * - **Without**: only a seek, to where the element is. Until its next picture
 *   is on, such an element's clock stands as well, so an export came out
 *   longer by as much.
 *
 * Where the rate goes down, the next picture flashes up when it would have come
 * at the rate before, goes, and comes again when it is due (#1605). Going from
 * 1x to 0.5x it did in 45 of 45 rounds with sound and in 17 of 45 without. With
 * a rate of 0 for a moment it did in none, without sound too, so that needs no
 * seek here. It has to be 0 after the new rate is set: 0 first, and then the
 * new rate, left 15 and 18 of 45 (CI run 53096951243).
 *
 * Each halts the element, so it is done only where the picture would come
 * late or early enough, which the file says.
 */
export function changeRate(element: RateTarget, rate: number): void {
  const at = clock(element)
  const before = element.playbackRate ?? 1
  if (before === rate) return
  const isPlanned = 'mozCaptureStream' in element && !element.paused && !element.seeking
  // `standFor` has it at 0, and sets it itself.
  if (isPlanned && before === 0) return
  element.playbackRate = rate
  if (isPlanned) void (rate > before ? planSooner : planLater)(element, before, rate, at)
}

/** Whether an element still plays what it did, at the rate that it was given. */
const isAsSet = (element: RateTarget, src: string, rate: number) =>
  (element.currentSrc ?? '') === src && element.playbackRate === rate && !element.paused && !element.seeking

/** A rate of 0 for a moment, and then `rate` again. */
function standFor(element: RateTarget, rate: number): void {
  element.playbackRate = 0
  setTimeout(() => {
    if (element.playbackRate === 0) element.playbackRate = rate
  }, STANDS_MS)
}

/**
 * The picture that Firefox waits for, and the one before it from `from` on, if
 * the element is at `at`. That picture can be ahead of the clock, so the next
 * one can be on already, and Firefox waits for the one after it: of the two
 * this gives the one that is further `off`.
 */
function awaited(src: string, at: number, off: (from: number, next: number) => number) {
  const nextAfter = (from: number) => {
    const next = nextPictureAfter(src, from)
    return next === null ? null : { from, next, off: off(from, next) }
  }
  const due = nextAfter(at)
  const then = due !== null && due.next - at <= PICTURE_LEAD ? nextAfter(due.next) : null
  return due !== null && then !== null && then.off > due.off ? then : due
}

/**
 * Where the rate went up. This goes on once the caller is through with its
 * frame, so what else it sets by the element's rate there, as the sound of its
 * twin, goes by the new one.
 */
async function planSooner(element: RateTarget, before: number, rate: number, at: number): Promise<void> {
  const src = element.currentSrc ?? ''
  const since = performance.now()
  await loadPictureTimes([src])
  const gone = (performance.now() - since) / 1000
  // How much too late (seconds) it would come.
  const due = awaited(src, at, (from, next) => (next - from) / before - Math.max((next - from) / rate, gone))
  if (due === null || !isAsSet(element, src, rate)) return
  if (playsSound(element as unknown as HTMLMediaElement)) {
    if (due.off > WORTH_STANDING) standFor(element, rate)
  } else if (due.off > WORTH_A_SEEK) {
    element.currentTime = Math.max(element.currentTime, Math.min(due.next, due.from + gone * rate))
  }
}

/**
 * Where it went down, and also once the caller is through. The picture can
 * flash up before the file is read, so this does not wait for that: where it
 * is not known when the next one is due, the element stands for a moment too.
 */
async function planLater(element: RateTarget, before: number, rate: number, at: number): Promise<void> {
  const src = element.currentSrc ?? ''
  void loadPictureTimes([src])
  await Promise.resolve()
  // How far ahead of the clock (seconds of the file) it would flash up.
  const due = awaited(src, at, (from, next) => (next - from) * (1 - rate / before))
  if ((due === null || due.off > WORTH_STANDING_EARLY) && isAsSet(element, src, rate)) standFor(element, rate)
}
