import { describe, expect, it } from 'vitest'
import { freezeClipName } from '../freezeFrame'
import { DEFAULT_REDACTION_STYLE } from '../redaction'
import type { RedactionRegion } from '../redaction'
import { DEFAULT_SPOTLIGHT_DIM } from '../spotlight'
import type { SpotlightRegion } from '../spotlight'
import type { RemapEffect, TimelineEntry, TimelineState, VideoOverlay } from '../timeline'
import { clipProject, EFFECTS_OPEN, entry, exactly, halves, LIST, overlay, selectedClip, shownId, world } from '../../test/walkthroughWorld'
import {
  BACKGROUND_WALKTHROUGH,
  CHROMATIC_ABERRATION_WALKTHROUGH,
  COLOUR_WALKTHROUGH,
  CROP_WALKTHROUGH,
  CUT_RANGE_WALKTHROUGH,
  CUT_WINDOW_WALKTHROUGH,
  FILM_GRAIN_WALKTHROUGH,
  FREEZE_FRAME_WALKTHROUGH,
  GLITCH_WALKTHROUGH,
  OLD_FILM_WALKTHROUGH,
  ORIENTATION_WALKTHROUGH,
  OVERLAY_BORDER_WALKTHROUGH,
  OVERLAY_MOVE_WALKTHROUGH,
  OVERLAY_SHADOW_WALKTHROUGH,
  OVERLAY_VISUAL_EFFECT_WALKTHROUGH,
  PIXELATE_WALKTHROUGH,
  REDACT_WALKTHROUGH,
  SEQUENCE_FADE_WALKTHROUGH,
  SHAPE_MASK_WALKTHROUGH,
  SPEED_WALKTHROUGH,
  SPLIT_AT_PLAYHEAD_WALKTHROUGH,
  SPLIT_WINDOW_WALKTHROUGH,
  SPOTLIGHT_WALKTHROUGH,
  TRANSITION_WALKTHROUGH,
  TRIM_WALKTHROUGH,
  TRIM_WINDOW_WALKTHROUGH,
  VHS_WALKTHROUGH,
  VIGNETTE_WALKTHROUGH,
} from './editingVideo'
import { acknowledgedKey, currentStep } from './engine'
import type { Walkthrough } from './engine'
import { VISUAL_EFFECTS_PLUGIN } from './sequences'

/**
 * The Editing video page's walkthroughs, each step by step to its last
 * bubble and back. Zoom's steps are read in `engine.test.ts`.
 */

describe('trim and split walkthroughs (#1307, batch 1)', () => {
  const TIMING_OPEN =
    'section.inspector [role="group"][aria-label="Timing"] > .timeline-picture-summary > .timeline-disclosure[aria-expanded="true"]'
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
    const [, , , , , back, move, frame, choose] = SPLIT_AT_PLAYHEAD_WALKTHROUGH.steps
    expect([back.id, move.id, frame.id, choose.id]).toEqual(['back-to-sequence', 'move-playhead', 'open-frame-menu', 'choose-split'])
    expect(frame.target(world())?.selector).toBe('.preview-frame-menu > .menu-trigger')
    expect(choose.target(world())).toEqual({ selector: `${FRAME_MENU} [role="menuitem"]`, text: 'Split at playhead' })
  })
})

