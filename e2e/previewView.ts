import { expect } from '@playwright/test'
import { dragDivider, LIBRARY_PREVIEW_DIVIDER } from './panelDividers'

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

/**
 * The Preview header's View ▾ (#667), and making the preview bigger.
 *
 * View ▾ held the preview's layouts, Default / Expanded / Fit to width
 * (#128, #667), until the panel layout replaced them (#1103, from the
 * customer's #1102): the preview's picture fits its panel, and dragging the
 * panel's borders is how it gets bigger. View ▾ keeps Full screen (#958).
 *
 * The trigger reads "View", like the media library's View ▾; its accessible
 * name is "Preview view", so the two never collide in a page-wide query.
 */
export const previewViewTrigger = (page: Page): Locator =>
  page.getByRole('button', { name: 'Preview view', exact: true })
export const previewViewMenu = (page: Page): Locator =>
  page.getByRole('menu', { name: 'Preview view menu' })

/** Opens the Preview's View ▾ and returns its panel, visible. */
export async function openPreviewView(page: Page): Promise<Locator> {
  await previewViewTrigger(page).click()
  const menu = previewViewMenu(page)
  await expect(menu).toBeVisible()
  return menu
}

/**
 * Makes the preview panel as big as the layout allows (#1103): the media
 * library's divider dragged to the left edge and the timeline's to the
 * bottom, so each neighbour is left at its minimum size. This is what the
 * specs that used View ▾ › Expanded or Fit to width for a bigger picture do
 * now.
 */
export async function enlargePreview(page: Page): Promise<void> {
  const viewport = page.viewportSize()
  expect(viewport, 'the page has a viewport size').not.toBeNull()
  const before = await page.getByRole('region', { name: 'Preview' }).boundingBox()
  await dragDivider(page, LIBRARY_PREVIEW_DIVIDER, { x: 0 })
  // The divider above the timeline: the Timeline List's in the layout most
  // specs start from, or the bottom stack's in the default (#1143).
  await dragDivider(page, /^Resize Media library, Preview \| (Timeline, )?Timeline List$/, { y: viewport!.height })
  await expect
    .poll(async () => (await page.getByRole('region', { name: 'Preview' }).boundingBox())?.width ?? 0)
    .toBeGreaterThan(before?.width ?? 0)
}
