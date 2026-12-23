import { describe, expect, it } from 'vitest'
import type { LibraryClip } from './mediaLibrary'
import { MAX_OVERLAY_BORDER } from './overlayBorder'
import { MAX_OVERLAY_SHADOW_BLUR, MAX_OVERLAY_SHADOW_OFFSET } from './overlayShadow'
import type { AudioTrack, TimelineAction, TimelineState, TimelineTransition, ZoomSpec, ChapterMarker } from './timeline'
import {
  audioTrackFromClip,
  audioTracksOf,
  boundaryTransitions,
  transitionEverywhereChanges,
  effectiveDuration,
  entryOutputDuration,
  remapsOf,
  emptyTimeline,
  endWithVideoOutPoint,
  END_WITH_VIDEO_FADE_OUT,
  FIT_PHOTOS_MIN_SHARE,
  MARKER_TIME_EPSILON,
  fitPhotosShare,
  repeatToEndPlan,
  REPEAT_TO_END_MAX_COPIES,
  entryFromClip,
  defaultZoomFor,
  DEFAULT_SLATE_COLOR,
  DEFAULT_STILL_DURATION,
  DEFAULT_ZOOM,
  isSlateEntry,
  isStillEntry,
  isValidSlateColor,
  slateEntry,
  normalizedTimelineState,
  timelineReducer,
  textsOf,
  videoOverlayFromClip,
  videoOverlaysOf,
  totalDuration,
  transitionsOf,
  zoomsForEntry,
  zoomsOf,
  markersOf,
  nextMarkerName,
  markerAt,
  pictureEffectsForEntry,
  pictureEffectsOf,
} from './timeline'
import type { PictureEffect, PictureEffectSpec } from './pictureEffect'
import { emptyTimelineHistory, timelineHistoryReducer } from './history'
import type { RemapEffect, RemapSpec, TextOverlay, TimelineEntry, VideoOverlay, ZoomEffect } from './timeline'
import { overlayOutputDuration, overlayPlacementOf } from './videoOverlay'
import { audioTrackPlaybackAt, videoOverlayPlaybackAt } from './playback'
import { remapPlaybackAt } from './remap'
import { DEFAULT_SUBTITLE_STYLE, DEFAULT_TEXT, MAX_TEXT_SIZE, MIN_TEXT_SIZE } from './textOverlay'
import { zoomAt } from './zoom'
import { copyElementSettings, filterSettings } from './settingsClipboard'
import type { CopiedSettings, SettingsGroup } from './settingsClipboard'
import type { RedactionRegion } from './redaction'
import type { SpotlightRegion } from './spotlight'

const clip = (overrides: Partial<LibraryClip> = {}): LibraryClip => ({
  id: 'clip-1',
  name: 'clip.mp4',
  duration: 10,
  kind: 'video',
  url: 'blob:test',
  ...overrides,
})

const stateOf = (
  ...entries: Array<[id: string, duration?: number, inPoint?: number, outPoint?: number]>
): TimelineState => ({
  entries: entries.map(([id, duration = 10, inPoint = 0, outPoint = duration]) => ({
    id,
    clipId: `clip-${id}`,
    name: `${id}.mp4`,
    duration,
    url: `blob:${id}`,
    inPoint,
    outPoint,
  })),
})

const order = (state: TimelineState) => state.entries.map((entry) => entry.id)

describe('entryFromClip', () => {
  it('copies clip data, keeps a reference to the source clip, and starts untrimmed', () => {
    const source = clip({ id: 'lib-9', name: 'beach.mp4', duration: 42, url: 'blob:beach' })
    expect(entryFromClip(source, 'e1')).toEqual({
      id: 'e1',
      clipId: 'lib-9',
      name: 'beach.mp4',
      duration: 42,
      url: 'blob:beach',
      inPoint: 0,
      outPoint: 42,
    })
  })

  it('refuses an audio clip — the sequence carries video and stills only (#101)', () => {
    const audio = clip({ name: 'music.mp3', kind: 'audio' })
    expect(() => entryFromClip(audio, 'e1')).toThrow(
      'cannot add "music.mp3" to the sequence: it is an audio clip',
    )
  })

  it('creates a 5-second still entry from an image clip (#140)', () => {
    const image = clip({
      id: 'lib-7',
      name: 'logo.png',
      duration: 0,
      url: 'blob:logo',
      kind: 'image',
    })
    expect(entryFromClip(image, 'e1')).toEqual({
      id: 'e1',
      clipId: 'lib-7',
      name: 'logo.png',
      duration: DEFAULT_STILL_DURATION,
      url: 'blob:logo',
      inPoint: 0,
      outPoint: DEFAULT_STILL_DURATION,
      kind: 'image',
    })
    expect(DEFAULT_STILL_DURATION).toBe(5)
  })
})

describe('timelineReducer', () => {
  it('appends added entries in order', () => {
    let state = timelineReducer(emptyTimeline, {
      type: 'entry-added',
      entry: entryFromClip(clip(), 'a'),
    })
    state = timelineReducer(state, { type: 'entry-added', entry: entryFromClip(clip(), 'b') })
    expect(order(state)).toEqual(['a', 'b'])
  })

  it('allows the same library clip to appear more than once', () => {
    const source = clip()
    let state = timelineReducer(emptyTimeline, {
      type: 'entry-added',
      entry: entryFromClip(source, 'first'),
    })
    state = timelineReducer(state, {
      type: 'entry-added',
      entry: entryFromClip(source, 'second'),
    })
    expect(state.entries).toHaveLength(2)
    expect(state.entries[0].clipId).toBe(state.entries[1].clipId)
    expect(state.entries[0].id).not.toBe(state.entries[1].id)
  })

  it('removes an entry by id, leaving the rest in order', () => {
    const state = timelineReducer(stateOf(['a'], ['b'], ['c']), {
      type: 'entry-removed',
      id: 'b',
    })
    expect(order(state)).toEqual(['a', 'c'])
  })

  describe('entries-removed-for-clip', () => {
    it('removes every entry created from the clip, leaving the rest in order', () => {
      const source = clip({ id: 'lib-1' })
      const other = clip({ id: 'lib-2', name: 'other.mp4' })
      let state = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(source, 'a'),
      })
      state = timelineReducer(state, { type: 'entry-added', entry: entryFromClip(other, 'b') })
      state = timelineReducer(state, { type: 'entry-added', entry: entryFromClip(source, 'c') })

      const next = timelineReducer(state, { type: 'entries-removed-for-clip', clipId: 'lib-1' })
      expect(order(next)).toEqual(['b'])
    })

    it('returns the same state when no entry uses the clip', () => {
      const start = stateOf(['a'], ['b'])
      expect(
        timelineReducer(start, { type: 'entries-removed-for-clip', clipId: 'unused' }),
      ).toBe(start)
    })
  })

  describe('entries-removed-for-clips (#293)', () => {
    it('removes every item created from any clip in the batch, across all lanes', () => {
      const first = clip({ id: 'lib-1' })
      const second = clip({ id: 'lib-2', name: 'other.mp4' })
      const kept = clip({ id: 'lib-3', name: 'kept.mp4' })
      let state = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(first, 'a'),
      })
      state = timelineReducer(state, { type: 'entry-added', entry: entryFromClip(kept, 'b') })
      state = timelineReducer(state, { type: 'entry-added', entry: entryFromClip(second, 'c') })
      state = timelineReducer(state, {
        type: 'audio-track-added',
        track: audioTrackFromClip(
          { ...first, kind: 'audio', name: 'first.mp3' } as LibraryClip,
          't1',
        ),
      })
      state = timelineReducer(state, {
        type: 'video-overlay-added',
        overlay: videoOverlayFromClip(second, 'o1'),
      })

      const next = timelineReducer(state, {
        type: 'entries-removed-for-clips',
        clipIds: ['lib-1', 'lib-2'],
      })
      // Only the clip outside the batch survives, in every lane.
      expect(order(next)).toEqual(['b'])
      expect(next.audioTracks ?? []).toEqual([])
      expect(next.videoOverlays ?? []).toEqual([])
    })

    it('returns the same state when the batch matches nothing, or is empty', () => {
      const start = stateOf(['a'], ['b'])
      expect(
        timelineReducer(start, { type: 'entries-removed-for-clips', clipIds: ['unused', 'gone'] }),
      ).toBe(start)
      expect(timelineReducer(start, { type: 'entries-removed-for-clips', clipIds: [] })).toBe(start)
    })

    it('agrees with running the equivalent single removals one after another', () => {
      // The batch exists to be one undo-history event, not to remove
      // differently: the resulting timeline must be identical either way.
      const first = clip({ id: 'lib-1' })
      const second = clip({ id: 'lib-2', name: 'other.mp4' })
      const kept = clip({ id: 'lib-3', name: 'kept.mp4' })
      let state = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(first, 'a'),
      })
      state = timelineReducer(state, { type: 'entry-added', entry: entryFromClip(kept, 'b') })
      state = timelineReducer(state, { type: 'entry-added', entry: entryFromClip(second, 'c') })

      const batched = timelineReducer(state, {
        type: 'entries-removed-for-clips',
        clipIds: ['lib-1', 'lib-2'],
      })
      let singly = timelineReducer(state, { type: 'entries-removed-for-clip', clipId: 'lib-1' })
      singly = timelineReducer(singly, { type: 'entries-removed-for-clip', clipId: 'lib-2' })
      expect(batched).toEqual(singly)
    })

    it('never touches a color slate, which belongs to no library clip', () => {
      let start = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: slateEntry('s1'),
      })
      start = timelineReducer(start, {
        type: 'entry-added',
        entry: entryFromClip(clip({ id: 'lib-1' }), 'v'),
      })
      // A slate's clipId ('') matches no library clip, so no batch of real
      // library ids can sweep it up — the same reason the single removal
      // leaves slates alone.
      const state = timelineReducer(start, {
        type: 'entries-removed-for-clips',
        clipIds: ['lib-1', 'lib-2'],
      })
      expect(order(state)).toEqual(['s1'])
    })
  })

  it('moves an entry up and down', () => {
    const start = stateOf(['a'], ['b'], ['c'])
    expect(order(timelineReducer(start, { type: 'entry-moved', id: 'c', direction: 'up' }))).toEqual(
      ['a', 'c', 'b'],
    )
    expect(
      order(timelineReducer(start, { type: 'entry-moved', id: 'a', direction: 'down' })),
    ).toEqual(['b', 'a', 'c'])
  })

  it('ignores moves past either end and moves of unknown ids', () => {
    const start = stateOf(['a'], ['b'])
    expect(timelineReducer(start, { type: 'entry-moved', id: 'a', direction: 'up' })).toBe(start)
    expect(timelineReducer(start, { type: 'entry-moved', id: 'b', direction: 'down' })).toBe(start)
    expect(timelineReducer(start, { type: 'entry-moved', id: 'zz', direction: 'up' })).toBe(start)
  })

  it('moves an entry to any index in one action, the others closing up (#1141)', () => {
    const start = stateOf(['a'], ['b'], ['c'], ['d'])
    expect(order(timelineReducer(start, { type: 'entry-moved', id: 'a', to: 2 }))).toEqual(['b', 'c', 'a', 'd'])
    expect(order(timelineReducer(start, { type: 'entry-moved', id: 'd', to: 0 }))).toEqual(['d', 'a', 'b', 'c'])
    expect(order(timelineReducer(start, { type: 'entry-moved', id: 'b', to: 3 }))).toEqual(['a', 'c', 'd', 'b'])
    // Past either end clamps to it.
    expect(order(timelineReducer(start, { type: 'entry-moved', id: 'b', to: 99 }))).toEqual(['a', 'c', 'd', 'b'])
    expect(order(timelineReducer(start, { type: 'entry-moved', id: 'c', to: -4 }))).toEqual(['c', 'a', 'b', 'd'])
    // Its own place, a non-integer index or an unknown id changes nothing.
    expect(timelineReducer(start, { type: 'entry-moved', id: 'b', to: 1 })).toBe(start)
    expect(timelineReducer(start, { type: 'entry-moved', id: 'b', to: 1.5 })).toBe(start)
    expect(timelineReducer(start, { type: 'entry-moved', id: 'b', to: Number.NaN })).toBe(start)
    expect(timelineReducer(start, { type: 'entry-moved', id: 'zz', to: 0 })).toBe(start)
  })

  it('does not mutate the previous state', () => {
    const start = stateOf(['a'], ['b'])
    timelineReducer(start, { type: 'entry-moved', id: 'b', direction: 'up' })
    timelineReducer(start, { type: 'entry-removed', id: 'a' })
    timelineReducer(start, { type: 'entry-trimmed', id: 'a', inPoint: 2, outPoint: 8 })
    expect(order(start)).toEqual(['a', 'b'])
    expect(start.entries[0]).toMatchObject({ inPoint: 0, outPoint: 10 })
  })

  describe('entry-trimmed', () => {
    it('sets in and out points within the source duration', () => {
      const state = timelineReducer(stateOf(['a'], ['b']), {
        type: 'entry-trimmed',
        id: 'a',
        inPoint: 2.5,
        outPoint: 7,
      })
      expect(state.entries[0]).toMatchObject({ inPoint: 2.5, outPoint: 7 })
      expect(state.entries[1]).toMatchObject({ inPoint: 0, outPoint: 10 })
    })

    it('clamps points into [0, source duration]', () => {
      const state = timelineReducer(stateOf(['a', 10]), {
        type: 'entry-trimmed',
        id: 'a',
        inPoint: -5,
        outPoint: 99,
      })
      expect(state.entries[0]).toMatchObject({ inPoint: 0, outPoint: 10 })
    })

    it('rejects empty or inverted ranges', () => {
      const start = stateOf(['a', 10, 2, 8])
      expect(
        timelineReducer(start, { type: 'entry-trimmed', id: 'a', inPoint: 8, outPoint: 8 }),
      ).toBe(start)
      expect(
        timelineReducer(start, { type: 'entry-trimmed', id: 'a', inPoint: 9, outPoint: 3 }),
      ).toBe(start)
      // Clamping both above the duration collapses the range — also rejected.
      expect(
        timelineReducer(start, { type: 'entry-trimmed', id: 'a', inPoint: 50, outPoint: 60 }),
      ).toBe(start)
    })

    it('rejects non-finite points and unknown ids', () => {
      const start = stateOf(['a'])
      expect(
        timelineReducer(start, { type: 'entry-trimmed', id: 'a', inPoint: NaN, outPoint: 5 }),
      ).toBe(start)
      expect(
        timelineReducer(start, { type: 'entry-trimmed', id: 'a', inPoint: 0, outPoint: Infinity }),
      ).toBe(start)
      expect(
        timelineReducer(start, { type: 'entry-trimmed', id: 'zz', inPoint: 0, outPoint: 5 }),
      ).toBe(start)
    })

    it('trims one entry independently of another sharing the same source clip', () => {
      const source = clip({ duration: 20 })
      let state = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(source, 'first'),
      })
      state = timelineReducer(state, {
        type: 'entry-added',
        entry: entryFromClip(source, 'second'),
      })
      state = timelineReducer(state, {
        type: 'entry-trimmed',
        id: 'first',
        inPoint: 5,
        outPoint: 10,
      })
      expect(state.entries[0]).toMatchObject({ inPoint: 5, outPoint: 10 })
      expect(state.entries[1]).toMatchObject({ inPoint: 0, outPoint: 20 })
    })
  })

  describe('still entries (#140)', () => {
    const imageClip = clip({ id: 'img-1', name: 'logo.png', duration: 0, kind: 'image' })
    const stillState = () =>
      timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(imageClip, 'still'),
      })

    it('sets a still duration: duration and outPoint move together, inPoint stays 0', () => {
      const state = timelineReducer(stillState(), {
        type: 'still-duration-set',
        id: 'still',
        duration: 2.5,
      })
      expect(state.entries[0]).toMatchObject({
        duration: 2.5,
        inPoint: 0,
        outPoint: 2.5,
        kind: 'image',
      })
      expect(effectiveDuration(state.entries[0])).toBe(2.5)
      expect(isStillEntry(state.entries[0])).toBe(true)
    })

    it('accepts any positive duration, however long', () => {
      const state = timelineReducer(stillState(), {
        type: 'still-duration-set',
        id: 'still',
        duration: 600,
      })
      expect(effectiveDuration(state.entries[0])).toBe(600)
    })

    it('rejects a non-positive or non-finite duration, and unknown ids', () => {
      const start = stillState()
      expect(timelineReducer(start, { type: 'still-duration-set', id: 'still', duration: 0 })).toBe(start)
      expect(timelineReducer(start, { type: 'still-duration-set', id: 'still', duration: -1 })).toBe(start)
      expect(timelineReducer(start, { type: 'still-duration-set', id: 'still', duration: NaN })).toBe(start)
      expect(
        timelineReducer(start, { type: 'still-duration-set', id: 'still', duration: Infinity }),
      ).toBe(start)
      expect(timelineReducer(start, { type: 'still-duration-set', id: 'zz', duration: 3 })).toBe(start)
    })

    it('is a no-op at the current duration (reference-equal, so not an edit)', () => {
      const start = stillState()
      expect(
        timelineReducer(start, { type: 'still-duration-set', id: 'still', duration: 5 }),
      ).toBe(start)
    })

    it('does not apply to video entries — their length is their trim', () => {
      const start = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(clip({ duration: 10 }), 'v'),
      })
      expect(timelineReducer(start, { type: 'still-duration-set', id: 'v', duration: 3 })).toBe(start)
    })

    it('rejects trims on a still — its one dimension is the duration', () => {
      const start = stillState()
      expect(
        timelineReducer(start, { type: 'entry-trimmed', id: 'still', inPoint: 1, outPoint: 3 }),
      ).toBe(start)
    })

    it('shortening a still re-clamps its transitions and zooms like a retrim', () => {
      let state = stillState()
      state = timelineReducer(state, {
        type: 'entry-added',
        entry: entryFromClip(clip({ duration: 10 }), 'v'),
      })
      state = timelineReducer(state, {
        type: 'transition-set',
        beforeId: 'still',
        afterId: 'v',
        transition: { type: 'crossfade', duration: 4 },
      })
      state = timelineReducer(state, {
        type: 'zoom-added',
        zoom: { id: 'z1', entryId: 'still', ...DEFAULT_ZOOM, start: 2 },
      })
      state = timelineReducer(state, { type: 'still-duration-set', id: 'still', duration: 2 })
      // The 4s transition no longer fits the 2s still; the zoom window
      // (previously starting at 2) is clamped back inside [0, 2].
      expect(transitionsOf(state)[0]).toMatchObject({ duration: 2 })
      const zoom = zoomsForEntry(state, 'still')[0]
      expect(zoom.start + zoom.rampIn + zoom.hold + zoom.rampOut).toBeLessThanOrEqual(2)
    })
  })

  describe('color slates (#143)', () => {
    const slateState = () =>
      timelineReducer(emptyTimeline, { type: 'entry-added', entry: slateEntry('s1') })

    it('slateEntry: a 5-second red still with no clip and no media URL', () => {
      expect(slateEntry('s1')).toEqual({
        id: 's1',
        clipId: '',
        name: 'Color slate',
        duration: DEFAULT_STILL_DURATION,
        url: '',
        inPoint: 0,
        outPoint: DEFAULT_STILL_DURATION,
        kind: 'slate',
        color: DEFAULT_SLATE_COLOR,
      })
      expect(DEFAULT_SLATE_COLOR).toBe('#ff0000')
      expect(isStillEntry(slateEntry('s1'))).toBe(true)
      expect(isSlateEntry(slateEntry('s1'))).toBe(true)
      expect(isSlateEntry(entryFromClip(clip(), 'v'))).toBe(false)
    })

    it('slateEntry accepts any lowercase #rrggbb color and rejects other shapes', () => {
      expect(slateEntry('s1', '#0a1b2c').color).toBe('#0a1b2c')
      for (const bad of ['#FF0000', 'red', '#f00', '#ff00001', 'ff0000', '#ff000g']) {
        expect(() => slateEntry('s1', bad)).toThrow('expected lowercase #rrggbb')
        expect(isValidSlateColor(bad)).toBe(false)
      }
    })

    it('slate-color-set changes the color; invalid input, other kinds, and no-ops leave the state', () => {
      const start = slateState()
      const recolored = timelineReducer(start, { type: 'slate-color-set', id: 's1', color: '#00cc66' })
      expect(recolored.entries[0]).toMatchObject({ kind: 'slate', color: '#00cc66' })
      expect(timelineReducer(start, { type: 'slate-color-set', id: 's1', color: '#FF0000' })).toBe(start)
      expect(timelineReducer(start, { type: 'slate-color-set', id: 's1', color: DEFAULT_SLATE_COLOR })).toBe(start)
      expect(timelineReducer(start, { type: 'slate-color-set', id: 'zz', color: '#00cc66' })).toBe(start)
      const withVideo = timelineReducer(start, {
        type: 'entry-added',
        entry: entryFromClip(clip(), 'v'),
      })
      expect(timelineReducer(withVideo, { type: 'slate-color-set', id: 'v', color: '#00cc66' })).toBe(withVideo)
    })

    it('shares the still rules: settable duration, no trim', () => {
      const start = slateState()
      const resized = timelineReducer(start, { type: 'still-duration-set', id: 's1', duration: 2 })
      expect(resized.entries[0]).toMatchObject({ duration: 2, inPoint: 0, outPoint: 2 })
      expect(
        timelineReducer(start, { type: 'entry-trimmed', id: 's1', inPoint: 1, outPoint: 3 }),
      ).toBe(start)
    })

    it('a library clip removal never touches slates (their clipId matches no clip)', () => {
      const start = timelineReducer(slateState(), {
        type: 'entry-added',
        entry: entryFromClip(clip({ id: 'lib-1' }), 'v'),
      })
      const state = timelineReducer(start, { type: 'entries-removed-for-clip', clipId: 'lib-1' })
      expect(order(state)).toEqual(['s1'])
    })

    it('carries transitions on both boundaries like any entry', () => {
      let state = timelineReducer(slateState(), {
        type: 'entry-added',
        entry: entryFromClip(clip({ duration: 10 }), 'v'),
      })
      state = timelineReducer(state, {
        type: 'transition-set',
        beforeId: 's1',
        afterId: 'v',
        transition: { type: 'crossfade', duration: 1 },
      })
      expect(transitionsOf(state)[0]).toMatchObject({ beforeId: 's1', afterId: 'v', duration: 1 })
      // 5s slate + 10s video − 1s overlap.
      expect(totalDuration(state)).toBe(14)
    })
  })
})

const crossfade = (
  beforeId: string,
  afterId: string,
  duration: number,
  type: TimelineTransition['type'] = 'crossfade',
): TimelineTransition => ({ beforeId, afterId, type, duration })

const setTransition = (
  state: TimelineState,
  beforeId: string,
  afterId: string,
  duration: number,
  type: TimelineTransition['type'] = 'crossfade',
) => timelineReducer(state, { type: 'transition-set', beforeId, afterId, transition: { type, duration } })

describe('transition-set', () => {
  it('adds a transition at an adjacent boundary', () => {
    const state = setTransition(stateOf(['a'], ['b']), 'a', 'b', 1.5, 'slide-from-above')
    expect(transitionsOf(state)).toEqual([crossfade('a', 'b', 1.5, 'slide-from-above')])
  })

  it('replaces the transition already at the boundary', () => {
    let state = setTransition(stateOf(['a'], ['b']), 'a', 'b', 1)
    state = setTransition(state, 'a', 'b', 2, 'slide-from-above')
    expect(transitionsOf(state)).toEqual([crossfade('a', 'b', 2, 'slide-from-above')])
  })

  it('rejects pairs that are not adjacent in that order', () => {
    const start = stateOf(['a'], ['b'], ['c'])
    expect(setTransition(start, 'a', 'c', 1)).toBe(start)
    expect(setTransition(start, 'b', 'a', 1)).toBe(start)
    expect(setTransition(start, 'a', 'zz', 1)).toBe(start)
    expect(setTransition(start, 'zz', 'b', 1)).toBe(start)
  })

  it('rejects non-positive and non-finite durations', () => {
    const start = stateOf(['a'], ['b'])
    expect(setTransition(start, 'a', 'b', 0)).toBe(start)
    expect(setTransition(start, 'a', 'b', -1)).toBe(start)
    expect(setTransition(start, 'a', 'b', NaN)).toBe(start)
    expect(setTransition(start, 'a', 'b', Infinity)).toBe(start)
  })

  it('clamps the duration to the shorter neighbor', () => {
    // a plays 10s, b plays 3s (trimmed) — a 5s overlap cannot fit b.
    const state = setTransition(stateOf(['a'], ['b', 10, 2, 5]), 'a', 'b', 5)
    expect(transitionsOf(state)).toEqual([crossfade('a', 'b', 3)])
  })

  it('keeps the transitions around one entry within its duration, earlier boundary first', () => {
    // b plays 4s; its head already overlaps a by 3s, so only 1s of tail is left for c.
    let state = setTransition(stateOf(['a'], ['b', 4], ['c']), 'a', 'b', 3)
    state = setTransition(state, 'b', 'c', 3)
    expect(transitionsOf(state)).toEqual([crossfade('a', 'b', 3), crossfade('b', 'c', 1)])
  })

  it('returns the same state when nothing would change', () => {
    const state = setTransition(stateOf(['a'], ['b']), 'a', 'b', 2)
    expect(setTransition(state, 'a', 'b', 2)).toBe(state)
    // A commit above the clamp resolves to the value already stored.
    const clamped = setTransition(stateOf(['a'], ['b', 10, 0, 3]), 'a', 'b', 99)
    expect(setTransition(clamped, 'a', 'b', 50)).toBe(clamped)
  })
})

describe('transition-removed', () => {
  it('removes the transition at the boundary, leaving others', () => {
    let state = setTransition(stateOf(['a'], ['b'], ['c']), 'a', 'b', 1)
    state = setTransition(state, 'b', 'c', 2)
    state = timelineReducer(state, { type: 'transition-removed', beforeId: 'a', afterId: 'b' })
    expect(transitionsOf(state)).toEqual([crossfade('b', 'c', 2)])
  })

  it('returns the same state when no such transition exists', () => {
    const start = setTransition(stateOf(['a'], ['b'], ['c']), 'a', 'b', 1)
    expect(
      timelineReducer(start, { type: 'transition-removed', beforeId: 'b', afterId: 'c' }),
    ).toBe(start)
  })
})

describe('transitions across entry edits', () => {
  const withBothTransitions = () => {
    const state = setTransition(stateOf(['a'], ['b'], ['c']), 'a', 'b', 1)
    return setTransition(state, 'b', 'c', 2)
  }

  it('reordering drops the transitions at dissolved boundaries only', () => {
    const start = setTransition(
      setTransition(stateOf(['a'], ['b'], ['c'], ['d']), 'a', 'b', 1),
      'c',
      'd',
      2,
    )
    // [a,b,d,c]: a|b stays adjacent, c|d dissolved (now d before c).
    const state = timelineReducer(start, { type: 'entry-moved', id: 'd', direction: 'up' })
    expect(transitionsOf(state)).toEqual([crossfade('a', 'b', 1)])
  })

  it('a move to an index drops the transitions at dissolved boundaries only, as the ↑ / ↓ form does (#1141)', () => {
    const start = setTransition(
      setTransition(stateOf(['a'], ['b'], ['c'], ['d']), 'a', 'b', 1),
      'c',
      'd',
      2,
    )
    // [b,c,d,a]: c|d stays adjacent, a|b dissolved (a now last).
    const state = timelineReducer(start, { type: 'entry-moved', id: 'a', to: 3 })
    expect(order(state)).toEqual(['b', 'c', 'd', 'a'])
    expect(transitionsOf(state)).toEqual([crossfade('c', 'd', 2)])
  })

  it('removing an entry drops the transitions on both of its boundaries', () => {
    const state = timelineReducer(withBothTransitions(), { type: 'entry-removed', id: 'b' })
    // a and c are newly adjacent but never had a transition of their own.
    expect(transitionsOf(state)).toEqual([])
    expect(state.entries).toHaveLength(2)
  })

  it('removing entries by clip drops their transitions', () => {
    const state = timelineReducer(withBothTransitions(), {
      type: 'entries-removed-for-clip',
      clipId: 'clip-a',
    })
    expect(transitionsOf(state)).toEqual([crossfade('b', 'c', 2)])
  })

  it('re-clamps a transition when a later trim shrinks a neighbor below it', () => {
    let state = setTransition(stateOf(['a'], ['b']), 'a', 'b', 5)
    state = timelineReducer(state, { type: 'entry-trimmed', id: 'b', inPoint: 0, outPoint: 2 })
    expect(transitionsOf(state)).toEqual([crossfade('a', 'b', 2)])
  })

  it('keeps a transition untouched by unrelated edits', () => {
    let state = setTransition(stateOf(['a'], ['b'], ['c']), 'a', 'b', 1)
    state = timelineReducer(state, { type: 'entry-trimmed', id: 'c', inPoint: 1, outPoint: 9 })
    expect(transitionsOf(state)).toEqual([crossfade('a', 'b', 1)])
  })
})

describe('boundaryTransitions', () => {
  it('maps transitions to boundary indexes, undefined for hard cuts', () => {
    const state = setTransition(stateOf(['a'], ['b'], ['c']), 'b', 'c', 1.5)
    expect(boundaryTransitions(state)).toEqual([undefined, crossfade('b', 'c', 1.5)])
  })

  it('ignores stale transitions in hand-built states', () => {
    const state: TimelineState = {
      ...stateOf(['a'], ['b'], ['c']),
      transitions: [crossfade('a', 'c', 1), crossfade('b', 'a', 1)],
    }
    expect(boundaryTransitions(state)).toEqual([undefined, undefined])
  })

  it('is empty for empty and single-entry timelines', () => {
    expect(boundaryTransitions(emptyTimeline)).toEqual([])
    expect(boundaryTransitions(stateOf(['a']))).toEqual([])
  })
})

describe('effectiveDuration', () => {
  it('is the trimmed span, not the source duration', () => {
    const [entry] = stateOf(['a', 30, 5, 12.5]).entries
    expect(effectiveDuration(entry)).toBe(7.5)
  })
})

describe('totalDuration', () => {
  it('is zero for an empty timeline', () => {
    expect(totalDuration(emptyTimeline)).toBe(0)
  })

  it('sums entry durations', () => {
    expect(totalDuration(stateOf(['a', 12.5], ['b', 7.5], ['c', 30]))).toBe(50)
  })

  it('honors trims', () => {
    expect(totalDuration(stateOf(['a', 30, 10, 20], ['b', 7.5], ['c', 60, 0, 5]))).toBe(22.5)
  })

  it('shrinks by each transition’s duration', () => {
    let state = setTransition(stateOf(['a'], ['b'], ['c']), 'a', 'b', 1)
    state = setTransition(state, 'b', 'c', 2.5)
    expect(totalDuration(state)).toBe(26.5)
  })
})

const zoom = (overrides: Partial<ZoomSpec> = {}): ZoomSpec => ({
  start: 1,
  rampIn: 0.5,
  hold: 2,
  rampOut: 0.5,
  scale: 2,
  centerX: 0.5,
  centerY: 0.5,
  ...overrides,
})

const addZoom = (state: TimelineState, entryId: string, id: string, spec: Partial<ZoomSpec> = {}) =>
  timelineReducer(state, { type: 'zoom-added', zoom: { id, entryId, ...zoom(spec) } })

const updateZoom = (state: TimelineState, id: string, spec: Partial<ZoomSpec> = {}) =>
  timelineReducer(state, { type: 'zoom-updated', id, zoom: zoom(spec) })

const zoomById = (state: TimelineState, id: string) =>
  zoomsOf(state).find((entryZoom) => entryZoom.id === id)

/** Each zoom's window as [start, end], for asserting non-overlap. */
const windowsOf = (zooms: ZoomEffect[]) =>
  zooms.map((entryZoom) => [
    entryZoom.start,
    entryZoom.start + entryZoom.rampIn + entryZoom.hold + entryZoom.rampOut,
  ])

describe('zoom-added (#63, #129)', () => {
  it('stores a zoom on an existing entry', () => {
    const state = addZoom(stateOf(['a']), 'a', 'z1')
    expect(zoomsOf(state)).toEqual([{ id: 'z1', entryId: 'a', ...zoom() }])
    expect(zoomsForEntry(state, 'a')).toHaveLength(1)
  })

  it('an entry accepts several zooms, kept sorted with disjoint windows', () => {
    // z1 [1, 4] and z2 [5, 8] on a 10s entry, added out of order.
    let state = addZoom(stateOf(['a']), 'a', 'z2', { start: 5 })
    state = addZoom(state, 'a', 'z1', { start: 1 })
    expect(zoomsForEntry(state, 'a').map((entryZoom) => entryZoom.id)).toEqual(['z1', 'z2'])
    expect(windowsOf(zoomsForEntry(state, 'a'))).toEqual([
      [1, 4],
      [5, 8],
    ])
  })

  it('resolves an added overlap by pushing the later window after the earlier one', () => {
    // z1 [1, 4], z2 [5, 8]; z3 asks for [4, 7], overlapping z2 — the sweep
    // keeps z3 (earlier start) whole and pushes z2 to start at 7, where its
    // 3s window still fits the 10s entry exactly.
    let state = addZoom(stateOf(['a']), 'a', 'z1', { start: 1 })
    state = addZoom(state, 'a', 'z2', { start: 5 })
    state = addZoom(state, 'a', 'z3', { start: 4 })
    expect(zoomsForEntry(state, 'a').map((entryZoom) => entryZoom.id)).toEqual(['z1', 'z3', 'z2'])
    expect(windowsOf(zoomsForEntry(state, 'a'))).toEqual([
      [1, 4],
      [4, 7],
      [7, 10],
    ])
  })

  it('rejects a zoom for an entry that does not exist', () => {
    const state = stateOf(['a'])
    expect(addZoom(state, 'ghost', 'z1')).toBe(state)
  })

  it('rejects a duplicate zoom id — ids are the handle edits act on', () => {
    const state = addZoom(stateOf(['a'], ['b']), 'a', 'z1')
    expect(addZoom(state, 'b', 'z1')).toBe(state)
  })

  it('rejects non-finite values and a scale of 1 or less (not a zoom at all)', () => {
    const state = stateOf(['a'])
    expect(addZoom(state, 'a', 'z1', { scale: 1 })).toBe(state)
    expect(addZoom(state, 'a', 'z1', { scale: 0.5 })).toBe(state)
    expect(addZoom(state, 'a', 'z1', { scale: Number.NaN })).toBe(state)
    expect(addZoom(state, 'a', 'z1', { hold: Number.POSITIVE_INFINITY })).toBe(state)
  })

  it('vetoes an add the entry has no room for, like a no-room transition', () => {
    // z1's window covers the whole 3s trim; a second zoom could only get a
    // zero-length window, so the add is refused outright.
    const full = addZoom(stateOf(['a', 10, 0, 3]), 'a', 'z1', { start: 0 })
    expect(windowsOf(zoomsForEntry(full, 'a'))).toEqual([[0, 3]])
    expect(addZoom(full, 'a', 'z2', { start: 1 })).toBe(full)
    // A start past the trimmed duration leaves no room either.
    const state = stateOf(['a', 10, 0, 4])
    expect(addZoom(state, 'a', 'z1', { start: 99 })).toBe(state)
  })

  it('clamps an over-long window to the trimmed duration, absorbing in phase order', () => {
    // Entry a plays 4s (trim 2..6). start 1 leaves 3s: rampIn keeps its 1s,
    // hold is cut from 5s to 2s, rampOut is cut to nothing.
    const state = addZoom(stateOf(['a', 10, 2, 6]), 'a', 'z1', {
      start: 1,
      rampIn: 1,
      hold: 5,
      rampOut: 2,
    })
    expect(zoomById(state, 'z1')).toMatchObject({ start: 1, rampIn: 1, hold: 2, rampOut: 0 })
  })

  it('clamps an off-frame centre against the scale', () => {
    // At scale 2 the visible region extends 0.25 from its centre, so the
    // centre must stay within [0.25, 0.75] on both axes.
    const state = addZoom(stateOf(['a']), 'a', 'z1', { scale: 2, centerX: 0.05, centerY: 0.99 })
    expect(zoomById(state, 'z1')).toMatchObject({ centerX: 0.25, centerY: 0.75 })
  })
})

describe('zoom-updated (#129)', () => {
  it('edits one zoom by id, leaving its sibling untouched by reference', () => {
    let state = addZoom(stateOf(['a']), 'a', 'z1', { start: 1 })
    state = addZoom(state, 'a', 'z2', { start: 5 })
    const sibling = zoomById(state, 'z2')
    const updated = updateZoom(state, 'z1', { start: 1, scale: 4, centerX: 0.6 })
    expect(zoomById(updated, 'z1')).toMatchObject({ scale: 4, centerX: 0.6 })
    expect(zoomById(updated, 'z2')).toBe(sibling)
  })

  it('rejects an unknown id, non-finite values, and a scale of 1 or less', () => {
    const state = addZoom(stateOf(['a']), 'a', 'z1')
    expect(updateZoom(state, 'ghost')).toBe(state)
    expect(updateZoom(state, 'z1', { scale: 1 })).toBe(state)
    expect(updateZoom(state, 'z1', { start: Number.NaN })).toBe(state)
  })

  it('clamps a start beyond the trimmed duration into range, keeping the zoom', () => {
    const state = addZoom(stateOf(['a', 10, 0, 4]), 'a', 'z1', { start: 0 })
    const updated = updateZoom(state, 'z1', { start: 99 })
    expect(zoomById(updated, 'z1')).toMatchObject({ start: 4, rampIn: 0, hold: 0, rampOut: 0 })
  })

  it('resolves an overlap introduced by an edit: the earlier window wins', () => {
    // z1 [0, 2] (tight phases), z2 [3, 6]; growing z1's hold to reach 4s
    // pushes z2 to start at z1's new end.
    let state = addZoom(stateOf(['a']), 'a', 'z1', { start: 0, rampIn: 0.5, hold: 1, rampOut: 0.5 })
    state = addZoom(state, 'a', 'z2', { start: 3 })
    const updated = updateZoom(state, 'z1', { start: 0, rampIn: 0.5, hold: 3, rampOut: 0.5 })
    expect(windowsOf(zoomsForEntry(updated, 'a'))).toEqual([
      [0, 4],
      [4, 7],
    ])
  })

  it('is a no-op (same reference) when the clamp lands on what is already stored', () => {
    const state = addZoom(stateOf(['a']), 'a', 'z1', { centerX: 0.05 })
    // 0.01 clamps to the same 0.25 the stored zoom already has.
    expect(updateZoom(state, 'z1', { centerX: 0.01 })).toBe(state)
  })
})

describe('zoom-removed', () => {
  it('removes one zoom by id, keeping the entry’s other zoom', () => {
    let state = addZoom(stateOf(['a']), 'a', 'z1', { start: 1 })
    state = addZoom(state, 'a', 'z2', { start: 5 })
    const removed = timelineReducer(state, { type: 'zoom-removed', id: 'z1' })
    expect(zoomsOf(removed).map((entryZoom) => entryZoom.id)).toEqual(['z2'])
    // Unknown id: a no-op that keeps the state reference.
    expect(timelineReducer(removed, { type: 'zoom-removed', id: 'z1' })).toBe(removed)
  })
})

