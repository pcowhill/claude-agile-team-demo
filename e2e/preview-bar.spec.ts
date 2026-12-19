import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoVerticalPageScroll } from './layout'
import { PREVIEW_PR, PREVIEW_URL } from './previewBuild'
import { sineWav } from './sineWav'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { showTimelineList } from './timelineListTab'

type Page = import('@playwright/test').Page

/**
 * Branch previews (#1087, step 2 of #1075's previews, design approved in
 * #1077): a build made with `VITE_PREVIEW_PR=<N>` shows a bar across the
 * top, "Preview of PR #N, not the live app", and keeps its storage under
 * names of its own. A live build shows no bar.
 *
 * The preview is served by a second dev server (`playwright.config.ts`,
 * `e2e/previewBuild.ts`) at the PR's own base path, as the deploy serves it
 * under `preview/pr-<N>/`.
 */

const previewBar = (page: Page) => page.getByRole('note', { name: 'Preview build' })
/** The app's header: its title and the menu bar (File, Edit, View, …). */
const appHeader = (page: Page) => page.getByRole('banner')

/** A populated project (#549): clips in the library and rows on the timeline. */
async function populate(page: Page) {
  await page.getByTestId('clip-file-input').setInputFiles(
    Array.from({ length: 8 }, (_, i) => ({
      name: `clip-${i + 1}.wav`,
      mimeType: 'audio/wav',
      buffer: sineWav(0.2),
    })),
  )
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(8)
  // A preview build keeps its own layout key, so it opens on the default,
  // where the Timeline List is a tab behind the Timeline (#1143).
  await showTimelineList(page)
  for (let i = 0; i < 4; i += 1) await chooseFromAddMenu(page, ADD_SLATE)
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(4)
}

/**
 * The bar spans the window's width and ends where the header begins: it
 * pushes the app down rather than lying over its menu bar. One page read,
 * so both boxes come from the same layout. 1px of tolerance for sub-pixel
 * edges, as `e2e/layout.ts` allows; covering the menu bar would be the
 * bar's whole height, about 30px.
 */
async function expectBarAboveTheApp(page: Page, where: string) {
  const geometry = await page.evaluate(() => {
    const bar = document.querySelector('.preview-bar')!.getBoundingClientRect()
    const header = document.querySelector('.app-header')!.getBoundingClientRect()
    return {
      bar: { left: bar.left, right: bar.right, top: bar.top, bottom: bar.bottom },
      headerTop: header.top,
      width: document.documentElement.clientWidth,
    }
  })
  const said = `${where}: ${JSON.stringify(geometry)}`
  expect(geometry.bar.top, `${said}: the bar starts at the top of the window`).toBeLessThanOrEqual(1)
  expect(geometry.bar.left, `${said}: the bar starts at the window's left edge`).toBeLessThanOrEqual(1)
  expect(geometry.bar.right, `${said}: the bar reaches the window's right edge`).toBeGreaterThanOrEqual(
    geometry.width - 1,
  )
  expect(
    geometry.bar.bottom,
    `${said}: the bar ends above the header, so it covers none of the menu bar`,
  ).toBeLessThanOrEqual(geometry.headerTop + 1)
}

test('a live build shows no preview bar (#1087)', async ({ page }) => {
  await page.goto('./')
  await expect(appHeader(page)).toBeVisible()
  await expect(previewBar(page)).toHaveCount(0)
})

test('a preview build shows the bar across the top, above the menu bar, at every supported width (#1087)', async ({
  page,
}) => {
  for (const size of [
    { width: 1280, height: 720 },
    // Where the header wraps onto several lines (#524).
    { width: 360, height: 640 },
  ]) {
    await page.setViewportSize(size)
    await page.goto(PREVIEW_URL)
    await expect(previewBar(page)).toHaveText(`Preview of PR #${PREVIEW_PR}, not the live app`)
    await expect(appHeader(page)).toBeVisible()
    const where = `${size.width}×${size.height}`
    await expectBarAboveTheApp(page, `empty project at ${where}`)

    await populate(page)
    await expectBarAboveTheApp(page, `populated project at ${where}`)
    // The bar takes its height from the app, not from the page: the shell
    // still fits the window (#524) with the bar above it.
    await expectNoVerticalPageScroll(page, `preview, populated project at ${where}`)
    await expectNoHorizontalScroll(page, `preview, populated project at ${where}`)
  }
})

test('a preview build keeps its autosave under its own name (#1086, #1087)', async ({ page }) => {
  await page.goto(PREVIEW_URL)
  await expect(previewBar(page)).toBeVisible()
  // The app opens the autosave database on load. `indexedDB.databases()`
  // lists what this origin holds; polled, because the open is asynchronous.
  await expect
    .poll(() => page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name)))
    .toContain(`preview-pr-${PREVIEW_PR}.bvep-autosave`)
  const names = await page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name))
  expect(names).not.toContain('bvep-autosave')
})
