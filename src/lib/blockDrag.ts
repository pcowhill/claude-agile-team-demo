import { remappedDuration, sourceTimeAtOutput } from './remap'
import type { RemapSpec } from './remap'
import { selectionOfBlock } from './selection'
import {
  audioTracksOf,
  isStillEntry,
  remapsForEntry,
  retimeActionOf,
  shapeGroupsOf,
  textsOf,
  timelineReducer,
  videoOverlaysOf,
  withRunAt,
} from './timeline'
import type { TimelineAction, TimelineState } from './timeline'
import { trackModel } from './trackLayout'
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
 *
 * When several selected blocks move with it (#1145, step 4b), `moving`
 * holds them all, the dragged one included. The index is then among the
 * blocks that are not moving, which is where the run of them lands
 * (`withRunAt`).
 */
export function reorderIndex(
  lane: readonly TrackBlock[],
  id: string,
  delta: number,
  moving: ReadonlySet<string> = new Set([id]),
): number {
  const dragged = lane.find((block) => block.id === id)
  if (dragged === undefined) return -1
  const middle = (dragged.start + dragged.end) / 2 + delta
  return lane.filter((block) => block.id !== id && !moving.has(block.id) && (block.start + block.end) / 2 < middle).length
}

/**
 * Where the drop marker stands for a move to index `to`, in seconds of the
 * sequence as it is drawn before the drop: the boundary between the two
 * blocks the dragged one would land between. The start of the first block
 * for index 0, and otherwise the end of the block it would follow. Null
 * when the move would leave the order as it is, since nothing would move.
 * With several blocks moving (`moving`, #1145, step 4b), `to` is among the
 * blocks that stay, and the marker stands between the two of them the run
 * lands between.
 */
export function dropMarkerTime(
  lane: readonly TrackBlock[],
  id: string,
  to: number,
  moving: ReadonlySet<string> = new Set([id]),
): number | null {
  if (!lane.some((block) => block.id === id)) return null
  const run = lane.filter((block) => block.id === id || moving.has(block.id)).map((block) => block.id)
  if (withRunAt(lane, run, to) === null) return null
  const others = lane.filter((block) => !run.includes(block.id))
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
 * own edges are left out, so it never snaps to where it already is. So are
 * the edges of the blocks dragged with it (#1145, step 4a), when `id` is
 * the set of every block the drag moves: they move by as much as it does.
 */
export function snapTargets(model: TrackModel, id: string | ReadonlySet<string>, playhead: number): number[] {
  const moving = typeof id === 'string' ? new Set([id]) : id
  const times = new Set<number>([0, model.sequenceEnd, playhead])
  for (const track of model.tracks) {
    for (const lane of track.lanes) {
      for (const block of lane) {
        if (moving.has(block.id)) continue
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

/** Where the blocks dragged together land (#1145, step 4a), and the target the dragged one snapped to, if any. */
export interface GroupRetime {
  /** Each moved block's new start, by id, in the order the group was given. */
  starts: ReadonlyMap<string, number>
  snappedTo: number | null
}

/**
 * Several selected blocks dragged by one of them (#1145, step 4a): every
 * block of `group` moves by as much as `dragged` does, where `snapped` (its
 * own drag, snapped or not) puts it, so their spacing is kept. The group
 * stops when its earliest block reaches the sequence's start: no block goes
 * before 0, and a snap that would take one there is not taken. The dragged
 * block's start is `snapped`'s exactly, so it lands on what it snapped to;
 * the others are rounded to the millisecond, as `retimedStart` rounds a
 * lone block. `group` holds `dragged` too.
 */
export function groupRetime(
  dragged: Pick<TrackBlock, 'id' | 'start'>,
  group: readonly Pick<TrackBlock, 'id' | 'start'>[],
  snapped: SnappedStart,
): GroupRetime {
  const earliest = Math.min(dragged.start, ...group.map((block) => block.start))
  const wanted = snapped.start - dragged.start
  const clamped = wanted < -earliest
  const shift = clamped ? -earliest : wanted
  const starts = new Map<string, number>()
  for (const block of group) {
    starts.set(
      block.id,
      block.id === dragged.id && !clamped ? snapped.start : Math.max(0, Math.round((block.start + shift) * 1000) / 1000),
    )
  }
  return { starts, snappedTo: clamped ? null : snapped.snappedTo }
}

/**
 * Dragging a block's edge (#1142). Part 1 covers the elements whose length
 * is one number, a duration: a still, a slate, an image overlay, a text
 * overlay and a shape group. Part 2 covers the clips with a source, whose
 * edges move In and Out (`sourceTrimForLength`): a video entry (2a), and a
 * video overlay and an audio track (2b), whose start edge moves their start
 * with their In.
 */
export type BlockEdge = 'start' | 'end'

/**
 * The shortest a dragged edge leaves an element, in seconds: the minimum
 * the Timeline List's and the Inspector's *Shows for* fields take, so a
 * drag never makes a length those fields would refuse.
 */
export const MIN_EDGE_DURATION = 0.1

/** A block's extent after an edge drag, and the target its edge snapped to, if any. */
export interface ResizedBlock {
  start: number
  end: number
  /**
   * `end - start`, kept to the millisecond when the edge did not snap, so
   * float noise does not store a length like 0.09999999999999964 s.
   */
  duration: number
  /** The time the dragged edge (or, on the Video track, the moving end) landed on, or null when it did not snap. */
  snappedTo: number | null
}

const toMillisecond = (seconds: number) => Math.round(seconds * 1000) / 1000

/**
 * Where a block's edges are after its `edge` is dragged `delta` seconds
 * (#1142, part 1).
 *
 * - **Text, shapes or an image overlay.** The start edge moves the start
 *   and keeps the end. The end edge moves the end and keeps the start.
 * - **A still or a slate** sits in the gapless sequence, so it keeps its
 *   start, and only its length changes. Dragging the end edge right
 *   lengthens it. Dragging the start edge left lengthens it. Either way,
 *   the entries after it ripple when it is dropped. The moving end is what
 *   snaps.
 *
 * The length is never under `shortest` (MIN_EDGE_DURATION, or for a clip
 * with pauses `edgeShortest`), nor over `longest` (a clip's source bound,
 * from `edgeLongest`), and the start never goes
 * before 0. When the moving edge comes within `reach` seconds of a target,
 * it lands exactly on that target, unrounded, unless that would break one
 * of those bounds. Otherwise the new times are rounded to the millisecond,
 * as `retimedStart` rounds a retimed start. A `reach` of 0 turns snapping
 * off.
 */
export function resizedBlock(
  block: Pick<TrackBlock, 'kind' | 'start' | 'end'>,
  edge: BlockEdge,
  delta: number,
  targets: readonly number[],
  reach: number,
  longest = Infinity,
  shortest = MIN_EDGE_DURATION,
): ResizedBlock {
  const { start, end } = block
  const sequence = isSequenceBlock(block.kind)
  // The time the moving edge is dragged to, and its bounds.
  const movesStart = edge === 'start' && !sequence
  const dragged = movesStart ? start + delta : sequence && edge === 'start' ? end - delta : end + delta
  // A start edge moving left lengthens the block: no further than `longest`
  // allows (a clip's In at 0, part 2b), nor before 0.
  const lowest = movesStart ? Math.min(start, Math.max(0, end - longest)) : start + shortest
  const highest = movesStart ? end - shortest : start + Math.max(longest, shortest)
  const place = (time: number, snappedTo: number | null): ResizedBlock => {
    const [from, to] = movesStart ? [time, end] : [start, time]
    return { start: from, end: to, duration: snappedTo === null ? toMillisecond(to - from) : to - from, snappedTo }
  }
  let best: ResizedBlock | null = null
  // Widened by a float's worth, so a target exactly `reach` away snaps.
  let bestDistance = reach > 0 ? reach + 1e-9 : -1
  for (const target of targets) {
    const distance = Math.abs(target - dragged)
    // Strictly nearer, so on a tie the earlier target wins.
    if (target >= lowest - 1e-9 && target <= highest + 1e-9 && distance < bestDistance) {
      best = place(target, target)
      bestDistance = distance
    }
  }
  if (best !== null) return best
  return place(Math.min(Math.max(toMillisecond(dragged), toMillisecond(lowest)), toMillisecond(highest)), null)
}

/**
 * The times a dragged edge snaps to: `snapTargets`'s, less the ones that
 * move with the drag. Dragging a sequence block's edge ripples every entry
 * after it and the sequence's end, so their edges are left out.
 */
export function edgeSnapTargets(model: TrackModel, id: string, playhead: number): number[] {
  const video = model.tracks.find((track) => track.kind === 'video')?.lanes[0] ?? []
  const at = video.findIndex((block) => block.id === id)
  if (at === -1) return snapTargets(model, id, playhead)
  const rippled = new Set(video.slice(at + 1).map((block) => block.id))
  const times = new Set<number>([0, playhead])
  for (const track of model.tracks) {
    for (const lane of track.lanes) {
      for (const block of lane) {
        if (block.id === id || rippled.has(block.id)) continue
        times.add(block.start)
        times.add(block.end)
      }
    }
  }
  for (const marker of model.markers) times.add(marker.time)
  return [...times].filter((time) => Number.isFinite(time) && time >= 0).sort((a, b) => a - b)
}

/** What a finished drag asks for: a sequence entry moved to an index, or another element given a new start. */
export type BlockDrop =
  | { type: 'reorder'; id: string; to: number }
  | { type: 'retime'; id: string; kind: BlockKind; start: number }
  /** Several selected blocks dragged together (#1145, step 4a): each one's new start. */
  | { type: 'retime-many'; moves: readonly { id: string; kind: BlockKind; start: number }[] }
  /**
   * Several selected blocks dragged by a clip (#1145, step 4b): the
   * sequence blocks in `ids` land as one run at index `to` of the ones not
   * moving, and the blocks in `follow` (texts, shape groups, overlays and
   * tracks) move by as much as the dragged clip, `id`, does.
   */
  | {
      type: 'reorder-many'
      id: string
      ids: readonly string[]
      to: number
      follow: readonly { id: string; kind: BlockKind }[]
    }
  /** An edge dragged (#1142): the element's new start and duration, and which edge moved. */
  | { type: 'resize'; id: string; kind: BlockKind; edge: BlockEdge; start: number; duration: number }

/**
 * The one reducer action a drop dispatches: `entry-moved` for a reorder,
 * and for a retime the action the Timeline List's own start field uses for
 * that kind, with only the start changed (`retimeActionOf`). Null when the
 * element is gone, or when the kind is a sequence kind, which is never
 * retimed. Several blocks dragged together (#1145, step 4a) ask for one
 * `elements-retimed`, which folds those same actions, and several dragged
 * by a clip (step 4b) for one `entries-moved`. An edge drag
 * (#1142) asks for the action the element's *Shows for* field uses.
 */
export function blockDropAction(state: TimelineState, drop: BlockDrop): TimelineAction | null {
  if (drop.type === 'reorder') return { type: 'entry-moved', id: drop.id, to: drop.to }
  if (drop.type === 'reorder-many') return reorderManyAction(state, drop)
  if (drop.type === 'resize') return resizeAction(state, drop)
  if (drop.type === 'retime-many') {
    // One action for the whole drag, so one Undo step. Sequence blocks are
    // never retimed, and a group that moves nothing asks for nothing.
    const moves = drop.moves
      .filter((move) => !isSequenceBlock(move.kind))
      .map((move) => ({ kind: selectionOfBlock(move.kind, move.id).kind, id: move.id, offset: move.start }))
    return moves.length === 0 ? null : { type: 'elements-retimed', moves }
  }
  if (isSequenceBlock(drop.kind)) return null
  return retimeActionOf(state, selectionOfBlock(drop.kind, drop.id).kind, drop.id, drop.start)
}

/**
 * The one action several blocks dragged by a clip dispatch (#1145, step
 * 4b): `entries-moved`, which puts the clips in place as one run and gives
 * each block that follows them its new start. A follower moves by as much
 * as the dragged clip's start does once the run is in place, and stops at
 * the sequence's start, as a lone block does (`retimedStart`). Null when
 * nothing would move.
 */
function reorderManyAction(state: TimelineState, drop: Extract<BlockDrop, { type: 'reorder-many' }>): TimelineAction | null {
  const ids = drop.ids.filter((id) => state.entries.some((entry) => entry.id === id))
  if (!Number.isInteger(drop.to) || withRunAt(state.entries, ids, drop.to) === null) return null
  const before = trackModel(state)
  const reordered = timelineReducer(state, { type: 'entries-moved', ids, to: drop.to, retimes: [] })
  const startIn = (model: TrackModel, id: string) =>
    model.tracks.flatMap((track) => track.lanes.flat()).find((block) => block.id === id)?.start
  const from = startIn(before, drop.id)
  const to = startIn(trackModel(reordered), drop.id)
  const shift = from === undefined || to === undefined ? 0 : to - from
  const retimes = drop.follow.flatMap((follower) => {
    const start = isSequenceBlock(follower.kind) ? undefined : startIn(before, follower.id)
    if (start === undefined) return []
    const offset = retimedStart(start, shift)
    return offset === start ? [] : [{ kind: selectionOfBlock(follower.kind, follower.id).kind, id: follower.id, offset }]
  })
  return { type: 'entries-moved', ids, to: drop.to, retimes }
}

/**
 * The one action an edge drag dispatches (#1142): the start and duration
 * through the action the element's own fields use, and for a still or a
 * slate `still-duration-set`, whose entries after it then ripple. A video
 * entry (part 2a) is retrimmed with `entry-trimmed`, as its In and Out
 * fields do, and the entries after it ripple too. A video overlay and an
 * audio track (part 2b) take their start with their In and Out, in
 * `video-overlay-updated` and in `audio-track-trimmed` with its `offset`.
 * Null for an element that is gone.
 */
function resizeAction(state: TimelineState, drop: Extract<BlockDrop, { type: 'resize' }>): TimelineAction | null {
  const { start: offset, duration } = drop
  switch (drop.kind) {
    case 'image':
    case 'slate':
      return state.entries.some((entry) => entry.id === drop.id) ? { type: 'still-duration-set', id: drop.id, duration } : null
    case 'text': {
      const text = textsOf(state).find((each) => each.id === drop.id)
      if (text === undefined) return null
      const { id, ...spec } = text
      return { type: 'text-updated', id, text: { ...spec, offset, duration } }
    }
    case 'shapes': {
      const group = shapeGroupsOf(state).find((each) => each.id === drop.id)
      if (group === undefined) return null
      const { id, ...spec } = group
      return { type: 'shape-group-updated', id, group: { ...spec, offset, duration } }
    }
    case 'image-overlay': {
      const overlay = videoOverlaysOf(state).find((each) => each.id === drop.id)
      if (overlay === undefined || !isImageOverlay(overlay)) return null
      const { x, y, width, height } = overlay
      return { type: 'video-overlay-updated', id: overlay.id, placement: { offset, duration, x, y, width, height } }
    }
    case 'video': {
      const trim = sourceTrimForLength(state, drop.id, 'video', drop.edge, duration)
      return trim === null ? null : { type: 'entry-trimmed', id: drop.id, ...trim }
    }
    case 'video-overlay': {
      // The start, In and Out in one placement, so one Undo step (part 2b).
      const overlay = videoOverlaysOf(state).find((each) => each.id === drop.id)
      const trim = sourceTrimForLength(state, drop.id, 'video-overlay', drop.edge, duration)
      if (overlay === undefined || trim === null) return null
      return { type: 'video-overlay-updated', id: overlay.id, placement: { ...overlayPlacementOf(overlay), offset, ...trim } }
    }
    case 'audio': {
      // The start and the trim in one action, so one Undo step (part 2b).
      const trim = sourceTrimForLength(state, drop.id, 'audio', drop.edge, duration)
      return trim === null ? null : { type: 'audio-track-trimmed', id: drop.id, offset, ...trim }
    }
  }
}

/** A block's or a transition's place on the Video track, in seconds. */
export interface SequenceExtent {
  start: number
  end: number
}

/** Where a resize drop leaves the Video track: each sequence block's extent by id, each transition's by `transitionKey`. */
export interface SequenceAfterDrop {
  blocks: Map<string, SequenceExtent>
  transitions: Map<string, SequenceExtent>
}

/** The key `SequenceAfterDrop.transitions` files a transition under: the ids of the blocks it joins. */
export const transitionKey = (transition: { beforeId: string; afterId: string }) =>
  `${transition.beforeId}-${transition.afterId}`

/**
 * Where an edge drag of a still, a slate or a video clip will leave the
 * Video track (#1174), read from the model of the state the drop produces.
 * The drop re-clamps the transitions beside the block (`withEffects`), so
 * a block dragged shorter than a transition beside it moves the blocks
 * after it, or its own start, by more than its change in length. Reading
 * the result rather than predicting it is exact by construction. Null for
 * a kind outside the sequence, or a drop that asks for nothing.
 */
export function sequenceAfterResize(
  state: TimelineState,
  drop: Extract<BlockDrop, { type: 'resize' }>,
): SequenceAfterDrop | null {
  if (!isSequenceBlock(drop.kind)) return null
  const action = blockDropAction(state, drop)
  if (action === null) return null
  const model = trackModel(timelineReducer(state, action))
  const video = model.tracks.find((track) => track.kind === 'video')?.lanes[0] ?? []
  return {
    blocks: new Map(video.map((block) => [block.id, { start: block.start, end: block.end }])),
    transitions: new Map(model.transitions.map((transition) => [transitionKey(transition), { start: transition.start, end: transition.end }])),
  }
}

/**
 * What an edge drag needs to know of a clip with a source: its trim, the
 * source's length, and its speed segments and pauses, which sit at seconds
 * into the trimmed range for an entry and an overlay alike (`remap.ts`). An
 * audio track has none. Undefined when `id` is not a clip of `kind`, or is
 * gone.
 */
interface SourceTrim {
  inPoint: number
  outPoint: number
  /** The source's length, in seconds. */
  sourceLength: number
  remaps: readonly RemapSpec[]
}

function sourceTrimOf(state: TimelineState, id: string, kind: BlockKind): SourceTrim | undefined {
  switch (kind) {
    case 'video': {
      const entry = state.entries.find((each) => each.id === id)
      if (entry === undefined || isStillEntry(entry)) return undefined
      return { inPoint: entry.inPoint, outPoint: entry.outPoint, sourceLength: entry.duration, remaps: remapsForEntry(state, id) }
    }
    case 'video-overlay': {
      const overlay = videoOverlaysOf(state).find((each) => each.id === id)
      if (overlay === undefined || isImageOverlay(overlay)) return undefined
      return { inPoint: overlay.inPoint, outPoint: overlay.outPoint, sourceLength: overlay.duration, remaps: overlay.remaps ?? [] }
    }
    case 'audio': {
      const track = audioTracksOf(state).find((each) => each.id === id)
      if (track === undefined) return undefined
      return { inPoint: track.inPoint, outPoint: track.outPoint, sourceLength: track.duration, remaps: [] }
    }
    default:
      return undefined
  }
}

/**
 * The longest a block can be made by dragging its `edge` (#1142, part 2),
 * in output seconds. For a clip with a source, that is Out moved to the end
 * of the source, or In moved back to its start. Infinity for every other
 * kind, whose length has no source to run out of.
 *
 * Speed segments and pauses sit at seconds into the trimmed range, and keep
 * those places when the clip is retrimmed (`remap.ts`). So what plays
 * beyond the last of them plays at normal speed, and the remapped duration
 * of the longest trimmed range is the longest output.
 */
export function edgeLongest(state: TimelineState, id: string, kind: BlockKind, edge: BlockEdge): number {
  const clip = sourceTrimOf(state, id, kind)
  if (clip === undefined) return Infinity
  const trimmed = edge === 'end' ? clip.sourceLength - clip.inPoint : clip.outPoint
  return remappedDuration(trimmed, clip.remaps)
}

/** The pauses' holds in `effects`: output that no trim removes, as a pause keeps its hold (`clampRemap`). */
function pauseHolds(effects: readonly RemapSpec[]): number {
  return effects.reduce((sum, effect) => (effect.kind === 'pause' ? sum + effect.hold : sum), 0)
}

/**
 * The shortest a block can be made by dragging an edge (#1142, part 2), in
 * output seconds: MIN_EDGE_DURATION, and for a clip with pauses (a video
 * entry or a video overlay) their holds on top. A pause keeps its hold
 * however short the range around it gets (`clampRemap` moves it to the
 * range's end), so no trim plays for less. Never more than the block's
 * length now, so a drag never lengthens it.
 */
export function edgeShortest(state: TimelineState, id: string, kind: BlockKind): number {
  const clip = sourceTrimOf(state, id, kind)
  if (clip === undefined) return MIN_EDGE_DURATION
  const now = remappedDuration(clip.outPoint - clip.inPoint, clip.remaps)
  return Math.min(pauseHolds(clip.remaps) + MIN_EDGE_DURATION, now)
}

/**
 * The In and Out that make the clip `id` of `kind` (a video entry, a video
 * overlay or an audio track) last `duration` output seconds with its `edge`
 * dragged (#1142, part 2). The end edge moves Out and keeps In. The start
 * edge moves In and keeps Out. Null when `id` is not a clip of that kind.
 *
 * Both edges solve for the same trimmed length, the one whose remapped
 * duration is `duration`. The clip's speed segments and pauses keep their
 * places in the trimmed range (`remap.ts`), so cutting either end removes
 * output from the end of the remapped range. A longer length plays at
 * normal speed past the last segment. A shorter one is where the output
 * time `duration`, less the pauses' holds, falls in the source through the
 * speed segments alone (`sourceTimeAtOutput`): a pause past the cut is not
 * dropped but moved to the range's end, keeping its hold (`clampRemap`).
 * In stays at 0 or later and Out at the source's length or earlier, which
 * `edgeLongest` has already bounded `duration` to, as `edgeShortest` has
 * bounded it below.
 */
export function sourceTrimForLength(
  state: TimelineState,
  id: string,
  kind: BlockKind,
  edge: BlockEdge,
  duration: number,
): { inPoint: number; outPoint: number } | null {
  const clip = sourceTrimOf(state, id, kind)
  if (clip === undefined) return null
  const { inPoint, outPoint, sourceLength, remaps } = clip
  const trimmed = outPoint - inPoint
  const now = remappedDuration(trimmed, remaps)
  // A pause keeps its hold however short the range gets, so only the speed
  // segments' output is cut: solve for the length without the holds.
  const speeds = remaps.filter((effect) => effect.kind !== 'pause')
  const length =
    duration >= now ? trimmed + (duration - now) : sourceTimeAtOutput(trimmed, speeds, Math.max(duration - pauseHolds(remaps), 0))
  return edge === 'end'
    ? { inPoint, outPoint: Math.min(inPoint + length, sourceLength) }
    : { inPoint: Math.max(outPoint - length, 0), outPoint }
}
