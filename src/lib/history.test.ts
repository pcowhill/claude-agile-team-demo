import { describe, expect, it } from 'vitest'
import type { TimelineHistory } from './history'
import {
  HISTORY_LIMIT,
  emptyTimelineHistory,
  targetEditsText,
  timelineHistoryReducer,
} from './history'
import type { TimelineEntry, TimelineState } from './timeline'
import { audioTrackFromClip, imageOverlayFromClip, videoOverlayFromClip } from './timeline'
import type { LibraryClip } from './mediaLibrary'
import { defaultShapeGroup } from './shapes'

const entry = (id: string, clipId = `clip-${id}`): TimelineEntry => ({
  id,
  clipId,
  name: `${id}.mp4`,
  duration: 10,
  url: `blob:${id}`,
  inPoint: 0,
  outPoint: 10,
})

const addEntry = (history: TimelineHistory, id: string, clipId?: string): TimelineHistory =>
  timelineHistoryReducer(history, { type: 'entry-added', entry: entry(id, clipId) })

describe('timelineHistoryReducer (#189)', () => {
  it('passes timeline actions through and records the outgoing state', () => {
    const one = addEntry(emptyTimelineHistory, 'a')
    expect(one.present.entries.map((e) => e.id)).toEqual(['a'])
    expect(one.past).toEqual([emptyTimelineHistory.present])
    expect(one.future).toEqual([])
  })

  it('undoes to the previous state and redoes back, preserving references', () => {
    const two = addEntry(addEntry(emptyTimelineHistory, 'a'), 'b')
    const undone = timelineHistoryReducer(two, { type: 'edit-undone' })
    // The exact earlier state object comes back — reference equality is what
    // the app's unsaved-changes tracking compares with (#76).
    expect(undone.present).toBe(two.past[1])
    expect(undone.present.entries.map((e) => e.id)).toEqual(['a'])
    const redone = timelineHistoryReducer(undone, { type: 'edit-redone' })
    expect(redone.present).toBe(two.present)
    expect(redone.future).toEqual([])
  })

  it('is a same-reference no-op to undo with no past or redo with no future', () => {
    expect(timelineHistoryReducer(emptyTimelineHistory, { type: 'edit-undone' })).toBe(
      emptyTimelineHistory,
    )
    expect(timelineHistoryReducer(emptyTimelineHistory, { type: 'edit-redone' })).toBe(
      emptyTimelineHistory,
    )
  })

  it('does not record actions the timeline reducer treats as no-ops', () => {
    const one = addEntry(emptyTimelineHistory, 'a')
    // Moving a nonexistent entry returns the same timeline reference, so
    // the history must return the same history reference too — the change
    // never becomes a hollow undo step.
    expect(
      timelineHistoryReducer(one, { type: 'entry-moved', id: 'ghost', direction: 'up' }),
    ).toBe(one)
  })

  it('clears the redo line when a new edit follows an undo', () => {
    const two = addEntry(addEntry(emptyTimelineHistory, 'a'), 'b')
    const undone = timelineHistoryReducer(two, { type: 'edit-undone' })
    expect(undone.future).toHaveLength(1)
    const diverged = addEntry(undone, 'c')
    expect(diverged.future).toEqual([])
    expect(diverged.present.entries.map((e) => e.id)).toEqual(['a', 'c'])
    // The undone-then-abandoned 'b' state is unreachable now.
    expect(timelineHistoryReducer(diverged, { type: 'edit-redone' })).toBe(diverged)
  })

  it('keeps at most HISTORY_LIMIT undo steps, dropping the oldest', () => {
    let history = emptyTimelineHistory
    for (let index = 0; index < HISTORY_LIMIT + 5; index++) {
      history = addEntry(history, `e${index}`)
    }
    expect(history.past).toHaveLength(HISTORY_LIMIT)
    // The oldest surviving state is the one 100 edits back, not the start.
    expect(history.past[0].entries).toHaveLength(5)
    let undos = 0
    while (history.past.length > 0) {
      history = timelineHistoryReducer(history, { type: 'edit-undone' })
      undos++
    }
    expect(undos).toBe(HISTORY_LIMIT)
    expect(history.present.entries).toHaveLength(5)
  })

  it('clears the whole history when the timeline is replaced (open/new project)', () => {
    const two = addEntry(addEntry(emptyTimelineHistory, 'a'), 'b')
    const undone = timelineHistoryReducer(two, { type: 'edit-undone' })
    const replacement: TimelineState = { entries: [entry('opened')] }
    const replaced = timelineHistoryReducer(undone, {
      type: 'timeline-replaced',
      timeline: replacement,
    })
    expect(replaced.present).toBe(replacement)
    expect(replaced.past).toEqual([])
    expect(replaced.future).toEqual([])
  })

  it('clears the whole history when a library clip removal touches the timeline', () => {
    // Undo must never restore a state referencing a removed clip: its object
    // URL is revoked at removal, so such a state could never play again.
    const two = addEntry(addEntry(emptyTimelineHistory, 'a'), 'b')
    const cleared = timelineHistoryReducer(two, {
      type: 'entries-removed-for-clip',
      clipId: 'clip-b',
    })
    expect(cleared.present.entries.map((e) => e.id)).toEqual(['a'])
    expect(cleared.past).toEqual([])
    expect(cleared.future).toEqual([])
  })

  it('clears the history for a still overlay whose library clip is removed (#294)', () => {
    // An image overlay lives in the same lane as a video one, so it is
    // covered by the same clip-removal rule — pinned rather than assumed,
    // because "the collection already handles it" is exactly the kind of
    // claim that stops being true when someone splits the collection.
    const withStill = timelineHistoryReducer(addEntry(emptyTimelineHistory, 'a'), {
      type: 'video-overlay-added',
      overlay: {
        id: 'i1', kind: 'image', clipId: 'clip-logo', name: 'logo.png', duration: 5,
        url: 'blob:logo', offset: 0, inPoint: 0, outPoint: 5,
        x: 0.6, y: 0.6, width: 0.35, height: 0.35,
      },
    })
    expect(withStill.present.videoOverlays).toHaveLength(1)
    const cleared = timelineHistoryReducer(withStill, {
      type: 'entries-removed-for-clip',
      clipId: 'clip-logo',
    })
    expect(cleared.present.videoOverlays ?? []).toEqual([])
    expect(cleared.past).toEqual([])
    expect(cleared.future).toEqual([])
  })

  it('keeps the history when a library clip removal touches nothing on the timeline', () => {
    const one = addEntry(emptyTimelineHistory, 'a')
    // No timeline state — past, present, or future — references this clip.
    expect(
      timelineHistoryReducer(one, { type: 'entries-removed-for-clip', clipId: 'unused-clip' }),
    ).toBe(one)
  })

  it('judges a batch removal once, over the whole set (#293)', () => {
    // One referenced clip and one unreferenced clip in the same batch: the
    // batch clears the history, exactly as the equivalent run of single
    // removals would — the referenced one decides.
    const two = addEntry(addEntry(emptyTimelineHistory, 'a'), 'b')
    const cleared = timelineHistoryReducer(two, {
      type: 'entries-removed-for-clips',
      clipIds: ['clip-b', 'never-used'],
    })
    expect(cleared.present.entries.map((e) => e.id)).toEqual(['a'])
    expect(cleared.past).toEqual([])
    expect(cleared.future).toEqual([])
  })

  it('keeps the history when a batch removal references nothing held (#293)', () => {
    const one = addEntry(emptyTimelineHistory, 'a')
    expect(
      timelineHistoryReducer(one, {
        type: 'entries-removed-for-clips',
        clipIds: ['unused-one', 'unused-two'],
      }),
    ).toBe(one)
    expect(timelineHistoryReducer(one, { type: 'entries-removed-for-clips', clipIds: [] })).toBe(one)
  })

  it('clears the history for a batch whose clip only a held state references (#293)', () => {
    // The entry was edited off the timeline before the batch removal, so the
    // present is untouched — but `past` still holds it and its URL is
    // revoked. The batch rule must look past the present, like the single one.
    let history = addEntry(emptyTimelineHistory, 'a', 'clip-x')
    history = timelineHistoryReducer(history, { type: 'entry-removed', id: 'a' })
    const cleared = timelineHistoryReducer(history, {
      type: 'entries-removed-for-clips',
      clipIds: ['clip-x', 'clip-y'],
    })
    expect(cleared.present).toBe(history.present)
    expect(cleared.past).toEqual([])
    expect(timelineHistoryReducer(cleared, { type: 'edit-undone' })).toBe(cleared)
  })

  it('a batch removal is one history event, not one per clip (#293)', () => {
    // Three adds, then a batch removing two clips neither the present nor
    // any held state keeps: the history survives intact and undo still steps
    // back through the individual adds.
    let history = addEntry(emptyTimelineHistory, 'a', 'clip-a')
    history = addEntry(history, 'b', 'clip-b')
    const pastDepth = history.past.length
    const removed = timelineHistoryReducer(history, {
      type: 'entries-removed-for-clips',
      clipIds: ['gone-one', 'gone-two'],
    })
    expect(removed).toBe(history)
    expect(removed.past).toHaveLength(pastDepth)
  })

  it('clears the history when only a past state references the removed clip', () => {
    // The entry was edited off the timeline before its clip was removed, so
    // the present is untouched by the removal — but the pre-removal state in
    // `past` still holds the entry, and its object URL is revoked. Undo must
    // not resurrect it.
    let history = addEntry(emptyTimelineHistory, 'a', 'clip-x')
    history = timelineHistoryReducer(history, { type: 'entry-removed', id: 'a' })
    const cleared = timelineHistoryReducer(history, {
      type: 'entries-removed-for-clip',
      clipId: 'clip-x',
    })
    expect(cleared.present).toBe(history.present)
    expect(cleared.past).toEqual([])
    expect(cleared.future).toEqual([])
    expect(timelineHistoryReducer(cleared, { type: 'edit-undone' })).toBe(cleared)
  })

  it('clears the history when only a future state references the removed clip', () => {
    // Add, undo (the state holding the entry moves to `future`), then remove
    // the clip: redo must not resurrect the entry.
    const added = addEntry(emptyTimelineHistory, 'a', 'clip-x')
    const undone = timelineHistoryReducer(added, { type: 'edit-undone' })
    const cleared = timelineHistoryReducer(undone, {
      type: 'entries-removed-for-clip',
      clipId: 'clip-x',
    })
    expect(cleared.present).toBe(undone.present)
    expect(cleared.past).toEqual([])
    expect(cleared.future).toEqual([])
    expect(timelineHistoryReducer(cleared, { type: 'edit-redone' })).toBe(cleared)
  })
})

