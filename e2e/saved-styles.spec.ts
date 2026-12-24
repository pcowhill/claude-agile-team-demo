import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ADD_TEXT, chooseFromAddMenu } from './timelineMenu'
import { chooseRowAction, openRowMenu } from './timelineRowMenu'
import { showTimelineList } from './timelineListTab'
import { chooseFromFileMenu } from './fileMenu'
import { expectNoHorizontalScroll, expectWithin } from './layout'

/**
 * Saved styles (#1426), in a real browser: a text's look saved from one
 * project and applied in another after a reload, and where the dialog and
 * the Apply style list land in the window. And Settings › Saved styles
 * (#1427), which renames and removes them.
 */

const TEXT_1 = 'text overlay at position 1'

/** A text row's look and its place in time, read in one go. */
const readText = (page: Page) =>
  page.getByRole('list', { name: 'Text overlays' }).evaluate((list, row) => {
    const control = (name: string) => {
      const found = [...list.querySelectorAll<HTMLInputElement>('input, select')].find((element) =>
        element.getAttribute('aria-label')?.startsWith(name),
      )
      if (found === undefined) throw new Error(`no control named ${name}`)
      return found.type === 'checkbox' ? found.checked : found.value
    }
    return {
      style: {
        x: control(`Centre X of ${row}`),
        y: control(`Centre Y of ${row}`),
        fadeIn: control(`Fade-in of ${row}`),
        fadeOut: control(`Fade-out of ${row}`),
        font: control(`Font of ${row}`),
        size: control(`Size of ${row}`),
        color: control(`Color of ${row}`),
        bold: control(`Bold ${row}`),
        italic: control(`Italic ${row}`),
      },
      time: [control(`Start time of ${row}`), control(`Duration of ${row}`)],
    }
  }, TEXT_1)

const set = async (page: Page, name: string, value: string) => {
  const field = page.getByRole('spinbutton', { name: `${name} of ${TEXT_1}` })
  await field.fill(value)
  await field.blur()
  await expect(field).toHaveValue(value)
}

const saveDialog = (page: Page) => page.getByRole('dialog', { name: `Save the style of ${TEXT_1}` })

async function saveStyleAs(page: Page, name: string): Promise<void> {
  await chooseRowAction(page, TEXT_1, 'Save style…')
  await saveDialog(page).getByRole('textbox', { name: 'Name' }).fill(name)
  await saveDialog(page).getByRole('button', { name: 'Save', exact: true }).click()
}

/** The row's ⋯ › Apply style, open. */
async function openStyles(page: Page) {
  const menu = await openRowMenu(page, TEXT_1)
  await menu.getByRole('menuitem', { name: 'Apply style', exact: true }).click()
  const styles = page.getByRole('menu', { name: 'Apply style' })
  await expect(styles).toBeVisible()
  return styles
}

