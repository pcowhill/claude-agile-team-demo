import { clipFileName } from '../mediaLibrary'
import { isGapEntry, isSlateEntry, isStillEntry } from '../timeline'
import type { TimelineEntry } from '../timeline'
import { isStepDone } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'
import {
  addMenuSteps,
  clipOnTimelineSteps,
  inList,
  inListUnfolded,
  rowMenuSteps,
  rowMenuTarget,
  TIMELINE_LIST,
  twoClipsSteps,
} from './sequences'

/** The walkthroughs of the guide's **Timeline List** page (`timeline.md`). */

/** The rows of the Sequence whose entry `accepts`, as the list names them (`Timeline.tsx`): "<name> at position <n>". */
const rowsOf = (world: WalkthroughWorld, accepts: (entry: TimelineEntry) => boolean): string[] =>
  world.timeline.entries.flatMap((entry, index) => (accepts(entry) ? [`${entry.name} at position ${index + 1}`] : []))

const isVideo = (entry: TimelineEntry): boolean => !isStillEntry(entry)
const firstVideoRow = (world: WalkthroughWorld): string | null => rowsOf(world, isVideo)[0] ?? null

/** **Selecting an element** (#1307, batch 8): a clip on the timeline, then a click on its row's name. Any element selected will do. */
export const SELECT_ROW_WALKTHROUGH: Walkthrough = {
  id: 'select-row',
  title: 'Selecting',
  guide: { section: 'timeline', anchor: 'selecting-an-element' },
  steps: [
    ...clipOnTimelineSteps,
    {
      id: 'select-row',
      text: 'Click the clip\'s row in the **Timeline List**, on its name.',
      panel: 'timeline',
      target: (world) => {
        const clip = world.timeline.entries.find(isVideo)
        if (clip === undefined) return null
        return inListUnfolded(world, { selector: `${TIMELINE_LIST} .timeline-entry-main > .timeline-name`, text: clip.name })
      },
      done: (world) => world.selection !== null,
    },
  ],
  finish:
    'Done: the row is outlined, and an open **Inspector** shows its settings. Hold **Ctrl** (**Cmd** on a Mac) and click another row to select both. **Shift** and a click selects every row between.',
}

/**
 * Whether two entries side by side show the same part of the same clip.
 * That is what Duplicate leaves, and the same clip added twice reads the
 * same.
 */
function hasDuplicate(world: WalkthroughWorld): boolean {
  const entries = world.timeline.entries
  return entries.some((entry, index) => {
    const next = entries[index + 1]
    return (
      next !== undefined &&
      isVideo(entry) &&
      entry.clipId === next.clipId &&
      entry.inPoint === next.inPoint &&
      entry.outPoint === next.outPoint
    )
  })
}

/** **Duplicate** (#1307, batch 8): a clip on the timeline, then its **⋯** › **Duplicate**. */
export const DUPLICATE_WALKTHROUGH: Walkthrough = {
  id: 'duplicate',
  title: 'Duplicate',
  guide: { section: 'timeline', anchor: 'duplicate' },
  steps: [...clipOnTimelineSteps, ...rowMenuSteps(firstVideoRow, 'Duplicate', hasDuplicate)],
  finish:
    'Done: the copy comes right after the clip, with the same trim, sound, picture settings and effects. Changing one leaves the other as it is. **Undo** takes the copy away.',
}

/** The name's field on a Sequence row, open. */
const NAME_FIELD: WalkthroughTarget = { selector: `${TIMELINE_LIST} .timeline-entry-main > .clip-name-field` }
/**
 * Whether a clip on the timeline has a name of its own: one that no clip in
 * the library has now, nor had as a file. Renaming a clip in the library
 * leaves its entries the old name, which is not a rename of theirs (#1354).
 */
const hasRenamedClip = (world: WalkthroughWorld): boolean =>
  world.timeline.entries.some((entry) => isVideo(entry) && !world.library.some((clip) => clip.name === entry.name || clipFileName(clip) === entry.name))

/** **Rename…** (#1307, batch 8): a clip on the timeline, its **⋯** › **Rename…**, then a new name in the field. */
export const RENAME_WALKTHROUGH: Walkthrough = {
  id: 'rename-row',
  title: 'Rename',
  guide: { section: 'timeline', anchor: 'rename' },
  steps: [
    ...clipOnTimelineSteps,
    ...rowMenuSteps(firstVideoRow, 'Rename…', (world) => hasRenamedClip(world) || world.present(NAME_FIELD)),
    {
      id: 'type-name',
      text: 'Type the new name, then press **Enter**. **Esc** keeps the old one.',
      panel: 'timeline',
      target: () => NAME_FIELD,
      done: hasRenamedClip,
    },
  ],
  finish:
    'Done: the clip has its new name on the timeline. The clip in the **Media library** keeps its own. A double-click on a row\'s name opens the same field.',
}

