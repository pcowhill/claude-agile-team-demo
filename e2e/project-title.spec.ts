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

/**
 * The text's centre measured against the title's: a glyph's ink starts and
 * ends up to a pixel inside its advance box, on each side, and the two
 * boxes round to whole pixels differently, so 2px rather than `TOLERANCE`.
 * Measured in a session's Chromium: 0.5px and 0px off with the text
 * centred, and 142.5px (1280 px) and 47.2px (360 px) left-aligned (#1283).
 */
const TEXT_CENTRE_TOLERANCE = 2

/**
 * The horizontal centre, in page pixels, of the text drawn in the rename
 * field, read from the pixels of its content box: an input exposes no box
 * for its text, so its ink is the only measure of where the text sits. A
 * pixel counts as text when it differs from the box's top-left pixel, its
 * background, by more than a faint anti-aliased edge would.
 */
async function fieldTextCentre(page: Page): Promise<number> {
  const field = page.getByRole('textbox', { name: 'Project title' })
  const content = await field.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const left = rect.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)
    const right = rect.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
    const top = rect.top + parseFloat(style.borderTopWidth)
    const bottom = rect.bottom - parseFloat(style.borderBottomWidth)
    return { x: left, y: top, width: right - left, height: bottom - top }
  })
  const png = (await page.screenshot({ clip: content })).toString('base64')
  return page.evaluate(
    async ({ png, content }) => {
      const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height)
      let first = Infinity
      let last = -Infinity
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const at = (y * width + x) * 4
          const difference =
            Math.abs(data[at] - data[0]) + Math.abs(data[at + 1] - data[1]) + Math.abs(data[at + 2] - data[2])
          if (difference > 96) {
            first = Math.min(first, x)
            last = Math.max(last, x)
          }
        }
      }
      // No ink at all: NaN, which the caller's comparison rejects and polls on.
      if (last < first) return NaN
      const scale = width / content.width
      return content.x + (first + last + 1) / 2 / scale
    },
    { png, content },
  )
}

/** A title whose glyphs reach below the baseline: j, p, q, g and y (#1298, from the customer's #1296). */
const DESCENDERS = 'Jumping pigs quietly'

/**
 * The first and last rows of the rename field's content box that hold the
 * text's ink, and the box's height, in the screenshot's pixels: an input
 * exposes no box for its text, so its ink is the measure, as in
 * `fieldTextCentre` above. `null` with no ink yet.
 */
