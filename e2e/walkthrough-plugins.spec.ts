import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { chooseFromFileMenu } from './fileMenu'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectOutlined, expectStep, importClip, startWalkthrough, timeline, undo } from './walkthrough'

/**
 * The Plugins page's walkthroughs (#1307, batch 17): the plugin manager,
 * then each plugin turned on and the first thing it adds used once. They are
 * the **Plugin**, Two clips, **Add ▾** and Export dialog sequences, tested
 * elsewhere, plus their own steps. GIF export and Visual effects are the
 * steps of Animated GIF and Vignette, whose own tests run them to the end.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const plugins = (page: Page): Locator => page.getByRole('dialog', { name: 'Plugins' })
const freeMedia = (page: Page): Locator => page.getByRole('dialog', { name: 'Free media' })
const list = (page: Page): Locator => page.getByRole('region', { name: 'Timeline List', exact: true })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
const close = (dialog: Locator) => dialog.getByRole('button', { name: 'Close', exact: true }).click()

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

/** The Plugin sequence: `name` turned on where the bubble points, then the dialog closed. */
async function turnOn(page: Page, id: string, name: string) {
  await expectStep(page, `enable-${id}`)
  await chooseFromFileMenu(page, 'Plugins…')
  const enable = plugins(page).getByRole('button', { name: `Enable ${name}`, exact: true })
  await expectPointsAt(page, `enable-${id}`, [enable])
  await enable.click()
  await expectPointsAt(page, `close-plugins-${id}`, [plugins(page).getByRole('button', { name: 'Close', exact: true })])
  await close(plugins(page))
}

/** Passes the layout step to the Timeline List, behind the Timeline in a new browser. */
async function showList(page: Page) {
  await expectStep(page, 'show-panel:timeline')
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
}

async function addClip(page: Page) {
  await page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true }).click()
}

/** Add ▾, then `item` in it: the two menu steps. */
async function chooseFromAdd(page: Page, item: string) {
  const trigger = list(page).getByRole('button', { name: 'Add', exact: true })
  await expectPointsAt(page, 'open-add-menu', [trigger])
  await trigger.click()
  const choice = page.getByRole('menuitem', { name: item, exact: true })
  await expectPointsAt(page, 'choose-add-item', [choice])
  await choice.click()
}

test.use({ storageState: FRESH_PROFILE })

