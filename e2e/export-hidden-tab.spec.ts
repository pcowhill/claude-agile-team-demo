import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, expect, test } from '@playwright/test'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { frameAt, scanExportedFrames } from './decodedFrame'
import { NO_FILE_PICKERS_FLAG } from './noFilePickers'

/**
 * An export whose tab is hidden part-way (#1073, from customer feedback
 * #1072). The export draws every frame from a tick, and a hidden tab stops
 * `requestAnimationFrame`. Before the fix the file froze on the last frame
 * drawn, and an entry boundary waited for the tab to come back, so the file
 * grew by however long it stayed hidden. #1073 measured 15.14 s for a 10 s
 * timeline hidden from 3 s to 10 s.
 *
 * **Why this spec launches its own browser.** Playwright sends
 * `Emulation.setFocusEmulationEnabled` to every page it attaches to, and
 * with it a page reports `visible` whatever is in front of it. #1073 tried
 * a second page brought to the front, a CDP-made tab in the same window, a
 * minimised window, and headed Chromium under xvfb. The page stayed visible
 * and its animation frames kept running every time. Playwright skips that
 * override only for the default context of a browser it reaches through
 * `connectOverCDP` with `noDefaults`. So this spec starts Playwright's
 * full Chromium itself (the headless shell has no tabs to hide), connects
 * that way, and hides the app's tab by bringing a second tab to the front.
 * The test checks that the page really reported `hidden`, so a browser that
 * stops hiding it fails here rather than passing without testing anything.
 *
 * Chromium only: the `firefox` project skips this file
 * (`playwright.config.ts`), since the route needs Chromium's CDP.
 */

/** A free local port for the browser's DevTools endpoint. */
async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

interface HideableBrowser {
  browser: Browser
  context: BrowserContext
  page: Page
  close: () => Promise<void>
}

/**
 * The full Chromium to start: the one the config launches for the other
 * specs. `playwright.config.ts` sets `launchOptions.executablePath` only
 * when `tools/chromiumExecutable.ts` substitutes another revision for
 * Playwright's pinned one, as in session containers, which ship a different
 * revision (#1111). Otherwise, as in CI, it is Playwright's own.
 */
function chromiumExecutable(): string {
  return test.info().project.use.launchOptions?.executablePath ?? chromium.executablePath()
}

/** Playwright's full Chromium, in new headless mode, reached over CDP. */
async function launchHideableChromium(): Promise<HideableBrowser> {
  const port = await freePort()
  const profile = await mkdtemp(join(tmpdir(), 'export-hidden-tab-'))
  const executable = chromiumExecutable()
  const child: ChildProcess = spawn(
    executable,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--no-sandbox',
      // The download path, as every spec runs it (#1259, e2e/noFilePickers.ts).
      NO_FILE_PICKERS_FLAG,
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  let browser: Browser | null = null
  for (let attempt = 0; attempt < 100 && browser === null; attempt++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { noDefaults: true })
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  if (browser === null) {
    child.kill()
    throw new Error(`Chromium at ${executable} did not open a DevTools endpoint`)
  }
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? (await context.newPage())
  return {
    browser,
    context,
    page,
    close: async () => {
      await browser.close().catch(() => {})
      child.kill()
      await rm(profile, { recursive: true, force: true }).catch(() => {})
    },
  }
}

/**
 * A 5 s WebM recorded in the page whose every frame differs: the hue turns
 * 50° a second. With `tone`, it also carries a steady 440 Hz Opus track.
 */
async function recordSweep(page: Page, tone: boolean): Promise<Buffer> {
  const base64 = await page.evaluate(async (tone) => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const stream = canvas.captureStream(30)
    let audio: AudioContext | null = null
    if (tone) {
      audio = new AudioContext()
      if (audio.state === 'suspended') await audio.resume()
      const destination = audio.createMediaStreamDestination()
      const gain = audio.createGain()
      gain.gain.value = 0.5
      const oscillator = audio.createOscillator()
      oscillator.frequency.value = 440
      oscillator.connect(gain)
      gain.connect(destination)
      oscillator.start()
      stream.addTrack(destination.stream.getAudioTracks()[0])
    }
    const recorder = new MediaRecorder(stream, {
      mimeType: tone ? 'video/webm;codecs=vp8,opus' : 'video/webm',
    })
    const chunks: Blob[] = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve()
    })
    recorder.start()
    const start = performance.now()
    await new Promise<void>((resolve) => {
      const draw = () => {
        const elapsed = performance.now() - start
        ctx.fillStyle = `hsl(${(elapsed / 20) % 360}, 80%, 50%)`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (elapsed > 5000) resolve()
        else requestAnimationFrame(draw)
      }
      draw()
    })
    recorder.stop()
    await stopped
    await audio?.close()
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer())
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return btoa(binary)
  }, tone)
  return Buffer.from(base64, 'base64')
}

/**
 * Keeps the export's download in the page instead of letting it leave: a
 * browser reached with `noDefaults` keeps its own download handling, which
 * Playwright does not report. The app downloads through an `<a download>`
 * click on an object URL, so the click hands over the bytes here.
 */
async function captureDownloads(page: Page) {
  await page.evaluate(() => {
    const target = window as unknown as { __exported?: string }
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (this.download === '') return
      const name = this.download
      void fetch(this.href)
        .then((response) => response.arrayBuffer())
        .then((buffer) => {
          let binary = ''
          for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
          target.__exported = `${name}\n${btoa(binary)}`
        })
    }
  })
}

