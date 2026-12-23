import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { expectNoWrap, expectWithin } from './layout'
import { ADD_SHAPES, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

/**
 * Several selected elements (#1145, step 1, from the customer's #1135:
 * "Select one or multiple elements"). Ctrl/Cmd-click toggles a block or a
 * row, Shift-click ranges over one track or one section from the anchor,
 * and every selected element is highlighted in both views. With several
 * selected, the Inspector says how many.
 *
 * Populated: three sequence entries and two text overlays. The Timeline is
 * stacked with the Media library first, as `timeline-selection.spec.ts`
 * does, so it and the Timeline List are both on screen.
 */

const CLIP = 'trim-clip.webm'
/** Ctrl on Windows and Linux, Cmd on macOS: the app takes either. */
const TOGGLE = process.platform === 'darwin' ? 'Meta' : 'Control'

const timelineRegion = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const listRegion = (page: Page) => page.getByRole('region', { name: 'Timeline List', exact: true })
const inspector = (page: Page) => page.getByRole('region', { name: 'Inspector', exact: true })
const rowsOf = (page: Page, section: string) =>
  listRegion(page).getByRole('list', { name: section, exact: true }).locator(':scope > li')
/** A track's blocks, over all its lanes (two texts at one time take two). */
const blocks = (page: Page, track: string) => timelineRegion(page).locator(`ol[aria-label^="${track}"] > .tt-block`)
const selectedBlocks = (page: Page) => timelineRegion(page).locator('.tt-block[aria-current="true"]')
const selectedRows = (page: Page) => listRegion(page).locator('li[aria-current="true"]')

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) }])
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await chooseFromAddMenu(page, ADD_TEXT)
  await chooseFromAddMenu(page, ADD_TEXT)
  await expect(rowsOf(page, 'Text overlays')).toHaveCount(2)

  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Timeline', exact: true }).click()
  await expect(timelineRegion(page)).toBeVisible()
  const tab = (await page.getByRole('tab', { name: 'Timeline', exact: true }).boundingBox())!
  const library = (await page.locator('.panel-frame[data-panels="library"]').boundingBox())!
  await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
  await page.mouse.down()
  await page.mouse.move(library.x + library.width / 2, library.y + library.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(timelineRegion(page)).toBeVisible()
  await expect(listRegion(page)).toBeVisible()
  await expect(blocks(page, 'Video track')).toHaveCount(3)
}

/** The ids of the selected blocks and of the selected rows, in one page read, so from one render. */
function selectedIds(page: Page): Promise<{ blocks: string[]; rows: string[] }> {
  return page.evaluate(() => {
    const ids = (selector: string, key: 'id' | 'selectionId') =>
      Array.from(document.querySelectorAll<HTMLElement>(selector), (el) => el.dataset[key] ?? '').sort()
    return {
      blocks: ids('section[aria-label="Timeline"] .tt-block[aria-current="true"]', 'id'),
      rows: ids('section[aria-label="Timeline List"] li[aria-current="true"]', 'selectionId'),
    }
  })
}

test.describe('the marquee (#1145, step 2)', () => {
  test('a marquee over the two text lanes selects both texts in both views, drawn where the pointer went; Escape puts the selection back', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    const texts = blocks(page, 'Text track')
    await expect(texts).toHaveCount(2)
    const video = blocks(page, 'Video track')
    await video.nth(1).click()
    const before = await video.nth(1).getAttribute('data-id')
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [before], rows: [before] })

    // From empty space right of the texts, in the lower text lane, up and
    // left to inside the upper one: both lanes, and no video block.
    const [upper, lower] = await texts.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect()).sort((a, b) => a.top - b.top).map(({ left, top, right, bottom }) => ({ left, top, right, bottom })),
    )
    expect(lower.top, 'the two texts sit on two lanes').toBeGreaterThanOrEqual(upper.bottom)
    const from = { x: Math.max(upper.right, lower.right) + 40, y: lower.bottom - 4 }
    const to = { x: Math.min(upper.left, lower.left) + 10, y: upper.top + 4 }
    const pressed = await page.evaluate(({ x, y }) => {
      const element = document.elementFromPoint(x, y)
      return element?.matches('ol.tt-lane') ? element.getAttribute('aria-label') : element?.outerHTML.slice(0, 80)
    }, from)
    expect(pressed, 'the press lands on empty track space').toBe('Text track, lane 2')

    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 8 })
    const textIds = await texts.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.id ?? '').sort())
    // Selected as it is drawn, replacing the clip: in both views.
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: textIds, rows: textIds })

    // Drawn from the press to the pointer, inside the Timeline, above the blocks.
    const marquee = timelineRegion(page).getByTestId('tt-marquee')
    await expect(marquee).toBeVisible()
    const box = (await marquee.boundingBox())!
    // 1px either way: the box's corners are the pointer's sub-pixel positions.
    for (const [what, actual, expected] of [
      ['left', box.x, to.x],
      ['top', box.y, to.y],
      ['right', box.x + box.width, from.x],
      ['bottom', box.y + box.height, from.y],
    ] as const) {
      expect(Math.abs(actual - expected), `the marquee's ${what} edge is where the pointer went (${actual} vs ${expected})`).toBeLessThanOrEqual(1)
    }
    await expectWithin(marquee, timelineRegion(page), { what: 'the marquee' })
    await page.screenshot({ path: testInfo.outputPath('marquee.png') })

    // Escape, before the release, puts the clip back as the selection.
    await page.keyboard.press('Escape')
    await expect(marquee).toHaveCount(0)
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [before], rows: [before] })
    await page.mouse.up()
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [before], rows: [before] })

    // Drawn again and released: the release keeps both texts selected.
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 8 })
    await page.mouse.up()
    await expect(marquee).toHaveCount(0)
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: textIds, rows: textIds })
    // The drag left none of the panel's text selected.
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')

    // A plain click on empty track space still clears the selection.
    await page.mouse.click(from.x, from.y)
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [], rows: [] })
  })
})

