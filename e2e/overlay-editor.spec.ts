import { expect, test } from '@playwright/test'
import { enlargeTimeline, resetPanelLayout } from './panelDividers'
import { chooseClipAction } from './clipMenu'
import { expectNoHorizontalScroll, expectNoWrap, expectWithin } from './layout'
import { openPicture } from './pictureDisclosure'
import { clickRegion } from './frameEditorRegion'

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

/**
 * The visual overlay placement editor (#422, from #402's design D4 / #396)
 * in real Chromium. What only a real browser can show: a pointer drag over a
 * really laid-out frame committing the numbers the row's fields then read,
 * an edge handle changing one dimension and leaving the other alone, a drag
 * into the corner landing flush, and the rendered evidence for the new
 * surface — the panel inside the timeline at both widths with no sideways
 * page scroll, plus screenshots re-taken every run.
 */

/** A real 16:9 PNG (320×180) with distinct quadrants, so the still is not flat. */
async function makePng(page: Page, width = 320, height = 180): Promise<Buffer> {
  const base64 = await page.evaluate(
    ({ width, height }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#c33'
      ctx.fillRect(0, 0, width / 2, height / 2)
      ctx.fillStyle = '#3c3'
      ctx.fillRect(width / 2, 0, width / 2, height / 2)
      ctx.fillStyle = '#33c'
      ctx.fillRect(0, height / 2, width / 2, height / 2)
      ctx.fillStyle = '#cc3'
      ctx.fillRect(width / 2, height / 2, width / 2, height / 2)
      return canvas.toDataURL('image/png').split(',')[1]
    },
    { width, height },
  )
  return Buffer.from(base64, 'base64')
}

const position = 'overlay cam.png at position 1'

const field = (page: Page, name: string) => page.getByRole('spinbutton', { name })
const left = (page: Page) => field(page, `Left edge of ${position} (percent of frame width)`)
const top = (page: Page) => field(page, `Top edge of ${position} (percent of frame height)`)
const boxWidth = (page: Page) => field(page, `Width of ${position} (percent of frame width)`)
const boxHeight = (page: Page) => field(page, `Height of ${position} (percent of frame height)`)

const centreOf = async (locator: Locator) => {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}

async function dragPointer(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  modifier?: 'Shift' | 'Alt',
) {
  await page.mouse.move(from.x, from.y)
  if (modifier !== undefined) await page.keyboard.down(modifier)
  await page.mouse.down()
  const steps = 8
  for (let index = 1; index <= steps; index++) {
    await page.mouse.move(
      from.x + ((to.x - from.x) * index) / steps,
      from.y + ((to.y - from.y) * index) / steps,
    )
  }
  await page.mouse.up()
  if (modifier !== undefined) await page.keyboard.up(modifier)
}

/** A base entry with a square still overlaid on it, and the editor opened. */
async function openEditor(page: Page) {
  await page.goto('./')
  await resetPanelLayout(page)
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'base.png', mimeType: 'image/png', buffer: await makePng(page) }])
  await page.getByRole('button', { name: 'Add base.png to timeline' }).click()
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([
      { name: 'cam.png', mimeType: 'image/png', buffer: await makePng(page, 240, 240) },
    ])
  await chooseClipAction(page, 'cam.png', 'Add as overlay')
  await expect(left(page)).toHaveValue('62')

  await page.getByRole('button', { name: `Adjust the placement of ${position} visually` }).click()
  const editor = page.getByRole('dialog', { name: `Adjust the placement of ${position}` })
  await expect(editor.getByTestId('frame-editor-image')).toBeVisible()
  // Two clips deep, the panel opens below the fold, and `page.mouse` works
  // in viewport coordinates: an un-scrolled drag lands on nothing at all and
  // commits nothing — which is exactly how this spec first failed.
  // The editor opens inside the timeline row, so the timeline panel gets
  // the room the editor column used to give it (#1103).
  await enlargeTimeline(page)
  await editor.scrollIntoViewIfNeeded()
  return editor
}

