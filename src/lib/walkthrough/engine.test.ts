import { describe, expect, it } from 'vitest'
import { EFFECTS_OPEN, selectedClip, shownId, world, zoom, ZOOM_MENU } from '../../test/walkthroughWorld'
import { ZOOM_WALKTHROUGH } from './editingVideo'
import {
  acknowledgedKey,
  currentStep,
  findTargets,
  isStepDone,
  layoutStepFor,
  panelTabTarget,
  stepCount,
  VIEW_MENU_TARGET,
} from './engine'
import type { WalkthroughStep, WalkthroughWorld } from './engine'

/**
 * Guide walkthroughs (#1303): the "first step not done" rule, the layout
 * steps put in front of a step whose panel cannot be seen, and the count,
 * read on the Zoom walkthrough against a world built here. The browser tests
 * (`e2e/walkthrough*.spec.ts`) drive the same steps in the app.
 */

describe('the first step not done (#1301)', () => {
  it('starts at the first step of an empty project, and skips what a set-up project has done', () => {
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, world()))).toBe('enable-sample-media')
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, world(selectedClip())))).toBe('open-effect-menu')
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, world({ ...selectedClip(), page: [EFFECTS_OPEN, ZOOM_MENU] })))).toBe(
      'choose-effect',
    )
  })

  it('going backwards needs no code: a step undone is the first not done again', () => {
    const zoomed = selectedClip({ zooms: [zoom('z1', 'e1')] })
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, world(zoomed)))).toBe('zoom-scale')
    // Undo the zoom: back to + Effect ▾.
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, world(selectedClip())))).toBe('open-effect-menu')
    // Clear the selection: back to the clip.
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, world({ ...zoomed, selection: null })))).toBe('select-clip')
  })

  it('a settings step is done by Next on its subject: a zoom added again is walked through again', () => {
    const zoomed = world(selectedClip({ zooms: [zoom('z1', 'e1')] }))
    const scale = ZOOM_WALKTHROUGH.steps.find((step) => step.id === 'zoom-scale') as WalkthroughStep
    expect(acknowledgedKey(scale, zoomed)).toBe('zoom-scale@z1')
    expect(isStepDone(scale, zoomed)).toBe(false)
    const nexted = world({ ...selectedClip({ zooms: [zoom('z1', 'e1')] }), acknowledged: new Set(['zoom-scale@z1']) })
    expect(isStepDone(scale, nexted)).toBe(true)
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, nexted))).toBe('zoom-centre')
    const again = world({ ...selectedClip({ zooms: [zoom('z2', 'e1')] }), acknowledged: new Set(['zoom-scale@z1']) })
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, again))).toBe('zoom-scale')
  })

  it('finishes once every step is done', () => {
    const keys = ZOOM_WALKTHROUGH.steps.filter((step) => step.next === true).map((step) => `${step.id}@z1`)
    const done = world({ ...selectedClip({ zooms: [zoom('z1', 'e1')] }), acknowledged: new Set(keys) })
    expect(currentStep(ZOOM_WALKTHROUGH, done)).toEqual({ kind: 'finish' })
  })
})

describe('layout steps (#1301)', () => {
  const effectStep = ZOOM_WALKTHROUGH.steps.find((step) => step.id === 'open-effect-menu') as WalkthroughStep

  it('a closed panel is opened from View ▾; a stacked one is brought forward by its tab', () => {
    const closed = world({ ...selectedClip(), panelOpen: (id) => id !== 'inspector', panelShowing: (id) => id !== 'inspector' })
    const open = layoutStepFor(effectStep, closed)
    expect(open?.id).toBe('open-panel:inspector')
    expect(open?.text).toBe('Open the **Inspector**: **View ▾** › **Inspector**.')
    expect(open?.target(closed)).toEqual(VIEW_MENU_TARGET)
    expect(currentStep(ZOOM_WALKTHROUGH, closed)).toMatchObject({ kind: 'layout', panel: 'inspector' })

    const stacked = world({ ...selectedClip(), panelShowing: (id) => id !== 'inspector' })
    const tab = layoutStepFor(effectStep, stacked)
    expect(tab?.id).toBe('show-panel:inspector')
    expect(tab?.target(stacked)).toEqual(panelTabTarget('inspector'))
    expect(panelTabTarget('inspector').selector).toBe('.panel-tab-label[data-tab="inspector"]')

    expect(layoutStepFor(effectStep, world(selectedClip()))).toBeNull()
  })

  it('a layout step is about the first step not done, not a later one', () => {
    // The Inspector is closed, but the clip is not on the timeline yet.
    const closed = world({ panelOpen: (id) => id !== 'inspector', panelShowing: (id) => id !== 'inspector' })
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, closed))).toBe('enable-sample-media')
  })
})

