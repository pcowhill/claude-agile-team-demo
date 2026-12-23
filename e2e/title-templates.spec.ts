import { readFile, writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { presentedExportedFrame } from './decodedFrame'
import { chooseFromFileMenu } from './fileMenu'
import { expectNoHorizontalScroll, expectNoWrap, expectWithin } from './layout'
import { enlargePreview } from './previewView'
import { ADD_SLATE, addMenu, addMenuTrigger, chooseFromAddMenu, openAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

/**
 * The Title templates plugin (#860): Add ▾ › Title template… opens a
 * gallery, and the chosen template is placed as ordinary text overlays and
 * a shape group. Exercised through the real chain: the manager loads the
 * lazy chunk, the item joins Add ▾, the dialog places elements the timeline
 * shows as rows, one undo removes them, the preview draws them inside the
 * frame at both aspects, and an exported frame carries the bar and its text.
 */

// Progress bar (#1293) sits after Shape group.
const CORE_ITEMS = ['Color slate', 'Gap', 'Text overlay', 'Shape group', 'Progress bar', 'Subtitles from .srt file…']
const ITEM = 'Title template…'
const LONG_NAME = 'Maximiliana Montgomery-Ashford' // 30 characters

/**
 * Every template in gallery order (#868, #965), with the field its first line is
 * typed into and how many text overlays it places with its other fields
 * left at their examples.
 */
const TEMPLATES = [
  { name: 'Lower third', field: 'Name', texts: 2 },
  { name: 'Minimal lower third', field: 'Name', texts: 2 },
  { name: 'Bold lower third', field: 'Name', texts: 2 },
  { name: 'Outlined lower third', field: 'Name', texts: 2 },
  { name: 'Chapter card', field: 'Title', texts: 2 },
  { name: 'Minimal chapter card', field: 'Title', texts: 2 },
  { name: 'Bold chapter card', field: 'Title', texts: 2 },
  { name: 'Outlined chapter card', field: 'Title', texts: 2 },
  { name: 'End card', field: 'Closing line', texts: 2 },
  { name: 'Bold end card', field: 'Closing line', texts: 2 },
  { name: 'Outlined end card', field: 'Closing line', texts: 2 },
  { name: 'Before / after', field: 'Left label', texts: 2 },
  { name: 'Before / after split', field: 'Left label', texts: 2 },
  { name: 'Bold before / after', field: 'Left label', texts: 2 },
  { name: 'Call-out', field: 'Label', texts: 1 },
  { name: 'Step badge', field: 'Caption (optional)', texts: 1 },
] as const

async function setTitleTemplates(page: Page, enabled: boolean) {
  await chooseFromFileMenu(page, 'Plugins…')
  const dialog = page.getByRole('dialog', { name: 'Plugins' })
  await expect(dialog).toBeVisible()
  await page.getByRole('button', { name: `${enabled ? 'Enable' : 'Disable'} Title templates` }).click()
  // The toggle flips only once the chunk has loaded and activate ran.
  await expect(
    page.getByRole('button', { name: `${enabled ? 'Disable' : 'Enable'} Title templates` }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
}

const textRows = (page: Page): Locator =>
  page.getByRole('textbox', { name: /^Content of text overlay at position \d+$/ })

async function addMenuLabels(page: Page): Promise<string[]> {
  const menu = await openAddMenu(page)
  const labels = await menu.getByRole('menuitem').allTextContents()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  return labels
}

/** A slate long enough for every template, so the preview has a frame to draw. */
async function addSlate(page: Page, seconds: number) {
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', { name: 'Duration of Color slate at position 1 in seconds' })
  await duration.fill(String(seconds))
  await duration.blur()
}

/** Chooses a template by its radio, which covers its card in the scrolling list (#868). */
async function chooseTemplate(dialog: Locator, name: string) {
  const radio = dialog.getByRole('radio', { name, exact: true })
  await radio.check()
  await expect(radio).toBeChecked()
}

async function openGallery(page: Page): Promise<Locator> {
  await chooseFromAddMenu(page, ITEM)
  const dialog = page.getByRole('dialog', { name: 'Title template' })
  await expect(dialog).toBeVisible()
  return dialog
}

test('Add ▾ offers Title template… only while the plugin is enabled, and disabling keeps what it placed', async ({
  page,
}) => {
  await page.goto('./')
  expect(await addMenuLabels(page)).toEqual(CORE_ITEMS)
  await setTitleTemplates(page, true)
  expect(await addMenuLabels(page)).toEqual([...CORE_ITEMS, ITEM])

  await addSlate(page, 6)
  const dialog = await openGallery(page)
  await dialog.getByRole('button', { name: 'Place' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(textRows(page)).toHaveCount(2)

  await setTitleTemplates(page, false)
  expect(await addMenuLabels(page)).toEqual(CORE_ITEMS)
  await expect(textRows(page)).toHaveCount(2)
  await expect(textRows(page).first()).toHaveValue('Alex Morgan')
})

test('the gallery works from the keyboard alone, one undo removes a placed template, and Escape cancels', async ({
  page,
}) => {
  await page.goto('./')
  await setTitleTemplates(page, true)
  await addSlate(page, 6)

  // Add ▾ from its trigger: ArrowDown opens on the first item, ArrowUp
  // wraps to the last, which is the plugin's.
  await addMenuTrigger(page).focus()
  await page.keyboard.press('ArrowDown')
  await expect(addMenu(page)).toBeVisible()
  await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('menuitem', { name: ITEM })).toBeFocused()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Title template' })
  await expect(dialog).toBeVisible()

  // The first template's radio has focus; the arrows move between them.
  const radios = dialog.getByRole('radio')
  await expect(radios.nth(0)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(radios.nth(1)).toBeChecked()
  await expect(radios.nth(1)).toBeFocused()
  // On past the lower thirds to the chapter card, the fifth (#868).
  for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowRight')
  const chapterCard = dialog.getByRole('radio', { name: 'Chapter card', exact: true })
  await expect(chapterCard).toBeChecked()
  await expect(chapterCard).toBeFocused()
  // Tab moves on to the chapter card's fields; Enter in a field places.
  await page.keyboard.press('Tab')
  const title = dialog.getByRole('textbox', { name: 'Title', exact: true })
  await expect(title).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Part two')
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(textRows(page)).toHaveCount(2)
  await expect(textRows(page).nth(0)).toHaveValue('Part two')
  await expect(textRows(page).nth(1)).toHaveValue('Getting started')

  // One undo takes the whole template away: both texts and its group.
  await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
  await expect(textRows(page)).toHaveCount(0)
  await expect(page.getByText('Chapter card', { exact: true })).toHaveCount(0)

  // Escape cancels and places nothing.
  await openGallery(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Title template' })).toHaveCount(0)
  await expect(textRows(page)).toHaveCount(0)
})

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 360, height: 740 },
]) {
  test(`the gallery fits the viewport at ${viewport.width}px: cards apart, previews inside them, labels on one line`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await setTitleTemplates(page, true)
    await addSlate(page, 6)
    const dialog = await openGallery(page)
    const where = `at ${viewport.width}px`

    // Sideways the dialog must fit.
    await expectWithin(dialog, page.locator('body'), { axis: 'x', what: `the dialog ${where}` })
    await expectNoHorizontalScroll(page, `with the gallery open ${where}`)
    // Down too, with all sixteen cards (#868, #965): the list scrolls inside the
    // dialog, so the fields and Place stay on screen.
    const dialogBox = await dialog.boundingBox()
    if (dialogBox === null) throw new Error('no dialog box')
    expect(
      dialogBox.y + dialogBox.height,
      `the dialog's bottom ${where}: ${JSON.stringify(dialogBox)} in a ${viewport.height}px viewport`,
    ).toBeLessThanOrEqual(viewport.height)
    expect(dialogBox.y, `the dialog's top ${where}`).toBeGreaterThanOrEqual(0)
    const list = dialog.getByTestId('title-templates-list')
    const scroll = await list.evaluate((node) => ({ scrollHeight: node.scrollHeight, clientHeight: node.clientHeight }))
    expect(scroll.scrollHeight, `the list scrolls ${where}: ${JSON.stringify(scroll)}`).toBeGreaterThan(scroll.clientHeight)
    await expect(dialog.getByRole('button', { name: 'Place' })).toBeInViewport()
    // Nothing from the list shows over the fields below it: what is at the
    // first field's centre is that field, not a card spilling out.
    const field = dialog.locator('.title-templates-field input').first()
    const onTop = await field.evaluate((input) => {
      const box = input.getBoundingClientRect()
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return hit === input ? 'the field' : (hit?.outerHTML.slice(0, 80) ?? 'nothing')
    })
    expect(onTop, `what covers the first field ${where}`).toBe('the field')

    const cards = dialog.locator('.title-template-option')
    await expect(cards).toHaveCount(TEMPLATES.length)
    const boxes = await cards.evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect()
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
      }),
    )
    for (let a = 0; a < boxes.length; a++) {
      for (let b = a + 1; b < boxes.length; b++) {
        const overlap =
          Math.min(boxes[a].right, boxes[b].right) - Math.max(boxes[a].left, boxes[b].left) > 0.5 &&
          Math.min(boxes[a].bottom, boxes[b].bottom) - Math.max(boxes[a].top, boxes[b].top) > 0.5
        expect(overlap, `template cards ${a + 1} and ${b + 1} overlap ${where}: ${JSON.stringify([boxes[a], boxes[b]])}`).toBe(false)
      }
    }
    for (let index = 0; index < TEMPLATES.length; index++) {
      await expectWithin(cards.nth(index).locator('canvas'), cards.nth(index), {
        what: `preview ${index + 1} ${where}`,
      })
      await expectWithin(cards.nth(index), dialog, { axis: 'x', what: `template card ${index + 1} ${where}` })
    }
    for (const template of TEMPLATES) {
      await chooseTemplate(dialog, template.name)
      await expectNoWrap(dialog.locator('.title-templates-field label'), `a field label ${where}`)
      await expectWithin(dialog.locator('.title-templates-fields'), dialog, { axis: 'x', what: `the fields ${where}` })
    }
    await chooseTemplate(dialog, TEMPLATES[0].name)
    await list.evaluate((node) => node.scrollTo(0, 0))
    await dialog.screenshot({ path: testInfo.outputPath(`title-templates-${viewport.width}.png`) })
    // The whole gallery, unscrolled, for inspection (#868): a viewport tall
    // enough to hold it, since the overlay clips a dialog taller than one.
    await list.evaluate((node) => {
      node.style.maxHeight = 'none'
    })
    await page.setViewportSize({ width: viewport.width, height: 3200 })
    await dialog.screenshot({ path: testInfo.outputPath(`title-templates-${viewport.width}-all.png`) })
  })
}