describe('zooms across entry edits', () => {
  it('drops the zoom when its entry is removed, keeping others', () => {
    let state = addZoom(stateOf(['a'], ['b']), 'a', 'z1')
    state = addZoom(state, 'b', 'z2', { scale: 3 })
    const removed = timelineReducer(state, { type: 'entry-removed', id: 'a' })
    expect(zoomsOf(removed).map((entryZoom) => entryZoom.entryId)).toEqual(['b'])
  })

  it('re-clamps the zoom when a retrim shrinks the window, rather than dropping it', () => {
    let state = addZoom(stateOf(['a']), 'a', 'z1', { start: 1, rampIn: 1, hold: 6, rampOut: 1 })
    state = timelineReducer(state, { type: 'entry-trimmed', id: 'a', inPoint: 0, outPoint: 3 })
    expect(zoomById(state, 'z1')).toMatchObject({ start: 1, rampIn: 1, hold: 1, rampOut: 0 })
  })

  it('re-clamps both zooms under a retrim: the earlier keeps its window first', () => {
    // z1 [0, 2], z2 [3, 5] on 10s; trimming to 4s clamps z2's window to
    // [3, 4], and trimming to 2.5s leaves z2 only a zero-length window at
    // the end — kept and editable, not dropped.
    let state = addZoom(stateOf(['a']), 'a', 'z1', { start: 0, rampIn: 0.5, hold: 1, rampOut: 0.5 })
    state = addZoom(state, 'a', 'z2', { start: 3, rampIn: 0.5, hold: 1, rampOut: 0.5 })
    const shorter = timelineReducer(state, { type: 'entry-trimmed', id: 'a', inPoint: 0, outPoint: 4 })
    expect(windowsOf(zoomsForEntry(shorter, 'a'))).toEqual([
      [0, 2],
      [3, 4],
    ])
    const shortest = timelineReducer(state, { type: 'entry-trimmed', id: 'a', inPoint: 0, outPoint: 2.5 })
    expect(windowsOf(zoomsForEntry(shortest, 'a'))).toEqual([
      [0, 2],
      [2.5, 2.5],
    ])
    expect(zoomsForEntry(shortest, 'a')).toHaveLength(2)
  })

  it('keeps the zoom with its entry through a move', () => {
    let state = addZoom(stateOf(['a'], ['b']), 'a', 'z1', { scale: 4, centerX: 0.6 })
    state = timelineReducer(state, { type: 'entry-moved', id: 'a', direction: 'down' })
    expect(order(state)).toEqual(['b', 'a'])
    expect(zoomById(state, 'z1')).toMatchObject({ entryId: 'a', scale: 4, centerX: 0.6 })
  })

  it('leaves transitions untouched by zoom edits, and vice versa', () => {
    let state = setTransition(stateOf(['a'], ['b']), 'a', 'b', 2)
    state = addZoom(state, 'a', 'z1')
    expect(transitionsOf(state)).toHaveLength(1)
    expect(zoomsOf(state)).toHaveLength(1)
    const noTransition = timelineReducer(state, {
      type: 'transition-removed',
      beforeId: 'a',
      afterId: 'b',
    })
    expect(zoomsOf(noTransition)).toHaveLength(1)
  })

  it('accepts states without zooms everywhere (pre-zoom states stay valid)', () => {
    const state = stateOf(['a'])
    expect(zoomsOf(state)).toEqual([])
    expect(zoomsForEntry(state, 'a')).toEqual([])
    expect(totalDuration(state)).toBe(10)
  })
})

describe('defaultZoomFor (#129)', () => {
  const effect = (id: string, spec: Partial<ZoomSpec>): ZoomEffect => ({
    id,
    entryId: 'a',
    ...zoom(spec),
  })

  it('is the default zoom at the start of an empty entry', () => {
    expect(defaultZoomFor([], 10)).toEqual(DEFAULT_ZOOM)
  })

  it('places the default window into the first gap that fits it whole', () => {
    // Window [0, 2] occupied; the default 2s window fits at 2.
    const zooms = [effect('z1', { start: 0, rampIn: 0.5, hold: 1, rampOut: 0.5 })]
    expect(defaultZoomFor(zooms, 10)).toEqual({ ...DEFAULT_ZOOM, start: 2 })
  })

  it('shrinks the window proportionally into the widest gap when none fits', () => {
    // Windows [0, 2] and [3, 5] on 5.5s: gaps of 1s and 0.5s. The 1s gap
    // wins with every phase halved, so adding never displaces a neighbor.
    const zooms = [
      effect('z1', { start: 0, rampIn: 0.5, hold: 1, rampOut: 0.5 }),
      effect('z2', { start: 3, rampIn: 0.5, hold: 1, rampOut: 0.5 }),
    ]
    expect(defaultZoomFor(zooms, 5.5)).toEqual({
      ...DEFAULT_ZOOM,
      start: 2,
      rampIn: 0.25,
      hold: 0.5,
      rampOut: 0.25,
    })
  })

  it('is null when the windows already cover the whole trimmed duration', () => {
    const zooms = [effect('z1', { start: 0, rampIn: 0.5, hold: 2, rampOut: 0.5 })]
    expect(defaultZoomFor(zooms, 3)).toBeNull()
  })
})

describe('timeline-replaced (#77)', () => {
  it('stores the given state by reference, so the dirty baseline can match it', () => {
    const clip: LibraryClip = { id: 'c1', name: 'a.webm', duration: 5, url: 'blob:c1', kind: 'video' }
    const replacement: TimelineState = {
      entries: [entryFromClip(clip, 'e1')],
      transitions: [],
      zooms: [],
    }
    const populated = timelineReducer(emptyTimeline, {
      type: 'entry-added',
      entry: entryFromClip(clip, 'other'),
    })
    expect(timelineReducer(populated, { type: 'timeline-replaced', timeline: replacement })).toBe(
      replacement,
    )
  })
})

describe('normalizedTimelineState (#77)', () => {
  it('applies the reducer invariants to externally built state', () => {
    const clip: LibraryClip = { id: 'c1', name: 'a.webm', duration: 5, url: 'blob:c1', kind: 'video' }
    const first = entryFromClip(clip, 'e1')
    const second = entryFromClip(clip, 'e2')
    const state = normalizedTimelineState(
      [first, second],
      [
        // Valid boundary, but longer than either neighbor allows → clamped.
        { beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 99 },
        // Not an adjacent ordered pair → dropped.
        { beforeId: 'e2', afterId: 'e1', type: 'crossfade', duration: 1 },
      ],
      [
        // Window longer than the entry → clamped to fit.
        { id: 'z1', entryId: 'e1', start: 0, rampIn: 4, hold: 4, rampOut: 4, scale: 2, centerX: 0.5, centerY: 0.5 },
        // Unknown entry → dropped.
        { id: 'z2', entryId: 'gone', start: 0, rampIn: 1, hold: 1, rampOut: 1, scale: 2, centerX: 0.5, centerY: 0.5 },
      ],
    )
    expect(state.transitions).toEqual([
      { beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 5 },
    ])
    expect(state.zooms).toEqual([
      expect.objectContaining({ entryId: 'e1', start: 0, rampIn: 4, hold: 1, rampOut: 0 }),
    ])
  })
})

describe('audio tracks (#102)', () => {
  const audioClip = (overrides: Partial<LibraryClip> = {}): LibraryClip =>
    clip({ id: 'music-1', name: 'music.mp3', duration: 30, kind: 'audio', url: 'blob:music', ...overrides })

  const trackIds = (state: TimelineState) => audioTracksOf(state).map((track) => track.id)

  describe('audioTrackFromClip', () => {
    it('copies clip data, starts at the timeline origin, untrimmed', () => {
      expect(audioTrackFromClip(audioClip(), 't1')).toEqual({
        id: 't1',
        clipId: 'music-1',
        name: 'music.mp3',
        duration: 30,
        url: 'blob:music',
        offset: 0,
        inPoint: 0,
        outPoint: 30,
      })
    })

    it('refuses a video clip — its audio stays bound to the sequence entry', () => {
      expect(() => audioTrackFromClip(clip(), 't1')).toThrow(
        'cannot add "clip.mp4" as an audio track: it is not an audio clip',
      )
    })
  })

  describe('audio-track-added', () => {
    it('appends tracks in order, allowing overlap between different clips', () => {
      let state = timelineReducer(emptyTimeline, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 'a'),
      })
      state = timelineReducer(state, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip({ id: 'fx-1', name: 'fx.wav', url: 'blob:fx' }), 'b'),
      })
      // Both start at 0 for their full length — fully overlapping is legal
      // (two music tracks at once, #100).
      expect(trackIds(state)).toEqual(['a', 'b'])
      expect(audioTracksOf(state).every((track) => track.offset === 0)).toBe(true)
    })

    it('allows the same audio clip to appear more than once', () => {
      const source = audioClip()
      let state = timelineReducer(emptyTimeline, {
        type: 'audio-track-added',
        track: audioTrackFromClip(source, 'first'),
      })
      state = timelineReducer(state, {
        type: 'audio-track-added',
        track: audioTrackFromClip(source, 'second'),
      })
      expect(trackIds(state)).toEqual(['first', 'second'])
      expect(audioTracksOf(state).map((track) => track.clipId)).toEqual(['music-1', 'music-1'])
    })

    it('does not disturb the video sequence or its effects', () => {
      let state = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(clip(), 'e1'),
      })
      state = timelineReducer(state, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 't1'),
      })
      expect(order(state)).toEqual(['e1'])
      expect(totalDuration(state)).toBe(10)
    })
  })

  describe('audio-track-removed', () => {
    it('removes exactly the named track', () => {
      let state = timelineReducer(emptyTimeline, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 'a'),
      })
      state = timelineReducer(state, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 'b'),
      })
      state = timelineReducer(state, { type: 'audio-track-removed', id: 'a' })
      expect(trackIds(state)).toEqual(['b'])
    })

    it('is a same-reference no-op for an unknown id', () => {
      const state = timelineReducer(emptyTimeline, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 'a'),
      })
      expect(timelineReducer(state, { type: 'audio-track-removed', id: 'ghost' })).toBe(state)
    })
  })

  describe('audio-track-retimed', () => {
    const placed = () =>
      timelineReducer(emptyTimeline, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 't1'),
      })

    it('moves the track to the new offset', () => {
      const state = timelineReducer(placed(), { type: 'audio-track-retimed', id: 't1', offset: 4.5 })
      expect(audioTracksOf(state)[0].offset).toBe(4.5)
    })

    it('clamps a negative offset to zero', () => {
      let state = timelineReducer(placed(), { type: 'audio-track-retimed', id: 't1', offset: 3 })
      state = timelineReducer(state, { type: 'audio-track-retimed', id: 't1', offset: -2 })
      expect(audioTracksOf(state)[0].offset).toBe(0)
    })

    it('allows an offset beyond the video sequence end (silent tail)', () => {
      // The sequence is empty (0s long); the track still sits at 100s.
      const state = timelineReducer(placed(), { type: 'audio-track-retimed', id: 't1', offset: 100 })
      expect(audioTracksOf(state)[0].offset).toBe(100)
    })

    it('rejects a non-finite offset and no-ops with the same reference', () => {
      const state = placed()
      expect(timelineReducer(state, { type: 'audio-track-retimed', id: 't1', offset: Number.NaN })).toBe(state)
      expect(timelineReducer(state, { type: 'audio-track-retimed', id: 't1', offset: 0 })).toBe(state)
      expect(timelineReducer(state, { type: 'audio-track-retimed', id: 'ghost', offset: 1 })).toBe(state)
    })
  })

  describe('audio-track-trimmed', () => {
    const placed = () =>
      timelineReducer(emptyTimeline, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 't1'),
      })

    it('stores a valid trim range', () => {
      const state = timelineReducer(placed(), {
        type: 'audio-track-trimmed',
        id: 't1',
        inPoint: 5,
        outPoint: 20,
      })
      expect(audioTracksOf(state)[0]).toMatchObject({ inPoint: 5, outPoint: 20 })
      expect(effectiveDuration(audioTracksOf(state)[0])).toBe(15)
    })

    it('clamps the range to the source duration', () => {
      const state = timelineReducer(placed(), {
        type: 'audio-track-trimmed',
        id: 't1',
        inPoint: -3,
        outPoint: 99,
      })
      expect(audioTracksOf(state)[0]).toMatchObject({ inPoint: 0, outPoint: 30 })
    })

    it('rejects empty, inverted, or non-finite ranges with the same reference', () => {
      const state = placed()
      expect(
        timelineReducer(state, { type: 'audio-track-trimmed', id: 't1', inPoint: 8, outPoint: 8 }),
      ).toBe(state)
      expect(
        timelineReducer(state, { type: 'audio-track-trimmed', id: 't1', inPoint: 9, outPoint: 2 }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'audio-track-trimmed',
          id: 't1',
          inPoint: Number.NaN,
          outPoint: 5,
        }),
      ).toBe(state)
    })
  })

  describe('interaction with the library and video edits', () => {
    it('entries-removed-for-clip removes the clip audio tracks too', () => {
      let state = timelineReducer(emptyTimeline, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 'a'),
      })
      state = timelineReducer(state, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip({ id: 'fx-1', name: 'fx.wav' }), 'b'),
      })
      state = timelineReducer(state, { type: 'entries-removed-for-clip', clipId: 'music-1' })
      expect(trackIds(state)).toEqual(['b'])
    })

    it('entries-removed-for-clip keeps the same reference when nothing matched', () => {
      const state = timelineReducer(emptyTimeline, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 'a'),
      })
      expect(timelineReducer(state, { type: 'entries-removed-for-clip', clipId: 'ghost' })).toBe(state)
    })

    it('shortening the video sequence never retimes or retrims audio (silent tail)', () => {
      // A 10s video entry with a 30s music track laid over it, offset 8:
      // the track already extends past the sequence end.
      let state = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(clip(), 'e1'),
      })
      state = timelineReducer(state, {
        type: 'audio-track-added',
        track: audioTrackFromClip(audioClip(), 't1'),
      })
      state = timelineReducer(state, { type: 'audio-track-retimed', id: 't1', offset: 8 })
      const before = audioTracksOf(state)[0]
      // Trim the video down to 2s — the sequence now ends before the track starts.
      state = timelineReducer(state, { type: 'entry-trimmed', id: 'e1', inPoint: 0, outPoint: 2 })
      expect(totalDuration(state)).toBe(2)
      expect(audioTracksOf(state)[0]).toEqual(before)
      // Removing the video entry entirely leaves the track untouched as well.
      state = timelineReducer(state, { type: 'entry-removed', id: 'e1' })
      expect(audioTracksOf(state)[0]).toEqual(before)
    })
  })

  describe('normalizedTimelineState with audio tracks', () => {
    it('carries tracks through and defaults to none', () => {
      const track = audioTrackFromClip(audioClip(), 't1')
      expect(audioTracksOf(normalizedTimelineState([], [], [], [track]))).toEqual([track])
      expect(audioTracksOf(normalizedTimelineState([], [], []))).toEqual([])
    })
  })
})

describe('gain: volume, mute, fades (#104)', () => {
  const audioClip = (overrides: Partial<LibraryClip> = {}): LibraryClip =>
    clip({ id: 'music-1', name: 'music.mp3', duration: 30, kind: 'audio', url: 'blob:music', ...overrides })

  const withEntry = () =>
    timelineReducer(emptyTimeline, { type: 'entry-added', entry: entryFromClip(clip(), 'e1') })

  const withTrack = () =>
    timelineReducer(emptyTimeline, {
      type: 'audio-track-added',
      track: audioTrackFromClip(audioClip(), 't1'),
    })

  describe('entry-volume-set', () => {
    it('stores a clamped volume', () => {
      expect(
        timelineReducer(withEntry(), { type: 'entry-volume-set', id: 'e1', volume: 0.4 })
          .entries[0].volume,
      ).toBe(0.4)
      expect(
        timelineReducer(withEntry(), { type: 'entry-volume-set', id: 'e1', volume: -2 })
          .entries[0].volume,
      ).toBe(0)
      // Above the range it clamps to MAX_VOLUME (#692), and 2 — inside it —
      // is stored as asked.
      expect(
        timelineReducer(withEntry(), { type: 'entry-volume-set', id: 'e1', volume: 7 }).entries[0].volume,
      ).toBe(4)
      expect(
        timelineReducer(withEntry(), { type: 'entry-volume-set', id: 'e1', volume: 2 }).entries[0].volume,
      ).toBe(2)
      // Full volume is the default, so setting it on an untouched entry
      // no-ops rather than storing a redundant field.
      const state = withEntry()
      expect(timelineReducer(state, { type: 'entry-volume-set', id: 'e1', volume: 1 })).toBe(state)
      const halved = timelineReducer(state, { type: 'entry-volume-set', id: 'e1', volume: 0.5 })
      expect(
        timelineReducer(halved, { type: 'entry-volume-set', id: 'e1', volume: 1 }).entries[0].volume,
      ).toBe(1)
    })

    it('no-ops with the same reference on unknown id, non-finite, or unchanged value', () => {
      const state = withEntry()
      expect(timelineReducer(state, { type: 'entry-volume-set', id: 'nope', volume: 0.5 })).toBe(state)
      expect(
        timelineReducer(state, { type: 'entry-volume-set', id: 'e1', volume: Number.NaN }),
      ).toBe(state)
      // Full volume is the default: setting it on an untouched entry is a no-op.
      expect(timelineReducer(state, { type: 'entry-volume-set', id: 'e1', volume: 1 })).toBe(state)
      const halved = timelineReducer(state, { type: 'entry-volume-set', id: 'e1', volume: 0.5 })
      expect(timelineReducer(halved, { type: 'entry-volume-set', id: 'e1', volume: 0.5 })).toBe(halved)
    })
  })

  describe('entry-mute-set', () => {
    it('stores the mute flag both ways', () => {
      const muted = timelineReducer(withEntry(), { type: 'entry-mute-set', id: 'e1', muted: true })
      expect(muted.entries[0].muted).toBe(true)
      expect(
        timelineReducer(muted, { type: 'entry-mute-set', id: 'e1', muted: false }).entries[0].muted,
      ).toBe(false)
    })

    it('no-ops with the same reference on unknown id or unchanged value', () => {
      const state = withEntry()
      expect(timelineReducer(state, { type: 'entry-mute-set', id: 'nope', muted: true })).toBe(state)
      // Unmuted is the default.
      expect(timelineReducer(state, { type: 'entry-mute-set', id: 'e1', muted: false })).toBe(state)
    })
  })

  describe('audio-track-volume-set', () => {
    it('stores a clamped volume and no-ops like the entry action', () => {
      const state = withTrack()
      expect(
        audioTracksOf(timelineReducer(state, { type: 'audio-track-volume-set', id: 't1', volume: 0.25 }))[0]
          .volume,
      ).toBe(0.25)
      // Above the range it clamps to MAX_VOLUME (#692).
      expect(
        audioTracksOf(timelineReducer(state, { type: 'audio-track-volume-set', id: 't1', volume: 9 }))[0].volume,
      ).toBe(4)
      expect(timelineReducer(state, { type: 'audio-track-volume-set', id: 'nope', volume: 0.5 })).toBe(state)
      expect(timelineReducer(state, { type: 'audio-track-volume-set', id: 't1', volume: 1 })).toBe(state)
      expect(
        timelineReducer(state, { type: 'audio-track-volume-set', id: 't1', volume: Number.POSITIVE_INFINITY }),
      ).toBe(state)
    })
  })

  describe('audio-track-fades-set', () => {
    it('stores non-negative fades that fit the trimmed length', () => {
      const state = timelineReducer(withTrack(), {
        type: 'audio-track-fades-set',
        id: 't1',
        fadeIn: 2,
        fadeOut: 3,
      })
      expect(audioTracksOf(state)[0]).toMatchObject({ fadeIn: 2, fadeOut: 3 })
    })

    it('allows fades meeting exactly in the middle', () => {
      // Track length 30: fadeIn + fadeOut = 30 is legal, more is clamped.
      const state = timelineReducer(withTrack(), {
        type: 'audio-track-fades-set',
        id: 't1',
        fadeIn: 15,
        fadeOut: 15,
      })
      expect(audioTracksOf(state)[0]).toMatchObject({ fadeIn: 15, fadeOut: 15 })
    })

    it('clamps: negatives to 0, fadeIn to the length, fadeOut to what remains', () => {
      const state = withTrack()
      // Negatives clamp to 0 — the default — so an untouched track no-ops.
      expect(
        timelineReducer(state, { type: 'audio-track-fades-set', id: 't1', fadeIn: -1, fadeOut: -2 }),
      ).toBe(state)
      expect(
        audioTracksOf(
          timelineReducer(state, { type: 'audio-track-fades-set', id: 't1', fadeIn: 99, fadeOut: 5 }),
        )[0],
      ).toMatchObject({ fadeIn: 30, fadeOut: 0 })
      expect(
        audioTracksOf(
          timelineReducer(state, { type: 'audio-track-fades-set', id: 't1', fadeIn: 20, fadeOut: 20 }),
        )[0],
      ).toMatchObject({ fadeIn: 20, fadeOut: 10 })
    })

    it('no-ops with the same reference on unknown id, non-finite, or unchanged values', () => {
      const state = withTrack()
      expect(
        timelineReducer(state, { type: 'audio-track-fades-set', id: 'nope', fadeIn: 1, fadeOut: 1 }),
      ).toBe(state)
      expect(
        timelineReducer(state, { type: 'audio-track-fades-set', id: 't1', fadeIn: Number.NaN, fadeOut: 1 }),
      ).toBe(state)
      // No fades is the default; a clamp back to the stored values is a no-op too.
      expect(
        timelineReducer(state, { type: 'audio-track-fades-set', id: 't1', fadeIn: 0, fadeOut: 0 }),
      ).toBe(state)
      expect(
        timelineReducer(state, { type: 'audio-track-fades-set', id: 't1', fadeIn: -5, fadeOut: 0 }),
      ).toBe(state)
    })
  })

  describe('audio-track-duck-set (#241)', () => {
    it('toggles ducking on without a level — absent means the shared default', () => {
      const state = timelineReducer(withTrack(), { type: 'audio-track-duck-set', id: 't1', duck: true })
      expect(audioTracksOf(state)[0].duck).toBe(true)
      expect(audioTracksOf(state)[0].duckLevel).toBeUndefined()
    })

    it('stores a clamped duck level alongside the toggle', () => {
      const state = timelineReducer(withTrack(), {
        type: 'audio-track-duck-set',
        id: 't1',
        duck: true,
        duckLevel: 0.4,
      })
      expect(audioTracksOf(state)[0]).toMatchObject({ duck: true, duckLevel: 0.4 })
      const clamped = timelineReducer(state, {
        type: 'audio-track-duck-set',
        id: 't1',
        duck: true,
        duckLevel: 5,
      })
      expect(audioTracksOf(clamped)[0].duckLevel).toBe(1)
    })

    it('toggling off removes both fields, restoring the absent-as-default shape', () => {
      const on = timelineReducer(withTrack(), {
        type: 'audio-track-duck-set',
        id: 't1',
        duck: true,
        duckLevel: 0.4,
      })
      const off = timelineReducer(on, { type: 'audio-track-duck-set', id: 't1', duck: false })
      expect('duck' in audioTracksOf(off)[0]).toBe(false)
      expect('duckLevel' in audioTracksOf(off)[0]).toBe(false)
    })

    it('no-ops with the same reference on unknown id, non-finite level, or unchanged values', () => {
      const state = withTrack()
      expect(timelineReducer(state, { type: 'audio-track-duck-set', id: 'nope', duck: true })).toBe(state)
      // Off is the default.
      expect(timelineReducer(state, { type: 'audio-track-duck-set', id: 't1', duck: false })).toBe(state)
      const on = timelineReducer(state, { type: 'audio-track-duck-set', id: 't1', duck: true, duckLevel: 0.4 })
      expect(
        timelineReducer(on, { type: 'audio-track-duck-set', id: 't1', duck: true, duckLevel: 0.4 }),
      ).toBe(on)
      expect(
        timelineReducer(on, { type: 'audio-track-duck-set', id: 't1', duck: true, duckLevel: Number.NaN }),
      ).toBe(on)
    })
  })

  describe('fades under retrim', () => {
    it('retrimming a track re-clamps its fades to the new length', () => {
      let state = timelineReducer(withTrack(), {
        type: 'audio-track-fades-set',
        id: 't1',
        fadeIn: 10,
        fadeOut: 10,
      })
      // Trim 30s down to 12s: fadeIn keeps its 10, fadeOut absorbs the loss.
      state = timelineReducer(state, {
        type: 'audio-track-trimmed',
        id: 't1',
        inPoint: 10,
        outPoint: 22,
      })
      expect(audioTracksOf(state)[0]).toMatchObject({ fadeIn: 10, fadeOut: 2 })
    })

    it('normalizedTimelineState clamps overlong fades from a foreign writer', () => {
      const track = { ...audioTrackFromClip(audioClip(), 't1'), inPoint: 0, outPoint: 10, fadeIn: 8, fadeOut: 8 }
      expect(audioTracksOf(normalizedTimelineState([], [], [], [track]))[0]).toMatchObject({
        fadeIn: 8,
        fadeOut: 2,
      })
    })
  })

  describe('entry-fades-set (#220)', () => {
    const fades = (state: TimelineState, id: string, fadeIn: number, fadeOut: number) =>
      timelineReducer(state, { type: 'entry-fades-set', id, fadeIn, fadeOut })

    it('stores non-negative fades that fit the output duration', () => {
      const state = fades(withEntry(), 'e1', 2, 3)
      expect(state.entries[0]).toMatchObject({ fadeIn: 2, fadeOut: 3 })
    })

    it('stores zero fades as no fields at all (byte-identity rule)', () => {
      const faded = fades(withEntry(), 'e1', 2, 3)
      const cleared = fades(faded, 'e1', 0, 0)
      expect('fadeIn' in cleared.entries[0]).toBe(false)
      expect('fadeOut' in cleared.entries[0]).toBe(false)
      const halfCleared = fades(faded, 'e1', 2, 0)
      expect(halfCleared.entries[0].fadeIn).toBe(2)
      expect('fadeOut' in halfCleared.entries[0]).toBe(false)
    })

    it('clamps: negatives to 0, fadeIn to the duration, fadeOut to what remains', () => {
      const state = withEntry()
      // Clip length 10: fadeIn keeps its value first, fadeOut absorbs.
      expect(fades(state, 'e1', 99, 5).entries[0]).toMatchObject({ fadeIn: 10 })
      expect('fadeOut' in fades(state, 'e1', 99, 5).entries[0]).toBe(false)
      expect(fades(state, 'e1', 7, 7).entries[0]).toMatchObject({ fadeIn: 7, fadeOut: 3 })
      // Negatives clamp to 0 — the default — so an untouched entry no-ops.
      expect(fades(state, 'e1', -1, -2)).toBe(state)
    })

    it('no-ops with the same reference on unknown id, non-finite, or unchanged values', () => {
      const state = withEntry()
      expect(fades(state, 'nope', 1, 1)).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'entry-fades-set',
          id: 'e1',
          fadeIn: Number.NaN,
          fadeOut: 1,
        }),
      ).toBe(state)
      expect(fades(state, 'e1', 0, 0)).toBe(state)
    })

    it('rejects fades on stills and slates — they are soundless', () => {
      const withStill = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(clip({ id: 'img-1', name: 'photo.png', duration: 0, kind: 'image' }), 'e1'),
      })
      expect(fades(withStill, 'e1', 1, 1)).toBe(withStill)
      const withSlate = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: slateEntry('s1'),
      })
      expect(fades(withSlate, 's1', 1, 1)).toBe(withSlate)
    })

    it('measures fades in output seconds: a remap re-clamps them', () => {
      // Clip length 10 at 0.5× over its whole window: output duration 20.
      let state = timelineReducer(withEntry(), {
        type: 'remap-added',
        remap: { id: 'r1', entryId: 'e1', kind: 'speed', start: 0, end: 10, factor: 0.5 },
      })
      state = fades(state, 'e1', 12, 8)
      expect(state.entries[0]).toMatchObject({ fadeIn: 12, fadeOut: 8 })
      // Removing the remap halves the output window back to 10: the fades
      // re-clamp with it (fadeIn keeps its value first).
      state = timelineReducer(state, { type: 'remap-removed', id: 'r1' })
      expect(state.entries[0]).toMatchObject({ fadeIn: 10 })
      expect('fadeOut' in state.entries[0]).toBe(false)
    })

    it('retrimming an entry re-clamps its fades to the new output duration', () => {
      let state = fades(withEntry(), 'e1', 6, 4)
      state = timelineReducer(state, { type: 'entry-trimmed', id: 'e1', inPoint: 0, outPoint: 5 })
      expect(state.entries[0]).toMatchObject({ fadeIn: 5 })
      expect('fadeOut' in state.entries[0]).toBe(false)
    })
  })

  describe('video overlay fades (#220)', () => {
    const withOverlay = () => {
      const base = timelineReducer(emptyTimeline, {
        type: 'entry-added',
        entry: entryFromClip(clip(), 'e1'),
      })
      return timelineReducer(base, {
        type: 'video-overlay-added',
        overlay: { ...videoOverlayPlacementBase(), id: 'v1' },
      })
    }

    const videoOverlayPlacementBase = (): VideoOverlay => ({
      id: 'v1',
      clipId: 'clip-cam',
      name: 'cam.webm',
      duration: 8,
      url: 'blob:cam',
      offset: 0,
      inPoint: 0,
      outPoint: 8,
      x: 0.62,
      y: 0.62,
      width: 0.35,
      height: 0.35,
    })

    const placementOf = (overlay: VideoOverlay) => ({
      offset: overlay.offset,
      inPoint: overlay.inPoint,
      outPoint: overlay.outPoint,
      x: overlay.x,
      y: overlay.y,
      width: overlay.width,
      height: overlay.height,
      volume: overlay.volume,
      muted: overlay.muted,
      fadeIn: overlay.fadeIn,
      fadeOut: overlay.fadeOut,
    })

    it('stores fades through the placement update, clamped to the trimmed length', () => {
      const state = withOverlay()
      const overlay = videoOverlaysOf(state)[0]
      const faded = timelineReducer(state, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { ...placementOf(overlay), fadeIn: 2, fadeOut: 3 },
      })
      expect(videoOverlaysOf(faded)[0]).toMatchObject({ fadeIn: 2, fadeOut: 3 })
      // Length 8: fadeIn keeps its value first, fadeOut absorbs the shortfall.
      const overlong = timelineReducer(state, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { ...placementOf(overlay), fadeIn: 6, fadeOut: 6 },
      })
      expect(videoOverlaysOf(overlong)[0]).toMatchObject({ fadeIn: 6, fadeOut: 2 })
    })

    it('normalizes zero fades to absent fields, so clearing is a no-op from the default', () => {
      const state = withOverlay()
      const overlay = videoOverlaysOf(state)[0]
      expect(
        timelineReducer(state, {
          type: 'video-overlay-updated',
          id: 'v1',
          placement: { ...placementOf(overlay), fadeIn: 0, fadeOut: 0 },
        }),
      ).toBe(state)
      const faded = timelineReducer(state, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { ...placementOf(overlay), fadeIn: 2 },
      })
      const cleared = timelineReducer(faded, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { ...placementOf(videoOverlaysOf(faded)[0]), fadeIn: 0 },
      })
      expect('fadeIn' in videoOverlaysOf(cleared)[0]).toBe(false)
    })

    it('retrimming an overlay re-clamps its fades', () => {
      const state = withOverlay()
      const overlay = videoOverlaysOf(state)[0]
      const faded = timelineReducer(state, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { ...placementOf(overlay), fadeIn: 4, fadeOut: 4 },
      })
      const trimmed = timelineReducer(faded, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { ...placementOf(videoOverlaysOf(faded)[0]), inPoint: 0, outPoint: 5 },
      })
      expect(videoOverlaysOf(trimmed)[0]).toMatchObject({ fadeIn: 4, fadeOut: 1 })
    })
  })
})

describe('time remapping (#138)', () => {
  const speedEffect = (
    id: string,
    entryId: string,
    start: number,
    end: number,
    factor: number,
  ): RemapEffect => ({ id, entryId, kind: 'speed', start, end, factor })
  const pauseEffect = (id: string, entryId: string, at: number, hold: number): RemapEffect => ({
    id,
    entryId,
    kind: 'pause',
    at,
    hold,
  })
  const added = (state: TimelineState, remap: RemapEffect) =>
    timelineReducer(state, { type: 'remap-added', remap })

  describe('remap-added', () => {
    it('adds effects and keeps an entry\'s list sorted by window start', () => {
      const one = added(stateOf(['e1']), pauseEffect('r-late', 'e1', 6, 2))
      const two = added(one, speedEffect('r-early', 'e1', 1, 3, 0.5))
      expect(remapsOf(two)).toEqual([
        speedEffect('r-early', 'e1', 1, 3, 0.5),
        pauseEffect('r-late', 'e1', 6, 2),
      ])
    })

    it('rejects an effect for an entry that does not exist', () => {
      const state = stateOf(['e1'])
      expect(added(state, speedEffect('r1', 'ghost', 1, 3, 0.5))).toBe(state)
    })

    it('rejects a duplicate effect id', () => {
      const state = added(stateOf(['e1']), pauseEffect('r1', 'e1', 2, 1))
      expect(added(state, speedEffect('r1', 'e1', 5, 7, 2))).toBe(state)
    })

    it('rejects invalid specs outright', () => {
      const state = stateOf(['e1'])
      expect(added(state, speedEffect('r1', 'e1', 1, 3, 0))).toBe(state)
      expect(added(state, speedEffect('r1', 'e1', 1, 3, -1))).toBe(state)
      expect(added(state, speedEffect('r1', 'e1', 1, 3, Number.POSITIVE_INFINITY))).toBe(state)
      expect(added(state, speedEffect('r1', 'e1', 3, 3, 0.5))).toBe(state)
      expect(added(state, speedEffect('r1', 'e1', 4, 3, 0.5))).toBe(state)
      expect(added(state, pauseEffect('r1', 'e1', 2, 0))).toBe(state)
      expect(added(state, pauseEffect('r1', 'e1', Number.NaN, 1))).toBe(state)
    })

    it('clamps the window into the trimmed range', () => {
      const state = added(stateOf(['e1', 10, 2, 8]), speedEffect('r1', 'e1', 4, 9, 0.5))
      // The trimmed range is 6 s long; positions are relative to it.
      expect(remapsOf(state)).toEqual([speedEffect('r1', 'e1', 4, 6, 0.5)])
    })

    it('vetoes a segment that normalization collapses to nothing', () => {
      const state = added(stateOf(['e1']), speedEffect('r-all', 'e1', 0, 10, 2))
      expect(added(state, speedEffect('r-late', 'e1', 10, 12, 0.5))).toBe(state)
    })

    it('a pause squeezed past the end survives, freezing the last instant', () => {
      const withSegment = added(stateOf(['e1']), speedEffect('r-all', 'e1', 0, 10, 2))
      const state = added(withSegment, pauseEffect('r-hold', 'e1', 99, 2))
      expect(remapsOf(state)).toEqual([
        speedEffect('r-all', 'e1', 0, 10, 2),
        pauseEffect('r-hold', 'e1', 10, 2),
      ])
    })

    it('rejects effects on stills — an image entry and a slate', () => {
      const image = entryFromClip(clip({ id: 'img', kind: 'image', duration: 0 }), 'e-img')
      const slate = slateEntry('e-slate')
      const state = normalizedTimelineState([image, slate], [], [])
      expect(added(state, speedEffect('r1', 'e-img', 0, 2, 0.5))).toBe(state)
      expect(added(state, pauseEffect('r2', 'e-slate', 1, 2))).toBe(state)
    })
  })

  describe('remap-updated', () => {
    const base = added(stateOf(['e1']), speedEffect('r1', 'e1', 1, 3, 0.5))

    it('replaces the spec, keeping id and entryId', () => {
      const state = timelineReducer(base, {
        type: 'remap-updated',
        id: 'r1',
        remap: { kind: 'speed', start: 2, end: 5, factor: 2 },
      })
      expect(remapsOf(state)).toEqual([speedEffect('r1', 'e1', 2, 5, 2)])
    })

    it('can change the effect kind', () => {
      const state = timelineReducer(base, {
        type: 'remap-updated',
        id: 'r1',
        remap: { kind: 'pause', at: 4, hold: 1.5 },
      })
      expect(remapsOf(state)).toEqual([pauseEffect('r1', 'e1', 4, 1.5)])
    })

    it('clamps the edited window and treats a clamp back to the stored value as a no-op', () => {
      const clamped = timelineReducer(base, {
        type: 'remap-updated',
        id: 'r1',
        remap: { kind: 'speed', start: 1, end: 30, factor: 0.5 },
      })
      expect(remapsOf(clamped)).toEqual([speedEffect('r1', 'e1', 1, 10, 0.5)])
      const noop = timelineReducer(clamped, {
        type: 'remap-updated',
        id: 'r1',
        remap: { kind: 'speed', start: 1, end: 99, factor: 0.5 },
      })
      expect(noop).toBe(clamped)
    })

    it('ignores unknown ids and invalid specs', () => {
      expect(
        timelineReducer(base, {
          type: 'remap-updated',
          id: 'ghost',
          remap: { kind: 'pause', at: 1, hold: 1 },
        }),
      ).toBe(base)
      expect(
        timelineReducer(base, {
          type: 'remap-updated',
          id: 'r1',
          remap: { kind: 'speed', start: 1, end: 3, factor: 0 },
        }),
      ).toBe(base)
    })
  })

  describe('remap-removed', () => {
    it('removes the effect and leaves siblings alone', () => {
      const both = added(
        added(stateOf(['e1']), speedEffect('r1', 'e1', 1, 3, 0.5)),
        pauseEffect('r2', 'e1', 5, 2),
      )
      const state = timelineReducer(both, { type: 'remap-removed', id: 'r1' })
      expect(remapsOf(state)).toEqual([pauseEffect('r2', 'e1', 5, 2)])
      expect(state.remaps).toBeDefined()
      // Removing the last effect drops the key, restoring the pre-remap shape.
      const empty = timelineReducer(state, { type: 'remap-removed', id: 'r2' })
      expect(empty.remaps).toBeUndefined()
    })

    it('ignores unknown ids', () => {
      const state = added(stateOf(['e1']), pauseEffect('r1', 'e1', 2, 1))
      expect(timelineReducer(state, { type: 'remap-removed', id: 'ghost' })).toBe(state)
    })
  })

  describe('normalization across edits', () => {
    it('overlapping windows sweep like zooms: the earlier wins, the later is pushed', () => {
      const first = added(stateOf(['e1']), speedEffect('r1', 'e1', 1, 4, 0.5))
      const second = added(first, speedEffect('r2', 'e1', 2, 6, 2))
      expect(remapsOf(second)).toEqual([
        speedEffect('r1', 'e1', 1, 4, 0.5),
        speedEffect('r2', 'e1', 4, 6, 2),
      ])
      const third = added(second, pauseEffect('r3', 'e1', 3, 2))
      // The pause instant inside r1's window is pushed to its end; the sweep
      // then re-floors r2 at the same spot, where it already begins.
      expect(remapsOf(third)).toEqual([
        speedEffect('r1', 'e1', 1, 4, 0.5),
        pauseEffect('r3', 'e1', 4, 2),
        speedEffect('r2', 'e1', 4, 6, 2),
      ])
    })

    it('a retrim re-clamps effects into the shrunk range', () => {
      const state = added(
        added(stateOf(['e1']), speedEffect('r1', 'e1', 2, 6, 0.5)),
        pauseEffect('r2', 'e1', 8, 3),
      )
      const trimmed = timelineReducer(state, {
        type: 'entry-trimmed',
        id: 'e1',
        inPoint: 0,
        outPoint: 5,
      })
      expect(remapsOf(trimmed)).toEqual([
        speedEffect('r1', 'e1', 2, 5, 0.5),
        pauseEffect('r2', 'e1', 5, 3),
      ])
    })

    it('removing an entry drops its effects, other entries keep theirs', () => {
      const state = added(
        added(stateOf(['e1'], ['e2']), speedEffect('r1', 'e1', 1, 3, 0.5)),
        pauseEffect('r2', 'e2', 2, 1),
      )
      const removed = timelineReducer(state, { type: 'entry-removed', id: 'e1' })
      expect(remapsOf(removed)).toEqual([pauseEffect('r2', 'e2', 2, 1)])
    })

    it('normalizedTimelineState drops effects aimed at stills', () => {
      const slate = slateEntry('e-slate')
      const state = normalizedTimelineState(
        [slate],
        [],
        [],
        [],
        [pauseEffect('r1', 'e-slate', 1, 2)],
      )
      expect(state.remaps).toBeUndefined()
    })
  })

  describe('sequence math under remaps', () => {
    it('entryOutputDuration adjusts the trimmed length by every effect', () => {
      const state = added(
        added(stateOf(['e1'], ['e2']), speedEffect('r1', 'e1', 0, 4, 0.5)),
        pauseEffect('r2', 'e1', 6, 3),
      )
      // 10 + (8 − 4) + 3 = 17; e2 is untouched.
      expect(entryOutputDuration(state.entries[0], remapsOf(state))).toBe(17)
      expect(entryOutputDuration(state.entries[1], remapsOf(state))).toBe(10)
      expect(totalDuration(state)).toBe(27)
    })

    it('a transition clamps against the remapped (shortened) output duration', () => {
      const spedUp = added(stateOf(['e1'], ['e2']), speedEffect('r1', 'e1', 0, 10, 2))
      expect(entryOutputDuration(spedUp.entries[0], remapsOf(spedUp))).toBe(5)
      const withTransition = timelineReducer(spedUp, {
        type: 'transition-set',
        beforeId: 'e1',
        afterId: 'e2',
        transition: { type: 'crossfade', duration: 8 },
      })
      expect(transitionsOf(withTransition)[0].duration).toBe(5)
      expect(totalDuration(withTransition)).toBe(10)
    })

    it('adding a remap re-clamps an existing transition that no longer fits', () => {
      const withTransition = timelineReducer(stateOf(['e1'], ['e2']), {
        type: 'transition-set',
        beforeId: 'e1',
        afterId: 'e2',
        transition: { type: 'crossfade', duration: 6 },
      })
      const spedUp = added(withTransition, speedEffect('r1', 'e1', 0, 10, 2))
      expect(transitionsOf(spedUp)[0].duration).toBe(5)
    })

    it('slowing an entry re-widens a previously clamped transition edit', () => {
      const slowed = added(stateOf(['e1', 4], ['e2']), speedEffect('r1', 'e1', 0, 4, 0.5))
      // e1's 4 trimmed seconds now occupy 8 output seconds, so a 6 s
      // transition fits where it could not without the remap.
      const state = timelineReducer(slowed, {
        type: 'transition-set',
        beforeId: 'e1',
        afterId: 'e2',
        transition: { type: 'crossfade', duration: 6 },
      })
      expect(transitionsOf(state)[0].duration).toBe(6)
    })
  })
})

