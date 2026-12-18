import { audioTracksOf, shapeGroupsOf, textsOf, videoOverlaysOf } from './timeline'
import type { TimelineAction, TimelineState } from './timeline'
import type { BlockKind, TrackBlock, TrackModel } from './trackLayout'
import { SNAP_PIXELS } from './transport'
import { isImageOverlay, overlayPlacementOf } from './videoOverlay'

/**
 * Dragging blocks on the graphical Timeline (#1141, part 1 of 3). Pure:
 * where a dragged block would land, and the one reducer action that puts
 * it there, so a drag is one Undo step and the Timeline List, the
 * Inspector and the Preview see it at once, because they read the same
 * state.
 *
 * A sequence block (a clip, a still or a slate) is dragged along the Video
 * track to **reorder** the sequence, which stays gapless: the others close
 * up around it. Every other block is dragged sideways to **retime** it:
 * its start moves by the drag, and its lane follows from its new time.
 */

/**
 * How far, in px, the pointer must move with the button held before a
 * press becomes a drag. Below it the press stays a click, so a click still
 * selects and a double-click still opens the Inspector (#1140) on a hand
 * that is not perfectly still.
 */
export const DRAG_THRESHOLD_PX = 4

/** The block kinds that are sequence entries, which a drag reorders rather than retimes. */
const SEQUENCE_KINDS: ReadonlySet<BlockKind> = new Set<BlockKind>(['video', 'image', 'slate'])

export function isSequenceBlock(kind: BlockKind): boolean {
  return SEQUENCE_KINDS.has(kind)
}

/**
 * The index in the sequence a block of `lane` (the Video track's one lane,
 * in sequence order) lands at when dragged `delta` seconds from where it
 * is. Its middle is compared with the middles of the other blocks: it goes
 * after every one whose middle it has passed. So it changes places with a
 * neighbour once it is more than halfway across it, as in Premiere's and
 * CapCut's insert drags. Its own index when it has not passed any, and -1
 * for an id the lane does not hold.
 */
export function reorderIndex(lane: readonly TrackBlock[], id: string, delta: number): number {
  const dragged = lane.find((block) => block.id === id)
  if (dragged === undefined) return -1
  const middle = (dragged.start + dragged.end) / 2 + delta
  return lane.filter((block) => block.id !== id && (block.start + block.end) / 2 < middle).length
}

/**
 * Where the drop marker stands for a move to index `to`, in seconds of the
 * sequence as it is drawn before the drop: the boundary between the two
 * blocks the dragged one would land between. The start of the first block
 * for index 0, and otherwise the end of the block it would follow. Null
 * when `to` is the block's own index, since nothing would move.
 */
export function dropMarkerTime(lane: readonly TrackBlock[], id: string, to: number): number | null {
  const from = lane.findIndex((block) => block.id === id)
  if (from === -1 || to === from) return null
  const others = lane.filter((block) => block.id !== id)
  if (to <= 0) return others[0]?.start ?? 0
  return others[Math.min(to, others.length) - 1].end
}

/**
 * A retimed block's new start: moved by `delta` seconds, never before the
 * sequence's start, and rounded to the millisecond, finer than any time
 * field shows, so a drag does not store a start like 2.0347826 s.
 */
export function retimedStart(start: number, delta: number): number {
  return Math.max(0, Math.round((start + delta) * 1000) / 1000)
}

/**
 * How near, in px at the current zoom, a dragged block's edge must come to a
 * snap target to land on it (#1141, part 2): the reach the seek bar's own
 * snapping uses (#391), so snapping feels the same across the app and at
 * every zoom.
 */
export const BLOCK_SNAP_PIXELS = SNAP_PIXELS

/**
 * The times a retimed block's edges snap to: both edges of every other
 * block on every track, the playhead, the chapter markers, and the
 * sequence's start and end. Sorted, without repeats. The dragged block's
 * own edges are left out, so it never snaps to where it already is.
 */
