import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { dragDivider } from './panelDividers'
import { sineWav } from './sineWav'
import { ADD_SHAPES, ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

/**
 * The graphical Timeline panel (#1137, step 2 of #1135; ADR 0009), on a
 * populated project, as the issue's criteria ask: four sequence entries
 * (a clip, a still, a slate and the clip again) with a transition, two
 * audio tracks, two overlapping text overlays, a video overlay and a shape
 * group.
 *
 * Each geometry check compares two things the panel draws by different
 * routes: a block's box against the ruler's ticks, which give the panel's
 * px per second and its time zero. The times a block covers are read from
 * its accessible name, and those are checked against the Timeline List's
 * own numbers (the sequence's total, the transition's duration).
 */

const CLIP = 'trim-clip.webm'

const region = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })

async function makePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgb(205, 120, 0)'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'))
    let binary = ''
    for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte)
    return btoa(binary)
  })
  return Buffer.from(base64, 'base64')
}

async function populate(page: Page) {
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
    { name: 'picture.png', mimeType: 'image/png', buffer: await makePng(page) },
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(4) },
  ])
  const list = page.getByRole('region', { name: 'Timeline List' })
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: 'Add picture.png to timeline' }).click()
  await chooseFromAddMenu(page, ADD_SLATE)
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: 'Add transition between position 2 and 3' }).click()
  await expect(list.getByRole('spinbutton', { name: 'Transition duration between position 2 and 3 in seconds' })).toBeVisible()
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
  await chooseClipAction(page, CLIP, 'Add as overlay')
  await chooseFromAddMenu(page, ADD_TEXT)
  await chooseFromAddMenu(page, ADD_TEXT)
  await chooseFromAddMenu(page, ADD_SHAPES)
  await expect(list.getByRole('button', { name: /^More actions for text overlay at position 2/ })).toBeVisible()
}

async function openTimeline(page: Page) {
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Timeline', exact: true }).click()
  await expect(region(page)).toBeVisible()
}

interface Box {
  label: string
  left: number
  right: number
  top: number
  bottom: number
}

interface Geometry {
  /** The ruler's ticks: each label's seconds and its line's x. */
  ticks: { seconds: number; x: number }[]
  lanes: { name: string; blocks: Box[]; transitions: Box[] }[]
}

/** Everything the checks measure, in one page read, so it comes from one render. */
async function geometry(page: Page): Promise<Geometry> {
  return await region(page).evaluate((section) => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect()
      return {
        label: element.getAttribute('aria-label') ?? '',
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      }
    }
    return {
      ticks: Array.from(section.querySelectorAll('.tt-tick'), (tick) => ({
        seconds: Number.parseFloat(tick.textContent ?? ''),
        x: tick.getBoundingClientRect().left,
      })),
      lanes: Array.from(section.querySelectorAll('.tt-lane'), (lane) => ({
        name: lane.getAttribute('aria-label') ?? '',
        blocks: Array.from(lane.querySelectorAll('.tt-block'), box),
        transitions: Array.from(lane.querySelectorAll('.tt-transition'), box),
      })),
    }
  })
}

/** The start and end a block's name gives, in seconds (the default Time fields format). */
function span(label: string): { start: number; end: number } {
  const match = /([\d.]+)s to ([\d.]+)s$/.exec(label)
  if (match === null) throw new Error(`no times in "${label}"`)
  return { start: Number(match[1]), end: Number(match[2]) }
}

/** px per second and the x of time zero, from the ruler's first and last ticks. */
function scale(geo: Geometry): { pxPerSecond: number; zeroX: number } {
  expect(geo.ticks.length, 'the ruler has ticks to measure by').toBeGreaterThanOrEqual(2)
  const first = geo.ticks[0]
  const last = geo.ticks[geo.ticks.length - 1]
  expect(first.seconds).toBe(0)
  return { pxPerSecond: (last.x - first.x) / (last.seconds - first.seconds), zeroX: first.x }
}

function lane(geo: Geometry, name: string) {
  const found = geo.lanes.find((each) => each.name === name)
  if (found === undefined) throw new Error(`no lane "${name}" in ${geo.lanes.map((each) => each.name).join(' / ')}`)
  return found
}

