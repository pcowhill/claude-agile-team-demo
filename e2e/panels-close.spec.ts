import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { expectAlignedRow, expectNoHorizontalScroll, expectNoVerticalPageScroll } from './layout'
import { LIBRARY_PREVIEW_DIVIDER, dragDivider, resetPanelLayout } from './panelDividers'
import { expectSameBox, expectTiled, layoutBoxes, populate } from './panelFrames'
import { FRESH_PROFILE } from '../src/test/listLayout'

// This spec measures the fresh-profile default arrangement, which follows
// the window across 700px, so it starts with nothing stored rather than
// with the Timeline List layout every other spec starts from (#1143).
test.use({ storageState: FRESH_PROFILE })

type Page = import('@playwright/test').Page

/**
 * Closing and reopening panels (#1104, part 2 of the customer's #1102):
 * "Each panel should have a tab that lets me close it … there should be
 * some setting that I can click in the top menu to reopen a closed panel."
 * Each panel's tab has a ✕, the header has View ▾ with one checkable item
 * per panel, and Reset panel layout restores part 1's default.
 *
 * Measured on a populated project (#549), as `panels.spec.ts` measures
 * part 1: clips in the library and rows on the timeline, more than either
 * panel shows at once.
 */

/**
 * The default's panels (#1143): the graphical Timeline (`tracks`) and the
 * Timeline List (`timeline`) are tabs of one frame along the bottom, and the
 * Inspector is a column on the right. `FRAMES` is the default's frames on a
 * desktop-width window, keyed as `layoutBoxes` keys them.
 */
const PANELS = ['library', 'preview', 'tracks', 'timeline', 'inspector'] as const
type PanelId = (typeof PANELS)[number]
const TITLES: Record<PanelId, string> = {
  library: 'Media library',
  preview: 'Preview',
  tracks: 'Timeline',
  timeline: 'Timeline List',
  inspector: 'Inspector',
}
const FRAMES = ['library', 'preview', 'tracks timeline', 'inspector']
/** Frames keyed by the panels each holds in `FRAMES`' order, whatever their tab order. */
function byContents<T>(frames: Partial<Record<string, T>>): Partial<Record<string, T>> {
  const order = (key: string) => PANELS.filter((id) => key.split(' ').includes(id)).join(' ')
  return Object.fromEntries(Object.entries(frames).map(([key, box]) => [order(key), box]))
}
/** The frame that holds the panel, alone or as one of its stack's tabs. */
const frameHolding = (page: Page, id: PanelId) => page.locator(`.panel-frame[data-panels~="${id}"]`)

const viewTrigger = (page: Page) => page.getByRole('button', { name: 'View', exact: true })
const viewMenu = (page: Page) => page.getByRole('menu', { name: 'View menu' })

async function openViewMenu(page: Page) {
  await viewTrigger(page).click()
  await expect(viewMenu(page)).toBeVisible()
  return viewMenu(page)
}

async function toggleFromViewMenu(page: Page, id: PanelId) {
  const menu = await openViewMenu(page)
  await menu.getByRole('menuitemcheckbox', { name: TITLES[id], exact: true }).click()
  await expect(viewMenu(page)).toHaveCount(0)
}

async function closeFromTab(page: Page, id: PanelId) {
  await page.getByRole('button', { name: `Close ${TITLES[id]} panel` }).click()
  await expect(frameHolding(page, id)).toHaveCount(0)
}

