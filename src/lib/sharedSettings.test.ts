import { describe, expect, it } from 'vitest'
import {
  clearedForEach,
  colorDial,
  colorLook,
  isWholeValueGroup,
  mixedColorSwatch,
  orientationFlip,
  orientationRotation,
  settingsForEach,
  sharedCleanUp,
  sharedReading,
  sharedSettingsGroups,
  sharedValue,
  sharedWhole,
  timingEntrance,
  timingWithEntrance,
  wholeValueSummary,
  withColorChange,
  withOrientationChange,
} from './sharedSettings'
import type { SelectedElement } from './sharedSettings'
import type { AudioTrack, TimelineEntry, TimelineState } from './timeline'
import { slateEntry, timelineReducer } from './timeline'
import { timelineHistoryReducer } from './history'
import type { TimelineHistory } from './history'
import type { VideoOverlay } from './videoOverlay'
import type { RedactionRegion } from './redaction'
import type { SpotlightRegion } from './spotlight'
import type { TextOverlay } from './textOverlay'
import { DEFAULT_TEXT, textEntranceChoice, textExitChoice, withTextEntrance, withTextExit } from './textOverlay'
import { defaultShapeGroup, withShapeEntrance } from './shapes'
import type { ShapeGroup } from './shapes'
import { copyElementSettings } from './settingsClipboard'

const videoEntry = (overrides: Partial<TimelineEntry> = {}): TimelineEntry => ({
  id: 'e1',
  clipId: 'c1',
  name: 'a.mp4',
  duration: 10,
  url: 'blob:a',
  inPoint: 0,
  outPoint: 10,
  ...overrides,
})

const track = (overrides: Partial<AudioTrack> = {}): AudioTrack => ({
  id: 't1',
  clipId: 'c2',
  name: 'm.mp3',
  duration: 8,
  url: 'blob:m',
  offset: 0,
  inPoint: 0,
  outPoint: 8,
  ...overrides,
})

const overlay = (overrides: Partial<VideoOverlay> = {}): VideoOverlay => ({
  id: 'v1',
  clipId: 'c3',
  name: 'cam.webm',
  duration: 6,
  url: 'blob:cam',
  offset: 0,
  inPoint: 0,
  outPoint: 6,
  x: 0.62,
  y: 0.62,
  width: 0.35,
  height: 0.35,
  ...overrides,
})

const text = (overrides: Partial<TextOverlay> = {}): TextOverlay => ({ ...DEFAULT_TEXT, id: 'x1', ...overrides })

const shapes = defaultShapeGroup('g1', 's1', 0)

const entryOf = (entry: TimelineEntry): SelectedElement => ({ kind: 'entry', id: entry.id, element: entry })
const trackOf = (audio: AudioTrack): SelectedElement => ({ kind: 'audio-track', id: audio.id, element: audio })

describe('sharedSettingsGroups (#1145, step 5)', () => {
  it('is the groups every selected element holds', () => {
    expect(sharedSettingsGroups([entryOf(videoEntry()), entryOf(videoEntry({ id: 'e2' }))])).toEqual([
      'color',
      'orientation',
      'crop',
      'background-fill',
      'spotlight',
      'redaction',
      'audio-volume',
      'clean-up',
      'audio-fades',
    ])
    // A clip and an audio track share their sound and nothing of the picture.
    expect(sharedSettingsGroups([entryOf(videoEntry()), trackOf(track())])).toEqual(['audio-volume', 'clean-up', 'audio-fades'])
    // A clip and a video overlay share the picture groups an overlay holds
    // (no background fill) and the sound.
    expect(
      sharedSettingsGroups([entryOf(videoEntry()), { kind: 'video-overlay', id: 'v1', element: overlay() }]),
    ).toEqual(['color', 'orientation', 'crop', 'spotlight', 'redaction', 'audio-volume', 'clean-up', 'audio-fades'])
  })

  it('shows a text overlay and an audio track no group at all (criterion 4)', () => {
    expect(sharedSettingsGroups([{ kind: 'text', id: 'x1', element: text() }, trackOf(track())])).toEqual([])
  })

  it('judges from the element: a still shares no sound, and a slate shares nothing', () => {
    const still = videoEntry({ id: 'e2', kind: 'image' })
    expect(sharedSettingsGroups([entryOf(videoEntry()), entryOf(still)])).not.toContain('audio-volume')
    expect(sharedSettingsGroups([entryOf(videoEntry()), entryOf(slateEntry('s1'))])).toEqual([])
    expect(
      sharedSettingsGroups([{ kind: 'shape-group', id: 'g1', element: shapes }, { kind: 'text', id: 'x1', element: text() }]),
    ).toEqual([])
  })

  it('is empty for no elements', () => {
    expect(sharedSettingsGroups([])).toEqual([])
  })
})

