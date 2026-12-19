import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LANE_PX,
  MAX_LANE_PX,
  MIN_LANE_PX,
  TRACK_HEIGHTS_KEY,
  clampLaneHeight,
  draggedLaneHeight,
  laneHeightOf,
  loadTrackHeights,
  saveTrackHeights,
  withLaneHeight,
} from './trackHeights'
import type { TrackHeightsStorage } from './trackHeights'

// Track heights on the graphical Timeline (#1146, step 2).

/** A Storage stand-in over a plain map. */
function memoryStorage(initial: Record<string, string> = {}): TrackHeightsStorage & { items: Map<string, string> } {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  }
}

describe('track heights (#1146, step 2)', () => {
  it('keeps a row between the default 22px and four times that, in whole px', () => {
    expect([DEFAULT_LANE_PX, MIN_LANE_PX, MAX_LANE_PX]).toEqual([22, 22, 88])
    expect(clampLaneHeight(10)).toBe(22)
    expect(clampLaneHeight(52.4)).toBe(52)
    expect(clampLaneHeight(500)).toBe(88)
    expect(clampLaneHeight(Number.NaN)).toBe(22)
  })

  it('a drag of the header edge moves the edge with the pointer, each row taking its share', () => {
    expect(draggedLaneHeight(22, 30, 1)).toBe(52)
    // Two rows: the edge is below both, so each grows by half the drag.
    expect(draggedLaneHeight(22, 30, 2)).toBe(37)
    expect(draggedLaneHeight(52, -100, 1)).toBe(22)
    expect(draggedLaneHeight(52, 100, 1)).toBe(88)
  })

  it('stores only the tracks away from the default', () => {
    const tall = withLaneHeight({}, 'audio', 52)
    expect(tall).toEqual({ audio: 52 })
    expect(laneHeightOf(tall, 'audio')).toBe(52)
    expect(laneHeightOf(tall, 'video')).toBe(22)
    expect(withLaneHeight(tall, 'audio', 22)).toEqual({})
  })

  it('round-trips through storage, and forgets them all back at the default', () => {
    const storage = memoryStorage()
    saveTrackHeights({ video: 40, audio: 88 }, storage)
    expect(JSON.parse(storage.items.get(TRACK_HEIGHTS_KEY)!)).toEqual({ video: 40, audio: 88 })
    expect(loadTrackHeights(storage)).toEqual({ video: 40, audio: 88 })
    saveTrackHeights({}, storage)
    expect(storage.items.has(TRACK_HEIGHTS_KEY)).toBe(false)
    expect(loadTrackHeights(storage)).toEqual({})
  })

  it('loads what it recognises, clamped, and nothing from a damaged or missing store', () => {
    const stored = { video: 1000, audio: 'tall', text: 30, nonsense: 50 }
    expect(loadTrackHeights(memoryStorage({ [TRACK_HEIGHTS_KEY]: JSON.stringify(stored) }))).toEqual({
      video: 88,
      text: 30,
    })
    expect(loadTrackHeights(memoryStorage({ [TRACK_HEIGHTS_KEY]: '{not json' }))).toEqual({})
    expect(loadTrackHeights(memoryStorage({ [TRACK_HEIGHTS_KEY]: '7' }))).toEqual({})
    expect(loadTrackHeights(null)).toEqual({})
  })
})
