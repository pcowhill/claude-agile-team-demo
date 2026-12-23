import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import {
  bubble,
  CLIP,
  expectAllShown,
  expectBubbleClear,
  expectStep,
  importClip,
  inspector,
  POSITION,
  startWalkthrough,
  timeline,
  undo,
} from './walkthrough'

/**
 * The Inspector page's walkthroughs (#1307, batch 21): Opening the
 * Inspector, The Name and Content fields, and Several elements at once.
 * Each runs from a set-up project to its last bubble, with one step
 * backwards. They use the Clip and Two clips sequences, tested with the
 * walkthroughs that brought them.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

/** Ctrl on Windows and Linux, Cmd on macOS: the app takes either. */
const TOGGLE = process.platform === 'darwin' ? 'Meta' : 'Control'
const block = (page: Page, at = 0): Locator => timeline(page).locator('.tt-block').nth(at)
const add = (page: Page): Locator => page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true })
/** The Volume field of the clip at `position`, beside its slider. */
const volumeAt = (page: Page, position: number): Locator =>
  inspector(page).getByRole('spinbutton', { name: `Volume of ${CLIP} at position ${position} (0 to 4)`, exact: true })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

/** The step `id`, every one of `controls` in its outline and off the bubble. */
async function expectPointsAt(page: Page, id: string, controls: readonly Locator[]) {
  await expectStep(page, id)
  await expectAllShown(page, controls, id)
  await expectBubbleClear(page, id)
}

async function expectFinish(page: Page, text: string) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
}

test.use({ storageState: FRESH_PROFILE })

test.describe('inspector walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await importClip(page)
    await add(page).click()
    await expect(block(page)).toBeVisible()
  })

  test('Opening the Inspector: closed, then a double-click on the block; closing it goes back', async ({ page }, testInfo) => {
    const close = page.getByRole('button', { name: 'Close Inspector panel', exact: true })
    await close.click()
    await expect(inspector(page)).toHaveCount(0)
    await startWalkthrough(page, 'inspector/opening-the-inspector', 'Opening the Inspector')
    await expectPointsAt(page, 'inspect-element', [block(page)])
    // One click selects it and leaves the Inspector closed, so the step stays.
    await block(page).click()
    await expect(block(page)).toHaveAttribute('aria-current', 'true')
    await expectPointsAt(page, 'inspect-element', [block(page)])
    await block(page).dblclick()
    await expect(inspector(page).locator('.inspector-name')).toHaveText(CLIP)
    await expectFinish(page, 'shows the settings of the element you selected')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-open-inspector.png') })
    await close.click()
    await expectStep(page, 'inspect-element')
  })

  test('The Name and Content fields: the block, then its name; clearing the selection before Next goes back', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'inspector/the-name-and-content-fields', 'The Name and Content fields')
    await expectPointsAt(page, 'inspect-element', [block(page)])
    await block(page).dblclick()
    const name = inspector(page).getByRole('textbox', { name: `Name of ${POSITION}`, exact: true })
    await expectPointsAt(page, 'edit-name', [name])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-edit-name.png') })
    await block(page).focus()
    await page.keyboard.press('Escape')
    await expectStep(page, 'inspect-element')
    await block(page).dblclick()
    await name.fill('Opening shot')
    await next(page)
    await expectFinish(page, 'a new name, or new words')
    await expect(block(page).locator('.tt-block-name')).toHaveText('Opening shot')
    // What the last bubble says of Undo and of the Media library.
    await expect(page.getByRole('region', { name: 'Media library', exact: true }).locator('.clip-name')).toHaveText(CLIP)
    await undo(page)
    await expect(block(page).locator('.tt-block-name')).toHaveText(CLIP)
  })

  test('Next still takes a press when the name it commits moves the field: the bubble holds still until the release', async ({ page }) => {
    await startWalkthrough(page, 'inspector/the-name-and-content-fields', 'The Name and Content fields')
    await block(page).dblclick()
    const name = inspector(page).getByRole('textbox', { name: /^Name of / })
    await expectPointsAt(page, 'edit-name', [name])
    // Clicks go through a bubble that has just moved, until it settles.
    await expect(bubble(page)).not.toHaveAttribute('data-settling')
    const button = bubble(page).getByRole('button', { name: 'Next', exact: true })
    const boxes = async () => ({ field: (await name.boundingBox())!, button: (await button.boundingBox())! })
    // Pressed on Next, once the name is committed and the page has drawn it.
    const pressAfterTyping = async (text: string) => {
      const before = await boxes()
      await name.fill(text)
      await page.mouse.move(before.button.x + before.button.width / 2, before.button.y + before.button.height / 2)
      await page.mouse.down()
      await expect(inspector(page).locator('.inspector-name')).toHaveText(text)
      await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))))
      const after = await boxes()
      // The heading takes more or fewer lines, far enough to miss the button.
      expect(Math.abs(after.field.y - before.field.y)).toBeGreaterThan(before.button.height / 2)
      expect(after.button).toEqual(before.button)
    }
    await pressAfterTyping('The opening shot of the harbour, taken at dawn from the pier')
    // Let go elsewhere, nothing is pressed, and the bubble goes back beside the field.
    await page.mouse.move(5, 5)
    await page.mouse.up()
    await expectPointsAt(page, 'edit-name', [name])
    await pressAfterTyping('Dawn')
    await page.mouse.up()
    await expectFinish(page, 'a new name, or new words')
  })

  test('Several elements at once: a second clip, both selected, their shared settings; one selected goes back', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'inspector/several-elements-at-once', 'Several elements at once')
    await expectPointsAt(page, 'add-second-clip', [add(page)])
    await add(page).click()
    await expectPointsAt(page, 'select-several', [block(page), block(page, 1)])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-select-several.png') })
    await block(page).click()
    await expectStep(page, 'select-several')
    await block(page, 1).click({ modifiers: [TOGGLE] })
    await expect(inspector(page).locator('.inspector-name')).toHaveText('2 elements')
    const volume = inspector(page).getByLabel('Volume of the 2 selected elements')
    const fadeOut = inspector(page).getByLabel('Audio fade-out of the 2 selected elements in seconds', { exact: true })
    await expectPointsAt(page, 'set-several', [volume, fadeOut])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-set-several.png') })
    await block(page).click()
    await expectStep(page, 'select-several')
    await block(page, 1).click({ modifiers: [TOGGLE] })
    await volume.fill('0.5')
    await next(page)
    await expectFinish(page, 'changes on every selected element')
    for (const at of [0, 1]) {
      await block(page, at).click()
      await expect(volumeAt(page, at + 1)).toHaveValue('0.5')
    }
    await undo(page)
    await expect(volumeAt(page, 2)).toHaveValue('1')
    await expectFinish(page, 'changes on every selected element')
  })
})
