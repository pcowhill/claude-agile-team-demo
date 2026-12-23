import { describe, expect, it } from 'vitest'
import type { TimelineEntry } from '../timeline'
import { clipProject, entry, halves, shownId, soundProject, track, VIDEO, world } from '../../test/walkthroughWorld'
import { currentStep } from './engine'
import type { Walkthrough, WalkthroughWorld } from './engine'
import {
  DRAG_BLOCK_WALKTHROUGH,
  DRAG_EDGE_WALKTHROUGH,
  DROP_CLIP_WALKTHROUGH,
  REMOVE_WALKTHROUGH,
  SELECT_WALKTHROUGH,
  SNAP_WALKTHROUGH,
  TIMELINE_SPLIT_WALKTHROUGH,
} from './graphicalTimeline'

/**
 * The Timeline page's walkthroughs, step by step.
 */

describe('the Timeline page\'s mouse walkthroughs (#1307, batch 7)', () => {
  const block = (id: string) => `.track-timeline .tt-block[data-id="${id}"]`
  /** The step shown, by its id and what it points at. */
  const shown = (walkthrough: Walkthrough, at: WalkthroughWorld) => {
    const step = currentStep(walkthrough, at)
    return step.kind === 'finish' ? 'finish' : { id: step.step.id, target: step.step.target(at) }
  }

  it('Selecting: the clip\'s block, until any element is selected; clearing the selection goes back', () => {
    const at = (selection: WalkthroughWorld['selection']) => shown(SELECT_WALKTHROUGH, { ...clipProject({ entries: [entry({ id: 'e1' })] }), selection })
    expect(at(null)).toEqual({ id: 'select-block', target: { selector: block('e1') } })
    expect(at({ kind: 'text', id: 't' })).toBe('finish')
  })

  it('Removing elements: any element will do; done once one it showed is gone, and Undo goes back', () => {
    expect(shownId(currentStep(REMOVE_WALKTHROUGH, world()))).toBe('enable-sample-media')
    const at = (over: Partial<WalkthroughWorld>) => shown(REMOVE_WALKTHROUGH, { ...clipProject({ entries: [entry({ id: 'e1' })] }), ...over })
    const step = (id: string) => ({ id: 'remove-element', target: { selector: block(id) } })
    expect(at({})).toEqual(step('e1'))
    // A sound alone needs no clip first.
    const sound = { entries: [], audioTracks: [track('t1')] }
    expect(at({ timeline: sound, library: [] })).toEqual(step('t1'))
    const both = { entries: [entry({ id: 'e1' })], audioTracks: [track('t1')] }
    expect(at({ timeline: both, selection: { kind: 'audio-track', id: 't1' } })).toEqual(step('t1'))
    expect(REMOVE_WALKTHROUGH.steps.at(-1)?.remember?.({ ...world(), timeline: both })).toEqual(['e1', 't1'])

    const remembered = new Set(['e1', 't1'])
    expect(at({ timeline: both, remembered })).toEqual(step('e1'))
    expect(at({ timeline: sound, remembered })).toBe('finish')
    // The last element gone does not ask for a clip again.
    expect(at({ timeline: { entries: [] }, remembered })).toBe('finish')
  })

  it('Dragging blocks needs a sound and no clip, and points at its block', () => {
    expect(shownId(currentStep(DRAG_BLOCK_WALKTHROUGH, world()))).toBe('enable-sound-library')
    const project = (acknowledged: string[] = []) => soundProject({ tracks: [track('t1')], acknowledged })
    expect(shown(DRAG_BLOCK_WALKTHROUGH, project())).toEqual({ id: 'drag-block', target: { selector: block('t1') } })
    expect(shown(DRAG_BLOCK_WALKTHROUGH, project(['drag-block@']))).toBe('finish')
  })

  it('Dragging edges: a clip already trimmed is still shown the drag', () => {
    const project = (acknowledged: string[] = []) => clipProject({ entries: [entry({ id: 'e1', outPoint: 4 })] }, [], acknowledged)
    expect(shown(DRAG_EDGE_WALKTHROUGH, project())).toEqual({ id: 'drag-edge', target: { selector: `${block('e1')} > .tt-edge-end` } })
    expect(shown(DRAG_EDGE_WALKTHROUGH, project(['drag-edge@']))).toBe('finish')
  })

  it('Dropping clips stops at the clip in the library, and points at its name', () => {
    expect(shownId(currentStep(DROP_CLIP_WALKTHROUGH, world()))).toBe('enable-sample-media')
    const project = world({ library: [{ kind: 'image', name: 'logo.png' }, VIDEO] })
    expect(shown(DROP_CLIP_WALKTHROUGH, project)).toEqual({ id: 'drop-clip', target: { selector: '.library-panel .clip-name', text: 'clip.webm' } })
  })

  it('Dropping clips brings the Timeline into view first, behind the Timeline List or closed; once dropped, it stays done', () => {
    const project = (open: boolean, acknowledged: string[] = []) =>
      world({
        library: [VIDEO],
        panelOpen: (id) => open || id !== 'tracks',
        panelShowing: (id) => id !== 'tracks',
        acknowledged: new Set(acknowledged),
      })
    expect(shown(DROP_CLIP_WALKTHROUGH, project(true))).toEqual({ id: 'show-timeline', target: { selector: '.panel-tab-label[data-tab="tracks"]' } })
    expect(shown(DROP_CLIP_WALKTHROUGH, project(false))).toEqual({ id: 'show-timeline', target: { selector: '.project-view-menu > .menu-trigger' } })
    expect(shown(DROP_CLIP_WALKTHROUGH, project(true, ['drop-clip@']))).toBe('finish')
  })

  it('Snapping: Snap on, the playhead into the clip, then the edge; an edge on the playhead keeps the playhead\'s step done', () => {
    const ON = '.track-timeline .tt-corner > button[aria-pressed="true"]'
    const at = (entries: TimelineEntry[], playhead: number, page = [ON], acknowledged: string[] = []) =>
      shown(SNAP_WALKTHROUGH, { ...clipProject({ entries }, page, acknowledged), playhead })
    const clip = entry({ id: 'e1' })
    const after = entry({ id: 'e2' })
    expect(at([clip], 4, [])).toMatchObject({ id: 'snap-on' })
    expect(at([clip], 0)).toMatchObject({ id: 'move-playhead' })
    const edge = (id: string) => ({ id: 'snap-edge', target: { selector: `${block(id)} > .tt-edge-end` } })
    expect(at([clip, after], 4)).toEqual(edge('e1'))
    expect(at([clip, after], 14)).toEqual(edge('e2'))
    // Snapped: the first clip now ends at the playhead, or the second does.
    expect(at([entry({ id: 'e1', outPoint: 4 }), after], 4)).toEqual(edge('e1'))
    expect(at([clip, entry({ id: 'e2', outPoint: 4 })], 14)).toEqual(edge('e2'))
    // The whole clip played to its end is not a snap.
    expect(at([clip], 10)).toMatchObject({ id: 'move-playhead' })
    // Passed, neither Snap turned off nor the playhead moved brings a step back.
    expect(at([clip], 0, [], ['snap-edge@'])).toBe('finish')
  })
})

describe('the Timeline page\'s split walkthrough (#1307, batch 1)', () => {
  it("Split on the Timeline: the playhead from the ruler, then the Timeline's Split", () => {
    const at = (entries: TimelineEntry[], playhead: number) =>
      currentStep(TIMELINE_SPLIT_WALKTHROUGH, world({ timeline: { entries }, library: [{ kind: 'video', name: 'clip.webm' }], playhead }))
    const move = at([entry({ id: 'e1' })], 0)
    expect(shownId(move)).toBe('move-playhead')
    if (move.kind !== 'step') throw new Error('expected a step')
    expect(move.step.panel).toBe('tracks')
    const split = at([entry({ id: 'e1' })], 4)
    expect(shownId(split)).toBe('press-split')
    if (split.kind !== 'step') throw new Error('expected a step')
    expect(split.step.target(world())?.selector).toBe('.track-timeline [data-testid="tt-split"]')
    expect(shownId(at(halves, 4))).toBe('finish')
  })
})
