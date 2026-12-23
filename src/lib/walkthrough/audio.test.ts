import { describe, expect, it } from 'vitest'
import { timelineReducer } from '../timeline'
import type { AudioTrack, TimelineEntry, TimelineState } from '../timeline'
import { entry, exactly, LIST, shownId, SOUND, soundProject, track, VIDEO, world } from '../../test/walkthroughWorld'
import {
  AUDIO_FADE_WALKTHROUGH,
  AUDIO_TRACK_WALKTHROUGH,
  CLEAN_UP_VOICE_WALKTHROUGH,
  DUCK_LEVEL_WALKTHROUGH,
  DUCK_WALKTHROUGH,
  END_WITH_VIDEO_WALKTHROUGH,
  EXTRACT_AUDIO_WALKTHROUGH,
  FIT_PHOTOS_WALKTHROUGH,
  MATCH_LEVELS_WALKTHROUGH,
  REPEAT_TO_END_WALKTHROUGH,
  VOLUME_CHANGE_WALKTHROUGH,
  VOLUME_WALKTHROUGH,
} from './audio'
import { currentStep } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughWorld } from './engine'

/**
 * The Audio page's walkthroughs, step by step.
 */

describe('audio track walkthroughs (#1307, batch 6)', () => {
  const POSITION = 'audio track Horizon.webm at position 1'
  const field = (label: string) => `${LIST} [aria-label="${label}"]`

  it.each([
    [
      AUDIO_TRACK_WALKTHROUGH,
      {
        'track-start': `Start time of ${POSITION} in seconds`,
        // Several fields in one step (#1375).
        'track-trim': [`Trim in point of ${POSITION} in seconds`, `Trim out point of ${POSITION} in seconds`, `Trim ${POSITION} in the Trim window`],
      },
    ],
    [VOLUME_WALKTHROUGH, { 'track-volume': `Volume of ${POSITION} (0 to 4)` }],
    [AUDIO_FADE_WALKTHROUGH, { 'track-fade-in': `Fade-in of ${POSITION} in seconds`, 'track-fade-out': `Fade-out of ${POSITION} in seconds` }],
  ] as const)('$id: a sound, no clip, then its fields in turn, each with Next', (walkthrough, fields) => {
    // No Clip opening: an empty project starts at the sound.
    expect(shownId(currentStep(walkthrough, world()))).toBe('enable-sound-library')
    const acknowledged: string[] = []
    for (const [id, labels] of Object.entries<string | readonly string[]>(fields)) {
      const selectors = [labels].flat().map(field)
      const project = world({
        timeline: { entries: [], audioTracks: [track('t1')] },
        present: (target) => target.selector === selectors[0],
        acknowledged: new Set(acknowledged),
      })
      const shown = currentStep(walkthrough, project)
      expect(shownId(shown)).toBe(id)
      if (shown.kind !== 'step') throw new Error('expected a step')
      expect(shown.step.next).toBe(true)
      const target = shown.step.target(project)
      expect([target, ...(target?.also ?? [])].map((each) => each?.selector)).toEqual(selectors)
      acknowledged.push(`${id}@t1`)
    }
    const after = (id: string) =>
      shownId(
        currentStep(
          walkthrough,
          world({ timeline: { entries: [], audioTracks: [track(id)] }, acknowledged: new Set(acknowledged) }),
        ),
      )
    expect(after('t1')).toBe('finish')
    // Another track in its place is walked through afresh.
    expect(after('t2')).toBe(Object.keys(fields)[0])
  })

  it('Match levels: pressed once its report shows; the report passed, dismissing it undoes nothing', () => {
    const REPORT = `${LIST} .timeline-match-report`
    const at = (page: readonly string[], acknowledged: readonly string[] = []) =>
      currentStep(MATCH_LEVELS_WALKTHROUGH, soundProject({ tracks: [track('t1')], page, acknowledged }))
    const press = at([])
    expect(shownId(press)).toBe('press-match-levels')
    if (press.kind !== 'step') throw new Error('expected a step')
    expect(press.step.target(soundProject())).toEqual({ selector: `${LIST} .timeline-match-levels` })
    const report = at([REPORT])
    expect(shownId(report)).toBe('match-report')
    if (report.kind !== 'step') throw new Error('expected a step')
    expect(report.step.target(soundProject())).toEqual({ selector: REPORT })
    expect(shownId(at([REPORT], ['match-report@']))).toBe('finish')
    expect(shownId(at([], ['match-report@']))).toBe('finish')
  })
})

