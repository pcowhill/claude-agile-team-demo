import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { sineWav } from './sineWav'
import { ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

/**
 * Track heights on the graphical Timeline (#1146, step 2), with real
 * pointer drags on a populated project: `fixtures/trim-clip.webm` on the
 * sequence, a 6 s tone as an audio track, and a text overlay.
 *
 * Each height is read from the boxes the browser lays out: a track's row
 * (its lane), its header, and its block.
 */

const CLIP = 'trim-clip.webm'
const TONE = 'tone.wav'

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const lane = (page: Page, track: string) => timeline(page).getByRole('list', { name: `${track} track`, exact: true })
const edge = (page: Page, track: string) => timeline(page).locator(`.tt-header-edge[data-track="${track.toLowerCase()}"]`)

/** One page read: each named track's lane, header and first block, top and bottom in page px. */
const boxes = (page: Page) =>
  page.evaluate(() => {
    const section = document.querySelector('section.track-timeline')!
    const of = (element: Element | null) => {
      if (element === null) return null
      const box = element.getBoundingClientRect()
      return { top: box.top, bottom: box.bottom, height: box.height }
    }
    const headers = Array.from(section.querySelectorAll('.tt-header'))
    const read: Record<string, { lane: ReturnType<typeof of>; header: ReturnType<typeof of>; block: ReturnType<typeof of> }> = {}
    for (const track of ['Text', 'Shapes', 'Overlays', 'Video', 'Audio']) {
      const lane = section.querySelector(`ol[aria-label="${track} track"]`)
      read[track] = {
        lane: of(lane),
        header: of(headers.find((header) => header.firstChild?.textContent === track) ?? null),
        block: of(lane?.querySelector('.tt-block') ?? null),
      }
    }
    return read
  })

async function openTimeline(page: Page) {
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menu', { name: 'View menu' }).getByRole('menuitemcheckbox', { name: 'Timeline', exact: true }).click()
  await expect(timeline(page)).toBeVisible()
}

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
    { name: TONE, mimeType: 'audio/wav', buffer: sineWav(6) },
  ])
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${TONE} to timeline` }).click()
  await chooseFromAddMenu(page, ADD_TEXT)
  await openTimeline(page)
  await expect(lane(page, 'Audio').locator('.tt-block')).toHaveCount(1)
  await expect(lane(page, 'Text').locator('.tt-block')).toHaveCount(1)
}

/** Drags a track header's lower edge `dy` px with the mouse. */
async function dragEdge(page: Page, track: string, dy: number) {
  const box = (await edge(page, track).boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + dy / 2, { steps: 3 })
  await page.mouse.move(x, y + dy, { steps: 3 })
  await page.mouse.up()
}

test("dragging a track header's edge down 30 px makes its row 30 px taller, and the height survives a reload (#1146)", async ({
  page,
}) => {
  await setUp(page)
  const before = await boxes(page)
  for (const track of ['Text', 'Video', 'Audio']) expect(before[track].lane!.height, track).toBeCloseTo(22, 0)

  await dragEdge(page, 'Audio', 30)
  await expect(edge(page, 'Audio')).toHaveAttribute('data-height', '52')
  const after = await boxes(page)
  // 30 px taller, within 1 px; the block fills the taller row as it filled
  // the old one (1 px above and below, inside the row's 1 px border).
  expect(Math.abs(after.Audio.lane!.height - before.Audio.lane!.height - 30), JSON.stringify(after.Audio)).toBeLessThanOrEqual(1)
  expect(Math.abs(after.Audio.block!.height - before.Audio.block!.height - 30), JSON.stringify(after.Audio)).toBeLessThanOrEqual(1)
  // The header grows with its row: its lower edge is the row's.
  expect(Math.abs(after.Audio.header!.bottom - after.Audio.lane!.bottom), JSON.stringify(after.Audio)).toBeLessThanOrEqual(1)
  expect(Math.abs(after.Audio.header!.top - after.Audio.lane!.top), JSON.stringify(after.Audio)).toBeLessThanOrEqual(1)
  // The other tracks keep their height and their place.
  for (const track of ['Text', 'Shapes', 'Overlays', 'Video']) {
    expect(Math.abs(after[track].lane!.height - before[track].lane!.height), track).toBeLessThanOrEqual(1)
    expect(Math.abs(after[track].lane!.top - before[track].lane!.top), track).toBeLessThanOrEqual(1)
  }

  // Remembered per browser: a reload opens the Timeline with the tall row.
  await page.reload()
  await expect(timeline(page)).toBeVisible()
  await expect(edge(page, 'Audio')).toHaveAttribute('data-height', '52')
  const reloaded = await boxes(page)
  expect(Math.abs(reloaded.Audio.lane!.height - 52), JSON.stringify(reloaded.Audio)).toBeLessThanOrEqual(1)
  expect(Math.abs(reloaded.Video.lane!.height - 22), JSON.stringify(reloaded.Video)).toBeLessThanOrEqual(1)

  // ↺ puts it back, and that is remembered too.
  await timeline(page).getByRole('button', { name: "Reset the Audio track's height" }).click()
  await expect(edge(page, 'Audio')).toHaveAttribute('data-height', '22')
  expect((await boxes(page)).Audio.lane!.height).toBeCloseTo(22, 0)
  await page.reload()
  await expect(timeline(page)).toBeVisible()
  await expect(edge(page, 'Audio')).toHaveAttribute('data-height', '22')
  await expect(timeline(page).getByRole('button', { name: "Reset the Audio track's height" })).toHaveCount(0)
})

test('a track stops at 22 px and at 88 px, and a double-click on its edge resets it (#1146)', async ({ page }) => {
  await setUp(page)
  await dragEdge(page, 'Video', -40)
  await expect(edge(page, 'Video')).toHaveAttribute('data-height', '22')
  await dragEdge(page, 'Video', 200)
  await expect(edge(page, 'Video')).toHaveAttribute('data-height', '88')
  expect(Math.abs((await boxes(page)).Video.lane!.height - 88)).toBeLessThanOrEqual(1)
  // A drag on the edge is not a click on the track: the clip is not selected.
  await expect(lane(page, 'Video').locator('.tt-block-selected')).toHaveCount(0)
  await edge(page, 'Video').dblclick()
  await expect(edge(page, 'Video')).toHaveAttribute('data-height', '22')
})