test('a drag commits the placement the fields read, an edge changes one dimension, and a corner drag lands flush (#422)', async ({
  page,
}, testInfo) => {
  const editor = await openEditor(page)
  const region = editor.getByTestId('frame-editor-rect')
  const frameBox = (await editor.getByTestId('frame-editor-frame').boundingBox())!

  // The rectangle is drawn where the fields say — a real layout, not a
  // fraction the DOM merely records.
  const drawn = (await region.boundingBox())!
  expect((drawn.x - frameBox.x) / frameBox.width).toBeCloseTo(0.62, 2)
  expect(drawn.width / frameBox.width).toBeCloseTo(0.35, 2)

  // A drag by a known offset: 0.2 of the frame left and up, well clear of
  // any snap zone, commits within a hundredth — the precision a placement is
  // stored and shown at.
  const start = await centreOf(region)
  await dragPointer(page, start, {
    x: start.x - frameBox.width * 0.2,
    y: start.y - frameBox.height * 0.2,
  })
  // Polled, not read once: a driver's release resolves on dispatch, not on
  // React's commit, so a bare read can see the pre-drag render
  // (`quality-and-ci.md`, #449). The same tolerance, retried.
  await expect
    .poll(async () => Math.abs(Number(await left(page).inputValue()) - 42), {
      message: 'left edge after the drag',
    })
    .toBeLessThan(0.5)
  await expect
    .poll(async () => Math.abs(Number(await top(page).inputValue()) - 42), {
      message: 'top edge after the drag',
    })
    .toBeLessThan(0.5)
  // A move is not a resize.
  await expect(boxWidth(page)).toHaveValue('35')
  await expect(boxHeight(page)).toHaveValue('35')

  // One gesture, one undo step, though the drag fired eight moves.
  await page.keyboard.press('Control+z')
  await expect(left(page)).toHaveValue('62')

  // An edge handle changes its own dimension and nothing else — the thing a
  // centre-fixed resize (the zoom's) cannot express.
  await dragPointer(page, await centreOf(editor.getByTestId('frame-editor-edge-w')), {
    x: frameBox.x + frameBox.width * 0.42,
    y: (await centreOf(region)).y,
  })
  await expect
    .poll(async () => Math.abs(Number(await boxWidth(page).inputValue()) - 55), {
      message: 'width after the edge drag',
    })
    .toBeLessThan(2)
  await expect(boxHeight(page)).toHaveValue('35')
  await expect(top(page)).toHaveValue('62')

  await page.keyboard.press('Control+z')
  await expect(boxWidth(page)).toHaveValue('35')

  // Dragged towards the top-left corner, it snaps flush: exactly 0 on both
  // axes, which no hand-aimed drag would land on.
  const beforeSnap = await centreOf(region)
  await dragPointer(page, beforeSnap, { x: frameBox.x + 4, y: frameBox.y + 4 })
  await expect(left(page)).toHaveValue('0')
  await expect(top(page)).toHaveValue('0')

  // Paused mid-drag so the guides are on screen for the screenshot: they
  // belong to the gesture and vanish on release.
  const parked = await centreOf(region)
  await page.mouse.move(parked.x, parked.y)
  await page.mouse.down()
  await page.mouse.move(parked.x + frameBox.width * 0.315, parked.y + frameBox.height * 0.315, {
    steps: 6,
  })
  const guideX = editor.getByTestId('frame-editor-guide-x')
  // `toBeAttached`, not `toBeVisible`: an SVG line's box is one axis wide and
  // Playwright reads a zero-area box as hidden. Its coordinate is the real
  // assertion — the guide is drawn where the centre snapped to.
  await expect(guideX).toBeAttached()
  expect(
    Math.abs(
      (await guideX.evaluate((node) => Number(node.getAttribute('x1')))) - frameBox.width * 0.5,
    ),
  ).toBeLessThan(1)
  await editor.screenshot({ path: testInfo.outputPath('overlay-editor-snapped.png') })
  await page.mouse.up()
  await expect(guideX).toHaveCount(0)
  // The centre landed on the middle of the frame — as near as a 0.35-wide
  // box can, which is 0.505: `x = 0.325` is what an exact centring needs and
  // a placement is stored to the hundredth its own field can express
  // (`RECT_EPSILON`). The guide above is drawn for exactly this reason.
  await expect(left(page)).toHaveValue('33')
  // Two values that must agree, read inside one poll so both come from the
  // same render (#449) — the retrying assertion above has already seen the
  // commit, so this settles on its first sample; the shape is the point.
  await expect
    .poll(
      async () =>
        Math.abs(
          Number(await left(page).inputValue()) +
            Number(await boxWidth(page).inputValue()) / 2 -
            50,
        ),
      { message: 'the centre against the middle of the frame' },
    )
    .toBeLessThanOrEqual(0.5 + 1e-7)

  // Keyboard: one nudge, one undo step.
  //
  // Polled, not read once. `page.keyboard.press` resolves when the event is
  // dispatched, not when React has committed the render it causes, so a bare
  // `inputValue()` straight afterwards can read the pre-undo DOM — a race
  // that lost this assertion in a full-suite run alongside #423's new spec
  // and passes alone. `toHaveValue` retries, which is the whole difference.
  await clickRegion(page, region)
  await page.keyboard.press('ArrowRight')
  await expect(left(page)).toHaveValue('34')
  await page.keyboard.press('Control+z')
  await expect(left(page)).toHaveValue('33')
})

