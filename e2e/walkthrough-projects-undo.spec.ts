import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, expectAllShown, expectBubbleClear, expectStep, startWalkthrough } from './walkthrough'

/**
 * The Projects page's walkthroughs and Undo and Redo's (#1307, batch 19):
 * the title, the two about the *Save project* dialog, and **↺** and **↻**.
 * None needs a clip, so each runs from an empty project to its last bubble,
 * and there is no shared sequence in them to test apart.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const header = (page: Page, name: string): Locator => page.locator('header').getByRole('button', { name, exact: true })
const title = (page: Page): Locator => page.locator('.project-title-button')
const titleField = (page: Page): Locator => page.getByRole('textbox', { name: 'Project title', exact: true })
const saveDialog = (page: Page): Locator => page.getByRole('dialog', { name: 'Save project', exact: true })
const inDialog = (page: Page, name: string): Locator => saveDialog(page).getByRole('button', { name, exact: true })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

/** The step `id`, every one of `controls` in its outline and off the bubble. */
async function expectPointsAt(page: Page, id: string, controls: readonly Locator[]) {
  await expectStep(page, id)
  await expectAllShown(page, controls, id)
  await expectBubbleClear(page, id)
}

/** The last bubble, off the open dialog's buttons when there is one: it says to press them. */
async function expectFinish(page: Page, text: string) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const box = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
          const buttons = [...document.querySelectorAll('[role="dialog"] .dialog-actions > button')]
          return buttons.flatMap((button) => {
            const under = button.getBoundingClientRect()
            const covered = box.left < under.right && under.left < box.right && box.top < under.bottom && under.top < box.bottom
            return covered ? [button.textContent] : []
          })
        }),
      { message: "the last bubble off the dialog's buttons" },
    )
    .toEqual([])
}

/** The Save As… step: the bubble on File ▾, then on its Save As…, then the dialog. */
async function openSaveAs(page: Page) {
  await expectPointsAt(page, 'open-save-as', [header(page, 'File')])
  await header(page, 'File').click()
  const item = page.getByRole('menu', { name: 'File menu' }).getByRole('menuitem', { name: 'Save As…', exact: true })
  await expectPointsAt(page, 'open-save-as', [item])
  await item.click()
  await expect(saveDialog(page)).toBeVisible()
}

test.use({ storageState: FRESH_PROFILE })

test.describe('projects and undo walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    // No save picker, as in Firefox and Safari: a save is a download, which a test can wait for.
    await page.addInitScript(() => {
      delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
    })
    await page.goto('./')
  })

  test('The project title: a click, a name; Escape, or Undo, goes back', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'projects/the-project-title', 'The project title')
    await expectPointsAt(page, 'click-title', [title(page)])
    await title(page).click()
    await expectPointsAt(page, 'type-title', [titleField(page)])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-type-title.png') })
    await titleField(page).press('Escape')
    await expectStep(page, 'click-title')
    await title(page).click()
    await titleField(page).fill('Hawaii Vacation 2025')
    await titleField(page).press('Enter')
    await expectFinish(page, 'the project has a name')
    // What the last bubble says of the browser tab.
    await expect(page).toHaveTitle(/^Hawaii Vacation 2025 — /)
    await header(page, 'Undo').click()
    await expectStep(page, 'click-title')
  })

  test('Save and Save As…: File ▾, Save As…, then Save…; Cancel before Next goes back, saving after it does not', async ({
    page,
  }, testInfo) => {
    await startWalkthrough(page, 'projects/save-and-save-as', 'Save and Save As…')
    await openSaveAs(page)
    await expectPointsAt(page, 'save-file', [inDialog(page, 'Save…'), inDialog(page, 'Cancel')])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-save-file.png') })
    await inDialog(page, 'Cancel').click()
    await expectStep(page, 'open-save-as')
    await openSaveAs(page)
    await expectStep(page, 'save-file')
    await next(page)
    await expectFinish(page, 'press Save… when you are ready')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-save-finish.png') })
    const saved = page.waitForEvent('download')
    await inDialog(page, 'Save…').click()
    await saved
    await expectFinish(page, 'saves again without asking')
    // And 💾 does just that.
    const again = page.waitForEvent('download')
    await header(page, 'Save').click()
    await again
    await expect(saveDialog(page)).toBeHidden()
  })

  test('Embedded media or references only: the dialog, then its choice', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'projects/embedded-media-or-references-only', 'Embedded media or references only')
    await openSaveAs(page)
    const embed = saveDialog(page).getByRole('radio', { name: 'Embed media in the project file', exact: true })
    const references = saveDialog(page).getByRole('radio', { name: 'Store references only', exact: true })
    await expectPointsAt(page, 'choose-save-mode', [embed, references])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-choose-save-mode.png') })
    await references.check()
    await expectStep(page, 'choose-save-mode')
    await next(page)
    await expectFinish(page, 'later saves keep to it')
    await expect(references).toBeChecked()
    await inDialog(page, 'Cancel').click()
    await expectFinish(page, 'later saves keep to it')
  })

  test('Undo and Redo: an edit first when there is none to take back, then both buttons', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'undo-redo/undo-and-redo', 'Undo and Redo')
    await expectPointsAt(page, 'make-edit', [title(page)])
    await title(page).click()
    await expectPointsAt(page, 'make-edit', [titleField(page)])
    await titleField(page).fill('Trip')
    await titleField(page).press('Enter')
    await expectPointsAt(page, 'undo-redo', [header(page, 'Undo'), header(page, 'Redo')])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-undo-redo.png') })
    await header(page, 'Undo').click()
    await expect(title(page)).toHaveText('Untitled project')
    // Nothing is left to undo, but the step stays: its other half is Redo.
    await expect(header(page, 'Undo')).toBeDisabled()
    await expectStep(page, 'undo-redo')
    await header(page, 'Redo').click()
    await expect(title(page)).toHaveText('Trip')
    await expectStep(page, 'undo-redo')
    await next(page)
    await expectFinish(page, 'the same from the keyboard')
  })
})
