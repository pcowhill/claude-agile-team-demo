import { expect, test } from '@playwright/test'
import { expectCovers, expectNoHorizontalScroll } from './layout'
import { sineWav } from './sineWav'
import { chooseView, expectViewChecked } from './clipMenu'

type Page = import('@playwright/test').Page

/**
 * The media library's thumbnail view (#311, from feedback #309): the clip
 * list becomes a responsive grid of square-ish cards, each showing the media
 * itself. What only a real browser can establish is checked here — the grid
 * putting several cards on a row, the picture boxes actually being
 * square-ish once laid out, the real decode chain producing a video capture
 * and an audio waveform, and the page not scrolling sideways at a narrow
 * viewport (#208). The component tests pin the DOM decisions jsdom can see.
 */

/** A real WebM recorded in the browser, so the capture chain runs for real. */
async function recordWebm(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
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
        ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (performance.now() - start > 1200) resolve()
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
  })
  return Buffer.from(base64, 'base64')
}

/** A real PNG, wider than it is tall, so cover-cropping is observable. */
async function makePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 96
    canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#0c6'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(base64, 'base64')
}

test('thumbnail view grids square-ish cards showing each kind of media (#311)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')

  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'clip.webm', mimeType: 'video/webm', buffer: await recordWebm(page) },
    { name: 'logo.png', mimeType: 'image/png', buffer: await makePng(page) },
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(0.6) },
  ])

  const list = page.getByRole('list', { name: 'Imported clips' })
  const cards = list.getByRole('listitem')
  await expect(cards).toHaveCount(3)

  // The list is rows until the view is switched.
  await expectViewChecked(page, 'List')
  await chooseView(page, 'Thumbnails')
  await expectViewChecked(page, 'Thumbnails')

  // (a) Several cards per row: at least two share a row's top edge. This is
  // the claim a grid makes and a column list cannot.
  const boxes = await cards.evaluateAll((items) =>
    items.map((item) => {
      const { x, y, width, height } = item.getBoundingClientRect()
      return { x, y, width, height }
    }),
  )
  const topRow = boxes.filter((box) => Math.abs(box.y - boxes[0].y) < 1)
  expect(topRow.length).toBeGreaterThanOrEqual(2)
  // Same row means side by side, not stacked.
  expect(topRow[1].x).toBeGreaterThan(topRow[0].x + topRow[0].width - 1)

  // (b) Every card's picture area is square-ish once laid out, whatever the
  // media's own aspect ratio (16:9 video, 3:1 image, no picture at all for
  // audio) — the cover-crop is doing the work, not the source.
  const pictures = await page
    .locator('.clip-card-picture')
    .evaluateAll((elements) =>
      elements.map((element) => {
        const { width, height } = element.getBoundingClientRect()
        return width / height
      }),
    )
  expect(pictures).toHaveLength(3)
  for (const ratio of pictures) {
    expect(ratio).toBeGreaterThan(0.9)
    expect(ratio).toBeLessThan(1.35)
  }

  // (c) The real chains ran: a captured frame for the video (object URL →
  // decode → canvas → data URL, #193) and decoded peaks for the audio
  // (#191), plus the image itself.
  const thumbnail = page.getByTestId('clip-card-thumbnail-0')
  await expect(thumbnail).toBeVisible()
  expect(await thumbnail.getAttribute('src')).toMatch(/^data:image\/jpeg/)

  // …and the capture has the pixels the card's box needs (#359, from
  // feedback #353). The card reused #193's 64×36 timeline capture and
  // upscaled it about three times across and five times down after the
  // square crop; the customer saw the result. Asserted as a ratio of real
  // pixels to CSS pixels, at the viewport this spec pins, rather than as a
  // fixed capture size — what matters is that the card is not shown an
  // upscaled frame, not which number the module picked.
  const sharpness = await thumbnail.evaluate((image) => {
    const { width, height } = image.getBoundingClientRect()
    const img = image as HTMLImageElement
    return {
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      cssWidth: width,
      cssHeight: height,
    }
  })
  const detail = `capture ${sharpness.naturalWidth}x${sharpness.naturalHeight} for a ${sharpness.cssWidth.toFixed(1)}x${sharpness.cssHeight.toFixed(1)} card picture`
  expect(sharpness.naturalWidth, `${detail}: too few horizontal pixels`).toBeGreaterThanOrEqual(
    sharpness.cssWidth * 2,
  )
  expect(sharpness.naturalHeight, `${detail}: too few vertical pixels`).toBeGreaterThanOrEqual(
    sharpness.cssHeight * 2,
  )
  await expect(page.getByTestId('clip-card-image-1')).toBeVisible()
  const waveform = page.getByTestId('clip-card-waveform-2')
  await expect(waveform).toBeVisible()
  // A real waveform, not an empty band: the path has drawing instructions.
  expect((await waveform.locator('path').getAttribute('d'))!.length).toBeGreaterThan(10)

  // Each picture fills its box rather than sitting in a corner of it — the
  // card shows the media, it does not merely contain it.
  const pictureTestIds = ['clip-card-thumbnail-0', 'clip-card-image-1', 'clip-card-waveform-2']
  for (const [index, testId] of pictureTestIds.entries()) {
    // The helper's ratio is what makes this honest about the picture box's
    // 1px border — see `expectCovers` in ./layout.
    await expectCovers(
      page.getByTestId(testId),
      page.locator('.clip-card-picture').nth(index),
      { what: testId },
    )
  }

  // (d) A card's Add really adds: the same action the row offered.
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  await expect(page.getByRole('list', { name: 'Sequence' })).toContainText('clip.webm')

  // The choice survives a reload — a per-browser preference (#128's idiom).
  await page.reload()
  await expectViewChecked(page, 'Thumbnails')
})

