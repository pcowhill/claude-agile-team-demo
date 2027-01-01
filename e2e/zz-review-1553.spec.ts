import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'
import { openPicture } from './pictureDisclosure'
import { tonesWav } from './previewSound'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

type Page = import('@playwright/test').Page
const NAME = 'trim-colours.webm' // red to 2 s, green to 4 s, then blue

async function setField(page: Page, name: string, value: number) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(String(value))
  await field.blur()
}
async function begin(page: Page, clips: [number, number][], music = true) {
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: NAME, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', NAME)) },
    { name: 'music.wav', mimeType: 'audio/wav', buffer: tonesWav([440], 0.2, 12) },
  ])
  for (const [index, [from, to]] of clips.entries()) {
    await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
    await setField(page, `Trim out point of ${NAME} at position ${index + 1} in seconds`, to)
    await setField(page, `Trim in point of ${NAME} at position ${index + 1} in seconds`, from)
  }
  if (music) await page.getByRole('button', { name: 'Add music.wav to timeline' }).click()
}
const transition = (page: Page, before: number) =>
  page.getByRole('button', { name: `Add transition between position ${before} and ${before + 1}` }).click()

type Seen = { t: number; at: number; clock: number; music: number | null; green: number; r: number; b: number }
/** Each frame: the playhead, the clock of the clip on top, the music's, and the colours on show. */
async function watch(page: Page) {
  await page.evaluate(() => {
    const seen: unknown[] = []
    Object.assign(window, { seen })
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const look = () => {
      requestAnimationFrame(look)
      setTimeout(() => {
        const slider = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
        const music = document.querySelector('audio')
        let green = 0, red = 0, blue = 0, clock = -1
        for (const card of document.querySelectorAll('.preview-video:not(.preview-video-idle)')) {
          context.clearRect(0, 0, 1, 1)
          for (const drawn of card.querySelectorAll<HTMLVideoElement | HTMLCanvasElement>('video, canvas')) {
            const { visibility, opacity } = getComputedStyle(drawn)
            if (visibility === 'hidden' || opacity === '0') continue
            const video = drawn instanceof HTMLVideoElement
            if (video && !card.className.includes('incoming')) clock = drawn.currentTime
            const [width, height] = video ? [drawn.videoWidth, drawn.videoHeight] : [drawn.width, drawn.height]
            if (width > 0 && height > 0) context.drawImage(drawn, width * 0.45, height * 0.45, width * 0.1, height * 0.1, 0, 0, 1, 1)
          }
          const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
          if (a === 255) { green = Math.max(green, g); red = Math.max(red, r); blue = Math.max(blue, b) }
        }
        seen.push({ t: performance.now(), at: Number(slider.value), clock, music: music === null || music.paused ? null : music.currentTime, green, r: red, b: blue })
      })
    }
    look()
  })
}
const seenSoFar = (page: Page) => page.evaluate(() => (window as unknown as { seen: unknown[] }).seen) as Promise<Seen[]>
const back = (seen: Seen[]) => Math.max(0, ...seen.slice(1).map(({ at }, index) => seen[index].at - at))
const toEnd = async (page: Page) => {
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 30_000 })
}

