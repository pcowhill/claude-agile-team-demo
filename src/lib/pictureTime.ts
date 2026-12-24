import { readUrlPictureTimes } from './filePictureTimes'

/**
 * Which moment of its source the picture of a <video> is from (#1460).
 *
 * The picture an element shows is not the one its `currentTime` names. While
 * it plays, the picture can be ahead, since the clock stands still between
 * its steps and through a busy page, and it can be behind, since a decoder
 * catches up after a seek or a start. Measured on a page kept busy for 40 to
 * 100 ms at a time, at 0.5× to 2×: up to 0.19 s ahead and 0.2 s behind in
 * Chromium, up to 0.24 s ahead in Firefox. While it stands still the picture
 * is behind too (#1488): it began before the moment the clock is at, and
 * Chromium can hold the picture before that one for a whole Pause. A
 * redaction read by the clock alone then leaves a frame that it should cover.
 */

/** A stretch of source seconds that a picture is from or stands for, both ends included. */
export interface PictureSpan {
  from: number
  to: number
}

/**
 * How far (seconds) a picture can be from the clock where the browser does
 * not say. In Firefox it was up to 26 ms past the clock and the wall time
 * since it moved, and up to 34 ms behind `currentTime`, which is the frame
 * it is on, at 0.5×, 1× and 2× alike (CI run 51554328267). So it does not
 * grow with the rate, and this leaves some room.
 */
const PICTURE_LEAD = 0.05

/**
 * How long (seconds) a picture stands for after its own time, which is its
 * first moment: just under a frame at 30 a second. Someone who finds a thing
 * at 2.02 s, on the frame of 2.000, and hides it from there means that frame.
 */
const PICTURE_STANDS = 0.03

/**
 * How far (seconds, at 1×) from the clock a picture is still believed to be
 * the one on show. Past that, what the browser says is about another moment.
 */
const PICTURE_BELIEVED = 0.5
const believed = (element: HTMLVideoElement) => PICTURE_BELIEVED * Math.max(1, element.playbackRate || 1)

/**
 * Whether this browser has once said which picture an element shows.
 * Firefox's number for a picture is its time in whole seconds, not in
 * microseconds (measured in #1496: 2 for the one from 2.9 s). So it comes to
 * `BROWSER_SAYS` seconds only for a picture 28 hours into a video.
 */
let browserSays = false
const BROWSER_SAYS = 0.1

/** When the pictures of each source begin, by its URL; null while that is read, and where it cannot be. */
const pictureTimes = new Map<string, number[][] | null>()
const beingRead = new Map<string, Promise<void>>()

/**
 * Reads when the pictures of these sources begin (`filePictureTimes.ts`), for
 * a browser that does not say which one it shows (#1496). An export and a
 * saved frame wait for it. Never rejects.
 */
export async function loadPictureTimes(urls: Iterable<string>): Promise<void> {
  if (browserSays) return
  await Promise.all([...urls].map((url) => {
    let reading = beingRead.get(url)
    if (reading === undefined) {
      reading = readUrlPictureTimes(url).then((times) => void pictureTimes.set(url, times))
      beingRead.set(url, reading)
    }
    return reading
  }))
}

/**
 * The earliest moment that the picture on show can be from, when the clock is
 * at `time` and the browser does not say. `PICTURE_LEAD` before it another
 * picture can have been due, and that one began when the file says (#1496):
 * a tenth of a second earlier, at ten pictures a second. Where the file has
 * not been read, any picture that would be believed.
 */
function earliestPicture(element: HTMLVideoElement, time: number): number {
  const due = time - PICTURE_LEAD
  const src = element.currentSrc
  if (browserSays || !src) return due
  if (!beingRead.has(src)) void loadPictureTimes([src])
  const furthest = time - believed(element)
  const readings = pictureTimes.get(src) ?? null
  if (readings === null) return furthest
  return Math.max(furthest, Math.min(due, ...readings.map((times) => lastAt(times, due))))
}

/** The last of `times`, which ascend, at or before `time`; `time` itself if there is none. */
function lastAt(times: readonly number[], time: number): number {
  let low = 0
  let high = times.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (times[middle] <= time) low = middle + 1
    else high = middle
  }
  return low === 0 ? time : times[low - 1]
}