describe('targetEditsText (#189)', () => {
  const input = (type: string) => {
    const element = document.createElement('input')
    element.type = type
    return element
  }

  it('claims text-editing contexts for the browser and leaves the rest to the timeline', () => {
    expect(targetEditsText(document.createElement('textarea'))).toBe(true)
    expect(targetEditsText(input('text'))).toBe(true)
    expect(targetEditsText(input('number'))).toBe(true)
    expect(targetEditsText(input('range'))).toBe(false)
    expect(targetEditsText(input('checkbox'))).toBe(false)
    expect(targetEditsText(input('color'))).toBe(false)
    expect(targetEditsText(document.createElement('button'))).toBe(false)
    expect(targetEditsText(document.body)).toBe(false)
    expect(targetEditsText(null)).toBe(false)
  })
})

describe('freeze frame is one undo step (#379)', () => {
  const frozenStill: TimelineEntry = {
    id: 'fz',
    clipId: 'clip-fz',
    name: 'Freeze 0:04.png',
    duration: 2,
    url: 'blob:fz',
    inPoint: 0,
    outPoint: 2,
    kind: 'image',
  }

  it('undoing once removes the cut and the still together', () => {
    const one = addEntry(emptyTimelineHistory, 'a')
    const frozen = timelineHistoryReducer(one, {
      type: 'frame-frozen',
      still: frozenStill,
      placement: { kind: 'split', entryId: 'a', atSourceTime: 4, newEntryId: 'a2' },
    })
    expect(frozen.present.entries.map((e) => e.id)).toEqual(['a', 'fz', 'a2'])
    expect(frozen.past).toHaveLength(2)

    const undone = timelineHistoryReducer(frozen, { type: 'edit-undone' })
    expect(undone.present).toBe(one.present)

    const redone = timelineHistoryReducer(undone, { type: 'edit-redone' })
    expect(redone.present).toBe(frozen.present)
  })

  it('a refused freeze records no history step', () => {
    const one = addEntry(emptyTimelineHistory, 'a')
    expect(
      timelineHistoryReducer(one, {
        type: 'frame-frozen',
        still: frozenStill,
        // The trim window's edge: the razor refuses, so the freeze does.
        placement: { kind: 'split', entryId: 'a', atSourceTime: 0, newEntryId: 'a2' },
      }),
    ).toBe(one)
  })
})

