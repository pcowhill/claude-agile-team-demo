import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { presentedExportedFrame } from './decodedFrame'
import { chooseFromFrameMenu } from './frameMenu'
import { openPicture } from './pictureDisclosure'

type Page = import('@playwright/test').Page

/**
 * A Blur redaction at the picture's own edge (#1472). A blur mixes in what
 * lies past the end of what it is given. That was nothing at the picture's
 * edge, so half of the sharp picture showed through there, and an address
 * bar at the top of a recording could be read.
 */

const ADDRESS = 'address.png'
const POSITION = `${ADDRESS} at position 1`

/**
 * Below this no letter can be told: with the region they read 7 to 9 here,
 * and 69 in the Preview before the fix, where the address was legible.
 */
const LEFT = 25

/** A white 1280×720 still with an address in 22 px type along its top. */
async function addressStill(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, 1280, 720)
    context.fillStyle = '#000'
    context.font = 'bold 22px sans-serif'
    context.fillText('https://bank.example/account/4111-1111?key=9f3a77c2', 20, 22)
    return canvas.toDataURL()
  })
  return Buffer.from(url.split(',')[1], 'base64')
}

/**
 * How much of the letters is left in the top 4 % of a picture: the greatest
 * step in brightness between two pixels a stroke's width apart, 0 to 255.
 */
async function letters(page: Page, png: Buffer): Promise<number> {
  return await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    // The Preview's frame has rounded corners and a border: keep off them.
    const from = Math.round(canvas.width * 0.03)
    const to = Math.round(canvas.width * 0.6)
    const stroke = Math.max(2, Math.round(canvas.width * 0.003))
    let most = 0
    for (let y = Math.max(2, Math.round(canvas.height * 0.008)); y < canvas.height * 0.04; y++) {
      const { data } = context.getImageData(from, y, to - from, 1)
      for (let x = stroke; x < to - from; x++) most = Math.max(most, Math.abs(data[4 * x] - data[4 * (x - stroke)]))
    }
    return most
  }, png.toString('base64'))
}

test('an address at the top of a clip cannot be read through a Blur, in the preview, a saved frame and the file (#1472)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: ADDRESS, mimeType: 'image/png', buffer: await addressStill(page) }])
  await page.getByRole('button', { name: `Add ${ADDRESS} to timeline` }).click()
  const length = page.getByRole('spinbutton', { name: `Duration of ${POSITION} in seconds` })
  await length.fill('2')
  await length.blur()
  const preview = async () => letters(page, await page.getByTestId('preview-image').screenshot())
  await expect.poll(preview, { message: 'the letters, before the region' }).toBeGreaterThan(150)

  await openPicture(page, POSITION)
  await page.getByRole('button', { name: `Add a redaction region on ${POSITION}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${POSITION}` }).selectOption('Blur')
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 8 })) {
    const field = page.getByRole('spinbutton', { name: `Redaction region 1 ${side} of ${POSITION} (percent)`, exact: true })
    await field.fill(String(percent))
    await field.blur()
  }
  await expect.poll(preview, { message: 'the preview' }).toBeLessThan(LEFT)

  const savedPromise = page.waitForEvent('download')
  await chooseFromFrameMenu(page, 'preview-save-frame')
  const saved = await letters(page, await readFile(await (await savedPromise).path()))
  expect(saved, 'the saved frame').toBeLessThan(LEFT)

  const exportedPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile(await (await exportedPromise).path())
  const frame = await presentedExportedFrame(page, exported, { fractionOfDuration: 0.5 })
  const inFile = await letters(page, frame.png)
  expect(inFile, 'the file').toBeLessThan(LEFT)
})

test('a large still with a redaction is as sharp in the Preview as without one, and is not drawn again on each frame (#1502)', async ({
  page,
}) => {
  await page.goto('./')
  // Black and white lines 4 px wide, which come out grey where a picture six
  // times too large is made smaller well. Skipping pixels leaves black and white.
  const url = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 3840
    canvas.height = 2160
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, 3840, 2160)
    context.fillStyle = '#000'
    for (let x = 0; x < 3840; x += 8) context.fillRect(x, 0, 4, 2160)
    return canvas.toDataURL()
  })
  const name = 'lines.png'
  const position = `${name} at position 1`
  await page.getByTestId('clip-file-input').setInputFiles([
    { name, mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') },
  ])
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  /** The brightest pixel less the darkest in the lower half of the Preview, off its border. */
  const contrast = async () => {
    const png = await page.getByTestId('preview-frame').screenshot()
    return await page.evaluate(async (base64) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(16, canvas.height / 2, canvas.width - 32, canvas.height / 2 - 16)
      const values = Array.from({ length: data.length / 4 }, (_, index) => data[4 * index])
      return values.reduce((most, value) => Math.max(most, value), 0) - values.reduce((least, value) => Math.min(least, value), 255)
    }, png.toString('base64'))
  }
  await expect(page.getByTestId('preview-image')).toBeVisible()
  const bare = await contrast()

  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 20 })) {
    const field = page.getByRole('spinbutton', { name: `Redaction region 1 ${side} of ${position} (percent)`, exact: true })
    await field.fill(String(percent))
    await field.blur()
  }
  await expect(page.getByTestId('preview-canvas-picture')).toBeVisible()
  console.log('CONTRAST', bare, await contrast())
  expect(await contrast(), `${bare} without the redaction`).toBeLessThan(60)

  // It changes with the regions on it, so nothing draws it while they stay.
  const draws = await page.evaluate(async () => {
    const { drawImage } = CanvasRenderingContext2D.prototype
    let draws = 0
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      if (this.canvas.dataset.testid === 'preview-canvas-picture') draws++
      return (drawImage as (...args: unknown[]) => void).apply(this, args)
    } as typeof drawImage
    for (let frame = 0; frame < 20; frame++) await new Promise((resolve) => requestAnimationFrame(resolve))
    return draws
  })
  expect(draws).toBe(0)
})

