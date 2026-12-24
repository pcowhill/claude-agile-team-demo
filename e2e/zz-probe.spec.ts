import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { openPicture } from './pictureDisclosure'
import { chooseEffect, chooseRowAction } from './timelineRowMenu'
type Page = import('@playwright/test').Page
const NAME = 'trim-colours.webm'
const at = (n: number) => `${NAME} at position ${n}`
async function setField(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value)); await field.blur()
}
async function cover(page: Page, p: string, [s, e]: number[]) {
  await openPicture(page, p)
  await page.getByRole('button', { name: `Add a redaction region on ${p}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${p}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${p}`).fill('#000000')
  for (const [k, v] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) await setField(page, `Redaction region 1 ${k} of ${p} (percent)`, v)
  await setField(page, `Redaction region 1 end of ${p} in seconds`, e)
  await setField(page, `Redaction region 1 start of ${p} in seconds`, s)
}
async function trim(page: Page, p: string, i: number, o: number) {
  await setField(page, `Trim out point of ${p} in seconds`, o)
  await setField(page, `Trim in point of ${p} in seconds`, i)
}
async function pause(page: Page, p: string, n: number, t: number) {
  await chooseEffect(page, p, 'Pause')
  await setField(page, `Pause ${n} position of ${p} in seconds`, t)
  await setField(page, `Pause ${n} hold of ${p} in seconds`, 0.5)
}
async function start(page: Page) {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name: NAME, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', NAME)) }])
  await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
}
const busy = (page: Page) => page.evaluate(() => { setInterval(() => { const f = performance.now(); while (performance.now() - f < 40); }, 80) })
async function greens(page: Page, context: import('@playwright/test').BrowserContext) {
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await readFile(await (await d).path())
  const p2 = await context.newPage()
  const scan = await scanExportedFrames(p2, file, { w: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 } }, 1 / 60)
  await p2.close()
  return { duration: scan.duration, n: scan.frames.length, green: scan.frames.filter((f) => f.bands.w.g > 40).map((f) => [+f.time.toFixed(3), Math.round(f.bands.w.g)]) }
}
const watch = (page: Page) => page.evaluate(() => {
  const seen: { g: number; r: number; b: number; ct: number; paused: boolean; t: number }[] = []
  Object.assign(window, { seen })
  const c = document.createElement('canvas'); c.width = c.height = 1
  const x = c.getContext('2d', { willReadFrequently: true })!
  const look = () => { requestAnimationFrame(look); setTimeout(() => {
    const card = document.querySelector('.preview-video:not(.preview-video-idle)'); if (!card) return
    x.clearRect(0, 0, 1, 1)
    for (const d of card.querySelectorAll<HTMLVideoElement | HTMLCanvasElement>('video, canvas')) {
      const { visibility, opacity } = getComputedStyle(d); if (visibility === 'hidden' || opacity === '0') continue
      const [w, h] = d instanceof HTMLVideoElement ? [d.videoWidth, d.videoHeight] : [d.width, d.height]
      if (w > 0 && h > 0) x.drawImage(d, w * 0.45, h * 0.45, w * 0.1, h * 0.1, 0, 0, 1, 1)
    }
    const v = card.querySelector('video')
    const [r, g, b, a] = x.getImageData(0, 0, 1, 1).data
    if (a === 255) seen.push({ r, g, b, ct: v?.currentTime ?? -1, paused: v?.paused ?? true, t: Math.round(performance.now()) })
  }) }
  look()
})
type Seen = { g: number; r: number; b: number; ct: number; paused: boolean; t: number }
const read = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen[] }).seen)
async function play(page: Page) {
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 30_000 })
}
const cases: Record<string, (page: Page) => Promise<void>> = {
  'pauses at the edges': async (page) => {
    await trim(page, at(1), 1.2, 4.3); await cover(page, at(1), [2, 4])
    for (const [i, t] of [0.78, 0.8, 2.79, 2.8].entries()) await pause(page, at(1), i + 1, t)
  },
  'pause just past an end inside a frame': async (page) => {
    await trim(page, at(1), 1.2, 4.3); await cover(page, at(1), [2, 3.98]); await pause(page, at(1), 1, 2.79)
  },
  'speed 3x and 0.5x': async (page) => {
    await trim(page, at(1), 1.2, 4.3); await cover(page, at(1), [2, 4])
    for (const [i, [s, e, f]] of [[0.2, 1.5, 3], [2.4, 3.05, 0.5]].entries()) {
      await chooseEffect(page, at(1), 'Speed segment')
      await setField(page, `Speed segment ${i + 1} end of ${at(1)} in seconds`, e)
      await setField(page, `Speed segment ${i + 1} start of ${at(1)} in seconds`, s)
      await setField(page, `Speed segment ${i + 1} factor of ${at(1)}`, f)
    }
  },
  'cut to the same source without a region': async (page) => {
    await trim(page, at(1), 1.2, 3); await chooseRowAction(page, at(1), 'Duplicate')
    await cover(page, at(1), [2, 3]); await trim(page, at(2), 0.8, 1.6)
  },
  'crossfade to the same source without a region': async (page) => {
    await trim(page, at(1), 1.2, 3); await chooseRowAction(page, at(1), 'Duplicate')
    await cover(page, at(1), [2, 3]); await trim(page, at(2), 0.8, 1.6)
    await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
    await setField(page, 'Transition duration between position 1 and 2 in seconds', 0.4)
  },
}
for (const [name, make] of Object.entries(cases)) for (const load of ['idle', 'busy']) {
  test(`export ${load}: ${name}`, async ({ page, context }) => {
    test.setTimeout(180_000); await start(page); await make(page); if (load === 'busy') await busy(page)
    console.log(`EXPORT ${load} ${name}`, JSON.stringify(await greens(page, context)))
  })
  test(`preview ${load}: ${name}`, async ({ page }) => {
    test.setTimeout(180_000); await start(page); await make(page); await watch(page); if (load === 'busy') await busy(page)
    await play(page)
    const s = await read(page); const g = s.filter((f) => f.g > 40)
    console.log(`PREVIEW ${load} ${name}`, s.length, 'green', g.length, JSON.stringify(g.slice(0, 6)))
  })
}
for (const load of ['idle', 'busy']) test(`user pauses ${load}`, async ({ page }) => {
  test.setTimeout(180_000); await start(page); await trim(page, at(1), 1.2, 4.3); await cover(page, at(1), [2, 4]); await watch(page)
  if (load === 'busy') await busy(page)
  let bad = 0; const list: Seen[] = []
  for (let i = 0; i < 25; i++) {
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill(i % 2 ? '0.6' : '2.55'); await page.waitForTimeout(350)
    await page.evaluate(() => { (window as unknown as { seen: unknown[] }).seen.length = 0 })
    await page.getByRole('button', { name: 'Play preview' }).click(); await page.waitForTimeout(60 + i * 8)
    await page.getByRole('button', { name: 'Pause preview' }).click(); await page.waitForTimeout(500)
    const g = (await read(page)).filter((f) => f.g > 40); if (g.length) { bad++; list.push(g[0], g[g.length - 1]) }
  }
  console.log(`USERPAUSE ${load} bad ${bad}/25`, JSON.stringify(list.slice(0, 6)))
})
test('scrub', async ({ page }) => {
  test.setTimeout(180_000); await start(page); await trim(page, at(1), 1.2, 4.3); await cover(page, at(1), [2, 4]); await watch(page)
  let bad = 0; const list: Seen[] = []
  for (let i = 0; i < 20; i++) {
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill('1.5'); await page.waitForTimeout(400)
    await page.evaluate(() => { (window as unknown as { seen: unknown[] }).seen.length = 0 })
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill(i % 2 ? '0.3' : '2.95'); await page.waitForTimeout(400)
    const g = (await read(page)).filter((f) => f.g > 40); if (g.length) { bad++; list.push(...g) }
  }
  console.log(`SCRUB bad ${bad}/20`, list.length, JSON.stringify(list.slice(0, 6)))
})
