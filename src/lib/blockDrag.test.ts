import { describe, expect, it } from 'vitest'
import { blockDropAction, dropMarkerTime, isSequenceBlock, reorderIndex, retimedStart } from './blockDrag'
import { defaultShapeGroup } from './shapes'
import { DEFAULT_TEXT } from './textOverlay'
import type { AudioTrack, TimelineEntry, TimelineState } from './timeline'
import { timelineReducer } from './timeline'
import { trackModel } from './trackLayout'
import type { TrackBlock } from './trackLayout'
import type { VideoOverlay } from './videoOverlay'

const entry = (overrides: Partial<TimelineEntry> & { id: string }): TimelineEntry => ({
  clipId: 'clip-a',
  name: 'clip.webm',
  duration: 10,
  url: 'blob:clip-a',
  inPoint: 0,
  outPoint: 10,
  ...overrides,
})

/** Four sequence entries of 3, 4, 2 and 6 s, and one element of every other kind. */
const state: TimelineState = {
  entries: [
    entry({ id: 'e1', inPoint: 2, outPoint: 5 }),
    entry({ id: 'e2', name: 'picture.png', kind: 'image', duration: 4, outPoint: 4 }),
    entry({ id: 'e3', name: 'Slate', kind: 'slate', color: '#123456', duration: 2, outPoint: 2 }),
    entry({ id: 'e4', inPoint: 0, outPoint: 6 }),
  ],
  texts: [{ ...DEFAULT_TEXT, id: 't1', content: 'Hello', offset: 1, duration: 3 }],
  shapeGroups: [defaultShapeGroup('g1', 's1', 4)],
  videoOverlays: [
    { id: 'o1', clipId: 'clip-a', name: 'pip.webm', url: 'blob:o', duration: 10, inPoint: 1, outPoint: 4, offset: 6, x: 0.6, y: 0.6, width: 0.3, height: 0.3 } as VideoOverlay,
    { id: 'o2', clipId: 'pic', name: 'logo.png', url: 'blob:p', kind: 'image', duration: 5, inPoint: 0, outPoint: 5, offset: 2, x: 0.1, y: 0.1, width: 0.2, height: 0.2 } as VideoOverlay,
  ],
  audioTracks: [{ id: 'a1', clipId: 'tone', name: 'tone.wav', url: 'blob:tone', duration: 20, offset: 0, inPoint: 0, outPoint: 8 } as AudioTrack],
}

const videoLane = (from: TimelineState): TrackBlock[] => trackModel(from).tracks.find((track) => track.kind === 'video')!.lanes[0]

/** Where the model draws an element after the drop's action, read back through the reducer and the model. */
const blockAfter = (drop: Parameters<typeof blockDropAction>[1]) => {
  const action = blockDropAction(state, drop)
  expect(action).not.toBeNull()
  const next = timelineReducer(state, action!)
  return trackModel(next)
    .tracks.flatMap((track) => track.lanes.flat())
    .find((block) => block.id === drop.id)!
}

