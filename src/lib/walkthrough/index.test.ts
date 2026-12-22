import { describe, expect, it } from 'vitest'
import guide from 'virtual:user-guide'
import { walkthroughForHeading, WALKTHROUGHS } from './index'

describe('every walkthrough names a guide section that exists (#1303)', () => {
  it.each(WALKTHROUGHS.map((each) => [each.id, each] as const))('%s', (_id, walkthrough) => {
    const section = guide.sections.find((candidate) => candidate.id === walkthrough.guide.section)
    expect(section, `guide section ${walkthrough.guide.section}`).toBeDefined()
    const anchors = section!.blocks.flatMap((block) => (block.kind === 'heading' ? [block.anchor] : []))
    expect(anchors).toContain(walkthrough.guide.anchor)
    expect(walkthroughForHeading(walkthrough.guide.section, walkthrough.guide.anchor as string)).toBe(walkthrough)
  })

  it('step ids are unique within a walkthrough', () => {
    for (const walkthrough of WALKTHROUGHS) {
      const ids = walkthrough.steps.map((step) => step.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
})
