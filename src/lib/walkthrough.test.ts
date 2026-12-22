import { describe, expect, it } from 'vitest'
import guide from 'virtual:user-guide'
import type { PanelId } from './panelLayout'
import { DEFAULT_TEXT } from './textOverlay'
import type { AudioTrack, TimelineEntry, TimelineState, ZoomEffect } from './timeline'
import {
  acknowledgedKey,
  addMenuSteps,
  clipEffectOpeningSteps,
  clipOnTimelineSteps,
  clipTimingOpeningSteps,
  currentStep,
  DUCK_LEVEL_WALKTHROUGH,
  DUCK_WALKTHROUGH,
  effectMenuSteps,
  hasSplitClip,
  inspectorGroupStep,
  inspectorOnClipSteps,
  isStepDone,
  layoutStepFor,
  panelTabTarget,
  playheadInClip,
  playheadSteps,
  SAMPLE_MEDIA_PLUGIN,
  SEQUENCE_FADE_WALKTHROUGH,
  SOUND_LIBRARY_PLUGIN,
  soundOnTimelineSteps,
  SPLIT_AT_PLAYHEAD_WALKTHROUGH,
  stepCount,
  TEXT_FADE_WALKTHROUGH,
  TEXT_OVERLAY_WALKTHROUGH,
  TEXT_PROPERTIES_WALKTHROUGH,
  TIMELINE_SPLIT_WALKTHROUGH,
  TRANSITION_WALKTHROUGH,
  TRIM_WALKTHROUGH,
  TRIM_WINDOW_WALKTHROUGH,
  twoClipsSteps,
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
    pluginOn: () => false,
    playhead: 0,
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
  it('a clip on the timeline: add a video clip, then add it to the timeline', () => {
    const steps = Object.fromEntries(clipOnTimelineSteps.map((step) => [step.id, step]))
    const addClip = steps['add-clip']
    const addToTimeline = steps['add-to-timeline']
    expect(addClip.done(world())).toBe(false)
    // Audio alone is not a clip to zoom.
    expect(addClip.done(world({ library: [{ kind: 'audio', name: 'a.wav' }] }))).toBe(false)
    expect(addClip.done(world({ library: [{ kind: 'video', name: 'clip.webm' }] }))).toBe(true)
    expect(addToTimeline.done(world({ library: [{ kind: 'video', name: 'clip.webm' }] }))).toBe(false)
    expect(addToTimeline.target(world({ library: [{ kind: 'video', name: 'clip.webm' }] }))?.selector).toContain(
      '[aria-label="Add clip.webm to timeline"]',
    )
    // A video entry on the timeline does both, even with an empty library.
    const onTimeline = world({ timeline: { entries: [entry({ id: 'e1' })] } })
    expect(addClip.done(onTimeline)).toBe(true)
    expect(addToTimeline.done(onTimeline)).toBe(true)
    // A slate is not a clip.
    expect(addToTimeline.done(world({ timeline: { entries: [entry({ id: 's', kind: 'slate' })] } }))).toBe(false)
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
      'enable-sample-media',
      'close-plugins',
      'add-clip',
      'close-free-media',
      'add-to-timeline',
      'select-clip',
      'effects-group',
    ])
    expect(ZOOM_WALKTHROUGH.steps.slice(0, clipEffectOpeningSteps.length)).toEqual(clipEffectOpeningSteps)
  })
})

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

/**
 * The opening offers the sample clips (#1306): with no video clip in the
 * library, the first step is to add one, from Sample media (#1305) through
 * Free media…, or one's own through Import clips. These read the "done
 * when" checks and targets against a world built here; the browser test
 * follows the same steps in the app.
 */