for (const preset of ['16:9', '9:16'] as const) {
  test(`at ${preset}, every template's lines stay inside the preview frame, with a 30-character and a 3-character first line`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    await setTitleTemplates(page, true)
    await page.getByRole('combobox', { name: 'Canvas aspect' }).selectOption(preset)
    await addSlate(page, 6)
    const frame = page.getByTestId('preview-frame')

    for (const words of [LONG_NAME, 'Ana']) {
      for (const template of TEMPLATES) {
        const dialog = await openGallery(page)
        await chooseTemplate(dialog, template.name)
        await dialog.getByRole('textbox', { name: template.field, exact: true }).fill(words)
        await dialog.getByRole('button', { name: 'Place' }).click()
        await expect(dialog).toHaveCount(0)
      }
    }
    const texts = page.locator('.preview-text')
    // Every template at the playhead, twice: all active at 0 s.
    const expected = 2 * TEMPLATES.reduce((sum, template) => sum + template.texts, 0)
    await expect(texts).toHaveCount(expected)
    const outer = await frame.boundingBox()
    if (outer === null) throw new Error('no preview frame')
    for (let index = 0; index < expected; index++) {
      const text = texts.nth(index)
      const content = await text.textContent()
      // The text's own extent, not its block: a centred <p> may be wider.
      const range = await text.evaluate((node) => {
        const r = document.createRange()
        r.selectNodeContents(node)
        const box = r.getBoundingClientRect()
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
      })
      const what = `"${content}" at ${preset}: ${JSON.stringify(range)} in ${JSON.stringify(outer)}`
      // 1px for sub-pixel rounding between the canvas measure and the DOM's.
      expect(range.left, what).toBeGreaterThanOrEqual(outer.x - 1)
      expect(range.right, what).toBeLessThanOrEqual(outer.x + outer.width + 1)
      expect(range.top, what).toBeGreaterThanOrEqual(outer.y - 1)
      expect(range.bottom, what).toBeLessThanOrEqual(outer.y + outer.height + 1)
    }
  })
}

