import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { openPicture } from './pictureDisclosure'
import { chooseRowAction } from './timelineRowMenu'

type Page = import('@playwright/test').Page

/**
 * The Preview's own layers that had no redactions (#1480): the still that a
 * transition brings in, and the blurred copy of a picture behind it. What a
 * saved frame and the export draw there is in `redaction-every-pixel.spec.ts`.
 */

/** A white PNG, with a black block over the middle of it, or none. */
async function whitePage(page: Page, block: boolean): Promise<Buffer> {
  const url = await page.evaluate((block) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const paint = canvas.getContext('2d')!
    paint.fillStyle = '#fff'
    paint.fillRect(0, 0, 1280, 720)
    paint.fillStyle = '#000'
    if (block) paint.fillRect(512, 288, 256, 144)
    return canvas.toDataURL()
  }, block)
  return Buffer.from(url.split(',')[1], 'base64')
}

/** The darkest channel in part of a picture, given as shares of it. */
async function darkest(page: Page, png: Buffer, part: { x: number; y: number; width: number; height: number }): Promise<number> {
  return await page.evaluate(async ({ base64, part }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(
      Math.round(canvas.width * part.x), Math.round(canvas.height * part.y),
      Math.round(canvas.width * part.width), Math.round(canvas.height * part.height),
    )
    let least = 255
    for (let at = 0; at < data.length; at++) if (at % 4 !== 3) least = Math.min(least, data[at])
    return least
  }, { base64: png.toString('base64'), part })
}

async function fill(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}

/** Covers the block with a Solid region, white and a little larger than it if not told. */
async function hideBlock(page: Page, position: string, colour = '#ffffff', { from, size } = { from: 36, size: 28 }) {
  await openPicture(page, position)
  await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  await page.getByRole('combobox', { name: `Redaction region 1 style of ${position}` }).selectOption('Solid')
  await page.getByLabel(`Redaction region 1 colour of ${position}`).fill(colour)
  for (const [side, percent] of Object.entries({ left: from, top: from, width: size, height: size })) {
    await fill(page, `Redaction region 1 ${side} of ${position} (percent)`, percent)
  }
}

/** Moves the playhead while paused, and waits until what that changed is on the screen. */
async function seekTo(page: Page, time: number) {
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(time))
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}

test('a still that a transition brings in has its redaction all the way through (#1480)', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('./')
  const name = 'page.png'
  const first = `${name} at position 1`
  await page.getByTestId('clip-file-input').setInputFiles([
    { name, mimeType: 'image/png', buffer: await whitePage(page, true) },
  ])
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  await hideBlock(page, first)
  await chooseRowAction(page, first, 'Duplicate')
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  const start = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max')) / 2 - 0.5
  const frame = page.getByTestId('preview-frame')
  // Within the frame's rounded corners and its border.
  const middle = { x: 0.2, y: 0.2, width: 0.6, height: 0.6 }
  for (const into of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    await seekTo(page, start + into)
    await expect(page.getByTestId('preview-image-incoming')).toBeVisible()
    expect(await darkest(page, await frame.screenshot(), middle), `${into} s into the transition`).toBeGreaterThanOrEqual(253)
  }

  // Played into, the redaction is there on the first frame that has the still.
  await seekTo(page, start - 0.3)
  await page.evaluate(() => {
    const read: { frames: number; bare: number } = { frames: 0, bare: 0 }
    Object.assign(window, { read })
    const incoming = () => document.querySelector('[data-testid="preview-image-incoming-card"]')
    // After everything that a frame of the page draws, and before the next.
    // An image that loads in between was not in that frame.
    const next = () => requestAnimationFrame(() => {
      const image = incoming()?.querySelector('img')
      const loaded = image?.complete === true && image.naturalWidth > 0
      setTimeout(() => {
        const card = incoming()
        if (!loaded || card === null || !card.contains(image)) return
        read.frames++
        const canvas = card.querySelector<HTMLCanvasElement>('canvas.preview-redactions')
        const alpha = canvas?.getContext('2d')?.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3] ?? 0
        if (alpha < 255) read.bare++
      })
      next()
    })
    next()
  })
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByTestId('preview-image-incoming')).toBeVisible()
  await expect(page.getByTestId('preview-image-incoming')).toHaveCount(0)
  const read = await page.evaluate(() => (window as unknown as { read: { frames: number; bare: number } }).read)
  expect(read.frames).toBeGreaterThan(10)
  expect(read.bare).toBe(0)
})

