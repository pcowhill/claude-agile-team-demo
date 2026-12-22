import { audioTracksOf } from '../timeline'
import type { AudioTrack } from '../timeline'
import type { Walkthrough, WalkthroughStep, WalkthroughWorld } from './engine'
import { clipOnTimelineSteps, inList, inListUnfolded, soundOnTimelineSteps } from './sequences'

/** The walkthroughs of the guide's **Audio** page (`audio.md`). */

/** The project's first audio track, with the words its Timeline List row is named by, or null. */
function firstTrack(world: WalkthroughWorld): { track: AudioTrack; position: string } | null {
  const track = audioTracksOf(world.timeline)[0]
  // The row's accessible names (`Timeline.tsx`): "audio track <name> at position <n>".
  return track === undefined ? null : { track, position: `audio track ${track.name} at position 1` }
}
const ducks = (world: WalkthroughWorld): boolean => firstTrack(world)?.track.duck === true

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
    {
      id: 'duck-level',
      text:
        'The field after **to** is how far the other sound drops while this track plays: a fraction of its own volume, 0 for silence, 1 for no drop. Change it, or press **Next**.',
      panel: 'timeline',
      next: true,
      subject: (world) => firstTrack(world)?.track.id ?? null,
      target: (world) => {
        const first = firstTrack(world)
        if (first === null) return null
        return inListUnfolded(world, inList(`Duck level of ${first.position} (0 to 1)`), first.position, 'Audio')
      },
      done: ducks,
    },
  ],
  finish:
    'Done: the other sound drops to that level while the track plays. Each track has a level of its own, and turning **Duck others** off keeps it for next time.',
}

/** The page's walkthroughs. */
export const AUDIO_WALKTHROUGHS: readonly Walkthrough[] = [
  DUCK_WALKTHROUGH,
  DUCK_LEVEL_WALKTHROUGH,
]
