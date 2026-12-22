import { describe, expect, it } from 'vitest'
import { clipProject, entry, shownId } from '../../test/walkthroughWorld'
import { currentStep } from './engine'
import type { Walkthrough } from './engine'
import { EXPORT_AUDIO_WALKTHROUGH, EXPORT_LIMIT_WALKTHROUGH, EXPORT_OUTPUT_WALKTHROUGH, EXPORT_WALKTHROUGHS } from './export'

/**
 * The Export page's walkthroughs, step by step. The Export dialog sequence
 * they open with is read in `sequences.test.ts`.
 */

describe('export walkthroughs (#1307, batch 5)', () => {
  const DIALOG = '.export-dialog-actions'
  const FORMATS = '.export-format-options:not(.export-range-options)'
  const SIZE = '.export-settings [aria-label="Export size preset"]'
  const LIMIT = '.export-settings [aria-label="Export size limit"]'
  const project = (page: readonly string[], acknowledged: readonly string[] = []) =>
    clipProject({ entries: [entry({ id: 'e1' })] }, page, acknowledged)
  const at = (walkthrough: Walkthrough, page: readonly string[], acknowledged: readonly string[] = []) =>
    shownId(currentStep(walkthrough, project(page, acknowledged)))

  it('each ends on a settings step, so Export is never asked for', () => {
    for (const walkthrough of EXPORT_WALKTHROUGHS) {
      expect(walkthrough.steps[walkthrough.steps.length - 1].next, walkthrough.id).toBe(true)
      expect(walkthrough.steps.map((step) => step.text).join(' '), walkthrough.id).not.toMatch(/(Press|Click) \*\*Export\*\*/)
    }
  })

  it('Output settings: the size, then width, height and frame rate; an audio-only format is changed first', () => {
    expect(at(EXPORT_OUTPUT_WALKTHROUGH, [DIALOG, SIZE])).toBe('export-size')
    expect(at(EXPORT_OUTPUT_WALKTHROUGH, [DIALOG, SIZE], ['export-size@'])).toBe('export-frame')
    // An audio-only format, on opening or picked half way, has no size to set.
    for (const acknowledged of [[], ['export-size@']]) {
      const step = currentStep(EXPORT_OUTPUT_WALKTHROUGH, project([DIALOG], acknowledged))
      expect(shownId(step)).toBe('choose-format')
      if (step.kind !== 'step') throw new Error('expected a step')
      expect(step.step.target(project([DIALOG]))).toEqual({ selector: FORMATS })
    }
    // Once finished, neither that format nor a closed dialog brings a step back.
    const done = ['export-size@', 'export-frame@']
    for (const page of [[DIALOG, SIZE], [DIALOG], []]) expect(at(EXPORT_OUTPUT_WALKTHROUGH, page, done)).toBe('finish')
  })

  it('The Size limit: a format without one is changed first, then the limit', () => {
    expect(at(EXPORT_LIMIT_WALKTHROUGH, [DIALOG, SIZE])).toBe('choose-format')
    expect(at(EXPORT_LIMIT_WALKTHROUGH, [DIALOG, LIMIT])).toBe('export-limit')
    expect(at(EXPORT_LIMIT_WALKTHROUGH, [DIALOG, SIZE], ['export-limit@'])).toBe('finish')
  })

  it('Audio only: an audio-only format takes the size away, which does the step; a video format brings it back', () => {
    expect(at(EXPORT_AUDIO_WALKTHROUGH, [DIALOG, SIZE])).toBe('choose-audio-format')
    expect(at(EXPORT_AUDIO_WALKTHROUGH, [DIALOG, LIMIT])).toBe('export-sound')
    expect(at(EXPORT_AUDIO_WALKTHROUGH, [DIALOG])).toBe('export-sound')
    // The dialog closed has no size either, and that is not the step done.
    expect(at(EXPORT_AUDIO_WALKTHROUGH, [])).toBe('open-export')
    expect(at(EXPORT_AUDIO_WALKTHROUGH, [DIALOG, SIZE], ['export-sound@'])).toBe('finish')
  })
})
