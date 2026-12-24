import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { chooseFromFrameMenu } from './frameMenu'
import { openPicture } from './pictureDisclosure'

type Page = import('@playwright/test').Page

/**
 * A redaction on a still with a transparent background (#1475). A Blur and
 * the blocks of a Pixelate are painted over the picture, and where the still
 * is see-through they were too, so its sharp letters stayed readable.
 */

const LABEL = 'label.png'
const PAGE = 'page.png'
const POSITION = `overlay ${LABEL} at position 1`

/** A still of black letters on nothing, or a wholly white one. */
async function still(page: Page, kind: 'letters' | 'white'): Promise<Buffer> {
  const url = await page.evaluate((kind) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const context = canvas.getContext('2d')!
    if (kind === 'white') {
      context.fillStyle = '#fff'
      context.fillRect(0, 0, 1280, 720)
    } else {
      context.font = '60px sans-serif'
      for (let line = 1; line <= 8; line++) context.fillText('Jane Example, 12 Sample Street', 180, line * 85)
    }
    return canvas.toDataURL()
  }, kind)
  return Buffer.from(url.split(',')[1], 'base64')
}

/** The brightest pixel in the middle of `box` of a picture, 0 to 255. */
async function brightest(
  page: Page,
  png: Buffer,
  box = { x: 0, y: 0, width: 1, height: 1 },
): Promise<number> {
  return await page.evaluate(
    async ({ base64, box }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(
        Math.round((box.x + box.width * 0.2) * canvas.width),
        Math.round((box.y + box.height * 0.2) * canvas.height),
        Math.round(box.width * 0.6 * canvas.width),
        Math.round(box.height * 0.6 * canvas.height),
      )
      let most = 0
      for (let at = 0; at < data.length; at += 4) most = Math.max(most, data[at])
      return most
    },
    { base64: png.toString('base64'), box },
  )
}

test('black letters on nothing are one black area under a Blur and a Pixelate, in the preview and a saved frame (#1475)', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: PAGE, mimeType: 'image/png', buffer: await still(page, 'white') },
    { name: LABEL, mimeType: 'image/png', buffer: await still(page, 'letters') },
  ])
  await page.getByRole('button', { name: `Add ${PAGE} to timeline` }).click()
  await chooseClipAction(page, LABEL, 'Add as overlay')
  const preview = async () => brightest(page, await page.getByTestId('preview-overlay-0').screenshot())
  await expect.poll(preview, { message: 'the white between the letters, before the region' }).toBe(255)

  await openPicture(page, POSITION)
  await page.getByRole('button', { name: `Add a redaction region on ${POSITION}` }).click()
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) {
    const field = page.getByRole('spinbutton', { name: `Redaction region 1 ${side} of ${POSITION} (percent)`, exact: true })
    await field.fill(String(percent))
    await field.blur()
  }
  for (const style of ['Pixelate', 'Blur']) {
    await page.getByRole('combobox', { name: `Redaction region 1 style of ${POSITION}` }).selectOption(style)
    // Black letters mixed with black: nothing is left to tell them by.
    await expect.poll(preview, { message: `the preview, ${style}` }).toBeLessThanOrEqual(2)
    const savedPromise = page.waitForEvent('download')
    await chooseFromFrameMenu(page, 'preview-save-frame')
    const frame = await readFile(await (await savedPromise).path())
    // Where a new overlay is placed: the lower right.
    const saved = await brightest(page, frame, { x: 0.62, y: 0.62, width: 0.35, height: 0.35 })
    expect(saved, `the saved frame, ${style}`).toBeLessThanOrEqual(2)
  }
})

test('a see-through picture reads under a redaction as the same picture on black, as a clip and as an overlay (#1475)', async ({
  page,
}) => {
  await page.goto('./')
  const { redacted, bare } = await page.evaluate(async () => {
    const load = async <T>(path: string) =>
      (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
    const { createFrameComposer } = await load<typeof import('../src/lib/exportVideo')>('src/lib/exportVideo.ts')
    type Timeline = Parameters<typeof createFrameComposer>[0]['timeline']

    const width = 640
    const height = 360
    /** Letters in `ink` on nothing, or on black. */
    const letters = async (ink: string, ground?: string) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const paint = canvas.getContext('2d')!
      if (ground !== undefined) {
        paint.fillStyle = ground
        paint.fillRect(0, 0, width, height)
      }
      paint.fillStyle = ink
      paint.font = '28px sans-serif'
      for (let line = 1; line <= 8; line++) paint.fillText('Jane Example, 12 Sample Street', 40, line * 42)
      const image = new Image()
      image.src = canvas.toDataURL()
      await image.decode()
      return image
    }
    const white = document.createElement('canvas')
    white.width = width
    white.height = height
    const ground = white.getContext('2d')!
    ground.fillStyle = '#fff'
    ground.fillRect(0, 0, width, height)

    const whole = { id: 'r', left: 0, top: 0, width: 1, height: 1, start: 0, end: 9 }
    const styles = {
      none: undefined,
      blur: { ...whole, style: 'blur', strength: 12 },
      pixelate: { ...whole, style: 'pixelate', blockSize: 16 },
    }
    const frameOf = (image: HTMLImageElement, as: string, region: unknown) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      const redactions = region === undefined ? undefined : [region]
      const entry = { id: 'a', clipId: 'a', name: 'a', duration: 9, url: 'blob:a', inPoint: 0, outPoint: 9 }
      const overlay = {
        id: 'o', kind: 'image', clipId: 'o', name: 'o', url: 'blob:o', duration: 9, inPoint: 0, outPoint: 9, offset: 0,
        x: 0, y: 0, width: 1, height: 1, redactions,
      }
      const timeline = {
        entries: [as === 'clip' ? { ...entry, redactions } : entry],
        transitions: [],
        videoOverlays: as === 'clip' ? [] : [overlay],
      }
      createFrameComposer({
        context, width, height, timeline: timeline as unknown as Timeline, stillSources: new Map([['blob:o', image]]),
        overlayReplays: [], createCanvas: () => document.createElement('canvas'),
      }).drawFrame({ source: as === 'clip' ? image : white, sourceWidth: width, sourceHeight: height, time: 4 }, 0, 4)
      return context.getImageData(0, 0, width, height).data
    }
    const redacted: Record<string, number> = {}
    const bare: Record<string, number> = {}
    for (const ink of ['#000', '#fff', '#d02020']) {
      const seeThrough = await letters(ink)
      const onBlack = await letters(ink, '#000')
      for (const as of ['clip', 'overlay']) {
        for (const [style, region] of Object.entries(styles)) {
          const one = frameOf(seeThrough, as, region)
          const other = frameOf(onBlack, as, region)
          let apart = 0
          for (let at = 0; at < one.length; at++) apart = Math.max(apart, Math.abs(one[at] - other[at]))
          ;(style === 'none' ? bare : redacted)[`${ink}, ${as}, ${style}`] = apart
        }
      }
    }
    return { redacted, bare }
  })
  // The measurement sees the difference where nothing is redacted: an
  // overlay's see-through parts show the white under it.
  expect(bare['#000, overlay, none']).toBe(255)
  for (const [name, apart] of Object.entries(redacted)) expect(apart, name).toBeLessThanOrEqual(2)
})
