import { describe, expect, it } from 'vitest'
import {
  BLOCK_SNAP_PIXELS,
  blockDropAction,
  dropMarkerTime,
  edgeLongest,
  edgeShortest,
  edgeSnapTargets,
  groupRetime,
  isSequenceBlock,
  MIN_EDGE_DURATION,
  reorderIndex,
  resizedBlock,
  retimedStart,
  sourceTrimForLength,
  snappedStart,
  snapTargets,
} from './blockDrag'
import { defaultShapeGroup } from './shapes'
import { DEFAULT_TEXT } from './textOverlay'
import type { AudioTrack, TimelineEntry, TimelineState } from './timeline'
import { timelineReducer, withRunAt } from './timeline'
import { SNAP_PIXELS } from './transport'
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
const blockAfter = (drop: Extract<Parameters<typeof blockDropAction>[1], { id: string }>) => {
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

describe('dragging a block’s edge (#1142, part 1)', () => {
  const text = { kind: 'text', start: 1, end: 4 } as const
  const still = { kind: 'image', start: 3, end: 7 } as const

  it('the end edge moves the end and keeps the start; the start edge moves the start and keeps the end', () => {
    expect(resizedBlock(text, 'end', 1.5, [], 0)).toEqual({ start: 1, end: 5.5, duration: 4.5, snappedTo: null })
    expect(resizedBlock(text, 'end', -1, [], 0)).toEqual({ start: 1, end: 3, duration: 2, snappedTo: null })
    expect(resizedBlock(text, 'start', 0.5, [], 0)).toEqual({ start: 1.5, end: 4, duration: 2.5, snappedTo: null })
    expect(resizedBlock(text, 'start', -0.75, [], 0)).toEqual({ start: 0.25, end: 4, duration: 3.75, snappedTo: null })
    // Kept to the millisecond, as a retimed start is.
    expect(resizedBlock(text, 'end', 0.0347826, [], 0).end).toBe(4.035)
  })

  it('a still or a slate keeps its start: its end edge right, or its start edge left, lengthens it', () => {
    expect(resizedBlock(still, 'end', 2, [], 0)).toEqual({ start: 3, end: 9, duration: 6, snappedTo: null })
    expect(resizedBlock(still, 'end', -1, [], 0)).toEqual({ start: 3, end: 6, duration: 3, snappedTo: null })
    expect(resizedBlock(still, 'start', -2, [], 0)).toEqual({ start: 3, end: 9, duration: 6, snappedTo: null })
    expect(resizedBlock(still, 'start', 1, [], 0)).toEqual({ start: 3, end: 6, duration: 3, snappedTo: null })
    expect(resizedBlock({ ...still, kind: 'slate' }, 'end', 0.5, [], 0)).toEqual({ start: 3, end: 7.5, duration: 4.5, snappedTo: null })
  })

  it(`never leaves less than ${MIN_EDGE_DURATION} s, nor a start before 0, however far it is dragged`, () => {
    expect(MIN_EDGE_DURATION).toBe(0.1)
    expect(resizedBlock(text, 'end', -100, [], 0)).toEqual({ start: 1, end: 1.1, duration: 0.1, snappedTo: null })
    expect(resizedBlock(text, 'start', 100, [], 0)).toEqual({ start: 3.9, end: 4, duration: 0.1, snappedTo: null })
    expect(resizedBlock(text, 'start', -100, [], 0)).toEqual({ start: 0, end: 4, duration: 4, snappedTo: null })
    expect(resizedBlock(still, 'end', -100, [], 0)).toEqual({ start: 3, end: 3.1, duration: 0.1, snappedTo: null })
    expect(resizedBlock(still, 'start', 100, [], 0)).toEqual({ start: 3, end: 3.1, duration: 0.1, snappedTo: null })
    // A target out of bounds is not snapped to: the bound holds.
    expect(resizedBlock(text, 'end', -2.95, [1.02], 0.2)).toEqual({ start: 1, end: 1.1, duration: 0.1, snappedTo: null })
  })

  it('the moving edge snaps exactly to the nearest target within reach, and not past it', () => {
    expect(resizedBlock(text, 'end', 1.1, [5.0347826], 0.1)).toEqual({ start: 1, end: 5.0347826, duration: 4.0347826, snappedTo: 5.0347826 })
    expect(resizedBlock(text, 'end', 1.1, [5.25], 0.1)).toEqual({ start: 1, end: 5.1, duration: 4.1, snappedTo: null })
    expect(resizedBlock(text, 'start', -0.85, [0, 0.2], 0.25)).toEqual({ start: 0.2, end: 4, duration: 3.8, snappedTo: 0.2 })
    // On a tie the earlier target wins.
    expect(resizedBlock(text, 'end', 1, [4.9, 5.1], 0.1).snappedTo).toBe(4.9)
    // A still's moving end snaps, whichever edge is held.
    expect(resizedBlock(still, 'start', -1.95, [9], 0.1)).toEqual({ start: 3, end: 9, duration: 6, snappedTo: 9 })
  })

  it('a still’s edge does not snap to the entries after it, which ripple with it, nor to the sequence end', () => {
    // Sequence only: clips of 3 and 2 s around a 4 s still (0–3, 3–7, 7–9), and a marker at 8.
    const sequence = trackModel({
      entries: [state.entries[0], state.entries[1], state.entries[2]],
      markers: [{ id: 'm1', time: 8, name: 'Chapter' }],
    })
    // The still's own edges and the slate after it (7, 9) are left out;
    // e1's end (3), 0, the playhead and the marker stay.
    expect(edgeSnapTargets(sequence, 'e2', 5.5)).toEqual([0, 3, 5.5, 8])
    // The slate, last, has nothing after it: e2's end (7) is its start, and stays.
    expect(edgeSnapTargets(sequence, 'e3', 5.5)).toEqual([0, 3, 5.5, 7, 8])
    // An element off the Video track gets everything snapTargets gives it.
    expect(edgeSnapTargets(trackModel(state), 't1', 0)).toEqual(snapTargets(trackModel(state), 't1', 0))
  })

  it('a drop is one action: the start and duration through the element’s own action, a still’s through still-duration-set', () => {
    expect(blockAfter({ type: 'resize', edge: 'end', id: 't1', kind: 'text', start: 0.5, duration: 3.5 })).toMatchObject({ start: 0.5, end: 4 })
    expect(blockAfter({ type: 'resize', edge: 'end', id: 'g1', kind: 'shapes', start: 0, duration: 2 })).toMatchObject({ start: 0, end: 2 })
    expect(blockAfter({ type: 'resize', edge: 'end', id: 'o2', kind: 'image-overlay', start: 2, duration: 1.5 })).toMatchObject({ start: 2, end: 3.5 })
    expect(blockDropAction(state, { type: 'resize', edge: 'end', id: 'e2', kind: 'image', start: 3, duration: 6 })).toEqual({
      type: 'still-duration-set',
      id: 'e2',
      duration: 6,
    })
    // The still grows by 2 s and the entries after it ripple: still gapless.
    const next = timelineReducer(state, blockDropAction(state, { type: 'resize', edge: 'end', id: 'e2', kind: 'image', start: 3, duration: 6 })!)
    expect(videoLane(next).map(({ start, end }) => [start, end])).toEqual([[0, 3], [3, 9], [9, 11], [11, 17]])
    expect(blockAfter({ type: 'resize', edge: 'end', id: 'e3', kind: 'slate', start: 7, duration: 0.5 })).toMatchObject({ start: 7, end: 7.5 })
    // Only the start and duration change.
    const resized = timelineReducer(state, blockDropAction(state, { type: 'resize', edge: 'end', id: 't1', kind: 'text', start: 0.5, duration: 3.5 })!)
    expect(resized.texts![0]).toEqual({ ...state.texts![0], offset: 0.5, duration: 3.5 })
  })

  it('a drop on an element that is gone, or that is not of the kind dropped, asks for nothing', () => {
    for (const kind of ['video-overlay', 'audio'] as const) {
      expect(blockDropAction(state, { type: 'resize', edge: 'end', id: 'e1', kind, start: 0, duration: 1 })).toBeNull()
    }
    expect(blockDropAction(state, { type: 'resize', edge: 'end', id: 'o2', kind: 'video-overlay', start: 0, duration: 1 })).toBeNull()
    expect(blockDropAction(state, { type: 'resize', edge: 'end', id: 'gone', kind: 'text', start: 0, duration: 1 })).toBeNull()
    expect(blockDropAction(state, { type: 'resize', edge: 'end', id: 'gone', kind: 'image', start: 0, duration: 1 })).toBeNull()
    expect(blockDropAction(state, { type: 'resize', edge: 'end', id: 'o1', kind: 'image-overlay', start: 0, duration: 1 })).toBeNull()
    expect(blockDropAction(state, { type: 'resize', edge: 'end', id: 'gone', kind: 'video', start: 0, duration: 1 })).toBeNull()
    expect(blockDropAction(state, { type: 'resize', edge: 'end', id: 'e2', kind: 'video', start: 0, duration: 1 })).toBeNull()
  })
})

describe('dragging a video entry’s edge (#1142, part 2a)', () => {
  // e1 plays 2–5 of a 10 s source (3 s), and e4 plays 0–6 of another (6 s).
  const withSpeed = (factor: number): TimelineState => ({
    ...state,
    remaps: [{ id: 'r1', entryId: 'e1', kind: 'speed', start: 0, end: 2, factor }],
  })

  it('is bounded by its source: Out no later than the source’s end, In no earlier than 0', () => {
    // e1's Out can go to 10, so 8 s; its In back to 0, so 5 s.
    expect(edgeLongest(state, 'e1', 'video', 'end')).toBe(8)
    expect(edgeLongest(state, 'e1', 'video', 'start')).toBe(5)
    // As output seconds: the first 2 s at double speed play in 1 s.
    expect(edgeLongest(withSpeed(2), 'e1', 'video', 'end')).toBe(7)
    expect(edgeLongest(withSpeed(2), 'e1', 'video', 'start')).toBe(4)
    // Every other kind has no source to run out of.
    expect(edgeLongest(state, 'e2', 'image', 'end')).toBe(Infinity)
    expect(edgeLongest(state, 't1', 'text', 'end')).toBe(Infinity)
    // And resizedBlock holds the bound, from either edge.
    const e1 = videoLane(state)[0]
    expect(resizedBlock(e1, 'end', 100, [], 0, edgeLongest(state, 'e1', 'video', 'end'))).toEqual({ start: 0, end: 8, duration: 8, snappedTo: null })
    expect(resizedBlock(e1, 'start', -100, [], 0, edgeLongest(state, 'e1', 'video', 'start'))).toEqual({ start: 0, end: 5, duration: 5, snappedTo: null })
    expect(resizedBlock(e1, 'end', -100, [], 0, 8)).toEqual({ start: 0, end: 0.1, duration: 0.1, snappedTo: null })
  })

  it('the end edge moves Out and keeps In; the start edge moves In and keeps Out', () => {
    expect(sourceTrimForLength(state, 'e1', 'video', 'end', 2)).toEqual({ inPoint: 2, outPoint: 4 })
    expect(sourceTrimForLength(state, 'e1', 'video', 'end', 4.5)).toEqual({ inPoint: 2, outPoint: 6.5 })
    expect(sourceTrimForLength(state, 'e1', 'video', 'start', 2)).toEqual({ inPoint: 3, outPoint: 5 })
    expect(sourceTrimForLength(state, 'e1', 'video', 'start', 4.5)).toEqual({ inPoint: 0.5, outPoint: 5 })
    // Never past the source, whatever length is asked for.
    expect(sourceTrimForLength(state, 'e1', 'video', 'end', 50)).toEqual({ inPoint: 2, outPoint: 10 })
    expect(sourceTrimForLength(state, 'e1', 'video', 'start', 50)).toEqual({ inPoint: 0, outPoint: 5 })
    // Not a video entry: nothing.
    expect(sourceTrimForLength(state, 'e2', 'video', 'end', 2)).toBeNull()
    expect(sourceTrimForLength(state, 'gone', 'video', 'end', 2)).toBeNull()
  })

  it('maps the output length through its speed segments, so the drawn length is the length it plays', () => {
    // Trimmed 3 s, the first 2 at double speed: 1 + 1 = 2 s of output.
    const fast = withSpeed(2)
    expect(videoLane(fast)[0]).toMatchObject({ start: 0, end: 2 })
    // 1.5 s of output is 1 s at double speed, then 0.5 s at normal: 2.5 s of source.
    expect(sourceTrimForLength(fast, 'e1', 'video', 'end', 1.5)).toEqual({ inPoint: 2, outPoint: 4.5 })
    // 0.5 s of output lies inside the segment: 1 s of source.
    expect(sourceTrimForLength(fast, 'e1', 'video', 'end', 0.5)).toEqual({ inPoint: 2, outPoint: 3 })
    // Longer than now: what is added plays at normal speed, past the segment.
    expect(sourceTrimForLength(fast, 'e1', 'video', 'end', 3)).toEqual({ inPoint: 2, outPoint: 6 })
    // Read back through the reducer and the model: the block is as long as was dragged.
    for (const [edge, length] of [['end', 1.5], ['end', 0.5], ['end', 3], ['start', 1.5], ['start', 3]] as const) {
      const action = blockDropAction(fast, { type: 'resize', edge, id: 'e1', kind: 'video', start: 0, duration: length })
      expect(action).toMatchObject({ type: 'entry-trimmed', id: 'e1' })
      const lane = videoLane(timelineReducer(fast, action!))
      expect(lane[0].end - lane[0].start, `${edge} edge to ${length} s`).toBeCloseTo(length, 9)
    }
  })

  it('a drop is one entry-trimmed, and the entries after it ripple: still gapless', () => {
    expect(blockDropAction(state, { type: 'resize', edge: 'end', id: 'e1', kind: 'video', start: 0, duration: 2 })).toEqual({
      type: 'entry-trimmed',
      id: 'e1',
      inPoint: 2,
      outPoint: 4,
    })
    const next = timelineReducer(state, blockDropAction(state, { type: 'resize', edge: 'start', id: 'e1', kind: 'video', start: 0, duration: 5 })!)
    expect(next.entries[0]).toMatchObject({ inPoint: 0, outPoint: 5 })
    expect(videoLane(next).map(({ start, end }) => [start, end])).toEqual([[0, 5], [5, 9], [9, 11], [11, 17]])
  })

  it('keeps a pause’s hold however short it is dragged, so the block still ends where it was let go', () => {
    // A pause keeps its hold when the range is cut before it (clampRemap): e1's
    // 3 s with a 2 s pause 1 s in, and the first 0.5 s at double speed, plays 4.75 s.
    const paused: TimelineState = {
      ...state,
      remaps: [
        { id: 's1', entryId: 'e1', kind: 'speed', start: 0, end: 0.5, factor: 2 },
        { id: 'p1', entryId: 'e1', kind: 'pause', at: 1, hold: 2 },
      ],
    }
    expect(videoLane(paused)[0]).toMatchObject({ start: 0, end: 4.75 })
    // No trim plays shorter than the hold, so the drag stops 0.1 s past it.
    expect(edgeShortest(paused, 'e1', 'video')).toBeCloseTo(2 + MIN_EDGE_DURATION, 9)
    expect(edgeShortest(state, 'e1', 'video')).toBe(MIN_EDGE_DURATION)
    expect(edgeShortest(paused, 't1', 'text')).toBe(MIN_EDGE_DURATION)
    const e1 = videoLane(paused)[0]
    const shortest = edgeShortest(paused, 'e1', 'video')
    expect(resizedBlock(e1, 'end', -100, [], 0, Infinity, shortest).end).toBeCloseTo(shortest, 9)
    expect(resizedBlock(e1, 'start', 100, [], 0, Infinity, shortest).end).toBeCloseTo(shortest, 9)
    // Read back through the reducer and the model, from either edge, on
    // either side of the pause and inside the speed segment.
    for (const edge of ['end', 'start'] as const) {
      for (const length of [2.1, 2.2, 2.5, 3.5, 4, 6]) {
        const action = blockDropAction(paused, { type: 'resize', edge, id: 'e1', kind: 'video', start: 0, duration: length })
        const lane = videoLane(timelineReducer(paused, action!))
        expect(lane[0].end - lane[0].start, `${edge} edge to ${length} s`).toBeCloseTo(length, 9)
      }
    }
  })
})

describe('dragging a video overlay’s or an audio track’s edge (#1142, part 2b)', () => {
  // o1 plays 1–4 of a 10 s clip from 6 s, so 6–9. a1 plays 0–8 of a 20 s clip from 0.
  const overlayBlock = () => trackModel(state).tracks.find((track) => track.kind === 'overlays')!.lanes.flat().find((block) => block.id === 'o1')!
  const audioBlock = (from: TimelineState = state) => trackModel(from).tracks.find((track) => track.kind === 'audio')!.lanes[0][0]
  const after = (from: TimelineState, drop: Parameters<typeof blockDropAction>[1]) => timelineReducer(from, blockDropAction(from, drop)!)

  it('is bounded by its source: Out no later than the source’s end, In no earlier than 0', () => {
    expect(edgeLongest(state, 'o1', 'video-overlay', 'end')).toBe(9)
    expect(edgeLongest(state, 'o1', 'video-overlay', 'start')).toBe(4)
    expect(edgeLongest(state, 'a1', 'audio', 'end')).toBe(20)
    expect(edgeLongest(state, 'a1', 'audio', 'start')).toBe(8)
    // An image overlay has no source to run out of.
    expect(edgeLongest(state, 'o2', 'image-overlay', 'start')).toBe(Infinity)
    // resizedBlock holds the bound from the start edge too: o1's In can go back 1 s, to a start of 5.
    const o1 = overlayBlock()
    expect(o1).toMatchObject({ start: 6, end: 9 })
    expect(resizedBlock(o1, 'start', -100, [], 0, edgeLongest(state, 'o1', 'video-overlay', 'start'))).toEqual({ start: 5, end: 9, duration: 4, snappedTo: null })
    expect(resizedBlock(o1, 'end', 100, [], 0, edgeLongest(state, 'o1', 'video-overlay', 'end'))).toEqual({ start: 6, end: 15, duration: 9, snappedTo: null })
    // A start bound past 0 still stops at 0: a track at 1 s with In 5 goes back to 0, not to -4.
    expect(resizedBlock({ kind: 'audio', start: 1, end: 4 }, 'start', -100, [], 0, 8)).toEqual({ start: 0, end: 4, duration: 4, snappedTo: null })
  })

  it('the end edge moves Out and keeps the start and In; the start edge moves the start and In and keeps the end', () => {
    // The end edge, 1 s shorter: Out 4 → 3.
    let next = after(state, { type: 'resize', edge: 'end', id: 'o1', kind: 'video-overlay', start: 6, duration: 2 })
    expect(next.videoOverlays![0]).toMatchObject({ offset: 6, inPoint: 1, outPoint: 3 })
    // The start edge, 0.5 s later: the start and In move together, and the end stays at 9.
    next = after(state, { type: 'resize', edge: 'start', id: 'o1', kind: 'video-overlay', start: 6.5, duration: 2.5 })
    expect(next.videoOverlays![0]).toMatchObject({ offset: 6.5, inPoint: 1.5, outPoint: 4 })
    expect(trackModel(next).tracks.find((track) => track.kind === 'overlays')!.lanes.flat().find((block) => block.id === 'o1')).toMatchObject({ start: 6.5, end: 9 })
    // Nothing else of the overlay changes.
    const { offset: _o, inPoint: _i, outPoint: _p, ...rest } = next.videoOverlays![0]
    const { offset: _o2, inPoint: _i2, outPoint: _p2, ...restBefore } = state.videoOverlays![0]
    expect(rest).toEqual(restBefore)
    // An audio track: the end edge moves Out; the start edge, 2 s later, moves the start and In together, in one action.
    next = after(state, { type: 'resize', edge: 'end', id: 'a1', kind: 'audio', start: 0, duration: 10 })
    expect(next.audioTracks![0]).toMatchObject({ offset: 0, inPoint: 0, outPoint: 10 })
    expect(blockDropAction(state, { type: 'resize', edge: 'start', id: 'a1', kind: 'audio', start: 2, duration: 6 })).toEqual({
      type: 'audio-track-trimmed',
      id: 'a1',
      offset: 2,
      inPoint: 2,
      outPoint: 8,
    })
    next = after(state, { type: 'resize', edge: 'start', id: 'a1', kind: 'audio', start: 2, duration: 6 })
    expect(next.audioTracks![0]).toMatchObject({ offset: 2, inPoint: 2, outPoint: 8 })
    expect(audioBlock(next)).toMatchObject({ start: 2, end: 8 })
    // Back again from there: the start edge 1 s earlier brings back 1 s of the clip.
    const back = after(next, { type: 'resize', edge: 'start', id: 'a1', kind: 'audio', start: 1, duration: 7 })
    expect(back.audioTracks![0]).toMatchObject({ offset: 1, inPoint: 1, outPoint: 8 })
  })

  it('maps the length through an overlay’s speed segments and pauses, so the block ends where it was let go', () => {
    // o1's 3 s with its first 1 s at double speed and a 1 s pause at 2 s plays 3.5 s.
    const remapped: TimelineState = {
      ...state,
      videoOverlays: [
        {
          ...state.videoOverlays![0],
          remaps: [
            { id: 's1', kind: 'speed', start: 0, end: 1, factor: 2 },
            { id: 'p1', kind: 'pause', at: 2, hold: 1 },
          ],
        },
        state.videoOverlays![1],
      ],
    }
    const block = () => trackModel(remapped).tracks.find((track) => track.kind === 'overlays')!.lanes.flat().find((each) => each.id === 'o1')!
    expect(block()).toMatchObject({ start: 6, end: 9.5 })
    expect(edgeShortest(remapped, 'o1', 'video-overlay')).toBeCloseTo(1 + MIN_EDGE_DURATION, 9)
    expect(edgeShortest(state, 'o1', 'video-overlay')).toBe(MIN_EDGE_DURATION)
    expect(edgeShortest(state, 'a1', 'audio')).toBe(MIN_EDGE_DURATION)
    for (const edge of ['end', 'start'] as const) {
      // Up to 4.5 s, the longest the start edge allows (In at 0).
      for (const length of [1.1, 1.3, 2, 3, 4.5]) {
        const start = edge === 'end' ? 6 : 9.5 - length
        const next = after(remapped, { type: 'resize', edge, id: 'o1', kind: 'video-overlay', start, duration: length })
        const moved = trackModel(next).tracks.find((track) => track.kind === 'overlays')!.lanes.flat().find((each) => each.id === 'o1')!
        expect(moved.end - moved.start, `${edge} edge to ${length} s`).toBeCloseTo(length, 9)
        // The start edge keeps the end; the end edge keeps the start.
        expect(edge === 'end' ? moved.start : moved.end, `${edge} edge to ${length} s`).toBeCloseTo(edge === 'end' ? 6 : 9.5, 9)
      }
    }
  })

  it('one Undo restores an audio track’s start and trim together', () => {
    // The reducer half: one action carries all three, and without `offset` the start is kept.
    const trimmed = timelineReducer(state, { type: 'audio-track-trimmed', id: 'a1', inPoint: 1, outPoint: 5 })
    expect(trimmed.audioTracks![0]).toMatchObject({ offset: 0, inPoint: 1, outPoint: 5 })
    const both = timelineReducer(state, { type: 'audio-track-trimmed', id: 'a1', offset: 3, inPoint: 1, outPoint: 5 })
    expect(both.audioTracks![0]).toMatchObject({ offset: 3, inPoint: 1, outPoint: 5 })
    // The offset clamps at 0, a change of the start alone is a change, and a non-finite one is refused.
    expect(timelineReducer(state, { type: 'audio-track-trimmed', id: 'a1', offset: -2, inPoint: 1, outPoint: 5 }).audioTracks![0].offset).toBe(0)
    expect(timelineReducer(state, { type: 'audio-track-trimmed', id: 'a1', offset: 1, inPoint: 0, outPoint: 8 }).audioTracks![0].offset).toBe(1)
    expect(timelineReducer(state, { type: 'audio-track-trimmed', id: 'a1', offset: Number.NaN, inPoint: 1, outPoint: 5 })).toBe(state)
    expect(timelineReducer(state, { type: 'audio-track-trimmed', id: 'a1', offset: 0, inPoint: 0, outPoint: 8 })).toBe(state)
  })

  it('the readout’s source times: an end edge’s Out, a start edge’s In', () => {
    expect(sourceTrimForLength(state, 'o1', 'video-overlay', 'end', 2)).toEqual({ inPoint: 1, outPoint: 3 })
    expect(sourceTrimForLength(state, 'o1', 'video-overlay', 'start', 2)).toEqual({ inPoint: 2, outPoint: 4 })
    expect(sourceTrimForLength(state, 'a1', 'audio', 'end', 30)).toEqual({ inPoint: 0, outPoint: 20 })
    expect(sourceTrimForLength(state, 'a1', 'audio', 'start', 3)).toEqual({ inPoint: 5, outPoint: 8 })
    // Not a clip of that kind: nothing.
    expect(sourceTrimForLength(state, 'o2', 'video-overlay', 'end', 2)).toBeNull()
    expect(sourceTrimForLength(state, 't1', 'text', 'end', 2)).toBeNull()
    expect(sourceTrimForLength(state, 'a1', 'video', 'end', 2)).toBeNull()
  })
})

describe('dragging several blocks together (#1145, step 4a)', () => {
  // The fixture's text at 1–4, image overlay at 2–7 and shape group from 4.
  const group = [
    { id: 't1', start: 1 },
    { id: 'o2', start: 2 },
    { id: 'g1', start: 4 },
  ]

  it('moves every block by as much as the dragged one, keeping their spacing, and lands the dragged one where it snapped', () => {
    // o2 dragged +1.25 s, snapped to 3.2347: the others move by 1.2347, to the millisecond.
    const moved = groupRetime(group[1], group, { start: 3.2347, snappedTo: 3.2347 })
    expect([...moved.starts]).toEqual([
      ['t1', 2.235],
      ['o2', 3.2347],
      ['g1', 5.235],
    ])
    expect(moved.snappedTo).toBe(3.2347)
  })

  it('stops when the earliest block reaches the start, and then drops the snap', () => {
    // o2 dragged -1.5 s would take t1 to -0.5: the group moves -1 s instead.
    const moved = groupRetime(group[1], group, { start: 0.5, snappedTo: 0.5 })
    expect([...moved.starts]).toEqual([
      ['t1', 0],
      ['o2', 1],
      ['g1', 3],
    ])
    expect(moved.snappedTo).toBeNull()
  })

  it('leaves out of the snap targets the edges of every block that moves', () => {
    const model = trackModel(state)
    const alone = snapTargets(model, 'o2', 0)
    const together = snapTargets(model, new Set(['t1', 'o2']), 0)
    // The text's start, 1, is no other block's edge: a target while the text stays put, and not while it moves too.
    expect(alone).toContain(1)
    expect(together).not.toContain(1)
    expect(together.every((time) => alone.includes(time))).toBe(true)
  })

  it('asks for one elements-retimed for the group, leaving out sequence blocks; nothing when only those remain', () => {
    expect(
      blockDropAction(state, {
        type: 'retime-many',
        moves: [
          { id: 't1', kind: 'text', start: 2 },
          { id: 'e1', kind: 'video', start: 5 },
          { id: 'o2', kind: 'image-overlay', start: 3 },
          { id: 'g1', kind: 'shapes', start: 5 },
          { id: 'a1', kind: 'audio', start: 1 },
          { id: 'o1', kind: 'video-overlay', start: 7 },
        ],
      }),
    ).toEqual({
      type: 'elements-retimed',
      moves: [
        { kind: 'text', id: 't1', offset: 2 },
        { kind: 'video-overlay', id: 'o2', offset: 3 },
        { kind: 'shape-group', id: 'g1', offset: 5 },
        { kind: 'audio-track', id: 'a1', offset: 1 },
        { kind: 'video-overlay', id: 'o1', offset: 7 },
      ],
    })
    expect(blockDropAction(state, { type: 'retime-many', moves: [{ id: 'e1', kind: 'video', start: 5 }] })).toBeNull()
  })

  it('moves each element as a drag of it alone would', () => {
    const drops = [
      { id: 't1', kind: 'text', start: 2 },
      { id: 'o2', kind: 'image-overlay', start: 3 },
      { id: 'g1', kind: 'shapes', start: 5 },
      { id: 'a1', kind: 'audio', start: 1 },
      { id: 'o1', kind: 'video-overlay', start: 7 },
    ] as const
    const together = timelineReducer(state, blockDropAction(state, { type: 'retime-many', moves: drops })!)
    const oneByOne = drops.reduce(
      (current, drop) => timelineReducer(current, blockDropAction(current, { type: 'retime', ...drop })!),
      state,
    )
    expect(together).toEqual(oneByOne)
  })
})

describe('dragging several clips together (#1145, step 4b)', () => {
  // The fixture's sequence: e1 0–3, e2 3–7, e3 7–9, e4 9–15 (middles 1.5,
  // 5, 8 and 12). The text t1 starts at 1 and the audio track a1 at 0.
  const ids = (from: TimelineState) => from.entries.map((each) => each.id)

  it('withRunAt closes the named items up into one run, in their order, at an index of the rest', () => {
    const items = ['e1', 'e2', 'e3', 'e4'].map((id) => ({ id }))
    const order = (placed: { id: string }[] | null) => placed?.map((each) => each.id) ?? null
    expect(order(withRunAt(items, ['e3', 'e1'], 1))).toEqual(['e2', 'e1', 'e3', 'e4'])
    expect(order(withRunAt(items, ['e1', 'e3'], 0))).toEqual(['e1', 'e3', 'e2', 'e4'])
    // An index past the end is clamped to it.
    expect(order(withRunAt(items, ['e1', 'e2'], 9))).toEqual(['e3', 'e4', 'e1', 'e2'])
    // Null when nothing would move, or nothing is named.
    expect(withRunAt(items, ['e1', 'e2'], 0)).toBeNull()
    expect(withRunAt(items, ['e3', 'e4'], 2)).toBeNull()
    expect(withRunAt(items, ['gone'], 0)).toBeNull()
  })

  it('entries-moved with one id is entry-moved to an index', () => {
    for (const to of [0, 1, 2, 3]) {
      expect(timelineReducer(state, { type: 'entries-moved', ids: ['e2'], to, retimes: [] })).toEqual(
        timelineReducer(state, { type: 'entry-moved', id: 'e2', to }),
      )
    }
    expect(timelineReducer(state, { type: 'entries-moved', ids: ['e2'], to: 1, retimes: [] })).toBe(state)
  })

  it('judges the landing place against the clips that stay, and puts the marker between two of them', () => {
    const lane = videoLane(state)
    const moving = new Set(['e1', 'e3'])
    // e1 dragged 7 s: its middle, 8.5, is past e2's and e3's. Alone it
    // lands after both; with e3 moving too, only e2 stays to be passed.
    expect(reorderIndex(lane, 'e1', 7)).toBe(2)
    expect(reorderIndex(lane, 'e1', 7, moving)).toBe(1)
    // The marker: between e2 and e4, at e2's end as drawn now.
    expect(dropMarkerTime(lane, 'e1', 1, moving)).toBe(7)
    // e1 and e2 are already a run at index 0: no marker.
    expect(dropMarkerTime(lane, 'e1', 0, new Set(['e1', 'e2']))).toBeNull()
    // e1 and e3 at index 0 gather into a run, which is a move.
    expect(dropMarkerTime(lane, 'e1', 0, moving)).toBe(3)
  })

  it('asks for one entries-moved: the clips as a run, and each follower moved by as much as the dragged clip', () => {
    const action = blockDropAction(state, {
      type: 'reorder-many',
      id: 'e1',
      ids: ['e1', 'e3'],
      to: 1,
      follow: [
        { id: 't1', kind: 'text' },
        { id: 'a1', kind: 'audio' },
      ],
    })
    // e2, e1, e3, e4: e1 now starts at 4, 4 s later than it did.
    expect(action).toEqual({
      type: 'entries-moved',
      ids: ['e1', 'e3'],
      to: 1,
      retimes: [
        { kind: 'text', id: 't1', offset: 5 },
        { kind: 'audio-track', id: 'a1', offset: 4 },
      ],
    })
    const next = timelineReducer(state, action!)
    expect(ids(next)).toEqual(['e2', 'e1', 'e3', 'e4'])
    const starts = new Map(trackModel(next).tracks.flatMap((track) => track.lanes.flat()).map((block) => [block.id, block.start]))
    expect(starts.get('e1')).toBe(4)
    expect(starts.get('t1')).toBe(5)
    expect(starts.get('a1')).toBe(4)
    // Nothing else moved.
    expect(next.shapeGroups).toEqual(state.shapeGroups)
    expect(next.videoOverlays).toEqual(state.videoOverlays)
  })

  it('stops a follower at the start of the video, and leaves a clip that would not move alone', () => {
    const later = { ...state, texts: [{ ...state.texts![0], offset: 12 }] }
    // e4 (9–15) dragged to the front: 9 s earlier. The text goes from 12 to
    // 3; the overlay at 6 would go to -3, and stops at 0.
    expect(
      blockDropAction(later, {
        type: 'reorder-many',
        id: 'e4',
        ids: ['e4'],
        to: 0,
        follow: [
          { id: 't1', kind: 'text' },
          { id: 'o1', kind: 'video-overlay' },
        ],
      }),
    ).toEqual({
      type: 'entries-moved',
      ids: ['e4'],
      to: 0,
      retimes: [
        { kind: 'text', id: 't1', offset: 3 },
        { kind: 'video-overlay', id: 'o1', offset: 0 },
      ],
    })
    // A run already in place, and clips that are gone, ask for nothing.
    const follow = [{ id: 't1', kind: 'text' as const }]
    expect(blockDropAction(state, { type: 'reorder-many', id: 'e1', ids: ['e1', 'e2'], to: 0, follow })).toBeNull()
    expect(blockDropAction(state, { type: 'reorder-many', id: 'x', ids: ['x', 'y'], to: 1, follow })).toBeNull()
  })

  it('keeps a transition between two clips that stay side by side, which one move at a time would lose', () => {
    const withTransitions: TimelineState = {
      ...state,
      transitions: [
        { beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 },
        { beforeId: 'e3', afterId: 'e4', type: 'crossfade', duration: 1 },
      ],
    }
    const pairs = (from: TimelineState) => (from.transitions ?? []).map((each) => `${each.beforeId}|${each.afterId}`)
    // e3 and e4 to the front: e3, e4, e1, e2. Both pairs are still neighbours.
    const together = timelineReducer(withTransitions, { type: 'entries-moved', ids: ['e3', 'e4'], to: 0, retimes: [] })
    expect(ids(together)).toEqual(['e3', 'e4', 'e1', 'e2'])
    expect(pairs(together)).toEqual(['e3|e4', 'e1|e2'])
    // One at a time, e3 is first taken away from e4, and their transition goes.
    const first = timelineReducer(withTransitions, { type: 'entry-moved', id: 'e3', to: 0 })
    const oneByOne = timelineReducer(first, { type: 'entry-moved', id: 'e4', to: 1 })
    expect(ids(oneByOne)).toEqual(['e3', 'e4', 'e1', 'e2'])
    expect(pairs(oneByOne)).not.toContain('e3|e4')
  })
})

describe('snapping a dragged block (#1141, part 2)', () => {
  // A 3 s and a 4 s clip (0–3, 3–7), a text overlay at 1–4, an audio track
  // at 0.5–2.5, and a chapter marker at 5.25.
  const project: TimelineState = {
    entries: [entry({ id: 'e1', outPoint: 3 }), entry({ id: 'e2', outPoint: 4 })],
    texts: [{ ...DEFAULT_TEXT, id: 't1', content: 'Hello', offset: 1, duration: 3 }],
    audioTracks: [{ id: 'a1', clipId: 'tone', name: 'tone.wav', url: 'blob:tone', duration: 20, offset: 0.5, inPoint: 0, outPoint: 2 } as AudioTrack],
    markers: [{ id: 'm1', time: 5.25, name: 'Chapter 1' }],
  }
  const model = trackModel(project)

  it('reaches as far as the seek bar’s snapping does', () => {
    expect(BLOCK_SNAP_PIXELS).toBe(SNAP_PIXELS)
  })

  it('targets every other block’s edges, the playhead, the markers and the sequence’s start and end, not the block’s own edges', () => {
    // The text's own 1 and 4 are left out; 1 is nobody else's edge.
    expect(snapTargets(model, 't1', 2.2)).toEqual([0, 0.5, 2.2, 2.5, 3, 5.25, 7])
    // The audio's own 0.5 and 2.5 are left out; the text's 1 and 4 are in.
    expect(snapTargets(model, 'a1', 0)).toEqual([0, 1, 3, 4, 5.25, 7])
  })

  it('lands the start exactly on a target within reach, unrounded, as the playhead needs', () => {
    const playhead = 2.0347826
    const targets = snapTargets(model, 't1', playhead)
    // The text (1–4) dragged +1.1 s starts at 2.1, 0.065 s from the playhead.
    expect(snappedStart({ start: 1, end: 4 }, 1.1, targets, 0.1)).toEqual({ start: playhead, snappedTo: playhead })
    // Out of reach, it starts where the drag put it, to the millisecond.
    expect(snappedStart({ start: 1, end: 4 }, 1.1, targets, 0.05)).toEqual({ start: 2.1, snappedTo: null })
  })

  it('snaps the end too, putting the start the block’s length before the target', () => {
    // The text (1–4) dragged +2.9 s ends at 6.9, 0.1 s short of the sequence end, 7.
    expect(snappedStart({ start: 1, end: 4 }, 2.9, snapTargets(model, 't1', 0), 0.2)).toEqual({ start: 4, snappedTo: 7 })
  })

  it('takes the nearest target to either edge, and on a tie the earlier target', () => {
    const targets = snapTargets(model, 't1', 0)
    // Dragged +1.2 s: start 2.2 is 0.3 from 2.5; end 5.2 is 0.05 from the marker at 5.25.
    expect(snappedStart({ start: 1, end: 4 }, 1.2, targets, 0.4)).toEqual({ start: 2.25, snappedTo: 5.25 })
    // Start 2.75 is 0.25 from 2.5 and 0.25 from 3: the earlier, 2.5, wins.
    expect(snappedStart({ start: 1, end: 4 }, 1.75, targets, 0.4).snappedTo).toBe(2.5)
  })

  it('snaps at exactly the reach, and not past it', () => {
    expect(snappedStart({ start: 1, end: 4 }, 1.4, [2.5], 0.1).snappedTo).toBe(2.5)
    expect(snappedStart({ start: 1, end: 4 }, 1.39, [2.5], 0.1).snappedTo).toBeNull()
  })

  it('never snaps to a start before 0, and a reach of 0 turns snapping off', () => {
    // The end edge near 0.5 would start the 3 s block at -2.5: not taken; the drag's own start is clamped instead.
    expect(snappedStart({ start: 1, end: 4 }, -3.45, [0.5], 0.2)).toEqual({ start: 0, snappedTo: null })
    // Snapping off (the toggle, or Alt held): the drag's own start, rounded.
    expect(snappedStart({ start: 1, end: 4 }, 1.1, [2.1], 0)).toEqual({ start: 2.1, snappedTo: null })
    expect(snappedStart({ start: 1, end: 4 }, 1.0347826, [2.0347826], 0)).toEqual({ start: 2.035, snappedTo: null })
  })
})
