import { expect, test } from '@playwright/test'
import {
  expectAlignedRow,
  expectCovers,
  expectNoHorizontalScroll,
  expectNoVerticalPageScroll,
  expectNoWrap,
  expectWithin,
} from './layout'
import { DEFAULT_STACKED_TIMELINE_DIVIDER, dragDivider, expectDefaultArrangement, resetPanelLayout } from './panelDividers'
import { expectSameBox, expectTiled, layoutBoxes, populate } from './panelFrames'
import { showTimelineList } from './timelineListTab'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { FRESH_PROFILE } from '../src/test/listLayout'

// This spec measures the fresh-profile default arrangement, which follows
// the window across 700px, so it starts with nothing stored rather than
// with the Timeline List layout every other spec starts from (#1143).
test.use({ storageState: FRESH_PROFILE })

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

/**
 * The in-app user guide (#478, approved design #477, customer feedback
 * #476) in real Chromium: the Help ▾ menu's place in the header, the
 * guide's panel (#1106) — where it opens at both widths, and closing,
 * reopening, resizing and stacking it — the editor staying operable beside it,
 * deep links through the URL hash, search, and F1 — the rendered evidence
 * jsdom cannot give (`development.md`, "a new visible surface").
 */

const helpTrigger = (page: Page) => page.getByRole('button', { name: 'Help', exact: true })
const fileTrigger = (page: Page) => page.getByRole('button', { name: 'File', exact: true })
const helpMenu = (page: Page) => page.getByRole('menu', { name: 'Help menu' })
const guide = (page: Page) => page.getByRole('complementary', { name: 'User Guide' })
const searchField = (page: Page) => guide(page).getByRole('searchbox', { name: 'Search the user guide' })

async function openGuide(page: Page): Promise<Locator> {
  await helpTrigger(page).click()
  await helpMenu(page).getByRole('menuitem', { name: 'User Guide…' }).click()
  const panel = guide(page)
  await expect(panel).toBeVisible()
  return panel
}

test('Help ▾ sits beside File ▾ at its height, is keyboard-operable, and holds both help surfaces', async ({
  page,
}) => {
  await page.goto('./')
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 800, height: 1100 },
  ]) {
    await page.setViewportSize(viewport)
    await expectAlignedRow(fileTrigger(page).or(helpTrigger(page)), `File ▾ and Help ▾ at ${viewport.width}px`)
    const file = (await fileTrigger(page).boundingBox())!
    const help = (await helpTrigger(page).boundingBox())!
    const where = `at ${viewport.width}px: Help ${JSON.stringify(help)} against File ${JSON.stringify(file)}`
    expect(help.x, `${where}: Help is not to the right of File`).toBeGreaterThan(file.x + file.width - 1)
  }

  await page.setViewportSize({ width: 1280, height: 720 })
  await helpTrigger(page).focus()
  await page.keyboard.press('ArrowDown')
  await expect(helpMenu(page)).toBeVisible()
  const items = helpMenu(page).getByRole('menuitem')
  await expect(items).toHaveText(['User Guide…F1', 'Keyboard shortcuts…?'])
  await expect(items.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(sheet).toBeVisible()
  await expect(sheet).toContainText('Open the user guide')
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)

  // The menu-button contract (#412): Escape on the open menu refocuses the trigger.
  await helpTrigger(page).click()
  await expect(helpMenu(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(helpMenu(page)).toHaveCount(0)
  await expect(helpTrigger(page)).toBeFocused()
})

/** The guide panel's frame: its tab row, its body, its edges in the layout. */
const guideFrame = (page: Page) => page.locator('.panel-frame[data-panel="guide"]')
const guideTab = (page: Page) => page.getByRole('tab', { name: 'User Guide', exact: true })
const closeGuideTab = (page: Page) => page.getByRole('button', { name: 'Close User Guide panel', exact: true })
const viewTrigger = (page: Page) => page.getByRole('button', { name: 'View', exact: true })
const viewMenu = (page: Page) => page.getByRole('menu', { name: 'View menu' })

/** Presses F1 with nothing focused, as a reader in the editor would. */
async function pressF1(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.())
  await page.keyboard.press('F1')
}

