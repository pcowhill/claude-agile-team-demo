import { audioTracksOf } from '../timeline'
import type { AudioTrack } from '../timeline'
import { MAX_VOLUME } from '../volume'
import { isStepDone } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughWorld } from './engine'
import { clipOnTimelineSteps, inList, inListUnfolded, soundOnTimelineSteps, TIMELINE_LIST } from './sequences'
import type { FieldNames } from './sequences'

/** The walkthroughs of the guide's **Audio** page (`audio.md`). */

/** The project's first audio track, with the words its Timeline List row is named by, or null. */
function firstTrack(world: WalkthroughWorld): { track: AudioTrack; position: string } | null {
  const track = audioTracksOf(world.timeline)[0]
  // The row's accessible names (`Timeline.tsx`): "audio track <name> at position <n>".
  return track === undefined ? null : { track, position: `audio track ${track.name} at position 1` }
}
const hasTrack = (world: WalkthroughWorld): boolean => firstTrack(world) !== null
const ducks = (world: WalkthroughWorld): boolean => firstTrack(world)?.track.duck === true

/**
 * A settings step on the first audio track's row in the Timeline List:
 * `field` names its control, or each it asks for (#1375), from the row's
 * position. While the Audio
 * section is folded or the row collapsed, it points at the fold's **▸**.
 * **Next** is remembered per track, so a track removed and added again is
 * walked through afresh.
 */
function trackSettingStep(
  id: string,
  text: string,
  field: (position: string) => FieldNames,
  done: (world: WalkthroughWorld) => boolean = hasTrack,
): WalkthroughStep {
  return {
    id,
    text,
    panel: 'timeline',
    next: true,
    subject: (world) => firstTrack(world)?.track.id ?? null,
    target: (world) => {
      const first = firstTrack(world)
      return first === null ? null : inListUnfolded(world, inList(field(first.position)), first.position, 'Audio')
    },
    done,
  }
}

/**
 * **Audio tracks** (#1307, batch 6): a sound on the timeline (Sound), then
 * when it starts and which part of it plays. The page's walkthroughs but
 * the duck ones need no clip: a track's settings are there without one.
 */
export const AUDIO_TRACK_WALKTHROUGH: Walkthrough = {
  id: 'audio-track',
  title: 'Audio track',
  guide: { section: 'audio', anchor: 'audio-tracks' },
  steps: [
    ...soundOnTimelineSteps,
    trackSettingStep(
      'track-start',
      '**Starts at** is the second of the video the sound begins at. Change it, or press **Next**.',
      (position) => `Start time of ${position} in seconds`,
    ),
    trackSettingStep(
      'track-trim',
      '**In** and the **Out** after it are the part of the sound that plays, in seconds. **Trim…** beside them sets both while you listen. Change them, or press **Next**.',
      (position) => [
        `Trim in point of ${position} in seconds`,
        `Trim out point of ${position} in seconds`,
        `Trim ${position} in the Trim window`,
      ],
    ),
  ],
  finish:
    'Done: the track plays from that second, mixed with the video\'s own sound. It stops where the video ends, so a project with only a sound in it plays nothing yet.',
}

/** **Volume and mute** (#1307, batch 6): a sound on the timeline, then its **Volume**. */
export const VOLUME_WALKTHROUGH: Walkthrough = {
  id: 'volume',
  title: 'Volume',
  guide: { section: 'audio', anchor: 'volume-and-mute' },
  steps: [
    ...soundOnTimelineSteps,
    trackSettingStep(
      'track-volume',
      `Set the track's **Volume**: 0 is silent, 1 is as recorded, and ${MAX_VOLUME} is the loudest. Type it, or drag the slider beside it. Then press **Next**.`,
      (position) => `Volume of ${position} (0 to ${MAX_VOLUME})`,
    ),
  ],
  finish:
    'Done: the track plays that loud. A video clip has a **Volume** of its own too, and a **Mute** beside it. An audio track has no **Mute**, so set its **Volume** to 0 for that.',
}

/** **Fade-in and fade-out** (#1307, batch 6): a sound on the timeline, then its **Fade in** and **out**. */
export const AUDIO_FADE_WALKTHROUGH: Walkthrough = {
  id: 'audio-fade',
  title: 'Sound fade',
  guide: { section: 'audio', anchor: 'fade-in-and-fade-out' },
  steps: [
    ...soundOnTimelineSteps,
    trackSettingStep(
      'track-fade-in',
      'Type how many seconds the sound takes to rise from silence in **Fade in**, for example 2. 0 starts it at once. Then press **Next**.',
      (position) => `Fade-in of ${position} in seconds`,
    ),
    trackSettingStep(
      'track-fade-out',
      'And in **out**, how many seconds it takes to fall silent at its end. Then press **Next**.',
      (position) => `Fade-out of ${position} in seconds`,
    ),
  ],
  finish:
    'Done: the sound fades in and out over the times you typed. A video clip\'s own sound has the same two fields in its row.',
}

