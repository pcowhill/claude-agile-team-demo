import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { scanExportedFrames } from './decodedFrame'
import { chooseEffect } from './timelineRowMenu'

/**
 * A recording of one picture a second that speeds up while one of them is on
 * show (#1511). Firefox had planned by then when the next one comes on, and
 * kept to that: a picture that should have stood for 0.1 s more stood for
 * 0.8 s, and the sped-up part was over before the next one came.
 *
 * `one-a-second.webm` (`redaction-every-frame.spec.ts` says how it was made)
 * is green from 2 to 3 s, and blue from there. The other two are the same with
 * a tone, for all of it and up to 1.7 s. Firefox needs something else for a
 * file with sound than for one without. Made from that file with
 * `-f lavfi -i "sine=f=300:r=48000:d=5" -c:v copy -c:a libopus -b:a 16k`, and
 * with `d=1.7`.
 */
const FILES = [
  { kind: 'without sound', name: 'one-a-second.webm' },
  { kind: 'with sound', name: 'one-a-second-sound.webm' },
  { kind: 'whose sound has ended', name: 'one-a-second-sound-ends-first.webm' },
] as const

const [TRIM_IN, TRIM_OUT, FASTER_FROM, FACTOR] = [1.2, 4.3, 2.2, 8]
/** How long the picture from 2 s stays on once the clip speeds up. It was 0.8 s. */
const STAYS = (3 - FASTER_FROM) / FACTOR
/**
 * Both browsers can be later with a picture in the Preview than in a file:
 * Chromium by 0.2 s (#1528), and Firefox's clock takes up to 0.2 s to go
 * faster where the clip is heard.
 */
const AT_MOST = 0.5
const LASTS = FASTER_FROM - TRIM_IN + (TRIM_OUT - FASTER_FROM) / FACTOR

async function setField(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}

type Layer = 'clip' | 'overlay'
interface Seen { time: number; faster: boolean; g: number; b: number }

/** Plays the Preview to its end, and gives what its clip's and its overlay's pictures were, by the page's clock. */
async function seenInPreview(page: Page): Promise<Record<Layer, Seen[]>> {
  await page.evaluate(() => {
    const seen: Record<Layer, Seen[]> = { clip: [], overlay: [] }
    Object.assign(window, { seen })
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const layers = { clip: '.preview-video:not(.preview-video-idle) video', overlay: '.preview-overlay-video:not(.preview-overlay-hidden) video' }
    const look = () => {
      requestAnimationFrame(look)
      for (const layer of ['clip', 'overlay'] as const) {
        const video = document.querySelector<HTMLVideoElement>(layers[layer])
        if (video === null || video.videoWidth === 0) continue
        context.drawImage(video, 0, 0, 1, 1)
        const [, g, b] = context.getImageData(0, 0, 1, 1).data
        seen[layer].push({ time: performance.now() / 1000, faster: !video.paused && video.playbackRate !== 1, g, b })
      }
    }
    look()
  })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 15_000 })
  return await page.evaluate(() => (window as unknown as { seen: Record<Layer, Seen[]> }).seen)
}

/** How long the green picture stays once it goes faster, up to the blue one, which has to come. */
function greenStays(seen: readonly Seen[], where: string): number {
  const faster = seen.find((sample) => sample.faster)
  const blue = seen.find(({ time, g, b }) => faster !== undefined && time >= faster.time && b > 120 && g < 120)
  expect(faster, `the ${where} goes faster`).toBeDefined()
  expect(blue, `the blue picture in the ${where}`).toBeDefined()
  return blue!.time - faster!.time
}

for (const { kind, name } of FILES) {
  test(`a clip and an overlay ${kind} go on to their next picture on time where they speed up, in an export and in the Preview (#1511)`, async ({
    page, browserName,
  }) => {
    test.setTimeout(90_000)
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([
      { name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) },
    ])
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
    await chooseClipAction(page, name, 'Add as overlay')
    const overlay = `overlay ${name} at position 1`
    for (const row of [`${name} at position 1`, overlay]) {
      await setField(page, `Trim out point of ${row} in seconds`, TRIM_OUT)
      await setField(page, `Trim in point of ${row} in seconds`, TRIM_IN)
      await chooseEffect(page, row, 'Speed segment')
      await setField(page, `Speed segment 1 factor of ${row}`, FACTOR)
      await setField(page, `Speed segment 1 end of ${row} in seconds`, Number((TRIM_OUT - TRIM_IN).toFixed(1)))
      await setField(page, `Speed segment 1 start of ${row} in seconds`, Number((FASTER_FROM - TRIM_IN).toFixed(1)))
    }
    for (const [field, percent] of Object.entries({ 'Left edge': 50, 'Top edge': 0, Width: 50, Height: 100 })) {
      const of = ['Left edge', 'Width'].includes(field) ? 'width' : 'height'
      await setField(page, `${field} of ${overlay} (percent of frame ${of})`, percent)
    }

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const exported = await readFile(await (await downloadPromise).path())
    const scan = await scanExportedFrames(page, exported, {
      clip: { x: 0.1, y: 0.4, width: 0.2, height: 0.2 },
      overlay: { x: 0.65, y: 0.4, width: 0.2, height: 0.2 },
    }, 1 / 60)
    const inFile = (layer: Layer) => greenStays(
      scan.frames.map(({ time, bands }) => ({ time, faster: time >= FASTER_FROM - TRIM_IN, ...bands[layer] })), `${layer} in the file`)
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
    const seen = await seenInPreview(page)
    const stays = Object.fromEntries((['clip', 'overlay'] as const).flatMap((layer) => [
      [`${layer} in the file`, inFile(layer)],
      [`${layer} in the Preview`, greenStays(seen[layer], `${layer} in the Preview`)],
    ]))
    const measured = Object.entries(stays).map(([where, seconds]) => `${where} ${seconds.toFixed(3)}`).join(', ')
    console.log(`MEASURED ${browserName} ${kind}: ${measured} (due ${STAYS.toFixed(3)}), file ${scan.duration.toFixed(3)} (due ${LASTS.toFixed(3)})`)
    for (const [where, seconds] of Object.entries(stays)) {
      expect(seconds, `how long the green picture of the ${where} stays`).toBeLessThan(AT_MOST)
    }
    expect(scan.duration, 'how long the file lasts').toBeLessThan(name === 'one-a-second.webm' ? 1.4 : 1.6)
  })
}
