import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { chooseEffect, openRowMenu } from './timelineRowMenu'

const POSITION = 'trim-colours.webm at position 1'

/**
 * A clip trimmed to end where its picture changes (#1457). The fixture is
 * red up to 2 s and green from the frame at 2.000 s (`trim-frames.spec.ts`
 * says how it was made), so with its Out point at 2 s, any green in the file
 * is picture that was trimmed away. Two things let it in: the picture an
 * element shows runs ahead of its `currentTime`, so the export's last tick
 * could draw it at a cut, and a Pause at the clip's end stood on it for the
 * whole pause. A busy page makes the first likely: before the fix, 3 of 3
 * such exports in Chromium had it with the page blocked for 40 ms at a time.
 */
test('no frame shows a clip from after its Out point, at cuts and in a Pause at its end, on a busy page (#1457)', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    {
      name: 'trim-colours.webm',
      mimeType: 'video/webm',
      buffer: await readFile(join('e2e', 'fixtures', 'trim-colours.webm')),
    },
  ])
  await page.getByRole('button', { name: 'Add trim-colours.webm to timeline' }).click()
  const fill = async (name: string, value: string) => {
    const field = page.getByRole('spinbutton', { name })
    await field.fill(value)
    await field.blur()
  }
  await fill(`Trim out point of ${POSITION} in seconds`, '2')
  await fill(`Trim in point of ${POSITION} in seconds`, '1.4')
  for (let copy = 0; copy < 4; copy++) {
    const menu = await openRowMenu(page, POSITION)
    await menu.getByRole('menuitem', { name: 'Duplicate', exact: true }).click()
  }
  await chooseEffect(page, POSITION, 'Pause')
  await fill(`Pause 1 position of ${POSITION} in seconds`, '0.6')
  await fill(`Pause 1 hold of ${POSITION} in seconds`, '1')
  await expect(page.getByTestId('timeline-total')).toHaveText('0:04')

  await page.evaluate(() => {
    setInterval(() => {
      const from = performance.now()
      while (performance.now() - from < 40);
    }, 80)
  })
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile(await (await downloadPromise).path())

  // Read on a page of its own: the first one is still busy.
  const reader = await context.newPage()
  const scan = await scanExportedFrames(reader, exported, { whole: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 60)
  expect(scan.duration).toBeGreaterThan(3.5)
  const trimmedAway = scan.frames.filter(({ bands }) => bands.whole.g > 60)
  expect(trimmedAway, 'frames that show what was trimmed away').toEqual([])
  // And the clip itself is there throughout.
  expect(scan.frames.filter(({ bands }) => bands.whole.r > 150).length).toBeGreaterThan(scan.frames.length * 0.95)
})