describe('sharedCleanUp (#1418)', () => {
  const clip = (id: string, cleanUpHz?: 50 | 60) => entryOf(videoEntry({ id, ...(cleanUpHz === undefined ? {} : { cleanUpHz }) }))

  it('is off, on at one frequency, on at different ones, or on for some of them', () => {
    expect(sharedCleanUp([clip('a'), clip('b')])).toEqual({ on: false })
    expect(sharedCleanUp([clip('a', 50), trackOf(track({ cleanUpHz: 50 }))])).toEqual({ on: true, mains: 50 })
    expect(sharedCleanUp([clip('a', 50), clip('b', 60)])).toEqual({ on: true, mains: 'mixed' })
    expect(sharedCleanUp([clip('a', 50), clip('b')])).toEqual({ on: 'mixed' })
    expect(sharedCleanUp([])).toEqual({ on: false })
  })
})

describe('sharedValue (#1145, step 5)', () => {
  it('is the value when every element agrees, and mixed when they differ', () => {
    const same = [entryOf(videoEntry({ volume: 0.5 })), trackOf(track({ volume: 0.5 }))]
    expect(sharedValue(same, 'audio-volume', 'volume')).toEqual({ state: 'same', value: 0.5 })
    const differ = [entryOf(videoEntry({ volume: 0.5 })), entryOf(videoEntry({ id: 'e2' }))]
    expect(sharedValue(differ, 'audio-volume', 'volume')).toEqual({ state: 'mixed' })
  })

  it('reads effective values, so an untouched element is at full volume with no fades', () => {
    const elements = [entryOf(videoEntry()), entryOf(videoEntry({ id: 'e2', volume: 1, fadeIn: 0 }))]
    expect(sharedValue(elements, 'audio-volume', 'volume')).toEqual({ state: 'same', value: 1 })
    expect(sharedValue(elements, 'audio-fades', 'fadeIn')).toEqual({ state: 'same', value: 0 })
  })

  it('is absent when an element has no such field: an audio track has no mute', () => {
    expect(sharedValue([entryOf(videoEntry()), trackOf(track())], 'audio-volume', 'muted')).toEqual({
      state: 'absent',
    })
    expect(
      sharedValue([entryOf(videoEntry({ muted: true })), entryOf(videoEntry({ id: 'e2' }))], 'audio-volume', 'muted'),
    ).toEqual({ state: 'mixed' })
  })

  it('is absent when an element does not hold the group at all', () => {
    expect(sharedValue([entryOf(videoEntry()), entryOf(slateEntry('s1'))], 'audio-volume', 'volume')).toEqual({
      state: 'absent',
    })
  })
})

