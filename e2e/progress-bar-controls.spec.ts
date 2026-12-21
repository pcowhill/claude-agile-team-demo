import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseFromFrameMenu } from './frameMenu'
import { expectNoHorizontalScroll, expectNoWrap, expectWithin } from './layout'
import { showTimelineList } from './timelineListTab'
import { ADD_PROGRESS_BAR, ADD_SHAPES, ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

/**
 * The progress bar's controls (#1293, the second half of the approved
 * #1237): Add ▾ › Progress bar and the bar's row in the Timeline List.
 * #1292's `progress-bar.spec.ts` measures the drawing itself in Save
 * frame, the export and the Preview; this spec checks what the controls
 * add to it in a real browser: that changing Position moves the bar the
 * Preview draws, and that the row fits the Timeline List.
 *
 * The project is populated before anything is measured (`development.md`:
 * an empty panel cannot overflow): a slate, a text overlay, a shape group
 * and a chapter marker, so the Timeline List holds rows of three sections
 * and the bar's row offers Chapter ticks, its widest state.
 */

/** Adds the rows, a chapter marker and the bar, and shows the Timeline List. */
async function populateWithBar(page: Page) {
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  await chooseFromAddMenu(page, ADD_TEXT)
  await chooseFromAddMenu(page, ADD_SHAPES)
  // Frame ▾ › Add chapter marker at playhead opens its name; Enter keeps it.
  await chooseFromFrameMenu(page, 'preview-add-marker')
  await page.keyboard.press('Enter')
  await chooseFromAddMenu(page, ADD_PROGRESS_BAR)
  await showTimelineList(page)
  await expect(page.getByTestId('timeline-progress-bar')).toBeVisible()
}

/**
 * The rows of the Preview's bar canvas that hold any drawn pixel, as
 * fractions of its height, in one page read. The canvas holds the bar and
 * nothing else, so these rows are the bar: at 0 s it is all track, the
 * default 40% black, so every one of its pixels has some alpha.
 */
async function barRows(page: Page): Promise<{ top: number; bottom: number } | null> {
  return await page.getByTestId('preview-progress-bar').evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (context === null || canvas.width === 0 || canvas.height === 0) return null
    const column = Math.floor(canvas.width / 2)
    const data = context.getImageData(column, 0, 1, canvas.height).data
    let first = -1
    let last = -1
    for (let y = 0; y < canvas.height; y++) {
      if (data[y * 4 + 3] > 0) {
        if (first < 0) first = y
        last = y
      }
    }
    return first < 0 ? null : { top: first / canvas.height, bottom: (last + 1) / canvas.height }
  })
}

test('Position moves the bar the Preview draws from the bottom of the frame to the top (#1293)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await populateWithBar(page)

  // The default: along the bottom, 1% of the frame's height.
  await expect.poll(() => barRows(page)).toMatchObject({ bottom: 1 })
  const bottom = (await barRows(page))!
  expect(bottom.top, `the bar's rows ${JSON.stringify(bottom)}`).toBeGreaterThan(0.95)

  await page.getByRole('combobox', { name: 'Progress bar position' }).selectOption('top')
  await expect.poll(() => barRows(page)).toMatchObject({ top: 0 })
  const top = (await barRows(page))!
  expect(top.bottom, `the bar's rows ${JSON.stringify(top)}`).toBeLessThan(0.05)
  // The same thickness, moved: no taller or shorter than it was.
  expect(Math.abs(top.bottom - top.top - (bottom.bottom - bottom.top))).toBeLessThan(0.005)

  await test.info().attach('the Preview with the bar along the top', {
    body: await page.getByTestId('preview-frame').screenshot(),
    contentType: 'image/png',
  })
})

for (const [width, height] of [
  [1280, 720],
  [360, 640],
] as const) {
  test(`at ${width}×${height} the bar's row fits the Timeline List, its labels on one line each (#1293)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await populateWithBar(page)
    const where = `${width}×${height}`
    const row = page.getByTestId('timeline-progress-bar')
    const list = page.getByRole('region', { name: 'Timeline List' })
    await row.scrollIntoViewIfNeeded()

    // Every field of the row lies inside the Timeline List, sideways: the
    // panel scrolls vertically by design, so only x is asserted.
    const fields = row.locator('select, input, button')
    expect(await fields.count(), `${where}: the row's fields`).toBe(7)
    for (const field of await fields.all()) {
      const name = (await field.getAttribute('aria-label')) ?? 'field'
      await expectWithin(field, list, { axis: 'x', what: `${where}: ${name}` })
    }
    await expectWithin(row, list, { axis: 'x', what: `${where}: the progress bar's row` })
    await expectNoHorizontalScroll(page, `${where} with the progress bar's row`)
    // The labels: the row's name, each field's label and Chapter ticks.
    await expectNoWrap(
      row.locator('.timeline-progress-bar-name, .timeline-labelled > span:first-child, .timeline-progress-bar-ticks'),
      `${where}: progress bar label`,
    )

    await test.info().attach(`the progress bar's row at ${where}`, {
      body: await row.screenshot(),
      contentType: 'image/png',
    })
  })
}
