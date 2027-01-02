import { readUrlPictureTimes } from './filePictureTimes'
import type { PictureTimes } from './filePictureTimes'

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
 * grow with the rate up to there, and this leaves some room.
 */
export const PICTURE_LEAD = 0.05

/**
 * How far a picture can be past the clock at a rate. At 8× one was 0.109 s
 * past it in the same task (#1605, CI run 53101939719), 14 ms of the wall
 * clock. This is twice that.
 */
const leadAt = (rate: number) => Math.max(PICTURE_LEAD, 0.03 * rate)

/**
 * How long (seconds) a picture stands for after its own time, which is its
 * first moment: just under a frame at 30 a second. Someone who finds a thing
 * at 2.02 s, on the frame of 2.000, and hides it from there means that frame.
 */
const PICTURE_STANDS = 0.03

/**
 * How far (seconds, at 1×) from the clock the picture on show usually is, at
 * most. Within it, the browser's time for a picture is the whole answer. Past
 * it, the picture stands long, as a screen recording's can while nothing
 * moves (#1506), or it is still the one from before a seek. So the time
 * around the clock then counts too.
 */
const PICTURE_NEAR = 0.5
const reach = (element: HTMLVideoElement) => PICTURE_NEAR * Math.max(1, element.playbackRate || 1)

/**
 * Whether this browser has once said which picture an element shows. Until
 * then nothing it says is an answer, however near to the clock (#1508).
 * Firefox's number for a picture is its time in whole seconds, not in
 * microseconds (measured in #1496: 2 for the one from 2.9 s). So it comes to
 * `BROWSER_SAYS` seconds only for a picture 28 hours into a video.
 */
let browserSays = false
const BROWSER_SAYS = 0.1

/** When the pictures of each source begin, by its URL; null while that is read, and where it cannot be. */
const pictureTimes = new Map<string, PictureTimes[] | null>()
const beingRead = new Map<string, Promise<void>>()

/**
 * Reads when the pictures of these sources begin (`filePictureTimes.ts`), for
 * a browser that does not say which one it shows (#1496). An export and a
 * saved frame wait for it. Never rejects. `always` is for `isPictureDue`,
 * which needs them in a browser that says it too.
 */
