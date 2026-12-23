import { textsOf } from '../timeline'
import { isStepDone } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughWorld } from './engine'
import { addMenuSteps, controlsIn, inListUnfolded, pictureSteps, TIMELINE_LIST } from './sequences'
import type { FieldNames } from './sequences'

/** The walkthroughs of the guide's **Text and subtitles** page (`text-and-subtitles.md`). */

/** The project's first text overlay, with the words its Timeline List row is named by, or null. */
export function firstText(world: WalkthroughWorld): { id: string; position: string } | null {
  const text = textsOf(world.timeline)[0]
  // The row's accessible names (`Timeline.tsx`): "text overlay at position <n>".
  return text === undefined ? null : { id: text.id, position: 'text overlay at position 1' }
}
const hasText = (world: WalkthroughWorld): boolean => firstText(world) !== null

/** What every text walkthrough opens with: a picture for the text to show on (#1364), then **Add ▾** › **Text overlay**. */
export const textOverlaySteps: readonly WalkthroughStep[] = [...pictureSteps, ...addMenuSteps('Text overlay', hasText)]

/**
 * A settings step on the first text overlay's row in the Timeline List:
 * `field` names its control, or each it asks for (#1375), from the row's
 * position. While the Text
 * section is folded or the row collapsed, it points at the fold's **▸**.
 * **Next** is remembered for that overlay, so one removed and added again
 * is walked through afresh.
 */
function textSettingStep(id: string, text: string, field: (position: string) => FieldNames, tag = ''): WalkthroughStep {
  return {
    id,
    text,
    panel: 'timeline',
    next: true,
    subject: (world) => firstText(world)?.id ?? null,
    target: (world) => {
      const overlay = firstText(world)
      if (overlay === null) return null
      return inListUnfolded(world, controlsIn(TIMELINE_LIST, field(overlay.position), tag), overlay.position, 'Text')
    },
    done: hasText,
  }
}

const textContentStep = textSettingStep(
  'text-content',
  'A new text overlay reads “Title”. Type your own words in its **Content** field: a line break there is a line break in the frame. Then press **Next**.',
  (position) => `Content of ${position}`,
)

/**
 * **Adding a title or text overlay** (#1307, batch 3): **Add ▾** ›
 * **Text overlay**, then its words.
 */
export const TEXT_OVERLAY_WALKTHROUGH: Walkthrough = {
  id: 'text-overlay',
  title: 'Text overlay',
  guide: { section: 'text-and-subtitles', anchor: 'adding-a-title-or-text-overlay' },
  steps: [...textOverlaySteps, textContentStep],
  finish:
    'Done: your title shows on the picture, centred, from the start of the video. Play it in the **Preview** to see it. The row\'s **✕** takes it away again.',
}

/**
 * **The properties** (#1307, batch 3): a text overlay, then its
 * properties in the order its row shows them, each a settings step with
 * **Next**: the words, when it shows, where, the font, the size, and the
 * colour with Bold and Italic. The entrance and the exit have a
 * walkthrough of their own.
 */
export const TEXT_PROPERTIES_WALKTHROUGH: Walkthrough = {
  id: 'text-properties',
  title: 'Text properties',
  guide: { section: 'text-and-subtitles', anchor: 'the-properties' },
  steps: [
    ...textOverlaySteps,
    textContentStep,
    textSettingStep(
      'text-timing',
      '**Shows at** is the second the text appears, and the field after it, **Shows for**, how many seconds it stays. Change them, or press **Next**.',
      (position) => [`Start time of ${position} in seconds`, `Duration of ${position} in seconds`],
    ),
    textSettingStep(
      'text-centre',
      'The **centre** is where the middle of the text sits: x across and y down, each 0 to 1 of the frame. 0.5 and 0.5 is the middle. **Adjust visually…** beside them lets you drag it instead. Change them, or press **Next**.',
      (position) => [`Centre X of ${position} (0 to 1)`, `Centre Y of ${position} (0 to 1)`, `Adjust the placement of ${position} visually`],
    ),
    textSettingStep(
      'text-font',
      'Choose a **Font**. The list shows each name in its own face. Then press **Next**.',
      (position) => `Font of ${position}`,
      'select',
    ),
    textSettingStep(
      'text-size',
      '**Size** is the height of a line, as a fraction of the frame\'s height. Change it, or press **Next**.',
      (position) => `Size of ${position} (fraction of frame height)`,
    ),
    textSettingStep(
      'text-colour',
      'Pick the text\'s **Color** here, and tick **Bold** or **Italic** beside it if you like. Then press **Next**.',
      (position) => [`Color of ${position}`, `Bold ${position}`, `Italic ${position}`],
    ),
  ],
  finish:
    'Done: that is every property of a text overlay but its entrance and exit. Each change you made is one step for **Undo**. The **Inspector** shows the same properties for a selected text overlay.',
}

