import { describe, expect, it } from 'vitest'
import { DEFAULT_TEXT } from './textOverlay'
import type { AudioTrack, TimelineEntry, TimelineState } from './timeline'
import { totalDuration } from './timeline'
import { defaultShapeGroup } from './shapes'
import {
  MAX_PX_PER_SECOND,
  MIN_PX_PER_SECOND,
  TRACK_KINDS,
  assignLanes,
  blockTime,
  clampZoom,
  fitZoom,
  followScrollLeft,
  rulerLabel,
  rulerStep,
  rulerTicks,
  timeAtX,
  trackModel,
} from './trackLayout'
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

const audio = (id: string, offset: number, inPoint: number, outPoint: number): AudioTrack =>
  ({ id, clipId: 'tone', name: `${id}.wav`, url: 'blob:tone', duration: 20, offset, inPoint, outPoint }) as AudioTrack

const block = (id: string, start: number, end: number): TrackBlock => ({ id, kind: 'text', name: id, start, end })

/**
 * Four sequence entries (a trimmed clip, a still, a slate and a clip with a
 * 1 s crossfade into it), two overlapping texts, an overlay, a shape group
 * and two audio tracks: the shape #1137's criteria name.
 */
const state: TimelineState = {
  entries: [
    entry({ id: 'e1', inPoint: 2, outPoint: 5 }),
    entry({ id: 'e2', name: 'picture.png', kind: 'image', duration: 4, outPoint: 4 }),
    entry({ id: 'e3', name: 'Slate', kind: 'slate', color: '#123456', duration: 2, outPoint: 2 }),
    entry({ id: 'e4', inPoint: 0, outPoint: 6 }),
  ],
  transitions: [{ type: 'crossfade', duration: 1, beforeId: 'e3', afterId: 'e4' }],
  texts: [
    { ...DEFAULT_TEXT, id: 't1', content: 'Hello\nworld', offset: 1, duration: 3 },
    { ...DEFAULT_TEXT, id: 't2', content: 'Second', offset: 2, duration: 3 },
  ],
  shapeGroups: [defaultShapeGroup('g1', 's1', 4)],
  videoOverlays: [
    { id: 'o1', clipId: 'clip-a', name: 'pip.webm', url: 'blob:o', duration: 10, inPoint: 1, outPoint: 4, offset: 6 } as VideoOverlay,
  ],
  audioTracks: [audio('a1', 0, 0, 8), audio('a2', 5, 2, 6)],
}

describe('the graphical Timeline model (#1137)', () => {
  it('puts the sequence end to end on one Video lane, from the playback code, and a transition over the overlap it blends', () => {
    const model = trackModel(state)
    expect(model.tracks.map((track) => track.kind)).toEqual([...TRACK_KINDS])
    const video = model.tracks.find((track) => track.kind === 'video')!
    expect(video.lanes).toHaveLength(1)
    expect(video.lanes[0].map(({ id, kind, start, end }) => ({ id, kind, start, end }))).toEqual([
      { id: 'e1', kind: 'video', start: 0, end: 3 },
      { id: 'e2', kind: 'image', start: 3, end: 7 },
      { id: 'e3', kind: 'slate', start: 7, end: 9 },
      // Pulled 1 s earlier by the crossfade: it starts where the blend does.
      { id: 'e4', kind: 'video', start: 8, end: 14 },
    ])
    expect(video.lanes[0][2].color).toBe('#123456')
    expect(model.transitions).toEqual([{ beforeId: 'e3', afterId: 'e4', type: 'crossfade', start: 8, end: 9 }])
    expect(model.sequenceEnd).toBe(totalDuration(state))
    expect(model.sequenceEnd).toBe(14)
  })

  it('draws every other kind from its start to its end, overlapping ones on lanes of their own', () => {
    const model = trackModel(state)
    const lanes = (kind: string) =>
      model.tracks.find((track) => track.kind === kind)!.lanes.map((lane) => lane.map((each) => [each.id, each.start, each.end]))
    expect(lanes('text')).toEqual([[['t1', 1, 4]], [['t2', 2, 5]]])
    expect(lanes('overlays')).toEqual([[['o1', 6, 9]]])
    expect(lanes('audio')).toEqual([[['a1', 0, 8]], [['a2', 5, 9]]])
    expect(lanes('shapes')).toHaveLength(1)
    // A text's name is its first line, as its Timeline List row shows it.
    expect(model.tracks[0].lanes[0][0].name).toBe('Hello')
    // The content runs to the latest end of anything, here the sequence's.
    expect(model.contentEnd).toBe(14)
  })

  it('keeps an empty track as one empty lane, so its row still shows', () => {
    const model = trackModel({ entries: [] })
    expect(model.tracks.every((track) => track.lanes.length === 1 && track.lanes[0].length === 0)).toBe(true)
    expect(model.contentEnd).toBe(0)
  })

  it('assigns lanes by start: as few as the busiest moment needs, a shared edge sharing a lane', () => {
    expect(assignLanes([]).length).toBe(1)
    const lanes = assignLanes([block('a', 0, 2), block('b', 2, 4), block('c', 1, 3), block('d', 3.0000001, 5)])
    expect(lanes.map((lane) => lane.map((each) => each.id))).toEqual([['a', 'b'], ['c', 'd']])
    // Three at once need three lanes, and no lane holds two that overlap.
    const busy = assignLanes([block('a', 0, 5), block('b', 1, 2), block('c', 1.5, 3), block('d', 2.5, 4)])
    expect(busy).toHaveLength(3)
    for (const lane of busy) {
      for (let index = 1; index < lane.length; index += 1) {
        expect(lane[index].start).toBeGreaterThanOrEqual(lane[index - 1].end - 1e-3)
      }
    }
  })
})

