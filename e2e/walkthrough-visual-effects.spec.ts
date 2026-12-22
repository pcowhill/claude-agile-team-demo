import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { chooseFromFileMenu } from './fileMenu'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectOutlined, expectStep, importClip, inspector, POSITION, setUp, startWalkthrough, timeline, undo } from './walkthrough'

/**
 * The Editing video page's walkthroughs on the Visual effects plugin
 * (#1307, batch 12), each to its last bubble. The first runs from an empty
 * project with every plugin off, which tests **Plugin**, the shared
 * sequence they start with, backwards too.
 */

const field = (page: Page, name: string): Locator => inspector(page).getByLabel(name, { exact: true })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
const plugins = (page: Page): Locator => page.getByRole('dialog', { name: 'Plugins' })

/** The step `id` with its bubble on `control`, clear of it and inside the window. */
async function expectPointsAt(page: Page, id: string, control: Locator) {
  await expectStep(page, id)
  await expectOutlined(control, id)
  await expectBubbleClear(page, id)
}

async function expectFinish(page: Page, text: string) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
}

async function closePlugins(page: Page) {
  await plugins(page).getByRole('button', { name: 'Close', exact: true }).click()
  await expect(plugins(page)).toBeHidden()
}

async function enableVisualEffects(page: Page) {
  await chooseFromFileMenu(page, 'Plugins…')
  await plugins(page).getByRole('button', { name: 'Enable Visual effects' }).click()
  await expect(plugins(page).getByRole('button', { name: 'Disable Visual effects' })).toBeVisible()
  await closePlugins(page)
}

/** + Effect ▾ on the row `position`, then `effect` in it: the two menu steps. */
async function chooseEffect(page: Page, position: string, effect: string) {
  const trigger = field(page, `+ Effect on ${position}`)
  await expectPointsAt(page, 'open-effect-menu', trigger)
  await trigger.click()
  const item = page.getByRole('menu', { name: `+ Effect on ${position}`, exact: true }).getByRole('menuitem', { name: effect, exact: true })
  await expectPointsAt(page, 'choose-effect', item)
  await item.click()
}

/** The settings step `id`: every field it names showing, the last one given `value`, then **Next**. */
async function settle(page: Page, id: string, labels: readonly string[], value: string) {
  const controls = labels.map((label) => field(page, label))
  await expectPointsAt(page, id, controls[0])
  await expectAllShown(page, controls, id)
  const last = controls[controls.length - 1]
  await last.fill(value)
  await last.press('Enter')
  await expect(last).toHaveValue(value)
  await next(page)
}

const window = (effect: string, position: string) => [
  `${effect} 1 start of ${position} in seconds`,
  `${effect} 1 end of ${position} in seconds`,
]

test.use({ storageState: FRESH_PROFILE })

