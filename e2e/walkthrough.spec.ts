import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { expectNoHorizontalScroll } from './layout'

/**
 * Guide walkthroughs (#1303, the design the customer approved in #1301):
 * **Show me in my project** on the guide's Zooms section starts the Zoom
 * walkthrough, which shows the first step the project has not done, points
 * at its control and outlines it, and follows the user forwards and
 * backwards. The walkthrough never edits: every action below is the test's
 * own, as a user's would be.
 *
 * Each step's bubble says whether it found its control
 * (`data-target-found`), so a control that is renamed or moved out of the
 * walkthrough's reach fails here rather than leaving a bubble pointing at
 * nothing.
 */

const CLIP = 'trim-clip.webm'
const POSITION = `${CLIP} at position 1`

const bubble = (page: Page): Locator => page.getByTestId('walkthrough')
const inspector = (page: Page): Locator => page.getByRole('region', { name: 'Inspector', exact: true })
const timeline = (page: Page): Locator => page.getByRole('region', { name: 'Timeline', exact: true })

/** Waits for the bubble to show `step`, its control found, and returns its text. */
async function expectStep(page: Page, step: string): Promise<string> {
  await expect(bubble(page)).toHaveAttribute('data-step', step)
  await expect(bubble(page)).toHaveAttribute('data-target-found', 'true')
  await expect(page.getByTestId('walkthrough-highlight')).toBeVisible()
  return (await page.getByTestId('walkthrough-text').textContent()) ?? ''
}

async function chooseWorkspace(page: Page, label: string) {
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Workspace', exact: true }).click()
  await page.getByRole('menu', { name: 'Workspace' }).getByRole('menuitem', { name: label, exact: true }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
}

/** Ctrl+Z, from no text field: the app's Undo (the Timeline List's button sits behind its tab). */
async function undo(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+z')
}

/**
 * The bubble lies inside the window, and does not overlap the outline
 * around its control (which is the control's box grown by 3 px, so clear
 * of it is clear of the control). Both read in one page read, from the
 * same frame.
 */
async function expectBubbleClear(page: Page, what: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const bubble = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
          const outline = document.querySelector('[data-testid="walkthrough-highlight"]')!.getBoundingClientRect()
          const inside =
            bubble.left >= 0 && bubble.top >= 0 && bubble.right <= window.innerWidth && bubble.bottom <= window.innerHeight
          const overlaps =
            bubble.left < outline.right &&
            outline.left < bubble.right &&
            bubble.top < outline.bottom &&
            outline.top < bubble.bottom
          return { inside, overlaps }
        }),
      { message: `${what}: the bubble inside the window and off its control` },
    )
    .toEqual({ inside: true, overlaps: false })
}

/**
 * Whether the bubble overlaps the box of the element `selector` finds,
 * read in one page read so both boxes come from the same frame (#1313).
 * Null while that element is not on the page.
 */
const bubbleOverlaps = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const element = document.querySelector(selector)
    if (element === null) return null
    const other = element.getBoundingClientRect()
    const bubble = document.querySelector('[data-testid="walkthrough"]')!.getBoundingClientRect()
    return bubble.left < other.right && other.left < bubble.right && bubble.top < other.bottom && other.top < bubble.bottom
  }, selector)

/**
 * The bubble points at `control`: its outline holds the control's centre.
 * Read in one page read, so both boxes come from the same frame.
 */
async function expectOutlined(control: Locator, what: string) {
  await expect
    .poll(
      () =>
        control.evaluate((element) => {
          const box = element.getBoundingClientRect()
          const outline = document.querySelector('[data-testid="walkthrough-highlight"]')!.getBoundingClientRect()
          const x = box.left + box.width / 2
          const y = box.top + box.height / 2
          return outline.width > 0 && x > outline.left && x < outline.right && y > outline.top && y < outline.bottom
        }),
      { message: `the outline around ${what}` },
    )
    .toBe(true)
}

async function importClip(page: Page) {
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
  ])
}

/** Opens the guide at Zooms and presses Show me in my project. */
async function startZoomWalkthrough(page: Page) {
  await page.evaluate(() => {
    window.location.hash = '#guide/editing-video/zooms'
  })
  const guide = page.getByRole('complementary', { name: 'User Guide' })
  await expect(guide.getByRole('heading', { name: 'Zooms', exact: true })).toBeVisible()
  await guide.getByRole('button', { name: 'Show me in my project', exact: true }).click()
  await expect(bubble(page)).toBeVisible()
}