/** The rows a copy can come from and go to: every clip and photo. A slate and a gap hold no settings to copy. */
const settingsRows = (world: WalkthroughWorld): string[] => rowsOf(world, (entry) => !isSlateEntry(entry))
/** The checklist either paste opens, whole: the bubble then keeps off its buttons too. */
const PASTE_DIALOG: WalkthroughTarget = { selector: '.paste-settings-dialog' }

/**
 * Copying, then pasting (#1307, batch 8), each done with **Next**: what is
 * copied is not in the project, and a paste cannot be told from two clips
 * set up alike. Each step points at a row's **⋯**, at its item while the
 * menu is open, and at the dialog once the paste opens one.
 */
const settingsStep = (id: string, text: string, item: string, row: number): WalkthroughStep => ({
  id,
  text,
  panel: 'timeline',
  next: true,
  target: (world) => {
    if (world.present(PASTE_DIALOG)) return PASTE_DIALOG
    const position = settingsRows(world)[row]
    return position === undefined ? null : rowMenuTarget(world, position, item)
  },
  done: () => true,
})

/** Two rows to copy between, until `last`, the paste, is passed; then the copy and the paste. */
function copyAndPasteSteps(last: WalkthroughStep): WalkthroughStep[] {
  return [
    ...clipOnTimelineSteps,
    ...twoClipsSteps(() => false).map((step) => ({
      ...step,
      done: (world: WalkthroughWorld) => isStepDone(last, world) || settingsRows(world).length >= 2,
    })),
    settingsStep(
      'copy-settings',
      'On the first clip\'s row, open **⋯** and choose **Copy settings**. That remembers how the clip is set up: its colour, crop, volume, fades and so on. Then press **Next**.',
      'Copy settings',
      0,
    ),
    last,
  ]
}

/** **Copy settings and Paste settings** (#1307, batch 8): from the first clip's row to the next one's. */
export const PASTE_SETTINGS_WALKTHROUGH: Walkthrough = {
  id: 'paste-settings',
  title: 'Copy and paste settings',
  guide: { section: 'timeline', anchor: 'copy-settings-and-paste-settings' },
  steps: copyAndPasteSteps(
    settingsStep(
      'paste-settings',
      'On the next clip\'s row, open **⋯** and choose **Paste settings**, which is there once something is copied. Uncheck whatever should stay as it is, and press **Apply**. Then press **Next**.',
      'Paste settings',
      1,
    ),
  ),
  finish:
    'Done: the settings you left checked are now the same on both. The second clip keeps its own trim and its place. One **Undo** takes the whole paste back.',
}

/** **Paste settings to all…** (#1307, batch 8): the same copy, then every row at once. */
export const PASTE_TO_ALL_WALKTHROUGH: Walkthrough = {
  id: 'paste-settings-to-all',
  title: 'Paste settings to all',
  guide: { section: 'timeline', anchor: 'paste-settings-to-all' },
  steps: copyAndPasteSteps(
    settingsStep(
      'paste-to-all',
      'Open the same **⋯** again, choose **Paste settings to all…**, and uncheck the settings to leave out and the rows to leave alone. Press **Paste**, then **Next**.',
      'Paste settings to all…',
      0,
    ),
  ),
  finish:
    'Done: every row you left checked now has those settings. Each is still its own, so changing one changes no other. One **Undo** takes the whole paste back.',
}

/** The sequence's first gap, by its row's name, or null. */
const firstGap = (world: WalkthroughWorld): { id: string; position: string } | null => {
  const index = world.timeline.entries.findIndex(isGapEntry)
  if (index < 0) return null
  const gap = world.timeline.entries[index]
  return { id: gap.id, position: `${gap.name} at position ${index + 1}` }
}

/** **Gaps** (#1307, batch 8): a clip on the timeline, **Add ▾** › **Gap**, then how long it lasts, with **Next**. */
export const GAP_WALKTHROUGH: Walkthrough = {
  id: 'gap',
  title: 'Gap',
  guide: { section: 'timeline', anchor: 'gaps' },
  steps: [
    ...clipOnTimelineSteps,
    ...addMenuSteps('Gap', (world) => firstGap(world) !== null),
    {
      id: 'gap-length',
      text: 'The gap is where the playhead was. **Lasts** is how many seconds of black it leaves. Change it, or press **Next**.',
      panel: 'timeline',
      next: true,
      subject: (world) => firstGap(world)?.id ?? null,
      target: (world) => {
        const gap = firstGap(world)
        return gap === null ? null : inListUnfolded(world, inList(`Duration of ${gap.position} in seconds`), gap.position)
      },
      done: (world) => firstGap(world) !== null,
    },
  ],
  finish:
    'Done: the video is black for that long, and the clips after the gap play later. **↑** and **↓** move the gap, and its **✕** closes it again.',
}

/** The page's walkthroughs. */
export const TIMELINE_LIST_WALKTHROUGHS: readonly Walkthrough[] = [
  SELECT_ROW_WALKTHROUGH,
  DUPLICATE_WALKTHROUGH,
  PASTE_SETTINGS_WALKTHROUGH,
  PASTE_TO_ALL_WALKTHROUGH,
  RENAME_WALKTHROUGH,
  GAP_WALKTHROUGH,
]
