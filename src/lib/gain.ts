import type { AudioTrack, TimelineEntry, TimelineState } from './timeline'
import type { RemapEffect } from './remap'
import { sourceTimeAtOutput } from './remap'
import type { VideoOverlay } from './videoOverlay'
import { overlayOutputDuration } from './videoOverlay'
import { audioTracksOf, effectiveDuration, totalDuration } from './timeline'
import { sequenceFadeGainAt } from './sequenceFade'
import { clampVolume } from './volume'
import { changedVolumeAt } from './volumeChange'

/**
 * Effective audio gain (#104): the single source of truth composing volume,
 * volume changes (#1025), mute, fade envelopes, and transition ramps into the gain a media element
 * plays at. Preview and export (#105) both call these — the same idiom as
 * `TRANSITION_TYPES` — so the two renders cannot drift.
 *
 * Since #692 a Volume may exceed 1 (up to `MAX_VOLUME`), so a composed gain
 * may too; `setMediaGain` (`mediaGain.ts`) puts it on an element, splitting
 * it between the element's `volume` and a Web Audio boost. Every other
 * factor — fades, transition ramps, ducking — still lies within 0–1.
 */

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1)

/**
 * The linear fade envelope (#104/#220) at `into` seconds into a play window
 * `length` seconds long: the fade-in ramps from 0 at the window start to
 * full at `fadeIn` seconds in, the fade-out from full at `fadeOut` seconds
 * before the window end to 0 at the end. Normalization clamps
 * `fadeIn + fadeOut` to the length, so the two ramps meet (at full volume)
 * but never overlap; the envelope still takes their minimum so an unclamped
 * state degrades gracefully rather than exceeding either ramp. Absent or
 * zero fades are the identity envelope.
 */
export function fadeRampAt(
  fadeIn: number | undefined,
  fadeOut: number | undefined,
  into: number,
  length: number,
): number {
  const inRamp = fadeIn !== undefined && fadeIn > 0 ? Math.min(into / fadeIn, 1) : 1
  const outRamp = fadeOut !== undefined && fadeOut > 0 ? Math.min((length - into) / fadeOut, 1) : 1
  return clamp01(Math.min(inRamp, outRamp))
}

/**
 * Gain of a video entry's own audio: 0 when muted (mute wins over
 * everything), otherwise its volume scaled by `transitionRamp` — the
 * transition volume crossfade the preview already applies (1 outside a
 * transition, `1 − progress` for the outgoing entry and `progress` for the
 * incoming one inside it). Absent fields mean full volume, unmuted.
 * Position-independent; the fade envelope (#220) composes on top in
 * `videoEntryGainAt`, which every renderer call site uses.
 */
export function videoEntryGain(entry: TimelineEntry, transitionRamp = 1): number {
  if (entry.muted) return 0
  return clampVolume(entry.volume ?? 1) * clamp01(transitionRamp)
}

/**
 * Gain of a video entry's own audio at a position (#220): the
 * volume × mute × transition-ramp base (`videoEntryGain`) scaled by the
 * entry's fade envelope. `outputInto`/`outputLength` are in *output*
 * seconds into the entry (#141) — the presentation window fades are
 * measured in, so a speed segment never stretches an audible ramp. Ramps
 * multiply: a fade inside a transition overlap rides the crossfade.
 *
 * The entry's volume changes (#1026) are one more factor, the track's rule
 * (`changedVolumeAt`, #1025: Volume × Level clamped to `MAX_VOLUME`). They
 * are in seconds into the entry's trimmed *source* range, so `remaps` (the
 * timeline's, as `entryOutputDuration` takes them) maps `outputInto` back
 * through the entry's speed segments and pauses: a change stays on the
 * sound it was set on, and a 2× segment over it plays its ramps at 2×, as
 * it plays the sound. `remaps` is required, not defaulted, so no renderer
 * can compose an entry's gain without the changes by leaving it out.
 */
export function videoEntryGainAt(
  entry: TimelineEntry,
  remaps: readonly RemapEffect[],
  outputInto: number,
  outputLength: number,
  transitionRamp = 1,
): number {
  if (entry.muted) return 0
  const volume =
    entry.volumeChanges === undefined
      ? clampVolume(entry.volume ?? 1)
      : changedVolumeAt(entry.volume ?? 1, entry.volumeChanges, entryTrimInto(entry, remaps, outputInto))
  return volume * clamp01(transitionRamp) * fadeRampAt(entry.fadeIn, entry.fadeOut, outputInto, outputLength)
}

