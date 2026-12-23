import { entryStartTime, splitTargetAt } from '../playback'
import { audioTracksOf, entryOutputDuration, isStillEntry, remapsOf, shapeGroupsOf, textsOf, videoOverlaysOf } from '../timeline'
import type { TimelineState } from '../timeline'
import { isStepDone, panelTabTarget, VIEW_MENU_TARGET } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'
import {
  clipInLibrarySteps,
  clipOnTimelineSteps,
  hasSplitClip,
  playheadSteps,
  quoted,
  soundOnTimelineSteps,
  videoEntries,
} from './sequences'

/** The walkthroughs of the guide's **Timeline** page (`graphical-timeline.md`). */

/** An element's block on the Timeline, or a part of it. */
const blockOf = (id: string | undefined, part = ''): WalkthroughTarget | null =>
  id === undefined ? null : { selector: `.track-timeline .tt-block[data-id=${quoted(id)}]${part}` }
const RIGHT_EDGE = ' > .tt-edge-end'

/**
 * A drag, done with **Next** (#1307, batch 7). Where a block or an edge was
 * before is not in the project, so a drag cannot be told from a clip that
 * was trimmed or a sound that was moved before the walkthrough began.
 */
const dragStep = (
  id: string,
  text: string,
  target: (world: WalkthroughWorld) => WalkthroughTarget | null,
  panel: 'tracks' | 'library' = 'tracks',
): WalkthroughStep => ({ id, text, panel, next: true, target, done: () => true })

/** **Selecting** (#1307, batch 7): a clip on the timeline, then a click on its block. Any element selected will do. */
export const SELECT_WALKTHROUGH: Walkthrough = {
  id: 'select',
  title: 'Selecting',
  guide: { section: 'graphical-timeline', anchor: 'selecting' },
  steps: [
    ...clipOnTimelineSteps,
    {
      id: 'select-block',
      text: 'Click the clip\'s block in the **Timeline**.',
      panel: 'tracks',
      target: (world) => blockOf(videoEntries(world.timeline)[0]?.id),
      done: (world) => world.selection !== null,
    },
  ],
  finish:
    'Done: the white ring shows what is selected, and an open **Inspector** shows its settings. Hold **Ctrl** (**Cmd** on a Mac) and click to select several, or drag a box over them from an empty part of a track. A click on an empty part clears the selection.',
}

/**
 * **Dragging blocks** (#1307, batch 7), on a sound: its block starts where
 * it is let go, while a single clip on the Video track has no other clip to
 * change places with. The last bubble says what the Video track does.
 */
export const DRAG_BLOCK_WALKTHROUGH: Walkthrough = {
  id: 'drag-block',
  title: 'Dragging blocks',
  guide: { section: 'graphical-timeline', anchor: 'dragging-blocks' },
  steps: [
    ...soundOnTimelineSteps,
    dragStep(
      'drag-block',
      'Drag the sound\'s block along the **Audio** track: to the right to start it later, to the left to start it earlier. Let go where you want it, then press **Next**.',
      (world) => blockOf(audioTracksOf(world.timeline)[0]?.id),
    ),
  ],
  finish:
    'Done: the sound starts where you let go. Text, shapes and overlays move the same way. On the **Video** track, dragging a block changes the order of the clips, and a yellow bar shows where it will go.',
}

/** **Dragging edges** (#1307, batch 7): a clip on the timeline, then its right edge. */
export const DRAG_EDGE_WALKTHROUGH: Walkthrough = {
  id: 'drag-edge',
  title: 'Dragging edges',
  guide: { section: 'graphical-timeline', anchor: 'dragging-edges' },
  steps: [
    ...clipOnTimelineSteps,
    dragStep(
      'drag-edge',
      'Drag the clip\'s right edge to the left, to end it sooner. A label in the block says how long it is now. Let go where you want it, then press **Next**.',
      (world) => blockOf(videoEntries(world.timeline)[0]?.id, RIGHT_EDGE),
    ),
  ],
  finish:
    'Done: the clip ends where you let go, and any clips after it have closed up. Its left edge trims its start, and every other block\'s edges change how long it lasts. **Esc** while you hold an edge puts it back.',
}