for (const size of [
  { width: 1280, height: 720 },
  { width: 360, height: 640 },
]) {
  test(`F1 on a fresh profile opens the guide as a panel, and the panels and the guide tile the area, at ${size.width}×${size.height} on a populated project (#1106)`, async ({
    page,
  }, testInfo) => {
    const wide = size.width > 700
    await page.setViewportSize(size)
    await page.goto('./')
    await populate(page)
    await pressF1(page)
    const panel = guide(page)
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('heading', { level: 2, name: 'Quick Start' })).toBeVisible()
    await expect(searchField(page)).toBeFocused()
    expect(new URL(page.url()).hash).toBe('#guide/quick-start')

    const where = `guide open at ${size.width}×${size.height}`
    // The default's frames (#1143), and the guide beside them.
    const editor = wide ? ['library', 'preview', 'tracks timeline', 'inspector'] : ['library', 'preview', 'tracks timeline inspector']
    await expectTiled(page, where, [...editor, 'guide'])
    await expectNoVerticalPageScroll(page, where)
    await expectNoHorizontalScroll(page, where)

    // Where it opens: a column on the right, about 24rem, on a wide window;
    // along the bottom at the full width and half the height on a narrow one.
    const { area, frames } = await layoutBoxes(page)
    const box = frames.guide!
    expect(box.x + box.width, `${where}: the guide's right edge is the area's`).toBeCloseTo(area.x + area.width, 0)
    expect(box.y + box.height, `${where}: the guide's bottom edge is the area's`).toBeCloseTo(area.y + area.height, 0)
    if (wide) {
      expect(box.y, `${where}: the guide runs the area's full height`).toBeCloseTo(area.y, 0)
      // 384px of the area less the divider, as a share: 384 / 1280 of 1276.
      expect(Math.abs(box.width - (384 / area.width) * (area.width - 4)), `${where}: width ${box.width}`).toBeLessThanOrEqual(1)
      for (const id of editor) {
        expect(frames[id]!.x + frames[id]!.width, `${where}: ${id} left of the guide`).toBeLessThanOrEqual(box.x + 1)
      }
    } else {
      expect(box.x, `${where}: the guide runs the area's full width`).toBeCloseTo(area.x, 0)
      expect(Math.abs(box.height - (area.height - 4) / 2), `${where}: height ${box.height}`).toBeLessThanOrEqual(1)
      for (const id of editor) {
        expect(frames[id]!.y + frames[id]!.height, `${where}: ${id} above the guide`).toBeLessThanOrEqual(box.y + 1)
      }
    }

    // The guide fills its panel under the tab row, and scrolls inside it.
    const body = guideFrame(page).getByRole('tabpanel')
    await expectWithin(panel, body, { what: 'the guide in its panel' })
    await expectCovers(panel, body, { what: `the guide filling its panel at ${size.width}px` })
    await expectWithin(panel.getByRole('article'), panel, { axis: 'x', what: 'article' })
    if (wide) await expectNoWrap(panel.getByRole('navigation', { name: 'Contents' }).getByRole('link'), 'contents entry')

    // The human check for the PR's rendered evidence, re-taken every run.
    await page.screenshot({ path: testInfo.outputPath(`user-guide-panel-${size.width}.png`) })
  })
}

test('the guide panel has one close control, resizes, closes from its tab, reopens from View ▾ and Help ▾ where it was, and stacks with the Timeline (#1106)', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('./')
  // The guide's own mechanics, on the Timeline List layout every other spec
  // starts from: the List in a frame of its own to stack the guide with.
  await resetPanelLayout(page)
  await populate(page)
  const panel = await openGuide(page)
  const everything = ['library', 'preview', 'timeline', 'guide']
  await expectTiled(page, 'opened from Help ▾', everything)

  // One close control: the tab's ✕. The guide's own ✕ (#666) is gone.
  await expect(page.getByRole('button', { name: /close (the )?user guide/i })).toHaveCount(1)
  await expect(closeGuideTab(page)).toBeVisible()

  // Resized by the divider beside it, like any panel.
  const before = (await layoutBoxes(page)).frames.guide!
  await dragDivider(page, 'Resize Media library, Preview, Timeline List | User Guide', { x: before.x - 200 })
  await expect.poll(async () => (await layoutBoxes(page)).frames.guide!.width).toBeGreaterThan(before.width + 150)
  await expectTiled(page, 'resized', everything)
  const resized = (await layoutBoxes(page)).frames.guide!

  // Closed from its tab: gone, its room taken back, the hash cleared.
  await closeGuideTab(page).click()
  await expect(panel).toHaveCount(0)
  expect(new URL(page.url()).hash).toBe('')
  await expectTiled(page, 'closed from its tab', ['library', 'preview', 'timeline'])

  // View ▾ lists it, unchecked, and reopens it where it was, at its size.
  await viewTrigger(page).click()
  const item = viewMenu(page).getByRole('menuitemcheckbox', { name: 'User Guide' })
  await expect(item).toHaveAttribute('aria-checked', 'false')
  await item.click()
  await expect(panel).toBeVisible()
  expect(new URL(page.url()).hash).toBe('#guide/quick-start')
  expectSameBox((await layoutBoxes(page)).frames.guide, resized, 0.5, 'reopened from View ▾')

  // Closed from View ▾ this time, and reopened from Help ▾: the same place.
  await viewTrigger(page).click()
  await expect(viewMenu(page).getByRole('menuitemcheckbox', { name: 'User Guide' })).toHaveAttribute('aria-checked', 'true')
  await viewMenu(page).getByRole('menuitemcheckbox', { name: 'User Guide' }).click()
  await expect(panel).toHaveCount(0)
  expect(new URL(page.url()).hash).toBe('')
  await openGuide(page)
  expectSameBox((await layoutBoxes(page)).frames.guide, resized, 0.5, 'reopened from Help ▾')

  // Stacked with the Timeline by dragging its tab to the Timeline's middle.
  const timeline = (await layoutBoxes(page)).frames.timeline!
  const from = (await guideTab(page).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(timeline.x + timeline.width / 2, timeline.y + timeline.height / 2, { steps: 10 })
  await page.mouse.up()
  await expectTiled(page, 'stacked with the Timeline', ['library', 'preview', 'timeline guide'])
  await expect(panel).toBeVisible()
  await expect(guideTab(page)).toHaveAttribute('aria-selected', 'true')
  await expectCovers(panel, page.locator('.panel-frame[data-panels="timeline guide"]').getByRole('tabpanel'), {
    what: 'the guide filling the stack',
  })
  await page.screenshot({ path: testInfo.outputPath('user-guide-stacked-with-timeline.png') })

  // Behind the Timeline, F1 brings it to the front, on the page it was on.
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
  await expect(panel).toBeHidden()
  await pressF1(page)
  await expect(panel).toBeVisible()
  await expect(guideTab(page)).toHaveAttribute('aria-selected', 'true')
  // And so does a link to another page of the guide.
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
  await expect(panel).toBeHidden()
  await page.evaluate(() => {
    window.location.hash = '#guide/concepts'
  })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('heading', { level: 2, name: 'Concepts' })).toBeVisible()
  await expect(page.getByRole('button', { name: /close (the )?user guide/i })).toHaveCount(1)
})

