/**
 * Which moment of its source the picture of a <video> is from (#1460).
 *
 * The picture an element shows is not the one its `currentTime` names. While
 * it plays, the picture can be ahead, since the clock stands still between
 * its steps and through a busy page, and it can be behind, since a decoder
 * catches up after a seek or a start. Measured on a page kept busy for 40 to
 * 100 ms at a time, at 0.5× to 2×: up to 0.19 s ahead and 0.2 s behind in
 * Chromium, up to 0.24 s ahead in Firefox. A redaction read by the clock
 * alone then leaves a frame that it should cover.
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
 * The source time of the picture the element shows now, or null where the
 * browser does not say (#1457). Chromium says exactly, for the same picture
 * `drawImage` paints. Firefox gives 0 for every picture. So 0 is no answer,
 * and nor is a time far from the clock's.
 */
export function shownTime(element: HTMLVideoElement): number | null {
  if (typeof VideoFrame === 'undefined') return null
  try {
    const frame = new VideoFrame(element)
    const time = (frame.timestamp ?? 0) / 1_000_000
    frame.close()
    const believable = Math.abs(time - element.currentTime) <= 0.5 * Math.max(1, element.playbackRate)
    return time > 0 && believable ? time : null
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

/**
 * How long (seconds) after it stops or a seek lands an element may still show
 * an earlier picture: `seeked` fires before the new one is on (#276).
 */
const SETTLE_TIME = 0.25

/** Reads `PictureSpan`s off elements; see `createPictureSpans`. */
export type PictureSpanReader = (element: HTMLVideoElement, clock: number, draw?: () => void) => PictureSpan[]

/**
 * A reader of the source times that the picture an element shows can be from,
 * for a caller to keep between frames. `clock` is what `createPictureClock`
 * read this frame. `draw`, where given, draws the picture, and the answer is
 * then about what it drew: the picture can change at any moment, so Chromium
 * is asked both before and after.
 *
 * Elsewhere it is the time around the clock. While a seek is under way the
 * element still shows the picture from before it, so that one's is kept.
 *
 * An element that stands still is on the moment its clock says, in every
 * browser: that is where the playhead was put, and what the user sees there.
 */
export function createPictureSpans(): PictureSpanReader {
  const seen = new WeakMap<HTMLVideoElement, { src: string; moving: number; at: number; spans: PictureSpan[]; played?: number }>()
  return (element, clock, draw) => {
    const now = performance.now()
    const time = element.currentTime
    const known = seen.get(element)
    const last = known !== undefined && known.src === element.currentSrc ? known : undefined
    const still = element.paused && !element.seeking
    const moving = still && last !== undefined ? last.moving : now
    if (now - moving > SETTLE_TIME * 1000) {
      draw?.()
      return [{ from: time, to: time }]
    }
    const before = shownTime(element)
    draw?.()
    const after = shownTime(element)
    const says = before !== null && after !== null
    if (last !== undefined && element.seeking && !says) {
      // It went on playing from the last read until, at the latest, now.
      last.played ??= ((now - last.at) / 1000) * (element.playbackRate || 1)
      last.moving = now
      const { played } = last
      return [...last.spans.map(({ from, to }) => ({ from, to: to + played })), { from: time, to: time + PICTURE_LEAD }]
    }
    const spans = says
      ? before <= after
        ? [{ from: before, to: after + PICTURE_STANDS }]
        : [before, after].map((shown) => ({ from: shown, to: shown + PICTURE_STANDS }))
      : [still ? { from: time, to: time } : { from: time - PICTURE_LEAD, to: element.seeking ? time + PICTURE_LEAD : clock }]
    seen.set(element, { src: element.currentSrc, moving, at: now, spans })
    return spans
  }
}
