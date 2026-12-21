import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseView } from './clipMenu'
import { expectAlignedLines, expectWithin } from './layout'
import { sineWav } from './sineWav'
import { FRESH_PROFILE } from '../src/test/listLayout'

/**
 * The selection bar's ⋯ menu (#1279, from the customer's #1277): the batch
 * forms of a row's Add as overlay and Extract audio, acting on the selected
 * clips each applies to.
 */

const MORE = 'More actions for the selected clips'
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Selected clips' })

/** A small real PNG, so the library holds an image. */
async function makePng(page: Page): Promise<Buffer> {
  const pngBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 48
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#0c6'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(pngBase64, 'base64')
}

async function chooseFromBarMenu(page: Page, item: string) {
  await bar(page).getByRole('button', { name: MORE }).click()
  await page.getByRole('menu', { name: MORE }).getByRole('menuitem', { name: item }).click()
  await expect(page.getByRole('menu', { name: MORE })).toHaveCount(0)
}

/** A spinbutton's value in the Timeline List, by its accessible name. */
const valueOf = async (page: Page, name: string) =>
  Number(await page.getByRole('spinbutton', { name, exact: true }).inputValue())

test('with two videos, an image and an audio clip selected, Add as overlay places three overlays back to back from 0:00 as one Undo step, and Extract audio adds one audio clip per video (#1279)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  const rows = page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'a-clip.webm', mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', 'trim-clip.webm')) },
    { name: 'b-tone.wav', mimeType: 'audio/wav', buffer: sineWav(2) },
    { name: 'c-still.png', mimeType: 'image/png', buffer: await makePng(page) },
    { name: 'd-clip.webm', mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', 'trim-colours.webm')) },
  ])
  await expect(rows).toHaveCount(4)
  const order = ['a-clip.webm', 'b-tone.wav', 'c-still.png', 'd-clip.webm']
  await expect(rows.locator('.clip-name')).toHaveText(order)

  await page.getByRole('checkbox', { name: 'Select all' }).check()
  await expect(bar(page)).toContainText('4 selected')
  await chooseFromBarMenu(page, 'Add as overlay')

  // Three overlays, in library order; the audio clip is skipped.
  const layers = page.getByRole('list', { name: 'Overlay layers' }).locator(':scope > li')
  await expect(layers).toHaveCount(3)
  await expect(layers.nth(0)).toContainText('a-clip.webm')
  await expect(layers.nth(1)).toContainText('c-still.png')
  await expect(layers.nth(2)).toContainText('d-clip.webm')
  await expect(page.getByRole('list', { name: 'Audio tracks' })).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)

  // Back to back from 0:00, as a drop of the three on the Overlays track
  // at 0:00 places them (#1144): each starts where the one before it ends.
  // The retrying count above saw the commit, so these reads are of it.
  const firstLength =
    (await valueOf(page, 'Trim out point of overlay a-clip.webm at position 1 in seconds')) -
    (await valueOf(page, 'Trim in point of overlay a-clip.webm at position 1 in seconds'))
  const stillLength = await valueOf(page, 'Duration of overlay c-still.png at position 2 in seconds')
  expect(firstLength).toBeGreaterThan(0)
  expect(await valueOf(page, 'Start time of overlay a-clip.webm at position 1 in seconds')).toBe(0)
  expect(await valueOf(page, 'Start time of overlay c-still.png at position 2 in seconds')).toBeCloseTo(firstLength, 3)
  expect(await valueOf(page, 'Start time of overlay d-clip.webm at position 3 in seconds')).toBeCloseTo(
    firstLength + stillLength,
    3,
  )

  // One Undo removes all three.
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('list', { name: 'Overlay layers' })).toHaveCount(0)

  // Extract audio: one new audio clip per selected video, in library order,
  // named as a row's Extract audio names it.
  await page.getByRole('checkbox', { name: 'Select all' }).check()
  await chooseFromBarMenu(page, 'Extract audio')
  await expect(rows).toHaveCount(6)
  await expect(rows.locator('.clip-name')).toHaveText([...order, 'a-clip.webm (audio)', 'd-clip.webm (audio)'])
  await expect(rows.nth(4).locator('.clip-kind')).toHaveText('Audio')
  await expect(rows.nth(5).locator('.clip-kind')).toHaveText('Audio')
  await expect(bar(page)).toHaveCount(0)
})

test.describe("the ⋯ button's place in the selection bar (#1279)", () => {
  // The fresh-profile default arrangement, as `button-clusters.spec.ts`
  // measures the bar: the library panel the customer sees on a first run.
  test.use({ storageState: FRESH_PROFILE })

  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 360, height: 800 },
  ]) {
    for (const view of ['List', 'Thumbnails'] as const) {
      test(`at ${viewport.width}px in the ${view} view, the ⋯ lies inside the selection bar, on one of its lines and at its buttons' height`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize(viewport)
        await page.goto('./')
        await page.getByTestId('clip-file-input').setInputFiles([
          { name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(1) },
          { name: 'spare.wav', mimeType: 'audio/wav', buffer: sineWav(1) },
        ])
        await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(2)
        if (view === 'Thumbnails') await chooseView(page, 'Thumbnails')
        await page.getByRole('checkbox', { name: 'Select tone.wav' }).check()

        const what = `the selection bar at ${viewport.width}px, ${view} view`
        const more = bar(page).getByRole('button', { name: MORE })
        await expect(more).toBeVisible()
        await expectWithin(more, bar(page), { what: `${what}: the ⋯` })
        // The bar wraps in a narrow library panel (it already did before
        // the ⋯: at 1280px the default panel is about 320px wide), so the
        // ⋯ is held to the line it lands on: tops, bottoms and height
        // within a pixel of the buttons beside it.
        await expectAlignedLines(bar(page).locator(':scope > button, :scope > .menu > .menu-trigger'), what)
        if (viewport.width === 1280 && view === 'List') {
          await bar(page).screenshot({ path: testInfo.outputPath('selection-bar.png') })
        }
      })
    }
  }
})
