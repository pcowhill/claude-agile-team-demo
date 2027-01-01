import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { openPicture } from './pictureDisclosure'

/**
 * Save frame, the clip thumbnails and the Trim window's strip each load a
 * video of their own, seek it, draw it and let it go. Red for two seconds,
 * green for two, then blue.
 */
const COLOURS = 'trim-colours.webm'

// Firefox ran no animation frame any more, until the page was loaded again, after 3 to 76 frames saved like this.
test('the page goes on drawing, however many frames are saved (#1568)', async ({ page, browserName }) => {
  test.skip(browserName !== 'firefox', 'Chromium never stopped')
  test.setTimeout(180_000)
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles(join('e2e', 'fixtures', COLOURS))
  await page.getByRole('button', { name: `Add ${COLOURS} to timeline` }).click()
  await chooseClipAction(page, COLOURS, 'Add as overlay')
  // The Preview draws on every frame over a redaction. It took that, and two videos in the saved frame.
  for (const position of [`overlay ${COLOURS} at position 1`, `${COLOURS} at position 1`]) {
    await openPicture(page, position)
    await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
  }
  // The frames are saved but not downloaded, which takes longer and has no part in it.
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click
    Object.assign(window, { saved: 0 })
    HTMLAnchorElement.prototype.click = function () {
      if (this.download === '') click.call(this)
      else (window as unknown as { saved: number }).saved++
    }
  })
  const slider = page.getByRole('slider', { name: 'Seek within sequence' })
  for (let round = 0; round < 60; round++) {
    await slider.fill('0')
    await slider.fill(String(1 + (round % 10) / 10))
    await page.waitForTimeout(150)
    // Not Playwright's own click, which waits for animation frames.
    for (const button of [page.getByRole('button', { name: 'Frame', exact: true }), page.getByTestId('preview-save-frame')]) {
      await button.evaluate((element: HTMLElement) => element.click())
    }
    const goesOn = await page.evaluate(async (round) => {
      const within = (ms: number) => new Promise<false>((resolve) => setTimeout(() => resolve(false), ms))
      const until = performance.now() + 20_000
      while ((window as unknown as { saved: number }).saved <= round && performance.now() < until) await within(20)
      if ((window as unknown as { saved: number }).saved <= round) return 'not saved'
      const frames = new Promise<true>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))
      return await Promise.race([frames, within(5000)])
    }, round)
    expect(goesOn, `an animation frame after ${round + 1} saved frames`).toBe(true)
  }
})

// Firefox waits for no frame callback before it draws one (#1568).
for (const { what, rounds } of [
  { what: 'saved frames', rounds: 60 },
  { what: 'thumbnails', rounds: 60 },
  { what: 'strips of the Trim window', rounds: 20 },
] as const) {
  test(`${what} show the picture at their time, on a page that draws on every frame (#1568)`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    const video = (await readFile(join('e2e', 'fixtures', COLOURS))).toString('base64')
    const { wrong, read } = await page.evaluate(async ({ video, what, rounds }) => {
      const load = async (file: string) => await import(/* @vite-ignore */ new URL(`src/lib/${file}.ts`, document.baseURI).href)
      const { snapshotTimelineFrame } = (await load('frameSnapshot')) as typeof import('../src/lib/frameSnapshot')
      const { captureVideoThumbnail } = (await load('thumbnails')) as typeof import('../src/lib/thumbnails')
      const { captureTrimFrames } = (await load('trimFrames')) as typeof import('../src/lib/trimFrames')
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))

      const canvas = document.body.appendChild(document.createElement('canvas'))
      const context = canvas.getContext('2d')!
      let frames = 0
      const draw = () => {
        context.fillStyle = `rgb(${frames++ % 255}, 0, 0)`
        context.fillRect(0, 0, canvas.width, canvas.height)
        requestAnimationFrame(draw)
      }
      requestAnimationFrame(draw)

      /** The colours a quarter and three quarters across a picture, halfway down. */
      const colours = async (src: string | null) => {
        if (src === null) return ['none', 'none']
        const image = new Image()
        image.src = src
        await image.decode()
        const point = document.createElement('canvas')
        point.width = point.height = 1
        const pixel = point.getContext('2d', { willReadFrequently: true })!
        return [0.25, 0.75].map((x) => {
          pixel.drawImage(image, image.width * x, image.height / 2, 1, 1, 0, 0, 1, 1)
          const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data
          return r + g + b < 30 ? 'black' : r > g && r > b ? 'red' : g > b ? 'green' : 'blue'
        })
      }
      const wrong: string[] = []
      let read = 0
      const check = (colour: string, time: number) => {
        read++
        if (colour !== (time < 2 ? 'red' : time < 4 ? 'green' : 'blue')) wrong.push(`${colour} at ${time}`)
      }

      const clip = { id: 'a', clipId: 'c', name: 'clip', url, kind: 'video', duration: 6, inPoint: 0, outPoint: 6 }
      // In the middle of the right half, and three seconds of the file ahead of the clip.
      const overlay = { ...clip, kind: undefined, id: 'o', offset: 0, inPoint: 3, x: 0.5, y: 0.25, width: 0.5, height: 0.5 }
      const timeline = { entries: [clip], transitions: [], videoOverlays: [overlay] } as unknown as
        Parameters<typeof snapshotTimelineFrame>[0]
      for (let round = 0; round < rounds; round++) {
        const time = [0, 0.5, 1.5, 2.5][round % 4]
        if (what === 'saved frames') {
          const saved = URL.createObjectURL(await snapshotTimelineFrame(timeline, time))
          const [left, right] = await colours(saved)
          URL.revokeObjectURL(saved)
          check(left, time)
          check(right, time + 3)
        } else if (what === 'thumbnails') {
          const times = [time, time + 3]
          const made = await Promise.all(times.map((at) => captureVideoThumbnail(url, at)))
          for (const [index, src] of made.entries()) check((await colours(src))[0], times[index])
        } else {
          // Not at 0 s, where Chromium's is black now and then (#1619).
          const times = [0.5, 2.5, 1.5, 3.5, 5.5, 4.5]
          for (const strip of await Promise.all([captureTrimFrames(url, times), captureTrimFrames(url, times)])) {
            for (const [index, src] of strip.entries()) check((await colours(src))[0], times[index])
          }
        }
      }
      return { wrong, read }
    }, { video, what, rounds })
    expect(wrong, `of ${read} pictures`).toEqual([])
    expect(read).toBe(what === 'strips of the Trim window' ? 240 : 120)
  })
}
