import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { tonesWebm } from './previewSound'
import { chooseEffect } from './timelineRowMenu'
for (const volume of ['1', '2']) for (const file of ['ends-first', 'whole']) test(`overlay ${file} at volume ${volume}`, async ({ page }) => {
  test.setTimeout(60_000)
  const set = async (name: string, value: string) => { const f = page.getByRole('spinbutton', { name, exact: true }); await f.fill(value); await f.blur(); await expect(f).toHaveValue(value) }
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'base.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [], 0, 3500) },
    { name: 'over.webm', mimeType: 'video/webm', buffer: file === 'whole' ? await tonesWebm(page, [440], 0.2, 3500) : await readFile(join('e2e', 'fixtures', 'sound-ends-first.webm')) },
  ])
  await page.getByRole('button', { name: 'Add base.webm to timeline' }).click()
  await chooseClipAction(page, 'over.webm', 'Add as overlay')
  const row = 'overlay over.webm at position 1'
  await set(`Volume of ${row} (0 to 4)`, volume)
  await chooseEffect(page, row, 'Speed segment')
  await set(`Speed segment 1 factor of ${row}`, '2')
  await set(`Speed segment 1 end of ${row} in seconds`, '3.4')
  await set(`Speed segment 1 start of ${row} in seconds`, '1.2')
  await page.getByRole('button', { name: 'Play preview' }).click()
  const line = await page.evaluate(async () => {
    const base = document.querySelector<HTMLVideoElement>('[data-testid="preview-video"]')!
    const over = document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')!
    const out: string[] = []
    let seeks = 0, worst = 0
    over.addEventListener('seeking', () => seeks++)
    const t0 = performance.now()
    let next = 0
    while (performance.now() - t0 < 2300) {
      await new Promise((r) => requestAnimationFrame(r))
      const b = base.currentTime, due = b < 1.2 ? b : Math.min(1.2 + (b - 1.2) * 2, 3.4)
      if (b > 0.2 && b < 2.2) worst = Math.max(worst, Math.abs(over.currentTime - due))
      if (performance.now() - t0 > next) { next += 150; out.push(`${due.toFixed(2)}/${over.currentTime.toFixed(2)}`) }
    }
    return `seeks=${seeks} worst=${worst.toFixed(2)} due/is ${out.join(' ')}`
  })
  console.log(`PREVIEW ${test.info().project.name} ${file} v${volume} ${line}`)
})