test.describe('visual effect walkthroughs (#1307, batch 12)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Vignette, from an empty project with every plugin off: one visit to Plugins turns on both it needs; turned off, or undone, the step comes back', async ({
    page,
  }, testInfo) => {
    await startWalkthrough(page, 'editing-video/vignette-and-blur', 'Vignette and blur')
    const file = page.locator('.project-file-menu > .menu-trigger')
    await expectPointsAt(page, 'enable-visual-effects', file)
    await file.click()
    const item = page.getByRole('menu', { name: 'File menu' }).getByRole('menuitem', { name: 'Plugins…' })
    await expectPointsAt(page, 'enable-visual-effects', item)
    await item.click()
    const enable = plugins(page).getByRole('button', { name: 'Enable Visual effects' })
    await expectPointsAt(page, 'enable-visual-effects', enable)
    await page.screenshot({ path: testInfo.outputPath('walkthrough-enable-visual-effects.png') })
    // Closed without enabling it: back to File ▾.
    await closePlugins(page)
    await expectPointsAt(page, 'enable-visual-effects', file)
    await chooseFromFileMenu(page, 'Plugins…')
    await enable.click()

    // The project has no clip yet, so the same visit turns on Sample media.
    const samples = plugins(page).getByRole('button', { name: 'Enable Sample media' })
    await expectPointsAt(page, 'enable-sample-media', samples)
    await samples.click()
    await expectPointsAt(page, 'close-plugins-visual-effects', plugins(page).getByRole('button', { name: 'Close', exact: true }))
    await closePlugins(page)
    await expectStep(page, 'add-clip')
    await importClip(page)
    const add = page.getByRole('button', { name: `Add ${CLIP} to timeline` })
    await expectPointsAt(page, 'add-to-timeline', add)
    await add.click()
    await expectStep(page, 'select-clip')
    await timeline(page).locator('.tt-block').first().dblclick()

    await chooseEffect(page, POSITION, 'Vignette')
    await expectStep(page, 'effect-window')
    await undo(page)
    await expectStep(page, 'open-effect-menu')

    // The plugin turned off: the menu has no Vignette until it is on again.
    await chooseFromFileMenu(page, 'Plugins…')
    await plugins(page).getByRole('button', { name: 'Disable Visual effects' }).click()
    await expectPointsAt(page, 'enable-visual-effects', enable)
    await enable.click()
    await expectStep(page, 'close-plugins-visual-effects')
    await closePlugins(page)
    await chooseEffect(page, POSITION, 'Vignette')
    await settle(page, 'effect-window', window('Vignette', POSITION), '3')

    await settle(page, 'effect-look', [`Vignette 1 strength of ${POSITION} (percent)`], '90')
    await expectFinish(page, 'the edges of the picture go dark')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-vignette.png') })
  })

  for (const [effect, anchor, fields, value, finish] of [
    ['Film grain', 'film-grain', ['amount of # (percent)', 'size of #'], '5', 'moving grain'],
    ['Old film', 'old-film', ['amount of # (percent)'], '90', 'looks like old film'],
    ['VHS', 'vhs', ['amount of # (percent)'], '90', 'worn videotape'],
    ['Chromatic aberration', 'chromatic-aberration', ['amount of # (percent)'], '60', 'reddish fringe'],
    ['Glitch', 'glitch', ['intensity of # (percent)', 'frequency of # (percent)'], '60', 'tears and snaps back'],
    ['Pixelate', 'pixelate', ['block size of # in pixels'], '40', 'large square blocks'],
  ] as const) {
    test(`${effect}, from a set-up project: + Effect ▾, when it shows, how it looks`, async ({ page }, testInfo) => {
      await enableVisualEffects(page)
      await setUp(page)
      await startWalkthrough(page, `editing-video/${anchor}`, effect)
      await chooseEffect(page, POSITION, effect)
      await settle(page, 'effect-window', window(effect, POSITION), '3')
      await expectStep(page, 'effect-look')
      await page.screenshot({ path: testInfo.outputPath(`walkthrough-${anchor}.png`) })
      await settle(page, 'effect-look', fields.map((name) => `${effect} 1 ${name.replace('#', POSITION)}`), value)
      await expectFinish(page, finish)
    })
  }

  test('Visual effects on an overlay: the plugin turned on, the overlay selected, a Vignette on it', async ({ page }, testInfo) => {
    const overlay = `overlay ${CLIP} at position 1`
    await setUp(page)
    await chooseClipAction(page, CLIP, 'Add as overlay')
    await startWalkthrough(page, 'editing-video/visual-effects-on-an-overlay', 'Visual effects on an overlay')
    await expectPointsAt(page, 'enable-visual-effects', page.locator('.project-file-menu > .menu-trigger'))
    await chooseFromFileMenu(page, 'Plugins…')
    await plugins(page).getByRole('button', { name: 'Enable Visual effects' }).click()
    // The project has its clip, so Plugins is closed at once.
    await expectStep(page, 'close-plugins-visual-effects')
    await closePlugins(page)
    const block = timeline(page).locator('.tt-block-video-overlay')
    await expectPointsAt(page, 'select-overlay', block)
    await block.dblclick()
    await chooseEffect(page, overlay, 'Vignette')
    await settle(page, 'effect-window', window('Vignette', overlay), '3')
    await settle(page, 'effect-look', [`Vignette 1 strength of ${overlay} (percent)`], '90')
    await expectFinish(page, "the overlay's own edges go dark")
    await page.screenshot({ path: testInfo.outputPath('walkthrough-overlay-effect.png') })
  })
})
