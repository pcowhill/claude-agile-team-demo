import { entryStartTime } from './playback'
import { shapeGroupName } from './shapes'
import {
  audioTracksOf,
  boundaryTransitions,
  effectiveDuration,
  entryOutputDuration,
  isGapEntry,
  isSlateEntry,
  isStillEntry,
  markersOf,
  remapsOf,
  shapeGroupsOf,
  textsOf,
  totalDuration,
  videoOverlaysOf,
} from './timeline'
import type { ChapterMarker, TimelineState } from './timeline'
import { formatMinutesField, type TimeFormat } from './timeFormat'
import { isImageOverlay, overlayOutputDuration } from './videoOverlay'

/**
 * The graphical Timeline panel's model (#1137, step 2 of the customer's
 * #1135; the design is ADR 0009). Pure data: which tracks there are, which
 * blocks sit on which lane of each, where each block starts and ends in
 * sequence time, and where the ruler's ticks fall. The component turns
 * seconds into pixels with one number, `pxPerSecond`, so the same model
 * draws at every zoom.
 *
 * Every time here comes from the code the Timeline List, the preview and
 * the export already use (`entryStartTime`, `entryOutputDuration`,
 * `overlayOutputDuration`, `effectiveDuration`), so a speed change or a
 * transition moves a block exactly where it moves the picture.
 */

/** The tracks, top to bottom: the video in the middle, as Premiere and Resolve put it. */
export const TRACK_KINDS = ['text', 'shapes', 'overlays', 'video', 'audio'] as const

export type TrackKind = (typeof TRACK_KINDS)[number]

/** Each track's header, which also names it to a screen reader. */
export const TRACK_TITLES: Readonly<Record<TrackKind, string>> = {
  text: 'Text',
  shapes: 'Shapes',
  overlays: 'Overlays',
  video: 'Video',
  audio: 'Audio',
}

/**
 * What a block is, which picks its colour: the Timeline List's coverage-bar
 * colour for the same section (#180), so one element reads as one colour in
 * both panels.
 */
export type BlockKind = 'video' | 'image' | 'slate' | 'text' | 'shapes' | 'video-overlay' | 'image-overlay' | 'audio'

/** How a block's kind reads in its accessible name. */
export const BLOCK_KIND_LABELS: Readonly<Record<BlockKind, string>> = {
  video: 'video clip',
  image: 'still',
  slate: 'color slate',
  text: 'text overlay',
  shapes: 'shape group',
  'video-overlay': 'video overlay',
  'image-overlay': 'image overlay',
  audio: 'audio track',
}

export interface TrackBlock {
  /** The element's id: unique across the project. */
  id: string
  kind: BlockKind
  name: string
  /** Sequence time in seconds. */
  start: number
  end: number
  /** A slate's own colour; the other kinds take their colour from `kind`. */
  color?: string
  /**
   * A gap in the sequence (#1147): a slate in every other way (`kind` is
   * 'slate', so it drags and resizes as one), drawn as empty space.
   */
  gap?: true
}

/** How a block reads in its accessible name: its kind's label, or "gap" for a gap (#1147). */
export function blockKindLabel(block: Pick<TrackBlock, 'kind' | 'gap'>): string {
  return block.gap === true ? 'gap' : BLOCK_KIND_LABELS[block.kind]
}

/** Where two sequence entries overlap under a transition (#41). */
export interface TrackTransition {
  /** The outgoing entry's id and the incoming one's. */
  beforeId: string
  afterId: string
  type: string
  start: number
  end: number
}

export interface Track {
  kind: TrackKind
  /** At least one lane, so an empty track still shows its row. */
  lanes: TrackBlock[][]
}

export interface TrackModel {
  tracks: Track[]
  /** The video track's transitions, drawn over the overlap they blend. */
  transitions: TrackTransition[]
  markers: ChapterMarker[]
  /** The sequence's length: where the picture ends. */
  sequenceEnd: number
  /** The latest end of anything on any track, and never before the sequence's end. */
  contentEnd: number
}

/**
 * Two blocks of one kind share a lane when one ends no later than the next
 * starts, within this much: a millisecond, finer than any field shows, so
 * float noise at a shared edge never pushes a block onto a lane of its own.
 */
