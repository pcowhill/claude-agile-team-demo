import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll, expectWithin } from './layout'
import { chooseFromFileMenu } from './fileMenu'
import { chooseEffect } from './timelineRowMenu'
import { clickRegion } from './frameEditorRegion'

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

/**
 * The visual Zoom editor (#413, from #402 / #396) in real Chromium: the
 * editor renders a real still of the frame (the export's own draw, on a
 * real canvas) at the output aspect, draws the zoom's region on it at the
 * right place, and a pointer drag commits the numbers the row's fields then
 * show — values a state load cannot fake. Plus the rendered evidence for
 * the new surface: the editor inside the timeline panel with no sideways
 * page scroll at both widths, and a screenshot re-taken every run.
 */

/** A real 16:9 PNG (320×180) with distinct quadrants, so the still is not flat. */
async function makePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#c33'
    ctx.fillRect(0, 0, 160, 90)
    ctx.fillStyle = '#3c3'
    ctx.fillRect(160, 0, 160, 90)
    ctx.fillStyle = '#33c'
    ctx.fillRect(0, 90, 160, 90)
    ctx.fillStyle = '#cc3'
    ctx.fillRect(160, 90, 160, 90)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(base64, 'base64')
}

const position = 'logo.png at position 1'

async function fillField(page: Page, name: string, value: string) {
  const input = page.getByRole('spinbutton', { name })
  await input.fill(value)
  await input.press('Enter')
  await expect(input).toHaveValue(value)
}

const centreOf = async (locator: Locator) => {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}

async function dragPointer(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  const steps = 8
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)
  }
  await page.mouse.up()
}

test('the zoom editor shows the real frame at the output aspect, and drags commit the zoom in one step (#413)', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'logo.png', mimeType: 'image/png', buffer: await makePng(page) }])
  await page.getByRole('button', { name: 'Add logo.png to timeline' }).click()
  await chooseEffect(page, position, 'Zoom')
  await fillField(page, `Zoom 1 scale of ${position}`, '2')
  await fillField(page, `Zoom 1 centre X of ${position} (0 to 1)`, '0.5')
  await fillField(page, `Zoom 1 centre Y of ${position} (0 to 1)`, '0.5')

  await page.getByRole('button', { name: `Adjust Zoom 1 of ${position} visually` }).click()
  const editor = page.getByRole('dialog', { name: `Adjust Zoom 1 of ${position}` })
  await expect(editor).toBeVisible()
  // The still is the export's own draw of a 16:9 source: it arrives with
  // the output frame's dimensions, and the frame box takes that aspect.
  const image = editor.getByTestId('frame-editor-image')
  await expect(image).toBeVisible()
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0)
  const frame = editor.getByTestId('frame-editor-frame')
  const frameBox = (await frame.boundingBox())!
  expect(frameBox.width / frameBox.height).toBeGreaterThan((16 / 9) * 0.99)
  expect(frameBox.width / frameBox.height).toBeLessThan((16 / 9) * 1.01)

  // The region for scale 2 centred is the middle half of the frame. Read
  // off the rectangle's own geometry (frame-relative px), since a bounding
  // box would add the 2 px stroke on each side.
  const region = editor.getByTestId('frame-editor-rect')
  const regionRect = () =>
    region.evaluate((node) => ({
      x: Number(node.getAttribute('x')),
      y: Number(node.getAttribute('y')),
      width: Number(node.getAttribute('width')),
      height: Number(node.getAttribute('height')),
    }))
  const regionAtRest = await regionRect()
  expect(Math.abs(regionAtRest.x - frameBox.width * 0.25)).toBeLessThan(1)
  expect(Math.abs(regionAtRest.y - frameBox.height * 0.25)).toBeLessThan(1)
  expect(Math.abs(regionAtRest.width - frameBox.width * 0.5)).toBeLessThan(1)
  expect(Math.abs(regionAtRest.height - frameBox.height * 0.5)).toBeLessThan(1)
  // …and it is drawn inside the frame (stroke included, hence 2 px).
  await expectWithin(region, frame, { what: 'zoom region', tolerance: 2 })

  // Geometry (new visible surface): the editor inside the timeline panel,
  // no sideways page scroll; the screenshot for the human check.
  const panel = page.getByRole('region', { name: 'Timeline List' })
  await expectWithin(editor, panel, { axis: 'x', what: 'zoom editor' })
  await expectNoHorizontalScroll(page, 'zoom editor open')
  await editor.screenshot({ path: testInfo.outputPath('zoom-editor.png') })

  // Drag the region right by a tenth of the frame: centre X 0.5 → 0.6.
  const start = await centreOf(region)
  await dragPointer(page, start, { x: start.x + frameBox.width * 0.1, y: start.y })
  const centreX = page.getByRole('spinbutton', { name: `Zoom 1 centre X of ${position} (0 to 1)` })
  const centreY = page.getByRole('spinbutton', { name: `Zoom 1 centre Y of ${position} (0 to 1)` })
  const scale = page.getByRole('spinbutton', { name: `Zoom 1 scale of ${position}` })
  await expect(centreX).toHaveValue('0.6')
  await expect(centreY).toHaveValue('0.5')
  await expect(scale).toHaveValue('2')
  // The region followed the committed value.
  expect(Math.abs((await regionRect()).x - frameBox.width * 0.35)).toBeLessThan(1)

  // Drag the SE corner inward to 0.8 / 0.7 of the frame: half-size 0.2
  // about the centre (0.6, 0.5) → scale 2.5. The frame is re-measured
  // first: the target is a point on it, wherever it lies now.
  const corner = await centreOf(editor.getByTestId('frame-editor-corner-se'))
  const frameNow = (await frame.boundingBox())!
  await dragPointer(page, corner, {
    x: frameNow.x + frameNow.width * 0.8,
    y: frameNow.y + frameNow.height * 0.7,
  })
  await expect(scale).toHaveValue('2.5')
  await expect(centreX).toHaveValue('0.6')

  // Each gesture was one undo step.
  await page.keyboard.press('Control+z')
  await expect(scale).toHaveValue('2')
  await expect(centreX).toHaveValue('0.6')
  await page.keyboard.press('Control+z')
  await expect(centreX).toHaveValue('0.5')

  // Escape closes the editor.
  await editor.getByRole('button', { name: 'Close the Zoom 1 editor' }).focus()
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
})

