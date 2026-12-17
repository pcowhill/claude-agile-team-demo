import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { expectAlignedRow, expectNoHorizontalScroll, expectNoVerticalPageScroll } from './layout'
import { LIBRARY_PREVIEW_DIVIDER, dragDivider, resetPanelLayout } from './panelDividers'
import { sineWav } from './sineWav'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page
type Box = { x: number; y: number; width: number; height: number }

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

const PANELS = ['library', 'preview', 'timeline'] as const
type PanelId = (typeof PANELS)[number]
const TITLES: Record<PanelId, string> = { library: 'Media library', preview: 'Preview', timeline: 'Timeline' }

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
  await expect(page.locator(`.panel-frame[data-panel="${id}"]`)).toHaveCount(0)
}

async function populate(page: Page) {
  await page.getByTestId('clip-file-input').setInputFiles(
    Array.from({ length: 12 }, (_, i) => ({
      name: `clip-${String(i + 1).padStart(2, '0')}.wav`,
      mimeType: 'audio/wav',
      buffer: sineWav(0.2),
    })),
  )
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(12)
  for (let i = 0; i < 8; i += 1) await chooseFromAddMenu(page, ADD_SLATE)
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(8)
}

/** The open frames' boxes, and the dividers', in one page read so all come from one layout. */
async function layoutBoxes(page: Page): Promise<{ area: Box; frames: Partial<Record<PanelId, Box>>; dividers: Box[] }> {
  return page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    }
    const frames: Record<string, Box> = {}
    for (const frame of document.querySelectorAll('.panel-frame')) {
      frames[frame.getAttribute('data-panel')!] = box(frame)
    }
    return {
      area: box(document.querySelector('main')!),
      frames,
      dividers: Array.from(document.querySelectorAll('.panel-divider'), box),
    }
  }) as Promise<{ area: Box; frames: Partial<Record<PanelId, Box>>; dividers: Box[] }>
}

/**
 * The open frames and the dividers between them tile the editor's area,
 * whatever arrangement is left: every box lies inside the area, no two
 * overlap, and together they cover it. Coverage is checked by area — what
 * the boxes add up to against the area's own — which, with no overlap,
 * leaves no room for a gap. The tolerance is one pixel along the area's
 * perimeter: box edges are fractional, and a real gap — a closed panel's
 * room left empty — is a whole panel's width or height, thousands of
 * square pixels.
 */
async function expectTiled(page: Page, where: string, open: readonly PanelId[]) {
  const { area, frames, dividers } = await layoutBoxes(page)
  expect(Object.keys(frames).sort(), `open frames (${where})`).toEqual([...open].sort())
  const boxes = [...Object.values(frames), ...dividers] as Box[]
  for (const box of boxes) {
    expect(box.x, `a box's left edge inside the area (${where})`).toBeGreaterThanOrEqual(area.x - 1)
    expect(box.y, `a box's top edge inside the area (${where})`).toBeGreaterThanOrEqual(area.y - 1)
    expect(box.x + box.width, `a box's right edge inside (${where})`).toBeLessThanOrEqual(area.x + area.width + 1)
    expect(box.y + box.height, `a box's bottom edge inside (${where})`).toBeLessThanOrEqual(area.y + area.height + 1)
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const [a, b] = [boxes[i], boxes[j]]
      const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
      const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      expect(Math.min(overlapX, overlapY), `two boxes overlap (${where})`).toBeLessThanOrEqual(1)
    }
  }
  const covered = boxes.reduce((sum, box) => sum + box.width * box.height, 0)
  const tolerance = 2 * (area.width + area.height)
  expect(Math.abs(covered - area.width * area.height), `the boxes cover the area (${where})`).toBeLessThanOrEqual(
    tolerance,
  )
}

function expectSameBox(actual: Box | undefined, expected: Box | undefined, within: number, what: string) {
  expect(actual, `${what}: no box`).toBeDefined()
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(actual![key] - expected![key]), `${what}: ${key} ${actual![key]} vs ${expected![key]}`).toBeLessThanOrEqual(
      within,
    )
  }
}

