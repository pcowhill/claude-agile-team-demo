import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { sineWav } from './sineWav'
import { ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

/**
 * One selection shared by the graphical Timeline and the Timeline List
 * (#1139, step 4 of the customer's #1135). On a populated project: two
 * sequence entries, two audio tracks, a video overlay and two text
 * overlays, so the Timeline List is taller than its panel and has to
 * scroll to a row selected from the Timeline.
 *
 * The Timeline opens as a tab in front of the Timeline List (#1137). These
 * tests drag its tab onto the Media library's area first, so both views
 * are on screen at once, as a user arranging them side by side would.
 */

const CLIP = 'trim-clip.webm'

const timelineRegion = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const listRegion = (page: Page) => page.getByRole('region', { name: 'Timeline List', exact: true })

/** A section's own rows in the Timeline List, not the lists nested in them. */
const rowsOf = (page: Page, section: string) =>
  listRegion(page).getByRole('list', { name: section, exact: true }).locator(':scope > li')
/** A block in the Timeline, by the start of its accessible name. */
const block = (page: Page, name: RegExp) => timelineRegion(page).getByRole('listitem', { name })

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(4) },
  ])
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
  await chooseClipAction(page, CLIP, 'Add as overlay')
  await chooseFromAddMenu(page, ADD_TEXT)
  await chooseFromAddMenu(page, ADD_TEXT)
  await expect(rowsOf(page, 'Text overlays')).toHaveCount(2)

  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Timeline', exact: true }).click()
  await expect(timelineRegion(page)).toBeVisible()
  // Stack the Timeline with the Media library (#1105), so it and the
  // Timeline List are both in view.
  const tab = (await page.getByRole('tab', { name: 'Timeline', exact: true }).boundingBox())!
  const library = (await page.locator('.panel-frame[data-panels="library"]').boundingBox())!
  await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
  await page.mouse.down()
  await page.mouse.move(library.x + library.width / 2, library.y + library.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(timelineRegion(page)).toBeVisible()
  await expect(listRegion(page)).toBeVisible()
}

/** Exactly one block and one row are highlighted, and they are these. */
async function expectSelected(page: Page, theBlock: Locator, theRow: Locator, what: string) {
  await expect(theBlock, `${what}: its block`).toHaveAttribute('aria-current', 'true')
  await expect(theRow, `${what}: its row`).toHaveAttribute('aria-current', 'true')
  await expect(timelineRegion(page).locator('.tt-block[aria-current="true"]'), `${what}: one block`).toHaveCount(1)
  await expect(listRegion(page).locator('[aria-current="true"]'), `${what}: one row`).toHaveCount(1)
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Every row's box in the Timeline List and every block's in the Timeline, in one page read. */
async function boxes(page: Page): Promise<{ rows: Box[]; blocks: Box[] }> {
  return await page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    }
    return {
      rows: Array.from(document.querySelectorAll('[data-selection-id]'), box),
      blocks: Array.from(document.querySelectorAll('.tt-block'), box),
    }
  })
}

