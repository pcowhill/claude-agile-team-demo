import { expect, test } from '@playwright/test'
import { chooseFromFrameMenu } from './frameMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page

/**
 * Export through the Save window (#1259, from the customer's #1249, design
 * approved on #1252): in a browser with `showSaveFilePicker`, **Export**
 * opens the Save window first and writes the finished file to the handle
 * picked there; **Each chapter** asks for a folder once and writes each
 * chapter's file into it.
 *
 * No session can drive a native picker, and headless Chromium has its
 * pickers turned off for every spec (`e2e/noFilePickers.ts`), so this spec
 * puts stubs on `window` at the browser-API boundary, as `save.spec.ts`
 * does for the project save. The stubs record what they were asked and
 * keep what was written, so the test reads the exported bytes back out of
 * the page. Whether the real window starts in Downloads and then in the
 * folder used last is the customer's to check (#1259's customer-verifiable
 * criterion); here, the options that ask for it are checked.
 *
 * Media-free, on a colour slate trimmed short, because exports run in real
 * time.
 */

/** What the stubs saw: the options each picker got, and every file written. */
interface PickerLog {
  saveCalls: Record<string, unknown>[]
  folderCalls: Record<string, unknown>[]
  written: Record<string, number[]>
}

/**
 * Installs the stub pickers. `saveAs` is the name the stub Save window
 * returns (the user's own choice of name); `cancel` makes both windows
 * reject as a closed window does; `existing` pre-fills the stub folder.
 */
async function stubPickers(page: Page, setup: { saveAs?: string; cancel?: boolean; existing?: string[] }) {
  await page.addInitScript((setup) => {
    const log: PickerLog = { saveCalls: [], folderCalls: [], written: {} }
    ;(window as unknown as { __pickers: PickerLog }).__pickers = log
    const notFound = () => new DOMException('not found', 'NotFoundError')
    const fileHandle = (name: string) => ({
      kind: 'file',
      name,
      createWritable: async () => {
        const parts: Uint8Array[] = []
        return {
          write: async (data: Blob) => {
            parts.push(new Uint8Array(await data.arrayBuffer()))
          },
          close: async () => {
            log.written[name] = parts.flatMap((part) => Array.from(part))
          },
          abort: async () => {},
        }
      },
    })
    const w = window as unknown as Record<string, unknown>
    w.showSaveFilePicker = async (options: Record<string, unknown>) => {
      log.saveCalls.push(options)
      if (setup.cancel) throw new DOMException('The user aborted a request.', 'AbortError')
      return fileHandle(setup.saveAs ?? String(options.suggestedName))
    }
    w.showDirectoryPicker = async (options: Record<string, unknown>) => {
      log.folderCalls.push(options)
      if (setup.cancel) throw new DOMException('The user aborted a request.', 'AbortError')
      const names = new Set(setup.existing ?? [])
      return {
        kind: 'directory',
        name: 'Trips',
        getFileHandle: async (name: string, options?: { create?: boolean }) => {
          if (!names.has(name) && !options?.create) throw notFound()
          names.add(name)
          return fileHandle(name)
        },
      }
    }
  }, setup)
}

const pickerLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __pickers: PickerLog }).__pickers)

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Export project' })

/** A titled project: one 2 s slate, *Hawaii Vacation 2025*. */
async function titledProject(page: Page) {
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', { name: 'Duration of Color slate at position 1 in seconds' })
  await duration.fill('2')
  await duration.blur()
  await expect(page.getByTestId('timeline-total')).toHaveText('0:02')
  await page.locator('.project-title-button').click()
  const field = page.getByRole('textbox', { name: 'Project title' })
  await field.fill('Hawaii Vacation 2025')
  await field.press('Enter')
  await expect(page.locator('.project-title-button')).toHaveText('Hawaii Vacation 2025')
}

/** The EBML magic number every WebM file opens with. */
const EBML = [0x1a, 0x45, 0xdf, 0xa3]