describe("the track's ⋯ and + Effect ▾, and Extract audio (#1307, batch 16)", () => {
  const photo = (id: string): TimelineEntry => entry({ id, clipId: `photo-${id}`, name: 'logo.png', kind: 'image', duration: 5, outPoint: 5 })
  const row = (position: number) => `audio track Horizon.webm at position ${position}`
  const menu = (position: number) => `[role="menu"][aria-label="More actions for ${row(position)}"]`
  const more = (position: number) => `${LIST} [aria-label="More actions for ${row(position)}"]`
  /** The step shown on `timeline`, and what it points at. The clip lasts 10 s. */
  const at = (walkthrough: Walkthrough, timeline: Partial<TimelineState>, over: Partial<WalkthroughWorld> & { page?: string[] } = {}) => {
    const { page = [], ...rest } = over
    const state = world({ timeline: { entries: [entry({ id: 'e1' })], ...timeline }, library: [VIDEO], present: exactly(page), ...rest })
    const step = currentStep(walkthrough, state)
    return [shownId(step), step.kind === 'finish' ? null : step.step.target(state)?.selector]
  }
  const lasting = (id: string, outPoint: number, offset = 0): AudioTrack => ({ ...track(id), outPoint, offset })

  it('End with video: a sound past the end, its ⋯, the item; what the item leaves is done, and Undo of it is not', () => {
    const long: TimelineState = { entries: [entry({ id: 'e1' })], audioTracks: [lasting('t1', 30)] }
    expect(at(END_WITH_VIDEO_WALKTHROUGH, {})[0]).toBe('enable-sound-library')
    expect(at(END_WITH_VIDEO_WALKTHROUGH, long)).toEqual(['open-row-menu', more(1)])
    const item = `${menu(1)} [role="menuitem"]`
    expect(at(END_WITH_VIDEO_WALKTHROUGH, long, { page: [menu(1), item] })).toEqual(['choose-row-item', item])
    expect(at(END_WITH_VIDEO_WALKTHROUGH, timelineReducer(long, { type: 'audio-track-ended-with-video', id: 't1' }))[0]).toBe('finish')
    // Greyed for a sound that stops first, until a longer one is added: then that one's row.
    const short = lasting('t1', 4)
    expect(at(END_WITH_VIDEO_WALKTHROUGH, { audioTracks: [short] })).toEqual(['needs-longer-sound', '.library-panel .library-header'])
    const library = [VIDEO, SOUND, { ...SOUND, name: 'long.wav' }]
    expect(at(END_WITH_VIDEO_WALKTHROUGH, { audioTracks: [short] }, { library: library.slice(0, 2) })[1]).toBe('.library-panel .library-header')
    expect(at(END_WITH_VIDEO_WALKTHROUGH, { audioTracks: [short] }, { library })[1]).toBe('.library-panel [aria-label="Add long.wav to timeline"]')
    expect(at(END_WITH_VIDEO_WALKTHROUGH, { audioTracks: [short, lasting('t2', 30)] })).toEqual(['open-row-menu', more(2)])
  })

  it('Repeat to end of video: a sound that ends first, or its Out to make it so, then the item', () => {
    expect(at(REPEAT_TO_END_WALKTHROUGH, { audioTracks: [lasting('t1', 30)] }, { page: [`${LIST} [aria-label="Trim out point of ${row(1)} in seconds"]`] })).toEqual([
      'needs-shorter-sound',
      `${LIST} [aria-label="Trim out point of ${row(1)} in seconds"]`,
    ])
    const short: TimelineState = { entries: [entry({ id: 'e1' })], audioTracks: [lasting('t1', 4)] }
    expect(at(REPEAT_TO_END_WALKTHROUGH, short)).toEqual(['open-row-menu', more(1)])
    const repeated = timelineReducer(short, { type: 'audio-track-repeated-to-end', id: 't1', newIds: ['c1', 'c2'] })
    expect(repeated.audioTracks).toHaveLength(3)
    expect(at(REPEAT_TO_END_WALKTHROUGH, repeated)[0]).toBe('finish')
    // Another track of the clip somewhere else is not a repeat.
    expect(at(REPEAT_TO_END_WALKTHROUGH, { audioTracks: [lasting('t1', 4), lasting('t2', 4, 5)] })[0]).toBe('open-row-menu')
  })

  it('Fit photos: a photo in the library, then in the video, a sound with room for it, then the item', () => {
    // A video alone is no photo, so Sample media's Images are offered.
    const on = { pluginOn: () => true }
    const images = '.free-media-dialog [role="group"][aria-label="Sample media"] section[aria-label="Images"]'
    expect(at(FIT_PHOTOS_WALKTHROUGH, {})[0]).toBe('enable-sample-media')
    expect(at(FIT_PHOTOS_WALKTHROUGH, {}, { ...on, page: [images] })).toEqual(['add-clip', images])
    const library = [VIDEO, { kind: 'image' as const, name: 'logo.png' }]
    expect(at(FIT_PHOTOS_WALKTHROUGH, {}, { library })).toEqual([
      'add-photo-to-timeline',
      '.library-panel [aria-label="Add logo.png to timeline"]',
    ])
    const project: TimelineState = { entries: [entry({ id: 'e1' }), photo('p1'), photo('p2')], audioTracks: [lasting('t1', 30)] }
    expect(at(FIT_PHOTOS_WALKTHROUGH, { ...project, audioTracks: [] })[0]).toBe('enable-sound-library')
    expect(at(FIT_PHOTOS_WALKTHROUGH, project)).toEqual(['open-row-menu', more(1)])
    // The 10 s clip alone reaches the end of a 10 s sound.
    expect(at(FIT_PHOTOS_WALKTHROUGH, { ...project, audioTracks: [lasting('t1', 10)] })[0]).toBe('needs-longer-sound')
    const fitted = timelineReducer(project, { type: 'photos-fitted-to-track', trackId: 't1' })
    expect(fitted.entries[1].duration).toBeCloseTo(10)
    expect(at(FIT_PHOTOS_WALKTHROUGH, fitted)[0]).toBe('finish')
  })

  it('Volume change: + Effect ▾ on the row, its item, then when and how loud, each with Next', () => {
    const audioTracks = [track('t1')]
    const changed = [{ ...track('t1'), volumeChanges: [{ id: 'v1', start: 0, length: 2, level: 0.2 }] }]
    const effects = `[role="menu"][aria-label="+ Effect on ${row(1)}"]`
    // A sound is all it needs.
    const shown = (tracks: AudioTrack[], over: Parameters<typeof at>[2] = {}) => at(VOLUME_CHANGE_WALKTHROUGH, { entries: [], audioTracks: tracks }, over)
    expect(shown(audioTracks)).toEqual(['open-track-effect-menu', `${LIST} [aria-label="+ Effect on ${row(1)}"]`])
    expect(shown(audioTracks, { page: [effects] })).toEqual(['choose-volume-change', `${effects} [role="menuitem"]`])
    expect(shown(changed)[0]).toBe('volume-change-time')
    const acknowledged = new Set(['volume-change-time@t1'])
    expect(shown(changed, { acknowledged })[0]).toBe('volume-change-level')
    expect(shown(changed, { acknowledged: new Set([...acknowledged, 'volume-change-level@t1']) })[0]).toBe('finish')
    // Undo of it brings the menu back.
    expect(shown(audioTracks, { acknowledged })[0]).toBe('open-track-effect-menu')
  })

  it('Extract audio: a video\'s ⋯ and its item, until the library holds a sound made from one', () => {
    const library = [{ kind: 'image' as const, name: 'logo.png' }, VIDEO]
    expect(at(EXTRACT_AUDIO_WALKTHROUGH, { entries: [] }, { library })).toEqual([
      'open-library-menu',
      '.library-panel [aria-label="More actions for clip.webm"]',
    ])
    // A sound imported is not one extracted.
    expect(at(EXTRACT_AUDIO_WALKTHROUGH, {}, { library: [VIDEO, { kind: 'audio', name: 'clip.webm (audio)' }] })[0]).toBe('open-library-menu')
    const extracted = { kind: 'audio' as const, name: 'clip.webm (audio)', extractedFrom: 'clip.webm' }
    expect(at(EXTRACT_AUDIO_WALKTHROUGH, {}, { library: [VIDEO, extracted] })[0]).toBe('finish')
  })
})

