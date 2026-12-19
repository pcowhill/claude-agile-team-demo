import type { LibraryClip } from './mediaLibrary'
import type { AudioTrack, TimelineAction, TimelineEntry } from './timeline'
import { audioTrackFromClip, effectiveDuration, entryFromClip } from './timeline'
import type { TrackBlock, TrackKind } from './trackLayout'
import type { VideoOverlay } from './videoOverlay'
import { imageOverlayFromClip, overlayOutputDuration, videoOverlayFromClip } from './videoOverlay'

/**
 * Media dragged from the Media library onto the graphical Timeline (#1144,
 * from the customer's #1135: "Drag media directly from the Media Library
 * onto the Timeline"). Which tracks take which clips, where a drop lands,
 * and the one edit it makes: the library's own Add routes, given a place.
 */

/**
 * The drag's own data type: the dragged clips' ids. A page cannot read a
 * drag's data until the drop, so the Timeline learns what is dragged from
 * App's state, and this type is what marks the drag as the library's,
 * never the page's drop-files-anywhere target's `Files`.
 */
export const LIBRARY_CLIPS_TYPE = 'application/x-video-editor-clips'

/** The tracks a library clip can be dropped on. */
export type MediaDropTrack = 'video' | 'overlays' | 'audio'

/** What each track takes: the sequence and the overlays a picture, the audio track sound. */
const TAKES: Readonly<Record<MediaDropTrack, readonly LibraryClip['kind'][]>> = {
  video: ['video', 'image'],
  overlays: ['video', 'image'],
  audio: ['audio'],
}

/**
 * Whether `clips` can be dropped on `track`: every one of them, since the
 * drop adds them together or not at all. A clip the track cannot take (an
 * audio clip on the Video track) makes the whole drop a no-op, with no
 * marker, so a drop never adds part of what was dragged.
 */
export function canDropOn(track: TrackKind, clips: readonly Pick<LibraryClip, 'kind'>[]): track is MediaDropTrack {
  if (!(track in TAKES) || clips.length === 0) return false
  const takes = TAKES[track as MediaDropTrack]
  return clips.every((clip) => takes.includes(clip.kind))
}

/**
 * The sequence index a drop at `time` on the Video track lands at: the
 * boundary nearest the drop point, so before every block whose middle lies
 * after it. The same rule a dragged block's reorder uses (`reorderIndex`).
 */
export function sequenceDropIndex(lane: readonly TrackBlock[], time: number): number {
  return lane.filter((block) => (block.start + block.end) / 2 < time).length
}

/**
 * Where the drop marker stands for index `at` on the Video track: the start
 * of the first block for index 0 (0 on an empty sequence), and otherwise
 * the end of the block the clips would follow.
 */
export function sequenceDropTime(lane: readonly TrackBlock[], at: number): number {
  if (at <= 0 || lane.length === 0) return lane[0]?.start ?? 0
  return lane[Math.min(at, lane.length) - 1].end
}

/**
 * A drop's time on the Overlays or Audio track: where it was dropped,
 * never before the sequence's start, and rounded to the millisecond, as a
 * dragged block's start is (`retimedStart`).
 */
export function dropStart(time: number): number {
  return Number.isFinite(time) ? Math.max(0, Math.round(time * 1000) / 1000) : 0
}

/** Where a drop lands: a sequence index on the Video track, a start time on the others. */
export type MediaDrop = { track: 'video'; at: number } | { track: 'overlays' | 'audio'; start: number }

/**
 * The one edit a drop makes (#1144), through `clips-added`, so one Undo
 * step takes back the whole drop: the clips as the library's Add would
 * make them, in the order given (the library's), placed where they were
 * dropped. On the Video track they join the sequence together at the
 * drop's index. On the Overlays and Audio tracks the first starts at the
 * drop's time and each of the others where the one before it ends, so
 * several dropped together play one after another, as they would in the
 * sequence. Null when the track does not take them.
 */
export function mediaDropAction(
  clips: readonly LibraryClip[],
  drop: MediaDrop,
  options: { stillDuration: number; newId: () => string },
): Extract<TimelineAction, { type: 'clips-added' }> | null {
  if (!canDropOn(drop.track, clips)) return null
  const { stillDuration, newId } = options
  if (drop.track === 'video') {
    const entries: TimelineEntry[] = clips.map((clip) => entryFromClip(clip, newId(), stillDuration))
    return { type: 'clips-added', entries, audioTracks: [], at: drop.at }
  }
  let start = drop.start
  if (drop.track === 'audio') {
    const audioTracks: AudioTrack[] = clips.map((clip) => {
      const track = audioTrackFromClip(clip, newId(), start)
      start = dropStart(start + effectiveDuration(track))
      return track
    })
    return { type: 'clips-added', entries: [], audioTracks }
  }
  const videoOverlays: VideoOverlay[] = clips.map((clip) => {
    const overlay =
      clip.kind === 'image'
        ? imageOverlayFromClip(clip, newId(), start, stillDuration)
        : videoOverlayFromClip(clip, newId(), start)
    start = dropStart(start + overlayOutputDuration(overlay))
    return overlay
  })
  return { type: 'clips-added', entries: [], audioTracks: [], videoOverlays }
}
