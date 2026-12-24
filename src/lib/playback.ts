import type { AudioTrack, TimelineEntry, TimelineState, TransitionType } from './timeline'
import {
  boundaryTransitions,
  effectiveDuration,
  entryOutputDuration,
  isSplittablePoint,
  isStillEntry,
  remapsForEntry,
  remapsOf,
  totalDuration,
  markersOf,
} from './timeline'
import { outputTimeAtSource, remapPlaybackAt, sourceTimeAtOutput } from './remap'
import { MIN_TRIM_LENGTH, sourceTime as trimTime } from './trim'
import type { VideoOverlay } from './videoOverlay'
import { overlayOutputDuration } from './videoOverlay'

/**
 * The second entry playing during a transition overlap: while the outgoing
 * entry's tail runs, the incoming entry's head plays under the effect.
 */
export interface TransitionOverlap {
  type: TransitionType
  /**
   * How far the transition has advanced: 0 where the incoming entry starts,
   * approaching 1 where the outgoing entry ends. Always in [0, 1) — at the
   * exact end of the overlap the incoming entry has become the primary
   * location and the transition is over.
   */
  progress: number
  /** Index of the incoming entry (always the primary index + 1). */
  index: number
  entry: TimelineEntry
  /** Time within the incoming entry's source clip, in seconds. */
  sourceTime: number
}

/**
 * A resolved playback position: which timeline entry is under a given
 * sequence time, and where inside its *source* clip that time falls.
 */
export interface PlaybackLocation {
  /** Index of the entry in the timeline. */
  index: number
  entry: TimelineEntry
  /** Time within the source clip, in seconds. inPoint ≤ sourceTime ≤ outPoint. */
  sourceTime: number
  /**
   * Present while the time falls inside a transition overlap (#41): the
   * primary fields describe the *outgoing* entry (still playing its tail)
   * and this describes the incoming one. Absent at hard cuts.
   */
  transition?: TransitionOverlap
}

/**
 * Sequence time (seconds from the start of the whole edit) where entry
 * `index` begins. A transition overlaps its neighbors, so each one before
 * `index` pulls the start earlier by its duration.
 */
export function entryStartTime(state: TimelineState, index: number): number {
  const overlaps = boundaryTransitions(state)
  const remaps = remapsOf(state)
  let start = 0
  for (let i = 0; i < index; i++) {
    start += entryOutputDuration(state.entries[i], remaps) - (overlaps[i]?.duration ?? 0)
  }
  return start
}

/**
 * Every boundary of the sequence in output (sequence) time, sorted and
 * deduplicated (#391): the sequence start and end, plus each interior entry
 * boundary — a hard cut contributes its single cut instant, a transition
 * contributes **both** overlap edges (where the blend begins and where it
 * ends; at a hard cut the two coincide and deduplicate). Remap-aware through
 * the same `entryOutputDuration` arithmetic `entryStartTime` uses, so the
 * values agree exactly with where split, freeze and range marks act. Overlay
 * and audio-track edges are deliberately not boundaries (#391 scoped them
 * out). Empty timeline: no boundaries at all.
 */
export function sequenceBoundaries(state: TimelineState): number[] {
  if (state.entries.length === 0) return []
  const overlaps = boundaryTransitions(state)
  const remaps = remapsOf(state)
  const boundaries = [0]
  let start = 0
  for (let index = 0; index < state.entries.length; index++) {
    const end = start + entryOutputDuration(state.entries[index], remaps)
    const nextStart = end - (overlaps[index]?.duration ?? 0)
    if (index < state.entries.length - 1) boundaries.push(nextStart)
    boundaries.push(end)
    start = nextStart
  }
  boundaries.sort((a, b) => a - b)
  return boundaries.filter((value, i) => i === 0 || value !== boundaries[i - 1])
}

/**
 * Where ↑ / ↓ land and where a committed seek snaps (#391, #487): the cuts
 * and blend edges from `sequenceBoundaries`, plus every chapter marker that
 * lies within the sequence. One set for both, because a marker the keys
 * reach but the slider slides past — or the reverse — would feel broken.
 * A marker past the end is not a place the playhead can be, so it is left
 * out; it stays in the project for when the sequence grows back.
 */
