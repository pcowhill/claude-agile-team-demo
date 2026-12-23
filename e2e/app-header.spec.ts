import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll } from './layout'
import { sineWav } from './sineWav'

type Page = import('@playwright/test').Page

/**
 * The compact header (#1114, from the customer's #1110): one row like VS
 * Code's title bar, with the logo and "Browser Video Editor" at the left
 * (one drawing since #1380, the customer's pick on #1379),
 * the header's menus and buttons at the right, no subtitle, and only as tall
 * as the buttons need. Before it the header was 92.2px at 1280×720 and
 * 145.8px at 360×640, around 24px buttons.
 *
 * Measured on a populated library (`development.md`): the header's own
 * content does not change with the project, but the window's horizontal
 * scroll does depend on the panels below it.
 */

interface Box {
  left: number
  right: number
  top: number
  bottom: number
  height: number
}

interface HeaderGeometry {
  header: Box
  title: Box
  buttons: Box[]
}

/** Every box from one page read, so they describe one layout. */
async function headerGeometry(page: Page): Promise<HeaderGeometry> {
  return page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect()
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, height: rect.height }
    }
    const header = document.querySelector('.app-header')!
    return {
      header: box(header),
      title: box(header.querySelector('h1 img')!),
      buttons: [...header.querySelectorAll('button')].map(box),
    }
  })
}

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

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto('./')
  // The logo and name are an image: measured before it loads, its box could
  // still be the size its attributes give it, but a broken src would show
  // the alt text.
  await expect
    .poll(() => page.locator('.app-wordmark').evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0)
  await populate(page)
}

/** 1px for sub-pixel edges, as `e2e/layout.ts` allows. */
const TOLERANCE = 1

function expectInsideHeader(geometry: HeaderGeometry, box: Box, what: string, where: string) {
  const said = `${where}: ${what} ${JSON.stringify(box)} in header ${JSON.stringify(geometry.header)}`
  expect(box.top, `${said}: top above the header`).toBeGreaterThanOrEqual(geometry.header.top - TOLERANCE)
  expect(box.bottom, `${said}: bottom below the header`).toBeLessThanOrEqual(geometry.header.bottom + TOLERANCE)
}

test.describe('compact header (#1114)', () => {
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
  ] as const) {
    test(`at ${width}×${height} the header is one row: the logo and name, then every button, all inside it`, async ({
      page,
    }) => {
      await open(page, width, height)
      const where = `${width}×${height}`
      const geometry = await headerGeometry(page)
      expect(geometry.buttons.length, `${where}: the header's buttons`).toBeGreaterThanOrEqual(4)

      for (const [index, button] of geometry.buttons.entries()) {
        expect(button.left, `${where}: button ${index} is right of the title`).toBeGreaterThanOrEqual(
          geometry.title.right - TOLERANCE,
        )
        expectInsideHeader(geometry, button, `button ${index}`, where)
        expect(button.height, `${where}: button ${index} keeps its 24px height`).toBeCloseTo(24, 0)
      }
      expectInsideHeader(geometry, geometry.title, 'title', where)

      // One row: the title and every button share a vertical band,
      // each crossing the header's middle line.
      const middle = (geometry.header.top + geometry.header.bottom) / 2
      for (const [what, box] of [
        ['title', geometry.title],
        ...geometry.buttons.map((button, index) => [`button ${index}`, button] as const),
      ] as const) {
        expect(box.top, `${where}: ${what} is on the header's one row`).toBeLessThan(middle)
        expect(box.bottom, `${where}: ${what} is on the header's one row`).toBeGreaterThan(middle)
      }

      // As tall as the 24px buttons and comfortable padding, no more (#1110).
      expect(geometry.header.height, `${where}: header height`).toBeLessThanOrEqual(37 + 0.5)
      await expectNoHorizontalScroll(page, where)
    })
  }

  test('at 360×640 the buttons wrap to one row under the title, at most 72px in all, and nothing scrolls sideways', async ({
    page,
  }) => {
    await open(page, 360, 640)
    const geometry = await headerGeometry(page)
    expect(geometry.header.height, `360×640: header height ${JSON.stringify(geometry.header)}`).toBeLessThanOrEqual(72)
    expectInsideHeader(geometry, geometry.title, 'title', '360×640')
    for (const [index, button] of geometry.buttons.entries()) {
      expectInsideHeader(geometry, button, `button ${index}`, '360×640')
    }
    await expectNoHorizontalScroll(page, '360×640')
  })

  test('from 1440 to 360 px wide the logo and name keep their shape inside the header, and nothing scrolls sideways (#1380)', async ({
    page,
  }) => {
    await open(page, 1440, 800)
    for (const width of [1440, 1280, 1024, 800, 640, 480, 414, 390, 360]) {
      await page.setViewportSize({ width, height: 800 })
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width)
      const where = `${width}×800`
      const { drawn, natural, header } = await page.locator('.app-wordmark').evaluate((image: HTMLImageElement) => {
        const box = image.getBoundingClientRect()
        const around = image.closest('.app-header')!.getBoundingClientRect()
        return {
          drawn: { left: box.left, right: box.right, width: box.width, height: box.height },
          natural: { width: image.naturalWidth, height: image.naturalHeight },
          header: { left: around.left, right: around.right },
        }
      })
      expect(drawn.height, `${where}: ${JSON.stringify(drawn)}`).toBeCloseTo(22, 0)
      // Neither squeezed nor stretched, to a pixel of width.
      expect(Math.abs(drawn.width - (22 * natural.width) / natural.height), `${where}: ${JSON.stringify(drawn)}`).toBeLessThan(1)
      expect(drawn.left, `${where}: the left edge`).toBeGreaterThanOrEqual(header.left)
      expect(drawn.right, `${where}: the right edge`).toBeLessThanOrEqual(header.right)
      await expectNoHorizontalScroll(page, where)
    }
  })

  test('the subtitle is gone, and the drawing is the page heading, named once', async ({ page }) => {
    await page.goto('./')
    await expect(page.getByText('all in your browser')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Browser Video Editor')
    await expect(page.locator('.app-header img')).toHaveCount(1)
  })
})
