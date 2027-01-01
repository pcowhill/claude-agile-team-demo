/**
 * The wait for a video element's next PRESENTED frame (#276), shared by
 * Save frame (`frameSnapshot.ts`) and the clip thumbnails (`thumbnails.ts`,
 * #1015). It lives in its own module so that `thumbnails.ts` does not
 * depend on the snapshot module and the export code that module imports.
 * The export's own waits, `firstPicture` and `nextPicture`, are at the end.
 */
import { isPictureDue, loadPictureTimes } from './pictureTime'

/**
 * How far behind the sought time a presented frame's timestamp may lie and
 * still count as the sought frame (#465). A seek presents the frame whose
 * timestamp is at or before the target, so the gap is at most one frame's
 * duration: 100 ms covers sources down to 10 fps (the deltas measured at
 * 30 fps were under 35 ms), while a stale frame from farther back — a fresh
 * element's first frame, say — keeps re-arming as #276 intends. A slower
 * source than that loses nothing: its seeks simply fall back to the bound.
 */
const SOUGHT_FRAME_TOLERANCE = 0.1
/** Rounding slack ahead of the sought time — well under a frame at 60 fps. */
const SOUGHT_FRAME_LEAD = 0.005

/** Whether the element is Firefox's. `mozCaptureStream` is its marker, as in `mediaGain.ts`. */
const isFirefoxs = (element: HTMLMediaElement) => 'mozCaptureStream' in element

/**
 * Arms a wait for the element's next PRESENTED frame (#276). `seeked` and
 * `loadeddata` fire when the seek/load completes, which is before the frame
 * has necessarily been presented — and drawing a not-yet-presented frame
 * intermittently rasterizes black (the save-frame flake's mechanism).
 * `requestVideoFrameCallback` is the presentation signal, so the callback
 * must be registered BEFORE the action that presents the frame (after a
 * paused cue's frame is presented, no further callback ever comes); a
 * pre-seek presentation racing in re-arms rather than settling, since the
 * seek is always already issued when a callback can first run. Returns an
 * awaiter that bounds the wait: presentation normally follows within a
 * frame or two, and the bound means an engine that never presents a
 * detached element's frames degrades to the pre-#276 behavior (a rare
 * stale/black frame) instead of hanging the snapshot forever. Without
 * `requestVideoFrameCallback` the awaiter resolves immediately — exactly
 * the pre-#276 behavior.
 *
 * So it does in Firefox, which is never asked for the callback (#1568).
 * Where a page draws on every frame, as the Preview does over a redaction,
 * and videos were let go that had been asked, Firefox now and then ran no
 * animation frame any more: the page stood until it was loaded again, after
 * 3 to 76 saved frames. A page with nothing of this app does it too. And
 * there is nothing to wait for there (`saysItsPicture`, below).
 *
 * With `soughtTime` (#465), a callback for the frame *at* that time settles
 * the wait even while `seeking` still reads true. Chromium can run the
 * sought frame's callback before the seek algorithm has cleared `seeking`;
 * the `seeking` check alone then re-arms, and on a paused element no
 * further frame is ever presented, so the bound above was what resolved
 * about half of all seeks — 300 ms a still, measured on #462's e2e. The
 * presented frame is the sought one when its timestamp is at or just
 * before `soughtTime`: within SOUGHT_FRAME_TOLERANCE behind, since a
 * frame's duration is not known here, and a hair ahead for rounding. A
 * pre-seek frame that far from the target still re-arms, as before.
 */
export const armPresentedFrame = (
  element: HTMLVideoElement,
  soughtTime?: number,
): (() => Promise<void>) => {
  if (typeof element.requestVideoFrameCallback !== 'function' || isFirefoxs(element)) {
    return () => Promise.resolve()
  }
  let presented = false
  let settle = () => {
    presented = true
  }
  const isSoughtFrame = (mediaTime: number) =>
    soughtTime !== undefined &&
    mediaTime <= soughtTime + SOUGHT_FRAME_LEAD &&
    soughtTime - mediaTime < SOUGHT_FRAME_TOLERANCE
  const onFrame = (_now: number, metadata: { mediaTime: number }) => {
    if (element.seeking && !isSoughtFrame(metadata.mediaTime)) {
      element.requestVideoFrameCallback(onFrame)
    } else {
      settle()
    }
  }
  element.requestVideoFrameCallback(onFrame)
  return () =>
    new Promise<void>((resolve) => {
      if (presented) {
        resolve()
        return
      }
      const timer = setTimeout(() => resolve(), 300)
      settle = () => {
        presented = true
        clearTimeout(timer)
        resolve()
      }
    })
}

/**
 * Whether the browser says which picture an element shows. Firefox does not,
 * and need not be waited for: it had the new picture on at every one of 7200
 * seeks and in 4000 exports (#1513, CI run 51690391398).
 */
const saysItsPicture = (element: HTMLMediaElement): element is HTMLVideoElement =>
  element instanceof HTMLVideoElement && typeof VideoFrame !== 'undefined' && !isFirefoxs(element)

