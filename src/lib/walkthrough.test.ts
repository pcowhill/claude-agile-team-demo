import { describe, expect, it } from 'vitest'
import guide from 'virtual:user-guide'
import type { PanelId } from './panelLayout'
import type { TimelineEntry, TimelineState, ZoomEffect } from './timeline'
import {
  acknowledgedKey,
  clipEffectOpeningSteps,
  clipOnTimelineSteps,
  currentStep,
  effectMenuSteps,
  inspectorOnClipSteps,
  isStepDone,
  layoutStepFor,
  panelTabTarget,
  stepCount,
  VIEW_MENU_TARGET,
  WALKTHROUGHS,
  walkthroughForHeading,
  ZOOM_WALKTHROUGH,
} from './walkthrough'
import type { WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './walkthrough'

/**
 * Guide walkthroughs (#1303): the "first step not done" rule, the layout
 * steps put in front of a step whose panel cannot be seen, and the shared
 * sequences' "done when" checks, each read against a world built here. The
 * browser test (`e2e/walkthrough.spec.ts`) drives the same steps in the app.
 */

const entry = (overrides: Partial<TimelineEntry> & { id: string }): TimelineEntry => ({
  clipId: 'clip-a',
  name: 'clip.webm',
  duration: 10,
  url: 'blob:clip-a',
  inPoint: 0,
  outPoint: 10,
  ...overrides,
})

const zoom = (id: string, entryId: string): ZoomEffect => ({
  id,
  entryId,
  start: 0,
  rampIn: 0.5,
  hold: 1,
  rampOut: 0.5,
  scale: 2,
  centerX: 0.5,
  centerY: 0.5,
})

const ALL_PANELS: readonly PanelId[] = ['library', 'preview', 'tracks', 'timeline', 'inspector', 'guide']

/** A world with every panel showing and nothing in the page but `present`. */
function world(overrides: Partial<WalkthroughWorld> & { page?: readonly string[] } = {}): WalkthroughWorld {
  const { page = [], ...rest } = overrides
  return {
    timeline: { entries: [] },
    library: [],
    selection: null,
    panelOpen: (id) => ALL_PANELS.includes(id),
    panelShowing: (id) => ALL_PANELS.includes(id),
    present: (target: WalkthroughTarget) => page.some((selector) => target.selector.startsWith(selector)),
    acknowledged: new Set(),
    ...rest,
  }
}

const EFFECTS_OPEN = 'section.inspector [role="group"][aria-label="Effects"] > .timeline-picture-summary > .timeline-disclosure[aria-expanded="true"]'
const ZOOM_MENU = '[role="menu"][aria-label="+ Effect on clip.webm at position 1"]'

/** A clip on the timeline, selected, its Effects group open. */
const selectedClip = (timeline: Partial<TimelineState> = {}): Partial<WalkthroughWorld> & { page: string[] } => ({
  timeline: { entries: [entry({ id: 'e1' })], ...timeline },
  library: [{ kind: 'video', name: 'clip.webm' }],
  selection: { kind: 'entry', id: 'e1' },
  page: [EFFECTS_OPEN],
})

const shownId = (step: ReturnType<typeof currentStep>): string => (step.kind === 'finish' ? 'finish' : step.step.id)

describe('the shared sequences (#1303)', () => {
  it('a clip on the timeline: import a video clip, then add it', () => {
    const [importClip, addClip] = clipOnTimelineSteps
    expect(importClip.done(world())).toBe(false)
    // Audio alone is not a clip to zoom.
    expect(importClip.done(world({ library: [{ kind: 'audio', name: 'a.wav' }] }))).toBe(false)
    expect(importClip.done(world({ library: [{ kind: 'video', name: 'clip.webm' }] }))).toBe(true)
    expect(addClip.done(world({ library: [{ kind: 'video', name: 'clip.webm' }] }))).toBe(false)
    expect(addClip.target(world({ library: [{ kind: 'video', name: 'clip.webm' }] }))?.selector).toContain(
      '[aria-label="Add clip.webm to timeline"]',
    )
    // A video entry on the timeline does both, even with an empty library.
    const onTimeline = world({ timeline: { entries: [entry({ id: 'e1' })] } })
    expect(importClip.done(onTimeline)).toBe(true)
    expect(addClip.done(onTimeline)).toBe(true)
    // A slate is not a clip.
    expect(addClip.done(world({ timeline: { entries: [entry({ id: 's', kind: 'slate' })] } }))).toBe(false)
  })

  it('the Inspector on a clip: a video entry selected, its Effects group open', () => {
    const [selectClip, effectsGroup] = inspectorOnClipSteps
    const timeline = { entries: [entry({ id: 'still', kind: 'image' }), entry({ id: 'e1', name: 'a "quoted" name.webm' })] }
    // It points at the first video entry's block, its id quoted.
    expect(selectClip.target(world({ timeline }))?.selector).toBe('.tt-block[data-id="e1"]')
    expect(selectClip.done(world({ timeline }))).toBe(false)
    expect(selectClip.done(world({ timeline, selection: { kind: 'entry', id: 'still' } }))).toBe(false)
    expect(selectClip.done(world({ timeline, selection: { kind: 'text', id: 'e1' } }))).toBe(false)
    expect(selectClip.done(world({ timeline, selection: { kind: 'entry', id: 'e1' } }))).toBe(true)
    expect(selectClip.panel).toBe('tracks')
    expect(effectsGroup.done(world(selectedClip()))).toBe(true)
    expect(effectsGroup.done(world({ ...selectedClip(), page: [] }))).toBe(false)
    expect(effectsGroup.panel).toBe('inspector')
  })

  it('+ Effect ▾ open: the menu step is done while the menu is open, or once the effect is added', () => {
    let added = false
    const [openMenu, choose] = effectMenuSteps('Zoom', () => added)
    const base = selectedClip()
    expect(openMenu.target(world(base))?.selector).toBe(
      'section.inspector [aria-label="+ Effect on clip.webm at position 1"]',
    )
    expect(openMenu.done(world(base))).toBe(false)
    expect(openMenu.done(world({ ...base, page: [EFFECTS_OPEN, ZOOM_MENU] }))).toBe(true)
    expect(choose.target(world(base))).toEqual({ selector: `${ZOOM_MENU} [role="menuitem"]`, text: 'Zoom' })
    expect(choose.done(world(base))).toBe(false)
    added = true
    expect(openMenu.done(world(base))).toBe(true)
    expect(choose.done(world(base))).toBe(true)
  })

  it('every clip effect walkthrough shares the opening, in order', () => {
    expect(clipEffectOpeningSteps.map((step) => step.id)).toEqual([
      'import-clip',
      'add-to-timeline',
      'select-clip',
      'effects-group',
    ])
    expect(ZOOM_WALKTHROUGH.steps.slice(0, clipEffectOpeningSteps.length)).toEqual(clipEffectOpeningSteps)
  })
})

describe('the first step not done (#1301)', () => {
  it('starts at the first step of an empty project, and skips what a set-up project has done', () => {
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, world()))).toBe('import-clip')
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
    expect(shownId(currentStep(ZOOM_WALKTHROUGH, closed))).toBe('import-clip')
  })
})

