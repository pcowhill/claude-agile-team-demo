import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseView } from './clipMenu'
import { expectWithin } from './layout'
import { sineWav } from './sineWav'
import { showTimelineList } from './timelineListTab'
import { FRESH_PROFILE } from '../src/test/listLayout'

/**
 * Dragging clips from the Media library onto the graphical Timeline
 * (#1144, from the customer's #1135), with real pointer drags
 * (`page.mouse`), which Playwright turns into the browser's own drag and
 * drop in Chromium and Firefox. On a fresh profile, so the default
 * arrangement shows the library and the Timeline at once.
 */

test.use({ storageState: FRESH_PROFILE })

const CLIP = 'trim-clip.webm'
/** The same clip under another name, so the dropped one can be told apart. */
const DROPPED = 'dropped.webm'
const STILL = 'still.png'
const MUSIC = 'music.wav'

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const lane = (page: Page, name: string) => timeline(page).getByRole('list', { name: `${name} track`, exact: true })
const marker = (page: Page) => timeline(page).getByTestId('tt-media-drop-marker')
const library = (page: Page) => page.getByRole('region', { name: 'Media library' })
/** Undo by its chord: its button is in the Timeline List, a tab behind the Timeline here. */
const undo = async (page: Page) => {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('ControlOrMeta+z')
}

/** A plain grey still, 640×360. */
async function makeStill(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 360
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#888'
    ctx.fillRect(0, 0, 640, 360)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(base64, 'base64')
}

/** Four clips in the library, and the sequence: the clip, the still, the clip. */
async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  const clip = await readFile(join('e2e', 'fixtures', CLIP))
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: clip },
    { name: STILL, mimeType: 'image/png', buffer: await makeStill(page) },
    { name: DROPPED, mimeType: 'video/webm', buffer: clip },
    { name: MUSIC, mimeType: 'audio/wav', buffer: sineWav(2) },
  ])
  for (const name of [CLIP, STILL, CLIP]) await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
  await expect(lane(page, 'Video').locator('.tt-block')).toHaveCount(3)
}

/** The Video lane's blocks (name and edges), the ruler's scale and time zero's x, in one page read. */
async function read(page: Page) {
  return await page.evaluate(() => {
    const section = document.querySelector<HTMLElement>('section.track-timeline')!
    const lane = (name: string) => section.querySelector(`ol[aria-label="${name} track"]`)!
    const blocks = (name: string) =>
      Array.from(lane(name).querySelectorAll<HTMLElement>('.tt-block'), (block) => {
        const box = block.getBoundingClientRect()
        return { name: (block.getAttribute('aria-label') ?? '').split(',')[0], left: box.left, right: box.right }
      })
    const ticks = Array.from(section.querySelectorAll('.tt-tick'), (tick) => ({
      seconds: Number.parseFloat(tick.textContent ?? ''),
      x: tick.getBoundingClientRect().left,
    }))
    const first = ticks[0]
    const last = ticks[ticks.length - 1]
    return {
      video: blocks('Video'),
      audio: blocks('Audio'),
      overlays: blocks('Overlays'),
      pxPerSecond: (last.x - first.x) / (last.seconds - first.seconds),
      zeroX: first.x,
    }
  })
}

/** Presses on a library clip's name and moves to `to`, leaving the button down: the drag is over `to`. */
async function dragFromLibrary(page: Page, name: string, to: { x: number; y: number }) {
  const source = (await library(page).locator('.clip-name', { hasText: new RegExp(`^${name.replace('.', '\\.')}$`) }).boundingBox())!
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await page.mouse.move(to.x + 1, to.y, { steps: 2 })
  await page.mouse.move(to.x, to.y, { steps: 2 })
}

/** The vertical middle of a track's lane. */
async function laneMiddle(page: Page, name: string): Promise<number> {
  const box = (await lane(page, name).boundingBox())!
  return box.y + box.height / 2
}