for (const ms of [0, 300, 1300]) {
  test(`R redaction that ends where the transition does, seeks ${ms}`, async ({ page }) => {
    test.setTimeout(90_000)
    // The clip comes in on green, covered in black up to where it turns blue, which is where the transition ends.
    await begin(page, [[0.2, 1.9], [3, 5]], false)
    const position = `${NAME} at position 2`
    await openPicture(page, position)
    await page.getByRole('button', { name: `Add a redaction region on ${position}` }).click()
    await page.getByRole('combobox', { name: `Redaction region 1 style of ${position}` }).selectOption('Solid')
    await page.getByLabel(`Redaction region 1 colour of ${position}`).fill('#000000')
    for (const [side, percent] of Object.entries({ left: 0, top: 0, width: 100, height: 100 })) await setField(page, `Redaction region 1 ${side} of ${position} (percent)`, percent)
    await setField(page, `Redaction region 1 end of ${position} in seconds`, 4)
    await setField(page, `Redaction region 1 start of ${position} in seconds`, 2)
    await transition(page, 1)
    if (ms > 0) await holdSeeks(page, ms)
    await watch(page)
    await toEnd(page)
    const seen = await seenSoFar(page)
    console.log(`R ${ms}: green ${seen.filter(({ green }) => green > 40).length} of ${seen.length}, blue ${seen.filter(({ b }) => b > 120).length}, back ${back(seen).toFixed(2)}, ` +
      JSON.stringify(seen.filter(({ green }) => green > 40).slice(0, 4)))
    expect.soft(seen.filter(({ b }) => b > 120).length).toBeGreaterThan(5)
    expect(seen.filter(({ green }) => green > 40)).toEqual([])
  })

  test(`L loop with its mark-out where the transition ends, seeks ${ms}`, async ({ page }) => {
    test.setTimeout(90_000)
    await begin(page, [[0.2, 2], [0.2, 2.2]])
    await transition(page, 1)
    const slider = page.getByRole('slider', { name: 'Seek within sequence' })
    await slider.fill('0.3')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('i')
    await slider.fill('1.8')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('o')
    await page.getByRole('button', { name: 'Loop playback' }).click()
    if (ms > 0) await holdSeeks(page, ms)
    await watch(page)
    await page.getByRole('button', { name: 'Play preview' }).click()
    await page.waitForTimeout(ms === 0 ? 7000 : 14000)
    const seen = await seenSoFar(page)
    const wraps = seen.slice(1).flatMap((to, index) => (to.at < seen[index].at ? [{ from: seen[index].at, clock: seen[index].clock, to: to.at }] : []))
    console.log(`L ${ms}: ${JSON.stringify(wraps)}`)
    expect(wraps.length).toBeGreaterThan(1)
    for (const { from, to } of wraps) {
      expect.soft(from).toBeGreaterThan(1.7)
      expect.soft(to).toBeLessThan(0.45)
    }
  })

  test(`S a clip no longer than its transition, and then a slate, seeks ${ms}`, async ({ page }) => {
    test.setTimeout(90_000)
    for (const [length, second] of [[1, false], [1.01, true]] as const) {
      await begin(page, [[0.2, 2], [0.2, 0.2 + length]])
      await chooseFromAddMenu(page, ADD_SLATE)
      await transition(page, 1)
      if (second) await transition(page, 2)
      if (ms > 0) await holdSeeks(page, ms)
      await watch(page)
      await toEnd(page)
      const seen = await seenSoFar(page)
      const slate = seen.filter(({ at }) => at > 2.3 && at < 4)
      console.log(`S ${ms} ${length}: back ${back(seen).toFixed(2)}, music in the slate ${slate.filter(({ music }) => music !== null).length} of ${slate.length}, apart ${Math.max(0, ...slate.map(({ at, music }) => (music === null ? 0 : Math.abs(music - at)))).toFixed(2)}`)
      expect.soft(back(seen)).toBe(0)
      expect.soft(slate.filter(({ music }) => music === null).length).toBe(0)
    }
  })

  test(`V review speed 2 and a pause while the playhead stands, seeks ${ms}`, async ({ page }) => {
    test.setTimeout(90_000)
    await begin(page, [[0.2, 2.2], [0.2, 3.2]])
    await transition(page, 1)
    await page.getByRole('combobox', { name: 'Review speed' }).selectOption('2')
    if (ms > 0) await holdSeeks(page, ms)
    await watch(page)
    await toEnd(page)
    const fast = await seenSoFar(page)
    console.log(`V ${ms} 2x: back ${back(fast).toFixed(2)}, music apart late ${Math.max(0, ...fast.filter(({ at }) => at > 3 && at < 3.9).map(({ at, music }) => (music === null ? 9 : Math.abs(music - at)))).toFixed(2)}`)
    expect.soft(back(fast)).toBe(0)
    await page.getByRole('combobox', { name: 'Review speed' }).selectOption('1')
    await page.evaluate(() => {
      const seen = (window as unknown as { seen: { at: number }[] }).seen
      seen.length = 0
      const press = () => {
        const last = seen.at(-1)
        if (last !== undefined && last.at >= 2 && last.at < 2.1) document.querySelector<HTMLButtonElement>('button[aria-label="Pause preview"]')?.click()
        else requestAnimationFrame(press)
      }
      press()
    })
    const slider = page.getByRole('slider', { name: 'Seek within sequence' })
    await slider.fill('0')
    await page.evaluate(() => { (window as unknown as { seen: unknown[] }).seen.length = 0 })
    await page.getByRole('button', { name: 'Play preview' }).click()
    await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible({ timeout: 20_000 })
    await page.waitForTimeout(300)
    await toEnd(page)
    const seen = await seenSoFar(page)
    console.log(`V ${ms} pause: back ${back(seen).toFixed(2)}, last ${seen.at(-1)!.at}`)
    expect.soft(back(seen)).toBe(0)
  })
}
