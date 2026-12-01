import { expect, test } from '@playwright/test'
import { chooseRowAction } from './timelineRowMenu'
import { openPicture } from './pictureDisclosure'

type Page = import('@playwright/test').Page

/**
 * Copy settings / Paste settings (#315), in real Chromium: a distinctive
 * grade and crop set on one clip, copied, and pasted onto a second clip
 * with Color checked and Crop unchecked — the target takes the color but
 * not the crop, the source is untouched, and one Undo reverts the paste.
 */

/** Records a short solid-color WebM so rows have a decodable source. */
async function recordWebm(page: Page, ms: number): Promise<Buffer> {
  const webmBase64 = await page.evaluate(async (ms) => {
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
        ctx.fillStyle = 'rgb(0, 0, 205)'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (performance.now() - start > ms) resolve()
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
  }, ms)
  return Buffer.from(webmBase64, 'base64')
}

test('pasting with Color checked and Crop unchecked applies only the color (#315)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')

  const webm = await recordWebm(page, 1200)
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'clip.webm', mimeType: 'video/webm', buffer: webm }])
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()

  // A distinctive grade and crop on the first clip. Both sit behind the
  // row's Picture disclosure since #420; the paste checklist and what it
  // applies are unchanged by that, which is this spec's subject.
  await openPicture(page, 'clip.webm at position 1')
  await openPicture(page, 'clip.webm at position 2')
  const saturation = page.getByRole('spinbutton', {
    name: 'Saturation of clip.webm at position 1 (percent)',
  })
  await saturation.fill('0')
  await saturation.blur()
  const cropTop = page.getByRole('spinbutton', {
    name: 'Crop top of clip.webm at position 1 (percent)',
  })
  await cropTop.fill('20')
  await cropTop.blur()

  await chooseRowAction(page, 'clip.webm at position 1', 'Copy settings')
  await chooseRowAction(page, 'clip.webm at position 2', 'Paste settings')

  // The checklist opens with every compatible group checked; uncheck Crop.
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('checkbox', { name: 'Color' })).toBeChecked()
  await dialog.getByRole('checkbox', { name: 'Crop' }).uncheck()
  await dialog.getByRole('button', { name: 'Apply' }).click()

  // The target took the color but not the crop; the source is untouched.
  await expect(
    page.getByRole('spinbutton', { name: 'Saturation of clip.webm at position 2 (percent)' }),
  ).toHaveValue('0')
  await expect(
    page.getByRole('spinbutton', { name: 'Crop top of clip.webm at position 2 (percent)' }),
  ).toHaveValue('0')
  await expect(
    page.getByRole('spinbutton', { name: 'Crop top of clip.webm at position 1 (percent)' }),
  ).toHaveValue('20')

  // One Undo reverts the whole paste.
  await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
  await expect(
    page.getByRole('spinbutton', { name: 'Saturation of clip.webm at position 2 (percent)' }),
  ).toHaveValue('100')
})

test('pasting only Fades gives a clip the fades and keeps its own volume (#1060)', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')

  const webm = await recordWebm(page, 1200)
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'clip.webm', mimeType: 'video/webm', buffer: webm }])
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()

  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const set = async (name: string, value: string) => {
    await field(name).fill(value)
    await field(name).blur()
    await expect(field(name)).toHaveValue(value)
  }
  const first = 'clip.webm at position 1'
  const second = 'clip.webm at position 2'
  // The source fades in and out; the target plays quieter, at its own level.
  await set(`Audio fade-in of ${first} in seconds`, '0.3')
  await set(`Audio fade-out of ${first} in seconds`, '0.4')
  await set(`Volume of ${second} (0 to 4)`, '0.5')

  await chooseRowAction(page, first, 'Copy settings')
  await chooseRowAction(page, second, 'Paste settings')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('checkbox', { name: 'Fades' })).toBeChecked()
  await dialog.getByRole('checkbox', { name: 'Volume and mute' }).uncheck()
  await dialog.getByRole('button', { name: 'Apply' }).click()
  await expect(dialog).toHaveCount(0)

  // The fades arrived; the target's own volume stayed.
  await expect(field(`Audio fade-in of ${second} in seconds`)).toHaveValue('0.3')
  await expect(field(`Audio fade-out of ${second} in seconds`)).toHaveValue('0.4')
  await expect(field(`Volume of ${second} (0 to 4)`)).toHaveValue('0.5')
})
