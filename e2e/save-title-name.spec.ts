import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * The name Save As… suggests comes from the project title (#1257, from the
 * customer's #1249, design #1252): *Hawaii Vacation 2025.bvep* rather than
 * *project.bvep*, on both write paths. Media-free, on a colour slate, so
 * the save is small.
 */

async function titledSlate(page: Page, title: string) {
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  await page.locator('.project-title-button').click()
  const field = page.getByRole('textbox', { name: 'Project title' })
  await field.fill(title)
  await field.press('Enter')
  await expect(page.locator('.project-title-button')).toHaveText(title)
}

async function saveAsReferences(page: Page) {
  await chooseFromFileMenu(page, 'Save As…')
  const modeDialog = page.getByRole('dialog', { name: 'Save project' })
  await modeDialog.getByRole('radio', { name: 'Store references only' }).check()
  await modeDialog.getByRole('button', { name: 'Save…' }).click()
}

test('on the download path, Save As… downloads the project under its title (#1257)', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await titledSlate(page, 'Hawaii Vacation 2025')
  const download = page.waitForEvent('download')
  await saveAsReferences(page)
  expect((await download).suggestedFilename()).toBe('Hawaii Vacation 2025.bvep')
  await expect(page.getByText('Saved as Hawaii Vacation 2025.bvep')).toBeVisible()
})

test('with the File System Access picker, Save As… suggests the title, unsafe characters left out (#1257)', async ({
  page,
}) => {
  // The picker stubbed at the browser-API boundary, recording the name it
  // was asked to suggest.
  await page.addInitScript(() => {
    const suggested: string[] = []
    ;(window as unknown as { __suggested: string[] }).__suggested = suggested
    ;(window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = (options: {
      suggestedName: string
    }) => {
      suggested.push(options.suggestedName)
      return Promise.resolve({
        name: options.suggestedName,
        createWritable: () =>
          Promise.resolve({ write: () => Promise.resolve(), close: () => Promise.resolve() }),
      })
    }
  })
  await titledSlate(page, 'Trip: Maui / Oahu?')
  await saveAsReferences(page)
  await expect(page.getByText('Saved as Trip Maui Oahu.bvep')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __suggested: string[] }).__suggested)).toEqual([
    'Trip Maui Oahu.bvep',
  ])
})
