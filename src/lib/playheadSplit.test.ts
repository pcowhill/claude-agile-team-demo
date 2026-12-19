import { describe, expect, it } from 'vitest'
import type { AudioTrack, TimelineEntry, TimelineState } from './timeline'
import { audioTracksOf, timelineReducer, videoOverlaysOf } from './timeline'
import type { VideoOverlay } from './videoOverlay'
import { PLAYHEAD_SPLIT_REFUSALS, playheadSplitAt } from './playheadSplit'
import type { PlayheadSplit } from './playheadSplit'
import { splitTargetAt } from './playback'
import type { Selection } from './selection'

// Split at the playhead (#1146, step 1). The sequence is two clips, `a`
// (sequence 0–10, source 2–12) and `b` (sequence 10–18, source 0–8); an
// audio track and a video overlay sit over them by their own starts.

const entry = (id: string, inPoint: number, outPoint: number): TimelineEntry => ({
  id,
  clipId: `clip-${id}`,
  name: `${id}.mp4`,
  duration: 30,
  url: `blob:${id}`,
  inPoint,
  outPoint,
})

const track: AudioTrack = {
  id: 'music',
  clipId: 'clip-music',
  name: 'music.mp3',
  duration: 60,
  url: 'blob:music',
  offset: 4,
  inPoint: 2,
  outPoint: 12,
}

const overlay: VideoOverlay = {
  id: 'pip',
  clipId: 'clip-pip',
  name: 'pip.mp4',
  duration: 40,
  url: 'blob:pip',
  offset: 3,
  inPoint: 1,
  outPoint: 11,
  x: 0.6,
  y: 0.6,
  width: 0.3,
  height: 0.3,
}

const state = (fields: Partial<TimelineState> = {}): TimelineState => ({
  entries: [entry('a', 2, 12), entry('b', 0, 8)],
  audioTracks: [track],
  videoOverlays: [overlay],
  ...fields,
})

const select = (kind: Selection['kind'], id: string): Selection[] => [{ kind, id }]

/** The action App dispatches for a split, with fixed new ids. */
const apply = (timeline: TimelineState, split: PlayheadSplit): TimelineState =>
  split.kind === 'entry'
    ? timelineReducer(timeline, { type: 'entry-split', id: split.id, atSourceTime: split.atSourceTime, newEntryId: 'new' })
    : timelineReducer(timeline, {
        type: 'element-split',
        kind: split.kind,
        id: split.id,
        atSourceTime: split.atSourceTime,
        newId: 'new',
      })

