import { SHAPE_KIND_LABELS } from '../shapes'
import type { Shape, ShapeGroup } from '../shapes'
import { shapeGroupsOf } from '../timeline'
import type { Walkthrough, WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'
import { allOf, isStepDone } from './engine'
import { addMenuSteps, editorSteps, inList, inListUnfolded, pictureSteps, quoted, TIMELINE_LIST } from './sequences'
import type { FieldNames } from './sequences'

/** The walkthroughs of the guide's **Shapes and annotations** page (`shapes-and-annotations.md`). */

/** What a step works on: its id, the name its fields carry, and the shape group's row it is in (`Timeline.tsx`). */
interface Subject {
  id: string
  name: string
  row: string
}
const rowName = (index: number): string => `shape group at position ${index + 1}`

/** The project's first shape group `accepts` holds for, or null. */
function groupWhere(world: WalkthroughWorld, accepts: (group: ShapeGroup) => boolean = () => true): (Subject & { group: ShapeGroup }) | null {
  const groups = shapeGroupsOf(world.timeline)
  const index = groups.findIndex(accepts)
  return index < 0 ? null : { id: groups[index].id, name: rowName(index), row: rowName(index), group: groups[index] }
}
const firstGroup = (world: WalkthroughWorld) => groupWhere(world)

/** The project's first shape `accepts` holds for, by its row's name: "<kind> <n> of <group>". */
function shapeWhere(world: WalkthroughWorld, accepts: (shape: Shape) => boolean): Subject | null {
  const found = groupWhere(world, (group) => group.shapes.some(accepts))
  if (found === null) return null
  const index = found.group.shapes.findIndex(accepts)
  const shape = found.group.shapes[index]
  return { id: shape.id, name: `${SHAPE_KIND_LABELS[shape.kind]} ${index + 1} of ${found.row}`, row: found.row }
}

/** A control in a shape group's row, or several, or the **▸** of the fold that hides them. */
const inRow = (world: WalkthroughWorld, row: string, controls: FieldNames): WalkthroughTarget =>
  inListUnfolded(world, inList(controls), row, 'Shapes')

/**
 * A settings step on the group or shape `subjectOf` finds: `field` names
 * its control, or each control it asks for (#1375). **Next** is remembered for that one, so another added after
 * an Undo is walked through afresh.
 */
const settingStep = (
  id: string,
  text: string,
  subjectOf: (world: WalkthroughWorld) => Subject | null,
  field: (name: string, world: WalkthroughWorld) => FieldNames,
): WalkthroughStep => ({
  id,
  text,
  panel: 'timeline',
  next: true,
  subject: (world) => subjectOf(world)?.id ?? null,
  target: (world) => {
    const subject = subjectOf(world)
    return subject === null ? null : inRow(world, subject.row, field(subject.name, world))
  },
  done: (world) => subjectOf(world) !== null,
})

/** What every shape walkthrough opens with: a picture to draw on, then **Add ▾** › **Shape group**. */
const shapeGroupSteps: readonly WalkthroughStep[] = [
  ...pictureSteps,
  ...addMenuSteps('Shape group', (world) => firstGroup(world) !== null),
]

/**
 * The first group's **+ Add shape ▾** open, then `kind` in it, or any shape
 * without one, until `added` holds.
 */
function addShapeSteps(kind: string | null, added: (world: WalkthroughWorld) => boolean): WalkthroughStep[] {
  const menuOf = (world: WalkthroughWorld): string | null => {
    const group = firstGroup(world)
    return group === null ? null : `[role="menu"][aria-label=${quoted(`Add a shape to ${group.row}`)}]`
  }
  return [
    {
      id: 'open-shape-menu',
      text: 'Click **+ Add shape ▾**, under the shapes in the group\'s row.',
      panel: 'timeline',
      target: (world) => {
        const group = firstGroup(world)
        return group === null ? null : inRow(world, group.row, `Add a shape to ${group.row}`)
      },
      done: (world) => {
        const menu = menuOf(world)
        return added(world) || (menu !== null && world.present({ selector: menu }))
      },
    },
    {
      id: 'choose-shape',
      text: kind === null ? 'Choose a shape: a **Rectangle**, an **Ellipse**, an **Arrow** or a numbered **Badge**.' : `Choose **${kind}**.`,
      panel: 'timeline',
      target: (world) => {
        const menu = menuOf(world)
        if (menu === null) return null
        return kind === null ? { selector: menu } : { selector: `${menu} [role="menuitem"]`, text: kind }
      },
      done: added,
    },
  ]
}

/** **Adding a shape group** (#1307, batch 9): **Add ▾** › **Shape group**. */
export const SHAPE_GROUP_WALKTHROUGH: Walkthrough = {
  id: 'shape-group',
  title: 'Shape group',
  guide: { section: 'shapes-and-annotations', anchor: 'adding-a-shape-group' },
  steps: shapeGroupSteps,
  finish:
    'Done: a new group holds one red ellipse, in the middle of the picture, and starts where the playhead was. Its row is under **Shapes** in the **Timeline List**, and **+ Add shape ▾** there adds more to it. The row\'s **✕** removes the group.',
}

/**
 * **A group's timing and fades** (#1307, batch 9). A group that draws on has
 * no **Fade in**, so that step then points at **Entrance**, which gives it back.
 */
export const SHAPE_TIMING_WALKTHROUGH: Walkthrough = {
  id: 'shape-timing',
  title: 'Shape timing and fades',
  guide: { section: 'shapes-and-annotations', anchor: 'a-group-s-timing-and-fades' },
  steps: [
    ...shapeGroupSteps,
    settingStep(
      'shape-timing',
      '**Shows at** is the second the group appears, and the field after it, **Shows for**, how many seconds it stays. Change them, or press **Next**.',
      firstGroup,
      (name) => [`Start time of ${name} in seconds`, `Duration of ${name} in seconds`],
    ),
    settingStep(
      'shape-fade-in',
      'Type how many seconds the shapes take to appear in **Fade in**, for example 0.5. It is there while **Entrance** is **Fade**. Then press **Next**.',
      firstGroup,
      (name, world) => (firstGroup(world)?.group.drawOn === undefined ? `Fade-in of ${name} in seconds` : `Entrance of ${name}`),
    ),
    settingStep(
      'shape-fade-out',
      'And in **out**, how many seconds they take to disappear at the end. Then press **Next**.',
      firstGroup,
      (name) => `Fade-out of ${name} in seconds`,
    ),
  ],
  finish:
    'Done: all the shapes in the group appear, fade and disappear together. Play it in the **Preview** to see it. The times are the video\'s own, so the group stays where you put it when you trim a clip.',
}

const drawsOn = (world: WalkthroughWorld) => groupWhere(world, (group) => group.drawOn !== undefined)

/** **Drawing the shapes on** (#1307, batch 9): **Entrance** set to **Draw on**, then how long it takes. */
export const DRAW_ON_WALKTHROUGH: Walkthrough = {
  id: 'shape-draw-on',
  title: 'Draw on',
  guide: { section: 'shapes-and-annotations', anchor: 'drawing-the-shapes-on' },
  steps: [
    ...shapeGroupSteps,
    {
      id: 'choose-draw-on',
      text: 'In the group\'s row, set **Entrance** to **Draw on**.',
      panel: 'timeline',
      target: (world) => {
        const group = firstGroup(world)
        return group === null ? null : inRow(world, group.row, `Entrance of ${group.row}`)
      },
      done: (world) => drawsOn(world) !== null,
    },
    settingStep(
      'draw-on-time',
      '**over** is how many seconds the drawing takes. Change it, or press **Next**.',
      drawsOn,
      (name) => `Draw-on time of ${name} in seconds`,
    ),
  ],
  finish:
    'Done: the shapes are drawn onto the picture as the group appears. Play it in the **Preview** to see it: a border is traced around, and an arrow grows from its tail to its tip.',
}

const isBox = (shape: Shape): boolean => shape.kind === 'rectangle' || shape.kind === 'ellipse'

/** **The shapes in a group** (#1307, batch 9): a second shape in the group, then where a shape sits. */
export const GROUP_SHAPES_WALKTHROUGH: Walkthrough = {
  id: 'group-shapes',
  title: 'Shapes in a group',
  guide: { section: 'shapes-and-annotations', anchor: 'the-shapes-in-a-group' },
  steps: [
    ...shapeGroupSteps,
    ...addShapeSteps(null, (world) => groupWhere(world, (group) => group.shapes.length > 1) !== null),
    settingStep(
      'shape-box',
      'Each shape has fields of its own. A rectangle\'s or an ellipse\'s **Box** is where it sits: **x** and **y** are its left and top edges, **w** and **h** its width and height, each 0 to 1 of the frame. Change them, or press **Next**.',
      (world) => shapeWhere(world, isBox) ?? shapeWhere(world, () => true),
      // A group may hold arrows and badges alone: its first shape's block then.
      (name, world) =>
        shapeWhere(world, isBox) === null
          ? name
          : [
              `Left edge of ${name} (0 to 1)`,
              `Top edge of ${name} (0 to 1)`,
              `Width of ${name} (fraction of frame width)`,
              `Height of ${name} (fraction of frame height)`,
            ],
    ),
  ],
  finish:
    'Done: the shapes in a group appear and disappear together. Each has a **✕** of its own, and one further down the list is drawn over those above it.',
}

/** The first shape with a **Fill**, which an arrow has not, or else the first shape. */
const styledShape = (world: WalkthroughWorld): Subject | null =>
  shapeWhere(world, (shape) => shape.kind !== 'arrow') ?? shapeWhere(world, () => true)

/** **A shape's style** (#1307, batch 9): border, thickness, line and fill, each with **Next**. */
export const SHAPE_STYLE_WALKTHROUGH: Walkthrough = {
  id: 'shape-style',
  title: 'Shape style',
  guide: { section: 'shapes-and-annotations', anchor: 'a-shape-s-style' },
  steps: [
    ...shapeGroupSteps,
    settingStep(
      'shape-border',
      '**Border** is the outline\'s colour, and beside it how solid it is, in %. Change them, or press **Next**.',
      styledShape,
      (name) => [`Border colour of ${name}`, `Border opacity of ${name} (percent)`],
    ),
    settingStep(
      'shape-thickness',
      '**Thickness** is the border\'s, in pixels. 0 means no border. Change it, or press **Next**.',
      styledShape,
      (name) => `Border thickness of ${name} in pixels`,
    ),
    settingStep(
      'shape-line',
      'Choose a **Solid**, **Dashed** or **Dotted** border in **Line**, or press **Next**.',
      styledShape,
      (name) => `Line style of ${name}`,
    ),
    settingStep(
      'shape-fill',
      '**Fill** is the colour inside, and the number beside it how solid that is: 0 % is a clear centre, and 35 % a highlighter. An arrow has none. Change them, or press **Next**.',
      styledShape,
      (name) => [`Fill opacity of ${name} (percent)`, `Fill colour of ${name}`],
    ),
  ],
  finish:
    'Done: that is how a shape looks. The next shape you add to the group takes the style of its last one. A rectangle also has **Corners**, which rounds them.',
}

const arrow = (world: WalkthroughWorld) => shapeWhere(world, (shape) => shape.kind === 'arrow')

/** **Arrows and lines** (#1307, batch 9): an arrow in a group, its two ends, then its heads. */
export const ARROW_WALKTHROUGH: Walkthrough = {
  id: 'arrow',
  title: 'Arrow',
  guide: { section: 'shapes-and-annotations', anchor: 'arrows-and-lines' },
  steps: [
    ...shapeGroupSteps,
    ...addShapeSteps('Arrow', (world) => arrow(world) !== null),
    settingStep(
      'arrow-ends',
      '**Tail** is where the arrow starts and **Tip** where it points: **x** across and **y** down, each 0 to 1 of the frame. Change them, or press **Next**.',
      arrow,
      (name) => [`Tail x of ${name} (0 to 1)`, `Tail y of ${name} (0 to 1)`, `Tip x of ${name} (0 to 1)`, `Tip y of ${name} (0 to 1)`],
    ),
    settingStep(
      'arrow-heads',
      '**Heads** puts a head at the tip, at both ends, or at neither, which makes it a plain line. Choose one, or press **Next**.',
      arrow,
      (name) => `Arrow heads of ${name}`,
    ),
  ],
  finish:
    'Done: the arrow is on the picture. A thicker **Border** gives it a bigger head. A new group starts with an ellipse: its **✕** removes it if you want the arrow alone.',
}

const badge = (world: WalkthroughWorld) => shapeWhere(world, (shape) => shape.kind === 'badge')

/** **Numbered badges** (#1307, batch 9): a badge in a group, where it sits, then its number. */
export const BADGE_WALKTHROUGH: Walkthrough = {
  id: 'badge',
  title: 'Numbered badge',
  guide: { section: 'shapes-and-annotations', anchor: 'numbered-badges' },
  steps: [
    ...shapeGroupSteps,
    ...addShapeSteps('Badge', (world) => badge(world) !== null),
    settingStep(
      'badge-centre',
      '**Centre** is where the badge sits: **x** across and **y** down, each 0 to 1 of the frame. 0.5 and 0.5 is the middle. Change them, or press **Next**.',
      badge,
      (name) => [`Centre X of ${name} (0 to 1)`, `Centre Y of ${name} (0 to 1)`],
    ),
    settingStep(
      'badge-number',
      '**Number** is the number in the badge. Change it, or press **Next**.',
      badge,
      (name) => `Number of ${name}`,
    ),
  ],
  finish:
    'Done: the badge is on the picture. The next one you add takes the next number and the same look. A new group starts with an ellipse: its **✕** removes it if you want the badges alone.',
}

/** The shape editor, open under a group's row (`ShapeEditor.tsx`), and its parts. */
const SHAPE_EDITOR = `${TIMELINE_LIST} .shape-editor`
const SHAPE_TOOLS = `${SHAPE_EDITOR} .shape-editor-tools`
/** The picture the shapes are drawn on, whole. */
const SHAPE_PICTURE: WalkthroughTarget = { selector: `${SHAPE_EDITOR} .frame-editor-frame` }

/** **Editor** on a shape group (#1307, batch 22): a group, then its **Draw shapes…**, passed over once `passed` holds. */
const shapeEditorSteps = (passed: (world: WalkthroughWorld) => boolean): WalkthroughStep[] => {
  const inGroup = (control: string) => (world: WalkthroughWorld) => {
    const group = firstGroup(world)
    return group === null ? null : inRow(world, group.row, control.replace('GROUP', group.row))
  }
  return [
    ...shapeGroupSteps.map((step) => ({ ...step, done: (world: WalkthroughWorld) => passed(world) || step.done(world) })),
    ...editorSteps({
      editor: SHAPE_EDITOR,
      text: 'Click **Draw shapes…**, under the shapes in the group\'s row.',
      panel: 'timeline',
      passed,
      button: inGroup('Draw the shapes of GROUP visually'),
      beside: inGroup('Add a shape to GROUP'),
    }),
  ]
}

/** One of the editor's drawing tools picked, then a shape drawn with it, until `drawn` holds. */
const drawShapeSteps = (drawn: (world: WalkthroughWorld) => boolean, tools: string): WalkthroughStep[] => [
  {
    id: 'pick-tool',
    text: tools,
    panel: 'timeline',
    target: () => ({ selector: SHAPE_TOOLS }),
    remember: (world) => shapeGroupsOf(world.timeline).flatMap(({ id, shapes }) => [id, ...shapes.map((shape) => shape.id)]),
    done: (world) => drawn(world) || world.present({ selector: `${SHAPE_TOOLS} [aria-pressed="true"]:not([aria-label="Select tool"])` }),
  },
  {
    id: 'draw-shape',
    text:
      'Drag on the picture, from one corner of the shape to the opposite one. ' +
      'An arrow goes from its tail to its tip, and a badge takes one click.',
    panel: 'timeline',
    target: () => SHAPE_PICTURE,
    done: drawn,
  },
]

/** Whether a group that was there while the tool was being picked has a shape that was not. */
const shapeDrawn = (world: WalkthroughWorld): boolean =>
  shapeGroupsOf(world.timeline).some(
    ({ id, shapes }) => world.remembered.has(id) && shapes.some((shape) => !world.remembered.has(shape.id)),
  )

/** **Drawing shapes on the picture** (#1307, batch 22): a group's **Draw shapes…**, a tool, then a drag. */
export const DRAW_SHAPES_WALKTHROUGH: Walkthrough = {
  id: 'draw-shapes',
  title: 'Drawing shapes',
  guide: { section: 'shapes-and-annotations', anchor: 'drawing-shapes-on-the-picture' },
  steps: [
    ...shapeEditorSteps(shapeDrawn),
    ...drawShapeSteps(shapeDrawn, 'Click a tool: **Rectangle**, **Ellipse**, **Arrow** or **Badge**.'),
  ],
  finish:
    'Done: the shape is in the group, with fields of its own in the row. The tool is back on **Select**, so drag the shape to move it, or a handle to resize it. **Undo** takes it away.',
}

const orderShapesStep: WalkthroughStep = {
  id: 'order-shapes',
  text:
    '**Bring forward** and **Send backward** move the selected shape past the one next to it, so you choose which covers the other. ' +
    'One that cannot go further is grey. Press them, or press **Next**.',
  panel: 'timeline',
  next: true,
  target: () => {
    const inBar = (text: string): WalkthroughTarget => ({ selector: `${SHAPE_EDITOR} .shape-editor-style button`, text })
    return allOf(inBar('Bring forward'), [inBar('Send backward')])
  },
  done: () => true,
}
const orderPassed = (world: WalkthroughWorld): boolean => isStepDone(orderShapesStep, world)

/**
 * **Styling and ordering shapes in the editor** (#1307, batch 22): the
 * editor, a second shape when no group has two, since one alone has no
 * order, then a shape selected and the style bar's two halves.
 */
export const STYLE_IN_EDITOR_WALKTHROUGH: Walkthrough = {
  id: 'style-in-editor',
  title: 'Styling shapes',
  guide: { section: 'shapes-and-annotations', anchor: 'styling-and-ordering-shapes-in-the-editor' },
  steps: [
    ...shapeEditorSteps(orderPassed),
    ...drawShapeSteps(
      (world) => orderPassed(world) || (firstGroup(world)?.group.shapes.length ?? 0) > 1,
      'Draw a second shape, to put one over the other. Click **Rectangle**, **Ellipse**, **Arrow** or **Badge**.',
    ),
    {
      id: 'select-shape',
      text: 'Click a shape on the picture to select it. Hold **Shift** and click another to select both.',
      panel: 'timeline',
      target: () => SHAPE_PICTURE,
      done: (world) => orderPassed(world) || world.present({ selector: `${SHAPE_EDITOR} [data-selected="true"]` }),
    },
    {
      id: 'style-shapes',
      text: 'This bar styles every selected shape at once: **Border**, **Thickness**, **Line**, **Fill** and more. Change any of them, or press **Next**.',
      panel: 'timeline',
      next: true,
      target: () => ({ selector: `${SHAPE_EDITOR} .shape-editor-style` }),
      done: () => true,
    },
    orderShapesStep,
  ],
  finish:
    'Done: the row lists the shapes in their order, and one further down is drawn over those above it. The next shape you draw takes the style of the last one you changed. **Undo** takes back one change at a time.',
}

/** A settings step on the project's one progress bar, whose row is under the list's header, in no section. */
const barStep = (id: string, text: string, controls: FieldNames): WalkthroughStep => ({
  id,
  text,
  panel: 'timeline',
  next: true,
  target: () => inList(controls),
  done: (world) => world.timeline.progressBar !== undefined,
})

/** **Progress bar** (#1307, batch 9): **Add ▾** › **Progress bar**, then its look. */
export const PROGRESS_BAR_WALKTHROUGH: Walkthrough = {
  id: 'progress-bar',
  title: 'Progress bar',
  guide: { section: 'shapes-and-annotations', anchor: 'progress-bar' },
  steps: [
    ...pictureSteps,
    ...addMenuSteps('Progress bar', (world) => world.timeline.progressBar !== undefined),
    barStep(
      'bar-position',
      'The bar has a row of its own under the buttons. **Position** puts it at the **Bottom** or the **Top** of the picture, and **Thickness** is a share of its height. Change them, or press **Next**.',
      ['Progress bar position', 'Progress bar thickness (percent of frame height)'],
    ),
    barStep(
      'bar-colour',
      '**Colour** is the part already played, and **Track**, beside it, the part still to play. Change them, or press **Next**.',
      ['Progress bar colour', 'Progress bar track colour'],
    ),
  ],
  finish:
    'Done: the bar fills as the video plays. Play it in the **Preview** to see it. With chapter markers in the project, **Chapter ticks** cuts a small gap in the bar at each. The row\'s **✕** removes the bar.',
}

/** The page's walkthroughs. */
export const SHAPES_AND_ANNOTATIONS_WALKTHROUGHS: readonly Walkthrough[] = [
  SHAPE_GROUP_WALKTHROUGH,
  SHAPE_TIMING_WALKTHROUGH,
  DRAW_ON_WALKTHROUGH,
  GROUP_SHAPES_WALKTHROUGH,
  SHAPE_STYLE_WALKTHROUGH,
  ARROW_WALKTHROUGH,
  BADGE_WALKTHROUGH,
  DRAW_SHAPES_WALKTHROUGH,
  STYLE_IN_EDITOR_WALKTHROUGH,
  PROGRESS_BAR_WALKTHROUGH,
]