test.describe('Delete on the selection (#1145, step 3)', () => {
  test('Delete removes the selected clip and text in one edit, from both views, and one Undo puts both back where they were', async ({
    page,
  }) => {
    await setUp(page)
    const video = blocks(page, 'Video track')
    const text = blocks(page, 'Text track')
    const ids = async () =>
      page.evaluate(() => {
        const of = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector), (el) => el.dataset.id ?? '')
        return {
          video: of('section[aria-label="Timeline"] ol[aria-label^="Video track"] > .tt-block'),
          text: of('section[aria-label="Timeline"] ol[aria-label^="Text track"] > .tt-block').sort(),
          sequenceRows: Array.from(
            document.querySelectorAll<HTMLElement>('section[aria-label="Timeline List"] ol[aria-label="Sequence"] > li'),
            (el) => el.dataset.selectionId ?? '',
          ),
        }
      })
    const before = await ids()
    expect(before.video).toHaveLength(3)
    expect(before.text).toHaveLength(2)
    expect(before.sequenceRows).toEqual(before.video)

    // The middle clip and one text, then Delete with the focus in the panel.
    await video.nth(1).click()
    await text.nth(0).click({ modifiers: [TOGGLE] })
    const gone = [await video.nth(1).getAttribute('data-id'), await text.nth(0).getAttribute('data-id')]
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [...gone].sort(), rows: [...gone].sort() })
    await page.keyboard.press('Delete')

    // Both are gone from both views, and nothing is left selected.
    await expect(video).toHaveCount(2)
    await expect(text).toHaveCount(1)
    await expect(rowsOf(page, 'Sequence')).toHaveCount(2)
    await expect(rowsOf(page, 'Text overlays')).toHaveCount(1)
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [], rows: [] })
    const after = await ids()
    expect(after.video).toEqual(before.video.filter((id) => id !== gone[0]))
    expect(after.text).toEqual(before.text.filter((id) => id !== gone[1]))
    // The focus is still in the Timeline, so Escape and Tab still reach it.
    expect(await page.evaluate(() => document.activeElement?.closest('section')?.getAttribute('aria-label'))).toBe('Timeline')

    // One Undo restores both, the clip in its place in the sequence.
    await page.keyboard.press(`${TOGGLE}+z`)
    await expect(video).toHaveCount(3)
    await expect(text).toHaveCount(2)
    await expect.poll(ids).toEqual(before)

    // Backspace does the same, here on one selected text.
    await text.nth(1).click()
    await page.keyboard.press('Backspace')
    await expect(text).toHaveCount(1)
    await expect(rowsOf(page, 'Text overlays')).toHaveCount(1)
  })
})

test.describe('dragging several selected blocks together (#1145, step 4a)', () => {
  test('two selected texts dragged by one are drawn moving together, land together as one edit, and one Undo puts both back', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    const texts = blocks(page, 'Text track')
    await expect(texts).toHaveCount(2)
    /** Each block's left edge, by id, and the texts' starts from their labels, in one page read. */
    const read = () =>
      page.evaluate(() => {
        const section = document.querySelector<HTMLElement>('section[aria-label="Timeline"]')!
        const of = (track: string) => Array.from(section.querySelectorAll<HTMLElement>(`ol[aria-label^="${track}"] > .tt-block`))
        const lefts = Object.fromEntries(
          [...of('Video track'), ...of('Text track')].map((el) => [el.dataset.id ?? '', el.getBoundingClientRect().left]),
        )
        const starts = Object.fromEntries(
          of('Text track').map((el) => [el.dataset.id ?? '', Number(/([\d.]+)s to [\d.]+s$/.exec(el.getAttribute('aria-label') ?? '')?.[1])]),
        )
        return { lefts, starts }
      })
    // Snap off, so the drop is where the pointer let go rather than a clip's edge.
    await timelineRegion(page).getByRole('button', { name: 'Snap' }).click()
    await texts.nth(0).click()
    await texts.nth(1).click({ modifiers: [TOGGLE] })
    const ids = [await texts.nth(0).getAttribute('data-id'), await texts.nth(1).getAttribute('data-id')] as string[]
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [...ids].sort(), rows: [...ids].sort() })
    const before = await read()
    const videoIds = Object.keys(before.lefts).filter((id) => !ids.includes(id))
    expect(videoIds).toHaveLength(3)

    // Held 60 px to the right by the first text: both texts are drawn 60 px
    // on, and the clips where they were.
    const box = (await texts.nth(0).boundingBox())!
    const x = box.x + 10
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 60, y, { steps: 10 })
    await expect(timelineRegion(page).locator('.tt-block-dragging')).toHaveCount(2)
    const held = await read()
    for (const id of ids) {
      expect(Math.abs(held.lefts[id] - before.lefts[id] - 60), `text ${id} is drawn 60 px on`).toBeLessThanOrEqual(1)
    }
    for (const id of videoIds) expect(held.lefts[id], `clip ${id} stays`).toBe(before.lefts[id])
    await timelineRegion(page).screenshot({ path: testInfo.outputPath('timeline-group-drag.png') })
    await page.mouse.up()

    // Dropped: both start later by the same amount, both are still selected,
    // and the clips have not moved.
    await expect.poll(async () => (await read()).starts[ids[0]]).toBeGreaterThan(before.starts[ids[0]])
    const after = await read()
    const moved = after.starts[ids[0]] - before.starts[ids[0]]
    expect(after.starts[ids[1]] - before.starts[ids[1]]).toBeCloseTo(moved, 2)
    for (const id of videoIds) expect(after.lefts[id]).toBe(before.lefts[id])
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [...ids].sort(), rows: [...ids].sort() })

    // One Undo puts both back.
    await page.keyboard.press(`${TOGGLE}+z`)
    await expect.poll(async () => (await read()).starts).toEqual(before.starts)
  })
})

