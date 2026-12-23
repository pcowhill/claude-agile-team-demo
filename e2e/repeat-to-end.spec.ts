import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'
import { chooseRowAction, openRowMenu, rowMenu, rowMenuTrigger } from './timelineRowMenu'
import { expectNoHorizontalScroll, expectNoWrap, expectWithin } from './layout'
import { expectMenuUsable, scrollBox } from './menuGeometry'
import { sineWav } from './sineWav'

/**
 * An audio track's ⋯ › **Repeat to end of video** (#1079, from the approved
 * #1062), in a real browser: a 4 s song under a 10 s video plays three
 * times, at 0, 4 and 8 s, the last trimmed to 2 s, and one Undo takes every
 * copy away; and the new item's label sits on one line inside its menu, on
 * a populated project, at 1280×720 and 360×800.
 */

const REPEAT = 'Repeat to end of video'
const track = (position: number) => `audio track song.wav at position ${position}`

/** Two 5 s slates (`DEFAULT_STILL_DURATION`), so the video is 10 s, under a 4 s song from 0 s. */
async function slatesAndSong(page: Page) {
  await page.goto('./')
  await chooseFromAddMenu(page, ADD_SLATE)
  await chooseFromAddMenu(page, ADD_SLATE)
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'song.wav', mimeType: 'audio/wav', buffer: sineWav(4) },
  ])
  await page.getByRole('button', { name: 'Add song.wav to timeline' }).click()
  await expect(page.getByTestId('preview-audio-0')).toBeAttached()
  await expect(page.getByTestId('timeline-total')).toHaveText('0:10')
}

test('Repeat to end of video plays a 4 s song at 0, 4 and 8 s under a 10 s video, and one Undo removes the copies (#1079)', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await slatesAndSong(page)
  const startsAt = (position: number) =>
    page.getByRole('spinbutton', { name: `Start time of ${track(position)} in seconds`, exact: true })
  const outPoint = (position: number) =>
    page.getByRole('spinbutton', { name: `Trim out point of ${track(position)} in seconds`, exact: true })

  await chooseRowAction(page, track(1), REPEAT)
  const rows = page.getByRole('list', { name: 'Audio tracks' }).getByRole('listitem')
  await expect(rows).toHaveCount(3)
  await expect(startsAt(1)).toHaveValue('0')
  await expect(startsAt(2)).toHaveValue('4')
  await expect(startsAt(3)).toHaveValue('8')
  await expect(outPoint(1)).toHaveValue('4')
  await expect(outPoint(2)).toHaveValue('4')
  // The last copy ends with the video: 8 + 2 = 10.
  await expect(outPoint(3)).toHaveValue('2')
  // The video is as long as it was: the copies fill it, they do not extend it.
  await expect(page.getByTestId('timeline-total')).toHaveText('0:10')

  // Nothing left to fill: greyed on the last copy, which reaches the end.
  const menu = await openRowMenu(page, track(3))
  await expect(menu.getByRole('menuitem', { name: REPEAT, exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')

  // One undo step removes every copy.
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(1)
  await expect(outPoint(1)).toHaveValue('4')
})

for (const [width, height] of [
  [1280, 720],
  [360, 800],
] as const) {
  test(`Repeat to end of video's label sits on one line inside the track's ⋯ at ${width}×${height} (#1079)`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height })
    // Populated (development.md): two slates, the song and a text overlay,
    // with rows below the track for its menu to be drawn over.
    await slatesAndSong(page)
    await chooseFromAddMenu(page, ADD_TEXT)

    const list = page.getByRole('list', { name: 'Audio tracks' })
    await rowMenuTrigger(page, track(1)).scrollIntoViewIfNeeded()
    const before = await scrollBox(list)
    const menu = await openRowMenu(page, track(1))
    const item = menu.getByRole('menuitem', { name: REPEAT, exact: true })
    // The 4 s song stops 6 s before the 10 s video ends: there is a gap.
    await expect(item).toBeEnabled()
    await expect(menu.getByRole('menuitem')).toHaveText([
      'End with video',
      'Fit photos to this track',
      REPEAT,
      'Duplicate',
      'Copy settings',
      'Save style…',
      'Rename…',
      'Properties',
      'Remove',
    ])
    await expectNoWrap(item, `${REPEAT} at ${width}px`)
    await expectWithin(item, menu, { what: `${REPEAT} at ${width}px` })
    await expectMenuUsable(page, list, rowMenuTrigger(page, track(1)), menu, before, `${track(1)} ⋯ at ${width}px`)
    await expectNoHorizontalScroll(page, `${track(1)} ⋯ at ${width}px`)
    await page.screenshot({ path: testInfo.outputPath(`repeat-to-end-menu-${width}.png`) })
    await page.keyboard.press('Escape')
    await expect(rowMenu(page, track(1))).toHaveCount(0)
  })
}
