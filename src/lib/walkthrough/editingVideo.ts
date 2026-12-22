import { remapsOf, sequenceFadeOf, transitionsOf } from '../timeline'
import type { RemapEffect, SequenceFadeEnd } from '../timeline'
import type { Walkthrough, WalkthroughStep, WalkthroughWorld } from './engine'
import {
  clipEffectOpeningSteps,
  clipOnTimelineSteps,
  clipTimingOpeningSteps,
  effectMenuSteps,
  hasSplitClip,
  inInspector,
  inList,
  inListUnfolded,
  playheadSteps,
  selectedVideoEntry,
  selectedZoom,
  TIMELINE_LIST,
  twoClipsSteps,
} from './sequences'

/** The walkthroughs of the guide's **Editing video** page (`editing-video.md`). */

/** Settings steps on one effect of the selected clip, which `effectOf` finds: each field by its accessible name. */
const effectSettingStep =
  (effectOf: (world: WalkthroughWorld) => { id: string } | null) =>
  (id: string, text: string, field: (position: string) => string): WalkthroughStep => ({
    id,
    text,
    panel: 'inspector',
    next: true,
    subject: (world) => effectOf(world)?.id ?? null,
    target: (world) => {
      const selected = selectedVideoEntry(world)
      return selected === null ? null : inInspector(field(selected.position))
    },
    done: (world) => effectOf(world) !== null,
  })

const zoomSettingStep = effectSettingStep(selectedZoom)

/** The selected clip's first speed segment, or null. */
function selectedSpeed(world: WalkthroughWorld): RemapEffect | null {
  const selected = selectedVideoEntry(world)
  if (selected === null) return null
  return remapsOf(world.timeline).find((remap) => remap.entryId === selected.entry.id && remap.kind === 'speed') ?? null
}
const speedSettingStep = effectSettingStep(selectedSpeed)

/**
 * **Speed segments and pauses** (#1307, batch 7): the opening, + Effect ▾ ›
 * Speed segment, then which part and how fast, each with **Next**. The last
 * bubble says where Pause is.
 */
export const SPEED_WALKTHROUGH: Walkthrough = {
  id: 'speed',
  title: 'Speed segment',
  guide: { section: 'editing-video', anchor: 'speed-segments-and-pauses' },
  steps: [
    ...clipEffectOpeningSteps,
    ...effectMenuSteps('Speed segment', (world) => selectedSpeed(world) !== null),
    speedSettingStep(
      'speed-range',
      '**from** and the **to** after it are the part of the clip that plays at another speed, in seconds into the clip. Change them, or press **Next**.',
      (position) => `Speed segment 1 start of ${position} in seconds`,
    ),
    speedSettingStep(
      'speed-factor',
      '**at** is how fast that part plays: 0.5× is half speed, 2× is twice as fast. Change it, or press **Next**.',
      (position) => `Speed segment 1 factor of ${position}`,
    ),
  ],
  finish:
    'Done: that part of the clip plays at its own speed, its sound included. Play it in the **Preview** to see it. **Pause**, in the same **+ Effect ▾** menu, holds one frame still instead.',
}

/**
 * **Zoom** (#1303, the pilot): the opening, + Effect ▾ › Zoom, then the
 * zoom's settings one field at a time, each with **Next**.
 */
export const ZOOM_WALKTHROUGH: Walkthrough = {
  id: 'zoom',
  title: 'Zoom',
  guide: { section: 'editing-video', anchor: 'zooms' },
  steps: [
    ...clipEffectOpeningSteps,
    ...effectMenuSteps('Zoom', (world) => selectedZoom(world) !== null),
    zoomSettingStep(
      'zoom-scale',
      '**scale** is how far it zooms in: 2× shows half the frame\'s width. Change it, or press **Next**.',
      (position) => `Zoom 1 scale of ${position}`,
    ),
    zoomSettingStep(
      'zoom-centre',
      '**centre** is the point it zooms towards, from 0 to 1 across and down. **Adjust visually…** sets it by dragging on the frame. Change it, or press **Next**.',
      (position) => `Zoom 1 centre X of ${position} (0 to 1)`,
    ),
    zoomSettingStep(
      'zoom-at',
      '**at** is when the zoom starts, in seconds into the clip. Change it, or press **Next**.',
      (position) => `Zoom 1 start of ${position} in seconds`,
    ),
    zoomSettingStep(
      'zoom-in',
      '**in** is how long it takes to zoom in. Change it, or press **Next**.',
      (position) => `Zoom 1 ramp-in of ${position} in seconds`,
    ),
    zoomSettingStep(
      'zoom-hold',
      '**hold** is how long it stays zoomed in. Change it, or press **Next**.',
      (position) => `Zoom 1 hold of ${position} in seconds`,
    ),
    zoomSettingStep(
      'zoom-out',
      '**out** is how long it takes to zoom back out. Change it, or press **Next**.',
      (position) => `Zoom 1 ramp-out of ${position} in seconds`,
    ),
  ],
  finish: 'Done: your clip zooms in. Play it in the **Preview** to see it. The **Zooms** section of the User Guide has the details.',
}

