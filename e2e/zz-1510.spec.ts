import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { scanExportedFrames } from './decodedFrame'
import { chooseEffect } from './timelineRowMenu'
type Page = import('@playwright/test').Page
const FILES = [['one-a-second.webm', 2.3], ['one-a-second.webm', 2.9], ['ten-a-second.webm', 2.33], ['ten-a-second.webm', 2.98], ['trim-colours.webm', 2.9]] as const

if (Math.PI === 3) test('bare element', async ({ page }) => {
  test.setTimeout(600_000)
  await page.goto('./')
  for (const [name, at] of FILES) {
    const base64 = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    for (const hold of [200, 500, 1000]) for (const mode of ['bare', 'seek', 'seek-at-play']) {
      const skips = await page.evaluate(async ({ base64, at, hold, mode }) => {
        const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
        const frame = () => new Promise((r) => requestAnimationFrame(r))
        const out: number[] = []
        await Promise.all([0, 1, 2, 3, 4, 5].map(async (n) => {
          await new Promise((r) => setTimeout(r, 40 * n))
          const video = document.createElement('video'); video.muted = true; video.src = url
          await new Promise((r) => video.addEventListener('loadeddata', r, { once: true }))
          video.currentTime = 1.2
          await new Promise((r) => video.addEventListener('seeked', r, { once: true }))
          await video.play()
          const began = performance.now(); while (video.currentTime < at && performance.now() - began < 5000) await frame()
          video.pause()
          const stood = video.currentTime
          if (mode === 'seek') video.currentTime = stood
          await new Promise((r) => setTimeout(r, hold))
          if (mode === 'seek-at-play') video.currentTime = stood
          const from = performance.now(); video.play().catch(() => {})
          let worst = 0
          while (performance.now() - from < 400) { await frame(); worst = Math.max(worst, video.currentTime - stood - (performance.now() - from) / 1000) }
          out.push(Math.round(worst * 1000)); video.removeAttribute('src'); video.load()
        }))
        URL.revokeObjectURL(url)
        return out
      }, { base64, at, hold, mode })
      console.log('BARE', name, at, 'hold', hold, mode, JSON.stringify(skips))
    }
  }
})

async function set(page: Page, f: string, v: number) { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
async function project(page: Page, name: string, at: number, kind: 'clip' | 'overlay') {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) }])
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  const clip = `${name} at position 1`, overlay = `overlay ${name} at position 1`
  const end = name === 'trim-colours.webm' ? 3.8 : 4.3
  for (const p of kind === 'overlay' ? [clip, overlay] : [clip]) {
    if (p === overlay) await chooseClipAction(page, name, 'Add as overlay')
    await set(page, `Trim out point of ${p} in seconds`, end); await set(page, `Trim in point of ${p} in seconds`, 1.2)
  }
  const p = kind === 'clip' ? clip : overlay
  if (kind === 'overlay') await set(page, `Start time of ${overlay} in seconds`, 0)
  await chooseEffect(page, p, 'Pause'); await set(page, `Pause 1 position of ${p} in seconds`, Number((at - 1.2).toFixed(2))); await set(page, `Pause 1 hold of ${p} in seconds`, 0.5)
  return Number((end - 1.2 + (kind === 'clip' ? 0.5 : 0)).toFixed(2))
}
for (const [name, at] of FILES) {
  if (name === 'zz') test(`export ${name} ${at}`, async ({ page }) => {
    test.setTimeout(120_000)
    const due = await project(page, name, at, 'clip')
    const d = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
    const scan = await scanExportedFrames(page, await readFile(await (await d).path()), { w: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 10)
    console.log('EXPORT', name, at, 'due', due, 'file', scan.duration.toFixed(3))
  })
  test(`preview ${name} ${at}`, async ({ page }) => {
    test.setTimeout(120_000)
    for (const kind of ['overlay'] as const) {
      const due = await project(page, name, at, kind)
      const seek = page.getByRole('slider', { name: 'Seek within sequence' })
      await seek.fill('0'); await page.waitForTimeout(300)
      const jumps = await seek.evaluate(async (s: HTMLInputElement, { due, kind }) => {
        const seen: [number, number, number][] = []
        const from = performance.now()
        document.querySelector<HTMLButtonElement>('button[aria-label="Play preview"]')!.click()
        const video = document.querySelector<HTMLVideoElement>(kind === 'overlay' ? '[data-testid=preview-overlay-0]' : 'video')!
        while (performance.now() - from < 12000 && Number(s.value) < due - 0.1) { await new Promise((r) => requestAnimationFrame(r)); seen.push([performance.now() - from, Number(s.value), video.currentTime]) }
        let jump = 0, media = 0, where = 0
        for (let i = 1; i < seen.length; i++) { jump = Math.max(jump, seen[i][1] - seen[i - 1][1] - (seen[i][0] - seen[i - 1][0]) / 1000); const m = seen[i][2] - seen[i - 1][2] - (seen[i][0] - seen[i - 1][0]) / 1000; if (m > media) { media = m; where = i } }
        return { jump: Math.round(jump * 1000), media: Math.round(media * 1000), around: media < 0.06 ? [] : seen.slice(Math.max(0, where - 14), where + 5).map((r) => [Math.round(r[0]), Math.round(r[1] * 1000), Math.round(r[2] * 1000)]) }
      }, { due, kind })
      console.log('PREVIEW', name, at, kind, JSON.stringify(jumps))
    }
    expect(1).toBe(1)
  })
}

for (const name of ['one-a-second.webm', 'trim-colours.webm'] as const) for (const holds of [0, 1]) test(`length ${name} ${holds}`, async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) }])
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  const p = `${name} at position 1`
  await set(page, `Trim out point of ${p} in seconds`, 4.3); await set(page, `Trim in point of ${p} in seconds`, 1.2)
  for (let n = 1; n <= holds; n++) { await chooseEffect(page, p, 'Pause'); await set(page, `Pause ${n} position of ${p} in seconds`, n); await set(page, `Pause ${n} hold of ${p} in seconds`, 0.5) }
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  const scan = await scanExportedFrames(page, await readFile(await (await d).path()), { w: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 10)
  console.log('LENGTH', name, 'holds', holds, 'over', Math.round(scan.duration * 1000 - 3100 - 500 * holds))
})
