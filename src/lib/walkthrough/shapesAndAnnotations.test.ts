import { describe, expect, it } from 'vitest'
import { clipProject, entry, exactly, LIST, world } from '../../test/walkthroughWorld'
import { DEFAULT_PROGRESS_BAR } from '../progressBar'
import { defaultShape, newBadge } from '../shapes'
import type { Shape, ShapeGroup } from '../shapes'
import type { TimelineState } from '../timeline'
import { currentStep } from './engine'
import type { Walkthrough } from './engine'
import {
  ARROW_WALKTHROUGH,
  BADGE_WALKTHROUGH,
  DRAW_ON_WALKTHROUGH,
  DRAW_SHAPES_WALKTHROUGH,
  GROUP_SHAPES_WALKTHROUGH,
  PROGRESS_BAR_WALKTHROUGH,
  SHAPE_GROUP_WALKTHROUGH,
  SHAPE_STYLE_WALKTHROUGH,
  SHAPE_TIMING_WALKTHROUGH,
  STYLE_IN_EDITOR_WALKTHROUGH,
} from './shapesAndAnnotations'

/**
 * The Shapes and annotations page's walkthroughs, step by step.
 */

const ellipse = defaultShape('s1', 'ellipse')
const rectangle = defaultShape('s2', 'rectangle')
const arrow = defaultShape('s3', 'arrow')
const badge = newBadge('s4', [])
const group = (id: string, shapes: Shape[], over: Partial<ShapeGroup> = {}): ShapeGroup => ({ id, offset: 0, duration: 3, shapes, ...over })

const GROUP = 'shape group at position 1'
const MENU = `[role="menu"][aria-label="Add a shape to ${GROUP}"]`
const inList = (label: string) => `${LIST} [aria-label="${label}"]`

/** The step shown for a clip and these shape groups, by its id and what it points at. */
const shown = (walkthrough: Walkthrough, over: Partial<TimelineState>, page: string[] = [], acknowledged: string[] = []) => {
  const at = clipProject({ entries: [entry({ id: 'e1' })], ...over }, page, acknowledged)
  const step = currentStep(walkthrough, at)
  return step.kind === 'finish' ? 'finish' : [step.step.id, step.step.target(at)?.selector]
}

