import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { tapPreviewSound, tonesWebm } from './previewSound'
import { chooseEffect } from './timelineRowMenu'

/** #1549, not to be merged: how far a raised overlay with a speed segment strays from where it is due in the Preview, and its sound from it. */
for (const way of ['segment', 'segment after play'] as const) for (const volume of ['2']) for (const file of ['ends-first', 'whole']) test(`overlay ${file} v${volume} ${way}`, async ({ page }) => {
  test.setTimeout(60_000)
  const set = async (name: string, value: string) => { const f = page.getByRole('spinbutton', { name, exact: true }); await f.fill(value); await f.blur(); await expect(f).toHaveValue(value) }
  await tapPreviewSound(page)
  await page.addInitScript(() => {
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!this.isConnected) Object.assign(window, { twin: this })
      return play.call(this)
    }
  })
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
  // The engine takes 0.7 s and more to start in CI's Firefox.
  const warm = async () => {
    await page.getByRole('button', { name: 'Play preview' }).click()
    await expect.poll(() => page.evaluate(() => (window as { heardPreview?: AnalyserNode }).heardPreview?.context.currentTime ?? 0)).toBeGreaterThan(0.8)
    const pause = page.getByRole('button', { name: 'Pause preview' })
    if (await pause.isVisible()) await pause.click({ timeout: 2000 }).catch(() => {})
  }
  if (way === 'segment after play') await warm()
  if (way === 'review') await page.getByRole('combobox', { name: 'Review speed' }).selectOption('2')
  else {
    await chooseEffect(page, row, 'Speed segment')
    await set(`Speed segment 1 factor of ${row}`, '2')
    await set(`Speed segment 1 end of ${row} in seconds`, '3.4')
    await set(`Speed segment 1 start of ${row} in seconds`, '1.2')
  }
  if (way === 'segment') await warm()
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Play preview' }).click()
  const line = await page.evaluate(async (review) => {
    const base = document.querySelector<HTMLVideoElement>('[data-testid="preview-video"]')!
    const over = document.querySelector<HTMLVideoElement>('[data-testid="preview-overlay-0"]')!
    let analyser = (window as { heardPreview?: AnalyserNode }).heardPreview
    const had = analyser?.context.state ?? 'none'
    const wave = new Float32Array(32768)
    const twin = () => (window as { twin?: HTMLMediaElement }).twin
    const out: string[] = []
    let seeks = 0, worst = 0, twinSeeks = 0, hooked = false, loud = 0
    const apart: number[] = []
    let first = -1, clockAt = -1
    const clock0 = analyser?.context.currentTime ?? 0
    over.addEventListener('seeking', () => seeks++)
    const t0 = performance.now()
    let next = 0
    while (performance.now() - t0 < 2300 && !base.ended) {
      await new Promise((r) => requestAnimationFrame(r))
      const b = base.currentTime, due = review || b < 1.2 ? b : Math.min(1.2 + (b - 1.2) * 2, 3.4)
      const t = twin()
      analyser ??= (window as { heardPreview?: AnalyserNode }).heardPreview
      if (t !== undefined && !hooked) { hooked = true; t.addEventListener('seeking', () => twinSeeks++) }
      if (b > 0.2 && b < (review ? 3.3 : 2.2)) {
        worst = Math.max(worst, Math.abs(over.currentTime - due))
        if (t !== undefined && !t.paused && !t.seeking && !over.seeking) apart.push(t.currentTime - over.currentTime)
      }
      if (analyser !== undefined && b < 1.1) {
        analyser.getFloatTimeDomainData(wave as Float32Array<ArrayBuffer>)
        const now = Math.max(...wave.subarray(-1024))
        if (b > 0.3 && b < 0.9) loud = Math.max(loud, now)
        if (now > 0.1 && first < 0) { first = b; clockAt = analyser.context.currentTime - clock0 }
      }
      if (performance.now() - t0 > next) { next += 150; out.push(`${due.toFixed(2)}/${over.currentTime.toFixed(2)}${t ? `/${t.currentTime.toFixed(2)}` : ''}`) }
    }
    apart.sort((a, b) => a - b)
    return `seeks ${seeks} worst ${worst.toFixed(2)} loud ${loud.toFixed(2)} first ${first.toFixed(2)} ctx ${had} ran ${clockAt.toFixed(2)} twin ${hooked ? `seeks ${twinSeeks} apart ${apart[0]?.toFixed(3)} ${apart[apart.length >> 1]?.toFixed(3)} ${apart.at(-1)?.toFixed(3)}` : '-'} muted ${over.muted} due/is/twin ${out.join(' ')}`
  }, way === 'review')
  console.log(`P ${test.info().project.name} ${file} v${volume} ${way.replaceAll(' ', '-')} ${line}`)
})