async function fieldInkRows(page: Page): Promise<{ first: number; last: number; height: number } | null> {
  const field = page.getByRole('textbox', { name: 'Project title' })
  const content = await field.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const left = rect.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)
    const right = rect.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
    const top = rect.top + parseFloat(style.borderTopWidth)
    const bottom = rect.bottom - parseFloat(style.borderBottomWidth)
    return { x: left, y: top, width: right - left, height: bottom - top }
  })
  const png = (await page.screenshot({ clip: content })).toString('base64')
  return page.evaluate(async (png) => {
    const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    // The background is the box's commonest colour: a corner pixel can be
    // the rounded border's anti-aliased edge.
    const counts = new Map<number, number>()
    for (let at = 0; at < data.length; at += 4) {
      const key = (data[at] << 16) | (data[at + 1] << 8) | data[at + 2]
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const background = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
    const [r, g, b] = [(background >> 16) & 255, (background >> 8) & 255, background & 255]
    let first = Infinity
    let last = -Infinity
    // A few pixels in from each side, clear of the border's rounded corners.
    for (let y = 0; y < height; y++) {
      for (let x = 4; x < width - 4; x++) {
        const at = (y * width + x) * 4
        const difference = Math.abs(data[at] - r) + Math.abs(data[at + 1] - g) + Math.abs(data[at + 2] - b)
        if (difference > 96) {
          first = Math.min(first, y)
          last = Math.max(last, y)
        }
      }
    }
    return last < first ? null : { first, last, height }
  }, png)
}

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

  for (const [width, height] of [
    [1280, 720],
    [360, 640],
  ] as const) {
    test(`at ${width}×${height} renaming keeps the text centred where the title was (#1283)`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('./')
      await populate(page)
      await rename(page, 'Trip')
      const before = await page
        .locator('.project-title-text')
        .evaluate((element) => {
          const rect = element.getBoundingClientRect()
          return (rect.left + rect.right) / 2
        })

      await title(page).click()
      const field = page.getByRole('textbox', { name: 'Project title' })
      await expect(field).toBeFocused()
      // Collapse the selection the field opens with, and hide the caret, so
      // the only pixels in the field's content box that differ from its
      // background are the text's.
      await field.press('End')
      await page.addStyleTag({ content: '.project-title-editing .clip-name-field { caret-color: transparent }' })
      const where = `${width}×${height}`
      await expect
        .poll(async () => Math.abs((await fieldTextCentre(page)) - before), {
          message: `${where}: the field's text centre against the title's (${before})`,
        })
        .toBeLessThanOrEqual(TEXT_CENTRE_TOLERANCE)
      await field.press('Escape')
      await expect(title(page)).toHaveText('Trip')
    })
  }

  for (const [width, height] of [
    [1280, 720],
    [360, 640],
  ] as const) {
    test(`at ${width}×${height} the title shows its descenders whole, shown and while renaming (#1298)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await page.goto('./')
      await populate(page)
      await rename(page, DESCENDERS)
      const where = `${width}×${height}`

      // Shown: the text's content area (its ascent to its descent, which
      // is what a Range's box measures) lies inside the box that clips it
      // for the "…". Before #1298 the box was the font size tall, 15 px,
      // and the text's area overhung it by 2 px at the bottom and the top
      // (Chromium), so the box cut off j, p, q and g. 0.5 px for
      // sub-pixel edges.
      const fit = await page.locator('.project-title-text').evaluate((span) => {
        const range = document.createRange()
        range.selectNodeContents(span)
        const text = range.getBoundingClientRect()
        const box = span.getBoundingClientRect()
        return { textTop: text.top, textBottom: text.bottom, boxTop: box.top, boxBottom: box.bottom }
      })
      const said = (what: string) => `${where}: ${what} ${JSON.stringify(fit)}`
      expect(fit.textBottom, said("the text's bottom inside its box")).toBeLessThanOrEqual(fit.boxBottom + 0.5)
      expect(fit.textTop, said("the text's top inside its box")).toBeGreaterThanOrEqual(fit.boxTop - 0.5)
      await test.info().attach(`title at ${where}`, {
        body: await page.locator('.app-header').screenshot(),
        contentType: 'image/png',
      })

      // Renaming: the field draws the same height of ink as the same field
      // made too tall to cut anything, so it cuts nothing off. (Its ink
      // reaches the last row inside its border, 16 rows in a 20-row box in
      // Chromium, which is why nothing less direct would do.) The caret is
      // hidden and the selection collapsed, as in the centring test above,
      // so only the text's pixels differ from the background.
      await title(page).click()
      const field = page.getByRole('textbox', { name: 'Project title' })
      await expect(field).toBeFocused()
      await field.press('End')
      await page.addStyleTag({ content: '.project-title-editing .clip-name-field { caret-color: transparent }' })
      let inField = 0
      await expect
        .poll(async () => {
          const rows = await fieldInkRows(page)
          inField = rows === null ? 0 : rows.last - rows.first + 1
          return inField
        })
        .toBeGreaterThan(0)
      await page.addStyleTag({ content: '.project-title-editing .clip-name-field { height: 3rem }' })
      await expect
        .poll(async () => {
          const rows = await fieldInkRows(page)
          return rows === null ? 0 : rows.last - rows.first + 1
        }, { message: `${where}: the rename field's ink, ${inField} rows, against a field too tall to cut it` })
        .toBe(inField)
      await field.press('Escape')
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
