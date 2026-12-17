import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * Clip thumbnails in the timeline (#193): a video entry gains a captured
 * still of its trimmed range's first frame through the real chain (object
 * URL → video decode → canvas → data URL), re-captures when the in-point
 * changes, an image entry shows the image itself, and a slate shows its
 * color swatch.
 */

/** Records a real WebM whose frames change color over time, so different
 * trim in-points yield visibly different captures. */
async function recordWebm(page: import('@playwright/test').Page): Promise<Buffer> {
  const webmBase64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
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
        // Sweep the hue fast so 0s and 1s frames are far apart in color.
        ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (performance.now() - start > 1500) resolve()
        else requestAnimationFrame(draw)
      }
      draw()
    })
    recorder.stop()
    await stopped
    const buffer = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()
    let binary = ''
    for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
    return btoa(binary)
  })
  return Buffer.from(webmBase64, 'base64')
}

/** A real PNG generated in the browser, decodable by the actual probe. */
async function makePng(page: import('@playwright/test').Page): Promise<Buffer> {
  const pngBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 48
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#0c6'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(pngBase64, 'base64')
}

/**
 * The mean colour of each image `src`, read in one page evaluation, as
 * "[r, g, b]" or a note saying why it could not be read. For a failure
 * message only (#1015), so it never throws.
 */
async function meanColours(page: import('@playwright/test').Page, srcs: (string | null)[]): Promise<string[]> {
  return page
    .evaluate(
      (sources) =>
        Promise.all(
          sources.map(async (source) => {
            if (!source) return 'no src'
            try {
              const image = new Image()
              image.src = source
              await image.decode()
              const canvas = document.createElement('canvas')
              canvas.width = image.naturalWidth
              canvas.height = image.naturalHeight
              const context = canvas.getContext('2d')!
              context.drawImage(image, 0, 0)
              const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
              const sums = [0, 0, 0]
              for (let index = 0; index < data.length; index += 4) {
                for (let channel = 0; channel < 3; channel++) sums[channel] += data[index + channel]
              }
              const pixels = data.length / 4
              return `[${sums.map((sum) => Math.round(sum / pixels)).join(', ')}]`
            } catch (error) {
              return `unreadable (${String(error)})`
            }
          }),
        ),
      srcs,
    )
    .catch((error: unknown) => srcs.map(() => `unreadable (${String(error)})`))
}

test('a video entry gains a captured thumbnail that re-captures on a new in-point', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles({
    name: 'clip.webm',
    mimeType: 'video/webm',
    buffer: await recordWebm(page),
  })
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()

  // The real capture chain lands a fixed-size JPEG data URL in the row.
  const thumbnail = page.getByTestId('timeline-entry-thumbnail-0')
  await expect(thumbnail).toBeVisible()
  const initialSrc = await thumbnail.getAttribute('src')
  expect(initialSrc).toMatch(/^data:image\/jpeg/)

  // Re-trimming the in-point re-captures: the recording sweeps its color,
  // so the 1s frame encodes to a different image than the 0s frame.
  const inPoint = page.getByRole('spinbutton', {
    name: 'Trim in point of clip.webm at position 1 in seconds',
  })
  await inPoint.fill('1')
  await inPoint.blur()
  await expect(thumbnail).toBeVisible()
  // The poll ends at 15 s, inside the 30 s test timeout, so a miss still
  // leaves time to describe both captures in the failure (#1015). That
  // flake was seen twice in full-suite CI runs and never on demand, and the
  // description is what tells its two causes apart: a black first capture
  // drew a frame that had not been presented (the #276 shape), and a
  // coloured one that never changed means the re-capture never landed.
  let retrimmedSrc: string | null = null
  try {
    await expect(async () => {
      retrimmedSrc = await thumbnail.getAttribute('src')
      expect(retrimmedSrc).toMatch(/^data:image\/jpeg/)
      expect(retrimmedSrc).not.toBe(initialSrc)
    }).toPass({ timeout: 15_000 })
  } catch (error) {
    const [initialColour, retrimmedColour] = await meanColours(page, [initialSrc, retrimmedSrc])
    throw new Error(
      `The thumbnail did not re-capture after the new in-point (#1015). ` +
        `First capture's mean RGB: ${initialColour}. ` +
        `Last src read: ${retrimmedSrc === initialSrc ? 'the first capture, unchanged' : `mean RGB ${retrimmedColour}`}. ` +
        `The recording starts red, about [217, 39, 39].\n\n${error instanceof Error ? error.message : String(error)}`,
    )
  }
})