describe('cut and freeze walkthroughs (#1307, batch 18)', () => {
  const TIMING_OPEN =
    'section.inspector [role="group"][aria-label="Timing"] > .timeline-picture-summary > .timeline-disclosure[aria-expanded="true"]'
  const QUESTION = '[role="dialog"] .dialog-danger'
  const FRAME_MENU = '[role="menu"][aria-label="Frame menu"]'
  const cutParts = [entry({ id: 'e1', outPoint: 3 }), entry({ id: 'e2', inPoint: 5 })]
  const other = entry({ id: 'x', clipId: 'clip-x' })
  const idAt = (
    walkthrough: Walkthrough,
    { entries = [entry({ id: 'e1' })], page = [], selected = 'e1', playhead = 0 }: {
      entries?: TimelineEntry[]
      page?: readonly string[]
      selected?: string
      playhead?: number
    } = {},
  ) =>
    shownId(
      currentStep(walkthrough, {
        ...clipProject({ entries }, [TIMING_OPEN, ...page]),
        selection: { kind: 'entry', id: selected },
        playhead,
      }),
    )

  it.each([
    ['cut', CUT_WINDOW_WALKTHROUGH, cutParts, halves],
    ['split', SPLIT_WINDOW_WALKTHROUGH, halves, cutParts],
  ] as const)('the %s window: open, then Apply, done with the selected clip in parts and not another', (name, walkthrough, parts, not) => {
    const dialog = `[data-testid="${name}-dialog"]`
    expect(idAt(walkthrough)).toBe(`open-${name}-window`)
    expect(idAt(walkthrough, { page: [dialog] })).toBe(`apply-${name}`)
    const selected = parts[0].id
    expect(idAt(walkthrough, { entries: [...parts], selected })).toBe('finish')
    // Opened again on a clip already in parts, its Apply is still to press.
    expect(idAt(walkthrough, { entries: [...parts], selected, page: [dialog] })).toBe(`apply-${name}`)
    expect(idAt(walkthrough, { entries: [...parts, other], selected: 'x' })).toBe(`open-${name}-window`)
    expect(idAt(walkthrough, { entries: [...not], selected: not[0].id })).toBe(`open-${name}-window`)
  })

  it('Cut…: the question it asks is a step only while it is open', () => {
    expect(idAt(CUT_WINDOW_WALKTHROUGH, { page: [QUESTION] })).toBe('confirm-cut')
    expect(idAt(CUT_WINDOW_WALKTHROUGH)).toBe('open-cut-window')
  })

  it('Cut out marked range: the marks, Frame ▾, its item, the question; the marks go with the cut and bring nothing back', () => {
    const MARK_IN = '.preview-seek .preview-mark-in'
    const RANGE = '.preview-seek .preview-marked-range'
    expect(idAt(CUT_RANGE_WALKTHROUGH, { page: ['.source-preview'] })).toBe('back-to-sequence')
    expect(idAt(CUT_RANGE_WALKTHROUGH)).toBe('mark-in')
    expect(idAt(CUT_RANGE_WALKTHROUGH, { page: [MARK_IN] })).toBe('mark-out')
    expect(idAt(CUT_RANGE_WALKTHROUGH, { page: [MARK_IN, RANGE] })).toBe('open-frame-menu')
    expect(idAt(CUT_RANGE_WALKTHROUGH, { page: [MARK_IN, RANGE, FRAME_MENU] })).toBe('choose-cut-range')
    expect(idAt(CUT_RANGE_WALKTHROUGH, { page: [MARK_IN, RANGE, QUESTION] })).toBe('confirm-cut')
    expect(idAt(CUT_RANGE_WALKTHROUGH, { entries: cutParts })).toBe('finish')
  })

  it('Freeze frame: the playhead, Frame ▾, its item, until a frozen frame is on the sequence, whichever way it was placed', () => {
    expect(idAt(FREEZE_FRAME_WALKTHROUGH)).toBe('move-playhead')
    expect(idAt(FREEZE_FRAME_WALKTHROUGH, { playhead: 4 })).toBe('open-frame-menu')
    expect(idAt(FREEZE_FRAME_WALKTHROUGH, { playhead: 4, page: [FRAME_MENU] })).toBe('choose-freeze')
    for (const time of [4, 3725]) {
      const still = entry({ id: 's', kind: 'image', name: freezeClipName(time) })
      expect(idAt(FREEZE_FRAME_WALKTHROUGH, { entries: [entry({ id: 'e1' }), still] })).toBe('finish')
    }
    // Any other photo is not one.
    const photo = entry({ id: 's', kind: 'image', name: 'Freeze.png' })
    expect(idAt(FREEZE_FRAME_WALKTHROUGH, { entries: [entry({ id: 'e1' }), photo] })).toBe('move-playhead')
  })
})

