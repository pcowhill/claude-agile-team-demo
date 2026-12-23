import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { chooseFromFileMenu } from './fileMenu'
import { confirmDisableIfAsked } from './pluginConfirm'
import { chooseEffect, chooseRowAction } from './timelineRowMenu'
import { ADD_SHAPES, ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'
import { sineWav } from './sineWav'
import { showTimelineList } from './timelineListTab'
import { FRESH_PROFILE } from '../src/test/listLayout'

/**
 * The Inspector panel (#1140, step 5 of the customer's #1135): the panel,
 * its opening routes, and each kind of element's settings in collapsible
 * groups. The controls are the Timeline List row's own, so an edit in
 * either is the same edit.
 *
 * Populated as the layout rules ask (#549): two video clips, a still and a
 * color slate on the sequence.
 */

const CLIP = 'trim-clip.webm'
const STILL = 'still.png'
const FIRST = `${CLIP} at position 1`

const inspector = (page: Page) => page.getByRole('region', { name: 'Inspector', exact: true })
const list = (page: Page) => page.getByRole('region', { name: 'Timeline List', exact: true })
const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const viewMenu = (page: Page) => page.getByRole('menu', { name: 'View menu' })

/** The names of the Inspector's groups, in order, with whether each is open. */
async function groupsOf(page: Page): Promise<string[]> {
  return await inspector(page)
    .locator('.inspector-group > .timeline-picture-summary > .timeline-disclosure')
    .evaluateAll((buttons) =>
      buttons.map((button) => `${button.textContent?.replace(/[▾▸]/g, '').trim()} ${button.getAttribute('aria-expanded') === 'true' ? 'open' : 'closed'}`),
    )
}

const groupToggle = (page: Page, name: string): Locator =>
  inspector(page).getByRole('group', { name, exact: true }).locator('> .timeline-picture-summary > .timeline-disclosure')

async function viewPanel(page: Page, title: string) {
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await viewMenu(page).getByRole('menuitemcheckbox', { name: title, exact: true }).click()
  await expect(viewMenu(page)).toHaveCount(0)
}

/** A plain grey still, 640×360. */
async function makeStill(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 360
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#888'
    ctx.fillRect(0, 0, 640, 360)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(base64, 'base64')
}

async function setUp(page: Page, viewport = { width: 1280, height: 900 }) {
  await page.setViewportSize(viewport)
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
    { name: STILL, mimeType: 'image/png', buffer: await makeStill(page) },
  ])
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${STILL} to timeline` }).click()
  await chooseFromAddMenu(page, ADD_SLATE)
  await expect(list(page).getByRole('list', { name: 'Sequence', exact: true }).locator(':scope > li')).toHaveCount(4)
}

/** Selects a sequence entry from the Timeline List, by a click on its name. */
async function selectRow(page: Page, index: number) {
  await list(page)
    .getByRole('list', { name: 'Sequence', exact: true })
    .locator(':scope > li')
    .nth(index)
    .locator(':scope > .timeline-entry-main .timeline-name')
    .click()
}

/** The other four kinds (#1140, part 2), one of each, on a clip in the sequence. */
const AUDIO = 'audio track tone.wav at position 1'
const OVERLAY = `overlay ${CLIP} at position 1`
const TEXT = 'text overlay at position 1'
const SHAPES = 'shape group at position 1'

async function setUpOtherKinds(page: Page, viewport = { width: 1280, height: 900 }) {
  await page.setViewportSize(viewport)
  await page.goto('./')
  await showTimelineList(page)
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(4) },
  ])
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
  await chooseClipAction(page, CLIP, 'Add as overlay')
  await chooseFromAddMenu(page, ADD_TEXT)
  await chooseFromAddMenu(page, ADD_SHAPES)
  for (const position of [AUDIO, OVERLAY, TEXT, SHAPES]) {
    await expect(list(page).getByRole('button', { name: `More actions for ${position}` })).toBeVisible()
  }
}

/**
 * The Inspector fits its panel's width: no horizontal scroll, and every
 * group and every control in one inside the panel's left and right edges.
 */
async function expectInspectorFits(page: Page, label: string) {
  const section = inspector(page)
  // The Name or Content field under the heading (#1190) is measured with
  // the groups: every single element has one.
  await expect(section.locator('.inspector-identity'), `${label}: its Name or Content field`).toHaveCount(1)
  const { scrollWidth, clientWidth } = await section.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }))
  const outside = await section.evaluate((element) => {
    const box = element.getBoundingClientRect()
    return Array.from(
      element.querySelectorAll(
        '.inspector-group, .inspector-group input, .inspector-group button, .inspector-group select, .inspector-identity, .inspector-identity input, .inspector-identity textarea',
      ),
    )
      .map((each) => ({ each, rect: each.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 0 && (rect.left < box.left - 0.5 || rect.right > box.right + 0.5))
      .map(({ each, rect }) => `${each.getAttribute('aria-label') ?? each.className} ${rect.left}–${rect.right}`)
  })
  // First, since it names what reaches past the edge.
  expect(outside, `${label}: outside the panel`).toEqual([])
  // 1 px for a sub-pixel content edge, as `expectNoHorizontalScroll` allows.
  expect(scrollWidth, `${label}: the Inspector scrolls sideways`).toBeLessThanOrEqual(clientWidth + 1)
}

/**
 * The Inspector at its narrowest in an ordinary window (#1362): the default
 * layout with the User Guide docked, as every *Show me in my project*
 * walkthrough runs. It is 222 px wide inside at 1280×800, where a label, its
 * number and its slider do not fit one line.
 */
test.describe('the Inspector beside the docked guide, in the default layout (#1362)', () => {
  // The layout under test is the one a new user gets, not the specs' own.
  test.use({ storageState: FRESH_PROFILE })

  // 3.5rem is the narrowest a slider gets beside its number; under it, or
  // with room to spare, it has its full 5rem.
  for (const [viewport, beside, narrowest] of [
    [{ width: 1280, height: 800 }, false, 56],
    [{ width: 1440, height: 900 }, true, 56],
    [{ width: 1920, height: 1080 }, true, 80],
  ] as const) {
    test(`at ${viewport.width}×${viewport.height} every kind's groups fit, each slider wide enough to drag`, async ({
      page,
    }, testInfo) => {
      await setUpOtherKinds(page, viewport)
      const clip = `${CLIP} at position 1`
      for (const effect of ['Zoom', 'Speed segment', 'Pause', 'Volume change']) await chooseEffect(page, clip, effect)
      for (const effect of ['Move', 'Volume change']) await chooseEffect(page, OVERLAY, effect)
      // The kinds placed by points rather than a box (#1413), beside the ellipse a group starts with.
      for (const kind of ['Badge', 'Arrow']) {
        await page.getByRole('button', { name: `Add a shape to ${SHAPES}`, exact: true }).first().click()
        await page.getByRole('menu', { name: `Add a shape to ${SHAPES}`, exact: true }).getByRole('menuitem', { name: kind, exact: true }).click()
      }
      await page.getByRole('button', { name: 'Help', exact: true }).click()
      await page.getByRole('menuitem', { name: 'User Guide…' }).click()
      await expect(page.getByRole('complementary', { name: 'User Guide' })).toBeVisible()

      for (const position of [clip, AUDIO, OVERLAY, TEXT, SHAPES]) {
        await chooseRowAction(page, position, 'Properties')
        await expect(inspector(page).locator('.inspector-element')).toBeVisible()
        // Every group opened, and what folds inside one.
        const closed = inspector(page).locator('.timeline-disclosure[aria-expanded="false"]')
        while ((await closed.count()) > 0) await closed.first().click()
        const what = `${position} at ${viewport.width} px, guide docked`
        await expectInspectorFits(page, what)

        const sliders = await inspector(page).evaluate((element) =>
          Array.from(element.querySelectorAll('.timeline-field')).map((field) => {
            const number = field.querySelector('input[type="number"]')!.getBoundingClientRect()
            const slider = field.querySelector('input[type="range"]')!
            const box = slider.getBoundingClientRect()
            return { name: slider.getAttribute('aria-label')!, width: box.width, below: box.top >= number.bottom }
          }),
        )
        // Half a pixel for a sub-pixel edge.
        expect(sliders.filter(({ width }) => width < narrowest - 0.5), `${what}: narrower than ${narrowest} px`).toEqual([])
        // On the wider windows every slider stays beside its number.
        if (beside) expect(sliders.filter(({ below }) => below), `${what}: under their number`).toEqual([])
        // A label breaks only when its pair has nothing else left to give:
        // "Volume change 1 at" does at 1280 in a wide system font, no other.
        const broken = await inspector(page)
          .locator('.timeline-labelled > span:first-child')
          .evaluateAll((labels) =>
            labels
              .filter((label) => {
                const range = document.createRange()
                range.selectNodeContents(label)
                return new Set(Array.from(range.getClientRects(), ({ top }) => Math.round(top))).size > 1
              })
              .map((label) => label.textContent),
          )
        expect(broken.filter((label) => beside || label !== 'Volume change 1 at'), `${what}: labels on two lines`).toEqual([])
        if (position === SHAPES) {
          // A point's x and y (#1413): on one line where the panel has room.
          // "Centre" just fills the 228 px line at 1440 in a wide system
          // font (DejaVu Sans), so only there may it take two.
          const points = await inspector(page)
            .locator('.shape-row-point')
            .evaluateAll((each) =>
              each.map((point) => {
                const [x, y] = Array.from(point.querySelectorAll('input'), (input) => input.getBoundingClientRect())
                return { point: point.firstElementChild!.textContent, oneLine: y.top < x.bottom }
              }),
            )
          expect(points.map(({ point }) => point), what).toEqual(['Centre', 'Tail', 'Tip'])
          const broken = points.filter(({ oneLine }) => !oneLine).map(({ point }) => point)
          if (beside) expect(broken.filter((point) => viewport.width > 1440 || point !== 'Centre'), `${what}: points on two lines`).toEqual([])
          await inspector(page).locator('.shape-row-point').first().scrollIntoViewIfNeeded()
          await page.screenshot({ path: testInfo.outputPath(`inspector-guide-${viewport.width}-shapes.png`) })
        }
        if (position === clip || position === OVERLAY) {
          expect(sliders.length, `${what}: sliders measured`).toBeGreaterThanOrEqual(6)
          await page.screenshot({ path: testInfo.outputPath(`inspector-guide-${viewport.width}-${position === clip ? 'clip' : 'overlay'}.png`) })
        }
      }
    })
  }
})

