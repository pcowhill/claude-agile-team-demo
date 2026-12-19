import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll } from './layout'
import { sineWav } from './sineWav'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page

/**
 * The project's title in the header (#1256, from the customer's #1249,
 * design approved on #1252): *Untitled project* in a faded grey at the
 * header's centre, a click to rename, white once named, and a long title
 * cut short with "…" rather than pushing the menus off the bar.
 *
 * The layout is measured on a populated library (`development.md`), as
 * `app-header.spec.ts` measures the header it sits in.
 */

const title = (page: Page) => page.locator('.project-title-button')

/** A long title: wider than the room the header has for it at 1280 px. */
const LONG_TITLE =
  'Hawaii Vacation 2025 — the whole family, Maui and the Big Island, two weeks of beaches, volcanoes and snorkelling'

/** A few tiny WAVs in the library, so the panels below hold something. */
async function populate(page: Page) {
  await page.getByTestId('clip-file-input').setInputFiles(
    Array.from({ length: 6 }, (_, i) => ({
      name: `clip-${i + 1}.wav`,
      mimeType: 'audio/wav',
      buffer: sineWav(0.2),
    })),
  )
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(6)
}

async function rename(page: Page, to: string) {
  await title(page).click()
  const field = page.getByRole('textbox', { name: 'Project title' })
  await field.fill(to)
  await field.press('Enter')
  await expect(title(page)).toHaveText(to)
}

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** The header, the title and the header's other buttons, from one page read. */
async function headerGeometry(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element): Box => {
      const rect = element.getBoundingClientRect()
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
    }
    const header = document.querySelector('.app-header')!
    const text = header.querySelector('.project-title-text') as HTMLElement
    return {
      viewportWidth: document.documentElement.clientWidth,
      header: box(header),
      brand: box(header.querySelector('.app-brand')!),
      title: box(header.querySelector('.project-title-button')!),
      // Cut short: the text is wider than the box that shows it.
      textCut: text.scrollWidth > text.clientWidth,
      controls: [...header.querySelectorAll('.project-controls button')].map(box),
    }
  })
}

/** 1px for sub-pixel edges, as `e2e/layout.ts` allows. */
const TOLERANCE = 1

test.describe('the project title in the header (#1256)', () => {
  test('reads Untitled project in a faded grey; mouse-over hints at renaming; once named it is white', async ({
    page,
  }) => {
    await page.goto('./')
    await expect(title(page)).toHaveText('Untitled project')
    await expect(title(page)).toHaveAttribute('title', 'Rename project')
    const style = () =>
      title(page).evaluate((element) => {
        const computed = getComputedStyle(element)
        return { color: computed.color, border: computed.borderTopColor, cursor: computed.cursor }
      })
    const untitled = await style()
    expect(untitled.color).toBe('rgb(133, 133, 133)')
    expect(untitled.border).toBe('rgba(0, 0, 0, 0)')
    expect(untitled.cursor).toBe('text')

    await title(page).hover()
    await expect.poll(style).toMatchObject({ color: 'rgb(168, 168, 168)', border: 'rgb(85, 85, 85)' })

    await rename(page, 'Hawaii Vacation 2025')
    // Enter gives focus back to the title, which shows it brightened, as a
    // hover does.
    await expect(title(page)).toBeFocused()
    await expect.poll(async () => (await style()).color).toBe('rgb(255, 255, 255)')
    // Away from the pointer and the focus: the header's own text colour
    // (index.css), white at 87%.
    await page.getByRole('heading', { level: 1 }).click()
    await page.mouse.move(0, 400)
    await expect.poll(async () => (await style()).color).toBe('rgba(255, 255, 255, 0.87)')
    await expect(page.getByRole('button', { name: 'Save (unsaved changes)' })).toBeVisible()
  })

  for (const [width, height, maxHeight] of [
    [1280, 720, 40],
    [360, 640, 72],
  ] as const) {
    test(`at ${width}×${height} a long title is cut short with "…" inside the header, and the menus stay on screen`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await page.goto('./')
      await populate(page)
      await rename(page, LONG_TITLE)
      await expect(title(page)).toHaveAttribute('title', `${LONG_TITLE} — Rename project`)

      const where = `${width}×${height}`
      const geometry = await headerGeometry(page)
      const said = (what: string) => `${where}: ${what} ${JSON.stringify(geometry)}`
      expect(geometry.textCut, said('the long title is cut short')).toBe(true)
      expect(geometry.title.left, said('title right of the brand')).toBeGreaterThanOrEqual(
        geometry.brand.right - TOLERANCE,
      )
      expect(geometry.title.right, said('title inside the window')).toBeLessThanOrEqual(
        geometry.viewportWidth + TOLERANCE,
      )
      expect(geometry.title.top, said('title inside the header')).toBeGreaterThanOrEqual(
        geometry.header.top - TOLERANCE,
      )
      expect(geometry.title.bottom, said('title inside the header')).toBeLessThanOrEqual(
        geometry.header.bottom + TOLERANCE,
      )
      expect(geometry.controls.length, said("the header's menus")).toBeGreaterThanOrEqual(4)
      for (const [index, button] of geometry.controls.entries()) {
        expect(button.right, said(`menu button ${index} on screen`)).toBeLessThanOrEqual(
          geometry.viewportWidth + TOLERANCE,
        )
        expect(button.bottom, said(`menu button ${index} inside the header`)).toBeLessThanOrEqual(
          geometry.header.bottom + TOLERANCE,
        )
      }
      // No taller than the header was without a title (app-header.spec.ts).
      expect(geometry.header.bottom - geometry.header.top, said('header height')).toBeLessThanOrEqual(maxHeight)
      await expectNoHorizontalScroll(page, where)
    })
  }

  test('the title comes back with Restore after a reload', async ({ page }) => {
    await page.goto('./')
    await chooseFromAddMenu(page, ADD_SLATE)
    await rename(page, 'Trip')
    // The debounced snapshot lands with the title in it.
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const db = await new Promise<IDBDatabase | null>((resolve) => {
              const request = indexedDB.open('bvep-autosave')
              request.onsuccess = () => resolve(request.result)
              request.onerror = () => resolve(null)
            })
            if (db === null || !db.objectStoreNames.contains('structure')) return false
            try {
              const structure = await new Promise<unknown>((resolve, reject) => {
                const request = db.transaction('structure', 'readonly').objectStore('structure').get('current')
                request.onsuccess = () => resolve(request.result)
                request.onerror = () => reject(request.error)
              })
              if (!(structure instanceof Uint8Array || structure instanceof ArrayBuffer)) return false
              const text = await new Response(
                new Blob([structure as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip')),
              ).text()
              return text.includes('"title":"Trip"')
            } finally {
              db.close()
            }
          }),
        { timeout: 20_000 },
      )
      .toBe(true)

    await page.reload()
    await expect(title(page)).toHaveText('Untitled project')
    await page.getByRole('button', { name: 'Restore' }).click()
    await expect(title(page)).toHaveText('Trip')
  })
})
