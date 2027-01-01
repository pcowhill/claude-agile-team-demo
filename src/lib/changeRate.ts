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
 * How much later (seconds) than it should a picture has to come on for a seek
 * to be worth it: most seeks take less (`e2e/holdSeeks.ts`).
 */
const WORTH_A_SEEK = 0.25

/**
 * Sets the rate of an element that may be playing, which is at `at` in its
 * source as far as the caller knows.
 *
 * Firefox has planned when the next picture comes on, and does not plan anew
 * when the rate goes up. So the picture on show stays for as long as it would
 * have at the rate before (#1511). Measured with a picture a second, going
 * from 1x to 8x (CI runs 53071178674 and 53071732152): the next one came on
 * after 0.8 s, not 0.1. Two things have Firefox plan anew, each in one kind of
 * file only, and both with the next picture on time:
 *
 * - **With sound**: a rate of 0 for one task of the page. It costs nothing. A
 *   seek would too, but halted the element for up to 1.9 s where it is heard.
 * - **Without**: a seek to where the element is. That takes as long as a seek
 *   does, so it is made only where the picture would come much too late. When
 *   it comes, the file says.
 *
 * Until its next picture is on, a silent element's clock stands as well, so
 * an export came out longer by as much.
 */
export function changeRate(element: RateTarget, rate: number, at = element.currentTime): void {
  const before = element.playbackRate ?? 1
  if (before === rate) return
  element.playbackRate = rate
  const isPlanned = 'mozCaptureStream' in element && !element.paused && !element.seeking
  // At 0 it is between the two steps of `planAnew`, and this is the second one.
  if (!isPlanned || rate < before || before === 0) return
  // Not at once: what else the caller sets by this element's rate in this
  // frame, as the sound of its twin, goes by the new one.
  if (playsSound(element as unknown as HTMLMediaElement)) queueMicrotask(() => planAnew(element, rate))
  else void seekIfLate(element, before, rate, at)
}

function planAnew(element: RateTarget, rate: number): void {
  if (element.playbackRate !== rate || element.paused) return
  element.playbackRate = 0
  setTimeout(() => {
    if (element.playbackRate === 0) element.playbackRate = rate
  }, 0)
}

async function seekIfLate(element: RateTarget, before: number, rate: number, at: number): Promise<void> {
  const src = element.currentSrc ?? ''
  const since = performance.now()
  // A file with few pictures is small, and read in a few milliseconds.
  await loadPictureTimes([src])
  const next = nextPictureAfter(src, at)
  const isSame = element.currentSrc === src && element.playbackRate === rate && !element.paused && !element.seeking
  if (next === null || !isSame) return
  const gone = (performance.now() - since) / 1000
  const late = (next - at) / before - Math.max((next - at) / rate, gone)
  if (late > WORTH_A_SEEK) element.currentTime = Math.max(element.currentTime, Math.min(next, at + gone * rate))
}