test.describe('dragging several selected clips together (#1145, step 4b)', () => {
  test('two selected clips and a selected text follow the dragged clip, land as one run with the text moved by as much, as one edit; one Undo puts all back', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    const video = blocks(page, 'Video track')
    const texts = blocks(page, 'Text track')
    await expect(texts).toHaveCount(2)
    /** Every block's left edge and start, by id, the Video track's ids by where they are drawn, and the marker's middle: one page read. */
    const read = () =>
      page.evaluate(() => {
        const section = document.querySelector<HTMLElement>('section[aria-label="Timeline"]')!
        const of = (track: string) => Array.from(section.querySelectorAll<HTMLElement>(`ol[aria-label^="${track}"] > .tt-block`))
        const all = [...of('Video track'), ...of('Text track')]
        const lefts = Object.fromEntries(all.map((el) => [el.dataset.id ?? '', el.getBoundingClientRect().left]))
        const rights = Object.fromEntries(all.map((el) => [el.dataset.id ?? '', el.getBoundingClientRect().right]))
        const starts = Object.fromEntries(
          all.map((el) => [el.dataset.id ?? '', Number(/([\d.]+)s to [\d.]+s$/.exec(el.getAttribute('aria-label') ?? '')?.[1])]),
        )
        const order = of('Video track')
          .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
          .map((el) => el.dataset.id ?? '')
        const marker = section.querySelector('.tt-drop-marker')?.getBoundingClientRect()
        return { lefts, rights, starts, order, markerX: marker === undefined ? null : (marker.left + marker.right) / 2 }
      })
    const [one, two, three] = (await read()).order
    const title = await texts.nth(0).getAttribute('data-id')
    const other = await texts.nth(1).getAttribute('data-id')
    if (title === null || other === null) throw new Error('the texts have no ids')

    // The first and third clips and the first text are selected.
    await video.nth(0).click()
    await video.nth(2).click({ modifiers: [TOGGLE] })
    await texts.nth(0).click({ modifiers: [TOGGLE] })
    const moving = [one, three, title]
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [...moving].sort(), rows: [...moving].sort() })
    const before = await read()
    const length = before.starts[two] - before.starts[one]
    expect(length).toBeGreaterThan(0)

    // Held by the first clip, its middle moved just past the second clip's
    // middle: the run will land after the second clip.
    const box = (await video.nth(0).boundingBox())!
    const y = box.y + box.height / 2
    const from = box.x + box.width / 2
    const to = (before.lefts[two] + before.rights[two]) / 2 + 8
    await page.mouse.move(from, y)
    await page.mouse.down()
    await page.mouse.move(to, y, { steps: 12 })
    await expect(timelineRegion(page).locator('.tt-block-dragging')).toHaveCount(3)
    const held = await read()
    // Geometry: the three moving blocks are drawn by as much as the pointer
    // went, the second clip and the other text where they were, and the
    // marker on the second clip's right edge, where the run will land.
    const dx = to - from
    for (const id of moving) {
      expect(Math.abs(held.lefts[id] - before.lefts[id] - dx), `${id} is drawn ${dx} px on`).toBeLessThanOrEqual(1)
    }
    for (const id of [two, other]) expect(held.lefts[id], `${id} stays`).toBe(before.lefts[id])
    expect(held.markerX, 'the marker is drawn').not.toBeNull()
    expect(Math.abs(held.markerX! - before.rights[two]), 'the marker is on the second clip’s right edge').toBeLessThanOrEqual(1)
    await timelineRegion(page).screenshot({ path: testInfo.outputPath('timeline-clip-group-drag.png') })
    await page.mouse.up()

    // Dropped: the second clip first, then the run in its order. The first
    // clip starts one clip later, and the text with it; the other text has
    // not moved, and all three are still selected.
    await expect.poll(async () => (await read()).order).toEqual([two, one, three])
    const after = await read()
    expect(after.starts[one]).toBeCloseTo(before.starts[one] + length, 2)
    expect(after.starts[title]).toBeCloseTo(before.starts[title] + length, 2)
    expect(after.starts[other]).toBe(before.starts[other])
    await expect(timelineRegion(page).locator('.tt-drop-marker')).toHaveCount(0)
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [...moving].sort(), rows: [...moving].sort() })

    // One Undo puts the order and the text back.
    await page.keyboard.press(`${TOGGLE}+z`)
    await expect.poll(async () => (await read()).order).toEqual([one, two, three])
    expect((await read()).starts).toEqual(before.starts)
  })
})