describe('the graphical Timeline playhead: time to x and back (#1138)', () => {
  it("a click at a block's drawn x seeks to the time the block's name gives, at any zoom", () => {
    const model = trackModel(state)
    const total = totalDuration(state)
    for (const zoom of [MIN_PX_PER_SECOND, 7.5, 64, 333, MAX_PX_PER_SECOND]) {
      for (const each of model.tracks.find((track) => track.kind === 'video')!.lanes[0]) {
        // The block is drawn from start × zoom; a click 1 px in lands inside it.
        const inside = timeAtX(each.start * zoom + 1, zoom, total)
        expect(inside, `${each.name} at ${zoom} px/s`).toBeGreaterThan(each.start)
        expect(inside, `${each.name} at ${zoom} px/s`).toBeLessThanOrEqual(Math.min(each.end, each.start + 1 / zoom + 1e-9))
        expect(timeAtX(each.start * zoom, zoom, total)).toBeCloseTo(each.start, 9)
      }
    }
  })

  it('keeps a seek within the sequence, and seeks to 0 with nothing to seek in', () => {
    expect(timeAtX(-40, 10, 14)).toBe(0)
    expect(timeAtX(10_000, 10, 14)).toBe(14)
    expect(timeAtX(70, 10, 14)).toBe(7)
    expect(timeAtX(70, 10, 0)).toBe(0)
    expect(timeAtX(70, 0, 14)).toBe(0)
  })

  it('turns a page once the playhead passes the right edge, and leaves the view alone while it is inside', () => {
    // A 500 px view scrolled 1000 px along: 1000 to 1500 is in view.
    expect(followScrollLeft(1000, 1000, 500)).toBeNull()
    expect(followScrollLeft(1250, 1000, 500)).toBeNull()
    expect(followScrollLeft(1500, 1000, 500)).toBeNull()
    // Past the right edge: the playhead goes to the left edge of the next page.
    expect(followScrollLeft(1501, 1000, 500)).toBe(1501)
    // Behind the left edge (Home, or a loop's wrap): back to where it is.
    expect(followScrollLeft(200, 1000, 500)).toBe(200)
    expect(followScrollLeft(0, 1000, 500)).toBe(0)
    // No view yet: nothing to follow.
    expect(followScrollLeft(1501, 1000, 0)).toBeNull()
  })
})

describe('the graphical Timeline ruler and zoom (#1137)', () => {
  it('spaces ticks at least 64 px apart at any zoom, on round steps', () => {
    expect(rulerStep(100)).toBe(1)
    expect(rulerStep(640)).toBe(0.1)
    expect(rulerStep(10)).toBe(10)
    expect(rulerStep(1)).toBe(120)
    for (const zoom of [MIN_PX_PER_SECOND, 3, 47, 333, MAX_PX_PER_SECOND]) {
      expect(rulerStep(zoom) * zoom).toBeGreaterThanOrEqual(64)
    }
    expect(rulerTicks(1, 0.2)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1])
  })

  it('labels ticks in the Time fields format, with only the decimals the step needs', () => {
    expect(rulerLabel(12, 'seconds', 1)).toBe('12s')
    expect(rulerLabel(1.5, 'seconds', 0.5)).toBe('1.5s')
    expect(rulerLabel(72, 'minutes', 2)).toBe('1:12')
    expect(rulerLabel(1.5, 'minutes', 0.5)).toBe('0:01.5')
    expect(blockTime(3.25, 'seconds')).toBe('3.25s')
    expect(blockTime(3.25, 'minutes')).toBe('0:03.250')
  })

  it('fits the content to the room without overflowing it, and keeps zoom in bounds', () => {
    for (const [end, width] of [
      [14, 900],
      [3.7, 1203],
      [600, 333],
    ] as const) {
      const zoom = fitZoom(end, width)
      expect(zoom * end).toBeLessThanOrEqual(width)
    }
    expect(fitZoom(0, 500)).toBe(500)
    expect(fitZoom(10, 0)).toBe(MIN_PX_PER_SECOND)
    expect(clampZoom(1e6)).toBe(MAX_PX_PER_SECOND)
    expect(clampZoom(0)).toBe(MIN_PX_PER_SECOND)
  })
})
