import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectOutlined, expectStep, importClip, startWalkthrough, undo } from './walkthrough'

/**
 * The Shapes and annotations page's walkthroughs (#1307, batch 9), each
 * from a clip on the timeline to its last bubble, with one step backwards
 * (Undo of a shape). They use the Clip and Add ▾ sequences, tested with
 * the walkthroughs that brought them.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const GROUP = 'shape group at position 1'
const list = (page: Page): Locator => page.getByRole('region', { name: 'Timeline List', exact: true })
const shapes = (page: Page): Locator => list(page).getByRole('list', { name: `Shapes in ${GROUP}`, exact: true }).locator('> li')

/** The step `id`, its outline on `control`, and the bubble clear of it. */
async function expectPointsAt(page: Page, id: string, control: Locator) {
  await expectStep(page, id)
  await expectOutlined(control, id)
  await expectBubbleClear(page, id)
}

/** The settings step `id`, all of the fields it names showing (#1375), the first given `value` when there is one, then **Next**. */
async function settle(page: Page, id: string, labels: string | [string, ...string[]], value?: string) {
  const fields = [labels].flat().map((label) => list(page).getByLabel(label, { exact: true }))
  const field = fields[0]
  await expectPointsAt(page, id, field)
  await expectAllShown(page, fields, id)
  if (value !== undefined) {
    if ((await field.evaluate((element) => element.tagName)) === 'SELECT') await field.selectOption({ label: value })
    else {
      await field.fill(value)
      await field.press('Enter')
      await expect(field).toHaveValue(value)
    }
  }
  await bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
}

async function expectFinish(page: Page, text: string) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
}

/** Add ▾, then `item` in it, the bubble pointing at each. */
async function addFromMenu(page: Page, item: string) {
  const trigger = list(page).getByRole('button', { name: 'Add', exact: true })
  await expectPointsAt(page, 'open-add-menu', trigger)
  await trigger.click()
  const choice = page.getByRole('menu', { name: 'Add menu' }).getByRole('menuitem', { name: item, exact: true })
  await expectPointsAt(page, 'choose-add-item', choice)
  await choice.click()
}

/** Starts the walkthrough of the section `anchor`, headed `heading`, and brings the list it works in to the front. */
async function start(page: Page, anchor: string, heading: string) {
  await startWalkthrough(page, `shapes-and-annotations/${anchor}`, heading)
  await expectStep(page, 'show-panel:timeline')
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
}

/** `start`, then a shape group on the timeline. */
async function startWithGroup(page: Page, anchor: string, heading: string) {
  await start(page, anchor, heading)
  await addFromMenu(page, 'Shape group')
  await expect(shapes(page)).toHaveCount(1)
}

/** + Add shape ▾, then `kind` in it. `pointsAt` says whether the step names one kind or shows the whole menu. */
async function addShape(page: Page, kind: string, pointsAt: 'item' | 'menu') {
  const trigger = list(page).getByRole('button', { name: `Add a shape to ${GROUP}`, exact: true })
  await expectPointsAt(page, 'open-shape-menu', trigger)
  await trigger.click()
  const menu = page.getByRole('menu', { name: `Add a shape to ${GROUP}` })
  const choice = menu.getByRole('menuitem', { name: kind, exact: true })
  await expectPointsAt(page, 'choose-shape', pointsAt === 'item' ? choice : menu)
  await choice.click()
  await expect(shapes(page)).toHaveCount(2)
}

test.use({ storageState: FRESH_PROFILE })

