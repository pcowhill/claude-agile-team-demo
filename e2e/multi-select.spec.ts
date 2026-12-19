import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { expectNoWrap, expectWithin } from './layout'
import { ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

/**
 * Several selected elements (#1145, step 1, from the customer's #1135:
 * "Select one or multiple elements"). Ctrl/Cmd-click toggles a block or a
 * row, Shift-click ranges over one track or one section from the anchor,
 * and every selected element is highlighted in both views. With several
 * selected, the Inspector says how many.
 *
 * Populated: three sequence entries and two text overlays. The Timeline is
 * stacked with the Media library first, as `timeline-selection.spec.ts`
 * does, so it and the Timeline List are both on screen.
 */

const CLIP = 'trim-clip.webm'
/** Ctrl on Windows and Linux, Cmd on macOS: the app takes either. */
const TOGGLE = process.platform === 'darwin' ? 'Meta' : 'Control'

const timelineRegion = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const listRegion = (page: Page) => page.getByRole('region', { name: 'Timeline List', exact: true })
const inspector = (page: Page) => page.getByRole('region', { name: 'Inspector', exact: true })
const rowsOf = (page: Page, section: string) =>
  listRegion(page).getByRole('list', { name: section, exact: true }).locator(':scope > li')
/** A track's blocks, over all its lanes (two texts at one time take two). */
const blocks = (page: Page, track: string) => timelineRegion(page).locator(`ol[aria-label^="${track}"] > .tt-block`)
const selectedBlocks = (page: Page) => timelineRegion(page).locator('.tt-block[aria-current="true"]')
const selectedRows = (page: Page) => listRegion(page).locator('li[aria-current="true"]')

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) }])
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await chooseFromAddMenu(page, ADD_TEXT)
  await chooseFromAddMenu(page, ADD_TEXT)
  await expect(rowsOf(page, 'Text overlays')).toHaveCount(2)

  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Timeline', exact: true }).click()
  await expect(timelineRegion(page)).toBeVisible()
  const tab = (await page.getByRole('tab', { name: 'Timeline', exact: true }).boundingBox())!
  const library = (await page.locator('.panel-frame[data-panels="library"]').boundingBox())!
  await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
  await page.mouse.down()
  await page.mouse.move(library.x + library.width / 2, library.y + library.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(timelineRegion(page)).toBeVisible()
  await expect(listRegion(page)).toBeVisible()
  await expect(blocks(page, 'Video track')).toHaveCount(3)
}

/** The ids of the selected blocks and of the selected rows, in one page read each. */
async function selectedIds(page: Page): Promise<{ blocks: string[]; rows: string[] }> {
  return {
    blocks: (await selectedBlocks(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.id ?? ''))).sort(),
    rows: (await selectedRows(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.selectionId ?? ''))).sort(),
  }
}

test.describe('several selected elements (#1145, step 1)', () => {
  test('Ctrl/Cmd-click on three blocks highlights all three in both views, and the Inspector counts them', async ({
    page,
  }) => {
    await setUp(page)
    const video = blocks(page, 'Video track')
    const text = blocks(page, 'Text track')
    await video.nth(0).click()
    await video.nth(2).click({ modifiers: [TOGGLE] })
    await text.nth(1).click({ modifiers: [TOGGLE] })
    await expect(selectedBlocks(page)).toHaveCount(3)
    await expect(selectedRows(page)).toHaveCount(3)
    const ids = [await video.nth(0).getAttribute('data-id'), await video.nth(2).getAttribute('data-id'), await text.nth(1).getAttribute('data-id')]
    const both = await selectedIds(page)
    expect(both.blocks).toEqual([...ids].sort())
    expect(both.rows).toEqual([...ids].sort())

    // Ctrl/Cmd-click on a row takes it out of the selection in both views.
    await rowsOf(page, 'Sequence').nth(2).locator(':scope > .timeline-entry-main .timeline-name').click({ modifiers: [TOGGLE] })
    await expect(selectedBlocks(page)).toHaveCount(2)
    await expect(selectedRows(page)).toHaveCount(2)
    await expect(video.nth(2)).not.toHaveAttribute('aria-current', 'true')

    // The Inspector, with two selected, says how many and shows no fields.
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Inspector', exact: true }).click()
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toBeVisible()
    await expect(inspector(page).getByText('Select one element to see and change its settings.')).toBeVisible()
    await expect(inspector(page).getByRole('slider')).toHaveCount(0)
    // Its heading and note sit inside the panel, the heading on one line.
    const several = inspector(page).locator('.inspector-element')
    await expectWithin(several.getByRole('heading'), inspector(page), { what: 'the "2 elements" heading' })
    await expectWithin(several.locator('.placeholder'), inspector(page), { axis: 'x', what: 'the note under it' })
    await expectNoWrap(several.locator('.inspector-name'), 'the "2 elements" heading')

    // A plain click selects one alone again, and the Inspector shows it.
    await video.nth(1).click()
    await expect(selectedBlocks(page)).toHaveCount(1)
    await expect(selectedRows(page)).toHaveCount(1)
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toHaveCount(0)
    await expect(inspector(page).locator('.inspector-name')).toHaveText(CLIP)

    // Escape clears every selected element.
    await video.nth(0).click({ modifiers: [TOGGLE] })
    await expect(selectedBlocks(page)).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(selectedBlocks(page)).toHaveCount(0)
    await expect(selectedRows(page)).toHaveCount(0)
  })

  test('Shift-click selects a run of one track in the Timeline, and of one section in the Timeline List', async ({
    page,
  }) => {
    await setUp(page)
    const video = blocks(page, 'Video track')
    const ids = await video.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.id ?? ''))
    await video.nth(0).click()
    await video.nth(2).click({ modifiers: ['Shift'] })
    expect(await selectedIds(page)).toEqual({ blocks: [...ids].sort(), rows: [...ids].sort() })

    // In the list: the anchor is still the first entry, so Shift-click on
    // the second row narrows the run to the first two.
    const sequenceRows = rowsOf(page, 'Sequence')
    await sequenceRows.nth(1).locator(':scope > .timeline-entry-main .timeline-name').click({ modifiers: ['Shift'] })
    expect(await selectedIds(page)).toEqual({ blocks: ids.slice(0, 2).sort(), rows: ids.slice(0, 2).sort() })
    // Shift-press does not leave the page's text selected across the rows.
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')

    // A Shift-click in another section, away from the anchor's, selects that row alone.
    await rowsOf(page, 'Text overlays').nth(1).locator(':scope > .audio-track-strip').click({ modifiers: ['Shift'] })
    await expect(selectedRows(page)).toHaveCount(1)
    await expect(selectedBlocks(page)).toHaveCount(1)
  })
})
