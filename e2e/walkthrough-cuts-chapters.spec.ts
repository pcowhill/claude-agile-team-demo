import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, expectAllShown, expectBubbleClear, expectStep, inspector, POSITION, setUp, startWalkthrough, timeline, undo } from './walkthrough'

/**
 * What was left of the Editing video and Export pages (#1307, batch 18):
 * Cut…, Split…, Cut out marked range and Freeze frame, then Exporting each
 * chapter and Copying a chapter list. Each runs from a set-up project to
 * its last bubble. Marks and Chapter marker, now shared sequences, are
 * tested with the Preview page's walkthroughs; Playhead and **Frame ▾** with
 * Split at playhead.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const preview = (page: Page): Locator => page.getByRole('region', { name: 'Preview', exact: true })
const inPreview = (page: Page, name: string): Locator => preview(page).getByRole('button', { name, exact: true })
const seekBar = (page: Page): Locator => page.getByRole('slider', { name: 'Seek within sequence' })
const frame = (page: Page): Locator => page.getByTestId('preview-frame-menu')
const frameItem = (page: Page, name: string): Locator =>
  page.getByRole('menu', { name: 'Frame menu' }).getByRole('menuitem', { name, exact: true })
const blocks = (page: Page): Locator => timeline(page).locator('.tt-block')
const cutQuestion = (page: Page, name: string): Locator => page.getByRole('dialog', { name, exact: true })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

/** Clicks the seek bar `share` of the way along, with the real pointer. */
async function seekTo(page: Page, share: number) {
  const box = (await seekBar(page).boundingBox())!
  await page.mouse.click(box.x + box.width * share, box.y + box.height / 2)
}

/** A chapter marker near the clip's end, which a cut before it moves: the cut then asks first. */
async function addLateMarker(page: Page) {
  await seekTo(page, 0.9)
  await frame(page).click()
  await page.getByRole('menuitem', { name: /^Add chapter marker at playhead/ }).click()
  await page.getByRole('textbox', { name: /^Name of chapter marker at/ }).press('Escape')
}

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

