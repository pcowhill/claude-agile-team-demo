/**
 * Where a walkthrough's bubble goes (#1303, #1301): beside the control it
 * points at, on whichever side has room, so it never covers that control,
 * and always inside the window. Pure, so the rule is unit-tested; the
 * component measures and writes.
 */

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export type BubbleSide = 'below' | 'above' | 'right' | 'left' | 'none'

export interface BubblePlacement {
  left: number
  top: number
  /** Which side of the target the bubble sits on; `none` with no target, or no room. */
  side: BubbleSide
  /** The arrow's offset along the bubble's edge that faces the target, in px. */
  arrow: number
}

/** The space between the control and the bubble, which the arrow spans. */
export const BUBBLE_GAP = 12
/** The least space between the bubble and the window's edge. */
export const WINDOW_MARGIN = 8
/** The arrow keeps this far from the bubble's corners. */
const ARROW_INSET = 16

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value))

/**
 * Places a `size` bubble for a control at `target` in a `view` window:
 * below it, else above, else to its right, else its left — the first side
 * where the whole bubble fits inside the window. Along that side it centres
 * on the control, slid to stay inside. With no target, or no side with
 * room, it sits at the bottom centre of the window.
 */
export function placeBubble(
  target: Box | null,
  size: { width: number; height: number },
  view: { width: number; height: number },
): BubblePlacement {
  const fallback: BubblePlacement = {
    left: Math.max(WINDOW_MARGIN, (view.width - size.width) / 2),
    top: Math.max(WINDOW_MARGIN, view.height - size.height - WINDOW_MARGIN * 3),
    side: 'none',
    arrow: 0,
  }
  if (target === null) return fallback
  const right = target.left + target.width
  const bottom = target.top + target.height
  const centreX = target.left + target.width / 2
  const centreY = target.top + target.height / 2
  const maxLeft = view.width - size.width - WINDOW_MARGIN
  const maxTop = view.height - size.height - WINDOW_MARGIN

  const across = (top: number, side: 'below' | 'above'): BubblePlacement => {
    const left = clamp(centreX - size.width / 2, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, maxLeft))
    return { left, top, side, arrow: clamp(centreX - left, ARROW_INSET, size.width - ARROW_INSET) }
  }
  const beside = (left: number, side: 'right' | 'left'): BubblePlacement => {
    const top = clamp(centreY - size.height / 2, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, maxTop))
    return { left, top, side, arrow: clamp(centreY - top, ARROW_INSET, size.height - ARROW_INSET) }
  }

  const fitsAcross = size.width <= view.width - 2 * WINDOW_MARGIN
  const fitsDown = size.height <= view.height - 2 * WINDOW_MARGIN
  if (fitsAcross && bottom + BUBBLE_GAP + size.height <= view.height - WINDOW_MARGIN) {
    return across(bottom + BUBBLE_GAP, 'below')
  }
  if (fitsAcross && target.top - BUBBLE_GAP - size.height >= WINDOW_MARGIN) {
    return across(target.top - BUBBLE_GAP - size.height, 'above')
  }
  if (fitsDown && right + BUBBLE_GAP + size.width <= view.width - WINDOW_MARGIN) {
    return beside(right + BUBBLE_GAP, 'right')
  }
  if (fitsDown && target.left - BUBBLE_GAP - size.width >= WINDOW_MARGIN) {
    return beside(target.left - BUBBLE_GAP - size.width, 'left')
  }
  return fallback
}