describe('Step n of m (#1301)', () => {
  it('counts the steps still to do and those already shown; a step skipped unseen is not counted', () => {
    const empty = world()
    expect(stepCount(ZOOM_WALKTHROUGH, empty, currentStep(ZOOM_WALKTHROUGH, empty), new Set())).toEqual({
      index: 1,
      total: 12,
    })
    const setUp = world(selectedClip())
    expect(stepCount(ZOOM_WALKTHROUGH, setUp, currentStep(ZOOM_WALKTHROUGH, setUp), new Set())).toEqual({
      index: 1,
      total: 8,
    })
    const shown = new Set(['import-clip', 'add-to-timeline', 'select-clip'])
    expect(stepCount(ZOOM_WALKTHROUGH, setUp, currentStep(ZOOM_WALKTHROUGH, setUp), shown)).toEqual({
      index: 4,
      total: 11,
    })
  })
})

describe('every walkthrough names a guide section that exists (#1303)', () => {
  it.each(WALKTHROUGHS.map((each) => [each.id, each] as const))('%s', (_id, walkthrough) => {
    const section = guide.sections.find((candidate) => candidate.id === walkthrough.guide.section)
    expect(section, `guide section ${walkthrough.guide.section}`).toBeDefined()
    const anchors = section!.blocks.flatMap((block) => (block.kind === 'heading' ? [block.anchor] : []))
    expect(anchors).toContain(walkthrough.guide.anchor)
    expect(walkthroughForHeading(walkthrough.guide.section, walkthrough.guide.anchor as string)).toBe(walkthrough)
  })

  it('step ids are unique within a walkthrough', () => {
    for (const walkthrough of WALKTHROUGHS) {
      const ids = walkthrough.steps.map((step) => step.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
})