export function snapTargets(model: TrackModel, id: string, playhead: number): number[] {
  const times = new Set<number>([0, model.sequenceEnd, playhead])
  for (const track of model.tracks) {
    for (const lane of track.lanes) {
      for (const block of lane) {
        if (block.id === id) continue
        times.add(block.start)
        times.add(block.end)
      }
    }
  }
  for (const marker of model.markers) times.add(marker.time)
  return [...times].filter((time) => Number.isFinite(time) && time >= 0).sort((a, b) => a - b)
}

/** Where a retimed block starts after a drag, and the target it snapped to, if any. */
export interface SnappedStart {
  start: number
  /** The time one of the block's edges landed on, or null when it did not snap. */
  snappedTo: number | null
}

/**
 * A retimed block's new start with snapping (#1141, part 2). The block,
 * moved by `delta` seconds, snaps whichever of its edges is nearer a target
 * onto that target, when it is within `reach` seconds of it. A start that
 * snaps is the target's time itself, not rounded, so a block snapped to the
 * playhead starts exactly where the playhead is; an end that snaps puts the
 * start the block's length before it. A snap that would start the block
 * before 0 is not taken. Without a snap the start is `retimedStart`'s: the
 * drag's own, clamped at 0 and rounded to the millisecond. A `reach` of 0 or
 * less, or no targets, turns snapping off (the Snap toggle, or Alt held).
 */
export function snappedStart(
  block: Pick<TrackBlock, 'start' | 'end'>,
  delta: number,
  targets: readonly number[],
  reach: number,
): SnappedStart {
  const length = block.end - block.start
  const start = block.start + delta
  const end = block.end + delta
  let best: SnappedStart | null = null
  // Widened by a float's worth, so an edge exactly `reach` away snaps.
  let bestDistance = reach > 0 ? reach + 1e-9 : -1
  for (const target of targets) {
    const edges = [
      { distance: Math.abs(target - start), candidate: target },
      { distance: Math.abs(target - end), candidate: target - length },
    ]
    for (const { distance, candidate } of edges) {
      // Strictly nearer, so on a tie the earlier target and the start edge win.
      if (candidate >= 0 && distance < bestDistance) {
        best = { start: candidate, snappedTo: target }
        bestDistance = distance
      }
    }
  }
  return best ?? { start: retimedStart(block.start, delta), snappedTo: null }
}

/** What a finished drag asks for: a sequence entry moved to an index, or another element given a new start. */
export type BlockDrop =
  | { type: 'reorder'; id: string; to: number }
  | { type: 'retime'; id: string; kind: BlockKind; start: number }

/**
 * The one reducer action a drop dispatches: `entry-moved` for a reorder,
 * and for a retime the action the Timeline List's own start field uses for
 * that kind, with only the start changed. Null when the element is gone, or
 * when the kind is a sequence kind, which is never retimed.
 */
export function blockDropAction(state: TimelineState, drop: BlockDrop): TimelineAction | null {
  if (drop.type === 'reorder') return { type: 'entry-moved', id: drop.id, to: drop.to }
  const offset = drop.start
  switch (drop.kind) {
    case 'audio':
      return audioTracksOf(state).some((track) => track.id === drop.id)
        ? { type: 'audio-track-retimed', id: drop.id, offset }
        : null
    case 'text': {
      const text = textsOf(state).find((each) => each.id === drop.id)
      if (text === undefined) return null
      const { id, ...spec } = text
      return { type: 'text-updated', id, text: { ...spec, offset } }
    }
    case 'shapes': {
      const group = shapeGroupsOf(state).find((each) => each.id === drop.id)
      if (group === undefined) return null
      const { id, ...spec } = group
      return { type: 'shape-group-updated', id, group: { ...spec, offset } }
    }
    case 'video-overlay':
    case 'image-overlay': {
      const overlay = videoOverlaysOf(state).find((each) => each.id === drop.id)
      if (overlay === undefined) return null
      if (isImageOverlay(overlay)) {
        const { duration, x, y, width, height } = overlay
        return { type: 'video-overlay-updated', id: overlay.id, placement: { offset, duration, x, y, width, height } }
      }
      return { type: 'video-overlay-updated', id: overlay.id, placement: { ...overlayPlacementOf(overlay), offset } }
    }
    case 'video':
    case 'image':
    case 'slate':
      return null
  }
}
