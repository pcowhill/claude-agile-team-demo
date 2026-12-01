import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoWrap, expectWithin } from './layout'

/**
 * Use on every boundary (#1059, from the approved #1057): one transition's
 * type and duration on every boundary of the sequence, in one undo step.
 */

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

/** Three photos on the sequence, each showing for the default 5 s. */
async function threePhotos(page: Page): Promise<void> {
  await page.goto('./')
  const png = await makePng(page)
  const names = ['p1.png', 'p2.png', 'p3.png']
  await page
    .getByTestId('clip-file-input')
    .setInputFiles(names.map((name) => ({ name, mimeType: 'image/png', buffer: png })))
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(3)
  for (const name of names) await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(3)
}

const FIRST = 'between position 1 and 2'
const SECOND = 'between position 2 and 3'

test('Use on every boundary puts the crossfade on the second boundary too, and one undo takes it back (#1059)', async ({
  page,
}) => {
  await threePhotos(page)
  const total = page.getByTestId('timeline-total')
  await expect(total).toHaveText('0:15')

  await page.getByRole('button', { name: `Add transition ${FIRST}` }).click()
  const firstDuration = page.getByRole('spinbutton', { name: `Transition duration ${FIRST} in seconds` })
  await firstDuration.fill('2')
  await firstDuration.blur()
  await expect(firstDuration).toHaveValue('2')
  await expect(page.getByRole('combobox', { name: `Transition type ${FIRST}` })).toHaveValue('crossfade')
  // 15 s less the one 2 s overlap.
  await expect(total).toHaveText('0:13')
  await expect(page.getByRole('button', { name: `Add transition ${SECOND}` })).toBeVisible()

  const everywhere = page.getByRole('button', { name: `Use transition ${FIRST} on every boundary` })
  await expect(everywhere).toBeEnabled()
  await everywhere.click()

  // The second boundary now holds the same transition, and the total has
  // lost both overlaps.
  await expect(page.getByRole('combobox', { name: `Transition type ${SECOND}` })).toHaveValue('crossfade')
  await expect(page.getByRole('spinbutton', { name: `Transition duration ${SECOND} in seconds` })).toHaveValue('2')
  await expect(total).toHaveText('0:11')
  // Every boundary matches now, so the button on either row is greyed.
  await expect(everywhere).toBeDisabled()
  await expect(page.getByRole('button', { name: `Use transition ${SECOND} on every boundary` })).toBeDisabled()

  // One undo restores the single transition.
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('button', { name: `Add transition ${SECOND}` })).toBeVisible()
  await expect(firstDuration).toHaveValue('2')
  await expect(total).toHaveText('0:13')
  await expect(everywhere).toBeEnabled()
})

for (const [width, height] of [
  [360, 800],
  [1280, 720],
] as const) {
  test(`a transition row's controls, Use on every boundary included, stay inside the sequence panel at ${width}×${height} (#1059)`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height })
    await threePhotos(page)
    await page.getByRole('button', { name: `Add transition ${FIRST}` }).click()
    const everywhere = page.getByRole('button', { name: `Use transition ${FIRST} on every boundary` })
    await expect(everywhere).toBeVisible()

    const where = `three photos and a transition at ${width}×${height}`
    await expectNoHorizontalScroll(page, where)
    const timeline = page
      .getByRole('main')
      .locator(':scope > .panel', { has: page.getByRole('list', { name: 'Sequence' }) })
    const row = page.locator('.timeline-transition').filter({ has: everywhere })
    for (const [control, what] of [
      [page.getByRole('combobox', { name: `Transition type ${FIRST}` }), 'the transition type'],
      [page.getByRole('spinbutton', { name: `Transition duration ${FIRST} in seconds` }), 'the transition duration'],
      [everywhere, 'Use on every boundary'],
      [page.getByRole('button', { name: `Remove transition ${FIRST}`, exact: true }), 'the remove-transition button'],
    ] as const) {
      await expectWithin(control, timeline, { axis: 'x', what: `${what}, ${where}` })
    }
    // The button's label is one line: it wraps whole, never mid-label.
    await expectNoWrap(everywhere, `Use on every boundary, ${where}`)
    if (width >= 1280) {
      // With room, the four controls share one line. At 360px the row wraps,
      // as it did before this button (#749): the type select (149px) and the
      // duration field (86px) alone are wider than the row's content box.
      const centres = await row.evaluate((element) =>
        Array.from(element.children, (child) => {
          const box = child.getBoundingClientRect()
          return Math.round(box.top + box.height / 2)
        }),
      )
      expect(centres, 'the transition row is four controls').toHaveLength(4)
      for (const centre of centres) {
        expect(Math.abs(centre - centres[0]), `the row's centres ${centres.join(', ')}, ${where}`).toBeLessThanOrEqual(2)
      }
    }
    await row.screenshot({ path: testInfo.outputPath(`transition-row-${width}.png`) })
  })
}
