import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectBubbleClear, expectOutlined, expectStep, importClip, setUp, startWalkthrough } from './walkthrough'

/**
 * The export walkthroughs (#1307, batch 5): the Export page's sections on
 * the dialog's own controls. The new shared sequence, **Export dialog**,
 * runs once from an empty project, and goes backwards once (Cancel). Each
 * walkthrough runs from a set-up project to its last bubble. None presses
 * **Export**: that is the browser's Save window, or a download.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const dialog = (page: Page): Locator => page.getByRole('dialog', { name: 'Export project' })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
const format = (page: Page, name: string): Locator => dialog(page).getByRole('radio', { name, exact: true })

/** The Export dialog sequence's own step: the bubble on Export Project…, then the dialog. */
async function openDialog(page: Page) {
  expect(await expectStep(page, 'open-export')).toContain('Export Project…')
  await page.getByRole('button', { name: 'Export Project…', exact: true }).click()
  await expect(dialog(page)).toBeVisible()
}

/** The bubble on `control` in the open dialog, clear of it, for the step `id`. */
async function expectPointsAt(page: Page, id: string, control: Locator) {
  await expectStep(page, id)
  await expectOutlined(control, id)
  await expectBubbleClear(page, id)
}

/**
 * The last bubble, off the open dialog's **Cancel** and **Export**: it says
 * to press **Export**, and has no control of its own to sit beside. Read as
 * boxes, since a bubble that has just moved lets clicks through for a
 * moment, which would hide that it covers them.
 */
async function expectFinish(page: Page, text: string) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const box = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
          const inside = box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight
          const covered = [...document.querySelectorAll('.export-dialog-actions > button')].filter((button) => {
            const under = button.getBoundingClientRect()
            return box.left < under.right && under.left < box.right && box.top < under.bottom && under.top < box.bottom
          })
          return { inside, covered: covered.map((button) => button.textContent) }
        }),
      { message: "the last bubble inside the window and off the dialog's buttons" },
    )
    .toEqual({ inside: true, covered: [] })
}

test.use({ storageState: FRESH_PROFILE })

test.describe('export walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Opening the export dialog, from an empty project: a clip, Export Project…, Export; Cancel goes back', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'export/opening-the-export-dialog', 'Opening the export dialog')
    await expectStep(page, 'enable-sample-media')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()

    await expectPointsAt(page, 'open-export', page.getByRole('button', { name: 'Export Project…', exact: true }))
    await openDialog(page)
    const exportButton = dialog(page).getByRole('button', { name: 'Export', exact: true })
    await expectPointsAt(page, 'export-start', exportButton)
    await page.screenshot({ path: testInfo.outputPath('walkthrough-export-start.png') })

    // Backwards: the dialog closed brings Export Project… back.
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await openDialog(page)
    await expectStep(page, 'export-start')
    await next(page)
    await expectFinish(page, 'every export starts from this dialog')
    // Next was pressed over the open dialog, and left it open.
    await expect(dialog(page)).toBeVisible()
    // Closing it now, as an export does, undoes nothing.
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(dialog(page)).toHaveCount(0)
    await expectFinish(page, 'every export starts from this dialog')
  })

  test('The File name, from a set-up project; Escape in the bubble ends the walkthrough and leaves the dialog', async ({ page }) => {
    await setUp(page)
    await startWalkthrough(page, 'export/the-file-name', 'The File name')
    await openDialog(page)
    const name = dialog(page).getByTestId('export-file-name')
    await expectPointsAt(page, 'export-file-name', name)
    await name.fill('Trip')
    await next(page)
    await expectFinish(page, 'under that name')
    await expect(name).toHaveValue('Trip')

    await bubble(page).getByRole('button', { name: 'Close', exact: true }).focus()
    await page.keyboard.press('Escape')
    await expect(bubble(page)).toHaveCount(0)
    await expect(dialog(page)).toBeVisible()
  })

  test('Formats, from a set-up project', async ({ page }) => {
    await setUp(page)
    await startWalkthrough(page, 'export/formats-and-what-decides-them', 'Formats and what decides them')
    await openDialog(page)
    await expectPointsAt(page, 'export-format', dialog(page).getByRole('group', { name: 'Format' }))
    await format(page, 'Audio only (WebM/Opus)').check()
    await expectStep(page, 'export-format')
    await next(page)
    await expectFinish(page, 'in that format')
  })

  test('Output settings, from a set-up project: an audio-only format is changed first', async ({ page }) => {
    await setUp(page)
    await startWalkthrough(page, 'export/output-settings', 'Output settings')
    await openDialog(page)
    const size = dialog(page).getByRole('combobox', { name: 'Export size preset' })
    await expectPointsAt(page, 'export-size', size)

    await format(page, 'Audio only (WebM/Opus)').check()
    await expect(size).toHaveCount(0)
    expect(await expectStep(page, 'choose-format')).toContain('no picture to size')
    await expectPointsAt(page, 'choose-format', dialog(page).getByRole('group', { name: 'Format' }))
    await format(page, 'WebM').check()

    await expectStep(page, 'export-size')
    await size.selectOption({ index: 1 })
    await next(page)
    await expectPointsAt(page, 'export-frame', dialog(page).getByLabel('Export height in pixels'))
    await next(page)
    await expectFinish(page, 'at that size and frame rate')
  })

  test('The Size limit, from a set-up project: a format without one is changed first', async ({ page }) => {
    await setUp(page)
    await startWalkthrough(page, 'export/the-size-limit', 'The Size limit')
    await openDialog(page)
    const limit = dialog(page).getByRole('combobox', { name: 'Export size limit' })
    await expectPointsAt(page, 'export-limit', limit)

    await format(page, 'Audio only (MP3)').check()
    expect(await expectStep(page, 'choose-format')).toContain('no size limit')
    await format(page, 'WebM').check()

    await expectStep(page, 'export-limit')
    await limit.selectOption('25')
    // The estimate the step speaks of is inside the outline, so the bubble keeps off it.
    await expectOutlined(dialog(page).getByTestId('export-limit-estimate'), "the limit's estimate")
    await expectBubbleClear(page, 'the Size limit, with its estimate')
    await next(page)
    await expectFinish(page, 'aims under that size')
  })

  test('The Range line, from a set-up project', async ({ page }) => {
    await setUp(page)
    await startWalkthrough(page, 'export/the-range-line', 'The Range line')
    await openDialog(page)
    await expectPointsAt(page, 'export-range', dialog(page).getByRole('group', { name: 'Range' }))
    await dialog(page).getByTestId('export-range-end').fill('0:01')
    await next(page)
    await expectFinish(page, 'of that range')
  })

  test('Audio only, from a set-up project: the format picked does the step, and a video format goes back', async ({ page }) => {
    await setUp(page)
    await startWalkthrough(page, 'export/audio-only-webm-opus-and-mp3', 'Audio only: WebM/Opus and MP3')
    await openDialog(page)
    await expectPointsAt(page, 'choose-audio-format', dialog(page).getByRole('group', { name: 'Format' }))
    await format(page, 'Audio only (MP3)').check()
    await expectPointsAt(page, 'export-sound', dialog(page).getByRole('button', { name: 'Export', exact: true }))
    await format(page, 'WebM').check()
    await expectStep(page, 'choose-audio-format')
    await format(page, 'Audio only (MP3)').check()
    await expectStep(page, 'export-sound')
    await next(page)
    await expectFinish(page, 'the sound on its own')
  })
})