describe('a placed screen + camera take is one undo step (#388)', () => {
  it('undoing once removes the entry and the overlay together', () => {
    const one = addEntry(emptyTimelineHistory, 'a')
    const placed = timelineHistoryReducer(one, {
      type: 'recording-pair-placed',
      entry: entry('scr'),
      overlay: {
        id: 'cam',
        clipId: 'clip-cam',
        name: 'Webcam recording 1.webm',
        duration: 6,
        url: 'blob:cam',
        offset: 0,
        inPoint: 0,
        outPoint: 6,
        x: 0.62,
        y: 0.62,
        width: 0.35,
        height: 0.35,
      },
    })
    expect(placed.present.entries.map((e) => e.id)).toEqual(['a', 'scr'])
    expect(placed.present.videoOverlays).toHaveLength(1)
    expect(placed.past).toHaveLength(2)

    const undone = timelineHistoryReducer(placed, { type: 'edit-undone' })
    expect(undone.present).toBe(one.present)
    expect(undone.present.videoOverlays ?? []).toHaveLength(0)

    const redone = timelineHistoryReducer(undone, { type: 'edit-redone' })
    expect(redone.present).toBe(placed.present)
  })

  it('a refused placement records no history step', () => {
    const one = addEntry(emptyTimelineHistory, 'a')
    expect(
      timelineHistoryReducer(one, {
        type: 'recording-pair-placed',
        // The taken id refuses the whole action — no half-arrival to undo.
        entry: entry('a'),
        overlay: {
          id: 'cam',
          clipId: 'clip-cam',
          name: 'Webcam recording 1.webm',
          duration: 6,
          url: 'blob:cam',
          offset: 0,
          inPoint: 0,
          outPoint: 6,
          x: 0.62,
          y: 0.62,
          width: 0.35,
          height: 0.35,
        },
      }),
    ).toBe(one)
  })
})