describe('the speed walkthrough (#1307, batch 7)', () => {
  const speed: RemapEffect = { id: 's1', entryId: 'e1', kind: 'speed', start: 0, end: 2, factor: 0.5 }
  const at = (remaps: RemapEffect[], acknowledged: string[] = []) =>
    currentStep(SPEED_WALKTHROUGH, world({ ...selectedClip({ remaps }), page: [EFFECTS_OPEN], acknowledged: new Set(acknowledged) }))

  it('Speed segment: + Effect ▾, then its range and its speed; a pause, or another clip\'s segment, is not one', () => {
    expect(shownId(at([]))).toBe('open-effect-menu')
    expect(shownId(at([{ id: 'p1', entryId: 'e1', kind: 'pause', at: 1, hold: 1 }]))).toBe('open-effect-menu')
    expect(shownId(at([{ ...speed, entryId: 'other' }]))).toBe('open-effect-menu')
    expect(shownId(at([speed]))).toBe('speed-range')
    const factor = at([speed], ['speed-range@s1'])
    expect(shownId(factor)).toBe('speed-factor')
    if (factor.kind !== 'step') throw new Error('expected a step')
    expect(factor.step.target(world(selectedClip({ remaps: [speed] })))).toEqual({
      selector: 'section.inspector [aria-label="Speed segment 1 factor of clip.webm at position 1"]',
    })
    expect(shownId(at([speed], ['speed-range@s1', 'speed-factor@s1']))).toBe('finish')
  })
})

describe('picture walkthroughs (#1307, batch 10)', () => {
  const PICTURE_OPEN =
    'section.inspector [role="group"][aria-label="Picture"] > .timeline-picture-summary > .timeline-disclosure[aria-expanded="true"]'
  const POSITION = 'clip.webm at position 1'
  const box = { left: 0.3, top: 0.4, width: 0.4, height: 0.2, start: 0, end: 10 }
  const redaction = (id: string): RedactionRegion => ({ id, ...box, style: DEFAULT_REDACTION_STYLE })
  const spotlight = (id: string): SpotlightRegion => ({ id, ...box, shape: 'rectangle', dim: DEFAULT_SPOTLIGHT_DIM })

  /** The step shown for the clip with this picture, selected, and the label it points at; `page` is what is open. */
  const shown = (walkthrough: Walkthrough, over: Partial<TimelineEntry> = {}, acknowledged: string[] = [], page = [PICTURE_OPEN]) => {
    const at = world({
      ...selectedClip({ entries: [entry({ id: 'e1', ...over })] }),
      present: exactly(page),
      acknowledged: new Set(acknowledged),
    })
    const step = currentStep(walkthrough, at)
    if (step.kind === 'finish') return 'finish'
    return [step.step.id, /aria-label="(.*)"\]/.exec(step.step.target(at)?.selector ?? '')?.[1]]
  }
  /** Walks settings steps in order, each done with **Next** on `subject`, to the last bubble. */
  const expectSettings = (walkthrough: Walkthrough, over: Partial<TimelineEntry>, subject: string, steps: [string, string][]) => {
    for (const [index, step] of steps.entries())
      expect(shown(walkthrough, over, steps.slice(0, index).map(([id]) => `${id}@${subject}`))).toEqual(step)
    expect(shown(walkthrough, over, steps.map(([id]) => `${id}@${subject}`))).toBe('finish')
  }

  it('open with the Picture group, which starts closed', () => {
    for (const walkthrough of [COLOUR_WALKTHROUGH, ORIENTATION_WALKTHROUGH, CROP_WALKTHROUGH, REDACT_WALKTHROUGH, SPOTLIGHT_WALKTHROUGH, BACKGROUND_WALKTHROUGH])
      expect(shown(walkthrough, {}, [], [])).toEqual(['picture-group', 'Picture'])
  })

  it('colour, orientation and crop are settings of the clip, each with Next', () => {
    expectSettings(COLOUR_WALKTHROUGH, {}, 'e1', [
      ['colour-dials', `Brightness of ${POSITION} (percent)`],
      ['colour-look', `Look of ${POSITION}`],
    ])
    // The button's name says how far the clip is turned already.
    expectSettings(ORIENTATION_WALKTHROUGH, { orientation: { rotation: 90 } }, 'e1', [
      ['rotate', `Rotate ${POSITION} 90 degrees clockwise (currently 90 degrees)`],
      ['flip', `Flip ${POSITION} horizontally`],
    ])
    expect(shown(ORIENTATION_WALKTHROUGH)).toEqual(['rotate', `Rotate ${POSITION} 90 degrees clockwise (currently 0 degrees)`])
    expectSettings(CROP_WALKTHROUGH, {}, 'e1', [['crop-edges', `Crop left of ${POSITION} (percent)`]])
  })

  it('redact: + Add region, then the first region\'s settings; another region after an Undo is walked through afresh', () => {
    expect(shown(REDACT_WALKTHROUGH)).toEqual(['add-redaction', `Add a redaction region on ${POSITION}`])
    expectSettings(REDACT_WALKTHROUGH, { redactions: [redaction('r1'), redaction('r2')] }, 'r1', [
      ['redaction-area', `Redaction region 1 left of ${POSITION} (percent)`],
      ['redaction-window', `Redaction region 1 start of ${POSITION} in seconds`],
      ['redaction-style', `Redaction region 1 style of ${POSITION}`],
    ])
    expect(shown(REDACT_WALKTHROUGH, { redactions: [redaction('r3')] }, ['redaction-area@r1'])[0]).toBe('redaction-area')
    // A spotlight is not a redaction.
    expect(shown(REDACT_WALKTHROUGH, { spotlights: [spotlight('s1')] })[0]).toBe('add-redaction')
  })

  it('spotlight: + Add region, then its area, window, shape and dim', () => {
    expect(shown(SPOTLIGHT_WALKTHROUGH, { redactions: [redaction('r1')] })).toEqual(['add-spotlight', `Add a spotlight region on ${POSITION}`])
    expectSettings(SPOTLIGHT_WALKTHROUGH, { spotlights: [spotlight('s1')] }, 's1', [
      ['spotlight-area', `Spotlight region 1 left of ${POSITION} (percent)`],
      ['spotlight-window', `Spotlight region 1 start of ${POSITION} in seconds`],
      ['spotlight-shape', `Spotlight region 1 shape of ${POSITION}`],
      ['spotlight-dim', `Spotlight region 1 dim of ${POSITION} (percent)`],
    ])
  })

  it('background fill: done once the clip has one', () => {
    expect(shown(BACKGROUND_WALKTHROUGH)).toEqual(['choose-background', `Background fill of ${POSITION}`])
    expect(shown(BACKGROUND_WALKTHROUGH, { backgroundFill: { kind: 'blur' } })).toBe('finish')
  })
})

