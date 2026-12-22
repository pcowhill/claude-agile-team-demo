import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { chooseClipAction, clipMenu, openClipMenu } from './clipMenu'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectOutlined, expectStep, importClip, inspector, POSITION, setUp, startWalkthrough, timeline, undo } from './walkthrough'

/**
 * The Editing video page's walkthroughs on a clip's **Picture ▸** (#1307,
 * batch 10), each from a set-up project to its last bubble. Colour runs from
 * an empty project, for the new **Picture ▸** sequence, and goes backwards
 * once: the group closed again. Then the page's four on an overlay (batch
 * 11): Shape mask runs from an empty project, for the new **Overlay**
 * sequence, and goes backwards once, by Undo of the overlay.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const field = (page: Page, label: string): Locator => inspector(page).getByLabel(label, { exact: true })
const inspectorGroup = (page: Page, name: string): Locator =>
  inspector(page).getByRole('group', { name, exact: true }).locator('> .timeline-picture-summary > .timeline-disclosure')
const pictureToggle = (page: Page): Locator => inspectorGroup(page, 'Picture')

/** The step `id`, its outline on `control`, and the bubble clear of it. */
async function expectPointsAt(page: Page, id: string, control: Locator) {
  await expectStep(page, id)
  await expectOutlined(control, id)
  await expectBubbleClear(page, id)
}

const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