test.describe("the Inspector's shared settings (#1145, step 5a)", () => {
  test('with two clips whose volumes differ, Volume shows Mixed; setting it to 0.5 sets both, and one Undo restores both', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Inspector', exact: true }).click()
    const video = blocks(page, 'Video track')
    /** The Volume the Inspector shows for one clip, selected alone. */
    const volumeOf = async (index: number) => {
      await video.nth(index).click()
      return inspector(page).getByRole('spinbutton', { name: `Volume of ${CLIP} at position ${index + 1} (0 to 4)` })
    }

    // The first clip at 2 and muted, the second left at 1 and unmuted.
    const first = await volumeOf(0)
    await first.fill('2')
    await first.press('Enter')
    await expect(first).toHaveValue('2')
    await inspector(page).getByRole('checkbox', { name: `Mute ${CLIP} at position 1` }).check()

    // Both selected: Volume and the fades, which they share, and Mute,
    // which every clip has. Volume differs, so it is empty and says Mixed.
    await video.nth(1).click({ modifiers: [TOGGLE] })
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toBeVisible()
    const volume = inspector(page).getByRole('spinbutton', { name: 'Volume of the 2 selected elements (0 to 4)' })
    await expect(volume).toHaveValue('')
    await expect(volume).toHaveAttribute('placeholder', 'Mixed')
    // Mute differs too, so its box is neither ticked nor clear.
    const mute = inspector(page).getByRole('checkbox', { name: 'Mute the 2 selected elements' })
    await expect(mute).toHaveJSProperty('indeterminate', true)
    await expect(inspector(page).getByRole('spinbutton', { name: 'Audio fade-in of the 2 selected elements in seconds' })).toHaveValue('0')
    // Every group they share is shown, the picture's under Picture (steps
    // 5c-i to 5c-iii), so no note names groups left out.
    await expect(inspector(page).getByText(/They also share/)).toHaveCount(0)

    // Rendered: every field sits inside the panel, the Mixed box included.
    const several = inspector(page).locator('.inspector-element')
    const fields: [Locator, string][] = [
      [volume, 'the Mixed Volume box'],
      [several.locator('.timeline-mute').filter({ hasText: 'Mute' }), 'Mute'],
      ...['in', 'out'].map((end): [Locator, string] => [
        several.getByRole('spinbutton', { name: `Audio fade-${end} of the 2 selected elements in seconds` }).locator('..'),
        `the fade-${end} box`,
      ]),
    ]
    for (const [field, what] of fields) await expectWithin(field, inspector(page), { axis: 'x', what })
    await expectNoWrap(several.getByText('Volume', { exact: true }), 'the Volume label')
    await page.screenshot({ path: testInfo.outputPath('inspector-mixed.png') })

    // Setting it gives both clips 0.5, and the field now shows it.
    await volume.fill('0.5')
    await volume.press('Enter')
    await expect(volume).toHaveValue('0.5')
    await expect(volume).not.toHaveAttribute('placeholder', 'Mixed')
    // Each kept its own mute.
    await expect(mute).toHaveJSProperty('indeterminate', true)

    // One Undo puts both back: Mixed again.
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(volume).toHaveValue('')
    await expect(volume).toHaveAttribute('placeholder', 'Mixed')

    // 1, the second clip's own value, is still new to the first, so it sets
    // both too; and one Undo takes that back as well.
    await volume.fill('1')
    await volume.press('Enter')
    await expect(volume).toHaveValue('1')
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(volume).toHaveAttribute('placeholder', 'Mixed')

    // Each clip alone: the first at 2 and muted, the second at 1.
    await expect(await volumeOf(0)).toHaveValue('2')
    await expect(inspector(page).getByRole('checkbox', { name: `Mute ${CLIP} at position 1` })).toBeChecked()
    await expect(await volumeOf(1)).toHaveValue('1')

    // Redo sets both to 1 again, and the first keeps its mute.
    await page.getByRole('button', { name: 'Redo timeline edit' }).click()
    await expect(await volumeOf(0)).toHaveValue('1')
    await expect(inspector(page).getByRole('checkbox', { name: `Mute ${CLIP} at position 1` })).toBeChecked()
    await expect(await volumeOf(1)).toHaveValue('1')
    await expect(inspector(page).getByRole('checkbox', { name: `Mute ${CLIP} at position 2` })).not.toBeChecked()
  })
})

