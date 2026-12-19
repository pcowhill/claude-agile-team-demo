import { describe, expect, it } from 'vitest'
import {
  drawSequenceFade,
  sequenceFadeAlphaAt,
  sequenceFadeGainAt,
  sequenceFadeLevel,
  withoutSequenceFades,
} from './sequenceFade'
import { timelineHistoryReducer } from './history'
import type { TimelineHistory } from './history'
import type { TimelineEntry, TimelineState } from './timeline'
import { sequenceFadeRoom, timelineReducer } from './timeline'

/**
 * Fade in from black and fade out to black (#1232): the shared rule both
 * renderers paint, and the reducer that stores the two fades.
 */

const entry = (id: string, length: number): TimelineEntry => ({
  id,
  clipId: `c-${id}`,
  name: `${id}.webm`,
  duration: 20,
  url: `blob:${id}`,
  inPoint: 0,
  outPoint: length,
})

/** One 4 s entry, the shape the issue's export criterion uses. */
const single: TimelineState = { entries: [entry('a', 4)] }

/** Three entries: 3 s, 1.5 s and 2 s. */
const three: TimelineState = { entries: [entry('a', 3), entry('b', 1.5), entry('c', 2)] }

describe('sequenceFadeLevel (#1232)', () => {
  it('a 1 s fade-in is black at 0 s, half at 0.5 s and full from 1 s', () => {
    expect(sequenceFadeLevel(1, 0, 4, 0)).toBe(0)
    expect(sequenceFadeLevel(1, 0, 4, 0.5)).toBe(0.5)
    expect(sequenceFadeLevel(1, 0, 4, 0.25)).toBe(0.25)
    expect(sequenceFadeLevel(1, 0, 4, 1)).toBe(1)
    expect(sequenceFadeLevel(1, 0, 4, 2.5)).toBe(1)
    expect(sequenceFadeLevel(1, 0, 4, 4)).toBe(1)
  })

  it('a 1 s fade-out mirrors it at the end', () => {
    expect(sequenceFadeLevel(0, 1, 4, 3)).toBe(1)
    expect(sequenceFadeLevel(0, 1, 4, 3.5)).toBe(0.5)
    expect(sequenceFadeLevel(0, 1, 4, 3.75)).toBe(0.25)
    expect(sequenceFadeLevel(0, 1, 4, 4)).toBe(0)
    expect(sequenceFadeLevel(0, 1, 4, 0)).toBe(1)
  })

  it('no fade changes nothing, at any time', () => {
    for (const time of [-1, 0, 0.5, 2, 4, 5]) expect(sequenceFadeLevel(0, 0, 4, time)).toBe(1)
  })

  it('times outside the sequence stay at the ends', () => {
    expect(sequenceFadeLevel(1, 1, 4, -0.5)).toBe(0)
    expect(sequenceFadeLevel(1, 1, 4, 4.5)).toBe(0)
  })

  it('overlapping fades multiply: a 2 s sequence with 1.5 s each way', () => {
    // At 1 s: 1/1.5 into the fade-in and 1/1.5 out of the fade-out.
    expect(sequenceFadeLevel(1.5, 1.5, 2, 1)).toBeCloseTo((1 / 1.5) * (1 / 1.5), 12)
  })
})

describe('sequenceFadeAlphaAt (#1232)', () => {
  it('reads the state\'s fades against its own length', () => {
    const faded: TimelineState = { ...single, fadeFromBlack: { duration: 1 }, fadeToBlack: { duration: 1 } }
    expect(sequenceFadeAlphaAt(faded, 0)).toBe(1)
    expect(sequenceFadeAlphaAt(faded, 0.5)).toBe(0.5)
    expect(sequenceFadeAlphaAt(faded, 1.5)).toBe(0)
    expect(sequenceFadeAlphaAt(faded, 2.5)).toBe(0)
    expect(sequenceFadeAlphaAt(faded, 3.5)).toBe(0.5)
    expect(sequenceFadeAlphaAt(faded, 4)).toBe(1)
  })

  it('is 0 everywhere for a state with no fade', () => {
    for (const time of [0, 0.5, 2, 4]) expect(sequenceFadeAlphaAt(single, time)).toBe(0)
  })

  it('takes a precomputed length, which the export passes once', () => {
    const faded: TimelineState = { ...single, fadeToBlack: { duration: 2 } }
    expect(sequenceFadeAlphaAt(faded, 5, 6)).toBe(0.5)
  })
})

