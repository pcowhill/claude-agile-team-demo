import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseEffect, chooseRowAction } from './timelineRowMenu'

/**
 * Export honors time remapping (#144): the exported file lasts the remapped
 * total — a speed segment stretches (or compresses) its portion, a pause
 * records as held frames. The per-frame schedule maths is unit-tested in
 * exportVideo.test.ts (advanceRemapReplay) and the mapping in remap.test.ts;
 * this proves the real recorded artifact carries the remapped timing, the
 * same way export.spec.ts proves trims.
 */

/** Records a real WebM in-browser so the export has decodable video. */
async function recordWebm(
  page: import('@playwright/test').Page,
  { withTone = false }: { withTone?: boolean } = {},
): Promise<Buffer> {
  const webmBase64 = await page.evaluate(async (withTone) => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const stream = canvas.captureStream(30)
    // A 440 Hz tone from the start (#611), as in export-audio-mix.spec.ts.
    let audio: AudioContext | null = null
    if (withTone) {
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
      mimeType: withTone ? 'video/webm;codecs=vp8,opus' : 'video/webm',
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
        ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (performance.now() - start > (withTone ? 2600 : 1500)) resolve()
        else requestAnimationFrame(draw)
      }
      draw()
    })
    recorder.stop()
    await stopped
    await audio?.close()
    const buffer = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()
    let binary = ''
    for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
    return btoa(binary)
  }, withTone)
  return Buffer.from(webmBase64, 'base64')
}

/** Import one recorded clip, add it to the timeline, and trim it to 1 s. */
async function addTrimmedEntry(page: import('@playwright/test').Page) {
  const webm = await recordWebm(page)
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'clip.webm', mimeType: 'video/webm', buffer: webm }])
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  const out = page.getByRole('spinbutton', {
    name: 'Trim out point of clip.webm at position 1 in seconds',
  })
  await out.fill('1')
  await out.blur()
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toContainText(
    'plays 1s of',
  )
}

/** Decodes an exported WebM and reports its duration. */
async function probeDuration(
  page: import('@playwright/test').Page,
  exported: Buffer,
): Promise<number> {
  return await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }))
    const video = document.createElement('video')
    return await new Promise<number>((resolve, reject) => {
      const settleIfKnown = () => {
        if (Number.isFinite(video.duration) && video.duration > 0) {
          resolve(video.duration)
          return true
        }
        return false
      }
      video.onerror = () => reject(new Error('exported file failed to decode'))
      video.onloadedmetadata = () => {
        if (settleIfKnown()) return
        // MediaRecorder WebMs may report Infinity until forced to scan.
        video.ondurationchange = () => settleIfKnown()
        video.currentTime = Number.MAX_SAFE_INTEGER
      }
      video.src = url
    })
  }, exported.toString('base64'))
}

async function exportSequence(page: import('@playwright/test').Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadPromise
  return await readFile(await download.path())
}

test('a speed segment stretches the exported file to the remapped total', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await addTrimmedEntry(page)

  // The default segment fills the free space: [0, 1] at 0.5× on the 1 s
  // entry, so the 1 s of source must record as ~2 s of output — a file that
  // ignored the remap would be ~1 s and fail the lower bound.
  await chooseEffect(page, 'clip.webm at position 1', 'Speed segment')
  await expect(page.getByTestId('timeline-total')).toHaveText('0:02')

  const exported = await exportSequence(page)
  expect(exported.byteLength).toBeGreaterThan(1000)
  const duration = await probeDuration(page, exported)
  expect(duration).toBeGreaterThan(2 * 0.7)
  expect(duration).toBeLessThan(2 + 1)
})

/** The loudest sample of the exported file's audio in a window, in seconds. */
async function peakBetween(
  page: import('@playwright/test').Page,
  media: Buffer,
  fromSeconds: number,
  toSeconds: number,
): Promise<number> {
  return await page.evaluate(
    async ({ base64, fromSeconds, toSeconds }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const context = new AudioContext()
      try {
        const buffer = await context.decodeAudioData(bytes.buffer)
        const samples = buffer.getChannelData(0)
        const end = Math.min(samples.length, Math.ceil(toSeconds * buffer.sampleRate))
        let peak = 0
        for (let index = Math.floor(fromSeconds * buffer.sampleRate); index < end; index++) {
          peak = Math.max(peak, Math.abs(samples[index]))
        }
        return peak
      } finally {
        await context.close()
      }
    },
    { base64: media.toString('base64'), fromSeconds, toSeconds },
  )
}

test('the clip keeps its sound around a speed segment and in it, and the segment keeps its length (#611)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  // A click first: the user activation an AudioContext needs.
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  const webm = await recordWebm(page, { withTone: true })
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'clip.webm', mimeType: 'video/webm', buffer: webm }])
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  const out = page.getByRole('spinbutton', {
    name: 'Trim out point of clip.webm at position 1 in seconds',
  })
  await out.fill('2')
  await out.blur()

  // [0, 1] at 0.5×, then 1 s at 1×: 2 s of output, then 1 s, 3 s in all.
  await chooseEffect(page, 'clip.webm at position 1', 'Speed segment')
  const end = page.getByRole('spinbutton', {
    name: 'Speed segment 1 end of clip.webm at position 1 in seconds',
  })
  await end.fill('1')
  await end.blur()
  await expect(page.getByTestId('timeline-total')).toHaveText('0:03')

  const exported = await exportSequence(page)
  const duration = await probeDuration(page, exported)
  expect(duration).toBeGreaterThan(3 * 0.8)
  expect(duration).toBeLessThan(3 + 1)

  // The 1× tail carries the clip's tone in every browser. In Firefox that
  // sound comes through the audio twin, because the replay is kept out of
  // the audio graph there so that its picture can play at 0.5×.
  expect(await peakBetween(page, exported, 2.3, 2.8), 'the 1× tail is audible').toBeGreaterThan(0.05)
  // And so does the slowed span (#1434). What it sounds like there is
  // export-speed-sound.spec.ts's to measure.
  expect(await peakBetween(page, exported, 0.4, 1.6), 'audible while slowed').toBeGreaterThan(0.05)
})