test('a still that a transition brings in is dimmed around its spotlight (#1480)', async ({ page }) => {
  await page.goto('./')
  const name = 'page.png'
  const first = `${name} at position 1`
  await page.getByTestId('clip-file-input').setInputFiles([
    { name, mimeType: 'image/png', buffer: await whitePage(page, false) },
  ])
  await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  await openPicture(page, first)
  await page.getByRole('button', { name: `Add a spotlight region on ${first}` }).click()
  await chooseRowAction(page, first, 'Duplicate')
  await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  const end = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max')) / 2 + 0.5
  // Beside the region, which is in the middle of the frame.
  const beside = async () =>
    darkest(page, await page.getByTestId('preview-frame').screenshot(), { x: 0.05, y: 0.3, width: 0.05, height: 0.4 })
  await seekTo(page, 0.5)
  await expect.poll(beside).toBeLessThan(200)
  const dimmed = await beside()
  // Nearly all of what shows here is the still that is coming in.
  await seekTo(page, end - 0.1)
  await expect(page.getByTestId('preview-image-incoming')).toBeVisible()
  expect(Math.abs((await beside()) - dimmed)).toBeLessThanOrEqual(6)
})

/**
 * The blurred copy behind a picture, as it is before CSS blurs it: for each
 * one in the Preview, the value furthest from `colour` in any channel.
 */
async function backdropsOff(page: Page, colour: [number, number, number]): Promise<number[]> {
  return await page.getByTestId('preview-backfill-blur').evaluateAll((canvases, colour) =>
    (canvases as HTMLCanvasElement[]).map((canvas) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      let most = 0
      for (let at = 0; at < data.length; at++) if (at % 4 !== 3) most = Math.max(most, Math.abs(data[at] - colour[at % 4]))
      return most
    }), colour)
}

