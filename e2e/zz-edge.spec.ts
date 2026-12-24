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

/** Covers the block with a white Solid region, 10 px of the page larger on each side. */
async function hideBlock(page: Page, position: string) {
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${position}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${position}`).fill('#ffffff')
  for (const [side, percent] of Object.entries({ left: 46.7, top: 45.5, width: 6.6, height: 9 })) {
    await fill(page, `Redaction region 1 ${side} of ${position} (percent)`, percent)
  }
}


async function offWhite(page: Page, png: Buffer) {
  return await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const c = document.createElement('canvas')
    c.width = image.naturalWidth
    c.height = image.naturalHeight
    const x = c.getContext('2d')!
    x.drawImage(image, 0, 0)
    const d = x.getImageData(0, 0, c.width, c.height).data
    const seen: Record<string, { n: number; x0: number; x1: number; y0: number; y1: number }> = {}
    for (let py = Math.round(c.height * 0.3); py < c.height * 0.7; py++) for (let px = Math.round(c.width * 0.2); px < c.width * 0.8; px++) {
      const at = (py * c.width + px) * 4
      const v = Math.min(d[at], d[at + 1], d[at + 2])
      if (v === 255) continue
      const s = (seen[v] ??= { n: 0, x0: 1e9, x1: 0, y0: 1e9, y1: 0 })
      s.n++; s.x0 = Math.min(s.x0, px); s.x1 = Math.max(s.x1, px); s.y0 = Math.min(s.y0, py); s.y1 = Math.max(s.y1, py)
    }
    return `${c.width}x${c.height} ${JSON.stringify(seen)}`
  }, png.toString('base64'))
}
for (const block of [true, false]) test(`measure block=${block}`, async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1600, height: 1000 })
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: NAME, mimeType: 'image/png', buffer: await whitePage(page, false) },
    { name: LABEL, mimeType: 'image/png', buffer: await whitePage(page, block) },
  ])
  await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
  await chooseClipAction(page, LABEL, 'Add as overlay')
  const card = page.getByTestId('preview-overlay-card-0')
  const say = async (what: string) => { await page.waitForTimeout(700); console.log(`MEASURE block=${block} ${what}: ${await offWhite(page, await card.screenshot())}`) }
  await say('no region')
  await hideBlock(page, OVERLAY)
  await say('region 10 px larger')
  for (const [m, l, t, w, h] of [[20, 45.9375, 44.1667, 8.125, 11.6667], [40, 44.375, 41.3889, 11.25, 17.2222], [80, 41.25, 35.8333, 17.5, 28.3333]]) {
    for (const [side, v] of Object.entries({ left: l, top: t, width: w, height: h })) await fill(page, `Redaction region 1 ${side} of ${OVERLAY} (percent)`, Math.round(v * 10) / 10)
    await say(`region ${m} px larger`)
  }
})
