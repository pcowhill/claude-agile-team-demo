import { describe, expect, it } from 'vitest'
import { clipProject, entry, LIST, shownId, textProject } from '../../test/walkthroughWorld'
import { currentStep } from './engine'
import { SUBTITLE_STYLE_WALKTHROUGH, TEXT_FADE_WALKTHROUGH, TEXT_OVERLAY_WALKTHROUGH, TEXT_PROPERTIES_WALKTHROUGH } from './textAndSubtitles'

/**
 * The Text and subtitles page's walkthroughs, step by step.
 */

describe('text walkthroughs (#1307, batch 3)', () => {
  const project = textProject
  const ADD_MENU = '[role="menu"][aria-label="Add menu"]'
  const CONTENT = `${LIST} [aria-label="Content of text overlay at position 1"]`
  const EXPAND_TEXT = `${LIST} [aria-label="Expand Text section"]`
  const EXPAND_ROW = `${LIST} [aria-label="Expand text overlay at position 1"]`

  it('all four open with a picture for the text to show on: a clip, unless the sequence holds anything, such as a photo (#1364)', () => {
    for (const walkthrough of [TEXT_OVERLAY_WALKTHROUGH, TEXT_PROPERTIES_WALKTHROUGH, TEXT_FADE_WALKTHROUGH, SUBTITLE_STYLE_WALKTHROUGH]) {
      const at = (project: ReturnType<typeof clipProject>) => shownId(currentStep(walkthrough, project))
      expect(at({ ...clipProject({}), library: [] }), walkthrough.id).toBe('enable-sample-media')
      expect(at(clipProject({})), walkthrough.id).toBe('add-to-timeline')
      // A text overlay already there does not stand in for the picture.
      expect(at(clipProject({ texts: project(['t1']).timeline.texts })), walkthrough.id).toBe('add-to-timeline')
      for (const kind of [undefined, 'image', 'slate'] as const)
        expect(at({ ...clipProject({ entries: [entry({ id: 'p1', kind })] }), library: [] }), `${walkthrough.id}, ${kind ?? 'video'}`).toBe('open-add-menu')
    }
  })

  it('Adding a title: from a clip on the sequence, Add ▾, then the words; Undo goes back', () => {
    const at = (texts: readonly string[], page: readonly string[] = [], acknowledged: readonly string[] = []) =>
      currentStep(TEXT_OVERLAY_WALKTHROUGH, project(texts, page, acknowledged))
    expect(shownId(at([]))).toBe('open-add-menu')
    expect(shownId(at([], [ADD_MENU]))).toBe('choose-add-item')
    const content = at(['t1'], [CONTENT])
    expect(shownId(content)).toBe('text-content')
    if (content.kind !== 'step') throw new Error('expected a step')
    expect(content.step.panel).toBe('timeline')
    expect(content.step.target(project(['t1'], [CONTENT]))?.selector).toBe(CONTENT)
    // Folded away: the Text section's ▸ first, then the row's.
    expect(content.step.target(project(['t1'], [EXPAND_TEXT]))?.selector).toBe(EXPAND_TEXT)
    expect(content.step.target(project(['t1'], [EXPAND_ROW]))?.selector).toBe(EXPAND_ROW)
    expect(shownId(at(['t1'], [], ['text-content@t1']))).toBe('finish')
    // Undo of the overlay: back to Add ▾. One added again is walked through afresh.
    expect(shownId(at([], [], ['text-content@t1']))).toBe('open-add-menu')
    expect(shownId(at(['t2'], [], ['text-content@t1']))).toBe('text-content')
  })

  it('The default subtitle style: a text overlay, Subtitle style open, its fields; closed after Next, nothing comes back', () => {
    const STYLE = `${LIST} .timeline-subtitle-style`
    const OPEN = `${STYLE} > .timeline-disclosure[aria-expanded="true"]`
    const at = (texts: readonly string[], page: readonly string[] = [], acknowledged: readonly string[] = []) => {
      const step = currentStep(SUBTITLE_STYLE_WALKTHROUGH, project(texts, page, acknowledged))
      return step.kind === 'finish' ? 'finish' : [step.step.id, step.step.target(project(texts, page))?.selector]
    }
    expect(at([])[0]).toBe('open-add-menu')
    expect(at(['t1'])).toEqual(['open-subtitle-style', `${STYLE} > .timeline-disclosure`])
    expect(at(['t1'], [OPEN])).toEqual(['subtitle-style', `${STYLE} > .timeline-entry-color`])
    expect(at(['t1'], [], ['subtitle-style@'])).toBe('finish')
  })

  it('The properties: the words, timing, centre, font, size and colour in turn, each with Next', () => {
    const ids = ['text-content', 'text-timing', 'text-centre', 'text-font', 'text-size', 'text-colour']
    const labels = [
      `${LIST} [aria-label="Content of text overlay at position 1"]`,
      `${LIST} [aria-label="Start time of text overlay at position 1 in seconds"]`,
      `${LIST} [aria-label="Centre X of text overlay at position 1 (0 to 1)"]`,
      `${LIST} select[aria-label="Font of text overlay at position 1"]`,
      `${LIST} [aria-label="Size of text overlay at position 1 (fraction of frame height)"]`,
      `${LIST} [aria-label="Color of text overlay at position 1"]`,
    ]
    expect(TEXT_PROPERTIES_WALKTHROUGH.steps.map((step) => step.id).slice(-ids.length - 2)).toEqual(['open-add-menu', 'choose-add-item', ...ids])
    for (const [index, id] of ids.entries()) {
      const acknowledged = ids.slice(0, index).map((each) => `${each}@t1`)
      const shown = currentStep(TEXT_PROPERTIES_WALKTHROUGH, project(['t1'], labels, acknowledged))
      expect(shownId(shown)).toBe(id)
      if (shown.kind !== 'step') throw new Error('expected a step')
      expect(shown.step.next).toBe(true)
      expect(shown.step.target(project(['t1'], labels))?.selector).toBe(labels[index])
    }
    const all = ids.map((each) => `${each}@t1`)
    expect(shownId(currentStep(TEXT_PROPERTIES_WALKTHROUGH, project(['t1'], [], all)))).toBe('finish')
  })

  it('Fade-in and fade-out: a text overlay, then its Entrance, then its Exit; removing the overlay goes back', () => {
    const at = (texts: readonly string[], acknowledged: readonly string[] = []) =>
      currentStep(TEXT_FADE_WALKTHROUGH, project(texts, [], acknowledged))
    expect(shownId(at([]))).toBe('open-add-menu')
    const fadeIn = at(['t1'])
    expect(shownId(fadeIn)).toBe('text-fade-in')
    if (fadeIn.kind !== 'step') throw new Error('expected a step')
    // The menu and its time, which is the fade-in's or the entrance's (#1422).
    const target = fadeIn.step.target(project(['t1'], [`${LIST} [aria-label="Entrance of text overlay at position 1"]`]))
    expect([target, ...(target?.also ?? [])].map((each) => each?.selector)).toEqual([
      `${LIST} [aria-label="Entrance of text overlay at position 1"]`,
      `${LIST} [aria-label="Fade-in of text overlay at position 1 in seconds"]`,
      `${LIST} [aria-label="Entrance time of text overlay at position 1 in seconds"]`,
    ])
    const fadeOut = at(['t1'], ['text-fade-in@t1'])
    expect(shownId(fadeOut)).toBe('text-fade-out')
    if (fadeOut.kind !== 'step') throw new Error('expected a step')
    const out = fadeOut.step.target(project(['t1'], [`${LIST} [aria-label="Exit of text overlay at position 1"]`]))
    expect([out, ...(out?.also ?? [])].map((each) => each?.selector)).toEqual([
      `${LIST} [aria-label="Exit of text overlay at position 1"]`,
      `${LIST} [aria-label="Fade-out of text overlay at position 1 in seconds"]`,
      `${LIST} [aria-label="Exit time of text overlay at position 1 in seconds"]`,
    ])
    expect(shownId(at(['t1'], ['text-fade-in@t1', 'text-fade-out@t1']))).toBe('finish')
    expect(shownId(at([], ['text-fade-in@t1', 'text-fade-out@t1']))).toBe('open-add-menu')
  })
})