test.describe('Before / after in the preview (#965)', () => {
  // A large preview, so the screenshots show the labels legibly.
  test.use({ viewport: { width: 1920, height: 1080 } })

  for (const preset of ['16:9', '9:16'] as const) {
    test(`at ${preset}, each Before / after keeps its two labels apart, one in each half of the preview frame, with 30-character labels (#965)`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(120_000)
      await page.goto('./')
      await setTitleTemplates(page, true)
      await page.getByRole('combobox', { name: 'Canvas aspect' }).selectOption(preset)
      await addSlate(page, 6)
      const frame = page.getByTestId('preview-frame')
      for (const name of ['Before / after', 'Before / after split', 'Bold before / after']) {
        for (const words of [
          ['Before', 'After'],
          [LONG_NAME, LONG_NAME],
        ]) {
          const dialog = await openGallery(page)
          await chooseTemplate(dialog, name)
          await dialog.getByRole('textbox', { name: 'Left label', exact: true }).fill(words[0])
          await dialog.getByRole('textbox', { name: 'Right label', exact: true }).fill(words[1])
          await dialog.getByRole('button', { name: 'Place' }).click()
          await expect(dialog).toHaveCount(0)
          const texts = page.locator('.preview-text')
          await expect(texts).toHaveText(words)
          const outer = await frame.boundingBox()
          if (outer === null) throw new Error('no preview frame')
          // Each label's own glyph extent, not its block.
          const ranges = await texts.evaluateAll((nodes) =>
            nodes.map((node) => {
              const r = document.createRange()
              r.selectNodeContents(node)
              const box = r.getBoundingClientRect()
              return { left: box.left, right: box.right }
            }),
          )
          const middle = outer.x + outer.width / 2
          // The template keeps 2 % of the shorter side from the midline; 1 px
          // of that is left for rounding between the canvas measure and the
          // DOM's, so the labels must still stand clear of it.
          const clear = 0.02 * Math.min(outer.width, outer.height) - 1
          const what = `${name} at ${preset} with "${words[0]}": ${JSON.stringify(ranges)}, midline ${middle}`
          expect(ranges[0].right, what).toBeLessThanOrEqual(middle - clear)
          expect(ranges[1].left, what).toBeGreaterThanOrEqual(middle + clear)
          expect(ranges[0].left, what).toBeGreaterThanOrEqual(outer.x - 1)
          expect(ranges[1].right, what).toBeLessThanOrEqual(outer.x + outer.width + 1)
          // Mid-way through its 5 s, past the fade in, for the screenshot.
          await page.getByRole('slider', { name: 'Seek within sequence' }).fill('2.5')
          const slug = `${name.replaceAll(/[^a-z]+/gi, '-').toLowerCase()}-${preset.replace(':', 'x')}-${words[0].length}`
          const shot = await frame.screenshot({ path: testInfo.outputPath(`${slug}.png`) })
          await testInfo.attach(`${name} at ${preset}, ${words[0].length}-character labels`, {
            body: shot,
            contentType: 'image/png',
          })
          await page.getByRole('button', { name: 'Undo last timeline edit' }).click()
          await expect(texts).toHaveCount(0)
          await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
        }
      }
    })
  }
})

