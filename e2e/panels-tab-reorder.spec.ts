import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoVerticalPageScroll } from './layout'
import { expectSameBox, expectTiled, layoutBoxes, populate } from './panelFrames'
import type { Box } from './panelFrames'

type Page = import('@playwright/test').Page

/**
 * Tab rows as drop targets (#1127, from the customer's #1125): "if I had
 * two tabs stacked together, I could not click and drag one tab to the
 * right or to the left of the other tab to reorder the stacked tabs. This
 * is a common feature in programs like VScode … if I click and drag a tab
 * from one panel and move my mouse next to a tab on another panel, I want
 * the app to … have the tab in the place where I put it."
 *
 * Every drag is a real pointer drag (`page.mouse`), on a populated project
 * (#549), at 1280×720.
 */

const frame = (page: Page, panels: string) => page.locator(`.panel-frame[data-panels="${panels}"]`)
const tab = (page: Page, title: string) => page.getByRole('tab', { name: title, exact: true })
const marker = (page: Page) => page.getByTestId('panel-tab-marker')

/** Presses `title`'s tab, moves to `to` in steps, runs `during` with the button down, then lets go. */
async function dragTab(page: Page, title: string, to: { x: number; y: number }, during?: () => Promise<void>) {
  const box = (await tab(page, title).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  await during?.()
  await page.mouse.up()
}

/** A point in a frame's tab row, at the height of its tabs: just left or right of `title`'s tab's middle. */
async function besideTab(page: Page, title: string, side: 'left' | 'right'): Promise<{ x: number; y: number }> {
  const box = (await tab(page, title).boundingBox())!
  return { x: box.x + box.width * (side === 'left' ? 0.25 : 0.75), y: box.y + box.height / 2 }
}

/** Each frame's tab titles, in order, keyed by the frame's panels. */
async function tabRows(page: Page): Promise<Record<string, string[]>> {
  return page.evaluate(() => {
    const rows: Record<string, string[]> = {}
    for (const element of document.querySelectorAll('.panel-frame')) {
      rows[element.getAttribute('data-panels')!] = Array.from(
        element.querySelectorAll(':scope > .panel-tabs [role="tab"]'),
        (each) => each.textContent ?? '',
      )
    }
    return rows
  })
}

/** The Media library stacked on the Timeline, as #1105 makes it: [Timeline, Media library], the library showing. */
async function stackLibraryOnTimeline(page: Page) {
  const box = (await frame(page, 'timeline').boundingBox())!
  await dragTab(page, 'Media library', { x: box.x + box.width / 2, y: box.y + box.height / 2 })
  await expectTiled(page, 'the library stacked on the timeline', ['preview', 'timeline library'])
}

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('./')
  await populate(page)
  await expectTiled(page, 'the default', ['library', 'preview', 'timeline'])
}