const LANE_EPSILON = 1e-3

/**
 * Lanes for blocks that may overlap: each block goes on the first lane whose
 * last block has ended by the time it starts, and a new lane is opened when
 * none has. Blocks are taken in order of start (ties keep the project's
 * order), so this uses as few lanes as the busiest moment needs, and a block
 * never moves lanes because a later one was added. No block on a lane
 * overlaps another on it.
 */
export function assignLanes(blocks: readonly TrackBlock[]): TrackBlock[][] {
  const order = blocks.map((block, index) => ({ block, index }))
  order.sort((a, b) => a.block.start - b.block.start || a.index - b.index)
  const lanes: TrackBlock[][] = []
  const laneEnds: number[] = []
  for (const { block } of order) {
    let lane = laneEnds.findIndex((end) => end <= block.start + LANE_EPSILON)
    if (lane === -1) {
      lane = lanes.length
      lanes.push([])
      laneEnds.push(-Infinity)
    }
    lanes[lane].push(block)
    laneEnds[lane] = Math.max(laneEnds[lane], block.end)
  }
  return lanes.length === 0 ? [[]] : lanes
}

/** The first line of a text overlay's content: what its Timeline List row shows. */
export function textName(content: string): string {
  const first = content.split('\n')[0].trim()
  return first === '' ? 'Text' : first
}

/** The whole model for `state`. */
export function trackModel(state: TimelineState): TrackModel {
  const remaps = remapsOf(state)
  const transitionsAt = boundaryTransitions(state)
  const video: TrackBlock[] = state.entries.map((entry, index) => {
    const start = entryStartTime(state, index)
    return {
      id: entry.id,
      kind: isSlateEntry(entry) ? 'slate' : isStillEntry(entry) ? 'image' : 'video',
      name: entry.name,
      start,
      end: start + entryOutputDuration(entry, remaps),
      ...(isGapEntry(entry) ? { gap: true as const } : isSlateEntry(entry) ? { color: entry.color } : {}),
    }
  })
  const transitions: TrackTransition[] = []
  transitionsAt.forEach((transition, index) => {
    if (transition === undefined || index + 1 >= video.length) return
    transitions.push({
      beforeId: video[index].id,
      afterId: video[index + 1].id,
      type: transition.type,
      start: video[index + 1].start,
      end: video[index].end,
    })
  })
  const text: TrackBlock[] = textsOf(state).map((overlay) => ({
    id: overlay.id,
    kind: 'text',
    name: textName(overlay.content),
    start: overlay.offset,
    end: overlay.offset + overlay.duration,
  }))
  const shapes: TrackBlock[] = shapeGroupsOf(state).map((group) => ({
    id: group.id,
    kind: 'shapes',
    name: shapeGroupName(group),
    start: group.offset,
    end: group.offset + group.duration,
  }))
  const overlays: TrackBlock[] = videoOverlaysOf(state).map((overlay) => ({
    id: overlay.id,
    kind: isImageOverlay(overlay) ? 'image-overlay' : 'video-overlay',
    name: overlay.name,
    start: overlay.offset,
    end: overlay.offset + overlayOutputDuration(overlay),
  }))
  const audio: TrackBlock[] = audioTracksOf(state).map((track) => ({
    id: track.id,
    kind: 'audio',
    name: track.name,
    start: track.offset,
    end: track.offset + effectiveDuration(track),
  }))
  const sequenceEnd = totalDuration(state)
  const contentEnd = [video, text, shapes, overlays, audio]
    .flat()
    .reduce((end, block) => Math.max(end, block.end), sequenceEnd)
  return {
    tracks: [
      { kind: 'text', lanes: assignLanes(text) },
      { kind: 'shapes', lanes: assignLanes(shapes) },
      { kind: 'overlays', lanes: assignLanes(overlays) },
      // The sequence is one lane: its entries play one after another, and a
      // transition's overlap is drawn over the two blocks it blends rather
      // than moving either to a lane of its own.
      { kind: 'video', lanes: [video] },
      { kind: 'audio', lanes: assignLanes(audio) },
    ],
    transitions,
    markers: markersOf(state),
    sequenceEnd,
    contentEnd,
  }
}

/** The steps a ruler's ticks may fall on, in seconds. */
const TICK_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]

