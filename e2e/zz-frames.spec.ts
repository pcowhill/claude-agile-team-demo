import { join } from 'node:path'
import { test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { openPicture } from './pictureDisclosure'

// Not to be merged (#1568): does the page still draw frames after a download?
const ROUNDS = 80

/** How many ms until the page's next two frames, or -1 after 4 s; and what the page says of itself. */
const nextFrames = (page: Page) => page.evaluate(async () => {
  const from = performance.now()
  const two = new Promise<number>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now() - from))))
  const took = await Promise.race([two, new Promise<number>((r) => setTimeout(() => r(-1), 4000))])
  return { took, state: `${document.visibilityState} focus ${document.hasFocus()} videos ${[...document.querySelectorAll('video')].map((v) => `${v.currentTime.toFixed(2)}r${v.readyState}${v.seeking ? 's' : ''}${v.paused ? 'p' : ''}`).join(',')}` }
})

async function rounds(page: Page, what: string, act: () => Promise<void>) {
  const stalls: string[] = []
  let slowest = 0
  for (let k = 0; k < ROUNDS; k++) {
    await act()
    const { took, state } = await nextFrames(page)
    if (took >= 0) { slowest = Math.max(slowest, took); continue }
    // Which of these brings the frames back?
    const tries: string[] = []
    for (const [name, step] of [
      ['4 s more', async () => {}],
      ['a key', async () => page.keyboard.press('Shift')],
      ['the mouse', async () => page.mouse.move(5 + (k % 3), 5)],
      ['a new style', async () => page.evaluate(() => { document.body.style.outline = `${Math.random()}px solid` })],
      ['to the front', async () => page.bringToFront()],
      ['a new size', async () => page.setViewportSize({ width: 1281, height: 721 })],
    ] as const) {
      await step()
      const again = await nextFrames(page)
      tries.push(`${name}: ${again.took.toFixed(0)}`)
      if (again.took >= 0) break
    }
    stalls.push(`round ${k} (${state}) ${tries.join(', ')}`)
  }
  console.log(`@@ ${page.context().browser()!.browserType().name()} ${what}: ${stalls.length} stalls in ${ROUNDS}, slowest ${slowest.toFixed(0)} ms ${stalls.slice(0, 4).join(' | ')}`)
}

for (const saves of [true, false]) test(`redactions, ${saves ? 'saved frames' : 'seeks alone'}`, async ({ page }) => {
  test.setTimeout(900_000)
  await page.goto('./')
  const name = 'trim-colours.webm'
  await page.getByTestId('clip-file-input').setInputFiles(join('e2e', 'fixtures', name))
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  await chooseClipAction(page, name, 'Add as overlay')
  const overlay = `overlay ${name} at position 1`
  for (const position of [`${name} at position 1`, overlay]) {
    await openPicture(page, position)
    await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  }
  const slider = page.getByRole('slider', { name: 'Seek within sequence' })
  let k = 0
  await rounds(page, `redactions, ${saves ? 'saved frames' : 'seeks alone'}`, async () => {
    await slider.fill('0')
    await slider.fill(String(1 + (k++ % 10) / 10))
    await page.waitForTimeout(400)
    if (!saves) return
    const saved = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Frame', exact: true }).evaluate((button: HTMLElement) => button.click())
    await page.getByTestId('preview-save-frame').evaluate((button: HTMLElement) => button.click())
    await (await saved).path()
  })
})
