import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * The playhead with the Preview panel closed (#1268, from the customer's
 * #1267): "I am still able to move the timestamp even when the preview panel
 * is closed … when I reopen the preview panel, have it display the current
 * timestamp from the timeline instead of jumping back to the beginning."
 *
 * Two colour slates make the sequence, so nothing waits on decoding. The
 * Timeline opens as a tab in front of the Timeline List; the Preview is
 * closed from its tab's ✕ and reopened from View ▾, as a user would.
 */

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const preview = (page: Page) => page.getByRole('region', { name: 'Preview', exact: true })
const ruler = (page: Page) => timeline(page).getByRole('slider', { name: 'Playhead' })
const videoBlocks = (page: Page) =>
  timeline(page).getByRole('list', { name: 'Video track', exact: true }).locator('.tt-block')

/** The ruler's time, as it states it. */
const rulerTime = async (page: Page) => Number(await ruler(page).getAttribute('aria-valuenow'))
/** The sequence's length, as the ruler states it. */
const rulerTotal = async (page: Page) => Number(await ruler(page).getAttribute('aria-valuemax'))

async function toggleFromViewMenu(page: Page, title: string) {
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: title, exact: true }).click()
  await expect(page.getByRole('menu', { name: 'View menu' })).toHaveCount(0)
}

async function closePreview(page: Page) {
  await page.getByRole('button', { name: 'Close Preview panel' }).click()
  await expect(preview(page)).toHaveCount(0)
}

/** px per second and the x of time zero, from the ruler's first and last ticks, in one page read. */
async function rulerScale(page: Page): Promise<{ pxPerSecond: number; zeroX: number; y: number }> {
  const read = await ruler(page).evaluate((element) => {
    const ticks = Array.from(element.querySelectorAll('.tt-tick'), (tick) => ({
      seconds: Number.parseFloat(tick.textContent ?? ''),
      x: tick.getBoundingClientRect().left,
    }))
    const box = element.getBoundingClientRect()
    return { ticks, y: box.top + box.height / 2 }
  })
  expect(read.ticks.length, 'the ruler has ticks to measure by').toBeGreaterThanOrEqual(2)
  const first = read.ticks[0]
  const last = read.ticks[read.ticks.length - 1]
  expect(first.seconds).toBe(0)
  return { pxPerSecond: (last.x - first.x) / (last.seconds - first.seconds), zeroX: first.x, y: read.y }
}

/** The reopened Preview's seek bar and readout, against the ruler's time, in one page read. */
async function expectPreviewAt(page: Page, seconds: number, where: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const slider = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')
          return slider === null ? null : Number(slider.value)
        }),
      { message: `the Preview's seek bar ${where}` },
    )
    .toBeCloseTo(seconds, 2)
  // The readout rounds to whole seconds.
  const readout = (await page.getByTestId('preview-position').textContent()) ?? ''
  const shown = /^(\d+):(\d{2}) \//.exec(readout)
  if (shown === null) throw new Error(`no time in the readout "${readout}"`)
  expect(Math.abs(Number(shown[1]) * 60 + Number(shown[2]) - seconds), `the readout "${readout}" ${where}`).toBeLessThanOrEqual(0.51)
}

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  await chooseFromAddMenu(page, ADD_SLATE)
  await toggleFromViewMenu(page, 'Timeline')
  await expect(timeline(page)).toBeVisible()
  await expect(videoBlocks(page)).toHaveCount(2)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '0')
}