test('a style saved from a text gives a text of another project the same look, after a reload (#1426)', async ({
  page,
}) => {
  await page.goto('./')
  await showTimelineList(page)
  await chooseFromAddMenu(page, ADD_TEXT)
  // Nothing is saved yet, so there is nothing to apply.
  const menu = await openRowMenu(page, TEXT_1)
  await expect(menu.getByRole('menuitem', { name: 'Save style…' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Apply style' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await set(page, 'Centre X', '0.3')
  await set(page, 'Centre Y', '0.85')
  await set(page, 'Fade-in', '0.4')
  await set(page, 'Fade-out', '0.6')
  await set(page, 'Size', '0.12')
  await set(page, 'Start time', '1')
  await page.getByRole('combobox', { name: `Font of ${TEXT_1}` }).selectOption('serif')
  await page.getByLabel(`Color of ${TEXT_1}`).fill('#ffcc00')
  await page.getByRole('checkbox', { name: `Bold ${TEXT_1}` }).check()
  const source = await readText(page)

  await saveStyleAs(page, 'My captions')
  await expect(saveDialog(page)).toHaveCount(0)

  // Another project, on a page that starts from what the browser stored.
  await page.reload()
  await showTimelineList(page)
  await expect(page.getByRole('list', { name: 'Text overlays' })).toHaveCount(0)
  await chooseFromAddMenu(page, ADD_TEXT)
  const before = await readText(page)
  expect(before.style).not.toEqual(source.style)

  const styles = await openStyles(page)
  await expect(styles.getByRole('menuitem')).toHaveText(['My captions'])
  await styles.getByRole('menuitem', { name: 'My captions' }).click()
  await expect(styles).toHaveCount(0)
  await expect.poll(() => readText(page)).toEqual({ style: source.style, time: before.time })

  // One undo step.
  await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
  await expect.poll(() => readText(page)).toEqual(before)
})

/** All of it, less the part of a pixel a scroll to its edge can leave: 0.9996 of the message at 360 px. */
const WHOLE = { ratio: 0.98 }

const LONGEST = 'A name as long as a name can be, sixty characters of it, wide'.slice(0, 60)

/** The longest name as one word, which has nowhere to break by itself. It sorts first, so Style 23 is the last row. */
const LONGEST_WORD = 'M'.repeat(60)

/** Twenty-four styles, more than a list shows at once, in the page's own format; one has a name of the greatest length. */
async function storeManyStyles(page: Page, longest: string): Promise<void> {
  await page.evaluate((longest) => {
    const style = {
      'text-style': {
        x: 0.5, y: 0.5, font: 'sans', size: 0.1, color: '#ffffff',
        bold: false, italic: false, fadeIn: 0, fadeOut: 0,
      },
    }
    const names = Array.from({ length: 23 }, (_, index) => `Style ${index + 1}`)
    localStorage.setItem(
      'browser-video-editor.saved-styles',
      JSON.stringify([longest, ...names].map((name) => ({ name, settings: style }))),
    )
  }, longest)
  await page.reload()
}

test('leaving the name field in Settings renames, and does what left it (#1455)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('./')
  await storeManyStyles(page, LONGEST)
  await chooseFromFileMenu(page, 'Settings…')
  const section = page.getByRole('region', { name: 'Saved styles' })
  const button = (action: 'Rename' | 'Remove', name: string) =>
    section.getByRole('button', { name: `${action} style ${name}`, exact: true })
  const field = section.getByRole('textbox')
  const message = section.getByRole('alert')
  const type = async (from: string, to: string) => {
    await button('Rename', from).click()
    await expect(field).toBeFocused()
    await field.fill(to)
  }
  /** The question for a style is up; Cancel goes back to its Remove button. */
  const expectAsked = async (name: string) => {
    const question = page.getByRole('dialog', { name: `Remove the style ${name}?`, exact: true })
    await question.getByRole('button', { name: 'Cancel' }).click()
    await expect(question).toHaveCount(0)
    await expect(button('Remove', name)).toBeFocused()
  }

  // Tab, for a style that keeps its place and for one that moves down the list.
  await type('Style 1', 'Style 1b')
  await page.keyboard.press('Tab')
  await expect(button('Rename', 'Style 1b')).toBeFocused()
  await type('Style 1b', 'Style 5b')
  await page.keyboard.press('Tab')
  await expect(button('Rename', 'Style 5b')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button('Remove', 'Style 5b')).toBeFocused()

  // Shift+Tab goes back, to the button before the field.
  await type('Style 3', 'Style 3b')
  await page.keyboard.press('Shift+Tab')
  await expect(button('Remove', 'Style 2')).toBeFocused()
  await expect(button('Rename', 'Style 3b')).toBeVisible()

  // One click on another style's button, though the rename moves the rows under it.
  await type('Style 2', 'Style 8b')
  await button('Remove', 'Style 4').click()
  await expectAsked('Style 4')
  await expect(button('Rename', 'Style 8b')).toBeVisible()
  await type('Style 4', 'Style 8c')
  await button('Rename', 'Style 5').click()
  await expect(section.getByRole('textbox', { name: 'Name of style Style 5', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button('Rename', 'Style 8c')).toBeVisible()

  // A refusal says so, above the row that is clicked, and the click still counts.
  await type('Style 5', 'style 6')
  await button('Remove', 'Style 7').click()
  await expectAsked('Style 7')
  await expect(message).toHaveText('Another style is already named style 6, so this one keeps its name.')

  // The style's own buttons: Remove asks under the new name, Rename is done renaming.
  await type('Style 5', 'Style 9b')
  await button('Remove', 'Style 5').click()
  await expectAsked('Style 9b')
  await type('Style 9b', 'Style 9c')
  await button('Rename', 'Style 9b').click()
  await expect(field).toHaveCount(0)
  await expect(button('Rename', 'Style 9c')).toBeFocused()
})

for (const [width, height] of [
  [1280, 720],
  [360, 640],
] as const) {
  test(`Save style… and the Apply style list lie inside the window at ${width}×${height} (#1426)`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height })
    await page.goto('./')
    await storeManyStyles(page, LONGEST)
    await showTimelineList(page)
    await chooseFromAddMenu(page, ADD_TEXT)
    const window = page.locator('html')
    const what = `at ${width}×${height}`

    const styles = await openStyles(page)
    await expect(styles.getByRole('menuitem')).toHaveCount(24)
    const box = (await styles.boundingBox())!
    expect(box.x, `${what}: the list's left ${JSON.stringify(box)}`).toBeGreaterThanOrEqual(0)
    expect(box.y, `${what}: the list's top ${JSON.stringify(box)}`).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, `${what}: the list's right ${JSON.stringify(box)}`).toBeLessThanOrEqual(width)
    expect(box.y + box.height, `${what}: the list's bottom ${JSON.stringify(box)}`).toBeLessThanOrEqual(height)
    await expectNoHorizontalScroll(page, what)
    // Wide enough to read, and it does not cover the item that opened it.
    expect(box.width, `${what}: the list's width`).toBeGreaterThan(140)
    const item = (await page.getByRole('menuitem', { name: 'Apply style', exact: true }).boundingBox())!
    const apart =
      box.x >= item.x + item.width || box.x + box.width <= item.x || box.y >= item.y + item.height - 1 || box.y + box.height <= item.y + 1
    expect(apart, `${what}: the list ${JSON.stringify(box)} beside its item ${JSON.stringify(item)}`).toBe(true)
    // The pointer goes from the item to the list without crossing another
    // item, which would close it: straight sideways, or straight up or down.
    const level = item.y + item.height / 2
    const across = item.x + item.width / 2
    const beside = box.y < level && level < box.y + box.height
    await page.mouse.move(across, level)
    await page.mouse.move(beside ? box.x + box.width / 2 : across, beside ? level : box.y + box.height / 2, { steps: 12 })
    await expect(styles.locator('.menu-item:hover')).toHaveCount(1)
    await page.screenshot({ path: testInfo.outputPath(`apply-style-${width}.png`) })
    // It scrolls to its last style, from the keyboard too.
    await page.keyboard.press('End')
    const last = styles.getByRole('menuitem', { name: 'Style 23' })
    await expect(last).toBeFocused()
    await expect(last).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')

    await chooseRowAction(page, TEXT_1, 'Save style…')
    const dialog = saveDialog(page)
    await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeFocused()
    await expectWithin(dialog, window, { what: `${what}: the dialog` })
    for (const control of [
      dialog.getByRole('textbox', { name: 'Name' }),
      dialog.getByRole('checkbox', { name: 'Text style' }),
      dialog.getByRole('button', { name: 'Save', exact: true }),
    ]) {
      await expectWithin(control, dialog, { what: `${what}: ${control}` })
    }
    await page.screenshot({ path: testInfo.outputPath(`save-style-${width}.png`) })

    // A name in use asks first; Cancel goes back to it.
    await dialog.getByRole('textbox', { name: 'Name' }).fill('style 2')
    await page.keyboard.press('Enter')
    const replace = page.getByRole('dialog', { name: 'Replace the style style 2?' })
    await expectWithin(replace, window, { what: `${what}: the question` })
    await page.keyboard.press('Escape')
    await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('style 2')
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()
    await replace.getByRole('button', { name: 'Replace' }).click()
    await expect(replace).toHaveCount(0)
    await expect((await openStyles(page)).getByRole('menuitem')).toHaveCount(24)
  })

  test(`Settings › Saved styles renames and removes, inside the dialog, at ${width}×${height} (#1427)`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height })
    await page.goto('./')
    await storeManyStyles(page, LONGEST_WORD)
    await chooseFromFileMenu(page, 'Settings…')
    const settings = page.getByRole('dialog', { name: 'Settings' })
    const body = settings.locator('.dialog-body')
    const section = settings.getByRole('region', { name: 'Saved styles' })
    const rows = section.getByRole('listitem')
    const what = `at ${width}×${height}`
    await expect(rows).toHaveCount(24)

    /** A row's name, groups and buttons, each inside the row, and apart from each other. */
    const checkRow = async (name: string) => {
      const row = rows.filter({ has: page.getByRole('button', { name: `Rename style ${name}`, exact: true }) })
      await row.scrollIntoViewIfNeeded()
      await expectWithin(row, body, { what: `${what}: the row of ${name}` })
      const text = row.locator('.saved-style-text')
      const actions = row.locator('.saved-style-actions')
      for (const part of [
        text.locator('> *').first(),
        text.locator('.settings-hint'),
        row.getByRole('button', { name: `Rename style ${name}` }),
        row.getByRole('button', { name: `Remove style ${name}` }),
      ]) {
        await expectWithin(part, row, { what: `${what}: ${part}` })
      }
      const [words, buttons] = [(await text.boundingBox())!, (await actions.boundingBox())!]
      expect(
        words.x + words.width <= buttons.x + 1 || words.y + words.height <= buttons.y + 1,
        `${what}: ${name}'s words ${JSON.stringify(words)} clear of its buttons ${JSON.stringify(buttons)}`,
      ).toBe(true)
      return row
    }

    await checkRow(LONGEST_WORD)
    await checkRow('Style 2')
    await page.screenshot({ path: testInfo.outputPath(`saved-styles-${width}.png`) })
    // The list scrolls in the dialog's body, so Close never leaves.
    await checkRow('Style 23')
    await expect(settings.getByRole('button', { name: 'Close' })).toBeInViewport(WHOLE)
    const expectNoneSideways = async (when: string) =>
      expect(await body.evaluate((node) => node.scrollWidth - node.clientWidth), `${what}: the body sideways, ${when}`).toBe(0)
    await expectNoneSideways('listing')
    await expectNoHorizontalScroll(page, what)

    // A name in use is refused where the user is looking, though this is the last row.
    await expect(rows.last()).toContainText('Style 23')
    await section.getByRole('button', { name: 'Rename style Style 23' }).click()
    const field = section.getByRole('textbox', { name: 'Name of style Style 23' })
    await expect(field).toBeFocused()
    await checkRow('Style 23')
    await field.fill(LONGEST_WORD.toLowerCase())
    await field.press('Enter')
    const message = section.getByRole('alert')
    await expect(message).toHaveText(`Another style is already named ${LONGEST_WORD.toLowerCase()}, so this one keeps its name.`)
    await expect(message).toBeInViewport(WHOLE)
    await expectWithin(message, body, { what: `${what}: the message` })
    await expectNoneSideways('refusing')
    await page.screenshot({ path: testInfo.outputPath(`saved-styles-refused-${width}.png`) })

    // A free one moves the style to its place, and the focus with it.
    await page.keyboard.press('Enter')
    await field.fill('A first')
    await field.press('Enter')
    const moved = section.getByRole('button', { name: 'Rename style A first' })
    await expect(moved).toBeFocused()
    await expect(moved).toBeInViewport(WHOLE)
    await expect(rows.first()).toContainText('A first')

    // Remove asks, over the dialog. Escape answers the question alone.
    await section.getByRole('button', { name: 'Remove style A first' }).click()
    const question = page.getByRole('dialog', { name: 'Remove the style A first?' })
    await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await expectWithin(question, page.locator('html'), { what: `${what}: the question` })
    await page.screenshot({ path: testInfo.outputPath(`saved-styles-remove-${width}.png`) })
    await page.keyboard.press('Escape')
    await expect(question).toHaveCount(0)
    await expect(section.getByRole('button', { name: 'Remove style A first' })).toBeFocused()
    await page.keyboard.press('Enter')
    await question.getByRole('button', { name: 'Remove' }).click()
    await expect(rows).toHaveCount(23)
    await expect(settings.getByRole('button', { name: 'Close' })).toBeFocused()

    // The browser holds the change, not only this page.
    await page.reload()
    await chooseFromFileMenu(page, 'Settings…')
    await expect(rows).toHaveCount(23)
    await expect(section.getByRole('button', { name: 'Rename style A first' })).toHaveCount(0)
  })
}