/** A clip on the timeline, selected, the Inspector open on it: a double-click on its block. */
async function setUp(page: Page) {
  await importClip(page)
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await timeline(page).locator('.tt-block').first().dblclick()
  await expect(inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true })).toBeVisible()
}

/** Next through the six settings steps, changing the scale on the first. */
async function walkSettings(page: Page, position = POSITION) {
  await expectStep(page, 'zoom-scale')
  await inspector(page).getByLabel(`Zoom 1 scale of ${position}`).fill('3')
  await inspector(page).getByLabel(`Zoom 1 scale of ${position}`).press('Enter')
  for (const step of ['zoom-scale', 'zoom-centre', 'zoom-at', 'zoom-in', 'zoom-hold', 'zoom-out']) {
    await expectStep(page, step)
    await bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
  }
}

// A new browser's layout: the Timeline and the Timeline List stacked, the
// Inspector at the right. The layout steps' own test below starts from
// others.
test.use({ storageState: FRESH_PROFILE })

test.describe('guide walkthroughs (#1303)', () => {
  test('from an empty project, the Zoom walkthrough leads through every step to its last bubble', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await startZoomWalkthrough(page)

    // Sample media is off in a new browser, so the first step offers
    // turning it on (#1306), or importing a clip, which this test does.
    expect(await expectStep(page, 'enable-sample-media')).toContain('Import clips')
    await expect(bubble(page)).toContainText('Step 1 of 13')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await expectStep(page, 'select-clip')
    await timeline(page).locator('.tt-block').first().dblclick()
    await expectStep(page, 'open-effect-menu')
    // The Inspector's Effects group opened with it, so its step was
    // skipped and the count went down by one.
    await expect(bubble(page)).toContainText('Step 4 of 11')
    await inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true }).click()
    await expectStep(page, 'choose-effect')
    await page.getByRole('menu', { name: `+ Effect on ${POSITION}` }).getByRole('menuitem', { name: 'Zoom', exact: true }).click()
    await walkSettings(page)

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('Done: your clip zooms in')
    const buttons = bubble(page).getByRole('button')
    await expect(buttons).toHaveCount(1)
    await expect(buttons).toHaveText('Close')
    // The zoom the user set is there, as they set it.
    await expect(inspector(page).getByLabel(`Zoom 1 scale of ${POSITION}`)).toHaveValue('3')
    await buttons.click()
    await expect(bubble(page)).toHaveCount(0)
  })

  // A brand-new project and a new browser: no clip, Sample media off
  // (#1306). The opening leads through turning the plugin on, adding the
  // Screen demo from Free media…, and closing each dialog, then on as
  // before. The bubble points at each control on the way.
  test('from an empty project with Sample media off, the opening leads through a sample clip to the last bubble (#1306)', async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000)
    const sample = 'Screen demo.webm'
    const position = `${sample} at position 1`
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await startZoomWalkthrough(page)

    const text = await expectStep(page, 'enable-sample-media')
    expect(text).toContain('Sample media')
    expect(text).toContain('Import clips')
    await expect(bubble(page)).toContainText('Step 1 of 13')
    const fileButton = page.getByRole('button', { name: 'File', exact: true })
    await expectOutlined(fileButton, 'File ▾')
    await fileButton.click()
    const plugins = page.getByRole('menu', { name: 'File menu' }).getByRole('menuitem', { name: 'Plugins…', exact: true })
    await expectOutlined(plugins, 'File ▾ › Plugins…')
    await plugins.click()
    const enable = page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Enable Sample media' })
    await expectOutlined(enable, 'Enable Sample media')
    await expectBubbleClear(page, 'Enable Sample media')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-enable-sample-media.png') })
    await enable.click()

    // Closing Plugins is a step now that it is needed: the total grows by one.
    await expectStep(page, 'close-plugins')
    await expect(bubble(page)).toContainText('Step 2 of 14')
    const closePlugins = page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close', exact: true })
    await expectOutlined(closePlugins, "the Plugins dialog's Close")
    await closePlugins.click()

    expect(await expectStep(page, 'add-clip')).toContain('Free media…')
    await expect(bubble(page)).toContainText('Step 3 of 14')
    const freeMedia = page.getByRole('button', { name: 'Free media…' })
    await expectOutlined(freeMedia, 'Free media…')
    await freeMedia.click()
    const dialog = page.getByRole('dialog', { name: 'Free media' })
    // The outline is around the Clips section, and the bubble keeps off it,
    // so every clip's Add can be pressed.
    const clips = dialog.getByRole('region', { name: 'Clips' })
    await expectOutlined(clips, "Sample media's Clips")
    await expectBubbleClear(page, "Sample media's Clips")
    const addSample = clips.getByRole('button', { name: 'Add Screen demo to the library' })
    await page.screenshot({ path: testInfo.outputPath('walkthrough-add-sample.png') })
    await addSample.click()
    await expect(dialog.getByRole('status')).toHaveText('Added Screen demo to the library.')

    await expectStep(page, 'close-free-media')
    await expect(bubble(page)).toContainText('Step 4 of 15')
    const closeFreeMedia = dialog.getByRole('button', { name: 'Close', exact: true })
    await expectOutlined(closeFreeMedia, "Free media's Close")
    await closeFreeMedia.click()

    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${sample} to timeline` }).click()
    await expectStep(page, 'select-clip')
    await timeline(page).locator('.tt-block').first().dblclick()
    await expectStep(page, 'open-effect-menu')
    // Six steps shown before it, the Effects group skipped as it opened.
    await expect(bubble(page)).toContainText('Step 7 of 14')
    await inspector(page).getByRole('button', { name: `+ Effect on ${position}`, exact: true }).click()
    await expectStep(page, 'choose-effect')
    await page.getByRole('menu', { name: `+ Effect on ${position}` }).getByRole('menuitem', { name: 'Zoom', exact: true }).click()
    await walkSettings(page, position)

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('Done: your clip zooms in')
    await expect(inspector(page).getByLabel(`Zoom 1 scale of ${position}`)).toHaveValue('3')
  })

  test('from a set-up project it starts at + Effect ▾, and going backwards brings earlier steps back', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await setUp(page)
    await startZoomWalkthrough(page)

    // The opening is done, so it is skipped and not counted.
    await expectStep(page, 'open-effect-menu')
    await expect(bubble(page)).toContainText('Step 1 of 8')
    await inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true }).click()
    await expectStep(page, 'choose-effect')
    // Closing the menu without choosing goes back a step.
    await page.keyboard.press('Escape')
    await expectStep(page, 'open-effect-menu')
    await inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true }).click()
    await page.getByRole('menu', { name: `+ Effect on ${POSITION}` }).getByRole('menuitem', { name: 'Zoom', exact: true }).click()
    await expectStep(page, 'zoom-scale')
    await bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
    await expectStep(page, 'zoom-centre')

    // Closing the Inspector halfway: the step that opens it comes back.
    await page.locator('.panel-tab-close[aria-label*="Inspector"]').first().click()
    expect(await expectStep(page, 'open-panel:inspector')).toContain('View ▾')
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Inspector', exact: true }).click()
    // Back where it was: Next on scale is remembered.
    await expectStep(page, 'zoom-centre')

    // Undo takes the zoom away, and the walkthrough goes back to + Effect ▾.
    await undo(page)
    await expectStep(page, 'open-effect-menu')
  })

  // The customer's sequence on #1310 (#1312): a clip with a zoom, the
  // Inspector showing. Closing the Inspector puts "Open the Inspector" in
  // front, and the total counts it while it is needed.
  test('a layout step counts as a step while it shows: Step 1 of 6, Inspector closed 1 of 7, reopened 1 of 6 (#1312)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await setUp(page)
    await inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true }).click()
    await page.getByRole('menu', { name: `+ Effect on ${POSITION}` }).getByRole('menuitem', { name: 'Zoom', exact: true }).click()
    await startZoomWalkthrough(page)

    await expectStep(page, 'zoom-scale')
    await expect(bubble(page)).toContainText('Step 1 of 6')
    await page.locator('.panel-tab-close[aria-label*="Inspector"]').first().click()
    await expectStep(page, 'open-panel:inspector')
    await expect(bubble(page)).toContainText('Step 1 of 7')
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Inspector', exact: true }).click()
    await expectStep(page, 'zoom-scale')
    await expect(bubble(page)).toContainText('Step 1 of 6')
  })

  test('starting and ending a walkthrough edits nothing', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await setUp(page)
    await startZoomWalkthrough(page)
    await expectStep(page, 'open-effect-menu')
    await bubble(page).getByRole('button', { name: 'End walkthrough', exact: true }).click()
    await expect(bubble(page)).toHaveCount(0)
    // The last edit is still the clip's add: one Undo empties the sequence.
    await undo(page)
    await expect(timeline(page).locator('.tt-block')).toHaveCount(0)
    await expectNoHorizontalScroll(page, 'after a walkthrough')
  })

  test('layout steps: a closed panel is opened from View ▾, a stacked one by its tab, a closed group by its heading', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await importClip(page)
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await chooseWorkspace(page, 'Basic Editing')
    await startZoomWalkthrough(page)

    // Basic Editing stacks the Timeline behind the Timeline List.
    expect(await expectStep(page, 'show-panel:tracks')).toContain('Timeline')
    await page.getByRole('tab', { name: 'Timeline', exact: true }).click()
    await expectStep(page, 'select-clip')
    // A single click selects without opening the Inspector (#1135), and
    // Basic Editing has none: the next step opens it from View ▾.
    await timeline(page).locator('.tt-block').first().click()
    expect(await expectStep(page, 'open-panel:inspector')).toContain('View ▾')
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Inspector', exact: true }).click()
    await expectStep(page, 'open-effect-menu')

    // A closed Effects group is a step of its own.
    await inspector(page).getByRole('group', { name: 'Effects', exact: true }).locator('> .timeline-picture-summary > .timeline-disclosure').click()
    await expectStep(page, 'effects-group')
    await inspector(page).getByRole('group', { name: 'Effects', exact: true }).locator('> .timeline-picture-summary > .timeline-disclosure').click()
    await expectStep(page, 'open-effect-menu')
  })

  test('Escape ends the walkthrough only from its bubble; elsewhere it keeps its own meaning', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await setUp(page)
    await startZoomWalkthrough(page)
    await expectStep(page, 'open-effect-menu')

    // Escape in the Timeline clears the selection, as it always does, and
    // the walkthrough follows: back to selecting the clip.
    await timeline(page).locator('.tt-block').first().focus()
    await page.keyboard.press('Escape')
    await expectStep(page, 'select-clip')

    // From the bubble, Escape ends it.
    await bubble(page).getByRole('button', { name: 'End walkthrough', exact: true }).focus()
    await page.keyboard.press('Escape')
    await expect(bubble(page)).toHaveCount(0)
    // The guide stayed open: its own Escape was not reached.
    await expect(page.getByRole('complementary', { name: 'User Guide' })).toBeVisible()
  })

  test('only a section with a walkthrough shows Show me in my project', async ({ page }) => {
    await page.goto('./')
    await page.evaluate(() => {
      window.location.hash = '#guide/editing-video/zooms'
    })
    const guide = page.getByRole('complementary', { name: 'User Guide' })
    await expect(guide.getByRole('button', { name: 'Show me in my project', exact: true })).toHaveCount(1)
    // It sits right under the Zooms heading, before the first paragraph.
    const follows = await guide.getByRole('heading', { name: 'Zooms', exact: true }).evaluate(
      (heading) => heading.nextElementSibling?.querySelector('button')?.textContent ?? null,
    )
    expect(follows).toBe('Show me in my project')
  })

  test('at 700×800 a control scrolled out of its panel is not outlined outside that panel (#1309)', async ({
    page,
  }, testInfo) => {
    // The narrow arrangement: the Inspector is a tab of the bottom stack, so
    // opening the zoom editor inline scrolls the panel and carries the
    // centre field up out of its visible box.
    await page.setViewportSize({ width: 700, height: 800 })
    await page.goto('./')
    await importClip(page)
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await timeline(page).locator('.tt-block').first().click()
    await page.getByRole('tab', { name: 'Inspector', exact: true }).click()
    await startZoomWalkthrough(page)
    await expectStep(page, 'open-effect-menu')
    await inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true }).click()
    await page.getByRole('menu', { name: `+ Effect on ${POSITION}` }).getByRole('menuitem', { name: 'Zoom', exact: true }).click()
    await expectStep(page, 'zoom-scale')
    await bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
    await expectStep(page, 'zoom-centre')
    await inspector(page).getByRole('button', { name: `Adjust Zoom 1 of ${POSITION} visually`, exact: true }).click()
    await expect(page.getByTestId('walkthrough')).toHaveAttribute('data-step', 'zoom-centre')

    // The outline, where it shows at all, lies inside the Inspector panel's
    // visible box; the panel and the outline read in one page read. 1 px for
    // sub-pixel edges.
    await expect
      .poll(
        () =>
          inspector(page).evaluate((region) => {
            const outline = document.querySelector<HTMLElement>('[data-testid="walkthrough-highlight"]')!
            const panel = region.getBoundingClientRect()
            if (outline.hidden) return { inside: true, outline: 'hidden' }
            const box = outline.getBoundingClientRect()
            const inside =
              box.left >= panel.left - 1 &&
              box.top >= panel.top - 1 &&
              box.right <= panel.right + 1 &&
              box.bottom <= panel.bottom + 1
            return { inside, outline: JSON.stringify({ box, panel }) }
          }),
        { message: 'the outline inside the Inspector panel after Adjust visually…' },
      )
      .toMatchObject({ inside: true })
    await page.screenshot({ path: testInfo.outputPath('walkthrough-centre-scrolled-700x800.png') })
  })

  // The bubble keeps clear of a menu the step has open (#1313, from the
  // customer's note on #1310): "Open the Timeline: View ▾ › Timeline" used
  // to sit right over the menu's Timeline item, so it could not be clicked.
  for (const [width, height] of [
    [1280, 800],
    [700, 800],
  ] as const) {
    test(`at ${width}×${height} the bubble moves off View ▾'s open menu, and Timeline is clicked through the real pointer (#1313)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height })
      await page.goto('./')
      await importClip(page)
      await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
      // Close the Timeline, so the walkthrough's step is to open it.
      await page.getByRole('button', { name: 'View', exact: true }).click()
      await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Timeline', exact: true }).click()
      await expect(timeline(page)).toHaveCount(0)
      await startZoomWalkthrough(page)
      expect(await expectStep(page, 'open-panel:tracks')).toContain('View ▾')

      await page.getByRole('button', { name: 'View', exact: true }).click()
      const item = page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Timeline', exact: true })
      await expect(item).toBeVisible()
      await expect
        .poll(() => bubbleOverlaps(page, '[role="menu"][aria-label="View menu"]'), {
          message: `${width}×${height}: the bubble off the open View menu`,
        })
        .toBe(false)
      await expectBubbleClear(page, `${width}×${height}, View ▾ open`)
      await page.screenshot({ path: testInfo.outputPath(`walkthrough-view-menu-${width}x${height}.png`) })
      // The real pointer, no force: the click lands on the item, not the bubble.
      await item.click()
      await expect(timeline(page)).toBeVisible()
      await expect(bubble(page)).not.toHaveAttribute('data-step', 'open-panel:tracks')
    })

    test(`at ${width}×${height} at the Zoom step the bubble keeps off the open + Effect ▾ menu (#1313)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height })
      await page.goto('./')
      await setUp(page)
      await startZoomWalkthrough(page)
      await expectStep(page, 'open-effect-menu')
      await inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true }).click()
      await expectStep(page, 'choose-effect')
      await expect(page.getByRole('menu', { name: `+ Effect on ${POSITION}` })).toBeVisible()
      await expect
        .poll(() => bubbleOverlaps(page, '[role="menu"]'), { message: `${width}×${height}: the bubble off the + Effect menu` })
        .toBe(false)
      await expectBubbleClear(page, `${width}×${height}, choose-effect`)
      await page.screenshot({ path: testInfo.outputPath(`walkthrough-effect-menu-${width}x${height}.png`) })
    })
  }

  // Rendered evidence (#1303, a new visible surface): at each size, on a
  // populated project, the bubble lies inside the window and clear of the
  // outlined control, at a step in the Timeline, one in the Inspector and
  // one on an open menu.
  for (const [width, height] of [
    [1280, 720],
    [360, 640],
  ] as const) {
    test(`at ${width}×${height} the bubble stays inside the window and off the control it points at`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height })
      await page.goto('./')
      await importClip(page)
      await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
      await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
      await startZoomWalkthrough(page)
      const where = `${width}×${height}`

      const check = async (step: string) => {
        await expectStep(page, step)
        await expectBubbleClear(page, `${where}, ${step}`)
        await page.screenshot({ path: testInfo.outputPath(`walkthrough-${step}-${width}x${height}.png`) })
      }
      await check('select-clip')
      await timeline(page).locator('.tt-block').first().dblclick()
      await check('open-effect-menu')
      await inspector(page).getByRole('button', { name: `+ Effect on ${POSITION}`, exact: true }).click()
      await check('choose-effect')
      await page.getByRole('menu', { name: `+ Effect on ${POSITION}` }).getByRole('menuitem', { name: 'Zoom', exact: true }).click()
      await check('zoom-scale')
      await expectNoHorizontalScroll(page, `${where} with a walkthrough running`)
    })
  }
})