describe('drawSequenceFade (#1232)', () => {
  const recorder = () => {
    const calls: string[] = []
    const context = {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '',
      save: () => calls.push('save'),
      restore: () => {
        context.globalAlpha = 1
        calls.push('restore')
      },
      fillRect: (x: number, y: number, width: number, height: number) =>
        calls.push(`fill(${context.fillStyle}, ${x}, ${y}, ${width}, ${height}) at ${context.globalAlpha}`),
    }
    return { context, calls }
  }

  it('fills the frame black at the alpha, inside save and restore', () => {
    const { context, calls } = recorder()
    drawSequenceFade(context as unknown as CanvasRenderingContext2D, 0.25, 320, 180)
    expect(calls).toEqual(['save', 'fill(#000, 0, 0, 320, 180) at 0.25', 'restore'])
    expect(context.globalAlpha).toBe(1)
  })

  it('draws nothing at alpha 0, so a fade-free frame keeps its exact calls', () => {
    const { context, calls } = recorder()
    drawSequenceFade(context as unknown as CanvasRenderingContext2D, 0, 320, 180)
    expect(calls).toEqual([])
  })
})

describe('withoutSequenceFades (#1232): the visual editors\' picture', () => {
  it('drops both fades and keeps everything else', () => {
    const faded: TimelineState = { ...three, fadeFromBlack: { duration: 1 }, fadeToBlack: { duration: 1 } }
    const picture = withoutSequenceFades(faded)
    expect(picture).toEqual(three)
    expect(sequenceFadeAlphaAt(picture, 0)).toBe(0)
  })

  it('returns a fade-free state itself', () => {
    expect(withoutSequenceFades(three)).toBe(three)
  })
})

describe('sequenceFadeGainAt (#1234): the sound of a fade with sound', () => {
  const withSound = (fadeIn?: number, fadeOut?: number): TimelineState => ({
    ...single,
    ...(fadeIn === undefined ? {} : { fadeFromBlack: { duration: fadeIn, withSound: true as const } }),
    ...(fadeOut === undefined ? {} : { fadeToBlack: { duration: fadeOut, withSound: true as const } }),
  })

  it('a 1 s fade-in with sound is silent at 0 s, at half gain at 0.5 s, and full from 1 s', () => {
    const state = withSound(1)
    expect(sequenceFadeGainAt(state, 0)).toBe(0)
    expect(sequenceFadeGainAt(state, 0.25)).toBe(0.25)
    expect(sequenceFadeGainAt(state, 0.5)).toBe(0.5)
    expect(sequenceFadeGainAt(state, 1)).toBe(1)
    expect(sequenceFadeGainAt(state, 2.5)).toBe(1)
    expect(sequenceFadeGainAt(state, 4)).toBe(1)
  })

  it('a 1 s fade-out with sound mirrors it at the end of the 4 s sequence', () => {
    const state = withSound(undefined, 1)
    expect(sequenceFadeGainAt(state, 0)).toBe(1)
    expect(sequenceFadeGainAt(state, 3)).toBe(1)
    expect(sequenceFadeGainAt(state, 3.5)).toBe(0.5)
    expect(sequenceFadeGainAt(state, 3.75)).toBe(0.25)
    expect(sequenceFadeGainAt(state, 4)).toBe(0)
  })

  it('unticked, the gain is 1 throughout, while the picture still fades', () => {
    const pictureOnly: TimelineState = { ...single, fadeFromBlack: { duration: 1 }, fadeToBlack: { duration: 1 } }
    for (const time of [0, 0.5, 1, 2, 3.5, 4]) expect(sequenceFadeGainAt(pictureOnly, time)).toBe(1)
    expect(sequenceFadeAlphaAt(pictureOnly, 0)).toBe(1)
    // And with no fade at all.
    for (const time of [0, 2, 4]) expect(sequenceFadeGainAt(single, time)).toBe(1)
  })

  it('follows only the ticked end: a fade-in with sound beside a picture-only fade-out', () => {
    const mixed: TimelineState = {
      ...single,
      fadeFromBlack: { duration: 1, withSound: true },
      fadeToBlack: { duration: 1 },
    }
    expect(sequenceFadeGainAt(mixed, 0.5)).toBe(0.5)
    expect(sequenceFadeGainAt(mixed, 3.5)).toBe(1)
    expect(sequenceFadeGainAt(mixed, 4)).toBe(1)
  })

  it('has the picture\'s shape exactly, so sound and frame rise together', () => {
    const both = withSound(1.5, 1.5)
    for (const time of [0, 0.3, 0.75, 1.5, 2, 2.8, 3.6, 4]) {
      expect(sequenceFadeGainAt(both, time)).toBeCloseTo(1 - sequenceFadeAlphaAt(both, time), 12)
    }
  })

  it('takes a precomputed length, as the renderers pass it once', () => {
    expect(sequenceFadeGainAt(withSound(undefined, 1), 9.5, 10)).toBe(0.5)
  })
})