export function navigationBoundaries(state: TimelineState): number[] {
  const cuts = sequenceBoundaries(state)
  const markers = markersOf(state)
  if (markers.length === 0) return cuts
  const total = totalDuration(state)
  const all = [...cuts, ...markers.map((marker) => marker.time).filter((time) => time <= total)]
  all.sort((a, b) => a - b)
  return all.filter((value, i) => i === 0 || value !== all[i - 1])
}

/**
 * Maps a sequence time to the entry playing at that moment and the
 * corresponding source-clip time. Returns null for an empty timeline.
 *
 * Times are clamped into [0, total]. A time exactly on a hard-cut boundary
 * resolves to the *start of the later entry*, so advancing playback lands on
 * the next clip; the sequence end resolves to the last entry at its
 * out-point. Inside a transition overlap the *outgoing* entry stays primary
 * until it ends, with the incoming entry exposed via `transition`.
 */
export function locateInSequence(state: TimelineState, sequenceTime: number): PlaybackLocation | null {
  const { entries } = state
  if (entries.length === 0) return null

  const overlaps = boundaryTransitions(state)
  const remaps = remapsOf(state)
  // Where inside the entry's *source* clip an output time this far into the
  // entry falls: 1:1 for an unremapped entry, and through the entry's remap
  // effects (#138) otherwise — a pause plateaus, a speed segment stretches
  // or compresses.
  const sourceAt = (entry: TimelineEntry, intoEntry: number): number =>
    entry.inPoint +
    sourceTimeAtOutput(effectiveDuration(entry), remapsForEntry(state, entry.id), intoEntry)
  const time = Math.max(0, sequenceTime)
  let start = 0
  for (let index = 0; index < entries.length - 1; index++) {
    const entry = entries[index]
    const end = start + entryOutputDuration(entry, remaps)
    const overlap = overlaps[index]
    const nextStart = end - (overlap?.duration ?? 0)
    // `< end` (not ≤) sends boundary times to the next entry's start.
    if (time < end) {
      const location: PlaybackLocation = {
        index,
        entry,
        sourceTime: sourceAt(entry, time - start),
      }
      if (overlap !== undefined && time >= nextStart) {
        const next = entries[index + 1]
        location.transition = {
          type: overlap.type,
          progress: (time - nextStart) / overlap.duration,
          index: index + 1,
          entry: next,
          sourceTime: sourceAt(next, time - nextStart),
        }
      }
      return location
    }
    start = nextStart
  }
  const index = entries.length - 1
  const entry = entries[index]
  return { index, entry, sourceTime: Math.min(sourceAt(entry, time - start), entry.outPoint) }
}

/**
 * How far (seconds) inside an end its last moment is taken (#1457, #1458).
 * Every window in the model leaves its end out (`start <= t < end`), so at
 * a clip's Out point, or at the video's end, a redaction, a text or an
 * overlay that lasts to it is already gone. A millisecond is far less than
 * a frame.
 */
export const LAST_INSTANT = 0.001

/**
 * The source time a clip or an overlay is *drawn* at: `sourceTime`, but
 * never its Out point or later. A Pause at the end stands on the Out point,
 * and so does the playhead at the video's end; the picture there is the
 * first one that is trimmed away, and what covers the clip has just closed.
 */
export function insideEnd(sourceTime: number, { outPoint }: Pick<TimelineEntry, 'outPoint'>): number {
  return Math.min(sourceTime, outPoint - LAST_INSTANT)
}

/**
 * The moment of the sequence that is drawn when the playhead is at
 * `sequenceTime` (#1458): that moment, and at the end the last one before
 * it, as the export's last frame is. The Preview and Save frame draw by it;
 * where the playhead *is*, for a split or a mark, stays `sequenceTime`.
 */
export function drawnMoment(state: TimelineState, sequenceTime: number): number {
  return Math.max(0, Math.min(sequenceTime, totalDuration(state) - LAST_INSTANT))
}

/** A location with both its source times `insideEnd`, to draw it from (#1458). */
export function drawnLocation(location: PlaybackLocation): PlaybackLocation {
  const { entry, transition } = location
  const drawn: PlaybackLocation = { ...location, sourceTime: insideEnd(location.sourceTime, entry) }
  if (transition !== undefined) {
    drawn.transition = { ...transition, sourceTime: insideEnd(transition.sourceTime, transition.entry) }
  }
  return drawn
}

