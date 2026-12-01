import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseRowAction } from './timelineRowMenu'
import { openPicture } from './pictureDisclosure'
import { expectBottomWithinViewport, expectNoHorizontalScroll, expectWithin } from './layout'

/**
 * Paste settings to all… (#1058, from the approved #1057), in a real
 * browser: Background fill › Blur set on one photo, copied, and pasted onto
 * the rest in one go; and the dialog's geometry on a long timeline, where its
 * row list must scroll inside it with Paste still on screen.
 */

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

/** `count` photos, p01.png onwards, each added to the sequence. */
async function photos(page: Page, count: number): Promise<string[]> {
  await page.goto('./')
  const png = await makePng(page)
  const names = Array.from({ length: count }, (_, index) => `p${String(index + 1).padStart(2, '0')}.png`)
  await page
    .getByTestId('clip-file-input')
    .setInputFiles(names.map((name) => ({ name, mimeType: 'image/png', buffer: png })))
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(count)
  for (const name of names) await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  return names.map((name, index) => `${name} at position ${index + 1}`)
}

test('Paste settings to all… blurs every photo’s background at once, and one undo takes it back (#1058)', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const positions = await photos(page, 3)
  for (const position of positions) await openPicture(page, position)
  const fill = (position: string) => page.getByRole('combobox', { name: `Background fill of ${position}` })
  await fill(positions[0]).selectOption('blur')
  await expect(fill(positions[0])).toHaveValue('blur')

  await chooseRowAction(page, positions[0], 'Copy settings')
  await chooseRowAction(page, positions[0], 'Paste settings to all…')
  const dialog = page.getByRole('dialog', { name: 'Paste settings to all?' })
  await expect(dialog.getByRole('group', { name: 'Sequence' }).getByRole('checkbox')).toHaveCount(3)
  await dialog.getByRole('button', { name: 'Paste', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  for (const position of positions) await expect(fill(position)).toHaveValue('blur')

  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.keyboard.press('Control+z')
  await expect(fill(positions[1])).toHaveValue('none')
  await expect(fill(positions[2])).toHaveValue('none')
  await expect(fill(positions[0])).toHaveValue('blur')
})

test('a row that can take none of the checked groups dims, label and all, and comes back when one is re-checked (#1064)', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000)
  await page.goto('./')
  // A video entry and a photo. Copied from the video, the photo can take
  // only the visual groups, and the video can also take its sound.
  const video = await readFile(join('e2e', 'fixtures', 'trim-clip.webm'))
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([
      { name: 'trim-clip.webm', mimeType: 'video/webm', buffer: video },
      { name: 'p.png', mimeType: 'image/png', buffer: await makePng(page) },
    ])
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: 'Add trim-clip.webm to timeline' }).click()
  await page.getByRole('button', { name: 'Add p.png to timeline' }).click()
  await chooseRowAction(page, 'trim-clip.webm at position 1', 'Copy settings')
  await chooseRowAction(page, 'trim-clip.webm at position 1', 'Paste settings to all…')
  const dialog = page.getByRole('dialog', { name: 'Paste settings to all?' })
  const rows = dialog.getByRole('group', { name: 'Sequence' })
  const opacities = () =>
    rows.locator('label').evaluateAll((labels) =>
      labels.map((label) => Number(getComputedStyle(label).opacity)),
    )
  await expect.poll(opacities).toEqual([1, 1])

  // Every visual group unchecked: the photo can take nothing that is left.
  for (const name of ['Color', 'Orientation', 'Crop', 'Background fill', 'Spotlight', 'Redact']) {
    await dialog.getByRole('checkbox', { name, exact: true }).uncheck()
  }
  await expect(rows.getByRole('checkbox', { name: '2. p.png' })).toBeDisabled()
  // Both labels in one read, from the same render: the video's stays at
  // full opacity, the photo's dims well below it.
  await expect
    .poll(async () => {
      const [videoRow, photoRow] = await opacities()
      return videoRow === 1 && photoRow < 0.6
    })
    .toBe(true)
  await dialog.screenshot({ path: testInfo.outputPath('greyed-row.png') })

  // One visual group back: the photo can take it, and its label is whole again.
  await dialog.getByRole('checkbox', { name: 'Color', exact: true }).check()
  await expect(rows.getByRole('checkbox', { name: '2. p.png' })).toBeEnabled()
  await expect.poll(opacities).toEqual([1, 1])
})

for (const [width, height] of [
  [1280, 720],
  [360, 800],
] as const) {
  test(`Paste settings to all…'s rows scroll inside the dialog, with Paste on screen, at ${width}×${height} (#1058)`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height })
    // Populated (development.md): 24 rows, more than the dialog can show.
    const positions = await photos(page, 24)
    await chooseRowAction(page, positions[0], 'Copy settings')
    await chooseRowAction(page, positions[0], 'Paste settings to all…')
    const dialog = page.getByRole('dialog', { name: 'Paste settings to all?' })
    const rows = dialog.getByRole('group', { name: 'Sequence' }).getByRole('checkbox')
    await expect(rows).toHaveCount(24)

    const what = `Paste settings to all… at ${width}×${height}`
    const viewport = { x: 0, y: 0, width, height }
    const box = await dialog.boundingBox()
    expect(box, `${what}: the dialog is laid out`).not.toBeNull()
    // The dialog lies inside the window, 1px for sub-pixel edges.
    expect(box!.y, `${what}: top ${JSON.stringify(box)}`).toBeGreaterThanOrEqual(viewport.y - 1)
    expect(box!.y + box!.height, `${what}: bottom ${JSON.stringify(box)}`).toBeLessThanOrEqual(height + 1)
    expect(box!.x, `${what}: left ${JSON.stringify(box)}`).toBeGreaterThanOrEqual(-1)
    expect(box!.x + box!.width, `${what}: right ${JSON.stringify(box)}`).toBeLessThanOrEqual(width + 1)
    // Paste is on screen without scrolling anything.
    const paste = dialog.getByRole('button', { name: 'Paste', exact: true })
    await expectBottomWithinViewport(paste, page, `${what}: Paste`)
    await expectWithin(paste, dialog, { what: `${what}: Paste` })
    // The rows overflow the body, which scrolls them; the page does not.
    const body = dialog.locator(':scope > .dialog-body')
    const scroll = await body.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }))
    expect(scroll.scrollHeight, `${what}: the rows scroll inside the body ${JSON.stringify(scroll)}`).toBeGreaterThan(
      scroll.clientHeight,
    )
    // Every row's label stays inside the dialog sideways.
    await expectWithin(dialog.locator('.paste-settings-rows label').last(), dialog, { axis: 'x', what: `${what}: a row` })
    await expectNoHorizontalScroll(page, what)
    await page.screenshot({ path: testInfo.outputPath(`paste-to-all-${width}.png`) })

    // Scrolled to its end, the body shows the last row; Paste has not moved.
    const before = await paste.boundingBox()
    await body.evaluate((element) => element.scrollTo({ top: element.scrollHeight }))
    await expect(rows.last()).toBeInViewport()
    expect((await paste.boundingBox())!.y).toBeCloseTo(before!.y, 0)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
}
