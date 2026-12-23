import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectOutlined, expectStep, importClip, setUp, startWalkthrough, undo } from './walkthrough'

/**
 * The text walkthroughs (#1307, batch 3): Text and subtitles › Adding a
 * title or text overlay, The properties, and Fade-in and fade-out, and
 * since batch 7 The default subtitle style. Each
 * runs here from a set-up project to its last bubble. Adding a title also
 * runs from an empty project, which brings a clip onto the sequence first,
 * so the text has a picture to show on (#1364), and goes backwards once
 * (Undo of the overlay). The steps work
 * in the Timeline List, which a new browser stacks behind the Timeline, so
 * each run passes its tab's layout step too.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const ADDING = ['text-and-subtitles/adding-a-title-or-text-overlay', 'Adding a title or text overlay'] as const
const PROPERTIES = ['text-and-subtitles/the-properties', 'The properties'] as const
const FADES = ['text-and-subtitles/fade-in-and-fade-out', 'Fade-in and fade-out'] as const
const POSITION = 'text overlay at position 1'

const list = (page: Page): Locator => page.getByRole('region', { name: 'Timeline List', exact: true })
const textRows = (page: Page): Locator => list(page).getByRole('list', { name: 'Text overlays', exact: true }).locator('> li')
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

/** The layout step in front of the Timeline List's first step: its tab, behind the Timeline. */
async function showList(page: Page) {
  expect(await expectStep(page, 'show-panel:timeline')).toContain('Timeline List')
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
}

/** The Add ▾ sequence: the bubble on Add ▾, then on Text overlay in its menu. */
async function addTextOverlay(page: Page) {
  expect(await expectStep(page, 'open-add-menu')).toContain('Add ▾')
  await expectBubbleClear(page, 'Add ▾')
  await list(page).getByRole('button', { name: 'Add', exact: true }).click()
  expect(await expectStep(page, 'choose-add-item')).toContain('Text overlay')
  await expectBubbleClear(page, 'Text overlay in the menu')
  await page.getByRole('menu', { name: 'Add menu' }).getByRole('menuitem', { name: 'Text overlay' }).click()
  await expect(textRows(page)).toHaveCount(1)
}

/** A step that names several fields: the bubble inside the window, and every one of them showing (#1375). */
async function expectFieldsShown(page: Page, step: string, labels: readonly string[]) {
  await expectBubbleClear(page, step)
  await expectAllShown(
    page,
    labels.map((label) => list(page).getByLabel(label, { exact: true })),
    step,
  )
}

/** A number field in the text row, typed and committed. */
async function type(page: Page, label: string, value: string) {
  const field = list(page).getByLabel(label, { exact: true })
  await field.fill(value)
  await field.press('Enter')
  await expect(field).toHaveValue(value)
}

test.use({ storageState: FRESH_PROFILE })