test.describe('one selection shared by the Timeline and the Timeline List (#1139)', () => {
  test('a block selects its row, a row selects its block, for an entry, an audio track and a text overlay', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000)
    await setUp(page)
    const before = await boxes(page)

    // An entry, from the Timeline.
    const entryBlock = block(page, new RegExp(`^${CLIP.replace('.', '\\.')}, video clip, 0s`))
    const entryRow = rowsOf(page, 'Sequence').nth(0)
    await entryBlock.click()
    await expectSelected(page, entryBlock, entryRow, 'the first entry, clicked on the Timeline')
    // Escape straight after the click, with nothing focused by hand: the
    // click left the focus in the Timeline, so the key clears the selection
    // in both views. Then select the block again for what follows.
    await page.keyboard.press('Escape')
    await expect(page.locator('[aria-current="true"]'), 'Escape after a click on a block').toHaveCount(0)
    await entryBlock.click()
    await expectSelected(page, entryBlock, entryRow, 'the first entry, clicked on the Timeline again')

    // An audio track, from the Timeline List: a click on its main line, on its name.
    const audioRow = rowsOf(page, 'Audio tracks').nth(1)
    await audioRow.locator(':scope > .audio-track-main .timeline-name').click()
    const audioBlocks = timelineRegion(page).locator('.tt-block-audio')
    await expect(audioBlocks).toHaveCount(2)
    const audioBlock = audioBlocks.nth(1)
    await expectSelected(page, audioBlock, audioRow, 'the second audio track, clicked in the list')
    // The same in the list: Escape straight after the click on the name.
    await page.keyboard.press('Escape')
    await expect(page.locator('[aria-current="true"]'), 'Escape after a click on a row').toHaveCount(0)

    // A text overlay, from the Timeline, then the first one from the list.
    const textBlocks = timelineRegion(page).locator('.tt-block-text')
    await textBlocks.nth(1).click()
    const textRow = rowsOf(page, 'Text overlays').nth(1)
    await expectSelected(page, textBlocks.nth(1), textRow, 'the second text, clicked on the Timeline')
    // An expanded text row's main line is mostly its content field, so the
    // click goes on its coverage bar, which selects as the main line does.
    await rowsOf(page, 'Text overlays').nth(0).locator(':scope > .audio-track-strip').click()
    await expectSelected(page, textBlocks.nth(0), rowsOf(page, 'Text overlays').nth(0), 'the first text, clicked in the list')

    // Geometry: the Timeline List scrolled the row selected from the Timeline
    // into its view. The second text's row is the list's last, below the
    // panel's fold until it is selected.
    await listRegion(page).evaluate((section) => {
      section.scrollTop = 0
    })
    await textBlocks.nth(1).click()
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const list = document.querySelector('section[aria-label="Timeline List"]')!.getBoundingClientRect()
            const row = document.querySelector('[data-selection-id][aria-current="true"]')!.getBoundingClientRect()
            return row.top >= list.top - 0.5 && row.bottom <= list.bottom + 0.5
          }),
        { message: 'the selected row is inside the Timeline List panel' },
      )
      .toBe(true)
    await page.screenshot({ path: testInfo.outputPath('selection-text.png') })

    // The highlight is drawn, not only announced: the selected block's
    // border is white and another's is not, and the selected row's border
    // differs from an unselected row's.
    const styles = await page.evaluate(() => {
      const border = (selector: string) => getComputedStyle(document.querySelector(selector)!).borderTopColor
      return {
        selectedBlock: border('.tt-block[aria-current="true"]'),
        otherBlock: border('.tt-block:not([aria-current])'),
        selectedRow: border('[data-selection-id][aria-current="true"]'),
        otherRow: border('[data-selection-id]:not([aria-current])'),
      }
    })
    expect(styles.selectedBlock).toBe('rgb(255, 255, 255)')
    expect(styles.otherBlock).not.toBe(styles.selectedBlock)
    expect(styles.selectedRow).not.toBe(styles.otherRow)

    // Geometry: selecting moves nothing. Every row and block has the box it
    // had before anything was selected, within half a pixel, once the list
    // is scrolled back to where it was.
    await listRegion(page).evaluate((section) => {
      section.scrollTop = 0
    })
    const after = await boxes(page)
    expect(after.rows.length).toBe(before.rows.length)
    expect(after.blocks.length).toBe(before.blocks.length)
    for (const [index, row] of after.rows.entries()) {
      const was = before.rows[index]
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(row[key] - was[key]), `row ${index}'s ${key}`).toBeLessThanOrEqual(0.5)
      }
    }
    for (const [index, each] of after.blocks.entries()) {
      const was = before.blocks[index]
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(each[key] - was[key]), `block ${index}'s ${key}`).toBeLessThanOrEqual(0.5)
      }
    }

    // Escape in the Timeline clears it in both views.
    await timelineRegion(page).getByRole('slider', { name: 'Playhead' }).focus()
    await page.keyboard.press('Escape')
    await expect(page.locator('[aria-current="true"]')).toHaveCount(0)
  })

  test("opening the overlay's visual editor selects the overlay in both views", async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    await setUp(page)
    const overlayRow = rowsOf(page, 'Overlay layers').nth(0)
    const overlayBlock = timelineRegion(page).locator('.tt-block-video-overlay')
    await expect(overlayRow).not.toHaveAttribute('aria-current', 'true')
    const adjust = listRegion(page).getByRole('button', {
      name: `Adjust the placement of overlay ${CLIP} at position 1 visually`,
    })
    await adjust.scrollIntoViewIfNeeded()
    await adjust.click()
    await expect(listRegion(page).getByRole('dialog')).toBeVisible()
    await expectSelected(page, overlayBlock, overlayRow, 'the overlay, its editor opened')
    await page.screenshot({ path: testInfo.outputPath('selection-overlay-editor.png') })
  })
})