/**
 * Seconds into the entry's trimmed source range at `outputInto` output
 * seconds into it (#1026): the inverse of its speed segments and pauses
 * (`sourceTimeAtOutput`), the base its volume changes are in.
 */
function entryTrimInto(entry: TimelineEntry, remaps: readonly RemapEffect[], outputInto: number): number {
  return sourceTimeAtOutput(
    effectiveDuration(entry),
    remaps.filter((remap) => remap.entryId === entry.id),
    outputInto,
  )
}

/**
 * Gain of an overlay video layer's own audio at a sequence position (#220):
 * volume × mute (composed as `videoEntryGain` composes an entry's)
 * scaled by the overlay's fade envelope over its window
 * `[offset, offset + length)` — the audio-track window shape the overlay
 * model shares (#145), where the length is the overlay's on-screen one,
 * after its speed segments and pauses (#700), as an entry's fades ramp over
 * its output duration.
 *
 * The overlay's volume changes (#1027) are one more factor, the track's
 * rule (`changedVolumeAt`, #1025: Volume × Level clamped to `MAX_VOLUME`).
 * They are in seconds into the overlay's trimmed *source* range, so the
 * on-screen time is mapped back through the overlay's own speed segments
 * and pauses (`overlayTrimInto`), as an entry's is (#1026): a change stays
 * on the sound it was set on. The overlay carries its remaps itself, so no
 * renderer has to pass them.
 */
export function videoOverlayGainAt(overlay: VideoOverlay, sequenceTime: number): number {
  if (overlay.muted) return 0
  const into = sequenceTime - overlay.offset
  const volume =
    overlay.volumeChanges === undefined
      ? clampVolume(overlay.volume ?? 1)
      : changedVolumeAt(overlay.volume ?? 1, overlay.volumeChanges, overlayTrimInto(overlay, into))
  return volume * fadeRampAt(overlay.fadeIn, overlay.fadeOut, into, overlayOutputDuration(overlay))
}

/**
 * Seconds into the overlay's trimmed range at `onScreenInto` seconds since
 * it appeared (#1027): the inverse of its own speed segments and pauses
 * (`sourceTimeAtOutput`, as `entryTrimInto` maps an entry's), the base its
 * volume changes are in. With no remaps the two clocks are the same.
 */
function overlayTrimInto(overlay: VideoOverlay, onScreenInto: number): number {
  const remaps = overlay.remaps ?? []
  if (remaps.length === 0) return onScreenInto
  return sourceTimeAtOutput(overlay.outPoint - overlay.inPoint, remaps, onScreenInto)
}

/**
 * Gain of an audio track at one timeline position: 0 outside the track's
 * audible window `[offset, offset + trimmedLength)`, otherwise its volume
 * with its volume changes applied (`changedVolumeAt`, #1025: one more
 * factor, the product clamped to `MAX_VOLUME`) scaled by the fade envelope
 * (`fadeRampAt`, #104). A track's seconds into its window are seconds into
 * its trimmed range, the changes' time base, since a track has no remaps.
 */
export function audioTrackGainAt(track: AudioTrack, sequenceTime: number): number {
  const length = effectiveDuration(track)
  const into = sequenceTime - track.offset
  if (into < 0 || into >= length) return 0
  return (
    changedVolumeAt(track.volume ?? 1, track.volumeChanges, into) *
    fadeRampAt(track.fadeIn, track.fadeOut, into, length)
  )
}

/**
 * Audio ducking (#241): while a duck-enabled audio track plays, every other
 * sound source is lowered to that track's duck level — one more
 * multiplicative factor in this shared rule, so the preview mix and the
 * export mix duck identically by construction. The factor ramps linearly
 * over `DUCK_RAMP_SECONDS` just *outside* each window — down before it
 * starts, back up after it ends — so the drop is smooth and the ducking
 * track's own first audible instant is already fully clear of the others.
 */

/** Fixed ramp length at each duck window edge, in seconds. */
export const DUCK_RAMP_SECONDS = 0.25

/** Gain other audio drops to while ducked, when a track sets no level. */
export const DEFAULT_DUCK_LEVEL = 0.25

/** One resolved span of ducking on the sequence clock, merged and sorted. */
export interface DuckWindow {
  start: number
  end: number
  /** The gain other sources drop to inside the span, 0..1. */
  level: number
}

/**
 * The sequence spans during which other audio ducks: the audible window of
 * every duck-enabled track that can actually be heard — a muted (zero- or
 * zero-clamped-volume) track ducks nothing. Windows separated by less than
 * the ramp time merge, so brief gaps in a voice-over do not audibly pump;
 * where merged windows disagree on level, the deeper duck wins.
 */
