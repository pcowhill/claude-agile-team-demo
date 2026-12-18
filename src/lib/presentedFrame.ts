/**
 * The wait for a video element's next PRESENTED frame (#276), shared by
 * Save frame (`frameSnapshot.ts`) and the clip thumbnails (`thumbnails.ts`,
 * #1015). It lives in its own module so that `thumbnails.ts` does not
 * depend on the snapshot module and the export code that module imports.
 * Moved here verbatim from `frameSnapshot.ts`; only the `export` is new.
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
