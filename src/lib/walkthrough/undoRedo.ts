import { HISTORY_LIMIT } from '../history'
import type { Walkthrough, WalkthroughStep, WalkthroughTarget } from './engine'
import { allOf, isStepDone } from './engine'
import { PROJECT_TITLE } from './projects'

/** The walkthrough of the guide's **Undo and redo** page (`undo-redo.md`, #1307, batch 19). */

/** The header's **↺** or **↻** (#1378), in sight whichever panels are open. */
const inHistory = (name: 'Undo' | 'Redo', state = ''): WalkthroughTarget => ({
  selector: `.project-history > [aria-label="${name}"]${state}`,
})

const undoRedoStep: WalkthroughStep = {
  id: 'undo-redo',
  text: '**↺** takes your last edit back, and **↻** brings it back again. Press each of them once, then press **Next**.',
  next: true,
  target: () => allOf(inHistory('Undo'), [inHistory('Redo')]),
  done: () => true,
}

/**
 * **Undo and Redo** (#1307, batch 19): the two buttons, with **Next**. One
 * step, since pressing both leaves the project, and the buttons, as they
 * were. A project with nothing to undo or redo, such as one just opened, is
 * asked for an edit first: naming it, which every project can do and which
 * shows beside the buttons that take it back.
 */
export const UNDO_REDO_WALKTHROUGH: Walkthrough = {
  id: 'undo-redo',
  title: 'Undo and Redo',
  guide: { section: 'undo-redo', anchor: 'undo-and-redo' },
  steps: [
    {
      id: 'make-edit',
      text: 'There is no edit to take back yet, so make one: click the project\'s title, type a new name and press **Enter**.',
      target: () => PROJECT_TITLE,
      done: (world) =>
        isStepDone(undoRedoStep, world) ||
        world.present(inHistory('Undo', ':enabled')) ||
        world.present(inHistory('Redo', ':enabled')),
    },
    undoRedoStep,
  ],
  finish: `Done: **Ctrl+Z** and **Ctrl+Shift+Z** do the same from the keyboard, with **Cmd** on a Mac. You can take back the last ${HISTORY_LIMIT} edits, until you open another project or reload the page.`,
}

export const UNDO_REDO_WALKTHROUGHS: readonly Walkthrough[] = [UNDO_REDO_WALKTHROUGH]