async function setField(page: import('@playwright/test').Page, field: string, value: number) {
  const input = page.getByRole('spinbutton', { name: field, exact: true })
  await input.fill(String(value))
  await input.blur()
}

const COLOURS = 'trim-colours.webm'

/** Adds the fixture to the timeline, trimmed, and returns what its row is called. */
async function addColours(page: import('@playwright/test').Page, inPoint: number, outPoint: number): Promise<string> {
  const position = `${COLOURS} at position 1`
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: COLOURS, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', COLOURS)) },
  ])
  await page.getByRole('button', { name: `Add ${COLOURS} to timeline` }).click()
  await setField(page, `Trim out point of ${position} in seconds`, outPoint)
  await setField(page, `Trim in point of ${position} in seconds`, inPoint)
  return position
}

/** Adds a Pause of half a second, `at` seconds into the clip. */
async function addPause(page: import('@playwright/test').Page, position: string, at: number) {
  await chooseEffect(page, position, 'Pause')
  await setField(page, `Pause 1 position of ${position} in seconds`, at)
  await setField(page, `Pause 1 hold of ${position} in seconds`, 0.5)
}

/**
 * A clip from 1.2 to 2 s, held for 0.5 s at 0.2 s into it. In binary
 * `(1.2 + 0.2) - 1.2` is under 0.2, so once the Pause was over the clip
 * stood before it again: in Firefox it was held for ever (#1489).
 */
async function addPauseAtRoundingEdge(page: import('@playwright/test').Page) {
  const position = await addColours(page, 1.2, 2)
  await addPause(page, position, 0.2)
}

test('a pause is held once in the exported file, whatever the In point (#1489)', async ({ page }) => {
  test.setTimeout(60_000)
  await addPauseAtRoundingEdge(page)
  const duration = await probeDuration(page, await exportSequence(page))
  // 0.8 s of the clip and the Pause: 1.3 s. Held twice it is 1.8 s.
  expect(duration).toBeGreaterThan(1.1)
  expect(duration).toBeLessThan(1.6)
})

test('a pause that a transition has held is not held again after it (#1494)', async ({ page }) => {
  test.setTimeout(60_000)
  await addColours(page, 0.2, 2.2)
  await chooseRowAction(page, `${COLOURS} at position 1`, 'Duplicate')
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  // Half a second into the second clip, so it is over as the 1 s crossfade is.
  await addPause(page, `${COLOURS} at position 2`, 0.5)
  await expect(page.getByRole('slider', { name: 'Seek within sequence' })).toHaveAttribute('max', '3.5')
  // The clip that comes in may stand up to 0.25 s off while the crossfade
  // lasts, and stood behind now and then. Here it always does, by 0.15 s.
  await page.evaluate(() => {
    const { get, set } = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    const seeked = new Set<HTMLMediaElement>()
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      configurable: true,
      get,
      set(this: HTMLMediaElement, time: number) {
        const comesIn = this instanceof HTMLVideoElement && !this.isConnected && !seeked.has(this) && seeked.add(this).size === 2
        if (comesIn) Object.assign(window, { cameInAt: time })
        set!.call(this, comesIn ? time - 0.15 : time)
      },
    })
  })
  const duration = await probeDuration(page, await exportSequence(page))
  expect(await page.evaluate(() => (window as unknown as { cameInAt: number }).cameInAt)).toBeCloseTo(0.2, 1)
  // Held twice it is 4 s and what the clip was behind.
  expect(duration).toBeGreaterThan(3.2)
  expect(duration).toBeLessThan(4)
})

test('the Preview holds a pause once and never steps back, whatever the In point (#1489)', async ({ page }) => {
  await addPauseAtRoundingEdge(page)
  const seek = page.getByRole('slider', { name: 'Seek within sequence' })
  await seek.evaluate((slider: HTMLInputElement) => {
    const seen: number[] = []
    Object.assign(window, { seen })
    const look = () => {
      requestAnimationFrame(look)
      seen.push(Number(slider.value))
    }
    look()
  })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(seek).toHaveValue('1.3', { timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible()
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen)
  expect(seen.length).toBeGreaterThan(20)
  expect(seen.filter((time, index) => index > 0 && time < seen[index - 1])).toEqual([])
})

test('a pause records as held frames for the configured duration', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await addTrimmedEntry(page)

  // A pause at 0 holding 1 s (the default placement on a fresh entry): the
  // 1 s entry exports as ~2 s. Set the position mid-entry so the export
  // crosses into the hold mid-playback — the crossing path, not just the
  // entry-opening path.
  await chooseEffect(page, 'clip.webm at position 1', 'Pause')
  const at = page.getByRole('spinbutton', {
    name: 'Pause 1 position of clip.webm at position 1 in seconds',
  })
  await at.fill('0.5')
  await at.blur()
  await expect(page.getByTestId('timeline-total')).toHaveText('0:02')

  const exported = await exportSequence(page)
  expect(exported.byteLength).toBeGreaterThan(1000)
  const duration = await probeDuration(page, exported)
  // A file that skipped the hold would be ~1 s and fail the lower bound.
  expect(duration).toBeGreaterThan(2 * 0.7)
  expect(duration).toBeLessThan(2 + 1)
})