test('a re-capture holds the thumbnail\'s place: the row and the timeline above it never move (#967)', async ({
  page,
}) => {
  await page.goto('./')
  const buffer = await readFile(join('e2e', 'fixtures', 'trim-clip.webm'))
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'trim-clip.webm', mimeType: 'video/webm', buffer }])
  await page.getByRole('button', { name: 'Add trim-clip.webm to timeline' }).click()
  await expect(page.getByTestId('timeline-entry-thumbnail-0')).toBeVisible()

  // Every frame from the re-trim until the new frame lands: the row's main
  // line height, the Undo button's top, and what the thumbnail's place holds.
  // While a capture ran, the row used to render no thumbnail at all: its
  // main line was 12px shorter until the frame landed, and the Undo button
  // moved under a click begun just before (#967, Firefox).
  //
  // Sampled on every DOM change as well as every frame (#1050), as
  // library-thumbnails.spec.ts does since #1053. The re-capture's pending
  // box lasted 20 to 49 ms over 30 loaded runs, and a per-frame sampler
  // alone saw no pending sample in 1 of them, which left the poll below
  // nothing to wait for. Swapping the image for the pending box is a DOM
  // change, so the observer always records it. `getBoundingClientRect`
  // forces layout, so a sample taken at a mutation measures what the next
  // paint shows.
  await page.evaluate(() => {
    const samples: { height: number; undoTop: number; holds: string }[] = []
    const sample = () => {
      const main = document.querySelector('.timeline-entry-main')!
      const undo = document.querySelector('[aria-label="Undo last timeline edit"]')!
      const holds = document.querySelector('[data-testid="timeline-entry-thumbnail-0"]')
        ? 'image'
        : document.querySelector('[data-testid="timeline-entry-thumbnail-0-pending"]')
          ? 'pending'
          : 'nothing'
      samples.push({ height: main.getBoundingClientRect().height, undoTop: undo.getBoundingClientRect().top, holds })
    }
    const everyFrame = () => {
      sample()
      requestAnimationFrame(everyFrame)
    }
    new MutationObserver(sample).observe(document.body, { subtree: true, childList: true })
    ;(window as unknown as { thumbnailSamples: typeof samples }).thumbnailSamples = samples
    everyFrame()
  })
  const inPoint = page.getByRole('spinbutton', { name: 'Trim in point of trim-clip.webm at position 1 in seconds' })
  await inPoint.fill('2')
  await inPoint.blur()

  // Read in one page read: the samples up to a frame that holds the image
  // again after one that did not, i.e. the re-capture has landed.
  type Sample = { height: number; undoTop: number; holds: string }
  const read = () =>
    page.evaluate(() => (window as unknown as { thumbnailSamples: Sample[] }).thumbnailSamples.slice())
  await expect
    .poll(async () => {
      const samples = await read()
      const away = samples.findIndex((sample) => sample.holds !== 'image')
      return away >= 0 && samples.slice(away).some((sample) => sample.holds === 'image')
    })
    .toBe(true)
  const samples = await read()
  const heights = samples.map((sample) => sample.height)
  const undoTops = samples.map((sample) => sample.undoTop)
  // Sub-pixel tolerance: the same box laid out twice can differ in the last
  // fraction of a pixel; the defect moved them by 12px.
  expect(Math.max(...heights) - Math.min(...heights), `row heights ${[...new Set(heights)].join(', ')}`).toBeLessThan(0.5)
  expect(Math.max(...undoTops) - Math.min(...undoTops), `Undo tops ${[...new Set(undoTops)].join(', ')}`).toBeLessThan(0.5)
  // The re-capture was seen in progress, held by the empty box.
  expect(samples.some((sample) => sample.holds === 'pending')).toBe(true)
})

test('image entries show the image itself; slates show their color swatch', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: await makePng(page),
  })
  await page.getByRole('button', { name: 'Add logo.png to timeline' }).click()
  await chooseFromAddMenu(page, ADD_SLATE)

  // The image thumbnail is the imported image, scaled — no capture step.
  const imageThumb = page.getByTestId('timeline-entry-thumbnail-0')
  await expect(imageThumb).toBeVisible()
  expect(await imageThumb.getAttribute('src')).toMatch(/^blob:/)

  // The slate's swatch carries the slate's color (default red).
  const swatch = page.getByTestId('timeline-entry-thumbnail-1')
  await expect(swatch).toHaveCSS('background-color', 'rgb(255, 0, 0)')
})

test('an overlay row gains a captured thumbnail too', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles({
    name: 'clip.webm',
    mimeType: 'video/webm',
    buffer: await recordWebm(page),
  })
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  await chooseClipAction(page, 'clip.webm', 'Add as overlay')

  const thumbnail = page.getByTestId('video-overlay-thumbnail-0')
  await expect(thumbnail).toBeVisible()
  expect(await thumbnail.getAttribute('src')).toMatch(/^data:image\/jpeg/)
})