test('thumbnail view does not scroll the page sideways at a narrow viewport (#208)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 900 })
  await page.goto('./')

  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'a-rather-long-clip-filename-for-the-card.wav', mimeType: 'audio/wav', buffer: sineWav(0.3) },
    { name: 'tone-two.wav', mimeType: 'audio/wav', buffer: sineWav(0.3) },
    { name: 'tone-three.wav', mimeType: 'audio/wav', buffer: sineWav(0.3) },
  ])
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(
    3,
  )

  await expectNoHorizontalScroll(page, 'list view at 800px')

  await chooseView(page, 'Thumbnails')
  await expect(page.locator('.clip-item-card').first()).toBeVisible()

  // The grid's own min-content is what could floor the library column and
  // push the page wider than the viewport; a long filename inside a card is
  // the other candidate, so one is included above.
  await expectNoHorizontalScroll(page, 'thumbnail view at 800px')
})

test('a card\'s checkbox comes first in the DOM and still sits over the picture (#342)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')

  // An image card, so the picture really is a rendered element covering the
  // box — the thing the checkbox has to stay above.
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'logo.png', mimeType: 'image/png', buffer: await makePng(page) },
  ])
  await chooseView(page, 'Thumbnails')
  await expect(page.locator('.clip-item-card').first()).toBeVisible()

  const checkbox = page.getByRole('checkbox', { name: 'Select logo.png' })
  const picture = page.locator('.clip-card-picture').first()

  // The checkbox precedes the picture in document order, which is what puts
  // it first in focus order; the row view has always had it first.
  const precedesPicture = await page.evaluate(() => {
    const card = document.querySelector('.clip-item-card')!
    const box = card.querySelector('.clip-select')!
    const pic = card.querySelector('.clip-card-picture')!
    return box.compareDocumentPosition(pic) === Node.DOCUMENT_POSITION_FOLLOWING
  })
  expect(precedesPicture).toBe(true)

  // ...and it is still painted over the picture rather than under it. Both
  // are positioned with `z-index: auto` by default, which paints them in
  // document order, so moving the checkbox first is exactly what would bury
  // it without the explicit stacking in the CSS.
  const boxRect = (await checkbox.boundingBox())!
  const picRect = (await picture.boundingBox())!
  expect(boxRect.x).toBeGreaterThanOrEqual(picRect.x)
  expect(boxRect.y).toBeGreaterThanOrEqual(picRect.y)
  // Top-left quadrant of the picture, where the eye looks for it.
  expect(boxRect.x + boxRect.width).toBeLessThan(picRect.x + picRect.width / 2)
  expect(boxRect.y + boxRect.height).toBeLessThan(picRect.y + picRect.height / 2)

  // The decisive check: a real click has to reach the checkbox. If the
  // picture covered it, Playwright's hit-test would land on the image
  // instead and this would fail rather than silently pass.
  await checkbox.click()
  await expect(checkbox).toBeChecked()
  await expect(page.getByRole('toolbar', { name: 'Selected clips' })).toContainText('1 selected')

  // Keyboard reaches it before the card's actions, which is the point. The
  // first action is Preview (#403) — since #416 the name carries no button
  // of its own, and the cluster is ▶ Preview, Add, then the ⋯ the rest
  // moved into. Tabbed through in full, so this says "before the actions"
  // about all of them rather than about whichever happens to be first.
  for (const expected of [
    'Preview logo.png',
    'Add logo.png to timeline',
    'More actions for logo.png',
  ]) {
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(
      () => document.activeElement?.getAttribute('aria-label') ?? null,
    )
    expect(focused).toBe(expected)
  }
})

