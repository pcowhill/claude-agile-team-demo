import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectBubbleClear, expectOutlined, expectStep, importClip, startWalkthrough, undo } from './walkthrough'

/**
 * The Timeline List page's walkthroughs (#1307, batch 8). The new shared
 * sequence, **Row ⋯**, runs once from an empty project, with Duplicate, and
 * goes backwards once (Undo). Each walkthrough runs from a set-up project
 * to its last bubble. The list sits behind the Timeline in a new browser,
 * so each run passes its tab's layout step too.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const FIRST = `${CLIP} at position 1`
const SECOND = `${CLIP} at position 2`
const list = (page: Page): Locator => page.getByRole('region', { name: 'Timeline List', exact: true })
const rows = (page: Page): Locator => list(page).locator('.timeline-entry-main')
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

async function addClip(page: Page) {
  await importClip(page)
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
}

/** The layout step in front of the first step in the list: its tab, behind the Timeline. */
async function showList(page: Page) {
  await expectStep(page, 'show-panel:timeline')
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
}

/** The step `id`, its outline on `control`, and the bubble clear of it. */
async function expectPointsAt(page: Page, id: string, control: Locator) {
  await expectStep(page, id)
  await expectOutlined(control, id)
  await expectBubbleClear(page, id)
}

async function expectFinish(page: Page, text: string) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
}

/** `item` chosen in the ⋯ of the row `position`, the bubble pointing at each on the way. */
async function chooseInRow(page: Page, position: string, item: string, steps: { open: string; choose: string }) {
  const trigger = list(page).getByRole('button', { name: `More actions for ${position}`, exact: true })
  await expectPointsAt(page, steps.open, trigger)
  await trigger.click()
  const choice = page.getByRole('menu', { name: `More actions for ${position}` }).getByRole('menuitem', { name: item, exact: true })
  await expectPointsAt(page, steps.choose, choice)
  await choice.click()
}
const ROW_MENU = { open: 'open-row-menu', choose: 'choose-row-item' }

test.use({ storageState: FRESH_PROFILE })

