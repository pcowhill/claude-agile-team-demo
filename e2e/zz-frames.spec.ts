import { join } from 'node:path'
import { test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseFromFrameMenu } from './frameMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

// Not to be merged (#1568): does the page still draw frames after a download?
const ROUNDS = 40

/** How many ms until the page's next two frames, or -1 after 4 s; and what the page says of itself. */
const nextFrames = (page: Page) => page.evaluate(async () => {
  const from = performance.now()
  const two = new Promise<number>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now() - from))))
  const took = await Promise.race([two, new Promise<number>((r) => setTimeout(() => r(-1), 4000))])
  return { took, state: `${document.visibilityState} focus ${document.hasFocus()} videos ${[...document.querySelectorAll('video')].map((v) => `${v.readyState}${v.seeking ? 's' : ''}${v.paused ? 'p' : ''}`).join(',')}` }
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

for (const [what, clip, saves] of [['a clip, saved frames', true, true], ['a slate, saved frames', false, true], ['a clip, seeks alone', true, false]] as const) test(what, async ({ page }) => {
  test.setTimeout(900_000)
  await page.goto('./')
  if (clip) {
    await page.getByTestId('clip-file-input').setInputFiles(join('e2e', 'fixtures', 'trim-colours.webm'))
    await page.getByRole('button', { name: 'Add trim-colours.webm to timeline' }).click()
  } else await chooseFromAddMenu(page, ADD_SLATE)
  let k = 0
  await rounds(page, what, async () => {
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(1 + (k++ % 10) / 10))
    await page.waitForTimeout(200)
    if (!saves) return
    const saved = page.waitForEvent('download')
    await chooseFromFrameMenu(page, 'preview-save-frame')
    await (await saved).path()
  })
})
test('no app, downloads', async ({ page }) => {
  test.setTimeout(900_000)
  await page.goto('./')
  await page.setContent('<p>nothing</p>')
  await rounds(page, 'no app, downloads', async () => {
    await page.waitForTimeout(300)
    const saved = page.waitForEvent('download')
    await page.evaluate(() => {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([new Uint8Array(20000)], { type: 'image/png' }))
      link.download = 'a.png'
      link.click()
    })
    await (await saved).path()
  })
})
