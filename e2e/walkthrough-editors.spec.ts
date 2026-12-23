import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { FRESH_PROFILE } from '../src/test/listLayout'
import {
  bubble,
  CLIP,
  expectAllShown,
  expectBubbleClear,
  expectOutlined,
  expectStep,
  importClip,
  inspector,
  POSITION,
  setUp,
  startWalkthrough,
  timeline,
  undo,
} from './walkthrough'

/**
 * The walkthroughs in the visual editors (#1307, batch 22): Dragging and
 * Reset on the Visual editors page, and the two in the shape editor on
 * Shapes and annotations. They bring the **Editor** shared sequence, so
 * Dragging runs from an empty project and Reset from a set-up one, each
 * with a step backwards, and one test has *Visual editors* off.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
const pictureGroup = (page: Page): Locator =>
  inspector(page).getByRole('group', { name: 'Picture', exact: true }).locator('> .timeline-picture-summary > .timeline-disclosure')
const adjustCrop = (page: Page): Locator => inspector(page).getByRole('button', { name: `Adjust the crop of ${POSITION} visually`, exact: true })
const cropLeft = (page: Page): Locator => inspector(page).getByLabel(`Crop left of ${POSITION} (percent)`, { exact: true })
/** The picture an open editor draws on. */
const picture = (page: Page): Locator => page.getByTestId('frame-editor-frame')

const list = (page: Page): Locator => page.getByRole('region', { name: 'Timeline List', exact: true })
const GROUP = 'shape group at position 1'
const shapesInRow = (page: Page): Locator => list(page).getByRole('button', { name: new RegExp(`^Remove .+ of ${GROUP}$`) })
const tool = (page: Page, name: string): Locator => list(page).getByRole('button', { name: `${name} tool`, exact: true })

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

/** The step `id` on the open editor's picture, once it is drawn, whole and off the bubble. */
async function expectPicture(page: Page, id: string) {
  await expect(picture(page).getByTestId('frame-editor-image')).toBeVisible()
  await expectStep(page, id)
  await expectAllShown(page, [picture(page)], id)
}

/** A drag on the picture, between two points given as fractions of it. */
async function dragOnPicture(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  const box = (await picture(page).boundingBox())!
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1])
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 })
  await page.mouse.up()
}

/** The left edge dragged in, over the middle of its handle. */
const cropTheLeft = (page: Page) => dragOnPicture(page, [0.005, 0.5], [0.3, 0.5])

test.use({ storageState: FRESH_PROFILE })

