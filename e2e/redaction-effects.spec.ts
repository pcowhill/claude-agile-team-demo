import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { chooseFromFileMenu } from './fileMenu'
import { chooseFromFrameMenu } from './frameMenu'
import { openPicture } from './pictureDisclosure'
import { chooseEffect } from './timelineRowMenu'

type Page = import('@playwright/test').Page

/**
 * A redaction under a picture effect (#1479). An effect moves pixels: a
 * Glitch tears bands of the picture sideways, and a Pixelate's blocks and a
 * Blur reach past a region's edge. Given the picture without its redactions,
 * they brought what a region hides out beside it.
 */

/**
 * How far apart the frames drawn from two pictures are that differ only
 * under a redaction, by "effect, layer, picture, style". The composer that
 * the export and Save frame share draws both, so any difference is something
 * of what the redaction hides, wherever in the frame it is.
 */
async function differences(page: Page) {
  return await page.evaluate(async () => {
    const load = async <T>(path: string) =>
      (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
    const { createFrameComposer } = await load<typeof import('../src/lib/exportVideo')>('src/lib/exportVideo.ts')
    const { pictureEffectRegistry } = await load<typeof import('../src/lib/pictureEffect')>('src/lib/pictureEffect.ts')
    const plugin = await load<typeof import('../src/plugins/visualEffects')>('src/plugins/visualEffects/index.ts')
    if (pictureEffectRegistry.list().length === 0) plugin.activate()
    type Timeline = Parameters<typeof createFrameComposer>[0]['timeline']

    // A size at which the smallest shift is wider than the 3 px below.
    const width = 641
    const height = 361
    const region = { id: 'r', left: 0.313, top: 0.327, width: 0.31, height: 0.29, start: 0, end: 20 }
    const styles = {
      solid: { ...region, style: 'solid', color: '#20a020' },
      // Wide enough that the checks below read as plain grey under it.
      blur: { ...region, style: 'blur', strength: 24 },
      // One block, whose colour is taken from the grey in the checks' middle.
      pixelate: { ...region, style: 'pixelate', blockSize: 500 },
    }
    const canvasOf = (fill?: string) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const paint = canvas.getContext('2d', { willReadFrequently: true })!
      if (fill !== undefined) {
        paint.fillStyle = fill
        paint.fillRect(0, 0, width, height)
      }
      return { canvas, paint }
    }
    /**
     * A grey or a see-through picture. With `hidden`, checks or letters lie
     * under the region, 3 px inside it: a region's own edge may fall
     * between two pixels, and then shows a share of the outermost one. The
     * checks are 64 either side of the grey: a browser that shrinks an
     * image by halves rounds down each time, so a block over black and
     * white ones came out 2 darker than one over the grey.
     */
    const pictureOf = async (clear: boolean, hidden: boolean) => {
      const { canvas, paint } = canvasOf(clear ? undefined : '#808080')
      if (hidden) {
        const left = Math.ceil(region.left * width) + 3
        const top = Math.ceil(region.top * height) + 3
        // Whole pairs of checks, so that they average to the grey.
        const right = left + Math.floor(((region.left + region.width) * width - 3 - left) / 16) * 16
        const bottom = top + Math.floor(((region.top + region.height) * height - 3 - top) / 16) * 16
        paint.beginPath()
        paint.rect(left, top, right - left, bottom - top)
        paint.clip()
        if (clear) {
          paint.font = 'bold 20px sans-serif'
          for (let y = top; y < bottom + 20; y += 20) paint.fillText('Jane Example, 12 Sample Street', left - 7, y)
        } else {
          for (let y = top; y < bottom; y += 8) {
            for (let x = left; x < right; x += 8) {
              paint.fillStyle = (x - left + y - top) % 16 === 0 ? '#c0c0c0' : '#404040'
              paint.fillRect(x, y, 8, 8)
            }
          }
          paint.fillStyle = '#808080'
          paint.fillRect((left + right) / 2 - 16, (top + bottom) / 2 - 16, 32, 32)
        }
      }
      const image = new Image()
      image.src = canvas.toDataURL()
      await image.decode()
      return image
    }

    const { paint: context } = canvasOf()
    const white = canvasOf('#fff').canvas
    const layerOf = (source: CanvasImageSource, time: number) => ({ source, sourceWidth: width, sourceHeight: height, time })
    const entry = (id: string, more = {}) => ({
      id, clipId: id, name: id, duration: 20, url: `blob:${id}`, inPoint: 0, outPoint: 20, ...more,
    })
    const draw = (layer: string, image: HTMLImageElement, redactions: unknown, effect: object) => {
      const placed = {
        id: 'o', kind: 'image', clipId: 'o', name: 'o', url: 'blob:o', duration: 20, inPoint: 0, outPoint: 20, offset: 0,
        x: 0.103, y: 0.107, width: 0.713, height: 0.719, redactions, pictureEffects: [{ id: 'f', ...effect }],
        zooms: layer !== 'zoomed overlay' ? undefined
          : [{ id: 'z', start: 0, rampIn: 1, hold: 18, rampOut: 1, scale: 1.7, centerX: 0.4, centerY: 0.6 }],
      }
      const timeline = layer.endsWith('overlay')
        ? { entries: [entry('a')], transitions: [], videoOverlays: [placed] }
        : {
            entries: [entry('a', { redactions }), entry('b', { redactions })],
            transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 1 }],
            pictureEffects: ['a', 'b'].map((entryId) => ({ id: `f${entryId}`, entryId, ...effect })),
          }
      const { drawFrame } = createFrameComposer({
        context, width, height, timeline: timeline as unknown as Timeline, stillSources: new Map([['blob:o', image]]),
        overlayReplays: [], createCanvas: () => document.createElement('canvas'),
      })
      return [5.2, 8.7].map((time) => {
        if (layer.endsWith('overlay')) drawFrame(layerOf(white, time), 0, time)
        else if (layer === 'clip') drawFrame(layerOf(image, time), 0, time)
        else {
          drawFrame(layerOf(white, time), 0, time, { layer: layerOf(image, time), index: 1, type: 'crossfade', progress: 0.7 })
        }
        return context.getImageData(0, 0, width, height).data
      })
    }

    const apart: Record<string, number> = {}
    const bare: Record<string, number> = {}
    const effects = pictureEffectRegistry.list()
    for (const clear of [false, true]) {
      const hidden = await pictureOf(clear, true)
      const plain = await pictureOf(clear, false)
      for (const { id: type, params } of effects) {
        const strongest = Object.fromEntries(params.map(({ key, max }) => [key, max]))
        const effect = { type, start: 0, end: 20, params: strongest }
        // Black letters on nothing, over the black stage, are no picture.
        for (const layer of clear ? ['overlay', 'zoomed overlay'] : ['clip', 'incoming clip', 'overlay', 'zoomed overlay']) {
          for (const [style, redaction] of Object.entries({ ...styles, none: undefined })) {
            const redactions = redaction === undefined ? undefined : [redaction]
            const one = draw(layer, hidden, redactions, effect)
            const other = draw(layer, plain, redactions, effect)
            let most = 0
            one.forEach((data, frame) => {
              for (let at = 0; at < data.length; at++) most = Math.max(most, Math.abs(data[at] - other[frame][at]))
            })
            ;(style === 'none' ? bare : apart)[`${type}, ${layer}, ${clear ? 'see-through' : 'opaque'}, ${style}`] = most
          }
        }
      }
    }
    return { effects: effects.length, apart, bare }
  })
}

