import { expect } from '@playwright/test'

type Page = import('@playwright/test').Page

/**
 * Moving the editor's panel dividers (#1103), as a user would: a real
 * pointer drag. A divider stops where a neighbour reaches its minimum size,
 * so a point past that is the same as the limit.
 */

/** The divider between the media library and the preview. */
export const LIBRARY_PREVIEW_DIVIDER = 'Resize Media library | Preview'
/** The divider above the timeline, in the desktop-width default arrangement. */
export const TIMELINE_DIVIDER = 'Resize Media library, Preview | Timeline List'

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
  // narrow one, where the panels are stacked.
  await dragDivider(page, /\| Timeline List$/, { y: 0 })
  // Grown, unless an earlier call already took all the room there is.
  await expect.poll(async () => (await timeline.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(before - 0.5)
}

/**
 * Back to the default arrangement on a page already loaded: the stored
 * layout removed, and the page reloaded if there was one. A spec that loads
 * the app again in the same test after moving a divider would otherwise get
 * the moved layout back, because it is remembered per browser.
 */
export async function resetPanelLayout(page: Page): Promise<void> {
  const had = await page.evaluate(() => {
    const key = 'browser-video-editor.panel-layout'
    const stored = localStorage.getItem(key)
    localStorage.removeItem(key)
    return stored !== null
  })
  if (had) await page.reload()
}
