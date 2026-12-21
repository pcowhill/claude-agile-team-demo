import { describe, expect, it } from 'vitest'
import { BUBBLE_GAP, clipBox, placeBubble, WINDOW_MARGIN } from './walkthroughPlacement'
import type { Box, BubblePlacement } from './walkthroughPlacement'

/**
 * Where a walkthrough's bubble goes (#1303): beside its control, on the
 * first side with room, inside the window, never over the control. The
 * browser test measures the same in the app at 1280 and 360 px.
 */

const VIEW = { width: 1280, height: 720 }
const SIZE = { width: 320, height: 120 }

/** Whether the placed bubble overlaps the target. */
const overlaps = (placed: BubblePlacement, target: Box): boolean =>
  placed.left < target.left + target.width &&
  target.left < placed.left + SIZE.width &&
  placed.top < target.top + target.height &&
  target.top < placed.top + SIZE.height

const inside = (placed: BubblePlacement, view = VIEW): boolean =>
  placed.left >= WINDOW_MARGIN &&
  placed.top >= WINDOW_MARGIN &&
  placed.left + SIZE.width <= view.width - WINDOW_MARGIN &&
  placed.top + SIZE.height <= view.height - WINDOW_MARGIN

/**
 * What of a control the walkthrough outlines (#1309): the part its
 * scrolling panels and the window show, so a control scrolled out of its
 * panel is never outlined over what lies beyond it.
 */
describe('clipBox (#1309)', () => {
  const panel = { left: 0, top: 300, width: 700, height: 100 }
  const window700 = { left: 0, top: 0, width: 700, height: 800 }

  it('keeps a control that lies inside every clip whole', () => {
    const field = { left: 20, top: 320, width: 60, height: 24 }
    expect(clipBox(field, [panel, window700])).toEqual(field)
  })

  it("cuts a control at its panel's edge when part of it has scrolled out", () => {
    // Scrolled up 10 px past the panel's top: only its lower 14 px show.
    expect(clipBox({ left: 20, top: 290, width: 60, height: 24 }, [panel, window700])).toEqual({
      left: 20,
      top: 300,
      width: 60,
      height: 14,
    })
  })

  it('gives nothing for a control scrolled wholly out of its panel, though it is still in the window', () => {
    expect(clipBox({ left: 20, top: 250, width: 60, height: 24 }, [panel, window700])).toBeNull()
    // Exactly at the edge is nothing too: no box of zero height.
    expect(clipBox({ left: 20, top: 276, width: 60, height: 24 }, [panel, window700])).toBeNull()
  })

  it('applies every clip: a list inside the panel cuts it further', () => {
    const list = { left: 10, top: 330, width: 200, height: 40 }
    expect(clipBox({ left: 150, top: 360, width: 100, height: 30 }, [list, panel, window700])).toEqual({
      left: 150,
      top: 360,
      width: 60,
      height: 10,
    })
  })

  it('with no clips, returns the box itself', () => {
    const box = { left: 5, top: 6, width: 7, height: 8 }
    expect(clipBox(box, [])).toEqual(box)
  })
})

describe('placeBubble (#1303)', () => {
  it('goes below a control with room under it, centred on it, the arrow at its centre', () => {
    const target = { left: 600, top: 100, width: 80, height: 30 }
    const placed = placeBubble(target, SIZE, VIEW)
    expect(placed).toMatchObject({ side: 'below', top: 130 + BUBBLE_GAP, left: 640 - 160, arrow: 160 })
    expect(overlaps(placed, target)).toBe(false)
  })

  it('goes above a control near the bottom, then beside one as tall as the window allows', () => {
    const low = { left: 600, top: 650, width: 80, height: 30 }
    expect(placeBubble(low, SIZE, VIEW).side).toBe('above')
    const tall = { left: 100, top: 50, width: 80, height: 620 }
    const placed = placeBubble(tall, SIZE, VIEW)
    expect(placed.side).toBe('right')
    expect(overlaps(placed, tall)).toBe(false)
    const tallAtRight = { left: 1100, top: 50, width: 80, height: 620 }
    expect(placeBubble(tallAtRight, SIZE, VIEW).side).toBe('left')
  })

  it('slides along its side to stay inside the window, the arrow still at the control', () => {
    const corner = { left: 1240, top: 100, width: 30, height: 30 }
    const placed = placeBubble(corner, SIZE, VIEW)
    expect(placed.side).toBe('below')
    expect(inside(placed)).toBe(true)
    expect(placed.left + placed.arrow).toBeCloseTo(1240 + 15 - 0, 0)
  })

  it('in a narrow window, stays inside it and off the control', () => {
    const view = { width: 360, height: 640 }
    for (const target of [
      { left: 10, top: 300, width: 120, height: 24 },
      { left: 240, top: 20, width: 100, height: 30 },
      { left: 20, top: 560, width: 300, height: 40 },
    ]) {
      const placed = placeBubble(target, SIZE, view)
      expect(inside(placed, view), JSON.stringify(target)).toBe(true)
      expect(overlaps(placed, target), JSON.stringify(target)).toBe(false)
    }
  })

  it('with no control, or no side with room, sits at the bottom centre', () => {
    expect(placeBubble(null, SIZE, VIEW)).toMatchObject({ side: 'none', left: 480 })
    const everywhere = { left: 0, top: 0, width: 1280, height: 720 }
    expect(placeBubble(everywhere, SIZE, VIEW).side).toBe('none')
  })
})
