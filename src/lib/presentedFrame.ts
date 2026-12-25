/**
 * The wait for a video element's next PRESENTED frame (#276), shared by
 * Save frame (`frameSnapshot.ts`) and the clip thumbnails (`thumbnails.ts`,
 * #1015). It lives in its own module so that `thumbnails.ts` does not
 * depend on the snapshot module and the export code that module imports.
 * The export's own wait, `armNewPicture`, is at the end.
 */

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
  if (typeof element.requestVideoFrameCallback !== 'function') {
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

/** How long to wait for a picture that never comes on: it does within 20 ms, measured for #1513. */
const PICTURE_BOUND_MS = 300

/**
 * Whether the browser says which picture an element shows. Firefox does not,
 * and need not be waited for: it had the new picture on at every one of 7200
 * seeks and in 4000 exports (#1513, CI run 51690391398). After a play and a
 * pause it can also leave a seek without any callback, which would cost the
 * whole bound. `mozCaptureStream` is its marker, as in `mediaGain.ts`.
 */
const saysItsPicture = (element: HTMLVideoElement): boolean =>
  typeof VideoFrame !== 'undefined' &&
  typeof element.requestVideoFrameCallback === 'function' &&
  !('mozCaptureStream' in element)

/** The time of the picture the element shows, in microseconds, as the browser says it, or null when it shows none. */
const pictureStamp = (element: HTMLVideoElement): number | null => {
  try {
    const frame = new VideoFrame(element)
    const { timestamp } = frame
    frame.close()
    return timestamp
  } catch {
    return null
  }
}

/** Whether drawing the element paints anything. Just after a load it can paint nothing, though it has data. */
const paintsPicture = (element: HTMLVideoElement): boolean => {
  if (!saysItsPicture(element)) return true
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context === null) return true
  context.drawImage(element, 0, 0, 1, 1)
  return context.getImageData(0, 0, 1, 1).data[3] > 0
}

/** A picture that began this long (seconds) before the time sought, at most, is taken for the sought one: a frame at 30 a second. */
const SAME_PICTURE = 0.034

/**
 * Arms a wait for the picture that a load, or a seek to `sought`, is about to
 * bring on, for the export's cue (#1461, #1513). Call it right before that,
 * and the awaiter once `loadeddata` or `seeked` has fired. In Chromium these
 * can fire while the element still shows the picture from before, or none:
 * after 8 of 5760 seeks. An export then opened on a black frame, or on a
 * trimmed-away one.
 *
 * `armPresentedFrame` waits for a callback each time. This one is for a cut,
 * where each millisecond is a gap in the recording, so it looks at the
 * element first. After a load, a picture that paints is the new one. After a
 * seek, one with another time than before is; and so is the old one if it is
 * the picture due at `sought`, as where a clip was split in two. Otherwise it
 * waits for a picture presented since the load or seek was issued, which also
 * comes where a seek lands in the same picture again. That goes by
 * `presentationTime`, since the callback of the old picture can come late,
 * and by nothing about how far the picture is from the time sought: a
 * screen recording's can be seconds away.
 *
 * A hidden tab presents nothing, so nothing is waited for there.
 */
export const armNewPicture = (element: HTMLVideoElement, sought?: number): (() => Promise<void>) => {
  if (!saysItsPicture(element)) return () => Promise.resolve()
  const before = pictureStamp(element)
  const issued = performance.now()
  let presented = false
  let settle = () => {
    presented = true
  }
  const onFrame = (_now: number, { presentationTime }: { presentationTime: number }) => {
    if (presentationTime >= issued) settle()
    else element.requestVideoFrameCallback(onFrame)
  }
  element.requestVideoFrameCallback(onFrame)
  const isOn = () => {
    if (sought === undefined) return paintsPicture(element)
    // Nothing was on before: what is on now can be the load's.
    if (before === null) return false
    const now = pictureStamp(element)
    const early = sought - before / 1_000_000
    return now !== null && (now !== before || (early >= 0 && early <= SAME_PICTURE))
  }
  return () =>
    new Promise<void>((resolve) => {
      if (presented || document.hidden || isOn()) {
        resolve()
        return
      }
      const timer = setTimeout(resolve, PICTURE_BOUND_MS)
      settle = () => {
        presented = true
        clearTimeout(timer)
        resolve()
      }
    })
}
