import type { Walkthrough, WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'
import { allOf, isStepDone } from './engine'
import { fileMenuTarget } from './sequences'

/**
 * The walkthroughs of the guide's **Projects** page (`projects.md`, #1307,
 * batch 19). None asks for a clip first: a project can be named and saved
 * whatever it holds. Neither about saving asks for the dialog's **Save…** to
 * be pressed: that opens the browser's Save window, or starts a download,
 * and a bubble cannot follow into either.
 */

/** The project's title in the header, and the field it turns into while it is renamed (#1256). */
const TITLE_BUTTON: WalkthroughTarget = { selector: '.project-title-button' }
const TITLE_FIELD: WalkthroughTarget = { selector: '.project-title input' }
/** The title, whichever of the two it is now, for a step that asks for a click and a name together. */
export const PROJECT_TITLE: WalkthroughTarget = { selector: `${TITLE_BUTTON.selector}, ${TITLE_FIELD.selector}` }

const titled = (world: WalkthroughWorld): boolean => world.timeline.title !== undefined

/** **The project title** (#1307, batch 19): a click on it, then a name, until the project has one. */
export const PROJECT_TITLE_WALKTHROUGH: Walkthrough = {
  id: 'project-title',
  title: 'The project title',
  guide: { section: 'projects', anchor: 'the-project-title' },
  steps: [
    {
      id: 'click-title',
      text: 'Click the project\'s title, at the top of the window.',
      target: () => TITLE_BUTTON,
      done: (world) => titled(world) || world.present(TITLE_FIELD),
    },
    {
      id: 'type-title',
      text: 'Type a name for the project, then press **Enter**. **Esc** leaves the title as it was.',
      target: () => TITLE_FIELD,
      done: (world) => titled(world) && !world.present(TITLE_FIELD),
    },
  ],
  finish:
    'Done: the project has a name, which the browser tab shows too and which **Save As…** suggests for the file. Click the title to change it, as often as you like.',
}

const SAVE_OPTIONS: WalkthroughTarget = { selector: '.save-mode-options' }
/** A button of the *Save project* dialog, named by its heading, so found by what it asks. */
const inSaveDialog = (text: string): WalkthroughTarget => ({
  selector: `[role="dialog"]:has(${SAVE_OPTIONS.selector}) .dialog-actions > button`,
  text,
})

/**
 * The *Save project* dialog, then `last`, a settings step in it. **Save As…**
 * opens it in every project, where **Save** does so only the first time. Once
 * `last` is passed the dialog may close, by **Save…** or **Cancel**, and that
 * brings nothing back.
 */
const saveDialogSteps = (last: WalkthroughStep): WalkthroughStep[] => [
  {
    id: 'open-save-as',
    text: 'Open **File ▾** and choose **Save As…**. A project\'s first **Save** opens the same dialog.',
    target: (world) => fileMenuTarget(world, 'Save As…'),
    done: (world) => isStepDone(last, world) || world.present(SAVE_OPTIONS),
  },
  last,
]

/** **Save and Save As…** (#1307, batch 19): the dialog, then its **Save…**, with **Next**. */
export const SAVE_PROJECT_WALKTHROUGH: Walkthrough = {
  id: 'save-project',
  title: 'Save',
  guide: { section: 'projects', anchor: 'save-and-save-as' },
  steps: saveDialogSteps({
    id: 'save-file',
    text: '**Save…** makes the project file: your browser asks where to put it, or downloads it. **Cancel** closes the dialog instead. Press **Next** first, since saving closes the dialog.',
    next: true,
    target: () => allOf(inSaveDialog('Save…'), [inSaveDialog('Cancel')]),
    done: () => true,
  }),
  finish:
    'Done: press **Save…** when you are ready. After that, **💾** at the top of the window, or **Ctrl+S**, saves again without asking. A **●** on **💾** means there are changes you have not saved.',
}

/** **Embedded media or references only** (#1307, batch 19): the dialog, then its choice, with **Next**. */
export const SAVE_MODE_WALKTHROUGH: Walkthrough = {
  id: 'save-mode',
  title: 'What the file carries',
  guide: { section: 'projects', anchor: 'embedded-media-or-references-only' },
  steps: saveDialogSteps({
    id: 'choose-save-mode',
    text: '**Embed media in the project file** makes one file that opens on any computer. **Store references only** makes a small one, and opening it asks for your media files again. Choose one, then press **Next**.',
    next: true,
    target: () => SAVE_OPTIONS,
    done: () => true,
  }),
  finish:
    'Done: **Save…** makes the file that way, and later saves keep to it. To switch, use **Save As…** again. **Cancel** leaves everything as it was.',
}

/** The Projects page's walkthroughs, in the page's order. */
export const PROJECTS_WALKTHROUGHS: readonly Walkthrough[] = [
  PROJECT_TITLE_WALKTHROUGH,
  SAVE_PROJECT_WALKTHROUGH,
  SAVE_MODE_WALKTHROUGH,
]
