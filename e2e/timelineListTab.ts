import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * Brings the Timeline List to the front of its stack, for a spec that drives
 * the List on a fresh profile (#1143, step 2b-i). The new default (step
 * 2b-ii) stacks the graphical Timeline in front of the List, so the List is a
 * hidden tab until it is chosen, as a user would choose it. Where the List
 * already shows, in its own frame or in front of a stack, as in the default
 * this was written against, this does nothing: no click, so no stored
 * arrangement.
 *
 * Call it after the page has loaded, before the first use of the List, and
 * again after anything that may put another tab in front of it.
 */
export async function showTimelineList(page: Page): Promise<void> {
  const tab = page.getByRole('tab', { name: 'Timeline List', exact: true })
  await expect(tab).toBeVisible()
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('region', { name: 'Timeline List', exact: true })).toBeVisible()
}