describe('With sound in the reducer (#1234)', () => {
  const faded = timelineReducer(
    timelineReducer(three, { type: 'sequence-fade-set', end: 'in', duration: 1 }),
    { type: 'sequence-fade-set', end: 'out', duration: 1.5 },
  )

  it('a new fade is picture-only, and ticking and unticking store and drop the key', () => {
    expect(faded.fadeFromBlack).toEqual({ duration: 1 })
    const ticked = timelineReducer(faded, { type: 'sequence-fade-sound-set', end: 'in', withSound: true })
    expect(ticked.fadeFromBlack).toEqual({ duration: 1, withSound: true })
    expect(ticked.fadeToBlack).toBe(faded.fadeToBlack)
    const unticked = timelineReducer(ticked, { type: 'sequence-fade-sound-set', end: 'in', withSound: false })
    expect(unticked.fadeFromBlack).toEqual({ duration: 1 })
    expect('withSound' in unticked.fadeFromBlack!).toBe(false)
    expect(unticked).toEqual(faded)
  })

  it('ticking a state already ticked, or a fade that is not set, is a same-reference no-op', () => {
    const ticked = timelineReducer(faded, { type: 'sequence-fade-sound-set', end: 'out', withSound: true })
    expect(timelineReducer(ticked, { type: 'sequence-fade-sound-set', end: 'out', withSound: true })).toBe(ticked)
    expect(timelineReducer(faded, { type: 'sequence-fade-sound-set', end: 'out', withSound: false })).toBe(faded)
    expect(timelineReducer(three, { type: 'sequence-fade-sound-set', end: 'in', withSound: true })).toBe(three)
  })

  it('a new length keeps the tick, a clamp keeps it, and removing the fade drops it with the fade', () => {
    const ticked = timelineReducer(faded, { type: 'sequence-fade-sound-set', end: 'out', withSound: true })
    const longer = timelineReducer(ticked, { type: 'sequence-fade-set', end: 'out', duration: 2 })
    expect(longer.fadeToBlack).toEqual({ duration: 2, withSound: true })
    // The last entry, c, retrimmed to 0.75 s: the fade shortens and keeps its sound.
    const trimmed = timelineReducer(longer, { type: 'entry-trimmed', id: 'c', inPoint: 0, outPoint: 0.75 })
    expect(trimmed.fadeToBlack).toEqual({ duration: 0.75, withSound: true })
    const removed = timelineReducer(longer, { type: 'sequence-fade-removed', end: 'out' })
    const readded = timelineReducer(removed, { type: 'sequence-fade-set', end: 'out', duration: 1 })
    expect(readded.fadeToBlack).toEqual({ duration: 1 })
  })

  it('ticking and unticking are one Undo step each', () => {
    let history: TimelineHistory = { past: [], present: faded, future: [] }
    const steps = [
      { type: 'sequence-fade-sound-set', end: 'in', withSound: true },
      { type: 'sequence-fade-sound-set', end: 'out', withSound: true },
      { type: 'sequence-fade-sound-set', end: 'in', withSound: false },
    ] as const
    const states = [faded]
    for (const step of steps) {
      history = timelineHistoryReducer(history, step)
      states.push(history.present)
    }
    expect(history.past).toHaveLength(steps.length)
    for (let index = steps.length - 1; index >= 0; index--) {
      history = timelineHistoryReducer(history, { type: 'edit-undone' })
      expect(history.present).toBe(states[index])
    }
  })
})