test.describe('closing and reopening panels (#1104)', () => {
  test("a tab's ✕ closes its panel, and the rest tile the area with no gap, with two panels and with one", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await populate(page)
    await expectTiled(page, 'all three', PANELS)

    await closeFromTab(page, 'timeline')
    await expectTiled(page, 'timeline closed', ['library', 'preview'])
    await expectNoVerticalPageScroll(page, 'timeline closed')
    await closeFromTab(page, 'library')
    await expectTiled(page, 'only the preview', ['preview'])
    await expectNoVerticalPageScroll(page, 'only the preview')
    await expectNoHorizontalScroll(page, 'only the preview')

    // Stacked panels on a narrow window close the same way.
    await resetPanelLayout(page)
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto('./')
    await populate(page)
    await closeFromTab(page, 'preview')
    await expectTiled(page, 'preview closed at 360×640', ['library', 'timeline'])
    await expectNoVerticalPageScroll(page, 'preview closed at 360×640')
    await expectNoHorizontalScroll(page, 'preview closed at 360×640')
  })

  test('View ▾ lists the three panels, checked when open; unchecking closes and checking reopens in place', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await populate(page)
    const before = (await layoutBoxes(page)).frames

    const menu = await openViewMenu(page)
    for (const id of PANELS) {
      await expect(menu.getByRole('menuitemcheckbox', { name: TITLES[id], exact: true })).toHaveAttribute(
        'aria-checked',
        'true',
      )
    }
    await page.keyboard.press('Escape')

    for (const id of PANELS) {
      await toggleFromViewMenu(page, id)
      await expect(page.locator(`.panel-frame[data-panel="${id}"]`)).toHaveCount(0)
      await expect(
        (await openViewMenu(page)).getByRole('menuitemcheckbox', { name: TITLES[id], exact: true }),
      ).toHaveAttribute('aria-checked', 'false')
      await page.keyboard.press('Escape')
      await toggleFromViewMenu(page, id)
      const after = (await layoutBoxes(page)).frames
      for (const each of PANELS) expectSameBox(after[each], before[each], 2, `${each} after ${id} reopened`)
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
    await expect(page.locator('.panel-frame[data-panel="timeline"]')).toHaveCount(0)
    await expectTiled(page, 'timeline closed, after a reload', ['library', 'preview'])

    await toggleFromViewMenu(page, 'timeline')
    const after = (await layoutBoxes(page)).frames
    for (const id of PANELS) expectSameBox(after[id], before[id], 2, `${id} after the timeline reopened`)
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
      await resetPanelLayout(page)
      await expect(page.getByRole('region', { name: 'Timeline' })).toBeVisible()
      const fresh = (await layoutBoxes(page)).frames

      await populate(page)
      await dragDivider(page, /\| Timeline$/, { y: 200 })
      await closeFromTab(page, 'library')
      await page.reload()
      await expect(page.locator('.panel-frame[data-panel="library"]')).toHaveCount(0)

      const menu = await openViewMenu(page)
      await menu.getByRole('menuitem', { name: 'Reset panel layout' }).click()
      const reset = (await layoutBoxes(page)).frames
      const where = `${size.width}×${size.height}`
      for (const id of PANELS) expectSameBox(reset[id], fresh[id], 1, `${id} after Reset panel layout at ${where}`)
      // And it is a fresh profile's on the next load too.
      await page.reload()
      const reloaded = (await layoutBoxes(page)).frames
      for (const id of PANELS) expectSameBox(reloaded[id], fresh[id], 1, `${id} reloaded after the reset at ${where}`)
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
    await expectTiled(page, 'preview reopened by a clip preview', PANELS)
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
      await expect(items).toHaveCount(4)
      for (const item of await items.all()) await expect(item).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Escape')
    }
  })
})
