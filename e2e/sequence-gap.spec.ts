import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { presentedExportedFrame } from './decodedFrame'
import { ADD_GAP, ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * Gaps in the sequence (#1147): Add ▾ → Gap puts a 2 s gap at the playhead.
 * The Timeline draws it as space between its neighbours' blocks, and the
 * Timeline List as a row with its length. The Preview and the export show
 * black there, and the export is silent. Delete closes it up again.
 *
 * The Timeline opens as a tab in front of the Timeline List (#1137), so it
 * is dragged onto the Media library's area first and both views are on
 * screen, as `timeline-split.spec.ts` does.
 */

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const list = (page: Page) => page.getByRole('region', { name: 'Timeline List', exact: true })
const seek = (page: Page) => page.getByRole('slider', { name: 'Seek within sequence' })
const videoBlocks = (page: Page) =>
  timeline(page).getByRole('list', { name: 'Video track', exact: true }).locator('.tt-block')
const sequenceRows = (page: Page) =>
  list(page).getByRole('list', { name: 'Sequence', exact: true }).locator(':scope > li')

async function setDuration(page: Page, position: string, seconds: string) {
  const field = page.getByRole('spinbutton', { name: `Duration of ${position} in seconds` })
  await field.fill(seconds)
  await field.blur()
  await expect(field).toHaveValue(seconds)
}

/** Moves the Preview's playhead to `seconds` by its seek bar. */
async function seekTo(page: Page, seconds: number) {
  await seek(page).fill(String(seconds))
  await expect.poll(async () => Number(await seek(page).inputValue())).toBeCloseTo(seconds, 2)
}

async function showTimeline(page: Page) {
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Timeline', exact: true }).click()
  await expect(timeline(page)).toBeVisible()
  const tab = (await page.getByRole('tab', { name: 'Timeline', exact: true }).boundingBox())!
  const library = (await page.locator('.panel-frame[data-panels="library"]').boundingBox())!
  await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
  await page.mouse.down()
  await page.mouse.move(library.x + library.width / 2, library.y + library.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(timeline(page)).toBeVisible()
  await expect(list(page)).toBeVisible()
}

/** Every Video block's left and right edge, and whether it is drawn as a gap, from one read. */
const edges = (blocks: Locator) =>
  blocks.evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect()
      return {
        left: box.left,
        right: box.right,
        gap: node.classList.contains('tt-block-gap'),
        background: getComputedStyle(node).backgroundColor,
      }
    }),
  )

test('Add ▾ → Gap leaves 2 s of space between two blocks, black in the Preview, and Delete closes it up (#1147)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  // Two 2 s slates, the second blue so the two read apart.
  await chooseFromAddMenu(page, ADD_SLATE)
  await setDuration(page, 'Color slate at position 1', '2')
  await chooseFromAddMenu(page, ADD_SLATE)
  await setDuration(page, 'Color slate at position 2', '2')
  await page.getByLabel('Color of Color slate at position 2').fill('#0033cc')
  await showTimeline(page)
  await expect(videoBlocks(page)).toHaveCount(2)

  // The playhead on the boundary between them: the gap goes between them.
  await seekTo(page, 2)
  await chooseFromAddMenu(page, ADD_GAP)
  await expect(sequenceRows(page)).toHaveCount(3)
  await expect(sequenceRows(page).nth(1)).toContainText('Gap')
  await expect(page.getByRole('spinbutton', { name: 'Duration of Gap at position 2 in seconds' })).toHaveValue('2')
  await expect(page.getByLabel('Color of Gap at position 2')).toHaveCount(0)
  await expect(page.getByTestId('timeline-total')).toHaveText('0:06')

  // The Timeline: 2 s of space between the slates' blocks, to 1 px. The
  // scale is read off the first slate, which is 2 s long.
  await expect(videoBlocks(page)).toHaveCount(3)
  await expect(videoBlocks(page).nth(1)).toHaveAttribute('aria-label', /^Gap, gap, /)
  const [first, gap, last] = await edges(videoBlocks(page))
  const pxPerSecond = (first.right - first.left) / 2
  expect(pxPerSecond, 'the blocks are drawn at a readable scale').toBeGreaterThan(5)
  const space = last.left - first.right
  expect(Math.abs(space - 2 * pxPerSecond), `2 s of space: ${JSON.stringify({ first, gap, last, pxPerSecond })}`).toBeLessThanOrEqual(1)
  expect(Math.abs(gap.left - first.right)).toBeLessThanOrEqual(1)
  expect(Math.abs(gap.right - last.left)).toBeLessThanOrEqual(1)
  expect(gap.gap).toBe(true)
  expect(gap.background, 'a gap is drawn as space, not filled').toBe('rgba(0, 0, 0, 0)')
  expect(first.gap || last.gap).toBe(false)

  // The Preview: black in the gap, between the red and the blue slate.
  await seekTo(page, 3)
  await expect(page.getByTestId('preview-now-playing')).toContainText('Gap')
  await expect(page.getByTestId('preview-slate')).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  await seekTo(page, 1)
  await expect(page.getByTestId('preview-slate')).toHaveCSS('background-color', 'rgb(255, 0, 0)')
  await seekTo(page, 5)
  await expect(page.getByTestId('preview-slate')).toHaveCSS('background-color', 'rgb(0, 51, 204)')

  // Select the gap and press Delete: the sequence closes up.
  await videoBlocks(page).nth(1).click()
  await page.keyboard.press('Delete')
  await expect(sequenceRows(page)).toHaveCount(2)
  await expect(videoBlocks(page)).toHaveCount(2)
  await expect(page.getByTestId('timeline-total')).toHaveText('0:04')
  const [before, after] = await edges(videoBlocks(page))
  expect(Math.abs(after.left - before.right), 'the slates touch again').toBeLessThanOrEqual(1)

  // One Undo puts the gap back; its row's ✕ removes it too.
  await page.keyboard.press('Control+z')
  await expect(sequenceRows(page)).toHaveCount(3)
  await page.getByRole('button', { name: 'Remove Gap at position 2 from timeline' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
  await expect(sequenceRows(page)).toHaveCount(2)
  await expect(page.getByTestId('timeline-total')).toHaveText('0:04')
})

/** Records a blue WebM with a 440 Hz tone, as `export-audio-mix.spec.ts` does. */
async function recordTonedWebm(page: Page, durationMs: number): Promise<Buffer> {
  const webmBase64 = await page.evaluate(async (durationMs) => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const stream = canvas.captureStream(30)
    const audio = new AudioContext()
    if (audio.state === 'suspended') await audio.resume()
    if (audio.state !== 'running') throw new Error(`AudioContext did not start (state: ${audio.state})`)
    const destination = audio.createMediaStreamDestination()
    const gain = audio.createGain()
    gain.gain.value = 0.5
    const oscillator = audio.createOscillator()
    oscillator.frequency.value = 440
    oscillator.connect(gain)
    gain.connect(destination)
    oscillator.start()
    stream.addTrack(destination.stream.getAudioTracks()[0])
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' })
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
        ctx.fillStyle = '#0033cc'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (performance.now() - start > durationMs) resolve()
        else requestAnimationFrame(draw)
      }
      draw()
    })
    recorder.stop()
    await stopped
    await audio.close()
    const buffer = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()
    let binary = ''
    for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
    return btoa(binary)
  }, durationMs)
  return Buffer.from(webmBase64, 'base64')
}