test('a blur hides as much at every edge and corner as in the middle (#1472)', async ({ page }) => {
  await page.goto('./')
  const left = await page.evaluate(async () => {
    const url = new URL('src/lib/exportVideo.ts', document.baseURI).href
    const { createFrameComposer } = (await import(/* @vite-ignore */ url)) as typeof import('../src/lib/exportVideo')
    type Entry = Parameters<typeof createFrameComposer>[0]['timeline']['entries'][number]
    const width = 640
    const height = 360
    // Two-pixel checks: what is left of them is what is left of small type.
    const checks = document.createElement('canvas')
    checks.width = width
    checks.height = height
    const paint = checks.getContext('2d')!
    paint.fillStyle = '#fff'
    paint.fillRect(0, 0, width, height)
    paint.fillStyle = '#000'
    for (let y = 0; y < height; y += 2) for (let x = (y / 2) % 2 === 0 ? 0 : 2; x < width; x += 4) paint.fillRect(x, y, 2, 2)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    /** The greatest step between two pixels 2 apart in the box, either way. */
    const contrast = (box: { x: number; y: number; width: number; height: number }) => {
      const { data } = context.getImageData(box.x, box.y, box.width, box.height)
      const at = (x: number, y: number) => data[(y * box.width + x) * 4]
      let most = 0
      for (let y = 0; y < box.height; y++) {
        for (let x = 0; x < box.width; x++) {
          if (x >= 2) most = Math.max(most, Math.abs(at(x, y) - at(x - 2, y)))
          if (y >= 2) most = Math.max(most, Math.abs(at(x, y) - at(x, y - 2)))
        }
      }
      return most
    }
    const whole = { left: 0, top: 0, width: 1, height: 1 }
    const strip = { left: 0, top: 0, width: 1, height: 0.1 }
    const inside = { left: 0.3, top: 0.4, width: 0.4, height: 0.05 }
    const all = { x: 0, y: 0, width, height }
    const cases: Record<string, { region: typeof whole; look?: Partial<Entry>; box: typeof all }> = {
      'the whole clip': { region: whole, box: all },
      'a strip along the top': { region: strip, box: { ...all, height: 36 } },
      'a thin region in the middle': { region: inside, box: { x: 192, y: 144, width: 256, height: 18 } },
      'a quarter turn': { region: whole, look: { orientation: { rotation: 90 } }, box: { x: 219, y: 0, width: 202, height } },
      'a flip': { region: strip, look: { orientation: { flipV: true } }, box: { ...all, y: 324, height: 36 } },
      'a crop': { region: whole, look: { crop: { left: 0.25, top: 0.25, right: 0.25, bottom: 0.25 } }, box: all },
    }
    const out: Record<string, number> = {}
    for (const strength of [12, 40, 400]) {
      for (const [name, { region, look, box }] of Object.entries(cases)) {
        const entry: Entry = {
          id: 'a', clipId: 'a', name: 'a', duration: 9, url: 'blob:a', inPoint: 0, outPoint: 9, ...look,
          redactions: [{ id: 'r', ...region, start: 0, end: 9, style: 'blur', strength }],
        }
        createFrameComposer({
          context, width, height, timeline: { entries: [entry], transitions: [] }, stillSources: new Map(),
          overlayReplays: [], createCanvas: () => document.createElement('canvas'),
        }).drawFrame({ source: checks, sourceWidth: width, sourceHeight: height, time: 4 }, 0, 4)
        out[`${name}, strength ${strength}`] = contrast(box)
      }
    }
    return out
  })
  for (const [name, contrast] of Object.entries(left)) expect(contrast, name).toBeLessThanOrEqual(2)
})
