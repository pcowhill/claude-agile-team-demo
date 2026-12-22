import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { expectNoWrap } from './layout'
import { bubble, CLIP, expectBubbleClear, expectStep, inspector, POSITION, setUp, startWalkthrough, timeline } from './walkthrough'

/**
 * Moving the walkthrough bubble (#1314, the customer's note on #1310): its
 * ⠿ handle drags it anywhere inside the window, where it stays until the
 * step changes. The next step's bubble is placed by the automatic rule
 * again. Every drag is the real pointer's.
 */

const handle = (page: Page) => bubble(page).getByRole('button', { name: 'Move this tip', exact: true })

/** The bubble's box, read in one page read. */
const box = (page: Page) =>
  page.evaluate(() => {
    const rect = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  })

/** The bubble's box, its side and whether its arrow shows: what the automatic placement decides. */
const placement = (page: Page) =>
  page.evaluate(() => {
    const bubble = document.querySelector<HTMLElement>('[data-testid="walkthrough"]')!
    const rect = bubble.getBoundingClientRect()
    const arrow = bubble.querySelector<HTMLElement>('.walkthrough-arrow')!
    return { left: Math.round(rect.left), top: Math.round(rect.top), side: bubble.dataset.side, arrow: !arrow.hidden }
  })

/** Drags the handle by (dx, dy) with the real pointer, from its centre, once the bubble has settled. */
async function dragHandle(page: Page, dx: number, dy: number) {
  // A bubble that has just moved lets clicks through for a moment, so a
  // double-click's second click still reaches what it was meant for: wait.
  await expect(bubble(page)).not.toHaveAttribute('data-settling')
  const grip = (await handle(page).boundingBox())!
  const x = grip.x + grip.width / 2
  const y = grip.y + grip.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 8 })
  await page.mouse.up()
}

/** A set-up project, the Zoom walkthrough at + Effect ▾: its bubble sits low enough to move up and left. */
async function atEffectMenu(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('./')
  await setUp(page)
  await startWalkthrough(page, 'editing-video/zooms', 'Zooms')
  await expectStep(page, 'open-effect-menu')
}

/** + Effect ▾ opened through the real pointer: the step after it is Zoom in the menu. */
async function openEffectMenu(page: Page) {
  await inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true }).click()
  await expectStep(page, 'choose-effect')
}

test.use({ storageState: FRESH_PROFILE })

test.describe('moving the walkthrough bubble (#1314)', () => {
  test('the handle drags the bubble by (−300, −200) and it stays there, on the same step at the same count', async ({
    page,
  }, testInfo) => {
    await atEffectMenu(page)
    const count = (await bubble(page).locator('.walkthrough-count').textContent()) ?? ''
    expect(count).toMatch(/^Step \d+ of \d+$/)
    // Placed automatically, with room to move by the whole amount.
    await expect.poll(async () => (await placement(page)).side).not.toBe('moved')
    const before = await box(page)
    expect(before.left, 'room to move left').toBeGreaterThanOrEqual(300)
    expect(before.top, 'room to move up').toBeGreaterThanOrEqual(200)

    await dragHandle(page, -300, -200)
    await expect
      .poll(async () => {
        const after = await box(page)
        return { dx: Math.abs(after.left - (before.left - 300)) <= 1, dy: Math.abs(after.top - (before.top - 200)) <= 1 }
      })
      .toEqual({ dx: true, dy: true })
    const moved = await box(page)
    expect(moved.left).toBeGreaterThanOrEqual(0)
    expect(moved.top).toBeGreaterThanOrEqual(0)
    expect(moved.left + moved.width).toBeLessThanOrEqual(1280)
    expect(moved.top + moved.height).toBeLessThanOrEqual(800)
    // Same step, same count. The outline stays on the control, and the arrow goes.
    await expectStep(page, 'open-effect-menu')
    await expect(bubble(page).locator('.walkthrough-count')).toHaveText(count)
    await expect(bubble(page)).toHaveAttribute('data-side', 'moved')
    await expect(bubble(page).locator('.walkthrough-arrow')).toBeHidden()
    await expectBubbleClear(page, 'the moved bubble')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-moved.png') })

    // It stays where it was dropped while the step stays: a frame later, still there.
    await page.waitForTimeout(300)
    expect(await box(page)).toEqual(moved)
  })

  test('the next step puts the bubble back where the automatic rule puts it', async ({ page, browser }) => {
    // The automatic placement at Zoom in the menu, from a run with no drag.
    const plain = await browser.newPage({ storageState: FRESH_PROFILE })
    await atEffectMenu(plain)
    await openEffectMenu(plain)
    await expect.poll(async () => (await placement(plain)).side).not.toBe('none')
    const automatic = await placement(plain)
    await plain.close()
    expect(automatic.arrow).toBe(true)

    await atEffectMenu(page)
    await dragHandle(page, -300, -200)
    await expect(bubble(page)).toHaveAttribute('data-side', 'moved')
    await openEffectMenu(page)
    await expect
      .poll(async () => {
        const now = await placement(page)
        return { side: now.side, arrow: now.arrow, dx: Math.abs(now.left - automatic.left) <= 1, dy: Math.abs(now.top - automatic.top) <= 1 }
      })
      .toEqual({ side: automatic.side, arrow: true, dx: true, dy: true })
    await expectBubbleClear(page, 'the next step')
  })

  test('a drag that ends over another control does not click it', async ({ page }) => {
    await atEffectMenu(page)
    await expect(timeline(page).locator('.tt-block')).toHaveCount(1)
    // Released over the library's Add, which would put a second clip on the timeline.
    const add = (await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).boundingBox())!
    const grip = (await handle(page).boundingBox())!
    await dragHandle(page, add.x + add.width / 2 - (grip.x + grip.width / 2), add.y + add.height / 2 - (grip.y + grip.height / 2))
    await expect(bubble(page)).toHaveAttribute('data-side', 'moved')
    await page.waitForTimeout(300)
    await expect(timeline(page).locator('.tt-block')).toHaveCount(1)
    await expectStep(page, 'open-effect-menu')
  })

  test('the arrows on the focused handle move the bubble 20 px, with Shift 100 px', async ({ page }) => {
    await atEffectMenu(page)
    await expect.poll(async () => (await placement(page)).side).not.toBe('moved')
    const before = await box(page)
    await handle(page).focus()
    await page.keyboard.press('ArrowLeft')
    await expect.poll(async () => Math.round((await box(page)).left - before.left)).toBe(-20)
    await page.keyboard.press('Shift+ArrowUp')
    await expect.poll(async () => Math.round((await box(page)).top - before.top)).toBe(-100)
    await expect(bubble(page)).toHaveAttribute('data-side', 'moved')
    await expectStep(page, 'open-effect-menu')
  })

  test('the handle lies inside the bubble, on one line with the title and the count', async ({ page }) => {
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('./')
      await startWalkthrough(page, 'editing-video/zooms', 'Zooms')
      await expect(handle(page)).toBeVisible()
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const bubble = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
              const grip = document.querySelector('[data-testid="walkthrough-handle"]')!.getBoundingClientRect()
              return grip.left >= bubble.left && grip.right <= bubble.right && grip.top >= bubble.top && grip.bottom <= bubble.bottom
            }),
          { message: `at ${width} px the handle inside the bubble` },
        )
        .toBe(true)
      await expectNoWrap(bubble(page).locator('.walkthrough-progress'), `bubble heading at ${width} px`)
    }
  })
})