/** Exports the project and returns the file. */
async function exportOnce(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadPromise
  return await readFile(await download.path())
}

/**
 * One decoded frame of the exported WebM, `fromEndSeconds` before its end:
 * the colour at a point, and the count of whitish pixels inside a box, both
 * in frame fractions.
 */
async function sampleExport(
  page: Page,
  webm: Buffer,
  fromEndSeconds: number,
  point: { x: number; y: number },
  box: { left: number; top: number; right: number; bottom: number },
): Promise<{ rgb: number[]; whitish: number }> {
  // Read once presented (`presentedExportedFrame`, #276): drawing straight
  // after `seeked` read a pure black bar here under load (#957).
  const frame = await presentedExportedFrame(page, webm, { fromEndSeconds })
  return await page.evaluate(
    async ({ base64, point, box }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const at = context.getImageData(
        Math.round(point.x * canvas.width),
        Math.round(point.y * canvas.height),
        1,
        1,
      ).data
      const x0 = Math.round(box.left * canvas.width)
      const y0 = Math.round(box.top * canvas.height)
      const region = context.getImageData(
        x0,
        y0,
        Math.round(box.right * canvas.width) - x0,
        Math.round(box.bottom * canvas.height) - y0,
      ).data
      let whitish = 0
      for (let index = 0; index < region.length; index += 4) {
        if (region[index] > 180 && region[index + 1] > 180 && region[index + 2] > 180) whitish++
      }
      return { rgb: [at[0], at[1], at[2]], whitish }
    },
    { base64: frame.png.toString('base64'), point, box },
  )
}