async function exportedFile(page: Page): Promise<{ name: string; bytes: Buffer }> {
  const handle = await page.waitForFunction(
    () => (window as unknown as { __exported?: string }).__exported,
    undefined,
    { timeout: 60_000, polling: 250 },
  )
  const [name, base64] = ((await handle.jsonValue()) as string).split('\n')
  return { name, bytes: Buffer.from(base64, 'base64') }
}

/** Imports the sweep and puts it on the timeline twice: 10 s, a cut at 5 s. */
async function twoEntrySequence(page: Page, tone: boolean) {
  const webm = await recordSweep(page, tone)
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'sweep.webm', mimeType: 'video/webm', buffer: webm },
  ])
  const add = page.getByRole('button', { name: 'Add sweep.webm to timeline' })
  await add.click()
  await add.click()
  const total = Number(
    await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'),
  )
  expect(total).toBeGreaterThan(9.5)
  expect(total).toBeLessThan(10.5)
  return total
}

/**
 * Starts the export, then hides the tab from about 1 s in for 6 s, across
 * the cut at 5 s. Returns once the tab is in front again.
 */
async function exportHiddenMidway(hideable: HideableBrowser, format: string | null) {
  const { context, page } = hideable
  await page.getByRole('button', { name: 'Export Project…' }).click()
  if (format !== null) await page.getByRole('radio', { name: format }).check()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  // Hide once the recording is under way, not while it waits for sound.
  await expect
    .poll(async () => Number(await page.getByLabel('Export progress').getAttribute('value')), {
      timeout: 15_000,
    })
    .toBeGreaterThan(0.08)
  const other = await context.newPage()
  await other.bringToFront()
  // The route must really hide the page, or this spec tests nothing.
  await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('hidden')
  await other.waitForTimeout(6_000)
  await page.bringToFront()
  await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('visible')
  await other.close()
}

let hideable: HideableBrowser
/** The browser this test launched, if its launch succeeded; what afterEach closes. */
let launched: HideableBrowser | undefined

test.beforeEach(async () => {
  hideable = await launchHideableChromium()
  launched = hideable
  await hideable.page.goto(test.info().project.use.baseURL ?? '/')
  // The click is the user activation the export's AudioContext needs.
  await hideable.page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await captureDownloads(hideable.page)
})

// A launch that failed left nothing to close, and its own error is the one
// worth reading (#1111).
test.afterEach(async () => {
  await launched?.close()
  launched = undefined
})

test('a WebM exported with its tab hidden across a cut is as long as the timeline, and its picture keeps moving (#1073)', async () => {
  test.setTimeout(120_000)
  const { page } = hideable
  const total = await twoEntrySequence(page, false)

  await exportHiddenMidway(hideable, null)
  const { name, bytes } = await exportedFile(page)
  expect(name).toBe('sequence-export.webm')

  const scan = await scanExportedFrames(page, bytes, { centre: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } }, 0.5)
  // Before the fix: the timeline plus however long the tab stayed hidden
  // after the cut (#1073 measured 15.14 s for a 10 s timeline).
  expect(scan.duration).toBeGreaterThan(total - 0.5)
  expect(scan.duration).toBeLessThan(total + 0.5)

  // The hidden span is about 1 s → 7 s. Each sampled frame there must
  // differ from the one a second earlier. The sweep turns 50° a second, and
  // a frozen picture repeats one frame exactly.
  const distance = (a: number, b: number) => {
    const x = frameAt(scan, a).bands.centre
    const y = frameAt(scan, b).bands.centre
    return Math.abs(x.r - y.r) + Math.abs(x.g - y.g) + Math.abs(x.b - y.b)
  }
  for (const time of [2, 3, 4, 5, 6, 7]) {
    expect(distance(time - 1, time), `frames at ${time - 1} s and ${time} s`).toBeGreaterThan(20)
  }
})

test('an MP3 exported with its tab hidden across a cut keeps the second entry\'s sound in place (#1073)', async () => {
  test.setTimeout(120_000)
  const { page } = hideable
  await twoEntrySequence(page, true)

  await exportHiddenMidway(hideable, 'Audio only (MP3)')
  const { name, bytes } = await exportedFile(page)
  expect(name).toBe('sequence-export.mp3')

  // The tone runs through both entries. Before the fix the second entry
  // started only when the tab came back, about 7 s in, so 5 s → 7 s was
  // silent. An audio sink keeps the window's length either way, so the
  // sound at the cut is what tells.
  const peaks = await page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const context = new AudioContext()
    try {
      const buffer = await context.decodeAudioData(data.buffer)
      const samples = buffer.getChannelData(0)
      const peak = (from: number, to: number) => {
        let loudest = 0
        for (let i = Math.floor(from * buffer.sampleRate); i < Math.min(samples.length, to * buffer.sampleRate); i++) {
          loudest = Math.max(loudest, Math.abs(samples[i]))
        }
        return loudest
      }
      return { duration: buffer.duration, first: peak(2, 4.5), afterCut: peak(5.5, 6.8) }
    } finally {
      await context.close()
    }
  }, bytes.toString('base64'))
  expect(peaks.duration).toBeGreaterThan(9.5)
  expect(peaks.first).toBeGreaterThan(0.05)
  expect(peaks.afterCut).toBeGreaterThan(0.05)
})
