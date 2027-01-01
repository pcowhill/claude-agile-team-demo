import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { ADD_TEXT, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect } from './timelineRowMenu'

type Page = import('@playwright/test').Page

/**
 * An edit while the Preview is paused shows at once what belongs at the
 * playhead, as a seek there would (#1640): on an overlay, and of the clip that
 * comes in through a transition. `overlay-colours.webm` is red, green, blue,
 * yellow and magenta for a second each (`overlay-remap.spec.ts`).
 */
const CLIP = 'overlay-colours.webm'
const OVERLAY = `overlay ${CLIP} at position 1`

async function setField(page: Page, name: string, value: string) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
}

const addClip = (page: Page) => page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true }).click()
const seek = (page: Page, to: number) => page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(to))
const undo = (page: Page) => page.getByRole('button', { name: 'Undo last timeline edit' }).click()

async function openWithClip(page: Page) {
  await page.goto('./')
  const buffer = await readFile(join('e2e', 'fixtures', CLIP))
  await page.getByTestId('clip-file-input').setInputFiles([{ name: CLIP, mimeType: 'video/webm', buffer }])
  await addClip(page)
}

/** The picture that a video of the Preview has on, and the time that it says: both, since each can be right alone. */
const expectPicture = (page: Page, testId: string, picture: string, what: string) =>
  expect
    .poll(
      () =>
        page.evaluate((testId) => {
          const video = document.querySelector<HTMLVideoElement>(`video[data-testid="${testId}"]`)
          if (video === null || video.videoWidth === 0) return 'none'
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 1
          const context = canvas.getContext('2d')!
          context.drawImage(video, 0, 0, 1, 1)
          const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => value > 120)
          const colour = r ? (g ? 'yellow' : b ? 'magenta' : 'red') : g ? 'green' : b ? 'blue' : 'black'
          return `${colour} at ${video.currentTime.toFixed(1)}`
        }, testId),
      { message: what },
    )
    .toBe(picture)

test('an overlay shows its picture at the playhead after each edit while paused, and after an undo (#1640)', async ({
  page,
}) => {
  await openWithClip(page)
  await chooseClipAction(page, CLIP, 'Add as overlay')
  await seek(page, 2.6)
  const shows = (picture: string, what: string) => expectPicture(page, 'preview-overlay-0', picture, what)
  await shows('blue at 2.6', 'before any edit')

  for (const [what, edit, picture] of [
    // 0.5× from its start on.
    ['a speed segment', () => chooseEffect(page, OVERLAY, 'Speed segment'), 'green at 1.3'],
    ['another start', () => setField(page, `Start time of ${OVERLAY} in seconds`, '1'), 'green at 1.6'],
    ['another In point', () => setField(page, `Trim in point of ${OVERLAY} in seconds`, '1'), 'yellow at 3.6'],
  ] as const) {
    await edit()
    await shows(picture, what)
    await undo(page)
    await shows('blue at 2.6', `${what}, undone`)
  }

  // Gone and back, its element is a new one, which starts at the file's first picture.
  await undo(page)
  await expect(page.getByTestId('preview-overlay-0')).toHaveCount(0)
  await page.getByRole('button', { name: 'Redo timeline edit' }).click()
  await shows('blue at 2.6', 'redone')
})

test('the clip coming in through a transition stays on through an edit while paused (#1640)', async ({ page }) => {
  await openWithClip(page)
  await addClip(page)
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  // The clips are 5.008 s long, and the crossfade 1 s.
  await seek(page, 4.6)
  const shows = (picture: string, what: string) => expectPicture(page, 'preview-video-incoming', picture, what)
  await shows('red at 0.6', 'before any edit')
  await page.evaluate(() => {
    const seen = { frames: 0, without: 0 }
    Object.assign(window, { seen })
    const look = () => {
      seen.frames++
      if (document.querySelector('[data-testid="preview-video-incoming"]') === null) seen.without++
      requestAnimationFrame(look)
    }
    look()
  })

  await chooseFromAddMenu(page, ADD_TEXT)
  await shows('red at 0.6', 'a text added')
  await setField(page, 'Transition duration between position 1 and 2 in seconds', '2')
  await shows('green at 1.6', 'a longer transition')
  const { frames, without } = await page.evaluate(() => (window as unknown as { seen: { frames: number; without: number } }).seen)
  expect(frames).toBeGreaterThan(0)
  expect(without, 'frames without it').toBe(0)
})