/** A region of a frame, in frame fractions, and what to count in it. */
interface Region {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * For each region of one picture (a decoded frame of an exported WebM,
 * `fromEndSeconds` before its end, or a PNG screenshot): its mean colour,
 * and how many of its pixels are the call-out's yellow, how many are
 * near-black and how many are whitish (#965's labels). Counts are
 * fractions of the region's pixels, so a preview screenshot and a
 * full-size export compare.
 */
async function regionStats(
  page: Page,
  source: { video: Buffer; fromEndSeconds: number } | { png: Buffer },
  regions: Record<string, Region>,
): Promise<Record<string, { mean: number[]; yellow: number; dark: number; light: number }>> {
  // A video is read once its frame has been presented
  // (`presentedExportedFrame`, #276), not straight after `seeked` (#957).
  const png =
    'png' in source
      ? source.png
      : (await presentedExportedFrame(page, source.video, { fromEndSeconds: source.fromEndSeconds })).png
  return await page.evaluate(
    async ({ base64, regions }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')!
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      context.drawImage(bitmap, 0, 0)
      const result: Record<string, { mean: number[]; yellow: number; dark: number; light: number }> = {}
      for (const [name, region] of Object.entries(regions)) {
        const x0 = Math.round(region.left * canvas.width)
        const y0 = Math.round(region.top * canvas.height)
        const width = Math.max(1, Math.round(region.right * canvas.width) - x0)
        const height = Math.max(1, Math.round(region.bottom * canvas.height) - y0)
        const data = context.getImageData(x0, y0, width, height).data
        const sum = [0, 0, 0]
        let yellow = 0
        let dark = 0
        let light = 0
        for (let index = 0; index < data.length; index += 4) {
          const [r, g, b] = [data[index], data[index + 1], data[index + 2]]
          sum[0] += r
          sum[1] += g
          sum[2] += b
          if (r > 200 && g > 150 && b < 110) yellow++
          if (r < 90 && g < 90 && b < 90) dark++
          if (r > 180 && g > 180 && b > 180) light++
        }
        const count = data.length / 4
        result[name] = { mean: sum.map((total) => total / count), yellow: yellow / count, dark: dark / count, light: light / count }
      }
      return result
    },
    { base64: png.toString('base64'), regions },
  )
}

test('a placed call-out exports as it previews: the yellow box, its dark label and the arrow, over the slate', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await setTitleTemplates(page, true)
  // A 4 s red slate, the call-out's own 4 s: at 2 s every fade is done.
  await addSlate(page, 4)
  const dialog = await openGallery(page)
  await chooseTemplate(dialog, 'Call-out')
  await dialog.getByRole('button', { name: 'Place' }).click()
  await expect(dialog).toHaveCount(0)

  // The template's layout in a 16:9 frame, in fractions (H = the shorter
  // side): the box's top is at 0.25 and it is 0.078 tall (a 0.045 line at
  // 1.2 line height, plus 0.012 above and below), centred across x = 0.5
  // and about 0.16 wide for "Click here". The arrow runs from x 0.5,
  // y 0.316 to 0.12 H right (0.0675 of the width) and 0.16 below the box,
  // so its midpoint is at x 0.534, y 0.402.
  const regions = {
    boxPad: { left: 0.435, top: 0.252, right: 0.445, bottom: 0.258 },
    label: { left: 0.45, top: 0.27, right: 0.55, bottom: 0.315 },
    arrow: { left: 0.52, top: 0.39, right: 0.55, bottom: 0.415 },
    slate: { left: 0.2, top: 0.6, right: 0.3, bottom: 0.7 },
  }
  const exported = await exportOnce(page)
  const exportStats = await regionStats(page, { video: exported, fromEndSeconds: 2 }, regions)

  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('2')
  // The regions are fractions of the frame, and the box's padding band is
  // 0.006 of it tall: read on the default panels' stage (#1103), Firefox's
  // preview sampled it from too few pixel rows, half of them off the box
  // (mean [252, 127.5, 13] where yellow is [250, 204, 21]). The picture is
  // what this test compares, so it is read on a large stage.
  await enlargePreview(page)
  await expect(page.getByTestId('preview-shapes').first()).toBeVisible()
  await expect(page.locator('.preview-text').first()).toHaveText('Click here')
  const png = await page.getByTestId('preview-frame').screenshot({ path: testInfo.outputPath('callout-preview.png') })
  const previewStats = await regionStats(page, { png }, regions)
  const what = `export ${JSON.stringify(exportStats)}, preview ${JSON.stringify(previewStats)}`
  console.log(`[${testInfo.project.name}] call-out: ${what}`)

  for (const [name, stats] of [
    ['export', exportStats],
    ['preview', previewStats],
  ] as const) {
    // #facc15 is (250, 204, 21); encoding and scaling move colours a little.
    const yellow = [250, 204, 21]
    stats.boxPad.mean.forEach((channel, index) => {
      expect(Math.abs(channel - yellow[index]), `${name}: the box's padding is yellow; ${what}`).toBeLessThan(35)
    })
    // The label's dark glyphs on the yellow box.
    expect(stats.label.dark, `${name}: dark label pixels; ${what}`).toBeGreaterThan(0.08)
    expect(stats.label.yellow, `${name}: yellow between the glyphs; ${what}`).toBeGreaterThan(0.3)
    // The arrow's shaft crosses its region; the slate below is untouched red.
    expect(stats.arrow.yellow, `${name}: the arrow's shaft; ${what}`).toBeGreaterThan(0.05)
    expect(stats.slate.yellow, `${name}: no yellow on the slate; ${what}`).toBe(0)
  }
  // And the two agree on how much of each region the call-out covers.
  for (const name of ['label', 'arrow'] as const) {
    expect(
      Math.abs(exportStats[name].yellow - previewStats[name].yellow),
      `${name} yellow coverage, export against preview; ${what}`,
    ).toBeLessThan(0.15)
  }
})

test.describe('Before / after in the export (#965)', () => {
  // A large preview, so its regions hold enough pixels to compare a
  // label's glyph coverage with the export's: at the default viewport the
  // frame is about 315 px wide and a pill's padding under 4 px.
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })

