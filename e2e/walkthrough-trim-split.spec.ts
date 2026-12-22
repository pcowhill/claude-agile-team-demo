import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectOutlined, expectStep, importClip, inspector, POSITION, setUp, startWalkthrough, timeline, undo } from './walkthrough'

/**
 * The trim and split walkthroughs (#1307, batch 1): Editing video ›
 * Trimming, The Trim window and Split at playhead, and Timeline ›
 * Splitting at the playhead; and since batch 7, Editing video › Speed
 * segments and pauses. Each runs here from a set-up project to its
 * last bubble. The new shared sequence, **Playhead**, also runs from an
 * empty project and goes backwards once. The engine and the Clip opening
 * are `walkthrough.spec.ts`'s.
 *
 * As there, every action is the test's own, as a user's would be: the
 * walkthrough only points.
 */

const seekBar = (page: Page) => page.getByRole('slider', { name: 'Seek within sequence' })

/** Clicks the Preview's seek bar halfway along, with the real pointer: the playhead lands inside the clip. */
async function seekHalfway(page: Page) {
  const box = (await seekBar(page).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

/** The value of the Inspector's In field for the clip, as a number. */
const inPoint = async (page: Page) =>
  Number(await inspector(page).getByLabel(`Trim in point of ${POSITION} in seconds`).inputValue())

/** Frame ▾ › Split at playhead, through the real pointer, checking the bubble points at each. */
async function splitFromFrameMenu(page: Page) {
  await expectStep(page, 'open-frame-menu')
  await page.getByRole('button', { name: 'Frame', exact: true }).click()
  await expectStep(page, 'choose-split')
  await page.getByRole('menu', { name: 'Frame menu' }).getByRole('menuitem', { name: 'Split at playhead', exact: true }).click()
}

test.use({ storageState: FRESH_PROFILE })

test.describe('trim and split walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Trim, from a set-up project: In, then Out, each with Next; a closed Timing group is a step of its own', async ({
    page,
  }) => {
    await setUp(page)
    await startWalkthrough(page, 'editing-video/trimming', 'Trimming')

    // The opening is done, so it is skipped and not counted.
    expect(await expectStep(page, 'trim-in')).toContain('In')
    await expect(bubble(page)).toContainText('Step 1 of 2')

    // Going backwards: the Timing group closed brings its step back.
    const disclosure = inspector(page)
      .getByRole('group', { name: 'Timing', exact: true })
      .locator('> .timeline-picture-summary > .timeline-disclosure')
    await disclosure.click()
    await expectStep(page, 'timing-group')
    await disclosure.click()
    await expectStep(page, 'trim-in')

    const field = inspector(page).getByLabel(`Trim in point of ${POSITION} in seconds`)
    await field.fill('1')
    await field.press('Enter')
    await expect(field).toHaveValue('1')
    await bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
    await expectStep(page, 'trim-out')
    // The Timing group's step was shown on the way, so it is counted.
    await expect(bubble(page)).toContainText('Step 3 of 3')
    await bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('Done: your clip plays from its In to its Out')
    expect(await inPoint(page)).toBe(1)
  })

  test('The Trim window, from a set-up project: Trim…, a clamp dragged, Apply; Cancel goes back to Trim…', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await startWalkthrough(page, 'editing-video/the-trim-window', 'The Trim window')

    await expectStep(page, 'open-trim-window')
    await expect(bubble(page)).toContainText('Step 1 of 3')
    const open = inspector(page).getByRole('button', { name: `Trim ${POSITION} in the Trim window`, exact: true })
    const dialog = page.getByTestId('trim-dialog')

    /** Opens the window and drags its In clamp a quarter of the strip along, with the real pointer. */
    const openAndDrag = async () => {
      await open.click()
      await expect(dialog).toBeVisible()
      await expectStep(page, 'drag-clamp')
      await expectBubbleClear(page, 'the Trim window\'s strip')
      const strip = (await dialog.getByTestId('trim-strip').boundingBox())!
      const clamp = (await dialog.getByTestId('trim-clamp-in').boundingBox())!
      const y = clamp.y + clamp.height / 2
      await page.mouse.move(clamp.x + clamp.width / 2, y)
      await page.mouse.down()
      await page.mouse.move(clamp.x + clamp.width / 2 + strip.width / 4, y, { steps: 5 })
      await page.mouse.up()
      await expectStep(page, 'apply-trim')
      await expectBubbleClear(page, 'Apply')
    }

    await openAndDrag()
    await page.screenshot({ path: testInfo.outputPath('walkthrough-trim-window-apply.png') })
    // Cancel closes the window and changes nothing: back to Trim….
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expectStep(page, 'open-trim-window')
    expect(await inPoint(page)).toBe(0)

    await openAndDrag()
    await dialog.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('Done: your clip is trimmed')
    expect(await inPoint(page)).toBeGreaterThan(0)
  })

  test('Split at playhead, from an empty project: the clip, the playhead into it, Frame ▾ › Split at playhead', async ({
    page,
  }) => {
    await startWalkthrough(page, 'editing-video/split-at-playhead', 'Split at playhead')
    await expectStep(page, 'enable-sample-media')
    await expect(bubble(page)).toContainText('Step 1 of 6')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()

    expect(await expectStep(page, 'move-playhead')).toContain('seek bar')
    await expectBubbleClear(page, 'the seek bar')
    await seekHalfway(page)
    await splitFromFrameMenu(page)

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('Done: the clip is cut in two at the playhead')
    await expect(timeline(page).locator('.tt-block')).toHaveCount(2)
  })

  test('Split at playhead, from a set-up project, going backwards: the playhead back to the start, then Undo of the split', async ({
    page,
  }) => {
    await setUp(page)
    await startWalkthrough(page, 'editing-video/split-at-playhead', 'Split at playhead')

    await expectStep(page, 'move-playhead')
    await expect(bubble(page)).toContainText('Step 1 of 3')
    await seekHalfway(page)
    await expectStep(page, 'open-frame-menu')
    // The playhead back on the clip's start, where nothing can be cut: the
    // Playhead step comes back.
    await seekBar(page).press('Home')
    await expect(seekBar(page)).toHaveValue('0')
    await expectStep(page, 'move-playhead')
    await seekHalfway(page)
    await splitFromFrameMenu(page)
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(timeline(page).locator('.tt-block')).toHaveCount(2)

    // Undo joins the halves, and the playhead is still inside the clip.
    await undo(page)
    await expect(timeline(page).locator('.tt-block')).toHaveCount(1)
    await expectStep(page, 'open-frame-menu')
  })

  test("Split on the Timeline, from a set-up project: the playhead from the ruler, then the Timeline's Split", async ({
    page,
  }) => {
    await setUp(page)
    await startWalkthrough(page, 'graphical-timeline/splitting-at-the-playhead', 'Splitting at the playhead')

    expect(await expectStep(page, 'move-playhead')).toContain('ruler')
    await expectBubbleClear(page, 'the ruler')
    await expect(bubble(page)).toContainText('Step 1 of 2')
    const ruler = timeline(page).getByRole('slider', { name: 'Playhead' })
    const block = (await timeline(page).locator('.tt-block').first().boundingBox())!
    const rulerBox = (await ruler.boundingBox())!
    await page.mouse.click(block.x + block.width / 2, rulerBox.y + rulerBox.height / 2)

    await expectStep(page, 'press-split')
    await expectBubbleClear(page, 'Split')
    await expect(bubble(page)).toContainText('Step 2 of 2')
    await timeline(page).getByRole('button', { name: 'Split', exact: true }).click()

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('each part a block of its own')
    await expect(timeline(page).locator('.tt-block')).toHaveCount(2)
  })

  test('Speed segment, from a set-up project: + Effect ▾, its range, then its speed; Undo goes back', async ({ page }) => {
    await setUp(page)
    await startWalkthrough(page, 'editing-video/speed-segments-and-pauses', 'Speed segments and pauses')
    await expectStep(page, 'open-effect-menu')
    await inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true }).click()
    expect(await expectStep(page, 'choose-effect')).toContain('Speed segment')
    await page.getByRole('menu', { name: `+ Effect on ${POSITION}` }).getByRole('menuitem', { name: 'Speed segment', exact: true }).click()

    for (const [id, label, value, ...others] of [
      ['speed-range', `Speed segment 1 start of ${POSITION} in seconds`, '1', `Speed segment 1 end of ${POSITION} in seconds`],
      ['speed-factor', `Speed segment 1 factor of ${POSITION}`, '2'],
    ] as const) {
      await expectStep(page, id)
      const field = inspector(page).getByLabel(label, { exact: true })
      await expectOutlined(field, label)
      await expectBubbleClear(page, label)
      await expectAllShown(page, [label, ...others].map((name) => inspector(page).getByLabel(name, { exact: true })), id)
      await field.fill(value)
      await field.press('Enter')
      await expect(field).toHaveValue(value)
      await bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
    }
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('plays at its own speed')

    // Backwards: Undo of the speed, the start, then the segment itself.
    for (let step = 0; step < 3; step += 1) await undo(page)
    await expectStep(page, 'open-effect-menu')
  })
})
