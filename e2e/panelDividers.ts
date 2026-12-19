import { expect } from '@playwright/test'
import { LIST_LAYOUT_JSON, LIST_LAYOUT_KEY } from '../src/test/listLayout'

type Page = import('@playwright/test').Page

/**
 * Moving the editor's panel dividers (#1103), as a user would: a real
 * pointer drag. A divider stops where a neighbour reaches its minimum size,
 * so a point past that is the same as the limit.
 */

/** The divider between the media library and the preview. */
export const LIBRARY_PREVIEW_DIVIDER = 'Resize Media library | Preview'
/**
 * The divider above the Timeline List in the Timeline List layout most
 * specs start from (`src/test/listLayout.ts`), the default before #1143.
 */
export const TIMELINE_DIVIDER = 'Resize Media library, Preview | Timeline List'
/** The divider above the Timeline List in that layout's narrow twin, where the panels are stacked. */
export const STACKED_TIMELINE_DIVIDER = 'Resize Preview | Timeline List'
/**
 * The divider above the bottom stack in the default arrangement (#1143), on
 * a desktop-width window: the graphical Timeline and the Timeline List
 * stacked, whichever of the two is in front.
 */
export const DEFAULT_TIMELINE_DIVIDER = 'Resize Media library, Preview | Timeline, Timeline List'
/** The same on a narrow window, where the bottom stack holds the Inspector too. */
export const DEFAULT_STACKED_TIMELINE_DIVIDER = 'Resize Preview | Timeline, Timeline List, Inspector'

/**
 * Waits for the default arrangement that a window `width` px wide shows,
 * after `page.setViewportSize` has moved the window across the narrow
 * breakpoint (`NARROW_WINDOW_PX`, 700) on a page already loaded (#1150).
 *
 * The arrangement follows the window through a `matchMedia` listener
 * (`useNarrowWindow` in `App.tsx`), so React re-renders it a moment
 * *after* `setViewportSize` resolves. A one-shot read straight after the
 * resize can land between the two and measure the old arrangement squeezed
 * into the new window: #1150's library list was 95 px wide, a third of
 * 360 px, and ran 131 px past its panel. That is `quality-and-ci.md`'s
 * "never read a value once, straight after a synthetic input". Each
 * arrangement has one divider the other lacks, the one above the timeline,
 * so its being visible means that arrangement has been committed, and
 * one-shot reads after this are of it.
 *
 * Only for the default arrangement: once a divider has moved, the stored
 * layout is used at every width and nothing re-renders at the breakpoint.
 * A tab brought to the front does not count (#1143): the default still
 * follows the window, with that tab in front.
 */
export async function expectDefaultArrangement(page: Page, width: number): Promise<void> {
  const narrow = width <= 700
  await expect(
    page.getByRole('separator', { name: narrow ? DEFAULT_STACKED_TIMELINE_DIVIDER : DEFAULT_TIMELINE_DIVIDER, exact: true }),
    `the ${narrow ? 'stacked' : 'desktop'} arrangement at ${width}px`,
  ).toBeVisible()
}

/** Drags the divider called `name` (or matching it) to the page point `to`. */
export async function dragDivider(page: Page, name: string | RegExp, to: { x?: number; y?: number }): Promise<void> {
  const divider = page.getByRole('separator', { name, exact: typeof name === 'string' })
  const box = await divider.boundingBox()
  expect(box, `the ${name} divider has no box`).not.toBeNull()
  const x = box!.x + box!.width / 2
  const y = box!.y + box!.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(to.x ?? x, to.y ?? y, { steps: 5 })
  await page.mouse.up()
}

/**
 * Gives the timeline panel as much of the window as the layout allows (a
 * second call changes nothing): the
 * divider above it dragged to the top, leaving the library and the preview
 * at their minimum height. For a spec that works inside a timeline row with
 * room to spare — a visual editor's picture, a tall expanded row — which
 * had the whole editor column to scroll in before #1103 and has the
 * timeline panel now.
 */
export async function enlargeTimeline(page: Page): Promise<void> {
  const timeline = page.getByRole('region', { name: 'Timeline List' })
  const before = (await timeline.boundingBox())?.height ?? 0
  // The divider directly above the timeline, whichever arrangement shows:
  // below the top row on a desktop-width window, below the preview on a
  // narrow one, where the panels are stacked. In the default (#1143) the
  // List is in the bottom stack, whose divider names its tabs.
  await dragDivider(page, /\| (Timeline, )?Timeline List(, Inspector)?$/, { y: 0 })
  // Grown, unless an earlier call already took all the room there is.
  await expect.poll(async () => (await timeline.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(before - 0.5)
}

/**
 * Back to the arrangement the spec started from, on a page already loaded:
 * the stored layout put back, and the page reloaded if it was not already
 * that. A spec that loads the app again in the same test after moving a
 * divider would otherwise get the moved layout back, because it is
 * remembered per browser.
 *
 * Most specs start from the Timeline List layout the Playwright config
 * seeds (#1143, `src/test/listLayout.ts`), and get it back. A spec on a
 * fresh profile (`FRESH_PROFILE`) passes `{ fresh: true }` and gets the
 * default arrangement: nothing stored.
 */
export async function resetPanelLayout(page: Page, { fresh = false } = {}): Promise<void> {
  const changed = await page.evaluate(
    ({ key, seed }) => {
      if (localStorage.getItem(key) === seed) return false
      if (seed === null) localStorage.removeItem(key)
      else localStorage.setItem(key, seed)
      return true
    },
    { key: LIST_LAYOUT_KEY, seed: fresh ? null : LIST_LAYOUT_JSON },
  )
  if (changed) await page.reload()
}