  test('a placed Before / after exports as it previews: a dark pill with its white label in each half, the middle untouched', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000)
    await page.goto('./')
    await setTitleTemplates(page, true)
    // A 5 s red slate, the template's own 5 s: mid-way, every fade is done.
    await addSlate(page, 5)
    const dialog = await openGallery(page)
    await chooseTemplate(dialog, 'Before / after')
    await expect(dialog.getByRole('textbox', { name: 'Left label', exact: true })).toHaveValue('Before')
    await expect(dialog.getByRole('textbox', { name: 'Right label', exact: true })).toHaveValue('After')
    await dialog.getByRole('button', { name: 'Place' }).click()
    await expect(dialog).toHaveCount(0)

    // The template's layout in a 1920 × 1080 frame (S = 1080): each pill's
    // top is at the 54 px margin (y 0.05) and it is 86.4 px tall (a 54 px
    // line at 1.2 line height, plus 10.8 above and below), so it ends at
    // y 0.13. The left pill starts at x 54 px (0.028) and the right one ends
    // at 1866 px (0.972), each with 21.6 px of padding (0.011) beside its
    // label. The pads are read in that padding; the labels in the pills'
    // inner part, short of their ends; the middle between the two pills.
    const regions = {
      leftPad: { left: 0.031, top: 0.065, right: 0.037, bottom: 0.115 },
      rightPad: { left: 0.963, top: 0.065, right: 0.969, bottom: 0.115 },
      leftLabel: { left: 0.04, top: 0.065, right: 0.1, bottom: 0.115 },
      rightLabel: { left: 0.9, top: 0.065, right: 0.96, bottom: 0.115 },
      middle: { left: 0.4, top: 0.06, right: 0.6, bottom: 0.12 },
    }
    const exported = await exportOnce(page)
    const exportStats = await regionStats(page, { video: exported, fromEndSeconds: 2.5 }, regions)

