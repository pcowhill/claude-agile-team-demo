import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { chooseFromFileMenu } from './fileMenu'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectOutlined, expectStep, importClip, startWalkthrough } from './walkthrough'

/**
 * The Media library page's walkthroughs (#1307, batch 14). The new shared
 * sequence, **Library ⋯**, runs once from an empty project, with Renaming a
 * clip, and goes backwards once (Escape in the name's field). Each
 * walkthrough runs from a set-up project to its last bubble; Free media,
 * which is about getting something into the library, from an empty one.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const TONE = 'tone.ogg'
const library = (page: Page): Locator => page.getByRole('region', { name: 'Media library', exact: true })
const inLibrary = (page: Page, name: string): Locator => library(page).getByRole('button', { name, exact: true })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
const shot = (page: Page, path: string) => page.screenshot({ path })

/** The step `id`, its outline on `control`, and the bubble clear of it. */
async function expectPointsAt(page: Page, id: string, control: Locator) {
  await expectStep(page, id)
  await expectOutlined(control, id)
  await expectBubbleClear(page, id)
}

/** The last bubble, clear of the controls its sentence names. */
async function expectFinish(page: Page, text: string, named: readonly Locator[] = []) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
  for (const control of named) {
    await expect
      .poll(
        () =>
          control.evaluate((element) => {
            const box = element.getBoundingClientRect()
            const over = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
            return box.width > 0 && !(over.left < box.right && box.left < over.right && over.top < box.bottom && box.top < over.bottom)
          }),
        { message: `the last bubble off ${control}` },
      )
      .toBe(true)
  }
}

async function importTone(page: Page) {
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: TONE, mimeType: 'audio/ogg', buffer: await readFile(join('e2e', 'fixtures', TONE)) },
  ])
  await expect(inLibrary(page, `Preview ${TONE}`)).toBeVisible()
}

/** `item` chosen in the clip's ⋯, the bubble pointing at each on the way. */
async function chooseInLibrary(page: Page, item: string) {
  const more = inLibrary(page, `More actions for ${CLIP}`)
  await expectPointsAt(page, 'open-library-menu', more)
  await more.click()
  const choice = page.getByRole('menu', { name: `More actions for ${CLIP}` }).getByRole('menuitem', { name: item, exact: true })
  await expectPointsAt(page, 'choose-library-item', choice)
  await choice.click()
}

test.use({ storageState: FRESH_PROFILE })

