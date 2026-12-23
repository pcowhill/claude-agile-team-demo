import { FREEZE_STILL_DURATION, isFreezeClipName } from '../freezeFrame'
import { pictureEffectsForEntry, remapsOf, sequenceFadeOf, transitionsOf } from '../timeline'
import type { RemapEffect, SequenceFadeEnd, VideoOverlay } from '../timeline'
import { allOf } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughWorld } from './engine'
import {
  clipEffectOpeningSteps,
  clipOnTimelineSteps,
  clipPictureOpeningSteps,
  clipTimingOpeningSteps,
  confirmCutStep,
  cutAsked,
  effectMenuSteps,
  frameMenuSteps,
  hasCutClip,
  hasSplitClip,
  inInspector,
  inList,
  inListUnfolded,
  markRangeSteps,
  overlayEffectOpeningSteps,
  overlayPictureOpeningSteps,
  playheadSteps,
  selectedOverlay,
  selectedVideoEntry,
  selectedZoom,
  sequenceShownStep,
  TIMELINE_LIST,
  twoClipsSteps,
  withVisualEffects,
} from './sequences'
import type { FieldNames } from './sequences'

/** The walkthroughs of the guide's **Editing video** page (`editing-video.md`). */

/**
 * Settings steps on what `selectedOf` finds, or on one part of it, such as
 * an effect, which `subjectOf` finds: each field by its accessible name, and
 * every field the step's text asks for, not the first alone (#1375).
 */
const settingStepsOn =
  <Selected extends { position: string }>(selectedOf: (world: WalkthroughWorld) => Selected | null) =>
  (subjectOf: (world: WalkthroughWorld) => { id: string } | null) =>
  (id: string, text: string, field: (position: string, selected: Selected) => FieldNames): WalkthroughStep => ({
    id,
    text,
    panel: 'inspector',
    next: true,
    subject: (world) => subjectOf(world)?.id ?? null,
    target: (world) => {
      const selected = selectedOf(world)
      return selected === null ? null : inInspector(field(selected.position, selected))
    },
    done: (world) => subjectOf(world) !== null,
  })

/** Settings steps on the selected clip or one effect of it. */
const effectSettingStep = settingStepsOn(selectedVideoEntry)

/** A settings step on the selected clip itself. */
const clipSettingStep = effectSettingStep((world) => selectedVideoEntry(world)?.entry ?? null)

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
      (position) => [`Speed segment 1 start of ${position} in seconds`, `Speed segment 1 end of ${position} in seconds`],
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
      (position) => [
        `Zoom 1 centre X of ${position} (0 to 1)`,
        `Zoom 1 centre Y of ${position} (0 to 1)`,
        `Adjust Zoom 1 of ${position} visually`,
      ],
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
    clipSettingStep(
      'trim-in',
      '**In** is where the clip starts playing, in seconds into its file. Type a later time and press Enter to cut off its start. Change it if you like, then press **Next**.',
      (position) => `Trim in point of ${position} in seconds`,
    ),
    clipSettingStep(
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
    ...frameMenuSteps('Split at playhead', hasSplitClip, { id: 'choose-split' }),
  ],
  finish:
    'Done: the clip is cut in two at the playhead, and each part can be trimmed, moved or removed on its own. **Undo** takes the cut back.',
}

/**
 * The Cut and Split windows (#825, #827): the opening, the row's button in
 * the Inspector, then the window's strip and **Apply** as one step, since
 * Apply is ready as soon as the window opens. `parted` is what Apply leaves
 * of the selected clip, so another clip cut before does not pass for it.
 */
