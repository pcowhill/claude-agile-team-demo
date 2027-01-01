import { playsSound } from './mediaGain'
import { loadPictureTimes, nextPictureAfter } from './pictureTime'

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

/** How much later (seconds) than it should a picture has to come on for that to be worth it. */
const WORTH_STANDING = 0.05
/** The same for a seek: most take less (`e2e/holdSeeks.ts`, #1607). */
const WORTH_A_SEEK = 0.25

/**
 * Sets the rate of an element that may be playing, which is at `at` in its
 * source as far as the caller knows. For a caller that sees to the rate on
 * every frame: `playbackRate` can be 0 for a moment after this.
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
 * late enough, which the file says. With 30 pictures a second it never does from
 * 1x on, but it can where the clip was slower before.
 * It is not done where the rate goes down, and the next picture can then flash
 * up too early (#1605).
 */
export function changeRate(element: RateTarget, rate: number, at = element.currentTime): void {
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
  const next = nextPictureAfter(src, at)
  const isSame = element.currentSrc === src && element.playbackRate === rate && !element.paused && !element.seeking
  if (next === null || !isSame) return
  const gone = (performance.now() - since) / 1000
  const late = (next - at) / before - Math.max((next - at) / rate, gone)
  if (playsSound(element as unknown as HTMLMediaElement)) {
    if (late <= WORTH_STANDING) return
    element.playbackRate = 0
    setTimeout(() => {
      if (element.playbackRate === 0) element.playbackRate = rate
    }, STANDS_MS)
  } else if (late > WORTH_A_SEEK) {
    element.currentTime = Math.max(element.currentTime, Math.min(next, at + gone * rate))
  }
}