export function duckWindows(timeline: TimelineState): DuckWindow[] {
  const windows = audioTracksOf(timeline)
    .filter(
      (track) =>
        track.duck === true && clampVolume(track.volume ?? 1) > 0 && effectiveDuration(track) > 0,
    )
    .map((track) => ({
      start: track.offset,
      end: track.offset + effectiveDuration(track),
      level: clamp01(track.duckLevel ?? DEFAULT_DUCK_LEVEL),
    }))
    .sort((a, b) => a.start - b.start)
  const merged: DuckWindow[] = []
  for (const window of windows) {
    const last = merged[merged.length - 1]
    if (last !== undefined && window.start - last.end < DUCK_RAMP_SECONDS) {
      last.end = Math.max(last.end, window.end)
      last.level = Math.min(last.level, window.level)
    } else {
      merged.push({ ...window })
    }
  }
  return merged
}

/**
 * The multiplicative duck factor a non-exempt source applies at one sequence
 * position: 1 outside every duck window (and beyond its ramps), the window's
 * level inside it, linear between over the fixed ramps at each edge. Where
 * two windows' ramps overlap (a gap of one to two ramp lengths), the lower
 * factor wins — the mix never briefly recovers louder than either duck.
 */
export function duckFactorAt(windows: readonly DuckWindow[], sequenceTime: number): number {
  let factor = 1
  for (const window of windows) {
    if (sequenceTime <= window.start - DUCK_RAMP_SECONDS) break
    let inWindow: number
    if (sequenceTime < window.start) {
      inWindow =
        window.level + ((window.start - sequenceTime) / DUCK_RAMP_SECONDS) * (1 - window.level)
    } else if (sequenceTime <= window.end) {
      inWindow = window.level
    } else if (sequenceTime < window.end + DUCK_RAMP_SECONDS) {
      inWindow =
        window.level + ((sequenceTime - window.end) / DUCK_RAMP_SECONDS) * (1 - window.level)
    } else {
      continue
    }
    factor = Math.min(factor, inWindow)
  }
  return clamp01(factor)
}

/**
 * The duck factor one audio track applies (#241): duck-enabled tracks are
 * exempt — the ducking voice (and any fellow duck-enabled track) is never
 * itself ducked — while every other track ducks like the rest of the mix.
 */
export function trackDuckFactorAt(
  track: AudioTrack,
  windows: readonly DuckWindow[],
  sequenceTime: number,
): number {
  return track.duck === true ? 1 : duckFactorAt(windows, sequenceTime)
}

/**
 * The factors a renderer applies to the whole mix rather than to one
 * source, resolved once per timeline: the duck windows (#241) and the end
 * fades' **With sound** (#1234). Preview and export each hold one and pass
 * it to `mixFactorAt` and `trackMixFactorAt` for every gain they set, so a
 * sound source cannot be ducked and miss the fade, or the reverse.
 */
export interface MixFactors {
  readonly ducking: readonly DuckWindow[]
  readonly timeline: TimelineState
  /** The sequence's length, summed once rather than for every gain. */
  readonly total: number
}

export function mixFactors(timeline: TimelineState): MixFactors {
  return { ducking: duckWindows(timeline), timeline, total: totalDuration(timeline) }
}

/**
 * The whole-mix factor for every source but an audio track (#241, #1234):
 * the duck factor times the end fades' sound gain (`sequenceFadeGainAt`).
 * 1 in a project with neither, so its every gain is the one it was.
 *
 * `heardTime` is the moment of the sequence that the source's sound is from,
 * where the export has it ahead of the clock (#1546). A fade goes by that, as
 * it has to end with the sound. The ducking does not: it makes room for
 * another track, which can have started since and be in step. Music that was
 * ahead came back up while the voice was still on.
 */
export function mixFactorAt(mix: MixFactors, sequenceTime: number, heardTime = sequenceTime): number {
  return duckFactorAt(mix.ducking, sequenceTime) * sequenceFadeGainAt(mix.timeline, heardTime, mix.total)
}

/**
 * `mixFactorAt` for an audio track (#241, #1234): a duck-enabled track is
 * exempt from the ducking (`trackDuckFactorAt`), but not from the end
 * fades' sound, which fades the whole mix, the ducking voice included.
 */
export function trackMixFactorAt(
  track: AudioTrack,
  mix: MixFactors,
  sequenceTime: number,
  heardTime = sequenceTime,
): number {
  return (
    trackDuckFactorAt(track, mix.ducking, sequenceTime) *
    sequenceFadeGainAt(mix.timeline, heardTime, mix.total)
  )
}