test('scrubbing shows the motion, snapping and the keys commit exact numbers, and Show result draws the zoom (#421)', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'logo.png', mimeType: 'image/png', buffer: await makePng(page) }])
  await page.getByRole('button', { name: 'Add logo.png to timeline' }).click()
  await chooseEffect(page, position, 'Zoom')
  await fillField(page, `Zoom 1 scale of ${position}`, '2')
  await fillField(page, `Zoom 1 centre X of ${position} (0 to 1)`, '0.6')
  await fillField(page, `Zoom 1 centre Y of ${position} (0 to 1)`, '0.6')

  await page.getByRole('button', { name: `Adjust Zoom 1 of ${position} visually` }).click()
  const editor = page.getByRole('dialog', { name: `Adjust Zoom 1 of ${position}` })
  const frame = editor.getByTestId('frame-editor-frame')
  await expect(editor.getByTestId('frame-editor-image')).toBeVisible()
  const region = editor.getByTestId('frame-editor-rect')
  const regionWidth = () => region.evaluate((node) => Number(node.getAttribute('width')))
  const frameBox = (await frame.boundingBox())!

  // The new controls lie inside the panel that holds them, at the default
  // width — the rendered evidence the criteria ask for.
  const slider = editor.getByRole('slider', {
    name: `Preview time of Zoom 1 of ${position} in seconds`,
  })
  const showResult = editor.getByRole('checkbox', { name: 'Show result' })
  await expectWithin(slider, editor, { what: 'the scrub slider' })
  await expectWithin(showResult, editor, { what: 'the Show result toggle' })
  await expectNoHorizontalScroll(page, 'the zoom editor with its scrub row')

  // Scrub: the default zoom's envelope is 0 → 2 s, holding from 0.5 to 1.5.
  await expect(slider).toHaveValue('1')
  const heldWidth = await regionWidth()
  expect(Math.abs(heldWidth - frameBox.width * 0.5)).toBeLessThan(1)

  // Half way through the ramp-in the region is strictly between the whole
  // frame and what it holds — the motion, without playing anything.
  await slider.fill('0.25')
  await expect(editor.getByText(/part-way through a ramp/)).toBeVisible()
  const rampWidth = await regionWidth()
  expect(
    rampWidth,
    `mid-ramp region ${rampWidth}px is not wider than the held ${heldWidth}px`,
  ).toBeGreaterThan(heldWidth + 1)
  expect(
    rampWidth,
    `mid-ramp region ${rampWidth}px is not narrower than the whole ${frameBox.width}px frame`,
  ).toBeLessThan(frameBox.width - 1)
  // A still really was drawn for the new instant, not the old one reused.
  await expect(editor.getByTestId('frame-editor-updating')).toHaveCount(0)
  await region.scrollIntoViewIfNeeded()
  await editor.screenshot({ path: testInfo.outputPath('zoom-editor-mid-ramp.png') })

  // Back into the hold, where the region takes drags again.
  await slider.fill('1')
  expect(Math.abs((await regionWidth()) - heldWidth)).toBeLessThan(1)

  // A drag landing near the frame centre snaps onto it exactly. From (0.6,
  // 0.6) a nine-hundredths move lands on 0.51 — inside the 0.02 snap zone.
  const centreX = page.getByRole('spinbutton', { name: `Zoom 1 centre X of ${position} (0 to 1)` })
  const centreY = page.getByRole('spinbutton', { name: `Zoom 1 centre Y of ${position} (0 to 1)` })
  const start = await centreOf(region)
  const target = { x: start.x - frameBox.width * 0.09, y: start.y - frameBox.height * 0.09 }
  // Paused mid-drag, so the guides are on screen for the screenshot: they
  // belong to the gesture and vanish on release.
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(target.x, target.y, { steps: 8 })
  // `toBeAttached`, not `toBeVisible`: a guide is an SVG line, so its box is
  // one axis wide and Playwright reads a zero-area box as hidden. Its
  // coordinate is the real assertion — the guide is drawn where the centre
  // snapped to, half way across the frame.
  const guideX = editor.getByTestId('frame-editor-guide-x')
  const guideY = editor.getByTestId('frame-editor-guide-y')
  await expect(guideX).toBeAttached()
  await expect(guideY).toBeAttached()
  expect(
    Math.abs((await guideX.evaluate((node) => Number(node.getAttribute('x1')))) - frameBox.width * 0.5),
  ).toBeLessThan(1)
  expect(
    Math.abs(
      (await guideY.evaluate((node) => Number(node.getAttribute('y1')))) - frameBox.height * 0.5,
    ),
  ).toBeLessThan(1)
  await editor.screenshot({ path: testInfo.outputPath('zoom-editor-snapped.png') })
  await page.mouse.up()
  await expect(centreX).toHaveValue('0.5')
  await expect(centreY).toHaveValue('0.5')
  await expect(guideX).toHaveCount(0)

  // The same drag with Alt held is left where it was dragged to.
  await fillField(page, `Zoom 1 centre X of ${position} (0 to 1)`, '0.6')
  await fillField(page, `Zoom 1 centre Y of ${position} (0 to 1)`, '0.6')
  const startAgain = await centreOf(region)
  await page.keyboard.down('Alt')
  await dragPointer(page, startAgain, {
    x: startAgain.x - frameBox.width * 0.09,
    y: startAgain.y - frameBox.height * 0.09,
  })
  await page.keyboard.up('Alt')
  await expect(centreX).toHaveValue('0.51')
  await expect(centreY).toHaveValue('0.51')

  // One arrow key, one hundredth of the frame, one undo step.
  await clickRegion(page, region)
  await page.keyboard.press('ArrowRight')
  await expect(centreX).toHaveValue('0.52')
  await page.keyboard.press('Control+z')
  await expect(centreX).toHaveValue('0.51')

  // Show result draws the frame the viewer gets: the zoom is applied, so
  // there is no region to draw over it and nothing to drag.
  await showResult.check()
  await expect(region).toHaveCount(0)
  await expect(editor.getByTestId('frame-editor-image')).toBeVisible()
  await expect
    .poll(() =>
      editor.getByTestId('frame-editor-image').evaluate((el: HTMLImageElement) => el.naturalWidth),
    )
    .toBeGreaterThan(0)
  await editor.screenshot({ path: testInfo.outputPath('zoom-editor-result.png') })
  await showResult.uncheck()
  await expect(region).toBeVisible()
})

