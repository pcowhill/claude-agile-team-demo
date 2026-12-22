import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * The GIF export plugin, end to end (#198): enable the plugin through the
 * manager (the real lazy chunk, gifenc included, fetched over the dev
 * server), export a short slate-based timeline as Animated GIF, and verify
 * the downloaded bytes are a plausible animated GIF — GIF89a header, capped
 * logical-screen dimensions, several image frames, and delays that add up
 * to the video's length.
 */

/** Counts a GIF's image frames and reads its header facts by walking the
 * real block structure — sub-block chains and all — rather than grepping
 * bytes that could occur inside LZW data. */
function parseGif(bytes: Buffer): {
  signature: string
  width: number
  height: number
  frames: number
  /** Each Graphic Control Extension's delay, one per frame, in centiseconds. */
  delaysCs: number[]
  trailer: boolean
} {
  const signature = bytes.subarray(0, 6).toString('latin1')
  const width = bytes.readUInt16LE(6)
  const height = bytes.readUInt16LE(8)
  const packed = bytes[10]
  let offset = 13
  if (packed & 0x80) offset += 3 * 2 ** ((packed & 0x07) + 1) // global color table
  let frames = 0
  const delaysCs: number[] = []
  let trailer = false
  const skipSubBlocks = () => {
    for (;;) {
      const size = bytes[offset]
      offset += 1
      if (size === 0) return
      offset += size
    }
  }
  while (offset < bytes.length) {
    const block = bytes[offset]
    if (block === 0x3b) {
      trailer = true
      break
    }
    if (block === 0x21) {
      const label = bytes[offset + 1]
      // GCE: introducer, label, size(4), packed, delay lo, delay hi ...
      if (label === 0xf9) delaysCs.push(bytes.readUInt16LE(offset + 4))
      offset += 2
      skipSubBlocks()
    } else if (block === 0x2c) {
      frames += 1
      const localPacked = bytes[offset + 9]
      offset += 10
      if (localPacked & 0x80) offset += 3 * 2 ** ((localPacked & 0x07) + 1)
      offset += 1 // LZW minimum code size
      skipSubBlocks()
    } else {
      break // unknown block: stop rather than loop forever
    }
  }
  return { signature, width, height, frames, delaysCs, trailer }
}

/**
 * The GIF lasts exactly the 2 s of video it was made from (#1358): a tick
 * the real-time pipeline skipped holds the frame before it, so every delay
 * is a whole number of 10 cs ticks and together they are 20 of them.
 */
function expectTwoSeconds(gif: ReturnType<typeof parseGif>) {
  expect(gif.delaysCs).toHaveLength(gif.frames)
  for (const delay of gif.delaysCs) {
    expect(delay).toBeGreaterThan(0)
    expect(delay % 10).toBe(0)
  }
  expect(gif.delaysCs.reduce((sum, delay) => sum + delay, 0)).toBe(200)
}

test('the enabled GIF plugin exports a slate timeline as a plausible animated GIF', async ({
  page,
}) => {
  await page.goto('./')

  // Enable the plugin: the manager fetches the real chunk and activates it.
  await chooseFromFileMenu(page, 'Plugins…')
  await page.getByRole('button', { name: 'Enable GIF export' }).click()
  await expect(page.getByRole('button', { name: 'Disable GIF export' })).toBeVisible()
  await page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close' }).click()

  // A two-slate sequence (red then blue, 1 s each): deterministic frames
  // with a scene change, so per-frame palettes genuinely differ.
  await chooseFromAddMenu(page, ADD_SLATE)
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration1 = page.getByRole('spinbutton', {
    name: 'Duration of Color slate at position 1 in seconds',
  })
  await duration1.fill('1')
  await duration1.blur()
  const duration2 = page.getByRole('spinbutton', {
    name: 'Duration of Color slate at position 2 in seconds',
  })
  await duration2.fill('1')
  await duration2.blur()
  await page.getByLabel('Color of Color slate at position 2').fill('#0000ff')

  // Export as Animated GIF; the format states its limits right there.
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('radio', { name: 'Animated GIF' }).check()
  await expect(page.getByText(/soundless and sample at 10 fps/)).toBeVisible()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('sequence-export.gif')

  const bytes = await readFile((await download.path()) as string)
  const gif = parseGif(bytes)
  expect(gif.signature).toBe('GIF89a')
  // The slate-only timeline composes at the fallback frame; whatever that
  // is, the plugin's dimension cap bounds the GIF.
  expect(Math.max(gif.width, gif.height)).toBeLessThanOrEqual(480)
  expect(Math.min(gif.width, gif.height)).toBeGreaterThan(0)
  // 2 s at 10 fps is 20 frames; real-time capture can skip a few, but a GIF
  // that ignored the animation would have 1.
  expect(gif.frames).toBeGreaterThanOrEqual(10)
  expect(gif.frames).toBeLessThanOrEqual(20)
  expectTwoSeconds(gif)
  expect(gif.trailer).toBe(true)

  // The canvas preset flows into the GIF too (#274): the plugin encodes
  // whatever frame the shared pipeline composes, so fixing the canvas to
  // 9:16 reshapes the slate timeline's fallback frame to 648×1152, which the
  // plugin's own dimension cap scales to exactly 270×480 (gifOutputSize).
  // This time the page is busy for 150 ms at a time, longer than a tick, so
  // ticks are skipped: the GIF has fewer frames, and lasts as long (#1358).
  await page.getByRole('combobox', { name: 'Canvas aspect' }).selectOption('9:16')
  const presetDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('radio', { name: 'Animated GIF' }).check()
  await page.evaluate(() => {
    const stall = () => {
      const start = performance.now()
      while (performance.now() - start < 150);
      setTimeout(stall, 40)
    }
    setTimeout(stall, 200)
  })
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const presetGif = parseGif(await readFile((await (await presetDownload).path()) as string))
  expect(presetGif.signature).toBe('GIF89a')
  expect(presetGif.width).toBe(270)
  expect(presetGif.height).toBe(480)
  expect(presetGif.frames).toBeGreaterThan(1)
  expect(presetGif.frames).toBeLessThan(20)
  expectTwoSeconds(presetGif)
})

for (const mode of ['timer', 'frame', 'alternate'] as const) {
  test(`probe ${mode}`, async ({ page }) => {
    await page.goto('./')
    await chooseFromFileMenu(page, 'Plugins…')
    await page.getByRole('button', { name: 'Enable GIF export' }).click()
    await expect(page.getByRole('button', { name: 'Disable GIF export' })).toBeVisible()
    await page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close' }).click()
    await chooseFromAddMenu(page, ADD_SLATE)
    const duration = page.getByRole('spinbutton', { name: 'Duration of Color slate at position 1 in seconds' })
    await duration.fill('2')
    await duration.blur()
    await page.getByRole('combobox', { name: 'Canvas aspect' }).selectOption('9:16')
    const downloaded = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('radio', { name: 'Animated GIF' }).check()
    await page.evaluate((how) => {
      const t0 = performance.now()
      const log = { stalls: [] as number[], frames: [] as number[], click: 0, saved: 0 }
      ;(window as unknown as { probe: typeof log }).probe = log
      const now = () => Math.round(performance.now() - t0)
      const busy = () => {
        log.stalls.push(now())
        const start = performance.now()
        while (performance.now() - start < 150);
      }
      const watch = () => {
        log.frames.push(now())
        requestAnimationFrame(watch)
      }
      requestAnimationFrame(watch)
      document.addEventListener('click', (event) => {
        if ((event.target as HTMLElement).textContent === 'Export') log.click = now()
        if ((event.target as HTMLElement).tagName === 'A') log.saved = now()
      }, true)
      if (how === 'timer') {
        const stall = () => {
          busy()
          setTimeout(stall, 40)
        }
        setTimeout(stall, 200)
      } else {
        let n = 0
        const stall = () => {
          if (how === 'frame' || n++ % 2 === 0) busy()
          requestAnimationFrame(stall)
        }
        requestAnimationFrame(stall)
      }
    }, mode)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const gif = parseGif(await readFile((await (await downloaded).path()) as string))
    const log = await page.evaluate(() => (window as unknown as { probe: { stalls: number[]; frames: number[]; click: number; saved: number } }).probe)
    const gaps = log.frames.slice(1).map((at, index) => at - log.frames[index])
    const during = log.stalls.filter((at) => at > log.click)
    console.log(`PROBE ${JSON.stringify({ mode, frames: gif.frames, cs: gif.delaysCs.reduce((a, b) => a + b, 0), click: log.click, saved: log.saved, stalls: log.stalls.slice(0, 40), stallsAfterClick: during.length, maxGap: Math.max(...gaps), rafs: log.frames.length, medianGap: gaps.toSorted((a, b) => a - b)[Math.floor(gaps.length / 2)] })}`)
    if (gif.frames >= 20) console.log('PROBE-20 rafs', mode, log.frames.join(','))
  })
}
