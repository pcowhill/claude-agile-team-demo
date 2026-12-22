import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectBubbleClear, expectOutlined, expectStep, importClip, inspector, POSITION, setUp, startWalkthrough, timeline, undo } from './walkthrough'

/**
 * The Editing video page's walkthroughs on a clip's **Picture ▸** (#1307,
 * batch 10), each from a set-up project to its last bubble. Colour runs from
 * an empty project, for the new **Picture ▸** sequence, and goes backwards
 * once: the group closed again.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const field = (page: Page, label: string): Locator => inspector(page).getByLabel(label, { exact: true })
const pictureToggle = (page: Page): Locator =>
  inspector(page).getByRole('group', { name: 'Picture', exact: true }).locator('> .timeline-picture-summary > .timeline-disclosure')

/** The step `id`, its outline on `control`, and the bubble clear of it. */
async function expectPointsAt(page: Page, id: string, control: Locator) {
  await expectStep(page, id)
  await expectOutlined(control, id)
  await expectBubbleClear(page, id)
}

const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

/** The settings step `id` on the field `label`, given `value`, then **Next**. */
async function settle(page: Page, id: string, label: string, value: string) {
  const control = field(page, label)
  await expectPointsAt(page, id, control)
  if ((await control.evaluate((element) => element.tagName)) === 'SELECT') await control.selectOption({ label: value })
  else {
    await control.fill(value)
    await control.press('Enter')
    await expect(control).toHaveValue(value)
  }
  await next(page)
}

async function expectFinish(page: Page, text: string) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
}

/** `setUp`, then the walkthrough of the section `anchor`, headed `heading`, and its first step: the Picture group. */
async function start(page: Page, anchor: string, heading: string) {
  await setUp(page)
  await startWalkthrough(page, `editing-video/${anchor}`, heading)
  await expectPointsAt(page, 'picture-group', pictureToggle(page))
  await pictureToggle(page).click()
}

test.use({ storageState: FRESH_PROFILE })

test.describe('picture walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Colour adjustments, from an empty project; the Picture group closed goes back', async ({ page }) => {
    await startWalkthrough(page, 'editing-video/colour-adjustments', 'Colour adjustments')
    await expectStep(page, 'enable-sample-media')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await expectStep(page, 'select-clip')
    await timeline(page).locator('.tt-block').first().dblclick()
    await expectPointsAt(page, 'picture-group', pictureToggle(page))
    await pictureToggle(page).click()
    await expectStep(page, 'colour-dials')
    await pictureToggle(page).click()
    await expectStep(page, 'picture-group')
    await pictureToggle(page).click()
    await settle(page, 'colour-dials', `Brightness of ${POSITION} (percent)`, '120')
    await settle(page, 'colour-look', `Look of ${POSITION}`, 'Sepia')
    await expectFinish(page, 'in its new colours')
  })

  test('Orientation: Rotate, still pointed at once it has turned the clip, then the flips', async ({ page }) => {
    await start(page, 'orientation', 'Orientation')
    await expectPointsAt(page, 'rotate', inspector(page).getByRole('button', { name: /^Rotate / }))
    await inspector(page).getByRole('button', { name: /^Rotate / }).click()
    await expectPointsAt(page, 'rotate', inspector(page).getByRole('button', { name: `Rotate ${POSITION} 90 degrees clockwise (currently 90 degrees)`, exact: true }))
    await next(page)
    await expectPointsAt(page, 'flip', field(page, `Flip ${POSITION} horizontally`))
    await field(page, `Flip ${POSITION} horizontally`).check()
    await next(page)
    await expectFinish(page, 'the way you turned it')
  })

  test('Crop: its edges', async ({ page }) => {
    await start(page, 'crop', 'Crop')
    await settle(page, 'crop-edges', `Crop left of ${POSITION} (percent)`, '10')
    await expectFinish(page, 'only the part you kept')
  })

  test('Redact a region: + Add region, then its area, window and style; Undo goes back', async ({ page }, testInfo) => {
    await start(page, 'redact-a-region', 'Redact a region')
    const add = field(page, `Add a redaction region on ${POSITION}`)
    await expectPointsAt(page, 'add-redaction', add)
    await add.click()
    await expectStep(page, 'redaction-area')
    await undo(page)
    await expectStep(page, 'add-redaction')
    await add.click()
    await expectStep(page, 'redaction-area')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-redact.png') })
    await settle(page, 'redaction-area', `Redaction region 1 left of ${POSITION} (percent)`, '10')
    await settle(page, 'redaction-window', `Redaction region 1 start of ${POSITION} in seconds`, '0.5')
    await settle(page, 'redaction-style', `Redaction region 1 style of ${POSITION}`, 'Solid')
    await expectFinish(page, 'is hidden')
  })

  test('Spotlight a region: + Add region, then its area, window, shape and dim', async ({ page }, testInfo) => {
    await start(page, 'spotlight-a-region', 'Spotlight a region')
    const add = field(page, `Add a spotlight region on ${POSITION}`)
    await expectPointsAt(page, 'add-spotlight', add)
    await add.click()
    await settle(page, 'spotlight-area', `Spotlight region 1 left of ${POSITION} (percent)`, '10')
    await settle(page, 'spotlight-window', `Spotlight region 1 start of ${POSITION} in seconds`, '0')
    await settle(page, 'spotlight-shape', `Spotlight region 1 shape of ${POSITION}`, 'Oval')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-spotlight.png') })
    await settle(page, 'spotlight-dim', `Spotlight region 1 dim of ${POSITION} (percent)`, '70')
    await expectFinish(page, 'is dimmed')
  })

  test('Background fill: a fill chosen; Undo goes back', async ({ page }, testInfo) => {
    await start(page, 'background-fill', 'Background fill')
    const fill = field(page, `Background fill of ${POSITION}`)
    await expectPointsAt(page, 'choose-background', fill)
    await fill.selectOption({ label: 'Blur' })
    await expectFinish(page, 'part of the frame empty')
    await undo(page)
    await expectStep(page, 'choose-background')
    await fill.selectOption({ label: 'Color' })
    await expectFinish(page, 'choose another shape in Canvas')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-background.png') })
  })
})