describe('rename is one undo step (#405)', () => {
  it('records the rename, undoes to the old name, and redoes back', () => {
    const withEntry = addEntry(emptyTimelineHistory, 'a')
    const renamed = timelineHistoryReducer(withEntry, {
      type: 'element-renamed',
      id: 'a',
      name: 'Intro',
    })
    expect(renamed.present.entries[0].name).toBe('Intro')
    expect(renamed.past).toHaveLength(2)
    const undone = timelineHistoryReducer(renamed, { type: 'edit-undone' })
    expect(undone.present.entries[0].name).toBe('a.mp4')
    const redone = timelineHistoryReducer(undone, { type: 'edit-redone' })
    expect(redone.present.entries[0].name).toBe('Intro')
  })

  it('a rejected rename (empty, unchanged, unknown id) records no history step', () => {
    const withEntry = addEntry(emptyTimelineHistory, 'a')
    for (const action of [
      { type: 'element-renamed', id: 'a', name: '   ' },
      { type: 'element-renamed', id: 'a', name: 'a.mp4' },
      { type: 'element-renamed', id: 'missing', name: 'Intro' },
    ] as const) {
      expect(timelineHistoryReducer(withEntry, action)).toBe(withEntry)
    }
  })
})

describe('Match levels is one undo step (#691)', () => {
  const clip = (id: string, kind: 'video' | 'audio'): LibraryClip => ({
    id: `clip-${id}`,
    name: `${id}.webm`,
    duration: 10,
    url: `blob:${id}`,
    kind,
  })
  const withThree = (): TimelineHistory => {
    let history = addEntry(emptyTimelineHistory, 'a')
    history = timelineHistoryReducer(history, {
      type: 'video-overlay-added',
      overlay: videoOverlayFromClip(clip('pip', 'video'), 'pip'),
    })
    history = timelineHistoryReducer(history, {
      type: 'audio-track-added',
      track: audioTrackFromClip(clip('music', 'audio'), 'music'),
    })
    return history
  }

  it('sets an entry, an overlay and a track in one step, and one Undo restores all three', () => {
    const before = withThree()
    const matched = timelineHistoryReducer(before, {
      type: 'volumes-matched',
      volumes: [
        { kind: 'entry', id: 'a', volume: 0.5 },
        { kind: 'video-overlay', id: 'pip', volume: 0.25 },
        { kind: 'audio-track', id: 'music', volume: 0.8 },
      ],
    })
    expect(matched.present.entries[0].volume).toBe(0.5)
    expect(matched.present.videoOverlays![0].volume).toBe(0.25)
    expect(matched.present.audioTracks![0].volume).toBe(0.8)
    expect(matched.past).toHaveLength(before.past.length + 1)
    const undone = timelineHistoryReducer(matched, { type: 'edit-undone' })
    expect(undone.present).toBe(before.present)
    expect(undone.present.entries[0].volume).toBeUndefined()
    expect(undone.present.videoOverlays![0].volume ?? 1).toBe(1)
    expect(undone.present.audioTracks![0].volume).toBeUndefined()
  })

  it('records no step when nothing changes: every Volume already there, or no such element', () => {
    const before = withThree()
    expect(
      timelineHistoryReducer(before, {
        type: 'volumes-matched',
        volumes: [
          { kind: 'entry', id: 'a', volume: 1 },
          { kind: 'audio-track', id: 'gone', volume: 0.5 },
          { kind: 'entry', id: 'a', volume: Number.NaN },
        ],
      }),
    ).toBe(before)
    expect(timelineHistoryReducer(before, { type: 'volumes-matched', volumes: [] })).toBe(before)
  })

  it('clamps to 0–4, as each Volume field does (#692)', () => {
    const matched = timelineHistoryReducer(withThree(), {
      type: 'volumes-matched',
      volumes: [
        { kind: 'entry', id: 'a', volume: 7 },
        { kind: 'audio-track', id: 'music', volume: -1 },
      ],
    })
    expect(matched.present.entries[0].volume).toBe(4)
    expect(matched.present.audioTracks![0].volume).toBe(0)
  })
})

