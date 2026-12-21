import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openViewMenu, viewMenu, viewMenuItem, viewMenuTrigger } from './clipMenu'
import { sineWav } from './sineWav'

/**
 * The library's View ▾ opens on List, with no *View* heading above it
 * (#1286, from the customer's #1284). The group keeps "View" as its
 * accessible name, and the *Sort by* heading below the separator stays.
 */

/**
 * How far the List item's top sits below the top of the menu's content box
 * (its top edge plus border and padding), from one page read.
 */
function listOffset(page: Page): Promise<number> {
  return viewMenu(page).evaluate((menu) => {
    const style = getComputedStyle(menu)
    const contentTop =
      menu.getBoundingClientRect().top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop)
    const list = Array.from(menu.querySelectorAll('[role="menuitemradio"]')).find(
      (item) => item.textContent?.includes('List'),
    )!
    return list.getBoundingClientRect().top - contentTop
  })
}

test('View ▾ opens with List as its first row, no View heading above it, whatever the library holds (#1286)', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  const input = page.getByTestId('clip-file-input')
  const rows = page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')

  for (const count of [0, 1, 3]) {
    if (count > 0) {
      const files = Array.from({ length: count - (await rows.count()) }, (_, index) => ({
        name: `tone-${count}-${index}.wav`,
        mimeType: 'audio/wav',
        buffer: sineWav(1),
      }))
      await input.setInputFiles(files)
      await expect(rows).toHaveCount(count)
    }
    const menu = await openViewMenu(page)
    await expect(menu.getByRole('group', { name: 'View', exact: true })).toBeVisible()
    // Within the menu's top padding: the item is the first thing in the
    // content box. 1px for sub-pixel rem edges, as `e2e/layout.ts` allows.
    // With the heading shown it read 22.8px in Chromium (#1286).
    const offset = await listOffset(page)
    expect(offset, `${count} clip(s): List's top against the menu's content top`).toBeLessThanOrEqual(1)
    expect(offset).toBeGreaterThanOrEqual(-1)
    await expect(menu.locator('.menu-group-label')).toHaveText(count > 1 ? ['Sort by'] : [])
    if (count === 3) {
      await menu.screenshot({ path: testInfo.outputPath('view-menu.png') })
    }
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
  }

  // With several clips, Sort by is unchanged: a separator, its heading,
  // and its three keys, in that order after List and Thumbnails.
  const menu = await openViewMenu(page)
  const shape = await menu.evaluate((panel) =>
    Array.from(panel.querySelectorAll('[role="separator"], .menu-group-label, [role="menuitemradio"]')).map(
      (node) =>
        node.getAttribute('role') === 'separator'
          ? '—'
          : node.classList.contains('menu-group-label')
            ? `# ${node.textContent}`
            : node.querySelector('.menu-item-label')!.textContent,
    ),
  )
  expect(shape).toEqual(['List', 'Thumbnails', '—', '# Sort by', 'Name', 'Type', 'Length'])
  await expect(menu.getByRole('group', { name: 'Sort by', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  // List and Thumbnails still work by keyboard: ArrowDown opens on List,
  // the next ArrowDown reaches Thumbnails, Enter picks it.
  await viewMenuTrigger(page).focus()
  await page.keyboard.press('ArrowDown')
  await expect(viewMenuItem(page, 'List')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(viewMenuItem(page, 'Thumbnails')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('list', { name: 'Imported clips' })).toHaveClass(/clip-list-thumbnails/)
  // And by mouse, back to List.
  await openViewMenu(page)
  await viewMenuItem(page, 'List').click()
  await expect(page.getByRole('list', { name: 'Imported clips' })).not.toHaveClass(/clip-list-thumbnails/)
})