/** Each block's left edge and width match its start and duration at the ruler's scale, within 1 px. */
function expectBlocksOnScale(geo: Geometry, where: string) {
  const { pxPerSecond, zeroX } = scale(geo)
  for (const { name, blocks } of geo.lanes) {
    for (const block of blocks) {
      const { start, end } = span(block.label)
      expect(Math.abs(block.left - (zeroX + start * pxPerSecond)), `${block.label}'s left edge, ${name}, ${where}`).toBeLessThanOrEqual(1)
      expect(
        Math.abs(block.right - block.left - (end - start) * pxPerSecond),
        `${block.label}'s width, ${name}, ${where}`,
      ).toBeLessThanOrEqual(1)
    }
  }
}

test.describe('the graphical Timeline panel (#1137)', () => {
  test('draws the project on tracks: the sequence end to end, overlaps on lanes, to scale at two zooms', async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('./')
    await populate(page)
    // The transition's duration as the Timeline List gives it, read before
    // the Timeline comes in front of the List and hides it.
    const transitionSeconds = Number(
      await page.getByRole('spinbutton', { name: 'Transition duration between position 2 and 3 in seconds' }).inputValue(),
    )
    expect(transitionSeconds).toBeGreaterThan(0)
    await openTimeline(page)
    // It opened as a tab in front of the Timeline List, in the same frame.
    const frame = page.locator('.panel-frame[data-panels="timeline tracks"]')
    await expect(frame.getByRole('tab', { name: 'Timeline', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(frame.getByRole('tab', { name: 'Timeline List' })).toHaveAttribute('aria-selected', 'false')

    const video = region(page).getByRole('list', { name: 'Video track' })
    await expect(video.locator('.tt-block')).toHaveCount(4)
    await expect(video.locator('.tt-transition')).toHaveCount(1)

    const geo = await geometry(page)
    const { pxPerSecond } = scale(geo)

    // The Video track's times agree with the Timeline List's: the last block
    // ends at the sequence's total (the seek slider's max), and the overlap
    // is the transition's duration.
    const blocks = lane(geo, 'Video track').blocks
    const total = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
    expect(span(blocks[3].label).end).toBeCloseTo(total, 2)

    // Criterion 1: consecutive blocks touch, less the transition's overlap.
    for (let index = 1; index < blocks.length; index += 1) {
      const overlap = index === 2 ? transitionSeconds * pxPerSecond : 0
      expect(
        Math.abs(blocks[index].left - (blocks[index - 1].right - overlap)),
        `block ${index + 1}'s left edge against block ${index}'s right edge`,
      ).toBeLessThanOrEqual(1)
    }
    const transition = lane(geo, 'Video track').transitions[0]
    expect(Math.abs(transition.left - blocks[2].left)).toBeLessThanOrEqual(1)
    expect(Math.abs(transition.right - blocks[1].right)).toBeLessThanOrEqual(1)

    // Criterion 2, at Fit.
    expectBlocksOnScale(geo, 'at Fit')

    // Criterion 3: the two texts overlap in time, so they sit on two lanes,
    // and neither block's box overlaps the other's.
    const textLanes = geo.lanes.filter((each) => each.name.startsWith('Text track'))
    expect(textLanes.map((each) => each.name)).toEqual(['Text track, lane 1', 'Text track, lane 2'])
    const [first, second] = textLanes.map((each) => each.blocks[0])
    const timesOverlap = span(first.label).start < span(second.label).end && span(second.label).start < span(first.label).end
    expect(timesOverlap, 'the two texts play at the same time').toBe(true)
    const boxesOverlap =
      first.left < second.right && second.left < first.right && first.top < second.bottom && second.top < first.bottom
    expect(boxesOverlap, 'the two text blocks overlap on screen').toBe(false)
    // The audio tracks overlap too, and the overlay and shape group have a lane each.
    expect(geo.lanes.filter((each) => each.name.startsWith('Audio track'))).toHaveLength(2)
    expect(lane(geo, 'Overlays track').blocks).toHaveLength(1)
    expect(lane(geo, 'Shapes track').blocks).toHaveLength(1)

    // Criterion 4: Fit shows it all, with nothing to scroll sideways.
    const scroll = () =>
      region(page).evaluate((section) => ({
        scrollWidth: section.scrollWidth,
        clientWidth: section.clientWidth,
        page: (document.scrollingElement as Element).scrollWidth - (document.scrollingElement as Element).clientWidth,
      }))
    expect((await scroll()).scrollWidth).toBeLessThanOrEqual((await scroll()).clientWidth)
    await expect(region(page).getByRole('button', { name: 'Fit' })).toHaveAttribute('aria-pressed', 'true')

    await page.screenshot({ path: testInfo.outputPath('graphical-timeline-fit.png') })

    // Zooming in widens the blocks, and the tracks scroll sideways inside
    // the panel while the page does not.
    const widthBefore = blocks[0].right - blocks[0].left
    await region(page).getByRole('button', { name: 'Zoom in' }).click()
    await region(page).getByRole('button', { name: 'Zoom in' }).click()
    await expect.poll(async () => {
      const box = await video.locator('.tt-block').first().boundingBox()
      return box === null ? 0 : box.width
    }).toBeGreaterThan(widthBefore * 2)
    const zoomed = await scroll()
    expect(zoomed.scrollWidth, 'the tracks are wider than the panel').toBeGreaterThan(zoomed.clientWidth)
    expect(zoomed.page, 'the page does not scroll sideways').toBe(0)
    await expect(region(page).getByRole('button', { name: 'Fit' })).toHaveAttribute('aria-pressed', 'false')

    // Criterion 2 again, at this second zoom, scrolled part way along: the
    // headers stay put while the tracks move under them.
    const headerBefore = await region(page).locator('.tt-header').first().boundingBox()
    await region(page).evaluate((section) => {
      section.scrollLeft = 150
    })
    await expect.poll(() => region(page).evaluate((section) => section.scrollLeft)).toBe(150)
    const zoomedGeo = await geometry(page)
    expect(scale(zoomedGeo).pxPerSecond).toBeGreaterThan(pxPerSecond * 2)
    expectBlocksOnScale(zoomedGeo, 'zoomed in twice and scrolled')
    const headerAfter = await region(page).locator('.tt-header').first().boundingBox()
    expect(headerAfter?.x).toBeCloseTo(headerBefore?.x ?? Number.NaN, 0)

    // Fit again: the whole timeline, nothing to scroll.
    await region(page).getByRole('button', { name: 'Fit' }).click()
    await expect.poll(async () => {
      const now = await scroll()
      return now.scrollWidth - now.clientWidth
    }).toBeLessThanOrEqual(0)
  })

  test('fits every track of a busy project in a panel 250 px tall, without scrolling up and down', async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('./')
    await populate(page)
    await openTimeline(page)
    const frame = page.locator('.panel-frame[data-panels="timeline tracks"]')
    const before = await frame.boundingBox()
    if (before === null) throw new Error('no frame')
    // The divider above the bottom area, dragged down until the frame is 250 px tall.
    await dragDivider(page, /\| Timeline List, Timeline$/, { y: before.y + before.height - 250 - 2 })
    await expect.poll(async () => (await frame.boundingBox())?.height ?? 0).toBeGreaterThan(245)
    const height = (await frame.boundingBox())?.height ?? 0
    expect(Math.abs(height - 250), `the frame is ${height}px tall`).toBeLessThanOrEqual(3)

    const fits = await region(page).evaluate((section) => {
      const bounds = section.getBoundingClientRect()
      return {
        scrollHeight: section.scrollHeight,
        clientHeight: section.clientHeight,
        lanes: Array.from(section.querySelectorAll('.tt-lane'), (lane) => ({
          name: lane.getAttribute('aria-label'),
          inside: lane.getBoundingClientRect().bottom <= bounds.top + section.clientHeight + 0.5,
        })),
      }
    })
    // Text 2, shapes 1, overlays 1, video 1, audio 2.
    expect(fits.lanes).toHaveLength(7)
    expect(fits.scrollHeight, 'nothing to scroll up and down').toBeLessThanOrEqual(fits.clientHeight)
    for (const each of fits.lanes) expect(each.inside, `${each.name} is in view`).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('graphical-timeline-250.png') })
  })
})
