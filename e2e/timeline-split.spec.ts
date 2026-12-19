import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { expectNoHorizontalScroll, expectWithin } from './layout'
import { sineWav } from './sineWav'

/**
 * Split at the playhead on the graphical Timeline (#1146, step 1): the
 * toolbar's **Split** button and the app-wide **S** key, on a populated
 * project — `fixtures/trim-clip.webm` (6.008 s) on the sequence, and a
 * 6 s tone as an audio track starting at 3 s.
 *
 * The Timeline opens as a tab in front of the Timeline List (#1137), so it
 * is dragged onto the Media library's area first and both views are on
 * screen, as `timeline-drag.spec.ts` does.
 */

const CLIP = 'trim-clip.webm'
const TONE = 'tone.wav'
/** One frame at 30 fps: "within one frame", #1146's criterion. */
const FRAME = 1 / 30

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const list = (page: Page) => page.getByRole('region', { name: 'Timeline List', exact: true })
const split = (page: Page) => timeline(page).getByRole('button', { name: 'Split', exact: true })
const seek = (page: Page) => page.getByRole('slider', { name: 'Seek within sequence' })
const videoBlocks = (page: Page) =>
  timeline(page).getByRole('list', { name: 'Video track', exact: true }).locator('.tt-block')
const audioBlocks = (page: Page) =>
  timeline(page).getByRole('list', { name: /^Audio track/ }).locator('.tt-block')
const sequenceRows = (page: Page) =>
  list(page).getByRole('list', { name: 'Sequence', exact: true }).locator(':scope > li')
const fieldValue = (page: Page, name: string) =>
  page.evaluate(
    (label) => Number((document.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement | null)?.value ?? NaN),
    name,
  )

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
    { name: TONE, mimeType: 'audio/wav', buffer: sineWav(6) },
  ])
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${TONE} to timeline` }).click()
  const start = page.getByRole('spinbutton', { name: `Start time of audio track ${TONE} at position 1 in seconds` })
  await start.fill('3')
  await start.press('Enter')
  await expect(start).toHaveValue('3')

  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Timeline', exact: true }).click()
  await expect(timeline(page)).toBeVisible()
  const tab = (await page.getByRole('tab', { name: 'Timeline', exact: true }).boundingBox())!
  const library = (await page.locator('.panel-frame[data-panels="library"]').boundingBox())!
  await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
  await page.mouse.down()
  await page.mouse.move(library.x + library.width / 2, library.y + library.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(timeline(page)).toBeVisible()
  await expect(list(page)).toBeVisible()
  await expect(videoBlocks(page)).toHaveCount(1)
  await expect(audioBlocks(page)).toHaveCount(1)
}

/** Moves the Preview's playhead to `seconds` by its seek bar. */
async function seekTo(page: Page, seconds: number) {
  await seek(page).fill(String(seconds))
  await expect.poll(async () => Number(await seek(page).inputValue())).toBeCloseTo(seconds, 2)
}

/** The two halves' boxes on the Video track: the first's right edge and the second's left, from one read. */
const halves = (blocks: Locator) =>
  blocks.evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect()
      return { left: box.left, right: box.right }
    }),
  )

/** The clip is split at `at` seconds: two rows meeting there, two touching blocks. */
async function expectSplitAt(page: Page, at: number) {
  await expect(sequenceRows(page)).toHaveCount(2)
  await expect(videoBlocks(page)).toHaveCount(2)
  await expect
    .poll(() => fieldValue(page, `Trim out point of ${CLIP} at position 1 in seconds`))
    .toBeGreaterThan(at - FRAME)
  expect(await fieldValue(page, `Trim out point of ${CLIP} at position 1 in seconds`)).toBeLessThan(at + FRAME)
  expect(await fieldValue(page, `Trim in point of ${CLIP} at position 2 in seconds`)).toBe(
    await fieldValue(page, `Trim out point of ${CLIP} at position 1 in seconds`),
  )
  const [first, second] = await halves(videoBlocks(page))
  expect(Math.abs(second.left - first.right), `the halves touch: ${JSON.stringify([first, second])}`).toBeLessThanOrEqual(1)
}

test('the Split button and S each split the selected clip at the playhead, and one Undo restores it (#1146)', async ({
  page,
}) => {
  await setUp(page)
  await seekTo(page, 2)
  await videoBlocks(page).first().click()
  await expect(split(page)).not.toHaveAttribute('aria-disabled')

  await split(page).click()
  await expectSplitAt(page, 2)
  await page.keyboard.press('Control+z')
  await expect(sequenceRows(page)).toHaveCount(1)
  await expect(videoBlocks(page)).toHaveCount(1)

  // The key: a click on the block selects it and puts the focus in the
  // panel, where the transport's keys reach (a focused button keeps its own).
  await videoBlocks(page).first().click()
  await page.keyboard.press('s')
  await expectSplitAt(page, 2)
  await page.keyboard.press('Control+z')
  await expect(sequenceRows(page)).toHaveCount(1)
  await expect(videoBlocks(page)).toHaveCount(1)
})

test('S splits a selected audio track at the playhead, and does nothing with the playhead outside it (#1146)', async ({
  page,
}) => {
  await setUp(page)
  const firstOut = `Trim out point of audio track ${TONE} at position 1 in seconds`
  const secondIn = `Trim in point of audio track ${TONE} at position 2 in seconds`

  // The track plays from 3 s: at 1 s the playhead is not over it.
  await seekTo(page, 1)
  await audioBlocks(page).first().click()
  await expect(split(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(split(page)).toHaveAttribute('title', 'Move the playhead over the selected element to split it')
  // Greyed: drawn in a dimmer text colour than the enabled button below.
  const greyed = await split(page).evaluate((button) => getComputedStyle(button).color)
  await page.keyboard.press('s')
  // `force`: Playwright waits for an aria-disabled button to enable.
  await split(page).click({ force: true })
  await expect(audioBlocks(page)).toHaveCount(1)
  await expect(page.getByRole('spinbutton', { name: secondIn })).toHaveCount(0)

  // At 4.5 s it is 1.5 s into the track, which starts at its In, 0.
  await seekTo(page, 4.5)
  await audioBlocks(page).first().click()
  await expect(split(page)).not.toHaveAttribute('aria-disabled')
  expect(await split(page).evaluate((button) => getComputedStyle(button).color)).not.toBe(greyed)
  await page.keyboard.press('s')
  await expect(audioBlocks(page)).toHaveCount(2)
  await expect(page.getByRole('spinbutton', { name: secondIn })).toBeVisible()
  expect(Math.abs((await fieldValue(page, firstOut)) - 1.5)).toBeLessThan(FRAME)
  expect(await fieldValue(page, secondIn)).toBe(await fieldValue(page, firstOut))
  await page.keyboard.press('Control+z')
  await expect(audioBlocks(page)).toHaveCount(1)
  await expect(page.getByRole('spinbutton', { name: secondIn })).toHaveCount(0)
})

test('the Split button sits inside the Timeline toolbar, at 1280 px and at 360 px (#1146)', async ({ page }) => {
  await setUp(page)
  const toolbar = timeline(page).getByRole('toolbar', { name: 'Timeline tools' })
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(split(page)).toBeVisible()
    // Every button of the toolbar inside it: the corner is the track
    // headers' fixed column, so a button too many runs out of its right
    // edge rather than widening it.
    for (const button of await toolbar.getByRole('button').all()) {
      await expectWithin(button, toolbar, { what: `${await button.textContent()} at ${width}px` })
    }
    await expectNoHorizontalScroll(page, `at ${width}px`)
  }
})
