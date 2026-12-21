import { expect, test } from '@playwright/test'
import { withFakeMedia } from './fakeMedia'
import { expectNoHorizontalScroll, expectNoWrap } from './layout'

/**
 * The shared Menu component (#412) in real Chromium, on the Record ▾ menu
 * that now renders through it: keyboard-only operation end to end (open,
 * arrow, Enter starts that source; Escape closes with focus back on the
 * trigger), and what jsdom cannot measure — the open panel lying inside the
 * viewport at the default and the narrow (#208) widths with no sideways
 * page scroll. The fake-device flags stand in a camera so Enter on Webcam
 * really opens the recording dialog. `withFakeMedia` (`fakeMedia.ts`)
 * gives each browser its own fakes (#599).
 */
withFakeMedia(test)

test('the Record menu is keyboard-operable end to end: ArrowDown opens, arrows move, Enter starts, Escape closes (#412)', async ({
  page,
  browserName,
}) => {
  await page.goto('./')
  const trigger = page.getByRole('button', { name: 'Record' })
  await trigger.focus()
  await page.keyboard.press('ArrowDown')
  const menu = page.getByRole('menu', { name: 'Recording sources' })
  await expect(menu).toBeVisible()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('menuitem', { name: 'Screen', exact: true })).toBeFocused()
  // System audio follows Screen where display audio can be shared
  // (Chromium; never Firefox, #579). The next ArrowDown passes over the
  // separator after the computer group to Webcam (#1287).
  if (browserName === 'chromium') {
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'System audio' })).toBeFocused()
  }
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Webcam' })).toBeFocused()
  await page.keyboard.press('Enter')
  // Enter started that source: the recording dialog is up and the menu gone.
  const dialog = page.getByRole('dialog', { name: 'Recording webcam' })
  await expect(dialog).toBeVisible()
  await expect(menu).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)

  // Escape closes without selecting, and focus returns to the trigger.
  await trigger.click()
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
})

test('a menu opened from the keyboard under a resting pointer keeps the keyboard’s item until the pointer moves (#1115)', async ({
  page,
}) => {
  await page.goto('./')
  const trigger = page.getByRole('button', { name: 'Record' })
  const menu = page.getByRole('menu', { name: 'Recording sources' })
  const items = menu.getByRole('menuitem')

  // Rest the pointer on the first item, then close the menu without moving
  // it: the next panel opens with that item back under a still pointer, as
  // it does after a click on Add ▾ › Color slate in #1115.
  await trigger.click()
  await expect(menu).toBeVisible()
  const first = items.first()
  const box = (await first.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expect(first).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(trigger).toBeFocused()

  // ArrowUp opens on the last item. The browser then updates hover for the
  // new layout under the still pointer and sends the first item its
  // pointerover and mouseenter, with no movement (measured in #1115). Wait
  // until that has happened, so the check below cannot run before it.
  await page.keyboard.press('ArrowUp')
  await expect(menu).toBeVisible()
  const last = items.last()
  await expect(last).toBeFocused()
  await expect.poll(() => first.evaluate((element) => element.matches(':hover'))).toBe(true)
  await expect(last).toBeFocused()

  // Moving the pointer is what hands focus to the item under it.
  await page.mouse.move(box.x + box.width / 2 + 4, box.y + box.height / 2)
  await expect(first).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
})

test('the open menu panel lies inside the viewport at both widths, with no sideways scroll (#412)', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  const trigger = page.getByRole('button', { name: 'Record' })
  const menu = page.getByRole('menu', { name: 'Recording sources' })
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 800, height: 1100 },
  ]) {
    await page.setViewportSize(viewport)
    await trigger.click()
    await expect(menu).toBeVisible()
    const box = (await menu.boundingBox())!
    const { clientWidth, innerHeight } = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      innerHeight: window.innerHeight,
    }))
    expect(box.x, `panel left at ${viewport.width}px`).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, `panel right at ${viewport.width}px`).toBeLessThanOrEqual(clientWidth)
    expect(box.y, `panel top at ${viewport.width}px`).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height, `panel bottom at ${viewport.width}px`).toBeLessThanOrEqual(
      innerHeight,
    )
    // The panel opens below its trigger and overlaps nothing of it.
    const triggerBox = (await trigger.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height - 1)
    // No label wrapped inside the panel: each item's text sits on one line,
    // counted from its client rects (#879). A height bound and
    // scrollWidth <= clientWidth both passed a two-line item, since a wrapped
    // label is 36px tall and still fits its box (#605).
    await expectNoWrap(menu.getByRole('menuitem'), `Record menu item at ${viewport.width}px`)
    await expectNoHorizontalScroll(page, `Record menu open at ${viewport.width}px`)
    // The human check for the PR's rendered evidence, re-taken every run.
    await page
      .getByRole('region', { name: 'Media library' })
      .screenshot({ path: testInfo.outputPath(`record-menu-open-${viewport.width}.png`) })
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
  }
})