describe('the opening with Sample media (#1306)', () => {
  const FILE_MENU = '[role="menu"][aria-label="File menu"]'
  const PLUGINS = '.plugin-manager'
  const FREE_MEDIA = '.free-media-dialog'
  const samplesOn = { pluginOn: (id: string) => id === SAMPLE_MEDIA_PLUGIN }
  const current = (over: Parameters<typeof world>[0] = {}) => {
    const shown = currentStep(ZOOM_WALKTHROUGH, world(over))
    if (shown.kind !== 'step') throw new Error(`expected a step, got ${shown.kind}`)
    return { id: shown.step.id, text: shown.step.text, target: shown.step.target(world(over)) }
  }

  it('with Sample media off, the first step offers turning it on, or Import clips, and points the way to Enable', () => {
    const closed = current()
    expect(closed.id).toBe('enable-sample-media')
    expect(closed.text).toContain('turn on **Sample media** from **File ▾** › **Plugins…**')
    expect(closed.text).toContain('**Import clips**')
    expect(closed.target).toEqual({ selector: '.project-file-menu > .menu-trigger' })
    // File ▾ open: its Plugins… item.
    expect(current({ page: [FILE_MENU] }).target).toEqual({ selector: `${FILE_MENU} [role="menuitem"]`, text: 'Plugins…' })
    // The Plugins dialog open: Sample media's Enable, and its Close step is
    // not yet needed, so it is not counted.
    expect(current({ page: [PLUGINS] }).target).toEqual({ selector: `${PLUGINS} [aria-label="Enable Sample media"]` })
    const closePlugins = clipOnTimelineSteps.find((step) => step.id === 'close-plugins') as WalkthroughStep
    expect(closePlugins.done(world({ page: [PLUGINS] }))).toBe(true)
    // Another plugin being on does not do it.
    expect(current({ pluginOn: (id) => id === 'sound-library' }).id).toBe('enable-sample-media')
  })

  it('once Sample media is on: close Plugins if it is open, then the step points at Free media… directly', () => {
    const open = current({ ...samplesOn, page: [PLUGINS] })
    expect(open.id).toBe('close-plugins')
    expect(open.target).toEqual({ selector: `${PLUGINS} .dialog-actions > button`, text: 'Close' })

    const on = current(samplesOn)
    expect(on.id).toBe('add-clip')
    expect(on.text).toContain('open **Free media…** and **Add** one of the sample **Clips**')
    expect(on.text).toContain('**Import clips**')
    expect(on.target).toEqual({ selector: '.library-panel .library-header > button', text: 'Free media…' })
    // Free media… open: Sample media's Clips section, every clip's Add in
    // reach. Its Close step waits for a clip to be added.
    expect(current({ ...samplesOn, page: [FREE_MEDIA] }).target).toEqual({
      selector: `${FREE_MEDIA} [role="group"][aria-label="Sample media"] section[aria-label="Clips"]`,
    })
    const closeFreeMedia = clipOnTimelineSteps.find((step) => step.id === 'close-free-media') as WalkthroughStep
    expect(closeFreeMedia.done(world({ ...samplesOn, page: [FREE_MEDIA] }))).toBe(true)
    // Turned off again: back to turning it on.
    expect(current().id).toBe('enable-sample-media')
  })

  it('a sample added: close Free media, then add it to the timeline', () => {
    const added = { ...samplesOn, library: [{ kind: 'video' as const, name: 'Screen demo.webm' }] }
    const close = current({ ...added, page: [FREE_MEDIA] })
    expect(close.id).toBe('close-free-media')
    expect(close.target).toEqual({ selector: `${FREE_MEDIA} .dialog-actions > button`, text: 'Close' })
    const next = current(added)
    expect(next.id).toBe('add-to-timeline')
    expect(next.target?.selector).toContain('[aria-label="Add Screen demo.webm to timeline"]')
  })

  it('a video already in the library skips the whole opening but Add, with Sample media off or on', () => {
    const library = [{ kind: 'video' as const, name: 'mine.webm' }]
    for (const over of [{ library }, { ...samplesOn, library }]) {
      for (const page of [[], [PLUGINS]]) {
        expect(current({ ...over, page }).id).toBe('add-to-timeline')
      }
    }
    // An image is not a clip to zoom: the opening stays.
    expect(current({ library: [{ kind: 'image', name: 'logo.png' }] }).id).toBe('enable-sample-media')
  })

  it('importing your own clip completes the opening, as in #1303: the steps shown are counted, the rest not', () => {
    // Step 1 with Sample media off: turning it on, adding a clip, and the
    // ten after; the two Close steps are done (no dialog) and not counted.
    const empty = world()
    expect(stepCount(ZOOM_WALKTHROUGH, empty, currentStep(ZOOM_WALKTHROUGH, empty), new Set())).toEqual({
      index: 1,
      total: 13,
    })
    // An import instead: on to Add, and Add a clip, never shown, drops out.
    const imported = world({ library: [{ kind: 'video', name: 'mine.webm' }] })
    expect(
      stepCount(ZOOM_WALKTHROUGH, imported, currentStep(ZOOM_WALKTHROUGH, imported), new Set(['enable-sample-media'])),
    ).toEqual({ index: 2, total: 12 })
  })
})