/**
 * **Fade-in and fade-out** (#1307, batch 3): a text overlay, then its
 * **Entrance** and its **Exit**, each a settings step with **Next**. The
 * time's field is named for the entrance (#1422) or the exit (#1424), so a
 * step takes whichever the row shows.
 */
export const TEXT_FADE_WALKTHROUGH: Walkthrough = {
  id: 'text-fade',
  title: 'Text fade',
  guide: { section: 'text-and-subtitles', anchor: 'fade-in-and-fade-out' },
  steps: [
    ...textOverlaySteps,
    textSettingStep(
      'text-fade-in',
      '**Entrance** is how the text arrives: **Fade in**, **Slide up**, **Pop** or **Typewriter**. Type how many seconds it takes in **over**, for example 0.5. With **Fade in**, 0 makes it appear at once. Then press **Next**.',
      (position) => [`Entrance of ${position}`, `Fade-in of ${position} in seconds`, `Entrance time of ${position} in seconds`],
    ),
    textSettingStep(
      'text-fade-out',
      '**Exit** is how it leaves, the same four played backwards. Type how many seconds it takes in **over** beside it. With **Fade out**, 0 makes it disappear at once. Then press **Next**.',
      (position) => [`Exit of ${position}`, `Fade-out of ${position} in seconds`, `Exit time of ${position} in seconds`],
    ),
  ],
  finish:
    'Done: the text arrives and leaves over the times you typed. Play it in the **Preview** to see it. The two never overlap: together they are held within the text\'s own window.',
}

/** The Timeline List's **Subtitle style** (#250), there once the timeline holds a text overlay. */
const SUBTITLE_STYLE = `${TIMELINE_LIST} .timeline-subtitle-style`

/** All of its fields: they are one style, so one step. */
const subtitleStyleStep: WalkthroughStep = {
  id: 'subtitle-style',
  text: 'Choose how imported subtitles look: their font, **Size**, colour, **Bold**, **Italic**, and the **centre** they sit at. Then press **Next**.',
  panel: 'timeline',
  next: true,
  target: () => ({ selector: `${SUBTITLE_STYLE} > .timeline-entry-color` }),
  done: () => true,
}

/** **The default subtitle style** (#1307, batch 7): a text overlay, **Subtitle style** open, then its fields. */
export const SUBTITLE_STYLE_WALKTHROUGH: Walkthrough = {
  id: 'subtitle-style',
  title: 'Subtitle style',
  guide: { section: 'text-and-subtitles', anchor: 'the-default-subtitle-style' },
  steps: [
    ...textOverlaySteps,
    {
      id: 'open-subtitle-style',
      text: 'Click **Subtitle style**, under the buttons at the top of the **Timeline List**. It is there once the timeline holds a text or a subtitle.',
      panel: 'timeline',
      target: () => ({ selector: `${SUBTITLE_STYLE} > .timeline-disclosure` }),
      done: (world) =>
        isStepDone(subtitleStyleStep, world) || world.present({ selector: `${SUBTITLE_STYLE} > .timeline-disclosure[aria-expanded="true"]` }),
    },
    subtitleStyleStep,
  ],
  finish:
    'Done: every subtitle from an .srt file takes this style, those already imported included, except where you changed one by itself. A text overlay you add yourself keeps its own look.',
}

/** The page's walkthroughs. */
export const TEXT_AND_SUBTITLES_WALKTHROUGHS: readonly Walkthrough[] = [
  TEXT_OVERLAY_WALKTHROUGH,
  TEXT_PROPERTIES_WALKTHROUGH,
  TEXT_FADE_WALKTHROUGH,
  SUBTITLE_STYLE_WALKTHROUGH,
]