/**
 * Inverse of locateInSequence: sequence time of `sourceTime` within entry
 * `index`. Under a remap (#138) a paused instant spans a plateau of sequence
 * times; this returns the earliest — where the frame is first shown.
 */
export function sequenceTimeAt(state: TimelineState, index: number, sourceTime: number): number {
  const entry = state.entries[index]
  const clamped = Math.min(Math.max(sourceTime, entry.inPoint), entry.outPoint)
  return (
    entryStartTime(state, index) +
    outputTimeAtSource(
      effectiveDuration(entry),
      remapsForEntry(state, entry.id),
      clamped - entry.inPoint,
    )
  )
}

/**
 * The location the preview may front, which is never an entry playback has
 * already left (#318).
 *
 * `locateInSequence` resolves the *published* sequence time, and at a
 * handover that time comes off the incoming element's own clock, which lags
 * by tens of milliseconds — so it can still fall inside the overlap the
 * player has just finished. `locateInSequence` then reports the overlap's
 * **outgoing** entry as the fronting one, and every layer keyed to the
 * location follows it backwards: a slate or an image still is painted again,
 * full-frame and (correctly, the transition being over) with no transition
 * style at all, over the clip that should now be playing; a video entry's
 * crop, orientation, and color adjustments are taken from the entry that
 * just ended. #61 fixed this for the *incoming* overlay by keying it to
 * actual engagement (`isTransitionOverlayActive`); this is the same rule for
 * the fronting side, and applying it to the location itself covers every
 * layer derived from it rather than one of them.
 *
 * `playedIndex` is the entry the player has advanced to — the index the
 * transport actually cued, which a seek sets to the sought entry, so
 * scrubbing backwards inside an overlap is unaffected (there `playedIndex`
 * *is* the location's index). Only a played index ahead of the location's is
 * corrected, and then to the earliest instant that entry can be at: its
 * start plus the transition that brought it in — the geometric handover
 * point the lagging clock is short of.
 */
export function frontedLocation(
  state: TimelineState,
  location: PlaybackLocation | null,
  playedIndex: number,
): PlaybackLocation | null {
  if (location === null || playedIndex <= location.index) return location
  if (playedIndex >= state.entries.length) return location
  const into = boundaryTransitions(state)[playedIndex - 1]?.duration ?? 0
  return locateInSequence(state, entryStartTime(state, playedIndex) + into)
}

/**
 * Whether the secondary <video> element genuinely renders a transition
 * overlay. The published location alone cannot decide this: element clocks
 * drift by tens of milliseconds, so right after a handover the published
 * sequence time can still fall just inside the overlap while the roles have
 * already swapped — and then the element holding the *outgoing* clip's
 * paused frame would be styled onto the top layer at progress ≈ 1 (#61).
 * The overlay is only real while the secondary element is actually engaged
 * for the location's outgoing entry.
 */
export function isTransitionOverlayActive(
  location: PlaybackLocation | null,
  engagedFor: number | null,
): boolean {
  return location?.transition !== undefined && engagedFor === location.index
}

/** True when `sequenceTime` is at (or past) the end of the sequence. */
export function isAtSequenceEnd(state: TimelineState, sequenceTime: number): boolean {
  return sequenceTime >= totalDuration(state)
}

/** What the Split control (#190) would cut, resolved from the playhead. */
export interface SplitTarget {
  entryId: string
  /** Absolute source-clip seconds, strictly inside the entry's trim window. */
  atSourceTime: number
}

/**
 * Resolves a playhead position to the entry-split it would perform (#190),
 * or null where splitting is disabled:
 *
 * - an empty timeline, or a playhead at an entry boundary (the location's
 *   source time sits on the trim window's edge — there is nothing to split);
 * - inside a transition overlap: two clips are playing, and cutting the
 *   outgoing entry there would shorten a half below the transition's
 *   duration, re-clamping it — the split would no longer play back
 *   identically, so the control disables instead;
 * - inside a pause plateau holding the entry's first frame: the frozen
 *   instant *is* the in-point, so no strictly-inside source point exists.
 *
 * The mapping from the playhead's *output* time to the source instant is
 * `locateInSequence`'s — remap effects (#138) are already accounted for.
 * Splitting at the returned point keeps every boundary outside a transition
 * overlap, so no transition re-clamps and playback is unchanged (#190).
 */