describe('the Clean up voice walkthrough (#1418)', () => {
  const POSITION = 'audio track Horizon.webm at position 1'
  const BOX = `${LIST} [aria-label="Clean up voice of ${POSITION}"]`
  const MAINS = `${LIST} [aria-label="Mains frequency of ${POSITION}"]`
  const EXPAND_ROW = `${LIST} [aria-label="Expand ${POSITION}"]`
  const cleaned = { ...track('t1'), cleanUpHz: 50 as const }

  it('is a sound, then its box, then Mains with Next; unticking goes back to the box', () => {
    const at = (tracks: readonly AudioTrack[], acknowledged: readonly string[] = []) =>
      currentStep(CLEAN_UP_VOICE_WALKTHROUGH, soundProject({ tracks, sounds: 1, acknowledged }))
    expect(shownId(currentStep(CLEAN_UP_VOICE_WALKTHROUGH, world()))).toBe('enable-sound-library')
    const box = at([track('t1')])
    expect(shownId(box)).toBe('clean-up-on')
    if (box.kind !== 'step') throw new Error('expected a step')
    expect(box.step.target(soundProject({ tracks: [track('t1')], page: [BOX] }))).toEqual({ selector: BOX })
    expect(box.step.target(soundProject({ tracks: [track('t1')], page: [EXPAND_ROW] }))).toEqual({ selector: EXPAND_ROW })
    const mains = at([cleaned])
    expect(shownId(mains)).toBe('clean-up-mains')
    if (mains.kind !== 'step') throw new Error('expected a step')
    expect(mains.step.target(soundProject({ tracks: [cleaned], page: [MAINS] }))).toEqual({ selector: MAINS })
    expect(shownId(at([cleaned], ['clean-up-mains@t1']))).toBe('finish')
    expect(shownId(at([track('t1')], ['clean-up-mains@t1']))).toBe('clean-up-on')
  })
})