describe('shape walkthroughs (#1307, batch 9)', () => {
  it('open with a picture to draw on: a clip, unless the sequence holds anything, such as a photo', () => {
    const at = (timeline: TimelineState) => currentStep(SHAPE_GROUP_WALKTHROUGH, world({ timeline, present: exactly([]) }))
    expect(at({ entries: [] })).toMatchObject({ step: { id: 'enable-sample-media' } })
    expect(at({ entries: [entry({ id: 'p1', kind: 'image' })] })).toMatchObject({ step: { id: 'open-add-menu' } })
    expect(at({ entries: [entry({ id: 'p1', kind: 'image' })], shapeGroups: [group('g1', [ellipse])] })).toEqual({ kind: 'finish' })
  })

  it('timing and fades: a group that draws on has no Fade in, so the step points at Entrance', () => {
    const at = (over: Partial<ShapeGroup>, acknowledged: string[]) =>
      shown(SHAPE_TIMING_WALKTHROUGH, { shapeGroups: [group('g1', [ellipse], over)] }, [], acknowledged)
    expect(at({}, [])).toEqual(['shape-timing', inList(`Start time of ${GROUP} in seconds`)])
    expect(at({}, ['shape-timing@g1'])).toEqual(['shape-fade-in', inList(`Fade-in of ${GROUP} in seconds`)])
    expect(at({ drawOn: 1 }, ['shape-timing@g1'])).toEqual(['shape-fade-in', inList(`Entrance of ${GROUP}`)])
    expect(at({}, ['shape-timing@g1', 'shape-fade-in@g1', 'shape-fade-out@g1'])).toBe('finish')
    // Another group, after an Undo, is walked through afresh.
    expect(shown(SHAPE_TIMING_WALKTHROUGH, { shapeGroups: [group('g2', [ellipse])] }, [], ['shape-timing@g1'])[0]).toBe('shape-timing')
  })

  it('a folded Shapes section, then a collapsed row, is opened first', () => {
    const at = (page: string[]) => shown(SHAPE_TIMING_WALKTHROUGH, { shapeGroups: [group('g1', [ellipse])] }, page)[1]
    const section = inList('Expand Shapes section')
    const row = inList(`Expand ${GROUP}`)
    expect(at([section])).toBe(section)
    expect(at([row])).toBe(row)
  })

  it('drawing on: Entrance, until a group draws on; then that group\'s time', () => {
    const plain = group('g1', [ellipse])
    expect(shown(DRAW_ON_WALKTHROUGH, { shapeGroups: [plain] })).toEqual(['choose-draw-on', inList(`Entrance of ${GROUP}`)])
    expect(shown(DRAW_ON_WALKTHROUGH, { shapeGroups: [plain, group('g2', [ellipse], { drawOn: 1 })] })).toEqual([
      'draw-on-time',
      inList('Draw-on time of shape group at position 2 in seconds'),
    ])
  })

  it('the shapes in a group: any second shape, then the first box; a group with none shows its first shape', () => {
    const at = (shapes: Shape[], page: string[] = []) => shown(GROUP_SHAPES_WALKTHROUGH, { shapeGroups: [group('g1', shapes)] }, page)
    expect(at([ellipse])).toEqual(['open-shape-menu', inList(`Add a shape to ${GROUP}`)])
    expect(at([ellipse], [MENU])).toEqual(['choose-shape', MENU])
    expect(at([arrow, rectangle])).toEqual(['shape-box', inList(`Left edge of Rectangle 2 of ${GROUP} (0 to 1)`)])
    expect(at([arrow, badge])).toEqual(['shape-box', inList(`Arrow 1 of ${GROUP}`)])
  })

  it('a shape\'s style: the first shape with a fill, past an arrow', () => {
    const at = (acknowledged: string[]) => shown(SHAPE_STYLE_WALKTHROUGH, { shapeGroups: [group('g1', [arrow, ellipse])] }, [], acknowledged)
    const name = `Ellipse 2 of ${GROUP}`
    const fields = [
      ['shape-border', `Border colour of ${name}`],
      ['shape-thickness', `Border thickness of ${name} in pixels`],
      ['shape-line', `Line style of ${name}`],
      ['shape-fill', `Fill opacity of ${name} (percent)`],
    ]
    for (const [index, [id, label]] of fields.entries())
      expect(at(fields.slice(0, index).map(([each]) => `${each}@s1`))).toEqual([id, inList(label)])
    expect(at(fields.map(([each]) => `${each}@s1`))).toBe('finish')
  })

  it('an arrow or a badge is added from the menu by name, and found in whichever group holds it', () => {
    const one = group('g1', [ellipse])
    const second = 'shape group at position 2'
    expect(shown(ARROW_WALKTHROUGH, { shapeGroups: [one] }, [MENU])).toEqual(['choose-shape', `${MENU} [role="menuitem"]`])
    expect(shown(ARROW_WALKTHROUGH, { shapeGroups: [group('g1', [ellipse, badge])] })[0]).toBe('open-shape-menu')
    expect(shown(ARROW_WALKTHROUGH, { shapeGroups: [one, group('g2', [arrow])] })).toEqual(['arrow-ends', inList(`Tail x of Arrow 1 of ${second} (0 to 1)`)])
    expect(shown(BADGE_WALKTHROUGH, { shapeGroups: [one, group('g2', [arrow, badge])] })).toEqual([
      'badge-centre',
      inList(`Centre X of Badge 2 of ${second} (0 to 1)`),
    ])
  })

  it('drawing in the editor: done once a group that was there has a shape that was not, and Undo goes back', () => {
    const tools = [inList(`Add a shape to ${GROUP}`), inList(`Draw the shapes of ${GROUP} visually`), `${LIST} .shape-editor`]
    const at = (groups: ShapeGroup[], remembered: string[] = [], page = tools) => {
      const step = currentStep(DRAW_SHAPES_WALKTHROUGH, { ...clipProject({ entries: [entry({ id: 'e1' })], shapeGroups: groups }, page), remembered: new Set(remembered) })
      return step.kind === 'finish' ? 'finish' : step.step.id
    }
    const one = group('g1', [ellipse])
    expect(at([one], [], tools.slice(0, 2))).toBe('open-editor')
    expect(at([one])).toBe('pick-tool')
    expect(at([one], ['g1', 's1'], [...tools, `${LIST} .shape-editor .shape-editor-tools [aria-pressed="true"]:not([aria-label="Select tool"])`])).toBe('draw-shape')
    expect(at([group('g1', [ellipse, rectangle])], ['g1', 's1'])).toBe('finish')
    // The first shape deleted afterwards leaves it done.
    expect(at([group('g1', [rectangle])], ['g1', 's1'])).toBe('finish')
    // The group undone and another added has nothing drawn in it.
    expect(at([group('g2', [rectangle])], ['g1', 's1'])).toBe('pick-tool')
  })

  it('styling in the editor: a second shape only when the group has one, then the selection, the bar and the order', () => {
    const editor = `${LIST} .shape-editor`
    const selected = `${editor} [data-selected="true"]`
    const at = (shapes: Shape[], page: string[], acknowledged: string[] = []) =>
      shown(STYLE_IN_EDITOR_WALKTHROUGH, { shapeGroups: [group('g1', shapes)] }, page, acknowledged)
    const two = [ellipse, rectangle]
    expect(at([ellipse], [editor])[0]).toBe('pick-tool')
    expect(at(two, [editor])[0]).toBe('select-shape')
    expect(at(two, [editor, selected])).toEqual(['style-shapes', `${editor} .shape-editor-style`])
    expect(at(two, [editor, selected], ['style-shapes@'])[0]).toBe('order-shapes')
    // Passed, the editor may close.
    expect(at(two, [], ['style-shapes@', 'order-shapes@'])).toBe('finish')
  })

  it('the progress bar: Add ▾, then its place and its colours', () => {
    const bar = { progressBar: DEFAULT_PROGRESS_BAR }
    expect(shown(PROGRESS_BAR_WALKTHROUGH, {})[0]).toBe('open-add-menu')
    expect(shown(PROGRESS_BAR_WALKTHROUGH, bar)).toEqual(['bar-position', inList('Progress bar position')])
    expect(shown(PROGRESS_BAR_WALKTHROUGH, bar, [], ['bar-position@'])).toEqual(['bar-colour', inList('Progress bar colour')])
    expect(shown(PROGRESS_BAR_WALKTHROUGH, bar, [], ['bar-position@', 'bar-colour@'])).toBe('finish')
  })
})