describe('Delete on the Timeline selection is one undo step (#1145, step 3)', () => {
  const clip = (id: string, kind: 'video' | 'audio'): LibraryClip => ({
    id: `clip-${id}`,
    name: `${id}.webm`,
    duration: 10,
    url: `blob:${id}`,
    kind,
  })
  // One element of every kind a Timeline block selects, and two entries
  // that are not selected either side of the selected one.
  const withEveryKind = (): TimelineHistory => {
    let history = addEntry(addEntry(addEntry(emptyTimelineHistory, 'a'), 'b'), 'c')
    for (const action of [
      { type: 'video-overlay-added', overlay: videoOverlayFromClip(clip('pip', 'video'), 'pip') },
      { type: 'audio-track-added', track: audioTrackFromClip(clip('music', 'audio'), 'music') },
      {
        type: 'text-added',
        text: { id: 't1', content: 'Hi', offset: 0, duration: 2, x: 0.5, y: 0.5, font: 'sans', size: 0.1, color: '#ffffff', bold: false, italic: false },
      },
      { type: 'shape-group-added', group: defaultShapeGroup('g1', 's1', 1) },
    ] as const) {
      history = timelineHistoryReducer(history, action)
    }
    return history
  }
  const selected = [
    { kind: 'entry', id: 'b' },
    { kind: 'video-overlay', id: 'pip' },
    { kind: 'audio-track', id: 'music' },
    { kind: 'text', id: 't1' },
    { kind: 'shape-group', id: 'g1' },
  ] as const

  it('removes every selected element of every kind, and one Undo restores them all', () => {
    const before = withEveryKind()
    const removed = timelineHistoryReducer(before, { type: 'elements-removed', elements: selected })
    expect(removed.present.entries.map((e) => e.id)).toEqual(['a', 'c'])
    expect(removed.present.videoOverlays ?? []).toEqual([])
    expect(removed.present.audioTracks ?? []).toEqual([])
    expect(removed.present.texts ?? []).toEqual([])
    expect(removed.present.shapeGroups ?? []).toEqual([])
    expect(removed.past).toHaveLength(before.past.length + 1)

    const undone = timelineHistoryReducer(removed, { type: 'edit-undone' })
    expect(undone.present).toBe(before.present)
    const redone = timelineHistoryReducer(undone, { type: 'edit-redone' })
    expect(redone.present).toBe(removed.present)
  })

  it('leaves the timeline as the same removals one by one would', () => {
    const before = withEveryKind()
    const batch = timelineHistoryReducer(before, { type: 'elements-removed', elements: selected })
    const oneByOne = [
      { type: 'entry-removed', id: 'b' },
      { type: 'video-overlay-removed', id: 'pip' },
      { type: 'audio-track-removed', id: 'music' },
      { type: 'text-removed', id: 't1' },
      { type: 'shape-group-removed', id: 'g1' },
    ] as const
    const single = oneByOne.reduce((history, action) => timelineHistoryReducer(history, action), before)
    expect(batch.present).toEqual(single.present)
    // Five steps one by one, one as a batch.
    expect(single.past).toHaveLength(before.past.length + 5)
  })

  it('records nothing when every element is already gone, or none is given', () => {
    const before = withEveryKind()
    const gone = [
      { kind: 'entry', id: 'zz' },
      { kind: 'video-overlay', id: 'zz' },
      { kind: 'audio-track', id: 'zz' },
      { kind: 'text', id: 'zz' },
      { kind: 'shape-group', id: 'zz' },
    ] as const
    expect(timelineHistoryReducer(before, { type: 'elements-removed', elements: gone })).toBe(before)
    expect(timelineHistoryReducer(before, { type: 'elements-removed', elements: [] })).toBe(before)
  })
})

