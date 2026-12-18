import { describe, expect, it } from 'vitest'
import { defaultShapeGroup } from './shapes'
import { DEFAULT_TEXT } from './textOverlay'
import type { AudioTrack, TimelineEntry, TimelineState } from './timeline'
import { BLOCK_KIND_LABELS, trackModel } from './trackLayout'
import type { BlockKind } from './trackLayout'
import { sameSelection, selectionExists, selectionOfBlock } from './selection'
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