test.describe('the playhead with the Preview panel closed (#1268)', () => {
  test('the ruler moves it by click, drag and keys, and a reopened Preview shows it there', async ({ page }) => {
    await setUp(page)
    const total = await rulerTotal(page)
    expect(total, 'two slates make a sequence to scrub').toBeGreaterThan(2)
    await closePreview(page)

    // A click moves the line to the time under the pointer, within the time of 1 px.
    const { pxPerSecond, zeroX, y } = await rulerScale(page)
    const xOf = (seconds: number) => zeroX + seconds * pxPerSecond
    const target = Math.round(total * 0.6 * 100) / 100
    await page.mouse.click(xOf(target), y)
    await expect.poll(async () => Math.abs((await rulerTime(page)) - target)).toBeLessThanOrEqual(1 / pxPerSecond + 0.01)
    // The line is drawn there, not only announced.
    const lineAt = async () => {
      const box = (await timeline(page).getByTestId('tt-playhead-head').boundingBox())!
      return (box.x + box.width / 2 - zeroX) / pxPerSecond
    }
    expect(Math.abs((await lineAt()) - target), 'the playhead line after the click').toBeLessThanOrEqual(2 / pxPerSecond)

    // A drag follows the pointer while the button is held.
    const from = Math.round(total * 0.1 * 100) / 100
    const to = Math.round(total * 0.8 * 100) / 100
    await page.mouse.move(xOf(from), y)
    await page.mouse.down()
    await expect.poll(async () => Math.abs((await rulerTime(page)) - from)).toBeLessThanOrEqual(1 / pxPerSecond + 0.01)
    await page.mouse.move(xOf(to), y, { steps: 8 })
    await expect.poll(async () => Math.abs((await rulerTime(page)) - to)).toBeLessThanOrEqual(1 / pxPerSecond + 0.01)
    await page.mouse.up()

    // The keys on the focused ruler: → by the nudge, Shift + → by the jump, Home and End.
    await ruler(page).focus()
    await page.keyboard.press('Home')
    await expect.poll(() => rulerTime(page)).toBe(0)
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => rulerTime(page)).toBeCloseTo(0.1, 5)
    await page.keyboard.press('Shift+ArrowRight')
    await expect.poll(() => rulerTime(page)).toBeCloseTo(1.1, 5)
    await page.keyboard.press('End')
    await expect.poll(() => rulerTime(page)).toBe(total)
    await page.keyboard.press('ArrowLeft')
    const kept = total - 0.1
    await expect.poll(() => rulerTime(page)).toBeCloseTo(kept, 5)

    // Reopened, the Preview shows that time, and the line has not moved.
    await toggleFromViewMenu(page, 'Preview')
    await expect(preview(page)).toBeVisible()
    await expectPreviewAt(page, kept, 'after reopening')
    expect(await rulerTime(page), 'the ruler after reopening').toBeCloseTo(kept, 5)
    expect(Math.abs((await lineAt()) - kept), 'the playhead line after reopening').toBeLessThanOrEqual(2 / pxPerSecond)
  })

  test('an edit that ends the sequence before the playhead brings it to the new end, and S splits there', async ({ page }) => {
    await setUp(page)
    const total = await rulerTotal(page)
    await closePreview(page)

    // In the second slate, then that slate removed: the sequence now ends
    // before the playhead, which goes to the new end.
    await ruler(page).focus()
    await page.keyboard.press('End')
    await expect.poll(() => rulerTime(page)).toBe(total)
    await videoBlocks(page).nth(1).click()
    await page.keyboard.press('Delete')
    await expect(videoBlocks(page)).toHaveCount(1)
    const shorter = await rulerTotal(page)
    expect(shorter, 'one slate left').toBeLessThan(total)
    await expect.poll(() => rulerTime(page)).toBe(shorter)

    // Both panels closed: the playhead keeps its time, and either panel
    // reopened shows it.
    await page.getByRole('button', { name: 'Close Timeline panel' }).click()
    await expect(timeline(page)).toHaveCount(0)
    await toggleFromViewMenu(page, 'Timeline')
    await expect(timeline(page)).toBeVisible()
    await expect.poll(() => rulerTime(page)).toBe(shorter)
    await toggleFromViewMenu(page, 'Preview')
    await expectPreviewAt(page, shorter, 'after the slate was removed with the Preview closed')

    // S with the Preview closed splits the selected slate at the playhead,
    // as the Split button does, and one Undo restores it whole.
    await closePreview(page)
    await ruler(page).focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('Shift+ArrowRight')
    await expect.poll(() => rulerTime(page)).toBeCloseTo(1, 5)
    await videoBlocks(page).first().click()
    await page.keyboard.press('s')
    await expect(videoBlocks(page)).toHaveCount(2)
    await page.keyboard.press('Control+z')
    await expect(videoBlocks(page)).toHaveCount(1)
  })

  test("a reopened Preview shows the video's frame at the playhead, not its first frame", async ({ page }) => {
    const CLIP = 'trim-clip.webm'
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
    ])
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await toggleFromViewMenu(page, 'Timeline')
    await expect(videoBlocks(page)).toHaveCount(1)
    await closePreview(page)

    await ruler(page).focus()
    for (let press = 0; press < 3; press += 1) await page.keyboard.press('Shift+ArrowRight')
    await expect.poll(() => rulerTime(page)).toBeCloseTo(3, 5)

    await toggleFromViewMenu(page, 'Preview')
    await expectPreviewAt(page, 3, 'after reopening on a video')
    // The video showing (not the idle one held for the next cue) stands at
    // 3 s of the clip, which starts the sequence untrimmed.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const shown = Array.from(document.querySelectorAll<HTMLVideoElement>('section[aria-label="Preview"] video')).filter(
              (video) => video.closest('.preview-video-idle') === null && video.currentSrc !== '',
            )
            return shown.length === 1 && !shown[0].seeking ? shown[0].currentTime : null
          }),
        { message: 'the shown video at the playhead' },
      )
      .toBeCloseTo(3, 1)
  })
})
