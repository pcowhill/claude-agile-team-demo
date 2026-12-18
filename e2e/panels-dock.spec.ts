import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoVerticalPageScroll } from './layout'
import { expectSameBox, expectTiled, layoutBoxes, populate } from './panelFrames'
import type { Box } from './panelFrames'

type Page = import('@playwright/test').Page

/**
 * Docking and stacking panels (#1105, part 3 of the customer's #1102): "I
 * want to be able to click and drag the tab to either move a panel to
 * another place in the window or stack it on top of an existing panel.
 * When panels are stacked, I can switch back and forth between them by
 * clicking on their respective tab."
 *
 * Every drag is a real pointer drag (`page.mouse`), on a populated project
 * (#549), at 1280×720.
 */

type Zone = 'left' | 'right' | 'top' | 'bottom' | 'center'

const frame = (page: Page, panels: string) => page.locator(`.panel-frame[data-panels="${panels}"]`)
const tab = (page: Page, title: string) => page.getByRole('tab', { name: title, exact: true })

/** A point in `box` well inside `zone`: a tenth of the way in from that edge, or the centre. */
function pointIn(box: Box, zone: Zone): { x: number; y: number } {
  const x = { left: 0.1, right: 0.9, top: 0.5, bottom: 0.5, center: 0.5 }[zone]
  const y = { left: 0.5, right: 0.5, top: 0.1, bottom: 0.9, center: 0.5 }[zone]
  return { x: box.x + box.width * x, y: box.y + box.height * y }
}

/**
 * Presses `title`'s tab, moves the pointer to `to` in steps, runs `during`
 * with the button still down, then lets go — unless `during` already ended
 * the drag some other way.
 */
async function dragTab(page: Page, title: string, to: { x: number; y: number }, during?: () => Promise<void>) {
  const box = (await tab(page, title).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  await during?.()
  await page.mouse.up()
}

async function dragTabOnto(page: Page, title: string, panels: string, zone: Zone, during?: () => Promise<void>) {
  const box = (await frame(page, panels).boundingBox())!
  await dragTab(page, title, pointIn(box, zone), during)
}

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('./')
  await populate(page)
  await expectTiled(page, 'the default', ['library', 'preview', 'timeline'])
}

