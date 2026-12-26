import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
// Not to be merged (#1541): when the incoming clip of a 1 s transition is first drawn, and how long a play takes.
test('delay', async ({ page, browserName }) => {
  test.setTimeout(200_000)
  await page.goto('./')
  for (const name of ['trim-colours.webm', 'ten-a-second.webm', 'one-a-second.webm']) await page.getByTestId('clip-file-input').setInputFiles([{ name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) }])
  for (const name of ['trim-colours.webm', 'trim-colours.webm', 'ten-a-second.webm', 'one-a-second.webm']) await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  for (const n of [1, 2, 3]) await page.getByRole('button', { name: `Add transition between position ${n} and ${n + 1}` }).click()
  const slider = page.getByRole('slider', { name: 'Seek within sequence' })
  for (let play = 0; play < 3; play++) {
    await slider.fill('0'); await page.waitForTimeout(300)
    await page.evaluate(() => {
      const w = window as any; w.on = []; w.stood = 0; w.go = true; let was = false; let last = -1; let since = 0
      const s = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
      const f = () => { if (!w.go) return; requestAnimationFrame(f); const c = document.querySelector<HTMLElement>('[data-testid="preview-video-incoming-card"]'); if (c && !was) w.on.push(`${s.value}/${Number(getComputedStyle(c).opacity).toFixed(2)}`); was = !!c
        if (s.value !== String(last)) { since = performance.now(); last = Number(s.value) } else w.stood = Math.max(w.stood, performance.now() - since) }
      f() })
    const from = Date.now()
    await page.getByRole('button', { name: 'Play preview' }).click()
    await page.getByRole('button', { name: 'Pause preview' }).waitFor()
    await page.getByRole('button', { name: 'Play preview' }).waitFor({ timeout: 60_000 })
    console.log(`@@ ${browserName} of ${await slider.getAttribute('max')} s took ${Date.now() - from}, incoming first at ${await page.evaluate(() => { (window as any).go = false; return (window as any).on.join(' ') + ' stood ' + Math.round((window as any).stood) })}`)
  }
})
