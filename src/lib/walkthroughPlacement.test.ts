import { describe, expect, it } from 'vitest'
import { boxesOverlap, BUBBLE_GAP, clipBox, placeBubble, WINDOW_MARGIN } from './walkthroughPlacement'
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

/**
 * The bubble keeps off what the step has open (#1313, from the customer's
 * note on #1310): View ▾'s menu hangs below the View button, so "below the
 * control" is right over the Timeline item the step asks for.
 */
describe('placeBubble with boxes to avoid (#1313)', () => {
  const box = (placed: BubblePlacement): Box => ({ left: placed.left, top: placed.top, ...SIZE })
  // The View button near the top right, its menu open below it, wider than it.
  const view = { left: 960, top: 6, width: 60, height: 24 }
  const viewMenu = { left: 960, top: 34, width: 150, height: 190 }

  it('goes on the first side of the control that keeps off the menu', () => {
    const placed = placeBubble(view, SIZE, VIEW, [viewMenu])
    expect(placed.side).not.toBe('below')
    expect(boxesOverlap(box(placed), viewMenu)).toBe(false)
    expect(overlaps(placed, view)).toBe(false)
    expect(inside(placed)).toBe(true)
    // The first side that fits and is clear: above has no room, and to the
    // right the bubble would cross the menu, so it goes to the left.
    expect(placed.side).toBe('left')
    expect(placed.left).toBe(view.left - BUBBLE_GAP - SIZE.width)
  })

  it('places as before when nothing is avoided, or when the menu is not in the way', () => {
    expect(placeBubble(view, SIZE, VIEW, [])).toEqual(placeBubble(view, SIZE, VIEW))
    const elsewhere = { left: 20, top: 500, width: 150, height: 100 }
    expect(placeBubble(view, SIZE, VIEW, [elsewhere])).toEqual(placeBubble(view, SIZE, VIEW))
  })

  it('beside the control and the menu together when no side of the control alone is clear', () => {
    // The View button at the left edge: no room to its left, and the menu
    // below and to its right. Beside the pair, the bubble goes right of the menu.
    const leftView = { left: 8, top: 6, width: 60, height: 24 }
    const menu = { left: 8, top: 34, width: 150, height: 190 }
    const placed = placeBubble(leftView, SIZE, VIEW, [menu])
    expect(placed.side).toBe('right')
    expect(placed.left).toBe(menu.left + menu.width + BUBBLE_GAP)
    expect(boxesOverlap(box(placed), menu)).toBe(false)
    expect(overlaps(placed, leftView)).toBe(false)
    expect(inside(placed)).toBe(true)
    // Still aligned on the control, slid inside the window: the control's
    // middle is level with the bubble's edge, where the arrow points.
    const middle = leftView.top + leftView.height / 2
    expect(middle).toBeGreaterThanOrEqual(placed.top)
    expect(middle).toBeLessThanOrEqual(placed.top + SIZE.height)
  })

  it('keeps off the rest of the menu when the control is an item in it', () => {
    // + Effect ▾ open, the bubble pointing at its Zoom item.
    const menu = { left: 680, top: 585, width: 145, height: 90 }
    const zoom = { left: 686, top: 588, width: 138, height: 22 }
    const placed = placeBubble(zoom, SIZE, VIEW, [menu])
    expect(boxesOverlap(box(placed), menu)).toBe(false)
    expect(overlaps(placed, zoom)).toBe(false)
    expect(inside(placed)).toBe(true)
  })

  it('falls back to the old rule when no side keeps off the menu', () => {
    // A menu filling the window: nowhere is clear of it.
    const everywhere = { left: 0, top: 0, width: VIEW.width, height: VIEW.height }
    const target = { left: 600, top: 300, width: 80, height: 24 }
    expect(placeBubble(target, SIZE, VIEW, [everywhere])).toEqual(placeBubble(target, SIZE, VIEW))
    expect(placeBubble(null, SIZE, VIEW, [everywhere]).side).toBe('none')
  })

  it('counts touching edges as clear, not overlapping', () => {
    expect(boxesOverlap({ left: 0, top: 0, width: 10, height: 10 }, { left: 10, top: 0, width: 10, height: 10 })).toBe(false)
    expect(boxesOverlap({ left: 0, top: 0, width: 10, height: 10 }, { left: 9, top: 9, width: 10, height: 10 })).toBe(true)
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

  it('with no control, keeps off an open dialog\'s buttons when the bottom centre would cover them (#1307)', () => {
    // The Export dialog's actions row at 1280x800, and at 390x700, where only above has room.
    const row = { left: 469, top: 738, width: 342, height: 22 }
    const beside = placeBubble(null, SIZE, { width: 1280, height: 800 }, [row])
    expect(boxesOverlap({ left: beside.left, top: beside.top, ...SIZE }, row)).toBe(false)
    expect(beside).toMatchObject({ side: 'none', left: row.left + row.width + BUBBLE_GAP })
    const narrow = { left: 37, top: 646, width: 316, height: 22 }
    expect(placeBubble(null, SIZE, { width: 390, height: 700 }, [narrow])).toMatchObject({
      side: 'none',
      top: narrow.top - BUBBLE_GAP - SIZE.height,
    })
    // Buttons the bottom centre does not cover move nothing.
    const high = { ...row, top: 100 }
    expect(placeBubble(null, SIZE, VIEW, [high])).toEqual(placeBubble(null, SIZE, VIEW))
  })

  it('with no control, or no side with room, sits at the bottom centre', () => {
    expect(placeBubble(null, SIZE, VIEW)).toMatchObject({ side: 'none', left: 480 })
    const everywhere = { left: 0, top: 0, width: 1280, height: 720 }
    expect(placeBubble(everywhere, SIZE, VIEW).side).toBe('none')
  })
})