test('the scrub row and result toggle fit the editor at 800px too (#421)', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1100 })
  await page.goto('./')
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'logo.png', mimeType: 'image/png', buffer: await makePng(page) }])
  await page.getByRole('button', { name: 'Add logo.png to timeline' }).click()
  await chooseEffect(page, position, 'Zoom')
  await page.getByRole('button', { name: `Adjust Zoom 1 of ${position} visually` }).click()
  const editor = page.getByRole('dialog', { name: `Adjust Zoom 1 of ${position}` })
  await expect(editor.getByTestId('frame-editor-image')).toBeVisible()

  const slider = editor.getByRole('slider', {
    name: `Preview time of Zoom 1 of ${position} in seconds`,
  })
  const showResult = editor.getByRole('checkbox', { name: 'Show result' })
  await expectWithin(slider, editor, { what: 'the scrub slider at 800px' })
  await expectWithin(showResult, editor, { what: 'the Show result toggle at 800px' })
  // Loop (#425) joined the row: inside the editor, its label unwrapped.
  const loop = editor.getByRole('button', { name: `Loop the hold of Zoom 1 of ${position}` })
  await expectWithin(loop, editor, { what: 'the Loop toggle at 800px' })
  expect(
    await loop.evaluate((node) => node.scrollWidth <= node.clientWidth),
    'the Loop label wraps inside its button at 800px',
  ).toBe(true)
  await expectWithin(editor, page.getByRole('region', { name: 'Timeline List' }), {
    axis: 'x',
    what: 'the zoom editor at 800px',
  })
  await expectNoHorizontalScroll(page, 'the zoom editor scrub row at 800px')
  // The reading beside the slider is fixed-width so the toggle does not
  // step sideways as the slider moves; it must not wrap to do that.
  const reading = editor.getByRole('status', { name: 'Zoom 1 preview time (live)' })
  expect(
    await reading.evaluate((node) => node.scrollWidth <= node.clientWidth),
    'the scrub reading overflows its own box',
  ).toBe(true)
})

