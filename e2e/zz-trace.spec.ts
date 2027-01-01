import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { scanExportedFrames } from './decodedFrame'
import type { BandAverage } from './decodedFrame'
import { openPicture } from './pictureDisclosure'
import { chooseEffect } from './timelineRowMenu'
type Page = import('@playwright/test').Page
const NAME = 'trim-colours.webm'
async function setField(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}

async function cover(page: Page, position: string, [start, end] = [1, 2], colour = '#0000ff') {
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${position}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${position}`).fill(colour)
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) {
    await setField(page, `Redaction region 1 ${side} of ${position} (percent)`, percent)
  }
  await setField(page, `Redaction region 1 end of ${position} in seconds`, end)
  await setField(page, `Redaction region 1 start of ${position} in seconds`, start)
}

async function importClip(page: Page, name = NAME) {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) },
  ])
}

async function coverTheGreen(page: Page, end = 4, name = NAME, start = 2) {
  await importClip(page, name)
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  await chooseClipAction(page, name, 'Add as overlay')
  const overlay = `overlay ${name} at position 1`
  for (const position of [`${name} at position 1`, overlay]) {
    await setField(page, `Trim out point of ${position} in seconds`, 4.3)
    // 0.8 s of red first: in Firefox the region comes on about 0.1 s early.
    await setField(page, `Trim in point of ${position} in seconds`, 1.2)
    await cover(page, position, [start, end], '#000000')
  }
  await setField(page, `Start time of ${overlay} in seconds`, 0.3)
  for (const [field, percent] of Object.entries({ 'Left edge': 50, 'Top edge': 0, Width: 50, Height: 100 })) {
    const of = ['Left edge', 'Width'].includes(field) ? 'width' : 'height'
    await setField(page, `${field} of ${overlay} (percent of frame ${of})`, percent)
  }
}

async function seenInPreview(page: Page): Promise<Record<'clip' | 'overlay', BandAverage[]>> {
  await page.evaluate(() => {
    type Colour = { r: number; g: number; b: number }
    const seen: Record<'clip' | 'overlay', Colour[]> = { clip: [], overlay: [] }
    Object.assign(window, { seen })
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const layers = { clip: '.preview-video:not(.preview-video-idle)', overlay: '.preview-overlay-video:not(.preview-overlay-hidden)' }
    const look = () => {
      requestAnimationFrame(look)
      setTimeout(() => {
        for (const layer of ['clip', 'overlay'] as const) {
          const card = document.querySelector(layers[layer])
          if (card === null) continue
          context.clearRect(0, 0, 1, 1)
          for (const drawn of card.querySelectorAll<HTMLVideoElement | HTMLCanvasElement>('video, canvas')) {
            const { visibility, opacity } = getComputedStyle(drawn)
            if (visibility === 'hidden' || opacity === '0') continue
            const [width, height] = drawn instanceof HTMLVideoElement ? [drawn.videoWidth, drawn.videoHeight] : [drawn.width, drawn.height]
            if (width > 0 && height > 0) context.drawImage(drawn, width * 0.45, height * 0.45, width * 0.1, height * 0.1, 0, 0, 1, 1)
          }
          const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
          if (a === 255) seen[layer].push({ r, g, b })
        }
      })
    }
    look()
  })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 15_000 })
  return await page.evaluate(() => (window as unknown as { seen: Record<'clip' | 'overlay', BandAverage[]> }).seen)
}

/** What each playing video of the export is at, and shows, on each frame of the page. */
async function watch(page: Page) {
  await page.evaluate(() => {
    const made: HTMLVideoElement[] = []
    const lines: string[] = []
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const create = document.createElement.bind(document)
    document.createElement = ((tag: string, options?: ElementCreationOptions) => {
      const element = create(tag, options)
      if (tag === 'video') made.push(element as HTMLVideoElement)
      return element
    }) as typeof document.createElement
    const from = performance.now()
    const look = () => {
      requestAnimationFrame(look)
      const now = made.flatMap((video, index) => {
        if (video.paused || video.videoWidth === 0) return []
        context.drawImage(video, 0, 0, 1, 1)
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data
        return [`${index}:${video.currentTime.toFixed(3)}@${video.playbackRate}${video.seeking ? 's' : ''}${b > 120 && g < 120 ? 'BLUE' : g > 120 ? 'g' : r > 120 ? 'r' : '?'}`]
      })
      if (now.length > 0) lines.push(`${(performance.now() - from).toFixed(0)} ${now.join(' ')}`)
    }
    look()
    Object.assign(window, { lines })
  })
}
for (const name of ['one-a-second-sound.webm', 'one-a-second.webm', 'zz-10.webm', 'zz-10-silent.webm', 'zz-30.webm', 'zz-30-silent.webm']) {
  const at = name.startsWith('one') ? 2.2 : name.startsWith('zz-10') ? 2.93 : 2.97
  test(`trace ${name}.`, async ({ page, browserName }) => {
    test.setTimeout(90_000)
    await coverTheGreen(page, 4.3, name, 3)
    const overlay = `overlay ${name} at position 1`
    await setField(page, `Start time of ${overlay} in seconds`, 0)
    for (const position of [`${name} at position 1`, overlay]) {
      await setField(page, `Trim out point of ${position} in seconds`, 3.5)
      await chooseEffect(page, position, 'Speed segment')
      await setField(page, `Speed segment 1 end of ${position} in seconds`, Number((at - 1.2).toFixed(2)))
      await setField(page, `Speed segment 1 start of ${position} in seconds`, name === 'zz-30-silent.webm' ? 0.3 : 0)
      await setField(page, `Speed segment 1 factor of ${position}`, 8)
    }
    await watch(page)
    const downloadPromise = page.waitForEvent('download', { timeout: 20_000 }).catch(() => null)
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const download = await downloadPromise
    const lines = await page.evaluate(() => (window as unknown as { lines: string[] }).lines)
    if (download === null) {
      console.log(`MEASURED ${browserName} trace ${name}: HUNG ${lines.slice(0, 40).join(' | ')} ... ${lines.slice(-3).join(' | ')}`)
      return
    }
    const scan = await scanExportedFrames(page, await readFile(await download.path()), {
      clip: { x: 0.1, y: 0.2, width: 0.3, height: 0.6 },
      overlay: { x: 0.6, y: 0.45, width: 0.3, height: 0.1 },
    }, 1 / 60)
    const [clip, over] = (['clip', 'overlay'] as const).map((part) => scan.frames.filter(({ bands }) => bands[part].b > 40).map(({ time }) => time.toFixed(2)))
    console.log(`MEASURED ${browserName} trace ${name}: clip ${clip.length} [${clip.join(' ')}] overlay ${over.length} [${over.join(' ')}] ${clip.length + over.length > 0 ? lines.slice(0, 40).join(' | ') : ''}`)
  })
}