test('opening and closing the guide on a fresh profile stores no layout, so the panels still follow the window across 700px (#1106)', async ({
  page,
}) => {
  // Before the guide was a panel, F1 changed nothing in the stored layout,
  // and the default arrangement followed the window across 700px until a
  // divider or a panel moved (#1103, Panels › Reset panel layout). Opening
  // the guide is neither, so it must not pin the desktop arrangement.
  // A tab brought to the front is stored apart from the layout, as a tab
  // choice that pins nothing (#1143), so it counts as no layout here.
  const stored = () =>
    page.evaluate(() => {
      const value = localStorage.getItem('browser-video-editor.panel-layout')
      return value === null || (JSON.parse(value) as { kind?: string } | null)?.kind === 'tabs' ? null : value
    })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('./')
  await populate(page)
  await pressF1(page)
  const panel = guide(page)
  await expect(panel).toBeVisible()
  expect(await stored(), 'F1 stores no layout').toBeNull()

  // Narrowed with the guide open: the phone arrangement, the guide along the bottom.
  await page.setViewportSize({ width: 360, height: 640 })
  await expect(page.getByRole('separator', { name: DEFAULT_STACKED_TIMELINE_DIVIDER, exact: true })).toBeVisible()
  await expectTiled(page, 'narrowed to 360px with the guide open', ['library', 'preview', 'tracks timeline inspector', 'guide'])
  await expect
    .poll(async () => {
      const { area, frames } = await layoutBoxes(page)
      const box = frames.guide!
      return {
        fullWidth: Math.abs(box.x - area.x) <= 1 && Math.abs(box.width - area.width) <= 1,
        atBottom: Math.abs(box.y + box.height - (area.y + area.height)) <= 1,
      }
    }, { message: 'the guide along the bottom at 360px' })
    .toEqual({ fullWidth: true, atBottom: true })

  // Closed from its tab, still nothing stored, and widened again: the
  // desktop default, which the window still decides.
  await closeGuideTab(page).click()
  await expect(panel).toHaveCount(0)
  expect(new URL(page.url()).hash).toBe('')
  expect(await stored(), 'closing the guide stores no layout').toBeNull()
  await page.setViewportSize({ width: 1280, height: 720 })
  // Not the library | preview divider, which the stacked arrangement has
  // too, so it was visible before the desktop one committed (#1150).
  await expectDefaultArrangement(page, 1280)
  await expectTiled(page, 'widened to 1280px after closing the guide', ['library', 'preview', 'tracks timeline', 'inspector'])

  // Moving a divider with the guide open is the user's arrangement, and is stored.
  await pressF1(page)
  await expect(panel).toBeVisible()
  const before = (await layoutBoxes(page)).frames.guide!
  await dragDivider(page, /\| User Guide$/, { x: before.x - 100 })
  await expect.poll(stored, { message: 'a divider moved beside the guide stores the layout' }).not.toBeNull()
  expect(await stored()).toContain('"guide"')
})

test('the editor stays operable beside the open panel, and Escape closes it only from inside', async ({
  page,
}) => {
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  await showTimelineList(page)
  await chooseFromAddMenu(page, ADD_SLATE)
  const panel = await openGuide(page)

  // A click on a timeline control and a transport key both still work.
  await page.getByRole('button', { name: 'Undo last timeline edit' }).focus()
  await page.keyboard.press('Escape')
  await expect(panel).toBeVisible()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.())
  await page.keyboard.press(' ')
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await page.keyboard.press(' ')
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible()
  await page.getByRole('button', { name: 'Collapse Color slate at position 1' }).click()
  await expect(page.getByRole('button', { name: 'Expand Color slate at position 1' })).toBeVisible()

  // Escape with focus inside: closed, focus back on Help ▾, hash gone.
  await searchField(page).focus()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(helpTrigger(page)).toBeFocused()
  expect(new URL(page.url()).hash).toBe('')
})