test.describe('dragging clips from the Media library onto the Timeline (#1144)', () => {
  test('a video clip dropped between the 2nd and 3rd blocks becomes the 3rd entry, with a marker at that boundary', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    const before = await read(page)
    expect(before.video.map(({ name }) => name)).toEqual([CLIP, STILL, CLIP])
    // A little before the 2nd block's end: nearer that boundary than any other.
    const x = before.video[1].right - 4
    await dragFromLibrary(page, DROPPED, { x, y: await laneMiddle(page, 'Video') })

    // The marker stands at the boundary between the 2nd and 3rd blocks,
    // across the Video lane, inside the Timeline.
    await expect(marker(page)).toBeVisible()
    await expect(marker(page)).toHaveCount(1)
    const markerBox = (await marker(page).boundingBox())!
    expect(Math.abs(markerBox.x + markerBox.width / 2 - before.video[1].right), 'the marker at the 2nd block’s end').toBeLessThanOrEqual(1)
    await expectWithin(marker(page), lane(page, 'Video'), { axis: 'x', what: 'the drop marker' })
    const laneBox = (await lane(page, 'Video').boundingBox())!
    expect(markerBox.y, 'the marker reaches the lane’s top').toBeLessThanOrEqual(laneBox.y + 1)
    expect(markerBox.y + markerBox.height, 'and its bottom').toBeGreaterThanOrEqual(laneBox.y + laneBox.height - 1)
    await page.screenshot({ path: testInfo.outputPath('library-drop-marker.png') })

    await page.mouse.up()
    await expect(marker(page)).toHaveCount(0)
    await expect(lane(page, 'Video').locator('.tt-block')).toHaveCount(4)
    expect((await read(page)).video.map(({ name }) => name)).toEqual([CLIP, STILL, DROPPED, CLIP])
    // The Timeline List shows the same order.
    await showTimelineList(page)
    const rows = page
      .getByRole('region', { name: 'Timeline List', exact: true })
      .getByRole('list', { name: 'Sequence', exact: true })
      .locator(':scope > li')
    await expect(rows).toHaveCount(4)
    await expect(rows.nth(2)).toContainText(DROPPED)
    await expect(rows.nth(3)).toContainText(CLIP)
  })

  test('an audio clip dropped on the Audio track at about 4 s starts within 1 px of the drop point', async ({ page }) => {
    await setUp(page)
    const { pxPerSecond, zeroX } = await read(page)
    expect(pxPerSecond, 'the ruler’s scale').toBeGreaterThan(0)
    const x = zeroX + 4 * pxPerSecond
    await dragFromLibrary(page, MUSIC, { x, y: await laneMiddle(page, 'Audio') })
    await expect(marker(page)).toBeVisible()
    const markerBox = (await marker(page).boundingBox())!
    expect(Math.abs(markerBox.x + markerBox.width / 2 - x), 'the marker at the pointer').toBeLessThanOrEqual(1)
    await page.mouse.up()

    await expect(lane(page, 'Audio').locator('.tt-block')).toHaveCount(1)
    const after = await read(page)
    expect(after.audio[0].name).toBe(MUSIC)
    expect(Math.abs(after.audio[0].left - x), `the track's start, at ${after.pxPerSecond.toFixed(1)} px/s`).toBeLessThanOrEqual(1)
  })

  test('two selected clips dropped on the Video track land together, in library order, as one Undo step', async ({ page }) => {
    await setUp(page)
    await library(page).getByRole('checkbox', { name: `Select ${STILL}` }).check()
    await library(page).getByRole('checkbox', { name: `Select ${DROPPED}` }).check()
    const before = await read(page)
    // Dragged by the later of the two: both come, in the library's order.
    await dragFromLibrary(page, DROPPED, { x: before.video[0].left + 2, y: await laneMiddle(page, 'Video') })
    await expect(marker(page)).toBeVisible()
    await page.mouse.up()
    await expect(lane(page, 'Video').locator('.tt-block')).toHaveCount(5)
    expect((await read(page)).video.map(({ name }) => name)).toEqual([STILL, DROPPED, CLIP, STILL, CLIP])

    await undo(page)
    await expect(lane(page, 'Video').locator('.tt-block')).toHaveCount(3)
    expect((await read(page)).video.map(({ name }) => name)).toEqual([CLIP, STILL, CLIP])
  })

  test('an audio clip over the Video track shows no marker, and dropping it adds nothing', async ({ page }) => {
    await setUp(page)
    const before = await read(page)
    await dragFromLibrary(page, MUSIC, { x: before.video[1].right - 4, y: await laneMiddle(page, 'Video') })
    await expect(marker(page)).toHaveCount(0)
    await page.mouse.up()
    await expect(marker(page)).toHaveCount(0)
    const after = await read(page)
    expect(after.video.map(({ name }) => name)).toEqual([CLIP, STILL, CLIP])
    expect(after.audio).toEqual([])
    // Nothing was imported either: the page's drop-files target ignored the drag.
    await expect(library(page).locator('.clip-name')).toHaveCount(4)
    // The last edit is still the third Add: the drop recorded no step.
    await undo(page)
    await expect(lane(page, 'Video').locator('.tt-block')).toHaveCount(2)
  })

  test('in Thumbnails view a card dragged by its picture drops as the clip, not as an image file', async ({ page }) => {
    await setUp(page)
    await chooseView(page, 'Thumbnails')
    const picture = page.getByTestId('clip-card-thumbnail-2')
    await expect(picture).toBeVisible()
    // The cards are tall: the third is below the library's fold until scrolled to.
    await picture.scrollIntoViewIfNeeded()
    const from = (await picture.boundingBox())!
    const before = await read(page)
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    const to = { x: before.video[2].right - 4, y: await laneMiddle(page, 'Video') }
    await page.mouse.move(to.x, to.y, { steps: 12 })
    await page.mouse.move(to.x + 1, to.y, { steps: 2 })
    await expect(marker(page)).toBeVisible()
    await page.mouse.up()
    await expect(lane(page, 'Video').locator('.tt-block')).toHaveCount(4)
    expect((await read(page)).video.map(({ name }) => name)).toEqual([CLIP, STILL, CLIP, DROPPED])
    // The picture did not travel as a file for the page to import.
    await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(4)
  })

  test('a video clip dropped on the Overlays track starts at the drop point', async ({ page }) => {
    await setUp(page)
    const { pxPerSecond, zeroX } = await read(page)
    const x = zeroX + 2 * pxPerSecond
    await dragFromLibrary(page, DROPPED, { x, y: await laneMiddle(page, 'Overlays') })
    await expect(marker(page)).toBeVisible()
    await page.mouse.up()
    await expect(lane(page, 'Overlays').locator('.tt-block')).toHaveCount(1)
    const after = await read(page)
    expect(after.overlays[0].name).toBe(DROPPED)
    expect(Math.abs(after.overlays[0].left - x)).toBeLessThanOrEqual(1)
  })
})
