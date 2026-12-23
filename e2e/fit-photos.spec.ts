import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'
import { chooseRowAction, openRowMenu, rowMenu, rowMenuTrigger } from './timelineRowMenu'
import { expectNoHorizontalScroll, expectNoWrap, expectWithin } from './layout'
import { expectMenuUsable, scrollBox } from './menuGeometry'
import { sineWav } from './sineWav'

/**
 * An audio track's ⋯ › **Fit photos to this track** (#1055, from the
 * approved #1043), in a real browser: every photo gets the same Shows for,
 * the slate keeps its own, and the timeline's Total reads the track's end;
 * and the new item's label sits on one line inside its menu, on a populated
 * project, at 1280×720 and 360×800.
 */

const TRACK = 'audio track song.wav at position 1'
const FIT = 'Fit photos to this track'

/** A 64×64 PNG, drawn in the page so no binary fixture is committed. */
async function makePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    canvas.getContext('2d')!.fillRect(0, 0, 64, 64)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'))
    let binary = ''
    for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte)
    return btoa(binary)
  })
  return Buffer.from(base64, 'base64')
}

/**
 * A 5 s slate (`DEFAULT_STILL_DURATION`), then three photos at 5 s each, so
 * the sequence is 20 s, under a 26 s song from 0 s.
 */
async function slidesAndSong(page: Page) {
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  const png = await makePng(page)
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'p1.png', mimeType: 'image/png', buffer: png },
    { name: 'p2.png', mimeType: 'image/png', buffer: png },
    { name: 'p3.png', mimeType: 'image/png', buffer: png },
    { name: 'song.wav', mimeType: 'audio/wav', buffer: sineWav(26) },
  ])
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(4)
  for (const name of ['p1.png', 'p2.png', 'p3.png', 'song.wav']) {
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  }
  await expect(page.getByTestId('preview-audio-0')).toBeAttached()
}

test('Fit photos to this track gives every photo the same length, so the Total reads the song’s end (#1055)', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await slidesAndSong(page)
  const total = page.getByTestId('timeline-total')
  const showsFor = (position: string) =>
    page.getByRole('spinbutton', { name: `Duration of ${position} in seconds`, exact: true })
  await expect(total).toHaveText('0:20')

  await chooseRowAction(page, TRACK, FIT)
  // 26 s of song, less the 5 s slate, shared by three photos: 7 s each.
  await expect(total).toHaveText('0:26')
  for (const position of ['p1.png at position 2', 'p2.png at position 3', 'p3.png at position 4']) {
    await expect(showsFor(position)).toHaveValue('7')
  }
  await expect(showsFor('Color slate at position 1')).toHaveValue('5')

  // The photos already fit: the item is greyed.
  const menu = await openRowMenu(page, TRACK)
  await expect(menu.getByRole('menuitem', { name: FIT, exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')

  // One undo step restores every photo.
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.keyboard.press('Control+z')
  await expect(total).toHaveText('0:20')
  await expect(showsFor('p3.png at position 4')).toHaveValue('5')
})

for (const [width, height] of [
  [1280, 720],
  [360, 800],
] as const) {
  test(`Fit photos to this track's label sits on one line inside the track's ⋯ at ${width}×${height} (#1055)`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height })
    // Populated (development.md): a slate, three photos, the song and a text
    // overlay, with rows below the track for its menu to be drawn over.
    await slidesAndSong(page)
    await chooseFromAddMenu(page, ADD_TEXT)

    const list = page.getByRole('list', { name: 'Audio tracks' })
    await rowMenuTrigger(page, TRACK).scrollIntoViewIfNeeded()
    const before = await scrollBox(list)
    const menu = await openRowMenu(page, TRACK)
    const item = menu.getByRole('menuitem', { name: FIT, exact: true })
    // The photos take 15 s of the song's 26: there is something to fit.
    await expect(item).toBeEnabled()
    await expect(menu.getByRole('menuitem')).toHaveText([
      'End with video',
      FIT,
      // Repeat to end of video (#1079), greyed: the 26 s song runs past
      // the 20 s video.
      'Repeat to end of video',
      'Duplicate',
      'Copy settings',
      'Save style…',
      'Rename…',
      'Properties',
      'Remove',
    ])
    await expectNoWrap(item, `${FIT} at ${width}px`)
    await expectWithin(item, menu, { what: `${FIT} at ${width}px` })
    await expectMenuUsable(page, list, rowMenuTrigger(page, TRACK), menu, before, `${TRACK} ⋯ at ${width}px`)
    await expectNoHorizontalScroll(page, `${TRACK} ⋯ at ${width}px`)
    await page.screenshot({ path: testInfo.outputPath(`fit-photos-menu-${width}.png`) })
    await page.keyboard.press('Escape')
    await expect(rowMenu(page, TRACK)).toHaveCount(0)
  })
}