const dropStep = dragStep(
  'drop-clip',
  'Drag the clip by its name onto the **Video** track of the **Timeline**. A yellow bar shows where it will go. Let go there, then press **Next**.',
  (world) => {
    const clip = world.library.find((each) => each.kind === 'video')
    return clip === undefined ? null : { selector: '.library-panel .clip-name', text: clip.name }
  },
  'library',
)

/**
 * **Dropping clips from the Media library** (#1307, batch 7): the Clip
 * opening up to the clip in the library, since dropping it is what puts it
 * on the timeline here. It points at the clip's name, which is what the
 * user takes hold of.
 *
 * The drag needs two panels in view, and a step's `panel` names only the
 * one its control is in, so the Timeline has a step of its own, done while
 * it shows. The Timeline List shares its stack in the default layout, and
 * the text walkthroughs leave that in front.
 */
export const DROP_CLIP_WALKTHROUGH: Walkthrough = {
  id: 'drop-clip',
  title: 'Dropping clips',
  guide: { section: 'graphical-timeline', anchor: 'dropping-clips-from-the-media-library' },
  steps: [
    ...clipInLibrarySteps,
    {
      id: 'show-timeline',
      text: 'The clip goes on the **Timeline**, so bring that into view: click its tab, or choose **View ▾** › **Timeline** if it is closed.',
      target: (world) => (world.panelOpen('tracks') ? panelTabTarget('tracks') : VIEW_MENU_TARGET),
      done: (world) => isStepDone(dropStep, world) || world.panelShowing('tracks'),
    },
    dropStep,
  ],
  finish:
    'Done: the clip joins the video where the bar stood. Dropped on **Overlays** it becomes an overlay instead, and a sound goes on the **Audio** track. **Undo** takes a drop back.',
}

/** The Timeline's **Snap**, and the same button while it is on. */
const SNAP: WalkthroughTarget = { selector: '.track-timeline .tt-corner > button', text: 'Snap' }
const SNAP_ON: WalkthroughTarget = { ...SNAP, selector: `${SNAP.selector}[aria-pressed="true"]` }

/** The trimmed clip that ends at the playhead, which is what a snap to it leaves, or null. */
function clipEndingAtPlayhead(world: WalkthroughWorld): string | null {
  const { timeline, playhead } = world
  const at = timeline.entries.findIndex(
    (entry, index) =>
      !isStillEntry(entry) &&
      entry.outPoint < entry.duration &&
      Math.abs(entryStartTime(timeline, index) + entryOutputDuration(entry, remapsOf(timeline)) - playhead) < 0.001,
  )
  return at < 0 ? null : timeline.entries[at].id
}

const snapStep = dragStep(
  'snap-edge',
  'Drag the clip\'s right edge slowly towards the red playhead line. Close to it, the edge jumps onto it, and a yellow line shows. Let go there, then press **Next**.',
  (world) => blockOf(splitTargetAt(world.timeline, world.playhead)?.entryId ?? clipEndingAtPlayhead(world) ?? undefined, RIGHT_EDGE),
)

/**
 * **Snapping** (#1307, batch 7): a clip, **Snap** on, the playhead moved
 * into the clip for something to snap to, then the clip's right edge
 * dragged to it. The snapped edge leaves the playhead at the clip's end,
 * where it is no longer inside it, so that counts for the Playhead step.
 */
