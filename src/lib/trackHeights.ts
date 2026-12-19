import { storageName } from './storageNames'
import { TRACK_KINDS } from './trackLayout'
import type { TrackKind } from './trackLayout'

/**
 * Track heights on the graphical Timeline (#1146, step 2): drag the lower
 * edge of a track's header to make that track's rows taller or shorter.
 *
 * A height is per **row** (lane) of a track, in px, so a track with two
 * rows grows by twice as much. The default is the compact 22px row of
 * #1135, which is also the minimum: a block is 19px tall plus its 1px
 * margins and the row's 1px border, so a shorter row would clip it. The
 * maximum, four times that, is tall enough to read a block's name and see
 * it at a glance, and short enough that one track cannot push the others
 * out of a 250px panel by more than a scroll.
 *
 * Remembered per browser in localStorage, through `storageName` like the
 * panel layout (#1086), and outside the project file: a view preference,
 * not part of the work. Only tracks away from the default are stored.
 */

export const TRACK_HEIGHTS_KEY = storageName('browser-video-editor.track-heights')

/** A row's default height, in px: TrackTimeline.css's `grid-auto-rows`. */
export const DEFAULT_LANE_PX = 22
/** The shortest a row can be dragged: the default. */
export const MIN_LANE_PX = DEFAULT_LANE_PX
/** The tallest: four times the default. */
export const MAX_LANE_PX = 4 * DEFAULT_LANE_PX

/** Each track's row height, for the tracks away from the default. */
export type TrackHeights = Partial<Record<TrackKind, number>>

/** The slice of Storage this needs; injectable so tests stay deterministic. */
export type TrackHeightsStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function defaultStorage(): TrackHeightsStorage | null {
  // Accessing localStorage itself can throw (storage disabled entirely).
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** A row height within [MIN_LANE_PX, MAX_LANE_PX], whole px. */
export function clampLaneHeight(px: number): number {
  if (!Number.isFinite(px)) return DEFAULT_LANE_PX
  return Math.min(Math.max(Math.round(px), MIN_LANE_PX), MAX_LANE_PX)
}

/** A track's row height: its own, or the default. */
export function laneHeightOf(heights: TrackHeights, kind: TrackKind): number {
  return heights[kind] ?? DEFAULT_LANE_PX
}

/**
 * The row height after the header's lower edge moved `dy` px from where a
 * drag began at row height `from`. The edge is below all of the track's
 * `lanes` rows, so each row takes its share and the edge follows the
 * pointer.
 */
export function draggedLaneHeight(from: number, dy: number, lanes: number): number {
  return clampLaneHeight(from + dy / Math.max(lanes, 1))
}

/** The heights with one track's set, the default stored as no entry. */
export function withLaneHeight(heights: TrackHeights, kind: TrackKind, px: number): TrackHeights {
  const next = { ...heights }
  const height = clampLaneHeight(px)
  if (height === DEFAULT_LANE_PX) delete next[kind]
  else next[kind] = height
  return next
}

/** The remembered heights, or none. Never throws; ignores what it does not recognise. */
export function loadTrackHeights(storage: TrackHeightsStorage | null = defaultStorage()): TrackHeights {
  try {
    const raw = storage?.getItem(TRACK_HEIGHTS_KEY)
    if (raw === null || raw === undefined) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return {}
    let heights: TrackHeights = {}
    for (const kind of TRACK_KINDS) {
      const value = (parsed as Record<string, unknown>)[kind]
      if (typeof value === 'number' && Number.isFinite(value)) heights = withLaneHeight(heights, kind, value)
    }
    return heights
  } catch {
    return {}
  }
}

/**
 * Remembers the heights; with every track at the default, forgets them.
 * Best-effort: a full or blocked store loses only the preference.
 */
export function saveTrackHeights(heights: TrackHeights, storage: TrackHeightsStorage | null = defaultStorage()): void {
  try {
    if (Object.keys(heights).length === 0) storage?.removeItem(TRACK_HEIGHTS_KEY)
    else storage?.setItem(TRACK_HEIGHTS_KEY, JSON.stringify(heights))
  } catch {
    // The preference is lost; the heights on screen are unaffected.
  }
}