test.describe('timeline list walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Duplicate, from an empty project: a clip, its ⋯, Duplicate; Undo goes back', async ({ page }) => {
    await startWalkthrough(page, 'timeline/duplicate', 'Duplicate')
    await expectStep(page, 'enable-sample-media')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await showList(page)
    await chooseInRow(page, FIRST, 'Duplicate', ROW_MENU)
    await expect(rows(page)).toHaveCount(2)
    await expectFinish(page, 'the copy comes right after')

    await undo(page)
    await expect(rows(page)).toHaveCount(1)
    await expectStep(page, 'open-row-menu')
  })

  test('Selecting an element: a click on the row\'s name', async ({ page }) => {
    await addClip(page)
    await startWalkthrough(page, 'timeline/selecting-an-element', 'Selecting an element')
    await showList(page)
    const name = rows(page).first().locator('.timeline-name')
    await expectPointsAt(page, 'select-row', name)
    await name.click()
    await expect(list(page).locator('.timeline-row-selected')).toHaveCount(1)
    await expectFinish(page, 'the row is outlined')
  })

  test('Rename…: the name\'s field, given up once, then a new name', async ({ page }) => {
    await addClip(page)
    // Renamed in the library alone, the clip on the timeline keeps its name (#1354).
    const library = page.getByRole('region', { name: 'Media library' })
    await library.getByRole('button', { name: `More actions for ${CLIP}`, exact: true }).click()
    await page.getByRole('menuitem', { name: 'Rename…', exact: true }).click()
    await library.getByLabel(`New name for ${CLIP}`, { exact: true }).fill('Interview')
    await page.keyboard.press('Enter')
    await expect(library.locator('.clip-name')).toHaveText('Interview')
    await startWalkthrough(page, 'timeline/rename', 'Rename…')
    await showList(page)
    await chooseInRow(page, FIRST, 'Rename…', ROW_MENU)
    const field = list(page).getByLabel(`New name for ${FIRST}`, { exact: true })
    await expectPointsAt(page, 'type-name', field)
    await field.press('Escape')
    await chooseInRow(page, FIRST, 'Rename…', ROW_MENU)
    await field.fill('Opening')
    await field.press('Enter')
    await expect(rows(page).first().locator('.timeline-name')).toHaveText('Opening')
    await expectFinish(page, 'its new name')
  })

  test('Copy settings and Paste settings: from the first clip to a second', async ({ page }, testInfo) => {
    await addClip(page)
    await startWalkthrough(page, 'timeline/copy-settings-and-paste-settings', 'Copy settings and Paste settings')
    await expectStep(page, 'add-second-clip')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await showList(page)
    const volume = (position: string) => list(page).getByLabel(`Volume of ${position} (0 to 4)`, { exact: true })
    await volume(FIRST).fill('0.5')
    await volume(FIRST).press('Enter')

    await chooseInRow(page, FIRST, 'Copy settings', { open: 'copy-settings', choose: 'copy-settings' })
    await next(page)
    await chooseInRow(page, SECOND, 'Paste settings', { open: 'paste-settings', choose: 'paste-settings' })
    const dialog = page.getByRole('dialog', { name: /^Paste settings onto/ })
    await expectPointsAt(page, 'paste-settings', dialog)
    await page.screenshot({ path: testInfo.outputPath('walkthrough-paste-settings.png') })
    await dialog.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(volume(SECOND)).toHaveValue('0.5')
    await expectStep(page, 'paste-settings')
    await next(page)
    await expectFinish(page, 'the same on both')
  })

  test('Paste settings to all…: copied and pasted from the same row', async ({ page }, testInfo) => {
    await addClip(page)
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await startWalkthrough(page, 'timeline/paste-settings-to-all', 'Paste settings to all…')
    await showList(page)
    await chooseInRow(page, FIRST, 'Copy settings', { open: 'copy-settings', choose: 'copy-settings' })
    await next(page)
    await chooseInRow(page, FIRST, 'Paste settings to all…', { open: 'paste-to-all', choose: 'paste-to-all' })
    const dialog = page.getByRole('dialog', { name: 'Paste settings to all?' })
    await expectPointsAt(page, 'paste-to-all', dialog)

    // On a phone the dialog fills the window, so no side has room, and the
    // bubble goes over it, but off Cancel and Paste. Read as boxes: a bubble
    // that has just moved lets clicks through, which would hide it.
    await page.setViewportSize({ width: 390, height: 700 })
    await expect
      .poll(() =>
        dialog.evaluate((element) => {
          const tip = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
          const inside = tip.left >= 0 && tip.top >= 0 && tip.right <= window.innerWidth && tip.bottom <= window.innerHeight
          const covered = [...element.querySelectorAll('.dialog-actions > button')].filter((button) => {
            const box = button.getBoundingClientRect()
            return tip.left < box.right && box.left < tip.right && tip.top < box.bottom && box.top < tip.bottom
          })
          return { inside, covered: covered.map((button) => button.textContent) }
        }),
      )
      .toEqual({ inside: true, covered: [] })
    await page.screenshot({ path: testInfo.outputPath('walkthrough-paste-to-all-390.png') })
    await page.setViewportSize({ width: 1280, height: 800 })
    await dialog.getByRole('button', { name: 'Paste', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await next(page)
    await expectFinish(page, 'every row you left checked')
  })

  test('Gaps: Add ▾ › Gap, then how long it lasts', async ({ page }) => {
    await addClip(page)
    await startWalkthrough(page, 'timeline/gaps', 'Gaps')
    await showList(page)
    await expectStep(page, 'open-add-menu')
    await list(page).getByRole('button', { name: 'Add', exact: true }).click()
    expect(await expectStep(page, 'choose-add-item')).toContain('Gap')
    await page.getByRole('menu', { name: 'Add menu' }).getByRole('menuitem', { name: 'Gap', exact: true }).click()
    await expect(rows(page)).toHaveCount(2)
    const length = list(page).getByLabel(/^Duration of Gap at position \d+ in seconds$/)
    await expectPointsAt(page, 'gap-length', length)
    await length.fill('1')
    await length.press('Enter')
    await next(page)
    await expectFinish(page, 'black for that long')
  })
})
