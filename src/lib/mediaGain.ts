import type { MainsHz } from './cleanUpVoice'
import { connectSound } from './cleanUpVoice'

/**
 * Putting a composed gain on a media element (#692), and with it the
 * filters of a sound that is cleaned up (#1417).
 *
 * `gain.ts` composes volume, mute, fades, transitions and ducking into one
 * number, and since #692 that number may exceed 1: Volume goes to
 * `MAX_VOLUME`. A media element's own `volume` cannot — browsers throw on
 * anything above 1 — so a gain is split in two:
 *
 * - the element's `volume` carries the part up to 1, exactly as it carried
 *   every gain before #692, so a project with no Volume above 1 drives the
 *   elements with the very same numbers it always did;
 * - a Web Audio `GainNode` after the element (its **boost**) carries the
 *   rest: 1 while the gain is at or below 1, the gain itself above it.
 *
 * Their product is the composed gain. At a gain of 0 the boost is what
 * silences the element (`SILENCED`). An element has a boost only once
 * something has routed it into an audio graph: the export routes every
 * element it records (`createAudioCapture`), and the preview routes one
 * lazily, the first time its gain passes 1 (`PreviewPlayer.tsx`). An element
 * with no boost plays a gain above 1 at 1 — never louder than full volume,
 * never an exception.
 *
 * A cleaned-up sound (#1417) needs the graph too, whatever its gain: its
 * filters sit between the element and its boost (`cleanUpVoice.ts`). So the
 * preview also routes an element the first time it plays one. An element
 * with no route plays the sound unfiltered.
 */

/** The boost after an element: anything with an assignable `gain.value`. */
export interface BoostNode {
  readonly gain: { value: number }
  /** Sets the filters before the boost (#1417); absent on a stand-in without them. */
  setCleanUp?(mains: MainsHz | undefined): void
}

/** What a gain is put on: a media element, or a test's stand-in for one. */
export interface GainTarget {
  volume: number
}

/** Routes an element into a graph and returns its boost; null when it cannot. */
export type BoostRoute = (element: GainTarget) => BoostNode | null

/**
 * The `volume` of an element that its boost silences (#1561). At exactly 0
 * Chromium starts an element that has sound some 40 ms late, and an export
 * stood still for that long at each cut to a muted clip. At 0.001 it starts
 * at once. With a boost of 0 after it, nothing of it is heard. It is not left
 * at the gain from before, so that no moment is loud should the one change be
 * heard before the other.
 */
const SILENCED = 0.001

const boosts = new WeakMap<object, BoostNode>()
const intended = new WeakMap<object, number>()
const intendedFilters = new WeakMap<object, MainsHz>()

/** Records that `element` plays through `node`, so gains above 1 reach it (#692). */
export function attachBoost(element: object, node: BoostNode): void {
  boosts.set(element, node)
}

/** The boost an element plays through, if it has one. */
export function boostOf(element: object): BoostNode | undefined {
  return boosts.get(element)
}

/**
 * The gain last asked of an element — above 1 when its boost carries part
 * of it — or, for an element never given one here, its own `volume`. An
 * export's audio twin (#611) follows its replay's gain through this, since
 * the replay's `volume` alone stops at 1.
 */
export function intendedGain(element: GainTarget): number {
  return intended.get(element) ?? element.volume
}

/**
 * The clean-up last asked of an element (#1417), if any: what an export's
 * audio twin follows, as it follows `intendedGain`.
 */
export function intendedCleanUp(element: object): MainsHz | undefined {
  return intendedFilters.get(element)
}

/**
 * Puts a composed gain on an element (#692): its `volume` takes the part up
 * to 1 and its boost the rest. Without a boost, `route` (when given) is
 * asked for one — but only once the gain passes 1 or the sound is cleaned
 * up, so an element that never needs one is never routed and plays exactly
 * as before.
 *
 * `cleanUp` is the `cleanUpHz` of what the element plays now (#1417). It is
 * required, not defaulted, because one element plays entry after entry: a
 * caller that left it out would keep the last entry's filters on the next.
 */