for (const kind of ['a still', 'a video'] as const) {
  test(`the blurred copy behind ${kind} has its redactions too, on both sides of a transition (#1480)`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.goto('./')
    const name = kind === 'a still' ? 'page.png' : 'trim-colours.webm'
    await page.getByTestId('clip-file-input').setInputFiles([
      kind === 'a still'
        ? { name, mimeType: 'image/png', buffer: await whitePage(page, true) }
        : { name, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', name)) },
    ])
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
    const first = `${name} at position 1`
    if (kind === 'a still') await hideBlock(page, first)
    else {
      // Red until 2 s, and covered in white all over.
      await fill(page, `Trim out point of ${first} in seconds`, 2)
      await hideBlock(page, first, '#ffffff', { from: 0, size: 100 })
    }
    await page.getByRole('combobox', { name: `Background fill of ${first}` }).selectOption('blur')
    await chooseRowAction(page, first, 'Duplicate')
    await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
    const slider = page.getByRole('slider', { name: 'Seek within sequence' })
    const total = Number(await slider.getAttribute('max'))
    const white: [number, number, number] = [255, 255, 255]
    // A Solid's edges are mixed by the scaling down, never the block in it.
    const off = 6
    for (const [time, count] of [[0.5, 1], [total / 2, 2], [total - 0.5, 1]] as const) {
      await seekTo(page, time)
      await expect.poll(async () => {
        const backdrops = await backdropsOff(page, white)
        return backdrops.length === count && Math.max(...backdrops) <= off
      }, { message: `${time} s` }).toBe(true)
    }

    await seekTo(page, total / 2 - 1)
    await page.evaluate((off) => {
      const read = { frames: 0, bare: 0 }
      Object.assign(window, { read })
      const look = () => {
        for (const canvas of document.querySelectorAll<HTMLCanvasElement>('[data-testid="preview-backfill-blur"]')) {
          const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
          // Not painted yet: transparent.
          if (data[3] === 0) continue
          read.frames++
          if (data.some((value) => value < 255 - off)) read.bare++
        }
      }
      const next = () => requestAnimationFrame(() => { setTimeout(look); next() })
      next()
    }, off)
    // Measurement for #1524, not to be merged.
    await page.evaluate(() => {
      const log: { at: number; time: number; clocks: string; blurMs: number }[] = []
      Object.assign(window, { log })
      const slider = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
      const next = () => requestAnimationFrame((at) => {
        const clocks = [...document.querySelectorAll<HTMLVideoElement>('.preview-frame video')]
          .map((v) => `${v.currentTime.toFixed(2)}${v.paused ? 'p' : ''}${v.seeking ? 's' : ''}r${v.readyState}`).join(' ')
        log.push({ at, time: Number(slider.value), clocks, blurMs: 0 })
        next()
      })
      next()
    })
    const pressed = await page.evaluate(() => performance.now())
    const logged = async (how: string) => {
      const log = await page.evaluate(() => (window as unknown as { log: { at: number; time: number; clocks: string }[] }).log)
      const from = log.findIndex(({ at }) => at >= pressed)
      const frames = log.slice(from)
      const end = frames.findIndex(({ time }) => time > total / 2 + 0.8)
      const used = end < 0 ? frames : frames.slice(0, end + 1)
      const first = used.find(({ time }) => time > used[0].time)
      const gaps = used.slice(1).map((f, n) => ({ ms: Math.round(f.at - used[n].at), to: f.time, moved: +(f.time - used[n].time).toFixed(3), clocks: f.clocks }))
      const every: string[] = []
      for (const f of used) if (every.length * 250 <= f.at - pressed) every.push(`${f.time.toFixed(2)}[${f.clocks}]`)
      // For how long the playhead stood, wherever it did for 0.15 s and more.
      const stands: string[] = []
      for (let n = 0; n < used.length; ) {
        let m = n
        while (m + 1 < used.length && used[m + 1].time === used[n].time) m++
        const until = used[Math.min(m + 1, used.length - 1)].at
        if (until - used[n].at >= 150) stands.push(`${used[n].time.toFixed(2)} for ${Math.round(until - used[n].at)} ms [${used[m].clocks}]`)
        n = m + 1
      }
      console.log(`MEASURE ${kind} ${how}: passed the mark after ${end < 0 ? 'never' : Math.round(used[end].at - pressed)} ms, first moved after ${first ? Math.round(first.at - pressed) : 'never'} ms, ${used.length} frames, longest gaps ${JSON.stringify(gaps.sort((a, b) => b.ms - a.ms).slice(0, 4))}, stands ${JSON.stringify(stands)}, each 250 ms ${every.join(' ')}`)
    }
    await page.getByRole('button', { name: 'Play preview' }).click()
    try {
      const began = Date.now()
      const looks: string[] = []
      try {
        await expect.poll(async () => {
          const value = Number(await slider.inputValue())
          looks.push(`${value.toFixed(2)} at ${Date.now() - began}`)
          return value
        }).toBeGreaterThan(total / 2 + 0.8)
      } finally {
        console.log(`MEASURE ${kind} looks: ${looks.join(', ')}; over at ${Date.now() - began}`)
      }
    } catch (error) {
      await logged('FAILED')
      throw error
    }
    await logged('ok')
    const read = await page.evaluate(() => (window as unknown as { read: { frames: number; bare: number } }).read)
    expect(read.frames).toBeGreaterThan(20)
    expect(read.bare).toBe(0)
  })
}