test('the editor fits the timeline panel at the narrow width too, and the setting hides it (#413)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 1100 })
  await page.goto('./')
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'logo.png', mimeType: 'image/png', buffer: await makePng(page) }])
  await page.getByRole('button', { name: 'Add logo.png to timeline' }).click()
  await chooseEffect(page, position, 'Zoom')
  const adjust = page.getByRole('button', { name: `Adjust Zoom 1 of ${position} visually` })
  await adjust.click()
  const editor = page.getByRole('dialog', { name: `Adjust Zoom 1 of ${position}` })
  await expect(editor.getByTestId('frame-editor-image')).toBeVisible()
  await expectWithin(editor, page.getByRole('region', { name: 'Timeline List' }), {
    axis: 'x',
    what: 'zoom editor at 800px',
  })
  await expectNoHorizontalScroll(page, 'zoom editor open at 800px')

  // Visual editors Off: the button is gone, the open editor with it.
  await chooseFromFileMenu(page, 'Settings…')
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByLabel('Visual editors').selectOption('off')
  await settings.getByRole('button', { name: 'Close' }).click()
  await expect(adjust).toHaveCount(0)
  await expect(editor).toHaveCount(0)
})

/**
 * A real WebM (320×180), recorded in-page — a source that has to be decoded,
 * unlike the PNG above. 1.5 s by default; the loop test (#425) asks for
 * enough to hold a 2 s hold between half-second ramps.
 */
async function recordWebm(page: Page, durationMs = 1500): Promise<Buffer> {
  const webmBase64 = await page.evaluate(async (durationMs) => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
    const chunks: Blob[] = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve()
    })
    recorder.start()
    const start = performance.now()
    await new Promise<void>((resolve) => {
      const draw = () => {
        const elapsed = performance.now() - start
        ctx.fillStyle = '#123'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        // A box that crosses the frame, so every instant is its own picture.
        ctx.fillStyle = '#fc3'
        ctx.fillRect((elapsed / durationMs) * 260, 60, 60, 60)
        if (elapsed > durationMs) resolve()
        else requestAnimationFrame(draw)
      }
      draw()
    })
    recorder.stop()
    await stopped
    const buffer = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()
    let binary = ''
    for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
    return btoa(binary)
  }, durationMs)
  return Buffer.from(webmBase64, 'base64')
}