test.describe('closing and reopening panels (#1104)', () => {
  test("a tab's ✕ closes its panel, and the rest tile the area with no gap, with two panels and with one", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await populate(page)
    await expectTiled(page, 'the default', FRAMES)

    // A tab of a stack: the other tab is left, in a frame of its own.
    await closeFromTab(page, 'timeline')
    await expectTiled(page, 'Timeline List closed', ['library', 'preview', 'tracks', 'inspector'])
    await closeFromTab(page, 'tracks')
    await closeFromTab(page, 'inspector')
    await expectTiled(page, 'the timelines and the Inspector closed', ['library', 'preview'])
    await expectNoVerticalPageScroll(page, 'the timelines and the Inspector closed')
    await closeFromTab(page, 'library')
    await expectTiled(page, 'only the preview', ['preview'])
    await expectNoVerticalPageScroll(page, 'only the preview')
    await expectNoHorizontalScroll(page, 'only the preview')

    // Stacked panels on a narrow window close the same way.
    await resetPanelLayout(page, { fresh: true })
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto('./')
    await populate(page)
    await closeFromTab(page, 'preview')
    // On a narrow window the Inspector is a third tab of the bottom stack.
    await expectTiled(page, 'preview closed at 360×640', ['library', 'tracks timeline inspector'])
    await expectNoVerticalPageScroll(page, 'preview closed at 360×640')
    await expectNoHorizontalScroll(page, 'preview closed at 360×640')
  })

  test('View ▾ lists the default\'s panels, checked when open; unchecking closes and checking reopens in place', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await populate(page)
    const before = byContents((await layoutBoxes(page)).frames)

    const menu = await openViewMenu(page)
    for (const id of PANELS) {
      await expect(menu.getByRole('menuitemcheckbox', { name: TITLES[id], exact: true })).toHaveAttribute(
        'aria-checked',
        'true',
      )
    }
    await page.keyboard.press('Escape')

    for (const id of PANELS) {
      // A tab behind another in its stack is open, so checked, and choosing
      // it brings it to the front (#1105); choosing it again closes it.
      const tab = page.getByRole('tab', { name: TITLES[id], exact: true })
      if ((await tab.getAttribute('aria-selected')) !== 'true') {
        await toggleFromViewMenu(page, id)
        await expect(tab).toHaveAttribute('aria-selected', 'true')
      }
      await toggleFromViewMenu(page, id)
      await expect(frameHolding(page, id)).toHaveCount(0)
      await expect(
        (await openViewMenu(page)).getByRole('menuitemcheckbox', { name: TITLES[id], exact: true }),
      ).toHaveAttribute('aria-checked', 'false')
      await page.keyboard.press('Escape')
      await toggleFromViewMenu(page, id)
      // A tab goes back into its stack, though not always at the place in
      // the tab row it left (#1105), so a stack is matched by what it holds.
      const after = byContents((await layoutBoxes(page)).frames)
      for (const each of FRAMES) expectSameBox(after[each], before[each], 2, `${each} after ${id} reopened`)
    }
  })

  test('close the Timeline, reload: still closed; reopen it: back at its position and size, within 2 px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await populate(page)
    // From a moved layout, not only the default.
    await dragDivider(page, LIBRARY_PREVIEW_DIVIDER, { x: 600 })
    const before = (await layoutBoxes(page)).frames

    await closeFromTab(page, 'timeline')
    await page.reload()
    await expect(page.getByRole('region', { name: 'Preview' })).toBeVisible()
    await expect(frameHolding(page, 'timeline')).toHaveCount(0)
    await expectTiled(page, 'timeline closed, after a reload', ['library', 'preview', 'tracks', 'inspector'])

    await toggleFromViewMenu(page, 'timeline')
    const after = (await layoutBoxes(page)).frames
    for (const id of FRAMES) expectSameBox(after[id], before[id], 2, `${id} after the timeline reopened`)
  })

  test("Reset panel layout restores the default arrangement and sizes: every frame within 1 px of a fresh profile's", async ({
    page,
  }) => {
    for (const size of [
      { width: 1280, height: 720 },
      { width: 360, height: 640 },
    ]) {
      await page.setViewportSize(size)
      await page.goto('./')
      // A fresh profile: the first size's layout is forgotten before the second's.
      await resetPanelLayout(page, { fresh: true })
      await expect(page.getByRole('region', { name: 'Timeline', exact: true })).toBeVisible()
      const fresh = (await layoutBoxes(page)).frames

      await populate(page)
      await dragDivider(page, /\| Timeline, Timeline List(, Inspector)?$/, { y: 200 })
      await closeFromTab(page, 'library')
      await page.reload()
      await expect(page.locator('.panel-frame[data-panel="library"]')).toHaveCount(0)

      const menu = await openViewMenu(page)
      await menu.getByRole('menuitem', { name: 'Reset panel layout' }).click()
      const reset = (await layoutBoxes(page)).frames
      const where = `${size.width}×${size.height}`
      expect(Object.keys(reset).sort(), `the default's frames after Reset at ${where}`).toEqual(Object.keys(fresh).sort())
      for (const id of Object.keys(fresh)) expectSameBox(reset[id], fresh[id], 1, `${id} after Reset panel layout at ${where}`)
      // And it is a fresh profile's on the next load too.
      await page.reload()
      const reloaded = (await layoutBoxes(page)).frames
      for (const id of Object.keys(fresh)) expectSameBox(reloaded[id], fresh[id], 1, `${id} reloaded after the reset at ${where}`)
    }
  })

  test('with every panel closed, a hint points to View ▾, the page does not scroll, and View ▾ reopens a panel', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await populate(page)
    for (const id of PANELS) await closeFromTab(page, id)
    const hint = page.getByText('Every panel is closed. Open one from View ▾ in the menu bar.')
    await expect(hint).toBeVisible()
    const area = (await layoutBoxes(page)).area
    const box = (await hint.boundingBox())!
    expect(box.y, 'the hint inside the editor area').toBeGreaterThanOrEqual(area.y)
    expect(box.y + box.height, 'the hint inside the editor area').toBeLessThanOrEqual(area.y + area.height)
    await expectNoVerticalPageScroll(page, 'every panel closed')
    await expectNoHorizontalScroll(page, 'every panel closed')
    // The area still ends at the window's bottom with nothing in it.
    expect(Math.abs(area.y + area.height - 720), "main's bottom at the window's").toBeLessThanOrEqual(1)

    await toggleFromViewMenu(page, 'timeline')
    await expect(hint).toHaveCount(0)
    await expectTiled(page, 'only the timeline reopened', ['timeline'])
    // The project was untouched throughout.
    await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(8)
  })

  test('previewing a library clip opens a closed Preview panel to show it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await populate(page)
    await closeFromTab(page, 'preview')
    await chooseClipAction(page, 'clip-03.wav', 'Preview')
    await expect(page.getByRole('region', { name: 'Preview' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Preview' })).toContainText('clip-03.wav')
    await expectTiled(page, 'preview reopened by a clip preview', FRAMES)
  })

  test('View ▾ sits between File ▾ and Help ▾, aligned with them, and its menu lies inside the window at 1280×720 and 360×640', async ({
    page,
  }) => {
    for (const size of [
      { width: 1280, height: 720 },
      { width: 360, height: 640 },
    ]) {
      await page.setViewportSize(size)
      await page.goto('./')
      await populate(page)
      // One row, one height, tops and bottoms aligned (#472's header rule).
      const triggers = ['File', 'View', 'Help'].map((name) => page.getByRole('button', { name, exact: true }))
      await expectAlignedRow(triggers[0].or(triggers[1]).or(triggers[2]), `File ▾, View ▾, Help ▾ at ${size.width}px`)
      const lefts = await Promise.all(triggers.map(async (trigger) => (await trigger.boundingBox())!.x))
      expect(lefts, 'File, View, Help in that order').toEqual([...lefts].sort((a, b) => a - b))
      const menu = await openViewMenu(page)
      const box = (await menu.boundingBox())!
      const where = `View ▾ ${JSON.stringify(box)} at ${size.width}×${size.height}`
      expect(box.x, `${where}: left edge`).toBeGreaterThanOrEqual(0)
      expect(box.y, `${where}: top edge`).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, `${where}: right edge`).toBeLessThanOrEqual(size.width)
      expect(box.y + box.height, `${where}: bottom edge`).toBeLessThanOrEqual(size.height)
      // Every item is on screen, Reset panel layout included.
      const items = menu.locator('[role^="menuitem"]')
      // Six panels, the User Guide (#1106), the Timeline (#1137) and the
      // Inspector (#1140) among them, Workspace ▸ (#1143), and Reset.
      await expect(items).toHaveCount(8)
      for (const item of await items.all()) await expect(item).toBeInViewport({ ratio: 1 })
      // Workspace ▸ opens its three presets inside the window too (#1143).
      await menu.getByRole('menuitem', { name: 'Workspace', exact: true }).click()
      const workspaces = page.getByRole('menu', { name: 'Workspace' })
      await expect(workspaces.getByRole('menuitem')).toHaveText(['Recording', 'Basic Editing', 'Advanced Editing'])
      for (const item of await workspaces.getByRole('menuitem').all()) await expect(item).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)
    }
  })
})
