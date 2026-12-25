import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { openPicture } from './pictureDisclosure'
const B = 'zz-hand.webm'
const SLIDE = 'zz-other.webm'
for (const [start, C] of [[10, B], [19, B], [10, SLIDE]] as const) test(`handover ${start} ${C}`, async ({ page }) => {
  test.setTimeout(900_000)
  const set = async (f: string, v: number) => { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(String(v)); await i.blur() }
  await page.goto('./')
  const buffer = await readFile(join('e2e', 'fixtures', B))
  await page.getByTestId('clip-file-input').setInputFiles([B, SLIDE].map((name) => ({ name, mimeType: 'video/webm', buffer })))
  for (const name of [B, B, C]) await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  const at = [[B, 0, 1.9], [B, 4, 6.5], [C, start, start + 2]] as const
  for (const [i, [name, from, to]] of at.entries()) { await set(`Trim out point of ${name} at position ${i + 1} in seconds`, to); await set(`Trim in point of ${name} at position ${i + 1} in seconds`, from) }
  const b = `${B} at position 1`
  await openPicture(page, b)
  await page.getByRole('button', { name: `Add a redaction region on ${b}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${b}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${b}`).fill('#000000')
  for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) await set(`Redaction region 1 ${side} of ${b} (percent)`, percent)
  for (const [x, y] of [[1, 2], [2, 3]]) await page.getByRole('button', { name: `Add transition between position ${x} and ${y}` }).click()
  await page.evaluate(() => {
    const log: string[] = []; const seen: [number, number, number, number][] = []
    Object.assign(window, { __log: log, __seen: seen })
    const ids = new WeakMap<object, number>(); let n = 0; const t0 = performance.now()
    const note = (e: HTMLMediaElement, what: string) => {
      if (!(e instanceof HTMLVideoElement) || e.isConnected) return
      if (!ids.has(e)) { ids.set(e, n++); for (const k of ['seeked', 'playing', 'pause']) e.addEventListener(k, () => note(e, k)) }
      log.push(`${Math.round(performance.now() - t0)}#${ids.get(e)}:${what}@${e.currentTime.toFixed(2)}`)
    }
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time, set(v: number) { note(this, `set${v.toFixed(2)}`); time.set!.call(this, v) } })
    // What the recorder is given, looked at once a frame.
    const capture = HTMLCanvasElement.prototype.captureStream
    HTMLCanvasElement.prototype.captureStream = function (this: HTMLCanvasElement, ...a) {
      const small = document.createElement('canvas'); small.width = small.height = 4
      const c = small.getContext('2d', { willReadFrequently: true })!
      const from = performance.now()
      const look = () => {
        c.drawImage(this, 0, 0, 4, 4); const d = c.getImageData(1, 1, 1, 1).data
        seen.push([Math.round(performance.now() - from), d[0], d[1], d[2]])
        if (!(window as unknown as { __done?: boolean }).__done) requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
      log.push(`${Math.round(from - t0)}:record`)
      return capture.apply(this, a)
    }
  })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await readFile(await (await d).path())
  const { log, seen } = await page.evaluate(() => { const w = window as unknown as { __done: boolean; __log: string[]; __seen: number[][] }; w.__done = true; return { log: w.__log.slice(), seen: w.__seen } })
  console.log('HAND0', `${start} ${C === B ? 'same' : 'other'} bytes=${file.length} drawnRed=${seen.filter(([, r]) => r > 25).length}/${seen.length}`)
  const began = Date.now()
  const scan = await scanExportedFrames(page, file, { w: { x: 0.1, y: 0.4, width: 0.8, height: 0.4 } }, 1 / 12)
  console.log('HAND0', `scan took ${Date.now() - began} ms for ${scan.frames.length} frames`)
  const red = scan.frames.filter(({ bands: { w } }) => w.r > 25)
  const drawnRed = seen.filter(([, r]) => r > 25)
  const drawnBlack = seen.filter(([t, r, g, b]) => t > 2500 && r + g + b < 40)
  const rows = log.map((l) => /^(\d+)#(\d+):(\w+?)([\d.]*)@/.exec(l)).filter((m) => m !== null)
  // #0 is the element of the second clip, #1 that of the first and the third.
  const out = rows.findLast((m) => m[2] === '0' && m[3] === 'pause')
  const landed = rows.findLast((m) => m[2] === '1' && m[3] === 'seeked')
  const first = rows.find((m) => m[2] === '1' && m[3] === 'seeked')
  const wait = out && landed ? Number(landed[1]) - Number(out[1]) : null
  const late = out && first ? Number(first[1]) - Number(out[1]) : null
  // From the second transition's start on, when the second clip has long been all there is.
  const recordAt = Number(log.find((l) => l.endsWith(':record'))!.split(':')[0])
  const second = rows.find((m) => m[2] === '1' && m[3] === 'set' && Number(m[4]) >= start)!
  const blackLate = seen.filter(([t, r, g, b]) => t + recordAt > Number(second[1]) && r + g + b < 40).length
  // From the last seek's end to the clip's end is 1 s of the clip, and what was played on over.
  const end = rows.findLast((m) => m[2] === '1' && m[3] === 'pause')
  const on = end && landed ? Number(end[1]) - Number(landed[1]) - 1000 : null
  console.log('HAND2', `${start} ${C === B ? 'same' : 'other'} dur=${scan.duration.toFixed(2)} blackLate=${blackLate} late=${late} stands=${wait} on=${on} end`)
  console.log('HAND', `${start} ${C === B ? 'same' : 'other'} dur=${scan.duration.toFixed(2)} fileRed=${red.length}/${scan.frames.length} max=${Math.round(Math.max(0, ...red.map(({ bands }) => bands.w.r)))} drawnRed=${drawnRed.length}/${seen.length} ms=${drawnRed.length ? drawnRed.at(-1)![0] - drawnRed[0][0] : 0} black=${drawnBlack.length} firstSeek=${late} wait=${wait} | ${log.join(' ')}`)
  expect(scan.frames.length).toBeGreaterThan(10)
})