export async function loadPictureTimes(urls: Iterable<string>, always = false): Promise<void> {
  if (browserSays && !always) return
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
 * a tenth of a second earlier, at ten pictures a second, and as long ago as
 * it takes for one that stands long (#1506). While the file is being read,
 * and where it cannot be, the picture can have stood for any time, so it can
 * be any one from before: a redaction that has begun then stays on (#1514).
 * A picture that is never shown does not end the one before it: that can stay
 * on until the next one that is (#1509).
 */
function earliestPicture(element: HTMLVideoElement, time: number): number {
  const due = time - PICTURE_LEAD
  const src = element.currentSrc
  if (browserSays || !src) return due
  if (!beingRead.has(src)) void loadPictureTimes([src])
  const readings = pictureTimes.get(src) ?? null
  if (readings === null) return -Infinity
  return Math.min(due, ...readings.map(({ shown }) => lastAt(shown, due) ?? due))
}

/**
 * The latest moment that the picture on show can be from, when the clock is
 * at `time` at most. That is `time`, except in Firefox where the last picture
 * in the file before that is one that is never shown (#1509). A seek there
 * always brings the next one on, however long before its own time that is.
 * Where the video plays on to there, it comes at its own time nearly always:
 * in one of some 100 exports it was on 0.2 s before (CI run 53055979957). So
 * it counts then too. Known only once the file is read.
 */
function latestPicture(element: HTMLVideoElement, time: number): number {
  const readings = 'mozCaptureStream' in element ? (pictureTimes.get(element.currentSrc) ?? []) : []
  return Math.max(time, ...readings.map(({ shown, hidden }) => {
    const begun = countUpTo(shown, time)
    const isNextOn = (lastAt(hidden, time) ?? -Infinity) > (shown[begun - 1] ?? -Infinity)
    return isNextOn ? (shown[begun] ?? time) : time
  }))
}

/** The last of `times`, which ascend, at or before `time`, if there is one. */
const lastAt = (times: readonly number[], time: number): number | undefined => times[countUpTo(times, time) - 1]

/** How many of `times`, which ascend, are at or before `time`. */
function countUpTo(times: readonly number[], time: number): number {
  let low = 0
  let high = times.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (times[middle] <= time) low = middle + 1
    else high = middle
  }
  return low
}

/**
 * Whether the picture that begins at `shown` is the one due at `time`, in a
 * source that `loadPictureTimes` has read, or null where the file does not
 * tell (#1515, #1517). `shown` is what Chromium calls it, a whole number of
 * microseconds, and is the file's own time for it to within one. A file whose
 * times are not those of the element, as an MP4's with an edit list can be,
 * tells nothing: then `shown` is not among them.
 *
 * Chromium leaves out what `time` has past the microsecond. So the picture
 * from 2 s is not due at 1.9999999999 s, which is what a sum can come to.
 */
export function isPictureDue(src: string, shown: number, time: number): boolean | null {
  const micro = Math.trunc(time * 1_000_000)
  for (const { shown: times } of pictureTimes.get(src) ?? []) {
    if (!times.some((from) => Math.abs(from - shown) <= SAME_TIME)) continue
    const next = times.find((from) => from > shown + SAME_TIME)
    return Math.round(shown * 1_000_000) <= micro && (next === undefined || Math.round(next * 1_000_000) > micro)
  }
  return null
}

/** When the first picture after `time` begins that is shown, in a source that `loadPictureTimes` has read, or null. */
export function nextPictureAfter(src: string, time: number): number | null {
  const next = (pictureTimes.get(src) ?? []).flatMap(({ shown }) => shown[countUpTo(shown, time)] ?? [])
  return next.length === 0 ? null : Math.min(...next)
}

/**
 * How long (seconds) before its sound ends Firefox has passed on all that an
 * element in an audio graph still has of it. Up to 0.18 s before, it had not,
 * and from 0.1 s before on, it had (#1552, CI run 53295770030).
 */
const SOUND_PASSED_ON = 0.1

/**
 * Whether the sound of a source that `loadPictureTimes` has read is over at
 * `time`, or as good as over (`SOUND_PASSED_ON`). False where it is not known.
 */
export function isSoundOver(src: string, time: number): boolean {
  const readings = pictureTimes.get(src) ?? []
  return readings.length > 0 && readings.every(({ lastSound = -Infinity }) => time > lastSound - SOUND_PASSED_ON)
}

/** Whether a source that `loadPictureTimes` has read has no sound at all. False where it is not known. */
export function hasNoSound(src: string): boolean {
  const readings = pictureTimes.get(src) ?? []
  return readings.length > 0 && readings.every(({ lastSound }) => lastSound === undefined)
}

/** Two times (seconds) this close are one picture's: no video has 2000 a second. */
const SAME_TIME = 0.0005

/**
 * The source time of the picture the element shows now, or null where the
 * browser does not say (#1457). Chromium says exactly, for the same picture
 * `drawImage` paints. Firefox does not (`browserSays`).
 */
function saidTime(element: HTMLVideoElement): number | null {
  if (typeof VideoFrame === 'undefined') return null
  try {
    const frame = new VideoFrame(element)
    const { timestamp } = frame
    frame.close()
    if (timestamp === null) return null
    const time = timestamp / 1_000_000
    if (time >= BROWSER_SAYS) browserSays = true
    return browserSays ? time : null
  } catch {
    return null
  }
}
const isNear = (element: HTMLVideoElement, time: number) => Math.abs(time - element.currentTime) <= reach(element)

/** `saidTime`, of a picture that is near the clock: not one from before a seek. */
export function shownTime(element: HTMLVideoElement): number | null {
  const time = saidTime(element)
  return time !== null && isNear(element, time) ? time : null
}

/**
 * A page that did not read an element for this long (ms) was held up: a frame
 * and a half, at 60 a second.
 */
const HELD_UP_MS = 25
/**
 * For how long (ms) after that a new `currentTime` can be an old one, and by
 * how much. In Firefox one had waited for 60 ms, over two frames of the page
 * (#1505, CI run 51762134690).
 */
const OLD_BY_MS = 100

/**
 * For how long (ms) after the rate has gone down a new `currentTime` can still
 * be one from before. `changeRate` has the element stand for 20 of them, and
 * the clock then told how far it had got (#1605, CI run 53101939719).
 */
const SLOWED_MS = 30

/**
 * Reads the latest source time an element's picture can have, for a browser
 * that does not say which picture it shows (#1457). A playing element's
 * `currentTime` stands still between its steps, and through a busy page,
 * while its picture moves on, so the wall time since then is added, and
 * `PICTURE_LEAD`. It counts from the last read *before* the clock moved: a
 * busy page can find the new value already old.
 *
 * It can be older than that read, too (#1505). Firefox tells the page of the
 * time in a task, which on a page that is held up waits for a frame or two,
 * and those still find the value before. So the next value there counts from
 * where the value before puts it, if that is earlier.
 *
 * A paused element shows what its clock says, once a seek has landed.
 *
 * Where the rate goes down, the element has played at the one before up to
 * then, and a picture that came on by that stays. So this says no less than it
 * did then, until the clock has moved again at the new rate: it then says how
 * far the element had really got (#1605).
 */
export function createPictureClock(): (element: HTMLVideoElement) => number {
  const seen = new WeakMap<HTMLVideoElement, {
    time: number; read: number; since: number; heldUp?: number; rate: number; slowed?: { at: number; latest: number }
  }>()
  return (element) => {
    const time = element.currentTime
    const now = performance.now()
    const last = seen.get(element)
    // It is 0 for a moment after `changeRate`, and then says nothing of how fast it was.
    const nowAt = element.playbackRate || (last?.rate ?? 1)
    const rate = Math.max(nowAt, last?.rate ?? nowAt)
    let since = now
    if (last !== undefined && !element.paused) {
      const wasHeldUp = last.heldUp !== undefined && last.read - last.heldUp <= OLD_BY_MS
      const steady = last.since + ((time - last.time) / rate) * 1000
      since = time === last.time ? last.since
        // Back is a seek, which the page made after the last read.
        : time < last.time || !wasHeldUp ? last.read
          : Math.max(last.read - OLD_BY_MS, Math.min(last.read, steady))
    }
    const heldUp = last !== undefined && now - last.read >= HELD_UP_MS ? now : last?.heldUp
    const latest = time + ((now - since) / 1000) * rate + leadAt(rate)
    let slowed = last?.slowed
    if (last !== undefined && nowAt < last.rate) slowed = { at: now, latest: Math.max(latest, slowed?.latest ?? latest) }
    // Back is a seek.
    const isPast = last !== undefined && (time < last.time || (time > last.time && slowed !== undefined && now - slowed.at >= SLOWED_MS))
    if (isPast || element.seeking || element.paused) slowed = undefined
    seen.set(element, { time, read: now, since, heldUp, rate: nowAt, slowed })
    if (element.seeking) return Infinity
    if (element.paused) return time
    return Math.max(latest, slowed?.latest ?? latest)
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
 * begins in the file (#1496). While a seek is under way the element still
 * shows the picture from before it, so that one's is kept, or already the one
 * it is going to, which can be from before the moment sought (#1500), or from
 * after it (#1505). In Chromium that counts too when the picture is far from
 * the clock.
 *
 * An element that stands still goes by the same rule (#1488), so that a
 * redaction covers the same pictures in a Pause, in the paused Preview and in
 * a saved frame as it does while the video plays.
 *
 * `onPage` is for a caller whose picture is the element itself on the page,
 * and not a copy that it draws. In Firefox the page can show the picture from
 * before a seek for two frames after it (#1490).
 */
export function createPictureSpans({ onPage = false } = {}): PictureSpanReader {
  const pastSeeks = onPage ? createPastSeeks() : null
  const seen = new WeakMap<HTMLVideoElement, {
    src: string
    at: number
    time: number
    rate: number
    spans: PictureSpan[]
    /** During a seek: how far it had played on before it, and the pictures of this seek and of those it replaced. */
    played?: number
    sought?: Map<number, PictureSpan>
  }>()
  return (element, clock, draw) => {
    const now = performance.now()
    const time = element.currentTime
    const known = seen.get(element)
    const last = known !== undefined && known.src === element.currentSrc ? known : undefined
    const before = saidTime(element)
    draw?.()
    const after = saidTime(element)
    const said = before === null || after === null ? []
      : before <= after
        ? [{ from: before, to: after + PICTURE_STANDS }]
        : [before, after].map((shown) => ({ from: shown, to: shown + PICTURE_STANDS }))
    const near = before !== null && after !== null && isNear(element, before) && isNear(element, after)
    if (last !== undefined && element.seeking && !near) {
      const since = ((now - last.at) / 1000) * (element.playbackRate || 1)
      // It went on playing from the last read until, at the latest, now. Its
      // rate can have been set since, just before the seek (#1605).
      last.played ??= ((now - last.at) / 1000) * Math.max(last.rate, element.playbackRate || 1)
      const { played } = last
      // The seek can be over, and the element playing on, before the page is
      // told: 0.3 s before, on one that was held up for as long. And another
      // seek can come in between, whose picture is then not on yet (#1505).
      const sought = (last.sought ??= new Map<number, PictureSpan>())
      sought.set(time, {
        from: earliestPicture(element, time),
        to: latestPicture(element, time + (element.paused ? 0 : since) + PICTURE_LEAD),
      })
      return [
        ...said,
        ...last.spans.map(({ from, to }) => ({ from, to: latestPicture(element, to + played) })),
        ...sought.values(),
      ]
    }
    if (last !== undefined && !near && !element.seeking) pastSeeks?.note(element, last, time, now)
    const latest = element.seeking ? time + PICTURE_LEAD : element.paused ? time + PICTURE_STANDS : clock
    const spans = near ? said : [...said, { from: earliestPicture(element, time), to: latestPicture(element, latest) }]
    seen.set(element, { src: element.currentSrc, at: now, time, rate: element.playbackRate || (last?.rate ?? 1), spans })
    return near || pastSeeks === null ? spans : [...spans, ...pastSeeks.read(element)]
  }
}

/** For how many frames of the page, after a seek is over, the picture from before it counts: one more than was seen. */
const LAGS_FRAMES = 3
/** How far (seconds) an element's clock can be from where it plays on to by the next read, without a seek. */
const PLAYS_ON = 0.1

/**
 * What the pictures of an element were from before its last seeks, for as
 * long as the page can still have them on (#1490).
 */
function createPastSeeks() {
  const past = new WeakMap<HTMLVideoElement, { src: string; frames: number; spans: PictureSpan[] }[]>()
  let frame = 0
  let frameTime: unknown
  /** How many frames of the page there have been, of those in which this was called. */
  const frameNow = () => {
    const time = document.timeline?.currentTime ?? performance.now()
    if (time !== frameTime) frame++
    frameTime = time
    return frame
  }
  return {
    /** Told of each read of an element that stands at `time`, with what was read `last`: was there a seek in between? */
    note(
      element: HTMLVideoElement,
      last: { at: number; time: number; rate: number; spans: PictureSpan[]; played?: number; sought?: Map<number, PictureSpan> },
      time: number,
      now: number,
    ) {
      const since = ((now - last.at) / 1000) * Math.max(last.rate, element.playbackRate || 1)
      const jumped = last.played !== undefined || time < last.time || time > last.time + since + PLAYS_ON
      if (!jumped) return
      const spans = [
        ...last.spans.map(({ from, to }) => ({ from, to: latestPicture(element, to + (last.played ?? since)) })),
        ...(last.sought?.values() ?? []),
      ]
      past.set(element, [...(past.get(element) ?? []), { src: element.currentSrc, frames: frameNow() + LAGS_FRAMES, spans }])
    },
    read(element: HTMLVideoElement): PictureSpan[] {
      const known = past.get(element)
      if (known === undefined) return []
      const now = frameNow()
      const left = known.filter(({ src, frames }) => src === element.currentSrc && now < frames)
      if (left.length === 0) past.delete(element)
      else past.set(element, left)
      return left.flatMap(({ spans }) => spans)
    },
  }
}
