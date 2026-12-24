import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoWrap, expectWithin } from './layout'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * The sequence's end fades in the Timeline List (#1233, step 2 of the
 * approved #1081): **+ Fade in from black** above the first entry and
 * **+ Fade out to black** below the last, each becoming a length field and
 * a ✕. #1232 drew the fades; `sequence-fades.spec.ts` checks the export,
 * Save frame and the Preview against each other. This spec checks the
 * controls: that each one sets, changes and removes its fade, one Undo
 * step each, as the Preview shows it, and that both fit their panel.
 *
 * Brightness is the mean of R, G and B over the Preview's frame, 0 to 255,
 * as in `sequence-fades.spec.ts`: on a white slate a fade's level reads as
 * a fraction of 255.
 */

/** Three white slates of 3 s: a populated sequence 9 s long. */
async function threeWhiteSlates(page: Page): Promise<void> {
  await page.goto('./')
  for (const position of [1, 2, 3]) {
    await chooseFromAddMenu(page, ADD_SLATE)
    const duration = page.getByRole('spinbutton', {
      name: `Duration of Color slate at position ${position} in seconds`,
    })
    await duration.fill('3')
    await duration.blur()
    await page.getByLabel(`Color of Color slate at position ${position}`).fill('#ffffff')
  }
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(3)
  await expect(page.getByTestId('timeline-total')).toHaveText('0:09')
}

/**
 * Mean brightness of a PNG's inner 80%, a tenth trimmed from each side:
 * the screenshot's antialiased frame edge is left out, as
 * `sequence-fades.spec.ts` does.
 */
async function brightnessOfPng(page: Page, png: Buffer): Promise<number> {
  return await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const x = Math.round(bitmap.width * 0.1)
    const y = Math.round(bitmap.height * 0.1)
    const data = ctx.getImageData(x, y, bitmap.width - 2 * x, bitmap.height - 2 * y).data
    let sum = 0
    for (let index = 0; index < data.length; index += 4) sum += data[index] + data[index + 1] + data[index + 2]
    return sum / 3 / (data.length / 4)
  }, png.toString('base64'))
}

/**
 * Seeks the Preview, waits until its fade layer shows the opacity the
 * instant calls for (no layer at all for 0), and returns the frame's mean
 * brightness. The wait is a retrying matcher, never a read straight after
 * the seek (`quality-and-ci.md`).
 */
async function previewAt(page: Page, seconds: number, fadeOpacity: number): Promise<number> {
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(seconds))
  const fade = page.getByTestId('preview-sequence-fade')
  if (fadeOpacity === 0) await expect(fade).toHaveCount(0)
  else await expect(fade).toHaveCSS('opacity', String(fadeOpacity))
  const png = await page.getByTestId('preview-frame').screenshot()
  return await brightnessOfPng(page, png)
}

/** One Ctrl+Z, from no focused field: the seek slider keeps focus after `previewAt`. */
async function undo(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+z')
}

/** At most this bright reads as black; a white slate under a full fade reads 0. */
const NEAR_BLACK = 30
/** At least this bright reads as the white slate at full brightness. */
const FULL_WHITE = 225
/** A quarter of the way to black, 255 × 0.75 = 191: the band allows for the screenshot's rendering. */
const QUARTER_DARK = { above: 170, below: 210 }

/**
 * Each end in turn. `inside` is an instant past a 1 s fade but within a
 * 2 s one, and `beyond` past both, measured from the fade's own end of the
 * sequence. The fade-in's black instant is 0 s; the fade-out's is the
 * sequence's end, 9 s, where the Preview draws the last moment before it
 * (#1458): 1 ms short of a 1 s fade.
 */
const ENDS = [
  { name: 'Fade in from black', black: 0, opacity: 1, inside: 1.5, beyond: 2.5 },
  { name: 'Fade out to black', black: 9, opacity: 0.999, inside: 7.5, beyond: 6.5 },
] as const