describe('dragging blocks on the graphical Timeline (#1141, part 1)', () => {
  it('tells sequence blocks, which reorder, from the rest, which retime', () => {
    expect(['video', 'image', 'slate'].every((kind) => isSequenceBlock(kind as TrackBlock['kind']))).toBe(true)
    expect(
      ['text', 'shapes', 'video-overlay', 'image-overlay', 'audio'].some((kind) => isSequenceBlock(kind as TrackBlock['kind'])),
    ).toBe(false)
  })

  it('reorders by middles: a block lands after every block whose middle its own has passed', () => {
    // Blocks at 0–3, 3–7, 7–9 and 9–15: middles 1.5, 5, 8 and 12.
    const lane = videoLane(state)
    expect(lane.map(({ start, end }) => [start, end])).toEqual([[0, 3], [3, 7], [7, 9], [9, 15]])
    // Not far enough to pass anything: its own place.
    expect(reorderIndex(lane, 'e1', 0)).toBe(0)
    expect(reorderIndex(lane, 'e1', 3.4)).toBe(0)
    // e1's middle (1.5) past e2's (5) but not e3's (8).
    expect(reorderIndex(lane, 'e1', 3.6)).toBe(1)
    // Past e3's middle too: third, which is index 2.
    expect(reorderIndex(lane, 'e1', 6.6)).toBe(2)
    expect(reorderIndex(lane, 'e1', 100)).toBe(3)
    // Leftwards: e4's middle (12) past e3's (8) but not e2's (5), then past e2's too.
    expect(reorderIndex(lane, 'e4', -6.9)).toBe(2)
    expect(reorderIndex(lane, 'e4', -7.1)).toBe(1)
    expect(reorderIndex(lane, 'e4', -100)).toBe(0)
    expect(reorderIndex(lane, 'nope', 1)).toBe(-1)
  })

  it("puts the drop marker on the boundary the block would land at, and none at its own place", () => {
    const lane = videoLane(state)
    expect(dropMarkerTime(lane, 'e1', 0)).toBeNull()
    // e1 to index 2: after e3, which ends at 9.
    expect(dropMarkerTime(lane, 'e1', 2)).toBe(9)
    expect(dropMarkerTime(lane, 'e1', 3)).toBe(15)
    // e4 to the front: before e1, at 0.
    expect(dropMarkerTime(lane, 'e4', 0)).toBe(0)
    // e4 to index 1: after e1, at 3.
    expect(dropMarkerTime(lane, 'e4', 1)).toBe(3)
  })

  it('a reorder is one entry-moved, and the sequence stays gapless after it', () => {
    expect(blockDropAction(state, { type: 'reorder', id: 'e1', to: 2 })).toEqual({ type: 'entry-moved', id: 'e1', to: 2 })
    const next = timelineReducer(state, blockDropAction(state, { type: 'reorder', id: 'e1', to: 2 })!)
    const lane = videoLane(next)
    expect(lane.map((block) => block.id)).toEqual(['e2', 'e3', 'e1', 'e4'])
    for (let index = 1; index < lane.length; index += 1) expect(lane[index].start).toBe(lane[index - 1].end)
  })

  it('a retime moves exactly the start, through each kind’s own action, and leaves the rest of the element alone', () => {
    expect(blockAfter({ type: 'retime', id: 'a1', kind: 'audio', start: 2.5 })).toMatchObject({ start: 2.5, end: 10.5 })
    expect(blockAfter({ type: 'retime', id: 't1', kind: 'text', start: 3 })).toMatchObject({ start: 3, end: 6 })
    expect(blockAfter({ type: 'retime', id: 'g1', kind: 'shapes', start: 7 })).toMatchObject({ start: 7 })
    expect(blockAfter({ type: 'retime', id: 'o1', kind: 'video-overlay', start: 1 })).toMatchObject({ start: 1, end: 4 })
    expect(blockAfter({ type: 'retime', id: 'o2', kind: 'image-overlay', start: 8 })).toMatchObject({ start: 8, end: 13 })

    const text = blockDropAction(state, { type: 'retime', id: 't1', kind: 'text', start: 3 })
    expect(text).toEqual({ type: 'text-updated', id: 't1', text: { ...DEFAULT_TEXT, content: 'Hello', offset: 3, duration: 3 } })
    const overlay = timelineReducer(state, blockDropAction(state, { type: 'retime', id: 'o1', kind: 'video-overlay', start: 1 })!)
    expect(overlay.videoOverlays![0]).toEqual({ ...state.videoOverlays![0], offset: 1 })
    const image = timelineReducer(state, blockDropAction(state, { type: 'retime', id: 'o2', kind: 'image-overlay', start: 8 })!)
    expect(image.videoOverlays![1]).toEqual({ ...state.videoOverlays![1], offset: 8 })
  })

  it('a retime of an element that is gone, or of a sequence kind, asks for nothing', () => {
    expect(blockDropAction(state, { type: 'retime', id: 'gone', kind: 'text', start: 1 })).toBeNull()
    expect(blockDropAction(state, { type: 'retime', id: 'gone', kind: 'audio', start: 1 })).toBeNull()
    expect(blockDropAction(state, { type: 'retime', id: 'gone', kind: 'shapes', start: 1 })).toBeNull()
    expect(blockDropAction(state, { type: 'retime', id: 'gone', kind: 'video-overlay', start: 1 })).toBeNull()
    expect(blockDropAction(state, { type: 'retime', id: 'e1', kind: 'video', start: 1 })).toBeNull()
  })

  it('a retimed start never goes before the sequence start, and is kept to the millisecond', () => {
    expect(retimedStart(2, 1.5)).toBe(3.5)
    expect(retimedStart(2, -1.5)).toBe(0.5)
    expect(retimedStart(2, -5)).toBe(0)
    expect(retimedStart(2, 0.0347826)).toBe(2.035)
  })
})
