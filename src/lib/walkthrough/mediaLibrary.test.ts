import { describe, expect, it } from 'vitest'
import { entry, exactly, shownId, SOUND, VIDEO, world } from '../../test/walkthroughWorld'
import { currentStep, findTarget } from './engine'
import type { Walkthrough, WalkthroughTarget, WalkthroughWorld } from './engine'
import {
  ADD_CLIP_WALKTHROUGH,
  CLIP_PROPERTIES_WALKTHROUGH,
  DOWNLOAD_CLIP_WALKTHROUGH,
  FREE_MEDIA_WALKTHROUGH,
  PREVIEW_CLIP_WALKTHROUGH,
  REMOVE_CLIP_WALKTHROUGH,
  RENAME_CLIP_WALKTHROUGH,
  SELECT_CLIPS_WALKTHROUGH,
} from './mediaLibrary'

/** The Media library page's walkthroughs (#1307, batch 14), step by step. */

const FREE_MEDIA = '.free-media-dialog'
const PLUGINS = '.plugin-manager'
const IMAGE = { kind: 'image' as const, name: 'logo.png' }

type State = { page?: readonly string[]; acknowledged?: readonly string[]; on?: readonly string[] } & Partial<
  Pick<WalkthroughWorld, 'library' | 'timeline'>
>
/** The step shown and what it points at. */
const at = (walkthrough: Walkthrough, { page = [], acknowledged = [], on = [], ...rest }: State) => {
  const state = world({ ...rest, present: exactly(page), acknowledged: new Set(acknowledged), pluginOn: (id) => on.includes(id) })
  const step = currentStep(walkthrough, state)
  const target: WalkthroughTarget | null = step.kind === 'finish' ? null : step.step.target(state)
  return { id: shownId(step), selector: target?.selector }
}
const idAt = (walkthrough: Walkthrough, state: State) => at(walkthrough, state).id