test('no effect shows what a redaction hides, inside the region or beside it, in what the export draws (#1479)', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.goto('./')
  const { effects, apart, bare } = await differences(page)
  expect(effects).toBe(8)
  // The measurement sees the two pictures apart where nothing is redacted.
  expect(bare['glitch, clip, opaque, none']).toBeGreaterThan(50)
  expect(bare['glitch, overlay, see-through, none']).toBeGreaterThan(200)
  // Within 1: what the checks average to is rounded.
  expect(Object.entries(apart).filter(([, most]) => most > 1)).toEqual([])
})

const NAME = 'page.png'
const POSITION = `${NAME} at position 1`
const LABEL = 'label.png'
const OVERLAY = `overlay ${LABEL} at position 1`

/** A white page, 1280×720, with a small black block at its middle, or none. */
async function whitePage(page: Page, block: boolean): Promise<Buffer> {
  const url = await page.evaluate((block) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const paint = canvas.getContext('2d')!
    paint.fillStyle = '#fff'
    paint.fillRect(0, 0, 1280, 720)
    paint.fillStyle = '#000'
    if (block) paint.fillRect(608, 338, 64, 44)
    return canvas.toDataURL()
  }, block)
  return Buffer.from(url.split(',')[1], 'base64')
}

/** The darkest channel in the middle of a picture: 60 % of its width, 40 % of its height. */
async function darkest(page: Page, png: Buffer): Promise<number> {
  return await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(
      Math.round(canvas.width * 0.2), Math.round(canvas.height * 0.3),
      Math.round(canvas.width * 0.6), Math.round(canvas.height * 0.4),
    )
    let least = 255
    for (let at = 0; at < data.length; at++) if (at % 4 !== 3) least = Math.min(least, data[at])
    return least
  }, png.toString('base64'))
}