test.describe("the Inspector's shared text style and shape timing (#1145, step 5b)", () => {
  test('two texts show their style, Mixed where it differs, and set Size and Font on both; two shape groups switch entrance each with its own length', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Inspector', exact: true }).click()
    const texts = blocks(page, 'Text track')
    await expect(texts).toHaveCount(2)

    // The first text alone: bold, Serif, red, size 0.12. The second stays as added.
    await texts.nth(0).click()
    await inspector(page).getByRole('checkbox', { name: 'Bold text overlay at position 1' }).check()
    await inspector(page).getByLabel('Color of text overlay at position 1').fill('#ff0000')
    await inspector(page).getByRole('combobox', { name: 'Font of text overlay at position 1' }).selectOption('serif')
    const size1 = inspector(page).getByRole('spinbutton', { name: 'Size of text overlay at position 1 (fraction of frame height)' })
    await size1.fill('0.12')
    await size1.press('Enter')
    await expect(size1).toHaveValue('0.12')

    // Both: Size, Font, Color and Bold differ, Italic agrees.
    await texts.nth(1).click({ modifiers: [TOGGLE] })
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toBeVisible()
    const who = 'the 2 selected elements'
    const size = inspector(page).getByRole('spinbutton', { name: `Size of ${who} (fraction of frame height)` })
    const font = inspector(page).getByRole('combobox', { name: `Font of ${who}` })
    const bold = inspector(page).getByRole('checkbox', { name: `Bold ${who}` })
    const italic = inspector(page).getByRole('checkbox', { name: `Italic ${who}` })
    await expect(size).toHaveValue('')
    await expect(size).toHaveAttribute('placeholder', 'Mixed')
    await expect(font).toHaveValue('')
    await expect(font.locator('option:checked')).toHaveText('Mixed')
    await expect(bold).toHaveJSProperty('indeterminate', true)
    await expect(italic).toHaveJSProperty('indeterminate', false)
    await expect(italic).not.toBeChecked()
    await expect(inspector(page).getByRole('spinbutton', { name: `Centre X of ${who} (0 to 1)` })).toHaveValue('0.5')
    await expect(inspector(page).getByRole('spinbutton', { name: `Fade-in of ${who} in seconds` })).toHaveValue('0')
    // A colour box cannot be empty, so the word stands beside it.
    await expect(inspector(page).locator('.inspector-mixed')).toHaveText('Mixed')
    // Text style is the only group texts hold, so nothing is left to name.
    await expect(inspector(page).getByText(/They also share/)).toHaveCount(0)

    // Rendered: the Style group's controls sit inside the panel, the Mixed
    // Font among them, and the Size label is on one line.
    const several = inspector(page).locator('.inspector-element')
    const fields: [Locator, string][] = [
      [font, 'the Mixed Font menu'],
      [size, 'the Mixed Size box'],
      [several.getByLabel(`Color of ${who}`), 'the Color box'],
      [several.locator('.inspector-mixed'), 'the Mixed beside Color'],
      [bold.locator('..'), 'Bold'],
      [italic.locator('..'), 'Italic'],
    ]
    for (const [field, what] of fields) await expectWithin(field, inspector(page), { axis: 'x', what })
    await expectNoWrap(several.getByText('Size', { exact: true }), 'the Size label')
    await page.screenshot({ path: testInfo.outputPath('inspector-text-mixed.png') })

    // Size 0.1 on both; each keeps its own Bold.
    await size.fill('0.1')
    await size.press('Enter')
    await expect(size).toHaveValue('0.1')
    await expect(bold).toHaveJSProperty('indeterminate', true)
    // Sans, the second text's own font, is new to the first, so it sets both.
    await font.selectOption('sans')
    await expect(font).toHaveValue('sans')
    // One Undo takes back the font on both, and leaves the size.
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(font).toHaveValue('')
    await expect(size).toHaveValue('0.1')
    // Black, which the mixed Color box reads as, still sets both: the box
    // holds a near-black, since picking the colour it holds changes nothing.
    const colorBox = several.getByLabel(`Color of ${who}`)
    await colorBox.fill('#000000')
    await expect(colorBox).toHaveValue('#000000')
    await expect(several.locator('.inspector-mixed')).toHaveCount(0)

    // Two shape groups: the first draws on, the second fades.
    await chooseFromAddMenu(page, ADD_SHAPES)
    await chooseFromAddMenu(page, ADD_SHAPES)
    const groups = blocks(page, 'Shapes track')
    await expect(groups).toHaveCount(2)
    await groups.nth(0).click()
    await inspector(page).getByRole('combobox', { name: 'Entrance of shape group at position 1' }).selectOption('draw-on')
    await expect(inspector(page).getByRole('spinbutton', { name: 'Draw-on time of shape group at position 1 in seconds' })).toHaveValue('1')
    await groups.nth(1).click({ modifiers: [TOGGLE] })
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toBeVisible()

    // The entrances differ: Entrance reads Mixed and no length is offered.
    const entrance = inspector(page).getByRole('combobox', { name: `Entrance of ${who}` })
    await expect(entrance).toHaveValue('')
    await expect(entrance.locator('option:checked')).toHaveText('Mixed')
    await expect(inspector(page).getByRole('spinbutton', { name: `Fade-in of ${who} in seconds` })).toHaveCount(0)
    await expect(inspector(page).getByRole('spinbutton', { name: `Draw-on time of ${who} in seconds` })).toHaveCount(0)
    await expectWithin(entrance, inspector(page), { axis: 'x', what: 'the Mixed Entrance menu' })
    await page.screenshot({ path: testInfo.outputPath('inspector-shapes-mixed.png') })

    // Fade on both: the first's draw-on of 1 s becomes a fade-in of 1 s, the
    // second keeps none, so the Fade in field reads Mixed.
    await entrance.selectOption('fade')
    await expect(entrance).toHaveValue('fade')
    const fadeIn = inspector(page).getByRole('spinbutton', { name: `Fade-in of ${who} in seconds` })
    await expect(fadeIn).toHaveAttribute('placeholder', 'Mixed')

    // Shows at 2 on both, then one Undo puts both back where they were.
    const start = inspector(page).getByRole('spinbutton', { name: `Start time of ${who} in seconds` })
    await expect(start).toHaveValue('0')
    await start.fill('2')
    await start.press('Enter')
    await expect(start).toHaveValue('2')
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(start).toHaveValue('0')
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(entrance).toHaveValue('')
  })
})