test.describe('visual editor walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Dragging, from an empty project: a clip, its Picture group, Adjust visually…, a drag; closing the editor goes back', async ({
    page,
  }, testInfo) => {
    await startWalkthrough(page, 'visual-editors/dragging', 'Dragging')
    await expectStep(page, 'enable-sample-media')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true }).click()
    await expectStep(page, 'select-clip')
    await timeline(page).locator('.tt-block').first().dblclick()
    await expectPointsAt(page, 'picture-group', pictureGroup(page))
    await pictureGroup(page).click()
    await expectPointsAt(page, 'open-editor', adjustCrop(page))
    await adjustCrop(page).click()
    await expectPicture(page, 'drag-crop')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-drag-crop.png') })
    await page.keyboard.press('Escape')
    await expectPointsAt(page, 'open-editor', adjustCrop(page))
    await adjustCrop(page).click()
    await expectPicture(page, 'drag-crop')
    await cropTheLeft(page)
    await expect(cropLeft(page)).not.toHaveValue('0')
    // The drag leaves the step: another may follow.
    await expectPicture(page, 'drag-crop')
    await next(page)
    await expectFinish(page, 'follow each drag')
    // What the last bubble says of Undo; and closing the editor brings nothing back.
    await undo(page)
    await expect(cropLeft(page)).toHaveValue('0')
    await adjustCrop(page).click()
    await expect(picture(page)).toHaveCount(0)
    await expectFinish(page, 'follow each drag')
  })

  test('Reset: a crop is asked for when there is none, then Reset; Undo goes back', async ({ page }, testInfo) => {
    await setUp(page)
    await startWalkthrough(page, 'visual-editors/reset', 'Reset')
    await expectPointsAt(page, 'picture-group', pictureGroup(page))
    await pictureGroup(page).click()
    await expectPointsAt(page, 'open-editor', adjustCrop(page))
    await adjustCrop(page).click()
    await expectPicture(page, 'make-crop')
    await cropTheLeft(page)
    const reset = page.getByRole('button', { name: `Reset crop of ${POSITION} in the editor`, exact: true })
    await expectPointsAt(page, 'press-reset', reset)
    await page.screenshot({ path: testInfo.outputPath('walkthrough-press-reset.png') })
    await reset.click()
    await expect(cropLeft(page)).toHaveValue('0')
    await expectFinish(page, 'shows its whole picture again')
    await undo(page)
    await expectPointsAt(page, 'press-reset', reset)
    await reset.click()
    await expectFinish(page, 'shows its whole picture again')
  })

  test('With Visual editors off, the walkthrough turns them on first', async ({ page }, testInfo) => {
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    const setting = settings.getByRole('combobox', { name: /^Visual editors/ })
    const close = settings.getByRole('button', { name: 'Close', exact: true })
    await setUp(page)
    await chooseFromFileMenu(page, 'Settings…')
    await setting.selectOption('off')
    await close.click()
    await pictureGroup(page).click()
    await startWalkthrough(page, 'visual-editors/dragging', 'Dragging')
    await expectPointsAt(page, 'visual-editors-on', page.locator('header').getByRole('button', { name: 'File', exact: true }))
    await chooseFromFileMenu(page, 'Settings…')
    await expectStep(page, 'visual-editors-on')
    await expectAllShown(page, [setting, close], 'the setting and Close')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-visual-editors-on.png') })
    await setting.selectOption('on')
    // The dialog covers the button, so the step waits for it to close.
    await expectStep(page, 'visual-editors-on')
    await close.click()
    await expectPointsAt(page, 'open-editor', adjustCrop(page))
  })

  /** A clip and a shape group, then the walkthrough, in the Timeline List, and the shape editor opened from it. */
  async function startInShapeEditor(page: Page, anchor: string, heading: string) {
    await setUp(page)
    await startWalkthrough(page, `shapes-and-annotations/${anchor}`, heading)
    await expectStep(page, 'show-panel:timeline')
    await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
    await list(page).getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('menu', { name: 'Add menu' }).getByRole('menuitem', { name: 'Shape group', exact: true }).click()
    const draw = list(page).getByRole('button', { name: `Draw the shapes of ${GROUP} visually`, exact: true })
    await expectPointsAt(page, 'open-editor', draw)
    await draw.click()
    await expectStep(page, 'pick-tool')
    await expectAllShown(page, ['Rectangle', 'Ellipse', 'Arrow', 'Badge'].map((name) => tool(page, name)), 'the tools')
  }

  test('Drawing shapes: Draw shapes…, a tool, a drag; back to Select, or Undo of the shape, goes back', async ({ page }, testInfo) => {
    await startInShapeEditor(page, 'drawing-shapes-on-the-picture', 'Drawing shapes on the picture')
    await tool(page, 'Rectangle').click()
    await expectPicture(page, 'draw-shape')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-draw-shape.png') })
    await tool(page, 'Select').click()
    await expectStep(page, 'pick-tool')
    await tool(page, 'Rectangle').click()
    await expectPicture(page, 'draw-shape')
    await dragOnPicture(page, [0.1, 0.2], [0.35, 0.5])
    await expectFinish(page, 'the shape is in the group')
    await expect(shapesInRow(page)).toHaveCount(2)
    // What the last bubble says of the tool.
    await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await undo(page)
    await expectStep(page, 'pick-tool')
  })

  test('Styling shapes: a second shape, one selected, the style bar, the order; clearing the selection goes back', async ({
    page,
  }, testInfo) => {
    await startInShapeEditor(page, 'styling-and-ordering-shapes-in-the-editor', 'Styling and ordering shapes in the editor')
    await tool(page, 'Rectangle').click()
    await expectPicture(page, 'draw-shape')
    await dragOnPicture(page, [0.1, 0.2], [0.35, 0.5])
    // The shape just drawn is selected, so nobody is asked to select one.
    const bar = page.getByTestId('shape-editor-style')
    await expectStep(page, 'style-shapes')
    await expectAllShown(page, [bar], 'the style bar')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-style-shapes.png') })
    // A click on bare picture selects nothing, under the bubble or not.
    await page.getByTestId('shape-editor-layer').focus()
    await picture(page).scrollIntoViewIfNeeded()
    await dragOnPicture(page, [0.95, 0.95], [0.95, 0.95])
    await expectPicture(page, 'select-shape')
    await dragOnPicture(page, [0.1, 0.35], [0.1, 0.35])
    await expectStep(page, 'style-shapes')
    await bar.getByLabel(/^Border thickness of /).fill('6')
    await next(page)
    const [forward, backward] = ['Bring forward', 'Send backward'].map((name) => bar.getByRole('button', { name, exact: true }))
    await expectStep(page, 'order-shapes')
    await expectAllShown(page, [forward, backward], 'the order buttons')
    await backward.click()
    await expect(shapesInRow(page).first()).toHaveAccessibleName(`Remove Rectangle 1 of ${GROUP}`)
    await expect(list(page).getByLabel(`Border thickness of Rectangle 1 of ${GROUP} in pixels`)).toHaveValue('6')
    await next(page)
    await expectFinish(page, 'lists the shapes in their order')
  })
})