test.describe('media library walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Renaming a clip, from an empty project: a clip, its ⋯, Rename…; Escape in the field goes back', async ({ page }) => {
    await startWalkthrough(page, 'media-library/renaming-a-clip', 'Renaming a clip')
    await expectStep(page, 'enable-sample-media')
    await importClip(page)
    await chooseInLibrary(page, 'Rename…')
    const field = library(page).getByLabel(`New name for ${CLIP}`, { exact: true })
    await expectPointsAt(page, 'type-clip-name', field)
    await field.press('Escape')
    await chooseInLibrary(page, 'Rename…')
    await field.fill('Interview')
    await field.press('Enter')
    await expect(library(page).locator('.clip-name')).toHaveText('Interview')
    await expectFinish(page, 'the clip has its new name')
  })

  test('Free media, from an empty project: the plugin, the dialog, an image, and each dialog closed', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'media-library/free-media', 'Free media')
    expect(await expectStep(page, 'enable-sample-media')).toContain('Sound library')
    await chooseFromFileMenu(page, 'Plugins…')
    const plugins = page.getByRole('dialog', { name: 'Plugins' })
    await plugins.getByRole('button', { name: 'Enable Sample media' }).click()
    const closePlugins = plugins.getByRole('button', { name: 'Close', exact: true })
    await expectPointsAt(page, 'close-plugins-sample-media', closePlugins)
    await closePlugins.click()
    const open = inLibrary(page, 'Free media…')
    await expectPointsAt(page, 'open-free-media', open)
    await open.click()
    const dialog = page.getByRole('dialog', { name: 'Free media' })
    const add = dialog.getByRole('region', { name: 'Images' }).getByRole('button', { name: /^Add .* to the library$/ }).first()
    await expectPointsAt(page, 'add-free-media', dialog)
    await shot(page, testInfo.outputPath('walkthrough-free-media.png'))
    await add.click()
    await expect(library(page).locator('.clip-name')).toHaveCount(1)
    await next(page)
    const close = dialog.getByRole('button', { name: 'Close', exact: true })
    await expectPointsAt(page, 'close-free-media', close)
    await close.click()
    await expectFinish(page, 'an ordinary clip', [library(page).getByRole('button', { name: /^Add .* to timeline$/ })])
  })

  test('Selecting several clips: a second clip, both ticked, one unticked, the bar; using it brings nothing back', async ({ page }, testInfo) => {
    await importClip(page)
    await startWalkthrough(page, 'media-library/selecting-several-clips', 'Selecting several clips')
    // One clip is not enough, so another is asked for.
    expect(await expectStep(page, 'enable-sample-media')).toContain('two clips')
    await importTone(page)
    const boxes = [CLIP, TONE].map((name) => library(page).getByRole('checkbox', { name: `Select ${name}`, exact: true }))
    await expectStep(page, 'tick-clips')
    await expectAllShown(page, boxes, 'tick-clips')
    await boxes[0].check()
    await expectStep(page, 'tick-clips')
    await boxes[1].check()
    const bar = library(page).getByRole('toolbar', { name: 'Selected clips' })
    await expectPointsAt(page, 'selection-bar', bar)
    await expectAllShown(page, [bar], 'selection-bar')
    await shot(page, testInfo.outputPath('walkthrough-selection-bar.png'))
    await boxes[0].uncheck()
    await expectStep(page, 'tick-clips')
    await boxes[0].check()
    await expectStep(page, 'selection-bar')
    await next(page)
    const add = bar.getByRole('button', { name: 'Add to timeline', exact: true })
    await expectFinish(page, 'place them all', [add, bar.getByRole('button', { name: 'Clear', exact: true })])
    await add.click()
    await expect(bar).toBeHidden()
    await expectFinish(page, 'place them all')
  })

  test('Preview a clip: its ▶, its own transport; Back to sequence before Next goes back', async ({ page }, testInfo) => {
    await importClip(page)
    await startWalkthrough(page, 'media-library/preview-a-clip', 'Preview a clip')
    const preview = inLibrary(page, `Preview ${CLIP}`)
    await expectPointsAt(page, 'preview-clip', preview)
    await preview.click()
    const play = page.getByRole('button', { name: 'Play source' })
    const back = page.getByRole('button', { name: 'Back to sequence' })
    await expectStep(page, 'play-preview')
    await expectAllShown(page, [play, page.getByLabel('Seek within source')], 'play-preview')
    await expectBubbleClear(page, 'play-preview')
    await shot(page, testInfo.outputPath('walkthrough-preview-clip.png'))
    await back.click()
    await expectPointsAt(page, 'preview-clip', preview)
    await preview.click()
    await expectStep(page, 'play-preview')
    await next(page)
    await expectFinish(page, 'nothing was added', [back, page.getByTestId('source-add')])
    await shot(page, testInfo.outputPath('walkthrough-preview-clip-finish.png'))
    await back.click()
    await expectFinish(page, 'nothing was added')
  })

  test('Add: pressed again on a clip the timeline has already', async ({ page }) => {
    await importClip(page)
    const add = inLibrary(page, `Add ${CLIP} to timeline`)
    await add.click()
    await startWalkthrough(page, 'media-library/add', 'Add')
    await expectPointsAt(page, 'press-add', add)
    await add.click()
    await expect(page.locator('.track-timeline .tt-block')).toHaveCount(2)
    await expectStep(page, 'press-add')
    await next(page)
    await expectFinish(page, 'stays in the library')
  })

  test("A clip's properties: its ⋯, Properties…, the dialog; closed before Next goes back", async ({ page }, testInfo) => {
    await importClip(page)
    await startWalkthrough(page, 'media-library/a-clip-s-properties', "A clip's properties")
    await chooseInLibrary(page, 'Properties…')
    const dialog = page.getByRole('dialog', { name: `Properties of ${CLIP}` })
    await expectPointsAt(page, 'read-properties', dialog)
    await shot(page, testInfo.outputPath('walkthrough-properties.png'))
    const close = dialog.getByRole('button', { name: 'Close', exact: true })
    await close.click()
    await chooseInLibrary(page, 'Properties…')
    await expectStep(page, 'read-properties')
    await next(page)
    await expectFinish(page, 'closes the dialog', [close])
    await close.click()
    await expect(dialog).toBeHidden()
    await expectFinish(page, 'closes the dialog')
  })

  test('Removing a clip: one the timeline does not use, Remove, the question; Cancel before Next goes back, removing after it does not', async ({
    page,
  }, testInfo) => {
    await importTone(page)
    await inLibrary(page, `Add ${TONE} to timeline`).click()
    await importClip(page)
    await startWalkthrough(page, 'media-library/removing-a-clip', 'Removing a clip')
    await chooseInLibrary(page, 'Remove')
    const question = page.getByRole('dialog', { name: `Remove ${CLIP}?` })
    const [remove, cancel] = ['Remove', 'Cancel'].map((name) => question.getByRole('button', { name, exact: true }))
    await expectStep(page, 'confirm-remove')
    await expectAllShown(page, [remove, cancel], 'confirm-remove')
    await expectBubbleClear(page, 'confirm-remove')
    await shot(page, testInfo.outputPath('walkthrough-confirm-remove.png'))
    await cancel.click()
    await chooseInLibrary(page, 'Remove')
    await expectStep(page, 'confirm-remove')
    await next(page)
    await expectFinish(page, 'press Remove if you do not need the clip', [remove, cancel])
    await shot(page, testInfo.outputPath('walkthrough-remove-finish.png'))
    await remove.click()
    await expect(library(page).locator('.clip-name')).toHaveText([TONE])
    await expectFinish(page, 'press Remove if you do not need the clip')
  })

  test('Downloading a clip: its ⋯, Download, and the file arrives', async ({ page }) => {
    await importClip(page)
    await startWalkthrough(page, 'media-library/downloading-a-clip', 'Downloading a clip')
    const more = inLibrary(page, `More actions for ${CLIP}`)
    await expectPointsAt(page, 'download-clip', more)
    await more.click()
    const item = page.getByRole('menuitem', { name: 'Download', exact: true })
    await expectPointsAt(page, 'download-clip', item)
    const download = page.waitForEvent('download')
    await item.click()
    expect((await download).suggestedFilename()).toBe(CLIP)
    await expectPointsAt(page, 'download-clip', more)
    await next(page)
    await expectFinish(page, 'as it is in the library')
  })
})
