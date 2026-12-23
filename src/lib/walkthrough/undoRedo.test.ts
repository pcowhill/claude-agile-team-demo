import { describe, expect, it } from 'vitest'
import { exactly, shownId, world } from '../../test/walkthroughWorld'
import { currentStep } from './engine'
import { UNDO_REDO_WALKTHROUGH } from './undoRedo'

const idAt = (page: string[] = [], acknowledged: string[] = []) =>
  shownId(currentStep(UNDO_REDO_WALKTHROUGH, world({ present: exactly(page), acknowledged: new Set(acknowledged) })))

describe('the Undo and Redo walkthrough (#1307, batch 19)', () => {
  it('asks for an edit only when there is nothing to undo or redo, and not again once passed', () => {
    expect(idAt()).toBe('make-edit')
    expect(idAt(['.project-history > [aria-label="Undo"]:enabled'])).toBe('undo-redo')
    // The one edit undone: Redo has it.
    expect(idAt(['.project-history > [aria-label="Redo"]:enabled'])).toBe('undo-redo')
    expect(idAt([], ['undo-redo@'])).toBe('finish')
  })
})