test.describe('reordering tabs, and dropping a tab at a place in a tab row (#1127)', () => {
  test('dragging the Media library tab left along its stack past the Timeline reorders the stack in place; the marker shows the gap mid-drag', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await stackLibraryOnTimeline(page)
    const before = (await frame(page, 'timeline library').boundingBox())!

    await dragTab(page, 'Media library', await besideTab(page, 'Timeline List', 'left'), async () => {
      // Mid-drag: one marker, in the stack's tab row, before the Timeline tab; no body zone.
      await expect(marker(page)).toHaveCount(1)
      await expect(marker(page)).toHaveAttribute('data-index', '0')
      await expect(page.getByTestId('panel-drop-zone')).toHaveCount(0)
      const read = await page.evaluate(() => {
        const box = (element: Element) => {
          const rect = element.getBoundingClientRect()
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
        }
        const bar = document.querySelector('[data-testid="panel-tab-marker"]')!
        const owner = bar.closest('.panel-frame')!
        return {
          frame: owner.getAttribute('data-panels'),
          bar: box(bar),
          row: box(owner.querySelector(':scope > .panel-tabs')!),
          tabs: Array.from(owner.querySelectorAll(':scope > .panel-tabs .panel-tab'), box),
        }
      })
      expect(read.frame).toBe('timeline library')
      expectMarkerAt(read.bar, read.row, read.tabs, 0)
      await page.screenshot({ path: testInfo.outputPath('tab-marker-mid-drag.png') })
    })
    await expect(marker(page)).toHaveCount(0)

    await expectTiled(page, 'reordered', ['preview', 'library timeline'])
    await expect(frame(page, 'library timeline').getByRole('tab')).toHaveText(['Media library', 'Timeline List'])
    await expect(page.getByRole('region', { name: 'Media library' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Timeline List' })).toBeHidden()
    expectSameBox((await frame(page, 'library timeline').boundingBox())!, before, 0.5, 'the stack after reordering')
  })

  test("dragging the Preview tab onto the stack's tab row between its two tabs puts it there, showing", async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await stackLibraryOnTimeline(page)

    // Between Timeline and Media library: just right of the Timeline tab's middle.
    await dragTab(page, 'Preview', await besideTab(page, 'Timeline List', 'right'), async () => {
      await expect(marker(page)).toHaveAttribute('data-index', '1')
      const read = await page.evaluate(() => {
        const box = (element: Element) => {
          const rect = element.getBoundingClientRect()
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
        }
        const bar = document.querySelector('[data-testid="panel-tab-marker"]')!
        const owner = bar.closest('.panel-frame')!
        return {
          bar: box(bar),
          row: box(owner.querySelector(':scope > .panel-tabs')!),
          tabs: Array.from(owner.querySelectorAll(':scope > .panel-tabs .panel-tab'), box),
        }
      })
      expectMarkerAt(read.bar, read.row, read.tabs, 1)
      await page.screenshot({ path: testInfo.outputPath('tab-marker-between-tabs.png') })
    })

    await expectTiled(page, 'the preview in the stack', ['timeline preview library'])
    await expect(frame(page, 'timeline preview library').getByRole('tab')).toHaveText(['Timeline List', 'Preview', 'Media library'])
    await expect(tab(page, 'Preview')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('preview-frame')).toBeVisible()
    await expectNoVerticalPageScroll(page, 'the preview in the stack')
    await expectNoHorizontalScroll(page, 'the preview in the stack')
  })

  test("dragging a tab onto a lone panel's tab row stacks the two, the dragged tab on the side the pointer was", async ({
    page,
  }) => {
    await setUp(page)
    // Left of the Media library tab's middle: before it.
    await dragTab(page, 'Timeline List', await besideTab(page, 'Media library', 'left'), async () => {
      await expect(marker(page)).toHaveAttribute('data-index', '0')
    })
    await expectTiled(page, 'the timeline before the library', ['timeline library', 'preview'])
    expect((await tabRows(page))['timeline library']).toEqual(['Timeline List', 'Media library'])
    await expect(tab(page, 'Timeline List')).toHaveAttribute('aria-selected', 'true')

    // Take the Preview the same way onto the right of the stack's last tab: after it.
    await dragTab(page, 'Preview', await besideTab(page, 'Media library', 'right'), async () => {
      await expect(marker(page)).toHaveAttribute('data-index', '2')
    })
    expect((await tabRows(page))['timeline library preview']).toEqual(['Timeline List', 'Media library', 'Preview'])
    await expectTiled(page, 'all three stacked', ['timeline library preview'])
  })

  test("moving from a tab row down into the frame's body swaps the marker for the body's zones, and an edge drop still docks", async ({
    page,
  }) => {
    await setUp(page)
    const library = (await frame(page, 'library').boundingBox())!
    const over = await besideTab(page, 'Media library', 'right')
    await dragTab(page, 'Timeline List', over, async () => {
      await expect(marker(page)).toHaveCount(1)
      await expect(page.getByTestId('panel-drop-zone')).toHaveCount(0)
      // Down into the library's body, near its right edge.
      await page.mouse.move(library.x + library.width * 0.9, library.y + library.height * 0.5, { steps: 5 })
      await expect(marker(page)).toHaveCount(0)
      await expect(page.getByTestId('panel-drop-zone')).toHaveAttribute('data-zone', 'right')
    })
    await expectTiled(page, 'timeline docked right of the library', ['library', 'preview', 'timeline'])
    const { frames } = await layoutBoxes(page)
    expect(frames.library!.x + frames.library!.width).toBeLessThanOrEqual(frames.timeline!.x + 0.5)
    expect(frames.timeline!.x + frames.timeline!.width).toBeLessThanOrEqual(frames.preview!.x + 0.5)
  })

  test("Escape over a tab row, a drop on a lone panel's own row, and a drop at a tab's own gap change nothing", async ({
    page,
  }) => {
    await setUp(page)
    await stackLibraryOnTimeline(page)
    const before = await layoutBoxes(page)
    const rows = await tabRows(page)
    const expectUnchanged = async (what: string) => {
      const after = await layoutBoxes(page)
      for (const key of Object.keys(before.frames)) expectSameBox(after.frames[key], before.frames[key], 0.5, `${key}, ${what}`)
      expect(Object.keys(after.frames).sort(), what).toEqual(Object.keys(before.frames).sort())
      expect(await tabRows(page), what).toEqual(rows)
    }

    // Escape mid-drag over another frame's tab row.
    await dragTab(page, 'Preview', await besideTab(page, 'Timeline List', 'right'), async () => {
      await expect(marker(page)).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(marker(page)).toHaveCount(0)
    })
    await expectUnchanged('after Escape over a tab row')

    // The Preview, alone, over its own tab row: nothing lit, nothing changes.
    await dragTab(page, 'Preview', await besideTab(page, 'Preview', 'right'), async () => {
      const left = await besideTab(page, 'Preview', 'left')
      await page.mouse.move(left.x, left.y, { steps: 5 })
      await expect(marker(page)).toHaveCount(0)
      await expect(page.getByTestId('panel-drop-zone')).toHaveCount(0)
    })
    await expectUnchanged("after a drop on a lone panel's own tab row")

    // The Media library at its own gaps: just right of the Timeline's middle (before itself) and right of its own.
    for (const point of [await besideTab(page, 'Timeline List', 'right'), await besideTab(page, 'Media library', 'right')]) {
      await dragTab(page, 'Media library', point, async () => {
        await expect(marker(page)).toHaveCount(0)
        await expect(page.getByTestId('panel-drop-zone')).toHaveCount(0)
      })
      await expectUnchanged("after a drop at the tab's own gap")
    }
  })

  test('a reordered stack keeps its order and its tab showing across a reload', async ({ page }) => {
    await setUp(page)
    await stackLibraryOnTimeline(page)
    await dragTab(page, 'Media library', await besideTab(page, 'Timeline List', 'left'))
    await tab(page, 'Timeline List').click()
    await expect(page.getByRole('region', { name: 'Timeline List' })).toBeVisible()

    await page.reload()
    await expect(page.getByRole('region', { name: 'Timeline List' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Media library' })).toBeHidden()
    await expect(frame(page, 'library timeline').getByRole('tab')).toHaveText(['Media library', 'Timeline List'])
    await expect(tab(page, 'Timeline List')).toHaveAttribute('aria-selected', 'true')
  })

  test('the ≡ panel menu reorders a stack from the keyboard alone: Move … tab left and right', async ({ page }) => {
    await setUp(page)
    await stackLibraryOnTimeline(page)
    await page.getByRole('button', { name: 'Media library panel menu' }).focus()
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu', { name: 'Media library panel menu' })
    // Last in its row already: right is disabled, and left is where focus starts.
    await expect(menu.getByRole('menuitem', { name: 'Move Media library tab right' })).toHaveAttribute('aria-disabled', 'true')
    await expect(menu.getByRole('menuitem', { name: 'Move Media library tab left' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(frame(page, 'library timeline').getByRole('tab')).toHaveText(['Media library', 'Timeline List'])
    await expect(page.getByRole('region', { name: 'Media library' })).toBeVisible()

    // And back: now first, so left is disabled and right moves it.
    await page.getByRole('button', { name: 'Media library panel menu' }).focus()
    await page.keyboard.press('Enter')
    await expect(menu.getByRole('menuitem', { name: 'Move Media library tab left' })).toHaveAttribute('aria-disabled', 'true')
    await menu.getByRole('menuitem', { name: 'Move Media library tab right' }).focus()
    await page.keyboard.press('Enter')
    await expect(frame(page, 'timeline library').getByRole('tab')).toHaveText(['Timeline List', 'Media library'])
    await expectTiled(page, 'reordered back from the keyboard', ['preview', 'timeline library'])
  })
})

/**
 * The insertion marker lies inside its tab row's box and on gap `index`:
 * at or right of the tab before it, at or left of the tab after it (a
 * row's end has only one neighbour). Half a pixel for layout rounding; the
 * marker is clamped inside the row, so at either end it may sit up to its
 * own width inside the outermost tab's edge.
 */
function expectMarkerAt(bar: Box, row: Box, tabs: Box[], index: number) {
  expect(bar.x, 'marker left of the row').toBeGreaterThanOrEqual(row.x - 0.5)
  expect(bar.x + bar.width, 'marker right of the row').toBeLessThanOrEqual(row.x + row.width + 0.5)
  expect(bar.y, 'marker above the row').toBeGreaterThanOrEqual(row.y - 0.5)
  expect(bar.y + bar.height, 'marker below the row').toBeLessThanOrEqual(row.y + row.height + 0.5)
  expect(bar.height, 'marker the row’s height').toBeGreaterThanOrEqual(row.height - 1)
  const middle = bar.x + bar.width / 2
  if (index > 0) {
    const before = tabs[index - 1]
    expect(middle, 'marker right of the tab before the gap').toBeGreaterThanOrEqual(before.x + before.width - bar.width - 0.5)
  }
  if (index < tabs.length) {
    const after = tabs[index]
    expect(middle, 'marker left of the tab after the gap').toBeLessThanOrEqual(after.x + bar.width + 0.5)
  }
}
