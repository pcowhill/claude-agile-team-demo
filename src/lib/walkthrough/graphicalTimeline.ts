import type { Walkthrough } from './engine'
import { clipOnTimelineSteps, hasSplitClip, playheadSteps } from './sequences'

/** The walkthroughs of the guide's **Timeline** page (`graphical-timeline.md`). */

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

/** The page's walkthroughs. */
export const GRAPHICAL_TIMELINE_WALKTHROUGHS: readonly Walkthrough[] = [
  TIMELINE_SPLIT_WALKTHROUGH,
]
