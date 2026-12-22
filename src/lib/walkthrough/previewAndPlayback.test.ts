import { describe, expect, it } from 'vitest'
import { entry, exactly, shownId, VIDEO, world } from '../../test/walkthroughWorld'
import type { TimelineState } from '../timeline'
import { currentStep } from './engine'
import type { Walkthrough, WalkthroughTarget } from './engine'
import { PREVIEW_CLIP_WALKTHROUGH } from './mediaLibrary'
import {
  CHAPTER_MARKERS_WALKTHROUGH,
  EXPORT_MARKS_WALKTHROUGH,
  JUMP_TO_CUTS_WALKTHROUGH,
  LOOP_WALKTHROUGH,
  PREVIEW_AND_PLAYBACK_WALKTHROUGHS,
  PREVIEW_LIBRARY_CLIP_WALKTHROUGH,
  REVIEW_SPEED_WALKTHROUGH,
} from './previewAndPlayback'

/** The Preview and playback page's walkthroughs (#1307, batch 15), step by step. */

type State = { timeline?: Partial<TimelineState>; page?: readonly string[]; acknowledged?: readonly string[] }
/** The step shown and what it points at, on a project with one clip unless `timeline` says otherwise. */
const at = (walkthrough: Walkthrough, { timeline = {}, page = [], acknowledged = [] }: State = {}) => {
  const state = world({
    timeline: { entries: [entry({ id: 'e1' })], ...timeline },
    library: [VIDEO],
    present: exactly(page),
    acknowledged: new Set(acknowledged),
  })
  const step = currentStep(walkthrough, state)
  const target: WalkthroughTarget | null = step.kind === 'finish' ? null : step.step.target(state)
  return { id: shownId(step), target }
}
const idAt = (walkthrough: Walkthrough, state?: State) => at(walkthrough, state).id

const SOURCE = '.source-preview'
const RANGE = '.preview-seek .preview-marked-range'
const MARK_IN = '.preview-seek .preview-mark-in'
const FRAME_MENU = '[role="menu"][aria-label="Frame menu"]'
const NAME = '.preview-marker-naming input'

/** Each walkthrough on the sequence: its first step with a clip there, and its last. */
const ON_THE_SEQUENCE = [
  [JUMP_TO_CUTS_WALKTHROUGH, 'add-second-clip', 'jump'],
  [EXPORT_MARKS_WALKTHROUGH, 'mark-in', 'marked-range'],
  [LOOP_WALKTHROUGH, 'turn-on-loop', 'play-loop'],
  [REVIEW_SPEED_WALKTHROUGH, 'choose-review-speed', 'play-speed'],
  [CHAPTER_MARKERS_WALKTHROUGH, 'open-frame-menu', 'chapter-tick'],
] as const

describe('preview and playback walkthroughs (#1307, batch 15)', () => {
  it('open on anything on the sequence, with the sequence in the Preview and not a library clip', () => {
    for (const [walkthrough, first] of ON_THE_SEQUENCE) {
      expect(idAt(walkthrough, { timeline: { entries: [] } }), walkthrough.id).toBe('add-to-timeline')
      expect(idAt(walkthrough), walkthrough.id).toBe(first)
      expect(idAt(walkthrough, { timeline: { entries: [entry({ id: 's', kind: 'image' })] } }), walkthrough.id).toBe(first)
      expect(idAt(walkthrough, { page: [SOURCE] }), walkthrough.id).toBe('back-to-sequence')
    }
  })

  it('once the last step is passed with Next, turning things off or previewing a clip brings nothing back', () => {
    for (const [walkthrough, , last] of ON_THE_SEQUENCE) {
      const acknowledged = [`${last}@`]
      expect(walkthrough.steps.at(-1)!.id).toBe(last)
      expect(idAt(walkthrough, { acknowledged }), walkthrough.id).toBe('finish')
      expect(idAt(walkthrough, { acknowledged, page: [SOURCE, NAME] }), walkthrough.id).toBe('finish')
    }
  })

  it('Jumping to cuts: a second clip, or anything else to jump to', () => {
    expect(idAt(JUMP_TO_CUTS_WALKTHROUGH, { timeline: { entries: [entry({ id: 'a' }), entry({ id: 'b' })] } })).toBe('jump')
    expect(idAt(JUMP_TO_CUTS_WALKTHROUGH, { timeline: { markers: [{ id: 'm', time: 4, name: 'Intro' }] } })).toBe('jump')
    // A marker on the video's own start is no further stop.
    expect(idAt(JUMP_TO_CUTS_WALKTHROUGH, { timeline: { markers: [{ id: 'm', time: 0, name: 'Intro' }] } })).toBe('add-second-clip')
  })

  it('Export marks: in, then out, and not on before the out mark lies after the in mark', () => {
    expect(at(EXPORT_MARKS_WALKTHROUGH).target).toMatchObject({
      selector: '.preview-controls [aria-label="Mark in"]',
      also: [{ selector: expect.stringContaining('Seek within sequence') }],
    })
    expect(idAt(EXPORT_MARKS_WALKTHROUGH, { page: [MARK_IN] })).toBe('mark-out')
    expect(idAt(EXPORT_MARKS_WALKTHROUGH, { page: [MARK_IN, '.preview-seek .preview-mark-out'] })).toBe('mark-out')
    expect(idAt(EXPORT_MARKS_WALKTHROUGH, { page: [MARK_IN, RANGE] })).toBe('marked-range')
  })

  it('Loop and Review speed: on, or another speed than 1×, then Play', () => {
    const LOOP_ON = '.preview-controls [aria-label="Loop playback"][aria-pressed="true"]'
    expect(idAt(LOOP_WALKTHROUGH, { page: [LOOP_ON] })).toBe('play-loop')
    expect(idAt(REVIEW_SPEED_WALKTHROUGH, { page: ['.preview-position .preview-position-review-rate'] })).toBe('play-speed')
  })

  it('Chapter markers: Frame ▾, its item, the name, the tick; a marker past the end is not one to point at', () => {
    const marker = (time: number) => ({ markers: [{ id: 'm', time, name: 'Intro' }] })
    expect(at(CHAPTER_MARKERS_WALKTHROUGH, { page: [FRAME_MENU] })).toEqual({
      id: 'choose-frame-item',
      target: { selector: `${FRAME_MENU} [role="menuitem"]`, text: 'Add chapter marker at playhead' },
    })
    expect(idAt(CHAPTER_MARKERS_WALKTHROUGH, { timeline: marker(4), page: [NAME] })).toBe('name-chapter')
    expect(idAt(CHAPTER_MARKERS_WALKTHROUGH, { timeline: marker(4) })).toBe('chapter-tick')
    expect(idAt(CHAPTER_MARKERS_WALKTHROUGH, { timeline: marker(10) })).toBe('chapter-tick')
    expect(idAt(CHAPTER_MARKERS_WALKTHROUGH, { timeline: marker(10.5) })).toBe('open-frame-menu')
  })

  it('Previewing a library clip is Preview a clip, from its own section', () => {
    expect(PREVIEW_LIBRARY_CLIP_WALKTHROUGH.steps).toBe(PREVIEW_CLIP_WALKTHROUGH.steps)
    expect(PREVIEW_LIBRARY_CLIP_WALKTHROUGH.guide.section).toBe('preview-and-playback')
    expect(PREVIEW_AND_PLAYBACK_WALKTHROUGHS).toHaveLength(6)
  })
})