test('deep links: a #guide URL opens the panel on its heading, in-guide links stay in the panel, Back returns', async ({
  page,
}) => {
  await page.goto('./#guide/concepts/what-is-saved-where')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = guide(page)
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('heading', { level: 2, name: 'Concepts' })).toBeVisible()
  const heading = panel.getByRole('heading', { level: 3, name: 'What is saved where' })
  await expect(heading).toBeVisible()
  // Scrolled to: the heading's top sits inside the panel's scroll area,
  // near its top, and not under the sticky search band, the panel's header
  // inside the guide (#1106). Read in one poll, so the boxes come from one
  // render once the arrival has scrolled.
  const band = panel.getByRole('search')
  await expect
    .poll(async () => {
      const [panelBox, bandBox, headingBox] = await Promise.all([panel.boundingBox(), band.boundingBox(), heading.boundingBox()])
      return {
        inside: headingBox!.y >= panelBox!.y - 1,
        nearTop: headingBox!.y < panelBox!.y + panelBox!.height / 2,
        belowHeader: headingBox!.y >= bandBox!.y + bandBox!.height - 1,
      }
    }, { message: 'the deep link\'s heading in the panel, below its header' })
    .toEqual({ inside: true, nearTop: true, belowHeader: true })
  const scrolled = await panel.evaluate((el) => el.scrollTop)
  expect(scrolled, 'the panel scrolled to the heading').toBeGreaterThan(0)

  // A link in the article: the panel navigates, the page stays.
  const before = new URL(page.url())
  await panel.getByRole('navigation', { name: 'Contents' }).getByRole('link', { name: 'Quick Start' }).click()
  await expect(panel.getByRole('heading', { level: 2, name: 'Quick Start' })).toBeVisible()
  const after = new URL(page.url())
  expect(after.pathname).toBe(before.pathname)
  expect(after.hash).toBe('#guide/quick-start')
  await panel.getByRole('article').getByRole('link', { name: 'Concepts' }).click()
  await expect(panel.getByRole('heading', { level: 2, name: 'Concepts' })).toBeVisible()
  expect(new URL(page.url()).hash).toBe('#guide/concepts')

  await page.goBack()
  await expect(panel.getByRole('heading', { level: 2, name: 'Quick Start' })).toBeVisible()
  expect(new URL(page.url()).hash).toBe('#guide/quick-start')

  // Reloading with a `#guide/…` hash opens the panel there (#1106).
  await page.reload()
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('heading', { level: 2, name: 'Quick Start' })).toBeVisible()
  await expect(guideTab(page)).toBeVisible()
})

test('search: results as you type, the typed prefix highlighted, Enter opens the first hit', async ({
  page,
}) => {
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = await openGuide(page)
  await searchField(page).fill('proj')
  const results = panel.getByRole('list', { name: 'Search results' })
  await expect(results).toBeVisible()
  const marks = results.locator('mark')
  await expect(marks.first()).toBeVisible()
  for (const text of await marks.allInnerTexts()) expect(text.toLowerCase()).toBe('proj')
  await expect(panel.getByRole('status')).toContainText(/\d+ results? — Enter opens the first/)

  await page.keyboard.press('Enter')
  await expect(results).toHaveCount(0)
  await expect(searchField(page)).toHaveValue('')
  await expect(panel.getByRole('article')).toBeVisible()
  expect(new URL(page.url()).hash).toMatch(/^#guide\//)
})

test('search coverage (#479): one representative query per content section finds that section first', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = await openGuide(page)
  const results = panel.getByRole('list', { name: 'Search results' })
  // The first hit's "Section › heading" line names the section a reader
  // lands in; each query is a word the customer would type for that page.
  // (`rename` was the Media library query until the Timeline page (#480)
  // gained its own "Rename…" heading, which outranks a body mention.)
  for (const [query, section] of [
    ['thumbnail', 'Media library'],
    ['webcam', 'Recording'],
    ['autosave', 'Projects'],
  ] as const) {
    await searchField(page).fill(query)
    await expect(results.getByRole('button').first().locator('.user-guide-hit-where')).toContainText(
      section,
    )
  }
  // Not yet written: the Audio page (#481). The phrase must not land in one
  // of this PR's sections, which would mean a passage claiming that feature.
  await searchField(page).fill('duck others')
  const status = panel.getByRole('status')
  await expect(status).toBeVisible()
  for (const where of await results.locator('.user-guide-hit-where').allInnerTexts()) {
    expect(where, `"duck others" hit ${where}`).not.toMatch(/^(Media library|Recording|Projects)/)
  }

  // The rendered evidence for the new pages: Recording, scrolled to the top.
  await searchField(page).fill('')
  await panel.getByRole('navigation', { name: 'Contents' }).getByRole('link', { name: 'Recording' }).click()
  await expect(panel.getByRole('heading', { level: 2, name: 'Recording' })).toBeVisible()
  await expectNoWrap(panel.getByRole('navigation', { name: 'Contents' }).getByRole('link'), 'contents entry')
  await expectWithin(panel.getByRole('article'), panel, { axis: 'x', what: 'article' })
  await expectNoHorizontalScroll(page, 'guide on Recording at 1280px')
  await panel.screenshot({ path: testInfo.outputPath('user-guide-recording-1280.png') })
})

