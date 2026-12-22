import { readFile } from 'node:fs/promises'
import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * A range that starts between two frames of its format's grid lasts as long
 * as it should (#1360). The frame-based formats sample at a fixed rate, and
 * marks are set wherever the playhead stands, so most marked ranges start
 * between two samples. Counted from 0:00, the grid gave such a range a frame
 * too many: 2100 ms for 2.05 to 4.05 s, and 61 PNGs at 30 fps.
 *
 * Each format's own spec checks its container in full. This one reads only
 * how long the file lasts.
 */

const PNG_FPS = 30

/** [start, end, animation length in ms at 10 fps, PNG files at 30 fps] */
const RANGES = [
  ['2.05', '4.05', 2000, 60],
  ['2.25', '2.75', 500, 15],
  // Shorter than a frame: one frame, and not one for each side of a tick.
  ['2.09', '2.11', 100, 1],
] as const

/** The sum of a GIF's frame delays, in ms: each frame's control block sits right before its image. */
function gifMs(bytes: Buffer): number {
  let total = 0
  for (let at = bytes.indexOf('21f904', 0, 'hex'); at !== -1; at = bytes.indexOf('21f904', at + 1, 'hex')) {
    if (bytes[at + 7] === 0 && bytes[at + 8] === 0x2c) total += bytes.readUInt16LE(at + 4) * 10
  }
  return total
}

/** The sum of a WebP's `ANMF` durations, in ms. */
function webpMs(bytes: Buffer): number {
  let total = 0
  for (let at = 12; at < bytes.length; ) {
    const size = bytes.readUInt32LE(at + 4)
    if (bytes.toString('latin1', at, at + 4) === 'ANMF') total += bytes.readUIntLE(at + 8 + 12, 3)
    at += 8 + size + (size % 2)
  }
  return total
}

/** The sum of an APNG's `fcTL` delays, in ms. */
function apngMs(bytes: Buffer): number {
  let total = 0
  for (let at = 8; at < bytes.length; at += 12 + bytes.readUInt32BE(at)) {
    if (bytes.toString('latin1', at + 4, at + 8) !== 'fcTL') continue
    total += (bytes.readUInt16BE(at + 8 + 20) * 1000) / bytes.readUInt16BE(at + 8 + 22)
  }
  return total
}

/** How many files a ZIP holds, by its end record. */
function zipFiles(bytes: Buffer): number {
  return bytes.readUInt16LE(bytes.lastIndexOf('504b0506', undefined, 'hex') + 10)
}

// Measurement only (#1390), never to merge: every Firefox child process's
// type, resident memory in MB and age in s, and the machine's free memory.
function memory(): string {
  const uptime = Number(readFileSync('/proc/uptime', 'utf8').split(' ')[0])
  const out: string[] = []
  for (const pid of readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean)
      if (!/firefox/.test(cmd[0] ?? '')) continue
      const status = readFileSync(`/proc/${pid}/status`, 'utf8')
      const rss = Math.round(Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] ?? 0) / 1024)
      const parent = /PPid:\s+(\d+)/.exec(status)?.[1]
      const start = Number(readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')[19]) / 100
      out.push(`${pid}<${parent}:${cmd.includes('-contentproc') ? cmd[cmd.length - 1] : 'main'}:${rss}MB:${Math.round(uptime - start)}s`)
    } catch {
      // The process has just ended.
    }
  }
  const free = /MemAvailable:\s+(\d+)/.exec(readFileSync('/proc/meminfo', 'utf8'))?.[1]
  return `free ${Math.round(Number(free) / 1024)}MB ${out.filter((line) => /tab|main/.test(line)).join(' ')}`
}

async function exportRange(page: Page, format: string, start: string, end: string): Promise<Buffer> {
  const info = test.info()
  console.log(`MEASURED w${info.workerIndex} r${info.repeatEachIndex} ${format} ${start} ${new Date().toISOString()} ${memory()}`)
  page.on('crash', () => console.log(`CRASHED w${info.workerIndex} r${info.repeatEachIndex} ${format} ${start} ${new Date().toISOString()} ${memory()}`))
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('radio', { name: format }).check()
  if (format.startsWith('PNG')) {
    await page.getByRole('spinbutton', { name: 'Export frame rate in frames per second' }).fill(String(PNG_FPS))
  }
  await page.getByTestId('export-range-start').fill(start)
  await page.getByTestId('export-range-end').fill(end)
  await expect(page.getByTestId('export-scope-custom')).toBeChecked()
  await expect(page.getByTestId('export-range-error')).toHaveCount(0)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  return await readFile(await (await downloadPromise).path())
}

test('a range that starts between two frames is not a frame too long in any frame-based format (#1360)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  // One slate, at its default 5 s.
  await chooseFromAddMenu(page, ADD_SLATE)
  await chooseFromFileMenu(page, 'Plugins…')
  for (const plugin of ['GIF export', 'More export formats']) {
    await page.getByRole('button', { name: `Enable ${plugin}` }).click()
    await expect(page.getByRole('button', { name: `Disable ${plugin}` })).toBeVisible()
  }
  await page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close' }).click()

  const measured: Record<string, number>[] = []
  for (const [start, end] of RANGES) {
    measured.push({
      gif: gifMs(await exportRange(page, 'Animated GIF', start, end)),
      webp: webpMs(await exportRange(page, 'Animated WebP', start, end)),
      apng: apngMs(await exportRange(page, 'Animated PNG (APNG)', start, end)),
      pngs: zipFiles(await exportRange(page, 'PNG image sequence (ZIP)', start, end)),
    })
  }
  console.log(`[${browserName}] ranges between frames: ${JSON.stringify(measured)}`)
  expect(measured).toEqual(RANGES.map(([, , ms, files]) => ({ gif: ms, webp: ms, apng: ms, pngs: files })))
})
