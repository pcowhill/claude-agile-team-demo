import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectBubbleClear, expectOutlined, expectStep, importClip, startWalkthrough, timeline, undo } from './walkthrough'

/**
 * The Timeline page's mouse walkthroughs (#1307, batch 7): Selecting,
 * Dragging blocks, Dragging edges, Dropping clips from the Media library,
 * and Snapping, with Removing elements (batch 20). Each runs from a set-up project to its last bubble. They
 * use the Clip, Sound and Playhead sequences, tested with the walkthroughs
 * that brought them.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be, and here with the real pointer: the walkthrough only points.
 * Each drag starts where the outline is, so a bubble in its way would fail
 * the drag.
 */

const SOUND = 'tone.ogg'
const lane = (page: Page, name: string): Locator => timeline(page).getByRole('list', { name: `${name} track`, exact: true })
const block = (page: Page, track = 'Video'): Locator => lane(page, track).locator('.tt-block').first()
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

async function addClip(page: Page) {
  await importClip(page)
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await expect(block(page)).toBeVisible()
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

/** Presses on the middle of `from` and lets go at `to`. */
async function drag(page: Page, from: Locator, to: { x: number; y?: number }) {
  const box = (await from.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y ?? y, { steps: 12 })
  // Settled there for a move or two, as a hand is: a drop reads where the pointer last was.
  await page.mouse.move(to.x + 1, to.y ?? y)
  await page.mouse.move(to.x, to.y ?? y)
  await page.mouse.up()
}

const width = async (of: Locator) => (await of.boundingBox())!.width

test.use({ storageState: FRESH_PROFILE })

test.describe('timeline walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Selecting: a click on the block; clearing the selection goes back', async ({ page }) => {
    await addClip(page)
    await startWalkthrough(page, 'graphical-timeline/selecting', 'Selecting')
    await expectPointsAt(page, 'select-block', block(page))
    await block(page).click()
    await expect(block(page)).toHaveAttribute('aria-current', 'true')
    await expectFinish(page, 'white ring')
    await page.keyboard.press('Escape')
    await expectStep(page, 'select-block')
  })

  test('Removing elements: a click on the block, then Delete; Undo goes back', async ({ page }, testInfo) => {
    await addClip(page)
    await startWalkthrough(page, 'graphical-timeline/removing-elements', 'Removing elements')
    await expectPointsAt(page, 'remove-element', block(page))
    await expect(bubble(page)).toContainText('Step 1 of 1')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-remove-element.png') })
    await block(page).click()
    await expectPointsAt(page, 'remove-element', block(page))
    await page.keyboard.press('Delete')
    await expect(lane(page, 'Video').locator('.tt-block')).toHaveCount(0)
    // The timeline is empty, and no clip is asked for again.
    await expectFinish(page, 'the block is gone')
    await undo(page)
    await expectPointsAt(page, 'remove-element', block(page))
    await block(page).click()
    await page.keyboard.press('Backspace')
    await expectFinish(page, 'the block is gone')
  })

  test('Dragging blocks: a sound on its own, dragged later', async ({ page }) => {
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: SOUND, mimeType: 'audio/ogg', buffer: await readFile(join('e2e', 'fixtures', SOUND)) },
    ])
    await page.getByRole('button', { name: `Add ${SOUND} to timeline` }).click()
    await startWalkthrough(page, 'graphical-timeline/dragging-blocks', 'Dragging blocks')
    const sound = block(page, 'Audio')
    await expectPointsAt(page, 'drag-block', sound)
    const label = await sound.getAttribute('aria-label')
    const from = (await sound.boundingBox())!
    await drag(page, sound, { x: from.x + from.width / 2 + 100 })
    // The Timeline fits the longer project again, so read the times, not the place.
    await expect(sound).not.toHaveAttribute('aria-label', label!)
    await expectStep(page, 'drag-block')
    await next(page)
    await expectFinish(page, 'starts where you let go')
  })

  test('Dragging edges: the right edge dragged left', async ({ page }, testInfo) => {
    await addClip(page)
    await startWalkthrough(page, 'graphical-timeline/dragging-edges', 'Dragging edges')
    const edge = block(page).locator('.tt-edge-end')
    await expectPointsAt(page, 'drag-edge', edge)
    await page.screenshot({ path: testInfo.outputPath('walkthrough-drag-edge.png') })
    const label = await block(page).getAttribute('aria-label')
    await drag(page, edge, { x: (await edge.boundingBox())!.x - (await width(block(page))) / 2 })
    await expect(block(page)).not.toHaveAttribute('aria-label', label!)
    // The edge moved, and the outline with it.
    await expectPointsAt(page, 'drag-edge', edge)
    await next(page)
    await expectFinish(page, 'ends where you let go')
  })

  test('Dropping clips: the Timeline brought in front of the Timeline List, then a clip dropped on its Video track', async ({ page }, testInfo) => {
    await importClip(page)
    const tab = (id: string) => page.locator(`.panel-tab-label[data-tab="${id}"]`)
    await tab('timeline').click()
    await expect(timeline(page)).toBeHidden()
    await startWalkthrough(page, 'graphical-timeline/dropping-clips-from-the-media-library', 'Dropping clips from the Media library')
    await expectPointsAt(page, 'show-timeline', tab('tracks'))
    await expect(bubble(page)).toContainText('Step 1 of 2')
    await tab('tracks').click()
    const name = page.getByRole('region', { name: 'Media library' }).locator('.clip-name', { hasText: CLIP })
    await expectPointsAt(page, 'drop-clip', name)
    await page.screenshot({ path: testInfo.outputPath('walkthrough-drop-clip.png') })
    const track = (await lane(page, 'Video').boundingBox())!
    await drag(page, name, { x: track.x + 60, y: track.y + track.height / 2 })
    await expect(lane(page, 'Video').locator('.tt-block')).toHaveCount(1)
    await expectStep(page, 'drop-clip')
    await next(page)
    await expectFinish(page, 'joins the video')
  })

  test('Snapping: Snap off is turned on, the playhead moved in, and the edge snapped to it', async ({ page }) => {
    await addClip(page)
    const snap = timeline(page).getByRole('button', { name: 'Snap', exact: true })
    await snap.click()
    await startWalkthrough(page, 'graphical-timeline/snapping', 'Snapping')
    await expectPointsAt(page, 'snap-on', snap)
    await snap.click()

    const ruler = timeline(page).getByRole('slider', { name: 'Playhead' })
    await expectPointsAt(page, 'move-playhead', ruler)
    const box = (await block(page).boundingBox())!
    await page.mouse.click(box.x + box.width / 2, (await ruler.boundingBox())!.y + 5)

    const edge = block(page).locator('.tt-edge-end')
    await expectPointsAt(page, 'snap-edge', edge)
    // Let go a few px short of the playhead: only a snap puts the edge on it.
    await drag(page, edge, { x: box.x + box.width / 2 + 3 })
    await expect
      .poll(() =>
        page.evaluate(() => {
          const end = document.querySelector('.track-timeline .tt-block')!.getBoundingClientRect().right
          const line = document.querySelector('[data-testid="tt-playhead"]')!.getBoundingClientRect()
          return Math.abs(end - (line.left + line.width / 2)) <= 1
        }),
      )
      .toBe(true)
    // The playhead is at the clip's end now, and its step stays done.
    await expectStep(page, 'snap-edge')
    await next(page)
    await expectFinish(page, 'exactly at the playhead')
  })
})