async function fill(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}

async function enableVisualEffects(page: Page) {
  await chooseFromFileMenu(page, 'Plugins…')
  const dialog = page.getByRole('dialog', { name: 'Plugins' })
  await dialog.getByRole('button', { name: 'Enable Visual effects' }).click()
  await expect(dialog.getByRole('button', { name: 'Disable Visual effects' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
}

/**
 * Covers the block with a white Solid region, 20 px of the page larger on
 * each side: 4 px on the screen, on the overlay. Firefox shrinks an image
 * with a filter that reaches 2 to 3 px of the screen past an edge, so with
 * 10 px the block left a ring of 253 round the region, with no effect at
 * all (#1479 has the measurement). With 20 it reads 255.
 */
async function hideBlock(page: Page, position: string) {
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${position}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${position}`).fill('#ffffff')
  for (const [side, percent] of Object.entries({ left: 45.9, top: 44.2, width: 8.1, height: 11.7 })) {
    await fill(page, `Redaction region 1 ${side} of ${position} (percent)`, percent)
  }
}

for (const kind of ['a clip', 'an overlay'] as const) {
  test(`the Preview and a saved frame show nothing of it either, on ${kind} (#1479)`, async ({ page }) => {
    test.setTimeout(120_000)
    // Large, so that the region's margin is 4 px on the screen on an overlay too.
    await page.setViewportSize({ width: 1600, height: 1000 })
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: NAME, mimeType: 'image/png', buffer: await whitePage(page, kind === 'a clip') },
      { name: LABEL, mimeType: 'image/png', buffer: await whitePage(page, true) },
    ])
    await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
    if (kind === 'an overlay') await chooseClipAction(page, LABEL, 'Add as overlay')
    const position = kind === 'a clip' ? POSITION : OVERLAY
    // The whole frame is read for a clip, the overlay's card for an overlay.
    const shown = page.getByTestId(kind === 'a clip' ? 'preview-frame' : 'preview-overlay-card-0')
    const preview = async () => darkest(page, await shown.screenshot())
    await expect.poll(preview, { message: 'the block, before the region' }).toBeLessThan(120)
    await hideBlock(page, position)
    await expect.poll(preview, { message: 'no effect yet' }).toBe(255)

    await enableVisualEffects(page)
    const seek = page.getByRole('slider', { name: 'Seek within sequence' })
    for (const [effect, settings] of [
      ['Glitch', { 'intensity of # (percent)': 100, 'frequency of # (percent)': 100 }],
      // 20 blocks across, so that two meet in the middle of the hidden one.
      ['Pixelate', { 'block size of # in pixels': 96 }],
    ] as const) {
      await chooseEffect(page, position, effect)
      for (const [name, value] of Object.entries(settings)) await fill(page, `${effect} 1 ${name.replace('#', position)}`, value)
      for (const time of ['0.2', '0.7', '1', '1.4']) {
        await seek.fill(time)
        // Two frames, so that what the seek changed is on the screen.
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
        expect(await preview(), `the Preview, ${effect}, ${time} s`).toBe(255)
      }
      if (kind === 'a clip') {
        const savedPromise = page.waitForEvent('download')
        await chooseFromFrameMenu(page, 'preview-save-frame')
        const saved = await readFile(await (await savedPromise).path())
        expect(await darkest(page, saved), `the saved frame, ${effect}`).toBe(255)
      }
      await page.getByRole('button', { name: `Remove ${effect.toLowerCase()} 1 from ${position}` }).click()
    }
  })
}

test('the Preview follows a video under a redaction and an effect (#1479)', async ({ page }) => {
  await page.goto('./')
  const name = 'trim-colours.webm'
  // Red up to 2 s, green from there (`trim-frames.spec.ts`).
  const buffer = await readFile(join('e2e', 'fixtures', name))
  await page.getByTestId('clip-file-input').setInputFiles([{ name, mimeType: 'video/webm', buffer }])
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  const position = `${name} at position 1`
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await enableVisualEffects(page)
  await chooseEffect(page, position, 'Blur')
  await fill(page, `Blur 1 end of ${position} in seconds`, 4)
  const picture = page.getByTestId('preview-redacted-picture')
  await expect(picture).toBeVisible()
  const colour = () =>
    picture.evaluate((element) => {
      const canvas = element as HTMLCanvasElement
      const [r, g] = canvas.getContext('2d')!.getImageData(5, 5, 1, 1).data
      return r > g + 60 ? 'red' : g > r + 60 ? 'green' : `${r}, ${g}`
    })
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  await seek.fill('1')
  await expect.poll(colour).toBe('red')
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect.poll(colour, { timeout: 15_000 }).toBe('green')
})