test('search coverage (#480): one representative query per content section finds that section first', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = await openGuide(page)
  const results = panel.getByRole('list', { name: 'Search results' })
  // The issue's own queries: the customer's example (Duplicate) first.
  for (const [query, section] of [
    ['duplicate', 'Timeline List'],
    ['crossfade', 'Editing video'],
  ] as const) {
    await searchField(page).fill(query)
    await expect(results.getByRole('button').first().locator('.user-guide-hit-where')).toContainText(
      section,
    )
  }
  // `snap` has two right answers since the Timeline's Snapping (#1141,
  // part 2), whose page comes first in the guide, so it is asserted as a
  // hit on each page rather than as the first hit, as #482's queries are.
  await searchField(page).fill('snap')
  for (const where of ['Visual editors › Snapping and guides', 'Timeline › Snapping']) {
    await expect(results.locator('.user-guide-hit-where').filter({ hasText: where }).first()).toBeVisible()
  }

  // The rendered evidence for the new pages: Timeline, scrolled to the top.
  await searchField(page).fill('')
  await panel.getByRole('navigation', { name: 'Contents' }).getByRole('link', { name: 'Timeline List', exact: true }).click()
  await expect(panel.getByRole('heading', { level: 2, name: 'Timeline List' })).toBeVisible()
  await expectNoWrap(panel.getByRole('navigation', { name: 'Contents' }).getByRole('link'), 'contents entry')
  await expectWithin(panel.getByRole('article'), panel, { axis: 'x', what: 'article' })
  await expectNoHorizontalScroll(page, 'guide on Timeline at 1280px')
  await panel.screenshot({ path: testInfo.outputPath('user-guide-timeline-1280.png') })
})

test('search coverage (#481): one representative query per content section finds that section first', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = await openGuide(page)
  const results = panel.getByRole('list', { name: 'Search results' })
  // The customer's own example first (#476): `duck others` is the Audio
  // page's heading of that name. The other three are section titles, which
  // the search ranks above every heading and body.
  for (const [query, where] of [
    ['duck others', 'Audio › Duck others'],
    ['subtitle', 'Text and subtitles'],
    ['playback', 'Preview and playback'],
    ['undo', 'Undo and redo'],
  ] as const) {
    await searchField(page).fill(query)
    await expect(results.getByRole('button').first().locator('.user-guide-hit-where')).toContainText(where)
  }

  // The rendered evidence for the new pages: Audio, scrolled to the top.
  await searchField(page).fill('')
  await panel.getByRole('navigation', { name: 'Contents' }).getByRole('link', { name: 'Audio', exact: true }).click()
  await expect(panel.getByRole('heading', { level: 2, name: 'Audio' })).toBeVisible()
  await expectNoWrap(panel.getByRole('navigation', { name: 'Contents' }).getByRole('link'), 'contents entry')
  await expectWithin(panel.getByRole('article'), panel, { axis: 'x', what: 'article' })
  await expectNoHorizontalScroll(page, 'guide on Audio at 1280px')
  await panel.screenshot({ path: testInfo.outputPath('user-guide-audio-1280.png') })
})

test('search coverage (#482): one representative query per content section finds that section first', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = await openGuide(page)
  const results = panel.getByRole('list', { name: 'Search results' })
  // A word the customer would type for each page. Three of the issue's own
  // queries land first on another page's heading — `permission` on
  // Recording's "Permissions and failures", `ctrl+z` on the Undo page's
  // chords, `slate` on Settings' "New still or slate duration" — each a
  // correct answer, so those three are asserted below as hits on their
  // pages rather than as first hits, and a page-specific word stands in.
  for (const [query, where] of [
    ['mp3', 'Export › Audio only: WebM/Opus and MP3'],
    ['plugin', 'Plugins'],
    ['step size', 'Settings › Step sizes: playhead nudge and jump'],
    ['shortcut', 'Keyboard shortcuts'],
    ['browser support', 'Troubleshooting › Browser support and feature detection'],
    ['remap', 'Glossary › Remap, speed segment and pause'],
  ] as const) {
    await searchField(page).fill(query)
    await expect(results.getByRole('button').first().locator('.user-guide-hit-where')).toContainText(where)
  }
  for (const [query, section] of [
    ['ctrl+z', 'Keyboard shortcuts'],
    ['permission', 'Troubleshooting'],
    ['slate', 'Glossary'],
  ] as const) {
    await searchField(page).fill(query)
    await expect(results.locator('.user-guide-hit-where').filter({ hasText: section }).first()).toBeVisible()
  }

  // The generated table (#482): the guide's Keyboard shortcuts page shows
  // the cheat sheet's rows, with the step sizes in force.
  await searchField(page).fill('')
  await panel.getByRole('navigation', { name: 'Contents' }).getByRole('link', { name: 'Keyboard shortcuts', exact: true }).click()
  await expect(panel.getByRole('heading', { level: 2, name: 'Keyboard shortcuts' })).toBeVisible()
  const table = panel.getByTestId('user-guide-shortcuts')
  await expect(table).toContainText('Step the playhead 0.1 s back / forward')
  await expect(table).toContainText('Open the user guide')
  await expectNoWrap(panel.getByRole('navigation', { name: 'Contents' }).getByRole('link'), 'contents entry')
  await expectWithin(panel.getByRole('article'), panel, { axis: 'x', what: 'article' })
  await expectWithin(table, panel, { axis: 'x', what: 'shortcut table' })
  // A combo never breaks mid-combo, and the Redo row's two alternatives sit
  // on separate lines rather than running together (#287's rule, here too).
  await expectNoWrap(table.locator('kbd'), 'key combo')
  const redo = table.getByRole('row').filter({ hasText: 'Redo' }).locator('kbd')
  await expect(redo).toHaveCount(2)
  const [first, second] = await Promise.all([redo.nth(0).boundingBox(), redo.nth(1).boundingBox()])
  expect(first, 'first Redo combo has a box').not.toBeNull()
  expect(second, 'second Redo combo has a box').not.toBeNull()
  expect(second!.y, 'the Redo combos stack on separate lines').toBeGreaterThanOrEqual(first!.y + first!.height)
  await expectNoHorizontalScroll(page, 'guide on Keyboard shortcuts at 1280px')
  // The screenshot shows the table, not the Contents above it.
  await table.scrollIntoViewIfNeeded()
  await panel.screenshot({ path: testInfo.outputPath('user-guide-shortcuts-1280.png') })
})