export function setMediaGain(
  element: GainTarget,
  gain: number,
  cleanUp: MainsHz | undefined,
  route?: BoostRoute,
): void {
  const wanted = Number.isFinite(gain) ? Math.max(gain, 0) : 0
  intended.set(element, wanted)
  if (cleanUp === undefined) intendedFilters.delete(element)
  else intendedFilters.set(element, cleanUp)
  let boost = boosts.get(element)
  if (boost === undefined && (wanted > 1 || cleanUp !== undefined) && route !== undefined) {
    boost = route(element) ?? undefined
    if (boost !== undefined) boosts.set(element, boost)
  }
  const silenced = wanted === 0 && boost !== undefined
  element.volume = silenced ? SILENCED : Math.min(wanted, 1)
  if (boost !== undefined) {
    const value = silenced ? 0 : Math.max(wanted, 1)
    if (boost.gain.value !== value) {
      boost.gain.value = value
      // Readable from the page (#692's preview criterion): a GainNode is
      // not, and the element's own `volume` stops at 1.
      if (typeof HTMLElement !== 'undefined' && element instanceof HTMLElement) element.dataset.boost = String(value)
    }
    boost.setCleanUp?.(cleanUp)
  }
}

/**
 * Whether this browser plays **any** media element at its `playbackRate` once
 * its audio is captured into Web Audio (#611). Chromium does. Firefox does
 * not: an element playing a file with **no sound** that is routed through
 * `createMediaElementSource` (or captured with `mozCaptureStream`) reports
 * the rate it was given and plays at 1× anyway. A file with sound keeps its
 * rate there. Measured in Firefox 153, asked for 0.5 and 2 (#1428): with
 * sound 0.48 to 0.51 and 1.98 to 2.03, with none 0.97 to 1.01 both times.
 * So this says no for a browser where an element that may play a silent file
 * must stay out of the graph; `previewOwnFileRoute` is for one that will not.
 * `mozCaptureStream` is the Gecko marker — the engine with the limitation,
 * not a user-agent string.
 */
export function capturedElementsHonourPlaybackRate(): boolean {
  return typeof HTMLMediaElement === 'undefined' || !('mozCaptureStream' in HTMLMediaElement.prototype)
}

let previewContext: AudioContext | null | undefined

/**
 * Whether an element is playing a file with sound. An `<audio>` element plays
 * an audio track, so yes: one extracted from a silent video would lose its
 * rate here, with nothing to be heard. A `<video>` element says so in
 * Gecko, the one engine this is asked in, once it has read the file's
 * metadata; until then the answer is no, and the preview asks again with the
 * next gain.
 */
export function playsSound(element: HTMLMediaElement): boolean {
  return element instanceof HTMLAudioElement || (element as { mozHasAudio?: boolean }).mozHasAudio === true
}

/** Takes an element into the preview's page-wide `AudioContext`, for the element's life. */
const routeIntoPreview = (element: HTMLMediaElement): BoostNode | null => {
  try {
    if (previewContext === undefined) {
      previewContext = typeof AudioContext === 'undefined' ? null : new AudioContext()
    }
    if (previewContext === null) return null
    const context = previewContext
    const route = connectSound(context, element, context.destination)
    wakePreviewAudio()
    return route
  } catch {
    return null
  }
}