describe('text overlays (#139)', () => {
  const overlay = (id: string, overrides: Partial<TextOverlay> = {}): TextOverlay => ({
    ...DEFAULT_TEXT,
    id,
    ...overrides,
  })
  const textIds = (state: TimelineState) => textsOf(state).map((text) => text.id)

  describe('text-added', () => {
    it('appends overlays in order — the stacking order', () => {
      let state = timelineReducer(emptyTimeline, { type: 'text-added', text: overlay('t1') })
      state = timelineReducer(state, {
        type: 'text-added',
        text: overlay('t2', { content: 'Subtitle', offset: 2 }),
      })
      expect(textIds(state)).toEqual(['t1', 't2'])
      expect(textsOf(state)[1]).toMatchObject({ content: 'Subtitle', offset: 2 })
    })

    it('rejects a duplicate id and an invalid spec, keeping the state reference', () => {
      const state = timelineReducer(emptyTimeline, { type: 'text-added', text: overlay('t1') })
      expect(timelineReducer(state, { type: 'text-added', text: overlay('t1') })).toBe(state)
      expect(
        timelineReducer(state, { type: 'text-added', text: overlay('t2', { content: '' }) }),
      ).toBe(state)
      expect(
        timelineReducer(state, { type: 'text-added', text: overlay('t2', { duration: 0 }) }),
      ).toBe(state)
      expect(
        timelineReducer(state, { type: 'text-added', text: overlay('t2', { color: 'red' }) }),
      ).toBe(state)
    })

    it('clamps out-of-range position and size on add', () => {
      const state = timelineReducer(emptyTimeline, {
        type: 'text-added',
        text: overlay('t1', { x: 1.5, y: -0.5, size: 2, offset: -3 }),
      })
      expect(textsOf(state)[0]).toMatchObject({ x: 1, y: 0, size: MAX_TEXT_SIZE, offset: 0 })
    })
  })

  describe('texts-added (#249)', () => {
    it('appends a whole batch in order as one action — one undo step', () => {
      const state = timelineReducer(emptyTimeline, {
        type: 'texts-added',
        texts: [
          overlay('s1', { subtitle: true, offset: 1 }),
          overlay('s2', { subtitle: true, offset: 3 }),
        ],
      })
      expect(textIds(state)).toEqual(['s1', 's2'])
      expect(textsOf(state).every((text) => text.subtitle === true)).toBe(true)
    })

    it('appends after existing overlays, preserving stacking order', () => {
      let state = timelineReducer(emptyTimeline, { type: 'text-added', text: overlay('t1') })
      state = timelineReducer(state, { type: 'texts-added', texts: [overlay('s1'), overlay('s2')] })
      expect(textIds(state)).toEqual(['t1', 's1', 's2'])
    })

    it('rejects the whole batch on a duplicate id — against state or within itself', () => {
      const state = timelineReducer(emptyTimeline, { type: 'text-added', text: overlay('t1') })
      expect(
        timelineReducer(state, { type: 'texts-added', texts: [overlay('s1'), overlay('t1')] }),
      ).toBe(state)
      expect(
        timelineReducer(state, { type: 'texts-added', texts: [overlay('s1'), overlay('s1')] }),
      ).toBe(state)
    })

    it('rejects the whole batch when any spec is invalid, and an empty batch', () => {
      const state = timelineReducer(emptyTimeline, { type: 'text-added', text: overlay('t1') })
      expect(
        timelineReducer(state, {
          type: 'texts-added',
          texts: [overlay('s1'), overlay('s2', { content: '' })],
        }),
      ).toBe(state)
      expect(timelineReducer(state, { type: 'texts-added', texts: [] })).toBe(state)
    })
  })

  describe('text-updated', () => {
    const base = timelineReducer(emptyTimeline, { type: 'text-added', text: overlay('t1') })
    const spec = (overrides: Partial<TextOverlay>): TextOverlay => overlay('ignored', overrides)

    it('replaces the editable fields, keeping the id', () => {
      const state = timelineReducer(base, {
        type: 'text-updated',
        id: 't1',
        text: spec({ content: 'New\nlines', font: 'serif', bold: true, color: '#00ff00' }),
      })
      expect(textsOf(state)[0]).toMatchObject({
        id: 't1',
        content: 'New\nlines',
        font: 'serif',
        bold: true,
        color: '#00ff00',
      })
    })

    it('rejects invalid specs and unknown ids, keeping the state reference', () => {
      expect(
        timelineReducer(base, { type: 'text-updated', id: 't1', text: spec({ content: '' }) }),
      ).toBe(base)
      expect(
        timelineReducer(base, { type: 'text-updated', id: 'gone', text: spec({ offset: 1 }) }),
      ).toBe(base)
    })

    it('an edit that clamps back to the stored state is a no-op', () => {
      // x clamps to 1; if the stored overlay already sits at 1, nothing moved.
      const atEdge = timelineReducer(emptyTimeline, {
        type: 'text-added',
        text: overlay('t1', { x: 1 }),
      })
      expect(
        timelineReducer(atEdge, { type: 'text-updated', id: 't1', text: spec({ x: 7 }) }),
      ).toBe(atEdge)
    })

    it('clamps fades into the duration, fadeOut absorbing the shortfall (#177)', () => {
      // Default duration 3: a 2+2 pair leaves only 1s for the fade-out.
      const state = timelineReducer(base, {
        type: 'text-updated',
        id: 't1',
        text: spec({ fadeIn: 2, fadeOut: 2 }),
      })
      expect(textsOf(state)[0]).toMatchObject({ fadeIn: 2, fadeOut: 1 })
      // Shortening the duration re-clamps the stored fades.
      const shortened = timelineReducer(state, {
        type: 'text-updated',
        id: 't1',
        text: spec({ duration: 1, fadeIn: 2, fadeOut: 1 }),
      })
      expect(textsOf(shortened)[0]).toMatchObject({ duration: 1, fadeIn: 1, fadeOut: 0 })
      // A non-finite fade is an invalid spec, not a silent 0.
      expect(
        timelineReducer(base, { type: 'text-updated', id: 't1', text: spec({ fadeIn: NaN }) }),
      ).toBe(base)
    })
  })

  describe('text-removed', () => {
    it('removes by id; removing nothing keeps the reference', () => {
      let state = timelineReducer(emptyTimeline, { type: 'text-added', text: overlay('t1') })
      state = timelineReducer(state, { type: 'text-added', text: overlay('t2') })
      const removed = timelineReducer(state, { type: 'text-removed', id: 't1' })
      expect(textIds(removed)).toEqual(['t2'])
      expect(timelineReducer(removed, { type: 'text-removed', id: 'gone' })).toBe(removed)
      // Removing the last overlay drops the key entirely, restoring the
      // pre-text state shape.
      const empty = timelineReducer(removed, { type: 'text-removed', id: 't2' })
      expect(empty).not.toHaveProperty('texts')
    })
  })

  describe('independence from video edits (the #102 anchoring decision)', () => {
    it('overlays survive entry edits and removals unchanged', () => {
      let state = stateOf(['a'], ['b'])
      state = timelineReducer(state, {
        type: 'text-added',
        text: overlay('t1', { offset: 15, duration: 4 }),
      })
      // Shorten the sequence below the overlay's window, then drop an entry:
      // the overlay keeps its absolute offset (its window may now lie past
      // the sequence end and simply never show).
      state = timelineReducer(state, { type: 'entry-trimmed', id: 'a', inPoint: 0, outPoint: 1 })
      state = timelineReducer(state, { type: 'entry-removed', id: 'b' })
      expect(textsOf(state)).toEqual([expect.objectContaining({ id: 't1', offset: 15, duration: 4 })])
    })

    it('the texts key never appears on text-free states', () => {
      const state = timelineReducer(stateOf(['a']), {
        type: 'entry-trimmed',
        id: 'a',
        inPoint: 0,
        outPoint: 5,
      })
      expect(state).not.toHaveProperty('texts')
    })
  })

  describe('normalizedTimelineState with text overlays', () => {
    it('clamps a foreign writer-shaped overlay on open', () => {
      const state = normalizedTimelineState(
        [],
        [],
        [],
        [],
        [],
        [overlay('t1', { x: 2, size: 0.001, offset: -1 })],
      )
      expect(textsOf(state)[0]).toMatchObject({ x: 1, size: MIN_TEXT_SIZE, offset: 0 })
    })
  })
})

describe('overlay video layers (#145)', () => {
  const layer = (id: string, overrides: Partial<VideoOverlay> = {}): VideoOverlay => ({
    id,
    clipId: 'clip-cam',
    name: 'cam.webm',
    duration: 8,
    url: 'blob:cam',
    offset: 1,
    inPoint: 0,
    outPoint: 8,
    x: 0.6,
    y: 0.6,
    width: 0.3,
    height: 0.3,
    ...overrides,
  })

  describe('video-overlay-added', () => {
    it('appends overlays in order — the stacking order', () => {
      let state = timelineReducer(stateOf(['a']), { type: 'video-overlay-added', overlay: layer('v1') })
      state = timelineReducer(state, { type: 'video-overlay-added', overlay: layer('v2') })
      expect(videoOverlaysOf(state).map((overlay) => overlay.id)).toEqual(['v1', 'v2'])
    })

    it('rejects a duplicate id, an invalid placement, and an empty trim, keeping the state reference', () => {
      const state = timelineReducer(stateOf(['a']), {
        type: 'video-overlay-added',
        overlay: layer('v1'),
      })
      expect(timelineReducer(state, { type: 'video-overlay-added', overlay: layer('v1') })).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'video-overlay-added',
          overlay: layer('v2', { x: Number.NaN }),
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'video-overlay-added',
          overlay: layer('v2', { inPoint: 5, outPoint: 5 }),
        }),
      ).toBe(state)
    })

    it('clamps an out-of-range rectangle and offset on add', () => {
      const state = timelineReducer(stateOf(['a']), {
        type: 'video-overlay-added',
        overlay: layer('v1', { offset: -2, x: 0.9, width: 0.4, height: 3 }),
      })
      expect(videoOverlaysOf(state)[0]).toMatchObject({ offset: 0, width: 0.4, height: 1, y: 0 })
      expect(videoOverlaysOf(state)[0].x).toBeCloseTo(0.6, 10)
    })
  })

  describe('video-overlay-updated', () => {
    it('replaces the placement fields, keeping the identity and source binding', () => {
      let state = timelineReducer(stateOf(['a']), { type: 'video-overlay-added', overlay: layer('v1') })
      state = timelineReducer(state, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: {
          offset: 3,
          inPoint: 1,
          outPoint: 6,
          x: 0.05,
          y: 0.05,
          width: 0.5,
          height: 0.5,
          volume: 0.4,
          muted: true,
        },
      })
      expect(videoOverlaysOf(state)[0]).toEqual({
        id: 'v1',
        clipId: 'clip-cam',
        name: 'cam.webm',
        duration: 8,
        url: 'blob:cam',
        offset: 3,
        inPoint: 1,
        outPoint: 6,
        x: 0.05,
        y: 0.05,
        width: 0.5,
        height: 0.5,
        volume: 0.4,
        muted: true,
      })
    })

    it('rejects invalid placements, unknown ids, and empty trims, keeping the state reference', () => {
      const state = timelineReducer(stateOf(['a']), {
        type: 'video-overlay-added',
        overlay: layer('v1'),
      })
      const placement = (overrides: Partial<VideoOverlay>) => {
        const { offset, inPoint, outPoint, x, y, width, height } = { ...layer('v1'), ...overrides }
        return { offset, inPoint, outPoint, x, y, width, height }
      }
      expect(
        timelineReducer(state, {
          type: 'video-overlay-updated',
          id: 'v1',
          placement: placement({ width: Number.NaN }),
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'video-overlay-updated',
          id: 'missing',
          placement: placement({}),
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'video-overlay-updated',
          id: 'v1',
          placement: placement({ inPoint: 8, outPoint: 9 }),
        }),
      ).toBe(state)
    })

    it('an edit that clamps back to the stored state is a no-op', () => {
      const state = timelineReducer(stateOf(['a']), {
        type: 'video-overlay-added',
        overlay: layer('v1', { x: 0.7, width: 0.3 }),
      })
      // x clamps to 1 − width = 0.7 — exactly what is stored already.
      const next = timelineReducer(state, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { offset: 1, inPoint: 0, outPoint: 8, x: 0.95, y: 0.6, width: 0.3, height: 0.3 },
      })
      expect(next).toBe(state)
    })

    it('a real edit is clamped by normalization on the way in', () => {
      const state = timelineReducer(stateOf(['a']), {
        type: 'video-overlay-added',
        overlay: layer('v1'),
      })
      const next = timelineReducer(state, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { offset: -5, inPoint: 0, outPoint: 8, x: 2, y: 0.6, width: 0.3, height: 0.3 },
      })
      expect(videoOverlaysOf(next)[0]).toMatchObject({ offset: 0, x: 0.7 })
    })
  })

  describe('video-overlay-removed', () => {
    it('removes by id; removing nothing keeps the reference', () => {
      let state = timelineReducer(stateOf(['a']), { type: 'video-overlay-added', overlay: layer('v1') })
      state = timelineReducer(state, { type: 'video-overlay-added', overlay: layer('v2') })
      const next = timelineReducer(state, { type: 'video-overlay-removed', id: 'v1' })
      expect(videoOverlaysOf(next).map((overlay) => overlay.id)).toEqual(['v2'])
      expect(timelineReducer(next, { type: 'video-overlay-removed', id: 'missing' })).toBe(next)
    })
  })

  describe('independence from video edits (the #102 anchoring decision)', () => {
    it('overlays survive entry trims, moves, and removals unchanged', () => {
      let state = timelineReducer(stateOf(['a'], ['b']), {
        type: 'video-overlay-added',
        overlay: layer('v1', { offset: 15 }),
      })
      const stored = videoOverlaysOf(state)
      state = timelineReducer(state, { type: 'entry-trimmed', id: 'a', inPoint: 0, outPoint: 2 })
      state = timelineReducer(state, { type: 'entry-moved', id: 'a', direction: 'down' })
      state = timelineReducer(state, { type: 'entry-removed', id: 'b' })
      // The window now lies past the sequence's end — kept verbatim, the
      // allowed-tail decision: it simply never shows.
      expect(videoOverlaysOf(state)).toEqual(stored)
    })

    it('removing a library clip removes the overlays created from it', () => {
      let state = timelineReducer(stateOf(['a']), {
        type: 'video-overlay-added',
        overlay: layer('v1', { clipId: 'clip-a' }),
      })
      state = timelineReducer(state, { type: 'video-overlay-added', overlay: layer('v2') })
      const next = timelineReducer(state, { type: 'entries-removed-for-clip', clipId: 'clip-a' })
      expect(next.entries).toEqual([])
      expect(videoOverlaysOf(next).map((overlay) => overlay.id)).toEqual(['v2'])
    })
  })

  it('the videoOverlays key never appears on overlay-free states', () => {
    const state = timelineReducer(stateOf(['a']), {
      type: 'entry-trimmed',
      id: 'a',
      inPoint: 1,
      outPoint: 9,
    })
    expect(state).not.toHaveProperty('videoOverlays')
    let withOverlay = timelineReducer(state, { type: 'video-overlay-added', overlay: layer('v1') })
    withOverlay = timelineReducer(withOverlay, { type: 'video-overlay-removed', id: 'v1' })
    expect(withOverlay).not.toHaveProperty('videoOverlays')
  })

  describe('normalizedTimelineState with overlay layers', () => {
    it('clamps a foreign writer-shaped overlay on open', () => {
      const state = normalizedTimelineState(
        [],
        [],
        [],
        [],
        [],
        [],
        [layer('v1', { offset: -1, x: 0.9, width: 0.5 })],
      )
      expect(videoOverlaysOf(state)[0]).toMatchObject({ offset: 0, x: 0.5, width: 0.5 })
    })
  })
})

describe('entry-split (#190)', () => {
  const split = (
    state: TimelineState,
    id: string,
    atSourceTime: number,
    newEntryId = 'e-new',
  ): TimelineState => timelineReducer(state, { type: 'entry-split', id, atSourceTime, newEntryId })

  it('splits a trimmed video entry into two halves covering the exact source range', () => {
    const state = stateOf(['e1', 10, 2, 8])
    const next = split(state, 'e1', 5)
    expect(next.entries).toHaveLength(2)
    const [first, second] = next.entries
    expect(first).toMatchObject({ id: 'e1', inPoint: 2, outPoint: 5, duration: 10 })
    expect(second).toMatchObject({ id: 'e-new', inPoint: 5, outPoint: 8, duration: 10 })
    // Identity fields carry to both halves — same source clip, same media.
    expect(second.clipId).toBe(first.clipId)
    expect(second.url).toBe(first.url)
    expect(second.name).toBe(first.name)
    expect(totalDuration(next)).toBe(totalDuration(state))
  })

  it('keeps entry order: the halves replace the original in place', () => {
    const state = stateOf(['e1'], ['e2'], ['e3'])
    expect(order(split(state, 'e2', 4))).toEqual(['e1', 'e2', 'e-new', 'e3'])
  })

  it('splits a still by duration, keeping the [0, duration] window invariant', () => {
    const state = timelineReducer(emptyTimeline, { type: 'entry-added', entry: slateEntry('s1') })
    const next = split(state, 's1', 2)
    const [first, second] = next.entries
    expect(first).toMatchObject({ id: 's1', kind: 'slate', duration: 2, inPoint: 0, outPoint: 2 })
    expect(second).toMatchObject({ id: 'e-new', kind: 'slate', duration: 3, inPoint: 0, outPoint: 3 })
    expect(second.color).toBe(first.color)
    expect(totalDuration(next)).toBe(DEFAULT_STILL_DURATION)
  })

  it('copies per-entry gain to both halves (the gain rule: carries)', () => {
    let state = stateOf(['e1'])
    state = timelineReducer(state, { type: 'entry-volume-set', id: 'e1', volume: 0.4 })
    state = timelineReducer(state, { type: 'entry-mute-set', id: 'e1', muted: true })
    const next = split(state, 'e1', 5)
    expect(next.entries[0]).toMatchObject({ volume: 0.4, muted: true })
    expect(next.entries[1]).toMatchObject({ volume: 0.4, muted: true })
  })

  it('vetoes a split at or outside the trim edges — nothing to split there', () => {
    const state = stateOf(['e1', 10, 2, 8])
    expect(split(state, 'e1', 2)).toBe(state)
    expect(split(state, 'e1', 8)).toBe(state)
    expect(split(state, 'e1', 1)).toBe(state)
    expect(split(state, 'e1', 9)).toBe(state)
    expect(split(state, 'e1', Number.NaN)).toBe(state)
  })

  it('vetoes an unknown entry and a duplicate new id', () => {
    const state = stateOf(['e1'], ['e2'])
    expect(split(state, 'ghost', 5)).toBe(state)
    expect(split(state, 'e1', 5, 'e2')).toBe(state)
  })

  describe('transitions', () => {
    const withTransitions = (): TimelineState => {
      let state = stateOf(['e1'], ['e2'], ['e3'])
      state = timelineReducer(state, {
        type: 'transition-set',
        beforeId: 'e1',
        afterId: 'e2',
        transition: { type: 'crossfade', duration: 1 },
      })
      return timelineReducer(state, {
        type: 'transition-set',
        beforeId: 'e2',
        afterId: 'e3',
        transition: { type: 'wipe-from-left', duration: 2 },
      })
    }

    it('keeps the incoming transition on the first half and moves the outgoing one to the second', () => {
      const next = split(withTransitions(), 'e2', 5)
      expect(transitionsOf(next)).toEqual([
        { beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 },
        { beforeId: 'e-new', afterId: 'e3', type: 'wipe-from-left', duration: 2 },
      ])
      expect(totalDuration(next)).toBe(totalDuration(withTransitions()))
    })

    it('a split outside both overlaps leaves every transition duration unchanged', () => {
      // e2 occupies source [0, 10]; the crossfade overlaps its first 1s of
      // output and the wipe its last 2s. Splitting at 5 leaves halves of 5s
      // each — room for both transitions, so nothing re-clamps.
      const before = withTransitions()
      const next = split(before, 'e2', 5)
      expect(boundaryTransitions(next).map((t) => t?.duration)).toEqual([1, undefined, 2])
    })
  })

  describe('zooms', () => {
    const zoom = (id: string, entryId: string, spec: Partial<ZoomSpec> = {}): ZoomEffect => ({
      id,
      entryId,
      start: 1,
      rampIn: 0.5,
      hold: 1,
      rampOut: 0.5,
      scale: 2,
      centerX: 0.5,
      centerY: 0.5,
      ...spec,
    })
    const withZoom = (state: TimelineState, effect: ZoomEffect): TimelineState =>
      timelineReducer(state, { type: 'zoom-added', zoom: effect })

    it('keeps a zoom wholly before the cut with the first half', () => {
      const state = withZoom(stateOf(['e1', 10, 2, 8]), zoom('z1', 'e1'))
      const next = split(state, 'e1', 7) // splitRel 5; window [1, 3]
      expect(zoomsForEntry(next, 'e1')).toEqual([zoom('z1', 'e1')])
      expect(zoomsForEntry(next, 'e-new')).toEqual([])
    })

    it('moves a zoom wholly after the cut to the second half, re-anchored', () => {
      const state = withZoom(stateOf(['e1', 10, 2, 8]), zoom('z1', 'e1', { start: 3 }))
      const next = split(state, 'e1', 4) // splitRel 2; window [3, 5]
      expect(zoomsForEntry(next, 'e1')).toEqual([])
      expect(zoomsForEntry(next, 'e-new')).toEqual([zoom('z1', 'e-new', { start: 1 })])
      // The moved zoom renders at the same absolute source times: probe the
      // ramp middle and the hold.
      for (const sourceTime of [5.25, 5.5, 6, 6.5, 6.9]) {
        expect(zoomAt(next, 1, sourceTime)).toEqual(zoomAt(state, 0, sourceTime))
      }
    })

    it('cuts a zoom whose hold contains the split into two exactly rendering zooms', () => {
      const state = withZoom(stateOf(['e1', 10, 0, 10]), zoom('z1', 'e1', { start: 2, rampIn: 1, hold: 2, rampOut: 1 }))
      const next = split(state, 'e1', 4) // window [2, 6], hold [3, 5], cut at 4
      expect(zoomsForEntry(next, 'e1')).toEqual([
        zoom('z1', 'e1', { start: 2, rampIn: 1, hold: 1, rampOut: 0 }),
      ])
      expect(zoomsForEntry(next, 'e-new')).toEqual([
        zoom('e-new:z1', 'e-new', { start: 0, rampIn: 0, hold: 1, rampOut: 1 }),
      ])
      // Identical rendering across the whole window: first half up to the
      // cut, second half beyond it (probing through each half's own entry).
      for (const sourceTime of [2, 2.5, 3, 3.5, 3.99]) {
        expect(zoomAt(next, 0, sourceTime)).toEqual(zoomAt(state, 0, sourceTime))
      }
      for (const sourceTime of [4, 4.5, 5, 5.5, 5.99, 6.5]) {
        expect(zoomAt(next, 1, sourceTime)).toEqual(zoomAt(state, 0, sourceTime))
      }
    })

    it('a zoom whose ramp contains the cut stays whole with the first half and clamps (the documented fallback)', () => {
      const state = withZoom(stateOf(['e1', 10, 0, 10]), zoom('z1', 'e1', { start: 2, rampIn: 1, hold: 2, rampOut: 1 }))
      const next = split(state, 'e1', 2.5) // cut mid-rampIn
      expect(zoomsForEntry(next, 'e-new')).toEqual([])
      // Clamped into the 2.5s first half: phases collapse from the end.
      expect(zoomsForEntry(next, 'e1')).toEqual([
        zoom('z1', 'e1', { start: 2, rampIn: 0.5, hold: 0, rampOut: 0 }),
      ])
    })
  })

  describe('time remaps', () => {
    const speed = (id: string, entryId: string, start: number, end: number, factor: number): RemapEffect =>
      ({ id, entryId, kind: 'speed', start, end, factor })
    const pause = (id: string, entryId: string, at: number, hold: number): RemapEffect =>
      ({ id, entryId, kind: 'pause', at, hold })
    const withRemap = (state: TimelineState, remap: RemapEffect): TimelineState =>
      timelineReducer(state, { type: 'remap-added', remap })

    it('cuts a speed segment containing the split into two segments with the same factor', () => {
      const state = withRemap(stateOf(['e1', 10, 0, 10]), speed('r1', 'e1', 2, 6, 0.5))
      const next = split(state, 'e1', 4)
      expect(remapsOf(next)).toEqual([
        speed('r1', 'e1', 2, 4, 0.5),
        speed('e-new:r1', 'e-new', 0, 2, 0.5),
      ])
      // Output time is exactly preserved: 10 + 4 (the segment doubles) both
      // before and after, split additively across the halves.
      const remaps = remapsOf(next)
      expect(
        entryOutputDuration(next.entries[0], remaps) + entryOutputDuration(next.entries[1], remaps),
      ).toBe(entryOutputDuration(state.entries[0], remapsOf(state)))
      expect(totalDuration(next)).toBe(totalDuration(state))
    })

    it('keeps a pause at or before the cut with the first half, re-anchoring later ones', () => {
      let state = withRemap(stateOf(['e1', 10, 0, 10]), pause('r1', 'e1', 4, 2))
      state = withRemap(state, pause('r2', 'e1', 7, 1))
      const next = split(state, 'e1', 4) // the cut lands exactly on r1's instant
      expect(remapsOf(next)).toEqual([
        pause('r1', 'e1', 4, 2),
        pause('r2', 'e-new', 3, 1),
      ])
      expect(totalDuration(next)).toBe(totalDuration(state))
    })

    it('respects the trim offset: windows are relative to the in-point', () => {
      // Entry trimmed to [2, 8]; segment over source [4, 6] is window [2, 4].
      const state = withRemap(stateOf(['e1', 10, 2, 8]), speed('r1', 'e1', 2, 4, 2))
      const next = split(state, 'e1', 7) // splitRel 5: the segment is wholly before
      expect(remapsOf(next)).toEqual([speed('r1', 'e1', 2, 4, 2)])
      const nextAtFive = split(state, 'e1', 5) // splitRel 3: cuts the segment
      expect(remapsOf(nextAtFive)).toEqual([
        speed('r1', 'e1', 2, 3, 2),
        speed('e-new:r1', 'e-new', 0, 1, 2),
      ])
      expect(totalDuration(nextAtFive)).toBe(totalDuration(state))
    })
  })
})

describe('color adjustments (#192)', () => {
  const withVideoEntry = () => stateOf(['e1'])

  describe('entry-color-set', () => {
    it('stores the normalized set: identity fields drop away', () => {
      const next = timelineReducer(withVideoEntry(), {
        type: 'entry-color-set',
        id: 'e1',
        adjustments: { brightness: 150, contrast: 100, saturation: 100, look: 'sepia' },
      })
      expect(next.entries[0].colorAdjustments).toEqual({ brightness: 150, look: 'sepia' })
    })

    it('clamps the dials into 0–200', () => {
      const next = timelineReducer(withVideoEntry(), {
        type: 'entry-color-set',
        id: 'e1',
        adjustments: { brightness: 400, saturation: -50 },
      })
      expect(next.entries[0].colorAdjustments).toEqual({ brightness: 200, saturation: 0 })
    })

    it('a fully-identity set removes the key entirely — never stores {}', () => {
      const adjusted = timelineReducer(withVideoEntry(), {
        type: 'entry-color-set',
        id: 'e1',
        adjustments: { brightness: 150 },
      })
      const reset = timelineReducer(adjusted, { type: 'entry-color-set', id: 'e1', adjustments: {} })
      expect('colorAdjustments' in reset.entries[0]).toBe(false)
    })

    it('no-ops with the same reference on unknown id, invalid input, or unchanged values', () => {
      const state = withVideoEntry()
      expect(
        timelineReducer(state, { type: 'entry-color-set', id: 'nope', adjustments: { brightness: 150 } }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'entry-color-set',
          id: 'e1',
          adjustments: { brightness: Number.NaN },
        }),
      ).toBe(state)
      // Identity on an untouched entry is a no-op, not an edit.
      expect(
        timelineReducer(state, {
          type: 'entry-color-set',
          id: 'e1',
          adjustments: { brightness: 100, contrast: 100, saturation: 100 },
        }),
      ).toBe(state)
      const adjusted = timelineReducer(state, {
        type: 'entry-color-set',
        id: 'e1',
        adjustments: { look: 'grayscale' },
      })
      expect(
        timelineReducer(adjusted, { type: 'entry-color-set', id: 'e1', adjustments: { look: 'grayscale' } }),
      ).toBe(adjusted)
    })

    it('vetoes adjustments on a slate — its color is set directly (#143)', () => {
      const state = timelineReducer(withVideoEntry(), {
        type: 'entry-added',
        entry: slateEntry('s1'),
      })
      expect(
        timelineReducer(state, { type: 'entry-color-set', id: 's1', adjustments: { brightness: 150 } }),
      ).toBe(state)
    })

    it('adjusts image entries — looks apply to stills too', () => {
      const state = timelineReducer(
        { entries: [] },
        {
          type: 'entry-added',
          entry: entryFromClip(clip({ id: 'clip-img', kind: 'image', duration: 0 }), 'i1'),
        },
      )
      const next = timelineReducer(state, {
        type: 'entry-color-set',
        id: 'i1',
        adjustments: { look: 'sepia' },
      })
      expect(next.entries[0].colorAdjustments).toEqual({ look: 'sepia' })
    })

    it('adjustments survive unrelated edits and follow the entry through a split (#190)', () => {
      const adjusted = timelineReducer(stateOf(['e1'], ['e2']), {
        type: 'entry-color-set',
        id: 'e1',
        adjustments: { contrast: 130 },
      })
      const moved = timelineReducer(adjusted, { type: 'entry-moved', id: 'e2', direction: 'up' })
      expect(moved.entries.find((entry) => entry.id === 'e1')?.colorAdjustments).toEqual({
        contrast: 130,
      })
      const split = timelineReducer(adjusted, {
        type: 'entry-split',
        id: 'e1',
        atSourceTime: 5,
        newEntryId: 'e1b',
      })
      // Both halves show the same footage — both keep the look.
      expect(split.entries[0].colorAdjustments).toEqual({ contrast: 130 })
      expect(split.entries[1].colorAdjustments).toEqual({ contrast: 130 })
    })
  })

  describe('video-overlay-color-set', () => {
    const overlay = (): VideoOverlay => ({
      id: 'v1',
      clipId: 'clip-cam',
      name: 'cam.webm',
      duration: 8,
      url: 'blob:cam',
      offset: 0,
      inPoint: 0,
      outPoint: 8,
      x: 0.6,
      y: 0.6,
      width: 0.3,
      height: 0.3,
    })
    const withOverlay = () =>
      timelineReducer(stateOf(['e1']), { type: 'video-overlay-added', overlay: overlay() })

    it('stores the normalized set on the overlay and resets to no key', () => {
      const adjusted = timelineReducer(withOverlay(), {
        type: 'video-overlay-color-set',
        id: 'v1',
        adjustments: { saturation: 0, brightness: 100 },
      })
      expect(videoOverlaysOf(adjusted)[0].colorAdjustments).toEqual({ saturation: 0 })
      const reset = timelineReducer(adjusted, {
        type: 'video-overlay-color-set',
        id: 'v1',
        adjustments: {},
      })
      expect('colorAdjustments' in videoOverlaysOf(reset)[0]).toBe(false)
    })

    it('no-ops with the same reference on unknown id or unchanged values', () => {
      const state = withOverlay()
      expect(
        timelineReducer(state, {
          type: 'video-overlay-color-set',
          id: 'nope',
          adjustments: { brightness: 150 },
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, { type: 'video-overlay-color-set', id: 'v1', adjustments: {} }),
      ).toBe(state)
    })

    it('survives a placement edit — the placement spread carries the adjustments', () => {
      const adjusted = timelineReducer(withOverlay(), {
        type: 'video-overlay-color-set',
        id: 'v1',
        adjustments: { look: 'grayscale' },
      })
      const moved = timelineReducer(adjusted, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { offset: 2, inPoint: 0, outPoint: 8, x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
      })
      expect(videoOverlaysOf(moved)[0].colorAdjustments).toEqual({ look: 'grayscale' })
    })
  })
})

describe('orientation (#232)', () => {
  const withVideoEntry = () => stateOf(['e1'])

  describe('entry-orient-set', () => {
    it('stores the normalized orientation: identity fields drop away', () => {
      const next = timelineReducer(withVideoEntry(), {
        type: 'entry-orient-set',
        id: 'e1',
        orientation: { rotation: 90, flipH: true, flipV: false },
      })
      expect(next.entries[0].orientation).toEqual({ rotation: 90, flipH: true })
    })

    it('a fully-identity orientation removes the key entirely — never stores {}', () => {
      const oriented = timelineReducer(withVideoEntry(), {
        type: 'entry-orient-set',
        id: 'e1',
        orientation: { rotation: 180 },
      })
      const reset = timelineReducer(oriented, { type: 'entry-orient-set', id: 'e1', orientation: {} })
      expect('orientation' in reset.entries[0]).toBe(false)
    })

    it('no-ops with the same reference on unknown id, invalid input, or unchanged values', () => {
      const state = withVideoEntry()
      expect(
        timelineReducer(state, { type: 'entry-orient-set', id: 'nope', orientation: { rotation: 90 } }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'entry-orient-set',
          id: 'e1',
          orientation: { rotation: 45 as never },
        }),
      ).toBe(state)
      // Identity on an untouched entry is a no-op, not an edit.
      expect(
        timelineReducer(state, {
          type: 'entry-orient-set',
          id: 'e1',
          orientation: { flipH: false, flipV: false },
        }),
      ).toBe(state)
      const oriented = timelineReducer(state, {
        type: 'entry-orient-set',
        id: 'e1',
        orientation: { flipV: true },
      })
      expect(
        timelineReducer(oriented, { type: 'entry-orient-set', id: 'e1', orientation: { flipV: true } }),
      ).toBe(oriented)
    })

    it('vetoes orientation on a slate — a flat color has no sideways', () => {
      const state = timelineReducer(withVideoEntry(), {
        type: 'entry-added',
        entry: slateEntry('s1'),
      })
      expect(
        timelineReducer(state, { type: 'entry-orient-set', id: 's1', orientation: { rotation: 90 } }),
      ).toBe(state)
    })

    it('orients image entries — the sideways photo is the use case', () => {
      const state = timelineReducer(
        { entries: [] },
        {
          type: 'entry-added',
          entry: entryFromClip(clip({ id: 'clip-img', kind: 'image', duration: 0 }), 'i1'),
        },
      )
      const next = timelineReducer(state, {
        type: 'entry-orient-set',
        id: 'i1',
        orientation: { rotation: 270, flipV: true },
      })
      expect(next.entries[0].orientation).toEqual({ rotation: 270, flipV: true })
    })

    it('orientation survives unrelated edits and follows the entry through a split (#190)', () => {
      const oriented = timelineReducer(stateOf(['e1'], ['e2']), {
        type: 'entry-orient-set',
        id: 'e1',
        orientation: { rotation: 90 },
      })
      const moved = timelineReducer(oriented, { type: 'entry-moved', id: 'e2', direction: 'up' })
      expect(moved.entries.find((entry) => entry.id === 'e1')?.orientation).toEqual({
        rotation: 90,
      })
      const split = timelineReducer(oriented, {
        type: 'entry-split',
        id: 'e1',
        atSourceTime: 5,
        newEntryId: 'e1b',
      })
      // Both halves show the same footage — both keep the orientation.
      expect(split.entries[0].orientation).toEqual({ rotation: 90 })
      expect(split.entries[1].orientation).toEqual({ rotation: 90 })
    })
  })

  describe('video-overlay-orient-set', () => {
    const overlay = (): VideoOverlay => ({
      id: 'v1',
      clipId: 'clip-cam',
      name: 'cam.webm',
      duration: 8,
      url: 'blob:cam',
      offset: 0,
      inPoint: 0,
      outPoint: 8,
      x: 0.6,
      y: 0.6,
      width: 0.3,
      height: 0.3,
    })
    const withOverlay = () =>
      timelineReducer(stateOf(['e1']), { type: 'video-overlay-added', overlay: overlay() })

    it('stores the normalized orientation on the overlay and resets to no key', () => {
      const oriented = timelineReducer(withOverlay(), {
        type: 'video-overlay-orient-set',
        id: 'v1',
        orientation: { rotation: 180, flipH: false },
      })
      expect(videoOverlaysOf(oriented)[0].orientation).toEqual({ rotation: 180 })
      const reset = timelineReducer(oriented, {
        type: 'video-overlay-orient-set',
        id: 'v1',
        orientation: {},
      })
      expect('orientation' in videoOverlaysOf(reset)[0]).toBe(false)
    })

    it('no-ops on unknown id, invalid input, or unchanged values', () => {
      const state = withOverlay()
      expect(
        timelineReducer(state, { type: 'video-overlay-orient-set', id: 'nope', orientation: { rotation: 90 } }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'video-overlay-orient-set',
          id: 'v1',
          orientation: { flipH: 'yes' as never },
        }),
      ).toBe(state)
      const oriented = timelineReducer(state, {
        type: 'video-overlay-orient-set',
        id: 'v1',
        orientation: { flipH: true },
      })
      expect(
        timelineReducer(oriented, {
          type: 'video-overlay-orient-set',
          id: 'v1',
          orientation: { flipH: true },
        }),
      ).toBe(oriented)
    })

    it('orientation survives placement edits — it is not part of the placement', () => {
      const oriented = timelineReducer(withOverlay(), {
        type: 'video-overlay-orient-set',
        id: 'v1',
        orientation: { rotation: 90 },
      })
      const moved = timelineReducer(oriented, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { offset: 2, inPoint: 0, outPoint: 8, x: 0.1, y: 0.1, width: 0.4, height: 0.4 },
      })
      expect(videoOverlaysOf(moved)[0].orientation).toEqual({ rotation: 90 })
      expect(videoOverlaysOf(moved)[0].offset).toBe(2)
    })
  })
})