test.describe("the Inspector's shared Color and Orientation (#1145, step 5c-i)", () => {
  test('two clips show their Color and Orientation under Picture, Mixed where they differ; a dial, the look, the rotation and a flip set both, each keeping the rest, and one Undo restores both', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Inspector', exact: true }).click()
    const video = blocks(page, 'Video track')
    /** Selects one clip alone and opens its Picture group. */
    const pictureOf = async (index: number) => {
      await video.nth(index).click()
      const picture = inspector(page).getByRole('group', { name: 'Picture' })
      const disclosure = picture.getByRole('button', { name: 'Picture' })
      if ((await disclosure.getAttribute('aria-expanded')) === 'false') await disclosure.click()
      return picture
    }
    const position = (index: number) => `${CLIP} at position ${index + 1}`

    // The first clip: brightness 150, sepia, turned 90° and flipped
    // horizontally. The second stays as added.
    const first = await pictureOf(0)
    const brightness1 = first.getByRole('spinbutton', { name: `Brightness of ${position(0)} (percent)` })
    await brightness1.fill('150')
    await brightness1.press('Enter')
    await expect(brightness1).toHaveValue('150')
    await first.getByRole('combobox', { name: `Look of ${position(0)}` }).selectOption('sepia')
    await first.getByRole('button', { name: `Rotate ${position(0)} 90 degrees clockwise (currently 0 degrees)` }).click()
    await first.getByRole('checkbox', { name: `Flip ${position(0)} horizontally` }).check()

    // Both: Picture is closed at first, as one clip's is, and names what is set.
    await video.nth(1).click({ modifiers: [TOGGLE] })
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toBeVisible()
    const who = 'the 2 selected elements'
    const picture = inspector(page).getByRole('group', { name: 'Picture' })
    const disclosure = picture.getByRole('button', { name: 'Picture' })
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false')
    await expect(picture).toContainText('· Color, Orientation')
    await disclosure.click()

    const brightness = picture.getByRole('spinbutton', { name: `Brightness of ${who} (percent)` })
    const contrast = picture.getByRole('spinbutton', { name: `Contrast of ${who} (percent)` })
    const look = picture.getByRole('combobox', { name: `Look of ${who}` })
    const rotation = picture.getByRole('combobox', { name: `Rotation of ${who} (degrees clockwise)` })
    const flipH = picture.getByRole('checkbox', { name: `Flip ${who} horizontally` })
    const flipV = picture.getByRole('checkbox', { name: `Flip ${who} vertically` })
    await expect(brightness).toHaveValue('')
    await expect(brightness).toHaveAttribute('placeholder', 'Mixed')
    // Neither has a contrast set: both read 100.
    await expect(contrast).toHaveValue('100')
    await expect(look).toHaveValue('')
    await expect(look.locator('option:checked')).toHaveText('Mixed')
    await expect(rotation).toHaveValue('')
    await expect(rotation.locator('option:checked')).toHaveText('Mixed')
    await expect(flipH).toHaveJSProperty('indeterminate', true)
    await expect(flipV).toHaveJSProperty('indeterminate', false)
    await expect(flipV).not.toBeChecked()
    await expect(picture.getByRole('button', { name: `Reset color of ${who}` })).toBeEnabled()

    // Rendered: every control of both rows sits inside the panel, the Mixed
    // ones among them, and the row captions are each on one line.
    const fields: [Locator, string][] = [
      [brightness, 'the Mixed Brightness box'],
      [contrast, 'the Contrast box'],
      [picture.getByRole('spinbutton', { name: `Saturation of ${who} (percent)` }), 'the Saturation box'],
      [look, 'the Mixed Look menu'],
      [picture.getByRole('button', { name: `Reset color of ${who}` }), 'Reset color'],
      [rotation, 'the Mixed Rotation menu'],
      [flipH.locator('..'), 'Flip H'],
      [flipV.locator('..'), 'Flip V'],
      [picture.getByRole('button', { name: `Reset orientation of ${who}` }), 'Reset orientation'],
    ]
    for (const [field, what] of fields) await expectWithin(field, inspector(page), { axis: 'x', what })
    await expectNoWrap(picture.getByText('Orientation', { exact: true }), 'the Orientation caption')
    await page.screenshot({ path: testInfo.outputPath('inspector-picture-mixed.png') })

    // Brightness 80 on both; the look stays Mixed, since each keeps its own.
    await brightness.fill('80')
    await brightness.press('Enter')
    await expect(brightness).toHaveValue('80')
    await expect(look).toHaveValue('')
    // 180° on both; each keeps its own flip.
    await rotation.selectOption('180')
    await expect(rotation).toHaveValue('180')
    await expect(flipH).toHaveJSProperty('indeterminate', true)
    // Flip V on both.
    await flipV.check()
    await expect(flipV).toBeChecked()

    // Each clip alone: the first kept its sepia and its horizontal flip.
    const firstAfter = await pictureOf(0)
    await expect(firstAfter.getByRole('spinbutton', { name: `Brightness of ${position(0)} (percent)` })).toHaveValue('80')
    await expect(firstAfter.getByRole('combobox', { name: `Look of ${position(0)}` })).toHaveValue('sepia')
    await expect(firstAfter.getByRole('button', { name: `Rotate ${position(0)} 90 degrees clockwise (currently 180 degrees)` })).toBeVisible()
    await expect(firstAfter.getByRole('checkbox', { name: `Flip ${position(0)} horizontally` })).toBeChecked()
    await expect(firstAfter.getByRole('checkbox', { name: `Flip ${position(0)} vertically` })).toBeChecked()
    const secondAfter = await pictureOf(1)
    await expect(secondAfter.getByRole('spinbutton', { name: `Brightness of ${position(1)} (percent)` })).toHaveValue('80')
    await expect(secondAfter.getByRole('combobox', { name: `Look of ${position(1)}` })).toHaveValue('none')
    await expect(secondAfter.getByRole('button', { name: `Rotate ${position(1)} 90 degrees clockwise (currently 180 degrees)` })).toBeVisible()
    await expect(secondAfter.getByRole('checkbox', { name: `Flip ${position(1)} horizontally` })).not.toBeChecked()

    // Both again: each Undo takes one setting back on both, the flip, then
    // the rotation, then the brightness, which reads Mixed again.
    await video.nth(0).click({ modifiers: [TOGGLE] })
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toBeVisible()
    await expect(brightness).toHaveValue('80')
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(flipV).not.toBeChecked()
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(rotation).toHaveValue('')
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(brightness).toHaveAttribute('placeholder', 'Mixed')

    // Reset color on both is one edit: the summary no longer names Color,
    // and one Undo brings back the first clip's brightness and sepia.
    await picture.getByRole('button', { name: `Reset color of ${who}` }).click()
    await expect(brightness).toHaveValue('100')
    await expect(look).toHaveValue('none')
    await expect(picture.getByRole('button', { name: `Reset color of ${who}` })).toBeDisabled()
    await expect(picture).toContainText('· Orientation')
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(brightness).toHaveAttribute('placeholder', 'Mixed')
    await expect(look.locator('option:checked')).toHaveText('Mixed')
  })
})