describe('a step on several controls (#1375)', () => {
  const page = document.createElement('div')
  page.innerHTML = `
    <span class="timeline-labelled"><span>left</span><span class="timeline-unit-box"><input aria-label="left" /></span></span>
    <span class="timeline-labelled"><span>right</span><span class="timeline-field"><input aria-label="right" /></span></span>
    <label><input type="checkbox" aria-label="flip" /> Flip</label>
    <span class="timeline-field"><span class="timeline-unit-box"><input aria-label="slid" /></span></span>
    <span class="timeline-unit-box"><input aria-label="from" /></span>
    <button aria-label="adjust">Adjust visually…</button>`
  const named = (name: string) => ({ selector: `[aria-label="${name}"]` })
  const of = (name: string, ...also: string[]) => findTargets({ ...named(name), also: also.map(named) }, page)

  it('names one control as it is, without its label', () => {
    expect(findTargets(named('left'), page)).toEqual([page.querySelector('[aria-label="left"]')])
  })

  it('names several with the labels, units and sliders wrapped with them', () => {
    const [left, right] = page.querySelectorAll('.timeline-labelled')
    expect(of('left', 'right', 'flip', 'slid', 'from', 'adjust')).toEqual([
      left,
      right,
      page.querySelector('label'),
      page.querySelector(':scope > .timeline-field'),
      page.querySelector(':scope > .timeline-unit-box'),
      page.querySelector('button'),
    ])
  })

  it('leaves out the others that are not in the page, and is nothing without its first', () => {
    // Adjust visually… goes away with the visual editors turned off.
    expect(of('left', 'gone')).toEqual([page.querySelector('[aria-label="left"]')])
    expect(of('gone', 'left')).toEqual([])
  })
})

describe('Step n of m (#1301)', () => {
  it('counts the steps still to do and those already shown; a step skipped unseen is not counted', () => {
    const empty = world()
    expect(stepCount(ZOOM_WALKTHROUGH, empty, currentStep(ZOOM_WALKTHROUGH, empty), new Set())).toEqual({
      index: 1,
      total: 13,
    })
    const setUp = world(selectedClip())
    expect(stepCount(ZOOM_WALKTHROUGH, setUp, currentStep(ZOOM_WALKTHROUGH, setUp), new Set())).toEqual({
      index: 1,
      total: 8,
    })
    const shown = new Set(['enable-sample-media', 'add-to-timeline', 'select-clip'])
    expect(stepCount(ZOOM_WALKTHROUGH, setUp, currentStep(ZOOM_WALKTHROUGH, setUp), shown)).toEqual({
      index: 4,
      total: 11,
    })
  })

  // The customer's case on #1310 (#1312): a clip with a zoom, the
  // Inspector showing, the walkthrough at its first step.
  const zoomed = (inspectorOpen: boolean) =>
    world({
      ...selectedClip({ zooms: [zoom('z1', 'e1')] }),
      panelOpen: (id) => id !== 'inspector' || inspectorOpen,
      panelShowing: (id) => id !== 'inspector' || inspectorOpen,
    })
  const count = (at: WalkthroughWorld, shown: ReadonlySet<string>) =>
    stepCount(ZOOM_WALKTHROUGH, at, currentStep(ZOOM_WALKTHROUGH, at), shown)

  it('a layout step on screen is a step of its own: it takes its number, and the total grows by one while it shows', () => {
    const open = zoomed(true)
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, open))).toBe('zoom-scale')
    const shown = new Set(['zoom-scale'])
    expect(count(open, shown)).toEqual({ index: 1, total: 6 })
    // Inspector closed: "Open the Inspector" is step 1, of one more.
    const closed = zoomed(false)
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, closed))).toBe('open-panel:inspector')
    expect(count(closed, shown)).toEqual({ index: 1, total: 7 })
    // Reopened: the layout step is no longer needed and drops out.
    expect(count(open, shown)).toEqual({ index: 1, total: 6 })
    // Further in, the layout step takes the number of the step it stands before.
    const later = { ...closed, acknowledged: new Set(['zoom-scale@z1']) }
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, later))).toBe('open-panel:inspector')
    expect(count(later, shown)).toEqual({ index: 2, total: 7 })
    expect(count({ ...later, panelOpen: () => true, panelShowing: () => true }, new Set([...shown, 'zoom-centre']))).toEqual({
      index: 2,
      total: 6,
    })
  })

  it('a step undone, done again and undone again is counted once', () => {
    // From a set-up clip with its Effects group open: + Effect ▾ is first.
    const before = world(selectedClip())
    const shown = new Set(['open-effect-menu', 'choose-effect', 'zoom-scale'])
    expect(count(before, shown)).toEqual({ index: 1, total: 8 })
    // The zoom added (done), undone, added again, undone again: each state
    // counts the same steps, and none of them twice.
    const added = world(selectedClip({ zooms: [zoom('z1', 'e1')] }))
    for (const at of [added, before, added, before]) {
      const { total } = count(at, shown)
      expect(total).toBe(8)
    }
    expect(count(added, shown)).toEqual({ index: 3, total: 8 })
  })
})