/** The loudest sample of the file's audio in `[from, to)` seconds, and its duration. */
async function audioPeak(page: Page, media: Buffer, from: number, to: number) {
  return await page.evaluate(
    async ({ base64, from, to }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const context = new AudioContext()
      try {
        const buffer = await context.decodeAudioData(bytes.buffer)
        const samples = buffer.getChannelData(0)
        let peak = 0
        for (let index = Math.floor(from * buffer.sampleRate); index < Math.min(samples.length, Math.ceil(to * buffer.sampleRate)); index++) {
          peak = Math.max(peak, Math.abs(samples[index]))
        }
        return { peak, duration: buffer.duration }
      } finally {
        await context.close()
      }
    },
    { base64: media.toString('base64'), from, to },
  )
}

/** The mean luminance (Rec. 601, 0 to 255) of a presented frame of the export, and its centre colour. */
async function frameAt(page: Page, exported: Buffer, fromEndSeconds: number) {
  const frame = await presentedExportedFrame(page, exported, { fromEndSeconds })
  return await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let sum = 0
    for (let index = 0; index < data.length; index += 4) {
      sum += 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]
    }
    const centre = ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data
    return { luminance: sum / (data.length / 4), centre: [centre[0], centre[1], centre[2]] }
  }, frame.png.toString('base64'))
}

/** Under this mean luminance a frame is black: a VP8 black frame reads 0 to a few. */
const BLACK_LUMINANCE = 16
/** Loud enough to be the tone; comfortably above codec noise in silence (`export-audio-mix.spec.ts`). */
const AUDIBLE_PEAK = 0.05
const SILENT_PEAK = 0.01

test('the export is black and silent in the gap, between a toned clip and a red slate (#1147)', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  // The click gives the page the user activation an AudioContext needs.
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  const webm = await recordTonedWebm(page, 2400)
  await page.getByTestId('clip-file-input').setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: webm })
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  const out = page.getByRole('spinbutton', { name: 'Trim out point of clip.webm at position 1 in seconds' })
  await out.fill('2')
  await out.blur()
  await expect(out).toHaveValue('2')
  await chooseFromAddMenu(page, ADD_SLATE)
  await setDuration(page, 'Color slate at position 2', '2')

  // At the boundary: clip 0–2 s, gap 2–4 s, red slate 4–6 s.
  await seekTo(page, 2)
  await chooseFromAddMenu(page, ADD_GAP)
  await expect(sequenceRows(page)).toHaveCount(3)
  await expect(sequenceRows(page).nth(1)).toContainText('Gap')
  await expect(page.getByTestId('timeline-total')).toHaveText('0:06')

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exported = await readFile((await (await downloadPromise).path())!)

  // Measured from the file's end, as the export specs do: the slate is the
  // last 2 s, the gap the 2 s before it, so its middle is 3 s from the end.
  const slate = await frameAt(page, exported, 1)
  expect(slate.centre[0], `the slate is red: ${JSON.stringify(slate)}`).toBeGreaterThan(150)
  const gap = await frameAt(page, exported, 3)
  expect(gap.luminance, `the gap is black: ${JSON.stringify(gap)}`).toBeLessThan(BLACK_LUMINANCE)
  const clip = await frameAt(page, exported, 5)
  expect(clip.centre[2], `the clip is blue: ${JSON.stringify(clip)}`).toBeGreaterThan(120)

  // The audio: the tone in the clip, silence in the gap. The gap's window
  // keeps 0.3 s clear of each edge, for the codec's frame and the fade the
  // recorder's start leaves.
  const { duration } = await audioPeak(page, exported, 0, 0)
  const inGap = await audioPeak(page, exported, duration - 3.7, duration - 2.3)
  const inClip = await audioPeak(page, exported, duration - 5.7, duration - 4.3)
  expect(inClip.peak, `the clip's tone is in the export: ${JSON.stringify({ duration, inClip })}`).toBeGreaterThan(AUDIBLE_PEAK)
  expect(inGap.peak, `the gap is silent: ${JSON.stringify({ duration, inGap })}`).toBeLessThan(SILENT_PEAK)
})