describe('trim and split walkthroughs (#1307, batch 1)', () => {
  const TIMING_OPEN =
    'section.inspector [role="group"][aria-label="Timing"] > .timeline-picture-summary > .timeline-disclosure[aria-expanded="true"]'
  /** `present` by exact selector, for checks whose selectors share a prefix. */
  const exactly = (page: readonly string[]) => (target: WalkthroughTarget) => page.includes(target.selector)
  const TRIM_DIALOG = '[data-testid="trim-dialog"]'
  const APPLY_READY = '[data-testid="trim-dialog"] .trim-apply:not(:disabled)'
  const FRAME_MENU = '[role="menu"][aria-label="Frame menu"]'

  /** A clip on the timeline and selected, the Timing group open, with these trims. */
  const trimWorld = (trim: Partial<TimelineEntry> = {}, page: readonly string[] = [TIMING_OPEN]) =>
    world({
      timeline: { entries: [entry({ id: 'e1', ...trim })] },
      library: [{ kind: 'video', name: 'clip.webm' }],
      selection: { kind: 'entry', id: 'e1' },
      present: exactly(page),
    })

  /** A clip, then its two halves as the razor leaves them at 4 s, then a second clip. */
  const halves = [entry({ id: 'a', outPoint: 4 }), entry({ id: 'b', inPoint: 4 })]

  it('an Inspector group step is done while its group is open, and points at its disclosure', () => {
    const timing = inspectorGroupStep('timing-group', 'Timing')
    expect(timing.panel).toBe('inspector')
    expect(timing.text).toContain('**Timing**')
    expect(timing.target(world())?.selector).toBe(TIMING_OPEN.replace('[aria-expanded="true"]', ''))
    expect(timing.done(world({ present: exactly([TIMING_OPEN]) }))).toBe(true)
    expect(timing.done(world({ present: exactly([]) }))).toBe(false)
    // The trim opening is the clip opening, the clip selected, then Timing.
    expect(clipTimingOpeningSteps.map((step) => step.id)).toEqual([
      ...clipOnTimelineSteps.map((step) => step.id),
      'select-clip',
      'timing-group',
    ])
  })

  it('the playhead is in the clip off its start and end, and never over a still', () => {
    const timeline = { entries: [entry({ id: 'e1' })] }
    expect(playheadInClip(world({ timeline, playhead: 0 }))).toBe(false)
    expect(playheadInClip(world({ timeline, playhead: 5 }))).toBe(true)
    expect(playheadInClip(world({ timeline, playhead: 10 }))).toBe(false)
    expect(playheadInClip(world({ timeline: { entries: [entry({ id: 's', kind: 'image' })] }, playhead: 5 }))).toBe(false)
    expect(playheadInClip(world({ playhead: 5 }))).toBe(false)
  })

  it('the Playhead sequence points at the seek bar or the ruler, and is done once its task has passed', () => {
    const [fromPreview] = playheadSteps('preview', () => false)
    const [fromTimeline] = playheadSteps('tracks', () => false)
    expect(fromPreview.panel).toBe('preview')
    expect(fromPreview.target(world())?.selector).toContain('Seek within sequence')
    expect(fromTimeline.panel).toBe('tracks')
    expect(fromTimeline.target(world())?.selector).toContain('.tt-ruler')
    const timeline = { entries: [entry({ id: 'e1' })] }
    expect(fromPreview.done(world({ timeline, playhead: 0 }))).toBe(false)
    expect(fromPreview.done(world({ timeline, playhead: 3 }))).toBe(true)
    // Passed: the playhead can go anywhere afterwards.
    const [passed] = playheadSteps('preview', () => true)
    expect(passed.done(world({ timeline, playhead: 0 }))).toBe(true)
  })

  it('a clip cut in two is two halves of one clip side by side, meeting in the source', () => {
    expect(hasSplitClip(world({ timeline: { entries: halves } }))).toBe(true)
    expect(hasSplitClip(world({ timeline: { entries: [entry({ id: 'e1' })] } }))).toBe(false)
    // Two copies of one clip, each whole, are not a split.
    expect(hasSplitClip(world({ timeline: { entries: [entry({ id: 'a' }), entry({ id: 'b' })] } }))).toBe(false)
    // Nor are two clips that happen to meet, nor halves with a clip between them.
    expect(hasSplitClip(world({ timeline: { entries: [halves[0], { ...halves[1], clipId: 'clip-b' }] } }))).toBe(false)
    expect(hasSplitClip(world({ timeline: { entries: [halves[0], entry({ id: 'x', clipId: 'clip-b' }), halves[1]] } }))).toBe(
      false,
    )
    // A still split in two is not a clip.
    const stills = [entry({ id: 's1', kind: 'image', outPoint: 4 }), entry({ id: 's2', kind: 'image', inPoint: 4 })]
    expect(hasSplitClip(world({ timeline: { entries: stills } }))).toBe(false)
  })

  it('Trim: In, then Out, each a settings step with Next, on the selected clip', () => {
    // The Timing group closed is a step of its own.
    expect(shownId(currentStep(TRIM_WALKTHROUGH, trimWorld({}, [])))).toBe('timing-group')
    const set = trimWorld()
    const trimIn = currentStep(TRIM_WALKTHROUGH, set)
    expect(shownId(trimIn)).toBe('trim-in')
    if (trimIn.kind !== 'step') throw new Error('expected a step')
    expect(trimIn.step.next).toBe(true)
    expect(trimIn.step.target(set)?.selector).toBe('section.inspector [aria-label="Trim in point of clip.webm at position 1 in seconds"]')
    const afterIn = { ...set, acknowledged: new Set([acknowledgedKey(trimIn.step, set)]) }
    const trimOut = currentStep(TRIM_WALKTHROUGH, afterIn)
    expect(shownId(trimOut)).toBe('trim-out')
    if (trimOut.kind !== 'step') throw new Error('expected a step')
    expect(trimOut.step.target(set)?.selector).toContain('Trim out point of clip.webm at position 1')
    const afterOut = { ...set, acknowledged: new Set([...afterIn.acknowledged, acknowledgedKey(trimOut.step, set)]) }
    expect(shownId(currentStep(TRIM_WALKTHROUGH, afterOut))).toBe('finish')
    // Selecting nothing takes it back to selecting the clip.
    expect(shownId(currentStep(TRIM_WALKTHROUGH, { ...afterOut, selection: null }))).toBe('select-clip')
  })

  it('the Trim window: Trim…, a clamp dragged, Apply; Cancel goes back to Trim…', () => {
    const at = (trim: Partial<TimelineEntry>, page: readonly string[]) =>
      shownId(currentStep(TRIM_WINDOW_WALKTHROUGH, trimWorld(trim, [TIMING_OPEN, ...page])))
    expect(at({}, [])).toBe('open-trim-window')
    const open = currentStep(TRIM_WINDOW_WALKTHROUGH, trimWorld())
    if (open.kind !== 'step') throw new Error('expected a step')
    expect(open.step.target(trimWorld())?.selector).toBe('section.inspector [aria-label="Trim clip.webm at position 1 in the Trim window"]')
    // The window open, nothing moved: drag a clamp.
    expect(at({}, [TRIM_DIALOG])).toBe('drag-clamp')
    // A clamp moved, so Apply is enabled: press it.
    expect(at({}, [TRIM_DIALOG, APPLY_READY])).toBe('apply-trim')
    // Applied: the window closed on a trimmed clip.
    expect(at({ inPoint: 2 }, [])).toBe('finish')
    expect(at({ outPoint: 8 }, [])).toBe('finish')
    // Cancelled: closed on an untrimmed clip, so back to Trim….
    expect(at({}, [])).toBe('open-trim-window')
    // A trimmed clip's window opened again: drag a clamp, then Apply.
    expect(at({ inPoint: 2 }, [TRIM_DIALOG])).toBe('drag-clamp')
    expect(at({ inPoint: 2 }, [TRIM_DIALOG, APPLY_READY])).toBe('apply-trim')
  })

  it('Split at playhead: the playhead into the clip, Frame ▾, Split at playhead; Undo goes back', () => {
    const at = (entries: TimelineEntry[], playhead: number, page: readonly string[] = []) =>
      shownId(
        currentStep(
          SPLIT_AT_PLAYHEAD_WALKTHROUGH,
          world({ timeline: { entries }, library: [{ kind: 'video', name: 'clip.webm' }], playhead, present: exactly(page) }),
        ),
      )
    const whole = [entry({ id: 'e1' })]
    expect(at(whole, 0)).toBe('move-playhead')
    expect(at(whole, 4)).toBe('open-frame-menu')
    expect(at(whole, 4, [FRAME_MENU])).toBe('choose-split')
    // Split: done, wherever the playhead goes next, such as playing it.
    expect(at(halves, 4)).toBe('finish')
    expect(at(halves, 0)).toBe('finish')
    // Undo of the split: back to the menu, the playhead still in the clip.
    expect(at(whole, 4)).toBe('open-frame-menu')
    const [, , , , , move, frame, choose] = SPLIT_AT_PLAYHEAD_WALKTHROUGH.steps
    expect([move.id, frame.id, choose.id]).toEqual(['move-playhead', 'open-frame-menu', 'choose-split'])
    expect(frame.target(world())?.selector).toBe('.preview-frame-menu > .menu-trigger')
    expect(choose.target(world())).toEqual({ selector: `${FRAME_MENU} [role="menuitem"]`, text: 'Split at playhead' })
  })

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

describe('transitions and fades walkthroughs (#1307, batch 2)', () => {
  const LIST = 'section[aria-label="Timeline List"]'
  /** `present` by exact selector, for checks whose selectors share a prefix. */
  const exactly = (page: readonly string[]) => (target: WalkthroughTarget) => page.includes(target.selector)
  const ADD_TRANSITION = `${LIST} [aria-label="Add transition between position 1 and 2"]`
  const EXPAND_SEQUENCE = `${LIST} [aria-label="Expand Sequence section"]`
  const EXPAND_FIRST_ROW = `${LIST} [aria-label="Expand clip.webm at position 1"]`
  const ADD_FADE_IN = `${LIST} [data-testid="timeline-sequence-fade-in"] > button.timeline-sequence-fade-add`
  const crossfade = (beforeId: string, afterId: string) => ({ beforeId, afterId, type: 'crossfade' as const, duration: 1 })
  const fade = { duration: 1 }

  /** A project with these entries and transitions, the sample clip in the library. */
  const project = (
    timeline: Partial<TimelineState>,
    page: readonly string[] = [],
    acknowledged: readonly string[] = [],
  ): WalkthroughWorld =>
    world({
      timeline: { entries: [], ...timeline },
      library: [{ kind: 'video', name: 'clip.webm' }],
      present: exactly(page),
      acknowledged: new Set(acknowledged),
    })
  const one = [entry({ id: 'e1' })]
  const two = [entry({ id: 'e1' }), entry({ id: 'e2' })]

  it('Two clips: done with a second entry on the sequence, a still too, or once `passed` holds; points at the clip\'s Add', () => {
    const [step] = twoClipsSteps(() => false)
    expect(step.id).toBe('add-second-clip')
    expect(step.panel).toBe('library')
    expect(step.done(project({ entries: one }))).toBe(false)
    expect(step.done(project({ entries: two }))).toBe(true)
    expect(step.done(project({ entries: [...one, entry({ id: 's', kind: 'image' })] }))).toBe(true)
    // `passed`: the walkthrough's task done, one entry is no longer a reason to come back.
    expect(twoClipsSteps(() => true)[0].done(project({ entries: one }))).toBe(true)
    // The same Add as the Clip opening's last step.
    const addToTimeline = clipOnTimelineSteps[clipOnTimelineSteps.length - 1]
    expect(step.target(project({ entries: one }))).toEqual(addToTimeline.target(project({ entries: [] })))
    expect(step.target(project({ entries: one }))?.selector).toBe('.library-panel [aria-label="Add clip.webm to timeline"]')
  })

  it('Transition: a second clip, + Transition in the Timeline List, its type and duration; Undo goes back', () => {
    const at = (timeline: Partial<TimelineState>, page: readonly string[] = [], acknowledged: readonly string[] = []) =>
      currentStep(TRANSITION_WALKTHROUGH, project(timeline, page, acknowledged))
    expect(shownId(at({ entries: one }))).toBe('add-second-clip')
    const add = at({ entries: two }, [ADD_TRANSITION])
    expect(shownId(add)).toBe('add-transition')
    if (add.kind !== 'step') throw new Error('expected a step')
    expect(add.step.panel).toBe('timeline')
    expect(add.step.target(project({ entries: two }, [ADD_TRANSITION]))?.selector).toBe(ADD_TRANSITION)
    // Folded away: the Sequence's ▸ first, then the first row's.
    expect(add.step.target(project({ entries: two }, [EXPAND_SEQUENCE]))?.selector).toBe(EXPAND_SEQUENCE)
    expect(add.step.target(project({ entries: two }, [EXPAND_FIRST_ROW]))?.selector).toBe(EXPAND_FIRST_ROW)

    const added = { entries: two, transitions: [crossfade('e1', 'e2')] }
    const type = at(added)
    expect(shownId(type)).toBe('transition-type')
    if (type.kind !== 'step') throw new Error('expected a step')
    expect(type.step.target(project(added))?.selector).toBe(`${LIST} [aria-label="Transition type between position 1 and 2"]`)
    const duration = at(added, [], ['transition-type@e1>e2'])
    expect(shownId(duration)).toBe('transition-duration')
    if (duration.kind !== 'step') throw new Error('expected a step')
    // Either field folded away: the Sequence's ▸, or its row's (#1344).
    const fields = [
      [type.step, 'Transition type between position 1 and 2'],
      [duration.step, 'Transition duration between position 1 and 2 in seconds'],
    ] as const
    for (const [step, name] of fields) {
      const field = `${LIST} [aria-label="${name}"]`
      expect(step.target(project(added, [field]))?.selector).toBe(field)
      expect(step.target(project(added, [EXPAND_SEQUENCE]))?.selector).toBe(EXPAND_SEQUENCE)
      expect(step.target(project(added, [EXPAND_FIRST_ROW]))?.selector).toBe(EXPAND_FIRST_ROW)
    }
    expect(shownId(at(added, [], ['transition-type@e1>e2', 'transition-duration@e1>e2']))).toBe('finish')
    // Undo of the transition: back to + Transition.
    expect(shownId(at({ entries: two }, [], ['transition-type@e1>e2', 'transition-duration@e1>e2']))).toBe('add-transition')
    // A transition on a later boundary does the task too; its settings are named by that boundary.
    const later = { entries: [...two, entry({ id: 'e3' })], transitions: [crossfade('e2', 'e3')] }
    const laterType = at(later)
    if (laterType.kind !== 'step') throw new Error('expected a step')
    expect(laterType.step.target(project(later))?.selector).toBe(`${LIST} [aria-label="Transition type between position 2 and 3"]`)
    // Its fields sit in the second entry's row, so the first row's fold does not hide them (#1344).
    const EXPAND_SECOND_ROW = `${LIST} [aria-label="Expand clip.webm at position 2"]`
    expect(laterType.step.target(project(later, [EXPAND_FIRST_ROW, EXPAND_SECOND_ROW]))?.selector).toBe(EXPAND_SECOND_ROW)
  })

  it('Fade in and out: + Fade in from black, its length, + Fade out to black, its length; removing one goes back', () => {
    const at = (timeline: Partial<TimelineState>, acknowledged: readonly string[] = [], page: readonly string[] = []) =>
      currentStep(SEQUENCE_FADE_WALKTHROUGH, project(timeline, page, acknowledged))
    // The clip in the library, not yet on the timeline: the opening's last step.
    expect(shownId(at({ entries: [] }))).toBe('add-to-timeline')
    const addIn = at({ entries: one }, [], [ADD_FADE_IN])
    expect(shownId(addIn)).toBe('add-fade-in')
    if (addIn.kind !== 'step') throw new Error('expected a step')
    expect(addIn.step.panel).toBe('timeline')
    expect(addIn.step.target(project({ entries: one }, [ADD_FADE_IN]))?.selector).toBe(ADD_FADE_IN)
    expect(addIn.step.target(project({ entries: one }, [EXPAND_SEQUENCE]))?.selector).toBe(EXPAND_SEQUENCE)

    const inLength = at({ entries: one, fadeFromBlack: fade })
    expect(shownId(inLength)).toBe('fade-in-length')
    if (inLength.kind !== 'step') throw new Error('expected a step')
    expect(inLength.step.target(world())?.selector).toBe(`${LIST} [aria-label="Fade in from black duration in seconds"]`)
    expect(inLength.step.target(project({ entries: one, fadeFromBlack: fade }, [EXPAND_SEQUENCE]))?.selector).toBe(EXPAND_SEQUENCE)
    expect(shownId(at({ entries: one, fadeFromBlack: fade }, ['fade-in-length@']))).toBe('add-fade-out')
    const both = { entries: one, fadeFromBlack: fade, fadeToBlack: fade }
    expect(shownId(at(both, ['fade-in-length@']))).toBe('fade-out-length')
    expect(shownId(at(both, ['fade-in-length@', 'fade-out-length@']))).toBe('finish')
    // The fade-in removed: back to its + Fade in from black, the rest still done.
    expect(shownId(at({ entries: one, fadeToBlack: fade }, ['fade-in-length@', 'fade-out-length@']))).toBe('add-fade-in')
  })
})

describe('text walkthroughs (#1307, batch 3)', () => {
  const LIST = 'section[aria-label="Timeline List"]'
  const ADD_TRIGGER = `${LIST} .timeline-add-menu > .menu-trigger`
  const ADD_MENU = '[role="menu"][aria-label="Add menu"]'
  const CONTENT = `${LIST} [aria-label="Content of text overlay at position 1"]`
  const EXPAND_TEXT = `${LIST} [aria-label="Expand Text section"]`
  const EXPAND_ROW = `${LIST} [aria-label="Expand text overlay at position 1"]`
  /** `present` by exact selector, for checks whose selectors share a prefix. */
  const exactly = (page: readonly string[]) => (target: WalkthroughTarget) => page.includes(target.selector)
  const text = (id: string) => ({ ...DEFAULT_TEXT, id })
  /** A project with these text overlays and nothing else: the text walkthroughs need no clip. */
  const project = (texts: readonly string[], page: readonly string[] = [], acknowledged: readonly string[] = []): WalkthroughWorld =>
    world({ timeline: { entries: [], texts: texts.map(text) }, present: exactly(page), acknowledged: new Set(acknowledged) })

  it('Add ▾: open while the menu is open or once the item is added, then the item, by its text', () => {
    const added = (each: WalkthroughWorld) => (each.timeline.texts ?? []).length > 0
    const [open, choose] = addMenuSteps('Text overlay', added)
    expect([open.id, choose.id]).toEqual(['open-add-menu', 'choose-add-item'])
    expect(open.panel).toBe('timeline')
    expect(open.target(project([]))).toEqual({ selector: ADD_TRIGGER })
    expect(open.done(project([]))).toBe(false)
    expect(open.done(project([], [ADD_MENU]))).toBe(true)
    expect(open.done(project(['t1']))).toBe(true)
    expect(choose.target(project([], [ADD_MENU]))).toEqual({ selector: `${ADD_MENU} [role="menuitem"]`, text: 'Text overlay' })
    expect(choose.done(project([], [ADD_MENU]))).toBe(false)
    expect(choose.done(project(['t1']))).toBe(true)
  })

  it('Adding a title: from an empty project straight to Add ▾, then the words; Undo goes back', () => {
    const at = (texts: readonly string[], page: readonly string[] = [], acknowledged: readonly string[] = []) =>
      currentStep(TEXT_OVERLAY_WALKTHROUGH, project(texts, page, acknowledged))
    // No clip opening: an empty library is not a step.
    expect(shownId(at([]))).toBe('open-add-menu')
    expect(shownId(at([], [ADD_MENU]))).toBe('choose-add-item')
    const content = at(['t1'], [CONTENT])
    expect(shownId(content)).toBe('text-content')
    if (content.kind !== 'step') throw new Error('expected a step')
    expect(content.step.panel).toBe('timeline')
    expect(content.step.target(project(['t1'], [CONTENT]))?.selector).toBe(CONTENT)
    // Folded away: the Text section's ▸ first, then the row's.
    expect(content.step.target(project(['t1'], [EXPAND_TEXT]))?.selector).toBe(EXPAND_TEXT)
    expect(content.step.target(project(['t1'], [EXPAND_ROW]))?.selector).toBe(EXPAND_ROW)
    expect(shownId(at(['t1'], [], ['text-content@t1']))).toBe('finish')
    // Undo of the overlay: back to Add ▾. One added again is walked through afresh.
    expect(shownId(at([], [], ['text-content@t1']))).toBe('open-add-menu')
    expect(shownId(at(['t2'], [], ['text-content@t1']))).toBe('text-content')
  })

  it('The properties: the words, timing, centre, font, size and colour in turn, each with Next', () => {
    const ids = ['text-content', 'text-timing', 'text-centre', 'text-font', 'text-size', 'text-colour']
    const labels = [
      `${LIST} [aria-label="Content of text overlay at position 1"]`,
      `${LIST} [aria-label="Start time of text overlay at position 1 in seconds"]`,
      `${LIST} [aria-label="Centre X of text overlay at position 1 (0 to 1)"]`,
      `${LIST} select[aria-label="Font of text overlay at position 1"]`,
      `${LIST} [aria-label="Size of text overlay at position 1 (fraction of frame height)"]`,
      `${LIST} [aria-label="Color of text overlay at position 1"]`,
    ]
    expect(TEXT_PROPERTIES_WALKTHROUGH.steps.map((step) => step.id)).toEqual(['open-add-menu', 'choose-add-item', ...ids])
    for (const [index, id] of ids.entries()) {
      const acknowledged = ids.slice(0, index).map((each) => `${each}@t1`)
      const shown = currentStep(TEXT_PROPERTIES_WALKTHROUGH, project(['t1'], labels, acknowledged))
      expect(shownId(shown)).toBe(id)
      if (shown.kind !== 'step') throw new Error('expected a step')
      expect(shown.step.next).toBe(true)
      expect(shown.step.target(project(['t1'], labels))?.selector).toBe(labels[index])
    }
    const all = ids.map((each) => `${each}@t1`)
    expect(shownId(currentStep(TEXT_PROPERTIES_WALKTHROUGH, project(['t1'], [], all)))).toBe('finish')
  })

  it('Fade-in and fade-out: a text overlay, then Fade in, then out; removing the overlay goes back', () => {
    const at = (texts: readonly string[], acknowledged: readonly string[] = []) =>
      currentStep(TEXT_FADE_WALKTHROUGH, project(texts, [], acknowledged))
    expect(shownId(at([]))).toBe('open-add-menu')
    const fadeIn = at(['t1'])
    expect(shownId(fadeIn)).toBe('text-fade-in')
    if (fadeIn.kind !== 'step') throw new Error('expected a step')
    expect(fadeIn.step.target(project(['t1'], [`${LIST} [aria-label="Fade-in of text overlay at position 1 in seconds"]`]))?.selector).toBe(
      `${LIST} [aria-label="Fade-in of text overlay at position 1 in seconds"]`,
    )
    const fadeOut = at(['t1'], ['text-fade-in@t1'])
    expect(shownId(fadeOut)).toBe('text-fade-out')
    if (fadeOut.kind !== 'step') throw new Error('expected a step')
    expect(fadeOut.step.target(project(['t1']))?.selector).toBe(`${LIST} [aria-label="Fade-out of text overlay at position 1 in seconds"]`)
    expect(shownId(at(['t1'], ['text-fade-in@t1', 'text-fade-out@t1']))).toBe('finish')
    expect(shownId(at([], ['text-fade-in@t1', 'text-fade-out@t1']))).toBe('open-add-menu')
  })
})

describe('duck walkthroughs and the Sound sequence (#1307, batch 4)', () => {
  const LIST = 'section[aria-label="Timeline List"]'
  const FILE_MENU = '[role="menu"][aria-label="File menu"]'
  const PLUGINS = '.plugin-manager'
  const FREE_MEDIA = '.free-media-dialog'
  const MUSIC = `${FREE_MEDIA} [role="group"][aria-label="Sound library"] section[aria-label="Music"]`
  const POSITION = 'audio track Horizon.webm at position 1'
  const DUCK = `${LIST} [aria-label="Duck other audio while ${POSITION} plays"]`
  const LEVEL = `${LIST} [aria-label="Duck level of ${POSITION} (0 to 1)"]`
  const EXPAND_AUDIO = `${LIST} [aria-label="Expand Audio section"]`
  const EXPAND_ROW = `${LIST} [aria-label="Expand ${POSITION}"]`
  const soundsOn = (id: string) => id === SOUND_LIBRARY_PLUGIN
  const track = (id: string, duck?: boolean): AudioTrack => ({
    id,
    clipId: 'sound-a',
    name: 'Horizon.webm',
    duration: 30,
    url: 'blob:sound-a',
    offset: 0,
    inPoint: 0,
    outPoint: 30,
    ...(duck === undefined ? {} : { duck }),
  })
  const VIDEO = { kind: 'video' as const, name: 'clip.webm' }
  const SOUND = { kind: 'audio' as const, name: 'Horizon.webm' }
  /**
   * A clip on the sequence, so the Clip opening is done, with these
   * tracks and library sounds; `present` by exact selector.
   */
  const project = (
    over: { tracks?: readonly AudioTrack[]; sounds?: number; page?: readonly string[]; acknowledged?: readonly string[] } & Partial<
      Pick<WalkthroughWorld, 'pluginOn'>
    > = {},
  ): WalkthroughWorld => {
    const { tracks = [], sounds = 0, page = [], acknowledged = [], ...rest } = over
    return world({
      timeline: { entries: [entry({ id: 'e1' })], audioTracks: [...tracks] },
      library: [VIDEO, ...Array.from({ length: sounds }, () => SOUND)],
      present: (target) => page.includes(target.selector),
      acknowledged: new Set(acknowledged),
      ...rest,
    })
  }
  const shown = (over: Parameters<typeof project>[0] = {}) => {
    const step = currentStep(DUCK_WALKTHROUGH, project(over))
    if (step.kind === 'finish') return { id: 'finish', target: null, text: '' }
    return { id: step.step.id, target: step.step.target(project(over)), text: step.step.text }
  }

  it('Sound, with the Sound library off: turn it on, or Import clips; the way to its Enable', () => {
    const off = shown()
    expect(off.id).toBe('enable-sound-library')
    expect(off.text).toContain('turn on **Sound library** from **File ▾** › **Plugins…**')
    expect(off.text).toContain('**Import clips**')
    expect(off.target).toEqual({ selector: '.project-file-menu > .menu-trigger' })
    expect(shown({ page: [FILE_MENU] }).target).toEqual({ selector: `${FILE_MENU} [role="menuitem"]`, text: 'Plugins…' })
    expect(shown({ page: [`${PLUGINS} [aria-label="Enable Sound library"]`] }).target).toEqual({
      selector: `${PLUGINS} [aria-label="Enable Sound library"]`,
    })
    // Sample media being on, from the Clip opening, does not do it.
    expect(shown({ pluginOn: (id) => id === SAMPLE_MEDIA_PLUGIN }).id).toBe('enable-sound-library')
  })

  it('Sound, once the plugin is on: close Plugins, Free media…, its Music, close Free media, then Add', () => {
    expect(shown({ pluginOn: soundsOn, page: [PLUGINS] }).id).toBe('close-plugins-sound')
    const freeMedia = shown({ pluginOn: soundsOn })
    expect(freeMedia.id).toBe('add-sound')
    expect(freeMedia.target).toEqual({ selector: '.library-panel .library-header > button', text: 'Free media…' })
    expect(shown({ pluginOn: soundsOn, page: [FREE_MEDIA, MUSIC] }).target).toEqual({ selector: MUSIC })
    // A sound added: close Free media, then its Add.
    expect(shown({ pluginOn: soundsOn, sounds: 1, page: [FREE_MEDIA] }).id).toBe('close-free-media-sound')
    const add = shown({ pluginOn: soundsOn, sounds: 1 })
    expect(add.id).toBe('add-sound-to-timeline')
    expect(add.target).toEqual({ selector: '.library-panel [aria-label="Add Horizon.webm to timeline"]' })
    // Turned off again before a sound was added: back to turning it on.
    expect(shown().id).toBe('enable-sound-library')
  })

  it('Sound: a sound of your own skips all but Add; a video in the library is not a sound', () => {
    for (const pluginOn of [() => false, soundsOn]) {
      for (const page of [[], [PLUGINS]]) {
        expect(shown({ sounds: 1, pluginOn, page }).id).toBe('add-sound-to-timeline')
      }
    }
    const [enable, , addSound, , addToTimeline] = soundOnTimelineSteps
    expect(enable.done(world({ library: [VIDEO] }))).toBe(false)
    expect(addSound.done(world({ library: [VIDEO] }))).toBe(false)
    expect(addSound.done(world({ library: [SOUND] }))).toBe(true)
    expect(addToTimeline.done(world({ library: [SOUND] }))).toBe(false)
    expect(addToTimeline.done(world({ timeline: { entries: [], audioTracks: [track('t1')] } }))).toBe(true)
  })

  it('Duck others: the opening, then Duck others on the first track, unfolded first; unticking or Undo goes back', () => {
    // From an empty project, the Clip opening comes first.
    expect(shownId(currentStep(DUCK_WALKTHROUGH, world()))).toBe('enable-sample-media')
    expect(DUCK_WALKTHROUGH.steps.map((step) => step.id).slice(5)).toEqual([
      'enable-sound-library',
      'close-plugins-sound',
      'add-sound',
      'close-free-media-sound',
      'add-sound-to-timeline',
      'duck-on',
    ])
    const duck = shown({ tracks: [track('t1')], sounds: 1, page: [DUCK] })
    expect(duck.id).toBe('duck-on')
    expect(duck.target).toEqual({ selector: DUCK })
    const step = DUCK_WALKTHROUGH.steps.find((each) => each.id === 'duck-on') as WalkthroughStep
    expect(step.panel).toBe('timeline')
    expect(step.target(project({ tracks: [track('t1')], page: [EXPAND_AUDIO] }))).toEqual({ selector: EXPAND_AUDIO })
    expect(step.target(project({ tracks: [track('t1')], page: [EXPAND_ROW] }))).toEqual({ selector: EXPAND_ROW })
    expect(shown({ tracks: [track('t1', true)], sounds: 1 }).id).toBe('finish')
    // Unticked: back to Duck others. The track undone: back to its Add.
    expect(shown({ tracks: [track('t1', false)], sounds: 1 }).id).toBe('duck-on')
    expect(shown({ sounds: 1 }).id).toBe('add-sound-to-timeline')
    // A second track ducking does not do the first's step.
    expect(shown({ tracks: [track('t1'), track('t2', true)], sounds: 1 }).id).toBe('duck-on')
  })

  it('The duck level: Duck others, then the level with Next, remembered per track', () => {
    const at = (tracks: readonly AudioTrack[], acknowledged: readonly string[] = []) =>
      currentStep(DUCK_LEVEL_WALKTHROUGH, project({ tracks, sounds: 1, acknowledged }))
    expect(shownId(at([track('t1')]))).toBe('duck-on')
    const level = at([track('t1', true)])
    expect(shownId(level)).toBe('duck-level')
    if (level.kind !== 'step') throw new Error('expected a step')
    expect(level.step.next).toBe(true)
    expect(level.step.target(project({ tracks: [track('t1', true)], page: [LEVEL] }))).toEqual({ selector: LEVEL })
    expect(shownId(at([track('t1', true)], ['duck-level@t1']))).toBe('finish')
    // Off again: the field goes, so Duck others comes back first.
    expect(shownId(at([track('t1', false)], ['duck-level@t1']))).toBe('duck-on')
    // Another track in its place is walked through afresh.
    expect(shownId(at([track('t2', true)], ['duck-level@t1']))).toBe('duck-level')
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
