import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectOutlined, expectStep, setUp, startWalkthrough, undo } from './walkthrough'

/**
 * The Preview and playback page's walkthroughs (#1307, batch 15). The new
 * shared sequence, **Frame ▾**, is Split at playhead's, whose tests run it
 * from an empty project; here it runs with Chapter markers, once backwards
 * (Undo). Each walkthrough runs from a set-up project to its last bubble.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const preview = (page: Page): Locator => page.getByRole('region', { name: 'Preview', exact: true })
const inPreview = (page: Page, name: string): Locator => preview(page).getByRole('button', { name, exact: true })
const seekBar = (page: Page): Locator => page.getByRole('slider', { name: 'Seek within sequence' })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
const addClip = (page: Page) => page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()

/** Clicks the seek bar `share` of the way along, with the real pointer. */
async function seekTo(page: Page, share: number) {
  const box = (await seekBar(page).boundingBox())!
  await page.mouse.click(box.x + box.width * share, box.y + box.height / 2)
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

test.describe('preview and playback walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await setUp(page)
  })

  test('Jumping to cuts, a library clip in the Preview: back to the sequence, a second clip, ⏮ and ⏭', async ({ page }) => {
    await page.getByRole('button', { name: `Preview ${CLIP}`, exact: true }).click()
    await startWalkthrough(page, 'preview-and-playback/jumping-to-cuts', 'Jumping to cuts')
    const back = inPreview(page, 'Back to sequence')
    await expectPointsAt(page, 'back-to-sequence', [back])
    await back.click()
    await expectStep(page, 'add-second-clip')
    await addClip(page)
    const jumps = [inPreview(page, 'Jump to previous cut'), inPreview(page, 'Jump to next cut')]
    await expectPointsAt(page, 'jump', jumps)
    await jumps[1].click()
    // Two copies of one clip, so the cut is halfway.
    await expect.poll(() => seekBar(page).evaluate((bar: HTMLInputElement) => Number(bar.value) / Number(bar.max))).toBeCloseTo(0.5, 2)
    await jumps[0].click()
    await expect(seekBar(page)).toHaveValue('0')
    await next(page)
    await expectFinish(page, 'from the keyboard')
  })

  test('Export marks: in and out, each at the playhead, then the range; clearing it afterwards brings nothing back', async ({
    page,
  }, testInfo) => {
    await startWalkthrough(page, 'preview-and-playback/export-marks', 'Export marks')
    const markIn = inPreview(page, 'Mark in')
    const markOut = inPreview(page, 'Mark out')
    await expectPointsAt(page, 'mark-in', [markIn, seekBar(page)])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-mark-in.png') })
    await seekTo(page, 0.25)
    await markIn.click()
    await expectPointsAt(page, 'mark-out', [markOut, seekBar(page)])
    // Out before in is no range yet.
    await seekTo(page, 0.1)
    await markOut.click()
    await expect(page.getByTestId('preview-mark-out-marker')).toBeVisible()
    await expectStep(page, 'mark-out')
    await seekTo(page, 0.75)
    await markOut.click()
    const clear = inPreview(page, '✕ Marks')
    await expectPointsAt(page, 'marked-range', [clear, page.getByTestId('preview-marked-range')])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-marked-range.png') })
    await next(page)
    await expectFinish(page, 'export just that range')
    await clear.click()
    await expect(clear).toHaveCount(0)
    await expectFinish(page, 'export just that range')
  })

  test('Loop: on, off goes back, on again, then Play; off afterwards brings nothing back', async ({ page }) => {
    await startWalkthrough(page, 'preview-and-playback/loop', 'Loop')
    const loop = inPreview(page, 'Loop playback')
    await expectPointsAt(page, 'turn-on-loop', [loop])
    await loop.click()
    await expectPointsAt(page, 'play-loop', [inPreview(page, 'Play preview')])
    await loop.click()
    await expectStep(page, 'turn-on-loop')
    await loop.click()
    await expectStep(page, 'play-loop')
    // The step stays on the button while it reads Pause.
    await inPreview(page, 'Play preview').click()
    await expectPointsAt(page, 'play-loop', [inPreview(page, 'Pause preview')])
    await next(page)
    await expectFinish(page, 'to turn it off')
    await loop.click()
    await expect(loop).toHaveAttribute('aria-pressed', 'false')
    await expectFinish(page, 'to turn it off')
  })

  test('Review speed: 2×, then Play; 1× afterwards brings nothing back', async ({ page }) => {
    await startWalkthrough(page, 'preview-and-playback/review-speed', 'Review speed')
    const speed = preview(page).getByLabel('Review speed', { exact: true })
    await expectPointsAt(page, 'choose-review-speed', [speed])
    await speed.selectOption('2')
    await expectPointsAt(page, 'play-speed', [inPreview(page, 'Play preview')])
    await next(page)
    await expectFinish(page, 'only your watching changes')
    await speed.selectOption('1')
    await expect(page.getByTestId('preview-review-rate')).toHaveCount(0)
    await expectFinish(page, 'only your watching changes')
  })

  test('Chapter markers: Frame ▾, its item, the name, the tick; Undo goes back', async ({ page }, testInfo) => {
    await startWalkthrough(page, 'preview-and-playback/chapter-markers', 'Chapter markers')
    const frame = page.getByTestId('preview-frame-menu')
    const item = page.getByRole('menuitem', { name: /^Add chapter marker at playhead/ })
    await expectPointsAt(page, 'open-frame-menu', [frame, seekBar(page)])
    await seekTo(page, 0.5)
    await frame.click()
    await expectPointsAt(page, 'choose-frame-item', [item])
    await item.click()
    const name = page.getByRole('textbox', { name: /^Name of chapter marker at/ })
    await expectPointsAt(page, 'name-chapter', [name])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-name-chapter.png') })
    await name.press('Escape')
    const tick = page.getByRole('button', { name: /^Chapter marker / })
    await expectStep(page, 'chapter-tick')
    // Undo takes the marker away, and its steps come back.
    await undo(page)
    await expect(tick).toHaveCount(0)
    await expectStep(page, 'open-frame-menu')
    await frame.click()
    await item.click()
    await name.fill('Interview')
    await name.press('Enter')
    await expectStep(page, 'chapter-tick')
    await expectOutlined(tick, 'the tick')
    await expectBubbleClear(page, 'the tick')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-chapter-tick.png') })
    await expect(tick).toHaveAccessibleName(/^Chapter marker Interview at /)
    await next(page)
    await expectFinish(page, 'saved with your project')
  })

  test('Previewing a library clip: the steps of Preview a clip', async ({ page }) => {
    await startWalkthrough(page, 'preview-and-playback/previewing-a-library-clip', 'Previewing a library clip')
    const show = page.getByRole('button', { name: `Preview ${CLIP}`, exact: true })
    await expectPointsAt(page, 'preview-clip', [show])
    await show.click()
    await expectStep(page, 'play-preview')
    await next(page)
    await expectFinish(page, 'nothing was added')
  })
})

