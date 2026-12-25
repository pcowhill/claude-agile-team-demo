import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { scanExportedFrames } from './decodedFrame'
import type { BandAverage } from './decodedFrame'
import { chooseFromFrameMenu } from './frameMenu'
import { holdSeeks, seeksHeld } from './holdSeeks'
import { openPicture } from './pictureDisclosure'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect, chooseRowAction } from './timelineRowMenu'

type Page = import('@playwright/test').Page

/**
 * Every frame of an exported file, over the moments at which what is on a
 * picture can come apart from the picture (#1468): cuts, the first and last
 * frame, a Pause at a clip's start and end, and a range that starts or ends
 * inside one, for a clip and for an overlay.
 *
 * `trim-colours.webm` is red up to 2 s and green from there. It is trimmed
 * to 1 → 2 s and a blue region covers all of it for exactly that time, so
 * every frame has to be blue: red is the picture without its redaction, and
 * green is what was trimmed away.
 *
 * The ways a picture can be *drawn* are `redaction-every-pixel.spec.ts`.
 */

const NAME = 'trim-colours.webm'
/** Ten pictures a second, green from 2 to 3 s (`redaction-every-layer.spec.ts` says how it was made). */
const TEN = 'ten-a-second.webm'
/**
 * One picture a second, the one from 2 s green: a screen recording can have
 * pictures that stand this long, while nothing moves. Made with `ffmpeg -f lavfi
 * -i "color=red:s=320x180:r=1:d=5" -vf "drawbox=t=fill:color=0x00ff00:enable='between(t,1.5,2.5)',
 * drawbox=t=fill:color=0x0000ff:enable='gt(t,2.5)'" -c:v libvpx -b:v 200k -r 1 one-a-second.webm`.
 */
const ONE = 'one-a-second.webm'
const SLATE = 'Color slate at position 1'
const OVERLAY = `overlay ${NAME} at position 1`

const isBlue = ({ r, g, b }: BandAverage) => r <= 20 && g <= 20 && b >= 200

async function setField(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}

/** Trims `position` to its red second, before the colour changes. */
async function trim(page: Page, position: string) {
  await setField(page, `Trim out point of ${position} in seconds`, 2)
  await setField(page, `Trim in point of ${position} in seconds`, 1)
}

/** Covers all of `position` from `start` to `end`, in blue from its In to its Out if not told. */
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

/** Adds the `index`th Pause, half a second long, `at` seconds into the trimmed picture. */
async function pause(page: Page, position: string, index: number, at: number) {
  await chooseEffect(page, position, 'Pause')
  await setField(page, `Pause ${index} position of ${position} in seconds`, at)
  await setField(page, `Pause ${index} hold of ${position} in seconds`, 0.5)
}

async function importClip(page: Page, name = NAME) {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) },
  ])
}

/** The frames of an export that are not blue, of the whole video or of `range`, and how many were read. */
async function uncovered(page: Page, range?: { start: string; end: string }) {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  if (range !== undefined) {
    await page.getByTestId('export-range-start').fill(range.start)
    await page.getByTestId('export-range-end').fill(range.end)
    await expect(page.getByTestId('export-scope-custom')).toBeChecked()
    await expect(page.getByTestId('export-range-error')).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile(await (await downloadPromise).path())
  const scan = await scanExportedFrames(page, exported, { whole: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 60)
  return {
    duration: scan.duration,
    read: scan.frames.length,
    frames: scan.frames
      .filter(({ bands: { whole } }) => !isBlue(whole))
      .map(({ time, bands: { whole } }) => ({ time, ...whole })),
  }
}

for (const hold of [false, true]) for (let n = 0; n < 3; n++) test(`preview handover held=${hold} ${n}`, async ({ page }) => {
  test.setTimeout(120_000)
  await importClip(page)
  const add = page.getByRole('button', { name: `Add ${NAME} to timeline` })
  for (let count = 0; count < 3; count++) await add.click()
  const [first, second, third] = [1, 2, 3].map((position) => `${NAME} at position ${position}`)
  await trim(page, first)
  await setField(page, `Trim out point of ${second} in seconds`, 3.9)
  await setField(page, `Trim in point of ${second} in seconds`, 2.1)
  await setField(page, `Trim in point of ${third} in seconds`, 4.1)
  await cover(page, first)
  for (const [before, after] of [[1, 2], [2, 3]]) await page.getByRole('button', { name: `Add transition between position ${before} and ${after}` }).click()
  if (hold) await holdSeeks(page)
  const box = (await page.getByTestId('preview-frame').boundingBox())!
  const clip = { x: Math.round(box.x + box.width * 0.4), y: Math.round(box.y + box.height * 0.3), width: 40, height: 20 }
  await page.getByRole('button', { name: 'Play preview' }).click()
  const from = Date.now(); const shots: [number, string][] = []
  while (Date.now() - from < 11000) shots.push([Date.now() - from, (await page.screenshot({ clip })).toString('base64')])
  const out = await page.evaluate(async (shots) => { const r: string[] = []; for (const [t, b] of shots) { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.drawImage(i, 0, 0); const d = x.getImageData(20, 10, 1, 1).data; r.push(`${t}:${d[0]},${d[1]},${d[2]}`) } return r }, shots)
  const short = out.filter((o, i) => i === 0 || o.split(':')[1] !== out[i - 1].split(':')[1])
  console.log('PV', hold, out.length, 'red', out.filter((o) => Number(o.split(/[:,]/)[1]) > 25).length, short.join(' '), hold ? await seeksHeld(page) : '')
})
