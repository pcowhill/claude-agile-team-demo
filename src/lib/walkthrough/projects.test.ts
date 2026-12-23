import { describe, expect, it } from 'vitest'
import { exactly, shownId, world } from '../../test/walkthroughWorld'
import { currentStep } from './engine'
import type { Walkthrough } from './engine'
import { PROJECT_TITLE_WALKTHROUGH, SAVE_MODE_WALKTHROUGH, SAVE_PROJECT_WALKTHROUGH } from './projects'

/** The Projects page's walkthroughs (#1307, batch 19), step by step, on a project with nothing in it. */

const at = (walkthrough: Walkthrough, { title, page = [], acknowledged = [] }: { title?: string; page?: string[]; acknowledged?: string[] } = {}) => {
  const state = world({ timeline: { entries: [], title }, present: exactly(page), acknowledged: new Set(acknowledged) })
  const step = currentStep(walkthrough, state)
  return { id: shownId(step), target: step.kind === 'finish' ? null : step.step.target(state) }
}

describe('projects walkthroughs (#1307, batch 19)', () => {
  it('The project title: a click, a name, done once the field is left with one', () => {
    const FIELD = '.project-title input'
    const idAt = (state?: Parameters<typeof at>[1]) => at(PROJECT_TITLE_WALKTHROUGH, state).id
    expect(idAt()).toBe('click-title')
    expect(idAt({ page: [FIELD] })).toBe('type-title')
    // Renaming a named project: its old name does not pass for the new one.
    expect(idAt({ title: 'Trip', page: [FIELD] })).toBe('type-title')
    expect(idAt({ title: 'Trip' })).toBe('finish')
  })

  it.each([
    [SAVE_PROJECT_WALKTHROUGH, 'save-file'],
    [SAVE_MODE_WALKTHROUGH, 'choose-save-mode'],
  ])('$id: File ▾, Save As…, then a step in the dialog; once passed, closing the dialog brings nothing back', (walkthrough, last) => {
    const MENU = '[role="menu"][aria-label="File menu"]'
    expect(at(walkthrough)).toEqual({ id: 'open-save-as', target: { selector: '.project-file-menu > .menu-trigger' } })
    expect(at(walkthrough, { page: [MENU] })).toEqual({
      id: 'open-save-as',
      target: { selector: `${MENU} [role="menuitem"]`, text: 'Save As…' },
    })
    expect(at(walkthrough, { page: ['.save-mode-options'] }).id).toBe(last)
    for (const page of [['.save-mode-options'], []]) expect(at(walkthrough, { page, acknowledged: [`${last}@`] }).id).toBe('finish')
  })
})
