/**
 * Where a walkthrough's bubble goes (#1303, #1301): beside the control it
 * points at, on whichever side has room, so it never covers that control,
 * and always inside the window. Since #1313 it also keeps off what the step
 * has open, such as a menu, when it can. Pure, so the rule is unit-tested; the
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

/** Whether two boxes overlap (touching edges do not). */
export function boxesOverlap(a: Box, b: Box): boolean {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height
}

/** The smallest box holding every one of `boxes` (at least one). */
export function union(boxes: readonly Box[]): Box {
  const left = Math.min(...boxes.map((box) => box.left))
  const top = Math.min(...boxes.map((box) => box.top))
  const right = Math.max(...boxes.map((box) => box.left + box.width))
  const bottom = Math.max(...boxes.map((box) => box.top + box.height))
  return { left, top, width: right - left, height: bottom - top }
}

/**
 * Places a `size` bubble for a control at `target` in a `view` window,
 * keeping it off the control and, when it can, off every box in `avoid`:
 * what the step has open for the user to click through to, such as a menu
 * (#1313, from the customer's note on #1310).
 *
 * 1. Beside the control: below it, else above, else to its right, else
 *    its left. The first side where the whole bubble fits inside the
 *    window and overlaps nothing in `avoid` wins. Along that side it
 *    centres on the control, slid to stay inside.
 * 2. Else beside the control and the avoided boxes together, in the order
 *    right, left, below, above, so a bubble moved off a menu stays next to
 *    it. Along that side it still centres on the control, so the arrow
 *    points at it.
 * 3. Else as if nothing were avoided: step 1's rule alone (#1303's).
 *
 * With no target, or no side with room, it sits at the bottom centre of
 * the window. With no target, that spot can lie over the boxes in `avoid`,
 * such as an open dialog's buttons under a walkthrough's last bubble
 * (#1307); it then goes beside them, in step 2's order, with no arrow.
 */
export function placeBubble(
  target: Box | null,
  size: { width: number; height: number },
  view: { width: number; height: number },
  avoid: readonly Box[] = [],
): BubblePlacement {
  const fallback: BubblePlacement = {
    left: Math.max(WINDOW_MARGIN, (view.width - size.width) / 2),
    top: Math.max(WINDOW_MARGIN, view.height - size.height - WINDOW_MARGIN * 3),
    side: 'none',
    arrow: 0,
  }
  if (target === null && avoid.length === 0) return fallback
  // With no target there is nothing to centre on but the avoided boxes.
  const anchor = target ?? union(avoid)
  const centreX = anchor.left + anchor.width / 2
  const centreY = anchor.top + anchor.height / 2
  const maxLeft = view.width - size.width - WINDOW_MARGIN
  const maxTop = view.height - size.height - WINDOW_MARGIN
  const fitsAcross = size.width <= view.width - 2 * WINDOW_MARGIN
  const fitsDown = size.height <= view.height - 2 * WINDOW_MARGIN

  const across = (top: number, side: 'below' | 'above'): BubblePlacement => {
    const left = clamp(centreX - size.width / 2, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, maxLeft))
    return { left, top, side, arrow: clamp(centreX - left, ARROW_INSET, size.width - ARROW_INSET) }
  }
  const beside = (left: number, side: 'right' | 'left'): BubblePlacement => {
    const top = clamp(centreY - size.height / 2, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, maxTop))
    return { left, top, side, arrow: clamp(centreY - top, ARROW_INSET, size.height - ARROW_INSET) }
  }
  /** The placement on `side` of `around`, or null when the bubble does not fit there inside the window. */
  const on = (side: Exclude<BubbleSide, 'none'>, around: Box): BubblePlacement | null => {
    const right = around.left + around.width
    const bottom = around.top + around.height
    if (side === 'below') return fitsAcross && bottom + BUBBLE_GAP + size.height <= view.height - WINDOW_MARGIN ? across(bottom + BUBBLE_GAP, side) : null
    if (side === 'above') return fitsAcross && around.top - BUBBLE_GAP - size.height >= WINDOW_MARGIN ? across(around.top - BUBBLE_GAP - size.height, side) : null
    if (side === 'right') return fitsDown && right + BUBBLE_GAP + size.width <= view.width - WINDOW_MARGIN ? beside(right + BUBBLE_GAP, side) : null
    return fitsDown && around.left - BUBBLE_GAP - size.width >= WINDOW_MARGIN ? beside(around.left - BUBBLE_GAP - size.width, side) : null
  }
  const clear = (placed: BubblePlacement): boolean => {
    const box = { left: placed.left, top: placed.top, width: size.width, height: size.height }
    return (target === null || !boxesOverlap(box, target)) && avoid.every((other) => !boxesOverlap(box, other))
  }

  if (target === null) {
    if (clear(fallback)) return fallback
    for (const side of ['right', 'left', 'below', 'above'] as const) {
      const placed = on(side, anchor)
      if (placed !== null) return { ...placed, side: 'none', arrow: 0 }
    }
    return fallback
  }

  const sides = ['below', 'above', 'right', 'left'] as const
  if (avoid.length > 0) {
    for (const side of sides) {
      const placed = on(side, target)
      if (placed !== null && clear(placed)) return placed
    }
    const around = union([target, ...avoid])
    for (const side of ['right', 'left', 'below', 'above'] as const) {
      const placed = on(side, around)
      if (placed !== null && clear(placed)) return placed
    }
  }
  for (const side of sides) {
    const placed = on(side, target)
    if (placed !== null) return placed
  }
  return fallback
}

/**
 * The part of `box` that lies inside every one of `clips`, or null when
 * none of it does (#1309). The clips are the boxes of the control's
 * scrolling ancestors and the window: a control scrolled out of its panel
 * is outside its panel's box, so it has no visible part, and the outline
 * drawn from it never spills over the panels around it. A clip is the
 * ancestor's client area, inside its borders and scrollbars.
 */
export function clipBox(box: Box, clips: readonly Box[]): Box | null {
  let left = box.left
  let top = box.top
  let right = box.left + box.width
  let bottom = box.top + box.height
  for (const clip of clips) {
    left = Math.max(left, clip.left)
    top = Math.max(top, clip.top)
    right = Math.min(right, clip.left + clip.width)
    bottom = Math.min(bottom, clip.top + clip.height)
  }
  if (right <= left || bottom <= top) return null
  return { left, top, width: right - left, height: bottom - top }
}