describe('dragging several blocks together is one undo step (#1145, step 4a)', () => {
  const clip = (id: string, kind: LibraryClip['kind']): LibraryClip => ({
    id: `clip-${id}`,
    name: `${id}.webm`,
    duration: 10,
    url: `blob:${id}`,
    kind,
  })
  const withEveryRetimedKind = (): TimelineHistory => {
    let history = addEntry(emptyTimelineHistory, 'a')
    for (const action of [
      { type: 'video-overlay-added', overlay: videoOverlayFromClip(clip('pip', 'video'), 'pip') },
      { type: 'video-overlay-added', overlay: imageOverlayFromClip(clip('logo', 'image'), 'logo', 1) },
      { type: 'audio-track-added', track: audioTrackFromClip(clip('music', 'audio'), 'music') },
      {
        type: 'text-added',
        text: { id: 't1', content: 'Hi', offset: 2, duration: 2, x: 0.5, y: 0.5, font: 'sans', size: 0.1, color: '#ffffff', bold: false, italic: false },
      },
      { type: 'shape-group-added', group: { ...defaultShapeGroup('g1', 's1', 1), offset: 3 } },
    ] as const) {
      history = timelineHistoryReducer(history, action)
    }
    return history
  }
  const moves = [
    { kind: 'video-overlay', id: 'pip', offset: 1.5 },
    { kind: 'video-overlay', id: 'logo', offset: 2.5 },
    { kind: 'audio-track', id: 'music', offset: 1.5 },
    { kind: 'text', id: 't1', offset: 3.5 },
    { kind: 'shape-group', id: 'g1', offset: 4.5 },
  ] as const

  it('gives every element its new start, changing nothing else, and one Undo puts them all back', () => {
    const before = withEveryRetimedKind()
    const moved = timelineHistoryReducer(before, { type: 'elements-retimed', moves })
    const overlays = moved.present.videoOverlays ?? []
    expect(overlays.map((o) => [o.id, o.offset])).toEqual([
      ['pip', 1.5],
      ['logo', 2.5],
    ])
    expect(moved.present.audioTracks?.map((t) => t.offset)).toEqual([1.5])
    expect(moved.present.texts?.map((t) => t.offset)).toEqual([3.5])
    expect(moved.present.shapeGroups?.map((g) => g.offset)).toEqual([4.5])
    // Only the start: every other field is as it was.
    const { offset: _o1, ...pipBefore } = (before.present.videoOverlays ?? [])[0]
    const { offset: _o2, ...pipAfter } = overlays[0]
    expect(pipAfter).toEqual(pipBefore)
    const { offset: _o3, ...logoBefore } = (before.present.videoOverlays ?? [])[1]
    const { offset: _o4, ...logoAfter } = overlays[1]
    expect(logoAfter).toEqual(logoBefore)
    expect(moved.past).toHaveLength(before.past.length + 1)

    const undone = timelineHistoryReducer(moved, { type: 'edit-undone' })
    expect(undone.present).toBe(before.present)
    const redone = timelineHistoryReducer(undone, { type: 'edit-redone' })
    expect(redone.present).toBe(moved.present)
  })

  it('leaves the timeline as the same retimes one by one would', () => {
    const before = withEveryRetimedKind()
    const batch = timelineHistoryReducer(before, { type: 'elements-retimed', moves })
    const single = moves.reduce(
      (history, move) => timelineHistoryReducer(history, { type: 'elements-retimed', moves: [move] }),
      before,
    )
    expect(batch.present).toEqual(single.present)
    expect(single.past).toHaveLength(before.past.length + 5)
  })

  it('records nothing for a sequence entry, an element already gone, a start it already has, or no moves', () => {
    const before = withEveryRetimedKind()
    expect(timelineHistoryReducer(before, { type: 'elements-retimed', moves: [{ kind: 'entry', id: 'a', offset: 4 }] })).toBe(before)
    expect(timelineHistoryReducer(before, { type: 'elements-retimed', moves: [{ kind: 'text', id: 'zz', offset: 4 }] })).toBe(before)
    expect(timelineHistoryReducer(before, { type: 'elements-retimed', moves: [{ kind: 'text', id: 't1', offset: 2 }] })).toBe(before)
    expect(timelineHistoryReducer(before, { type: 'elements-retimed', moves: [] })).toBe(before)
  })
})