test.describe('plugins walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('The plugin manager: File ▾, Plugins…, the list, Close; closed too early, it goes back', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'plugins/the-plugin-manager', 'The plugin manager')
    const file = page.locator('.project-file-menu > .menu-trigger')
    await expectPointsAt(page, 'open-plugins', [file])
    await file.click()
    const item = page.getByRole('menu', { name: 'File menu' }).getByRole('menuitem', { name: 'Plugins…' })
    await expectPointsAt(page, 'open-plugins', [item])
    await item.click()
    await expectPointsAt(page, 'plugin-list', [plugins(page)])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-plugin-list.png') })
    await close(plugins(page))
    await expectStep(page, 'open-plugins')
    await chooseFromFileMenu(page, 'Plugins…')
    await expectStep(page, 'plugin-list')
    await next(page)
    await expectPointsAt(page, 'close-plugins', [plugins(page).getByRole('button', { name: 'Close', exact: true })])
    await close(plugins(page))
    await expectFinish(page, 'ready to use')
  })

  for (const { anchor, name, type } of [
    { anchor: 'shaped-wipes', name: 'Shaped wipes', type: 'Box open' },
    { anchor: 'pattern-transitions', name: 'Pattern transitions', type: 'Clock wipe' },
  ]) {
    test(`${name}: the plugin, two clips, a transition, then one of its types; Undo of that goes back`, async ({ page }, testInfo) => {
      await importClip(page)
      await addClip(page)
      await addClip(page)
      await expect(timeline(page).locator('.tt-block')).toHaveCount(2)
      await startWalkthrough(page, `plugins/${anchor}`, name)
      await turnOn(page, anchor, name)
      await showList(page)
      const add = list(page).getByRole('button', { name: 'Add transition between position 1 and 2', exact: true })
      await expectPointsAt(page, 'add-transition', [add])
      await add.click()
      const types = list(page).getByLabel('Transition type between position 1 and 2', { exact: true })
      await expectPointsAt(page, 'choose-pack-transition', [types])
      await page.screenshot({ path: testInfo.outputPath(`walkthrough-${anchor}.png`) })
      // One of the editor's own is not the plugin's.
      await types.selectOption({ label: 'Wipe from left' })
      await expect(types).toHaveValue('wipe-from-left')
      await expectStep(page, 'choose-pack-transition')
      await types.selectOption({ label: type })
      await expectFinish(page, 'while the plugin is on')
      await undo(page)
      await expectStep(page, 'choose-pack-transition')
    })
  }

  test('GIF export and Visual effects: the steps of Animated GIF and Vignette, from their own sections', async ({ page }) => {
    await startWalkthrough(page, 'plugins/gif-export', 'GIF export')
    await expectStep(page, 'enable-gif-export')
    await bubble(page).getByRole('button', { name: 'End walkthrough', exact: true }).click()
    await startWalkthrough(page, 'plugins/visual-effects', 'Visual effects')
    await expectStep(page, 'enable-visual-effects')
  })

  test('More export formats: the plugin, the export dialog, then its four formats', async ({ page }, testInfo) => {
    await importClip(page)
    await addClip(page)
    await startWalkthrough(page, 'plugins/more-export-formats', 'More export formats')
    await turnOn(page, 'more-export-formats', 'More export formats')
    await expectStep(page, 'open-export')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Export project' })
    const options = ['Animated PNG (APNG)', 'PNG image sequence (ZIP)', 'WAV audio (uncompressed)'].map((label) =>
      dialog.locator('.export-format-option').filter({ hasText: label }),
    )
    await expectPointsAt(page, 'new-formats', options)
    await page.screenshot({ path: testInfo.outputPath('walkthrough-new-formats.png') })
    await options[2].click()
    await next(page)
    await expectFinish(page, 'ready to save')
  })

  test('Title templates: the plugin, Add ▾ › Title template…, the gallery, Place; cancelling, or Undo, goes back', async ({
    page,
  }, testInfo) => {
    await importClip(page)
    await addClip(page)
    await startWalkthrough(page, 'plugins/title-templates', 'Title templates')
    await turnOn(page, 'title-templates', 'Title templates')
    await showList(page)
    await chooseFromAdd(page, 'Title template…')
    const gallery = page.getByRole('dialog', { name: 'Title template' })
    const place = gallery.getByRole('button', { name: 'Place', exact: true })
    await expectPointsAt(page, 'place-title', [gallery.getByLabel('Name', { exact: true }), place])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-title-templates.png') })
    await gallery.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expectStep(page, 'open-add-menu')
    await chooseFromAdd(page, 'Title template…')
    await gallery.getByRole('radio', { name: 'Chapter card', exact: true }).check()
    await place.click()
    await expectFinish(page, 'ordinary text')
    await undo(page)
    await expectStep(page, 'open-add-menu')
  })

  for (const { anchor, name, added } of [
    { anchor: 'sound-library', name: 'Sound library', added: 'Ding.webm' },
    { anchor: 'sample-media', name: 'Sample media', added: 'Logo.png' },
  ]) {
    test(`${name}, from an empty project: the plugin, Free media…, an Add in it, Close`, async ({ page }, testInfo) => {
      await startWalkthrough(page, `plugins/${anchor}`, name)
      await turnOn(page, anchor, name)
      const open = page.getByRole('button', { name: 'Free media…', exact: true })
      await expectPointsAt(page, 'open-free-media', [open])
      await open.click()
      await expectPointsAt(page, 'add-from-plugin', [freeMedia(page)])
      await page.screenshot({ path: testInfo.outputPath(`walkthrough-${anchor}.png`) })
      // Next waits for something of the plugin's kind.
      await next(page)
      await expectStep(page, 'add-from-plugin')
      await freeMedia(page).getByRole('button', { name: `Add ${added.split('.')[0]} to the library`, exact: true }).click()
      await expect(page.getByRole('button', { name: `Add ${added} to timeline`, exact: true })).toBeVisible()
      await expectStep(page, 'close-free-media')
      await close(freeMedia(page))
      await expectFinish(page, 'free to use')
    })
  }

  test('Font pack: the plugin, a text overlay, its Font, whose open list the bubble keeps off', async ({ page }, testInfo) => {
    await importClip(page)
    await addClip(page)
    await startWalkthrough(page, 'plugins/font-pack', 'Font pack')
    await turnOn(page, 'font-pack', 'Font pack')
    await showList(page)
    await chooseFromAdd(page, 'Text overlay')
    const font = list(page).getByRole('combobox', { name: 'Font of text overlay at position 1', exact: true })
    await expectPointsAt(page, 'choose-pack-font', [font])
    await font.click()
    const faces = page.getByRole('listbox')
    await expect(faces).toBeVisible()
    await expectOutlined(faces, 'the open list')
    await expectBubbleClear(page, 'the open list')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-font-pack.png') })
    await faces.getByRole('option', { name: 'Caveat', exact: true }).click()
    await expectFinish(page, 'drawn in that face')
  })
})