describe('playheadSplitAt (#1146)', () => {
  it('with nothing selected, splits the entry under the playhead, as the Preview’s razor does', () => {
    const timeline = state()
    expect(playheadSplitAt(timeline, [], 13)).toEqual({ split: { kind: 'entry', id: 'b', atSourceTime: 3 } })
    expect(splitTargetAt(timeline, 13)).toEqual({ entryId: 'b', atSourceTime: 3 })
    const after = apply(timeline, { kind: 'entry', id: 'b', atSourceTime: 3 })
    expect(after.entries.map((each) => [each.id, each.inPoint, each.outPoint])).toEqual([
      ['a', 2, 12],
      ['b', 0, 3],
      ['new', 3, 8],
    ])
  })

  it('with nothing selected, refuses on a cut, at the end, and on an empty sequence', () => {
    expect(playheadSplitAt(state(), [], 10)).toEqual({ refusal: 'edge' })
    expect(playheadSplitAt(state(), [], 0)).toEqual({ refusal: 'edge' })
    expect(playheadSplitAt(state(), [], 18)).toEqual({ refusal: 'edge' })
    expect(playheadSplitAt({ entries: [] }, [], 0)).toEqual({ refusal: 'nothing' })
  })

  it('splits a selected entry at the playhead, and refuses where the playhead is not inside it', () => {
    expect(playheadSplitAt(state(), select('entry', 'a'), 4.5)).toEqual({
      split: { kind: 'entry', id: 'a', atSourceTime: 6.5 },
    })
    expect(playheadSplitAt(state(), select('entry', 'a'), 13)).toEqual({ refusal: 'outside' })
    expect(playheadSplitAt(state(), select('entry', 'b'), 4.5)).toEqual({ refusal: 'outside' })
    expect(playheadSplitAt(state(), select('entry', 'a'), 0)).toEqual({ refusal: 'edge' })
    // The cut between a and b is a's end and b's start: an edge of either.
    expect(playheadSplitAt(state(), select('entry', 'a'), 10)).toEqual({ refusal: 'edge' })
    expect(playheadSplitAt(state(), select('entry', 'b'), 10)).toEqual({ refusal: 'edge' })
  })

  it('refuses inside a transition’s overlap, for either entry it blends', () => {
    // A 2 s crossfade: b starts at 8, so the overlap is 8–10.
    const timeline = state({ transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 2 }] })
    expect(playheadSplitAt(timeline, [], 9)).toEqual({ refusal: 'transition' })
    expect(playheadSplitAt(timeline, select('entry', 'a'), 9)).toEqual({ refusal: 'transition' })
    expect(playheadSplitAt(timeline, select('entry', 'b'), 9)).toEqual({ refusal: 'transition' })
    // Past the overlap, b splits as usual: 13 is 5 s into b.
    expect(playheadSplitAt(timeline, select('entry', 'b'), 13)).toEqual({
      split: { kind: 'entry', id: 'b', atSourceTime: 5 },
    })
  })

  it('splits a selected audio track at the playhead, through element-split', () => {
    // The track plays its source 2–12 from sequence 4 to 14.
    const result = playheadSplitAt(state(), select('audio-track', 'music'), 7)
    expect(result).toEqual({ split: { kind: 'audio-track', id: 'music', atSourceTime: 5 } })
    if (!('split' in result)) throw new Error('expected a split')
    const parts = audioTracksOf(apply(state(), result.split))
    expect(parts.map((each) => [each.id, each.offset, each.inPoint, each.outPoint])).toEqual([
      ['music', 4, 2, 5],
      ['new', 7, 5, 12],
    ])
  })

  it('refuses a selected track outside its window and on its edges', () => {
    expect(playheadSplitAt(state(), select('audio-track', 'music'), 3)).toEqual({ refusal: 'outside' })
    expect(playheadSplitAt(state(), select('audio-track', 'music'), 15)).toEqual({ refusal: 'outside' })
    expect(playheadSplitAt(state(), select('audio-track', 'music'), 4)).toEqual({ refusal: 'edge' })
    expect(playheadSplitAt(state(), select('audio-track', 'music'), 14)).toEqual({ refusal: 'edge' })
  })

  it('splits a selected video overlay at the playhead, through its speed segments', () => {
    // The overlay plays its source 1–11 from sequence 3 to 13.
    const result = playheadSplitAt(state(), select('video-overlay', 'pip'), 5)
    expect(result).toEqual({ split: { kind: 'video-overlay', id: 'pip', atSourceTime: 3 } })
    if (!('split' in result)) throw new Error('expected a split')
    const parts = videoOverlaysOf(apply(state(), result.split))
    expect(parts.map((each) => [each.id, each.offset, each.inPoint, each.outPoint])).toEqual([
      ['pip', 3, 1, 3],
      ['new', 5, 3, 11],
    ])
    // At 2× over its first 4 s of source, the first 2 s on screen cover
    // them: 1 s past that, the source is 4 s + 1 s in, at 6.
    const fast = state({
      videoOverlays: [{ ...overlay, remaps: [{ id: 'r', kind: 'speed', start: 0, end: 4, factor: 2 }] }],
    })
    expect(playheadSplitAt(fast, select('video-overlay', 'pip'), 6)).toEqual({
      split: { kind: 'video-overlay', id: 'pip', atSourceTime: 6 },
    })
  })

  it('refuses an image overlay, text, a shape group, and several elements', () => {
    const image = state({ videoOverlays: [{ ...overlay, kind: 'image' }] })
    expect(playheadSplitAt(image, select('video-overlay', 'pip'), 5)).toEqual({ refusal: 'image' })
    expect(playheadSplitAt(state(), select('text', 't'), 5)).toEqual({ refusal: 'unsplittable' })
    expect(playheadSplitAt(state(), select('shape-group', 'g'), 5)).toEqual({ refusal: 'unsplittable' })
    expect(
      playheadSplitAt(
        state(),
        [
          { kind: 'entry', id: 'a' },
          { kind: 'audio-track', id: 'music' },
        ],
        5,
      ),
    ).toEqual({ refusal: 'several' })
  })

  it('has a tooltip for every refusal', () => {
    for (const reason of Object.values(PLAYHEAD_SPLIT_REFUSALS)) expect(reason).not.toBe('')
  })
})