describe('media library walkthroughs (#1307, batch 14)', () => {
  it('any clip will do: a sound or an image passes the opening, whatever the plugins', () => {
    for (const [walkthrough, first] of [
      [PREVIEW_CLIP_WALKTHROUGH, 'preview-clip'],
      [ADD_CLIP_WALKTHROUGH, 'press-add'],
      [RENAME_CLIP_WALKTHROUGH, 'open-library-menu'],
      [CLIP_PROPERTIES_WALKTHROUGH, 'open-library-menu'],
      [DOWNLOAD_CLIP_WALKTHROUGH, 'download-clip'],
      [REMOVE_CLIP_WALKTHROUGH, 'open-library-menu'],
    ] as const) {
      expect(idAt(walkthrough, {}), walkthrough.id).toBe('enable-sample-media')
      expect(idAt(walkthrough, { on: ['sample-media'] }), walkthrough.id).toBe('add-clip')
      expect(idAt(walkthrough, { library: [SOUND] }), walkthrough.id).toBe(first)
      expect(idAt(walkthrough, { library: [IMAGE] }), walkthrough.id).toBe(first)
      // An image added from Free media: the dialog still has to be closed.
      expect(idAt(walkthrough, { library: [IMAGE], page: [FREE_MEDIA] }), walkthrough.id).toBe('close-free-media')
    }
  })

  it('Removing a clip: one the timeline does not use when there is one, then the question; passed, the clip gone brings nothing back', () => {
    const more = (name: string) => `.library-panel [aria-label="More actions for ${name}"]`
    const library = [
      { ...VIDEO, id: 'clip-a' },
      { ...IMAGE, id: 'image-a' },
    ]
    const timeline = { entries: [entry({ id: 'e1' })] }
    const walk = (state: State) => at(REMOVE_CLIP_WALKTHROUGH, state)
    expect(walk({ library })).toEqual({ id: 'open-library-menu', selector: more('clip.webm') })
    expect(walk({ library, timeline })).toEqual({ id: 'open-library-menu', selector: more('logo.png') })
    // Every clip is on the timeline: the first, since the question says what goes with it.
    expect(walk({ library: library.slice(0, 1), timeline })).toEqual({ id: 'open-library-menu', selector: more('clip.webm') })
    expect(walk({ library, page: ['[role="dialog"] .dialog-danger'] }).id).toBe('confirm-remove')
    for (const left of [library, []]) expect(walk({ library: left, acknowledged: ['confirm-remove@'] }).id).toBe('finish')
  })

  it('Free media: either media plugin will do, and once passed nothing but the open dialog comes back', () => {
    const walk = (state: State) => idAt(FREE_MEDIA_WALKTHROUGH, state)
    expect(walk({})).toBe('enable-sample-media')
    // A clip already in the library is no reason to skip the section's own task.
    expect(walk({ library: [VIDEO] })).toBe('enable-sample-media')
    for (const on of [['sample-media'], ['sound-library']]) {
      expect(walk({ on, page: [PLUGINS] })).toBe('close-plugins-sample-media')
      expect(walk({ on })).toBe('open-free-media')
      expect(walk({ on, page: [FREE_MEDIA] })).toBe('add-free-media')
      // Next with nothing added yet waits for something to be.
      const acknowledged = ['add-free-media@']
      expect(walk({ on, page: [FREE_MEDIA], acknowledged })).toBe('add-free-media')
      expect(walk({ on, page: [FREE_MEDIA], acknowledged, library: [SOUND] })).toBe('close-free-media')
      expect(walk({ on, acknowledged, library: [SOUND] })).toBe('finish')
    }
    expect(walk({ acknowledged: ['add-free-media@'], library: [SOUND], page: [PLUGINS] })).toBe('finish')
  })

  it('Selecting several clips: two clips of any kind, both ticked, then the bar', () => {
    const TICKED = '.library-panel .clip-item:has(.clip-select:checked) ~ .clip-item .clip-select:checked'
    const walk = (state: State) => idAt(SELECT_CLIPS_WALKTHROUGH, state)
    expect(walk({ library: [VIDEO] })).toBe('enable-sample-media')
    expect(walk({ library: [VIDEO], on: ['sample-media'], page: [FREE_MEDIA] })).toBe('add-clip')
    const library = [VIDEO, SOUND]
    expect(walk({ library, on: ['sample-media'], page: [FREE_MEDIA] })).toBe('close-free-media')
    expect(walk({ library })).toBe('tick-clips')
    expect(walk({ library, page: [TICKED] })).toBe('selection-bar')
    // Once finished, using the bar, or removing what was ticked, brings no step back.
    const acknowledged = ['selection-bar@']
    expect(walk({ library, acknowledged })).toBe('finish')
    expect(walk({ library: [], acknowledged })).toBe('finish')
  })

  it('the tick step is done by any two ticked clips, side by side or not, and not by one', () => {
    const step = SELECT_CLIPS_WALKTHROUGH.steps.find((each) => each.id === 'tick-clips')!
    const ticked = (boxes: readonly boolean[]) => {
      const root = document.createElement('section')
      root.className = 'library-panel'
      root.innerHTML = `<ul>${boxes.map(() => '<li class="clip-item"><input type="checkbox" class="clip-select"></li>').join('')}</ul>`
      root.querySelectorAll('input').forEach((box, index) => (box.checked = boxes[index]))
      const page = document.createElement('div')
      page.append(root)
      return step.done(world({ library: [VIDEO, SOUND, IMAGE], present: (target) => findTarget(target, page) !== null }))
    }
    expect(ticked([false, false, false])).toBe(false)
    expect(ticked([false, true, false])).toBe(false)
    expect(ticked([true, false, true])).toBe(true)
    expect(ticked([false, true, true])).toBe(true)
  })

  it('Preview a clip: its ▶, then its own transport, or the picture of an image; leaving it brings the ▶ back', () => {
    const walk = (page: readonly string[], acknowledged: readonly string[] = []) =>
      at(PREVIEW_CLIP_WALKTHROUGH, { library: [VIDEO], page, acknowledged })
    expect(walk([])).toEqual({ id: 'preview-clip', selector: '.library-panel [aria-label="Preview clip.webm"]' })
    const controls = '.source-preview .source-preview-controls'
    expect(walk(['.source-preview', controls])).toEqual({ id: 'play-preview', selector: controls })
    expect(walk(['.source-preview'])).toEqual({ id: 'play-preview', selector: '.source-preview .source-preview-frame' })
    expect(walk([], ['play-preview@']).id).toBe('finish')
  })

  it('Add: asked for even when the clip is on the timeline already', () => {
    const state = { library: [VIDEO], timeline: { entries: [entry({ id: 'e1' })] } }
    expect(at(ADD_CLIP_WALKTHROUGH, state)).toEqual({ id: 'press-add', selector: '.library-panel [aria-label="Add clip.webm to timeline"]' })
    expect(idAt(ADD_CLIP_WALKTHROUGH, { ...state, acknowledged: ['press-add@'] })).toBe('finish')
  })

  it('Rename and Properties: the ⋯, the item, then the field or the dialog', () => {
    const MORE = '.library-panel [aria-label="More actions for clip.webm"]'
    const ITEM = '[role="menu"][aria-label^="More actions for "]:not([aria-label*=" at position "]) [role="menuitem"]'
    const library = [VIDEO]
    for (const [walkthrough, opened, last] of [
      [RENAME_CLIP_WALKTHROUGH, '.library-panel .clip-name-field', 'type-clip-name'],
      [CLIP_PROPERTIES_WALKTHROUGH, '.clip-properties-dialog', 'read-properties'],
    ] as const) {
      expect(at(walkthrough, { library })).toEqual({ id: 'open-library-menu', selector: MORE })
      expect(at(walkthrough, { library, page: [ITEM] })).toEqual({ id: 'choose-library-item', selector: ITEM })
      expect(at(walkthrough, { library, page: [opened] })).toEqual({ id: last, selector: opened })
    }
    expect(idAt(RENAME_CLIP_WALKTHROUGH, { library: [{ ...VIDEO, name: 'Interview', fileName: 'clip.webm' }] })).toBe('finish')
    expect(idAt(CLIP_PROPERTIES_WALKTHROUGH, { library, acknowledged: ['read-properties@'] })).toBe('finish')
  })
})
