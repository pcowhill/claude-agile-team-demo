import { navigationBoundaries } from '../playback'
import { markersOf, totalDuration } from '../timeline'
import { allOf, isStepDone } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'
import { PREVIEW_CLIP_WALKTHROUGH } from './mediaLibrary'
import { frameMenuSteps, pictureSteps, SEEK_BAR, sequenceShownStep, twoClipsSteps } from './sequences'

/**
 * The walkthroughs of the guide's **Preview and playback** page
 * (`preview-and-playback.md`, #1307, batch 15). They are about watching the
 * video, so anything on the sequence will do, a photo or a slate included.
 *
 * Each ends on a step with **Next**, and once that is pressed nothing
 * before it comes back. The marks, Loop and the review speed are there to be
 * turned off again, which would otherwise read as going backwards.
 */

/** A control of the Preview's transport, by accessible name. */
const inTransport = (name: string, state = ''): WalkthroughTarget => ({
  selector: `.preview-controls [aria-label="${name}"]${state}`,
})

/** The opening: something on the sequence, and the Preview showing it, until `last` is passed. */
const openingBefore = (last: WalkthroughStep): WalkthroughStep[] => [
  ...pictureSteps,
  sequenceShownStep((world) => isStepDone(last, world)),
]

/** A last step on Play, with **Next**. The button is Pause while the video plays. */
const playStep = (id: string, text: string): WalkthroughStep => ({
  id,
  text,
  panel: 'preview',
  next: true,
  target: () => ({ selector: `${inTransport('Play preview').selector}, ${inTransport('Pause preview').selector}` }),
  done: () => true,
})

/** Whether the sequence has a cut, a transition or a chapter marker to jump to, between its start and its end. */
const hasCut = (world: WalkthroughWorld): boolean => navigationBoundaries(world.timeline).length > 2

const jumpStep: WalkthroughStep = {
  id: 'jump',
  text:
    'Press **⏭** to put the playhead exactly on the next cut, and **⏮** for the one before. Try both, then press **Next**.',
  panel: 'preview',
  target: () => allOf(inTransport('Jump to previous cut'), [inTransport('Jump to next cut')]),
  next: true,
  done: () => true,
}

/** **Jumping to cuts** (#1307, batch 15): two clips, then **⏮** and **⏭**, with **Next**. */
export const JUMP_TO_CUTS_WALKTHROUGH: Walkthrough = {
  id: 'jump-to-cuts',
  title: 'Jumping to cuts',
  guide: { section: 'preview-and-playback', anchor: 'jumping-to-cuts' },
  steps: [...openingBefore(jumpStep), ...twoClipsSteps((world) => isStepDone(jumpStep, world) || hasCut(world)), jumpStep],
  finish:
    'Done: **↑** and **↓** do the same from the keyboard. They also stop at the video\'s start and end, at both edges of a transition and at every chapter marker.',
}

/** The amber span between the marks, there once the in mark lies before the out mark. */
const MARKED_RANGE: WalkthroughTarget = { selector: '.preview-seek .preview-marked-range' }
const CLEAR_MARKS: WalkthroughTarget = { selector: '.preview-controls > button', text: '✕ Marks' }

const markedRangeStep: WalkthroughStep = {
  id: 'marked-range',
  text: 'The amber span on the seek bar is your **marked range**, and **✕ Marks** clears it. Press **Next**.',
  panel: 'preview',
  target: () => allOf(MARKED_RANGE, [CLEAR_MARKS]),
  next: true,
  done: () => true,
}
const rangePassed = (world: WalkthroughWorld): boolean => isStepDone(markedRangeStep, world) || world.present(MARKED_RANGE)

/** **Export marks** (#1307, batch 15): **⇥** and **⇤**, each at the playhead, then the range they mark, with **Next**. */
export const EXPORT_MARKS_WALKTHROUGH: Walkthrough = {
  id: 'export-marks',
  title: 'Export marks',
  guide: { section: 'preview-and-playback', anchor: 'export-marks' },
  steps: [
    ...openingBefore(markedRangeStep),
    {
      id: 'mark-in',
      text: 'Click the seek bar where your range should start, then press **⇥** to mark it.',
      panel: 'preview',
      target: () => allOf(inTransport('Mark in'), [SEEK_BAR]),
      done: (world) => rangePassed(world) || world.present({ selector: '.preview-seek .preview-mark-in' }),
    },
    {
      id: 'mark-out',
      text: 'Now click the seek bar further along, where the range should end, and press **⇤**.',
      panel: 'preview',
      target: () => allOf(inTransport('Mark out'), [SEEK_BAR]),
      done: rangePassed,
    },
    markedRangeStep,
  ],
  finish:
    'Done: **Export Project…** can now export just that range, on its **Range** line. **I** and **O** set the marks from the keyboard. They last until you reload the page.',
}