/**
 * The ruler's step at `pxPerSecond`: the smallest from `TICK_STEPS` whose
 * labels are at least `minSpacingPx` apart, so they never run into each
 * other however far the view is zoomed.
 */
export function rulerStep(pxPerSecond: number, minSpacingPx = 64): number {
  if (!(pxPerSecond > 0)) return TICK_STEPS[TICK_STEPS.length - 1]
  return TICK_STEPS.find((step) => step * pxPerSecond >= minSpacingPx) ?? TICK_STEPS[TICK_STEPS.length - 1]
}

/** The tick times from 0 to `end` inclusive, at `step`, free of float drift. */
export function rulerTicks(end: number, step: number): number[] {
  const ticks: number[] = []
  const count = Math.floor(end / step + 1e-9)
  for (let index = 0; index <= count; index += 1) ticks.push(Math.round(index * step * 1000) / 1000)
  return ticks
}

/**
 * A tick's label, in the format Settings › Time fields chooses (#849):
 * `12s` or `1.5s` on seconds, `0:12` or `0:01.5` on minutes and seconds.
 * As many decimals as `step` needs and no more, so a tick every second
 * does not read `0:12.000`.
 */
export function rulerLabel(seconds: number, format: TimeFormat, step: number): string {
  const decimals = step >= 1 ? 0 : 1
  if (format === 'seconds') return `${Number(seconds.toFixed(decimals))}s`
  const full = formatMinutesField(seconds)
  return decimals === 0 ? full.replace(/\.\d+$/, '') : full.replace(/(\.\d)\d+$/, '$1')
}

/** A time as a block's accessible name gives it: the format the time fields use. */
export function blockTime(seconds: number, format: TimeFormat): string {
  if (format === 'minutes') return formatMinutesField(seconds)
  return `${Number(seconds.toFixed(3))}s`
}

/** The zoom's bounds, in px per second of the sequence. */
export const MIN_PX_PER_SECOND = 0.5
export const MAX_PX_PER_SECOND = 2000
/** How much one Zoom in or Zoom out press, or one wheel notch with Ctrl or Cmd, scales the view. */
export const ZOOM_STEP = 1.5

export function clampZoom(pxPerSecond: number): number {
  return Math.min(Math.max(pxPerSecond, MIN_PX_PER_SECOND), MAX_PX_PER_SECOND)
}

/**
 * The zoom that shows `contentEnd` seconds in `widthPx` of track: Fit. At
 * least a second is shown, so an empty or very short project is not zoomed
 * in to nothing. The result is floored to a hundredth of a pixel per
 * second, so rounding never makes the content a hair wider than the room
 * and brings a scroll bar back.
 */
export function fitZoom(contentEnd: number, widthPx: number): number {
  const span = Math.max(contentEnd, 1)
  if (!(widthPx > 0)) return MIN_PX_PER_SECOND
  return clampZoom(Math.floor((widthPx / span) * 100) / 100)
}

/**
 * The time at `x` px along the tracks (from their left edge) at
 * `pxPerSecond`, kept within the sequence (0 to `total`), as a click or a
 * drag on the ruler seeks to it (#1138). The inverse of the one scale the
 * blocks and the playhead are drawn by, `x = seconds × pxPerSecond`.
 */
export function timeAtX(x: number, pxPerSecond: number, total: number): number {
  if (!(pxPerSecond > 0) || !(total > 0)) return 0
  return Math.min(Math.max(x / pxPerSecond, 0), total)
}

/**
 * Where the tracks should scroll to keep the playhead in view (#1138), or
 * null when it already is: page-style, as Premiere follows playback by
 * default. While the playhead's x (`playheadX`, from the tracks' left edge)
 * lies inside the view (`scrollLeft` to `scrollLeft + viewWidth`), nothing
 * moves; once it passes either edge, the view turns a page so the playhead
 * is at its left edge. The browser clamps the result to what can scroll.
 */
export function followScrollLeft(playheadX: number, scrollLeft: number, viewWidth: number): number | null {
  if (!(viewWidth > 0)) return null
  if (playheadX >= scrollLeft && playheadX <= scrollLeft + viewWidth) return null
  return Math.max(playheadX, 0)
}