test('Quick Start screenshots (#483): every image loads and fits the panel', async ({ page }, testInfo) => {
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = await openGuide(page)
  await expect(panel.getByRole('heading', { level: 2, name: 'Quick Start' })).toBeVisible()
  const images = panel.getByRole('article').locator('img')
  await expect(images).toHaveCount(4)
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded()
    await expect(image).toBeVisible()
    // Loaded, not a broken-image glyph: a decoded picture has a natural size.
    await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await expectWithin(image, panel, { axis: 'x', what: 'Quick Start screenshot' })
    const alt = (await image.getAttribute('alt')) ?? ''
    expect(alt.length, 'alt text says what the reader should see').toBeGreaterThan(40)
  }
  await expectNoHorizontalScroll(page, 'guide on Quick Start with images at 1280px')
  // The rendered evidence: the first screenshot as the panel shows it.
  await images.first().scrollIntoViewIfNeeded()
  await panel.screenshot({ path: testInfo.outputPath('user-guide-quick-start-images-1280.png') })
})

test('Feature Index (#485): the customer’s own query lands, and every entry is a link', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = await openGuide(page)
  const results = panel.getByRole('list', { name: 'Search results' })

  // The customer's own example (#476). The criterion allows either the
  // Feature Index entry or the Audio page; the Audio page's own heading
  // wins, which is the better answer — the index would only point there.
  await searchField(page).fill('duck others')
  await expect(results.getByRole('button').first().locator('.user-guide-hit-where')).toContainText(
    'Audio › Duck others',
  )
  // …and the index is reachable by the same search, for a label whose page
  // does not spell it out.
  await searchField(page).fill('feature index')
  await expect(
    results.locator('.user-guide-hit-where').filter({ hasText: 'Feature Index' }).first(),
  ).toBeVisible()

  await searchField(page).fill('')
  const contents = panel.getByRole('navigation', { name: 'Contents' })
  await contents.getByRole('link', { name: 'Feature Index', exact: true }).click()
  await expect(panel.getByRole('heading', { level: 2, name: 'Feature Index' })).toBeVisible()

  const article = panel.getByRole('article')
  // Every entry carries at least one link, and they navigate inside the
  // panel: clicking one lands on the page it names without leaving the app.
  const entryLinks = article.getByRole('listitem').getByRole('link')
  expect(await entryLinks.count(), 'the index links its entries').toBeGreaterThan(150)
  await article.getByRole('link', { name: 'Audio › Duck others' }).first().click()
  await expect(panel.getByRole('heading', { level: 2, name: 'Audio' })).toBeVisible()
  await expect(panel.getByRole('heading', { level: 3, name: 'Duck others' })).toBeVisible()
  await page.goBack()
  await expect(panel.getByRole('heading', { level: 2, name: 'Feature Index' })).toBeVisible()

  await expectNoWrap(contents.getByRole('link'), 'contents entry')
  await expectWithin(article, panel, { axis: 'x', what: 'article' })
  // An entry is one line per control; a long one wraps within the panel
  // rather than pushing the panel sideways.
  await expectNoHorizontalScroll(page, 'guide on Feature Index at 1280px')
  // The screenshot shows the entries, not the Contents above them.
  const firstEntry = article.getByRole('listitem').first()
  await firstEntry.scrollIntoViewIfNeeded()
  await expect(firstEntry).toBeVisible()
  await panel.screenshot({ path: testInfo.outputPath('user-guide-feature-index-1280.png') })
})