for (const { name, black, opacity, inside, beyond } of ENDS) {
  test(`+ ${name} sets a 1 s fade the Preview shows, its length moves where the frame is full, ✕ removes it, and each step is one undo (#1233)`, async ({
    page,
  }) => {
    await threeWhiteSlates(page)
    const add = page.getByRole('button', { name: `+ ${name}` })
    const length = page.getByRole('spinbutton', { name: `${name} duration in seconds` })
    const readings: Record<string, number> = {}

    // No fade yet: the frame is full at the black instant.
    readings[`before, at ${black} s`] = await previewAt(page, black, 0)
    expect(readings[`before, at ${black} s`]).toBeGreaterThan(FULL_WHITE)

    // Added: 1 s, black at its end of the sequence and full 1.5 s in.
    await add.click()
    await expect(length).toHaveValue('1')
    await expect(add).toHaveCount(0)
    readings[`1 s, at ${black} s`] = await previewAt(page, black, opacity)
    readings[`1 s, at ${inside} s`] = await previewAt(page, inside, 0)
    expect(readings[`1 s, at ${black} s`]).toBeLessThan(NEAR_BLACK)
    expect(readings[`1 s, at ${inside} s`]).toBeGreaterThan(FULL_WHITE)

    // Lengthened to 2 s: 1.5 s in is now a quarter of the way to black,
    // and the frame is full only from 2 s in.
    await length.fill('2')
    await length.blur()
    await expect(length).toHaveValue('2')
    readings[`2 s, at ${inside} s`] = await previewAt(page, inside, 0.25)
    readings[`2 s, at ${beyond} s`] = await previewAt(page, beyond, 0)
    expect(readings[`2 s, at ${inside} s`]).toBeGreaterThan(QUARTER_DARK.above)
    expect(readings[`2 s, at ${inside} s`]).toBeLessThan(QUARTER_DARK.below)
    expect(readings[`2 s, at ${beyond} s`]).toBeGreaterThan(FULL_WHITE)

    // ✕: no fade, the frame full at the end again, and + back.
    await page.getByRole('button', { name: `Remove ${name.toLowerCase()}` }).click()
    await expect(add).toBeVisible()
    readings[`removed, at ${black} s`] = await previewAt(page, black, 0)
    expect(readings[`removed, at ${black} s`]).toBeGreaterThan(FULL_WHITE)

    // Three undos, one step each: the removal, the 2 s, the add.
    await undo(page)
    await expect(length).toHaveValue('2')
    await previewAt(page, inside, 0.25)
    await undo(page)
    await expect(length).toHaveValue('1')
    await previewAt(page, inside, 0)
    await previewAt(page, black, opacity)
    await undo(page)
    await expect(add).toBeVisible()
    await expect(length).toHaveCount(0)
    await previewAt(page, black, 0)
    // The slates are untouched by any of it.
    await expect(page.getByTestId('timeline-total')).toHaveText('0:09')
    await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(3)

    await test.info().attach('measured brightness', {
      body: JSON.stringify(readings, null, 2),
      contentType: 'application/json',
    })
    console.log(`${name}, measured brightness:`, JSON.stringify(readings))
  })
}

for (const [width, height] of [
  [360, 800],
  [1280, 720],
] as const) {
  test(`both fade controls stay inside the Sequence panel, unset and set, at ${width}×${height} (#1233)`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height })
    await threeWhiteSlates(page)
    const panel = page
      .getByRole('main')
      .locator('section.panel', { has: page.getByRole('list', { name: 'Sequence' }) })
    const where = (state: string) => `three slates, ${state}, at ${width}×${height}`

    // Unset: the two + buttons, each on one line.
    const adds: [Locator, string][] = [
      [page.getByRole('button', { name: '+ Fade in from black' }), '+ Fade in from black'],
      [page.getByRole('button', { name: '+ Fade out to black' }), '+ Fade out to black'],
    ]
    for (const [control, what] of adds) {
      await expect(control).toBeVisible()
      await expectWithin(control, panel, { axis: 'x', what: `${what}, ${where('unset')}` })
      await expectNoWrap(control, `${what}, ${where('unset')}`)
    }
    // The controls' rows too: a row wider than the panel would scroll the
    // panel sideways with every button still inside it.
    for (const end of ['in', 'out']) {
      await expectWithin(page.getByTestId(`timeline-sequence-fade-${end}`), panel, {
        axis: 'x',
        what: `the fade-${end} row, ${where('unset')}`,
      })
    }
    await expectNoHorizontalScroll(page, where('unset'))
    await page.getByTestId('timeline-sequence-fade-in').screenshot({
      path: testInfo.outputPath(`fade-in-unset-${width}.png`),
    })

    // Set: each name, length field, With sound (#1234) and ✕.
    for (const [control] of adds) await control.click()
    for (const name of ['Fade in from black', 'Fade out to black']) {
      const row = page.getByTestId(`timeline-sequence-fade-${name.startsWith('Fade in') ? 'in' : 'out'}`)
      for (const [control, what] of [
        [row.getByText(name, { exact: true }), `the ${name} label`],
        [page.getByRole('spinbutton', { name: `${name} duration in seconds` }), `the ${name} duration`],
        [page.getByRole('checkbox', { name: `${name} with sound` }), `the ${name} With sound checkbox`],
        [row.locator('label', { hasText: 'With sound' }), `the ${name} With sound label`],
        [page.getByRole('button', { name: `Remove ${name.toLowerCase()}` }), `the ${name} ✕`],
      ] as const) {
        await expect(control).toBeVisible()
        await expectWithin(control, panel, { axis: 'x', what: `${what}, ${where('set')}` })
      }
      // With sound (#1234) reads on one line.
      await expectNoWrap(row.locator('label', { hasText: 'With sound' }), `the ${name} With sound label, ${where('set')}`)
    }
    await expectNoHorizontalScroll(page, where('set'))
    // The panel at each end, for the author to look at (`development.md`).
    for (const end of ['in', 'out']) {
      await page.getByTestId(`timeline-sequence-fade-${end}`).scrollIntoViewIfNeeded()
      await panel.screenshot({ path: testInfo.outputPath(`panel-fade-${end}-set-${width}.png`) })
    }
  })
}