const playLoopStep = playStep(
  'play-loop',
  'Press **Play**. At its end the video starts again from the beginning, until you pause it. Then press **Next**.',
)

/** **Loop** (#1307, batch 15): **↻ Loop** on, then Play, with **Next**. */
export const LOOP_WALKTHROUGH: Walkthrough = {
  id: 'loop',
  title: 'Loop',
  guide: { section: 'preview-and-playback', anchor: 'loop' },
  steps: [
    ...openingBefore(playLoopStep),
    {
      id: 'turn-on-loop',
      text: 'Press **↻ Loop** under the **Preview** to turn it on.',
      panel: 'preview',
      target: () => inTransport('Loop playback'),
      done: (world) => isStepDone(playLoopStep, world) || world.present(inTransport('Loop playback', '[aria-pressed="true"]')),
    },
    playLoopStep,
  ],
  finish:
    'Done: press **↻ Loop** again to turn it off. To repeat only a part, mark it with **⇥** and **⇤** first: Loop then plays just that range.',
}

const playSpeedStep = playStep(
  'play-speed',
  'Press **Play** to watch at that speed, which shows beside the time as well. Then press **Next**.',
)

/** **Review speed** (#1307, batch 15): another speed than 1×, which the readout then shows, then Play, with **Next**. */
export const REVIEW_SPEED_WALKTHROUGH: Walkthrough = {
  id: 'review-speed',
  title: 'Review speed',
  guide: { section: 'preview-and-playback', anchor: 'review-speed' },
  steps: [
    ...openingBefore(playSpeedStep),
    {
      id: 'choose-review-speed',
      text: 'Choose a **Review speed** here: **2×** to get through a long clip, or **0.5×** to look closely.',
      panel: 'preview',
      target: () => inTransport('Review speed'),
      done: (world) => isStepDone(playSpeedStep, world) || world.present({ selector: '.preview-position .preview-position-review-rate' }),
    },
    playSpeedStep,
  ],
  finish:
    'Done: only your watching changes, never the video you export. Choose **1×** to go back, or press **R** to step through the speeds.',
}

const markerStep: WalkthroughStep = {
  id: 'chapter-tick',
  text:
    'This numbered tick is your chapter marker. Click it to **Rename…** it, move it to the playhead or **Remove** it. Then press **Next**.',
  panel: 'preview',
  target: () => ({ selector: '.preview-seek .preview-marker-tick' }),
  next: true,
  done: () => true,
}
/** Whether a chapter marker shows under the seek bar: one past the video's end is kept, but not drawn (#487). */
const hasMarker = (world: WalkthroughWorld): boolean =>
  isStepDone(markerStep, world) || markersOf(world.timeline).some((marker) => marker.time <= totalDuration(world.timeline))
const MARKER_NAME: WalkthroughTarget = { selector: '.preview-marker-naming input' }

/** **Chapter markers** (#1307, batch 15): **Frame ▾** › **Add chapter marker at playhead**, its name, then its tick, with **Next**. */
export const CHAPTER_MARKERS_WALKTHROUGH: Walkthrough = {
  id: 'chapter-markers',
  title: 'Chapter markers',
  guide: { section: 'preview-and-playback', anchor: 'chapter-markers' },
  steps: [
    ...openingBefore(markerStep),
    ...frameMenuSteps('Add chapter marker at playhead', hasMarker, {
      open: 'Click the seek bar where a chapter should begin, then click **Frame ▾**.',
      also: [SEEK_BAR],
    }),
    {
      id: 'name-chapter',
      text: 'Type the chapter\'s name, then press **Enter**. **Esc** keeps the name it has.',
      panel: 'preview',
      target: () => MARKER_NAME,
      done: (world) => isStepDone(markerStep, world) || !world.present(MARKER_NAME),
    },
    markerStep,
  ],
  finish:
    'Done: the chapter is saved with your project. **M** adds one at the playhead from the keyboard, and **↑** and **↓** jump between them. **Export Project…** can copy them as a chapter list.',
}

/** **Previewing a library clip**: the Media library page's **Preview a clip**, from this page's section on it. */
export const PREVIEW_LIBRARY_CLIP_WALKTHROUGH: Walkthrough = {
  ...PREVIEW_CLIP_WALKTHROUGH,
  id: 'preview-library-clip',
  title: 'Previewing a library clip',
  guide: { section: 'preview-and-playback', anchor: 'previewing-a-library-clip' },
}

/** The page's walkthroughs. */
export const PREVIEW_AND_PLAYBACK_WALKTHROUGHS: readonly Walkthrough[] = [
  JUMP_TO_CUTS_WALKTHROUGH,
  EXPORT_MARKS_WALKTHROUGH,
  LOOP_WALKTHROUGH,
  REVIEW_SPEED_WALKTHROUGH,
  CHAPTER_MARKERS_WALKTHROUGH,
  PREVIEW_LIBRARY_CLIP_WALKTHROUGH,
]