describe('crop (#255)', () => {
  const withVideoEntry = () => stateOf(['e1'])

  describe('entry-crop-set', () => {
    it('stores the normalized crop: zero fields drop away', () => {
      const next = timelineReducer(withVideoEntry(), {
        type: 'entry-crop-set',
        id: 'e1',
        crop: { left: 0.25, right: 0, top: 0.1, bottom: 0 },
      })
      expect(next.entries[0].crop).toEqual({ left: 0.25, top: 0.1 })
    })

    it('a no-op crop removes the key entirely — never stores {}', () => {
      const cropped = timelineReducer(withVideoEntry(), {
        type: 'entry-crop-set',
        id: 'e1',
        crop: { left: 0.5 },
      })
      const reset = timelineReducer(cropped, { type: 'entry-crop-set', id: 'e1', crop: {} })
      expect('crop' in reset.entries[0]).toBe(false)
    })

    it('clamps an over-deep pair to the minimum kept fraction', () => {
      const next = timelineReducer(withVideoEntry(), {
        type: 'entry-crop-set',
        id: 'e1',
        crop: { left: 0.6, right: 0.5 },
      })
      const { left = 0, right = 0 } = next.entries[0].crop!
      expect(1 - left - right).toBeCloseTo(0.1, 10)
    })

    it('rejects unknown ids and non-finite edges', () => {
      const state = withVideoEntry()
      expect(
        timelineReducer(state, { type: 'entry-crop-set', id: 'nope', crop: { left: 0.5 } }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'entry-crop-set',
          id: 'e1',
          crop: { left: Number.NaN },
        }),
      ).toBe(state)
    })

    it('re-committing the stored crop is a no-op, not an edit', () => {
      const cropped = timelineReducer(withVideoEntry(), {
        type: 'entry-crop-set',
        id: 'e1',
        crop: { top: 0.2 },
      })
      expect(
        timelineReducer(cropped, { type: 'entry-crop-set', id: 'e1', crop: { top: 0.2 } }),
      ).toBe(cropped)
    })

    it('vetoes crop on a slate — a flat color has nothing to trim', () => {
      const state = timelineReducer(withVideoEntry(), {
        type: 'entry-added',
        entry: slateEntry('s1'),
      })
      expect(
        timelineReducer(state, { type: 'entry-crop-set', id: 's1', crop: { left: 0.5 } }),
      ).toBe(state)
    })

    it('crops image entries — trimming a photo edge is the use case', () => {
      const state = timelineReducer(
        { entries: [] },
        {
          type: 'entry-added',
          entry: entryFromClip(clip({ id: 'clip-img', kind: 'image', duration: 0 }), 'i1'),
        },
      )
      const next = timelineReducer(state, {
        type: 'entry-crop-set',
        id: 'i1',
        crop: { bottom: 0.3 },
      })
      expect(next.entries[0].crop).toEqual({ bottom: 0.3 })
    })

    it('crop survives unrelated edits and follows the entry through a split (#190)', () => {
      const cropped = timelineReducer(stateOf(['e1'], ['e2']), {
        type: 'entry-crop-set',
        id: 'e1',
        crop: { left: 0.25 },
      })
      const moved = timelineReducer(cropped, { type: 'entry-moved', id: 'e2', direction: 'up' })
      expect(moved.entries.find((entry) => entry.id === 'e1')?.crop).toEqual({ left: 0.25 })
      const split = timelineReducer(cropped, {
        type: 'entry-split',
        id: 'e1',
        atSourceTime: 5,
        newEntryId: 'e1b',
      })
      // Both halves show the same footage — both keep the crop.
      expect(split.entries[0].crop).toEqual({ left: 0.25 })
      expect(split.entries[1].crop).toEqual({ left: 0.25 })
    })
  })

  describe('video-overlay-crop-set', () => {
    const overlay = (): VideoOverlay => ({
      id: 'v1',
      clipId: 'clip-cam',
      name: 'cam.webm',
      duration: 8,
      url: 'blob:cam',
      offset: 0,
      inPoint: 0,
      outPoint: 8,
      x: 0.6,
      y: 0.6,
      width: 0.3,
      height: 0.3,
    })
    const withOverlay = () =>
      timelineReducer(stateOf(['e1']), { type: 'video-overlay-added', overlay: overlay() })

    it('stores the normalized crop on the overlay and resets to no key', () => {
      const cropped = timelineReducer(withOverlay(), {
        type: 'video-overlay-crop-set',
        id: 'v1',
        crop: { top: 0.15, bottom: 0 },
      })
      expect(videoOverlaysOf(cropped)[0].crop).toEqual({ top: 0.15 })
      const reset = timelineReducer(cropped, {
        type: 'video-overlay-crop-set',
        id: 'v1',
        crop: {},
      })
      expect('crop' in videoOverlaysOf(reset)[0]).toBe(false)
    })

    it('rejects unknown ids and invalid edges, and no-ops on the same crop', () => {
      const state = withOverlay()
      expect(
        timelineReducer(state, { type: 'video-overlay-crop-set', id: 'nope', crop: { left: 0.5 } }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'video-overlay-crop-set',
          id: 'v1',
          crop: { right: 'deep' as never },
        }),
      ).toBe(state)
      const cropped = timelineReducer(state, {
        type: 'video-overlay-crop-set',
        id: 'v1',
        crop: { right: 0.3 },
      })
      expect(
        timelineReducer(cropped, {
          type: 'video-overlay-crop-set',
          id: 'v1',
          crop: { right: 0.3 },
        }),
      ).toBe(cropped)
    })

    it('crop survives placement edits — it is not part of the placement', () => {
      const cropped = timelineReducer(withOverlay(), {
        type: 'video-overlay-crop-set',
        id: 'v1',
        crop: { left: 0.2 },
      })
      const moved = timelineReducer(cropped, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { offset: 2, inPoint: 0, outPoint: 8, x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
      })
      expect(videoOverlaysOf(moved)[0].crop).toEqual({ left: 0.2 })
      expect(videoOverlaysOf(moved)[0].offset).toBe(2)
    })
  })
})

describe('default subtitle style (#250)', () => {
  const subtitleText = (id: string, overrides: Partial<TextOverlay> = {}): TextOverlay => ({
    id,
    content: `Cue ${id}`,
    offset: 0,
    duration: 2,
    x: DEFAULT_SUBTITLE_STYLE.x,
    y: DEFAULT_SUBTITLE_STYLE.y,
    font: DEFAULT_SUBTITLE_STYLE.font,
    size: DEFAULT_SUBTITLE_STYLE.size,
    color: DEFAULT_SUBTITLE_STYLE.color,
    bold: DEFAULT_SUBTITLE_STYLE.bold,
    italic: DEFAULT_SUBTITLE_STYLE.italic,
    subtitle: true,
    ...overrides,
  })
  const handMade = (id: string): TextOverlay => ({ ...DEFAULT_TEXT, id })
  const newStyle = { ...DEFAULT_SUBTITLE_STYLE, font: 'serif' as const, color: '#ffff00' }

  const withTexts = (...texts: TextOverlay[]): TimelineState =>
    texts.reduce(
      (state, text) => timelineReducer(state, { type: 'text-added', text }),
      emptyTimeline,
    )

  describe('subtitle-style-set', () => {
    it('restyles every subtitle overlay at once and stores the customized default', () => {
      const state = timelineReducer(withTexts(subtitleText('s1'), subtitleText('s2')), {
        type: 'subtitle-style-set',
        style: newStyle,
      })
      expect(state.subtitleStyle).toEqual(newStyle)
      for (const text of textsOf(state)) {
        expect(text.font).toBe('serif')
        expect(text.color).toBe('#ffff00')
        // Non-style fields are untouched.
        expect(text.duration).toBe(2)
      }
    })

    it('leaves hand-made text overlays alone', () => {
      const before = withTexts(handMade('h1'), subtitleText('s1'))
      const state = timelineReducer(before, { type: 'subtitle-style-set', style: newStyle })
      expect(textsOf(state)[0]).toEqual(textsOf(before)[0])
      expect(textsOf(state)[1].color).toBe('#ffff00')
    })

    it('leaves individually overridden fields alone while the rest follow', () => {
      const state = timelineReducer(
        withTexts(subtitleText('s1', { color: '#ff0000', styleOverrides: ['color'] })),
        { type: 'subtitle-style-set', style: newStyle },
      )
      expect(textsOf(state)[0].color).toBe('#ff0000')
      expect(textsOf(state)[0].font).toBe('serif')
    })

    it('committing the built-in default resets: restyles back and deletes the key', () => {
      const customized = timelineReducer(withTexts(subtitleText('s1')), {
        type: 'subtitle-style-set',
        style: newStyle,
      })
      const reset = timelineReducer(customized, {
        type: 'subtitle-style-set',
        style: DEFAULT_SUBTITLE_STYLE,
      })
      expect('subtitleStyle' in reset).toBe(false)
      expect(textsOf(reset)[0].font).toBe(DEFAULT_SUBTITLE_STYLE.font)
      expect(textsOf(reset)[0].color).toBe(DEFAULT_SUBTITLE_STYLE.color)
    })

    it('no-ops on equality and rejects invalid styles, keeping the state reference', () => {
      const state = timelineReducer(withTexts(subtitleText('s1')), {
        type: 'subtitle-style-set',
        style: newStyle,
      })
      expect(timelineReducer(state, { type: 'subtitle-style-set', style: newStyle })).toBe(state)
      expect(
        timelineReducer(emptyTimeline, {
          type: 'subtitle-style-set',
          style: DEFAULT_SUBTITLE_STYLE,
        }),
      ).toBe(emptyTimeline)
      expect(
        timelineReducer(state, {
          type: 'subtitle-style-set',
          style: { ...newStyle, color: 'yellow' },
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'subtitle-style-set',
          style: { ...newStyle, size: Number.NaN },
        }),
      ).toBe(state)
    })

    it('clamps out-of-range values, the dial idiom', () => {
      const state = timelineReducer(withTexts(subtitleText('s1')), {
        type: 'subtitle-style-set',
        style: { ...newStyle, y: 2 },
      })
      expect(state.subtitleStyle?.y).toBe(1)
      expect(textsOf(state)[0].y).toBe(1)
    })
  })

  describe('the stored default survives unrelated edits', () => {
    it('carries through entry, effect, and text edits', () => {
      let state = timelineReducer(withTexts(subtitleText('s1')), {
        type: 'subtitle-style-set',
        style: newStyle,
      })
      state = timelineReducer(state, {
        type: 'entry-added',
        entry: {
          id: 'e1',
          clipId: 'c1',
          name: 'clip.webm',
          duration: 5,
          url: 'blob:c1',
          inPoint: 0,
          outPoint: 5,
        },
      })
      state = timelineReducer(state, { type: 'text-added', text: handMade('h1') })
      state = timelineReducer(state, { type: 'text-removed', id: 'h1' })
      expect(state.subtitleStyle).toEqual(newStyle)
      // And new imports would read it from the state (App passes it to the
      // import spec), while timeline-replaced swaps in a whole new state:
      const replaced = timelineReducer(state, {
        type: 'timeline-replaced',
        timeline: emptyTimeline,
      })
      expect('subtitleStyle' in replaced).toBe(false)
    })
  })

  describe('text-updated records style overrides on subtitles (#250)', () => {
    it('an individual style edit claims exactly the changed fields', () => {
      const base = withTexts(subtitleText('s1'))
      const edited = timelineReducer(base, {
        type: 'text-updated',
        id: 's1',
        text: { ...textsOf(base)[0], color: '#ff0000' },
      })
      expect(textsOf(edited)[0].styleOverrides).toEqual(['color'])
      // A second edit unions with what is already claimed.
      const moved = timelineReducer(edited, {
        type: 'text-updated',
        id: 's1',
        text: { ...textsOf(edited)[0], y: 0.1 },
      })
      expect(textsOf(moved)[0].styleOverrides).toEqual(['y', 'color'])
    })

    it('a non-style edit claims nothing', () => {
      const base = withTexts(subtitleText('s1'))
      const edited = timelineReducer(base, {
        type: 'text-updated',
        id: 's1',
        text: { ...textsOf(base)[0], content: 'Edited cue', offset: 3 },
      })
      expect(textsOf(edited)[0].styleOverrides).toBeUndefined()
    })

    it('hand-made overlays never grow an override record', () => {
      const base = withTexts(handMade('h1'))
      const edited = timelineReducer(base, {
        type: 'text-updated',
        id: 'h1',
        text: { ...textsOf(base)[0], color: '#ff0000' },
      })
      expect(textsOf(edited)[0].styleOverrides).toBeUndefined()
    })

    it('the customer scenario end to end: move one cue, restyle the rest', () => {
      // Two imported cues; the user moves one to the top of the frame
      // (text in the video), then changes the default color: the moved
      // cue keeps its position but takes the new color; the other follows
      // entirely.
      let state = withTexts(subtitleText('s1'), subtitleText('s2'))
      state = timelineReducer(state, {
        type: 'text-updated',
        id: 's1',
        text: { ...textsOf(state)[0], y: 0.1 },
      })
      state = timelineReducer(state, { type: 'subtitle-style-set', style: newStyle })
      const [moved, following] = textsOf(state)
      expect(moved.y).toBe(0.1)
      expect(moved.color).toBe('#ffff00')
      expect(following.y).toBe(DEFAULT_SUBTITLE_STYLE.y)
      expect(following.color).toBe('#ffff00')
    })
  })
})

describe('background fill (#259)', () => {
  const withVideoEntry = () => stateOf(['e1'])

  describe('entry-background-fill-set', () => {
    it('stores a blur fill and a color fill in their normalized shapes', () => {
      const blurred = timelineReducer(withVideoEntry(), {
        type: 'entry-background-fill-set',
        id: 'e1',
        fill: { kind: 'blur' },
      })
      expect(blurred.entries[0].backgroundFill).toEqual({ kind: 'blur' })
      const colored = timelineReducer(blurred, {
        type: 'entry-background-fill-set',
        id: 'e1',
        fill: { kind: 'color', color: '#2244aa' },
      })
      expect(colored.entries[0].backgroundFill).toEqual({ kind: 'color', color: '#2244aa' })
    })

    it('none removes the key entirely — the reset stores nothing', () => {
      const blurred = timelineReducer(withVideoEntry(), {
        type: 'entry-background-fill-set',
        id: 'e1',
        fill: { kind: 'blur' },
      })
      const reset = timelineReducer(blurred, {
        type: 'entry-background-fill-set',
        id: 'e1',
        fill: { kind: 'none' },
      })
      expect('backgroundFill' in reset.entries[0]).toBe(false)
    })

    it('rejects unknown ids, unknown kinds, and malformed colors', () => {
      const state = withVideoEntry()
      expect(
        timelineReducer(state, {
          type: 'entry-background-fill-set',
          id: 'nope',
          fill: { kind: 'blur' },
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'entry-background-fill-set',
          id: 'e1',
          fill: { kind: 'gradient' } as never,
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'entry-background-fill-set',
          id: 'e1',
          fill: { kind: 'color', color: '#ABCDEF' },
        }),
      ).toBe(state)
    })

    it('re-committing the stored fill — or resetting an untouched entry — is a no-op', () => {
      const state = withVideoEntry()
      expect(
        timelineReducer(state, {
          type: 'entry-background-fill-set',
          id: 'e1',
          fill: { kind: 'none' },
        }),
      ).toBe(state)
      const blurred = timelineReducer(state, {
        type: 'entry-background-fill-set',
        id: 'e1',
        fill: { kind: 'blur' },
      })
      expect(
        timelineReducer(blurred, {
          type: 'entry-background-fill-set',
          id: 'e1',
          fill: { kind: 'blur' },
        }),
      ).toBe(blurred)
    })

    it('vetoes fill on a slate — a flat color fills its frame by construction', () => {
      const state = timelineReducer(withVideoEntry(), {
        type: 'entry-added',
        entry: slateEntry('s1'),
      })
      expect(
        timelineReducer(state, {
          type: 'entry-background-fill-set',
          id: 's1',
          fill: { kind: 'blur' },
        }),
      ).toBe(state)
    })

    it('fills image entries — a portrait photo in a landscape frame is the use case', () => {
      const state = timelineReducer(
        { entries: [] },
        {
          type: 'entry-added',
          entry: entryFromClip(clip({ id: 'clip-img', kind: 'image', duration: 0 }), 'i1'),
        },
      )
      const next = timelineReducer(state, {
        type: 'entry-background-fill-set',
        id: 'i1',
        fill: { kind: 'color', color: '#ffffff' },
      })
      expect(next.entries[0].backgroundFill).toEqual({ kind: 'color', color: '#ffffff' })
    })

    it('fill survives unrelated edits and follows the entry through a split (#190)', () => {
      const filled = timelineReducer(stateOf(['e1'], ['e2']), {
        type: 'entry-background-fill-set',
        id: 'e1',
        fill: { kind: 'blur' },
      })
      const moved = timelineReducer(filled, { type: 'entry-moved', id: 'e2', direction: 'up' })
      expect(moved.entries.find((entry) => entry.id === 'e1')?.backgroundFill).toEqual({
        kind: 'blur',
      })
      const split = timelineReducer(filled, {
        type: 'entry-split',
        id: 'e1',
        atSourceTime: 5,
        newEntryId: 'e1b',
      })
      // Both halves show the same footage — both keep the fill.
      expect(split.entries[0].backgroundFill).toEqual({ kind: 'blur' })
      expect(split.entries[1].backgroundFill).toEqual({ kind: 'blur' })
    })
  })
})

