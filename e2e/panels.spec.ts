import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoVerticalPageScroll } from './layout'
import { DEFAULT_STACKED_TIMELINE_DIVIDER, DEFAULT_TIMELINE_DIVIDER, dragDivider } from './panelDividers'
import { showTimelineList } from './timelineListTab'
import { sineWav } from './sineWav'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { FRESH_PROFILE } from '../src/test/listLayout'

// This spec measures the fresh-profile default arrangement, which follows
// the window across 700px, so it starts with nothing stored rather than
// with the Timeline List layout every other spec starts from (#1143).
test.use({ storageState: FRESH_PROFILE })

type Page = import('@playwright/test').Page
type Box = { x: number; y: number; width: number; height: number }

/**
 * The editor's panels (#1103, part 1 of the customer's #1102). The customer
 * asked for panels like Premiere Pro's: rectangles that take up the
 * available space with no blank space between them, a window the site always
 * fits with no page scroll bar, panels that scroll inside themselves and
 * never change their own size, and borders that resize them when dragged.
 *
 * Every measurement is on a **populated** project (#549): 14 clips in the
 * library and 10 rows on the timeline, more than either panel shows at once.
 * An empty panel cannot overflow, and "never changes its own size" can only
 * be tested by giving a panel something to grow for.
 */

/**
 * The default's frames (#1143): `timeline` is the bottom stack, which holds
 * the Timeline List behind the graphical Timeline (and, on a narrow window,
 * the Inspector too), and `inspector` is the column on the right of a
 * desktop-width window.
 */
const PANELS = ['library', 'preview', 'timeline', 'inspector'] as const
type PanelId = (typeof PANELS)[number]

/** The divider's thickness (`DIVIDER_PX`, PanelLayout.css). */
const DIVIDER = 4
/** The smallest a drag leaves a panel (`MIN_PANEL_PX`). */
const MIN_PANEL = 80

/** The frame holding the panel, as its tab or one of its stack's. */
const frame = (page: Page, id: PanelId) => page.locator(`.panel-frame[data-panels~="${id}"]`)
const libraryDivider = (page: Page) => page.getByRole('separator', { name: 'Resize Media library | Preview' })
const timelineDivider = (page: Page) => page.getByRole('separator', { name: DEFAULT_TIMELINE_DIVIDER, exact: true })

async function boxOf(page: Page, selector: string): Promise<Box> {
  const box = await page.locator(selector).first().boundingBox()
  expect(box, `${selector} has no box`).not.toBeNull()
  return box!
}