describe('dragging several clips together is one undo step (#1145, step 4b)', () => {
  const withClipsAndText = (): TimelineHistory => {
    let history = ['a', 'b', 'c', 'd'].reduce((each, id) => addEntry(each, id), emptyTimelineHistory)
    history = timelineHistoryReducer(history, {
      type: 'text-added',
      text: { id: 't1', content: 'Hi', offset: 2, duration: 2, x: 0.5, y: 0.5, font: 'sans', size: 0.1, color: '#ffffff', bold: false, italic: false },
    })
    return history
  }

  it('moves the run and the text in one step, and one Undo puts them all back', () => {
    const before = withClipsAndText()
    const moved = timelineHistoryReducer(before, {
      type: 'entries-moved',
      ids: ['a', 'c'],
      to: 2,
      retimes: [{ kind: 'text', id: 't1', offset: 7 }],
    })
    expect(moved.present.entries.map((e) => e.id)).toEqual(['b', 'd', 'a', 'c'])
    expect(moved.present.texts?.map((t) => t.offset)).toEqual([7])
    expect(moved.past).toHaveLength(before.past.length + 1)
    const undone = timelineHistoryReducer(moved, { type: 'edit-undone' })
    expect(undone.present).toBe(before.present)
    const redone = timelineHistoryReducer(undone, { type: 'edit-redone' })
    expect(redone.present).toBe(moved.present)
  })

  it('records nothing for a run already in place with no follower to move, or for clips that are gone', () => {
    const before = withClipsAndText()
    expect(timelineHistoryReducer(before, { type: 'entries-moved', ids: ['a', 'b'], to: 0, retimes: [] })).toBe(before)
    expect(timelineHistoryReducer(before, { type: 'entries-moved', ids: ['zz'], to: 1, retimes: [] })).toBe(before)
    expect(
      timelineHistoryReducer(before, { type: 'entries-moved', ids: ['a'], to: 0, retimes: [{ kind: 'text', id: 't1', offset: 2 }] }),
    ).toBe(before)
  })
})

describe('batch add from a library selection (#292)', () => {
  const track = {
    id: 't1',
    clipId: 'clip-t1',
    name: 't1.mp3',
    duration: 4,
    url: 'blob:t1',
    offset: 0,
    inPoint: 0,
    outPoint: 4,
  }

  it('is one undo step for the whole batch, entries and tracks together', () => {
    const batch = timelineHistoryReducer(emptyTimelineHistory, {
      type: 'clips-added',
      entries: [entry('a'), entry('b')],
      audioTracks: [track],
    })
    expect(batch.present.entries.map((e) => e.id)).toEqual(['a', 'b'])
    expect(batch.present.audioTracks?.map((t) => t.id)).toEqual(['t1'])
    expect(batch.past).toHaveLength(1)

    const undone = timelineHistoryReducer(batch, { type: 'edit-undone' })
    expect(undone.present).toBe(emptyTimelineHistory.present)
    expect(undone.past).toEqual([])

    const redone = timelineHistoryReducer(undone, { type: 'edit-redone' })
    expect(redone.present).toBe(batch.present)
  })

  it('records nothing for an empty batch', () => {
    const one = addEntry(emptyTimelineHistory, 'a')
    expect(
      timelineHistoryReducer(one, { type: 'clips-added', entries: [], audioTracks: [] }),
    ).toBe(one)
  })
})