function clipWindowWalkthrough({ id, title, anchor, name, button, open, mark, parted, finish }: {
  id: string
  title: string
  anchor: string
  /** The window's name in its test ids and class names. */
  name: 'cut' | 'split'
  /** The accessible name of the button that opens it, for the clip at `position`. */
  button: (position: string) => string
  open: string
  mark: string
  parted: (world: WalkthroughWorld, entryId: string) => boolean
  finish: string
}): Walkthrough {
  const dialog = `[data-testid="${name}-dialog"]`
  const windowOpen = (world: WalkthroughWorld): boolean => world.present({ selector: dialog })
  const applied = (world: WalkthroughWorld): boolean => {
    const selected = selectedVideoEntry(world)
    return selected !== null && !windowOpen(world) && parted(world, selected.entry.id)
  }
  return {
    id,
    title,
    guide: { section: 'editing-video', anchor },
    steps: [
      ...clipTimingOpeningSteps,
      {
        id: `open-${name}-window`,
        text: open,
        panel: 'inspector',
        target: (world) => {
          const selected = selectedVideoEntry(world)
          return selected === null ? null : inInspector(button(selected.position))
        },
        done: (world) => windowOpen(world) || cutAsked(world) || applied(world),
      },
      {
        id: `apply-${name}`,
        text: mark,
        // The row with ▶ between them is as wide as the window's body, so the outline takes the fields at its foot in whole.
        target: () =>
          allOf({ selector: `${dialog} [data-testid="${name}-strip"]` }, [
            { selector: `${dialog} .trim-transport` },
            { selector: `${dialog} .${name}-apply` },
          ]),
        done: (world) => cutAsked(world) || applied(world),
      },
      ...(name === 'cut' ? [confirmCutStep] : []),
    ],
    finish,
  }
}

/** **Cut…** (#1307, batch 18): the Cut window, its clamps and **Apply**, and the question it asks when more than clips would change. */
export const CUT_WINDOW_WALKTHROUGH = clipWindowWalkthrough({
  id: 'cut-window',
  title: 'Cut',
  anchor: 'cut',
  name: 'cut',
  button: (position) => `Cut a part out of ${position} in the Cut window`,
  open: 'Click **Cut…** beside **In** and **Out** to open the Cut window.',
  mark: 'Drag the two red clamps to either side of the part to remove, which is hatched red. **▶ Play cut** plays the join. Then press **Apply**.',
  parted: hasCutClip,
  finish:
    'Done: that part is gone, and what was either side of it now plays back to back, as two entries. **Undo** puts it back in one step.',
})

/** **Split…** (#1307, batch 18): the Split window, its split point and **Apply**. */
export const SPLIT_WINDOW_WALKTHROUGH = clipWindowWalkthrough({
  id: 'split-window',
  title: 'Split',
  anchor: 'split',
  name: 'split',
  button: (position) => `Split ${position} in the Split window`,
  open: 'Click **Split…** beside **In** and **Out** to open the Split window.',
  mark: 'Click along the strip where the clip should be split. **▶ Play** plays on from there, and you can pause where you want it. Then press **Apply**.',
  parted: hasSplitClip,
  finish:
    'Done: the clip is now two entries that meet at that point, and each can be trimmed, moved or removed on its own. **Undo** joins them again.',
})

/**
 * **Cut out marked range** (#1307, batch 18): the opening, the two marks,
 * then **Frame ▾** › **Cut out marked range**, and its question when more
 * than clips would change. The cut clears the marks, so what it leaves of
 * the clip is what says it was made: the steps ask for a part in the middle
 * of one clip.
 */
export const CUT_RANGE_WALKTHROUGH: Walkthrough = {
  id: 'cut-range',
  title: 'Cut out marked range',
  guide: { section: 'editing-video', anchor: 'cut-out-marked-range' },
  steps: [
    ...clipOnTimelineSteps,
    sequenceShownStep(hasCutClip),
    ...markRangeSteps(hasCutClip, {
      markIn: 'Pick a part to remove from the middle of a clip. Click the seek bar where it starts, then press **⇥** to mark it.',
      markOut: 'Now click the seek bar where the part ends, further along in the same clip, and press **⇤**.',
    }),
    ...frameMenuSteps('Cut out marked range', (world) => hasCutClip(world) || cutAsked(world), {
      id: 'choose-cut-range',
      open: 'The amber span is the part to remove. Click **Frame ▾** under the **Preview**.',
    }),
    confirmCutStep,
  ],
  finish:
    'Done: that part is gone, and the playhead stands where the two sides now meet. Whatever came after it moved earlier with the picture. **X** does the same from the keyboard, and **Undo** puts it all back.',
}

/** Whether the sequence holds a frozen frame, by the name it is given. */
const hasFreeze = (world: WalkthroughWorld): boolean =>
  world.timeline.entries.some((entry) => entry.kind === 'image' && isFreezeClipName(entry.name))

/**
 * **Freeze frame** (#1307, batch 18): the opening, the playhead into the
 * clip, then **Frame ▾** › **Freeze frame — split & hold**. The other
 * placement, after the clip, does the step as well.
 */
