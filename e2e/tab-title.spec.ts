import { expect, test } from '@playwright/test'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * The browser tab shows the project title (#1260, from the customer's
 * #1249, design #1252's Question 2a): *Hawaii Vacation 2025 — Browser Video
 * Editor*, and index.html's own title while untitled. Read from the real
 * page's `<title>`, which jsdom's component tests cannot load.
 */
test('the tab reads the title before the editor’s name, and follows Undo (#1260)', async ({ page }) => {
  await page.goto('./')
  await expect(page).toHaveTitle('Browser Video Editor')
  await chooseFromAddMenu(page, ADD_SLATE)
  await page.locator('.project-title-button').click()
  const field = page.getByRole('textbox', { name: 'Project title' })
  await field.fill('Hawaii Vacation 2025')
  await field.press('Enter')
  await expect(page).toHaveTitle('Hawaii Vacation 2025 — Browser Video Editor')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.project-title-button')).toHaveText('Untitled project')
  await expect(page).toHaveTitle('Browser Video Editor')
})