test('a Contents link to the heading already showing scrolls back to it (#590)', async ({ page }) => {
  // #587: a Contents link scrolled to its heading once; scrolling back up
  // and clicking the same link again did nothing, because the place had not
  // changed. The panel is the scroll container, so "in view" is the
  // heading's top inside the panel's upper half — the same measure the
  // deep-link test uses.
  await page.goto('./#guide/editing-video')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = guide(page)
  await expect(panel.getByRole('heading', { level: 2, name: 'Editing video' })).toBeVisible()
  const link = panel.getByRole('navigation', { name: 'Contents' }).getByRole('link', { name: 'Zooms', exact: true })
  const heading = panel.getByRole('article').getByRole('heading', { name: 'Zooms', exact: true })
  const headingTopInPanel = async () => {
    const [panelBox, headingBox] = await Promise.all([panel.boundingBox(), heading.boundingBox()])
    return (headingBox!.y - panelBox!.y) / panelBox!.height
  }
  const inView = async () => {
    const top = await headingTopInPanel()
    return top >= -0.01 && top < 0.5
  }

  await link.click()
  await expect.poll(inView, { message: 'first click scrolls to the heading' }).toBe(true)
  expect(new URL(page.url()).hash).toBe('#guide/editing-video/zooms')

  // Back to the top of the panel, where the Contents list is: the heading
  // is now well below the panel's visible box.
  await panel.evaluate((el) => {
    el.scrollTop = 0
  })
  await expect.poll(headingTopInPanel, { message: 'scrolled away from the heading' }).toBeGreaterThan(1)

  await link.click()
  await expect.poll(inView, { message: 'the same link scrolls to the heading again' }).toBe(true)
  expect(new URL(page.url()).hash).toBe('#guide/editing-video/zooms')
})