    await page.getByRole('slider', { name: 'Seek within sequence' }).fill('2.5')
    await expect(page.getByTestId('preview-shapes').first()).toBeVisible()
    await expect(page.locator('.preview-text')).toHaveText(['Before', 'After'])
    const png = await page.getByTestId('preview-frame').screenshot({ path: testInfo.outputPath('before-after-preview.png') })
    await testInfo.attach('Before / after on the slate', { body: png, contentType: 'image/png' })
    const previewStats = await regionStats(page, { png }, regions)
    const what = `export ${JSON.stringify(exportStats)}, preview ${JSON.stringify(previewStats)}`
    console.log(`[${testInfo.project.name}] before / after: ${what}`)

    // #111827 at 85 % over the red slate is (53, 20, 33); encoding and
    // scaling move colours a little. The slate's red is (255, 0, 0).
    const pill = [53, 20, 33]
    const red = [255, 0, 0]
    for (const [name, stats] of [
      ['export', exportStats],
      ['preview', previewStats],
    ] as const) {
      for (const pad of ['leftPad', 'rightPad'] as const) {
        stats[pad].mean.forEach((channel, index) => {
          expect(Math.abs(channel - pill[index]), `${name}: ${pad} is the pill's colour; ${what}`).toBeLessThan(35)
        })
      }
      for (const label of ['leftLabel', 'rightLabel'] as const) {
        expect(stats[label].light, `${name}: white glyphs in ${label}; ${what}`).toBeGreaterThan(0.08)
      }
      stats.middle.mean.forEach((channel, index) => {
        expect(Math.abs(channel - red[index]), `${name}: the middle is the slate; ${what}`).toBeLessThan(35)
      })
      expect(stats.middle.light, `${name}: no label in the middle; ${what}`).toBe(0)
    }
    // And the two agree on how much of each label region is glyph.
    for (const label of ['leftLabel', 'rightLabel'] as const) {
      expect(
        Math.abs(exportStats[label].light - previewStats[label].light),
        `${label} white coverage, export against preview; ${what}`,
      ).toBeLessThan(0.1)
    }
  })
})

