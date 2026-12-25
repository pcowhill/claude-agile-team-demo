import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
const A = 'overlay-colours.webm'
// Two transitions with nothing between them, and the last clip from another
// file: its element is given that file only as the second transition begins.
for (const C of ['trim-colours.webm']) test(`late load ${C}`, async ({ page }) => {
  test.setTimeout(120_000)
  const set = async (f: string, v: number) => { const i = page.getByRole('spinbutton', { name: `${f} in seconds`, exact: true }); await i.fill(String(v)); await i.blur() }
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles(await Promise.all([A, C].map(async (name) => ({ name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) }))))
  await page.getByRole('button', { name: `Add ${A} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${A} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${C} to timeline` }).click()
  for (const [name, position, from, to] of [[A, 1, 2.05, 3.95], [A, 2, 0.05, 1.95], [C, 3, 4.1, 5.9]] as const) {
    await set(`Trim out point of ${name} at position ${position}`, to)
    await set(`Trim in point of ${name} at position ${position}`, from)
  }
  for (const p of [1, 2]) await page.getByRole('button', { name: `Add transition between position ${p} and ${p + 1}` }).click()
  const total = await page.getByTestId('timeline-total').textContent()
  await page.evaluate(() => {
    const log: string[] = []
    Object.assign(window, { __log: log })
    const ids = new WeakMap<object, number>(); let n = 0; const t0 = performance.now()
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    const note = (e: HTMLMediaElement, what: string) => {
      if (!(e instanceof HTMLVideoElement) || e.isConnected) return
      if (!ids.has(e)) { ids.set(e, n++); for (const k of ['loadedmetadata', 'loadeddata', 'seeking', 'seeked', 'playing']) e.addEventListener(k, () => note(e, k)) }
      log.push(`${Math.round(performance.now() - t0)}#${ids.get(e)}:${what}@${time.get!.call(e).toFixed(2)}r${e.readyState}`)
    }
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time, set(v: number) { note(this, `set${v.toFixed(2)}`); time.set!.call(this, v) } })
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!
    Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...src, set(v: string) { if (this instanceof HTMLVideoElement && !this.isConnected && this.played.length > 0 && !log.some((l) => l.includes('late'))) { note(this, 'late'); return } note(this, 'src'); src.set!.call(this, v) } })
  })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await readFile(await (await d).path())
  const log = await page.evaluate(() => (window as unknown as { __log: string[] }).__log.slice())
  const scan = await scanExportedFrames(page, file, { w: { x: 0, y: 0, width: 1, height: 1 } }, 1 / 30)
  const late = scan.frames.filter(({ time }) => time > 1.7).map(({ time, bands: { w } }) => ({ time, r: Math.round(w.r), g: Math.round(w.g), b: Math.round(w.b) }))
  // A is blue at first, so only frames after the first transition count.
  const first = late.find(({ time, b, r }) => time > 1.95 && b > 40 && r < 40)
  const jump = late.map(({ b }, i) => i === 0 ? 0 : b - late[i - 1].b)
  console.log('LATELOAD', `${C} total=${total} dur=${scan.duration.toFixed(2)} firstBlue=${first?.time.toFixed(2)}/${first?.b} maxStep=${Math.max(...jump)} red=${late.filter(({ time, r }) => time > 2.0 && r > 60).length} ${late.filter((_, i) => i % 3 === 0).map(({ time, r, g, b }) => `${time.toFixed(2)}=${r},${g},${b}`).join(' ')} | ${log.join(' ')}`)
  expect(scan.frames.length).toBeGreaterThan(10)
})

test('bare seek at loadedmetadata', async ({ page }) => {
  await page.goto('./')
  const bytes = [...await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))]
  const out = await page.evaluate(async (bytes) => {
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'video/webm' }))
    const rows: string[] = []
    for (const plays of [true, false]) for (const again of [false, true]) for (let i = 0; i < 10; i++) {
      const v = document.createElement('video'); v.muted = true; v.preload = 'auto'
      if (again) { v.src = url; await new Promise((r) => v.addEventListener('loadeddata', r, { once: true })); await v.play(); await new Promise((r) => setTimeout(r, 100)); v.pause() }
      let seeked = 0; let at = -1
      v.addEventListener('seeked', () => seeked++)
      const other = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'video/webm' }))
      v.addEventListener('loadedmetadata', () => { at = v.readyState; v.currentTime = 4.1; if (plays) void v.play().catch(() => {}) }, { once: true })
      v.src = other
      await new Promise((r) => setTimeout(r, 400))
      rows.push(`plays=${plays} again=${again} r${at} seeked=${seeked} time=${v.currentTime.toFixed(2)}`)
      v.pause()
    }
    return rows
  }, bytes)
  const count: Record<string, number> = {}
  for (const row of out) { const k = row.replace(/time=(\d).*/, 'time=$1.x'); count[k] = (count[k] ?? 0) + 1 }
  console.log('BARE', JSON.stringify(count))
})