/** Whether the selected video entry plays less than its whole source: trimmed at either end. */
function selectedTrimmed(world: WalkthroughWorld): boolean {
  const selected = selectedVideoEntry(world)
  return selected !== null && (selected.entry.inPoint > 0 || selected.entry.outPoint < selected.entry.duration)
}

/** A settings step on the selected clip's trim: the field by its accessible name. */
function trimSettingStep(id: string, text: string, field: (position: string) => string): WalkthroughStep {
  return {
    id,
    text,
    panel: 'inspector',
    next: true,
    subject: (world) => selectedVideoEntry(world)?.entry.id ?? null,
    target: (world) => {
      const selected = selectedVideoEntry(world)
      return selected === null ? null : inInspector(field(selected.position))
    },
    done: (world) => selectedVideoEntry(world) !== null,
  }
}

/**
 * **Trimming** (#1307, batch 1): the opening, then the clip's **In** and
 * **Out** one at a time, each a settings step with **Next**, as a zoom's
 * fields are: the user may trim one end and leave the other.
 */
export const TRIM_WALKTHROUGH: Walkthrough = {
  id: 'trim',
  title: 'Trim',
  guide: { section: 'editing-video', anchor: 'trimming' },
  steps: [
    ...clipTimingOpeningSteps,
    trimSettingStep(
      'trim-in',
      '**In** is where the clip starts playing, in seconds into its file. Type a later time and press Enter to cut off its start. Change it if you like, then press **Next**.',
      (position) => `Trim in point of ${position} in seconds`,
    ),
    trimSettingStep(
      'trim-out',
      '**Out** is where the clip stops playing. Type an earlier time and press Enter to cut off its end. Change it if you like, then press **Next**.',
      (position) => `Trim out point of ${position} in seconds`,
    ),
  ],
  finish:
    'Done: your clip plays from its **In** to its **Out**. In the **Preview**, **Q** and **W** trim the clip at the playhead instead. The **Trimming** section of the User Guide has the details.',
}

/** The Trim window (#707), while it is open. */
const TRIM_DIALOG = '[data-testid="trim-dialog"]'
const trimWindowOpen = (world: WalkthroughWorld): boolean => world.present({ selector: TRIM_DIALOG })
/** Apply is enabled once a clamp has moved. */
const TRIM_APPLY_READY = `${TRIM_DIALOG} .trim-apply:not(:disabled)`

/**
 * **The Trim window** (#1307, batch 1): the opening, **Trim…**, a clamp
 * dragged, **Apply**. The task is done once the window has closed on a
 * trimmed clip, so a clip trimmed already counts as done, as a clip with
 * a zoom skips + Effect ▾ in the Zoom walkthrough. **Cancel** closes the
 * window on an untrimmed clip, and the bubble goes back to **Trim…**.
 */
export const TRIM_WINDOW_WALKTHROUGH: Walkthrough = {
  id: 'trim-window',
  title: 'Trim window',
  guide: { section: 'editing-video', anchor: 'the-trim-window' },
  steps: [
    ...clipTimingOpeningSteps,
    {
      id: 'open-trim-window',
      text: 'Click **Trim…** beside **In** and **Out** to open the Trim window.',
      panel: 'inspector',
      target: (world) => {
        const selected = selectedVideoEntry(world)
        return selected === null ? null : inInspector(`Trim ${selected.position} in the Trim window`)
      },
      done: (world) => trimWindowOpen(world) || selectedTrimmed(world),
    },
    {
      id: 'drag-clamp',
      text:
        'Drag the **In** clamp **[** along the strip to where the clip should start, or the **Out** clamp **]** to where it should end. **▶ Play trim** plays the part you keep.',
      target: () => ({ selector: `${TRIM_DIALOG} [data-testid="trim-strip"]` }),
      done: (world) => world.present({ selector: TRIM_APPLY_READY }) || (!trimWindowOpen(world) && selectedTrimmed(world)),
    },
    {
      id: 'apply-trim',
      text: 'Press **Apply** to trim the clip, or **Cancel** to leave it as it was.',
      target: () => ({ selector: `${TRIM_DIALOG} .trim-apply` }),
      done: (world) => !trimWindowOpen(world) && selectedTrimmed(world),
    },
  ],
  finish:
    'Done: your clip is trimmed. **Trim…** opens the window again whenever you want to change it, and **Undo** puts the clip back as it was.',
}

