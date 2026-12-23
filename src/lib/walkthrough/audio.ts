import {
  audioTracksOf,
  effectiveDuration,
  endWithVideoOutPoint,
  fitPhotosShare,
  MARKER_TIME_EPSILON,
  REPEAT_TO_END_MAX_COPIES,
  repeatToEndPlan,
  totalDuration,
} from '../timeline'
import type { AudioTrack, TimelineState } from '../timeline'
import { MAX_VOLUME } from '../volume'
import { isStepDone } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'
import {
  addToLibrarySteps,
  clipInLibrarySteps,
  clipOnTimelineSteps,
  inList,
  inListUnfolded,
  libraryMenuSteps,
  pictureSteps,
  quoted,
  rowMenuSteps,
  soundOnTimelineSteps,
  TIMELINE_LIST,
} from './sequences'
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

const cleansUp = (world: WalkthroughWorld): boolean => firstTrack(world)?.track.cleanUpHz !== undefined

/** **Clean up voice** (#1418): a sound on the timeline, then the box on its row and the **Mains** it shows. */
export const CLEAN_UP_VOICE_WALKTHROUGH: Walkthrough = {
  id: 'clean-up-voice',
  title: 'Clean up voice',
  guide: { section: 'audio', anchor: 'clean-up-voice' },
  steps: [
    ...soundOnTimelineSteps,
    {
      id: 'clean-up-on',
      text: 'In the **Timeline List**, tick **Clean up voice** on the sound\'s row in the **Audio** section. If it is folded away, unfold it with **▸** first.',
      panel: 'timeline',
      target: (world) => {
        const first = firstTrack(world)
        if (first === null) return null
        return inListUnfolded(world, inList(`Clean up voice of ${first.position}`), first.position, 'Audio')
      },
      done: cleansUp,
    },
    trackSettingStep(
      'clean-up-mains',
      '**Mains** is the frequency of the electricity where this was recorded, guessed from your time zone. Change it if you recorded somewhere else, or press **Next**.',
      (position) => `Mains frequency of ${position}`,
      cleansUp,
    ),
  ],
  finish:
    'Done: low rumble and mains hum are gone from this sound, in the **Preview** and in the export. Hiss, echo and other voices stay. A video clip with sound has **Clean up voice** in its own row too.',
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

// ---------------------------------------------------------------------------
// The track's ⋯ (#1307, batch 16). End with video, Fit photos and Repeat to
// end of video are each greyed where there is nothing for them to do, so each
// walkthrough has a step that says what is missing, and follows the first
// track its item is not greyed for, read by the rule the menu itself reads.

const sameTime = (a: number, b: number): boolean => Math.abs(a - b) <= MARKER_TIME_EPSILON
const trackEnd = (track: AudioTrack): number => track.offset + effectiveDuration(track)

/** The Timeline List row of the first track `ready` holds for, else of the first track; null without one. */
const trackRow =
  (ready: (timeline: TimelineState, trackId: string) => boolean) =>
  (world: WalkthroughWorld): string | null => {
    const tracks = audioTracksOf(world.timeline)
    const index = Math.max(0, tracks.findIndex((track) => ready(world.timeline, track.id)))
    return tracks[index] === undefined ? null : `audio track ${tracks[index].name} at position ${index + 1}`
  }

/**
 * A track's **⋯** › `item`, behind the step `missing`, which shows while
 * every track has the item greyed. All are passed once `done` holds.
 */
function trackMenuSteps(
  item: string,
  offered: (timeline: TimelineState, trackId: string) => boolean,
  done: (world: WalkthroughWorld) => boolean,
  missing: { id: string; text: string; panel: 'library' | 'timeline'; target: (world: WalkthroughWorld) => WalkthroughTarget | null },
): WalkthroughStep[] {
  return [
    {
      ...missing,
      done: (world) => done(world) || audioTracksOf(world.timeline).some((track) => offered(world.timeline, track.id)),
    },
    ...rowMenuSteps(trackRow(offered), item, done, { row: 'the sound\'s row in the **Audio** section', section: 'Audio' }),
  ]
}

/**
 * Where another sound is added: the **Add** of the newest sound in the
 * library that is not on the timeline yet, else the top of the Media
 * library, with **Import clips** and **Free media…**.
 */
function addAnotherSound(world: WalkthroughWorld): WalkthroughTarget {
  const used = new Set(audioTracksOf(world.timeline).map((track) => track.name))
  const unused = world.library.filter((clip) => clip.kind === 'audio' && !used.has(clip.name)).at(-1)
  return { selector: unused === undefined ? '.library-panel .library-header' : `.library-panel [aria-label=${quoted(`Add ${unused.name} to timeline`)}]` }
}

/** Whether a sound ends where the video does, which End with video and Fit photos both leave. */
const endsWithVideo = (world: WalkthroughWorld): boolean => {
  const end = totalDuration(world.timeline)
  return end > 0 && audioTracksOf(world.timeline).some((track) => sameTime(trackEnd(track), end))
}

/** **End with video** (#1307, batch 16): a picture and a sound that runs past it, then the track's **⋯** › **End with video**. */
export const END_WITH_VIDEO_WALKTHROUGH: Walkthrough = {
  id: 'end-with-video',
  title: 'End with video',
  guide: { section: 'audio', anchor: 'end-with-video' },
  steps: [
    ...pictureSteps,
    ...soundOnTimelineSteps,
    ...trackMenuSteps('End with video', (timeline, id) => endWithVideoOutPoint(timeline, id) !== null, endsWithVideo, {
      id: 'needs-longer-sound',
      text: 'This is for a sound that runs past the end of the video, and yours stops before it. Add a longer sound here, then press its **Add**.',
      panel: 'library',
      target: addAnotherSound,
    }),
  ],
  finish:
    'Done: the sound now stops where the video does, and fades out before it. If the video gets longer or shorter later, choose **End with video** again.',
}

/** Whether a sound has been played again right after itself: another track of its clip starts where it ends. */
const repeats = (world: WalkthroughWorld): boolean => {
  const tracks = audioTracksOf(world.timeline)
  return tracks.some((track) =>
    tracks.some((other) => other.id !== track.id && other.clipId === track.clipId && sameTime(other.offset, trackEnd(track))),
  )
}

/** **Repeat to end of video** (#1307, batch 16): a picture and a sound shorter than it, then the track's **⋯** › **Repeat to end of video**. */
export const REPEAT_TO_END_WALKTHROUGH: Walkthrough = {
  id: 'repeat-to-end',
  title: 'Repeat to end of video',
  guide: { section: 'audio', anchor: 'repeat-to-end-of-video' },
  steps: [
    ...pictureSteps,
    ...soundOnTimelineSteps,
    ...trackMenuSteps('Repeat to end of video', (timeline, id) => repeatToEndPlan(timeline, id) !== null, repeats, {
      id: 'needs-shorter-sound',
      text:
        'This is for a sound that ends before the video does. To try it with yours, type an earlier **Out** here, for example 2, and press **Enter**. ' +
        `A very short sound, which would take more than ${REPEAT_TO_END_MAX_COPIES} copies, needs a shorter video.`,
      panel: 'timeline',
      target: (world) => {
        const first = firstTrack(world)
        if (first === null) return null
        return inListUnfolded(world, inList(`Trim out point of ${first.position} in seconds`), first.position, 'Audio')
      },
    }),
  ],
  finish:
    'Done: the sound plays again until the video ends, and its last copy fades out there. Each copy is a track of its own. **Undo** takes them all away at once.',
}

const isPhoto = (entry: { kind?: string }): boolean => entry.kind === 'image'
const hasPhotoEntry = (world: WalkthroughWorld): boolean => world.timeline.entries.some(isPhoto)

/**
 * **Fit photos to this track** (#1307, batch 16): a photo in the video, from
 * Sample media's **Images** or one's own, and a sound, then the track's
 * **⋯** › **Fit photos to this track**.
 */
export const FIT_PHOTOS_WALKTHROUGH: Walkthrough = {
  id: 'fit-photos',
  title: 'Fit photos to this track',
  guide: { section: 'audio', anchor: 'fit-photos-to-this-track' },
  steps: [
    ...addToLibrarySteps(
      {
        enable:
          'Add photos to work with: turn on **Sample media** from **File ▾** › **Plugins…** for sample images, ' +
          'or click **Import clips** and choose photos of your own.',
        add:
          'Add photos to work with: open **Free media…** and **Add** the sample **Images**, ' +
          'or click **Import clips** and choose photos of your own.',
        close: 'The photo is in your library. Close **Free media** once you have all you want.',
      },
      (world) => hasPhotoEntry(world) || world.library.some(isPhoto),
      hasPhotoEntry,
      'Images',
    ),
    {
      id: 'add-photo-to-timeline',
      text: 'Add the photo to the timeline: press its **Add**. Add more of them the same way if you like.',
      panel: 'library',
      target: (world) => {
        const photo = world.library.find(isPhoto)
        return photo === undefined ? null : { selector: `.library-panel [aria-label=${quoted(`Add ${photo.name} to timeline`)}]` }
      },
      done: hasPhotoEntry,
    },
    ...soundOnTimelineSteps,
    ...trackMenuSteps(
      'Fit photos to this track',
      (timeline, id) => fitPhotosShare(timeline, id) !== null,
      (world) => hasPhotoEntry(world) && endsWithVideo(world),
      {
        id: 'needs-longer-sound',
        text: 'The sound leaves the photos no time to show: it is too short for them, or the videos beside them already last as long. Add a longer sound here, then press its **Add**.',
        panel: 'library',
        target: addAnotherSound,
      },
    ),
  ],
  finish:
    'Done: every photo now shows for the same time, and the video ends with the sound. If you add a photo or change the sound, choose **Fit photos to this track** again.',
}

const hasVolumeChange = (world: WalkthroughWorld): boolean => (firstTrack(world)?.track.volumeChanges ?? []).length > 0

/** The open **+ Effect ▾** menu of the track at `position`. */
const trackEffectMenu = (position: string): string => `[role="menu"][aria-label=${quoted(`+ Effect on ${position}`)}]`

/** **Volume change** (#1307, batch 16): a sound, **+ Effect ▾** › **Volume change** on its row, then when, how long and how loud. */
export const VOLUME_CHANGE_WALKTHROUGH: Walkthrough = {
  id: 'volume-change',
  title: 'Volume change',
  guide: { section: 'audio', anchor: 'volume-change' },
  steps: [
    ...soundOnTimelineSteps,
    {
      id: 'open-track-effect-menu',
      text: 'In the **Timeline List**, click **+ Effect ▾** on the sound\'s row in the **Audio** section.',
      panel: 'timeline',
      target: (world) => {
        const first = firstTrack(world)
        return first === null ? null : inListUnfolded(world, inList(`+ Effect on ${first.position}`), first.position, 'Audio')
      },
      done: (world) => {
        const first = firstTrack(world)
        return hasVolumeChange(world) || (first !== null && world.present({ selector: trackEffectMenu(first.position) }))
      },
    },
    {
      id: 'choose-volume-change',
      text: 'Choose **Volume change**.',
      panel: 'timeline',
      target: (world) => {
        const first = firstTrack(world)
        return first === null ? null : { selector: `${trackEffectMenu(first.position)} [role="menuitem"]`, text: 'Volume change' }
      },
      done: hasVolumeChange,
    },
    trackSettingStep(
      'volume-change-time',
      '**at** is when the change begins, in seconds into the sound, and **length** is how long it lasts. Change them, or press **Next**.',
      (position) => [`Volume change 1 start of ${position} in seconds`, `Volume change 1 length of ${position} in seconds`],
      hasVolumeChange,
    ),
    trackSettingStep(
      'volume-change-level',
      '**level** is how loud that stretch is: 0 is silent, 1 is unchanged and 2 is twice as loud. Change it, or press **Next**.',
      (position) => `Volume change 1 level of ${position} (0 to ${MAX_VOLUME})`,
      hasVolumeChange,
    ),
  ],
  finish:
    'Done: the sound slides to that level and back again. A video clip with sound has **Volume change** in its own **+ Effect ▾** too.',
}

/** **Extract audio** (#1307, batch 16): a video in the library, then its **⋯** › **Extract audio**. */
export const EXTRACT_AUDIO_WALKTHROUGH: Walkthrough = {
  id: 'extract-audio',
  title: 'Extract audio',
  guide: { section: 'audio', anchor: 'extract-audio' },
  steps: [
    ...clipInLibrarySteps,
    ...libraryMenuSteps('Extract audio', (world) => world.library.some((clip) => clip.extractedFrom !== undefined), {
      open: 'In the **Media library**, click the **⋯** on a video that has sound. Of the sample clips, that is **Countdown**.',
      clipOf: (world) => world.library.find((clip) => clip.kind === 'video'),
    }),
  ],
  finish:
    'Done: the video\'s sound is now a clip of its own in the **Media library**, with **(audio)** after its name. Its **Add** makes it an audio track. The video keeps its sound, so tick the video\'s **Mute** if you do not want both.',
}

/** The page's walkthroughs. */
export const AUDIO_WALKTHROUGHS: readonly Walkthrough[] = [
  AUDIO_TRACK_WALKTHROUGH,
  VOLUME_WALKTHROUGH,
  CLEAN_UP_VOICE_WALKTHROUGH,
  MATCH_LEVELS_WALKTHROUGH,
  AUDIO_FADE_WALKTHROUGH,
  DUCK_WALKTHROUGH,
  DUCK_LEVEL_WALKTHROUGH,
  END_WITH_VIDEO_WALKTHROUGH,
  FIT_PHOTOS_WALKTHROUGH,
  REPEAT_TO_END_WALKTHROUGH,
  VOLUME_CHANGE_WALKTHROUGH,
  EXTRACT_AUDIO_WALKTHROUGH,
]
