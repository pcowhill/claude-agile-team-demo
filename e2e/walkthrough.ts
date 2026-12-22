import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/**
 * What the guide walkthrough specs share (#1303, #1307): the bubble, the
 * panels its steps point into, a clip to work on, and starting a
 * walkthrough from its guide section. Moved verbatim from
 * `walkthrough.spec.ts` when the trim and split walkthroughs got a spec of
 * their own, except `startWalkthrough`, which was the Zoom-only
 * `startZoomWalkthrough`.
 */

export const CLIP = 'trim-clip.webm'
export const POSITION = `${CLIP} at position 1`

export const bubble = (page: Page): Locator => page.getByTestId('walkthrough')
export const inspector = (page: Page): Locator => page.getByRole('region', { name: 'Inspector', exact: true })
export const timeline = (page: Page): Locator => page.getByRole('region', { name: 'Timeline', exact: true })

/** Waits for the bubble to show `step`, its control found, and returns its text. */
export async function expectStep(page: Page, step: string): Promise<string> {
  await expect(bubble(page)).toHaveAttribute('data-step', step)
  await expect(bubble(page)).toHaveAttribute('data-target-found', 'true')
  await expect(page.getByTestId('walkthrough-highlight')).toBeVisible()
  return (await page.getByTestId('walkthrough-text').textContent()) ?? ''
}

/**
 * The bubble lies inside the window, and does not overlap the outline
 * around its control (which is the control's box grown by 3 px, so clear
 * of it is clear of the control). Both read in one page read, from the
 * same frame.
 */
export async function expectBubbleClear(page: Page, what: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const bubble = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
          const outline = document.querySelector('[data-testid="walkthrough-highlight"]')!.getBoundingClientRect()
          const inside =
            bubble.left >= 0 && bubble.top >= 0 && bubble.right <= window.innerWidth && bubble.bottom <= window.innerHeight
          const overlaps =
            bubble.left < outline.right &&
            outline.left < bubble.right &&
            bubble.top < outline.bottom &&
            outline.top < bubble.bottom
          return { inside, overlaps }
        }),
      { message: `${what}: the bubble inside the window and off its control` },
    )
    .toEqual({ inside: true, overlaps: false })
}

/**
 * The bubble points at `control`: its outline holds the control's centre.
 * Read in one page read, so both boxes come from the same frame.
 */
export async function expectOutlined(control: Locator, what: string) {
  await expect
    .poll(
      () =>
        control.evaluate((element) => {
          const box = element.getBoundingClientRect()
          const outline = document.querySelector('[data-testid="walkthrough-highlight"]')!.getBoundingClientRect()
          const x = box.left + box.width / 2
          const y = box.top + box.height / 2
          return outline.width > 0 && x > outline.left && x < outline.right && y > outline.top && y < outline.bottom
        }),
      { message: `the outline around ${what}` },
    )
    .toBe(true)
}

/**
 * Every one of `controls` shows (#1375): its whole box lies inside the
 * outline, which is cut at its panel's edge, and none of it is under the
 * bubble. For a step that names several fields. All read in one page read.
 * 1 px for sub-pixel edges: a panel scrolls to a whole pixel, so the last
 * control scrolled into view can end a fraction of one past its edge.
 */
export async function expectAllShown(page: Page, controls: readonly Locator[], what: string) {
  await expect
    .poll(
      async () => {
        const handles = await Promise.all(controls.map((control) => control.elementHandle()))
        return page.evaluate((elements) => {
          const bubble = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
          const outline = document.querySelector('[data-testid="walkthrough-highlight"]')!.getBoundingClientRect()
          return elements.flatMap((element) => {
            const box = element!.getBoundingClientRect()
            const name = element!.getAttribute('aria-label') ?? element!.textContent
            const outlined =
              box.width > 0 &&
              box.left >= outline.left - 1 &&
              box.top >= outline.top - 1 &&
              box.right <= outline.right + 1 &&
              box.bottom <= outline.bottom + 1
            const covered = bubble.left < box.right && box.left < bubble.right && bubble.top < box.bottom && box.top < bubble.bottom
            return [...(outlined ? [] : [`${name}: not in the outline`]), ...(covered ? [`${name}: under the bubble`] : [])]
          })
        }, handles)
      },
      { message: `${what}: every field the step names shows, inside the outline and off the bubble` },
    )
    .toEqual([])
}

/** Ctrl+Z, from no text field: the app's Undo (the Timeline List's button sits behind its tab). */
export async function undo(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+z')
}

export async function importClip(page: Page) {
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
  ])
}

/**
 * Opens the guide at `hash` (`section/anchor`) and presses the **Show me in
 * my project** right under the heading named `heading`. A page with
 * several walkthroughs has one such button per section, each described by
 * its heading.
 */
export async function startWalkthrough(page: Page, hash: string, heading: string) {
  await page.evaluate((hash) => {
    window.location.hash = `#guide/${hash}`
  }, hash)
  const guide = page.getByRole('complementary', { name: 'User Guide' })
  const title = guide.getByRole('heading', { name: heading, exact: true })
  await expect(title).toBeVisible()
  await title
    .locator('xpath=following-sibling::*[1]')
    .getByRole('button', { name: 'Show me in my project', exact: true })
    .click()
  await expect(bubble(page)).toBeVisible()
}

/** A clip on the timeline, selected, the Inspector open on it: a double-click on its block. */
export async function setUp(page: Page) {
  await importClip(page)
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await timeline(page).locator('.tt-block').first().dblclick()
  await expect(inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true })).toBeVisible()
}