test.describe('shape walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await importClip(page)
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  })

  test('Adding a shape group: Add ▾ › Shape group', async ({ page }) => {
    await startWithGroup(page, 'adding-a-shape-group', 'Adding a shape group')
    await expectFinish(page, 'one red ellipse')
  })

  test('A group\'s timing and fades: when it shows, then its fades', async ({ page }) => {
    await startWithGroup(page, 'a-group-s-timing-and-fades', "A group's timing and fades")
    await settle(page, 'shape-timing', [`Start time of ${GROUP} in seconds`, `Duration of ${GROUP} in seconds`], '1')
    await settle(page, 'shape-fade-in', `Fade-in of ${GROUP} in seconds`, '0.5')
    await settle(page, 'shape-fade-out', `Fade-out of ${GROUP} in seconds`, '0.5')
    await expectFinish(page, 'fade and disappear together')
  })

  test('Drawing the shapes on: Entrance, then how long it takes; back to Fade goes back', async ({ page }) => {
    await startWithGroup(page, 'drawing-the-shapes-on', 'Drawing the shapes on')
    const entrance = list(page).getByLabel(`Entrance of ${GROUP}`, { exact: true })
    await expectPointsAt(page, 'choose-draw-on', entrance)
    await entrance.selectOption({ label: 'Draw on' })
    await expectStep(page, 'draw-on-time')
    await entrance.selectOption({ label: 'Fade' })
    await expectStep(page, 'choose-draw-on')
    await entrance.selectOption({ label: 'Draw on' })
    await settle(page, 'draw-on-time', `Draw-on time of ${GROUP} in seconds`, '1')
    await expectFinish(page, 'drawn onto the picture')
  })

  test('The shapes in a group: a second shape of any kind, then a Box; Undo goes back', async ({ page }, testInfo) => {
    await startWithGroup(page, 'the-shapes-in-a-group', 'The shapes in a group')
    await addShape(page, 'Rectangle', 'menu')
    await expectStep(page, 'shape-box')
    await undo(page)
    await expect(shapes(page)).toHaveCount(1)
    await addShape(page, 'Rectangle', 'menu')
    await expectStep(page, 'shape-box')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-shape-box.png') })
    await settle(page, 'shape-box', [
      `Left edge of Ellipse 1 of ${GROUP} (0 to 1)`,
      `Top edge of Ellipse 1 of ${GROUP} (0 to 1)`,
      `Width of Ellipse 1 of ${GROUP} (fraction of frame width)`,
      `Height of Ellipse 1 of ${GROUP} (fraction of frame height)`,
    ], '0.1')
    await expectFinish(page, 'appear and disappear together')
  })

  test('A shape\'s style: border, thickness, line and fill', async ({ page }) => {
    await startWithGroup(page, 'a-shape-s-style', "A shape's style")
    const ellipse = `Ellipse 1 of ${GROUP}`
    await settle(page, 'shape-border', [`Border colour of ${ellipse}`, `Border opacity of ${ellipse} (percent)`])
    await settle(page, 'shape-thickness', `Border thickness of ${ellipse} in pixels`, '10')
    await settle(page, 'shape-line', `Line style of ${ellipse}`, 'Dashed')
    await settle(page, 'shape-fill', [`Fill opacity of ${ellipse} (percent)`, `Fill colour of ${ellipse}`], '35')
    await expectFinish(page, 'how a shape looks')
  })

  test('Arrows and lines: an arrow, its ends, then its heads', async ({ page }) => {
    await startWithGroup(page, 'arrows-and-lines', 'Arrows and lines')
    await addShape(page, 'Arrow', 'item')
    await settle(page, 'arrow-ends', [
      `Tail x of Arrow 2 of ${GROUP} (0 to 1)`,
      `Tail y of Arrow 2 of ${GROUP} (0 to 1)`,
      `Tip x of Arrow 2 of ${GROUP} (0 to 1)`,
      `Tip y of Arrow 2 of ${GROUP} (0 to 1)`,
    ], '0.2')
    await settle(page, 'arrow-heads', `Arrow heads of Arrow 2 of ${GROUP}`, 'Both ends')
    await expectFinish(page, 'the arrow is on the picture')
  })

  test('Numbered badges: a badge, where it sits, then its number', async ({ page }, testInfo) => {
    await startWithGroup(page, 'numbered-badges', 'Numbered badges')
    await addShape(page, 'Badge', 'item')
    await settle(page, 'badge-centre', [`Centre X of Badge 2 of ${GROUP} (0 to 1)`, `Centre Y of Badge 2 of ${GROUP} (0 to 1)`], '0.3')
    await settle(page, 'badge-number', `Number of Badge 2 of ${GROUP}`, '5')
    await expectFinish(page, 'the badge is on the picture')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-badge.png') })
  })

  test('Progress bar: Add ▾ › Progress bar, then its place and colours', async ({ page }, testInfo) => {
    await start(page, 'progress-bar', 'Progress bar')
    await addFromMenu(page, 'Progress bar')
    await expectStep(page, 'bar-position')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-progress-bar.png') })
    await settle(page, 'bar-position', ['Progress bar position', 'Progress bar thickness (percent of frame height)'], 'Top')
    await settle(page, 'bar-colour', ['Progress bar colour', 'Progress bar track colour'])
    await expectFinish(page, 'fills as the video plays')
  })
})