/** The settings step `id`, all of the fields it names showing (#1375), the first given `value`, then **Next**. */
async function settle(page: Page, id: string, labels: string | [string, ...string[]], value: string) {
  const controls = [labels].flat().map((label) => field(page, label))
  const control = controls[0]
  await expectPointsAt(page, id, control)
  await expectAllShown(page, controls, id)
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

/** What Crop's one step names: the four edges and the button that opens the editor on them. */
const CROP: [string, ...string[]] = [
  `Crop left of ${POSITION} (percent)`,
  `Crop right of ${POSITION} (percent)`,
  `Crop top of ${POSITION} (percent)`,
  `Crop bottom of ${POSITION} (percent)`,
  `Adjust the crop of ${POSITION} visually`,
]

/** The overlay every walkthrough here ends on, by its accessible name. */
const OVERLAY = `overlay ${CLIP} at position 1`
const overlayBlock = (page: Page): Locator => timeline(page).locator('.tt-block-video-overlay')

test.describe('overlay walkthroughs (#1307, batch 11)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  /** A clip on the timeline, selected, and an overlay of it; then the walkthrough, whose first step selects the overlay. */
  async function startOnOverlay(page: Page, anchor: string, heading: string, group: Locator) {
    await setUp(page)
    await chooseClipAction(page, CLIP, 'Add as overlay')
    await startWalkthrough(page, `editing-video/${anchor}`, heading)
    await expectPointsAt(page, 'select-overlay', overlayBlock(page))
    await overlayBlock(page).dblclick()
    if ((await group.getAttribute('aria-expanded')) === 'false') {
      await expectPointsAt(page, 'picture-group', group)
      await group.click()
    }
  }

  test('Shape mask, from an empty project: a clip, its ⋯ › Add as overlay, the overlay selected, its shape; Undo goes back', async ({
    page,
  }, testInfo) => {
    await startWalkthrough(page, 'editing-video/shape-mask', 'Shape mask')
    await expectStep(page, 'enable-sample-media')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    const more = page.getByRole('button', { name: `More actions for ${CLIP}`, exact: true })
    await expectPointsAt(page, 'open-library-menu', more)
    await openClipMenu(page, CLIP)
    const item = clipMenu(page, CLIP).getByRole('menuitem', { name: 'Add as overlay', exact: true })
    await expectPointsAt(page, 'add-as-overlay', item)
    await page.screenshot({ path: testInfo.outputPath('walkthrough-add-as-overlay.png') })
    await item.click()
    await expectPointsAt(page, 'select-overlay', overlayBlock(page))
    await undo(page)
    await expectStep(page, 'open-library-menu')
    await chooseClipAction(page, CLIP, 'Add as overlay')
    await expectStep(page, 'select-overlay')
    await overlayBlock(page).dblclick()
    await expectPointsAt(page, 'picture-group', pictureToggle(page))
    await pictureToggle(page).click()
    const shape = field(page, `Shape mask of ${OVERLAY}`)
    await expectPointsAt(page, 'choose-shape', shape)
    await shape.selectOption({ label: 'Ellipse' })
    await expectFinish(page, 'cut to that shape')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-shape-mask.png') })
  })

  test('Overlay border: a thickness, then its colour', async ({ page }, testInfo) => {
    await startOnOverlay(page, 'overlay-border', 'Overlay border', pictureToggle(page))
    const thickness = field(page, `Border thickness of ${OVERLAY} in pixels`)
    await expectPointsAt(page, 'border-thickness', thickness)
    await thickness.fill('8')
    await thickness.press('Enter')
    const colour = field(page, `Border colour of ${OVERLAY}`)
    await expectPointsAt(page, 'border-colour', colour)
    await colour.fill('#ff0000')
    await next(page)
    await expectFinish(page, 'has its border')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-overlay-border.png') })
  })

  test('Overlay shadow: Shadow ticked, then its opacity, blur and offset', async ({ page }, testInfo) => {
    await startOnOverlay(page, 'overlay-shadow', 'Overlay shadow', pictureToggle(page))
    const shadow = field(page, `Shadow of ${OVERLAY}`)
    await expectPointsAt(page, 'add-shadow', shadow)
    await shadow.check()
    await settle(page, 'shadow-opacity', [`Shadow opacity of ${OVERLAY} in percent`, `Shadow colour of ${OVERLAY}`], '80')
    await settle(page, 'shadow-blur', `Shadow blur of ${OVERLAY} in pixels`, '4')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-overlay-shadow.png') })
    await settle(page, 'shadow-offset', [`Shadow x offset of ${OVERLAY} in pixels`, `Shadow y offset of ${OVERLAY} in pixels`], '10')
    await expectFinish(page, 'casts its shadow')
  })

  test('Overlay move: + Effect ▾ › Move, then when and where', async ({ page }, testInfo) => {
    await startOnOverlay(page, 'overlay-move', 'Overlay move', inspectorGroup(page, 'Effects'))
    await expectPointsAt(page, 'open-effect-menu', field(page, `+ Effect on ${OVERLAY}`))
    await field(page, `+ Effect on ${OVERLAY}`).click()
    const move = page.getByRole('menu', { name: `+ Effect on ${OVERLAY}`, exact: true }).getByRole('menuitem', { name: 'Move', exact: true })
    await expectPointsAt(page, 'choose-effect', move)
    await move.click()
    await settle(page, 'move-time', [`Move 1 start of ${OVERLAY} in seconds`, `Move 1 glide of ${OVERLAY} in seconds`], '1')
    await settle(page, 'move-place', [
      `Move 1 left edge of ${OVERLAY} (percent of frame width)`,
      `Move 1 top edge of ${OVERLAY} (percent of frame height)`,
      `Move 1 width of ${OVERLAY} (percent of frame width)`,
      `Move 1 height of ${OVERLAY} (percent of frame height)`,
    ], '0')
    await expectFinish(page, 'glides to the place you set')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-overlay-move.png') })
  })
})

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
    await settle(page, 'colour-dials', [`Brightness of ${POSITION} (percent)`, `Contrast of ${POSITION} (percent)`, `Saturation of ${POSITION} (percent)`], '120')
    await settle(page, 'colour-look', `Look of ${POSITION}`, 'Sepia')
    await expectFinish(page, 'in its new colours')
  })

  test('Orientation: Rotate, still pointed at once it has turned the clip, then the flips', async ({ page }) => {
    await start(page, 'orientation', 'Orientation')
    await expectPointsAt(page, 'rotate', inspector(page).getByRole('button', { name: /^Rotate / }))
    await inspector(page).getByRole('button', { name: /^Rotate / }).click()
    await expectPointsAt(page, 'rotate', inspector(page).getByRole('button', { name: `Rotate ${POSITION} 90 degrees clockwise (currently 90 degrees)`, exact: true }))
    await next(page)
    const flips = [field(page, `Flip ${POSITION} horizontally`), field(page, `Flip ${POSITION} vertically`)]
    await expectPointsAt(page, 'flip', flips[0])
    await expectAllShown(page, flips, 'flip')
    await flips[0].check()
    await next(page)
    await expectFinish(page, 'the way you turned it')
  })

  test('Crop: its edges', async ({ page }) => {
    await start(page, 'crop', 'Crop')
    await settle(page, 'crop-edges', CROP, '10')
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
    await settle(page, 'redaction-area', [`Redaction region 1 left of ${POSITION} (percent)`, `Redaction region 1 top of ${POSITION} (percent)`, `Redaction region 1 width of ${POSITION} (percent)`, `Redaction region 1 height of ${POSITION} (percent)`], '10')
    await settle(page, 'redaction-window', [`Redaction region 1 start of ${POSITION} in seconds`, `Redaction region 1 end of ${POSITION} in seconds`], '0.5')
    await settle(page, 'redaction-style', `Redaction region 1 style of ${POSITION}`, 'Solid')
    await expectFinish(page, 'is hidden')
  })

  test('Spotlight a region: + Add region, then its area, window, shape and dim', async ({ page }, testInfo) => {
    await start(page, 'spotlight-a-region', 'Spotlight a region')
    const add = field(page, `Add a spotlight region on ${POSITION}`)
    await expectPointsAt(page, 'add-spotlight', add)
    await add.click()
    await settle(page, 'spotlight-area', [`Spotlight region 1 left of ${POSITION} (percent)`, `Spotlight region 1 top of ${POSITION} (percent)`, `Spotlight region 1 width of ${POSITION} (percent)`, `Spotlight region 1 height of ${POSITION} (percent)`], '10')
    await settle(page, 'spotlight-window', [`Spotlight region 1 start of ${POSITION} in seconds`, `Spotlight region 1 end of ${POSITION} in seconds`], '0')
    await settle(page, 'spotlight-shape', `Spotlight region 1 shape of ${POSITION}`, 'Oval')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-spotlight.png') })
    await settle(page, 'spotlight-dim', [`Spotlight region 1 dim of ${POSITION} (percent)`, `Spotlight region 1 soften of ${POSITION} (percent)`], '70')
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
