import type { Walkthrough, WalkthroughStep, WalkthroughWorld } from './engine'
import { isStepDone } from './engine'
import { clipPictureOpeningSteps, controlsIn, editorSteps, quoted, selectedVideoEntry } from './sequences'

/**
 * The walkthroughs of the guide's **Visual editors** page
 * (`visual-editors.md`, #1307, batch 22). Both use the crop editor: every
 * video clip has a crop, and it is the one editor with a **Reset**.
 */

const CROP_EDITOR = 'section.inspector .crop-editor'
/** The picture the crop is drawn on, whole, so the bubble covers no edge of it. */
const CROP_PICTURE = `${CROP_EDITOR} .frame-editor-frame`

/** **Editor** on the selected clip's crop, passed over once `passed` holds. */
const cropEditorSteps = (passed: (world: WalkthroughWorld) => boolean): WalkthroughStep[] => [
  ...clipPictureOpeningSteps.map((step) => ({ ...step, done: (world: WalkthroughWorld) => passed(world) || step.done(world) })),
  ...editorSteps({
    editor: CROP_EDITOR,
    text: 'Click **Adjust visually…**, beside the crop\'s fields.',
    panel: 'inspector',
    passed,
    button: (world) => {
      const selected = selectedVideoEntry(world)
      return selected === null ? null : controlsIn('section.inspector', `Adjust the crop of ${selected.position} visually`)
    },
    beside: (world) => {
      const selected = selectedVideoEntry(world)
      return selected === null ? null : controlsIn('section.inspector', `Crop left of ${selected.position} (percent)`)
    },
  }),
]

const dragStep: WalkthroughStep = {
  id: 'drag-crop',
  text:
    'Drag an edge of the picture inwards, and that side is cut off. Then drag inside what is left to move it. ' +
    'Press **Next** when you are done.',
  panel: 'inspector',
  next: true,
  target: () => ({ selector: CROP_PICTURE }),
  done: () => true,
}

/** **Dragging**: a clip's crop editor, then a drag on its picture, with **Next**, as a drag on the Timeline has. */
export const DRAG_IN_EDITOR_WALKTHROUGH: Walkthrough = {
  id: 'drag-in-editor',
  title: 'Dragging in an editor',
  guide: { section: 'visual-editors', anchor: 'dragging' },
  steps: [...cropEditorSteps((world) => isStepDone(dragStep, world)), dragStep],
  finish:
    'Done: the crop\'s fields and the **Preview** follow each drag, and **Undo** takes them back one at a time. The **Adjust visually…** beside a zoom, an overlay or a text works the same way.',
}

/** Whether a clip that had a crop while **Reset** was asked for has none now. **Undo** gives it back, and the step with it. */
const cropReset = (world: WalkthroughWorld): boolean =>
  world.timeline.entries.some(({ id, crop }) => crop === undefined && world.remembered.has(id))

/** **Reset**: a clip's crop editor, a crop when the clip has none, then the editor's **Reset**. */
export const RESET_CROP_WALKTHROUGH: Walkthrough = {
  id: 'reset-crop',
  title: 'Reset',
  guide: { section: 'visual-editors', anchor: 'reset' },
  steps: [
    ...cropEditorSteps(cropReset),
    {
      id: 'make-crop',
      text: 'Nothing is cropped yet, so there is nothing to reset. Drag an edge of the picture inwards first.',
      panel: 'inspector',
      target: () => ({ selector: CROP_PICTURE }),
      done: (world) => cropReset(world) || selectedVideoEntry(world)?.entry.crop !== undefined,
    },
    {
      id: 'press-reset',
      text: 'Click **Reset**. It takes the whole crop away at once.',
      panel: 'inspector',
      target: (world) => {
        const selected = selectedVideoEntry(world)
        return selected === null ? null : { selector: `${CROP_EDITOR} [aria-label=${quoted(`Reset crop of ${selected.position} in the editor`)}]` }
      },
      remember: (world) => {
        const entry = selectedVideoEntry(world)?.entry
        return entry?.crop === undefined ? [] : [entry.id]
      },
      done: cropReset,
    },
  ],
  finish:
    'Done: the clip shows its whole picture again. The **Reset** after the crop\'s fields does the same without the editor. **Undo** brings the crop back.',
}

/** The page's walkthroughs. */
export const VISUAL_EDITORS_WALKTHROUGHS: readonly Walkthrough[] = [DRAG_IN_EDITOR_WALKTHROUGH, RESET_CROP_WALKTHROUGH]