test.describe('Jumping to cuts in a project with no video clip (#1403)', () => {
  /** A 1×1 PNG. */
  const PHOTO = {
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
  }
  const importPhoto = (page: Page) => page.getByTestId('clip-file-input').setInputFiles([PHOTO])
  const addPhoto = (page: Page) => page.getByRole('button', { name: 'Add logo.png to timeline', exact: true })

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test("one photo on the timeline: the photo's own Add, again", async ({ page }) => {
    await importPhoto(page)
    await addPhoto(page).click()
    await startWalkthrough(page, 'preview-and-playback/jumping-to-cuts', 'Jumping to cuts')
    await expectPointsAt(page, 'add-second-clip', [addPhoto(page)])
    await addPhoto(page).click()
    await expectStep(page, 'jump')
  })

  test('a slate and an empty library: Import clips, then the Add of what it brings', async ({ page }, testInfo) => {
    await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
    await chooseFromAddMenu(page, ADD_SLATE)
    await startWalkthrough(page, 'preview-and-playback/jumping-to-cuts', 'Jumping to cuts')
    await expectPointsAt(page, 'import-second-clip', [page.getByRole('button', { name: 'Import clips', exact: true })])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-import-second-clip.png') })
    await importPhoto(page)
    await expectPointsAt(page, 'add-second-clip', [addPhoto(page)])
    await addPhoto(page).click()
    await expectStep(page, 'jump')
  })
})
