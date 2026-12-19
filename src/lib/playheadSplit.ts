import { canSplitElementAt } from './elementSplit'
import {
  audioTrackPlaybackAt,
  entryStartTime,
  locateInSequence,
  splitTargetAt,
  videoOverlayPlaybackAt,
} from './playback'
import type { Selections } from './selection'
import { audioTracksOf, entryOutputDuration, isSplittablePoint, remapsOf, videoOverlaysOf } from './timeline'
import type { TimelineState } from './timeline'
import { isImageOverlay, overlayOutputDuration } from './videoOverlay'

/**
 * Split at the playhead (#1146, step 1): the Timeline panel's **Split**
 * button and the app-wide **S** key. Both cut the selected element at the
 * playhead, or, with nothing selected, the sequence entry under it, through
 * the actions the Split… window and the Preview's razor already dispatch:
 * `entry-split` (#190) for a sequence entry, `element-split` (#826) for an
 * audio track or a video overlay. So the result is the Split window's at
 * the same instant.
 *
 * Where it cannot apply, `playheadSplitAt` says why instead, and nothing is
 * dispatched: the button is disabled with the reason as its tooltip, and
 * the key does nothing.
 */
export type PlayheadSplit =
  | { kind: 'entry'; id: string; atSourceTime: number }
  | { kind: 'audio-track' | 'video-overlay'; id: string; atSourceTime: number }

/**
 * Why there is nothing to split:
 *
 * - `'nothing'`: nothing selected, and no sequence entry under the playhead
 *   (an empty sequence);
 * - `'several'`: more than one element selected;
 * - `'unsplittable'`: a text overlay or a shape group, which have no split
 *   action (the Timeline List offers none for them either);
 * - `'image'`: an image overlay, which has no source to cut (#826);
 * - `'outside'`: the playhead is not over the selected element;
 * - `'edge'`: the playhead is on the element's start or end, where one part
 *   would be empty (`isSplittablePoint`, `canSplitElementAt`);
 * - `'transition'`: the playhead is inside a transition's overlap, where
 *   the Preview's razor refuses too (`splitTargetAt`).
 */
export type PlayheadSplitRefusal = 'nothing' | 'several' | 'unsplittable' | 'image' | 'outside' | 'edge' | 'transition'

export type PlayheadSplitResult = { split: PlayheadSplit } | { refusal: PlayheadSplitRefusal }

/** The button's tooltip for each refusal: why it is disabled. */
export const PLAYHEAD_SPLIT_REFUSALS: Readonly<Record<PlayheadSplitRefusal, string>> = {
  nothing: 'Nothing to split: add a clip to the video first',
  several: 'Select one element to split it',
  unsplittable: 'Text and shape groups cannot be split',
  image: 'An image overlay cannot be split',
  outside: 'Move the playhead over the selected element to split it',
  edge: 'The playhead is on an edge, where there is nothing to split',
  transition: 'The playhead is inside a transition, where a clip cannot be split',
}

/** Where a track or an overlay stands against the playhead: before, on, or after its window. */
function elementSplit(
  kind: 'audio-track' | 'video-overlay',
  element: { id: string; offset: number; inPoint: number; outPoint: number },
  length: number,
  sourceTime: number,
  time: number,
): PlayheadSplitResult {
  if (time < element.offset || time > element.offset + length) return { refusal: 'outside' }
  if (time === element.offset + length || !canSplitElementAt(element, sourceTime)) return { refusal: 'edge' }
  return { split: { kind, id: element.id, atSourceTime: sourceTime } }
}

/**
 * What Split at the playhead cuts at `time` (seconds of the sequence) with
 * `selections` selected, or why it cuts nothing (see the types above).
 */
export function playheadSplitAt(state: TimelineState, selections: Selections, time: number): PlayheadSplitResult {
  if (selections.length > 1) return { refusal: 'several' }
  if (selections.length === 0) {
    const target = splitTargetAt(state, time)
    if (target !== null) return { split: { kind: 'entry', id: target.entryId, atSourceTime: target.atSourceTime } }
    const location = locateInSequence(state, time)
    if (location === null) return { refusal: 'nothing' }
    return { refusal: location.transition !== undefined ? 'transition' : 'edge' }
  }
  const { kind, id } = selections[0]
  switch (kind) {
    case 'text':
    case 'shape-group':
      return { refusal: 'unsplittable' }
    case 'audio-track': {
      const track = audioTracksOf(state).find((each) => each.id === id)
      if (track === undefined) return { refusal: 'nothing' }
      const { sourceTime } = audioTrackPlaybackAt(track, time)
      return elementSplit('audio-track', track, track.outPoint - track.inPoint, sourceTime, time)
    }
    case 'video-overlay': {
      const overlay = videoOverlaysOf(state).find((each) => each.id === id)
      if (overlay === undefined) return { refusal: 'nothing' }
      if (isImageOverlay(overlay)) return { refusal: 'image' }
      const { sourceTime } = videoOverlayPlaybackAt(overlay, time)
      return elementSplit('video-overlay', overlay, overlayOutputDuration(overlay), sourceTime, time)
    }
    case 'entry': {
      const index = state.entries.findIndex((entry) => entry.id === id)
      if (index === -1) return { refusal: 'nothing' }
      const location = locateInSequence(state, time)
      if (location !== null && location.entry.id === id) {
        if (location.transition !== undefined) return { refusal: 'transition' }
        if (!isSplittablePoint(location.entry, location.sourceTime)) return { refusal: 'edge' }
        return { split: { kind: 'entry', id, atSourceTime: location.sourceTime } }
      }
      // Under the incoming half of a transition, the outgoing entry is the
      // one located; the selected one is under the playhead all the same.
      if (location?.transition?.entry.id === id) return { refusal: 'transition' }
      const start = entryStartTime(state, index)
      const end = start + entryOutputDuration(state.entries[index], remapsOf(state))
      return { refusal: time >= start && time <= end ? 'edge' : 'outside' }
    }
  }
}