/** What Match levels did, under the Timeline List's header until it is dismissed (#691). */
const MATCH_REPORT = `${TIMELINE_LIST} .timeline-match-report`

/** The report, with **Next**: it can be dismissed, so its presence alone cannot say that Match levels has run. */
const matchReportStep: WalkthroughStep = {
  id: 'match-report',
  text: 'This line says how many sounds were set, and names any that could not reach the target. Read it, then press **Next**.',
  panel: 'timeline',
  next: true,
  target: () => ({ selector: MATCH_REPORT }),
  done: () => true,
}

/** **Match levels** (#1307, batch 6): a sound on the timeline, then **Match levels** and its report. */
export const MATCH_LEVELS_WALKTHROUGH: Walkthrough = {
  id: 'match-levels',
  title: 'Match levels',
  guide: { section: 'audio', anchor: 'match-levels' },
  steps: [
    ...soundOnTimelineSteps,
    {
      id: 'press-match-levels',
      text: 'Press **Match levels**, at the top of the **Timeline List**. It measures every sound on the timeline and sets each one\'s **Volume**.',
      panel: 'timeline',
      target: () => ({ selector: `${TIMELINE_LIST} .timeline-match-levels` }),
      done: (world) => isStepDone(matchReportStep, world) || world.present({ selector: MATCH_REPORT }),
    },
    matchReportStep,
  ],
  finish:
    'Done: every sound on the timeline now aims for the same loudness. **Undo** puts all the old volumes back at once. The loudness to aim for is in **File ▾** › **Settings…**.',
}

/**
 * **Duck others** ticked on the first audio track's row in the Timeline
 * List, or the fold's **▸** while the Audio section is folded or the row
 * collapsed. Unticking it brings the step back.
 */
function duckOnStep(text: string): WalkthroughStep {
  return {
    id: 'duck-on',
    text,
    panel: 'timeline',
    target: (world) => {
      const first = firstTrack(world)
      if (first === null) return null
      return inListUnfolded(world, inList(`Duck other audio while ${first.position} plays`), first.position, 'Audio')
    },
    done: ducks,
  }
}

/**
 * **Duck others** (#1307, batch 4): a clip, whose own sound is what gets
 * lowered, then a sound on the timeline (Sound), then **Duck others** on
 * its row. The steps follow the first audio track, as the text
 * walkthroughs follow the first text overlay.
 */
export const DUCK_WALKTHROUGH: Walkthrough = {
  id: 'duck',
  title: 'Duck others',
  guide: { section: 'audio', anchor: 'duck-others' },
  steps: [
    ...clipOnTimelineSteps,
    ...soundOnTimelineSteps,
    duckOnStep(
      'In the **Timeline List**, tick **Duck others** on the sound\'s row in the **Audio** section. If it is folded away, unfold it with **▸** first.',
    ),
  ],
  finish:
    'Done: while this track plays, every other sound drops, the clip\'s own sound included (Sample media\'s Countdown has some). Play it in the **Preview** to hear it. The **to** field beside **Duck others** sets how far.',
}

/**
 * **The duck level** (#1307, batch 4): the same opening and **Duck
 * others**, since the level field shows only while it is on, then the
 * level, a settings step with **Next**. **Next** is remembered per track,
 * so a track removed and added again is walked through afresh.
 */
export const DUCK_LEVEL_WALKTHROUGH: Walkthrough = {
  id: 'duck-level',
  title: 'Duck level',
  guide: { section: 'audio', anchor: 'the-duck-level' },
  steps: [
    ...clipOnTimelineSteps,
    ...soundOnTimelineSteps,
    duckOnStep(
      'The duck level shows once **Duck others** is on. In the **Timeline List**, tick **Duck others** on the sound\'s row in the **Audio** section. If it is folded away, unfold it with **▸** first.',
    ),
    trackSettingStep(
      'duck-level',
      'The field after **to** is how far the other sound drops while this track plays: a fraction of its own volume, 0 for silence, 1 for no drop. Change it, or press **Next**.',
      (position) => `Duck level of ${position} (0 to 1)`,
      ducks,
    ),
  ],
  finish:
    'Done: the other sound drops to that level while the track plays. Each track has a level of its own, and turning **Duck others** off keeps it for next time.',
}

/** The page's walkthroughs. */
export const AUDIO_WALKTHROUGHS: readonly Walkthrough[] = [
  AUDIO_TRACK_WALKTHROUGH,
  VOLUME_WALKTHROUGH,
  MATCH_LEVELS_WALKTHROUGH,
  AUDIO_FADE_WALKTHROUGH,
  DUCK_WALKTHROUGH,
  DUCK_LEVEL_WALKTHROUGH,
]