/** The Preview's Frame ▾ (#417), where Split at playhead is. */
const FRAME_MENU = '[role="menu"][aria-label="Frame menu"]'

/**
 * **Split at playhead** (#1307, batch 1): the opening, the playhead into
 * the clip, then **Frame ▾** › **Split at playhead**. The split is done
 * once the project holds a clip cut in two (`hasSplitClip`).
 */
export const SPLIT_AT_PLAYHEAD_WALKTHROUGH: Walkthrough = {
  id: 'split-at-playhead',
  title: 'Split at playhead',
  guide: { section: 'editing-video', anchor: 'split-at-playhead' },
  steps: [
    ...clipOnTimelineSteps,
    ...playheadSteps('preview', hasSplitClip),
    {
      id: 'open-frame-menu',
      text: 'Click **Frame ▾** under the **Preview**.',
      panel: 'preview',
      target: () => ({ selector: '.preview-frame-menu > .menu-trigger' }),
      done: (world) => hasSplitClip(world) || world.present({ selector: FRAME_MENU }),
    },
    {
      id: 'choose-split',
      text: 'Choose **Split at playhead**.',
      panel: 'preview',
      target: () => ({ selector: `${FRAME_MENU} [role="menuitem"]`, text: 'Split at playhead' }),
      done: hasSplitClip,
    },
  ],
  finish:
    'Done: the clip is cut in two at the playhead, and each part can be trimmed, moved or removed on its own. **Undo** takes the cut back.',
}

/** The sequence's first transition, with the words the Timeline List names its boundary and its row by, or null. */
function firstTransition(world: WalkthroughWorld): { id: string; boundary: string; position: string } | null {
  const transition = transitionsOf(world.timeline)[0]
  if (transition === undefined) return null
  const index = world.timeline.entries.findIndex((entry) => entry.id === transition.beforeId)
  if (index < 0) return null
  return {
    id: `${transition.beforeId}>${transition.afterId}`,
    // The row's accessible names (`Timeline.tsx`): "between position <n> and <n + 1>".
    boundary: `between position ${index + 1} and ${index + 2}`,
    // Its fields sit in the row of the entry before the boundary.
    position: `${world.timeline.entries[index].name} at position ${index + 1}`,
  }
}
const hasTransition = (world: WalkthroughWorld): boolean => firstTransition(world) !== null

/**
 * A settings step on the first transition: its control in the Timeline
 * List, by accessible name, or the fold's **▸** while the Sequence section
 * is folded or the row collapsed (#1344).
 */
function transitionSettingStep(id: string, text: string, field: (boundary: string) => string): WalkthroughStep {
  return {
    id,
    text,
    panel: 'timeline',
    next: true,
    subject: (world) => firstTransition(world)?.id ?? null,
    target: (world) => {
      const transition = firstTransition(world)
      return transition === null ? null : inListUnfolded(world, inList(field(transition.boundary)), transition.position)
    },
    done: hasTransition,
  }
}

/**
 * **Transitions** (#1307, batch 2): the opening, a second clip (Two
 * clips), **+ Transition** between the first two entries in the Timeline
 * List, then the transition's type and duration, each a settings step
 * with **Next**. The task is done once the sequence has a transition, on
 * any boundary; the settings steps follow the first one.
 */