describe('duck walkthroughs (#1307, batch 4)', () => {
  const project = soundProject
  const POSITION = 'audio track Horizon.webm at position 1'
  const DUCK = `${LIST} [aria-label="Duck other audio while ${POSITION} plays"]`
  const LEVEL = `${LIST} [aria-label="Duck level of ${POSITION} (0 to 1)"]`
  const EXPAND_AUDIO = `${LIST} [aria-label="Expand Audio section"]`
  const EXPAND_ROW = `${LIST} [aria-label="Expand ${POSITION}"]`
  const shown = (over: Parameters<typeof project>[0] = {}) => {
    const step = currentStep(DUCK_WALKTHROUGH, project(over))
    if (step.kind === 'finish') return { id: 'finish', target: null, text: '' }
    return { id: step.step.id, target: step.step.target(project(over)), text: step.step.text }
  }

  it('Duck others: the opening, then Duck others on the first track, unfolded first; unticking or Undo goes back', () => {
    // From an empty project, the Clip opening comes first.
    expect(shownId(currentStep(DUCK_WALKTHROUGH, world()))).toBe('enable-sample-media')
    expect(DUCK_WALKTHROUGH.steps.map((step) => step.id).slice(5)).toEqual([
      'enable-sound-library',
      'close-plugins-sound',
      'add-sound',
      'close-free-media-sound',
      'add-sound-to-timeline',
      'duck-on',
    ])
    const duck = shown({ tracks: [track('t1')], sounds: 1, page: [DUCK] })
    expect(duck.id).toBe('duck-on')
    expect(duck.target).toEqual({ selector: DUCK })
    const step = DUCK_WALKTHROUGH.steps.find((each) => each.id === 'duck-on') as WalkthroughStep
    expect(step.panel).toBe('timeline')
    expect(step.target(project({ tracks: [track('t1')], page: [EXPAND_AUDIO] }))).toEqual({ selector: EXPAND_AUDIO })
    expect(step.target(project({ tracks: [track('t1')], page: [EXPAND_ROW] }))).toEqual({ selector: EXPAND_ROW })
    expect(shown({ tracks: [track('t1', true)], sounds: 1 }).id).toBe('finish')
    // Unticked: back to Duck others. The track undone: back to its Add.
    expect(shown({ tracks: [track('t1', false)], sounds: 1 }).id).toBe('duck-on')
    expect(shown({ sounds: 1 }).id).toBe('add-sound-to-timeline')
    // A second track ducking does not do the first's step.
    expect(shown({ tracks: [track('t1'), track('t2', true)], sounds: 1 }).id).toBe('duck-on')
  })

  it('The duck level: Duck others, then the level with Next, remembered per track', () => {
    const at = (tracks: readonly AudioTrack[], acknowledged: readonly string[] = []) =>
      currentStep(DUCK_LEVEL_WALKTHROUGH, project({ tracks, sounds: 1, acknowledged }))
    expect(shownId(at([track('t1')]))).toBe('duck-on')
    const level = at([track('t1', true)])
    expect(shownId(level)).toBe('duck-level')
    if (level.kind !== 'step') throw new Error('expected a step')
    expect(level.step.next).toBe(true)
    expect(level.step.target(project({ tracks: [track('t1', true)], page: [LEVEL] }))).toEqual({ selector: LEVEL })
    expect(shownId(at([track('t1', true)], ['duck-level@t1']))).toBe('finish')
    // Off again: the field goes, so Duck others comes back first.
    expect(shownId(at([track('t1', false)], ['duck-level@t1']))).toBe('duck-on')
    // Another track in its place is walked through afresh.
    expect(shownId(at([track('t2', true)], ['duck-level@t1']))).toBe('duck-level')
  })
})