test.describe("the Inspector's shared Crop, Background fill, Spotlight and Redact (#1145, steps 5c-ii and 5c-iii)", () => {
  test('two clips show each whole as None, the same value or Mixed under Picture; Clear on all clears it on both as one edit, and one Undo restores both', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Inspector', exact: true }).click()
    const video = blocks(page, 'Video track')
    /** Selects one clip alone and opens its Picture group. */
    const pictureOf = async (index: number) => {
      await video.nth(index).click()
      const picture = inspector(page).getByRole('group', { name: 'Picture' })
      const disclosure = picture.getByRole('button', { name: 'Picture' })
      if ((await disclosure.getAttribute('aria-expanded')) === 'false') await disclosure.click()
      return picture
    }
    const position = (index: number) => `${CLIP} at position ${index + 1}`
    /** Crops 10% off the clip's left and gives it a blurred background fill. */
    const cropAndBlur = async (index: number) => {
      const picture = await pictureOf(index)
      const left = picture.getByRole('spinbutton', { name: `Crop left of ${position(index)} (percent)` })
      await left.fill('10')
      await left.press('Enter')
      await expect(left).toHaveValue('10')
      await picture.getByRole('combobox', { name: `Background fill of ${position(index)}` }).selectOption('blur')
      return picture
    }

    // Both clips cropped and blurred alike; the first also hides a region.
    const first = await cropAndBlur(0)
    await first.getByRole('button', { name: `Add a redaction region on ${position(0)}` }).click()
    await cropAndBlur(1)

    // Both: Picture is closed at first and names the groups set on any.
    await video.nth(0).click({ modifiers: [TOGGLE] })
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toBeVisible()
    const who = 'the 2 selected elements'
    const picture = inspector(page).getByRole('group', { name: 'Picture' })
    const disclosure = picture.getByRole('button', { name: 'Picture' })
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false')
    await expect(picture).toContainText('· Crop, Background fill, Redact')
    await disclosure.click()

    const row = (name: string) => picture.getByRole('group', { name: `${name} of ${who}` })
    const clear = (what: string) => picture.getByRole('button', { name: `Clear the ${what} of ${who}` })
    // The same crop and fill on both read as their value; one region on one
    // clip and none on the other is Mixed; no spotlight on either is None.
    await expect(row('Crop')).toContainText('keeps 90% × 100% on all')
    await expect(row('Background fill')).toContainText('Blurred on all')
    await expect(row('Redact')).toContainText('Mixed')
    await expect(row('Spotlight')).toContainText('None')
    await expect(clear('spotlight regions')).toBeDisabled()
    await expect(clear('redaction regions')).toBeEnabled()
    await expect(picture.getByText(/To change the crop, background fill, spotlight regions and redaction regions themselves/)).toBeVisible()

    // Rendered: each row's reading and button sit inside the panel, and the
    // longest caption is on one line.
    const fields: [Locator, string][] = []
    for (const [name, what] of [
      ['Crop', 'crop'],
      ['Background fill', 'background fill'],
      ['Spotlight', 'spotlight regions'],
      ['Redact', 'redaction regions'],
    ]) {
      fields.push([row(name).locator('.inspector-whole-reading'), `the ${name} reading`], [clear(what), `Clear the ${what}`])
    }
    for (const [field, what] of fields) await expectWithin(field, inspector(page), { axis: 'x', what })
    await expectNoWrap(row('Background fill').getByText('Background fill', { exact: true }), 'the Background fill caption')
    await page.screenshot({ path: testInfo.outputPath('inspector-picture-whole.png') })

    // Clear on all, the regions: None, and nothing left to clear.
    await clear('redaction regions').click()
    await expect(row('Redact')).toContainText('None')
    await expect(clear('redaction regions')).toBeDisabled()
    await expect(picture).toContainText('· Crop, Background fill')
    // Clear on all, the crop: both clips uncropped, each keeping its fill.
    await clear('crop').click()
    await expect(row('Crop')).toContainText('None')
    await expect(row('Background fill')).toContainText('Blurred on all')

    for (const index of [0, 1]) {
      const alone = await pictureOf(index)
      await expect(alone.getByRole('spinbutton', { name: `Crop left of ${position(index)} (percent)` })).toHaveValue('0')
      await expect(alone.getByRole('button', { name: `Reset crop of ${position(index)}` })).toBeDisabled()
      await expect(alone.getByRole('combobox', { name: `Background fill of ${position(index)}` })).toHaveValue('blur')
    }

    // Both again: each Undo takes one Clear back on both.
    await video.nth(0).click({ modifiers: [TOGGLE] })
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toBeVisible()
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(row('Crop')).toContainText('keeps 90% × 100% on all')
    await expect(row('Redact')).toContainText('None')
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(row('Redact')).toContainText('Mixed')
  })
})