/**
 * The preview's route (#692) for its two sequence elements: the first time
 * an element's gain passes 1, or it plays a sound that is cleaned up
 * (#1417), its sound is taken into one page-wide `AudioContext` — element,
 * filters, boost, speakers — and stays there for the element's life (a media
 * element can be sourced into a graph only once). Elements that need neither
 * are never routed, so a project with no Volume above 1 and nothing cleaned
 * up plays exactly as before.
 *
 * Null — the element plays at most at full volume, and unfiltered — where
 * Web Audio is missing or refuses the element, and in a browser whose routed
 * elements can ignore `playbackRate` (Firefox, #611). Each of these two
 * elements plays one entry after another. Routed for a clip with sound, it
 * would later play a silent clip at 1× through a speed segment or a Review
 * speed, and the preview, which re-seeks any element that drifts, would
 * stutter through it (#1428).
 */
export const previewBoostRoute: BoostRoute = (element) => {
  if (typeof HTMLMediaElement === 'undefined' || !(element instanceof HTMLMediaElement)) return null
  return capturedElementsHonourPlaybackRate() ? routeIntoPreview(element) : null
}

/**
 * The same route for an element that plays one file for its whole life
 * (#1428): an audio track's or a video overlay's. In Firefox too such an
 * element keeps its rate when it is routed, as long as the file has sound,
 * and one without has nothing to raise or filter. That ends with the sound,
 * so an overlay that changes rate takes `previewTwinRoute`.
 */
export const previewOwnFileRoute: BoostRoute = (element) => {
  if (typeof HTMLMediaElement === 'undefined' || !(element instanceof HTMLMediaElement)) return null
  return capturedElementsHonourPlaybackRate() || playsSound(element) ? routeIntoPreview(element) : null
}

const twins = new WeakMap<object, HTMLAudioElement>()

/** The element that carries a preview overlay's sound in its place, if it has one (`previewTwinRoute`). */
export const previewTwinOf = (element: HTMLMediaElement): HTMLAudioElement | undefined => twins.get(element)

/**
 * The route for a video overlay that changes rate, in a browser whose routed
 * elements can ignore it (Firefox). One there keeps its rate only while its
 * file has sound left to play. Where the sound ends before the picture, it
 * then played at 1×, and the overlay fell half a second behind and was sought
 * forward, again and again (#1549). So the overlay stays out of the graph, and
 * is muted, and an audio element with the same file is routed in its place, as
 * in an export (#611, #700). The caller keeps that one in step with
 * `syncAudioTwin`, which hands it the gain and the filters asked of the
 * overlay too: the boost given for the overlay itself drives nothing.
 */
export const previewTwinRoute: BoostRoute = (element) => {
  if (typeof HTMLVideoElement === 'undefined' || !(element instanceof HTMLVideoElement) || !playsSound(element)) return null
  const twin = new Audio()
  twin.preload = 'auto'
  const boost = routeIntoPreview(twin)
  if (boost === null) return null
  attachBoost(twin, boost)
  twins.set(element, twin)
  element.muted = true
  return { gain: { value: 1 } }
}

/**
 * Gives an overlay its twin before its first gain asks for one, so that the
 * twin has loaded its file by the time it plays. Null as `previewTwinRoute` is,
 * and for an element that is in the graph itself already.
 */
export function preparePreviewTwin(element: HTMLMediaElement): HTMLAudioElement | null {
  if (!boosts.has(element)) {
    const boost = previewTwinRoute(element)
    if (boost !== null) attachBoost(element, boost)
  }
  return twins.get(element) ?? null
}

/** Stops the twin of an overlay that is gone, and lets go of its file. */
export function releasePreviewTwin(element: HTMLMediaElement): void {
  const twin = twins.get(element)
  if (twin === undefined) return
  twins.delete(element)
  twin.pause()
  twin.removeAttribute('src')
  twin.load()
}

/**
 * Resumes the preview's context if it is suspended (#692). A routed element
 * sounds only through it, and a context made before the page's first
 * gesture — a Volume above 1 scrubbed to before anything was clicked —
 * starts suspended and plays nothing. Asked on every gain put on a routed
 * element, so whichever call follows the gesture wakes it.
 */
export function wakePreviewAudio(): void {
  if (previewContext?.state === 'suspended') previewContext.resume().catch(() => {})
}
