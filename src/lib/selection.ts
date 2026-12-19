import type { SettingsElementKind } from './settingsClipboard'
import { audioTracksOf, shapeGroupsOf, textsOf, videoOverlaysOf } from './timeline'
import type { TimelineState } from './timeline'
import type { BlockKind } from './trackLayout'

/**
 * The app's one selection (#1139, step 4 of the customer's #1135): the
 * element the Timeline, the Timeline List and the visual editors agree is
 * "selected", named by its kind and its id. The kinds are the ones Copy and
 * Paste settings already name (`SettingsElementKind`), since those are the
 * timeline's elements with settings of their own.
 *
 * Session state, held by `App` above the panels: never part of a project,
 * a project file or the autosave snapshot, and never an undo step.
 *
 * Several elements can be selected at once (#1145, step 1): the app holds
 * a list, `Selections` below, whose last item is the element clicked last
 * without Shift. That one is the *anchor* a Shift-click ranges from, and
 * the one the views scroll to and the visual editors and the Inspector
 * treat as "the" selection while it is the only one.
 */
export interface Selection {
  kind: SettingsElementKind
  id: string
}

/** The element a graphical Timeline block stands for (#1137's block kinds). */
const BLOCK_SELECTION_KINDS: Readonly<Record<BlockKind, SettingsElementKind>> = {
  video: 'entry',
  image: 'entry',
  slate: 'entry',
  text: 'text',
  shapes: 'shape-group',
  'video-overlay': 'video-overlay',
  'image-overlay': 'video-overlay',
  audio: 'audio-track',
}

/** The selection a click on a Timeline block makes. */
export function selectionOfBlock(kind: BlockKind, id: string): Selection {
  return { kind: BLOCK_SELECTION_KINDS[kind], id }
}

/** Whether two selections name the same element (or are both empty). */
export function sameSelection(a: Selection | null, b: Selection | null): boolean {
  if (a === null || b === null) return a === b
  return a.kind === b.kind && a.id === b.id
}

/**
 * Whether the selected element is still on the timeline. A selection whose
 * element has gone (removed, undone away, or a different project opened)
 * is cleared, so nothing goes on pointing at it.
 */
export function selectionExists(timeline: TimelineState, selection: Selection): boolean {
  const { id } = selection
  switch (selection.kind) {
    case 'entry':
      return timeline.entries.some((entry) => entry.id === id)
    case 'audio-track':
      return audioTracksOf(timeline).some((track) => track.id === id)
    case 'video-overlay':
      return videoOverlaysOf(timeline).some((overlay) => overlay.id === id)
    case 'text':
      return textsOf(timeline).some((text) => text.id === id)
    case 'shape-group':
      return shapeGroupsOf(timeline).some((group) => group.id === id)
  }
}

/**
 * Every selected element (#1145), in the order they were added, the anchor
 * last. Empty when nothing is selected. Never holds one element twice.
 */
export type Selections = readonly Selection[]

/** The anchor: the element clicked last without Shift, or null when none. */
export function anchorOf(selections: Selections): Selection | null {
  return selections.length === 0 ? null : selections[selections.length - 1]
}

/** Whether the element is among the selected ones. */
export function isSelected(selections: Selections, element: Selection): boolean {
  return selections.some((each) => sameSelection(each, element))
}

/**
 * Ctrl/Cmd-click (#1145): the element leaves the selection if it was in it,
 * and otherwise joins it as the new anchor. Taking the anchor out leaves
 * the element added before it as the anchor.
 */
export function toggledSelection(selections: Selections, element: Selection): Selections {
  return isSelected(selections, element)
    ? selections.filter((each) => !sameSelection(each, element))
    : [...selections, element]
}

/**
 * Shift-click (#1145): the elements from the anchor to the clicked one, both
 * included, in `order`, the run of elements the click ranges over (one
 * Timeline track's blocks by start, or one Timeline List section's rows).
 * The range replaces the selection and the anchor stays the anchor, so a
 * second Shift-click ranges from the same place. When there is no anchor,
 * or it is not in `order` (another track, another section), the click
 * selects the clicked element alone, as a plain click does.
 */
export function rangeSelection(selections: Selections, order: Selections, element: Selection): Selections {
  const anchor = anchorOf(selections)
  const from = anchor === null ? -1 : order.findIndex((each) => sameSelection(each, anchor))
  const to = order.findIndex((each) => sameSelection(each, element))
  if (from === -1 || to === -1 || anchor === null) return [element]
  const range = order.slice(Math.min(from, to), Math.max(from, to) + 1)
  return [...range.filter((each) => !sameSelection(each, anchor)), anchor]
}

/** A box on screen, in px: a marquee's or a block's (#1145, step 2). */
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** The box two corners span, whichever way the pointer went. */
export function boxBetween(x0: number, y0: number, x1: number, y1: number): Box {
  return { left: Math.min(x0, x1), top: Math.min(y0, y1), right: Math.max(x0, x1), bottom: Math.max(y0, y1) }
}

/**
 * The elements a marquee touches (#1145, step 2): every block whose box
 * overlaps the marquee's by any area, ordered left to right (top to bottom
 * where two start at one x). A block it only grazes along an edge is not
 * touched, so a marquee drawn in the gap between two lanes takes neither.
 */
export function marqueeHits(marquee: Box, blocks: readonly { selection: Selection; box: Box }[]): Selections {
  return blocks
    .filter(({ box }) => box.left < marquee.right && box.right > marquee.left && box.top < marquee.bottom && box.bottom > marquee.top)
    .sort((a, b) => a.box.left - b.box.left || a.box.top - b.box.top)
    .map(({ selection }) => selection)
}

/**
 * The selection while a marquee is drawn (#1145, step 2): what it touches,
 * or, when the press held Ctrl/Cmd or Shift (`additive`), the selection the
 * press started with plus what it touches. The last element touched is the
 * anchor, so a Shift-click afterwards ranges from it; an additive marquee
 * that touches nothing new keeps the anchor it started with.
 */
export function marqueeSelection(before: Selections, hits: Selections, additive: boolean): Selections {
  if (!additive) return hits
  return [...before, ...hits.filter((each) => !isSelected(before, each))]
}

/** Whether two selections hold the same elements in the same order. */
export function sameSelections(a: Selections, b: Selections): boolean {
  return a.length === b.length && a.every((each, at) => sameSelection(each, b[at]))
}
