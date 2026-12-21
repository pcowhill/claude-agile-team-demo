import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoWrap, expectWithin } from './layout'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page

/**
 * The Export dialog's File name field (#1258, from the customer's #1249,
 * design approved on #1252): filled in from the project's title, with the
 * format's extension beside it, and the file downloaded under that name.
 *
 * Media-free on a colour slate, so the project is populated (the dialog's
 * Range and Copy chapter list have a sequence to describe) without media.
 */

const TITLE = 'Hawaii Vacation 2025'

async function titledProject(page: Page) {
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  await page.locator('.project-title-button').click()
  const field = page.getByRole('textbox', { name: 'Project title' })
  await field.fill(TITLE)
  await field.press('Enter')
  await expect(page.locator('.project-title-button')).toHaveText(TITLE)
}

async function openExport(page: Page) {
  await page.getByRole('button', { name: 'Export Project…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export project' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** 1px for sub-pixel edges, as `e2e/layout.ts` allows. */
const TOLERANCE = 1

test.describe('the Export dialog’s File name (#1258)', () => {
  for (const [width, height] of [
    [1280, 720],
    [360, 640],
  ] as const) {
    test(`at ${width}×${height} the field, filled from the title, sits on one row with its extension inside the dialog`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await titledProject(page)
      const dialog = await openExport(page)
      const field = dialog.getByRole('textbox', { name: 'File name' })
      const extension = dialog.getByTestId('export-file-extension')
      await expect(field).toHaveValue(TITLE)
      await expect(extension).toHaveText('.webm')

      const where = `${width}×${height}`
      const dialogWidth = (await dialog.boundingBox())!.width
      // A long name scrolls inside its box: neither it nor the extension
      // leaves the dialog, and the dialog does not grow for it.
      await field.fill('A very long name for an export, much longer than the field is wide, '.repeat(3))
      // Measured where a user sees it, scrolled to: at 360×640 the dialog's
      // body scrolls, and the row sits below its fold until it is scrolled
      // into view. Focusing the field scrolls it there, but Firefox can apply
      // that scroll after fill() resolves: 3 of 120 attempts read the body
      // still at scrollTop 0 and the label 75 px below the dialog (#1294).
      // So the row is scrolled to here, rather than left to that timing.
      await dialog.locator('.export-file-name-row').scrollIntoViewIfNeeded()
      for (const [locator, what] of [
        [dialog.locator('.export-file-name-row label'), 'File name label'],
        [field, 'File name field'],
        [extension, 'extension'],
      ] as const) {
        await expectWithin(locator, dialog, { what: `${where}: ${what}` })
      }
      await expectNoWrap(extension, `${where}: extension`)
      await expectNoWrap(dialog.locator('.export-file-name-row label'), `${where}: File name label`)
      // The label, the field and the extension on one row, left to right,
      // all read from one layout.
      const row = await dialog.locator('.export-file-name-row').evaluate((element) => {
        const box = (selector: string) => {
          const rect = element.querySelector(selector)!.getBoundingClientRect()
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width }
        }
        return { label: box('label'), field: box('input'), extension: box('.export-file-extension') }
      })
      const said = (what: string) => `${where}: ${what} ${JSON.stringify(row)}`
      expect(row.field.left, said('field right of its label')).toBeGreaterThanOrEqual(row.label.right - TOLERANCE)
      expect(row.extension.left, said('extension right of the field')).toBeGreaterThanOrEqual(
        row.field.right - TOLERANCE,
      )
      const middle = (box: { top: number; bottom: number }) => (box.top + box.bottom) / 2
      expect(Math.abs(middle(row.extension) - middle(row.field)), said('extension on the field’s row')).toBeLessThanOrEqual(
        4,
      )
      expect(Math.abs(middle(row.label) - middle(row.field)), said('label on the field’s row')).toBeLessThanOrEqual(4)
      // Wide enough to read a name in, even at 360 px.
      expect(row.field.width, said('field width')).toBeGreaterThanOrEqual(96)
      expect((await dialog.boundingBox())!.width, said('dialog width')).toBeCloseTo(dialogWidth, 0)
      await expectNoHorizontalScroll(page, where)
    })
  }

  test('the extension follows the format, and the file downloads under the typed name', async ({ page }) => {
    test.setTimeout(60_000)
    await titledProject(page)
    const dialog = await openExport(page)
    const field = dialog.getByRole('textbox', { name: 'File name' })
    await field.fill('Maui: day 1')
    await dialog.getByRole('radio', { name: 'Audio only (MP3)' }).check()
    await expect(dialog.getByTestId('export-file-extension')).toHaveText('.mp3')
    await expect(field).toHaveValue('Maui: day 1')
    await dialog.getByRole('radio', { name: 'WebM', exact: true }).check()
    await expect(dialog.getByTestId('export-file-extension')).toHaveText('.webm')

    // One second of the slate, so the real-time export is short.
    await page.getByTestId('export-range-start').fill('0')
    await page.getByTestId('export-range-end').fill('1')
    await expect(page.getByTestId('export-range-error')).toHaveCount(0)
    const downloadPromise = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Export', exact: true }).click()
    const download = await downloadPromise
    // The colon is one no file system accepts, so it is left out.
    expect(download.suggestedFilename()).toBe('Maui day 1.webm')
    const exported = await readFile(await download.path())
    // A WebM opens with the EBML magic number.
    expect(exported.subarray(0, 4)).toEqual(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
  })
})
