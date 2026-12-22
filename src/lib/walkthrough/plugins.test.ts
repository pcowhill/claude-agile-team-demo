import { describe, expect, it } from 'vitest'
import { builtInPlugins } from '../../plugins/catalog'
import { clipProject, entry, LIST, shownId, SOUND, VIDEO } from '../../test/walkthroughWorld'
import { DEFAULT_TEXT } from '../textOverlay'
import type { TimelineState } from '../timeline'
import { currentStep } from './engine'
import type { Walkthrough, WalkthroughWorld } from './engine'
import { EXPORT_GIF_WALKTHROUGH } from './export'
import { VIGNETTE_WALKTHROUGH } from './editingVideo'
import {
  FONT_PACK_WALKTHROUGH,
  GIF_EXPORT_PLUGIN_WALKTHROUGH,
  MORE_FORMATS_WALKTHROUGH,
  PATTERN_TRANSITIONS_WALKTHROUGH,
  PLUGIN_MANAGER_WALKTHROUGH,
  PLUGINS_WALKTHROUGHS,
  SAMPLE_MEDIA_WALKTHROUGH,
  SHAPED_WIPES_WALKTHROUGH,
  SOUND_LIBRARY_WALKTHROUGH,
  TITLE_TEMPLATES_WALKTHROUGH,
  VISUAL_EFFECTS_WALKTHROUGH,
} from './plugins'

/** The Plugins page's walkthroughs (#1307, batch 17), step by step. */

type Over = Partial<Omit<WalkthroughWorld, 'timeline' | 'acknowledged'>> & {
  timeline?: Partial<TimelineState>
  page?: readonly string[]
  acknowledged?: readonly string[]
}
/** The step shown and what it points at, with every plugin on unless `pluginOn` says otherwise. */
const at = (walkthrough: Walkthrough, { timeline = {}, page = [], acknowledged = [], ...over }: Over = {}) => {
  const state = {
    ...clipProject({ entries: [entry({ id: 'e1' })], ...timeline }, page, acknowledged),
    pluginOn: () => true,
    ...over,
  }
  const step = currentStep(walkthrough, state)
  return [shownId(step), step.kind === 'finish' ? null : step.step.target(state)?.selector]
}
const idAt = (walkthrough: Walkthrough, over?: Over) => at(walkthrough, over)[0]

const PLUGINS = '.plugin-manager'
const FREE_MEDIA = '.free-media-dialog'
const GALLERY = '.title-templates-dialog'