test('Loop plays the hold on repeat inside the editor, resting a second at each end, with the slider following (#425)', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  // A 3.5 s clip: room for a 2 s hold between the default half-second ramps.
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'clip.webm', mimeType: 'video/webm', buffer: await recordWebm(page, 3500) }])
  const clipPosition = 'clip.webm at position 1'
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  await chooseEffect(page, clipPosition, 'Zoom')
  // Start 0, ramp-in 0.5, hold 2: the loop plays 0.5 → 2.5 s.
  await fillField(page, `Zoom 1 hold of ${clipPosition} in seconds`, '2')
  await page.getByRole('button', { name: `Adjust Zoom 1 of ${clipPosition} visually` }).click()
  const editor = page.getByRole('dialog', { name: `Adjust Zoom 1 of ${clipPosition}` })
  const image = editor.getByTestId('frame-editor-image')
  await expect(image).toBeVisible()
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0)
  const frame = editor.getByTestId('frame-editor-frame')
  const stillBox = (await frame.boundingBox())!
  const slider = editor.getByRole('slider', {
    name: `Preview time of Zoom 1 of ${clipPosition} in seconds`,
  })
  const reading = editor.getByRole('status', { name: 'Zoom 1 preview time (live)' })
  const loop = editor.getByRole('button', { name: `Loop the hold of Zoom 1 of ${clipPosition}` })
  const row = editor.locator('.effect-editor-scrub')
  /** The published position: the reading beside the slider, in seconds. */
  const secondsShown = () => reading.textContent().then((text) => Number.parseFloat(text ?? ''))
  await expect(slider).toHaveValue('1.5')

  // Geometry (a new control on an existing surface): Loop lies inside the
  // scrub row and the editor, and did not wrap the row onto a second line —
  // the row is no taller than a single control, with a margin for the
  // slider's own height. Its label does not wrap inside the button either.
  await expectWithin(loop, row, { what: 'the Loop toggle in the scrub row' })
  await expectWithin(loop, editor, { what: 'the Loop toggle' })
  const rowBox = (await row.boundingBox())!
  const loopBox = (await loop.boundingBox())!
  expect(
    rowBox.height,
    `the scrub row is ${rowBox.height}px tall beside a ${loopBox.height}px Loop button: it wrapped`,
  ).toBeLessThan(loopBox.height * 1.5)
  expect(
    await loop.evaluate((node) => node.scrollWidth <= node.clientWidth),
    'the Loop label wraps inside its button',
  ).toBe(true)
  await expectNoHorizontalScroll(page, 'the zoom editor with Loop')

  // Count the stills the loop lands, for the render-cost statement: every
  // change of the picture's src is one frame drawn through the composer.
  await image.evaluate((el) => {
    const counter = window as unknown as { __loopFrames: number }
    counter.__loopFrames = 0
    new MutationObserver(() => {
      counter.__loopFrames += 1
    }).observe(el, { attributes: true, attributeFilter: ['src'] })
  })
  const framesLanded = () =>
    page.evaluate(() => (window as unknown as { __loopFrames: number }).__loopFrames)

  // On: the hold's first frame at once, the slider handed to the clock.
  const pressed = Date.now()
  await loop.click()
  await expect(loop).toHaveAttribute('aria-pressed', 'true')
  await expect(slider).toBeDisabled()
  await expect(reading).toHaveText('0.50 s')

  // The leading rest lasts a second: the position leaves the first frame
  // no sooner than that (a lower bound only — the runner can be slow, but
  // time cannot pass faster).
  await expect.poll(secondsShown, { timeout: 5_000 }).toBeGreaterThan(0.5)
  const leftFirstFrameAfter = Date.now() - pressed
  expect(
    leftFirstFrameAfter,
    `left the first frame ${leftFirstFrameAfter} ms after Loop was pressed; the rest is 1000 ms`,
  ).toBeGreaterThan(900)

  // Mid-hold: the picture is the still's size, the region has its handles
  // (the loop never leaves the hold), the badge is not flickering over the
  // motion, and the main preview has not been started by any of this.
  const loopingBox = (await frame.boundingBox())!
  expect(Math.abs(loopingBox.width - stillBox.width)).toBeLessThan(1)
  expect(Math.abs(loopingBox.height - stillBox.height)).toBeLessThan(1)
  await expect(editor.getByTestId('frame-editor-corner-se')).toBeVisible()
  await expect(editor.getByTestId('frame-editor-updating')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible()
  await editor.screenshot({ path: testInfo.outputPath('zoom-editor-looping.png') })

  // It runs to the hold's end at real time — 2 s of hold takes no less than
  // 2 s — and rests there.
  await expect.poll(secondsShown, { timeout: 6_000 }).toBe(2.5)
  const reachedEndAfter = Date.now() - pressed
  expect(
    reachedEndAfter,
    `reached the hold's end ${reachedEndAfter} ms after Loop was pressed; rest + hold is 3000 ms`,
  ).toBeGreaterThan(2800)
  const framesInPass = await framesLanded()
  testInfo.annotations.push({
    type: 'measured',
    description:
      `${framesInPass} stills landed between Loop on and the hold's end ` +
      `(${(framesInPass / 2).toFixed(1)} per second of a 2 s hold; 41 stops exist on the 0.05 s grid)`,
  })
  // A loop that draws nothing would still pass every timing check above.
  expect(framesInPass, 'no still changed while the hold played').toBeGreaterThan(5)

  // And round again from the first frame.
  await expect.poll(secondsShown, { timeout: 5_000 }).toBe(0.5)

  // Pause: the slider stays where the loop stopped and is handed back.
  await expect.poll(secondsShown, { timeout: 5_000 }).toBeGreaterThan(0.5)
  await loop.click()
  await expect(loop).toHaveAttribute('aria-pressed', 'false')
  await expect(slider).toBeEnabled()
  const pausedAt = await secondsShown()
  expect(pausedAt).toBeGreaterThan(0.5)
  expect(pausedAt).toBeLessThanOrEqual(2.5)
  // Nothing moves it now: the same reading a moment later, and the slider
  // agrees with it.
  await page.waitForTimeout(400)
  expect(await secondsShown()).toBe(pausedAt)
  await expect(slider).toHaveValue(String(pausedAt))
})

