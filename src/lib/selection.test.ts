import { describe, expect, it } from 'vitest'
import { defaultShapeGroup } from './shapes'
import { DEFAULT_TEXT } from './textOverlay'
import type { AudioTrack, TimelineEntry, TimelineState } from './timeline'
import { BLOCK_KIND_LABELS, trackModel } from './trackLayout'
import type { BlockKind } from './trackLayout'
import {
  anchorOf,
  isSelected,
  rangeSelection,
  sameSelection,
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
