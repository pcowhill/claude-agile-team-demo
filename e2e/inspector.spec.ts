import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { confirmDisableIfAsked } from './pluginConfirm'
import { chooseEffect, chooseRowAction } from './timelineRowMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * The Inspector panel (#1140, step 5 of the customer's #1135), part 1:
 * the panel, its opening routes, and a sequence entry's settings in
 * collapsible groups. The controls are the Timeline List row's own, so an
 * edit in either is the same edit.
 *
 * Populated as the layout rules ask (#549): two video clips, a still and a
 * color slate on the sequence.
 */

const CLIP = 'trim-clip.webm'
const STILL = 'still.png'
const FIRST = `${CLIP} at position 1`

const inspector = (page: Page) => page.getByRole('region', { name: 'Inspector', exact: true })
const list = (page: Page) => page.getByRole('region', { name: 'Timeline List', exact: true })
const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const viewMenu = (page: Page) => page.getByRole('menu', { name: 'View menu' })

/** The names of the Inspector's groups, in order, with whether each is open. */
async function groupsOf(page: Page): Promise<string[]> {
  return await inspector(page)
    .locator('.inspector-group > .timeline-picture-summary > .timeline-disclosure')
    .evaluateAll((buttons) =>
      buttons.map((button) => `${button.textContent?.replace(/[▾▸]/g, '').trim()} ${button.getAttribute('aria-expanded') === 'true' ? 'open' : 'closed'}`),
    )
}

const groupToggle = (page: Page, name: string): Locator =>
  inspector(page).getByRole('group', { name, exact: true }).locator('> .timeline-picture-summary > .timeline-disclosure')

async function viewPanel(page: Page, title: string) {
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await viewMenu(page).getByRole('menuitemcheckbox', { name: title, exact: true }).click()
  await expect(viewMenu(page)).toHaveCount(0)
}

/** A plain grey still, 640×360. */
async function makeStill(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 360
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#888'
    ctx.fillRect(0, 0, 640, 360)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(base64, 'base64')
}

async function setUp(page: Page, viewport = { width: 1280, height: 900 }) {
  await page.setViewportSize(viewport)
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
    { name: STILL, mimeType: 'image/png', buffer: await makeStill(page) },
  ])
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${STILL} to timeline` }).click()
  await chooseFromAddMenu(page, ADD_SLATE)
  await expect(list(page).getByRole('list', { name: 'Sequence', exact: true }).locator(':scope > li')).toHaveCount(4)
}

/** Selects a sequence entry from the Timeline List, by a click on its name. */
async function selectRow(page: Page, index: number) {
  await list(page)
    .getByRole('list', { name: 'Sequence', exact: true })
    .locator(':scope > li')
    .nth(index)
    .locator(':scope > .timeline-entry-main .timeline-name')
    .click()
}

test.describe('the Inspector (#1140)', () => {
  test('a click leaves it closed, a double-click on a block opens it, and so does Properties; with nothing selected it says so', async ({
    page,
  }) => {
    await setUp(page)
    await viewPanel(page, 'Timeline')
    await expect(timeline(page)).toBeVisible()
    await expect(inspector(page)).toHaveCount(0)

    // Selecting does not open it (#1135).
    const firstBlock = timeline(page).locator('.tt-block-video').first()
    await firstBlock.click()
    await expect(firstBlock).toHaveAttribute('aria-current', 'true')
    await expect(inspector(page)).toHaveCount(0)

    // A double-click does, on the element double-clicked.
    const stillBlock = timeline(page).locator('.tt-block-image')
    await stillBlock.dblclick()
    await expect(inspector(page)).toBeVisible()
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${STILL}Still`)
    await expect(stillBlock).toHaveAttribute('aria-current', 'true')

    // Closed again, Properties in a row's ⋯ opens it on that row.
    await page.getByRole('button', { name: 'Close Inspector panel' }).click()
    await expect(inspector(page)).toHaveCount(0)
    await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
    await chooseRowAction(page, 'Color slate at position 4', 'Properties')
    await expect(inspector(page)).toBeVisible()
    await expect(inspector(page).locator('.inspector-heading')).toHaveText('Color slateColor slate')

    // Escape in the list clears the selection, and the Inspector says what
    // to do instead of showing nothing.
    await list(page).getByRole('button', { name: 'More actions for Color slate at position 4' }).focus()
    await page.keyboard.press('Escape')
    await expect(inspector(page)).toContainText(
      'Select an element in the Timeline or the Timeline List to see its settings.',
    )
    await expect(inspector(page).locator('.inspector-group')).toHaveCount(0)
  })

  test("a video clip's groups; an edit there is the row's edit, and Undo restores both", async ({ page }, testInfo) => {
    await setUp(page)
    await viewPanel(page, 'Inspector')
    await expect(inspector(page)).toContainText('Select an element')
    await selectRow(page, 0)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${CLIP}Video clip`)
    // Its groups, in the row's order. Picture starts closed, as in the row.
    expect(await groupsOf(page)).toEqual([
      'Timing open',
      'Audio open',
      'Picture closed',
      'Effects open',
      'Transition open',
    ])

    // Volume, typed in the Inspector, is the row's Volume at once.
    const name = new RegExp(`^Volume of ${CLIP.replace('.', '\\.')} at position 1 `)
    const inInspector = inspector(page).getByRole('spinbutton', { name })
    const inList = list(page).getByRole('spinbutton', { name })
    await expect(inList).toHaveValue('1')
    await inInspector.fill('0.5')
    await inInspector.press('Enter')
    await expect(inList).toHaveValue('0.5')
    await expect(inInspector).toHaveValue('0.5')
    // One undo step, for both.
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(inList).toHaveValue('1')
    await expect(inInspector).toHaveValue('1')

    // And the other way: a Mute ticked in the row shows in the Inspector.
    await list(page).getByRole('checkbox', { name: `Mute ${FIRST}` }).check()
    await expect(inspector(page).getByRole('checkbox', { name: `Mute ${FIRST}` })).toBeChecked()

    // Picture opened shows the row's picture controls.
    await groupToggle(page, 'Picture').click()
    await expect(inspector(page).getByRole('group', { name: 'Picture', exact: true })).toContainText('brightness')
    await page.screenshot({ path: testInfo.outputPath('inspector-video-clip.png') })

    // A still: no audio and no remapping, and a slate has no picture group.
    await selectRow(page, 2)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${STILL}Still`)
    expect(await groupsOf(page)).toEqual(['Timing open', 'Picture open', 'Effects open', 'Transition open'])
    await selectRow(page, 3)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText('Color slateColor slate')
    expect(await groupsOf(page)).toEqual(['Timing open', 'Effects open'])
  })

  test('a group closed stays closed for that kind of element, across elements and across closing the panel', async ({
    page,
  }) => {
    await setUp(page)
    await viewPanel(page, 'Inspector')
    await selectRow(page, 0)
    await groupToggle(page, 'Audio').click()
    await expect(groupToggle(page, 'Audio')).toHaveAttribute('aria-expanded', 'false')
    await expect(inspector(page).getByRole('spinbutton', { name: /^Volume of/ })).toHaveCount(0)

    // Another clip: Audio is still closed.
    await selectRow(page, 1)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${CLIP}Video clip`)
    await expect(groupToggle(page, 'Audio')).toHaveAttribute('aria-expanded', 'false')

    // Closed and reopened, the panel remembers it.
    await page.getByRole('button', { name: 'Close Inspector panel' }).click()
    await viewPanel(page, 'Inspector')
    await expect(groupToggle(page, 'Audio')).toHaveAttribute('aria-expanded', 'false')
    await expect(groupToggle(page, 'Timing')).toHaveAttribute('aria-expanded', 'true')
  })

  test('with the Visual effects plugin disabled, a picture effect shows in the Inspector as the row shows it', async ({
    page,
  }) => {
    await setUp(page)
    await chooseFromFileMenu(page, 'Plugins…')
    const dialog = page.getByRole('dialog', { name: 'Plugins' })
    await page.getByRole('button', { name: 'Enable Visual effects' }).click()
    await expect(page.getByRole('button', { name: 'Disable Visual effects' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await chooseEffect(page, FIRST, 'Vignette')
    await viewPanel(page, 'Inspector')
    await selectRow(page, 0)
    const rowInList = list(page).getByTestId('picture-effect-row')
    const rowInInspector = inspector(page).getByTestId('picture-effect-row')
    // The same row, field for field: its rendered text in each panel.
    await expect.poll(() => rowInInspector.innerText()).toBe(await rowInList.innerText())

    await chooseFromFileMenu(page, 'Plugins…')
    await page.getByRole('button', { name: 'Disable Visual effects' }).click()
    await confirmDisableIfAsked(page, 'Visual effects')
    await expect(page.getByRole('button', { name: 'Enable Visual effects' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(rowInList).toContainText('vignette 1 (unavailable) from')
    await expect(rowInInspector).toContainText('vignette 1 (unavailable) from')
    await expect.poll(() => rowInInspector.innerText()).toBe(await rowInList.innerText())
  })

  test("at 360 px of panel width a video clip's groups fit, with no horizontal scroll", async ({ page }, testInfo) => {
    // A narrow window stacks the panels at full width, so the Inspector is
    // the window's width: 360 px.
    await setUp(page, { width: 360, height: 800 })
    await chooseEffect(page, FIRST, 'Zoom')
    await viewPanel(page, 'Inspector')
    await selectRow(page, 0)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${CLIP}Video clip`)
    await groupToggle(page, 'Picture').click()
    const section = inspector(page)
    const { width, scrollWidth, clientWidth } = await section.evaluate((element) => ({
      width: element.getBoundingClientRect().width,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }))
    expect(Math.round(width), 'the Inspector is 360 px wide').toBe(360)
    // No horizontal scroll inside the panel. 1 px for a sub-pixel content
    // edge, as `expectNoHorizontalScroll` allows.
    expect(scrollWidth, 'the Inspector scrolls sideways').toBeLessThanOrEqual(clientWidth + 1)
    // Every group, and every control in it, lies inside the panel's width.
    const outside = await section.evaluate((element) => {
      const box = element.getBoundingClientRect()
      return Array.from(element.querySelectorAll('.inspector-group, .inspector-group input, .inspector-group button, .inspector-group select'))
        .map((each) => ({ each, rect: each.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width > 0 && (rect.left < box.left - 0.5 || rect.right > box.right + 0.5))
        .map(({ each, rect }) => `${each.getAttribute('aria-label') ?? each.className} ${rect.left}–${rect.right}`)
    })
    expect(outside, `outside the panel's ${width}px`).toEqual([])
    await page.screenshot({ path: testInfo.outputPath('inspector-360.png'), fullPage: false })
  })
})