test.describe('the Inspector (#1140)', () => {
  test('a click leaves it closed, a double-click on a block opens it, and so does Properties; with nothing selected it says so', async ({
    page,
  }) => {
    await setUp(page)
    await viewPanel(page, 'Timeline')
    await expect(timeline(page)).toBeVisible()
    await expect(inspector(page)).toHaveCount(0)

    // Selecting does not open it (#1135).
    const firstBlock = timeline(page).locator('.tt-block-video').first()
    await firstBlock.click()
    await expect(firstBlock).toHaveAttribute('aria-current', 'true')
    await expect(inspector(page)).toHaveCount(0)

    // A double-click does, on the element double-clicked.
    const stillBlock = timeline(page).locator('.tt-block-image')
    await stillBlock.dblclick()
    await expect(inspector(page)).toBeVisible()
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${STILL}Still`)
    await expect(stillBlock).toHaveAttribute('aria-current', 'true')

    // Closed again, Properties in a row's ⋯ opens it on that row.
    await page.getByRole('button', { name: 'Close Inspector panel' }).click()
    await expect(inspector(page)).toHaveCount(0)
    await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
    await chooseRowAction(page, 'Color slate at position 4', 'Properties')
    await expect(inspector(page)).toBeVisible()
    await expect(inspector(page).locator('.inspector-heading')).toHaveText('Color slateColor slate')

    // Escape in the list clears the selection, and the Inspector says what
    // to do instead of showing nothing.
    await list(page).getByRole('button', { name: 'More actions for Color slate at position 4' }).focus()
    await page.keyboard.press('Escape')
    await expect(inspector(page)).toContainText(
      'Select an element in the Timeline or the Timeline List to see its settings.',
    )
    await expect(inspector(page).locator('.inspector-group')).toHaveCount(0)
  })

  test('from the keyboard (part 3): Tab reaches a lane, the arrows move along it, Space selects and Enter opens the Inspector', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await viewPanel(page, 'Timeline')
    await expect(timeline(page)).toBeVisible()
    const blocks = timeline(page).locator('.tt-block')
    await expect(blocks).toHaveCount(4)
    const ruler = timeline(page).getByRole('slider', { name: 'Playhead' })
    const playheadAt = await ruler.getAttribute('aria-valuenow')
    const stillBlock = timeline(page).locator('.tt-block-image')
    const unfocused = (await stillBlock.boundingBox())!

    // Tab from the ruler lands on the Video lane's first block: the only
    // lane with blocks, and nothing is selected yet.
    await ruler.focus()
    await page.keyboard.press('Tab')
    await expect(blocks.nth(0)).toBeFocused()
    // The arrows and Home / End move along the lane, not the playhead.
    await page.keyboard.press('ArrowRight')
    await expect(blocks.nth(1)).toBeFocused()
    await page.keyboard.press('End')
    await expect(blocks.nth(3)).toBeFocused()
    await page.keyboard.press('Home')
    await expect(blocks.nth(0)).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(stillBlock).toBeFocused()
    await expect(ruler).toHaveAttribute('aria-valuenow', playheadAt!)
    // Focus alone selects nothing.
    await expect(timeline(page).locator('.tt-block[aria-current="true"]')).toHaveCount(0)

    // The focus ring: drawn around the block without moving or resizing it.
    // A box measured in the same page read as the focus check.
    const focused = await stillBlock.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const lane = element.parentElement!.getBoundingClientRect()
      const style = getComputedStyle(element)
      return {
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        inLane: box.top >= lane.top - 0.5 && box.bottom <= lane.bottom + 0.5,
        outline: `${style.outlineStyle} ${style.outlineWidth}`,
      }
    })
    expect(focused.outline, 'the focused block has its ring').toBe('solid 2px')
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(focused.box[side] - unfocused[side]), `focus leaves the block's ${side} alone`).toBeLessThanOrEqual(0.5)
    }
    expect(focused.inLane, 'the focused block stays inside its lane').toBe(true)
    await timeline(page).screenshot({ path: testInfo.outputPath('timeline-block-focus.png') })

    // Space selects it, as a click does: the Inspector stays closed, and the
    // Preview does not start playing.
    await page.keyboard.press('Space')
    await expect(stillBlock).toHaveAttribute('aria-current', 'true')
    await expect(inspector(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible()

    // Enter on another block selects it and opens the Inspector on it, as a
    // double-click does.
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect(inspector(page)).toBeVisible()
    await expect(inspector(page).locator('.inspector-heading')).toHaveText('Color slateColor slate')
    await expect(blocks.nth(3)).toHaveAttribute('aria-current', 'true')
    // The lane's Tab stop is now that block.
    await expect(timeline(page).locator('.tt-block[tabindex="0"]')).toHaveCount(1)
    await expect(blocks.nth(3)).toHaveAttribute('tabindex', '0')
  })

  test('after a click on a block the transport keys still drive the Preview: the press leaves the focus on the panel, not the block', async ({
    page,
  }) => {
    // The mouse route as it was before the blocks took the focus (#1139): a
    // clicked block that held the focus would claim ← / → and Space, so →
    // would walk the focus to the next block and Space would select it
    // instead of playing (found in #1157's review).
    await setUp(page)
    await viewPanel(page, 'Timeline')
    const stillBlock = timeline(page).locator('.tt-block-image')
    const ruler = timeline(page).getByRole('slider', { name: 'Playhead' })
    await stillBlock.click()
    await expect(stillBlock).toHaveAttribute('aria-current', 'true')
    await expect(timeline(page)).toBeFocused()
    await expect(ruler).toHaveAttribute('aria-valuenow', '0')
    // → steps the playhead, and the selection stays on the still.
    await page.keyboard.press('ArrowRight')
    await expect(ruler).not.toHaveAttribute('aria-valuenow', '0')
    await expect(timeline(page)).toBeFocused()
    await expect(stillBlock).toHaveAttribute('aria-current', 'true')
    // Space plays.
    await page.keyboard.press('Space')
    await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
    await page.getByRole('button', { name: 'Pause preview' }).click()
    // The clicked block is its lane's Tab stop: Tab from the ruler lands on it.
    await ruler.focus()
    await page.keyboard.press('Tab')
    await expect(stillBlock).toBeFocused()
  })

  // Opening a closed panel gives the layout a new shape, and the panels that
  // move with it used to drop the focus to <body> (#1158): the next Tab went
  // to the first panel tab, and Esc no longer reached the Timeline.
  test('Enter on a focused block opens a closed Inspector and leaves the focus on the block (#1158)', async ({ page }) => {
    await setUp(page)
    await viewPanel(page, 'Timeline')
    const blocks = timeline(page).locator('.tt-block')
    await expect(blocks).toHaveCount(4)
    await timeline(page).getByRole('slider', { name: 'Playhead' }).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowRight')
    await expect(blocks.nth(1)).toBeFocused()
    await expect(inspector(page)).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(inspector(page)).toBeVisible()
    await expect(blocks.nth(1)).toHaveAttribute('aria-current', 'true')
    await expect(blocks.nth(1)).toBeFocused()
    // The keys still act on the lane: → moves on to the next block.
    await page.keyboard.press('ArrowRight')
    await expect(blocks.nth(2)).toBeFocused()
  })

  test('a double-click on a block opens a closed Inspector and leaves the focus on the Timeline, so Esc clears the selection (#1158)', async ({
    page,
  }) => {
    await setUp(page)
    await viewPanel(page, 'Timeline')
    const blocks = timeline(page).locator('.tt-block')
    await expect(blocks).toHaveCount(4)
    await expect(inspector(page)).toHaveCount(0)
    await blocks.nth(3).dblclick()
    await expect(inspector(page)).toBeVisible()
    await expect(blocks.nth(3)).toHaveAttribute('aria-current', 'true')
    await expect(timeline(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(timeline(page).locator('.tt-block[aria-current="true"]')).toHaveCount(0)
  })

  test("Properties in a Timeline List row's ⋯ opens a closed Inspector and leaves the focus on that ⋯ (#1158)", async ({ page }) => {
    // The same move: the menu hands the focus back to its ⋯ button, which
    // then lost it to <body> when the Timeline List moved over.
    await setUp(page)
    await expect(inspector(page)).toHaveCount(0)
    await chooseRowAction(page, 'Color slate at position 4', 'Properties')
    await expect(inspector(page)).toBeVisible()
    await expect(list(page).getByRole('button', { name: 'More actions for Color slate at position 4' })).toBeFocused()
  })

  test("a video clip's groups; an edit there is the row's edit, and Undo restores both", async ({ page }, testInfo) => {
    await setUp(page)
    await viewPanel(page, 'Inspector')
    await expect(inspector(page)).toContainText('Select an element')
    await selectRow(page, 0)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${CLIP}Video clip`)
    // Its groups, in the row's order. Picture starts closed, as in the row.
    expect(await groupsOf(page)).toEqual([
      'Timing open',
      'Audio open',
      'Picture closed',
      'Effects open',
      'Transition open',
    ])

    // Volume, typed in the Inspector, is the row's Volume at once.
    const name = new RegExp(`^Volume of ${CLIP.replace('.', '\\.')} at position 1 `)
    const inInspector = inspector(page).getByRole('spinbutton', { name })
    const inList = list(page).getByRole('spinbutton', { name })
    await expect(inList).toHaveValue('1')
    await inInspector.fill('0.5')
    await inInspector.press('Enter')
    await expect(inList).toHaveValue('0.5')
    await expect(inInspector).toHaveValue('0.5')
    // One undo step, for both.
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(inList).toHaveValue('1')
    await expect(inInspector).toHaveValue('1')

    // And the other way: a Mute ticked in the row shows in the Inspector.
    await list(page).getByRole('checkbox', { name: `Mute ${FIRST}` }).check()
    await expect(inspector(page).getByRole('checkbox', { name: `Mute ${FIRST}` })).toBeChecked()

    // Picture opened shows the row's picture controls.
    await groupToggle(page, 'Picture').click()
    await expect(inspector(page).getByRole('group', { name: 'Picture', exact: true })).toContainText('brightness')
    await page.screenshot({ path: testInfo.outputPath('inspector-video-clip.png') })

    // A still: no audio and no remapping, and a slate has no picture group.
    await selectRow(page, 2)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${STILL}Still`)
    expect(await groupsOf(page)).toEqual(['Timing open', 'Picture open', 'Effects open', 'Transition open'])
    await selectRow(page, 3)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText('Color slateColor slate')
    expect(await groupsOf(page)).toEqual(['Timing open', 'Effects open'])
  })

  test('a group closed stays closed for that kind of element, across elements and across closing the panel', async ({
    page,
  }) => {
    await setUp(page)
    await viewPanel(page, 'Inspector')
    await selectRow(page, 0)
    await groupToggle(page, 'Audio').click()
    await expect(groupToggle(page, 'Audio')).toHaveAttribute('aria-expanded', 'false')
    await expect(inspector(page).getByRole('spinbutton', { name: /^Volume of/ })).toHaveCount(0)

    // Another clip: Audio is still closed.
    await selectRow(page, 1)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${CLIP}Video clip`)
    await expect(groupToggle(page, 'Audio')).toHaveAttribute('aria-expanded', 'false')

    // Closed and reopened, the panel remembers it.
    await page.getByRole('button', { name: 'Close Inspector panel' }).click()
    await viewPanel(page, 'Inspector')
    await expect(groupToggle(page, 'Audio')).toHaveAttribute('aria-expanded', 'false')
    await expect(groupToggle(page, 'Timing')).toHaveAttribute('aria-expanded', 'true')
  })

  test('with the Visual effects plugin disabled, a picture effect shows in the Inspector as the row shows it', async ({
    page,
  }) => {
    await setUp(page)
    await chooseFromFileMenu(page, 'Plugins…')
    const dialog = page.getByRole('dialog', { name: 'Plugins' })
    await page.getByRole('button', { name: 'Enable Visual effects' }).click()
    await expect(page.getByRole('button', { name: 'Disable Visual effects' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await chooseEffect(page, FIRST, 'Vignette')
    await viewPanel(page, 'Inspector')
    await selectRow(page, 0)
    const rowInList = list(page).getByTestId('picture-effect-row')
    const rowInInspector = inspector(page).getByTestId('picture-effect-row')
    // The same row, field for field: its rendered text in each panel.
    await expect.poll(() => rowInInspector.innerText()).toBe(await rowInList.innerText())

    await chooseFromFileMenu(page, 'Plugins…')
    await page.getByRole('button', { name: 'Disable Visual effects' }).click()
    await confirmDisableIfAsked(page, 'Visual effects')
    await expect(page.getByRole('button', { name: 'Enable Visual effects' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(rowInList).toContainText('vignette 1 (unavailable) from')
    await expect(rowInInspector).toContainText('vignette 1 (unavailable) from')
    await expect.poll(() => rowInInspector.innerText()).toBe(await rowInList.innerText())
  })

  test("an audio track, an overlay, a text overlay and a shape group each show their groups, opened by Properties and by a double-click", async ({
    page,
  }, testInfo) => {
    await setUpOtherKinds(page)
    const kinds: { position: string; heading: string | RegExp; groups: string[] }[] = [
      { position: AUDIO, heading: 'tone.wavAudio track', groups: ['Timing open', 'Audio open', 'Effects open'] },
      {
        position: OVERLAY,
        heading: `${CLIP}Video overlay`,
        groups: ['Timing open', 'Placement open', 'Audio open', 'Picture closed', 'Effects open'],
      },
      { position: TEXT, heading: /Text overlay$/, groups: ['Timing open', 'Placement open', 'Style open'] },
      { position: SHAPES, heading: /Shape group$/, groups: ['Timing open', 'Shapes open'] },
    ]
    for (const { position, heading, groups } of kinds) {
      // Properties in the row's ⋯ opens it on that row, from closed.
      await chooseRowAction(page, position, 'Properties')
      await expect(inspector(page), position).toBeVisible()
      await expect(inspector(page).locator('.inspector-heading'), position).toHaveText(heading)
      expect(await groupsOf(page), position).toEqual(groups)
      if (position === OVERLAY) {
        await groupToggle(page, 'Picture').click()
        await expect(inspector(page).getByRole('group', { name: 'Picture', exact: true })).toContainText('brightness')
        await page.screenshot({ path: testInfo.outputPath('inspector-video-overlay.png') })
      }
      await page.getByRole('button', { name: 'Close Inspector panel' }).click()
      await expect(inspector(page)).toHaveCount(0)
    }

    // An edit in the Inspector is the row's: the audio track's Volume.
    await chooseRowAction(page, AUDIO, 'Properties')
    const volume = new RegExp(`^Volume of ${AUDIO.replace('.', '\\.')} `)
    const inInspector = inspector(page).getByRole('spinbutton', { name: volume })
    const inList = list(page).getByRole('spinbutton', { name: volume })
    await inInspector.fill('0.25')
    await inInspector.press('Enter')
    await expect(inList).toHaveValue('0.25')
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(inList).toHaveValue('1')
    await expect(inInspector).toHaveValue('1')

    // A double-click on the text overlay's block shows it.
    await page.getByRole('button', { name: 'Close Inspector panel' }).click()
    await viewPanel(page, 'Timeline')
    await timeline(page).locator('.tt-block-text').dblclick()
    await expect(inspector(page)).toBeVisible()
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(/Text overlay$/)
  })

  // The field under the heading (#1190): a text overlay's content and every
  // other kind's name, edited in the Inspector, are the row's edits.
  test("a text overlay's Content typed in the Inspector reads back from its Timeline List row and its Timeline block", async ({
    page,
  }) => {
    await setUpOtherKinds(page)
    await viewPanel(page, 'Timeline')
    await expect(timeline(page)).toBeVisible()
    const block = timeline(page).locator('.tt-block-text .tt-block-name')
    await expect(block).toHaveText('Title')
    await timeline(page).locator('.tt-block-text').dblclick()
    await expect(inspector(page)).toBeVisible()

    const label = `Content of ${TEXT}`
    const field = inspector(page).getByRole('textbox', { name: label, exact: true })
    await expect(field).toHaveValue('Title')
    await field.fill('Welcome to my Talk!')
    // Leaving the field commits, as the row's does.
    await field.press('Tab')
    await expect(block).toHaveText('Welcome to my Talk!')
    await expect(inspector(page).locator('.inspector-heading')).toHaveText('Welcome to my Talk!Text overlay')
    // The row: the Timeline List is a tab behind the Timeline.
    await showTimelineList(page)
    const row = list(page).getByRole('textbox', { name: label, exact: true })
    await expect(row).toHaveValue('Welcome to my Talk!')

    // One undo step.
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(row).toHaveValue('Title')
    await expect(field).toHaveValue('Title')
    await page.getByRole('tab', { name: 'Timeline', exact: true }).click()
    await expect(block).toHaveText('Title')
  })

  test('a Name typed in the Inspector renames a still and an overlay: the row, the block and the heading follow', async ({
    page,
  }, testInfo) => {
    await setUpOtherKinds(page)
    // An image for a still on the sequence.
    await page.getByTestId('clip-file-input').setInputFiles([{ name: STILL, mimeType: 'image/png', buffer: await makeStill(page) }])
    await page.getByRole('button', { name: `Add ${STILL} to timeline` }).click()
    await expect(list(page).getByRole('button', { name: `More actions for ${STILL} at position 2` })).toBeVisible()
    await viewPanel(page, 'Timeline')
    await expect(timeline(page)).toBeVisible()

    // A sequence element: the still, opened by a double-click on its block.
    await timeline(page).locator('.tt-block-image').dblclick()
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${STILL}Still`)
    const stillName = inspector(page).getByRole('textbox', { name: `Name of ${STILL} at position 2`, exact: true })
    await expect(stillName).toHaveValue(STILL)
    await page.screenshot({ path: testInfo.outputPath('inspector-name-field.png') })
    await stillName.fill('Holiday photo')
    await stillName.press('Enter')
    await expect(inspector(page).locator('.inspector-heading')).toHaveText('Holiday photoStill')
    await expect(timeline(page).locator('.tt-block-image .tt-block-name')).toHaveText('Holiday photo')
    // The row: the Timeline List is a tab behind the Timeline.
    await showTimelineList(page)
    await expect(
      list(page).getByRole('list', { name: 'Sequence', exact: true }).locator(':scope > li').nth(1).locator('.timeline-name'),
    ).toHaveText('Holiday photo')
    await expect(list(page).getByRole('button', { name: 'More actions for Holiday photo at position 2' })).toHaveCount(1)
    await page.getByRole('tab', { name: 'Timeline', exact: true }).click()

    // An overlay: Escape puts the name back, Enter renames it.
    await timeline(page).locator('.tt-block-video-overlay').dblclick()
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${CLIP}Video overlay`)
    const overlayName = inspector(page).getByRole('textbox', { name: `Name of ${OVERLAY}`, exact: true })
    await overlayName.fill('Speaker')
    await overlayName.press('Escape')
    await expect(overlayName).toHaveValue(CLIP)
    await overlayName.fill('Speaker')
    await overlayName.press('Enter')
    await expect(inspector(page).locator('.inspector-heading')).toHaveText('SpeakerVideo overlay')
    await expect(timeline(page).locator('.tt-block-video-overlay .tt-block-name')).toHaveText('Speaker')
    await showTimelineList(page)
    await expect(list(page).getByRole('button', { name: 'More actions for overlay Speaker at position 1' })).toHaveCount(1)
    // One undo step for the rename.
    await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
    await expect(list(page).getByRole('button', { name: `More actions for ${OVERLAY}` })).toHaveCount(1)
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${CLIP}Video overlay`)
    await page.getByRole('tab', { name: 'Timeline', exact: true }).click()
    await expect(timeline(page).locator('.tt-block-video-overlay .tt-block-name')).toHaveText(CLIP)
  })

  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 360, height: 800 },
  ]) {
    test(`at ${viewport.width} px the Name and Content fields lie inside the Inspector and a long value does not widen it`, async ({
      page,
    }, testInfo) => {
      const LONG = 'A very long name for a clip, much wider than the Inspector panel could be on any window. '.repeat(3)
      await setUpOtherKinds(page, viewport)
      for (const [position, kindOf] of [
        [OVERLAY, 'Name of'],
        [TEXT, 'Content of'],
      ] as const) {
        // On a narrow window the Inspector opens as a tab beside the
        // Timeline List (#1143), so the List is brought back first.
        await showTimelineList(page)
        await chooseRowAction(page, position, 'Properties')
        await expect(inspector(page).locator('.inspector-element')).toBeVisible()
        const width = await inspector(page).evaluate((element) => element.getBoundingClientRect().width)
        await expectInspectorFits(page, `${position} at ${viewport.width} px`)
        // A long value scrolls or wraps inside the field.
        const field = inspector(page).getByRole('textbox', { name: `${kindOf} ${position}`, exact: true })
        const stored = await field.inputValue()
        await field.fill(LONG)
        await expectInspectorFits(page, `${position} at ${viewport.width} px, a long value typed`)
        const after = await inspector(page).evaluate((element) => element.getBoundingClientRect().width)
        expect(Math.abs(after - width), `${position} at ${viewport.width} px: the panel's width`).toBeLessThanOrEqual(0.5)
        if (position === TEXT) await page.screenshot({ path: testInfo.outputPath(`inspector-content-${viewport.width}.png`) })
        // Put back, so leaving the field commits nothing.
        await field.fill(stored)
      }
    })
  }

  test("at 360 px the other four kinds' groups fit, with no horizontal scroll", async ({ page }, testInfo) => {
    await setUpOtherKinds(page, { width: 360, height: 800 })
    for (const position of [AUDIO, OVERLAY, TEXT, SHAPES]) {
      // On a narrow window the Inspector opens as a tab beside the Timeline
      // List (#1143), so the List is brought back before each row's menu.
      await showTimelineList(page)
      await chooseRowAction(page, position, 'Properties')
      await expect(inspector(page).locator('.inspector-element')).toBeVisible()
      // Picture opened on the overlay, so its widest group is measured too.
      if (position === OVERLAY) await groupToggle(page, 'Picture').click()
      await expectInspectorFits(page, `${position} at 360 px`)
      if (position === OVERLAY) await page.screenshot({ path: testInfo.outputPath('inspector-overlay-360.png') })
    }
  })

  test("at 360 px of panel width a video clip's groups fit, with no horizontal scroll", async ({ page }, testInfo) => {
    // A narrow window stacks the panels at full width, so the Inspector is
    // the window's width: 360 px. It opens as a tab beside the Timeline List
    // there (#1143), so the row is selected first.
    await setUp(page, { width: 360, height: 800 })
    await chooseEffect(page, FIRST, 'Zoom')
    await selectRow(page, 0)
    await viewPanel(page, 'Inspector')
    await expect(inspector(page).locator('.inspector-heading')).toHaveText(`${CLIP}Video clip`)
    await groupToggle(page, 'Picture').click()
    const width = await inspector(page).evaluate((element) => element.getBoundingClientRect().width)
    expect(Math.round(width), 'the Inspector is 360 px wide').toBe(360)
    await expectInspectorFits(page, 'a video clip at 360 px')
    await page.screenshot({ path: testInfo.outputPath('inspector-360.png'), fullPage: false })
  })
})