/** The time (seconds) of the picture the element shows, as the browser says it, or null when it shows none. */
const pictureTime = (element: HTMLVideoElement): number | null => {
  try {
    const frame = new VideoFrame(element)
    const { timestamp } = frame
    frame.close()
    return timestamp / 1_000_000
  } catch {
    return null
  }
}

/** Whether drawing the element paints anything. Just after a load it can paint nothing, and name its picture already. */
const paintsPicture = (element: HTMLVideoElement): boolean => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context === null) return true
  context.drawImage(element, 0, 0, 1, 1)
  return context.getImageData(0, 0, 1, 1).data[3] > 0
}

/** Whether the element has played since its source was loaded. */
const hasPlayed = (element: HTMLVideoElement) => element.played.length > 0

/** How often, and for how many times at least, an element is asked for its new picture: for 60 ms or more. */
const ASK_EVERY_MS = 4
const ASKS = 15

/** Resolves once `isOn` says so, or after `ASKS` times. At once in a hidden tab, whose timers are slow. */
const untilOn = async (isOn: () => boolean) => {
  for (let asked = 0; asked < ASKS && !document.hidden && !isOn(); asked++) {
    await new Promise((resolve) => setTimeout(resolve, ASK_EVERY_MS))
  }
}

/**
 * Two waits for the export's cue (#1461, #1513). In Chromium `loadeddata` and
 * `seeked` can fire while the element still shows nothing, or the picture
 * from before: after 8 of 5760 seeks. An export then opened on a black frame,
 * or on a trimmed-away one.
 *
 * They ask the element, and not `requestVideoFrameCallback` as
 * `armPresentedFrame` does. The export's element goes on to play, and where a
 * callback was asked for, Chromium held its picture for 0.2 s about a second
 * later, in every clip (measured for #1513; 0.045 s at most without).
 *
 * After a load: resolves once drawing the element paints its first picture.
 */
export const firstPicture = async (element: HTMLMediaElement): Promise<void> => {
  if (saysItsPicture(element) && !hasPlayed(element)) await untilOn(() => paintsPicture(element))
}

/**
 * Reads what `nextPicture` asks of these sources' files, which lets it wait
 * no longer than it has to. At a cut that wait is a gap, with nothing new
 * seen or heard. Not in Firefox, where there is none.
 */
export const readDuePictures = (urls: Iterable<string>): Promise<void> =>
  typeof VideoFrame === 'undefined' || 'mozCaptureStream' in HTMLMediaElement.prototype
    ? Promise.resolve()
    : loadPictureTimes(urls, true)

/** A picture that began this long (seconds) before the time sought, at most, is the sought one: a frame at 30 a second. */
const SAME_PICTURE = 0.034

/**
 * After a seek to `sought` (see `firstPicture`). Call it right before the
 * seek, and what it returns once `seeked` has fired: that resolves once the
 * element shows another picture than before.
 *
 * Where that was the picture due at `sought` already, no other one comes, and
 * it is not waited for. Which it is, the file says, where the export has read
 * it (`isPictureDue`, #1515, #1517).
 *
 * Where the file does not say, the picture from before is taken for the one
 * due if it began a moment before, as where a clip was split in two. One from
 * longer before can be that too: a screen recording's stands for as long as
 * nothing moves. So that is waited for, for 60 ms in vain, only where the
 * element has not played yet. Where it has, it is the picture that the export
 * has just drawn, and a frame more of it does less harm than a gap at each
 * such cut. A `patient` caller, for which waiting makes no gap, waits for that
 * one too.
 */
export const nextPicture = (element: HTMLMediaElement, sought: number, patient = false): (() => Promise<void>) => {
  if (!saysItsPicture(element)) return () => Promise.resolve()
  const before = pictureTime(element)
  const isSought = before !== null && (isPictureDue(element.src, before, sought) ??
    (before <= sought && ((hasPlayed(element) && !patient) || sought - before <= SAME_PICTURE)))
  return () => untilOn(() => isSought || ![null, before].includes(pictureTime(element)))
}

/**
 * For the Preview (#1541): calls `shown` once the page shows the element's
 * picture of `sought`, a seek that is about to begin, or that begins once a
 * source just set has loaded. Until then it shows what it played before, or
 * the first picture of its file. A seek that replaces this one counts for it.
 * What it returns calls that off.
 */
export const whenShown = (video: HTMLVideoElement, sought: number, shown: () => void): (() => void) => {
  let off = false
  const isOn = nextPicture(video, sought, true)
  const landed = async () => {
    if (off || video.seeking) return
    video.removeEventListener('seeked', landed)
    await isOn()
    // In Firefox the page can have the picture from before for two frames more (#1490).
    for (let frames = 0; frames < 2; frames++) await new Promise((resolve) => requestAnimationFrame(resolve))
    if (!off) shown()
  }
  video.addEventListener('seeked', landed)
  return () => {
    off = true
    video.removeEventListener('seeked', landed)
  }
}
