import { describe, expect, it } from 'vitest'
import type { AudioTrack } from '../timeline'
import { LIST, shownId, soundProject, track, world } from '../../test/walkthroughWorld'
import { DUCK_LEVEL_WALKTHROUGH, DUCK_WALKTHROUGH } from './audio'
import { currentStep } from './engine'
import type { WalkthroughStep } from './engine'

/**
 * The Audio page's walkthroughs, step by step.
 */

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