test.describe('cut, freeze and chapter walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await setUp(page)
  })

  for (const { name, heading, open, fields, done } of [
    {
      name: 'cut',
      heading: 'Cut…',
      open: `Cut a part out of ${POSITION} in the Cut window`,
      fields: ['Cut from in seconds', 'Cut to in seconds'],
      done: 'plays back to back',
    },
    {
      name: 'split',
      heading: 'Split…',
      open: `Split ${POSITION} in the Split window`,
      fields: ['Split point in seconds'],
      done: 'two entries that meet at that point',
    },
  ]) {
    test(`${heading}: its window, the strip and Apply; Cancel, or Undo, goes back`, async ({ page }, testInfo) => {
      await startWalkthrough(page, `editing-video/${name}`, heading)
      const button = inspector(page).getByRole('button', { name: open, exact: true })
      const dialog = page.getByTestId(`${name}-dialog`)
      const apply = dialog.getByRole('button', { name: 'Apply', exact: true })
      await expectPointsAt(page, `open-${name}-window`, [button])
      await button.click()
      await expectPointsAt(page, `apply-${name}`, [
        dialog.getByTestId(`${name}-strip`),
        dialog.getByRole('group', { name: / playback$/ }),
        ...fields.map((field) => dialog.getByLabel(field, { exact: true })),
        apply,
      ])
      await page.screenshot({ path: testInfo.outputPath(`walkthrough-${name}-window.png`) })
      await expect(bubble(page)).toContainText('Step 2 of 2')
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      await expectStep(page, `open-${name}-window`)
      await button.click()
      await apply.click()
      await expectFinish(page, done)
      await expect(blocks(page)).toHaveCount(2)
      await undo(page)
      await expectStep(page, `open-${name}-window`)
    })
  }

  test('Cut… on a clip with a chapter after the part: the question is a step, and Cancel goes back', async ({ page }) => {
    await addLateMarker(page)
    await startWalkthrough(page, 'editing-video/cut', 'Cut…')
    const button = inspector(page).getByRole('button', { name: `Cut a part out of ${POSITION} in the Cut window`, exact: true })
    const question = cutQuestion(page, 'Cut out this part?')
    const cutOut = question.getByRole('button', { name: 'Cut out', exact: true })
    const cut = async () => {
      await button.click()
      await page.getByTestId('cut-dialog').getByRole('button', { name: 'Apply', exact: true }).click()
      await expectPointsAt(page, 'confirm-cut', [cutOut])
    }
    await cut()
    await question.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expectStep(page, 'open-cut-window')
    await cut()
    await cutOut.click()
    await expectFinish(page, 'plays back to back')
  })

  test('Cut out marked range: the marks, Frame ▾, its item, the question when a chapter would move; Undo goes back', async ({
    page,
  }, testInfo) => {
    await addLateMarker(page)
    await startWalkthrough(page, 'editing-video/cut-out-marked-range', 'Cut out marked range')
    const cutOut = cutQuestion(page, 'Cut out marked range?').getByRole('button', { name: 'Cut out', exact: true })
    await expectPointsAt(page, 'mark-in', [inPreview(page, 'Mark in'), seekBar(page)])
    await seekTo(page, 0.3)
    await inPreview(page, 'Mark in').click()
    await expectPointsAt(page, 'mark-out', [inPreview(page, 'Mark out'), seekBar(page)])
    await seekTo(page, 0.6)
    await inPreview(page, 'Mark out').click()
    await expectPointsAt(page, 'open-frame-menu', [frame(page)])
    await frame(page).click()
    const item = frameItem(page, 'Cut out marked range')
    await expectPointsAt(page, 'choose-cut-range', [item])
    await item.click()
    await expectPointsAt(page, 'confirm-cut', [cutOut])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-confirm-cut.png') })
    await cutOut.click()
    await expectFinish(page, 'where the two sides now meet')
    await expect(blocks(page)).toHaveCount(2)
    // The marks went with the cut, so after Undo they are set afresh.
    await undo(page)
    await expectStep(page, 'mark-in')
  })

  test('Cut out marked range on clips alone: no question to answer', async ({ page }) => {
    await startWalkthrough(page, 'editing-video/cut-out-marked-range', 'Cut out marked range')
    await seekTo(page, 0.3)
    await inPreview(page, 'Mark in').click()
    await seekTo(page, 0.6)
    await inPreview(page, 'Mark out').click()
    await frame(page).click()
    await frameItem(page, 'Cut out marked range').click()
    await expectFinish(page, 'where the two sides now meet')
  })

  test('Freeze frame: the playhead, Frame ▾, split & hold; Undo goes back', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'editing-video/freeze-frame', 'Freeze frame')
    await expectStep(page, 'move-playhead')
    await seekTo(page, 0.5)
    await expectStep(page, 'open-frame-menu')
    await frame(page).click()
    const item = frameItem(page, 'Freeze frame — split & hold')
    await expectPointsAt(page, 'choose-freeze', [item])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-choose-freeze.png') })
    await item.click()
    await expectFinish(page, 'holds still there for 2 seconds')
    await expect(blocks(page)).toHaveCount(3)
    await undo(page)
    await expectStep(page, 'open-frame-menu')
  })

  test('Exporting each chapter: a chapter first, the dialog, Each chapter, its file names', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'export/exporting-each-chapter-as-its-own-file', 'Exporting each chapter as its own file')
    await expectPointsAt(page, 'open-frame-menu', [frame(page), seekBar(page)])
    await seekTo(page, 0.5)
    await frame(page).click()
    await expectStep(page, 'choose-frame-item')
    await page.getByRole('menuitem', { name: /^Add chapter marker at playhead/ }).click()
    await expectStep(page, 'name-chapter')
    await page.getByRole('textbox', { name: /^Name of chapter marker at/ }).fill('Interview')
    await page.keyboard.press('Enter')
    await expectStep(page, 'open-export')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Export project' })
    const chapters = dialog.getByRole('radio', { name: 'Each chapter (2 files)', exact: true })
    await expectPointsAt(page, 'choose-each-chapter', [chapters])
    await chapters.check()
    await expectPointsAt(page, 'chapter-files', [dialog.getByTestId('export-chapter-naming')])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-chapter-files.png') })
    // Another range before Next goes back.
    await dialog.getByRole('radio', { name: 'Whole project', exact: true }).check()
    await expectStep(page, 'choose-each-chapter')
    await chapters.check()
    await expectStep(page, 'chapter-files')
    await next(page)
    await expectFinish(page, 'a file of its own')
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expectFinish(page, 'a file of its own')
  })

  test('Copying a chapter list, with a chapter already there: the dialog, then Copy chapter list', async ({ page }, testInfo) => {
    await addLateMarker(page)
    await startWalkthrough(page, 'export/copying-a-chapter-list', 'Copying a chapter list')
    await expectStep(page, 'open-export')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    const copy = page.getByRole('button', { name: 'Copy chapter list', exact: true })
    await expectPointsAt(page, 'copy-chapter-list', [copy])
    await copy.click()
    await page.screenshot({ path: testInfo.outputPath('walkthrough-copy-chapters.png') })
    await next(page)
    await expectFinish(page, 'your video\'s description')
  })
})