describe('several texts and several shape groups (#1145, step 5b)', () => {
  const textOf = (overlay: TextOverlay): SelectedElement => ({ kind: 'text', id: overlay.id, element: overlay })
  const groupOf = (group: ShapeGroup): SelectedElement => ({ kind: 'shape-group', id: group.id, element: group })

  it('shares Text style between texts, and Timing and fades between shape groups', () => {
    expect(sharedSettingsGroups([textOf(text()), textOf(text({ id: 'x2' }))])).toEqual(['text-style'])
    const second = defaultShapeGroup('g2', 's2', 4)
    expect(sharedSettingsGroups([groupOf(shapes), groupOf(second)])).toEqual(['shape-timing'])
  })

  it('reads each style field as the same or mixed', () => {
    const a = text({ font: 'serif', size: 0.1, bold: true })
    const b = text({ id: 'x2', font: 'sans', size: 0.1, bold: false })
    const both = [textOf(a), textOf(b)]
    expect(sharedValue(both, 'text-style', 'font')).toEqual({ state: 'mixed' })
    expect(sharedValue(both, 'text-style', 'size')).toEqual({ state: 'same', value: 0.1 })
    expect(sharedValue(both, 'text-style', 'bold')).toEqual({ state: 'mixed' })
    expect(sharedValue(both, 'text-style', 'color')).toEqual({ state: 'same', value: '#ffffff' })
  })

  it('sets one style field on every text and keeps each one\'s others, as one Undo step', () => {
    const a = text({ font: 'serif', size: 0.1, bold: true, fadeIn: 0.5 })
    const b = text({ id: 'x2', offset: 4, color: '#ff0000' })
    const state: TimelineState = { entries: [], transitions: [], texts: [a, b] }
    const before: TimelineHistory = { past: [], present: state, future: [] }
    const after = timelineHistoryReducer(before, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach([textOf(a), textOf(b)], 'text-style', { size: 0.2 }),
    })
    expect(after.past).toHaveLength(1)
    const [nextA, nextB] = after.present.texts ?? []
    expect([nextA.size, nextB.size]).toEqual([0.2, 0.2])
    expect([nextA.font, nextA.bold, nextA.fadeIn]).toEqual(['serif', true, 0.5])
    expect([nextB.font, nextB.color, nextB.offset]).toEqual(['sans', '#ff0000', 4])
    expect(timelineHistoryReducer(after, { type: 'edit-undone' }).present).toBe(state)
  })

  it("switches every text's entrance, each keeping its own length (#1422)", () => {
    const quick = text({ fadeIn: 0.3 })
    const popping = text({ id: 'x2', duration: 0.4, entrance: { kind: 'pop', duration: 0.4 } })
    const none = text({ id: 'x3', duration: 0.4 })
    const all = [quick, popping, none]
    expect(sharedReading(all.map(textOf), 'text-style', textEntranceChoice)).toEqual({ state: 'mixed' })
    const next = timelineReducer(
      { entries: [], transitions: [], texts: all },
      {
        type: 'settings-pasted-to-each',
        targets: settingsForEach(all.map(textOf), 'text-style', (own) => withTextEntrance(own, 'slide-up')),
      },
    )
    expect(next.texts?.map((overlay) => overlay.entrance)).toEqual([
      { kind: 'slide-up', duration: 0.3 },
      { kind: 'slide-up', duration: 0.4 },
      // Half a second, fitted to its own window.
      { kind: 'slide-up', duration: 0.4 },
    ])
    expect(sharedReading((next.texts ?? []).map(textOf), 'text-style', textEntranceChoice)).toEqual({ state: 'same', value: 'slide-up' })
  })

  it("switches every text's exit, each keeping its own length and its entrance (#1424)", () => {
    const quick = text({ fadeOut: 0.3 })
    const popping = text({ id: 'x2', duration: 1, entrance: { kind: 'pop', duration: 0.8 } })
    const all = [quick, popping]
    expect(sharedReading(all.map(textOf), 'text-style', textExitChoice)).toEqual({ state: 'same', value: 'fade' })
    const next = timelineReducer(
      { entries: [], transitions: [], texts: all },
      {
        type: 'settings-pasted-to-each',
        targets: settingsForEach(all.map(textOf), 'text-style', (own) => withTextExit(own, 'slide-down')),
      },
    )
    expect(next.texts?.map((overlay) => overlay.exit?.kind)).toEqual(['slide-down', 'slide-down'])
    expect(next.texts?.[0].exit?.duration).toBe(0.3)
    // Half a second, fitted to what its entrance leaves.
    expect(next.texts?.[1].exit?.duration).toBeCloseTo(0.2, 10)
    expect(next.texts?.[1].entrance).toEqual({ kind: 'pop', duration: 0.8 })
  })

  it('clamps a text fade to each text\'s own window', () => {
    const short = text({ duration: 2 })
    const long = text({ id: 'x2', duration: 10 })
    const next = timelineReducer(
      { entries: [], transitions: [], texts: [short, long] },
      { type: 'settings-pasted-to-each', targets: settingsForEach([textOf(short), textOf(long)], 'text-style', { fadeIn: 5 }) },
    )
    expect(next.texts?.map((overlay) => overlay.fadeIn)).toEqual([2, 5])
  })

  it('gives a mixed Color box a near-black that none of the texts has, so picking black still changes it', () => {
    const red = textOf(text({ color: '#ff0000' }))
    const black = textOf(text({ id: 'x2', color: '#000000' }))
    expect(mixedColorSwatch([red, black])).toBe('#000001')
    const nearBlack = textOf(text({ id: 'x3', color: '#000001' }))
    const nextNearBlack = textOf(text({ id: 'x4', color: '#000002' }))
    expect(mixedColorSwatch([red, black, nearBlack, nextNearBlack])).toBe('#000003')
  })

  it('claims only the edited field on an imported subtitle, as its own edit would (#250)', () => {
    const subtitle = text({ subtitle: true, content: 'Hello' })
    const plain = text({ id: 'x2' })
    const next = timelineReducer(
      { entries: [], transitions: [], texts: [subtitle, plain] },
      {
        type: 'settings-pasted-to-each',
        targets: settingsForEach([textOf(subtitle), textOf(plain)], 'text-style', { color: '#00ff00' }),
      },
    )
    expect(next.texts?.[0].color).toBe('#00ff00')
    expect(next.texts?.[0].styleOverrides).toEqual(['color'])
    expect(next.texts?.[1].color).toBe('#00ff00')
  })

  it('sets one timing field on every shape group and keeps each one\'s others', () => {
    const a: ShapeGroup = { ...defaultShapeGroup('g1', 's1', 0), fadeIn: 0.5, fadeOut: 1 }
    const b: ShapeGroup = { ...defaultShapeGroup('g2', 's2', 6), drawOn: 1.5 }
    const next = timelineReducer(
      { entries: [], transitions: [], shapeGroups: [a, b] },
      { type: 'settings-pasted-to-each', targets: settingsForEach([groupOf(a), groupOf(b)], 'shape-timing', { offset: 2 }) },
    )
    const [nextA, nextB] = next.shapeGroups ?? []
    expect([nextA.offset, nextB.offset]).toEqual([2, 2])
    expect([nextA.fadeIn, nextA.fadeOut, nextA.drawOn]).toEqual([0.5, 1, undefined])
    expect([nextB.fadeIn, nextB.drawOn]).toEqual([undefined, 1.5])
    expect(nextA.shapes).toBe(a.shapes)
  })

  it('reads the entrance per group, and switches each group as withShapeEntrance would', () => {
    const fading: ShapeGroup = { ...defaultShapeGroup('g1', 's1', 0), fadeIn: 0.5 }
    const plain: ShapeGroup = { ...defaultShapeGroup('g2', 's2', 4), duration: 0.6 }
    const drawing: ShapeGroup = { ...defaultShapeGroup('g3', 's3', 8), drawOn: 2, fadeOut: 0.5 }
    const groups = [fading, plain, drawing]
    const selected = groups.map(groupOf)
    expect(sharedReading(selected, 'shape-timing', timingEntrance)).toEqual({ state: 'mixed' })
    expect(sharedReading(selected.slice(0, 2), 'shape-timing', timingEntrance)).toEqual({ state: 'same', value: 'fade' })

    for (const entrance of ['draw-on', 'fade'] as const) {
      const next = timelineReducer(
        { entries: [], transitions: [], shapeGroups: groups },
        {
          type: 'settings-pasted-to-each',
          targets: settingsForEach(selected, 'shape-timing', (own) => timingWithEntrance(own, entrance)),
        },
      )
      expect(next.shapeGroups).toEqual(groups.map((group) => withShapeEntrance(group, entrance)))
    }
  })

  it('switches the settings a paste carries exactly as withShapeEntrance switches the group', () => {
    const cases: ShapeGroup[] = [
      { ...defaultShapeGroup('a', 's', 0), fadeIn: 0.5 },
      { ...defaultShapeGroup('b', 's', 0), duration: 0.4 },
      { ...defaultShapeGroup('c', 's', 0) },
      { ...defaultShapeGroup('d', 's', 0), drawOn: 2, fadeOut: 1 },
    ]
    for (const group of cases) {
      for (const entrance of ['fade', 'draw-on'] as const) {
        const own = copyElementSettings('shape-group', group)?.['shape-timing']
        const expected = copyElementSettings('shape-group', withShapeEntrance(group, entrance))?.['shape-timing']
        expect(own && timingWithEntrance(own, entrance)).toEqual(expected)
      }
    }
  })
})