describe('video-overlay shape mask (#266)', () => {
  const overlay = (): VideoOverlay => ({
    id: 'v1',
    clipId: 'clip-cam',
    name: 'cam.webm',
    duration: 8,
    url: 'blob:cam',
    offset: 0,
    inPoint: 0,
    outPoint: 8,
    x: 0.6,
    y: 0.6,
    width: 0.3,
    height: 0.3,
  })
  const withOverlay = () =>
    timelineReducer(stateOf(['e1']), { type: 'video-overlay-added', overlay: overlay() })

  describe('video-overlay-mask-set', () => {
    it('stores both kinds in their normalized shapes', () => {
      const rounded = timelineReducer(withOverlay(), {
        type: 'video-overlay-mask-set',
        id: 'v1',
        mask: { kind: 'rounded', radius: 0.2 },
      })
      expect(videoOverlaysOf(rounded)[0].shapeMask).toEqual({ kind: 'rounded', radius: 0.2 })
      const ellipse = timelineReducer(rounded, {
        type: 'video-overlay-mask-set',
        id: 'v1',
        mask: { kind: 'ellipse' },
      })
      expect(videoOverlaysOf(ellipse)[0].shapeMask).toEqual({ kind: 'ellipse' })
    })

    it('rectangle removes the key entirely — the reset stores nothing', () => {
      const masked = timelineReducer(withOverlay(), {
        type: 'video-overlay-mask-set',
        id: 'v1',
        mask: { kind: 'ellipse' },
      })
      const reset = timelineReducer(masked, {
        type: 'video-overlay-mask-set',
        id: 'v1',
        mask: { kind: 'rectangle' },
      })
      expect('shapeMask' in videoOverlaysOf(reset)[0]).toBe(false)
    })

    it('clamps an over-deep radius and stores a zero radius as no mask', () => {
      const capped = timelineReducer(withOverlay(), {
        type: 'video-overlay-mask-set',
        id: 'v1',
        mask: { kind: 'rounded', radius: 2 },
      })
      expect(videoOverlaysOf(capped)[0].shapeMask).toEqual({ kind: 'rounded', radius: 0.5 })
      const zeroed = timelineReducer(capped, {
        type: 'video-overlay-mask-set',
        id: 'v1',
        mask: { kind: 'rounded', radius: 0 },
      })
      expect('shapeMask' in videoOverlaysOf(zeroed)[0]).toBe(false)
    })

    it('rejects unknown ids, unknown kinds, and non-finite radii', () => {
      const state = withOverlay()
      expect(
        timelineReducer(state, {
          type: 'video-overlay-mask-set',
          id: 'nope',
          mask: { kind: 'ellipse' },
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'video-overlay-mask-set',
          id: 'v1',
          mask: { kind: 'star' } as never,
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'video-overlay-mask-set',
          id: 'v1',
          mask: { kind: 'rounded', radius: Number.NaN },
        }),
      ).toBe(state)
    })

    it('re-committing the stored mask — or resetting an unmasked overlay — is a no-op', () => {
      const state = withOverlay()
      expect(
        timelineReducer(state, {
          type: 'video-overlay-mask-set',
          id: 'v1',
          mask: { kind: 'rectangle' },
        }),
      ).toBe(state)
      const masked = timelineReducer(state, {
        type: 'video-overlay-mask-set',
        id: 'v1',
        mask: { kind: 'ellipse' },
      })
      expect(
        timelineReducer(masked, {
          type: 'video-overlay-mask-set',
          id: 'v1',
          mask: { kind: 'ellipse' },
        }),
      ).toBe(masked)
    })

    it('the mask survives placement edits — it is not part of the placement', () => {
      const masked = timelineReducer(withOverlay(), {
        type: 'video-overlay-mask-set',
        id: 'v1',
        mask: { kind: 'rounded', radius: 0.3 },
      })
      const moved = timelineReducer(masked, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { offset: 2, inPoint: 0, outPoint: 8, x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
      })
      expect(videoOverlaysOf(moved)[0].shapeMask).toEqual({ kind: 'rounded', radius: 0.3 })
      expect(videoOverlaysOf(moved)[0].offset).toBe(2)
    })
  })

  describe('video-overlay-border-set (#697)', () => {
    const red = { color: '#FF0000', thickness: 0.01 }

    it('stores the border normalized — colour lower-case — and 0 thickness as no key', () => {
      const bordered = timelineReducer(withOverlay(), { type: 'video-overlay-border-set', id: 'v1', border: red })
      expect(videoOverlaysOf(bordered)[0].border).toEqual({ color: '#ff0000', thickness: 0.01 })
      const cleared = timelineReducer(bordered, {
        type: 'video-overlay-border-set',
        id: 'v1',
        border: { color: '#ff0000', thickness: 0 },
      })
      expect('border' in videoOverlaysOf(cleared)[0]).toBe(false)
    })

    it('clamps the thickness to the maximum', () => {
      const thick = timelineReducer(withOverlay(), {
        type: 'video-overlay-border-set',
        id: 'v1',
        border: { color: '#000000', thickness: 5 },
      })
      expect(videoOverlaysOf(thick)[0].border?.thickness).toBe(MAX_OVERLAY_BORDER)
    })

    it('a re-commit, a clear of a border-free overlay, or a bad input keeps the state reference', () => {
      const bordered = timelineReducer(withOverlay(), { type: 'video-overlay-border-set', id: 'v1', border: red })
      expect(timelineReducer(bordered, { type: 'video-overlay-border-set', id: 'v1', border: red })).toBe(bordered)
      const plain = withOverlay()
      expect(
        timelineReducer(plain, { type: 'video-overlay-border-set', id: 'v1', border: { color: '#000000', thickness: 0 } }),
      ).toBe(plain)
      for (const border of [
        { color: 'red', thickness: 0.01 },
        { color: '#ff0000', thickness: Number.NaN },
      ]) {
        expect(timelineReducer(plain, { type: 'video-overlay-border-set', id: 'v1', border })).toBe(plain)
      }
      expect(timelineReducer(plain, { type: 'video-overlay-border-set', id: 'nope', border: red })).toBe(plain)
    })

    it('the border survives placement edits and travels with a duplicate', () => {
      const bordered = timelineReducer(withOverlay(), { type: 'video-overlay-border-set', id: 'v1', border: red })
      const moved = timelineReducer(bordered, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { offset: 2, inPoint: 0, outPoint: 8, x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
      })
      expect(videoOverlaysOf(moved)[0].border).toEqual({ color: '#ff0000', thickness: 0.01 })
      const duplicated = timelineReducer(moved, {
        type: 'element-duplicated',
        kind: 'video-overlay',
        id: 'v1',
        newId: 'v2',
      })
      expect(videoOverlaysOf(duplicated).map((item) => item.border)).toEqual([
        { color: '#ff0000', thickness: 0.01 },
        { color: '#ff0000', thickness: 0.01 },
      ])
    })
  })

  describe('video-overlay-shadow-set (#698)', () => {
    const soft = { color: '#FF0000', opacity: 0.5, blur: 0.01, offsetX: 0.005, offsetY: -0.005 }
    const stored = { ...soft, color: '#ff0000' }

    it('stores the shadow normalized — colour lower-case — and null as no key', () => {
      const shadowed = timelineReducer(withOverlay(), { type: 'video-overlay-shadow-set', id: 'v1', shadow: soft })
      expect(videoOverlaysOf(shadowed)[0].shadow).toEqual(stored)
      const off = timelineReducer(shadowed, { type: 'video-overlay-shadow-set', id: 'v1', shadow: null })
      expect('shadow' in videoOverlaysOf(off)[0]).toBe(false)
    })

    it('clamps opacity, blur and each offset — both ways — to their ranges', () => {
      const wild = timelineReducer(withOverlay(), {
        type: 'video-overlay-shadow-set',
        id: 'v1',
        shadow: { color: '#000000', opacity: 3, blur: 5, offsetX: -5, offsetY: 5 },
      })
      expect(videoOverlaysOf(wild)[0].shadow).toEqual({
        color: '#000000',
        opacity: 1,
        blur: MAX_OVERLAY_SHADOW_BLUR,
        offsetX: -MAX_OVERLAY_SHADOW_OFFSET,
        offsetY: MAX_OVERLAY_SHADOW_OFFSET,
      })
      const under = timelineReducer(withOverlay(), {
        type: 'video-overlay-shadow-set',
        id: 'v1',
        shadow: { color: '#000000', opacity: -1, blur: -1, offsetX: 0, offsetY: 0 },
      })
      // Opacity 0 and blur 0 are still a shadow the row keeps showing: only
      // turning it off removes the key.
      expect(videoOverlaysOf(under)[0].shadow).toEqual({
        color: '#000000',
        opacity: 0,
        blur: 0,
        offsetX: 0,
        offsetY: 0,
      })
    })

    it('a re-commit, turning off a shadow-free overlay, or a bad input keeps the state reference', () => {
      const shadowed = timelineReducer(withOverlay(), { type: 'video-overlay-shadow-set', id: 'v1', shadow: soft })
      expect(timelineReducer(shadowed, { type: 'video-overlay-shadow-set', id: 'v1', shadow: stored })).toBe(shadowed)
      const plain = withOverlay()
      expect(timelineReducer(plain, { type: 'video-overlay-shadow-set', id: 'v1', shadow: null })).toBe(plain)
      for (const shadow of [
        { ...stored, color: 'black' },
        { ...stored, opacity: Number.NaN },
        { ...stored, blur: Number.POSITIVE_INFINITY },
        { ...stored, offsetX: Number.NaN },
        { ...stored, offsetY: Number.NaN },
      ]) {
        expect(timelineReducer(plain, { type: 'video-overlay-shadow-set', id: 'v1', shadow })).toBe(plain)
      }
      expect(timelineReducer(plain, { type: 'video-overlay-shadow-set', id: 'nope', shadow: soft })).toBe(plain)
    })

    it('the shadow survives placement edits and travels with a duplicate', () => {
      const shadowed = timelineReducer(withOverlay(), { type: 'video-overlay-shadow-set', id: 'v1', shadow: soft })
      const moved = timelineReducer(shadowed, {
        type: 'video-overlay-updated',
        id: 'v1',
        placement: { offset: 2, inPoint: 0, outPoint: 8, x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
      })
      expect(videoOverlaysOf(moved)[0].shadow).toEqual(stored)
      const duplicated = timelineReducer(moved, {
        type: 'element-duplicated',
        kind: 'video-overlay',
        id: 'v1',
        newId: 'v2',
      })
      expect(videoOverlaysOf(duplicated).map((item) => item.shadow)).toEqual([stored, stored])
    })
  })
})

describe('clips-added (#292)', () => {
  it('appends the entries to the sequence and the tracks to the audio lane, in order', () => {
    const start = stateOf(['x'])
    const batch = timelineReducer(start, {
      type: 'clips-added',
      entries: [
        entryFromClip(clip({ id: 'v1', name: 'v1.mp4' }), 'e1'),
        entryFromClip(clip({ id: 'i1', name: 'i1.png', kind: 'image', duration: 0 }), 'e2'),
      ],
      audioTracks: [
        audioTrackFromClip(clip({ id: 'a1', name: 'a1.mp3', kind: 'audio' }), 't1'),
        audioTrackFromClip(clip({ id: 'a2', name: 'a2.mp3', kind: 'audio' }), 't2'),
      ],
    })
    expect(order(batch)).toEqual(['x', 'e1', 'e2'])
    expect(audioTracksOf(batch).map((track) => track.id)).toEqual(['t1', 't2'])
    // Each item is exactly what a single add would have produced.
    expect(batch.entries[2].duration).toBe(DEFAULT_STILL_DURATION)
    expect(start.entries).toHaveLength(1)
  })

  it('an empty batch is a same-reference no-op, so it never becomes an undo step', () => {
    const start = stateOf(['x'])
    expect(timelineReducer(start, { type: 'clips-added', entries: [], audioTracks: [] })).toBe(start)
    expect(timelineReducer(start, { type: 'clips-added', entries: [], audioTracks: [], videoOverlays: [] })).toBe(start)
  })

  it('puts the entries before index `at`, clamped, and drops the transition between the two they land between (#1144)', () => {
    let start = stateOf(['x'], ['y'], ['z'])
    start = timelineReducer(start, { type: 'transition-set', beforeId: 'x', afterId: 'y', transition: { type: 'crossfade', duration: 1 } })
    start = timelineReducer(start, { type: 'transition-set', beforeId: 'y', afterId: 'z', transition: { type: 'crossfade', duration: 1 } })
    const added = (at: number) =>
      timelineReducer(start, {
        type: 'clips-added',
        entries: [entryFromClip(clip({ id: 'v1' }), 'e1'), entryFromClip(clip({ id: 'v2' }), 'e2')],
        audioTracks: [],
        at,
      })
    expect(order(added(2))).toEqual(['x', 'y', 'e1', 'e2', 'z'])
    // x–y still meet; y–z no longer do.
    expect(transitionsOf(added(2)).map(({ beforeId, afterId }) => `${beforeId}-${afterId}`)).toEqual(['x-y'])
    expect(order(added(0))).toEqual(['e1', 'e2', 'x', 'y', 'z'])
    expect(order(added(-3))).toEqual(['e1', 'e2', 'x', 'y', 'z'])
    expect(order(added(99))).toEqual(['x', 'y', 'z', 'e1', 'e2'])
    expect(order(added(1.5))).toEqual(['x', 'y', 'z', 'e1', 'e2'])
  })

  it('adds overlays in the same action, each judged as video-overlay-added judges one (#1144)', () => {
    const start = stateOf(['x'])
    const first = videoOverlayFromClip(clip({ id: 'v1' }), 'o1', 3)
    const second = videoOverlayFromClip(clip({ id: 'v2' }), 'o2', 13)
    const added = timelineReducer(start, { type: 'clips-added', entries: [], audioTracks: [], videoOverlays: [first, second] })
    expect(videoOverlaysOf(added).map(({ id, offset }) => [id, offset])).toEqual([
      ['o1', 3],
      ['o2', 13],
    ])
    expect(order(added)).toEqual(['x'])
    // One that `video-overlay-added` refuses (an id already taken) is left out.
    const again = timelineReducer(added, { type: 'clips-added', entries: [], audioTracks: [], videoOverlays: [first] })
    expect(again).toBe(added)
    // One action: one Undo step takes back the whole drop.
    const history = timelineHistoryReducer(
      { ...emptyTimelineHistory, present: start },
      { type: 'clips-added', entries: [], audioTracks: [], videoOverlays: [first, second] },
    )
    expect(history.past).toHaveLength(1)
    expect(timelineHistoryReducer(history, { type: 'edit-undone' }).present).toBe(start)
  })
})

// The project's canvas preset (#273): project-level state like the default
// subtitle style (#250), so the reducer must carry it across every other
// edit, and Auto must be the absent key rather than a stored 'auto'.
describe('canvas preset (#273)', () => {
  const clip: LibraryClip = {
    id: 'c1',
    name: 'holiday.mp4',
    duration: 10,
    url: 'blob:c1',
    kind: 'video',
  }
  const base: TimelineState = {
    entries: [entryFromClip(clip, 'e1')],
    videoOverlays: [
      {
        id: 'v1',
        clipId: 'c1',
        name: 'holiday.mp4',
        duration: 10,
        url: 'blob:c1',
        offset: 0,
        inPoint: 0,
        outPoint: 10,
        x: 0.6,
        y: 0.62,
        width: 0.3,
        height: 0.35,
      },
    ],
    texts: [
      {
        id: 't1',
        content: 'hello',
        offset: 0,
        duration: 2,
        x: 0.25,
        y: 0.8,
        font: 'sans',
        size: 0.06,
        color: '#ffffff',
        bold: false,
        italic: false,
      },
    ],
  }

  it('stores a chosen preset', () => {
    const next = timelineReducer(base, { type: 'canvas-preset-set', preset: '9:16' })
    expect(next.canvasPreset).toBe('9:16')
    expect(next).not.toBe(base)
  })

  it('stores no key for Auto, so a reset removes it entirely', () => {
    const set = timelineReducer(base, { type: 'canvas-preset-set', preset: '1:1' })
    const auto = timelineReducer(set, { type: 'canvas-preset-set', preset: undefined })
    // Absent, not `undefined`: the serializer's byte-identity depends on the
    // key genuinely not being there.
    expect(auto).not.toHaveProperty('canvasPreset')
    expect(Object.keys(auto)).toEqual(Object.keys(base))
  })

  it('re-committing the current preset is a same-reference no-op', () => {
    // Not an edit: it must not enter undo history or stop preview playback.
    const set = timelineReducer(base, { type: 'canvas-preset-set', preset: '4:5' })
    expect(timelineReducer(set, { type: 'canvas-preset-set', preset: '4:5' })).toBe(set)
    // Auto over an already-Auto project, likewise.
    expect(timelineReducer(base, { type: 'canvas-preset-set', preset: undefined })).toBe(base)
  })

  it('refuses an unknown preset without changing the state', () => {
    const bogus = timelineReducer(base, {
      type: 'canvas-preset-set',
      preset: 'auto' as never,
    })
    expect(bogus).toBe(base)
    const set = timelineReducer(base, { type: 'canvas-preset-set', preset: '16:9' })
    expect(timelineReducer(set, { type: 'canvas-preset-set', preset: '3:2' as never })).toBe(set)
  })

  it('leaves every collection untouched, fractions included', () => {
    // The preset reshapes the frame, and frame-fraction state is stored as
    // fractions *of that frame* — so a reshape must migrate nothing. If this
    // ever needed to rewrite an overlay rectangle, the fractions would no
    // longer be frame-relative and both renderers would have to agree on a
    // migration instead of a rule.
    const next = timelineReducer(base, { type: 'canvas-preset-set', preset: '9:16' })
    expect(next.entries).toEqual(base.entries)
    expect(videoOverlaysOf(next)).toEqual(videoOverlaysOf(base))
    expect(textsOf(next)).toEqual(textsOf(base))
  })

  it('survives every other kind of edit', () => {
    const set = timelineReducer(base, { type: 'canvas-preset-set', preset: '9:16' })
    const edits: TimelineAction[] = [
      { type: 'entry-added', entry: entryFromClip(clip, 'e2') },
      { type: 'entry-trimmed', id: 'e1', inPoint: 1, outPoint: 5 },
      { type: 'entry-removed', id: 'e1' },
      { type: 'video-overlay-removed', id: 'v1' },
      { type: 'text-removed', id: 't1' },
    ]
    let state = set
    for (const edit of edits) {
      state = timelineReducer(state, edit)
      expect(state.canvasPreset, `lost the preset across ${edit.type}`).toBe('9:16')
    }
  })

  it('keeps the preset alongside a customized default subtitle style', () => {
    // Both are project-level, and each action rebuilds the state — so each
    // has to carry the other rather than drop it.
    const styled = timelineReducer(
      timelineReducer(base, { type: 'canvas-preset-set', preset: '1:1' }),
      { type: 'subtitle-style-set', style: { ...DEFAULT_SUBTITLE_STYLE, size: 0.09 } },
    )
    expect(styled.canvasPreset).toBe('1:1')
    expect(styled.subtitleStyle?.size).toBeCloseTo(0.09)
    // And the other order.
    const presetLast = timelineReducer(styled, { type: 'canvas-preset-set', preset: '4:5' })
    expect(presetLast.canvasPreset).toBe('4:5')
    expect(presetLast.subtitleStyle?.size).toBeCloseTo(0.09)
  })

  it('takes the opened project’s preset, never the previous one', () => {
    // `timeline-replaced` swaps in a whole state; carrying the old preset
    // onto it would silently reshape an opened project's frame.
    const set = timelineReducer(base, { type: 'canvas-preset-set', preset: '9:16' })
    const opened = timelineReducer(set, { type: 'timeline-replaced', timeline: base })
    expect(opened).not.toHaveProperty('canvasPreset')
    const openedWithPreset = timelineReducer(set, {
      type: 'timeline-replaced',
      timeline: { ...base, canvasPreset: '1:1' },
    })
    expect(openedWithPreset.canvasPreset).toBe('1:1')
  })
})

describe('element-duplicated (#314)', () => {
  const duplicate = (
    state: TimelineState,
    kind: 'entry' | 'audio-track' | 'video-overlay' | 'text',
    id: string,
    newId = 'dup',
  ) => timelineReducer(state, { type: 'element-duplicated', kind, id, newId })

  it('inserts an exact copy of a sequence entry immediately after the original', () => {
    const base = stateOf(['a', 10, 1, 8], ['b'])
    const decorated: TimelineState = {
      ...base,
      entries: [
        {
          ...base.entries[0],
          volume: 0.5,
          muted: true,
          fadeIn: 0.3,
          fadeOut: 0.4,
          colorAdjustments: { brightness: 1.2 },
          orientation: { rotation: 90 as const, flipH: true },
          crop: { left: 0.1, right: 0, top: 0, bottom: 0.2 },
          backgroundFill: { kind: 'color' as const, color: '#123456' },
        },
        base.entries[1],
      ],
    }
    const next = duplicate(decorated, 'entry', 'a')

    expect(order(next)).toEqual(['a', 'dup', 'b'])
    // Field-by-field: everything the original carried, ids aside.
    const { id: _originalId, ...originalFields } = next.entries[0]
    const { id: copyId, ...copyFields } = next.entries[1]
    expect(copyId).toBe('dup')
    expect(copyFields).toEqual(originalFields)
    // The original is untouched by the duplication.
    expect(next.entries[0]).toEqual(decorated.entries[0])
  })

  it('clones remaps and zooms under the new entry id, editable independently', () => {
    const state: TimelineState = {
      ...stateOf(['a']),
      zooms: [{ id: 'z1', entryId: 'a', ...DEFAULT_ZOOM }],
      remaps: [{ id: 'r1', entryId: 'a', kind: 'speed', start: 1, end: 3, factor: 0.5 }],
    }
    const next = duplicate(state, 'entry', 'a')

    const copyZooms = zoomsForEntry(next, 'dup')
    expect(copyZooms).toHaveLength(1)
    expect(copyZooms[0]).toEqual({ ...DEFAULT_ZOOM, id: 'dup:z1', entryId: 'dup' })
    const copyRemaps = remapsOf(next).filter((remap) => remap.entryId === 'dup')
    expect(copyRemaps).toEqual([
      { id: 'dup:r1', entryId: 'dup', kind: 'speed', start: 1, end: 3, factor: 0.5 },
    ])

    // Editing the copy's speed leaves the original's remap untouched.
    const edited = timelineReducer(next, {
      type: 'remap-updated',
      id: 'dup:r1',
      remap: { kind: 'speed', start: 1, end: 3, factor: 2 },
    })
    expect(remapsOf(edited).find((remap) => remap.id === 'r1')).toEqual(
      state.remaps![0],
    )
    expect(remapsOf(edited).find((remap) => remap.id === 'dup:r1')).toMatchObject({ factor: 2 })
  })

  it('copies no transition: the in-boundary keeps its own, the out-boundary drops', () => {
    let state = stateOf(['c'], ['a'], ['b'])
    state = timelineReducer(state, {
      type: 'transition-set',
      beforeId: 'c',
      afterId: 'a',
      transition: { type: 'crossfade', duration: 1 },
    })
    state = timelineReducer(state, {
      type: 'transition-set',
      beforeId: 'a',
      afterId: 'b',
      transition: { type: 'crossfade', duration: 0.5 },
    })
    const next = duplicate(state, 'entry', 'a')

    expect(order(next)).toEqual(['c', 'a', 'dup', 'b'])
    // The boundary INTO the original is still the adjacent pair (c, a), so
    // its transition survives; (a, b) is separated by the copy and drops —
    // the insert-path normalization rule — and the copy has none at all.
    expect(transitionsOf(next)).toEqual([
      { beforeId: 'c', afterId: 'a', type: 'crossfade', duration: 1 },
    ])
  })

  it('an audio track copy lands on the lane where the original ends, settings intact', () => {
    const track = {
      ...audioTrackFromClip(clip({ id: 'clip-x', kind: 'audio', name: 'x.mp3' }), 't1'),
      offset: 2,
      inPoint: 1,
      outPoint: 4,
      volume: 0.6,
      fadeIn: 0.2,
      fadeOut: 0.3,
      duck: true,
      duckLevel: 0.4,
    }
    const state: TimelineState = { ...stateOf(['a']), audioTracks: [track] }
    const next = duplicate(state, 'audio-track', 't1')

    const tracks = audioTracksOf(next)
    expect(tracks.map(({ id }) => id)).toEqual(['t1', 'dup'])
    const { id: _id, offset, ...copyFields } = tracks[1]
    const { id: _originalId, offset: originalOffset, ...originalFields } = tracks[0]
    // Starts where the original's trimmed audio ends: offset + (out − in).
    expect(offset).toBe(5)
    expect(originalOffset).toBe(2)
    expect(copyFields).toEqual(originalFields)
  })

  it('a video overlay copy lands where the original ends, mask and looks intact', () => {
    const overlay: VideoOverlay = {
      ...videoOverlayFromClip(clip({ id: 'clip-v', name: 'v.webm' }), 'v1'),
      offset: 1,
      inPoint: 0.5,
      outPoint: 3.5,
      x: 0.1,
      y: 0.2,
      width: 0.3,
      height: 0.25,
      volume: 0.7,
      muted: false,
      colorAdjustments: { saturation: 1.4 },
      orientation: { rotation: 180 as const },
      crop: { left: 0, right: 0.2, top: 0.1, bottom: 0 },
      shapeMask: { kind: 'rounded', radius: 0.25 },
    }
    const state: TimelineState = { ...stateOf(['a']), videoOverlays: [overlay] }
    const next = duplicate(state, 'video-overlay', 'v1')

    const overlays = videoOverlaysOf(next)
    expect(overlays.map(({ id }) => id)).toEqual(['v1', 'dup'])
    const { id: _id, offset, ...copyFields } = overlays[1]
    const { id: _originalId, offset: _originalOffset, ...originalFields } = overlays[0]
    expect(offset).toBe(4)
    expect(copyFields).toEqual(originalFields)
    expect(overlays[1].shapeMask).toEqual({ kind: 'rounded', radius: 0.25 })
  })

  it('a text overlay copy starts where the original ends, content and style intact', () => {
    const text: TextOverlay = {
      ...DEFAULT_TEXT,
      id: 'x1',
      content: 'Lower third',
      offset: 2,
      duration: 3,
      x: 0.2,
      y: 0.8,
      size: 0.08,
      color: '#ffcc00',
      bold: true,
      fadeIn: 0.2,
      fadeOut: 0.2,
      subtitle: true,
      styleOverrides: ['color'],
    }
    const state: TimelineState = { ...stateOf(['a', 20]), texts: [text] }
    const next = duplicate(state, 'text', 'x1')

    const texts = textsOf(next)
    expect(texts.map(({ id }) => id)).toEqual(['x1', 'dup'])
    const { id: _id, offset, ...copyFields } = texts[1]
    const { id: _originalId, offset: _originalOffset, ...originalFields } = texts[0]
    expect(offset).toBe(5)
    expect(copyFields).toEqual(originalFields)
  })

  it('refuses a taken id and an unknown original as same-reference no-ops', () => {
    const state = stateOf(['a'], ['b'])
    // Never an edit: a no-op duplicate must not land in undo history.
    expect(duplicate(state, 'entry', 'a', 'b')).toBe(state)
    expect(duplicate(state, 'entry', 'missing')).toBe(state)
    expect(duplicate(state, 'audio-track', 'missing')).toBe(state)
    expect(duplicate(state, 'video-overlay', 'missing')).toBe(state)
    expect(duplicate(state, 'text', 'missing')).toBe(state)
  })
})

describe('image overlay layers (#294)', () => {
  const still = (id: string, overrides: Partial<VideoOverlay> = {}): VideoOverlay => ({
    id,
    kind: 'image',
    clipId: 'clip-logo',
    name: 'logo.png',
    duration: 5,
    url: 'blob:logo',
    offset: 1,
    inPoint: 0,
    outPoint: 5,
    x: 0.62,
    y: 0.62,
    width: 0.35,
    height: 0.35,
    ...overrides,
  })

  const withStill = (overrides: Partial<VideoOverlay> = {}): TimelineState =>
    timelineReducer(stateOf(['a', 20]), {
      type: 'video-overlay-added',
      overlay: still('i1', overrides),
    })

  const stillOf = (state: TimelineState): VideoOverlay => videoOverlaysOf(state)[0]

  describe('video-overlay-added', () => {
    it('adds a still overlay into the same lane, keeping its kind', () => {
      const state = withStill()
      expect(stillOf(state)).toMatchObject({ id: 'i1', kind: 'image', duration: 5, inPoint: 0, outPoint: 5 })
      // One lane, one stacking order: a still added after a video layer
      // draws on top of it, exactly as a second video layer would.
      const mixed = timelineReducer(state, {
        type: 'video-overlay-added',
        overlay: {
          id: 'v1', clipId: 'clip-cam', name: 'cam.webm', duration: 8, url: 'blob:cam',
          offset: 0, inPoint: 0, outPoint: 8, x: 0.1, y: 0.1, width: 0.3, height: 0.3,
        },
      })
      expect(videoOverlaysOf(mixed).map((overlay) => overlay.kind)).toEqual(['image', undefined])
    })

    it('refuses a still carrying audio, or one with no window, keeping the reference', () => {
      const base = stateOf(['a', 20])
      // A still is soundless (#220): an audio field means the caller built
      // the wrong shape, and half-applying it would hide the mistake.
      for (const field of ['volume', 'muted', 'fadeIn', 'fadeOut'] as const) {
        expect(
          timelineReducer(base, {
            type: 'video-overlay-added',
            overlay: still('i1', { [field]: field === 'muted' ? true : 0.5 }),
          }),
        ).toBe(base)
      }
      for (const duration of [0, -3, Number.NaN]) {
        expect(
          timelineReducer(base, { type: 'video-overlay-added', overlay: still('i1', { duration }) }),
        ).toBe(base)
      }
      // A duplicate id is refused for a still exactly as for a video layer.
      expect(timelineReducer(withStill(), { type: 'video-overlay-added', overlay: still('i1') })).toEqual(
        withStill(),
      )
    })

    it('normalizes a loose window and rectangle to the whole still on the frame', () => {
      const state = withStill({ offset: -4, inPoint: 2, outPoint: 99, x: 0.9, width: 0.4 })
      expect(stillOf(state)).toMatchObject({ offset: 0, inPoint: 0, outPoint: 5 })
      expect(stillOf(state).x).toBeCloseTo(0.6, 10)
    })
  })

  describe('video-overlay-updated', () => {
    it('moves the window by offset and duration, with the trim following', () => {
      const state = timelineReducer(withStill(), {
        type: 'video-overlay-updated',
        id: 'i1',
        placement: { offset: 3, duration: 8, x: 0.1, y: 0.2, width: 0.4, height: 0.5 },
      })
      expect(stillOf(state)).toMatchObject({
        offset: 3, duration: 8, inPoint: 0, outPoint: 8, x: 0.1, y: 0.2, width: 0.4, height: 0.5,
      })
      // The source binding is never touched by a placement edit.
      expect(stillOf(state)).toMatchObject({ id: 'i1', clipId: 'clip-logo', url: 'blob:logo', kind: 'image' })
    })

    it('refuses a placement built for the other kind, either way round', () => {
      const state = withStill()
      // A video overlay's placement carries a trim and audio; neither means
      // anything on a still, so the whole edit is refused rather than
      // half-applied.
      expect(
        timelineReducer(state, {
          type: 'video-overlay-updated',
          id: 'i1',
          placement: { offset: 1, inPoint: 0, outPoint: 5, x: 0.5, y: 0.5, width: 0.3, height: 0.3 },
        }),
      ).toBe(state)
      expect(
        timelineReducer(state, {
          type: 'video-overlay-updated',
          id: 'i1',
          placement: { offset: 1, duration: 5, x: 0.5, y: 0.5, width: 0.3, height: 0.3, volume: 0.5 },
        }),
      ).toBe(state)
      // And a still's placement on a video overlay: no trim, so it fails the
      // video path's finite-trim check.
      const video = timelineReducer(stateOf(['a', 20]), {
        type: 'video-overlay-added',
        overlay: {
          id: 'v1', clipId: 'clip-cam', name: 'cam.webm', duration: 8, url: 'blob:cam',
          offset: 0, inPoint: 0, outPoint: 8, x: 0.1, y: 0.1, width: 0.3, height: 0.3,
        },
      })
      expect(
        timelineReducer(video, {
          type: 'video-overlay-updated',
          id: 'v1',
          placement: { offset: 1, duration: 5, x: 0.5, y: 0.5, width: 0.3, height: 0.3 },
        }),
      ).toBe(video)
    })

    it('an edit that changes nothing keeps the state reference', () => {
      const state = withStill()
      expect(
        timelineReducer(state, {
          type: 'video-overlay-updated',
          id: 'i1',
          placement: { offset: 1, duration: 5, x: 0.62, y: 0.62, width: 0.35, height: 0.35 },
        }),
      ).toBe(state)
      // An unknown id is a no-op too, never an edit.
      expect(
        timelineReducer(state, {
          type: 'video-overlay-updated',
          id: 'missing',
          placement: { offset: 1, duration: 5, x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
        }),
      ).toBe(state)
    })
  })

  it('carries the picture treatments a still can hold', () => {
    // Color, orientation, crop and shape mask are treatments of a picture,
    // so they reach a still overlay through exactly the actions a video
    // overlay uses — nothing kind-specific about any of them.
    let state = withStill()
    state = timelineReducer(state, { type: 'video-overlay-color-set', id: 'i1', adjustments: { saturation: 140 } })
    state = timelineReducer(state, { type: 'video-overlay-orient-set', id: 'i1', orientation: { rotation: 90 } })
    state = timelineReducer(state, { type: 'video-overlay-crop-set', id: 'i1', crop: { top: 0.1 } })
    state = timelineReducer(state, { type: 'video-overlay-mask-set', id: 'i1', mask: { kind: 'ellipse' } })
    expect(stillOf(state)).toMatchObject({
      kind: 'image',
      colorAdjustments: { saturation: 140 },
      orientation: { rotation: 90 },
      crop: { top: 0.1 },
      shapeMask: { kind: 'ellipse' },
    })
    // Still no audio anywhere near it.
    for (const field of ['volume', 'muted', 'fadeIn', 'fadeOut']) {
      expect(Object.hasOwn(stillOf(state), field)).toBe(false)
    }
  })

  it('duplicates as a still, and is removed with its library clip', () => {
    const state = timelineReducer(withStill(), {
      type: 'element-duplicated',
      kind: 'video-overlay',
      id: 'i1',
      newId: 'i2',
    })
    const [original, copy] = videoOverlaysOf(state)
    expect(copy).toMatchObject({ id: 'i2', kind: 'image', duration: 5 })
    // The copy starts where the original's window ends — the lane rule.
    expect(copy.offset).toBe(original.offset + 5)
    // Removing the source image takes both, exactly as for a video layer:
    // one lane, one clip-removal rule.
    const cleared = timelineReducer(state, { type: 'entries-removed-for-clip', clipId: 'clip-logo' })
    expect(videoOverlaysOf(cleared)).toEqual([])
  })
})

describe('settings-pasted (#315)', () => {
  const paste = (
    state: TimelineState,
    kind: 'entry' | 'audio-track' | 'video-overlay' | 'text',
    id: string,
    settings: Parameters<typeof timelineReducer>[1] extends infer A
      ? A extends { type: 'settings-pasted'; settings: infer S }
        ? S
        : never
      : never,
  ) => timelineReducer(state, { type: 'settings-pasted', kind, id, settings })

  it('applies only the chosen groups; trim, position, and media untouched', () => {
    const state = stateOf(['a', 10, 1, 8], ['b', 20, 2, 15])
    const next = paste(state, 'entry', 'b', {
      color: { adjustments: { saturation: 0 } },
      crop: { crop: { top: 0.2 } },
      // Orientation deliberately not chosen: absent groups change nothing.
    })
    const target = next.entries[1]
    expect(target.colorAdjustments).toEqual({ saturation: 0 })
    expect(target.crop).toEqual({ top: 0.2 })
    expect(target.orientation).toBeUndefined()
    expect(target.inPoint).toBe(2)
    expect(target.outPoint).toBe(15)
    expect(target.url).toBe('blob:b')
    // The source row (or any other row) is untouched.
    expect(next.entries[0]).toBe(state.entries[0])
  })

  it('identity values reset the target — "make it match the source"', () => {
    const graded: TimelineState = {
      entries: [
        {
          ...stateOf(['a']).entries[0],
          colorAdjustments: { brightness: 150 },
          orientation: { rotation: 90 },
          crop: { left: 0.1 },
          backgroundFill: { kind: 'blur' },
        },
      ],
    }
    const next = paste(graded, 'entry', 'a', {
      color: { adjustments: undefined },
      orientation: { orientation: undefined },
      crop: { crop: undefined },
      'background-fill': { fill: undefined },
    })
    // Identity stores as no key at all — the byte-identity rule the
    // individual setters follow.
    expect(next.entries[0].colorAdjustments).toBeUndefined()
    expect(Object.hasOwn(next.entries[0], 'colorAdjustments')).toBe(false)
    expect(Object.hasOwn(next.entries[0], 'orientation')).toBe(false)
    expect(Object.hasOwn(next.entries[0], 'crop')).toBe(false)
    expect(Object.hasOwn(next.entries[0], 'backgroundFill')).toBe(false)
  })

  it('a paste that changes nothing is a same-reference no-op', () => {
    const state = stateOf(['a'], ['b'])
    // The whole identity set onto an untouched entry: nothing to change.
    expect(
      paste(state, 'entry', 'b', {
        color: { adjustments: undefined },
        orientation: { orientation: undefined },
        crop: { crop: undefined },
        'background-fill': { fill: undefined },
        'audio-volume': { volume: 1, muted: false }, 'audio-fades': { fadeIn: 0, fadeOut: 0 },
      }),
    ).toBe(state)
    // Re-pasting the values an entry already has.
    const graded: TimelineState = {
      entries: [{ ...state.entries[0], colorAdjustments: { brightness: 150 } }],
    }
    expect(
      paste(graded, 'entry', 'a', { color: { adjustments: { brightness: 150 } } }),
    ).toBe(graded)
    // Unknown targets, a slate target, and an empty settings object.
    expect(paste(state, 'entry', 'missing', { crop: { crop: { top: 0.2 } } })).toBe(state)
    expect(paste(state, 'audio-track', 'missing', {})).toBe(state)
    expect(paste(state, 'video-overlay', 'missing', {})).toBe(state)
    expect(paste(state, 'text', 'missing', {})).toBe(state)
    expect(paste(state, 'entry', 'a', {})).toBe(state)
    const withSlate: TimelineState = { entries: [...state.entries, slateEntry('s1')] }
    expect(
      paste(withSlate, 'entry', 's1', { color: { adjustments: { brightness: 150 } } }),
    ).toBe(withSlate)
  })

  it('audio onto an entry: volume, mute, fades — fades clamped to its output window', () => {
    const state = stateOf(['a', 10, 0, 2])
    const next = paste(state, 'entry', 'a', {
      'audio-volume': { volume: 0.4, muted: true }, 'audio-fades': { fadeIn: 1.5, fadeOut: 1.5 },
    })
    const entry = next.entries[0]
    expect(entry.volume).toBe(0.4)
    expect(entry.muted).toBe(true)
    // The 2-second window cannot carry 1.5 + 1.5: fadeIn keeps its value
    // first, fadeOut absorbs the shortfall (the #104 rule).
    expect(entry.fadeIn).toBe(1.5)
    expect(entry.fadeOut).toBe(0.5)
    // A still is soundless: with only the audio group, nothing changes.
    const still: TimelineState = {
      entries: [{ ...stateOf(['i']).entries[0], kind: 'image' }],
    }
    expect(
      paste(still, 'entry', 'i', { 'audio-volume': { volume: 0.4, muted: true }, 'audio-fades': { fadeIn: 1, fadeOut: 0 } }),
    ).toBe(still)
  })

  it('audio onto a track applies volume and fades; muted is skipped', () => {
    const track = audioTrackFromClip(clip({ id: 'c-m', kind: 'audio', name: 'm.mp3' }), 't1')
    const state: TimelineState = { ...stateOf(['a']), audioTracks: [track] }
    const next = paste(state, 'audio-track', 't1', {
      'audio-volume': { volume: 0.6, muted: true }, 'audio-fades': { fadeIn: 1, fadeOut: 2 },
    })
    const pasted = audioTracksOf(next)[0]
    expect(pasted.volume).toBe(0.6)
    expect(pasted.fadeIn).toBe(1)
    expect(pasted.fadeOut).toBe(2)
    // A track holds no mute: the field never appears.
    expect(Object.hasOwn(pasted, 'muted')).toBe(false)
  })

  it('visual groups and audio onto an overlay, zero fades stored as no fields', () => {
    const overlay = videoOverlayFromClip(clip({ id: 'c-v', name: 'v.webm' }), 'v1')
    const state: TimelineState = { ...stateOf(['a']), videoOverlays: [overlay] }
    const next = paste(state, 'video-overlay', 'v1', {
      color: { adjustments: { saturation: 140 } },
      crop: { crop: { right: 0.25 } },
      'audio-volume': { volume: 0.8, muted: false }, 'audio-fades': { fadeIn: 0, fadeOut: 0 },
    })
    const pasted = videoOverlaysOf(next)[0]
    expect(pasted.colorAdjustments).toEqual({ saturation: 140 })
    expect(pasted.crop).toEqual({ right: 0.25 })
    expect(pasted.volume).toBe(0.8)
    expect(Object.hasOwn(pasted, 'fadeIn')).toBe(false)
    expect(Object.hasOwn(pasted, 'fadeOut')).toBe(false)
    // Placement is not a group: the rectangle and window are untouched.
    expect(pasted.x).toBe(overlay.x)
    expect(pasted.offset).toBe(overlay.offset)
  })

  it('text style onto a text overlay: look and fades carried, window and content untouched', () => {
    const target: TextOverlay = { ...DEFAULT_TEXT, id: 'x1', content: 'Keep me', offset: 4 }
    const state: TimelineState = { ...stateOf(['a', 20]), texts: [target] }
    const next = paste(state, 'text', 'x1', {
      'text-style': {
        x: 0.2,
        y: 0.8,
        font: 'serif',
        size: 0.06,
        color: '#ffcc00',
        bold: true,
        italic: false,
        fadeIn: 0.5,
        fadeOut: 0.5,
      },
    })
    const pasted = textsOf(next)[0]
    expect(pasted.content).toBe('Keep me')
    expect(pasted.offset).toBe(4)
    expect(pasted.duration).toBe(DEFAULT_TEXT.duration)
    expect(pasted).toMatchObject({
      x: 0.2,
      y: 0.8,
      font: 'serif',
      size: 0.06,
      color: '#ffcc00',
      bold: true,
      fadeIn: 0.5,
      fadeOut: 0.5,
    })
  })

  it("a text's entrance travels with its style, replacing the target's fade-in, and back (#1422)", () => {
    const sliding: TextOverlay = { ...DEFAULT_TEXT, id: 'x1', entrance: { kind: 'slide-up', duration: 0.8 } }
    const fading: TextOverlay = { ...DEFAULT_TEXT, id: 'x2', fadeIn: 1, fadeOut: 0.5 }
    const state: TimelineState = { ...stateOf(['a', 20]), texts: [sliding, fading] }
    const slid = textsOf(paste(state, 'text', 'x2', copyElementSettings('text', sliding)!))[1]
    expect(slid.entrance).toEqual({ kind: 'slide-up', duration: 0.8 })
    expect(slid.fadeIn).toBe(0)
    const faded = textsOf(paste(state, 'text', 'x1', copyElementSettings('text', fading)!))[0]
    expect(Object.hasOwn(faded, 'entrance')).toBe(false)
    expect([faded.fadeIn, faded.fadeOut]).toEqual([1, 0.5])
  })

  it("a text's exit travels with its style, replacing the target's fade-out, and back (#1424)", () => {
    const sliding: TextOverlay = { ...DEFAULT_TEXT, id: 'x1', fadeIn: 0.2, exit: { kind: 'slide-down', duration: 0.8 } }
    const fading: TextOverlay = { ...DEFAULT_TEXT, id: 'x2', fadeIn: 1, fadeOut: 0.5 }
    const state: TimelineState = { ...stateOf(['a', 20]), texts: [sliding, fading] }
    const slid = textsOf(paste(state, 'text', 'x2', copyElementSettings('text', sliding)!))[1]
    expect(slid).toEqual({ ...sliding, id: 'x2', fadeOut: 0 })
    const faded = textsOf(paste(state, 'text', 'x1', copyElementSettings('text', fading)!))[0]
    expect(faded).toEqual({ ...fading, id: 'x1' })
  })

  it('an entrance pasted onto a subtitle pins nothing: it is no part of the default style (#1422)', () => {
    const subtitle: TextOverlay = { ...DEFAULT_TEXT, ...DEFAULT_SUBTITLE_STYLE, id: 'x1', subtitle: true }
    const state: TimelineState = { ...stateOf(['a', 20]), texts: [subtitle] }
    const copied = copyElementSettings('text', { ...subtitle, entrance: { kind: 'pop', duration: 0.5 } })!
    const pasted = textsOf(paste(state, 'text', 'x1', copied))[0]
    expect(pasted.entrance).toEqual({ kind: 'pop', duration: 0.5 })
    expect(Object.hasOwn(pasted, 'styleOverrides')).toBe(false)
  })

  it('pasting style onto a subtitle claims the changed fields as overrides (#250)', () => {
    const subtitle: TextOverlay = {
      ...DEFAULT_TEXT,
      ...DEFAULT_SUBTITLE_STYLE,
      id: 'x1',
      content: 'A line',
      subtitle: true,
    }
    const state: TimelineState = { ...stateOf(['a', 20]), texts: [subtitle] }
    const next = paste(state, 'text', 'x1', {
      'text-style': {
        x: subtitle.x,
        y: subtitle.y,
        font: subtitle.font,
        size: subtitle.size,
        color: '#ffcc00',
        bold: subtitle.bold,
        italic: subtitle.italic,
        fadeIn: 0,
        fadeOut: 0,
      },
    })
    const pasted = textsOf(next)[0]
    expect(pasted.color).toBe('#ffcc00')
    expect(pasted.subtitle).toBe(true)
    // Only the field the paste changed is claimed; the rest keep following
    // the project default style.
    expect(pasted.styleOverrides).toEqual(['color'])
  })
})

describe('frame-frozen (#379)', () => {
  const still = (id = 'fz', duration = 2) => ({
    id,
    clipId: `clip-${id}`,
    name: 'Freeze 0:03.png',
    duration,
    url: `blob:${id}`,
    inPoint: 0,
    outPoint: duration,
    kind: 'image' as const,
  })
  const freeze = (
    state: TimelineState,
    placement: Extract<TimelineAction, { type: 'frame-frozen' }>['placement'],
    frozen = still(),
  ): TimelineState => timelineReducer(state, { type: 'frame-frozen', still: frozen, placement })

  it('split placement cuts exactly like the razor and holds between the halves', () => {
    const state = stateOf(['e1', 10, 2, 8])
    const next = freeze(state, { kind: 'split', entryId: 'e1', atSourceTime: 5, newEntryId: 'e-new' })
    expect(order(next)).toEqual(['e1', 'fz', 'e-new'])
    const [first, frozen, second] = next.entries
    // The halves are the entry-split halves (#190): same source range, so
    // with the still removed they play back as the unsplit original did.
    expect(first).toMatchObject({ id: 'e1', inPoint: 2, outPoint: 5, duration: 10 })
    expect(second).toMatchObject({ id: 'e-new', inPoint: 5, outPoint: 8, duration: 10 })
    expect(frozen).toMatchObject({ id: 'fz', kind: 'image', duration: 2 })
    // The sequence gains exactly the hold.
    expect(totalDuration(next)).toBe(totalDuration(state) + 2)
  })

  it('removing the frozen still restores the halves the razor alone would have left', () => {
    const state = stateOf(['e1', 10, 2, 8])
    const frozen = freeze(state, {
      kind: 'split',
      entryId: 'e1',
      atSourceTime: 5,
      newEntryId: 'e-new',
    })
    const removed = timelineReducer(frozen, { type: 'entry-removed', id: 'fz' })
    const razorOnly = timelineReducer(state, {
      type: 'entry-split',
      id: 'e1',
      atSourceTime: 5,
      newEntryId: 'e-new',
    })
    expect(removed.entries).toEqual(razorOnly.entries)
    expect(totalDuration(removed)).toBe(totalDuration(state))
  })

  it('keeps a transition into the entry and hands the outgoing one to the second half', () => {
    let state = stateOf(['e1'], ['e2'], ['e3'])
    state = timelineReducer(state, {
      type: 'transition-set',
      beforeId: 'e1',
      afterId: 'e2',
      transition: { type: 'crossfade', duration: 1 },
    })
    state = timelineReducer(state, {
      type: 'transition-set',
      beforeId: 'e2',
      afterId: 'e3',
      transition: { type: 'wipe-from-left', duration: 1 },
    })
    const next = freeze(state, { kind: 'split', entryId: 'e2', atSourceTime: 5, newEntryId: 'e-new' })
    expect(order(next)).toEqual(['e1', 'e2', 'fz', 'e-new', 'e3'])
    // The still sits on the halves' own fresh hard cut, so both transitions
    // survive: into the first half, and out of the second (the #190 rule).
    expect(transitionsOf(next)).toMatchObject([
      { beforeId: 'e1', type: 'crossfade' },
      { beforeId: 'e-new', type: 'wipe-from-left' },
    ])
  })

  it('before and after placements insert without cutting anything', () => {
    const state = stateOf(['e1'], ['e2'])
    const before = freeze(state, { kind: 'before', entryId: 'e2' })
    expect(order(before)).toEqual(['e1', 'fz', 'e2'])
    const after = freeze(state, { kind: 'after', entryId: 'e2' })
    expect(order(after)).toEqual(['e1', 'e2', 'fz'])
    // Neither half of the sequence was touched — same entries, still added.
    expect(before.entries[0]).toBe(state.entries[0])
    expect(before.entries[2]).toBe(state.entries[1])
  })

  it('inserting after separates a transitioned boundary, dropping the transition (the insert-path rule)', () => {
    let state = stateOf(['e1'], ['e2'])
    state = timelineReducer(state, {
      type: 'transition-set',
      beforeId: 'e1',
      afterId: 'e2',
      transition: { type: 'crossfade', duration: 1 },
    })
    const next = freeze(state, { kind: 'after', entryId: 'e1' })
    expect(order(next)).toEqual(['e1', 'fz', 'e2'])
    expect(transitionsOf(next)).toEqual([])
  })

  it('is refused whole when the razor could not cut there', () => {
    const state = stateOf(['e1', 10, 2, 8])
    // The trim window's edges — exactly where isSplittablePoint refuses.
    expect(freeze(state, { kind: 'split', entryId: 'e1', atSourceTime: 2, newEntryId: 'n' })).toBe(
      state,
    )
    expect(freeze(state, { kind: 'split', entryId: 'e1', atSourceTime: 8, newEntryId: 'n' })).toBe(
      state,
    )
    expect(freeze(state, { kind: 'split', entryId: 'ghost', atSourceTime: 5, newEntryId: 'n' })).toBe(
      state,
    )
  })

  it('refuses an invalid still or a colliding id, leaving the state untouched', () => {
    const state = stateOf(['e1'])
    const split = { kind: 'split', entryId: 'e1', atSourceTime: 5, newEntryId: 'n' } as const
    // Not an image still (a video entry has no kind).
    expect(freeze(state, split, { ...still(), kind: 'video' as never })).toBe(state)
    // No positive hold.
    expect(freeze(state, split, still('fz', 0))).toBe(state)
    // A still's window is always [0, duration].
    expect(freeze(state, split, { ...still(), outPoint: 1 })).toBe(state)
    // Id collisions: with an existing entry, and with the split's own half.
    expect(freeze(state, split, still('e1'))).toBe(state)
    expect(freeze(state, split, still('n'))).toBe(state)
    // Unknown target for an insert placement.
    expect(freeze(state, { kind: 'after', entryId: 'ghost' })).toBe(state)
  })
})

describe('recording-pair-placed (#388)', () => {
  const screenEntry = (id = 'scr', duration = 6): TimelineEntry => ({
    id,
    clipId: `clip-${id}`,
    name: 'Screen recording 1.webm',
    duration,
    url: `blob:${id}`,
    inPoint: 0,
    outPoint: duration,
  })
  const cameraOverlay = (id = 'cam', duration = 6): VideoOverlay => ({
    id,
    clipId: `clip-${id}`,
    name: 'Webcam recording 1.webm',
    duration,
    url: `blob:${id}`,
    offset: 0,
    inPoint: 0,
    outPoint: duration,
    x: 0.62,
    y: 0.62,
    width: 0.35,
    height: 0.35,
  })
  const place = (
    state: TimelineState,
    entry = screenEntry(),
    overlay = cameraOverlay(),
  ): TimelineState => timelineReducer(state, { type: 'recording-pair-placed', entry, overlay })

  it('appends the entry and pins the overlay to its start, in one action', () => {
    const state = stateOf(['e1', 10])
    const next = place(state)
    expect(order(next)).toEqual(['e1', 'scr'])
    expect(next.videoOverlays).toHaveLength(1)
    // Whatever offset the caller built (0 here), the overlay starts exactly
    // where the appended entry does — the reducer pins it.
    expect(next.videoOverlays?.[0]).toMatchObject({ id: 'cam', offset: 10 })
    expect(totalDuration(next)).toBe(16)
  })

  it('pins the overlay to the overlap-aware start when a transition shortens the sequence', () => {
    let state = stateOf(['e1', 10], ['e2', 10])
    state = timelineReducer(state, {
      type: 'transition-set',
      beforeId: 'e1',
      afterId: 'e2',
      transition: { type: 'crossfade', duration: 2 },
    })
    expect(totalDuration(state)).toBe(18)
    const next = place(state)
    expect(next.videoOverlays?.[0].offset).toBe(18)
  })

  it('places into an empty sequence at zero', () => {
    const next = place({ entries: [] })
    expect(order(next)).toEqual(['scr'])
    expect(next.videoOverlays?.[0].offset).toBe(0)
  })

  it('refuses the whole action when any piece is invalid', () => {
    const state = stateOf(['e1', 10])
    // A still where the screen capture belongs (programmer error upstream).
    expect(
      place(state, { ...screenEntry(), kind: 'image' as const, inPoint: 0, outPoint: 6 }),
    ).toBe(state)
    // An empty entry trim.
    expect(place(state, { ...screenEntry(), inPoint: 3, outPoint: 3 })).toBe(state)
    // An overlay with an empty trim window.
    expect(place(state, screenEntry(), { ...cameraOverlay(), inPoint: 6, outPoint: 6 })).toBe(
      state,
    )
    // Taken ids on either side.
    expect(place(state, screenEntry('e1'))).toBe(state)
    const withOverlay = place(state)
    expect(place(withOverlay, screenEntry('scr2'), cameraOverlay('cam'))).toBe(withOverlay)
  })

  it('leaves both halves ordinary editable elements afterwards', () => {
    const next = place(stateOf(['e1', 10]))
    // The overlay takes an ordinary placement edit (move/resize)…
    const moved = timelineReducer(next, {
      type: 'video-overlay-updated',
      id: 'cam',
      placement: {
        offset: 10,
        inPoint: 0,
        outPoint: 6,
        x: 0.05,
        y: 0.05,
        width: 0.2,
        height: 0.2,
        volume: 1,
        muted: true,
      },
    })
    expect(moved.videoOverlays?.[0]).toMatchObject({ x: 0.05, muted: true })
    // …and removing the entry never drags the overlay with it: two clips,
    // not a baked composite.
    const removed = timelineReducer(moved, { type: 'entry-removed', id: 'scr' })
    expect(order(removed)).toEqual(['e1'])
    expect(removed.videoOverlays).toHaveLength(1)
  })
})

describe('element-renamed (#405)', () => {
  const rename = (state: TimelineState, id: string, name: string) =>
    timelineReducer(state, { type: 'element-renamed', id, name })

  const withLanes = (): TimelineState => ({
    ...stateOf(['a'], ['b']),
    entries: [...stateOf(['a']).entries, slateEntry('s1')],
    audioTracks: [audioTrackFromClip(clip({ id: 'ac', name: 'music.mp3', kind: 'audio' }), 't1')],
    videoOverlays: [
      videoOverlayFromClip(clip({ id: 'vc', name: 'cam.mp4' }), 'o1'),
      {
        ...videoOverlayFromClip(clip({ id: 'ic', name: 'logo.png' }), 'o2'),
        kind: 'image' as const,
        duration: 5,
        inPoint: 0,
        outPoint: 5,
      },
    ],
  })

  it('renames a sequence entry, a slate, an audio track, a video overlay and an image overlay by id', () => {
    const state = withLanes()
    const renamed = rename(
      rename(rename(rename(rename(state, 'a', 'Intro'), 's1', 'Title card'), 't1', 'Bed'), 'o1', 'Face'),
      'o2',
      'Logo',
    )
    expect(renamed.entries.map((entry) => entry.name)).toEqual(['Intro', 'Title card'])
    expect(audioTracksOf(renamed).map((track) => track.name)).toEqual(['Bed'])
    expect(videoOverlaysOf(renamed).map((overlay) => overlay.name)).toEqual(['Face', 'Logo'])
    // Only the name moved: every other field of each element is intact, and
    // the slate is still a slate, the image overlay still an image.
    expect({ ...renamed.entries[0], name: 'a.mp4' }).toEqual(state.entries[0])
    expect(isSlateEntry(renamed.entries[1])).toBe(true)
    expect({ ...audioTracksOf(renamed)[0], name: 'music.mp3' }).toEqual(state.audioTracks![0])
    expect(videoOverlaysOf(renamed)[1].kind).toBe('image')
  })

  it('trims whitespace, and rejects an empty or whitespace-only name as a same-reference no-op', () => {
    const state = withLanes()
    expect(rename(state, 'a', '  Intro  ').entries[0].name).toBe('Intro')
    expect(rename(state, 'a', '')).toBe(state)
    expect(rename(state, 'a', '   ')).toBe(state)
    expect(rename(state, 't1', '\t')).toBe(state)
  })

  it('is a same-reference no-op for an unknown id, for the name already held, and for a text overlay', () => {
    const state: TimelineState = { ...withLanes(), texts: [{ ...DEFAULT_TEXT, id: 'x1' }] }
    expect(rename(state, 'nope', 'Anything')).toBe(state)
    expect(rename(state, 'a', 'a.mp4')).toBe(state)
    expect(rename(state, 'a', '  a.mp4 ')).toBe(state)
    // Text overlays are identified by their content, not a name: out of scope.
    expect(rename(state, 'x1', 'Caption')).toBe(state)
  })

  it('leaves the other collections, transitions and effects untouched', () => {
    const base = withLanes()
    const state: TimelineState = {
      ...base,
      transitions: [{ beforeId: 'a', afterId: 's1', type: 'crossfade', duration: 0.5 }],
      zooms: [{ id: 'z1', entryId: 'a', ...DEFAULT_ZOOM }],
    }
    const renamed = rename(state, 't1', 'Bed')
    expect(renamed.entries).toEqual(state.entries)
    expect(videoOverlaysOf(renamed)).toEqual(videoOverlaysOf(state))
    expect(transitionsOf(renamed)).toEqual(transitionsOf(state))
    expect(zoomsOf(renamed)).toEqual(zoomsOf(state))
  })

  it('a split or duplicate made after a rename carries the new name; the library clip is never involved', () => {
    const state = rename(withLanes(), 'a', 'Intro')
    const duplicated = timelineReducer(state, {
      type: 'element-duplicated',
      kind: 'entry',
      id: 'a',
      newId: 'a2',
    })
    expect(duplicated.entries.map((entry) => entry.name)).toEqual(['Intro', 'Intro', 'Color slate'])
    const split = timelineReducer(state, {
      type: 'entry-split',
      id: 'a',
      atSourceTime: 4,
      newEntryId: 'a-tail',
    })
    expect(split.entries.slice(0, 2).map((entry) => entry.name)).toEqual(['Intro', 'Intro'])
    // The entry's clipId still names the library clip; the clip's own name
    // (mediaLibrary state) is not part of the timeline and cannot change here.
    expect(state.entries[0].clipId).toBe('clip-a')
  })
})

describe('chapter markers (#487)', () => {
  const base: TimelineState = { entries: [] }
  const marker = (id: string, time: number, name = `Chapter ${id}`): ChapterMarker => ({ id, time, name })

  it('adds a marker, kept sorted by time, and writes the key only while any exist', () => {
    const one = timelineReducer(base, { type: 'marker-added', marker: marker('b', 7) })
    expect(one.markers).toEqual([marker('b', 7)])
    const two = timelineReducer(one, { type: 'marker-added', marker: marker('a', 2.5) })
    expect(markersOf(two).map((m) => m.id)).toEqual(['a', 'b'])
    expect(nextMarkerName(two)).toBe('Chapter 3')
    const none = timelineReducer(
      timelineReducer(two, { type: 'marker-removed', id: 'a' }),
      { type: 'marker-removed', id: 'b' },
    )
    expect(none).not.toHaveProperty('markers')
  })

  it('refuses a duplicate id, a second marker at the same instant, and an invalid marker — as same-reference no-ops', () => {
    const one = timelineReducer(base, { type: 'marker-added', marker: marker('a', 2) })
    expect(timelineReducer(one, { type: 'marker-added', marker: marker('a', 9) })).toBe(one)
    expect(timelineReducer(one, { type: 'marker-added', marker: marker('z', 2) })).toBe(one)
    expect(timelineReducer(one, { type: 'marker-added', marker: marker('z', -1) })).toBe(one)
    expect(timelineReducer(one, { type: 'marker-added', marker: marker('z', Number.NaN) })).toBe(one)
    expect(timelineReducer(one, { type: 'marker-added', marker: marker('z', 3, '   ') })).toBe(one)
    expect(timelineReducer(one, { type: 'marker-added', marker: marker('', 3) })).toBe(one)
  })

  it('renames with the name trimmed; an empty name, an unknown id or no change is a no-op', () => {
    const one = timelineReducer(base, { type: 'marker-added', marker: marker('a', 2) })
    const renamed = timelineReducer(one, { type: 'marker-renamed', id: 'a', name: '  Intro  ' })
    expect(markersOf(renamed)[0].name).toBe('Intro')
    expect(timelineReducer(renamed, { type: 'marker-renamed', id: 'a', name: 'Intro' })).toBe(renamed)
    expect(timelineReducer(renamed, { type: 'marker-renamed', id: 'a', name: '' })).toBe(renamed)
    expect(timelineReducer(renamed, { type: 'marker-renamed', id: 'nope', name: 'X' })).toBe(renamed)
  })

  it('moves a marker, re-sorting; onto another marker, off the number line, or nowhere is a no-op', () => {
    let state = timelineReducer(base, { type: 'marker-added', marker: marker('a', 2) })
    state = timelineReducer(state, { type: 'marker-added', marker: marker('b', 5) })
    const moved = timelineReducer(state, { type: 'marker-moved', id: 'a', time: 8 })
    expect(markersOf(moved).map((m) => [m.id, m.time])).toEqual([
      ['b', 5],
      ['a', 8],
    ])
    expect(timelineReducer(moved, { type: 'marker-moved', id: 'a', time: 8 })).toBe(moved)
    expect(timelineReducer(moved, { type: 'marker-moved', id: 'a', time: 5 })).toBe(moved)
    expect(timelineReducer(moved, { type: 'marker-moved', id: 'a', time: -0.5 })).toBe(moved)
    expect(timelineReducer(moved, { type: 'marker-moved', id: 'zz', time: 1 })).toBe(moved)
  })

  it('carries markers verbatim across every other edit, and a whole replacement brings its own', () => {
    const withMarker = timelineReducer(base, { type: 'marker-added', marker: marker('a', 2) })
    const edited = timelineReducer(withMarker, {
      type: 'entry-added',
      entry: {
        id: 'e1',
        clipId: 'c1',
        name: 'clip.webm',
        duration: 10,
        url: 'blob:clip',
        inPoint: 0,
        outPoint: 10,
      },
    })
    expect(edited.markers).toBe(withMarker.markers)
    const replaced = timelineReducer(edited, { type: 'timeline-replaced', timeline: { entries: [] } })
    expect(replaced).not.toHaveProperty('markers')
  })

  it('markerAt finds the marker on an instant within the tolerance, nearest first', () => {
    let state = timelineReducer(base, { type: 'marker-added', marker: marker('a', 2) })
    state = timelineReducer(state, { type: 'marker-added', marker: marker('b', 2.1) })
    expect(markerAt(state, 2)?.id).toBe('a')
    expect(markerAt(state, 2.0000001)?.id).toBe('a')
    expect(markerAt(state, 2.05)).toBeNull()
    expect(markerAt(state, 2.06, 0.05)?.id).toBe('b')
  })

  it('normalizedTimelineState sorts a file\'s markers and writes no key for none', () => {
    const sorted = normalizedTimelineState([], [], [], [], [], [], [], undefined, undefined, [
      marker('b', 9),
      marker('a', 1),
    ])
    expect(markersOf(sorted).map((m) => m.id)).toEqual(['a', 'b'])
    expect(normalizedTimelineState([], [], [], [], [], [], [], undefined, undefined, [])).not.toHaveProperty(
      'markers',
    )
  })
})

describe('redaction regions (#492)', () => {
  const region = (over: Partial<RedactionRegion> = {}): RedactionRegion => ({
    id: 'rd1',
    left: 0.2,
    top: 0.2,
    width: 0.4,
    height: 0.3,
    start: 1,
    end: 4,
    style: 'pixelate',
    blockSize: 16,
    ...over,
  })

  it('stores the whole list, normalized, and clears it with an empty one', () => {
    const state = stateOf(['e1'])
    const set = timelineReducer(state, {
      type: 'entry-redactions-set',
      id: 'e1',
      redactions: [region()],
    })
    expect(set.entries[0].redactions).toEqual([region()])
    // An empty list is the reset, and leaves no key behind — the rule that
    // keeps redaction-free saved files byte-identical.
    const cleared = timelineReducer(set, {
      type: 'entry-redactions-set',
      id: 'e1',
      redactions: [],
    })
    expect(cleared.entries[0]).not.toHaveProperty('redactions')
  })

  it('normalizes an out-of-range rectangle and an inverted window rather than refusing', () => {
    const state = timelineReducer(stateOf(['e1']), {
      type: 'entry-redactions-set',
      id: 'e1',
      redactions: [region({ left: 0.9, width: 0.5, start: 5, end: 2 })],
    })
    const stored = state.entries[0].redactions?.[0]
    expect(stored?.left).toBeCloseTo(0.5, 10)
    expect(stored?.width).toBeCloseTo(0.5, 10)
    expect(stored?.end).toBeGreaterThan(stored?.start ?? 0)
  })

  it('refuses a list with a duplicate id — ids address a region within its element', () => {
    const state = stateOf(['e1'])
    const next = timelineReducer(state, {
      type: 'entry-redactions-set',
      id: 'e1',
      redactions: [region({ id: 'same' }), region({ id: 'same', top: 0.5 })],
    })
    expect(next).toBe(state)
  })

  it('is a same-reference no-op when the list is unchanged — edits stop playback', () => {
    const set = timelineReducer(stateOf(['e1']), {
      type: 'entry-redactions-set',
      id: 'e1',
      redactions: [region()],
    })
    expect(
      timelineReducer(set, { type: 'entry-redactions-set', id: 'e1', redactions: [region()] }),
    ).toBe(set)
    // And clearing an entry that has none is equally not an edit.
    const empty = stateOf(['e1'])
    expect(timelineReducer(empty, { type: 'entry-redactions-set', id: 'e1', redactions: [] })).toBe(
      empty,
    )
  })

  it('leaves a slate alone — a flat colour has nothing to hide', () => {
    const withSlate = timelineReducer(stateOf(['e1']), {
      type: 'entry-added',
      entry: slateEntry('s1'),
    })
    expect(
      timelineReducer(withSlate, {
        type: 'entry-redactions-set',
        id: 's1',
        redactions: [region()],
      }),
    ).toBe(withSlate)
  })

  it('sets and clears a video overlay\'s regions the same way', () => {
    const overlay: VideoOverlay = {
      id: 'ov1',
      clipId: 'clip-e1',
      name: 'pip.mp4',
      duration: 8,
      url: 'blob:pip',
      offset: 0,
      inPoint: 0,
      outPoint: 8,
      x: 0.6,
      y: 0.6,
      width: 0.3,
      height: 0.3,
    }
    const added = timelineReducer(stateOf(['e1']), { type: 'video-overlay-added', overlay })
    const set = timelineReducer(added, {
      type: 'video-overlay-redactions-set',
      id: 'ov1',
      redactions: [region({ style: 'solid', blockSize: undefined, color: '#000000' })],
    })
    expect(set.videoOverlays?.[0].redactions).toHaveLength(1)
    expect(set.videoOverlays?.[0].redactions?.[0].color).toBe('#000000')
    const cleared = timelineReducer(set, {
      type: 'video-overlay-redactions-set',
      id: 'ov1',
      redactions: [],
    })
    expect(cleared.videoOverlays?.[0]).not.toHaveProperty('redactions')
  })

  it('Duplicate carries the regions onto the copy (#314)', () => {
    const set = timelineReducer(stateOf(['e1']), {
      type: 'entry-redactions-set',
      id: 'e1',
      redactions: [region()],
    })
    const duplicated = timelineReducer(set, {
      type: 'element-duplicated',
      kind: 'entry',
      id: 'e1',
      newId: 'e1-copy',
    })
    expect(duplicated.entries[1].id).toBe('e1-copy')
    expect(duplicated.entries[1].redactions).toEqual([region()])
    // Editing one copy never touches the other.
    const edited = timelineReducer(duplicated, {
      type: 'entry-redactions-set',
      id: 'e1-copy',
      redactions: [],
    })
    expect(edited.entries[0].redactions).toEqual([region()])
    expect(edited.entries[1]).not.toHaveProperty('redactions')
  })

  it('Copy settings → Paste settings carries regions, and leaves the audio group alone (#315/#332)', () => {
    const base = timelineReducer(stateOf(['e1'], ['e2']), {
      type: 'entry-redactions-set',
      id: 'e1',
      redactions: [region()],
    })
    // Dial the target's volume down, so a reset would be visible.
    const quiet = timelineReducer(base, { type: 'entry-volume-set', id: 'e2', volume: 0.25 })
    const copied = copyElementSettings('entry', quiet.entries[0])
    expect(copied?.redaction).toEqual({ redactions: [region()] })
    const pasted = timelineReducer(quiet, {
      type: 'settings-pasted',
      kind: 'entry',
      id: 'e2',
      settings: { redaction: copied?.redaction },
    })
    expect(pasted.entries[1].redactions).toEqual([region()])
    expect(pasted.entries[1].volume).toBe(0.25)
  })

  it('pasting an unredacted source clears the target — copy means "look like this"', () => {
    const withRegion = timelineReducer(stateOf(['e1'], ['e2']), {
      type: 'entry-redactions-set',
      id: 'e2',
      redactions: [region()],
    })
    const copied = copyElementSettings('entry', withRegion.entries[0])
    const pasted = timelineReducer(withRegion, {
      type: 'settings-pasted',
      kind: 'entry',
      id: 'e2',
      settings: { redaction: copied?.redaction },
    })
    expect(pasted.entries[1]).not.toHaveProperty('redactions')
  })
})

describe('spotlight regions (#532)', () => {
  const region = (over: Partial<SpotlightRegion> = {}): SpotlightRegion => ({
    id: 'sp1',
    left: 0.2,
    top: 0.2,
    width: 0.4,
    height: 0.3,
    start: 1,
    end: 4,
    shape: 'rectangle',
    dim: 0.55,
    ...over,
  })

  it('stores the whole list, normalized, and clears it with an empty one', () => {
    const state = stateOf(['e1'])
    const set = timelineReducer(state, {
      type: 'entry-spotlights-set',
      id: 'e1',
      spotlights: [region()],
    })
    expect(set.entries[0].spotlights).toEqual([region()])
    // An empty list is the reset, and leaves no key behind — the rule that
    // keeps spotlight-free saved files byte-identical.
    const cleared = timelineReducer(set, {
      type: 'entry-spotlights-set',
      id: 'e1',
      spotlights: [],
    })
    expect(cleared.entries[0]).not.toHaveProperty('spotlights')
  })

  it('clamps a soft edge to its ceiling, and stores a hard one as no key at all (#533)', () => {
    const softened = timelineReducer(stateOf(['e1']), {
      type: 'entry-spotlights-set',
      id: 'e1',
      spotlights: [region({ soften: 0.9 })],
    })
    expect(softened.entries[0].spotlights?.[0].soften).toBe(0.5)
    // Back to 0 drops the key: the region is #532's value again, and a
    // re-commit of the same hard edge is a no-op rather than an edit.
    const hardened = timelineReducer(softened, {
      type: 'entry-spotlights-set',
      id: 'e1',
      spotlights: [region({ soften: 0 })],
    })
    expect(hardened.entries[0].spotlights?.[0]).not.toHaveProperty('soften')
    expect(
      timelineReducer(hardened, { type: 'entry-spotlights-set', id: 'e1', spotlights: [region()] }),
    ).toBe(hardened)
  })

  it('normalizes an out-of-range rectangle, window and dim rather than refusing', () => {
    const state = timelineReducer(stateOf(['e1']), {
      type: 'entry-spotlights-set',
      id: 'e1',
      spotlights: [region({ left: 0.9, width: 0.5, start: 5, end: 2, dim: 4 })],
    })
    const stored = state.entries[0].spotlights?.[0]
    expect(stored?.left).toBeCloseTo(0.5, 10)
    expect(stored?.width).toBeCloseTo(0.5, 10)
    expect(stored?.end).toBeGreaterThan(stored?.start ?? 0)
    expect(stored?.dim).toBe(1)
  })

  it('refuses a list with a duplicate id, or an unknown shape', () => {
    const state = stateOf(['e1'])
    expect(
      timelineReducer(state, {
        type: 'entry-spotlights-set',
        id: 'e1',
        spotlights: [region({ id: 'same' }), region({ id: 'same', top: 0.5 })],
      }),
    ).toBe(state)
    expect(
      timelineReducer(state, {
        type: 'entry-spotlights-set',
        id: 'e1',
        spotlights: [region({ shape: 'diamond' as never })],
      }),
    ).toBe(state)
  })

  it('is a same-reference no-op when the list is unchanged — edits stop playback', () => {
    const set = timelineReducer(stateOf(['e1']), {
      type: 'entry-spotlights-set',
      id: 'e1',
      spotlights: [region()],
    })
    expect(
      timelineReducer(set, { type: 'entry-spotlights-set', id: 'e1', spotlights: [region()] }),
    ).toBe(set)
  })

  it('leaves a slate alone — a flat colour has no part worth pointing at', () => {
    const withSlate = timelineReducer(stateOf(['e1']), {
      type: 'entry-added',
      entry: slateEntry('s1'),
    })
    expect(
      timelineReducer(withSlate, {
        type: 'entry-spotlights-set',
        id: 's1',
        spotlights: [region()],
      }),
    ).toBe(withSlate)
  })

  it('stores a video overlay’s regions on the same terms', () => {
    const overlay: VideoOverlay = {
      id: 'ov1',
      clipId: 'clip-e1',
      name: 'pip.mp4',
      duration: 8,
      url: 'blob:pip',
      offset: 0,
      inPoint: 0,
      outPoint: 8,
      x: 0.6,
      y: 0.6,
      width: 0.3,
      height: 0.3,
    }
    const added = timelineReducer(stateOf(['e1']), { type: 'video-overlay-added', overlay })
    const set = timelineReducer(added, {
      type: 'video-overlay-spotlights-set',
      id: 'ov1',
      spotlights: [region({ shape: 'oval' })],
    })
    expect(set.videoOverlays?.[0].spotlights).toEqual([region({ shape: 'oval' })])
    const cleared = timelineReducer(set, {
      type: 'video-overlay-spotlights-set',
      id: 'ov1',
      spotlights: [],
    })
    expect(cleared.videoOverlays?.[0]).not.toHaveProperty('spotlights')
  })

  it('Duplicate carries the regions onto the copy, and Paste settings carries them across', () => {
    const base = timelineReducer(stateOf(['e1'], ['e2']), {
      type: 'entry-spotlights-set',
      id: 'e1',
      spotlights: [region({ shape: 'oval', dim: 0.8 })],
    })
    const duplicated = timelineReducer(base, {
      type: 'element-duplicated',
      kind: 'entry',
      id: 'e1',
      newId: 'e1-copy',
    })
    expect(duplicated.entries[1].spotlights).toEqual([region({ shape: 'oval', dim: 0.8 })])
    // The settings clipboard (#315) carries the group between elements.
    const copied = copyElementSettings('entry', base.entries[0])
    expect(copied?.spotlight?.spotlights).toEqual([region({ shape: 'oval', dim: 0.8 })])
    const pasted = timelineReducer(base, {
      type: 'settings-pasted',
      kind: 'entry',
      id: 'e2',
      settings: { spotlight: copied?.spotlight },
    })
    const target = pasted.entries.find((entry) => entry.id === 'e2')
    expect(target?.spotlights).toEqual([region({ shape: 'oval', dim: 0.8 })])
  })
})

describe('zooms on an overlay (#699)', () => {
  const overlay: VideoOverlay = {
    id: 'o1',
    clipId: 'c1',
    name: 'cam.webm',
    duration: 10,
    url: 'blob:cam',
    offset: 1,
    inPoint: 2,
    outPoint: 6,
    x: 0.5,
    y: 0.5,
    width: 0.4,
    height: 0.4,
  }
  const withOverlay: TimelineState = { ...emptyTimeline, videoOverlays: [overlay] }
  const spec: ZoomSpec = { start: 0.5, rampIn: 0.5, hold: 1, rampOut: 0.5, scale: 2, centerX: 0.75, centerY: 0.5 }
  const add = (state: TimelineState, id: string, zoom: ZoomSpec = spec) =>
    timelineReducer(state, { type: 'video-overlay-zoom-added', overlayId: 'o1', zoom: { ...zoom, id } })
  const zoomsOn = (state: TimelineState) => videoOverlaysOf(state)[0].zooms

  it('adds, updates and removes a zoom, and removing the last leaves no key', () => {
    const added = add(withOverlay, 'z1')
    expect(zoomsOn(added)).toEqual([{ ...spec, id: 'z1' }])
    const updated = timelineReducer(added, {
      type: 'video-overlay-zoom-updated',
      overlayId: 'o1',
      id: 'z1',
      zoom: { ...spec, scale: 3 },
    })
    expect(zoomsOn(updated)?.[0].scale).toBe(3)
    const removed = timelineReducer(updated, { type: 'video-overlay-zoom-removed', overlayId: 'o1', id: 'z1' })
    expect('zooms' in videoOverlaysOf(removed)[0]).toBe(false)
  })

  it('refuses a scale of 1, a taken id, and an unknown overlay as same-reference no-ops', () => {
    expect(add(withOverlay, 'z1', { ...spec, scale: 1 })).toBe(withOverlay)
    const added = add(withOverlay, 'z1')
    expect(add(added, 'z1', { ...spec, start: 3 })).toBe(added)
    expect(
      timelineReducer(withOverlay, {
        type: 'video-overlay-zoom-added',
        overlayId: 'nope',
        zoom: { ...spec, id: 'z1' },
      }),
    ).toBe(withOverlay)
  })

  it('clamps against the overlay window and the rectangle, and vetoes an add with no room left', () => {
    // The trimmed window is 4 s; a zoom placed past it is pulled back in, and
    // a centre too near the edge for 2x is pulled to 0.75.
    const clamped = add(withOverlay, 'z1', { ...spec, start: 3.5, hold: 3, centerX: 0.95 })
    const zoom = zoomsOn(clamped)?.[0]
    expect(zoom?.start).toBe(3.5)
    expect((zoom?.rampIn ?? 0) + (zoom?.hold ?? 0) + (zoom?.rampOut ?? 0)).toBeCloseTo(0.5)
    expect(zoom?.centerX).toBe(0.75)
    const full = add(withOverlay, 'z1', { ...spec, start: 0, rampIn: 0, hold: 4, rampOut: 0 })
    expect(add(full, 'z2')).toBe(full)
    // defaultZoomFor reads the same: nothing to offer once the window is full.
    expect(defaultZoomFor(zoomsOn(full) ?? [], effectiveDuration(overlay))).toBeNull()
  })

  it('re-clamps the zooms when the overlay is retrimmed shorter', () => {
    const added = add(withOverlay, 'z1', { ...spec, start: 2.5 })
    const retrimmed = timelineReducer(added, {
      type: 'video-overlay-updated',
      id: 'o1',
      placement: { offset: 1, inPoint: 2, outPoint: 4.5, x: 0.5, y: 0.5, width: 0.4, height: 0.4 },
    })
    const zoom = zoomsOn(retrimmed)?.[0]
    expect((zoom?.start ?? 0) + (zoom?.rampIn ?? 0) + (zoom?.hold ?? 0) + (zoom?.rampOut ?? 0)).toBeLessThanOrEqual(2.5)
  })

  it('removing an overlay that carries a zoom removes the zoom with it', () => {
    const added = add(withOverlay, 'z1')
    const removed = timelineReducer(added, { type: 'video-overlay-removed', id: 'o1' })
    expect(videoOverlaysOf(removed)).toEqual([])
    // Nothing is left anywhere: the sequence's zoom list never held it.
    expect(zoomsOf(removed)).toEqual([])
  })

  it('a duplicated overlay carries its own copy of the zooms, edited independently', () => {
    const added = add(withOverlay, 'z1')
    const duplicated = timelineReducer(added, {
      type: 'element-duplicated',
      kind: 'video-overlay',
      id: 'o1',
      newId: 'o2',
    })
    expect(videoOverlaysOf(duplicated)[1].zooms).toEqual([{ ...spec, id: 'z1' }])
    const edited = timelineReducer(duplicated, {
      type: 'video-overlay-zoom-updated',
      overlayId: 'o2',
      id: 'z1',
      zoom: { ...spec, scale: 4 },
    })
    expect(videoOverlaysOf(edited)[0].zooms?.[0].scale).toBe(2)
    expect(videoOverlaysOf(edited)[1].zooms?.[0].scale).toBe(4)
  })

  it('a zoom-free overlay keeps its reference through normalization', () => {
    const state = normalizedTimelineState([], [], [], [], [], [], [overlay])
    expect(videoOverlaysOf(state)[0]).toBe(overlay)
  })
})

describe('speed segments and pauses on an overlay (#700)', () => {
  // A 4 s trim (source 2 → 6) shown from sequence time 1.
  const overlay: VideoOverlay = {
    id: 'o1',
    clipId: 'c1',
    name: 'cam.webm',
    duration: 10,
    url: 'blob:cam',
    offset: 1,
    inPoint: 2,
    outPoint: 6,
    x: 0.5,
    y: 0.5,
    width: 0.4,
    height: 0.4,
  }
  const withOverlay: TimelineState = { ...emptyTimeline, videoOverlays: [overlay] }
  const speed: RemapSpec = { kind: 'speed', start: 1, end: 3, factor: 2 }
  const pause: RemapSpec = { kind: 'pause', at: 3, hold: 1 }
  const add = (state: TimelineState, id: string, remap: RemapSpec, overlayId = 'o1') =>
    timelineReducer(state, { type: 'video-overlay-remap-added', overlayId, remap: { ...remap, id } })
  const on = (state: TimelineState) => videoOverlaysOf(state)[0]
  const placementOf = ({ offset, inPoint, outPoint, x, y, width, height, fadeIn, fadeOut }: VideoOverlay) => ({
    offset,
    inPoint,
    outPoint,
    x,
    y,
    width,
    height,
    fadeIn,
    fadeOut,
  })

  it('a 2× segment over 2 s of a 4 s trim shows for 3 s, and a 1 s pause makes it 4 s', () => {
    const sped = add(withOverlay, 'r1', speed)
    expect(overlayOutputDuration(on(sped))).toBe(3)
    const paused = add(sped, 'r2', pause)
    expect(overlayOutputDuration(on(paused))).toBe(4)
    expect(overlayOutputDuration(overlay)).toBe(4) // remap-free: the trim itself
  })

  it("plays the source an entry's remap would, at every instant of the window", () => {
    const state = add(add(withOverlay, 'r1', speed), 'r2', pause)
    const remapped = on(state)
    const effects = [speed, pause]
    // Inside the segment, 0.5 s into it: 1 + 0.5 × 2 = 2 s into the trim.
    for (const into of [0, 0.5, 1, 1.25, 1.9, 2, 2.5, 2.99, 3, 3.5]) {
      const playback = videoOverlayPlaybackAt(remapped, overlay.offset + into)
      const entry = remapPlaybackAt(4, effects, into)
      expect(playback.shouldPlay, `at ${into}`).toBe(true)
      expect(playback.sourceTime, `at ${into}`).toBeCloseTo(overlay.inPoint + entry.sourceTime, 9)
      expect(playback.rate, `at ${into}`).toBe(entry.rate)
      expect(playback.holding, `at ${into}`).toBe(entry.hold !== null)
    }
    expect(videoOverlayPlaybackAt(remapped, 1 + 1.5)).toMatchObject({ sourceTime: 4, rate: 2, holding: false })
    // The pause holds source 3 s into the trim (5 s) from output 2 to 3.
    expect(videoOverlayPlaybackAt(remapped, 1 + 2.5)).toMatchObject({ sourceTime: 5, rate: 0, holding: true })
    // The window is half-open on its remapped end: 1 + 4.
    expect(videoOverlayPlaybackAt(remapped, 4.999).shouldPlay).toBe(true)
    expect(videoOverlayPlaybackAt(remapped, 5)).toMatchObject({ shouldPlay: false, sourceTime: 6 })
    expect(videoOverlayPlaybackAt(remapped, 0.5)).toMatchObject({ shouldPlay: false, sourceTime: 2 })
  })

  it('reads exactly as audioTrackPlaybackAt for a remap-free overlay', () => {
    for (const time of [0, 1, 2.5, 4.99, 5, 9]) {
      expect(videoOverlayPlaybackAt(overlay, time)).toEqual({
        ...audioTrackPlaybackAt(overlay, time),
        rate: 1,
        holding: false,
      })
    }
  })

  it('updates and removes an effect, and removing the last leaves no key', () => {
    const added = add(withOverlay, 'r1', speed)
    const updated = timelineReducer(added, {
      type: 'video-overlay-remap-updated',
      overlayId: 'o1',
      id: 'r1',
      remap: { ...speed, factor: 0.5 } as RemapSpec,
    })
    expect(on(updated).remaps).toEqual([{ ...speed, factor: 0.5, id: 'r1' }])
    // Re-committing what is stored is a same-reference no-op.
    expect(
      timelineReducer(updated, {
        type: 'video-overlay-remap-updated',
        overlayId: 'o1',
        id: 'r1',
        remap: { ...speed, factor: 0.5 } as RemapSpec,
      }),
    ).toBe(updated)
    const removed = timelineReducer(updated, { type: 'video-overlay-remap-removed', overlayId: 'o1', id: 'r1' })
    expect('remaps' in on(removed)).toBe(false)
  })

  it('refuses an image overlay, an invalid spec, a taken id, an unknown overlay, and a segment with no room', () => {
    const image: VideoOverlay = { ...overlay, id: 'i1', kind: 'image', duration: 5, inPoint: 0, outPoint: 5 }
    const withImage: TimelineState = { ...emptyTimeline, videoOverlays: [image] }
    expect(add(withImage, 'r1', speed, 'i1')).toBe(withImage)
    expect(add(withOverlay, 'r1', { ...speed, factor: 0 } as RemapSpec)).toBe(withOverlay)
    expect(add(withOverlay, 'r1', speed, 'nope')).toBe(withOverlay)
    const added = add(withOverlay, 'r1', { kind: 'speed', start: 0, end: 4, factor: 2 })
    expect(add(added, 'r1', pause)).toBe(added)
    // The first segment covers the whole trim: a second collapses, so it is vetoed.
    expect(add(added, 'r2', speed)).toBe(added)
  })

  it('a retrim re-clamps the effects, and the fades ramp over the remapped window', () => {
    const slowed = add(withOverlay, 'r1', { kind: 'speed', start: 0, end: 4, factor: 0.5 })
    // At 0.5× the 4 s trim shows for 8 s: a 6 s fade-in fits it.
    const faded = timelineReducer(slowed, {
      type: 'video-overlay-updated',
      id: 'o1',
      placement: { ...placementOf(on(slowed)), fadeIn: 6 },
    })
    expect(on(faded).fadeIn).toBe(6)
    // Trimming the out point to 4 s (a 2 s trim) clamps the segment to
    // [0, 2] — 4 s on screen — and the fade-in with it.
    const trimmed = timelineReducer(faded, {
      type: 'video-overlay-updated',
      id: 'o1',
      placement: { ...placementOf(on(faded)), outPoint: 4 },
    })
    expect(on(trimmed).remaps).toEqual([{ kind: 'speed', start: 0, end: 2, factor: 0.5, id: 'r1' }])
    expect(on(trimmed).fadeIn).toBe(4)
  })

  it('a duplicate carries the effects and starts where the original leaves the screen', () => {
    const state = add(withOverlay, 'r1', speed)
    const duplicated = timelineReducer(state, {
      type: 'element-duplicated',
      kind: 'video-overlay',
      id: 'o1',
      newId: 'o2',
    })
    const copy = videoOverlaysOf(duplicated)[1]
    expect(copy.remaps).toEqual(on(state).remaps)
    expect(copy.offset).toBe(1 + 3)
  })
})

describe('picture effects on entries (#862)', () => {
  const effectSpec = (overrides: Partial<PictureEffectSpec> = {}): PictureEffectSpec => ({
    start: 1,
    end: 3,
    params: { strength: 0.6 },
    ...overrides,
  })
  const effect = (
    id: string,
    entryId: string,
    overrides: Partial<PictureEffectSpec> = {},
    type = 'vignette',
  ): PictureEffect => ({ id, entryId, type, ...effectSpec(overrides) })
  const addEffect = (state: TimelineState, value: PictureEffect) =>
    timelineReducer(state, { type: 'picture-effect-added', effect: value })
  const updateEffect = (state: TimelineState, id: string, overrides: Partial<PictureEffectSpec> = {}) =>
    timelineReducer(state, { type: 'picture-effect-updated', id, effect: effectSpec(overrides) })
  const windows = (state: TimelineState, entryId: string) =>
    pictureEffectsForEntry(state, entryId).map(({ id, start, end }) => [id, start, end])

  describe('picture-effect-added', () => {
    it('stores an effect on an existing entry, its type and parameters as given', () => {
      const state = addEffect(stateOf(['a']), effect('p1', 'a'))
      expect(pictureEffectsOf(state)).toEqual([effect('p1', 'a')])
    })

    it('keeps overlapping windows on one entry, sorted by start: effects stack', () => {
      let state = addEffect(stateOf(['a']), effect('blur', 'a', { start: 2, end: 6 }, 'blur'))
      state = addEffect(state, effect('vig', 'a', { start: 1, end: 4 }))
      expect(windows(state, 'a')).toEqual([
        ['vig', 1, 4],
        ['blur', 2, 6],
      ])
    })

    it('rejects an unknown entry, a duplicate id, an empty type and a malformed spec', () => {
      const state = addEffect(stateOf(['a'], ['b']), effect('p1', 'a'))
      expect(addEffect(state, effect('p2', 'ghost'))).toBe(state)
      expect(addEffect(state, effect('p1', 'b'))).toBe(state)
      expect(addEffect(state, effect('p2', 'a', {}, ''))).toBe(state)
      expect(addEffect(state, effect('p2', 'a', { start: 3, end: 3 }))).toBe(state)
      expect(addEffect(state, effect('p2', 'a', { start: 3, end: 1 }))).toBe(state)
      expect(addEffect(state, effect('p2', 'a', { end: Number.POSITIVE_INFINITY }))).toBe(state)
      expect(addEffect(state, effect('p2', 'a', { params: { strength: Number.NaN } }))).toBe(state)
    })

    it('clamps an over-long window into the trimmed range, and vetoes one that starts past it', () => {
      // Entry a plays 4 s (trim 2..6), so a window is clamped into [0, 4].
      const state = stateOf(['a', 10, 2, 6])
      expect(windows(addEffect(state, effect('p1', 'a', { start: 1, end: 9 })), 'a')).toEqual([['p1', 1, 4]])
      expect(addEffect(state, effect('p1', 'a', { start: 4, end: 9 }))).toBe(state)
    })
  })

  describe('picture-effect-updated', () => {
    it('replaces one effect’s window and parameters, keeping its id, entry and type', () => {
      let state = addEffect(stateOf(['a']), effect('p1', 'a'))
      state = addEffect(state, effect('p2', 'a', { start: 5, end: 7 }, 'blur'))
      const sibling = pictureEffectsOf(state)[1]
      const updated = updateEffect(state, 'p1', { start: 0.5, end: 2, params: { strength: 0.9 } })
      expect(pictureEffectsOf(updated)[0]).toEqual(
        effect('p1', 'a', { start: 0.5, end: 2, params: { strength: 0.9 } }),
      )
      expect(pictureEffectsOf(updated)[1]).toBe(sibling)
    })

    it('re-sorts the entry’s effects when an edit moves a start past a sibling', () => {
      let state = addEffect(stateOf(['a']), effect('p1', 'a', { start: 1, end: 3 }))
      state = addEffect(state, effect('p2', 'a', { start: 2, end: 4 }))
      expect(windows(updateEffect(state, 'p1', { start: 5, end: 6 }), 'a')).toEqual([
        ['p2', 2, 4],
        ['p1', 5, 6],
      ])
    })

    it('rejects an unknown id and a malformed spec', () => {
      const state = addEffect(stateOf(['a']), effect('p1', 'a'))
      expect(updateEffect(state, 'ghost')).toBe(state)
      expect(updateEffect(state, 'p1', { start: 2, end: 1 })).toBe(state)
      expect(updateEffect(state, 'p1', { params: { strength: Number.NaN } })).toBe(state)
    })

    it('is a no-op (same reference) when the clamp lands on what is already stored', () => {
      const state = addEffect(stateOf(['a', 4]), effect('p1', 'a', { start: 1, end: 4 }))
      // An end of 9 clamps to the entry's 4 s, which is already stored.
      expect(updateEffect(state, 'p1', { start: 1, end: 9 })).toBe(state)
      // Equal parameters in a fresh object are no change either.
      expect(updateEffect(state, 'p1', { start: 1, end: 4, params: { strength: 0.6 } })).toBe(state)
    })
  })

  describe('picture-effect-removed', () => {
    it('removes one effect by id, and the key goes with the last one', () => {
      let state = addEffect(stateOf(['a']), effect('p1', 'a'))
      state = addEffect(state, effect('p2', 'a', {}, 'blur'))
      const one = timelineReducer(state, { type: 'picture-effect-removed', id: 'p1' })
      expect(pictureEffectsOf(one).map(({ id }) => id)).toEqual(['p2'])
      expect(timelineReducer(one, { type: 'picture-effect-removed', id: 'p1' })).toBe(one)
      const none = timelineReducer(one, { type: 'picture-effect-removed', id: 'p2' })
      expect(none).not.toHaveProperty('pictureEffects')
    })
  })

  describe('across entry edits', () => {
    it('drops an entry’s effects with the entry, keeping the others', () => {
      let state = addEffect(stateOf(['a'], ['b']), effect('p1', 'a'))
      state = addEffect(state, effect('p2', 'b'))
      const removed = timelineReducer(state, { type: 'entry-removed', id: 'a' })
      expect(pictureEffectsOf(removed).map(({ id }) => id)).toEqual(['p2'])
    })

    it('re-clamps a window when a retrim shrinks the entry, collapsing it rather than dropping it', () => {
      // The window keeps its offset into the trimmed range, as a zoom's does.
      let state = addEffect(stateOf(['a']), effect('p1', 'a', { start: 2, end: 6 }))
      state = timelineReducer(state, { type: 'entry-trimmed', id: 'a', inPoint: 0, outPoint: 4 })
      expect(windows(state, 'a')).toEqual([['p1', 2, 4]])
      state = timelineReducer(state, { type: 'entry-trimmed', id: 'a', inPoint: 0, outPoint: 1 })
      expect(windows(state, 'a')).toEqual([['p1', 1, 1]])
    })

    it('keeps an effect with its entry through a move, in entry order', () => {
      let state = addEffect(stateOf(['a'], ['b']), effect('pa', 'a'))
      state = addEffect(state, effect('pb', 'b'))
      state = timelineReducer(state, { type: 'entry-moved', id: 'a', direction: 'down' })
      expect(pictureEffectsOf(state).map(({ id, entryId }) => [id, entryId])).toEqual([
        ['pb', 'b'],
        ['pa', 'a'],
      ])
    })

    it('leaves an effect-free state without the key through every edit', () => {
      let state = timelineReducer(stateOf(['a'], ['b']), { type: 'entry-trimmed', id: 'a', inPoint: 1, outPoint: 5 })
      state = timelineReducer(state, { type: 'entry-moved', id: 'a', direction: 'down' })
      expect(state).not.toHaveProperty('pictureEffects')
    })

    it('normalizes a state built outside the reducer: unknown entries dropped, windows clamped and sorted', () => {
      const state = normalizedTimelineState(
        stateOf(['a', 4]).entries,
        [],
        [],
        [],
        [],
        [],
        [],
        undefined,
        undefined,
        [],
        [],
        [effect('p2', 'a', { start: 2, end: 9 }), effect('p1', 'a', { start: 0, end: 1 }), effect('p3', 'ghost')],
      )
      expect(windows(state, 'a')).toEqual([
        ['p1', 0, 1],
        ['p2', 2, 4],
      ])
      expect(pictureEffectsOf(state)).toHaveLength(2)
    })
  })

  describe('edits that re-key or re-time an entry (step 2b)', () => {
    const split = (state: TimelineState, id: string, atSourceTime: number, newEntryId = 'a2') =>
      timelineReducer(state, { type: 'entry-split', id, atSourceTime, newEntryId })
    const placed = (state: TimelineState) =>
      pictureEffectsOf(state).map(({ id, entryId, type, start, end, params }) => [id, entryId, type, start, end, params])

    it('splits as a speed segment does: before stays, after moves, one across the cut becomes two', () => {
      let state = addEffect(stateOf(['a']), effect('before', 'a', { start: 0.5, end: 2 }))
      state = addEffect(state, effect('across', 'a', { start: 3, end: 6, params: { amount: 8 } }, 'blur'))
      state = addEffect(state, effect('after', 'a', { start: 7, end: 9 }))
      const cut = split(state, 'a', 4)
      expect(placed(cut)).toEqual([
        ['before', 'a', 'vignette', 0.5, 2, { strength: 0.6 }],
        ['across', 'a', 'blur', 3, 4, { amount: 8 }],
        // The second half's piece: a fresh id from the new entry's, the same
        // type and parameters, from the half's first instant.
        ['a2:across', 'a2', 'blur', 0, 2, { amount: 8 }],
        // Moved whole, so it keeps its id; re-anchored to the second half.
        ['after', 'a2', 'vignette', 3, 5, { strength: 0.6 }],
      ])
      // Together the pieces cover exactly the source the one effect did.
      expect(cut.entries.map(({ id, inPoint, outPoint }) => [id, inPoint, outPoint])).toEqual([
        ['a', 0, 4],
        ['a2', 4, 10],
      ])
    })

    it('keeps a window ending on the cut whole on the first half, and moves one starting on it', () => {
      let state = addEffect(stateOf(['a']), effect('ends', 'a', { start: 1, end: 4 }))
      state = addEffect(state, effect('starts', 'a', { start: 4, end: 6 }))
      expect(placed(split(state, 'a', 4)).map(([id, entryId, , start, end]) => [id, entryId, start, end])).toEqual([
        ['ends', 'a', 1, 4],
        ['starts', 'a2', 0, 2],
      ])
    })

    it('cuts in the trimmed range’s seconds, not the source’s', () => {
      // Trim 2..8: the razor at source 5 is 3 s into the window's space.
      const state = addEffect(stateOf(['a', 10, 2, 8]), effect('p1', 'a', { start: 1, end: 5 }))
      expect(windows(split(state, 'a', 5), 'a')).toEqual([['p1', 1, 3]])
      expect(windows(split(state, 'a', 5), 'a2')).toEqual([['a2:p1', 0, 2]])
    })

    it('leaves other entries’ effects alone, by reference', () => {
      let state = addEffect(stateOf(['a'], ['b']), effect('pa', 'a'))
      state = addEffect(state, effect('pb', 'b'))
      const other = pictureEffectsOf(state)[1]
      expect(pictureEffectsOf(split(state, 'a', 2)).find(({ id }) => id === 'pb')).toBe(other)
    })

    it('Cut out marked range keeps the head’s and tail’s parts and drops the middle’s (#827)', () => {
      // One 10 s entry, a window across the whole of 1..9 s, and the range
      // 3..5 s cut out: the head keeps 1..3, the tail keeps what was 5..9.
      const state = addEffect(stateOf(['a']), effect('p1', 'a', { start: 1, end: 9 }))
      const cut = timelineReducer(state, { type: 'range-cut', from: 3, to: 5, newEntryIds: ['mid', 'tail'] })
      expect(order(cut)).toEqual(['a', 'tail'])
      expect(placed(cut).map(([id, entryId, , start, end]) => [id, entryId, start, end])).toEqual([
        ['p1', 'a', 1, 3],
        ['tail:p1', 'tail', 0, 4],
      ])
    })

    it('Duplicate copies the entry’s effects under ids derived from the copy’s', () => {
      let state = addEffect(stateOf(['a'], ['b']), effect('p1', 'a', { start: 1, end: 2 }))
      state = addEffect(state, effect('p2', 'a', { start: 3, end: 5 }, 'blur'))
      state = addEffect(state, effect('pb', 'b'))
      const duplicated = timelineReducer(state, { type: 'element-duplicated', kind: 'entry', id: 'a', newId: 'c' })
      expect(order(duplicated)).toEqual(['a', 'c', 'b'])
      expect(placed(duplicated)).toEqual([
        ['p1', 'a', 'vignette', 1, 2, { strength: 0.6 }],
        ['p2', 'a', 'blur', 3, 5, { strength: 0.6 }],
        ['c:p1', 'c', 'vignette', 1, 2, { strength: 0.6 }],
        ['c:p2', 'c', 'blur', 3, 5, { strength: 0.6 }],
        ['pb', 'b', 'vignette', 1, 3, { strength: 0.6 }],
      ])
    })

    it('undo restores the one effect a split divided', () => {
      let history = { ...emptyTimelineHistory, present: addEffect(stateOf(['a']), effect('p1', 'a', { start: 1, end: 6 })) }
      history = timelineHistoryReducer(history, { type: 'entry-split', id: 'a', atSourceTime: 4, newEntryId: 'a2' })
      expect(pictureEffectsOf(history.present)).toHaveLength(2)
      history = timelineHistoryReducer(history, { type: 'edit-undone' })
      expect(placed(history.present)).toEqual([['p1', 'a', 'vignette', 1, 6, { strength: 0.6 }]])
    })
  })

  it('undo and redo step through add, edit and remove, one step each', () => {
    const dispatch = (history: typeof emptyTimelineHistory, action: Parameters<typeof timelineHistoryReducer>[1]) =>
      timelineHistoryReducer(history, action)
    let history = { ...emptyTimelineHistory, present: stateOf(['a']) }
    history = dispatch(history, { type: 'picture-effect-added', effect: effect('p1', 'a') })
    history = dispatch(history, { type: 'picture-effect-updated', id: 'p1', effect: effectSpec({ end: 5 }) })
    history = dispatch(history, { type: 'picture-effect-removed', id: 'p1' })
    expect(pictureEffectsOf(history.present)).toEqual([])
    history = dispatch(history, { type: 'edit-undone' })
    expect(windows(history.present, 'a')).toEqual([['p1', 1, 5]])
    history = dispatch(history, { type: 'edit-undone' })
    expect(windows(history.present, 'a')).toEqual([['p1', 1, 3]])
    history = dispatch(history, { type: 'edit-undone' })
    expect(pictureEffectsOf(history.present)).toEqual([])
    history = dispatch(history, { type: 'edit-redone' })
    history = dispatch(history, { type: 'edit-redone' })
    expect(windows(history.present, 'a')).toEqual([['p1', 1, 5]])
  })
})

describe('volume changes on a video entry (#1026)', () => {
  // A 30 s clip trimmed to source 2..22: a 20 s trimmed range.
  const base = (): TimelineState => stateOf(['e1', 30, 2, 22], ['e2', 10])
  const add = (state: TimelineState, id: string, start: number, length: number, level: number, entryId = 'e1') =>
    timelineReducer(state, { type: 'entry-volume-change-added', entryId, change: { id, start, length, level } })
  const changesOf = (state: TimelineState, entryId = 'e1') =>
    (state.entries.find((entry) => entry.id === entryId)?.volumeChanges ?? []).map(({ id, start, length, level }) => [
      id,
      start,
      length,
      level,
    ])

  it('adds a change, normalized against the entry’s trimmed range, as one action', () => {
    const state = add(add(base(), 'v2', 10, 2, 1.6), 'v1', 3, 4, 0.2)
    expect(changesOf(state)).toEqual([
      ['v1', 3, 4, 0.2],
      ['v2', 10, 2, 1.6],
    ])
    expect(state.entries[1]).not.toHaveProperty('volumeChanges')
  })

  it('refuses an add with a taken or empty id, a non-finite field, an unknown entry, no room left, or on a still', () => {
    const state = add(base(), 'v1', 0, 20, 0.5)
    expect(add(state, 'v1', 0, 1, 0.5)).toBe(state)
    expect(add(state, '', 0, 1, 0.5, 'e2')).toBe(state)
    expect(add(state, 'v9', Number.NaN, 1, 0.5, 'e2')).toBe(state)
    expect(add(state, 'v9', 0, 1, 0.5, 'nope')).toBe(state)
    // The range is full: the new change would collapse to nothing.
    expect(add(state, 'v2', 5, 1, 0.5)).toBe(state)
    const still = timelineReducer(emptyTimeline, {
      type: 'entry-added',
      entry: entryFromClip(clip({ id: 'img-1', name: 'logo.png', duration: 0, kind: 'image' }), 'still'),
    })
    expect(add(still, 'v1', 0, 1, 0.5, 'still')).toBe(still)
  })

  it('updates a change, clamping it, and an update clamped back to what is stored is a no-op', () => {
    const state = add(base(), 'v1', 3, 4, 0.2)
    const update = (change: { start: number; length: number; level: number }, id = 'v1') =>
      timelineReducer(state, { type: 'entry-volume-change-updated', entryId: 'e1', id, change })
    expect(changesOf(update({ start: 18, length: 9, level: 9 }))).toEqual([['v1', 18, 2, 4]])
    expect(update({ start: 3, length: 4, level: 0.2 })).toBe(state)
    expect(update({ start: 1, length: 1, level: 1 }, 'nope')).toBe(state)
  })

  it('removes a change, and removing the last one removes the key', () => {
    const state = add(add(base(), 'v1', 3, 4, 0.2), 'v2', 10, 2, 0.5)
    const remove = (from: TimelineState, id: string) =>
      timelineReducer(from, { type: 'entry-volume-change-removed', entryId: 'e1', id })
    expect(changesOf(remove(state, 'v1'))).toEqual([['v2', 10, 2, 0.5]])
    expect(remove(remove(state, 'v1'), 'v2').entries[0]).not.toHaveProperty('volumeChanges')
    expect(remove(state, 'nope')).toBe(state)
  })

  it('a retrim keeps each change the same time after In, and collapses what no longer fits, keeping it (#1013)', () => {
    const state = add(add(base(), 'v1', 3, 4, 0.2), 'v2', 15, 3, 0.5)
    const trimmed = timelineReducer(state, { type: 'entry-trimmed', id: 'e1', inPoint: 5, outPoint: 21 })
    // The range is now 16 s long: v1 keeps 3..7 after the new In, v2 (15..18) is cut to 15..16.
    expect(changesOf(trimmed)).toEqual([
      ['v1', 3, 4, 0.2],
      ['v2', 15, 1, 0.5],
    ])
    const shorter = timelineReducer(state, { type: 'entry-trimmed', id: 'e1', inPoint: 2, outPoint: 14 })
    expect(changesOf(shorter)).toEqual([
      ['v1', 3, 4, 0.2],
      ['v2', 12, 0, 0.5],
    ])
  })

  it('a change-free entry keeps its shape through a retrim, and normalization drops a list found on a still', () => {
    const trimmed = timelineReducer(base(), { type: 'entry-trimmed', id: 'e1', inPoint: 3, outPoint: 9 })
    expect(trimmed.entries[0]).not.toHaveProperty('volumeChanges')
    const opened = normalizedTimelineState(
      [
        {
          ...entryFromClip(clip({ id: 'img-1', name: 'logo.png', duration: 0, kind: 'image' }), 'still'),
          volumeChanges: [{ id: 'v1', start: 0, length: 1, level: 0.5 }],
        },
      ],
      [],
      [],
    )
    expect(opened.entries[0]).not.toHaveProperty('volumeChanges')
  })

  it('removing the entry removes its changes, and Duplicate carries them', () => {
    const state = add(base(), 'v1', 3, 4, 0.2)
    expect(timelineReducer(state, { type: 'entry-removed', id: 'e1' }).entries.some((entry) => entry.volumeChanges)).toBe(
      false,
    )
    const duplicated = timelineReducer(state, { type: 'element-duplicated', kind: 'entry', id: 'e1', newId: 'dup' })
    expect(changesOf(duplicated, 'dup')).toEqual([['v1', 3, 4, 0.2]])
  })

  it('Split at playhead divides them where the first half ends, a change across the cut becoming two (#190)', () => {
    const state = add(add(base(), 'v1', 3, 4, 0.2), 'v2', 10, 2, 0.5)
    // Source 7 is 5 s into the trimmed range, inside v1.
    const split = timelineReducer(state, { type: 'entry-split', id: 'e1', atSourceTime: 7, newEntryId: 'e1b' })
    expect(changesOf(split, 'e1')).toEqual([['v1', 3, 2, 0.2]])
    expect(changesOf(split, 'e1b')).toEqual([
      ['v1', 0, 2, 0.2],
      ['v2', 5, 2, 0.5],
    ])
    // A cut after every change leaves the second half with no key at all.
    const late = timelineReducer(state, { type: 'entry-split', id: 'e1', atSourceTime: 20, newEntryId: 'e1b' })
    expect(changesOf(late, 'e1')).toEqual([
      ['v1', 3, 4, 0.2],
      ['v2', 10, 2, 0.5],
    ])
    expect(late.entries[1]).not.toHaveProperty('volumeChanges')
  })

  it('Cut out marked range, and so the entry’s Cut…, cut them with the entry by the razor (#823, #827)', () => {
    const state = add(add(base(), 'v1', 3, 4, 0.2), 'v2', 10, 2, 0.5)
    // e1 plays sequence 0..20 as trimmed-range seconds 0..20. Cutting 5..11
    // takes the end of v1 and the start of v2 out with the sound.
    const cut = timelineReducer(state, { type: 'range-cut', from: 5, to: 11, newEntryIds: ['mid', 'tail'] })
    expect(cut.entries.map((entry) => entry.id)).toEqual(['e1', 'tail', 'e2'])
    expect(changesOf(cut, 'e1')).toEqual([['v1', 3, 2, 0.2]])
    expect(changesOf(cut, 'tail')).toEqual([['v2', 0, 1, 0.5]])
  })
})

describe('volume changes on an audio track (#1025)', () => {
  // A 30 s music clip trimmed to source 2..22: a 20 s window at sequence 1.
  const music = (): AudioTrack => ({
    ...audioTrackFromClip(clip({ id: 'c-m', kind: 'audio', name: 'm.mp3', duration: 30 }), 't1'),
    offset: 1,
    inPoint: 2,
    outPoint: 22,
  })
  const withMusic = (base: TimelineState = emptyTimeline, track: AudioTrack = music()) =>
    timelineReducer(base, { type: 'audio-track-added', track })
  const add = (state: TimelineState, id: string, start: number, length: number, level: number) =>
    timelineReducer(state, {
      type: 'audio-track-volume-change-added',
      trackId: 't1',
      change: { id, start, length, level },
    })
  const changesOf = (state: TimelineState, trackId = 't1') =>
    (audioTracksOf(state).find((track) => track.id === trackId)?.volumeChanges ?? []).map(
      ({ id, start, length, level }) => [id, start, length, level],
    )

  it('adds a change, normalized against the track’s trimmed window, as one action', () => {
    const state = add(add(withMusic(), 'v2', 10, 2, 1.6), 'v1', 3, 4, 0.2)
    expect(changesOf(state)).toEqual([
      ['v1', 3, 4, 0.2],
      ['v2', 10, 2, 1.6],
    ])
  })

  it('refuses an add with a taken or empty id, a non-finite field, an unknown track, or no room left', () => {
    const state = add(withMusic(), 'v1', 0, 20, 0.5)
    expect(add(state, 'v1', 0, 1, 0.5)).toBe(state)
    expect(add(state, '', 0, 1, 0.5)).toBe(state)
    expect(add(withMusic(), 'v1', Number.NaN, 1, 0.5)).toEqual(withMusic())
    expect(
      timelineReducer(state, {
        type: 'audio-track-volume-change-added',
        trackId: 'nope',
        change: { id: 'v9', start: 0, length: 1, level: 0.5 },
      }),
    ).toBe(state)
    // The window is full: the new change would collapse to nothing.
    expect(add(state, 'v2', 5, 1, 0.5)).toBe(state)
  })

  it('updates a change, clamping it, and an update clamped back to what is stored is a no-op', () => {
    const state = add(withMusic(), 'v1', 3, 4, 0.2)
    const update = (change: { start: number; length: number; level: number }) =>
      timelineReducer(state, { type: 'audio-track-volume-change-updated', trackId: 't1', id: 'v1', change })
    expect(changesOf(update({ start: 18, length: 9, level: 9 }))).toEqual([['v1', 18, 2, 4]])
    expect(update({ start: 3, length: 4, level: 0.2 })).toBe(state)
    expect(
      timelineReducer(state, {
        type: 'audio-track-volume-change-updated',
        trackId: 't1',
        id: 'nope',
        change: { start: 1, length: 1, level: 1 },
      }),
    ).toBe(state)
  })

  it('removes a change, and removing the last one removes the key', () => {
    const state = add(add(withMusic(), 'v1', 3, 4, 0.2), 'v2', 10, 2, 0.5)
    const remove = (from: TimelineState, id: string) =>
      timelineReducer(from, { type: 'audio-track-volume-change-removed', trackId: 't1', id })
    expect(changesOf(remove(state, 'v1'))).toEqual([['v2', 10, 2, 0.5]])
    expect(audioTracksOf(remove(remove(state, 'v1'), 'v2'))[0]).not.toHaveProperty('volumeChanges')
    expect(remove(state, 'nope')).toBe(state)
  })

  it('a retrim that shortens the window past a change collapses it to zero length and keeps it', () => {
    const state = add(withMusic(), 'v1', 15, 3, 0.2)
    const trimmed = timelineReducer(state, { type: 'audio-track-trimmed', id: 't1', inPoint: 2, outPoint: 14 })
    expect(changesOf(trimmed)).toEqual([['v1', 12, 0, 0.2]])
  })

  it('a change-free track keeps its shape through every edit', () => {
    const trimmed = timelineReducer(withMusic(), { type: 'audio-track-trimmed', id: 't1', inPoint: 3, outPoint: 9 })
    expect(audioTracksOf(trimmed)[0]).not.toHaveProperty('volumeChanges')
  })

  it('Duplicate carries the changes', () => {
    const state = add(withMusic(), 'v1', 3, 4, 0.2)
    const duplicated = timelineReducer(state, { type: 'element-duplicated', kind: 'audio-track', id: 't1', newId: 'dup' })
    expect(changesOf(duplicated, 'dup')).toEqual([['v1', 3, 4, 0.2]])
  })

  it('Split… divides them where the first part ends, a change across the point becoming two (#826)', () => {
    const state = add(add(withMusic(), 'v1', 3, 4, 0.2), 'v2', 10, 2, 0.5)
    // Source 7 is 5 s into the trimmed range, inside v1.
    const split = timelineReducer(state, {
      type: 'element-split',
      kind: 'audio-track',
      id: 't1',
      atSourceTime: 7,
      newId: 't2',
    })
    expect(changesOf(split, 't1')).toEqual([['v1', 3, 2, 0.2]])
    expect(changesOf(split, 't2')).toEqual([
      ['v1', 0, 2, 0.2],
      ['v2', 5, 2, 0.5],
    ])
  })

  it('Cut… divides them between the head and the tail and drops the part inside the cut (#828)', () => {
    const state = add(add(withMusic(), 'v1', 3, 4, 0.2), 'v2', 10, 2, 0.5)
    // Cut source 7..13: trimmed-range seconds 5..11, through the end of v1 and into v2.
    const cut = timelineReducer(state, { type: 'element-cut', kind: 'audio-track', id: 't1', from: 7, to: 13, newId: 't2' })
    expect(changesOf(cut, 't1')).toEqual([['v1', 3, 2, 0.2]])
    expect(changesOf(cut, 't2')).toEqual([['v2', 0, 1, 0.5]])
  })

  it('Cut out marked range moves the changes with a track it shortens at the head (#823)', () => {
    // A 20 s sequence; the track's window is sequence 1..21. Cutting 0..3
    // takes the track's first 2 s: its In moves 2 s later, so a change 5 s
    // in is 3 s in afterwards, still on the same sound.
    const base = stateOf(['a', 20])
    const state = add(withMusic(base), 'v1', 5, 2, 0.2)
    const cut = timelineReducer(state, { type: 'range-cut', from: 0, to: 3, newEntryIds: ['mid', 'tail'] })
    const track = audioTracksOf(cut)[0]
    expect([track.offset, track.inPoint]).toEqual([0, 4])
    expect(changesOf(cut)).toEqual([['v1', 3, 2, 0.2]])
  })
})

describe('volume changes on a video overlay (#1027)', () => {
  // A 30 s clip trimmed to source 2..22: a 20 s window at sequence 1.
  const cam = (): VideoOverlay => ({
    ...videoOverlayFromClip(clip({ id: 'c-cam', name: 'cam.webm', duration: 30 }), 'o1'),
    offset: 1,
    inPoint: 2,
    outPoint: 22,
  })
  const withCam = (base: TimelineState = emptyTimeline, overlay: VideoOverlay = cam()) =>
    timelineReducer(base, { type: 'video-overlay-added', overlay })
  const add = (state: TimelineState, id: string, start: number, length: number, level: number, overlayId = 'o1') =>
    timelineReducer(state, {
      type: 'video-overlay-volume-change-added',
      overlayId,
      change: { id, start, length, level },
    })
  const changesOf = (state: TimelineState, overlayId = 'o1') =>
    (videoOverlaysOf(state).find((overlay) => overlay.id === overlayId)?.volumeChanges ?? []).map(
      ({ id, start, length, level }) => [id, start, length, level],
    )
  const image = (): VideoOverlay => ({
    ...cam(),
    id: 'i1',
    kind: 'image',
    clipId: 'c-logo',
    name: 'logo.png',
    duration: 5,
    inPoint: 0,
    outPoint: 5,
  })

  it('adds a change, normalized against the overlay’s trimmed range, as one action', () => {
    const state = add(add(withCam(), 'v2', 10, 2, 1.6), 'v1', 3, 4, 0.2)
    expect(changesOf(state)).toEqual([
      ['v1', 3, 4, 0.2],
      ['v2', 10, 2, 1.6],
    ])
  })

  it('refuses an add with a taken or empty id, a non-finite field, an unknown overlay, no room left, or on an image', () => {
    const state = add(withCam(), 'v1', 0, 20, 0.5)
    expect(add(state, 'v1', 0, 1, 0.5)).toBe(state)
    expect(add(state, '', 0, 1, 0.5)).toBe(state)
    expect(add(state, 'v9', Number.NaN, 1, 0.5)).toBe(state)
    expect(add(state, 'v9', 0, 1, 0.5, 'nope')).toBe(state)
    // The range is full: the new change would collapse to nothing.
    expect(add(state, 'v2', 5, 1, 0.5)).toBe(state)
    const still = withCam(emptyTimeline, image())
    expect(add(still, 'v1', 0, 1, 0.5, 'i1')).toBe(still)
  })

  it('updates a change, clamping it, and an update clamped back to what is stored is a no-op', () => {
    const state = add(withCam(), 'v1', 3, 4, 0.2)
    const update = (change: { start: number; length: number; level: number }, id = 'v1') =>
      timelineReducer(state, { type: 'video-overlay-volume-change-updated', overlayId: 'o1', id, change })
    expect(changesOf(update({ start: 18, length: 9, level: 9 }))).toEqual([['v1', 18, 2, 4]])
    expect(update({ start: 3, length: 4, level: 0.2 })).toBe(state)
    expect(update({ start: 1, length: 1, level: 1 }, 'nope')).toBe(state)
    expect(update({ start: Number.NaN, length: 1, level: 1 })).toBe(state)
  })

  it('removes a change, and removing the last one removes the key', () => {
    const state = add(add(withCam(), 'v1', 3, 4, 0.2), 'v2', 10, 2, 0.5)
    const remove = (from: TimelineState, id: string) =>
      timelineReducer(from, { type: 'video-overlay-volume-change-removed', overlayId: 'o1', id })
    expect(changesOf(remove(state, 'v1'))).toEqual([['v2', 10, 2, 0.5]])
    expect(videoOverlaysOf(remove(remove(state, 'v1'), 'v2'))[0]).not.toHaveProperty('volumeChanges')
    expect(remove(state, 'nope')).toBe(state)
  })

  it('a retrim keeps each change the same time after In, and collapses what no longer fits, keeping it (#1013)', () => {
    const state = add(add(withCam(), 'v1', 3, 4, 0.2), 'v2', 15, 3, 0.5)
    const retrim = (inPoint: number, outPoint: number) => {
      const overlay = videoOverlaysOf(state)[0]
      return timelineReducer(state, {
        type: 'video-overlay-updated',
        id: 'o1',
        placement: { ...overlayPlacementOf(overlay), inPoint, outPoint },
      })
    }
    // The range is now 16 s long: v1 keeps 3..7 after the new In, v2 (15..18) is cut to 15..16.
    expect(changesOf(retrim(5, 21))).toEqual([
      ['v1', 3, 4, 0.2],
      ['v2', 15, 1, 0.5],
    ])
    expect(changesOf(retrim(2, 14))).toEqual([
      ['v1', 3, 4, 0.2],
      ['v2', 12, 0, 0.5],
    ])
  })

  it('stay on their source seconds when a speed segment is added before them', () => {
    const state = add(withCam(), 'v1', 10, 2, 0.2)
    const sped = timelineReducer(state, {
      type: 'video-overlay-remap-added',
      overlayId: 'o1',
      remap: { id: 's1', kind: 'speed', start: 0, end: 4, factor: 2 },
    })
    expect(videoOverlaysOf(sped)[0].remaps).toHaveLength(1)
    expect(changesOf(sped)).toEqual([['v1', 10, 2, 0.2]])
  })

  it('a change-free overlay keeps its shape, and normalization drops a list found on an image overlay', () => {
    const state = withCam()
    expect(videoOverlaysOf(state)[0]).not.toHaveProperty('volumeChanges')
    const opened = normalizedTimelineState([], [], [], [], [], [], [
      { ...image(), volumeChanges: [{ id: 'v1', start: 0, length: 1, level: 0.5 }] },
    ])
    expect(videoOverlaysOf(opened)[0]).not.toHaveProperty('volumeChanges')
  })

  it('removing the overlay removes its changes, and Duplicate carries them', () => {
    const state = add(withCam(), 'v1', 3, 4, 0.2)
    expect(videoOverlaysOf(timelineReducer(state, { type: 'video-overlay-removed', id: 'o1' }))).toEqual([])
    const duplicated = timelineReducer(state, { type: 'element-duplicated', kind: 'video-overlay', id: 'o1', newId: 'dup' })
    expect(changesOf(duplicated, 'dup')).toEqual([['v1', 3, 4, 0.2]])
  })

  it('Split… divides them at the split point on the overlay’s own clock, a change across it becoming two (#826)', () => {
    const state = add(add(withCam(), 'v1', 3, 4, 0.2), 'v2', 10, 2, 0.5)
    // Source 7 is 5 s into the trimmed range, inside v1.
    const split = timelineReducer(state, { type: 'element-split', kind: 'video-overlay', id: 'o1', atSourceTime: 7, newId: 'o2' })
    expect(changesOf(split, 'o1')).toEqual([['v1', 3, 2, 0.2]])
    expect(changesOf(split, 'o2')).toEqual([
      ['v1', 0, 2, 0.2],
      ['v2', 5, 2, 0.5],
    ])
    // A split after every change leaves the second part with no key at all.
    const late = timelineReducer(state, { type: 'element-split', kind: 'video-overlay', id: 'o1', atSourceTime: 20, newId: 'o2' })
    expect(changesOf(late, 'o1')).toEqual([
      ['v1', 3, 4, 0.2],
      ['v2', 10, 2, 0.5],
    ])
    expect(videoOverlaysOf(late)[1]).not.toHaveProperty('volumeChanges')
  })

  it('Split… on an overlay with a speed segment divides them in source seconds, not on-screen ones', () => {
    // 0..4 s of the trimmed range at 2× plays in 2 s on screen; a change at
    // 6..8 s splits at source 9, 7 s into the range, whatever the screen says.
    const state = timelineReducer(add(withCam(), 'v1', 6, 2, 0.2), {
      type: 'video-overlay-remap-added',
      overlayId: 'o1',
      remap: { id: 's1', kind: 'speed', start: 0, end: 4, factor: 2 },
    })
    const split = timelineReducer(state, { type: 'element-split', kind: 'video-overlay', id: 'o1', atSourceTime: 9, newId: 'o2' })
    expect(changesOf(split, 'o1')).toEqual([['v1', 6, 1, 0.2]])
    expect(changesOf(split, 'o2')).toEqual([['v1', 0, 1, 0.2]])
  })

  it('Cut… divides them between the head and the tail and drops the part inside the cut (#828)', () => {
    const state = add(add(add(withCam(), 'v1', 3, 4, 0.2), 'v2', 10, 2, 0.5), 'v3', 7.5, 1, 0.7)
    // Cut source 7..13: trimmed-range seconds 5..11, through the end of v1,
    // all of v3, and into v2.
    const cut = timelineReducer(state, { type: 'element-cut', kind: 'video-overlay', id: 'o1', from: 7, to: 13, newId: 'o2' })
    expect(changesOf(cut, 'o1')).toEqual([['v1', 3, 2, 0.2]])
    expect(changesOf(cut, 'o2')).toEqual([['v2', 0, 1, 0.5]])
  })

  it('Cut out marked range moves the changes with an overlay it shortens at the head, and cuts them at the tail (#823)', () => {
    // A 20 s sequence; the overlay's window is sequence 1..21. Cutting 0..3
    // takes the overlay's first 2 s: its In moves 2 s later, so a change 5 s
    // in is 3 s in afterwards, still on the same sound.
    const base = stateOf(['a', 20])
    const state = add(withCam(base), 'v1', 5, 2, 0.2)
    const head = timelineReducer(state, { type: 'range-cut', from: 0, to: 3, newEntryIds: ['mid', 'tail'] })
    const overlay = videoOverlaysOf(head)[0]
    expect([overlay.offset, overlay.inPoint]).toEqual([0, 4])
    expect(changesOf(head)).toEqual([['v1', 3, 2, 0.2]])
    // On a 30 s sequence, cutting 7..25 takes the overlay's tail from 6 s
    // in: the change at 5..7 keeps its first second, and v2 at 15..17 goes
    // with the cut rather than staying at length zero.
    const withLate = add(add(withCam(stateOf(['a', 30])), 'v1', 5, 2, 0.2), 'v2', 15, 2, 0.5)
    const tail = timelineReducer(withLate, { type: 'range-cut', from: 7, to: 25, newEntryIds: ['mid', 'tail'] })
    expect([videoOverlaysOf(tail)[0].inPoint, videoOverlaysOf(tail)[0].outPoint]).toEqual([2, 8])
    expect(changesOf(tail)).toEqual([['v1', 5, 1, 0.2]])
  })
})

describe('End with video on an audio track (#1040)', () => {
  // Two 10 s entries joined by a 1 s crossfade: the sequence is 19 s, not
  // the 20 s its trims add up to. The song is a 30 s clip from source 1,
  // starting 2 s into the video, so untrimmed it runs to 2 + 29 = 31 s.
  const sequence = (): TimelineState => ({ ...stateOf(['a'], ['b']), transitions: [crossfade('a', 'b', 1)] })
  const song = (overrides: Partial<AudioTrack> = {}): AudioTrack => ({
    ...audioTrackFromClip(clip({ id: 'c-m', kind: 'audio', name: 'm.mp3', duration: 30 }), 't1'),
    offset: 2,
    inPoint: 1,
    ...overrides,
  })
  const withSong = (overrides: Partial<AudioTrack> = {}, base: TimelineState = sequence()) =>
    timelineReducer(base, { type: 'audio-track-added', track: song(overrides) })
  const ended = (state: TimelineState) => timelineReducer(state, { type: 'audio-track-ended-with-video', id: 't1' })
  const trackOf = (state: TimelineState) => audioTracksOf(state)[0]

  it('sets Out so the track ends where the sequence does, counting the transition’s overlap', () => {
    const state = withSong()
    expect(totalDuration(state)).toBe(19)
    // In + (totalDuration − Starts at) = 1 + (19 − 2) = 18, not 1 + (20 − 2).
    expect(endWithVideoOutPoint(state, 't1')).toBe(18)
    const after = trackOf(ended(state))
    expect(after).toMatchObject({ offset: 2, inPoint: 1, outPoint: 18 })
    expect(after.offset + effectiveDuration(after)).toBe(totalDuration(state))
  })

  it('counts a speed segment on an entry too', () => {
    // Source 0..4 of entry a at 0.5× plays in 8 s: the sequence is 23 s.
    const slowed = { ...sequence(), remaps: [{ id: 'r1', entryId: 'a', kind: 'speed' as const, start: 0, end: 4, factor: 0.5 }] }
    const state = withSong({}, slowed)
    expect(totalDuration(state)).toBe(23)
    expect(trackOf(ended(state)).outPoint).toBe(22)
  })

  it(`raises Fade out to ${END_WITH_VIDEO_FADE_OUT} s, keeps a longer one, and leaves Fade in alone`, () => {
    expect(END_WITH_VIDEO_FADE_OUT).toBe(3)
    expect(trackOf(ended(withSong())).fadeOut).toBe(3)
    expect(trackOf(ended(withSong({ fadeIn: 2, fadeOut: 1 })))).toMatchObject({ fadeIn: 2, fadeOut: 3 })
    expect(trackOf(ended(withSong({ fadeIn: 2, fadeOut: 5 })))).toMatchObject({ fadeIn: 2, fadeOut: 5 })
  })

  it('clamps Fade out by clampTrackFades when Fade in and 3 s do not fit the new length', () => {
    // Starts at 17: the new length is 19 − 17 = 2 s. Fade in keeps its 1.5 s
    // and Fade out absorbs the shortfall: 0.5 s, not 3.
    const after = trackOf(ended(withSong({ offset: 17, fadeIn: 1.5 })))
    expect(effectiveDuration(after)).toBe(2)
    expect(after).toMatchObject({ fadeIn: 1.5, fadeOut: 0.5 })
  })

  it('is one undo step: a single Undo restores both the old Out and the old Fade out', () => {
    let history = { ...emptyTimelineHistory, present: withSong({ fadeOut: 1 }) }
    history = timelineHistoryReducer(history, { type: 'audio-track-ended-with-video', id: 't1' })
    expect(trackOf(history.present)).toMatchObject({ outPoint: 18, fadeOut: 3 })
    history = timelineHistoryReducer(history, { type: 'edit-undone' })
    expect(trackOf(history.present)).toMatchObject({ outPoint: 30, fadeOut: 1 })
  })

  it('has nothing to do when the track already ends at or before the sequence’s end, or starts at or after it', () => {
    // Ends exactly at 19: 2 + (18 − 1).
    const atEnd = withSong({ outPoint: 18 })
    // Ends at 10, well before.
    const before = withSong({ outPoint: 9 })
    // Starts at 19, where the sequence ends, and at 25, past it.
    const startsAtEnd = withSong({ offset: 19 })
    const startsAfter = withSong({ offset: 25 })
    // An empty sequence: every track ends at or after its 0 s end.
    const empty = withSong({}, emptyTimeline)
    for (const state of [atEnd, before, startsAtEnd, startsAfter, empty]) {
      expect(endWithVideoOutPoint(state, 't1')).toBeNull()
      expect(ended(state)).toBe(state)
    }
    expect(endWithVideoOutPoint(withSong(), 'ghost')).toBeNull()
    // Pressed twice, the second finds nothing left to trim.
    const once = ended(withSong())
    expect(ended(once)).toBe(once)
  })

  it('sweeps a volume change past the new Out as a trim does, and leaves Duck others on', () => {
    // The new length is 17 s. Change 1 at 4..6 s into the track fits; change
    // 3 at 15..18 s is shortened to 15..17; change 2 at 18..20 s starts past
    // the new end and collapses to length zero at it, kept so its row stays
    // (#1013).
    let state = withSong({ duck: true })
    for (const [id, start, length] of [
      ['v1', 4, 2],
      ['v3', 15, 3],
      ['v2', 18, 2],
    ] as const) {
      state = timelineReducer(state, {
        type: 'audio-track-volume-change-added',
        trackId: 't1',
        change: { id, start, length, level: 0.5 },
      })
    }
    const after = trackOf(ended(state))
    expect(after.duck).toBe(true)
    expect(after.volumeChanges?.map(({ id, start, length }) => [id, start, length])).toEqual([
      ['v1', 4, 2],
      ['v3', 15, 2],
      ['v2', 17, 0],
    ])
    // The same as Trim… with that Out.
    const trimmed = timelineReducer(state, { type: 'audio-track-trimmed', id: 't1', inPoint: 1, outPoint: 18 })
    expect(after.volumeChanges).toEqual(trackOf(trimmed).volumeChanges)
  })
})

describe('Fit photos to this track on an audio track (#1055)', () => {
  // A 30 s song from source 1, starting 2 s into the video: it ends at
  // Starts at + (Out − In) = 2 + 29 = 31 s.
  const song = (overrides: Partial<AudioTrack> = {}): AudioTrack => ({
    ...audioTrackFromClip(clip({ id: 'c-m', kind: 'audio', name: 'm.mp3', duration: 30 }), 't1'),
    offset: 2,
    inPoint: 1,
    ...overrides,
  })
  const photo = (id: string): TimelineEntry =>
    entryFromClip(clip({ id: `c-${id}`, kind: 'image', name: `${id}.jpg`, duration: 0 }), id)
  const video = (id: string, duration: number): TimelineEntry => stateOf([id, duration]).entries[0]
  const withSong = (
    entries: TimelineEntry[],
    transitions: TimelineTransition[] = [],
    overrides: Partial<AudioTrack> = {},
  ): TimelineState =>
    timelineReducer({ entries, transitions }, { type: 'audio-track-added', track: song(overrides) })
  const fitted = (state: TimelineState, trackId = 't1') =>
    timelineReducer(state, { type: 'photos-fitted-to-track', trackId })
  const durations = (state: TimelineState) => state.entries.map((entry) => [entry.id, entry.duration])
  const trackEnd = (state: TimelineState) => {
    const track = audioTracksOf(state)[0]
    return track.offset + effectiveDuration(track)
  }

  it('shares the track’s length equally among the photos when they are all there is', () => {
    const state = withSong([photo('p1'), photo('p2')])
    expect(trackEnd(state)).toBe(31)
    expect(fitPhotosShare(state, 't1')).toBe(15.5)
    const after = fitted(state)
    expect(durations(after)).toEqual([
      ['p1', 15.5],
      ['p2', 15.5],
    ])
    // The whole still is the window, as still-duration-set stores it.
    expect(after.entries[0]).toMatchObject({ inPoint: 0, outPoint: 15.5, kind: 'image' })
    expect(totalDuration(after)).toBe(31)
  })

  it('keeps every video entry’s and slate’s length, and changes only the photos', () => {
    // 31 − (10 + 5) = 16 s left for the two photos.
    const state = withSong([video('v', 10), photo('p1'), slateEntry('s'), photo('p2')])
    const after = fitted(state)
    expect(durations(after)).toEqual([
      ['v', 10],
      ['p1', 8],
      ['s', 5],
      ['p2', 8],
    ])
    expect(after.entries[0]).toBe(state.entries[0])
    expect(after.entries[2]).toBe(state.entries[2])
    expect(totalDuration(after)).toBe(31)
  })

  it('counts the time a transition overlaps, which the share makes up', () => {
    // A 1 s crossfade between p1 and p2: three photos share 31 + 1 s.
    const state = withSong([photo('p1'), photo('p2'), photo('p3')], [crossfade('p1', 'p2', 1)])
    const after = fitted(state)
    expect(after.entries[0].duration).toBeCloseTo(32 / 3, 9)
    expect(transitionsOf(after)).toEqual([crossfade('p1', 'p2', 1)])
    expect(Math.abs(totalDuration(after) - 31)).toBeLessThanOrEqual(MARKER_TIME_EPSILON)
  })

  it('solves for the share when a transition the share shortens makes the first guess miss', () => {
    // A 20 s video, then two photos joined by a 3 s crossfade, under a song
    // ending at 21 s. The first guess, (21 − 20 + 3) ÷ 2 = 2 s, would clamp the
    // crossfade to 2 s and end the sequence at 20 + 4 − 2 = 22 s. The share
    // that ends it at 21 s is 1 s, with the crossfade clamped to 1 s.
    const entries = [video('v', 20), photo('p1'), photo('p2')]
    const state = withSong(entries, [crossfade('p1', 'p2', 3)], { offset: 0, inPoint: 0, outPoint: 21 })
    expect(trackEnd(state)).toBe(21)
    let guessed = state
    for (const id of ['p1', 'p2']) guessed = timelineReducer(guessed, { type: 'still-duration-set', id, duration: 2 })
    expect(totalDuration(guessed)).toBe(22)

    const share = fitPhotosShare(state, 't1')
    expect(share).toBeCloseTo(1, 9)
    const after = fitted(state)
    expect(after.entries[1].duration).toBe(share)
    expect(after.entries[2].duration).toBe(share)
    expect(transitionsOf(after)[0].duration).toBeCloseTo(1, 9)
    expect(Math.abs(totalDuration(after) - 21)).toBeLessThanOrEqual(MARKER_TIME_EPSILON)
  })

  it(`has nothing to fit with no photos, at a share of ${FIT_PHOTOS_MIN_SHARE} s or less, or when the photos already fit`, () => {
    expect(FIT_PHOTOS_MIN_SHARE).toBe(0.5)
    const song21 = { offset: 0, inPoint: 0, outPoint: 21 }
    // Only a video and a slate: nothing to fit.
    const noPhotos = withSong([video('v', 10), slateEntry('s')])
    // A 20 s video and two photos under a 21 s song: the share would be
    // exactly 0.5 s, and under a 20.9 s one 0.45 s.
    const atFloor = withSong([video('v', 20), photo('p1'), photo('p2')], [], song21)
    const belowFloor = withSong([video('v', 20), photo('p1'), photo('p2')], [], { ...song21, outPoint: 20.9 })
    // The videos alone run past the song's end.
    const pastEnd = withSong([video('v', 40), photo('p1')])
    // Fitted once, the photos already have the share.
    const already = fitted(withSong([photo('p1'), photo('p2')]))
    for (const state of [noPhotos, atFloor, belowFloor, pastEnd, already]) {
      expect(fitPhotosShare(state, 't1')).toBeNull()
      expect(fitted(state)).toBe(state)
    }
    expect(fitPhotosShare(withSong([photo('p1')]), 'ghost')).toBeNull()
    // Just above the floor it is offered: 21.2 s leaves 0.6 s a photo.
    const aboveFloor = withSong([video('v', 20), photo('p1'), photo('p2')], [], { ...song21, outPoint: 21.2 })
    expect(fitPhotosShare(aboveFloor, 't1')).toBeCloseTo(0.6, 9)
  })

  it('shortens photos as readily as it lengthens them', () => {
    // Four 5 s photos under a 10 s song: each becomes 2.5 s.
    const state = withSong([photo('p1'), photo('p2'), photo('p3'), photo('p4')], [], {
      offset: 0,
      inPoint: 0,
      outPoint: 10,
    })
    expect(totalDuration(state)).toBe(4 * DEFAULT_STILL_DURATION)
    expect(fitted(state).entries.map((entry) => entry.duration)).toEqual([2.5, 2.5, 2.5, 2.5])
  })

  it('is one undo step: a single Undo restores every photo’s old length', () => {
    const before = withSong([photo('p1'), video('v', 10), photo('p2')])
    let history = { ...emptyTimelineHistory, present: before }
    history = timelineHistoryReducer(history, { type: 'photos-fitted-to-track', trackId: 't1' })
    expect(durations(history.present)).toEqual([
      ['p1', 10.5],
      ['v', 10],
      ['p2', 10.5],
    ])
    history = timelineHistoryReducer(history, { type: 'edit-undone' })
    expect(history.present).toBe(before)
  })
})

describe('Repeat to end of video on an audio track (#1079)', () => {
  // One 10 s entry: the sequence is 10 s. The song is a 4 s clip.
  const song = (overrides: Partial<AudioTrack> = {}): AudioTrack => ({
    ...audioTrackFromClip(clip({ id: 'c-m', kind: 'audio', name: 'm.mp3', duration: 4 }), 't1'),
    ...overrides,
  })
  const withSong = (overrides: Partial<AudioTrack> = {}, base: TimelineState = stateOf(['a'])) =>
    timelineReducer(base, { type: 'audio-track-added', track: song(overrides) })
  const ids = Array.from({ length: REPEAT_TO_END_MAX_COPIES }, (_, index) => `copy-${index + 1}`)
  const repeated = (state: TimelineState, id = 't1', newIds = ids) =>
    timelineReducer(state, { type: 'audio-track-repeated-to-end', id, newIds })
  /** Each track's id, Starts at, In, Out and Fade out, in list order. */
  const rows = (state: TimelineState) =>
    audioTracksOf(state).map((track) => [track.id, track.offset, track.inPoint, track.outPoint, track.fadeOut ?? 0])

  it('places copies back to back from the track’s end, and trims the last to end with the video, with a fade-out', () => {
    const state = withSong()
    expect(repeatToEndPlan(state, 't1')).toEqual({ copies: 2, lastLength: 2 })
    expect(rows(repeated(state))).toEqual([
      ['t1', 0, 0, 4, 0],
      ['copy-1', 4, 0, 4, 0],
      // 8 + 2 = 10, the sequence's end. Fade out is End with video's 3 s,
      // clamped to the 2 s copy by clampTrackFades.
      ['copy-2', 8, 0, 2, 2],
    ])
  })

  it(`gives the last copy at least ${END_WITH_VIDEO_FADE_OUT} s of Fade out where it has room, and keeps a longer one`, () => {
    // A 6 s song under 10 s: one copy, trimmed to 4 s, room for 3 s.
    const six = (fadeOut?: number) =>
      withSong({ duration: 6, outPoint: 6, ...(fadeOut === undefined ? {} : { fadeOut }) })
    expect(rows(repeated(six()))[1]).toEqual(['copy-1', 6, 0, 4, 3])
    expect(rows(repeated(six(3.5)))[1]).toEqual(['copy-1', 6, 0, 4, 3.5])
  })

  it('copies the trim, volume, fades, Duck others and volume changes onto every copy', () => {
    let state = withSong({ duration: 8, inPoint: 1, outPoint: 5, volume: 0.6, fadeIn: 0.5, fadeOut: 0.5, duck: true, duckLevel: 0.2 })
    state = timelineReducer(state, {
      type: 'audio-track-volume-change-added',
      trackId: 't1',
      change: { id: 'v1', start: 1, length: 1, level: 0.3 },
    })
    const original = audioTracksOf(state)[0]
    const [, first, last] = audioTracksOf(repeated(state))
    const { id: _id, offset: _offset, ...settings } = original
    expect(first).toEqual({ ...settings, id: 'copy-1', offset: 4 })
    // The last copy differs only in its trim and End with video's fade-out.
    expect(last).toMatchObject({ ...settings, id: 'copy-2', offset: 8, outPoint: 3, fadeOut: 1.5 })
    expect(last.volumeChanges).toEqual(original.volumeChanges)
  })

  it('repeats from a non-zero Starts at and In, keeping the In on every copy', () => {
    // Starts at 1, In 0.5, Out 3.5: 3 s long, ends at 4. Copies at 4 and 7,
    // and 7 + 3 = 10 is an exact fit.
    const state = withSong({ offset: 1, inPoint: 0.5, outPoint: 3.5 })
    expect(rows(repeated(state))).toEqual([
      ['t1', 1, 0.5, 3.5, 0],
      ['copy-1', 4, 0.5, 3.5, 0],
      ['copy-2', 7, 0.5, 3.5, 0],
    ])
  })

  it('adds whole copies for an exact fit, untrimmed and with their fades unchanged', () => {
    const state = withSong({ duration: 5, outPoint: 5, fadeOut: 1 })
    expect(repeatToEndPlan(state, 't1')).toEqual({ copies: 1, lastLength: 5 })
    expect(rows(repeated(state))).toEqual([
      ['t1', 0, 0, 5, 1],
      ['copy-1', 5, 0, 5, 1],
    ])
    // A gap a rounding error past a whole copy adds no sliver of a copy.
    const nearly = withSong({ duration: 5, outPoint: 5 - MARKER_TIME_EPSILON / 2 })
    expect(repeatToEndPlan(nearly, 't1')?.copies).toBe(1)
  })

  it('ends at totalDuration, counting a transition’s overlap', () => {
    // Two 10 s entries and a 1 s crossfade: 19 s, not 20.
    const base = { ...stateOf(['a'], ['b']), transitions: [crossfade('a', 'b', 1)] }
    const state = withSong({}, base)
    expect(totalDuration(state)).toBe(19)
    const tracks = audioTracksOf(repeated(state))
    expect(tracks).toHaveLength(5)
    const last = tracks[tracks.length - 1]
    expect(Math.abs(last.offset + effectiveDuration(last) - 19)).toBeLessThanOrEqual(MARKER_TIME_EPSILON)
    expect(effectiveDuration(last)).toBe(3)
  })

  it('is one undo step: a single Undo removes every copy', () => {
    let history = { ...emptyTimelineHistory, present: withSong() }
    history = timelineHistoryReducer(history, { type: 'audio-track-repeated-to-end', id: 't1', newIds: ids })
    expect(audioTracksOf(history.present)).toHaveLength(3)
    history = timelineHistoryReducer(history, { type: 'edit-undone' })
    expect(rows(history.present)).toEqual([['t1', 0, 0, 4, 0]])
  })

  it('has nothing to do when the track reaches or passes the end, starts at or after it, or the sequence is empty', () => {
    const reaches = withSong({ offset: 6 })
    const passes = withSong({ offset: 8 })
    const startsAtEnd = withSong({ offset: 10 })
    const startsAfter = withSong({ offset: 12 })
    const empty = withSong({}, emptyTimeline)
    for (const state of [reaches, passes, startsAtEnd, startsAfter, empty]) {
      expect(repeatToEndPlan(state, 't1')).toBeNull()
      expect(repeated(state)).toBe(state)
    }
    expect(repeatToEndPlan(withSong(), 'ghost')).toBeNull()
  })

  it(`has nothing to do when more than ${REPEAT_TO_END_MAX_COPIES} copies would be needed`, () => {
    expect(REPEAT_TO_END_MAX_COPIES).toBe(50)
    // A 0.2 s sound: 50 copies fill exactly 10.2 s, 51 would be needed for 10.4.
    const fits = withSong({ duration: 0.2, outPoint: 0.2 }, stateOf(['a', 10.2]))
    expect(repeatToEndPlan(fits, 't1')?.copies).toBe(50)
    expect(audioTracksOf(repeated(fits))).toHaveLength(51)
    const tooMany = withSong({ duration: 0.2, outPoint: 0.2 }, stateOf(['a', 10.4]))
    expect(repeatToEndPlan(tooMany, 't1')).toBeNull()
    expect(repeated(tooMany)).toBe(tooMany)
  })

  it('is not offered again on a track whose next repeat is already there, but is on the last copy’s gap', () => {
    const once = repeated(withSong())
    // Every row now either has a copy starting at its end or reaches the end.
    for (const id of ['t1', 'copy-1', 'copy-2']) expect(repeatToEndPlan(once, id)).toBeNull()
    // After a Duplicate, the copy is the one to repeat from.
    const duplicated = timelineReducer(withSong({ duration: 3, outPoint: 3 }), {
      type: 'element-duplicated',
      kind: 'audio-track',
      id: 't1',
      newId: 'd1',
    })
    expect(repeatToEndPlan(duplicated, 't1')).toBeNull()
    expect(repeatToEndPlan(duplicated, 'd1')).toEqual({ copies: 2, lastLength: 1 })
    // A track of another clip starting there does not count.
    const other = timelineReducer(withSong(), {
      type: 'audio-track-added',
      track: { ...audioTrackFromClip(clip({ id: 'c-x', kind: 'audio', duration: 4 }), 't2'), offset: 4 },
    })
    expect(repeatToEndPlan(other, 't1')).toEqual({ copies: 2, lastLength: 2 })
  })

  it('refuses too few ids, a blank or repeated one, or one a track already has', () => {
    const state = withSong()
    expect(repeated(state, 't1', ['only-one'])).toBe(state)
    expect(repeated(state, 't1', ['x', ''])).toBe(state)
    expect(repeated(state, 't1', ['x', 'x'])).toBe(state)
    expect(repeated(state, 't1', ['x', 't1'])).toBe(state)
    // Extra ids are ignored.
    expect(audioTracksOf(repeated(state, 't1', ['x', 'y', 'z'])).map((track) => track.id)).toEqual(['t1', 'x', 'y'])
  })
})

describe('Paste settings to all… (#1058)', () => {
  const photo = (id: string): TimelineEntry =>
    entryFromClip(clip({ id: `c-${id}`, kind: 'image', name: `${id}.jpg`, duration: 0 }), id)
  const track = (id: string): AudioTrack =>
    audioTrackFromClip(clip({ id: `c-${id}`, kind: 'audio', name: `${id}.mp3`, duration: 30 }), id)
  const pasteToMany = (
    state: TimelineState,
    targets: { kind: 'entry' | 'audio-track'; id: string }[],
    settings: Extract<TimelineAction, { type: 'settings-pasted-to-many' }>['settings'],
  ) => timelineReducer(state, { type: 'settings-pasted-to-many', targets, settings })
  const all = (state: TimelineState) => state.entries.map((entry) => ({ kind: 'entry' as const, id: entry.id }))

  it('pastes Background fill onto every target, videos and photos alike, as one action', () => {
    const state: TimelineState = { entries: [...stateOf(['a'], ['b'], ['c']).entries, photo('p')] }
    const next = pasteToMany(state, all(state), { 'background-fill': { fill: { kind: 'blur' } } })
    expect(next.entries.map((entry) => entry.backgroundFill)).toEqual([
      { kind: 'blur' },
      { kind: 'blur' },
      { kind: 'blur' },
      { kind: 'blur' },
    ])
    // Exactly what one single-row paste per target would have made.
    let oneByOne = state
    for (const entry of state.entries) {
      oneByOne = timelineReducer(oneByOne, {
        type: 'settings-pasted',
        kind: 'entry',
        id: entry.id,
        settings: { 'background-fill': { fill: { kind: 'blur' } } },
      })
    }
    expect(next).toEqual(oneByOne)
  })

  it('pastes Audio onto video entries and an audio track, and skips a still, which holds no sound', () => {
    const base: TimelineState = { entries: [...stateOf(['a'], ['b']).entries, photo('p')] }
    const state = timelineReducer(base, { type: 'audio-track-added', track: track('t') })
    const next = pasteToMany(
      state,
      [...all(state), { kind: 'audio-track', id: 't' }],
      { 'audio-volume': { volume: 0.5 }, 'audio-fades': { fadeIn: 1, fadeOut: 2 } },
    )
    for (const entry of next.entries.slice(0, 2)) {
      expect(entry).toMatchObject({ volume: 0.5, fadeIn: 1, fadeOut: 2 })
    }
    expect(audioTracksOf(next)[0]).toMatchObject({ volume: 0.5, fadeIn: 1, fadeOut: 2 })
    expect(next.entries[2]).toBe(state.entries[2])
  })

  it('leaves a row out of the targets, and a group out of the settings, untouched', () => {
    const state = stateOf(['a'], ['b'], ['c'])
    // The dialog's unchecked group never reaches the action (filterSettings),
    // and its unchecked row is not in the targets.
    const next = pasteToMany(
      state,
      [
        { kind: 'entry', id: 'a' },
        { kind: 'entry', id: 'c' },
      ],
      { crop: { crop: { top: 0.2 } } },
    )
    expect(next.entries[0].crop).toEqual({ top: 0.2 })
    expect(next.entries[1]).toBe(state.entries[1])
    expect(next.entries[2].crop).toEqual({ top: 0.2 })
    expect(next.entries[0].colorAdjustments).toBeUndefined()
  })

  it('is a same-reference no-op when every target already has the settings, or there are none', () => {
    const state = stateOf(['a'], ['b'])
    expect(pasteToMany(state, all(state), { 'background-fill': { fill: undefined } })).toBe(state)
    expect(pasteToMany(state, [], { 'background-fill': { fill: { kind: 'blur' } } })).toBe(state)
    expect(pasteToMany(state, [{ kind: 'entry', id: 'ghost' }], { crop: { crop: { top: 0.2 } } })).toBe(state)
  })

  it('is one undo step: a single Undo restores every target', () => {
    const before = stateOf(['a'], ['b'], ['c'])
    let history = { ...emptyTimelineHistory, present: before }
    history = timelineHistoryReducer(history, {
      type: 'settings-pasted-to-many',
      targets: all(before),
      settings: { color: { adjustments: { saturation: 0 } } },
    })
    expect(history.present.entries.map((entry) => entry.colorAdjustments)).toEqual([
      { saturation: 0 },
      { saturation: 0 },
      { saturation: 0 },
    ])
    expect(history.past).toHaveLength(1)
    history = timelineHistoryReducer(history, { type: 'edit-undone' })
    expect(history.present).toBe(before)
  })
})

describe('Volume and mute, and Fades, paste separately (#1060)', () => {
  // Sources: a video entry, an audio track and a video overlay, each with
  // its own level and fades. Targets: one of each kind, with levels and
  // mutes of their own. Entry `b` plays 2 s, so pasted fades get clamped.
  const base = stateOf(['src'], ['b', 10, 0, 2])
  const state: TimelineState = {
    entries: [
      { ...base.entries[0], volume: 0.4, muted: true, fadeIn: 1, fadeOut: 2 },
      { ...base.entries[1], volume: 0.3, muted: true },
    ],
    audioTracks: [
      {
        ...audioTrackFromClip(clip({ id: 'c-t1', kind: 'audio', name: 't1.mp3', duration: 30 }), 't1'),
        volume: 0.7,
        fadeIn: 0.5,
        fadeOut: 1.5,
      },
      { ...audioTrackFromClip(clip({ id: 'c-t2', kind: 'audio', name: 't2.mp3', duration: 30 }), 't2'), volume: 0.2, fadeIn: 3 },
    ],
    videoOverlays: [
      { ...videoOverlayFromClip(clip({ id: 'c-o1', name: 'o1.webm' }), 'o1'), volume: 0.25, fadeOut: 3 },
      { ...videoOverlayFromClip(clip({ id: 'c-o2', name: 'o2.webm' }), 'o2'), volume: 0.9, muted: true },
    ],
  }
  type Kind = 'entry' | 'audio-track' | 'video-overlay'
  const sources = [
    ['entry', state.entries[0]],
    ['audio-track', audioTracksOf(state)[0]],
    ['video-overlay', videoOverlaysOf(state)[0]],
  ] as const
  const targetOf = (s: TimelineState, kind: Kind) =>
    kind === 'entry' ? s.entries[1] : kind === 'audio-track' ? audioTracksOf(s)[1] : videoOverlaysOf(s)[1]
  const idOf = { entry: 'b', 'audio-track': 't2', 'video-overlay': 'o2' } as const
  const SOUND = ['volume', 'muted', 'fadeIn', 'fadeOut'] as const
  /** The target's sound fields, keys present exactly as stored. */
  const sound = (element: object) =>
    Object.fromEntries(SOUND.filter((key) => Object.hasOwn(element, key)).map((key) => [key, (element as Record<string, unknown>)[key]]))
  /** Everything else on the target, which no sound paste may touch. */
  const rest = (element: object) =>
    Object.fromEntries(Object.entries(element).filter(([key]) => !(SOUND as readonly string[]).includes(key)))
  const pasteFrom = (sourceKind: Kind, source: (typeof sources)[number][1], targetKind: Kind, groups: SettingsGroup[]) =>
    timelineReducer(state, {
      type: 'settings-pasted',
      kind: targetKind,
      id: idOf[targetKind],
      settings: filterSettings(copyElementSettings(sourceKind, source)!, groups),
    })

  it('Fades alone: the target takes the fades and keeps its own volume and mute', () => {
    const target: TimelineEntry = { ...stateOf(['t']).entries[0], volume: 0.4, muted: true }
    const source: TimelineEntry = { ...stateOf(['s']).entries[0], fadeIn: 1, fadeOut: 2 }
    const before: TimelineState = { entries: [source, target] }
    const next = timelineReducer(before, {
      type: 'settings-pasted',
      kind: 'entry',
      id: 't',
      settings: filterSettings(copyElementSettings('entry', source)!, ['audio-fades']),
    })
    expect(sound(next.entries[1])).toEqual({ volume: 0.4, muted: true, fadeIn: 1, fadeOut: 2 })
    // Onto a track and an overlay too: their levels stay their own.
    expect(sound(targetOf(pasteFrom('entry', state.entries[0], 'audio-track', ['audio-fades']), 'audio-track'))).toEqual({
      volume: 0.2,
      fadeIn: 1,
      fadeOut: 2,
    })
    expect(sound(targetOf(pasteFrom('entry', state.entries[0], 'video-overlay', ['audio-fades']), 'video-overlay'))).toEqual({
      volume: 0.9,
      muted: true,
      fadeIn: 1,
      fadeOut: 2,
    })
  })

  it('Volume and mute alone: the level and mute change, and the target keeps its fades', () => {
    const target: TimelineEntry = { ...stateOf(['t']).entries[0], volume: 0.4, muted: true, fadeIn: 0.5, fadeOut: 0.5 }
    const source: TimelineEntry = { ...stateOf(['s']).entries[0], volume: 0.8, fadeIn: 1, fadeOut: 2 }
    const before: TimelineState = { entries: [source, target] }
    const next = timelineReducer(before, {
      type: 'settings-pasted',
      kind: 'entry',
      id: 't',
      settings: filterSettings(copyElementSettings('entry', source)!, ['audio-volume']),
    })
    expect(sound(next.entries[1])).toEqual({ volume: 0.8, muted: false, fadeIn: 0.5, fadeOut: 0.5 })
    // A track keeps its fades (fadeIn 3) under a level-only paste.
    expect(sound(targetOf(pasteFrom('video-overlay', videoOverlaysOf(state)[0], 'audio-track', ['audio-volume']), 'audio-track'))).toEqual({
      volume: 0.25,
      fadeIn: 3,
    })
    // Pasting a level a target already has changes nothing.
    const same = timelineReducer(before, {
      type: 'settings-pasted',
      kind: 'entry',
      id: 't',
      settings: { 'audio-volume': { volume: 0.4, muted: true } },
    })
    expect(same).toBe(before)
  })

  it('both groups together give exactly what the single Audio group gave', () => {
    // Recorded from the pre-split Audio paste on `main` at fe7a851: the
    // same nine source → target pastes, with `filterSettings(…, ['audio'])`.
    // Kept exactly, quirks included: a track's zero fade-in is stored, and an
    // overlay's `muted: false` overwrites a muted entry.
    const recorded: Record<string, Record<string, number | boolean>> = {
      'entry->entry': { volume: 0.4, muted: true, fadeIn: 1, fadeOut: 1 },
      'entry->audio-track': { volume: 0.4, fadeIn: 1, fadeOut: 2 },
      'entry->video-overlay': { volume: 0.4, muted: true, fadeIn: 1, fadeOut: 2 },
      // A track holds no mute, so the target keeps its own (muted).
      'audio-track->entry': { volume: 0.7, muted: true, fadeIn: 0.5, fadeOut: 1.5 },
      'audio-track->audio-track': { volume: 0.7, fadeIn: 0.5, fadeOut: 1.5 },
      'audio-track->video-overlay': { volume: 0.7, muted: true, fadeIn: 0.5, fadeOut: 1.5 },
      'video-overlay->entry': { volume: 0.25, muted: false, fadeOut: 2 },
      'video-overlay->audio-track': { volume: 0.25, fadeIn: 0, fadeOut: 3 },
      'video-overlay->video-overlay': { volume: 0.25, muted: false, fadeOut: 3 },
    }
    for (const [sourceKind, source] of sources) {
      for (const targetKind of ['entry', 'audio-track', 'video-overlay'] as const) {
        const next = pasteFrom(sourceKind, source, targetKind, ['audio-volume', 'audio-fades'])
        const pair = `${sourceKind}->${targetKind}`
        expect(sound(targetOf(next, targetKind)), pair).toEqual(recorded[pair])
        expect(rest(targetOf(next, targetKind)), pair).toEqual(rest(targetOf(state, targetKind)))
      }
    }
  })

  it('invalid input in either group refuses the whole paste', () => {
    for (const settings of [
      { 'audio-volume': { volume: 0.5 }, 'audio-fades': { fadeIn: Number.NaN, fadeOut: 0 } },
      { 'audio-volume': { volume: Number.POSITIVE_INFINITY }, 'audio-fades': { fadeIn: 1, fadeOut: 0 } },
    ]) {
      for (const kind of ['entry', 'audio-track', 'video-overlay'] as const) {
        expect(timelineReducer(state, { type: 'settings-pasted', kind, id: idOf[kind], settings })).toBe(state)
      }
    }
  })
})

describe('Use on every boundary: transition-set-everywhere (#1059)', () => {
  const everywhere = (state: TimelineState, duration: number, type: TimelineTransition['type'] = 'crossfade') =>
    timelineReducer(state, { type: 'transition-set-everywhere', transition: { type, duration } })

  it('fills every empty boundary with the transition', () => {
    const start = setTransition(stateOf(['a'], ['b'], ['c'], ['d']), 'a', 'b', 1.5, 'wipe-from-left')
    const state = everywhere(start, 1.5, 'wipe-from-left')
    expect(transitionsOf(state)).toEqual([
      crossfade('a', 'b', 1.5, 'wipe-from-left'),
      crossfade('b', 'c', 1.5, 'wipe-from-left'),
      crossfade('c', 'd', 1.5, 'wipe-from-left'),
    ])
    // Four 10 s entries less three 1.5 s overlaps.
    expect(totalDuration(state)).toBe(35.5)
  })

  it('replaces a boundary that holds a different type or duration', () => {
    let start = setTransition(stateOf(['a'], ['b'], ['c'], ['d']), 'a', 'b', 1)
    start = setTransition(start, 'b', 'c', 1, 'iris-open')
    start = setTransition(start, 'c', 'd', 3)
    expect(transitionsOf(everywhere(start, 1))).toEqual([
      crossfade('a', 'b', 1),
      crossfade('b', 'c', 1),
      crossfade('c', 'd', 1),
    ])
  })

  it('clamps the duration at a boundary beside a 1 s slate, as a typed duration is clamped', () => {
    // a | 1 s slate | c: the slate's 1 s is shared by its two boundaries,
    // the earlier first, so a|s takes 1 s and s|c has no room left.
    const start: TimelineState = { entries: [...stateOf(['a']).entries, slateEntry('s', undefined, 1), ...stateOf(['c']).entries] }
    expect(transitionsOf(everywhere(start, 2))).toEqual([crossfade('a', 's', 1)])
    // With 0.4 s each, both fit inside the slate.
    expect(transitionsOf(everywhere(start, 0.4))).toEqual([crossfade('a', 's', 0.4), crossfade('s', 'c', 0.4)])
    // The result is what typing the same duration at each boundary gives.
    const typed = setTransition(setTransition(start, 'a', 's', 2), 's', 'c', 2)
    expect(transitionsOf(everywhere(start, 2))).toEqual(transitionsOf(typed))
  })

  it('returns the same state when every boundary already matches after the clamp', () => {
    // b plays 4 s: a|b at 3 s leaves b|c only 1 s, which is all 3 s can be.
    let start = setTransition(stateOf(['a'], ['b', 4], ['c']), 'a', 'b', 3)
    start = setTransition(start, 'b', 'c', 3)
    expect(transitionsOf(start)).toEqual([crossfade('a', 'b', 3), crossfade('b', 'c', 1)])
    expect(transitionEverywhereChanges(start, { type: 'crossfade', duration: 3 })).toBe(false)
    expect(everywhere(start, 3)).toBe(start)
    // A different type is a change, and so is a different duration.
    expect(transitionEverywhereChanges(start, { type: 'iris-open', duration: 3 })).toBe(true)
    expect(transitionEverywhereChanges(start, { type: 'crossfade', duration: 1 })).toBe(true)
  })

  it('refuses what transition-set refuses, and a sequence with no boundary', () => {
    const start = stateOf(['a'], ['b'])
    for (const duration of [0, -1, NaN, Infinity]) {
      expect(transitionEverywhereChanges(start, { type: 'crossfade', duration })).toBe(false)
      expect(everywhere(start, duration)).toBe(start)
    }
    const single = stateOf(['a'])
    expect(everywhere(single, 1)).toBe(single)
  })

  it('is one undo step that restores every boundary', () => {
    let start = setTransition(stateOf(['a'], ['b'], ['c'], ['d']), 'a', 'b', 2)
    start = setTransition(start, 'c', 'd', 1, 'iris-open')
    let history = { ...emptyTimelineHistory, present: start }
    history = timelineHistoryReducer(history, { type: 'transition-set-everywhere', transition: { type: 'crossfade', duration: 2 } })
    expect(transitionsOf(history.present)).toHaveLength(3)
    expect(history.past).toHaveLength(1)
    history = timelineHistoryReducer(history, { type: 'edit-undone' })
    expect(history.present).toBe(start)
    // A press that changes nothing records no step.
    const matched = everywhere(start, 2)
    const unchanged = timelineHistoryReducer({ ...emptyTimelineHistory, present: matched }, {
      type: 'transition-set-everywhere',
      transition: { type: 'crossfade', duration: 2 },
    })
    expect(unchanged.past).toHaveLength(0)
  })
})

describe('the project title: title-set (#1256)', () => {
  it('sets a title in its kept form, and a blank one makes the project untitled', () => {
    const named = timelineReducer(stateOf(['a']), { type: 'title-set', title: '  Hawaii Vacation 2025 ' })
    expect(named.title).toBe('Hawaii Vacation 2025')
    const cleared = timelineReducer(named, { type: 'title-set', title: '   ' })
    expect('title' in cleared).toBe(false)
    expect(cleared.entries).toBe(named.entries)
  })

  it('is a same-reference no-op for the title already stored, or for clearing an untitled project', () => {
    const named = timelineReducer(stateOf(['a']), { type: 'title-set', title: 'Trip' })
    expect(timelineReducer(named, { type: 'title-set', title: 'Trip ' })).toBe(named)
    const untitled = stateOf(['a'])
    expect(timelineReducer(untitled, { type: 'title-set', title: '' })).toBe(untitled)
  })

  it('is carried through every other edit', () => {
    const named = timelineReducer(stateOf(['a'], ['b']), { type: 'title-set', title: 'Trip' })
    const trimmed = timelineReducer(named, { type: 'entry-trimmed', id: 'a', inPoint: 1, outPoint: 5 })
    expect(trimmed).not.toBe(named)
    expect(trimmed.title).toBe('Trip')
    const removed = timelineReducer(trimmed, { type: 'entry-removed', id: 'b' })
    expect(removed.title).toBe('Trip')
    const reordered = timelineReducer(named, { type: 'entry-moved', id: 'a', direction: 'down' })
    expect(order(reordered)).toEqual(['b', 'a'])
    expect(reordered.title).toBe('Trip')
  })

  it('leaves an untitled state shaped as before, with no title key', () => {
    const trimmed = timelineReducer(stateOf(['a']), { type: 'entry-trimmed', id: 'a', inPoint: 1, outPoint: 5 })
    expect('title' in trimmed).toBe(false)
  })
})

describe('Clean up voice: clean-up-set (#1417)', () => {
  const track: AudioTrack = {
    id: 't1', clipId: 'c-t', name: 'voice.wav', duration: 10, url: 'blob:t', offset: 1, inPoint: 0, outPoint: 10,
  }
  const placed = { offset: 0, inPoint: 0, outPoint: 5, x: 0.6, y: 0.6, width: 0.3, height: 0.3 }
  const overlay: VideoOverlay = { id: 'o1', clipId: 'c-o', name: 'cam.webm', duration: 5, url: 'blob:o', ...placed }
  const image: VideoOverlay = { ...overlay, id: 'i1', kind: 'image' }
  const base = (): TimelineState => ({
    ...stateOf(['e1', 10], ['e2', 10], ['p1', 5]),
    audioTracks: [track],
    videoOverlays: [overlay, image],
  })
  const withPhoto = (): TimelineState => {
    const state = base()
    return { ...state, entries: state.entries.map((entry) => (entry.id === 'p1' ? { ...entry, kind: 'image' } : entry)) }
  }
  const KINDS = [
    ['entry', 'e1'],
    ['audio-track', 't1'],
    ['video-overlay', 'o1'],
  ] as const
  const set = (state: TimelineState, kind: (typeof KINDS)[number][0], id: string, cleanUpHz: 50 | 60 | undefined) =>
    timelineReducer(state, { type: 'clean-up-set', kind, id, cleanUpHz })
  const elementsOf = (state: TimelineState) => [
    ...state.entries,
    ...(state.audioTracks ?? []),
    ...(state.videoOverlays ?? []),
  ]
  const cleaned = (state: TimelineState) =>
    elementsOf(state).filter((each) => each.cleanUpHz !== undefined).map((each) => [each.id, each.cleanUpHz])

  it.each(KINDS)('sets, changes and removes the frequency on one %s alone, off leaving no key', (kind, id) => {
    const on = set(withPhoto(), kind, id, 50)
    expect(cleaned(on)).toEqual([[id, 50]])
    const changed = set(on, kind, id, 60)
    expect(cleaned(changed)).toEqual([[id, 60]])
    // The same frequency again is no edit, so it takes no undo step.
    expect(set(changed, kind, id, 60)).toBe(changed)
    const off = set(changed, kind, id, undefined)
    expect(elementsOf(off).some((each) => 'cleanUpHz' in each)).toBe(false)
    expect(set(off, kind, id, undefined)).toBe(off)
  })

  it('is one undo step', () => {
    const history = { ...emptyTimelineHistory, present: withPhoto() }
    const on = timelineHistoryReducer(history, { type: 'clean-up-set', kind: 'audio-track', id: 't1', cleanUpHz: 50 })
    expect(cleaned(on.present)).toEqual([['t1', 50]])
    const undone = timelineHistoryReducer(on, { type: 'edit-undone' })
    expect(undone.present).toBe(history.present)
  })

  it.each(KINDS)('is pasted onto one %s apart from its level and fades, on and off (#1418)', (kind, id) => {
    const paste = (state: TimelineState, settings: CopiedSettings) =>
      timelineReducer(state, { type: 'settings-pasted', kind, id, settings })
    const state = withPhoto()
    const on = paste(state, { 'clean-up': { cleanUpHz: 60 } })
    expect(on).toEqual(set(state, kind, id, 60))
    expect(paste(on, { 'clean-up': { cleanUpHz: 60 } })).toBe(on)
    // A level alone leaves the clean-up as it is.
    expect(cleaned(paste(on, { 'audio-volume': { volume: 0.5 } }))).toEqual([[id, 60]])
    expect(paste(on, { 'clean-up': { cleanUpHz: undefined } })).toEqual(set(on, kind, id, undefined))
    expect(paste(state, { 'clean-up': { cleanUpHz: undefined } })).toBe(state)
    expect(paste(state, { 'audio-volume': { volume: 0.5 }, 'clean-up': { cleanUpHz: 55 as unknown as 50 } })).toBe(state)
  })

  it('is pasted to all of them in one step, and onto nothing without sound (#1418)', () => {
    const state = withPhoto()
    const targets = [...KINDS, ['entry', 'e2'] as const, ['entry', 'p1'] as const, ['video-overlay', 'i1'] as const]
    const history = { ...emptyTimelineHistory, present: state }
    const next = timelineHistoryReducer(history, {
      type: 'settings-pasted-to-many',
      targets: targets.map(([kind, id]) => ({ kind, id })),
      settings: { 'clean-up': { cleanUpHz: 50 } },
    })
    expect(cleaned(next.present).sort()).toEqual([['e1', 50], ['e2', 50], ['o1', 50], ['t1', 50]])
    expect(timelineHistoryReducer(next, { type: 'edit-undone' }).present).toBe(state)
  })

  it('refuses what has no sound, an unknown id, and a frequency there are no filters for', () => {
    const state = withPhoto()
    expect(set(state, 'entry', 'p1', 50)).toBe(state)
    expect(set(state, 'video-overlay', 'i1', 50)).toBe(state)
    expect(set(state, 'audio-track', 'nope', 50)).toBe(state)
    expect(set(state, 'entry', 'e1', 55 as unknown as 50)).toBe(state)
  })

  it.each(KINDS)('stays through a duplicate, a split and a trim of the %s', (kind, id) => {
    const on = set(withPhoto(), kind, id, 60)
    const copied = timelineReducer(on, { type: 'element-duplicated', kind, id, newId: 'copy' })
    expect(cleaned(copied).sort()).toEqual([['copy', 60], [id, 60]].sort())
    const split = timelineReducer(
      on,
      kind === 'entry'
        ? { type: 'entry-split', id, atSourceTime: 2, newEntryId: 'second' }
        : { type: 'element-split', kind, id, atSourceTime: 2, newId: 'second' },
    )
    expect(cleaned(split).sort()).toEqual([[id, 60], ['second', 60]].sort())
    const trimmed =
      kind === 'entry'
        ? timelineReducer(on, { type: 'entry-trimmed', id, inPoint: 1, outPoint: 3 })
        : kind === 'audio-track'
          ? timelineReducer(on, { type: 'audio-track-trimmed', id, inPoint: 1, outPoint: 3 })
          : timelineReducer(on, {
              type: 'video-overlay-updated',
              id,
              placement: { ...overlayPlacementOf(overlay), inPoint: 1, outPoint: 3 },
            })
    expect(trimmed).not.toBe(on)
    expect(cleaned(trimmed)).toEqual([[id, 60]])
  })
})

describe('copying a still overlay never carries audio into a paste (#332)', () => {
  // The user-visible regression: an image overlay (#294) lives in the same
  // lane as a video one, and the settings clipboard (#315) credited every
  // overlay with an audio group. Copying a still therefore produced identity
  // audio values from its absent fields, and "make the target match the
  // source" applied them as a reset. These tests go through
  // copyElementSettings -> the reducer, because that composition is the
  // actual user path and the bug lived in the seam between the two.
  const still: VideoOverlay = {
    id: 'i1',
    kind: 'image',
    clipId: 'clip-logo',
    name: 'logo.png',
    duration: 5,
    url: 'blob:logo',
    offset: 0,
    inPoint: 0,
    outPoint: 5,
    x: 0.62,
    y: 0.62,
    width: 0.35,
    height: 0.35,
    colorAdjustments: { saturation: 140 },
  }

  /** A clip with audio the user has deliberately dialled in. */
  const withDialledAudio = (): TimelineState => ({
    entries: [
      {
        ...stateOf(['a', 10]).entries[0],
        volume: 0.25,
        muted: true,
        fadeIn: 2,
      },
    ],
    videoOverlays: [still],
  })

  it("pasting a still overlay's settings onto a clip leaves the clip's audio alone", () => {
    const state = withDialledAudio()
    const next = timelineReducer(state, {
      type: 'settings-pasted',
      kind: 'entry',
      id: 'a',
      settings: copyElementSettings('video-overlay', still)!,
    })
    const entry = next.entries[0]
    // The regression: these three were reset to 1 / false / absent.
    expect(entry.volume).toBe(0.25)
    expect(entry.muted).toBe(true)
    expect(entry.fadeIn).toBe(2)
    // What the still does hold still arrives, so the fix is not "copy less".
    expect(entry.colorAdjustments).toEqual({ saturation: 140 })
  })

  it("pasting a still overlay's settings onto an audio track is a no-op", () => {
    // A track holds audio and nothing else, so a still's copied set has
    // nothing to apply — same reference, no dirty flag, no history entry.
    const track = audioTrackFromClip(clip({ id: 'c-m', kind: 'audio', name: 'm.mp3' }), 't1')
    const state: TimelineState = { ...stateOf(['a']), audioTracks: [track], videoOverlays: [still] }
    expect(
      timelineReducer(state, {
        type: 'settings-pasted',
        kind: 'audio-track',
        id: 't1',
        settings: copyElementSettings('video-overlay', still)!,
      }),
    ).toBe(state)
  })

  it("a video overlay's copied settings still carry audio onto a clip", () => {
    // The control: the fix must not have disarmed the audio group for the
    // kind that does hold one.
    const video = videoOverlayFromClip(clip({ id: 'c-v', name: 'v.webm' }), 'v1')
    const state: TimelineState = {
      ...withDialledAudio(),
      videoOverlays: [{ ...video, volume: 0.8 }],
    }
    const next = timelineReducer(state, {
      type: 'settings-pasted',
      kind: 'entry',
      id: 'a',
      settings: copyElementSettings('video-overlay', { ...video, volume: 0.8 })!,
    })
    expect(next.entries[0].volume).toBe(0.8)
    expect(next.entries[0].muted).toBe(false)
  })
})