describe('overlay walkthroughs (#1307, batch 11)', () => {
  const PICTURE_OPEN =
    'section.inspector [role="group"][aria-label="Picture"] > .timeline-picture-summary > .timeline-disclosure[aria-expanded="true"]'
  const POSITION = 'overlay clip.webm at position 2'
  const MENU = `[role="menu"][aria-label="+ Effect on ${POSITION}"]`

  /** The step shown for the second overlay with these settings, selected, and the control it points at. */
  const shown = (walkthrough: Walkthrough, over: Partial<VideoOverlay> = {}, acknowledged: string[] = [], page = [PICTURE_OPEN, EFFECTS_OPEN]) => {
    const at = world({
      ...selectedClip({ videoOverlays: [overlay({ id: 'o1' }), overlay({ id: 'o2', ...over })] }),
      selection: { kind: 'video-overlay', id: 'o2' },
      present: exactly(page),
      acknowledged: new Set(acknowledged),
    })
    const step = currentStep(walkthrough, at)
    if (step.kind === 'finish') return 'finish'
    const target = step.step.target(at)
    return [step.step.id, target?.text ?? /aria-label="(.*)"\]/.exec(target?.selector ?? '')?.[1]]
  }

  it('shape mask: done once the overlay has a shape', () => {
    expect(shown(SHAPE_MASK_WALKTHROUGH, {}, [], [])).toEqual(['picture-group', 'Picture'])
    expect(shown(SHAPE_MASK_WALKTHROUGH)).toEqual(['choose-shape', `Shape mask of ${POSITION}`])
    expect(shown(SHAPE_MASK_WALKTHROUGH, { shapeMask: { kind: 'ellipse' } })).toBe('finish')
  })

  it('border: a thickness, then its colour; the border taken away goes back', () => {
    const border = { color: '#ff0000', thickness: 0.01 }
    expect(shown(OVERLAY_BORDER_WALKTHROUGH)).toEqual(['border-thickness', `Border thickness of ${POSITION} in pixels`])
    expect(shown(OVERLAY_BORDER_WALKTHROUGH, { border })).toEqual(['border-colour', `Border colour of ${POSITION}`])
    expect(shown(OVERLAY_BORDER_WALKTHROUGH, { border }, ['border-colour@o2'])).toBe('finish')
    expect(shown(OVERLAY_BORDER_WALKTHROUGH, {}, ['border-colour@o2'])[0]).toBe('border-thickness')
  })

  it('shadow: Shadow ticked, then how it looks and where it falls', () => {
    const shadow = { color: '#000000', opacity: 0.5, blur: 0.01, offsetX: 0.01, offsetY: 0.01 }
    expect(shown(OVERLAY_SHADOW_WALKTHROUGH)).toEqual(['add-shadow', `Shadow of ${POSITION}`])
    expect(shown(OVERLAY_SHADOW_WALKTHROUGH, { shadow })).toEqual(['shadow-opacity', `Shadow opacity of ${POSITION} in percent`])
    expect(shown(OVERLAY_SHADOW_WALKTHROUGH, { shadow }, ['shadow-opacity@o2'])).toEqual(['shadow-blur', `Shadow blur of ${POSITION} in pixels`])
    const two = ['shadow-opacity@o2', 'shadow-blur@o2']
    expect(shown(OVERLAY_SHADOW_WALKTHROUGH, { shadow }, two)).toEqual(['shadow-offset', `Shadow x offset of ${POSITION} in pixels`])
    expect(shown(OVERLAY_SHADOW_WALKTHROUGH, { shadow }, [...two, 'shadow-offset@o2'])).toBe('finish')
  })

  it('move: the overlay\'s own + Effect ▾, Move, then when and where; a Move after an Undo is walked through afresh', () => {
    const move = (id: string) => ({ id, start: 0, glide: 1, x: 0.6, y: 0.6, width: 0.35, height: 0.35 })
    expect(shown(OVERLAY_MOVE_WALKTHROUGH, {}, [], [])).toEqual(['effects-group', 'Effects'])
    expect(shown(OVERLAY_MOVE_WALKTHROUGH)).toEqual(['open-effect-menu', `+ Effect on ${POSITION}`])
    expect(shown(OVERLAY_MOVE_WALKTHROUGH, {}, [], [EFFECTS_OPEN, MENU])).toEqual(['choose-effect', 'Move'])
    expect(shown(OVERLAY_MOVE_WALKTHROUGH, { moves: [move('m1')] })).toEqual(['move-time', `Move 1 start of ${POSITION} in seconds`])
    expect(shown(OVERLAY_MOVE_WALKTHROUGH, { moves: [move('m1')] }, ['move-time@m1'])).toEqual([
      'move-place',
      `Move 1 left edge of ${POSITION} (percent of frame width)`,
    ])
    expect(shown(OVERLAY_MOVE_WALKTHROUGH, { moves: [move('m1')] }, ['move-time@m1', 'move-place@m1'])).toBe('finish')
    expect(shown(OVERLAY_MOVE_WALKTHROUGH, { moves: [move('m2')] }, ['move-time@m1', 'move-place@m1'])[0]).toBe('move-time')
  })
})