describe("the picture's Color and Orientation (#1145, step 5c-i)", () => {
  const overlayOf = (each: VideoOverlay): SelectedElement => ({ kind: 'video-overlay', id: each.id, element: each })
  const a = videoEntry({ id: 'a', colorAdjustments: { brightness: 150, look: 'sepia' }, orientation: { rotation: 90, flipH: true } })
  const b = videoEntry({ id: 'b', clipId: 'c2', colorAdjustments: { brightness: 50, contrast: 120 } })
  const cam = overlay({ orientation: { flipV: true } })
  const state: TimelineState = { entries: [a, b], transitions: [], videoOverlays: [cam] }
  const elements = [entryOf(a), entryOf(b), overlayOf(cam)]
  /** The same three as they stand in `current`, for an edit made after another. */
  const selectedIn = (current: TimelineState): SelectedElement[] => [
    ...current.entries.map(entryOf),
    ...(current.videoOverlays ?? []).map(overlayOf),
  ]

  it('is shared by clips and overlays, and by no text, track or slate', () => {
    expect(sharedSettingsGroups(elements).slice(0, 2)).toEqual(['color', 'orientation'])
    expect(sharedSettingsGroups([entryOf(a), trackOf(track())])).toEqual(['audio-volume', 'clean-up', 'audio-fades'])
    expect(sharedSettingsGroups([entryOf(a), entryOf(slateEntry('s', '#000000', 3))])).toEqual([])
  })

  it('reads each dial, the look, the rotation and each flip as the same or mixed, an untouched element as identity', () => {
    expect(sharedReading(elements, 'color', colorDial('brightness'))).toEqual({ state: 'mixed' })
    // Only b has a contrast; a and the overlay read 100, so it is mixed.
    expect(sharedReading(elements, 'color', colorDial('contrast'))).toEqual({ state: 'mixed' })
    // None has a saturation: all read 100.
    expect(sharedReading(elements, 'color', colorDial('saturation'))).toEqual({ state: 'same', value: 100 })
    expect(sharedReading(elements, 'color', colorLook)).toEqual({ state: 'mixed' })
    expect(sharedReading([entryOf(b), overlayOf(cam)], 'color', colorLook)).toEqual({ state: 'same', value: 'none' })
    expect(sharedReading(elements, 'orientation', orientationRotation)).toEqual({ state: 'mixed' })
    expect(sharedReading([entryOf(b), overlayOf(cam)], 'orientation', orientationRotation)).toEqual({ state: 'same', value: 0 })
    expect(sharedReading(elements, 'orientation', orientationFlip('flipH'))).toEqual({ state: 'mixed' })
    expect(sharedReading([entryOf(a), entryOf(b)], 'orientation', orientationFlip('flipV'))).toEqual({ state: 'same', value: false })
  })

  it('sets one dial on every element and keeps each one\'s other dials and look, as one Undo step', () => {
    const before: TimelineHistory = { past: [], present: state, future: [] }
    const after = timelineHistoryReducer(before, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'color', withColorChange({ brightness: 80 })),
    })
    expect(after.past).toHaveLength(1)
    expect(after.present.entries.map((entry) => entry.colorAdjustments)).toEqual([
      { brightness: 80, look: 'sepia' },
      { brightness: 80, contrast: 120 },
    ])
    expect(after.present.videoOverlays?.[0].colorAdjustments).toEqual({ brightness: 80 })
    // Orientation is another group, untouched.
    expect(after.present.entries[0].orientation).toEqual({ rotation: 90, flipH: true })
    expect(timelineHistoryReducer(after, { type: 'edit-undone' }).present).toBe(state)
  })

  it('stores a dial set to 100, or the look set to none, as no field, and an all-identity set as no key', () => {
    const plain = timelineReducer(state, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'color', withColorChange({ brightness: 100 })),
    })
    expect(plain.entries[0].colorAdjustments).toEqual({ look: 'sepia' })
    expect(plain.entries[1].colorAdjustments).toEqual({ contrast: 120 })
    expect(plain.videoOverlays?.[0]).not.toHaveProperty('colorAdjustments')
    const noLook = timelineReducer(plain, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(selectedIn(plain), 'color', withColorChange({ look: undefined })),
    })
    expect(noLook.entries[0]).not.toHaveProperty('colorAdjustments')
    expect(noLook.entries[1].colorAdjustments).toEqual({ contrast: 120 })
    // Reset on all: every key gone.
    const reset = timelineReducer(state, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'color', { adjustments: undefined }),
    })
    expect(reset.entries.map((entry) => 'colorAdjustments' in entry)).toEqual([false, false])
  })

  it('sets the rotation or a flip on every element and keeps the rest of each one\'s orientation', () => {
    const turned = timelineReducer(state, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'orientation', withOrientationChange({ rotation: 180 })),
    })
    expect(turned.entries.map((entry) => entry.orientation)).toEqual([{ rotation: 180, flipH: true }, { rotation: 180 }])
    expect(turned.videoOverlays?.[0].orientation).toEqual({ rotation: 180, flipV: true })
    // 0° is no rotation stored, and an element left with no flip has no key.
    const straight = timelineReducer(turned, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(selectedIn(turned), 'orientation', withOrientationChange({ rotation: undefined })),
    })
    expect(straight.entries[0].orientation).toEqual({ flipH: true })
    expect(straight.entries[1]).not.toHaveProperty('orientation')
    const mirrored = timelineReducer(state, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'orientation', withOrientationChange({ flipH: false })),
    })
    expect(mirrored.entries[0].orientation).toEqual({ rotation: 90 })
    expect(mirrored.videoOverlays?.[0].orientation).toEqual({ flipV: true })
    expect(mirrored.entries[1]).not.toHaveProperty('orientation')
    const reset = timelineReducer(state, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'orientation', { orientation: undefined }),
    })
    expect([...reset.entries, ...(reset.videoOverlays ?? [])].some((each) => 'orientation' in each)).toBe(false)
  })
})

