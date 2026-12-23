import { sharedSettingsGroups } from '../sharedSettings'
import type { SelectedElement } from '../sharedSettings'
import { allOf, isStepDone } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughWorld } from './engine'
import { anyElementSteps, blockOf, elementsOn, pictureSteps, twoClipsSteps } from './sequences'

/**
 * The walkthroughs of the guide's **Inspector** page (`inspector.md`, #1307,
 * batch 21). Any kind of element will do for all of them, since the
 * Inspector shows every kind.
 */

/** `steps`, all passed over once the settings step `last` is. */
const until = (last: WalkthroughStep, steps: readonly WalkthroughStep[]): WalkthroughStep[] =>
  steps.map((step) => ({ ...step, done: (world: WalkthroughWorld) => isStepDone(last, world) || step.done(world) }))

/**
 * One element open in the Inspector: a double-click on its block, which
 * selects it and opens the Inspector on it (#1140). `done` is what the
 * walkthrough needs of the two.
 */
const inspectElementStep = (done: (world: WalkthroughWorld) => boolean): WalkthroughStep => ({
  id: 'inspect-element',
  text: 'Double-click a block in the **Timeline**. That selects it and opens the **Inspector** on it.',
  panel: 'tracks',
  target: (world) => blockOf(world.selection?.id ?? elementsOn(world.timeline)[0]?.id),
  done,
})

/** **Opening the Inspector**: an element, a clip when there is none, then a double-click on its block. */
export const OPEN_INSPECTOR_WALKTHROUGH: Walkthrough = {
  id: 'open-inspector',
  title: 'Opening the Inspector',
  guide: { section: 'inspector', anchor: 'opening-the-inspector' },
  steps: [...anyElementSteps, inspectElementStep((world) => world.selections.length === 1 && world.panelShowing('inspector'))],
  finish:
    'Done: the **Inspector** shows the settings of the element you selected. While it is open, one click on another block shows that one\'s. **View ▾** › **Inspector** opens it too.',
}

/** The line under the Inspector's heading: an element's **Name**, or a text overlay's **Content** (#1190). */
const nameStep: WalkthroughStep = {
  id: 'edit-name',
  text:
    'Type a new **Name** and press **Enter**, or leave it as it is, then press **Next**. ' +
    'A text overlay has its words here instead, under **Content**.',
  panel: 'inspector',
  next: true,
  target: () => ({ selector: 'section.inspector .inspector-identity' }),
  done: () => true,
}

/** **The Name and Content fields**: an element in the Inspector, then the field, with **Next**. */
export const INSPECTOR_NAME_WALKTHROUGH: Walkthrough = {
  id: 'inspector-name',
  title: 'Name and Content',
  guide: { section: 'inspector', anchor: 'the-name-and-content-fields' },
  // Whether the Inspector shows is the name step's own panel to ask for.
  steps: [...until(nameStep, [...anyElementSteps, inspectElementStep((world) => world.selections.length === 1)]), nameStep],
  finish:
    'Done: a new name, or new words, show on the element\'s block in the **Timeline** and in its row in the **Timeline List** too. A clip in the **Media library** keeps its own name. **Undo** takes the change back.',
}

/** Whether the Inspector shows these elements' settings together: two or more that have some in common. */
const shareSettings = (elements: readonly SelectedElement[]): boolean =>
  elements.length >= 2 && sharedSettingsGroups(elements).length > 0

/** Two elements to select together, the one selected already first, or null when no two have a setting in common. */
function pairToSelect(world: WalkthroughWorld): [SelectedElement, SelectedElement] | null {
  const elements = elementsOn(world.timeline)
  const anchor = elements.filter(({ id }) => id === world.selection?.id)
  for (const first of [...anchor, ...elements]) {
    const second = elements.find((each) => each.id !== first.id && shareSettings([first, each]))
    if (second !== undefined) return [first, second]
  }
  return null
}
const hasPair = (world: WalkthroughWorld): boolean => pairToSelect(world) !== null

const selectSeveralStep: WalkthroughStep = {
  id: 'select-several',
  text:
    'Click a block in the **Timeline**, then hold **Ctrl** (**Cmd** on a Mac) and click another one of the same kind, ' +
    'such as a second clip. Both are then selected.',
  panel: 'tracks',
  target: (world) => {
    const pair = pairToSelect(world)?.flatMap(({ id }) => blockOf(id) ?? [])
    return pair === undefined ? null : allOf(pair[0], pair.slice(1))
  },
  done: (world) => shareSettings(elementsOn(world.timeline).filter(({ id }) => world.selections.some((each) => each.id === id))),
}

/** All the settings the selected elements share, under how many there are, so the bubble covers none of them. */
const setSeveralStep: WalkthroughStep = {
  id: 'set-several',
  text:
    'These are the settings the selected elements have in common. Change one, or leave them as they are, then press **Next**. ' +
    'A field that reads “Mixed” differs between them.',
  panel: 'inspector',
  next: true,
  target: () => ({ selector: 'section.inspector .inspector-element' }),
  done: () => true,
}

/** **Several elements at once**: two elements that share settings, both selected, then a setting they share, with **Next**. */
export const INSPECT_SEVERAL_WALKTHROUGH: Walkthrough = {
  id: 'inspect-several',
  title: 'Several elements',
  guide: { section: 'inspector', anchor: 'several-elements-at-once' },
  steps: [
    ...until(setSeveralStep, [
      ...pictureSteps.map((step) => ({ ...step, done: (world: WalkthroughWorld) => hasPair(world) || step.done(world) })),
      ...twoClipsSteps(() => false, hasPair),
      selectSeveralStep,
    ]),
    setSeveralStep,
  ],
  finish:
    'Done: a setting changed here changes on every selected element, and one **Undo** takes it back on all of them. Each keeps its other settings.',
}

/** The page's walkthroughs. */
export const INSPECTOR_WALKTHROUGHS: readonly Walkthrough[] = [
  OPEN_INSPECTOR_WALKTHROUGH,
  INSPECTOR_NAME_WALKTHROUGH,
  INSPECT_SEVERAL_WALKTHROUGH,
]