test.describe('Export through the Save window (#1259)', () => {
  test('Export opens the Save window with the File name, and writes the file to the one picked', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await stubPickers(page, { saveAs: 'Maui beach.webm' })
    await titledProject(page)
    await page.getByRole('button', { name: 'Export Project…' }).click()
    let downloads = 0
    page.on('download', () => downloads++)
    await dialog(page).getByRole('button', { name: 'Export', exact: true }).click()
    // The dialog closes once the file is written, as it does on a download.
    await expect(dialog(page)).toHaveCount(0, { timeout: 30_000 })

    const log = await pickerLog(page)
    expect(log.saveCalls).toHaveLength(1)
    expect(log.saveCalls[0]).toMatchObject({
      suggestedName: 'Hawaii Vacation 2025.webm',
      id: 'export',
      startIn: 'downloads',
    })
    // The bytes reached the picked handle, under the user's own name.
    expect(Object.keys(log.written)).toEqual(['Maui beach.webm'])
    const bytes = log.written['Maui beach.webm']
    expect(bytes.length).toBeGreaterThan(1000)
    expect(bytes.slice(0, 4)).toEqual(EBML)
    expect(downloads).toBe(0)
  })

  test('closing the Save window starts no export and leaves the dialog as it was', async ({ page }) => {
    await stubPickers(page, { cancel: true })
    await titledProject(page)
    await page.getByRole('button', { name: 'Export Project…' }).click()
    const name = dialog(page).getByRole('textbox', { name: 'File name' })
    await name.fill('Kept name')
    await dialog(page).getByRole('button', { name: 'Export', exact: true }).click()
    await expect.poll(async () => (await pickerLog(page)).saveCalls.length).toBe(1)
    await expect(dialog(page)).toBeVisible()
    await expect(name).toHaveValue('Kept name')
    await expect(name).toBeEnabled()
    await expect(page.getByRole('progressbar')).toHaveCount(0)
    await expect(dialog(page).getByRole('alert')).toHaveCount(0)
    expect((await pickerLog(page)).written).toEqual({})
  })

  test('Each chapter asks for a folder once, and numbers a chapter file whose name is taken there', async ({
    page,
  }) => {
    test.setTimeout(90_000)
    await stubPickers(page, { existing: ['Hawaii Vacation 2025 - 01 Intro.webm'] })
    await titledProject(page)
    // A marker at 1 s: chapters Intro (0–1 s) and Beach (1–2 s).
    const slider = page.getByRole('slider', { name: 'Seek within sequence' })
    await expect(async () => {
      await slider.fill('1')
      expect(Number(await slider.inputValue())).toBeCloseTo(1, 3)
    }).toPass({ timeout: 15_000 })
    await chooseFromFrameMenu(page, 'preview-add-marker')
    const marker = page.getByRole('textbox', { name: /^Name of chapter marker at/ })
    await expect(marker).toBeFocused()
    await page.keyboard.type('Beach')
    await page.keyboard.press('Enter')
    await expect(marker).toHaveCount(0)

    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByTestId('export-scope-chapters').check()
    await dialog(page).getByRole('button', { name: 'Export', exact: true }).click()
    const results = page.getByTestId('export-chapter-results')
    await expect(results).toBeVisible({ timeout: 60_000 })
    // The completion list names each file as it was written.
    await expect(results).toContainText('Hawaii Vacation 2025 - 01 Intro (1).webm')
    await expect(results).toContainText('Hawaii Vacation 2025 - 02 Beach.webm')
    await expect(page.getByTestId('export-chapter-folder')).toHaveText('Saved in the folder “Trips”.')

    const log = await pickerLog(page)
    expect(log.saveCalls).toHaveLength(0)
    expect(log.folderCalls).toEqual([{ id: 'export', startIn: 'downloads', mode: 'readwrite' }])
    expect(Object.keys(log.written).sort()).toEqual([
      'Hawaii Vacation 2025 - 01 Intro (1).webm',
      'Hawaii Vacation 2025 - 02 Beach.webm',
    ])
    for (const bytes of Object.values(log.written)) expect(bytes.slice(0, 4)).toEqual(EBML)
  })
})
