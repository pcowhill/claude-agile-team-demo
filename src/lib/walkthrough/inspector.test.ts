import { describe, expect, it } from 'vitest'
import { clipProject, entry, shownId, textProject, track, VIDEO, world } from '../../test/walkthroughWorld'
import type { Selection } from '../selection'
import { currentStep } from './engine'
import type { Walkthrough, WalkthroughWorld } from './engine'
import { INSPECT_SEVERAL_WALKTHROUGH, INSPECTOR_NAME_WALKTHROUGH, OPEN_INSPECTOR_WALKTHROUGH } from './inspector'

const clip = (id: string) => entry({ id })
const photo = (id: string) => entry({ id, name: 'logo.png', kind: 'image' })
const slate = (id: string) => entry({ id, name: 'Color slate', kind: 'slate' })
const selecting = (...selections: Selection[]) => ({ selection: selections.at(-1) ?? null, selections })
const at = (walkthrough: Walkthrough, over: Partial<WalkthroughWorld>) => {
  const state = { ...world(), ...over }
  const current = currentStep(walkthrough, state)
  const target = current.kind === 'finish' ? null : current.step.target(state)
  return [shownId(current), ...(target === null ? [] : [target, ...(target.also ?? [])].map(({ selector }) => selector))]
}
const block = (id: string) => `.track-timeline .tt-block[data-id="${id}"]`
const E1: Selection = { kind: 'entry', id: 'e1' }
const without = (panel: string): Partial<WalkthroughWorld> => ({ panelShowing: (id) => id !== panel })

describe('the Inspector page\'s walkthroughs (#1307, batch 21)', () => {
  it('Opening the Inspector: any element, selected alone with the Inspector in sight', () => {
    const open = (over: Partial<WalkthroughWorld>) => at(OPEN_INSPECTOR_WALKTHROUGH, over)
    expect(open({})[0]).toBe('enable-sample-media')
    // A sound alone will do.
    expect(open({ timeline: { entries: [], audioTracks: [track('t1')] } })).toEqual(['inspect-element', block('t1')])
    const two = clipProject({ entries: [clip('e1'), clip('e2')] })
    const e2: Selection = { kind: 'entry', id: 'e2' }
    expect(open({ ...two, ...selecting(e2), ...without('inspector') })).toEqual(['inspect-element', block('e2')])
    expect(open({ ...two, ...selecting(E1, e2) })[0]).toBe('inspect-element')
    expect(open({ ...two, ...selecting(e2) })).toEqual(['finish'])
  })

  it('Name and Content: the field of whatever is inspected; once passed, nothing comes back', () => {
    const name = (over: Partial<WalkthroughWorld>) => at(INSPECTOR_NAME_WALKTHROUGH, over)
    const field = 'section.inspector .inspector-identity'
    expect(name(textProject(['x1']))).toEqual(['inspect-element', block('e1')])
    expect(name({ ...textProject(['x1']), ...selecting({ kind: 'text', id: 'x1' }) })).toEqual(['edit-name', field])
    expect(name({ ...textProject(['x1']), ...selecting(E1), ...without('inspector') })[0]).toBe('show-panel:inspector')
    expect(name({ acknowledged: new Set(['edit-name@']) })).toEqual(['finish'])
  })

  it('Several elements at once: two that share settings, then both selected, then the settings', () => {
    const several = (over: Partial<WalkthroughWorld>) => at(INSPECT_SEVERAL_WALKTHROUGH, over)
    const library = [VIDEO]
    expect(several({ library })[0]).toBe('add-to-timeline')
    expect(several({ library, timeline: { entries: [clip('e1')] } })[0]).toBe('add-second-clip')
    // A slate has no setting to share, so it is not one of the two.
    expect(several({ library, timeline: { entries: [slate('s1'), clip('e1')] } })[0]).toBe('add-second-clip')
    const entries = [slate('s1'), clip('e1'), photo('p1'), clip('e2')]
    const pair = (timeline: WalkthroughWorld['timeline'], ...selected: Selection[]) => several({ timeline, ...selecting(...selected) })
    expect(pair({ entries })).toEqual(['select-several', block('e1'), block('p1')])
    // The one selected already is one of the two it points at.
    expect(pair({ entries }, { kind: 'entry', id: 'e2' })).toEqual(['select-several', block('e2'), block('e1')])
    expect(pair({ entries }, { kind: 'entry', id: 's1' }, E1)[0]).toBe('select-several')
    expect(pair({ entries }, E1, { kind: 'entry', id: 'e2' })).toEqual(['set-several', 'section.inspector .inspector-element'])
    // Two texts, or a clip and a sound, need no second clip.
    expect(several(textProject(['x1', 'x2']))).toEqual(['select-several', block('x1'), block('x2')])
    expect(pair({ entries: [clip('e1')], audioTracks: [track('t1')] })).toEqual(['select-several', block('e1'), block('t1')])
    expect(several({ acknowledged: new Set(['set-several@']) })).toEqual(['finish'])
  })
})
