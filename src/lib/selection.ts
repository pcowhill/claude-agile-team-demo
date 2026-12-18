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
 * a project file or the autosave snapshot, and never an undo step. One
 * element at a time; several come with #1145.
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
