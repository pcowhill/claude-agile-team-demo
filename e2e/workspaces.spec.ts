import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoVerticalPageScroll } from './layout'
import { dragDivider, expectDefaultArrangement } from './panelDividers'
import { showTimelineList } from './timelineListTab'
import { sineWav } from './sineWav'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { FRESH_PROFILE } from '../src/test/listLayout'

/**
 * Workspaces (#1143, criteria 2 to 5): View ▾ › Workspace ▸ offers three
 * preset arrangements, `WORKSPACES` in `src/lib/panelLayout.ts`. Choosing
 * one stores it like any arrangement, so a divider dragged afterwards
 * survives a reload, and Reset panel layout returns to the default.
 *
 * On a fresh profile, so the default is what Reset returns to.
 */
test.use({ storageState: FRESH_PROFILE })

type Box = { x: number; y: number; width: number; height: number }
type Frame = 'library' | 'preview' | 'timeline' | 'tracks' | 'inspector'

/** The divider's thickness (`DIVIDER_PX`). */
const DIVIDER = 4

async function chooseWorkspace(page: Page, label: string) {
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Workspace', exact: true }).click()
  await page.getByRole('menu', { name: 'Workspace' }).getByRole('menuitem', { name: label, exact: true }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
}

/** The box of the frame holding each panel, as its own frame or a tab of a stack; null when it is closed. */
async function frameBoxes(page: Page): Promise<Record<Frame, Box | null>> {
  return page.evaluate(() => {
    const boxes: Record<string, { x: number; y: number; width: number; height: number } | null> = {}
    for (const id of ['library', 'preview', 'timeline', 'tracks', 'inspector']) {
      const rect = document.querySelector(`.panel-frame[data-panels~="${id}"]`)?.getBoundingClientRect()
      boxes[id] = rect === undefined ? null : { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    }
    return boxes
  }) as Promise<Record<Frame, Box | null>>
}

async function areaBox(page: Page): Promise<Box> {
  const box = await page.locator('main').boundingBox()
  expect(box, 'the editor area has no box').not.toBeNull()
  return box!
}

/** Within 1px: box edges are fractional, and a real misplacement is many pixels. */
const near = (actual: number, expected: number, what: string) =>
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(1)

/** A project with something in the panels that can overflow (#549): clips in the library, slates on the timeline. */
async function populate(page: Page) {
  await page.getByTestId('clip-file-input').setInputFiles(
    Array.from({ length: 8 }, (_, i) => ({ name: `clip-${i + 1}.wav`, mimeType: 'audio/wav', buffer: sineWav(0.2) })),
  )
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(8)
  await showTimelineList(page)
  for (let i = 0; i < 3; i += 1) await chooseFromAddMenu(page, ADD_SLATE)
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(3)
}

/** The bottom stack's tabs, in order, and which one is in front. */
async function expectStack(page: Page, tabs: string[], front: string) {
  const stack = page.getByRole('tablist', { name: `Stacked panels: ${tabs.join(', ')}` })
  await expect(stack.getByRole('tab')).toHaveText(tabs)
  await expect(stack.getByRole('tab', { name: front, exact: true })).toHaveAttribute('aria-selected', 'true')
}

test.describe('workspaces (#1143)', () => {
  test('each workspace from View ▾ gives the arrangement it states, at 1280×720, on a populated project', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await populate(page)
    const inspector = page.getByRole('region', { name: 'Inspector', exact: true })

    // Recording: the library and a large preview side by side over the
    // Timeline List, short. No Inspector and no graphical Timeline.
    await chooseWorkspace(page, 'Recording')
    await expect(inspector).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'Timeline', exact: true })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Timeline List', exact: true })).toBeVisible()
    let area = await areaBox(page)
    let boxes = await frameBoxes(page)
    expect(boxes.inspector, 'no Inspector frame').toBeNull()
    expect(boxes.tracks, 'no graphical Timeline frame').toBeNull()
    let { library, preview, timeline } = boxes as Record<Frame, Box>
    near(library.x, area.x, "Recording: the library's left at the area's")
    near(preview.y, library.y, 'Recording: the preview beside the library')
    near(preview.x, library.x + library.width + DIVIDER, 'Recording: the preview one divider after the library')
    near(preview.x + preview.width, area.x + area.width, "Recording: the preview's right at the area's")
    expect(preview.width / area.width, 'Recording: the preview takes most of the width').toBeGreaterThan(0.65)
    near(timeline.y, preview.y + preview.height + DIVIDER, 'Recording: the Timeline List one divider below')
    near(timeline.width, area.width, 'Recording: the Timeline List spans the area')
    near(timeline.y + timeline.height, area.y + area.height, "Recording: the Timeline List's bottom at the area's")
    expect(timeline.height / area.height, 'Recording: the Timeline List is short').toBeLessThan(0.3)
    await expectNoVerticalPageScroll(page, 'Recording at 1280×720')
    await expectNoHorizontalScroll(page, 'Recording at 1280×720')
    await page.screenshot({ path: testInfo.outputPath('workspace-recording-1280x720.png') })

    // Basic Editing: the library and the preview on top, the Timeline List in
    // front of the Timeline at the bottom. No Inspector.
    await chooseWorkspace(page, 'Basic Editing')
    await expectStack(page, ['Timeline List', 'Timeline'], 'Timeline List')
    await expect(inspector).toHaveCount(0)
    area = await areaBox(page)
    boxes = await frameBoxes(page)
    expect(boxes.inspector, 'no Inspector frame').toBeNull()
    ;({ library, preview, timeline } = boxes as Record<Frame, Box>)
    expect(boxes.tracks, 'the Timeline is in the bottom stack').toEqual(timeline)
    near(preview.y, library.y, 'Basic: the preview beside the library')
    near(preview.x + preview.width, area.x + area.width, "Basic: the preview's right at the area's")
    near(timeline.y, library.y + library.height + DIVIDER, 'Basic: the stack one divider below the top row')
    near(timeline.width, area.width, 'Basic: the stack spans the area')
    near(timeline.y + timeline.height, area.y + area.height, "Basic: the stack's bottom at the area's")
    await expectNoVerticalPageScroll(page, 'Basic Editing at 1280×720')
    await expectNoHorizontalScroll(page, 'Basic Editing at 1280×720')
    await page.screenshot({ path: testInfo.outputPath('workspace-basic-1280x720.png') })

    // Advanced Editing: the default's shape, the timelines taller, the
    // Inspector down the right edge at full height.
    await chooseWorkspace(page, 'Advanced Editing')
    await expectStack(page, ['Timeline', 'Timeline List'], 'Timeline')
    await expect(inspector).toBeVisible()
    area = await areaBox(page)
    boxes = await frameBoxes(page)
    const advanced = boxes as Record<Frame, Box>
    ;({ library, preview, timeline } = advanced)
    near(advanced.inspector.x + advanced.inspector.width, area.x + area.width, "Advanced: the Inspector's right at the area's")
    near(advanced.inspector.y, area.y, "Advanced: the Inspector's top at the area's")
    near(advanced.inspector.y + advanced.inspector.height, area.y + area.height, "Advanced: the Inspector's bottom at the area's")
    near(preview.x + preview.width, advanced.inspector.x - DIVIDER, 'Advanced: the preview ends one divider before the Inspector')
    near(timeline.x + timeline.width, advanced.inspector.x - DIVIDER, 'Advanced: the stack ends one divider before the Inspector')
    near(timeline.y, library.y + library.height + DIVIDER, 'Advanced: the stack one divider below the top row')
    expect(timeline.height, 'Advanced: the timelines are taller than the top row').toBeGreaterThan(library.height)
    await expectNoVerticalPageScroll(page, 'Advanced Editing at 1280×720')
    await expectNoHorizontalScroll(page, 'Advanced Editing at 1280×720')
    await page.screenshot({ path: testInfo.outputPath('workspace-advanced-1280x720.png') })

    // The default, for comparison: Reset panel layout.
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Reset panel layout', exact: true }).click()
    await expectDefaultArrangement(page, 1280)
    await expect(inspector).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('default-1280x720.png') })
  })

  test('after a workspace and a dragged divider, a reload keeps the dragged layout, and Reset panel layout restores the default', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('./')
    await chooseWorkspace(page, 'Basic Editing')
    await expectStack(page, ['Timeline List', 'Timeline'], 'Timeline List')
    const divider = 'Resize Media library, Preview | Timeline List, Timeline'
    const before = (await frameBoxes(page)).timeline!
    await dragDivider(page, divider, { y: before.y - 100 })
    await expect.poll(async () => (await frameBoxes(page)).timeline!.y).toBeLessThan(before.y - 90)
    const dragged = (await frameBoxes(page)).timeline!

    await page.reload()
    await expectStack(page, ['Timeline List', 'Timeline'], 'Timeline List')
    await expect(page.getByRole('region', { name: 'Inspector', exact: true })).toHaveCount(0)
    near((await frameBoxes(page)).timeline!.y, dragged.y, 'the dragged divider after a reload')

    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Reset panel layout', exact: true }).click()
    await expectDefaultArrangement(page, 1280)
    await expectStack(page, ['Timeline', 'Timeline List'], 'Timeline')
    await expect(page.getByRole('region', { name: 'Inspector', exact: true })).toBeVisible()
    // And the default is what a reload shows: nothing stored (Reset writes null).
    await page.reload()
    await expectDefaultArrangement(page, 1280)
    const stored = await page.evaluate(() => localStorage.getItem('browser-video-editor.panel-layout'))
    expect(JSON.parse(stored ?? 'null')).toBeNull()
  })

  test('on a narrow window each workspace is one full-width column, and an open User Guide panel stays open', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto('./')
    await expectDefaultArrangement(page, 360)
    for (const [label, bottom] of [
      ['Recording', null],
      ['Basic Editing', ['Timeline List', 'Timeline']],
      ['Advanced Editing', ['Timeline', 'Timeline List', 'Inspector']],
    ] as const) {
      await chooseWorkspace(page, label)
      if (bottom === null) await expect(page.getByRole('tab', { name: 'Timeline', exact: true })).toHaveCount(0)
      else await expectStack(page, [...bottom], bottom[0])
      const area = await areaBox(page)
      const { library, preview, timeline } = (await frameBoxes(page)) as Record<Frame, Box>
      for (const [box, name] of [
        [library, 'library'],
        [preview, 'preview'],
        [timeline, 'bottom'],
      ] as const) {
        near(box.x, area.x, `${label}: the ${name}'s left at the area's`)
        near(box.width, area.width, `${label}: the ${name} spans the area`)
      }
      near(preview.y, library.y + library.height + DIVIDER, `${label}: the preview below the library`)
      near(timeline.y, preview.y + preview.height + DIVIDER, `${label}: the bottom below the preview`)
      near(timeline.y + timeline.height, area.y + area.height, `${label}: the bottom's bottom at the area's`)
      await expectNoVerticalPageScroll(page, `${label} at 360×640`)
      await expectNoHorizontalScroll(page, `${label} at 360×640`)
    }

    // F1 opens the guide; choosing a workspace keeps it open.
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.())
    await page.keyboard.press('F1')
    const guide = page.getByRole('complementary', { name: 'User Guide' })
    await expect(guide).toBeVisible()
    await chooseWorkspace(page, 'Recording')
    await expect(page.getByRole('tab', { name: 'Timeline', exact: true })).toHaveCount(0)
    await expect(guide).toBeVisible()
  })
})