describe('visual effect walkthroughs (#1307, batch 12)', () => {
  const pluginOn = (id: string) => id === VISUAL_EFFECTS_PLUGIN
  const effect = (id: string, type: string, start = 0) => ({ id, type, start, end: start + 2, params: {} })
  /** The step shown and the accessible names of the fields it points at, or its target's text. */
  const read = (walkthrough: Walkthrough, at: ReturnType<typeof world>) => {
    const step = currentStep(walkthrough, at)
    if (step.kind === 'finish') return ['finish']
    const target = step.step.target(at)
    if (target?.text !== undefined) return [step.step.id, target.text]
    const fields = target === null ? [] : [target, ...(target.also ?? [])]
    return [step.step.id, ...fields.map((field) => /aria-label="(.*)"\]/.exec(field.selector)?.[1])]
  }
  const POSITION = 'clip.webm at position 1'

  it.each([
    [VIGNETTE_WALKTHROUGH, 'vignette', 'Vignette', [`strength of ${POSITION} (percent)`]],
    [FILM_GRAIN_WALKTHROUGH, 'film-grain', 'Film grain', [`amount of ${POSITION} (percent)`, `size of ${POSITION}`]],
    [OLD_FILM_WALKTHROUGH, 'old-film', 'Old film', [`amount of ${POSITION} (percent)`]],
    [VHS_WALKTHROUGH, 'vhs', 'VHS', [`amount of ${POSITION} (percent)`]],
    [CHROMATIC_ABERRATION_WALKTHROUGH, 'chromatic-aberration', 'Chromatic aberration', [`amount of ${POSITION} (percent)`]],
    [GLITCH_WALKTHROUGH, 'glitch', 'Glitch', [`intensity of ${POSITION} (percent)`, `frequency of ${POSITION} (percent)`]],
    [PIXELATE_WALKTHROUGH, 'pixelate', 'Pixelate', [`block size of ${POSITION} in pixels`]],
  ])('$title: the plugin, + Effect ▾, then when it shows and how it looks', (walkthrough, type, name, fields) => {
    const shown = (effects: readonly { id: string; type: string; entryId: string }[], acknowledged: string[] = [], over = {}) => {
      const clip = selectedClip({ pictureEffects: effects as TimelineState['pictureEffects'] })
      return read(walkthrough, world({ ...clip, pluginOn, acknowledged: new Set(acknowledged), ...over }))
    }
    const on = (id: string, kind = type, entryId = 'e1') => ({ ...effect(id, kind), entryId })
    expect(shown([], [], { pluginOn: () => false })[0]).toBe('enable-visual-effects')
    expect(shown([])).toEqual(['open-effect-menu', `+ Effect on ${POSITION}`])
    expect(shown([], [], { page: [EFFECTS_OPEN, `[role="menu"][aria-label="+ Effect on ${POSITION}"]`] })).toEqual(['choose-effect', name])
    // Another effect on the clip, or this one on another clip, is not it.
    expect(shown([on('x', 'blur'), on('y', type, 'e2')])[0]).toBe('open-effect-menu')

    expect(shown([on('v1')])).toEqual(['effect-window', `${name} 1 start of ${POSITION} in seconds`, `${name} 1 end of ${POSITION} in seconds`])
    expect(shown([on('v1')], ['effect-window@v1'])).toEqual(['effect-look', ...fields.map((field) => `${name} 1 ${field}`)])
    expect(shown([on('v1')], ['effect-window@v1', 'effect-look@v1'])).toEqual(['finish'])
    // Undone and added again: its settings are asked for afresh.
    expect(shown([on('v2')], ['effect-window@v1', 'effect-look@v1'])[0]).toBe('effect-window')
  })

  it('on an overlay: the plugin, its own + Effect ▾, then its Vignette', () => {
    const position = 'overlay clip.webm at position 1'
    const shown = (effects: ReturnType<typeof effect>[], acknowledged: string[] = [], over = {}) =>
      read(
        OVERLAY_VISUAL_EFFECT_WALKTHROUGH,
        world({
          ...selectedClip({ videoOverlays: [overlay({ id: 'o1', pictureEffects: effects as VideoOverlay['pictureEffects'] })] }),
          selection: { kind: 'video-overlay', id: 'o1' },
          pluginOn,
          acknowledged: new Set(acknowledged),
          ...over,
        }),
      )
    expect(shown([], [], { pluginOn: () => false })[0]).toBe('enable-visual-effects')
    expect(shown([])).toEqual(['open-effect-menu', `+ Effect on ${position}`])
    expect(shown([effect('b', 'blur')])[0]).toBe('open-effect-menu')
    expect(shown([effect('v', 'vignette')])).toEqual([
      'effect-window',
      `Vignette 1 start of ${position} in seconds`,
      `Vignette 1 end of ${position} in seconds`,
    ])
    expect(shown([effect('v', 'vignette')], ['effect-window@v'])).toEqual(['effect-look', `Vignette 1 strength of ${position} (percent)`])
    expect(shown([effect('v', 'vignette')], ['effect-window@v', 'effect-look@v'])).toEqual(['finish'])
  })
})

describe('transitions and fades walkthroughs (#1307, batch 2)', () => {
  const project = clipProject
  const ADD_TRANSITION = `${LIST} [aria-label="Add transition between position 1 and 2"]`
  const EXPAND_SEQUENCE = `${LIST} [aria-label="Expand Sequence section"]`
  const EXPAND_FIRST_ROW = `${LIST} [aria-label="Expand clip.webm at position 1"]`
  const ADD_FADE_IN = `${LIST} [data-testid="timeline-sequence-fade-in"] > button.timeline-sequence-fade-add`
  const crossfade = (beforeId: string, afterId: string) => ({ beforeId, afterId, type: 'crossfade' as const, duration: 1 })
  const fade = { duration: 1 }
  const one = [entry({ id: 'e1' })]
  const two = [entry({ id: 'e1' }), entry({ id: 'e2' })]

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