/** Every panel's frame box, read in one page evaluation so all come from one layout. */
async function frameBoxes(page: Page): Promise<Record<PanelId, Box>> {
  return page.evaluate((ids) => {
    const boxes: Record<string, { x: number; y: number; width: number; height: number }> = {}
    for (const id of ids) {
      const rect = document.querySelector(`.panel-frame[data-panels~="${id}"]`)!.getBoundingClientRect()
      boxes[id] = { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    }
    return boxes
  }, PANELS as unknown as string[]) as Promise<Record<PanelId, Box>>
}

async function fillLibrary(page: Page, clips = 14) {
  await page.getByTestId('clip-file-input').setInputFiles(
    Array.from({ length: clips }, (_, i) => ({
      name: `clip-${String(i + 1).padStart(2, '0')}.wav`,
      mimeType: 'audio/wav',
      buffer: sineWav(0.2),
    })),
  )
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(clips)
}

async function fillTimeline(page: Page, rows = 10) {
  // Add ▾ is in the Timeline List, a tab behind the Timeline in the default
  // (#1143). Choosing it changes no frame.
  await showTimelineList(page)
  for (let i = 0; i < rows; i += 1) await chooseFromAddMenu(page, ADD_SLATE)
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(rows)
}

/**
 * The frames tile the editor's area: their outer edges are the area's
 * edges, and neighbours are apart by the divider and nothing more.
 * Tolerance 1px on every edge: box edges are fractional, and the divider is
 * exactly `DIVIDER` px, so a real gap — the 16px grid gap this replaced, or
 * a panel that stopped short — is many times larger.
 *
 * Two arrangements (#1143): the default on a desktop-width window (library
 * and preview side by side over the Timeline stack, and the Inspector on
 * the right at the area's full height), and on a window of 700px or less
 * the library, the preview and the stack one above the other at full width
 * (`NARROW_WINDOW_PX`), the Inspector a tab in the stack.
 */
async function expectTiled(page: Page, where: string, arrangement: 'desktop' | 'stacked' = 'desktop') {
  const area = await boxOf(page, 'main')
  const { library, preview, timeline, inspector } = await frameBoxes(page)
  const near = (actual: number, expected: number, what: string) =>
    expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected} (${where})`).toBeLessThanOrEqual(1)
  near(library.x, area.x, "library's left edge at the area's left")
  near(library.y, area.y, "library's top edge at the area's top")
  near(timeline.x, area.x, "timeline's left edge at the area's left")
  near(timeline.y + timeline.height, area.y + area.height, "timeline's bottom edge at the area's bottom")
  if (arrangement === 'stacked') {
    near(timeline.width, area.width, 'timeline spans the area')
    // The Inspector is a tab of the timeline's stack: the same frame.
    near(inspector.y, timeline.y, 'the Inspector is in the timeline stack')
    for (const [box, name] of [
      [library, 'library'],
      [preview, 'preview'],
    ] as const) {
      near(box.x, area.x, `${name}'s left edge at the area's left`)
      near(box.width, area.width, `${name} spans the area`)
    }
    near(preview.y, library.y + library.height + DIVIDER, 'preview starts one divider below the library')
    near(timeline.y, preview.y + preview.height + DIVIDER, 'timeline starts one divider below the preview')
    return
  }
  // The Inspector: the right edge, at the area's full height (#1143).
  near(inspector.x + inspector.width, area.x + area.width, "Inspector's right edge at the area's right")
  near(inspector.y, area.y, "Inspector's top edge at the area's top")
  near(inspector.y + inspector.height, area.y + area.height, "Inspector's bottom edge at the area's bottom")
  const editorRight = inspector.x - DIVIDER
  near(timeline.x + timeline.width, editorRight, 'timeline ends one divider before the Inspector')
  near(preview.y, area.y, "preview's top edge at the area's top")
  near(preview.x + preview.width, editorRight, 'preview ends one divider before the Inspector')
  near(preview.x, library.x + library.width + DIVIDER, 'preview starts one divider after the library')
  near(preview.height, library.height, 'library and preview share the top row')
  near(timeline.y, library.y + library.height + DIVIDER, 'timeline starts one divider below the top row')
}

test.describe('the default arrangement (#1143)', () => {
  test('on a fresh profile at 1280×720, the bottom holds two tabs with the Timeline in front, and the Inspector runs down the right edge at full height', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    const stack = page.getByRole('tablist', { name: 'Stacked panels: Timeline, Timeline List' })
    await expect(stack.getByRole('tab')).toHaveText(['Timeline', 'Timeline List'])
    await expect(stack.getByRole('tab', { name: 'Timeline', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(stack.getByRole('tab', { name: 'Timeline List', exact: true })).toHaveAttribute('aria-selected', 'false')
    await expect(page.getByRole('region', { name: 'Timeline', exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Inspector', exact: true })).toBeVisible()
    // Populated, so a panel has something to overflow with (#549).
    await fillLibrary(page, 6)
    await fillTimeline(page, 4)
    await stack.getByRole('tab', { name: 'Timeline', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Timeline', exact: true })).toBeVisible()

    await expectTiled(page, 'fresh profile at 1280×720')
    const area = await boxOf(page, 'main')
    const { library, preview, timeline, inspector } = await frameBoxes(page)
    // The bottom stack spans the editor below the top row, and the Inspector
    // is a column the area's height, a quarter of its width.
    expect(Math.abs(inspector.height - area.height), `Inspector height ${inspector.height} vs ${area.height}`).toBeLessThanOrEqual(1)
    expect(inspector.width / area.width, 'the Inspector takes about a quarter').toBeCloseTo(0.25, 1)
    expect(timeline.y, 'the stack is below the library and the preview').toBeGreaterThan(Math.max(library.y + library.height, preview.y + preview.height))
    await expectNoVerticalPageScroll(page, 'the default at 1280×720')
    await expectNoHorizontalScroll(page, 'the default at 1280×720')
    await page.screenshot({ path: testInfo.outputPath('default-layout-1280x720.png') })
  })
})

test.describe('panel layout (#1103)', () => {
  test('the panels tile the window edge to edge, and the page never scrolls, populated, at three sizes', async ({
    page,
  }) => {
    for (const size of [
      { width: 1280, height: 720 },
      { width: 1920, height: 1080 },
      { width: 360, height: 640 },
    ]) {
      await page.setViewportSize(size)
      await page.goto('./')
      await fillLibrary(page)
      await fillTimeline(page)
      const where = `populated at ${size.width}×${size.height}`
      await expectNoVerticalPageScroll(page, where)
      await expectNoHorizontalScroll(page, where)
      await expectTiled(page, where, size.width <= 700 ? 'stacked' : 'desktop')
      // The shell ends at the window's bottom: the area under the header is
      // exactly what the window leaves (ADR 0006), panels and all.
      const area = await boxOf(page, 'main')
      expect(Math.abs(area.y + area.height - size.height), `main's bottom at ${where}`).toBeLessThanOrEqual(1)
    }
  })

  test('a panel never changes its own size: filling the library and the timeline, and previewing a clip, leave every frame where it was', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    const empty = await frameBoxes(page)

    await fillLibrary(page)
    await fillTimeline(page)
    // A library clip in the preview (#403) swaps the preview's whole content.
    await page.getByRole('button', { name: 'Preview clip-01.wav' }).click()
    await expect(page.getByRole('button', { name: /Back to (the )?sequence/i })).toBeVisible()

    const full = await frameBoxes(page)
    for (const id of PANELS) {
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        expect(
          Math.abs(full[id][key] - empty[id][key]),
          `${id} ${key}: ${empty[id][key]} empty, ${full[id][key]} populated`,
        ).toBeLessThanOrEqual(0.5)
      }
    }

    // What no longer fits scrolls inside its own panel, and only there.
    const timeline = page.getByRole('region', { name: 'Timeline List' })
    const overflow = await timeline.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      overflowY: getComputedStyle(element).overflowY,
    }))
    expect(overflow.scrollHeight, 'the timeline has more rows than room').toBeGreaterThan(overflow.clientHeight)
    expect(overflow.overflowY).toBe('auto')
    await timeline.evaluate((element) => element.scrollTo({ top: element.scrollHeight }))
    await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem').last()).toBeInViewport()
    await expectNoVerticalPageScroll(page, 'populated, timeline scrolled to its end')
  })

  test('dragging a divider resizes its two neighbours by the distance dragged; the sizes survive a reload, and the arrow keys move it too', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    const before = await frameBoxes(page)

    const divider = await libraryDivider(page).boundingBox()
    const x = divider!.x + divider!.width / 2
    const y = divider!.y + divider!.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 100, y, { steps: 4 })
    await page.mouse.move(x + 200, y, { steps: 4 })
    await page.mouse.up()

    const near2 = (actual: number, expected: number, what: string) =>
      expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(2)
    const after = await frameBoxes(page)
    near2(after.library.width, before.library.width + 200, 'library width after a 200px drag')
    near2(after.preview.width, before.preview.width - 200, 'preview width after a 200px drag')
    near2(after.timeline.height, before.timeline.height, 'the timeline, across the other divider, is untouched')
    await expectTiled(page, 'after a drag')

    await page.reload()
    await expect(frame(page, 'library')).toBeVisible()
    const reloaded = await frameBoxes(page)
    near2(reloaded.library.width, after.library.width, 'library width after a reload')
    near2(reloaded.preview.width, after.preview.width, 'preview width after a reload')

    // The keyboard: a focused divider moves 10px per arrow, 50px with Shift.
    await timelineDivider(page).focus()
    await page.keyboard.press('ArrowUp')
    await expect
      .poll(async () => (await frameBoxes(page)).timeline.height)
      .toBeCloseTo(reloaded.timeline.height + 10, 0)
    await page.keyboard.press('Shift+ArrowDown')
    await expect
      .poll(async () => (await frameBoxes(page)).timeline.height)
      .toBeCloseTo(reloaded.timeline.height - 40, 0)
  })

  test("a focused divider's arrow keys move only the divider, never the playhead", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await fillTimeline(page, 2)
    const seek = page.getByRole('slider', { name: 'Seek within sequence' })
    await seek.fill('2')
    await expect(seek).toHaveValue('2')
    const before = (await frameBoxes(page)).library.width

    await libraryDivider(page).focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect.poll(async () => (await frameBoxes(page)).library.width).toBeCloseTo(before - 10, 0)
    await expect(seek).toHaveValue('2')
  })

  test('a narrow window stacks the panels until a divider moves, and the default follows the window across 700px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await expectTiled(page, 'desktop width, nothing stored')
    // Tag each panel's element: the stack moves the panels to other places
    // in the tree, and a panel that remounted there would lose its state
    // (expanded rows, an open menu) along with the tag.
    await page.evaluate(() => {
      for (const section of document.querySelectorAll<HTMLElement>('section.panel')) {
        ;(section as HTMLElement & { keptMark?: boolean }).keptMark = true
      }
    })
    const kept = () =>
      page.evaluate(() =>
        Array.from(
          document.querySelectorAll<HTMLElement>('section.panel'),
          (section) => (section as HTMLElement & { keptMark?: boolean }).keptMark === true,
        ),
      )
    const panels = (await kept()).length
    expect(panels, 'a section for every panel of the default').toBeGreaterThanOrEqual(PANELS.length)
    await page.setViewportSize({ width: 600, height: 720 })
    await expect(page.getByRole('separator', { name: DEFAULT_STACKED_TIMELINE_DIVIDER, exact: true })).toBeVisible()
    await expectTiled(page, 'narrowed to 600px, nothing stored', 'stacked')
    expect(await kept(), 'every panel is the element it was, not a remount').toEqual(Array(panels).fill(true))
    await page.setViewportSize({ width: 1280, height: 720 })
    await expect(timelineDivider(page)).toBeVisible()
    await expectTiled(page, 'widened again, nothing stored')
    expect(await kept(), 'every panel is still the element it was').toEqual(Array(panels).fill(true))

    // Once the user has moved a divider, that layout is theirs at every width.
    await timelineDivider(page).focus()
    await page.keyboard.press('ArrowUp')
    await page.setViewportSize({ width: 600, height: 720 })
    await expect(timelineDivider(page)).toBeVisible()
    await expectTiled(page, 'narrowed after a divider moved')
  })

  test('a divider dragged past a neighbour stops at the minimum panel size', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    const divider = await libraryDivider(page).boundingBox()
    const y = divider!.y + divider!.height / 2
    await page.mouse.move(divider!.x + 2, y)
    await page.mouse.down()
    await page.mouse.move(5, y, { steps: 6 })
    await page.mouse.up()
    let boxes = await frameBoxes(page)
    expect(Math.abs(boxes.library.width - MIN_PANEL), `library width ${boxes.library.width}`).toBeLessThanOrEqual(1)

    const lower = await timelineDivider(page).boundingBox()
    const x = lower!.x + lower!.width / 2
    await page.mouse.move(x, lower!.y + 2)
    await page.mouse.down()
    await page.mouse.move(x, 715, { steps: 6 })
    await page.mouse.up()
    boxes = await frameBoxes(page)
    expect(Math.abs(boxes.timeline.height - MIN_PANEL), `timeline height ${boxes.timeline.height}`).toBeLessThanOrEqual(1)
    await expectTiled(page, 'both dividers at their limits')
  })

  test('a long library list fills a library panel dragged tall, and scrolls inside it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await fillLibrary(page, 30)
    const list = page.getByRole('list', { name: 'Imported clips' })
    // The timeline down to its minimum: the library is now taller than half
    // the window, which #308's 50vh cap on the list would have left unused.
    await dragDivider(page, DEFAULT_TIMELINE_DIVIDER, { y: 720 })
    await expect
      .poll(async () => (await frameBoxes(page)).timeline.height)
      .toBeLessThanOrEqual(MIN_PANEL + 0.5)
    const measured = await list.evaluate((node) => {
      const panel = node.closest('section.panel')!
      const style = getComputedStyle(panel)
      const panelRect = panel.getBoundingClientRect()
      const rect = node.getBoundingClientRect()
      return {
        listBottom: rect.bottom,
        listHeight: rect.height,
        // The panel's content box: its border box less its bottom padding.
        contentBottom: panelRect.bottom - parseFloat(style.paddingBottom),
        scrolls: node.scrollHeight > node.clientHeight,
        window: innerHeight,
      }
    })
    expect(measured.listHeight, 'the list is taller than half the window').toBeGreaterThan(measured.window / 2)
    // 1px: fractional box edges. A list stopped short by a cap would end
    // tens of pixels above the panel's content box.
    expect(
      Math.abs(measured.contentBottom - measured.listBottom),
      `the list ends at the panel's content bottom: ${JSON.stringify(measured)}`,
    ).toBeLessThanOrEqual(1)
    expect(measured.scrolls, 'thirty clips still scroll inside the list').toBe(true)
  })

  test("the preview's picture keeps the frame's aspect inside its panel, wide or tall, for a 16:9 and a 9:16 canvas", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    const stage = page.getByTestId('preview-stage')

    /** The frame's box against the aspect the canvas asks for, read in one page evaluation. */
    async function expectFits(expected: number, where: string) {
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const panel = document.querySelector('.panel-frame[data-panel="preview"]')!.getBoundingClientRect()
              const picture = document.querySelector('[data-testid="preview-frame"]')!.getBoundingClientRect()
              const stageNode = document.querySelector('[data-testid="preview-stage"]')!
              const stageStyle = getComputedStyle(stageNode)
              const room = {
                width: stageNode.clientWidth - parseFloat(stageStyle.paddingLeft) - parseFloat(stageStyle.paddingRight),
                height: stageNode.clientHeight - parseFloat(stageStyle.paddingTop) - parseFloat(stageStyle.paddingBottom),
              }
              return {
                aspect: picture.width / picture.height,
                // The largest frame of that shape the stage holds (what Fit
                // to width, #667, did for one shape): it meets the stage's
                // room on one axis. 1px: fractional boxes.
                fills: Math.abs(picture.width - room.width) <= 1 || Math.abs(picture.height - room.height) <= 1,
                inside:
                  picture.left >= panel.left - 0.5 &&
                  picture.top >= panel.top - 0.5 &&
                  picture.right <= panel.right + 0.5 &&
                  picture.bottom <= panel.bottom + 0.5,
              }
            }),
          { message: `the picture's aspect and containment, ${where}` },
        )
        .toEqual({ aspect: expect.closeTo(expected, 2), fills: true, inside: true })
      const { aspect } = await page.evaluate(() => {
        const picture = document.querySelector('[data-testid="preview-frame"]')!.getBoundingClientRect()
        return { aspect: picture.width / picture.height }
      })
      expect(Math.abs(aspect / expected - 1), `aspect ${aspect} within 1% of ${expected}, ${where}`).toBeLessThanOrEqual(0.01)
    }
    const panelAspect = async () => {
      const panel = await frame(page, 'preview').boundingBox()
      return panel!.width / panel!.height
    }

    for (const [preset, expected] of [
      ['16:9', 16 / 9],
      ['9:16', 9 / 16],
    ] as const) {
      // A fresh page in the default layout, with a slate on the timeline.
      await page.evaluate(() => localStorage.clear())
      await page.goto('./')
      await fillTimeline(page, 1)
      await expect(stage).toBeVisible()
      await page.getByRole('combobox', { name: 'Canvas aspect' }).selectOption(preset)

      // Wide: a short top row, so the panel is wider than the picture.
      await timelineDivider(page).focus()
      for (let i = 0; i < 3; i += 1) await page.keyboard.press('Shift+ArrowUp')
      expect(await panelAspect(), `the panel is wider than a ${preset} picture`).toBeGreaterThan(expected)
      await expectFits(expected, `${preset} canvas, a wide preview panel`)

      // Tall: a narrow preview beside a wide library, under a tall top row.
      for (let i = 0; i < 8; i += 1) await page.keyboard.press('Shift+ArrowDown')
      await libraryDivider(page).focus()
      for (let i = 0; i < 14; i += 1) await page.keyboard.press('Shift+ArrowRight')
      if (preset === '16:9') {
        expect(await panelAspect(), `the panel is narrower than a ${preset} picture`).toBeLessThan(expected)
      }
      await expectFits(expected, `${preset} canvas, a tall preview panel`)
    }
  })
})