describe('the picture\'s Crop, Background fill, Spotlight and Redact, read and cleared whole (#1145, steps 5c-ii and 5c-iii)', () => {
  const overlayOf = (each: VideoOverlay): SelectedElement => ({ kind: 'video-overlay', id: each.id, element: each })
  const blurBox = (id: string, left = 0.1): RedactionRegion => ({
    id,
    left,
    top: 0.1,
    width: 0.2,
    height: 0.2,
    start: 0,
    end: 4,
    style: 'blur',
    strength: 12,
  })
  const light = (id: string): SpotlightRegion => ({
    id,
    left: 0.35,
    top: 0.4,
    width: 0.3,
    height: 0.2,
    start: 1,
    end: 3,
    shape: 'oval',
    dim: 0.55,
  })

  it('every picture group is shown with several selected: Color and Orientation as fields, the other four whole', () => {
    expect(['crop', 'background-fill', 'spotlight', 'redaction'].every((group) => isWholeValueGroup(group as never))).toBe(true)
    expect(['color', 'orientation', 'audio-volume', 'text-style'].some((group) => isWholeValueGroup(group as never))).toBe(false)
  })

  it('reads None when none has it, the value when all have an equal one, and Mixed otherwise', () => {
    const plain = [entryOf(videoEntry({ id: 'a' })), entryOf(videoEntry({ id: 'b' }))]
    expect(sharedWhole(plain, 'crop')).toEqual({ state: 'none' })
    expect(sharedWhole(plain, 'background-fill')).toEqual({ state: 'none' })
    expect(sharedWhole(plain, 'spotlight')).toEqual({ state: 'none' })
    expect(sharedWhole(plain, 'redaction')).toEqual({ state: 'none' })

    const crop = { left: 0.1, right: 0.1, top: 0.05, bottom: 0.05 }
    const cropped = [entryOf(videoEntry({ id: 'a', crop })), overlayOf(overlay({ crop: { ...crop } }))]
    expect(sharedWhole(cropped, 'crop')).toEqual({ state: 'same', value: crop })
    // One cropped and one not is Mixed, and so are two different crops.
    expect(sharedWhole([entryOf(videoEntry({ id: 'a', crop })), entryOf(videoEntry({ id: 'b' }))], 'crop')).toEqual({ state: 'mixed' })
    expect(sharedWhole([entryOf(videoEntry({ id: 'b' })), entryOf(videoEntry({ id: 'a', crop }))], 'crop')).toEqual({ state: 'mixed' })
    expect(
      sharedWhole([entryOf(videoEntry({ id: 'a', crop })), entryOf(videoEntry({ id: 'b', crop: { left: 0.2 } }))], 'crop'),
    ).toEqual({ state: 'mixed' })

    const blurred = [
      entryOf(videoEntry({ id: 'a', backgroundFill: { kind: 'blur' } })),
      entryOf(videoEntry({ id: 'b', backgroundFill: { kind: 'blur' } })),
    ]
    expect(sharedWhole(blurred, 'background-fill')).toEqual({ state: 'same', value: { kind: 'blur' } })
    expect(
      sharedWhole(
        [
          entryOf(videoEntry({ id: 'a', backgroundFill: { kind: 'color', color: '#112233' } })),
          entryOf(videoEntry({ id: 'b', backgroundFill: { kind: 'color', color: '#112234' } })),
        ],
        'background-fill',
      ),
    ).toEqual({ state: 'mixed' })
  })

  it('compares region lists without their ids, which name a region within one element only', () => {
    // Drawn alike on each clip, each list with its own ids: the same regions.
    const a = videoEntry({ id: 'a', redactions: [blurBox('r1'), blurBox('r2', 0.5)], spotlights: [light('s1')] })
    const b = videoEntry({ id: 'b', redactions: [blurBox('x7'), blurBox('x8', 0.5)], spotlights: [light('s9')] })
    const same = sharedWhole([entryOf(a), entryOf(b)], 'redaction')
    expect(same.state).toBe('same')
    expect(sharedWhole([entryOf(a), entryOf(b)], 'spotlight').state).toBe('same')
    // A region moved, or one fewer, is Mixed.
    const moved = videoEntry({ id: 'c', redactions: [blurBox('r1'), blurBox('r2', 0.6)] })
    expect(sharedWhole([entryOf(a), entryOf(moved)], 'redaction')).toEqual({ state: 'mixed' })
    const fewer = videoEntry({ id: 'd', redactions: [blurBox('r1')] })
    expect(sharedWhole([entryOf(a), entryOf(fewer)], 'redaction')).toEqual({ state: 'mixed' })
  })

  it('is absent where an element does not hold the group: an overlay has no background fill', () => {
    expect(sharedWhole([entryOf(videoEntry()), overlayOf(overlay())], 'background-fill')).toEqual({ state: 'absent' })
    expect(sharedWhole([], 'crop')).toEqual({ state: 'absent' })
  })

  it('summarises a shared value in a few words', () => {
    expect(wholeValueSummary('crop', { left: 0.1, right: 0.1, top: 0.05, bottom: 0.05 })).toBe('keeps 80% × 90%')
    expect(wholeValueSummary('crop', { top: 0.25 })).toBe('keeps 100% × 75%')
    expect(wholeValueSummary('background-fill', { kind: 'blur' })).toBe('Blurred')
    expect(wholeValueSummary('background-fill', { kind: 'color', color: '#112233' })).toBe('Color #112233')
    expect(wholeValueSummary('redaction', [blurBox('r1')])).toBe('1 region')
    expect(wholeValueSummary('spotlight', [light('s1'), light('s2')])).toBe('2 regions')
  })

  it('Clear on all clears the group on every element as one Undo step, leaving no key and every other group alone', () => {
    const a = videoEntry({
      id: 'a',
      crop: { left: 0.1 },
      backgroundFill: { kind: 'blur' },
      redactions: [blurBox('r1')],
      spotlights: [light('s1')],
      colorAdjustments: { brightness: 150 },
    })
    const b = videoEntry({ id: 'b', clipId: 'c2', crop: { top: 0.2 } })
    const cam = overlay({ crop: { right: 0.3 }, redactions: [blurBox('r5')] })
    const state: TimelineState = { entries: [a, b], transitions: [], videoOverlays: [cam] }
    const elements = [entryOf(a), entryOf(b), overlayOf(cam)]
    const before: TimelineHistory = { past: [], present: state, future: [] }
    const cleared = timelineHistoryReducer(before, { type: 'settings-pasted-to-each', targets: clearedForEach(elements, 'crop') })
    expect(cleared.past).toHaveLength(1)
    expect([...cleared.present.entries, ...(cleared.present.videoOverlays ?? [])].some((each) => 'crop' in each)).toBe(false)
    // The other groups are untouched.
    expect(cleared.present.entries[0].backgroundFill).toEqual({ kind: 'blur' })
    expect(cleared.present.entries[0].colorAdjustments).toEqual({ brightness: 150 })
    expect(cleared.present.videoOverlays?.[0].redactions).toHaveLength(1)
    expect(timelineHistoryReducer(cleared, { type: 'edit-undone' }).present).toBe(state)

    const noRegions = timelineReducer(state, { type: 'settings-pasted-to-each', targets: clearedForEach(elements, 'redaction') })
    expect([...noRegions.entries, ...(noRegions.videoOverlays ?? [])].some((each) => 'redactions' in each)).toBe(false)
    const noLights = timelineReducer(state, { type: 'settings-pasted-to-each', targets: clearedForEach(elements, 'spotlight') })
    expect(noLights.entries[0]).not.toHaveProperty('spotlights')
    const noFill = timelineReducer(state, {
      type: 'settings-pasted-to-each',
      targets: clearedForEach([entryOf(a), entryOf(b)], 'background-fill'),
    })
    expect(noFill.entries[0]).not.toHaveProperty('backgroundFill')
    // An element that does not hold the group gets no target: an overlay has no fill.
    expect(clearedForEach(elements, 'background-fill').map(({ id }) => id)).toEqual(['a', 'b'])
  })
})