test('opening a search hit, by click or by Enter, shows its heading and keeps focus on the search field (#616)', async ({
  page,
}) => {
  // #616: in Firefox the panel stayed near the top after a hit opened. Its
  // focus on the search field scrolled lazily, after the arrival had scrolled
  // to the heading, and put the panel back. "In view" is the measure the
  // deep-link and #590 tests use: the heading's top inside the panel's upper
  // half, polled, since the scroll lands after the click resolves.
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  const panel = await openGuide(page)
  const results = panel.getByRole('list', { name: 'Search results' })
  const heading = panel.getByRole('article').getByRole('heading', { level: 3, name: 'What is saved where' })
  const headingTopInPanel = async () => {
    const [panelBox, headingBox] = await Promise.all([panel.boundingBox(), heading.boundingBox()])
    return (headingBox!.y - panelBox!.y) / panelBox!.height
  }
  const inView = async () => {
    const top = await headingTopInPanel()
    return top >= -0.01 && top < 0.5
  }

  // By click.
  await searchField(page).fill('saved where')
  const firstHit = results.getByRole('button').first()
  await expect(firstHit.locator('.user-guide-hit-where')).toContainText('What is saved where')
  await firstHit.click()
  await expect(results).toHaveCount(0)
  await expect.poll(inView, { message: 'a clicked hit scrolls to its heading' }).toBe(true)
  await expect(searchField(page)).toBeFocused()
  expect(new URL(page.url()).hash).toBe('#guide/concepts/what-is-saved-where')

  // By Enter, from the top of the panel, where the heading is out of view.
  await panel.evaluate((el) => {
    el.scrollTop = 0
  })
  await expect.poll(headingTopInPanel, { message: 'scrolled away from the heading' }).toBeGreaterThan(1)
  await searchField(page).fill('saved where')
  await expect(firstHit.locator('.user-guide-hit-where')).toContainText('What is saved where')
  await page.keyboard.press('Enter')
  await expect(results).toHaveCount(0)
  await expect.poll(inView, { message: 'Enter on a hit scrolls to its heading' }).toBe(true)
  await expect(searchField(page)).toBeFocused()
})

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 800, height: 720 },
]) {
  test(`after a search hit opens, the search field stays in view, clear of the heading, and so do the next query's results; the tab's ✕ stays above it all (#666, #1106), at ${viewport.width}×${viewport.height} (#638)`, async ({
    page,
  }) => {
    // #638: opening a hit scrolls the panel to the hit's heading and puts
    // focus back on the search field. The field used to scroll away with the
    // article, so the next query was typed into a field nobody could see.
    // It is sticky now; the panel's scroll padding keeps the heading below
    // it. 800 wide was the narrow-window sheet until the guide became a
    // panel (#1106); it is kept as a second panel width.
    await page.goto('./')
    await page.setViewportSize(viewport)
    const panel = await openGuide(page)
    const field = searchField(page)
    const band = panel.getByRole('search')
    const heading = panel.getByRole('article').getByRole('heading', { level: 3, name: 'What is saved where' })
    const results = panel.getByRole('list', { name: 'Search results' })

    await field.fill('saved where')
    await expect(results.getByRole('button').first().locator('.user-guide-hit-where')).toContainText(
      'What is saved where',
    )
    await results.getByRole('button').first().click()
    await expect(results).toHaveCount(0)

    // Read together in one poll, so all three boxes come from one render.
    const geometry = async () => {
      const [panelBox, bandBox, fieldBox, headingBox] = await Promise.all([
        panel.boundingBox(),
        band.boundingBox(),
        field.boundingBox(),
        heading.boundingBox(),
      ])
      return {
        // The field lies inside the panel's visible box. 1px: the field's
        // border box against the panel's, both rounded by layout.
        fieldInView:
          fieldBox!.y >= panelBox!.y - 1 && fieldBox!.y + fieldBox!.height <= panelBox!.y + panelBox!.height + 1,
        // The heading starts at or below the sticky band — the whole sticky
        // header again since #1106 moved the title and ✕ to the tab — so
        // nothing covers it, and inside the panel's upper half, as #616's
        // test measures.
        headingClear: headingBox!.y >= bandBox!.y + bandBox!.height - 1,
        headingInUpperHalf: (headingBox!.y - panelBox!.y) / panelBox!.height < 0.5,
        // The panel really did scroll: the field would be in view anyway at
        // the top, which would prove nothing.
        scrolled: (await panel.evaluate((el) => el.scrollTop)) > 200,
      }
    }
    await expect
      .poll(geometry, { message: 'after the hit: field in view, heading clear of it and in the upper half' })
      .toEqual({ fieldInView: true, headingClear: true, headingInUpperHalf: true, scrolled: true })
    await expect(field).toBeFocused()

    // The next query, typed straight away: the field is still in view, and
    // so is the start of what it found.
    await page.keyboard.type('trim')
    await expect(field).toHaveValue('trim')
    await expect(results.getByRole('button').first()).toBeVisible()
    await expect
      .poll(
        async () => {
          const [panelBox, fieldBox, hitBox] = await Promise.all([
            panel.boundingBox(),
            field.boundingBox(),
            results.getByRole('button').first().boundingBox(),
          ])
          const bottom = panelBox!.y + panelBox!.height
          return {
            fieldInView: fieldBox!.y >= panelBox!.y - 1 && fieldBox!.y + fieldBox!.height <= bottom + 1,
            firstHitInView: hitBox!.y >= panelBox!.y - 1 && hitBox!.y < bottom,
          }
        },
        { message: 'typing the next query: field and first result in view' },
      )
      .toEqual({ fieldInView: true, firstHitInView: true })

    // #666 kept the title and ✕ in view with the field; since #1106 they
    // are the panel's tab, above the scrolling guide. An in-guide link's
    // arrival lands below the sticky band, and at the very end of a long
    // page the field is still in the panel's box, the tab and its ✕ are
    // still just above it, and ✕ — the element actually under its own
    // centre, not something scrolled over it — closes the panel.
    await field.fill('')
    const title = guideTab(page)
    const close = closeGuideTab(page)
    const inPanel = async (box: { y: number; height: number } | null) => {
      const panelBox = (await panel.boundingBox())!
      return box !== null && box.y >= panelBox.y - 1 && box.y + box.height <= panelBox.y + panelBox.height + 1
    }
    await panel.getByRole('article').getByRole('link', { name: 'colour slate' }).click()
    const arrival = panel.getByRole('article').getByRole('heading', { level: 3, name: 'The header' })
    await expect
      .poll(
        async () => {
          const [bandBox, arrivalBox] = await Promise.all([band.boundingBox(), arrival.boundingBox()])
          return {
            arrivalClear: arrivalBox!.y >= bandBox!.y + bandBox!.height - 1,
            arrivalInView: await inPanel(arrivalBox),
            scrolled: (await panel.evaluate((el) => el.scrollTop)) > 50,
          }
        },
        { message: 'an in-guide link lands its heading below the whole sticky header' },
      )
      .toEqual({ arrivalClear: true, arrivalInView: true, scrolled: true })

    await panel.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    // The tab row sits directly on top of the guide, inside its frame.
    const aboveGuide = async (box: { y: number; height: number } | null) => {
      const panelBox = (await panel.boundingBox())!
      const frameBox = (await guideFrame(page).boundingBox())!
      return box !== null && box.y >= frameBox.y - 1 && box.y + box.height <= panelBox.y + 1
    }
    await expect
      .poll(
        async () => {
          const [titleBox, closeBox, fieldBox] = await Promise.all([
            title.boundingBox(),
            close.boundingBox(),
            field.boundingBox(),
          ])
          const atEnd = await panel.evaluate((el) => el.scrollTop > 200 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1)
          const closeOnTop = await close.evaluate((button) => {
            const box = button.getBoundingClientRect()
            return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === button
          })
          return {
            atEnd,
            titleInView: await aboveGuide(titleBox),
            closeInView: await aboveGuide(closeBox),
            fieldInView: await inPanel(fieldBox),
            closeOnTop,
          }
        },
        { message: 'scrolled to the end: title, ✕ and field in view, ✕ on top' },
      )
      .toEqual({ atEnd: true, titleInView: true, closeInView: true, fieldInView: true, closeOnTop: true })
    await close.click()
    await expect(panel).toHaveCount(0)
    expect(new URL(page.url()).hash).toBe('')
  })
}

test('F1 opens the guide, and is inert while typing in a field (#478)', async ({ page }) => {
  await page.goto('./')
  await page.setViewportSize({ width: 1280, height: 720 })
  await showTimelineList(page)
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', {
    name: 'Duration of Color slate at position 1 in seconds',
  })
  await duration.focus()
  await page.keyboard.press('F1')
  await expect(guide(page)).toHaveCount(0)

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.())
  await page.keyboard.press('F1')
  await expect(guide(page)).toBeVisible()
  await expect(searchField(page)).toBeFocused()
})
