import { describe, expect, it } from 'vitest'
import { defaultShapeGroup } from './shapes'
import { DEFAULT_TEXT } from './textOverlay'
import type { AudioTrack, TimelineEntry, TimelineState } from './timeline'
import { BLOCK_KIND_LABELS, trackModel } from './trackLayout'
import type { BlockKind } from './trackLayout'
import {
  anchorOf,
  boxBetween,
  isSelected,
  marqueeHits,
  marqueeSelection,
  rangeSelection,
  sameSelection,
  sameSelections,
  selectionExists,
  selectionOfBlock,
  toggledSelection,
} from './selection'
import type { Selection } from './selection'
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

/** One element of every kind, and a still overlay beside the video one. */
const state: TimelineState = {
  entries: [
    entry({ id: 'e1' }),
    entry({ id: 'e2', name: 'picture.png', kind: 'image', duration: 4, outPoint: 4 }),
    entry({ id: 'e3', name: 'Slate', kind: 'slate', color: '#123456', duration: 2, outPoint: 2 }),
  ],
  texts: [{ ...DEFAULT_TEXT, id: 't1', content: 'Hello', offset: 1, duration: 3 }],
  shapeGroups: [defaultShapeGroup('g1', 's1', 4)],
  videoOverlays: [
    { id: 'o1', clipId: 'clip-a', name: 'pip.webm', url: 'blob:o', duration: 10, inPoint: 1, outPoint: 4, offset: 6 } as VideoOverlay,
    { id: 'o2', clipId: 'img', name: 'logo.png', url: 'blob:i', kind: 'image', duration: 3, inPoint: 0, outPoint: 3, offset: 0 } as VideoOverlay,
  ],
  audioTracks: [
    { id: 'a1', clipId: 'tone', name: 'tone.wav', url: 'blob:tone', duration: 20, offset: 0, inPoint: 0, outPoint: 8 } as AudioTrack,
  ],
}

describe('several selected elements (#1145)', () => {
  const e = (id: string): Selection => ({ kind: 'entry', id })
  const order = [e('e1'), e('e2'), e('e3'), e('e4')]

  it('the anchor is the last element added, and nothing selected has none', () => {
    expect(anchorOf([])).toBeNull()
    expect(anchorOf([e('e1'), e('e3')])).toEqual(e('e3'))
  })

  it('Ctrl/Cmd-click adds an element as the new anchor, and takes a selected one out', () => {
    const two = toggledSelection([e('e1')], e('e3'))
    expect(two).toEqual([e('e1'), e('e3')])
    expect(isSelected(two, e('e3'))).toBe(true)
    // Taking the anchor out leaves the one added before it as the anchor.
    const back = toggledSelection(two, e('e3'))
    expect(back).toEqual([e('e1')])
    expect(anchorOf(back)).toEqual(e('e1'))
    expect(toggledSelection(back, e('e1'))).toEqual([])
    // Same id, other kind: another element.
    expect(toggledSelection([e('x')], { kind: 'text', id: 'x' })).toHaveLength(2)
  })

  it('Shift-click selects the run from the anchor to the element, either way, and keeps the anchor', () => {
    const forward = rangeSelection([e('e2')], order, e('e4'))
    expect(forward.map((each) => each.id)).toEqual(['e3', 'e4', 'e2'])
    expect(anchorOf(forward)).toEqual(e('e2'))
    // A second Shift-click ranges from the same anchor, replacing the first range.
    const backward = rangeSelection(forward, order, e('e1'))
    expect(backward.map((each) => each.id)).toEqual(['e1', 'e2'])
    // Elements selected outside the run are replaced by it.
    expect(rangeSelection([e('x'), e('e1')], order, e('e2')).map((each) => each.id)).toEqual(['e2', 'e1'])
    // Shift-click on the anchor itself selects it alone.
    expect(rangeSelection([e('e1'), e('e3')], order, e('e3'))).toEqual([e('e3')])
  })

  it('Shift-click with no anchor, or one outside the run, selects the element alone', () => {
    expect(rangeSelection([], order, e('e3'))).toEqual([e('e3')])
    expect(rangeSelection([{ kind: 'text', id: 't1' }], order, e('e3'))).toEqual([e('e3')])
  })
})