/**
 * The source time of the picture the element shows now, or null where the
 * browser does not say (#1457). Chromium says exactly, for the same picture
 * `drawImage` paints. Firefox gives next to 0 for every picture
 * (`browserSays`). So 0 is no answer, and nor is a time far from the clock's.
 * And until the browser is known to say, nor is one given during a seek: to
 * the video's start, next to 0 is near the clock, and the picture is not.
 */
export function shownTime(element: HTMLVideoElement): number | null {
  if (typeof VideoFrame === 'undefined') return null
  try {
    const frame = new VideoFrame(element)
    const time = (frame.timestamp ?? 0) / 1_000_000
    frame.close()
    if (time <= 0 || Math.abs(time - element.currentTime) > believed(element)) return null
    if (time >= BROWSER_SAYS) browserSays = true
    return browserSays || !element.seeking ? time : null
  } catch {
    return null
  }
}

/**
 * Reads the latest source time an element's picture can have, for a browser
 * that does not say which picture it shows (#1457). A playing element's
 * `currentTime` stands still between its steps, and through a busy page,
 * while its picture moves on, so the wall time since then is added, and
 * `PICTURE_LEAD`. It counts from the last read *before* the clock moved: a
 * busy page can find the new value already old. A paused element shows what
 * its clock says, once a seek has landed.
 */
export function createPictureClock(): (element: HTMLVideoElement) => number {
  const seen = new WeakMap<HTMLVideoElement, { time: number; read: number; since: number }>()
  return (element) => {
    const time = element.currentTime
    const now = performance.now()
    const last = seen.get(element)
    const since = last === undefined || element.paused ? now : last.time === time ? last.since : last.read
    seen.set(element, { time, read: now, since })
    if (element.seeking) return Infinity
    if (element.paused) return time
    return time + ((now - since) / 1000) * (element.playbackRate || 1) + PICTURE_LEAD
  }
}

/** Reads `PictureSpan`s off elements; see `createPictureSpans`. */
export type PictureSpanReader = (element: HTMLVideoElement, clock: number, draw?: () => void) => PictureSpan[]

/**
 * A reader of the source times that the picture an element shows can be from,
 * for a caller to keep between frames. `clock` is what `createPictureClock`
 * read this frame. `draw`, where given, draws the picture, and the answer is
 * then about what it drew: the picture can change at any moment, so Chromium
 * is asked both before and after.
 *
 * Elsewhere it is the time around the clock, from where the picture due then
 * begins in the file (#1496). While a seek is under way the
 * element still shows the picture from before it, so that one's is kept, or
 * already the one it is going to, which can be from before the moment sought
 * (#1500).
 *
 * An element that stands still goes by the same rule (#1488), so that a
 * redaction covers the same pictures in a Pause, in the paused Preview and in
 * a saved frame as it does while the video plays.
 */
export function createPictureSpans(): PictureSpanReader {
  const seen = new WeakMap<HTMLVideoElement, { src: string; at: number; spans: PictureSpan[]; played?: number }>()
  return (element, clock, draw) => {
    const now = performance.now()
    const time = element.currentTime
    const known = seen.get(element)
    const last = known !== undefined && known.src === element.currentSrc ? known : undefined
    const before = shownTime(element)
    draw?.()
    const after = shownTime(element)
    const says = before !== null && after !== null
    if (last !== undefined && element.seeking && !says) {
      // It went on playing from the last read until, at the latest, now.
      last.played ??= ((now - last.at) / 1000) * (element.playbackRate || 1)
      const { played } = last
      return [...last.spans.map(({ from, to }) => ({ from, to: to + played })), { from: earliestPicture(element, time), to: time + PICTURE_LEAD }]
    }
    const latest = element.seeking ? time + PICTURE_LEAD : element.paused ? time + PICTURE_STANDS : clock
    const spans = says
      ? before <= after
        ? [{ from: before, to: after + PICTURE_STANDS }]
        : [before, after].map((shown) => ({ from: shown, to: shown + PICTURE_STANDS }))
      : [{ from: earliestPicture(element, time), to: latest }]
    seen.set(element, { src: element.currentSrc, at: now, spans })
    return spans
  }
}
