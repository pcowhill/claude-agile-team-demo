import { describe, expect, it } from 'vitest'
import { clipProject, entry, exactly, shownId } from '../../test/walkthroughWorld'
import type { Crop } from '../crop'
import { currentStep } from './engine'
import type { Walkthrough, WalkthroughWorld } from './engine'
import { DRAG_IN_EDITOR_WALKTHROUGH, RESET_CROP_WALKTHROUGH } from './visualEditors'

const PICTURE_OPEN =
  'section.inspector [role="group"][aria-label="Picture"] > .timeline-picture-summary > .timeline-disclosure[aria-expanded="true"]'
const CROP_FIELD = 'section.inspector [aria-label="Crop left of clip.webm at position 1 (percent)"]'
const ADJUST = 'section.inspector [aria-label="Adjust the crop of clip.webm at position 1 visually"]'
const EDITOR = 'section.inspector .crop-editor'
const SETTING = '.settings-dialog .settings-label'

/** The step for the selected clip, with the Picture group open and `page` in it. */
const at = (walkthrough: Walkthrough, page: readonly string[], over: Partial<WalkthroughWorld> & { crop?: Crop } = {}) => {
  const { crop, ...rest } = over
  const world: WalkthroughWorld = {
    ...clipProject({ entries: [entry({ id: 'e1', ...(crop === undefined ? {} : { crop }) })] }),
    selection: { kind: 'entry', id: 'e1' },
    present: exactly([PICTURE_OPEN, CROP_FIELD, ...page]),
    ...rest,
  }
  return shownId(currentStep(walkthrough, world))
}

describe('the Visual editors page\'s walkthroughs (#1307, batch 22)', () => {
  it('Editor: the setting is asked for only when the field shows without its button, and until Settings is closed', () => {
    const drag = (page: readonly string[], over: Partial<WalkthroughWorld> = {}) => at(DRAG_IN_EDITOR_WALKTHROUGH, page, over)
    expect(drag([])).toBe('visual-editors-on')
    expect(drag([ADJUST, SETTING])).toBe('visual-editors-on')
    expect(drag([ADJUST])).toBe('open-editor')
    expect(drag([ADJUST, EDITOR])).toBe('drag-crop')
    // The group closed again hides both, which is not the setting's doing.
    expect(drag([], { present: exactly([]) })).toBe('picture-group')
    // Passed, the editor may close, and the selection with it.
    expect(drag([], { selection: null, acknowledged: new Set(['drag-crop@']) })).toBe('finish')
  })

  it('Reset: a crop first when there is none; done once a crop that was there is gone, and Undo goes back', () => {
    const reset = (over: Partial<WalkthroughWorld> & { crop?: Crop } = {}) => at(RESET_CROP_WALKTHROUGH, [ADJUST, EDITOR], over)
    const crop = { left: 0.3 }
    expect(reset()).toBe('make-crop')
    expect(reset({ crop })).toBe('press-reset')
    const step = RESET_CROP_WALKTHROUGH.steps.at(-1)
    const project = (over: { crop?: Crop }): WalkthroughWorld => ({ ...clipProject({ entries: [entry({ id: 'e1', ...over })] }), selection: { kind: 'entry', id: 'e1' } })
    expect(step?.remember?.(project({ crop }))).toEqual(['e1'])
    // While the undone crop is on its way out, an uncropped clip is not one to reset.
    expect(step?.remember?.(project({}))).toEqual([])
    const remembered = new Set(['e1'])
    expect(reset({ remembered })).toBe('finish')
    expect(reset({ remembered, selection: null })).toBe('finish')
    expect(reset({ remembered, crop })).toBe('press-reset')
  })
})