export const TRANSITION_WALKTHROUGH: Walkthrough = {
  id: 'transition',
  title: 'Transition',
  guide: { section: 'editing-video', anchor: 'transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom' },
  steps: [
    ...clipOnTimelineSteps,
    ...twoClipsSteps(hasTransition),
    {
      id: 'add-transition',
      text: 'In the **Timeline List**, press **+ Transition** between the first two entries of the **Sequence**. If they are folded away, unfold them with **▸** first.',
      panel: 'timeline',
      target: (world) => {
        const first = world.timeline.entries[0]
        const position = first === undefined ? undefined : `${first.name} at position 1`
        return inListUnfolded(world, inList('Add transition between position 1 and 2'), position)
      },
      done: hasTransition,
    },
    transitionSettingStep(
      'transition-type',
      'A new transition is a **Crossfade**. Choose another type here if you like: a slide, a wipe, a push, a fade through black or white, an iris or a cross-zoom. Then press **Next**.',
      (boundary) => `Transition type ${boundary}`,
    ),
    transitionSettingStep(
      'transition-duration',
      'This is how long the transition takes, in seconds. The two clips overlap by that much. Change it, or press **Next**.',
      (boundary) => `Transition duration ${boundary} in seconds`,
    ),
  ],
  finish:
    'Done: the first clip now blends into the second. Play it in the **Preview** to see it. **Use on every boundary** puts the same transition between every pair of entries.',
}

/** The Timeline List's control for one end's fade (`Timeline.tsx`): + Fade… before it is added. */
const fadeControl = (end: SequenceFadeEnd): string => `${TIMELINE_LIST} [data-testid="timeline-sequence-fade-${end}"]`
const fadeName = (end: SequenceFadeEnd): string => (end === 'in' ? 'Fade in from black' : 'Fade out to black')
const hasFade = (end: SequenceFadeEnd) => (world: WalkthroughWorld): boolean => sequenceFadeOf(world.timeline, end) !== undefined

/** **+ Fade in from black** or **+ Fade out to black**, in the Timeline List. */
function addFadeStep(end: SequenceFadeEnd, text: string): WalkthroughStep {
  return {
    id: `add-fade-${end}`,
    text,
    panel: 'timeline',
    target: (world) => inListUnfolded(world, { selector: `${fadeControl(end)} > button.timeline-sequence-fade-add` }),
    done: hasFade(end),
  }
}

/**
 * A fade's length and **With sound**: a settings step on its length field,
 * or the Sequence section's **▸** while it is folded (#1344). No row holds
 * a fade, so only the section can hide it.
 */
function fadeSettingStep(end: SequenceFadeEnd, text: string): WalkthroughStep {
  return {
    id: `fade-${end}-length`,
    text,
    panel: 'timeline',
    next: true,
    target: (world) => inListUnfolded(world, inList(`${fadeName(end)} duration in seconds`)),
    done: hasFade(end),
  }
}

/**
 * **Fade in from black and fade out to black** (#1307, batch 2): the
 * opening, then each end in turn: its **+ Fade…** in the Timeline List,
 * then its length, a settings step with **Next** that also names
 * **With sound**. The fades belong to the sequence, not to a clip, so a
 * fade removed and added again is not walked through afresh.
 */
export const SEQUENCE_FADE_WALKTHROUGH: Walkthrough = {
  id: 'sequence-fade',
  title: 'Fade in and out',
  guide: { section: 'editing-video', anchor: 'fade-in-from-black-and-fade-out-to-black' },
  steps: [
    ...clipOnTimelineSteps,
    addFadeStep(
      'in',
      'In the **Timeline List**, press **+ Fade in from black**, above the first entry of the **Sequence**. If the Sequence is folded away, unfold it with **▸** first.',
    ),
    fadeSettingStep(
      'in',
      'The video now starts on black. Type another length for the fade if you like, and tick **With sound** to fade the sound in with it. Then press **Next**.',
    ),
    addFadeStep('out', 'Now press **+ Fade out to black**, below the last entry of the **Sequence**.'),
    fadeSettingStep(
      'out',
      'The video now ends on black. Type another length for the fade if you like, and tick **With sound** to fade the sound out with it. Then press **Next**.',
    ),
  ],
  finish:
    'Done: your video fades in from black and out to black. Play it in the **Preview** to see it. Each fade\'s **✕** takes it away again.',
}

/** The page's walkthroughs. */
export const EDITING_VIDEO_WALKTHROUGHS: readonly Walkthrough[] = [
  ZOOM_WALKTHROUGH,
  TRIM_WALKTHROUGH,
  TRIM_WINDOW_WALKTHROUGH,
  SPLIT_AT_PLAYHEAD_WALKTHROUGH,
  TRANSITION_WALKTHROUGH,
  SEQUENCE_FADE_WALKTHROUGH,
  SPEED_WALKTHROUGH,
]
