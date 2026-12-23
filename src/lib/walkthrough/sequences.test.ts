import { describe, expect, it } from 'vitest'
import {
  clipProject,
  EFFECTS_OPEN,
  entry,
  exactly,
  halves,
  LIST,
  overlay,
  selectedClip,
  shownId,
  SOUND,
  soundProject,
  textProject,
  track,
  VIDEO,
  world,
  ZOOM_MENU,
} from '../../test/walkthroughWorld'
import { DUCK_WALKTHROUGH } from './audio'
import { VIGNETTE_WALKTHROUGH, ZOOM_WALKTHROUGH } from './editingVideo'
import { currentStep, stepCount } from './engine'
import type { WalkthroughStep, WalkthroughWorld } from './engine'
import { EXPORT_DIALOG_WALKTHROUGH } from './export'
import { DUPLICATE_WALKTHROUGH } from './timelineList'
import {
  addMenuSteps,
  clipEffectOpeningSteps,
  clipOnTimelineSteps,
  clipPictureOpeningSteps,
  clipTimingOpeningSteps,
  effectMenuSteps,
  hasCutClip,
  hasSplitClip,
  inspectorGroupStep,
  inspectorOnClipSteps,
  overlayPictureOpeningSteps,
  playheadInClip,
  playheadSteps,
  SAMPLE_MEDIA_PLUGIN,
  SOUND_LIBRARY_PLUGIN,
  soundOnTimelineSteps,
  twoClipsSteps,
  VISUAL_EFFECTS_PLUGIN,
} from './sequences'

/**
 * The shared sequences' "done when" checks and targets, each tested once
 * (ADR 0011). A sequence that only a whole walkthrough can show in order is
 * read through one that uses it.
 */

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

