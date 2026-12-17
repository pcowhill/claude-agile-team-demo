import { expect } from '@playwright/test'
import { dragDivider, LIBRARY_PREVIEW_DIVIDER, TIMELINE_DIVIDER } from './panelDividers'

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
  await dragDivider(page, TIMELINE_DIVIDER, { y: viewport!.height })
  await expect
    .poll(async () => (await page.getByRole('region', { name: 'Preview' }).boundingBox())?.width ?? 0)
    .toBeGreaterThan(before?.width ?? 0)
}

/**
 * Holds the preview's frame at `height` CSS px by moving the divider above
 * the timeline (#1114). For a spec that compares the preview's pixels with
 * a saved frame's: how the preview rounds a thin line, a colour offset or a
 * speck onto its own pixel grid depends on the frame's size, so such a
 * comparison holds at the size it was validated at, and that size should
 * not move whenever something outside the panels changes height, as the
 * header did in #1114 (92px to 37px). The preview's picture must be limited
 * by its panel's height, as it is in a wide window.
 */
export async function holdPreviewFrameHeight(page: Page, height: number): Promise<void> {
  const frame = page.getByTestId('preview-frame')
  // MEASUREMENT ONLY (#1119's review): Firefox runs unheld, to see whether
  // its comparisons pass at the new size. Never merged.
  const browserName = page.context().browser()?.browserType().name()
  console.log(`MEASURE-1119 ${browserName} target=${height} frame=${JSON.stringify(await frame.boundingBox())}`)
  if (browserName === 'firefox') return
  const divider = page.getByRole('separator', { name: TIMELINE_DIVIDER, exact: true })
  for (let attempt = 0; attempt < 5; attempt++) {
    const now = (await frame.boundingBox())!.height
    if (Math.abs(now - height) <= 0.05) break
    const box = (await divider.boundingBox())!
    await dragDivider(page, TIMELINE_DIVIDER, { y: box.y + box.height / 2 - (now - height) })
  }
  // Within 0.1px: the specs this serves read differently a fraction of a
  // pixel apart (#1114 measured Old film's specks passing at 770.6px and
  // failing at 771).
  await expect
    .poll(async () => Math.abs((await frame.boundingBox())!.height - height), {
      message: `the preview frame is ${height}px tall`,
    })
    .toBeLessThanOrEqual(0.1)
}