export function splitTargetAt(state: TimelineState, sequenceTime: number): SplitTarget | null {
  const location = locateInSequence(state, sequenceTime)
  if (location === null || location.transition !== undefined) return null
  const { entry, sourceTime } = location
  if (!isSplittablePoint(entry, sourceTime)) return null
  return { entryId: entry.id, atSourceTime: sourceTime }
}

/**
 * Why the razor refuses to cut entry `entryId` at `atSourceTime`, or null
 * where it cuts — `splitTargetAt`'s rule asked of a source time on one entry
 * instead of a playhead, for the Split window (#825):
 *
 * - `'edge'`: on In, on Out, or outside the trimmed range (`isSplittablePoint`);
 * - `'transition'`: inside the transition overlap at either end of the
 *   entry, where a half would come out shorter than the transition and
 *   re-clamp it, so the split would no longer play back identically.
 *
 * The point maps to output time through the entry's remaps (#138) as
 * `sequenceTimeAt` does — under a pause, the earliest moment the frame shows.
 * Where this is null, `splitTargetAt` at that moment cuts the same entry at
 * the same instant.
 */
export function entrySplitRefusal(
  state: TimelineState,
  entryId: string,
  atSourceTime: number,
): 'edge' | 'transition' | null {
  const index = state.entries.findIndex((candidate) => candidate.id === entryId)
  if (index === -1) return 'edge'
  const entry = state.entries[index]
  if (!isSplittablePoint(entry, atSourceTime)) return 'edge'
  const overlaps = boundaryTransitions(state)
  const intoEntry = outputTimeAtSource(
    effectiveDuration(entry),
    remapsForEntry(state, entry.id),
    atSourceTime - entry.inPoint,
  )
  const length = entryOutputDuration(entry, remapsOf(state))
  // The incoming overlap is [0, d) into the entry: its end belongs to this
  // entry alone (`locateInSequence` sends it here), so it may be cut. The
  // outgoing overlap is [length - d, length): two clips play from its start.
  const incoming = index > 0 ? (overlaps[index - 1]?.duration ?? 0) : 0
  const outgoing = overlaps[index]?.duration ?? 0
  return intoEntry < incoming || intoEntry >= length - outgoing ? 'transition' : null
}

/** The trim Q or W (#710) would apply: an `entry-trimmed`'s fields. */
export interface PlayheadTrim {
  entryId: string
  /** Absolute source-clip seconds. */
  inPoint: number
  outPoint: number
}

/**
 * Resolves Q / W at the playhead (#710) to the trim it performs, or null
 * where the key does nothing. Q (`'start'`) moves the entry's In to the
 * source instant under the playhead, so the entry now starts on that frame;
 * W (`'end'`) moves its Out there. The desktop editors' trim-to-playhead.
 *
 * The playhead's output time maps to source through `locateInSequence`,
 * the same mapping the preview plays and Split cuts by, so speed segments
 * and pauses (#138) are accounted for: inside a pause the instant is the
 * held frame. Null, as for Split (`splitTargetAt`):
 *
 * - on an empty timeline, over a still or slate (it has no source to trim);
 * - inside a transition overlap, where two clips play and trimming the
 *   outgoing one would re-clamp the transition;
 * - on the entry's own edge — the instant *is* its In (or Out), so there
 *   is nothing to cut;
 * - where the kept part would be shorter than `MIN_TRIM_LENGTH`, the Trim
 *   window's floor.
 *
 * The instant is kept to the millisecond, as the Trim window keeps its
 * clamps and the fields show them (`trim.ts`), so a playhead stepped by
 * 0.1 s trims at 4.05, not at 4.0500000000000007.
 */
export function playheadTrimAt(
  state: TimelineState,
  sequenceTime: number,
  edge: 'start' | 'end',
): PlayheadTrim | null {
  const location = locateInSequence(state, sequenceTime)
  if (location === null || location.transition !== undefined) return null
  const { entry } = location
  if (isStillEntry(entry)) return null
  const at = trimTime(location.sourceTime, entry.duration)
  if (!isSplittablePoint(entry, at)) return null
  const trim =
    edge === 'start'
      ? { entryId: entry.id, inPoint: at, outPoint: entry.outPoint }
      : { entryId: entry.id, inPoint: entry.inPoint, outPoint: at }
  // The tolerance absorbs float noise: 4.1 - 4 is 0.0999999999999996.
  return trim.outPoint - trim.inPoint < MIN_TRIM_LENGTH - 1e-9 ? null : trim
}