describe('plugins walkthroughs (#1307, batch 17)', () => {
  it('each but the manager starts by turning on its own plugin, by the name the Plugins dialog gives it', () => {
    const [manager, ...rest] = PLUGINS_WALKTHROUGHS
    expect(manager).toBe(PLUGIN_MANAGER_WALKTHROUGH)
    const off = (walkthrough: Walkthrough) => walkthrough.steps[0]
    expect(rest.map((walkthrough) => off(walkthrough).id).sort()).toEqual(builtInPlugins.map((plugin) => `enable-${plugin.id}`).sort())
    for (const plugin of builtInPlugins) {
      const walkthrough = rest.find((each) => off(each).id === `enable-${plugin.id}`)!
      const enable = `${PLUGINS} [aria-label="Enable ${plugin.name}"]`
      expect(at(walkthrough, { pluginOn: () => false, page: [enable] }), plugin.name).toEqual([`enable-${plugin.id}`, enable])
    }
  })

  it('The plugin manager: open, the list with Next, closed; closed before Next, it goes back', () => {
    expect(idAt(PLUGIN_MANAGER_WALKTHROUGH)).toBe('open-plugins')
    expect(at(PLUGIN_MANAGER_WALKTHROUGH, { page: [PLUGINS] })).toEqual(['plugin-list', PLUGINS])
    expect(idAt(PLUGIN_MANAGER_WALKTHROUGH, { page: [PLUGINS], acknowledged: ['plugin-list@'] })).toBe('close-plugins')
    expect(idAt(PLUGIN_MANAGER_WALKTHROUGH, { acknowledged: ['plugin-list@'] })).toBe('finish')
  })

  it('GIF export and Visual effects are the steps of Animated GIF and Vignette', () => {
    expect(GIF_EXPORT_PLUGIN_WALKTHROUGH.steps).toBe(EXPORT_GIF_WALKTHROUGH.steps)
    expect(VISUAL_EFFECTS_WALKTHROUGH.steps).toBe(VIGNETTE_WALKTHROUGH.steps)
  })

  it('the transition packs: done with a type of their own, not with another\'s', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'b' })]
    const project = (type: string) => ({ timeline: { entries, transitions: [{ beforeId: 'a', afterId: 'b', type, duration: 1 }] } })
    for (const [walkthrough, own, others] of [
      [SHAPED_WIPES_WALKTHROUGH, 'box-open', 'clock-wipe'],
      [PATTERN_TRANSITIONS_WALKTHROUGH, 'clock-wipe', 'box-open'],
    ] as const) {
      expect(idAt(walkthrough)).toBe('add-second-clip')
      expect(idAt(walkthrough, { timeline: { entries } })).toBe('add-transition')
      const type = `${LIST} [aria-label="Transition type between position 1 and 2"]`
      expect(at(walkthrough, { ...project('crossfade'), page: [type] })).toEqual(['choose-pack-transition', type])
      expect(idAt(walkthrough, project(others))).toBe('choose-pack-transition')
      expect(idAt(walkthrough, project(own))).toBe('finish')
    }
  })

  it('More export formats: the dialog, then the formats; once passed, closing it or the plugin off brings nothing back', () => {
    expect(idAt(MORE_FORMATS_WALKTHROUGH)).toBe('open-export')
    expect(idAt(MORE_FORMATS_WALKTHROUGH, { page: ['.export-dialog-actions'] })).toBe('new-formats')
    expect(idAt(MORE_FORMATS_WALKTHROUGH, { acknowledged: ['new-formats@'], pluginOn: () => false })).toBe('finish')
  })

  it('Title templates: Add ▾, its item, the gallery, until a title is placed; any other shapes are not one', () => {
    const shapes = (name?: string): Over => ({
      timeline: { shapeGroups: [{ id: 'g', shapes: [], offset: 0, duration: 5, fadeIn: 0, fadeOut: 0, ...(name === undefined ? {} : { name }) }] },
    })
    expect(idAt(TITLE_TEMPLATES_WALKTHROUGH)).toBe('open-add-menu')
    expect(at(TITLE_TEMPLATES_WALKTHROUGH, { page: [GALLERY] })).toEqual(['place-title', `${GALLERY} .title-templates-fields`])
    for (const name of [undefined, 'My arrows', 'Step one']) expect(idAt(TITLE_TEMPLATES_WALKTHROUGH, shapes(name))).toBe('open-add-menu')
    for (const name of ['Lower third', 'Step 3']) expect(idAt(TITLE_TEMPLATES_WALKTHROUGH, shapes(name))).toBe('finish')
  })

  it('Sound library and Sample media: Next waits for a clip of the plugin\'s kind, and the list is then closed', () => {
    for (const [walkthrough, own, other] of [
      [SOUND_LIBRARY_WALKTHROUGH, SOUND, VIDEO],
      [SAMPLE_MEDIA_WALKTHROUGH, VIDEO, SOUND],
    ] as const) {
      const acknowledged = ['add-from-plugin@']
      expect(idAt(walkthrough, { library: [] })).toBe('open-free-media')
      expect(at(walkthrough, { library: [], page: [FREE_MEDIA] })).toEqual(['add-from-plugin', FREE_MEDIA])
      expect(idAt(walkthrough, { library: [other], page: [FREE_MEDIA], acknowledged })).toBe('add-from-plugin')
      expect(idAt(walkthrough, { library: [own], page: [FREE_MEDIA] })).toBe('add-from-plugin')
      expect(idAt(walkthrough, { library: [own], page: [FREE_MEDIA], acknowledged })).toBe('close-free-media')
      expect(idAt(walkthrough, { library: [own], acknowledged, pluginOn: () => false })).toBe('finish')
    }
  })

  it('Font pack: a text overlay, then its Font or the open list, until a pack face is chosen', () => {
    const text = (font: string): Over => ({ timeline: { texts: [{ ...DEFAULT_TEXT, id: 't', font }] } })
    const select = `${LIST} select[aria-label="Font of text overlay at position 1"]`
    expect(idAt(FONT_PACK_WALKTHROUGH)).toBe('open-add-menu')
    expect(at(FONT_PACK_WALKTHROUGH, { ...text('serif'), page: [select] })).toEqual(['choose-pack-font', select])
    expect(at(FONT_PACK_WALKTHROUGH, { ...text('serif'), page: [select, '.font-select-list'] })).toEqual(['choose-pack-font', '.font-select-list'])
    expect(idAt(FONT_PACK_WALKTHROUGH, text('pack-caveat'))).toBe('finish')
  })
})