describe('the marquee (#1145, step 2)', () => {
  const a = { kind: 'entry', id: 'a' } as const
  const b = { kind: 'entry', id: 'b' } as const
  const t1 = { kind: 'text', id: 't1' } as const
  const t2 = { kind: 'text', id: 't2' } as const
  // Two sequence blocks on one lane, and two texts on two lanes below it.
  const blocks = [
    { selection: b, box: { left: 200, top: 0, right: 300, bottom: 20 } },
    { selection: a, box: { left: 100, top: 0, right: 200, bottom: 20 } },
    { selection: t2, box: { left: 100, top: 44, right: 150, bottom: 64 } },
    { selection: t1, box: { left: 100, top: 22, right: 150, bottom: 42 } },
  ]

  it('spans its two corners whichever way the pointer went', () => {
    expect(boxBetween(50, 60, 10, 5)).toEqual({ left: 10, top: 5, right: 50, bottom: 60 })
  })

  it('touches every block it overlaps, left to right and then top to bottom', () => {
    // From empty space right of the texts, up and left across both text lanes.
    expect(marqueeHits(boxBetween(170, 60, 120, 30), blocks)).toEqual([t1, t2])
    // Across all three lanes and both sequence blocks.
    expect(marqueeHits(boxBetween(90, 63, 250, 10), blocks)).toEqual([a, t1, t2, b])
    expect(marqueeHits(boxBetween(400, 0, 500, 60), blocks)).toEqual([])
  })

  it('does not touch a block it only grazes along an edge', () => {
    // In the 2px gap between the two text lanes.
    expect(marqueeHits(boxBetween(110, 42, 140, 44), blocks)).toEqual([])
    // Ending exactly at a's left edge.
    expect(marqueeHits(boxBetween(50, 5, 100, 15), blocks)).toEqual([])
  })

  it('replaces the selection, or adds to it with Ctrl/Cmd or Shift held, the last block touched the anchor', () => {
    expect(marqueeSelection([b], [t1, t2], false)).toEqual([t1, t2])
    expect(marqueeSelection([b], [], false)).toEqual([])
    expect(anchorOf(marqueeSelection([b], [t1, t2], true))).toEqual(t2)
    expect(marqueeSelection([b], [t1, t2], true)).toEqual([b, t1, t2])
    // Already selected: not added twice, and the anchor it started with stays.
    expect(marqueeSelection([t1, b], [t1], true)).toEqual([t1, b])
  })

  it('compares selections element by element, in order', () => {
    expect(sameSelections([a, b], [a, b])).toBe(true)
    expect(sameSelections([a, b], [b, a])).toBe(false)
    expect(sameSelections([a], [a, b])).toBe(false)
    expect(sameSelections([], [])).toBe(true)
  })
})

describe('the shared selection (#1139)', () => {
  it('a block selects the element it draws, for every block kind the Timeline draws', () => {
    const blocks = trackModel(state).tracks.flatMap((track) => track.lanes.flat())
    // Every block kind is on this timeline, so the mapping is exercised whole.
    expect(new Set(blocks.map((block) => block.kind))).toEqual(new Set(Object.keys(BLOCK_KIND_LABELS)))
    const expected: Record<BlockKind, string> = {
      video: 'entry',
      image: 'entry',
      slate: 'entry',
      text: 'text',
      shapes: 'shape-group',
      'video-overlay': 'video-overlay',
      'image-overlay': 'video-overlay',
      audio: 'audio-track',
    }
    for (const block of blocks) {
      const selection = selectionOfBlock(block.kind, block.id)
      expect(selection, block.kind).toEqual({ kind: expected[block.kind], id: block.id })
      // And the element it names is the one on the timeline.
      expect(selectionExists(state, selection), block.kind).toBe(true)
    }
  })

  it('knows when the selected element has gone, by kind as well as id', () => {
    expect(selectionExists(state, { kind: 'entry', id: 'e1' })).toBe(true)
    expect(selectionExists(state, { kind: 'entry', id: 'gone' })).toBe(false)
    // The right id under the wrong kind is not the element.
    expect(selectionExists(state, { kind: 'audio-track', id: 'e1' })).toBe(false)
    const removed: TimelineState = { ...state, texts: [] }
    expect(selectionExists(removed, { kind: 'text', id: 't1' })).toBe(false)
    expect(selectionExists({ entries: [] }, { kind: 'shape-group', id: 'g1' })).toBe(false)
  })

  it('compares selections by element', () => {
    expect(sameSelection(null, null)).toBe(true)
    expect(sameSelection({ kind: 'entry', id: 'e1' }, null)).toBe(false)
    expect(sameSelection(null, { kind: 'entry', id: 'e1' })).toBe(false)
    expect(sameSelection({ kind: 'entry', id: 'e1' }, { kind: 'entry', id: 'e1' })).toBe(true)
    expect(sameSelection({ kind: 'entry', id: 'e1' }, { kind: 'text', id: 'e1' })).toBe(false)
  })
})