test('a placed lower third exports as it previews: the dark bar over the slate, with its white name on it, slid up into place (#1425)', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await setTitleTemplates(page, true)
  // A 5 s red slate, the template's own 5 s: mid-way, every fade is done.
  await addSlate(page, 5)
  const dialog = await openGallery(page)
  await dialog.getByRole('button', { name: 'Place' }).click()
  await expect(dialog).toHaveCount(0)

  // The bar spans x 0.028–0.328 and y 0.80–0.95 of a 16:9 frame (the
  // template's own layout: 5% margins, a bar 30% of the frame wide). The
  // name sits in its upper half, starting near its left edge.
  const exported = await exportOnce(page)
  expect(exported.byteLength).toBeGreaterThan(1000)
  const bar = { x: 0.3, y: 0.83 }
  const nameBox = { left: 0.03, top: 0.8, right: 0.27, bottom: 0.88 }
  const mid = await sampleExport(page, exported, 2.5, bar, nameBox)
  // #111827 at 85% over #ff0000: (53, 20, 33). Encoding moves colours a little.
  const expected = [53, 20, 33]
  mid.rgb.forEach((channel, index) => {
    expect(Math.abs(channel - expected[index]), `bar colour ${JSON.stringify(mid.rgb)}`).toBeLessThan(30)
  })
  expect(mid.whitish, 'white name pixels on the bar').toBeGreaterThan(200)

  // Once the entrance is over, no line reaches past the bar (#1425): the
  // frame's lower left, a hundredth clear of the bar on every side, is slate.
  const around = {
    above: { left: 0, top: 0.7, right: 0.4, bottom: 0.79 },
    below: { left: 0, top: 0.96, right: 0.4, bottom: 1 },
    right: { left: 0.34, top: 0.7, right: 0.4, bottom: 1 },
  }
  const outside = await regionStats(page, { video: exported, fromEndSeconds: 2.5 }, around)
  for (const [where, stats] of Object.entries(outside)) {
    const what = `${where} the bar: ${JSON.stringify(stats)}`
    expect(stats.light, `no text ${what}`).toBe(0)
    ;[255, 0, 0].forEach((channel, index) => {
      expect(Math.abs(stats.mean[index] - channel), `the slate ${what}`).toBeLessThan(10)
    })
  }
  // One frame during the entrance and one after it, for inspection.
  for (const [name, fromEndSeconds] of [['during', 4.75], ['after', 2.5]] as const) {
    const { png } = await presentedExportedFrame(page, exported, { fromEndSeconds })
    await testInfo.attach(`the export, ${name} the entrance`, { body: png, contentType: 'image/png' })
    await writeFile(testInfo.outputPath(`lower-third-${name}.png`), png)
  }

  // At its start the name stands lower, by its own type size: 5.5 % of the
  // frame's height. The rest of the test reads it where it settles.
  const nameTop = async () => {
    const frame = (await page.getByTestId('preview-frame').boundingBox())!
    return ((await page.locator('.preview-text').first().boundingBox())!.y - frame.y) / frame.height
  }
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  await seek.fill('0')
  await expect(page.locator('.preview-text').first()).toHaveCSS('opacity', '0')
  const startTop = await nameTop()
  await seek.fill('2.5')
  await expect(page.locator('.preview-text').first()).toHaveCSS('opacity', '1')
  // Measured 0.0550 in Chromium; the bound is a pixel of the 240 the frame is tall.
  expect(Math.abs(startTop - (await nameTop()) - 0.055), 'how far the name slides up').toBeLessThan(0.005)

  // The preview draws the same: the bar, and the name inside it. Its box is
  // the text's line box, half a leading taller than the glyphs the export
  // count found, so it is held to the bar's upper part rather than to
  // `nameBox` exactly.
  const shapes = page.getByTestId('preview-shapes').first()
  await expect(shapes).toBeVisible()
  const name = page.locator('.preview-text').first()
  await expect(name).toHaveText('Alex Morgan')
  const frame = await page.getByTestId('preview-frame').boundingBox()
  const nameBounds = await name.evaluate((node) => {
    const r = document.createRange()
    r.selectNodeContents(node)
    const box = r.getBoundingClientRect()
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
  })
  if (frame === null) throw new Error('no preview frame')
  const fraction = {
    left: (nameBounds.left - frame.x) / frame.width,
    right: (nameBounds.right - frame.x) / frame.width,
    top: (nameBounds.top - frame.y) / frame.height,
    bottom: (nameBounds.bottom - frame.y) / frame.height,
  }
  const upperBar = { left: 0.03, top: 0.8, right: 0.27, bottom: 0.9 }
  const what = `preview name at ${JSON.stringify(fraction)} vs the bar's upper part ${JSON.stringify(upperBar)}`
  expect(fraction.left, what).toBeGreaterThanOrEqual(upperBar.left)
  expect(fraction.right, what).toBeLessThanOrEqual(upperBar.right)
  expect(fraction.top, what).toBeGreaterThanOrEqual(upperBar.top)
  expect(fraction.bottom, what).toBeLessThanOrEqual(upperBar.bottom)
})