describe('settingsForEach and settings-pasted-to-each (#1145, step 5)', () => {
  const a = videoEntry({ id: 'a', volume: 0.25, muted: true, fadeIn: 1, fadeOut: 2 })
  const b = videoEntry({ id: 'b', clipId: 'c2', volume: 2, fadeIn: 3 })
  const music = track({ volume: 0.8, fadeOut: 1.5 })
  const state: TimelineState = { entries: [a, b], transitions: [], audioTracks: [music] }
  const elements = [entryOf(a), entryOf(b), trackOf(music)]

  it('gives each element its own group with only the one field changed', () => {
    expect(settingsForEach(elements, 'audio-volume', { volume: 0.5 })).toEqual([
      { kind: 'entry', id: 'a', settings: { 'audio-volume': { volume: 0.5, muted: true } } },
      { kind: 'entry', id: 'b', settings: { 'audio-volume': { volume: 0.5, muted: false } } },
      // A track has no mute, so none is sent to it.
      { kind: 'audio-track', id: 't1', settings: { 'audio-volume': { volume: 0.5 } } },
    ])
  })

  it('sets one field on every element and keeps each one\'s other values', () => {
    const volume = timelineReducer(state, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'audio-volume', { volume: 0.5 }),
    })
    expect(volume.entries.map((entry) => [entry.volume, entry.muted ?? false])).toEqual([
      [0.5, true],
      [0.5, false],
    ])
    expect(volume.audioTracks?.[0].volume).toBe(0.5)
    expect(volume.audioTracks?.[0]).not.toHaveProperty('muted')

    const fades = timelineReducer(state, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'audio-fades', { fadeIn: 0.5 }),
    })
    expect(fades.entries.map((entry) => [entry.fadeIn, entry.fadeOut ?? 0])).toEqual([
      [0.5, 2],
      [0.5, 0],
    ])
    expect([fades.audioTracks?.[0].fadeIn, fades.audioTracks?.[0].fadeOut]).toEqual([0.5, 1.5])
  })

  it('clamps each element as its own paste would', () => {
    const shortClip = videoEntry({ id: 's', outPoint: 2 })
    const both = [entryOf(shortClip), entryOf(b)]
    const next = timelineReducer(
      { entries: [shortClip, b], transitions: [] },
      { type: 'settings-pasted-to-each', targets: settingsForEach(both, 'audio-fades', { fadeIn: 5 }) },
    )
    expect(next.entries.map((entry) => entry.fadeIn)).toEqual([2, 5])
  })

  it('is one Undo step, and a change to nothing is no step at all', () => {
    const before: TimelineHistory = { past: [], present: state, future: [] }
    const after = timelineHistoryReducer(before, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'audio-volume', { volume: 0.5 }),
    })
    expect(after.past).toHaveLength(1)
    expect(timelineHistoryReducer(after, { type: 'edit-undone' }).present).toBe(state)

    const unchanged = timelineHistoryReducer(before, {
      type: 'settings-pasted-to-each',
      targets: settingsForEach(elements, 'audio-fades', {}),
    })
    expect(unchanged).toBe(before)
  })
})