test('scrubbing a real clip across many stops lands the last still promptly, in Show result mode (#458)', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'clip.webm', mimeType: 'video/webm', buffer: await recordWebm(page) }])
  const clipPosition = 'clip.webm at position 1'
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  await chooseEffect(page, clipPosition, 'Zoom')
  await page.getByRole('button', { name: `Adjust Zoom 1 of ${clipPosition} visually` }).click()
  const editor = page.getByRole('dialog', { name: `Adjust Zoom 1 of ${clipPosition}` })
  const image = editor.getByTestId('frame-editor-image')
  const updating = editor.getByTestId('frame-editor-updating')
  await expect(image).toBeVisible()
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0)

  // The customer's report (#425) was in Show result mode, where every stop is
  // a distinct picture; its first still has to be up before the drag starts,
  // so what is measured is the drag alone.
  await editor.getByRole('checkbox', { name: 'Show result' }).check()
  await expect(updating).toHaveCount(0)
  const slider = editor.getByRole('slider', {
    name: `Preview time of Zoom 1 of ${clipPosition} in seconds`,
  })
  const valueBefore = await slider.inputValue()
  const srcBefore = await image.getAttribute('src')

  // Drag the thumb across the whole slider in two dozen moves: a couple of
  // dozen instants asked for inside a second, each a real decode of the clip.
  const box = (await slider.boundingBox())!
  await page.mouse.move(box.x + 4, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2, { steps: 24 })
  await page.mouse.up()
  const released = Date.now()
  await expect(slider).not.toHaveValue(valueBefore)

  // The still for where the slider stopped is on screen — a new picture, and
  // nothing further on order. Before #458 every stop the drag passed rendered
  // in full, each with its own freshly loaded copy of the clip, and the last
  // one landed only after all of them.
  await expect(image).not.toHaveAttribute('src', srcBefore ?? '', { timeout: 10_000 })
  await expect(updating).toHaveCount(0)
  const settledAfter = Date.now() - released
  testInfo.annotations.push({
    type: 'measured',
    description: `last still shown ${settledAfter} ms after the slider was released`,
  })
  // Two renders follow a release (the stop the drag began on and the one
  // it ended on). Before #465 the presented-frame wait lost a race on about
  // half of seeks and its 300 ms fallback resolved them, so this measured
  // ~45, ~315 or ~805 ms; with the sought frame settling the wait it is
  // 21–53 ms over ten repeats here, and the bound is roughly ten times
  // that for the runner's variance. It guards the customer's 1–2 s (#458)
  // and the #465 fallback alike; the discriminating tests are the unit ones.
  // A PNG `toBlob` once cost 1 s here, about 1 run in 10 under four workers,
  // when Chromium found no idle time to start the encode (#893).
  expect(
    settledAfter,
    `the last still took ${settledAfter} ms to arrive after the slider was released`,
  ).toBeLessThan(500)
  await editor.screenshot({ path: testInfo.outputPath('zoom-editor-after-scrub.png') })
})