describe('the sequence fades in the reducer (#1232)', () => {
  it('setting a fade stores it; changing it replaces the length; removing it drops the key', () => {
    const faded = timelineReducer(three, { type: 'sequence-fade-set', end: 'in', duration: 1 })
    expect(faded.fadeFromBlack).toEqual({ duration: 1 })
    expect(faded.fadeToBlack).toBeUndefined()
    const longer = timelineReducer(faded, { type: 'sequence-fade-set', end: 'in', duration: 2 })
    expect(longer.fadeFromBlack).toEqual({ duration: 2 })
    const both = timelineReducer(longer, { type: 'sequence-fade-set', end: 'out', duration: 1.5 })
    expect(both.fadeToBlack).toEqual({ duration: 1.5 })
    const removed = timelineReducer(both, { type: 'sequence-fade-removed', end: 'in' })
    expect('fadeFromBlack' in removed).toBe(false)
    expect(removed.fadeToBlack).toEqual({ duration: 1.5 })
    expect(timelineReducer(removed, { type: 'sequence-fade-removed', end: 'out' })).toEqual(three)
  })

  it('each set, change and removal is one Undo step', () => {
    let history: TimelineHistory = { past: [], present: three, future: [] }
    const steps = [
      { type: 'sequence-fade-set', end: 'in', duration: 1 },
      { type: 'sequence-fade-set', end: 'in', duration: 2 },
      { type: 'sequence-fade-set', end: 'out', duration: 1 },
      { type: 'sequence-fade-removed', end: 'in' },
      { type: 'sequence-fade-removed', end: 'out' },
    ] as const
    const states = [three]
    for (const step of steps) {
      history = timelineHistoryReducer(history, step)
      states.push(history.present)
    }
    expect(history.past).toHaveLength(steps.length)
    for (let index = steps.length - 1; index >= 0; index--) {
      history = timelineHistoryReducer(history, { type: 'edit-undone' })
      expect(history.present).toBe(states[index])
    }
  })

  it('a fade longer than its end entry is clamped to that entry\'s length', () => {
    const fadeIn = timelineReducer(three, { type: 'sequence-fade-set', end: 'in', duration: 10 })
    expect(fadeIn.fadeFromBlack).toEqual({ duration: 3 })
    const fadeOut = timelineReducer(three, { type: 'sequence-fade-set', end: 'out', duration: 10 })
    expect(fadeOut.fadeToBlack).toEqual({ duration: 2 })
    expect(sequenceFadeRoom(three, 'in')).toBe(3)
    expect(sequenceFadeRoom(three, 'out')).toBe(2)
  })

  it('re-setting the stored length, or removing an absent fade, is a same-reference no-op', () => {
    const faded = timelineReducer(three, { type: 'sequence-fade-set', end: 'in', duration: 1 })
    expect(timelineReducer(faded, { type: 'sequence-fade-set', end: 'in', duration: 1 })).toBe(faded)
    // Clamped to the same stored length: still nothing to change.
    const clamped = timelineReducer(three, { type: 'sequence-fade-set', end: 'in', duration: 10 })
    expect(timelineReducer(clamped, { type: 'sequence-fade-set', end: 'in', duration: 12 })).toBe(clamped)
    expect(timelineReducer(three, { type: 'sequence-fade-removed', end: 'out' })).toBe(three)
  })

  it('refuses a length that is not above zero, or not finite, and any fade on an empty sequence', () => {
    for (const duration of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(timelineReducer(three, { type: 'sequence-fade-set', end: 'in', duration })).toBe(three)
    }
    const empty: TimelineState = { entries: [] }
    expect(timelineReducer(empty, { type: 'sequence-fade-set', end: 'out', duration: 1 })).toBe(empty)
  })

  it('stays at the sequence\'s start when entries are reordered, re-clamped to the new first entry', () => {
    const faded = timelineReducer(three, { type: 'sequence-fade-set', end: 'in', duration: 2.5 })
    // b (1.5 s) moves to the front: the fade stays at the start, now 1.5 s.
    const moved = timelineReducer(faded, { type: 'entry-moved', id: 'b', to: 0 })
    expect(moved.entries.map((each) => each.id)).toEqual(['b', 'a', 'c'])
    expect(moved.fadeFromBlack).toEqual({ duration: 1.5 })
  })

  it('a retrim of the last entry shortens the fade-out with it, and other edits carry both', () => {
    const faded = timelineReducer(
      timelineReducer(three, { type: 'sequence-fade-set', end: 'in', duration: 1 }),
      { type: 'sequence-fade-set', end: 'out', duration: 2 },
    )
    const trimmed = timelineReducer(faded, { type: 'entry-trimmed', id: 'c', inPoint: 0, outPoint: 0.75 })
    expect(trimmed.fadeToBlack).toEqual({ duration: 0.75 })
    expect(trimmed.fadeFromBlack).toBe(faded.fadeFromBlack)
    // A transition on the first boundary leaves both fades as they were.
    const withTransition = timelineReducer(faded, {
      type: 'transition-set',
      beforeId: 'a',
      afterId: 'b',
      transition: { type: 'crossfade', duration: 0.5 },
    })
    expect(withTransition.transitions).toHaveLength(1)
    expect(withTransition.fadeFromBlack).toBe(faded.fadeFromBlack)
    expect(withTransition.fadeToBlack).toBe(faded.fadeToBlack)
  })

  it('removing every entry removes the fades, which have no end to sit at', () => {
    const faded = timelineReducer(single, { type: 'sequence-fade-set', end: 'in', duration: 1 })
    const emptied = timelineReducer(faded, { type: 'entry-removed', id: 'a' })
    expect(emptied.entries).toEqual([])
    expect('fadeFromBlack' in emptied).toBe(false)
  })
})