test('Shift on a corner keeps the proportions, and the mask silhouette is drawn (#422)', async ({
  page,
}, testInfo) => {
  const editor = await openEditor(page)
  const region = editor.getByTestId('frame-editor-rect')

  // A small, plainly non-square box in the top-left, so the se corner has
  // room to be dragged *outwards* and a broken lock is unmistakable.
  for (const [box, value] of [
    [left(page), '20'],
    [top(page), '20'],
    [boxWidth(page), '30'],
    [boxHeight(page), '20'],
  ] as const) {
    await box.fill(value)
    await box.press('Enter')
    await expect(box).toHaveValue(value)
  }
  const ratio = 0.3 / 0.2
  // Typing in a field can scroll the timeline panel to it (#1103), so the
  // editor is brought back into view and measured after.
  await editor.scrollIntoViewIfNeeded()
  const frameBox = (await editor.getByTestId('frame-editor-frame').boundingBox())!

  // The south-east corner dragged out with Shift held: the height follows
  // the width through the ratio rather than following the pointer, which is
  // being dragged well below where the ratio would put it.
  const corner = await centreOf(editor.getByTestId('frame-editor-corner-se'))
  await dragPointer(
    page,
    corner,
    { x: frameBox.x + frameBox.width * 0.8, y: frameBox.y + frameBox.height * 0.95 },
    'Shift',
  )
  // Wait for the commit through a retrying assertion, then read the settled
  // render once for the three comparisons below (#449): the width was 30 %
  // and the drag can only have grown it.
  await expect(boxWidth(page)).not.toHaveValue('30')
  const width = Number(await boxWidth(page).inputValue())
  const height = Number(await boxHeight(page).inputValue())
  expect(width).toBeGreaterThan(30)
  // The pointer asked for a height of 75 %; the ratio gave it 40 %.
  expect(height).toBeLessThan(60)
  expect(
    width / height,
    `a Shift-held corner drag left a ${width} × ${height} box, ratio ${width / height}`,
  ).toBeCloseTo(ratio, 1)

  // The mask (#266) makes the placed silhouette an ellipse, and a plain
  // rectangle would say the wrong thing about where the picture lands.
  await openPicture(page, position)
  // The editor opens inside the timeline row, so the timeline panel gets
  // the room the editor column used to give it (#1103).
  await enlargeTimeline(page)
  await editor.scrollIntoViewIfNeeded()
  expect(await editor.getByTestId('frame-editor-silhouette').count()).toBe(0)
  await page.getByRole('combobox', { name: `Shape mask of ${position}` }).selectOption('ellipse')
  const silhouette = editor.getByTestId('frame-editor-silhouette')
  await expect(silhouette).toHaveAttribute('data-shape', 'ellipse')
  // Inscribed in the *picture* (#795), the mask's real outline since #791:
  // cam.png is square, and the Shift-kept box is far wider than tall in
  // pixels, so the picture is a square as tall as the box, centred in it,
  // and the ellipse is a circle of half the box's height. (Until #795 it
  // was inscribed in the whole box, which is not what the preview or the
  // export cuts.) The probe that sizes the picture reports after the
  // editor opens, so the radius is polled. Both boxes are re-measured after
  // the disclosure opened and the panel was scrolled.
  // The radius is held to 1.05 rather than 1, for the region's box. In
  // Chromium that box is the rect's geometry. In Firefox it includes the
  // 2 px stroke and is rounded out to 1/60 px, so half its height is
  // 1 + 1/60 px over the radius (#598: 135.417 against an rx of 134.4). The
  // centre is unaffected, because the stroke is symmetric.
  const scrolledFrame = (await editor.getByTestId('frame-editor-frame').boundingBox())!
  const drawn = (await region.boundingBox())!
  const attrs = () =>
    silhouette.evaluate((node) => ({
      cx: Number(node.getAttribute('cx')),
      rx: Number(node.getAttribute('rx')),
      ry: Number(node.getAttribute('ry')),
    }))
  await expect.poll(async () => Math.abs((await attrs()).rx - drawn.height / 2)).toBeLessThanOrEqual(1.05)
  const measured = await attrs()
  expect(Math.abs(measured.ry - drawn.height / 2)).toBeLessThanOrEqual(1.05)
  expect(Math.abs(measured.cx - (drawn.x - scrolledFrame.x + drawn.width / 2))).toBeLessThan(1)
  await editor.screenshot({ path: testInfo.outputPath('overlay-editor-ellipse.png') })
})