test.describe('moving a panel to an outer edge of the window (#1165)', () => {
  test("the customer's case, from the keyboard: two panels one above the other on the right, then the Media library to the right edge", async ({
    page,
  }, testInfo) => {
    await setUp(page)
    // The customer's case (#1163): the Timeline List below the Preview, so
    // the right side is two panels in a column. ≡ › Move … next to Preview › Below.
    await page.getByRole('button', { name: 'Timeline List panel menu' }).focus()
    await page.keyboard.press('Enter')
    const timelineMenu = page.getByRole('menu', { name: 'Timeline List panel menu' })
    await expect(timelineMenu).toBeVisible()
    await page.keyboard.press('ArrowDown') // Move Timeline List next to Preview
    await expect(timelineMenu.getByRole('menuitem', { name: 'Move Timeline List next to Preview' })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('menuitem', { name: 'Left of Preview' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown') // Below Preview
    await expect(page.getByRole('menuitem', { name: 'Below Preview' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expectTiled(page, 'the customer’s case', ['library', 'preview', 'timeline'])
    let { area, frames } = await layoutBoxes(page)
    expect(Math.abs(frames.timeline!.x - frames.preview!.x), 'the Timeline List is under the Preview').toBeLessThanOrEqual(1)

    // ≡ › Move Media library to an edge of the window › Right edge of the
    // window, by keyboard alone.
    await page.getByRole('button', { name: 'Media library panel menu' }).focus()
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu', { name: 'Media library panel menu' })
    await expect(menu).toBeVisible()
    // Past Move … next to Preview and Move … next to Timeline List.
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('menuitem', { name: 'Move Media library to an edge of the window' })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    const submenu = page.getByRole('menu', { name: 'Move Media library to an edge of the window' })
    await expect(submenu).toBeVisible()
    // The library already spans the left edge alone: that one is greyed.
    await expect(submenu.getByRole('menuitem', { name: 'Left edge of the window' })).toHaveAttribute('aria-disabled', 'true')
    // The arrows skip a disabled item, so the submenu opens on the first one
    // that would move the library.
    const right = submenu.getByRole('menuitem', { name: 'Right edge of the window' })
    await expect(right).toBeFocused()
    await page.screenshot({ path: testInfo.outputPath('panel-menu-window-edge.png') })
    // The submenu lies inside the window, so no item is cut off.
    const sub = (await submenu.boundingBox())!
    const viewport = page.viewportSize()!
    expect(sub.x, 'the submenu inside the window, left').toBeGreaterThanOrEqual(0)
    expect(sub.x + sub.width, 'the submenu inside the window, right').toBeLessThanOrEqual(viewport.width)
    expect(sub.y + sub.height, 'the submenu inside the window, bottom').toBeLessThanOrEqual(viewport.height)
    await page.keyboard.press('Enter')
    await expect(submenu).toHaveCount(0)

    // The library runs down the whole right edge: its frame's top, bottom and
    // right are the area's, within 1 px. The two it passed are still one
    // above the other, to its left.
    await expectTiled(page, 'the library on the right edge', ['preview', 'timeline', 'library'])
    ;({ area, frames } = await layoutBoxes(page))
    const library = frames.library!
    expect(Math.abs(library.y - area.y), 'the library’s top is the area’s').toBeLessThanOrEqual(1)
    expect(Math.abs(library.y + library.height - (area.y + area.height)), 'the library’s bottom is the area’s').toBeLessThanOrEqual(1)
    expect(Math.abs(library.x + library.width - (area.x + area.width)), 'the library’s right is the area’s').toBeLessThanOrEqual(1)
    expect(frames.preview!.y + frames.preview!.height, 'the Preview is above the Timeline List').toBeLessThanOrEqual(frames.timeline!.y + 1)
    expect(Math.abs(frames.preview!.x - frames.timeline!.x), 'the two are still one above the other').toBeLessThanOrEqual(1)
    expect(frames.preview!.x + frames.preview!.width, 'the Preview is left of the library').toBeLessThanOrEqual(library.x + 1)
    expect(frames.timeline!.x + frames.timeline!.width, 'the Timeline List is left of the library').toBeLessThanOrEqual(library.x + 1)
    // About the guide's width beside everything (#1106): 384 px of a 1280 px window.
    expect(Math.abs(library.width - 384), `the library is about 384 px wide, not ${library.width}`).toBeLessThanOrEqual(8)
    await expectNoHorizontalScroll(page)
    await expectNoVerticalPageScroll(page)

    // It is remembered: a reload keeps it.
    await page.reload()
    await expectTiled(page, 'after a reload', ['preview', 'timeline', 'library'])
    ;({ area, frames } = await layoutBoxes(page))
    expect(Math.abs(frames.library!.x + frames.library!.width - (area.x + area.width))).toBeLessThanOrEqual(1)
    expect(Math.abs(frames.library!.height - area.height)).toBeLessThanOrEqual(1)
  })

  test("the customer's case, with a pointer: a tab dragged into the right edge's band lights the whole edge, and the release puts the panel there (part 2)", async ({
    page,
  }, testInfo) => {
    await setUp(page)
    // The customer's case (#1163), made with a drag this time: the Timeline
    // List onto the bottom of the Preview, so the right side is two panels
    // in a column.
    await dragTabOnto(page, 'Timeline List', 'preview', 'bottom')
    await expectTiled(page, 'the customer’s case', ['library', 'preview', 'timeline'])
    let { frames } = await layoutBoxes(page)
    expect(Math.abs(frames.timeline!.x - frames.preview!.x), 'the Timeline List is under the Preview').toBeLessThanOrEqual(1)
    const area = (await page.getByTestId('panel-layout').boundingBox())!

    // The band is narrow enough to leave the top frames' tabs to the tab-row
    // drops (#1127): a tab's middle lies below the top band (12 px).
    const libraryTab = (await tab(page, 'Media library').boundingBox())!
    expect(libraryTab.y + libraryTab.height / 2 - area.y, 'a top tab’s middle is below the top band').toBeGreaterThanOrEqual(12)

    // The Media library's tab into the right edge's band, halfway down,
    // 6 px in from the edge. That point is over the Preview's frame, whose
    // own right zone would split only the Preview: the band wins.
    const edge = page.getByTestId('panel-edge-zone')
    await dragTab(page, 'Media library', { x: area.x + area.width - 6, y: area.y + area.height / 2 }, async () => {
      await expect(edge).toHaveAttribute('data-edge', 'right')
      await expect(page.getByTestId('panel-drop-zone'), 'no frame’s own zone is lit as well').toHaveCount(0)
      // The lit zone spans the area's whole height at its right edge, 1 px,
      // as deep as the library will be there: about 384 px of 1280 (#1106).
      const lit = (await edge.boundingBox())!
      expect(Math.abs(lit.y - area.y), 'the lit zone’s top is the area’s').toBeLessThanOrEqual(1)
      expect(Math.abs(lit.y + lit.height - (area.y + area.height)), 'the lit zone’s bottom is the area’s').toBeLessThanOrEqual(1)
      expect(Math.abs(lit.x + lit.width - (area.x + area.width)), 'the lit zone’s right is the area’s').toBeLessThanOrEqual(1)
      expect(Math.abs(lit.width - 384), `the lit zone is about 384 px wide, not ${lit.width}`).toBeLessThanOrEqual(8)
      await page.screenshot({ path: testInfo.outputPath('panel-window-edge-drag.png') })
    })
    await expect(edge).toHaveCount(0)

    // The library runs down the whole right edge: its frame's top, bottom
    // and right are the area's, 1 px. The two it passed are still one above
    // the other, to its left.
    await expectTiled(page, 'the library on the right edge', ['preview', 'timeline', 'library'])
    ;({ frames } = await layoutBoxes(page))
    const library = frames.library!
    expect(Math.abs(library.y - area.y), 'the library’s top is the area’s').toBeLessThanOrEqual(1)
    expect(Math.abs(library.y + library.height - (area.y + area.height)), 'the library’s bottom is the area’s').toBeLessThanOrEqual(1)
    expect(Math.abs(library.x + library.width - (area.x + area.width)), 'the library’s right is the area’s').toBeLessThanOrEqual(1)
    expect(frames.preview!.y + frames.preview!.height, 'the Preview is above the Timeline List').toBeLessThanOrEqual(frames.timeline!.y + 1)
    expect(Math.abs(frames.preview!.x - frames.timeline!.x), 'the two are still one above the other').toBeLessThanOrEqual(1)
    expect(frames.timeline!.x + frames.timeline!.width, 'the Timeline List is left of the library').toBeLessThanOrEqual(library.x + 1)

    // The library already spans the right edge alone, so that band is no
    // target for it any more: dragged there again, nothing is lit, and the
    // release changes nothing.
    await dragTab(page, 'Media library', { x: area.x + area.width - 6, y: area.y + area.height / 2 }, async () => {
      await expect(edge).toHaveCount(0)
    })
    await expectTiled(page, 'after a drag that changes nothing', ['preview', 'timeline', 'library'])
    expectSameBox((await layoutBoxes(page)).frames.library, library, 1, 'the library')

    // Escape mid-drag over the left edge's band changes nothing either.
    await dragTab(page, 'Preview', { x: area.x + 4, y: area.y + area.height / 2 }, async () => {
      await expect(edge).toHaveAttribute('data-edge', 'left')
      await page.keyboard.press('Escape')
      await expect(edge).toHaveCount(0)
    })
    await expectTiled(page, 'after Escape', ['preview', 'timeline', 'library'])
    expectSameBox((await layoutBoxes(page)).frames.library, library, 1, 'the library')
    await expectNoHorizontalScroll(page)
    await expectNoVerticalPageScroll(page)

    // It is remembered: a reload keeps it.
    await page.reload()
    await expectTiled(page, 'after a reload', ['preview', 'timeline', 'library'])
  })
})

test.describe('docking and stacking panels (#1105)', () => {
  test("dragging the Timeline tab onto the Media library's right edge docks it there, and shows the zone mid-drag", async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await dragTabOnto(page, 'Timeline List', 'library', 'right', async () => {
      // Mid-drag: the library's right half is lit, inside the library's frame.
      const zone = page.getByTestId('panel-drop-zone')
      await expect(zone).toHaveCount(1)
      await expect(zone).toHaveAttribute('data-zone', 'right')
      const [zoneBox, target] = await page.evaluate(() => {
        const box = (element: Element) => {
          const rect = element.getBoundingClientRect()
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
        }
        const lit = document.querySelector('[data-testid="panel-drop-zone"]')!
        return [box(lit), box(lit.closest('.panel-frame')!)]
      })
      expect(await zone.evaluate((element) => element.closest('.panel-frame')?.getAttribute('data-panels'))).toBe(
        'library',
      )
      // Inside the target frame, within half a pixel, and its right half.
      expect(zoneBox.x).toBeGreaterThanOrEqual(target.x - 0.5)
      expect(zoneBox.y).toBeGreaterThanOrEqual(target.y - 0.5)
      expect(zoneBox.x + zoneBox.width).toBeLessThanOrEqual(target.x + target.width + 0.5)
      expect(zoneBox.y + zoneBox.height).toBeLessThanOrEqual(target.y + target.height + 0.5)
      expect(Math.abs(zoneBox.x - (target.x + target.width / 2))).toBeLessThanOrEqual(1)
      expect(Math.abs(zoneBox.height - target.height)).toBeLessThanOrEqual(0.5)
      await page.screenshot({ path: testInfo.outputPath('mid-drag.png') })
    })
    await expect(page.getByTestId('panel-drop-zone')).toHaveCount(0)

    await expectTiled(page, 'timeline docked right of the library', ['library', 'preview', 'timeline'])
    const { frames } = await layoutBoxes(page)
    const [library, timeline, preview] = [frames.library!, frames.timeline!, frames.preview!]
    // Left to right: library, timeline, preview, all in one row from the area's top to its bottom.
    expect(library.x + library.width).toBeLessThanOrEqual(timeline.x + 0.5)
    expect(timeline.x + timeline.width).toBeLessThanOrEqual(preview.x + 0.5)
    for (const box of [library, timeline, preview]) {
      expect(Math.abs(box.y - library.y)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(box.height - library.height)).toBeLessThanOrEqual(0.5)
    }
    await expectNoVerticalPageScroll(page, 'timeline docked')
    await expectNoHorizontalScroll(page, 'timeline docked')
  })

  test('dragging the Media library tab onto the centre of the Timeline stacks them; each tab shows its panel in the same box', async ({
    page,
  }) => {
    await setUp(page)
    await dragTabOnto(page, 'Media library', 'timeline', 'center', async () => {
      await expect(page.getByTestId('panel-drop-zone')).toHaveAttribute('data-zone', 'center')
    })
    await expectTiled(page, 'library stacked on the timeline', ['preview', 'timeline library'])
    const stack = frame(page, 'timeline library')
    await expect(stack.getByRole('tab')).toHaveText(['Timeline List', 'Media library'])
    // The dropped panel shows; the other is behind it.
    await expect(page.getByRole('region', { name: 'Media library' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Timeline List' })).toBeHidden()
    const shown = (await stack.boundingBox())!

    await tab(page, 'Timeline List').click()
    await expect(page.getByRole('region', { name: 'Timeline List' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Media library' })).toBeHidden()
    // Still the whole project: the timeline kept its rows behind the library.
    await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(8)
    expectSameBox((await stack.boundingBox())!, shown, 0.5, 'the stack with the Timeline showing')

    await tab(page, 'Media library').click()
    await expect(page.getByRole('region', { name: 'Media library' })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(12)
    expectSameBox((await stack.boundingBox())!, shown, 0.5, 'the stack with the Media library showing')
    await expectNoVerticalPageScroll(page, 'stacked')
  })

  test("dragging a tab out of a stack onto another panel's edge undocks it there", async ({ page }) => {
    await setUp(page)
    await dragTabOnto(page, 'Media library', 'timeline', 'center')
    await expectTiled(page, 'stacked', ['preview', 'timeline library'])

    await dragTabOnto(page, 'Media library', 'preview', 'left')
    await expectTiled(page, 'undocked left of the preview', ['library', 'preview', 'timeline'])
    const { frames } = await layoutBoxes(page)
    expect(frames.library!.x + frames.library!.width).toBeLessThanOrEqual(frames.preview!.x + 0.5)
    expect(frames.library!.y + frames.library!.height).toBeLessThanOrEqual(frames.timeline!.y + 0.5)
    // Both panels show again, each in its own frame.
    await expect(page.getByRole('region', { name: 'Media library' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Timeline List' })).toBeVisible()
  })

  test('Escape during a drag, or a drop outside any zone, leaves every panel where it was, within 0.5 px', async ({
    page,
  }) => {
    await setUp(page)
    const before = (await layoutBoxes(page)).frames

    await dragTabOnto(page, 'Timeline List', 'library', 'center', async () => {
      await expect(page.getByTestId('panel-drop-zone')).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('panel-drop-zone')).toHaveCount(0)
    })
    let after = (await layoutBoxes(page)).frames
    for (const id of ['library', 'preview', 'timeline']) expectSameBox(after[id], before[id], 0.5, `${id} after Escape`)

    // Onto the page header, outside every panel.
    const header = (await page.getByRole('banner').boundingBox())!
    await dragTab(page, 'Timeline List', { x: header.x + header.width / 2, y: header.y + header.height / 2 }, async () => {
      await expect(page.getByTestId('panel-drop-zone')).toHaveCount(0)
    })
    // And onto its own frame, where a drop would change nothing.
    await dragTabOnto(page, 'Timeline List', 'timeline', 'left', async () => {
      await expect(page.getByTestId('panel-drop-zone')).toHaveCount(0)
    })
    after = (await layoutBoxes(page)).frames
    for (const id of ['library', 'preview', 'timeline']) {
      expectSameBox(after[id], before[id], 0.5, `${id} after drops outside any zone`)
    }
    // A drag is not a click: the Timeline tab is still the Timeline's only tab.
    await expect(frame(page, 'timeline').getByRole('tab')).toHaveText(['Timeline List'])
  })

  test('the arrangement, stacks and the tab showing survive a reload', async ({ page }) => {
    await setUp(page)
    await dragTabOnto(page, 'Timeline List', 'library', 'right')
    await dragTabOnto(page, 'Preview', 'library', 'center')
    await expectTiled(page, 'before the reload', ['library preview', 'timeline'])
    const before = (await layoutBoxes(page)).frames

    await page.reload()
    await expect(page.getByRole('region', { name: 'Preview' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Media library' })).toBeHidden()
    await expectTiled(page, 'after the reload', ['library preview', 'timeline'])
    const after = (await layoutBoxes(page)).frames
    for (const key of ['library preview', 'timeline']) expectSameBox(after[key], before[key], 0.5, `${key} after a reload`)
  })

  test('a Preview stacked behind another panel comes back drawn: by its tab, by View ▾, and by previewing a clip', async ({
    page,
  }) => {
    await setUp(page)
    await dragTabOnto(page, 'Timeline List', 'preview', 'center')
    await expectTiled(page, 'timeline stacked on the preview', ['library', 'preview timeline'])
    const stack = (await frame(page, 'preview timeline').boundingBox())!
    const preview = page.getByTestId('preview-frame')
    await expect(preview).toBeHidden()

    /** The preview's picture is drawn, at a real size, inside the stack. */
    async function expectPictureShown(how: string) {
      await expect(preview, how).toBeVisible()
      await expect
        .poll(async () => (await preview.boundingBox())?.width ?? 0, `the picture's width (${how})`)
        .toBeGreaterThan(100)
      const box = (await preview.boundingBox())!
      expect(box.x, how).toBeGreaterThanOrEqual(stack.x - 0.5)
      expect(box.y, how).toBeGreaterThanOrEqual(stack.y - 0.5)
      expect(box.x + box.width, how).toBeLessThanOrEqual(stack.x + stack.width + 0.5)
      expect(box.y + box.height, how).toBeLessThanOrEqual(stack.y + stack.height + 0.5)
    }

    await tab(page, 'Preview').click()
    await expectPictureShown('by its tab')

    // View ▾: the Preview is open, so checked; choosing it while it is
    // behind the Timeline brings it to the front rather than closing it.
    await tab(page, 'Timeline List').click()
    await expect(preview).toBeHidden()
    await page.getByRole('button', { name: 'View', exact: true }).click()
    const item = page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Preview', exact: true })
    await expect(item).toHaveAttribute('aria-checked', 'true')
    await item.click()
    await expectPictureShown('by View ▾')

    await tab(page, 'Timeline List').click()
    await expect(preview).toBeHidden()
    await page.getByRole('button', { name: 'Preview clip-03.wav' }).click()
    await expect(page.getByRole('region', { name: 'Preview' })).toContainText('clip-03.wav')
    await expect(tab(page, 'Preview')).toHaveAttribute('aria-selected', 'true')
  })

  test("the ≡ panel menu moves and stacks a panel from the keyboard alone", async ({ page }) => {
    await setUp(page)
    const trigger = page.getByRole('button', { name: 'Timeline List panel menu' })
    // Move: the Timeline to the right of the Preview.
    await trigger.focus()
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu', { name: 'Timeline List panel menu' })
    await expect(menu).toBeVisible()
    await page.keyboard.press('ArrowDown') // Move Timeline List next to Preview
    await expect(menu.getByRole('menuitem', { name: 'Move Timeline List next to Preview' })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('menuitem', { name: 'Left of Preview' })).toBeFocused()
    await page.keyboard.press('ArrowDown') // Right of Preview
    await page.keyboard.press('Enter')
    await expectTiled(page, 'timeline moved right of the preview', ['library', 'preview', 'timeline'])
    let { frames } = await layoutBoxes(page)
    expect(frames.preview!.x + frames.preview!.width).toBeLessThanOrEqual(frames.timeline!.x + 0.5)
    expect(Math.abs(frames.timeline!.y - frames.preview!.y)).toBeLessThanOrEqual(0.5)

    // Stack: the Timeline with the Media library.
    await page.getByRole('button', { name: 'Timeline List panel menu' }).focus()
    await page.keyboard.press('Enter')
    await expect(menu.getByRole('menuitem', { name: 'Move Timeline List next to Media library' })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('End') // Stack with Media library
    await expect(page.getByRole('menuitem', { name: 'Stack with Media library' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expectTiled(page, 'timeline stacked with the library', ['library timeline', 'preview'])
    await expect(page.getByRole('region', { name: 'Timeline List' })).toBeVisible()
    ;({ frames } = await layoutBoxes(page))
    expect(frames['library timeline']!.x + frames['library timeline']!.width).toBeLessThanOrEqual(frames.preview!.x + 0.5)

    // And the tabs switch from the keyboard: ← to the Media library.
    await tab(page, 'Timeline List').focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('region', { name: 'Media library' })).toBeVisible()
    await expect(tab(page, 'Media library')).toBeFocused()
  })
})