test.describe('text walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Adding a title, from an empty project: a clip first, then Add ▾ › Text overlay and the words, which show in the Preview; Undo goes back', async ({
    page,
  }, testInfo) => {
    await startWalkthrough(page, ...ADDING)
    // Without a picture the Preview would be empty at the end (#1364).
    await expectStep(page, 'enable-sample-media')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await showList(page)
    await addTextOverlay(page)

    expect(await expectStep(page, 'text-content')).toContain('Content')
    await expectBubbleClear(page, 'the Content field')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-text-content.png') })

    // Backwards: Undo of the overlay brings Add ▾ back.
    await undo(page)
    await expect(textRows(page)).toHaveCount(0)
    await expectStep(page, 'open-add-menu')
    await addTextOverlay(page)

    const content = list(page).getByLabel(`Content of ${POSITION}`, { exact: true })
    await content.fill('Hello there')
    await next(page)
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('Done: your title shows on the picture')
    await expect(content).toHaveValue('Hello there')
    // What the last bubble says is there to see.
    const title = page.getByTestId('preview-text-0')
    await expect(title).toHaveText('Hello there')
    await expect(title).toBeInViewport({ ratio: 1 })
  })

  test('Adding a title, from a set-up project: the clip changes nothing, and a folded Text section is unfolded first', async ({
    page,
  }) => {
    await setUp(page)
    await startWalkthrough(page, ...ADDING)
    await showList(page)
    await addTextOverlay(page)
    await expectStep(page, 'text-content')

    // The Text section folded hides the field: the bubble points at its ▸.
    await list(page).getByRole('button', { name: 'Collapse Text section', exact: true }).click()
    await expect(list(page).getByLabel(`Content of ${POSITION}`, { exact: true })).toHaveCount(0)
    await expectStep(page, 'text-content')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const outline = document.querySelector('[data-testid="walkthrough-highlight"]')!.getBoundingClientRect()
          const expand = document.querySelector('[aria-label="Expand Text section"]')!.getBoundingClientRect()
          return outline.left <= expand.left && outline.right >= expand.right && outline.top <= expand.top && outline.bottom >= expand.bottom
        }),
      )
      .toBe(true)
    await list(page).getByRole('button', { name: 'Expand Text section', exact: true }).click()
    await expectStep(page, 'text-content')
    await expectBubbleClear(page, 'the Content field, unfolded')
    await next(page)
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  })

  test('The properties, from a set-up project: the words, timing, centre, font, size and colour, each with Next', async ({ page }) => {
    await setUp(page)
    await startWalkthrough(page, ...PROPERTIES)
    await showList(page)
    await addTextOverlay(page)

    await expectStep(page, 'text-content')
    await next(page)
    expect(await expectStep(page, 'text-timing')).toContain('Shows at')
    await expectFieldsShown(page, 'text-timing', [`Start time of ${POSITION} in seconds`, `Duration of ${POSITION} in seconds`])
    await type(page, `Start time of ${POSITION} in seconds`, '1')
    await next(page)
    expect(await expectStep(page, 'text-centre')).toContain('centre')
    await expectFieldsShown(page, 'text-centre', [
      `Centre X of ${POSITION} (0 to 1)`,
      `Centre Y of ${POSITION} (0 to 1)`,
      `Adjust the placement of ${POSITION} visually`,
    ])
    await next(page)
    expect(await expectStep(page, 'text-font')).toContain('Font')
    await expectBubbleClear(page, 'the Font menu')
    await list(page).locator(`select[aria-label="Font of ${POSITION}"]`).selectOption({ label: 'Serif' })
    await next(page)
    expect(await expectStep(page, 'text-size')).toContain('Size')
    await expectBubbleClear(page, 'the Size field')
    await next(page)
    expect(await expectStep(page, 'text-colour')).toContain('Bold')
    await expectFieldsShown(page, 'text-colour', [`Color of ${POSITION}`, `Bold ${POSITION}`, `Italic ${POSITION}`])
    await list(page).getByRole('checkbox', { name: `Bold ${POSITION}`, exact: true }).check()
    await next(page)

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('every property of a text overlay')
  })

  test('Fade-in and fade-out, from a set-up project: Entrance and its time, then Exit and its own, each with Next', async ({ page }) => {
    await setUp(page)
    await startWalkthrough(page, ...FADES)
    await showList(page)
    await addTextOverlay(page)

    expect(await expectStep(page, 'text-fade-in')).toContain('Fade in')
    await expectBubbleClear(page, 'Fade in')
    await type(page, `Fade-in of ${POSITION} in seconds`, '0.5')
    await next(page)
    expect(await expectStep(page, 'text-fade-out')).toContain('Exit')
    await expectBubbleClear(page, 'Exit')
    await type(page, `Fade-out of ${POSITION} in seconds`, '0.5')
    await next(page)

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('Done: the text arrives and leaves')
  })

  test('The default subtitle style, from a set-up project: a text overlay, Subtitle style open, its fields', async ({ page }, testInfo) => {
    await setUp(page)
    await startWalkthrough(page, 'text-and-subtitles/the-default-subtitle-style', 'The default subtitle style')
    await showList(page)
    await addTextOverlay(page)

    expect(await expectStep(page, 'open-subtitle-style')).toContain('Subtitle style')
    const disclosure = list(page).getByRole('button', { name: 'Subtitle style', exact: true })
    await expectOutlined(disclosure, 'Subtitle style')
    await expectBubbleClear(page, 'Subtitle style')
    await disclosure.click()
    await expectStep(page, 'subtitle-style')
    // Every field is inside the outline, so the bubble keeps off them all.
    for (const field of ['Default subtitle font', 'Default subtitle bold', 'Default subtitle centre Y (0 to 1)'])
      await expectOutlined(list(page).getByLabel(field, { exact: true }), field)
    await expectBubbleClear(page, 'the subtitle style')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-subtitle-style.png') })
    await list(page).getByLabel('Default subtitle bold', { exact: true }).check()
    await next(page)
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('takes this style')
    // Folding it away afterwards undoes nothing.
    await disclosure.click()
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false')
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  })
})