test.describe('several selected elements (#1145, step 1)', () => {
  test('Ctrl/Cmd-click on three blocks highlights all three in both views, and the Inspector counts them', async ({
    page,
  }) => {
    await setUp(page)
    const video = blocks(page, 'Video track')
    const text = blocks(page, 'Text track')
    await video.nth(0).click()
    await video.nth(2).click({ modifiers: [TOGGLE] })
    await text.nth(1).click({ modifiers: [TOGGLE] })
    await expect(selectedBlocks(page)).toHaveCount(3)
    await expect(selectedRows(page)).toHaveCount(3)
    const ids = [await video.nth(0).getAttribute('data-id'), await video.nth(2).getAttribute('data-id'), await text.nth(1).getAttribute('data-id')]
    const both = await selectedIds(page)
    expect(both.blocks).toEqual([...ids].sort())
    expect(both.rows).toEqual([...ids].sort())

    // Ctrl/Cmd-click on a row takes it out of the selection in both views.
    await rowsOf(page, 'Sequence').nth(2).locator(':scope > .timeline-entry-main .timeline-name').click({ modifiers: [TOGGLE] })
    await expect(selectedBlocks(page)).toHaveCount(2)
    await expect(selectedRows(page)).toHaveCount(2)
    await expect(video.nth(2)).not.toHaveAttribute('aria-current', 'true')

    // The Inspector, with a clip and a text selected, says how many, and
    // that they share no settings (#1145, step 5), so it shows no fields.
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Inspector', exact: true }).click()
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toBeVisible()
    await expect(inspector(page).getByText('These elements have no settings in common.')).toBeVisible()
    await expect(inspector(page).getByRole('spinbutton')).toHaveCount(0)
    await expect(inspector(page).getByRole('slider')).toHaveCount(0)
    // Its heading and note sit inside the panel, the heading on one line.
    const several = inspector(page).locator('.inspector-element')
    await expectWithin(several.getByRole('heading'), inspector(page), { what: 'the "2 elements" heading' })
    await expectWithin(several.locator('.placeholder'), inspector(page), { axis: 'x', what: 'the note under it' })
    await expectNoWrap(several.locator('.inspector-name'), 'the "2 elements" heading')

    // A plain click selects one alone again, and the Inspector shows it.
    await video.nth(1).click()
    await expect(selectedBlocks(page)).toHaveCount(1)
    await expect(selectedRows(page)).toHaveCount(1)
    await expect(inspector(page).getByRole('heading', { name: '2 elements' })).toHaveCount(0)
    await expect(inspector(page).locator('.inspector-name')).toHaveText(CLIP)

    // Escape clears every selected element.
    await video.nth(0).click({ modifiers: [TOGGLE] })
    await expect(selectedBlocks(page)).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(selectedBlocks(page)).toHaveCount(0)
    await expect(selectedRows(page)).toHaveCount(0)
  })

  test('Shift-click selects a run of one track in the Timeline, and of one section in the Timeline List', async ({
    page,
  }) => {
    await setUp(page)
    const video = blocks(page, 'Video track')
    const ids = await video.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.id ?? ''))
    await video.nth(0).click()
    await video.nth(2).click({ modifiers: ['Shift'] })
    // Polled: a click resolves once dispatched, not once rendered (quality-and-ci.md).
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: [...ids].sort(), rows: [...ids].sort() })

    // In the list: the anchor is still the first entry, so Shift-click on
    // the second row narrows the run to the first two.
    const sequenceRows = rowsOf(page, 'Sequence')
    await sequenceRows.nth(1).locator(':scope > .timeline-entry-main .timeline-name').click({ modifiers: ['Shift'] })
    await expect.poll(() => selectedIds(page)).toEqual({ blocks: ids.slice(0, 2).sort(), rows: ids.slice(0, 2).sort() })
    // Shift-press does not leave the page's text selected across the rows.
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')

    // A Shift-click in another section, away from the anchor's, selects that row alone.
    await rowsOf(page, 'Text overlays').nth(1).locator(':scope > .audio-track-strip').click({ modifiers: ['Shift'] })
    await expect(selectedRows(page)).toHaveCount(1)
    await expect(selectedBlocks(page)).toHaveCount(1)
  })

  test('after a Shift-click in the list, selecting that row from the Timeline still scrolls the list to it', async ({
    page,
  }) => {
    // #1202's review: the Shift-click left the anchor where it was but
    // marked the clicked row as selected in the list, and the stale mark
    // kept the list from scrolling when the Timeline selected that row.
    await setUp(page)
    const texts = rowsOf(page, 'Text overlays')
    await texts.nth(0).locator(':scope > .audio-track-strip').click()
    await texts.nth(1).locator(':scope > .audio-track-strip').click({ modifiers: ['Shift'] })
    await expect(selectedRows(page)).toHaveCount(2)
    const rowInPanel = () =>
      page.evaluate(() => {
        const list = document.querySelector('section[aria-label="Timeline List"]')!.getBoundingClientRect()
        const rows = document.querySelectorAll('ol[aria-label="Text overlays"] > li')
        const row = rows[rows.length - 1].getBoundingClientRect()
        return row.top >= list.top - 0.5 && row.bottom <= list.bottom + 0.5
      })
    await listRegion(page).evaluate((section) => {
      section.scrollTop = 0
    })
    // Below the panel's fold once scrolled to the top, so a scroll is needed.
    expect(await rowInPanel(), 'the second text row is out of view before the Timeline selects it').toBe(false)
    const id = await texts.nth(1).getAttribute('data-selection-id')
    await timelineRegion(page).locator(`.tt-block[data-id="${id}"]`).click()
    await expect(selectedRows(page)).toHaveCount(1)
    await expect.poll(rowInPanel, { message: 'the Timeline List scrolled to the row selected from the Timeline' }).toBe(true)
  })
})