/** Where an audio track stands at one timeline position (#103). */
export interface AudioTrackPlayback {
  /** Whether the track's audible window covers this position. */
  shouldPlay: boolean
  /**
   * Time within the source clip, in seconds, clamped into
   * [inPoint, outPoint]: before the window it is the in-point (where playback
   * would start), past the window the out-point.
   */
  sourceTime: number
}

/**
 * Maps a timeline position to one audio track's playback state — the audio
 * counterpart of locateInSequence. The audible window is
 * [offset, offset + trimmedLength): a position exactly on the window's end
 * does not play, mirroring how a hard-cut boundary resolves to the *next*
 * entry rather than replaying the previous one's last instant.
 *
 * The mapping is pure and sequence-agnostic: a track outlasting the video
 * sequence (the silent tail allowed by #102) still maps to shouldPlay inside
 * its whole window. Preview playback, however, only ever publishes positions
 * within [0, totalDuration] — it is driven by the video elements' clocks — so
 * a tail past the video sequence's end is not audible in preview. Whether
 * export renders the tail is #105's decision.
 */
export function audioTrackPlaybackAt(track: AudioTrack, sequenceTime: number): AudioTrackPlayback {
  const length = effectiveDuration(track)
  if (sequenceTime < track.offset) return { shouldPlay: false, sourceTime: track.inPoint }
  if (sequenceTime >= track.offset + length) {
    return { shouldPlay: false, sourceTime: track.outPoint }
  }
  return { shouldPlay: true, sourceTime: track.inPoint + (sequenceTime - track.offset) }
}

/**
 * Where an overlay stands at one timeline position (#700): the audio
 * track's answer (`AudioTrackPlayback`), plus the rate its source advances
 * at and — inside a pause — the plateau being held, both from the overlay's
 * own speed segments and pauses.
 */
export interface VideoOverlayPlayback extends AudioTrackPlayback {
  /**
   * The playback rate the overlay's source advances at here: the speed
   * segment's factor, 1 outside every segment (and outside the window), 0
   * on a pause plateau (see `remapPlaybackAt`).
   */
  rate: number
  /** True on a pause plateau: the element freezes on `sourceTime`. */
  holding: boolean
}

/**
 * Maps a timeline position to one overlay's playback state (#700) — the
 * overlay's counterpart of `audioTrackPlaybackAt`, which overlays used
 * structurally until they could carry remaps. The window is
 * [offset, offset + overlayOutputDuration): half-open, as a track's is.
 * Inside it the source instant is `remapPlaybackAt`'s, the rule a remapped
 * entry plays by. With no remaps every field but the two new ones is
 * exactly `audioTrackPlaybackAt`'s, so a remap-free overlay plays as it
 * always did. Audio tracks keep `audioTrackPlaybackAt`: they carry no
 * remaps, and that helper is deliberately left untouched.
 */
export function videoOverlayPlaybackAt(
  overlay: Pick<VideoOverlay, 'offset' | 'inPoint' | 'outPoint' | 'remaps'>,
  sequenceTime: number,
): VideoOverlayPlayback {
  const remaps = overlay.remaps
  if (remaps === undefined || remaps.length === 0) {
    const { shouldPlay, sourceTime } = audioTrackPlaybackAt(overlay as AudioTrack, sequenceTime)
    return { shouldPlay, sourceTime, rate: 1, holding: false }
  }
  const length = overlayOutputDuration(overlay)
  if (sequenceTime < overlay.offset) {
    return { shouldPlay: false, sourceTime: overlay.inPoint, rate: 1, holding: false }
  }
  if (sequenceTime >= overlay.offset + length) {
    return { shouldPlay: false, sourceTime: overlay.outPoint, rate: 1, holding: false }
  }
  const played = remapPlaybackAt(
    overlay.outPoint - overlay.inPoint,
    remaps,
    sequenceTime - overlay.offset,
  )
  return {
    shouldPlay: true,
    sourceTime: overlay.inPoint + played.sourceTime,
    rate: played.rate,
    holding: played.hold !== null,
  }
}
