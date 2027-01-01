import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { openPicture } from './pictureDisclosure'
import { chooseEffect } from './timelineRowMenu'
import { chooseClipAction } from './clipMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
type Page = import('@playwright/test').Page
async function setField(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}
async function seenInPreview(page: Page): Promise<Record<'clip' | 'overlay', { r: number; g: number; b: number }[]>> {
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
  return await page.evaluate(() => (window as unknown as { seen: Record<'clip' | 'overlay', { r: number; g: number; b: number }[]> }).seen)
}

const ONE = 'one-a-second-sound.webm'
const MUTE = 'one-a-second.webm'
const TEN = 'zz-ten-sound.webm'
const THIRTY = 'zz-thirty-sound.webm'
/** Where the clip speeds up, in seconds of the source: near the end of the green picture, which is at 3 s. */
const CASES = ([
  [ONE, 2.9, 8], [ONE, 2.95, 8], [TEN, 2.9, 8], [TEN, 2.92, 8], [TEN, 2.94, 8],
] as const).map(([name, from, factor]) => ({ what: 'faster', name, factor, from, start: Number((from - 1.2).toFixed(2)), to: 3.1, hidden: [2, 3] }))
for (const { what, name, factor, from, start, to, hidden } of CASES) {
  test(`overlay redaction ${what} ${factor} from ${from} ${name}`, async ({ page, browserName }) => {
    test.setTimeout(90_000)
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([
      { name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) },
    ])
    await chooseFromAddMenu(page, ADD_SLATE)
    await setField(page, 'Duration of Color slate at position 1 in seconds', 4)
    await chooseClipAction(page, name, 'Add as overlay')
    const row = `overlay ${name} at position 1`
    for (const [field, percent] of Object.entries({ 'Left edge': 0, 'Top edge': 0, Width: 100, Height: 100 })) {
      await setField(page, `${field} of ${row} (percent of frame ${['Left edge', 'Width'].includes(field) ? 'width' : 'height'})`, percent)
    }
    await setField(page, `Trim out point of ${row} in seconds`, 4.3)
    await setField(page, `Trim in point of ${row} in seconds`, 1.2)
    await chooseEffect(page, row, 'Speed segment')
    await setField(page, `Speed segment 1 factor of ${row}`, factor)
    await setField(page, `Speed segment 1 end of ${row} in seconds`, to)
    await setField(page, `Speed segment 1 start of ${row} in seconds`, start)
    await openPicture(page, row)
    await page.getByRole('button', { name: `Add a redaction region on ${row}` }).click()
    await page.getByRole('combobox', { name: `Redaction region 1 style of ${row}` }).selectOption('Solid')
    await page.getByLabel(`Redaction region 1 colour of ${row}`).fill('#000000')
    for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) {
      await setField(page, `Redaction region 1 ${side} of ${row} (percent)`, percent)
    }
    await setField(page, `Redaction region 1 end of ${row} in seconds`, hidden[1])
    await setField(page, `Redaction region 1 start of ${row} in seconds`, hidden[0])
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const scan = await scanExportedFrames(page, await readFile(await (await downloadPromise).path()),
      { whole: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 } }, 1 / 60)
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
    const seen = (await seenInPreview(page)).overlay
    const isIt = ({ r, g, b }: { r: number; g: number; b: number }) => what === 'faster' ? g > 40 && g > r + 20 && g > b + 20 : b > 40 && b > g + 20 && b > r + 20
    const inFile = scan.frames.filter(({ bands: { whole } }) => isIt(whole))
    console.log(`MEASURED ${browserName} ${what} ${factor}x from ${from} overlay-${name}: seen in the file ${inFile.length} ${inFile.slice(0, 1).map(({ time }) => time.toFixed(2)).join('')}, in the Preview ${seen.filter(isIt).length} of ${seen.length}`)
  })
}
