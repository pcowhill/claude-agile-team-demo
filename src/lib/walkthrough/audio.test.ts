import { describe, expect, it } from 'vitest'
import type { AudioTrack } from '../timeline'
import { LIST, shownId, soundProject, track, world } from '../../test/walkthroughWorld'
import {
  AUDIO_FADE_WALKTHROUGH,
  AUDIO_TRACK_WALKTHROUGH,
  DUCK_LEVEL_WALKTHROUGH,
  DUCK_WALKTHROUGH,
  MATCH_LEVELS_WALKTHROUGH,
  VOLUME_WALKTHROUGH,
} from './audio'
import { currentStep } from './engine'
import type { WalkthroughStep } from './engine'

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