/**
 * The placed box (the region's own rect) and the ellipse silhouette's box,
 * both in page pixels and in one page read, so the two come from one render
 * (#733) — mid-drag, they move together.
 */
async function boxAndEllipse(editor: Locator) {
  return editor.evaluate((node) => {
    const frame = node.querySelector('[data-testid="frame-editor-frame"]')!.getBoundingClientRect()
    const region = node.querySelector('[data-testid="frame-editor-rect"]')!
    const ellipse = node.querySelector('[data-testid="frame-editor-silhouette"]')!
    const read = (element: Element, name: string) => Number(element.getAttribute(name))
    const [cx, cy, rx, ry] = ['cx', 'cy', 'rx', 'ry'].map((name) => read(ellipse, name))
    return {
      // The rect's geometry, not its bounding box: no stroke, in any browser.
      box: {
        x: frame.x + read(region, 'x'),
        y: frame.y + read(region, 'y'),
        width: read(region, 'width'),
        height: read(region, 'height'),
      },
      ellipse: { x: frame.x + cx - rx, y: frame.y + cy - ry, width: rx * 2, height: ry * 2 },
    }
  })
}

/**
 * Where a picture of `source` (w × h, after crop) sits inside the placed
 * box: fitted, centred — `object-fit: contain`, the rule the preview and the
 * export letterbox an overlay with. Written out here rather than imported, so
 * the spec checks the editor against the rule, not against itself.
 */
