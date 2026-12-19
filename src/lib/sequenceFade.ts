import type { TimelineState } from './timeline'
import { totalDuration } from './timeline'

/**
 * Fade in from black and fade out to black at the sequence's two ends
 * (#1232, from the approved #1081). One pure rule says how dark the frame is
 * at a sequence time, and both renderers paint it: the Preview as a black
 * layer's CSS opacity, and the export's composer (`drawFrame`, which
 * **Save frame** shares) as a black fill at that alpha. So the two cannot
 * drift apart, as `transitionRender.ts` keeps transitions from drifting.
 *
 * The fade is drawn last, over everything: the entries, their
 * transitions, overlay layers, shapes and text. A fade to black that left a
 * title on a black screen would not be one, and #1081 describes the fade as
 * multiplying "the composed frame after transitions are drawn".
 */

/**
 * The frame's brightness at `time`, 0 (black) to 1 (unchanged), for fades of
 * the given lengths on a sequence `total` seconds long. Linear in time: a
 * 1 s fade-in is half bright at 0.5 s. Both fades may overlap on a short
 * sequence, and then each multiplies the frame, so the level is the product
 * of the two. A missing or zero-length fade changes nothing.
 */
export function sequenceFadeLevel(
  fadeIn: number,
  fadeOut: number,
  total: number,
  time: number,
): number {
  const into = fadeIn > 0 ? clampUnit(time / fadeIn) : 1
  const outOf = fadeOut > 0 ? clampUnit((total - time) / fadeOut) : 1
  return into * outOf
}

/**
 * How opaque the black layer over the composed frame is at `time`: 0 where
 * no fade applies, 1 at the black ends. Both renderers paint exactly this.
 * `total` is the sequence's length; a caller drawing many frames of one
 * timeline passes it once rather than have it summed per frame.
 */
export function sequenceFadeAlphaAt(
  state: TimelineState,
  time: number,
  total: number = totalDuration(state),
): number {
  const fadeIn = state.fadeFromBlack?.duration ?? 0
  const fadeOut = state.fadeToBlack?.duration ?? 0
  if (fadeIn === 0 && fadeOut === 0) return 0
  return 1 - sequenceFadeLevel(fadeIn, fadeOut, total, time)
}

/**
 * The whole mix's gain at `time` for the end fades' **With sound** (#1234,
 * from the approved #1081): 0 (silent) to 1 (each sound at its own level).
 * The picture's rule, `sequenceFadeLevel`, over only the fades that are
 * ticked, so the sound rises and falls exactly as the frame does: a 1 s
 * fade-in with sound is at half gain at 0.5 s. A fade left unticked, the
 * default, leaves the sound alone, and so does a project with no fade.
 *
 * The Preview's playback and the export's mix both multiply every sound
 * they set by this one value (`mixFactorAt` in `gain.ts`), on top of the
 * element's own volume and fades, so the two cannot drift apart, as the
 * picture's two renderers share `sequenceFadeAlphaAt`.
 */
export function sequenceFadeGainAt(
  state: TimelineState,
  time: number,
  total: number = totalDuration(state),
): number {
  const fadeIn = state.fadeFromBlack?.withSound === true ? state.fadeFromBlack.duration : 0
  const fadeOut = state.fadeToBlack?.withSound === true ? state.fadeToBlack.duration : 0
  if (fadeIn === 0 && fadeOut === 0) return 1
  return sequenceFadeLevel(fadeIn, fadeOut, total, time)
}

/**
 * Paints the fade over a composed frame: a full-frame black fill at
 * `alpha`. Draws nothing at 0, so a frame outside every fade, and every
 * project without one, is drawn with exactly the calls it always was.
 */
export function drawSequenceFade(
  context: CanvasRenderingContext2D,
  alpha: number,
  width: number,
  height: number,
): void {
  if (!(alpha > 0)) return
  context.save()
  context.globalAlpha = Math.min(alpha, 1)
  context.globalCompositeOperation = 'source-over'
  context.fillStyle = '#000'
  context.fillRect(0, 0, width, height)
  context.restore()
}

/**
 * The state without its end fades: the picture the visual editors draw
 * behind their handles (#1232). An editor places a rectangle on the
 * picture, and one opened near the sequence's start or end would otherwise
 * show a black frame to place it on. The same object when there is no fade,
 * so a fade-free editor renders exactly what it always did.
 */
export function withoutSequenceFades(state: TimelineState): TimelineState {
  if (state.fadeFromBlack === undefined && state.fadeToBlack === undefined) return state
  const { fadeFromBlack: _fadeIn, fadeToBlack: _fadeOut, ...picture } = state
  return picture
}

function clampUnit(value: number): number {
  if (!(value > 0)) return 0
  return value >= 1 ? 1 : value
}