export const SNAP_WALKTHROUGH: Walkthrough = {
  id: 'snap',
  title: 'Snapping',
  guide: { section: 'graphical-timeline', anchor: 'snapping' },
  steps: [
    ...clipOnTimelineSteps,
    {
      id: 'snap-on',
      text: 'Turn **Snap** on, at the top left of the **Timeline**. It is lit while it is on.',
      panel: 'tracks',
      target: () => SNAP,
      done: (world) => isStepDone(snapStep, world) || world.present(SNAP_ON),
    },
    ...playheadSteps('tracks', (world) => isStepDone(snapStep, world) || clipEndingAtPlayhead(world) !== null),
    snapStep,
  ],
  finish:
    'Done: the clip ends exactly at the playhead. Blocks and edges snap to each other, to chapter markers and to the start and end of the video too. Hold **Alt** while you drag to place one freely.',
}

/**
 * **Splitting at the playhead** on the Timeline (#1307, batch 1): the
 * opening, the playhead into the clip from the Timeline's ruler, then the
 * Timeline's **Split**.
 */
export const TIMELINE_SPLIT_WALKTHROUGH: Walkthrough = {
  id: 'timeline-split',
  title: 'Split on the Timeline',
  guide: { section: 'graphical-timeline', anchor: 'splitting-at-the-playhead' },
  steps: [
    ...clipOnTimelineSteps,
    ...playheadSteps('tracks', hasSplitClip),
    {
      id: 'press-split',
      text: 'Press **Split**, at the top left of the **Timeline**. The **S** key does the same.',
      panel: 'tracks',
      target: () => ({ selector: '.track-timeline [data-testid="tt-split"]' }),
      done: hasSplitClip,
    },
  ],
  finish:
    'Done: the clip is cut in two at the playhead, each part a block of its own on the **Timeline**. **Undo** takes the cut back.',
}

/** The id of every element on the timeline, each of which has a block. */
const elementIds = (timeline: TimelineState): string[] =>
  [
    ...timeline.entries,
    ...videoOverlaysOf(timeline),
    ...textsOf(timeline),
    ...shapeGroupsOf(timeline),
    ...audioTracksOf(timeline),
  ].map((element) => element.id)

/** Whether an element that was there while `removeStep` showed is gone. Undo puts it back under the same id. */
function elementRemoved(world: WalkthroughWorld): boolean {
  const ids = new Set(elementIds(world.timeline))
  return [...world.remembered].some((id) => !ids.has(id))
}

/**
 * One step for the click and the key: **Delete** works only while the focus
 * is in the Timeline, and an element selected before the walkthrough began,
 * or in another panel, has left it elsewhere.
 */
const removeStep: WalkthroughStep = {
  id: 'remove-element',
  text: 'Click a block in the **Timeline** that you want to take out, then press **Delete** or **Backspace** on your keyboard. **Undo** puts it back.',
  panel: 'tracks',
  target: (world) => blockOf(world.selection?.id ?? elementIds(world.timeline)[0]),
  remember: (world) => elementIds(world.timeline),
  done: elementRemoved,
}

/** **Removing elements** (#1307, batch 20): any element on the timeline, a clip when there is none, then **Delete**. */
export const REMOVE_WALKTHROUGH: Walkthrough = {
  id: 'remove',
  title: 'Removing',
  guide: { section: 'graphical-timeline', anchor: 'removing-elements' },
  steps: [
    ...clipOnTimelineSteps.map((step) => ({
      ...step,
      done: (world: WalkthroughWorld) => elementRemoved(world) || elementIds(world.timeline).length > 0 || step.done(world),
    })),
    removeStep,
  ],
  finish:
    'Done: the block is gone, and so is its row in the **Timeline List**. What it was made from stays in the **Media library**. **Undo** puts back what you removed. To remove several at once, hold **Ctrl** (**Cmd** on a Mac) and click each of them first.',
}

/** The page's walkthroughs. */
export const GRAPHICAL_TIMELINE_WALKTHROUGHS: readonly Walkthrough[] = [
  SELECT_WALKTHROUGH,
  REMOVE_WALKTHROUGH,
  TIMELINE_SPLIT_WALKTHROUGH,
  DRAG_BLOCK_WALKTHROUGH,
  DRAG_EDGE_WALKTHROUGH,
  DROP_CLIP_WALKTHROUGH,
  SNAP_WALKTHROUGH,
]
