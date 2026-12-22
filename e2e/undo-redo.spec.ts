import { expect, test } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { expectNoHorizontalScroll } from './layout'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * Undo/redo over timeline edits (#189): toolbar buttons and keyboard
 * shortcuts, exercised media-free with slates so the spec stays fast.
 */

test('toolbar undo/redo walk real edits back and forward', async ({ page }) => {
  await page.goto('./')

  const undo = page.getByRole('button', { name: 'Undo last timeline edit' })
  const redo = page.getByRole('button', { name: 'Redo timeline edit' })
  await expect(undo).toBeDisabled()
  await expect(redo).toBeDisabled()

  // Two edits: add a slate, then lengthen it to 8 s.
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', {
    name: 'Duration of Color slate at position 1 in seconds',
  })
  await duration.fill('8')
  await duration.blur()
  await expect(page.getByTestId('timeline-total')).toHaveText('0:08')

  // Undo the duration edit (one committed field edit = one step)…
  await undo.click()
  await expect(page.getByTestId('timeline-total')).toHaveText('0:05')
  // …then the add itself.
  await undo.click()
  await expect(page.getByRole('list', { name: 'Sequence' })).not.toBeAttached()
  await expect(undo).toBeDisabled()

  // Redo both, landing exactly where the edits left off.
  await redo.click()
  await redo.click()
  await expect(page.getByTestId('timeline-total')).toHaveText('0:08')
  await expect(redo).toBeDisabled()
})

test('the undo chord waits while a dialog is open, and works again once it closes (#559)', async ({
  page,
}) => {
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  const sequence = page.getByRole('list', { name: 'Sequence' })
  await expect(sequence).toBeAttached()

  // The export dialog is modal (#203), and the transport keys already wait
  // behind it; the undo chord now does too, so a dialog describes the
  // project it opened on for as long as it is open. "Nothing happened" is
  // not something a retrying assertion can wait for, so the Escape that
  // follows is the commit that is waited on: keydowns are handled in
  // order, and once the dialog has gone any undo the chord had caused
  // would have rendered as well — the sequence is read from that render.
  await page.getByRole('button', { name: 'Export Project…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export project' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(sequence).toBeAttached()

  // With the dialog closed the same chord undoes the add.
  await page.keyboard.press('Control+z')
  await expect(sequence).not.toBeAttached()
})

test.describe('Undo and Redo in the header (#1378)', () => {
  type Page = import('@playwright/test').Page
  const headerUndo = (page: Page) => page.locator('.app-header').getByRole('button', { name: 'Undo', exact: true })
  const headerRedo = (page: Page) => page.locator('.app-header').getByRole('button', { name: 'Redo', exact: true })

  // A new browser's layout: the Timeline List is a tab behind the Timeline.
  test.use({ storageState: FRESH_PROFILE })

  test('with the Timeline List closed they take back and bring back an edit made in the Timeline', async ({ page }) => {
    await page.goto('./')
    await expect(page.getByRole('button', { name: 'Undo last timeline edit' })).toBeHidden()
    await expect(headerUndo(page)).toBeVisible()
    await expect(headerUndo(page)).toBeDisabled()
    await expect(headerRedo(page)).toBeDisabled()

    await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
    await chooseFromAddMenu(page, ADD_SLATE)
    await page.getByRole('button', { name: 'Close Timeline List panel' }).click()
    await expect(page.getByRole('button', { name: 'Undo last timeline edit' })).toHaveCount(0)
    await expect(headerRedo(page)).toBeDisabled()

    const blocks = page.locator('.track-timeline .tt-block')
    await expect(blocks).toHaveCount(1)
    await blocks.click()
    await page.keyboard.press('Delete')
    await expect(blocks).toHaveCount(0)

    // The removal, then the add; each button greys out at its own end.
    await headerUndo(page).click()
    await expect(blocks).toHaveCount(1)
    await expect(headerRedo(page)).toBeEnabled()
    await headerUndo(page).click()
    await expect(blocks).toHaveCount(0)
    await expect(headerUndo(page)).toBeDisabled()

    await headerRedo(page).click()
    await expect(blocks).toHaveCount(1)
    await headerRedo(page).click()
    await expect(blocks).toHaveCount(0)
    await expect(headerRedo(page)).toBeDisabled()
    await expect(headerUndo(page)).toBeEnabled()
  })

  test('an open dialog covers them', async ({ page }) => {
    await page.goto('./')
    await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
    await chooseFromAddMenu(page, ADD_SLATE)
    const onTop = () =>
      headerUndo(page).evaluate((button) => {
        const { left, top, width, height } = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(left + width / 2, top + height / 2))
      })
    await expect.poll(onTop).toBe(true)
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await expect(page.getByRole('dialog', { name: 'Export project' })).toBeVisible()
    expect(await onTop()).toBe(false)
  })

  test('with a title and unsaved changes the header is one row from 1280 px up, two at 360 px, and never scrolls sideways', async ({
    page,
  }) => {
    await page.goto('./')
    await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
    await chooseFromAddMenu(page, ADD_SLATE)
    await page.locator('.project-title-button').click()
    await page.getByRole('textbox', { name: 'Project title' }).fill('Hawaii Vacation 2025')
    await page.keyboard.press('Enter')
    await expect(page.locator('.project-dirty')).toBeVisible()

    for (const [width, tallest] of [
      [1440, 40],
      [1280, 40],
      [1024, 72],
      [800, 72],
      [600, 72],
      [480, 72],
      [420, 72],
      [390, 72],
      [360, 72],
    ] as const) {
      await page.setViewportSize({ width, height: 720 })
      const header = await page.evaluate(() => {
        const box = (element: Element) => element.getBoundingClientRect()
        return {
          height: box(document.querySelector('.app-header')!).height,
          right: Math.max(...[...document.querySelectorAll('.app-header button')].map((button) => box(button).right)),
        }
      })
      expect(header.height, `${width}px: header height`).toBeLessThanOrEqual(tallest)
      expect(header.right, `${width}px: the last button's right edge`).toBeLessThanOrEqual(width)
      await expectNoHorizontalScroll(page, `${width}px`)
    }
  })
})

test('keyboard shortcuts undo a confirmed removal and redo it', async ({ page }) => {
  await page.goto('./')

  await chooseFromAddMenu(page, ADD_SLATE)
  await expect(page.getByRole('list', { name: 'Sequence' })).toBeAttached()

  // Remove the slate through the confirmation dialog (#178).
  await page
    .getByRole('button', { name: 'Remove Color slate at position 1 from timeline' })
    .click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByRole('list', { name: 'Sequence' })).not.toBeAttached()

  // Ctrl+Z brings the slate back; Ctrl+Shift+Z removes it again.
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('list', { name: 'Sequence' })).toBeAttached()
  await page.keyboard.press('Control+Shift+z')
  await expect(page.getByRole('list', { name: 'Sequence' })).not.toBeAttached()
})