test('while a video card\'s frame is captured, its glyph shows, not the timeline\'s pending box (#967)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  const video = await recordWebm(page)
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'first.webm', mimeType: 'video/webm', buffer: video }])
  await chooseView(page, 'Thumbnails')
  await expect(page.getByTestId('clip-card-thumbnail-0')).toBeVisible()

  // Every frame from the second import until its capture lands: what is
  // painted at the centre of the new card's picture. ClipThumbnail holds a
  // timeline row's place with an empty #111 box while it captures (#967);
  // in a card that box covered the glyph #311 made the placeholder.
  //
  // Sampled on every DOM change as well as every frame (#1053). The capture
  // of this short clip lands 15 to 90 ms after the card appears, measured
  // over 30 loaded runs, so its pending window can fall between two frames
  // and a per-frame sampler alone saw no pending sample in 1 of 60 loaded
  // runs. The card's first commit always renders the pending box, since
  // the capture only starts in an effect after it, so the mutation that
  // inserts the card is a pending sample every time. `elementFromPoint`
  // there reads the same layout a paint would show: the #967 defect was
  // stacking, and hit-testing sees stacking without waiting for a frame.
  await page.evaluate(() => {
    const samples: { captured: boolean; top: string }[] = []
    const sample = () => {
      const picture = document.querySelectorAll('.clip-card-picture')[1]
      if (picture !== undefined) {
        const { x, y, width, height } = picture.getBoundingClientRect()
        const top = document.elementFromPoint(x + width / 2, y + height / 2)
        samples.push({ captured: picture.querySelector('img') !== null, top: top?.className ?? '' })
      }
    }
    const everyFrame = () => {
      sample()
      requestAnimationFrame(everyFrame)
    }
    new MutationObserver(sample).observe(document.body, { subtree: true, childList: true })
    ;(window as unknown as { cardSamples: typeof samples }).cardSamples = samples
    everyFrame()
  })
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'second.webm', mimeType: 'video/webm', buffer: video }])
  await expect(page.getByTestId('clip-card-thumbnail-1')).toBeVisible()

  type Sample = { captured: boolean; top: string }
  const samples = await page.evaluate(() =>
    (window as unknown as { cardSamples: Sample[] }).cardSamples.slice(),
  )
  const pending = samples.filter((sample) => !sample.captured)
  // The capture was seen in progress...
  expect(pending.length).toBeGreaterThan(0)
  // ...and on every such frame the glyph was what showed.
  expect([...new Set(pending.map((sample) => sample.top))]).toEqual(['clip-card-glyph'])
})

test('the grid inherits the library\'s bounded height and internal scrolling (#308)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')

  // Enough cards to exceed the cap at this viewport, so the claim that the
  // #308 bound "applies to the grid automatically" is measured, not assumed.
  await page.getByTestId('clip-file-input').setInputFiles(
    Array.from({ length: 18 }, (_, i) => ({
      name: `tone-${String(i + 1).padStart(2, '0')}.wav`,
      mimeType: 'audio/wav',
      buffer: sineWav(0.2),
    })),
  )
  const list = page.getByRole('list', { name: 'Imported clips' })
  await expect(list.getByRole('listitem')).toHaveCount(18)

  await chooseView(page, 'Thumbnails')
  await expect(page.locator('.clip-item-card').first()).toBeVisible()

  const metrics = await list.evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
    display: getComputedStyle(element).display,
  }))
  expect(metrics.display).toBe('grid')
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight)

  // It scrolls itself rather than pushing the timeline down the page, and
  // the controls above it stay put — #308's actual promise.
  const timelineTop = (await page.getByRole('region', { name: 'Timeline List' }).boundingBox())!.y
  const importBox = (await page.getByRole('button', { name: 'Import clips' }).boundingBox())!
  await list.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect(list.getByRole('listitem').last()).toBeInViewport()
  expect((await page.getByRole('region', { name: 'Timeline List' }).boundingBox())!.y).toBe(timelineTop)
  expect(await page.getByRole('button', { name: 'Import clips' }).boundingBox()).toEqual(importBox)

  await expectNoHorizontalScroll(page, '18 cards, grid scrolled to the bottom')
})
