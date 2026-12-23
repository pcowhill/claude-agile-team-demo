import { describe, expect, it } from 'vitest'
import { clipProject, entry, shownId } from '../../test/walkthroughWorld'
import { currentStep } from './engine'
import type { Walkthrough } from './engine'
import {
  COPY_CHAPTERS_WALKTHROUGH,
  EXPORT_AUDIO_WALKTHROUGH,
  EXPORT_CHAPTERS_WALKTHROUGH,
  EXPORT_GIF_WALKTHROUGH,
  EXPORT_LIMIT_WALKTHROUGH,
  EXPORT_OUTPUT_WALKTHROUGH,
  EXPORT_WALKTHROUGHS,
  EXPORT_WEBP_WALKTHROUGH,
} from './export'

/**
 * The Export page's walkthroughs, step by step. The Export dialog sequence
 * they open with is read in `sequences.test.ts`.
 */

describe('plugin format walkthroughs (#1307, batch 13)', () => {
  const DIALOG = '.export-dialog-actions'
  const PLUGINS = '.plugin-manager'
  const OPTION = '.export-format-options:not(.export-range-options) .export-format-option'
  const chosen = (id: string) => `.export-format-options:not(.export-range-options) input[data-format="${id}"]:checked`
  const at = (
    walkthrough: Walkthrough,
    { on = [], page = [], acknowledged = [], entries = [entry({ id: 'e1' })] }: {
      on?: readonly string[]
      page?: readonly string[]
      acknowledged?: readonly string[]
      entries?: ReturnType<typeof entry>[]
    } = {},
  ) => {
    const world = { ...clipProject({ entries }, page, acknowledged), pluginOn: (id: string) => on.includes(id) }
    const step = currentStep(walkthrough, world)
    return { id: shownId(step), target: step.kind === 'finish' ? null : step.step.target(world) }
  }

  it("the format's own plugin first, then the dialog, the format, and what Export makes", () => {
    expect(at(EXPORT_GIF_WALKTHROUGH, { on: ['more-export-formats'] }).id).toBe('enable-gif-export')
    expect(at(EXPORT_WEBP_WALKTHROUGH, { on: ['gif-export'] }).id).toBe('enable-more-export-formats')
    const on = ['gif-export']
    expect(at(EXPORT_GIF_WALKTHROUGH, { on, page: [PLUGINS] }).id).toBe('close-plugins-gif-export')
    expect(at(EXPORT_GIF_WALKTHROUGH, { on }).id).toBe('open-export')
    expect(at(EXPORT_GIF_WALKTHROUGH, { on, page: [DIALOG, chosen('webm')] }).id).toBe('choose-plugin-format')
    expect(at(EXPORT_GIF_WALKTHROUGH, { on, page: [DIALOG, chosen('gif')] }).id).toBe('export-animation')
  })

  it('points at the format, or at the whole Format group where the browser does not offer it', () => {
    const on = ['more-export-formats']
    expect(at(EXPORT_WEBP_WALKTHROUGH, { on, page: [DIALOG, OPTION] }).target).toEqual({ selector: OPTION, text: 'Animated WebP' })
    expect(at(EXPORT_WEBP_WALKTHROUGH, { on, page: [DIALOG] }).target).toEqual({
      selector: '.export-format-options:not(.export-range-options)',
    })
  })

  it('once finished, the plugin turned off, another format or a closed dialog brings no step back', () => {
    const acknowledged = ['export-animation@']
    for (const on of [['gif-export'], []]) {
      for (const page of [[DIALOG, chosen('webm')], [PLUGINS], []]) {
        expect(at(EXPORT_GIF_WALKTHROUGH, { on, page, acknowledged }).id).toBe('finish')
      }
    }
  })
})

describe('chapter walkthroughs (#1307, batch 18)', () => {
  const DIALOG = '.export-dialog-actions'
  const NAME = '.preview-marker-naming input'
  const chosen = '[data-testid="export-scope-chapters"]:checked'
  const idAt = (walkthrough: Walkthrough, { time, page = [], acknowledged = [] }: { time?: number; page?: string[]; acknowledged?: string[] } = {}) =>
    shownId(
      currentStep(
        walkthrough,
        clipProject(
          { entries: [entry({ id: 'e1' })], markers: time === undefined ? [] : [{ id: 'm', time, name: 'Intro' }] },
          page,
          acknowledged,
        ),
      ),
    )

  it.each([
    [EXPORT_CHAPTERS_WALKTHROUGH, 'choose-each-chapter', 'chapter-files'],
    [COPY_CHAPTERS_WALKTHROUGH, 'copy-chapter-list', 'copy-chapter-list'],
  ])('$id: a chapter first, unless there is one the export would have, then the dialog', (walkthrough, first, last) => {
    expect(idAt(walkthrough)).toBe('open-frame-menu')
    expect(idAt(walkthrough, { page: ['.source-preview'] })).toBe('back-to-sequence')
    // A marker on the video's very end starts no chapter.
    expect(idAt(walkthrough, { time: 10 })).toBe('open-frame-menu')
    expect(idAt(walkthrough, { time: 4, page: [NAME] })).toBe('name-chapter')
    expect(idAt(walkthrough, { time: 4, page: ['.source-preview'] })).toBe('open-export')
    expect(idAt(walkthrough, { time: 4, page: [DIALOG] })).toBe(first)
    // Passed: neither closing the dialog nor removing the marker brings anything back.
    for (const page of [[DIALOG], [NAME], []]) expect(idAt(walkthrough, { page, acknowledged: [`${last}@`] })).toBe('finish')
  })

  it('Each chapter chosen, then how the files are named', () => {
    expect(idAt(EXPORT_CHAPTERS_WALKTHROUGH, { time: 4, page: [DIALOG, chosen] })).toBe('chapter-files')
  })
})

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