describe('the Timing group, the Playhead sequence and a clip cut in two (#1307, batch 1)', () => {
  const TIMING_OPEN =
    'section.inspector [role="group"][aria-label="Timing"] > .timeline-picture-summary > .timeline-disclosure[aria-expanded="true"]'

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
    // The Picture opening is the same, with the Picture group.
    expect(clipPictureOpeningSteps.map((step) => step.id)).toEqual([
      ...clipOnTimelineSteps.map((step) => step.id),
      'select-clip',
      'picture-group',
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
    const [back, fromPreview] = playheadSteps('preview', () => false)
    const [fromTimeline] = playheadSteps('tracks', () => false)
    expect(fromPreview.panel).toBe('preview')
    expect(fromPreview.target(world())?.selector).toContain('Seek within sequence')
    expect(fromTimeline.panel).toBe('tracks')
    expect(fromTimeline.target(world())?.selector).toContain('.tt-ruler')
    const timeline = { entries: [entry({ id: 'e1' })] }
    expect(fromPreview.done(world({ timeline, playhead: 0 }))).toBe(false)
    expect(fromPreview.done(world({ timeline, playhead: 3 }))).toBe(true)
    // A library clip previewed there hides the seek bar.
    expect(back.id).toBe('back-to-sequence')
    expect(back.done(world({ timeline }))).toBe(true)
    expect(back.done(world({ timeline, page: ['.source-preview'] }))).toBe(false)
    // Passed: the playhead can go anywhere afterwards, and so can the Preview.
    for (const passed of playheadSteps('preview', () => true)) {
      expect(passed.done(world({ timeline, playhead: 0, page: ['.source-preview'] }))).toBe(true)
    }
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

  it('a part cut out of a clip leaves two parts of it side by side with a gap in the source; by entry, only its own', () => {
    const parts = [entry({ id: 'a', outPoint: 3 }), entry({ id: 'b', inPoint: 5 })]
    const other = entry({ id: 'c', clipId: 'clip-c' })
    const cut = world({ timeline: { entries: [...parts, other] } })
    expect(hasCutClip(cut)).toBe(true)
    expect(['a', 'b', 'c'].map((id) => hasCutClip(cut, id))).toEqual([true, true, false])
    // Neither a split, two whole copies, nor parts in the other order.
    for (const entries of [halves, [entry({ id: 'a' }), entry({ id: 'b' })], parts.toReversed(), [parts[0], other, parts[1]]]) {
      expect(hasCutClip(world({ timeline: { entries } }))).toBe(false)
    }
    expect(hasSplitClip(cut)).toBe(false)
    const split = world({ timeline: { entries: [...halves, other] } })
    expect([...halves.map(({ id }) => id), 'c'].map((id) => hasSplitClip(split, id))).toEqual([true, true, false])
  })
})

describe('Two clips (#1307, batch 2)', () => {
  const project = clipProject
  const one = [entry({ id: 'e1' })]
  const two = [entry({ id: 'e1' }), entry({ id: 'e2' })]

  it('Two clips: done with a second entry on the sequence, a still too, or once `passed` holds; points at the clip\'s Add', () => {
    const [, step] = twoClipsSteps(() => false)
    expect(step.id).toBe('add-second-clip')
    expect(step.panel).toBe('library')
    expect(step.done(project({ entries: one }))).toBe(false)
    expect(step.done(project({ entries: two }))).toBe(true)
    expect(step.done(project({ entries: [...one, entry({ id: 's', kind: 'image' })] }))).toBe(true)
    // `passed`: the walkthrough's task done, one entry is no longer a reason to come back.
    for (const passed of twoClipsSteps(() => true)) expect(passed.done(world({ timeline: { entries: one } }))).toBe(true)
    // The same Add as the Clip opening's last step.
    const addToTimeline = clipOnTimelineSteps[clipOnTimelineSteps.length - 1]
    expect(step.target(project({ entries: one }))).toEqual(addToTimeline.target(project({ entries: [] })))
    expect(step.target(project({ entries: one }))?.selector).toBe('.library-panel [aria-label="Add clip.webm to timeline"]')
  })

  it('Two clips with no video in the library (#1403): a photo\'s Add, or Import clips when there is no clip at all', () => {
    const [bring, add] = twoClipsSteps(() => false)
    const slate = { entries: [entry({ id: 's', kind: 'slate' })] }
    const photo = { kind: 'image' as const, name: 'logo.png' }
    // A sound cannot go on the sequence.
    for (const library of [[], [SOUND]]) {
      expect(bring.done(world({ timeline: slate, library }))).toBe(false)
      expect(bring.target(world({ timeline: slate, library }))).toEqual({ selector: '.library-panel .library-header > button', text: 'Import clips' })
    }
    // A second slate will do as well.
    expect(bring.done(world({ timeline: { entries: [...slate.entries, entry({ id: 's2', kind: 'slate' })] } }))).toBe(true)
    expect(bring.done(world({ timeline: slate, library: [photo] }))).toBe(true)
    expect(add.target(world({ timeline: slate, library: [photo] }))?.selector).toBe('.library-panel [aria-label="Add logo.png to timeline"]')
    // With a video there too, it is the video's Add, as before.
    expect(bring.done(project({ entries: one }))).toBe(true)
    expect(add.target(world({ timeline: slate, library: [photo, VIDEO] }))?.selector).toBe('.library-panel [aria-label="Add clip.webm to timeline"]')
  })
})

describe('Add ▾ (#1307, batch 3)', () => {
  const project = textProject
  const ADD_TRIGGER = `${LIST} .timeline-add-menu > .menu-trigger`
  const ADD_MENU = '[role="menu"][aria-label="Add menu"]'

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
})

describe('Row ⋯ (#1307, batch 8)', () => {
  const ROW = 'clip.webm at position 1'
  const MENU = `[role="menu"][aria-label="More actions for ${ROW}"]`
  const at = (entries: Parameters<typeof clipProject>[0]['entries'], page: readonly string[] = []) => {
    const project = clipProject({ entries }, page)
    const step = currentStep(DUPLICATE_WALKTHROUGH, project)
    return step.kind === 'finish' ? 'finish' : [step.step.id, step.step.target(project)]
  }
  const one = [entry({ id: 'e1' })]

  it('Row ⋯: the row\'s ⋯, then the item in its menu; closing the menu, or Undo, goes back', () => {
    expect(at(one)).toEqual(['open-row-menu', { selector: `${LIST} [aria-label="More actions for ${ROW}"]` }])
    expect(at(one, [MENU, `${MENU} [role="menuitem"]`])).toEqual(['choose-row-item', { selector: `${MENU} [role="menuitem"]`, text: 'Duplicate' }])
    // Another row's menu is not this one's.
    expect(at(one, ['[role="menu"][aria-label="More actions for clip.webm at position 2"]'])[0]).toBe('open-row-menu')
    expect(at([...one, entry({ id: 'e2' })])).toBe('finish')
  })

  it('Row ⋯: a folded Sequence section is unfolded first', () => {
    const fold = `${LIST} [aria-label="Expand Sequence section"]`
    expect(at(one, [fold])).toEqual(['open-row-menu', { selector: fold }])
  })
})

describe('Overlay (#1307, batch 11)', () => {
  const LIBRARY_ITEM = '[role="menu"][aria-label^="More actions for "]:not([aria-label*=" at position "]) [role="menuitem"]'
  const FREE_MEDIA = '.free-media-dialog'
  const steps = overlayPictureOpeningSteps
  const at = (over: Partial<WalkthroughWorld> & { page?: string[] } = {}) => {
    const project = world({ library: [{ kind: 'video', name: 'clip.webm' }], ...over })
    const step = steps.find((each) => !each.done(project))
    return step === undefined ? 'done' : [step.id, step.target(project)?.selector]
  }
  const entries = [entry({ id: 'e1' })]
  const videoOverlays = [overlay({ id: 'o1' })]
  const MORE = '.library-panel [aria-label="More actions for clip.webm"]'

  it('Overlay: a clip on the sequence, its ⋯ in the library, Add as overlay, then the overlay selected', () => {
    expect(at({ library: [] })[0]).toBe('enable-sample-media')
    expect(at()[0]).toBe('add-to-timeline')
    expect(at({ timeline: { entries } })).toEqual(['open-library-menu', MORE])
    expect(at({ timeline: { entries }, page: [LIBRARY_ITEM] })).toEqual(['add-as-overlay', LIBRARY_ITEM])
    expect(at({ timeline: { entries, videoOverlays } })).toEqual(['select-overlay', '.tt-block[data-id="o1"]'])
    // The clip selected is not the overlay.
    expect(at({ timeline: { entries, videoOverlays }, selection: { kind: 'entry', id: 'e1' } })[0]).toBe('select-overlay')
    expect(at({ timeline: { entries, videoOverlays }, selection: { kind: 'video-overlay', id: 'o1' } })[0]).toBe('picture-group')
  })

  it('Overlay: a photo will do for the sequence and the overlay; a sound will not', () => {
    const photo = [entry({ id: 'p1', kind: 'image', name: 'photo.png' })]
    expect(at({ timeline: { entries: photo }, library: [SOUND, { kind: 'image', name: 'photo.png' }] })).toEqual([
      'open-library-menu',
      '.library-panel [aria-label="More actions for photo.png"]',
    ])
    // A slate, and nothing to lay over it: a clip first, and Free media closed after it.
    const slate = [entry({ id: 's1', kind: 'slate' })]
    expect(at({ timeline: { entries: slate }, library: [SOUND] })[0]).toBe('enable-sample-media')
    expect(at({ timeline: { entries: slate }, page: [FREE_MEDIA] })[0]).toBe('close-free-media')
    expect(at({ timeline: { entries: slate } })[0]).toBe('open-library-menu')
  })

  it('Overlay: one already there, over an empty sequence, still needs a clip under it', () => {
    expect(at({ timeline: { entries: [], videoOverlays } })[0]).toBe('add-to-timeline')
  })
})

describe('Plugin (#1307, batch 12)', () => {
  const FILE_MENU = '[role="menu"][aria-label="File menu"]'
  const PLUGINS = '.plugin-manager'
  const on = (...ids: string[]) => ({ pluginOn: (id: string) => ids.includes(id) })
  const current = (over: Parameters<typeof world>[0] = {}) => {
    const shown = currentStep(VIGNETTE_WALKTHROUGH, world(over))
    if (shown.kind !== 'step') throw new Error(`expected a step, got ${shown.kind}`)
    return [shown.step.id, shown.step.target(world(over))]
  }

  it('Plugin: the way to its Enable, whatever the project holds; turned off, it is asked for again', () => {
    expect(current()).toEqual(['enable-visual-effects', { selector: '.project-file-menu > .menu-trigger' }])
    expect(current({ page: [FILE_MENU] })).toEqual(['enable-visual-effects', { selector: `${FILE_MENU} [role="menuitem"]`, text: 'Plugins…' }])
    expect(current({ page: [PLUGINS] })).toEqual(['enable-visual-effects', { selector: `${PLUGINS} [aria-label="Enable Visual effects"]` }])
    // Another plugin being on does not do it, nor does a clip.
    expect(current({ ...on(SAMPLE_MEDIA_PLUGIN), library: [VIDEO] })[0]).toBe('enable-visual-effects')
  })

  it('Plugin: Plugins is closed once nothing more is needed from it', () => {
    const close = ['close-plugins-visual-effects', { selector: `${PLUGINS} .dialog-actions > button`, text: 'Close' }]
    // With a clip in the library, at once.
    expect(current({ ...on(VISUAL_EFFECTS_PLUGIN), library: [VIDEO], page: [PLUGINS] })).toEqual(close)
    // Without one, after Sample media, in the same visit.
    expect(current({ ...on(VISUAL_EFFECTS_PLUGIN), page: [PLUGINS] })).toEqual([
      'enable-sample-media',
      { selector: `${PLUGINS} [aria-label="Enable Sample media"]` },
    ])
    expect(current({ ...on(VISUAL_EFFECTS_PLUGIN, SAMPLE_MEDIA_PLUGIN), page: [PLUGINS] })).toEqual(close)
    // Closed: on to the clip.
    expect(current(on(VISUAL_EFFECTS_PLUGIN, SAMPLE_MEDIA_PLUGIN))[0]).toBe('add-clip')
  })
})

describe('Export dialog (#1307, batch 5)', () => {
  const DIALOG = '.export-dialog-actions'
  const one = [entry({ id: 'e1' })]
  const at = (entries: Parameters<typeof clipProject>[0]['entries'], page: readonly string[] = [], acknowledged: readonly string[] = []) =>
    currentStep(EXPORT_DIALOG_WALKTHROUGH, clipProject({ entries }, page, acknowledged))

  it('Export dialog: a clip, Export Project…, then inside; closing it goes back until the last step is passed', () => {
    expect(shownId(at([]))).toBe('add-to-timeline')
    const open = at(one)
    expect(shownId(open)).toBe('open-export')
    if (open.kind !== 'step') throw new Error('expected a step')
    expect(open.step.target(clipProject({ entries: one }))).toEqual({ selector: '.project-controls > button', text: 'Export Project…' })
    const inside = at(one, [DIALOG])
    expect(shownId(inside)).toBe('export-start')
    if (inside.kind !== 'step') throw new Error('expected a step')
    expect(inside.step.target(clipProject({ entries: one }))).toEqual({ selector: `${DIALOG} > button`, text: 'Export' })
    expect(shownId(at(one, [DIALOG], ['export-start@']))).toBe('finish')
    // An export closes the dialog: that is not a step undone.
    expect(shownId(at(one, [], ['export-start@']))).toBe('finish')
  })

  it('Export dialog: a photo alone can be exported, so no clip is asked for', () => {
    const photo = [entry({ id: 's', kind: 'image' })]
    expect(shownId(currentStep(EXPORT_DIALOG_WALKTHROUGH, world({ timeline: { entries: photo } })))).toBe('open-export')
    // The Clip opening itself still wants a video.
    expect(clipOnTimelineSteps[0].done(world({ timeline: { entries: photo } }))).toBe(false)
  })
})

describe('Sound (#1307, batch 4)', () => {
  const project = soundProject
  const FILE_MENU = '[role="menu"][aria-label="File menu"]'
  const PLUGINS = '.plugin-manager'
  const FREE_MEDIA = '.free-media-dialog'
  const MUSIC = `${FREE_MEDIA} [role="group"][aria-label="Sound library"] section[aria-label="Music"]`
  const soundsOn = (id: string) => id === SOUND_LIBRARY_PLUGIN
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
})