function pictureIn(box: { x: number; y: number; width: number; height: number }, source: { width: number; height: number }) {
  const scale = Math.min(box.width / source.width, box.height / source.height)
  const width = source.width * scale
  const height = source.height * scale
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

test('a cropped overlay\'s silhouette is drawn on its picture, live while the box is resized (#795)', async ({
  page,
}, testInfo) => {
  const editor = await openEditor(page)
  await openPicture(page, position)
  // 25 % off the left and the right, as #791's spec crops: the 240 × 240
  // still keeps its middle 120 × 240, a portrait picture, letterboxed in the
  // default 0.35 × 0.35 box, which on the 16:9 frame is wider than tall.
  // (A crop on all four sides would leave the square square, and could not
  // tell a picture that honours the crop from one that ignores it.)
  for (const edge of ['left', 'right']) {
    const field = page.getByRole('spinbutton', { name: `Crop ${edge} of ${position} (percent)` })
    await field.fill('25')
    await field.blur()
    await expect(field).toHaveValue('25')
  }
  const kept = { width: 120, height: 240 }
  await page.getByRole('combobox', { name: `Shape mask of ${position}` }).selectOption('ellipse')
  // The editor opens inside the timeline row, so the timeline panel gets
  // the room the editor column used to give it (#1103).
  await enlargeTimeline(page)
  await editor.scrollIntoViewIfNeeded()
  const silhouette = editor.getByTestId('frame-editor-silhouette')
  await expect(silhouette).toHaveAttribute('data-shape', 'ellipse')

  // Half a pixel each way: the attributes are rounded to a hundredth, and
  // the box is read from the rect's own geometry, so no stroke enters it.
  const TOLERANCE = 0.5
  const offPicture = async () => {
    const { box, ellipse } = await boxAndEllipse(editor)
    const picture = pictureIn(box, kept)
    return Math.max(
      Math.abs(ellipse.x - picture.x),
      Math.abs(ellipse.y - picture.y),
      Math.abs(ellipse.width - picture.width),
      Math.abs(ellipse.height - picture.height),
    )
  }
  const expectOnPicture = (what: string) =>
    expect
      .poll(offPicture, { message: `the silhouette's box against the picture's, ${what}` })
      .toBeLessThanOrEqual(TOLERANCE)

  await expectOnPicture('at rest')
  // And it is not the box: a 1:2 picture in a wide box is far narrower.
  const rest = await boxAndEllipse(editor)
  expect(rest.ellipse.width).toBeLessThan(rest.box.width / 2)

  // Mid-gesture: the east edge dragged 15 % of the frame left (Alt: no
  // snapping), held down while the outline is measured.
  const frameBox = (await editor.getByTestId('frame-editor-frame').boundingBox())!
  const edge = (await editor.getByTestId('frame-editor-edge-e').boundingBox())!
  const from = { x: edge.x + edge.width / 2, y: edge.y + edge.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.keyboard.down('Alt')
  await page.mouse.down()
  for (let step = 1; step <= 8; step++) {
    await page.mouse.move(from.x - (frameBox.width * 0.15 * step) / 8, from.y)
  }
  await expect
    .poll(async () => (await boxAndEllipse(editor)).box.width)
    .toBeLessThan(rest.box.width - frameBox.width * 0.1)
  await expectOnPicture('mid-drag')
  await editor.screenshot({ path: testInfo.outputPath('overlay-editor-cropped-ellipse.png') })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(
    page.getByRole('spinbutton', { name: `Width of ${position} (percent of frame width)` }),
  ).not.toHaveValue('35')
  await expectOnPicture('after the commit')

  // Where the picture fills its rectangle, the silhouette is inscribed in
  // the rectangle exactly as before #795: no crop, and a box 0.27 × 0.48 of
  // the 16:9 frame, which is square in pixels like the still.
  for (const edge of ['left', 'right']) {
    const field = page.getByRole('spinbutton', { name: `Crop ${edge} of ${position} (percent)` })
    await field.fill('0')
    await field.blur()
    await expect(field).toHaveValue('0')
  }
  for (const [name, value] of [
    [`Width of ${position} (percent of frame width)`, '27'],
    [`Height of ${position} (percent of frame height)`, '48'],
  ] as const) {
    const field = page.getByRole('spinbutton', { name })
    await field.fill(value)
    await field.press('Enter')
    await expect(field).toHaveValue(value)
  }
  await expect
    .poll(
      async () => {
        const { box, ellipse } = await boxAndEllipse(editor)
        return Math.max(
          Math.abs(ellipse.x - box.x),
          Math.abs(ellipse.y - box.y),
          Math.abs(ellipse.width - box.width),
          Math.abs(ellipse.height - box.height),
        )
      },
      { message: 'the silhouette against the rectangle, when the picture fills it' },
    )
    .toBeLessThanOrEqual(TOLERANCE)
})

test('the placement editor fits the timeline panel at both widths (#422)', async ({ page }) => {
  for (const viewport of [
    { width: 1280, height: 1000 },
    { width: 800, height: 1100 },
  ]) {
    await page.setViewportSize(viewport)
    const editor = await openEditor(page)
    const label = `the placement editor at ${viewport.width}px`

    await expectWithin(editor.getByTestId('frame-editor-frame'), editor, {
      what: `the frame in ${label}`,
    })
    await expectWithin(editor, page.getByRole('region', { name: 'Timeline List' }), {
      axis: 'x',
      what: label,
    })
    await expectNoHorizontalScroll(page, label)

    // Every handle lies inside the frame it belongs to: an edge strip drawn
    // outside would be unreachable, and the corners are the primary targets.
    for (const handle of ['nw', 'ne', 'sw', 'se', 'n', 'e', 's', 'w']) {
      await expectWithin(
        editor.getByTestId(`frame-editor-${handle.length === 1 ? 'edge' : 'corner'}-${handle}`),
        editor.getByTestId('frame-editor-frame'),
        { what: `the ${handle} handle at ${viewport.width}px` },
      )
    }

    // The four readouts stay on one line rather than wrapping into the
    // frame above them.
    const readout = editor.locator('.effect-editor-readout')
    expect(
      await readout.evaluate((node) => node.scrollWidth <= node.clientWidth),
      `the placement readout overflows its own box at ${viewport.width}px`,
    ).toBe(true)
    // Each reading, "X 62%", on one line now that it carries a unit (#892).
    await expectNoWrap(readout.locator('span'), `a placement reading at ${viewport.width}px`)
  }
})