export const FREEZE_FRAME_WALKTHROUGH: Walkthrough = {
  id: 'freeze-frame',
  title: 'Freeze frame',
  guide: { section: 'editing-video', anchor: 'freeze-frame' },
  steps: [
    ...clipOnTimelineSteps,
    ...playheadSteps('preview', hasFreeze),
    ...frameMenuSteps('Freeze frame — split & hold', hasFreeze, { id: 'choose-freeze' }),
  ],
  finish: `Done: the picture now holds still there for ${FREEZE_STILL_DURATION} seconds, then the clip plays on. The still is an entry of its own, so you can change how long it shows. **Undo** takes the whole freeze back.`,
}

/** The sequence's first transition, with the words the Timeline List names its boundary and its row by, or null. */
export function firstTransition(world: WalkthroughWorld): { id: string; boundary: string; position: string } | null {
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
 * A transition on the sequence: the opening, a second clip (Two clips),
 * then **+ Transition** between the first two entries in the Timeline List.
 */
export const transitionOnTimelineSteps: readonly WalkthroughStep[] = [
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
]

/**
 * **Transitions** (#1307, batch 2): a transition, then its type and
 * duration, each a settings step with **Next**. The task is done once the
 * sequence has a transition, on any boundary; the settings steps follow the
 * first one.
 */
export const TRANSITION_WALKTHROUGH: Walkthrough = {
  id: 'transition',
  title: 'Transition',
  guide: { section: 'editing-video', anchor: 'transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom' },
  steps: [
    ...transitionOnTimelineSteps,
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
 * A fade's length and **With sound**: a settings step on both,
 * or the Sequence section's **▸** while it is folded (#1344). No row holds
 * a fade, so only the section can hide it.
 */
function fadeSettingStep(end: SequenceFadeEnd, text: string): WalkthroughStep {
  return {
    id: `fade-${end}-length`,
    text,
    panel: 'timeline',
    next: true,
    target: (world) => inListUnfolded(world, inList([`${fadeName(end)} duration in seconds`, `${fadeName(end)} with sound`])),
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

/**
 * **Colour adjustments** (#1307, batch 10): the Picture opening, then the
 * dials and the look. As with a trim, every value is the user's to leave,
 * so each is a settings step with **Next**.
 */
export const COLOUR_WALKTHROUGH: Walkthrough = {
  id: 'colour',
  title: 'Colour adjustments',
  guide: { section: 'editing-video', anchor: 'colour-adjustments' },
  steps: [
    ...clipPictureOpeningSteps,
    clipSettingStep(
      'colour-dials',
      '**brightness**, and **contrast** and **saturation** after it, are in percent: 100 leaves the picture as it is. Change them, or press **Next**.',
      (position) => [
        `Brightness of ${position} (percent)`,
        `Contrast of ${position} (percent)`,
        `Saturation of ${position} (percent)`,
      ],
    ),
    clipSettingStep(
      'colour-look',
      'Choose **Grayscale** or **Sepia** here for a one-click look, or press **Next**.',
      (position) => `Look of ${position}`,
    ),
  ],
  finish: 'Done: the **Preview** shows the clip in its new colours, and so does the export. **Reset**, after the look, puts the picture back.',
}

/** **Orientation** (#1307, batch 10): the Picture opening, then the turn and the flips. */
export const ORIENTATION_WALKTHROUGH: Walkthrough = {
  id: 'orientation',
  title: 'Orientation',
  guide: { section: 'editing-video', anchor: 'orientation' },
  steps: [
    ...clipPictureOpeningSteps,
    clipSettingStep(
      'rotate',
      '**Rotate** turns the picture a quarter turn clockwise each time you click it. Click it until the picture is upright, then press **Next**.',
      (position, { entry }) => `Rotate ${position} 90 degrees clockwise (currently ${entry.orientation?.rotation ?? 0} degrees)`,
    ),
    clipSettingStep(
      'flip',
      'Tick **Flip H** to mirror the picture left to right, or **Flip V** to mirror it top to bottom. Then press **Next**.',
      (position) => [`Flip ${position} horizontally`, `Flip ${position} vertically`],
    ),
  ],
  finish: 'Done: the clip plays the way you turned it, in the **Preview** and in the export. **Reset**, after the flips, puts it back.',
}

/** **Crop** (#1307, batch 10): the Picture opening, then the four edges in one step, since they sit side by side. */
export const CROP_WALKTHROUGH: Walkthrough = {
  id: 'crop',
  title: 'Crop',
  guide: { section: 'editing-video', anchor: 'crop' },
  steps: [
    ...clipPictureOpeningSteps,
    clipSettingStep(
      'crop-edges',
      '**left**, and **right**, **top** and **bottom** after it, are how much to cut off each edge, in percent of the picture. **Adjust visually…** sets them by dragging instead. Change them, then press **Next**.',
      (position) => [
        `Crop left of ${position} (percent)`,
        `Crop right of ${position} (percent)`,
        `Crop top of ${position} (percent)`,
        `Crop bottom of ${position} (percent)`,
        `Adjust the crop of ${position} visually`,
      ],
    ),
  ],
  finish: 'Done: only the part you kept shows, in the **Preview** and in the export. **Reset**, after **bottom**, brings the whole picture back.',
}

/** The selected clip's first region of a kind, or null: what the region's settings steps are on. */
const firstRegion = (kind: 'redactions' | 'spotlights') => (world: WalkthroughWorld) =>
  selectedVideoEntry(world)?.entry[kind]?.[0] ?? null

/** **+ Add region** beside **Redact** or **Spotlight**, until the clip has one. */
function addRegionStep(kind: 'redactions' | 'spotlights', id: string, text: string, control: string): WalkthroughStep {
  return {
    id,
    text,
    panel: 'inspector',
    target: (world) => {
      const selected = selectedVideoEntry(world)
      return selected === null ? null : inInspector(`${control} on ${selected.position}`)
    },
    done: (world) => firstRegion(kind)(world) !== null,
  }
}

const redactionStep = effectSettingStep(firstRegion('redactions'))

/** **Redact a region** (#1307, batch 10): the Picture opening, **+ Add region**, then where, when and how it hides. */
export const REDACT_WALKTHROUGH: Walkthrough = {
  id: 'redact',
  title: 'Redact a region',
  guide: { section: 'editing-video', anchor: 'redact-a-region' },
  steps: [
    ...clipPictureOpeningSteps,
    addRegionStep('redactions', 'add-redaction', 'Click **+ Add region** beside **Redact**.', 'Add a redaction region'),
    redactionStep(
      'redaction-area',
      'The region starts in the middle of the picture. **left** and **top** are where it is, and **width** and **height** its size, in percent of the picture. Set them to cover what you want to hide, then press **Next**.',
      (position) => [
        `Redaction region 1 left of ${position} (percent)`,
        `Redaction region 1 top of ${position} (percent)`,
        `Redaction region 1 width of ${position} (percent)`,
        `Redaction region 1 height of ${position} (percent)`,
      ],
    ),
    redactionStep(
      'redaction-window',
      '**Shows from** and the **to** after it are when it hides, in seconds into the clip\'s file. A new region covers the whole clip. Change them, or press **Next**.',
      (position) => [`Redaction region 1 start of ${position} in seconds`, `Redaction region 1 end of ${position} in seconds`],
    ),
    redactionStep(
      'redaction-style',
      'Choose how it hides: **Pixelate**, **Solid** or **Blur**. Blur can be partly undone on small text, so use one of the others for anything that matters. Then press **Next**.',
      (position) => `Redaction region 1 style of ${position}`,
    ),
  ],
  finish:
    'Done: that part of the picture is hidden, in the **Preview** and in the export. Play it to check that it stays covered. **Remove** takes the region away.',
}

const spotlightStep = effectSettingStep(firstRegion('spotlights'))

/** **Spotlight a region** (#1307, batch 10): the Picture opening, **+ Add region**, then where, when, its shape and how dark. */
export const SPOTLIGHT_WALKTHROUGH: Walkthrough = {
  id: 'spotlight',
  title: 'Spotlight a region',
  guide: { section: 'editing-video', anchor: 'spotlight-a-region' },
  steps: [
    ...clipPictureOpeningSteps,
    addRegionStep('spotlights', 'add-spotlight', 'Click **+ Add region** beside **Spotlight**.', 'Add a spotlight region'),
    spotlightStep(
      'spotlight-area',
      'The lit region starts in the middle of the picture. **left** and **top** are where it is, and **width** and **height** its size, in percent of the picture. Set them around what you want to point at, then press **Next**.',
      (position) => [
        `Spotlight region 1 left of ${position} (percent)`,
        `Spotlight region 1 top of ${position} (percent)`,
        `Spotlight region 1 width of ${position} (percent)`,
        `Spotlight region 1 height of ${position} (percent)`,
      ],
    ),
    spotlightStep(
      'spotlight-window',
      '**Shows from** and the **to** after it are when it is lit, in seconds into the clip\'s file. A new region covers the whole clip. Change them, or press **Next**.',
      (position) => [`Spotlight region 1 start of ${position} in seconds`, `Spotlight region 1 end of ${position} in seconds`],
    ),
    spotlightStep(
      'spotlight-shape',
      'Choose a **Rectangle** or an **Oval** for its shape, or press **Next**.',
      (position) => `Spotlight region 1 shape of ${position}`,
    ),
    spotlightStep(
      'spotlight-dim',
      '**dim** is how dark everything outside it gets, in percent, and **soften** after it how wide the edge is. Change them, or press **Next**.',
      (position) => [`Spotlight region 1 dim of ${position} (percent)`, `Spotlight region 1 soften of ${position} (percent)`],
    ),
  ],
  finish:
    'Done: everything outside the region is dimmed, in the **Preview** and in the export. Another **+ Add region** lights a second place as well. **Remove** takes a region away.',
}

/**
 * **Background fill** (#1307, batch 10): the Picture opening, then a fill
 * chosen. A clip that fills the frame shows none, which one clip on its own
 * always does with the canvas on Auto, so the last bubble says so.
 */
export const BACKGROUND_WALKTHROUGH: Walkthrough = {
  id: 'background-fill',
  title: 'Background fill',
  guide: { section: 'editing-video', anchor: 'background-fill' },
  steps: [
    ...clipPictureOpeningSteps,
    {
      id: 'choose-background',
      text: 'Set **Background** to **Blur**, for a blurred copy of the clip itself, or to **Color**, for a colour you pick beside it.',
      panel: 'inspector',
      target: (world) => {
        const selected = selectedVideoEntry(world)
        return selected === null ? null : inInspector(`Background fill of ${selected.position}`)
      },
      done: (world) => selectedVideoEntry(world)?.entry.backgroundFill !== undefined,
    },
  ],
  finish:
    'Done: the background shows wherever the clip leaves part of the frame empty. A clip that fills the frame shows none of it. To see it, choose another shape in **Canvas**, at the top of the **Timeline List**. **None** takes the background away.',
}

/** Settings steps on the selected overlay or one part of it. */
const overlaySettingStep = settingStepsOn(selectedOverlay)

/** The selected overlay while it has `part`, or null: a step on the part comes back once it is taken away. */
const overlayWith = (part: 'border' | 'shadow') => (world: WalkthroughWorld): VideoOverlay | null => {
  const overlay = selectedOverlay(world)?.overlay
  return overlay?.[part] === undefined ? null : overlay
}

/** A step that gives the selected overlay `part`, with the control `label` names. */
const addToOverlayStep = (
  part: 'shapeMask' | 'border' | 'shadow',
  id: string,
  text: string,
  label: (position: string) => string,
): WalkthroughStep => ({
  id,
  text,
  panel: 'inspector',
  target: (world) => {
    const selected = selectedOverlay(world)
    return selected === null ? null : inInspector(label(selected.position))
  },
  done: (world) => selectedOverlay(world)?.overlay[part] !== undefined,
})

/** **Shape mask** (#1307, batch 11): the overlay's Picture opening, then a shape chosen. */
export const SHAPE_MASK_WALKTHROUGH: Walkthrough = {
  id: 'shape-mask',
  title: 'Shape mask',
  guide: { section: 'editing-video', anchor: 'shape-mask' },
  steps: [
    ...overlayPictureOpeningSteps,
    addToOverlayStep(
      'shapeMask',
      'choose-shape',
      'Set **Shape** to **Ellipse**, for an oval, or to **Rounded**, for round corners.',
      (position) => `Shape mask of ${position}`,
    ),
  ],
  finish:
    'Done: the overlay is cut to that shape, in the **Preview** and in the export. The **radius** beside **Rounded** sets how round the corners are, and **Rectangle** brings the whole picture back.',
}

/**
 * **Overlay border** (#1307, batch 11): the overlay's Picture opening, then
 * a thickness, which is what makes a border, then its colour.
 */
export const OVERLAY_BORDER_WALKTHROUGH: Walkthrough = {
  id: 'overlay-border',
  title: 'Overlay border',
  guide: { section: 'editing-video', anchor: 'overlay-border' },
  steps: [
    ...overlayPictureOpeningSteps,
    addToOverlayStep(
      'border',
      'border-thickness',
      'Beside **Border**, type a **thickness** in pixels, for example 8, and press Enter. 0 is no border.',
      (position) => `Border thickness of ${position} in pixels`,
    ),
    overlaySettingStep(overlayWith('border'))(
      'border-colour',
      'Pick the border\'s **colour** here, then press **Next**.',
      (position) => `Border colour of ${position}`,
    ),
  ],
  finish: 'Done: the overlay has its border, in the **Preview** and in the export. It is drawn around the picture, so it hides none of it. A **thickness** of 0 takes it away.',
}

const shadowSettingStep = overlaySettingStep(overlayWith('shadow'))

/** **Overlay shadow** (#1307, batch 11): the overlay's Picture opening, **Shadow** ticked, then how it looks and where it falls. */
export const OVERLAY_SHADOW_WALKTHROUGH: Walkthrough = {
  id: 'overlay-shadow',
  title: 'Overlay shadow',
  guide: { section: 'editing-video', anchor: 'overlay-shadow' },
  steps: [
    ...overlayPictureOpeningSteps,
    addToOverlayStep('shadow', 'add-shadow', 'Tick **Shadow**.', (position) => `Shadow of ${position}`),
    shadowSettingStep(
      'shadow-opacity',
      '**opacity** is how dark the shadow is, in percent, and the **colour** before it is its colour. Change them, or press **Next**.',
      (position) => [`Shadow opacity of ${position} in percent`, `Shadow colour of ${position}`],
    ),
    shadowSettingStep(
      'shadow-blur',
      '**blur** is how soft its edge is, in pixels: 0 is a hard edge. Change it, or press **Next**.',
      (position) => `Shadow blur of ${position} in pixels`,
    ),
    shadowSettingStep(
      'shadow-offset',
      '**x**, and **y** after it, are how far it falls to the right and down, in pixels. A negative number sends it left or up. Change them, or press **Next**.',
      (position) => [`Shadow x offset of ${position} in pixels`, `Shadow y offset of ${position} in pixels`],
    ),
  ],
  finish: 'Done: the overlay casts its shadow, in the **Preview** and in the export. It takes the overlay\'s shape, border included. Clear **Shadow** to take it away.',
}

/** The selected overlay's first Move, or null. */
const selectedMove = (world: WalkthroughWorld) => selectedOverlay(world)?.overlay.moves?.[0] ?? null
const moveSettingStep = overlaySettingStep(selectedMove)

/**
 * **Overlay move** (#1307, batch 11): the overlay's Effects opening, + Effect
 * ▾ › Move, then when and where, each with **Next**. A new Move ends where
 * the overlay already is, so the step on its place says to change it.
 */
export const OVERLAY_MOVE_WALKTHROUGH: Walkthrough = {
  id: 'overlay-move',
  title: 'Overlay move',
  guide: { section: 'editing-video', anchor: 'overlay-move' },
  steps: [
    ...overlayEffectOpeningSteps,
    ...effectMenuSteps('Move', (world) => selectedMove(world) !== null, selectedOverlay),
    moveSettingStep(
      'move-time',
      '**at** is when the overlay starts to move, in seconds after it appears, and **glide** after it is how long it takes to get there. Change them, or press **Next**.',
      (position) => [`Move 1 start of ${position} in seconds`, `Move 1 glide of ${position} in seconds`],
    ),
    moveSettingStep(
      'move-place',
      '**left** and **top** are where it goes, and **width** and **height** the size it ends at, in percent of the frame. It goes nowhere until you change them: set **left** to 0, say, then press **Next**.',
      (position) => [
        `Move 1 left edge of ${position} (percent of frame width)`,
        `Move 1 top edge of ${position} (percent of frame height)`,
        `Move 1 width of ${position} (percent of frame width)`,
        `Move 1 height of ${position} (percent of frame height)`,
      ],
    ),
  ],
  finish:
    'Done: the overlay glides to the place you set and stays there. Play it in the **Preview** to see it. Another **+ Effect ▾** › **Move** sends it on from there, and the Move\'s **✕** takes it away.',
}

/** What a visual effect's walkthrough says and points at, on the shared steps (#1307, batch 12). */
interface VisualEffectTask {
  /** The effect's type, as the project records it (`src/plugins/visualEffectsIds.ts`). */
  type: string
  /** Its name in **+ Effect ▾**, and on its row, numbered. */
  name: string
  anchor: string
  /** The step on its settings: its text, and its fields' accessible names for the row "<name> at position <n>". */
  settings: string
  fields: (position: string) => FieldNames
  finish: string
}

/**
 * A visual effect on a clip (#1307, batch 12): the Visual effects plugin,
 * the Effects opening, + Effect ▾ › the effect, then when it shows and how
 * it looks, each with **Next**. The effect's rows are alike but for their
 * settings (`PictureEffectRows` in `Timeline.tsx`), so its walkthroughs are
 * too.
 */
function visualEffectWalkthrough({ type, name, anchor, settings, fields, finish }: VisualEffectTask): Walkthrough {
  /** The selected clip's first effect of this type: its row is named "<name> 1". */
  const selectedEffect = (world: WalkthroughWorld): { id: string } | null => {
    const selected = selectedVideoEntry(world)
    if (selected === null) return null
    return pictureEffectsForEntry(world.timeline, selected.entry.id).find((effect) => effect.type === type) ?? null
  }
  const settingStep = effectSettingStep(selectedEffect)
  return {
    id: type,
    title: name,
    guide: { section: 'editing-video', anchor },
    steps: [
      ...withVisualEffects(clipEffectOpeningSteps),
      ...effectMenuSteps(name, (world) => selectedEffect(world) !== null),
      settingStep('effect-window', '**from** and the **to** after it are when it shows, in seconds into the clip. Change them, or press **Next**.', (position) => [
        `${name} 1 start of ${position} in seconds`,
        `${name} 1 end of ${position} in seconds`,
      ]),
      settingStep('effect-look', settings, fields),
    ],
    finish,
  }
}

/** **Vignette and blur**: the Vignette. The two are used alike, and the last bubble says where Blur is. */
export const VIGNETTE_WALKTHROUGH = visualEffectWalkthrough({
  type: 'vignette',
  name: 'Vignette',
  anchor: 'vignette-and-blur',
  settings: '**strength** is how dark the corners get, in percent. Change it, or press **Next**.',
  fields: (position) => `Vignette 1 strength of ${position} (percent)`,
  finish:
    'Done: the edges of the picture go dark for that part of the clip. Play it in the **Preview** to see it. **Blur** is added the same way, and softens the whole picture instead.',
})

export const FILM_GRAIN_WALKTHROUGH = visualEffectWalkthrough({
  type: 'film-grain',
  name: 'Film grain',
  anchor: 'film-grain',
  settings: '**amount** is how strong the grain is, in percent, and **size** after it how coarse, from 2 to 10. Change them, or press **Next**.',
  fields: (position) => [`Film grain 1 amount of ${position} (percent)`, `Film grain 1 size of ${position}`],
  finish:
    'Done: fine, moving grain lies over that part of the clip. Play it in the **Preview** to see it move. The export has the same grain.',
})

export const OLD_FILM_WALKTHROUGH = visualEffectWalkthrough({
  type: 'old-film',
  name: 'Old film',
  anchor: 'old-film',
  settings: '**amount** is how old it looks, in percent: the brown tone, the flicker, the grain, the scratches and the dust together. Change it, or press **Next**.',
  fields: (position) => `Old film 1 amount of ${position} (percent)`,
  finish:
    'Done: that part of the clip looks like old film. Play it in the **Preview** to see it flicker, with a scratch or a speck of dust now and then.',
})

export const VHS_WALKTHROUGH = visualEffectWalkthrough({
  type: 'vhs',
  name: 'VHS',
  anchor: 'vhs',
  settings: '**amount** is how worn the tape looks, in percent: the softness, the colour fringes, the lines and the rolling band together. Change it, or press **Next**.',
  fields: (position) => `VHS 1 amount of ${position} (percent)`,
  finish:
    'Done: that part of the clip looks like a worn videotape. Play it in the **Preview** to see the lines shimmer, and a noisy band roll down now and then.',
})

export const CHROMATIC_ABERRATION_WALKTHROUGH = visualEffectWalkthrough({
  type: 'chromatic-aberration',
  name: 'Chromatic aberration',
  anchor: 'chromatic-aberration',
  settings: '**amount** is how far the red and the blue move apart, in percent. Change it, or press **Next**.',
  fields: (position) => `Chromatic aberration 1 amount of ${position} (percent)`,
  finish:
    'Done: the edges in that part of the clip have a reddish fringe on one side and a bluish one on the other. Play it in the **Preview** to see it.',
})

export const GLITCH_WALKTHROUGH = visualEffectWalkthrough({
  type: 'glitch',
  name: 'Glitch',
  anchor: 'glitch',
  settings: '**intensity** is how far the picture tears, and **frequency** after it how often, both in percent. Change them, or press **Next**.',
  fields: (position) => [`Glitch 1 intensity of ${position} (percent)`, `Glitch 1 frequency of ${position} (percent)`],
  finish:
    'Done: that part of the clip tears and snaps back, like a broken signal. Play it in the **Preview** to see it. The export glitches at the same moments.',
})

export const PIXELATE_WALKTHROUGH = visualEffectWalkthrough({
  type: 'pixelate',
  name: 'Pixelate',
  anchor: 'pixelate',
  settings: '**block size** is how wide each square is, in pixels of a 1080p picture. Change it, or press **Next**.',
  fields: (position) => `Pixelate 1 block size of ${position} in pixels`,
  finish:
    'Done: that part of the clip shows in large square blocks. Play it in the **Preview** to see it. To hide one place only, such as a face, use **Redact** in the **Picture** group instead.',
})

/** The selected overlay's first Vignette, or null. */
const selectedOverlayVignette = (world: WalkthroughWorld) =>
  selectedOverlay(world)?.overlay.pictureEffects?.find((effect) => effect.type === 'vignette') ?? null
const overlayVignetteStep = overlaySettingStep(selectedOverlayVignette)

/**
 * **Visual effects on an overlay** (#1307, batch 12): the plugin, the
 * overlay's Effects opening, then a Vignette, as on a clip. Any of the
 * eight goes the same way, which the last bubble says.
 */
export const OVERLAY_VISUAL_EFFECT_WALKTHROUGH: Walkthrough = {
  id: 'overlay-visual-effect',
  title: 'Effect on an overlay',
  guide: { section: 'editing-video', anchor: 'visual-effects-on-an-overlay' },
  steps: [
    ...withVisualEffects(overlayEffectOpeningSteps),
    ...effectMenuSteps('Vignette', (world) => selectedOverlayVignette(world) !== null, selectedOverlay),
    overlayVignetteStep(
      'effect-window',
      '**from** and the **to** after it are when it shows, in seconds after the overlay appears. Change them, or press **Next**.',
      (position) => [`Vignette 1 start of ${position} in seconds`, `Vignette 1 end of ${position} in seconds`],
    ),
    overlayVignetteStep(
      'effect-look',
      '**strength** is how dark the overlay\'s corners get, in percent. Change it, or press **Next**.',
      (position) => `Vignette 1 strength of ${position} (percent)`,
    ),
  ],
  finish:
    'Done: the overlay\'s own edges go dark, and the picture around it stays as it was. Play it in the **Preview** to see it. The plugin\'s other effects work the same way.',
}

/** The page's walkthroughs. */
export const EDITING_VIDEO_WALKTHROUGHS: readonly Walkthrough[] = [
  ZOOM_WALKTHROUGH,
  TRIM_WALKTHROUGH,
  TRIM_WINDOW_WALKTHROUGH,
  CUT_WINDOW_WALKTHROUGH,
  SPLIT_AT_PLAYHEAD_WALKTHROUGH,
  SPLIT_WINDOW_WALKTHROUGH,
  CUT_RANGE_WALKTHROUGH,
  FREEZE_FRAME_WALKTHROUGH,
  TRANSITION_WALKTHROUGH,
  SEQUENCE_FADE_WALKTHROUGH,
  SPEED_WALKTHROUGH,
  COLOUR_WALKTHROUGH,
  ORIENTATION_WALKTHROUGH,
  CROP_WALKTHROUGH,
  REDACT_WALKTHROUGH,
  SPOTLIGHT_WALKTHROUGH,
  BACKGROUND_WALKTHROUGH,
  SHAPE_MASK_WALKTHROUGH,
  OVERLAY_BORDER_WALKTHROUGH,
  OVERLAY_SHADOW_WALKTHROUGH,
  OVERLAY_MOVE_WALKTHROUGH,
  VIGNETTE_WALKTHROUGH,
  FILM_GRAIN_WALKTHROUGH,
  OLD_FILM_WALKTHROUGH,
  VHS_WALKTHROUGH,
  CHROMATIC_ABERRATION_WALKTHROUGH,
  GLITCH_WALKTHROUGH,
  PIXELATE_WALKTHROUGH,
  OVERLAY_VISUAL_EFFECT_WALKTHROUGH,
]
