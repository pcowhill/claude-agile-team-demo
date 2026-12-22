import { describe, expect, it } from 'vitest'
import type { TimelineEntry } from '../timeline'
import { entry, halves, shownId, world } from '../../test/walkthroughWorld'
import { currentStep } from './engine'
import { TIMELINE_SPLIT_WALKTHROUGH } from './graphicalTimeline'

/**
 * The Timeline page's walkthroughs, step by step.
 */

describe('the Timeline page\'s split walkthrough (#1307, batch 1)', () => {
  it("Split on the Timeline: the playhead from the ruler, then the Timeline's Split", () => {
    const at = (entries: TimelineEntry[], playhead: number) =>
      currentStep(TIMELINE_SPLIT_WALKTHROUGH, world({ timeline: { entries }, library: [{ kind: 'video', name: 'clip.webm' }], playhead }))
    const move = at([entry({ id: 'e1' })], 0)
    expect(shownId(move)).toBe('move-playhead')
    if (move.kind !== 'step') throw new Error('expected a step')
    expect(move.step.panel).toBe('tracks')
    const split = at([entry({ id: 'e1' })], 4)
    expect(shownId(split)).toBe('press-split')
    if (split.kind !== 'step') throw new Error('expected a step')
    expect(split.step.target(world())?.selector).toBe('.track-timeline [data-testid="tt-split"]')
    expect(shownId(at(halves, 4))).toBe('finish')
  })
})
