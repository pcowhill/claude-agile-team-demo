import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'

/**
 * Dragging blocks on the graphical Timeline (#1141, part 1 of 3), with real
 * pointer drags (`page.mouse`) on a populated project: two clips, a still
 * and a color slate on the sequence, and a text overlay.
 *
 * The Timeline opens as a tab in front of the Timeline List (#1137), so it
 * is dragged onto the Media library's area first and both views are on
 * screen, as `timeline-selection.spec.ts` does.
 */

const CLIP = 'trim-clip.webm'
const STILL = 'still.png'

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true })
const list = (page: Page) => page.getByRole('region', { name: 'Timeline List', exact: true })
const videoLane = (page: Page) => timeline(page).getByRole('list', { name: 'Video track', exact: true })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo last timeline edit' })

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

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', CLIP)) },
    { name: STILL, mimeType: 'image/png', buffer: await makeStill(page) },
  ])
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await page.getByRole('button', { name: `Add ${STILL} to timeline` }).click()
  await chooseFromAddMenu(page, ADD_SLATE)
  await chooseFromAddMenu(page, ADD_TEXT)
  await expect(list(page).getByRole('list', { name: 'Sequence', exact: true }).locator(':scope > li')).toHaveCount(4)
  await expect(list(page).getByRole('list', { name: 'Text overlays', exact: true }).locator(':scope > li')).toHaveCount(1)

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
  await expect(videoLane(page).locator('.tt-block')).toHaveCount(4)
}

interface Read {
  /** The Video lane's blocks in order: id, accessible name, and left and right edges in page px. */
  blocks: { id: string; label: string; left: number; right: number }[]
  /** The Timeline List's sequence rows, in order, by the name each row's ⋯ button gives. */
  rows: string[]
  /** px per second and time zero's x, from the ruler's first and last ticks. */
  pxPerSecond: number
  zeroX: number
}

/** The Video lane, the Timeline List's order and the ruler's scale, in one page read. */
async function read(page: Page): Promise<Read> {
  return await page.evaluate(() => {
    const section = document.querySelector<HTMLElement>('section.track-timeline')!
    const lane = section.querySelector('ol[aria-label="Video track"]')!
    const ticks = Array.from(section.querySelectorAll('.tt-tick'), (tick) => ({
      seconds: Number.parseFloat(tick.textContent ?? ''),
      x: tick.getBoundingClientRect().left,
    }))
    const first = ticks[0]
    const last = ticks[ticks.length - 1]
    const sequence = document.querySelector('[aria-label="Timeline List"] [aria-label="Sequence"]')!
    return {
      blocks: Array.from(lane.querySelectorAll<HTMLElement>('.tt-block'), (block) => {
        const box = block.getBoundingClientRect()
        return { id: block.dataset.id ?? '', label: block.getAttribute('aria-label') ?? '', left: box.left, right: box.right }
      }),
      rows: Array.from(sequence.querySelectorAll(':scope > li'), (row) => {
        const name = row.querySelector('button[aria-label^="More actions for "]')?.getAttribute('aria-label') ?? ''
        return name.replace(/^More actions for /, '')
      }),
      pxPerSecond: (last.x - first.x) / (last.seconds - first.seconds),
      zeroX: first.x,
    }
  })
}

/** The start and end a block's name gives, in seconds (the default Time fields format). */
function span(label: string): { start: number; end: number } {
  const match = /([\d.]+)s to ([\d.]+)s$/.exec(label)
  if (match === null) throw new Error(`no times in "${label}"`)
  return { start: Number(match[1]), end: Number(match[2]) }
}

/** Each block starts where the one before it ends, within 1 px: the sequence is gapless. */
function expectTouching(blocks: Read['blocks'], where: string) {
  for (let index = 1; index < blocks.length; index += 1) {
    expect(Math.abs(blocks[index].left - blocks[index - 1].right), `block ${index + 1} touches block ${index}, ${where}`).toBeLessThanOrEqual(1)
  }
}

/** The playhead at 1.5 s, by the ruler's keys: clear of every block edge in `setUp`. */
async function playheadAt1_5(page: Page): Promise<number> {
  const ruler = timeline(page).getByRole('slider', { name: 'Playhead' })
  await ruler.focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+ArrowRight')
  for (let press = 0; press < 5; press += 1) await page.keyboard.press('ArrowRight')
  await expect.poll(async () => Number(await ruler.getAttribute('aria-valuenow'))).toBeCloseTo(1.5, 6)
  return Number(await ruler.getAttribute('aria-valuenow'))
}

test.describe('snapping a dragged block on the Timeline (#1141, part 2)', () => {
  test('the toolbar holds −, +, Fit and Snap inside its corner, on one row', async ({ page }) => {
    await setUp(page)
    const read = await page.evaluate(() => {
      const corner = document.querySelector('.tt-corner')!
      const box = corner.getBoundingClientRect()
      return {
        corner: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
        buttons: Array.from(corner.querySelectorAll('button'), (button) => {
          const each = button.getBoundingClientRect()
          return { name: button.textContent, left: each.left, right: each.right, top: each.top, bottom: each.bottom }
        }),
      }
    })
    expect(read.buttons.map((button) => button.name)).toEqual(['−', '+', 'Fit', 'Snap'])
    for (const button of read.buttons) {
      expect(button.left, `${button.name} starts inside the corner`).toBeGreaterThanOrEqual(read.corner.left)
      expect(button.right, `${button.name} ends inside the corner`).toBeLessThanOrEqual(read.corner.right)
      expect(button.top, `${button.name} is on the corner's row`).toBeGreaterThanOrEqual(read.corner.top)
      expect(button.bottom, `${button.name} is on the corner's row`).toBeLessThanOrEqual(read.corner.bottom)
    }
  })

  test('a block released within reach of the playhead starts exactly there; with Snap off, or Alt held, it does not', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    const playhead = await playheadAt1_5(page)
    const textBlock = timeline(page).locator('.tt-block-text')
    const startField = list(page).getByRole('spinbutton', { name: 'Start time of text overlay at position 1 in seconds' })
    const snapButton = timeline(page).getByRole('button', { name: 'Snap' })
    const snapLine = timeline(page).getByTestId('tt-snap-line')
    const { pxPerSecond } = await read(page)
    expect(span((await textBlock.getAttribute('aria-label'))!).start).toBe(0)
    // 4 px past the playhead: inside the 8 px reach, and 4 px of time away
    // from it unsnapped.
    const off = 4 / pxPerSecond

    /** Drags the text block (at 0 s) so its start would land 4 px past the playhead. */
    const dragPastPlayhead = async (during?: () => Promise<void>) => {
      const box = (await textBlock.boundingBox())!
      const x = box.x + 10
      const y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + (playhead + off) * pxPerSecond, y, { steps: 10 })
      await during?.()
      await page.mouse.up()
    }
    const startNow = async () => span((await textBlock.getAttribute('aria-label'))!).start

    // Snap on (the default): held, the block sits on the playhead, with the
    // snap line over the playhead's line; released, it starts at its time.
    await expect(snapButton).toHaveAttribute('aria-pressed', 'true')
    await dragPastPlayhead(async () => {
      await expect(snapLine).toBeVisible()
      const held = await page.evaluate(() => {
        const section = document.querySelector<HTMLElement>('section.track-timeline')!
        const centre = (selector: string) => {
          const box = section.querySelector(selector)!.getBoundingClientRect()
          return (box.left + box.right) / 2
        }
        return { line: centre('.tt-snap-line'), playhead: centre('.tt-playhead'), block: section.querySelector('.tt-block-text')!.getBoundingClientRect().left }
      })
      expect(Math.abs(held.line - held.playhead), 'the snap line is on the playhead').toBeLessThanOrEqual(1)
      expect(Math.abs(held.block - held.playhead), 'the held block starts on the playhead').toBeLessThanOrEqual(1)
      await timeline(page).screenshot({ path: testInfo.outputPath('timeline-snap-line.png') })
    })
    await expect.poll(startNow).not.toBe(0)
    await expect(snapLine).toHaveCount(0)
    expect(await startNow()).toBeCloseTo(playhead, 3)
    await expect.poll(async () => Number(await startField.inputValue())).toBeCloseTo(playhead, 3)

    // Snap off: the same drag starts it where it was let go, 4 px past.
    await undo(page).click()
    await expect.poll(startNow).toBe(0)
    await snapButton.click()
    await expect(snapButton).toHaveAttribute('aria-pressed', 'false')
    await dragPastPlayhead(async () => {
      await expect(textBlock).toHaveClass(/tt-block-dragging/)
      await expect(snapLine).toHaveCount(0)
    })
    await expect.poll(startNow).not.toBe(0)
    expect(Math.abs((await startNow()) - (playhead + off)), 'unsnapped, within 1 px of where it was let go').toBeLessThanOrEqual(1 / pxPerSecond)

    // Snap on again, with Alt held through the release: not snapped either.
    await undo(page).click()
    await expect.poll(startNow).toBe(0)
    await snapButton.click()
    await expect(snapButton).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.down('Alt')
    await dragPastPlayhead(async () => {
      await expect(textBlock).toHaveClass(/tt-block-dragging/)
      await expect(snapLine).toHaveCount(0)
    })
    await page.keyboard.up('Alt')
    await expect.poll(startNow).not.toBe(0)
    expect(Math.abs((await startNow()) - (playhead + off)), 'Alt held, within 1 px of where it was let go').toBeLessThanOrEqual(1 / pxPerSecond)
  })
})

test.describe("dragging a block's edge on the Timeline (#1142, part 1)", () => {
  /** Drags from `x` to `x + dx` on the row of `box`, calling `during` before the release. */
  async function dragAt(page: Page, box: { y: number; height: number }, x: number, dx: number, during?: () => Promise<void>) {
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y, { steps: 10 })
    await during?.()
    await page.mouse.up()
  }

  test("a still's right edge changes its Shows for, the clips after it move with it, and one Undo puts it back", async ({ page }, testInfo) => {
    await setUp(page)
    // Off, so the edge lands where it is let go rather than on a neighbour's edge.
    await timeline(page).getByRole('button', { name: 'Snap' }).click()
    const before = await read(page)
    const { pxPerSecond } = before
    const stillBlock = videoLane(page).locator('.tt-block-image')
    const showsFor = list(page).getByRole('spinbutton', { name: `Duration of ${STILL} at position 3 in seconds` })
    const shown = Number(await showsFor.inputValue())
    const was = span((await stillBlock.getAttribute('aria-label'))!)
    expect(was.end - was.start).toBeCloseTo(shown, 3)

    // The grab area: a resize cursor, at the block's right edge.
    const box = (await stillBlock.boundingBox())!
    const endEdge = stillBlock.locator('.tt-edge-end')
    expect(await endEdge.evaluate((edge) => getComputedStyle(edge).cursor)).toBe('ew-resize')
    const grab = await endEdge.boundingBox()
    expect(Math.abs(grab!.x + grab!.width - (box.x + box.width)), 'the grab area ends at the block’s right edge').toBeLessThanOrEqual(1)

    await dragAt(page, box, box.x + box.width - 2, 1.5 * pxPerSecond, async () => {
      // Mid-drag: the readout gives the new length beside the edge, and the slate after it has moved.
      const readout = timeline(page).getByTestId('tt-edge-readout')
      await expect(readout).toBeVisible()
      await expect(readout).toHaveText(/s long$/)
      const mid = await read(page)
      expect(mid.blocks[3].left - before.blocks[3].left, 'the slate moved with the edge, mid-drag').toBeGreaterThan(pxPerSecond)
      await expect(timeline(page).getByTestId('tt-drop-marker'), 'an edge drag is not a reorder').toHaveCount(0)
      await timeline(page).screenshot({ path: testInfo.outputPath('timeline-edge-readout.png') })
    })

    // Its Shows for grew by 1.5 s, within the time of 1 px.
    await expect.poll(async () => Number(await showsFor.inputValue())).not.toBe(shown)
    const grown = Number(await showsFor.inputValue())
    expect(Math.abs(grown - (shown + 1.5)), `${grown} s is ${shown} s + 1.5 s, within 1 px`).toBeLessThanOrEqual(1 / pxPerSecond)
    // The slate after it moved later by the same, and the sequence is still
    // gapless. Times, from the blocks' names: Fit re-scales the view once the
    // sequence is longer, so px before and after the drop do not compare.
    const after = await read(page)
    expectTouching(after.blocks, 'after the still grew')
    const slateBefore = span(before.blocks[3].label)
    const slateAfter = span(after.blocks[3].label)
    expect(Math.abs(slateAfter.start - slateBefore.start - (grown - shown)), 'the slate moved by the still’s change').toBeLessThanOrEqual(0.001)
    expect(span(after.blocks[2].label).start, 'the still kept its start').toBe(was.start)
    await expect(timeline(page).getByTestId('tt-edge-readout')).toHaveCount(0)

    // One Undo puts it back.
    await undo(page).click()
    await expect.poll(async () => Number(await showsFor.inputValue())).toBe(shown)
    expect((await read(page)).blocks.map((block) => block.label)).toEqual(before.blocks.map((block) => block.label))
  })

  test("a text overlay's left edge moves its start and keeps its end; no edge drag goes under 0.1 s; Escape changes nothing", async ({
    page,
  }) => {
    await setUp(page)
    await timeline(page).getByRole('button', { name: 'Snap' }).click()
    const { pxPerSecond } = await read(page)
    const textBlock = timeline(page).locator('.tt-block-text')
    const startField = list(page).getByRole('spinbutton', { name: 'Start time of text overlay at position 1 in seconds' })
    const was = span((await textBlock.getAttribute('aria-label'))!)
    const label = async () => span((await textBlock.getAttribute('aria-label'))!)

    // The left edge 1 s to the right: it starts 1 s later and ends where it did.
    let box = (await textBlock.boundingBox())!
    await dragAt(page, box, box.x + 2, 1 * pxPerSecond)
    await expect.poll(async () => (await label()).start).not.toBe(was.start)
    const moved = await label()
    expect(Math.abs(moved.start - (was.start + 1)), 'the start moved 1 s, within 1 px').toBeLessThanOrEqual(1 / pxPerSecond)
    expect(moved.end).toBe(was.end)
    await expect.poll(async () => Number(await startField.inputValue())).toBeCloseTo(moved.start, 2)

    // Escape mid-drag: nothing changes, and no Undo step is added.
    box = (await textBlock.boundingBox())!
    await dragAt(page, box, box.x + box.width - 2, 120, async () => {
      await expect(textBlock).toHaveClass(/tt-block-resizing/)
      await page.keyboard.press('Escape')
      await expect(textBlock).not.toHaveClass(/tt-block-resizing/)
    })
    expect(await label()).toEqual(moved)

    // The right edge dragged far past the left: it stops at 0.1 s long.
    box = (await textBlock.boundingBox())!
    await dragAt(page, box, box.x + box.width - 2, -box.width - 200)
    await expect.poll(async () => (await label()).end).not.toBe(was.end)
    const shortest = await label()
    expect(shortest.start).toBe(moved.start)
    expect(shortest.end - shortest.start).toBeCloseTo(0.1, 3)

    // One Undo takes back the shortening, and the next the left-edge drag:
    // the Escaped drag added no step.
    await undo(page).click()
    await expect.poll(label).toEqual(moved)
    await undo(page).click()
    await expect.poll(label).toEqual(was)
  })
})

test.describe('MEASURE #1142 Firefox', () => {
  test('measure: still edge drop values, and a text edge drag released off-viewport vs inside', async ({ page }) => {
    const m: Record<string, unknown> = {}
    await setUp(page)
    await timeline(page).getByRole('button', { name: 'Snap' }).click()
    const before = await read(page)
    m.pxPerSecond = before.pxPerSecond
    m.viewport = page.viewportSize()
    m.panel = await timeline(page).boundingBox()
    const stillBlock = videoLane(page).locator('.tt-block-image')
    const showsFor = list(page).getByRole('spinbutton', { name: `Duration of ${STILL} at position 3 in seconds` })
    m.shown = await showsFor.inputValue()
    m.stillBefore = await stillBlock.getAttribute('aria-label')
    m.slateBefore = before.blocks[3].label
    const sbox = (await stillBlock.boundingBox())!
    m.stillBox = sbox
    const y0 = sbox.y + sbox.height / 2
    await page.mouse.move(sbox.x + sbox.width - 2, y0)
    await page.mouse.down()
    await page.mouse.move(sbox.x + sbox.width - 2 + 1.5 * before.pxPerSecond, y0, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(500)
    m.grownField = await showsFor.inputValue()
    m.stillAfter = await stillBlock.getAttribute('aria-label')
    m.slateAfter = (await read(page)).blocks[3].label

    const textBlock = timeline(page).locator('.tt-block-text')
    m.textBefore = await textBlock.getAttribute('aria-label')
    const events: string[] = []
    await page.exposeFunction('__log1142', (line: string) => events.push(line))
    await page.evaluate(() => {
      for (const type of ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
        document.addEventListener(type, (event) => {
          const e = event as PointerEvent
          ;(window as unknown as { __log1142: (line: string) => void }).__log1142(`${type} ${Math.round(e.clientX)}`)
        }, true)
      }
    })
    // Inside the viewport: the end edge released 10 px left of the block's start.
    let box = (await textBlock.boundingBox())!
    m.textBox = box
    const y = box.y + box.height / 2
    m.inTargetX = box.x - 10
    await page.mouse.move(box.x + box.width - 2, y)
    await page.mouse.down()
    await page.mouse.move(box.x - 10, y, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(500)
    m.inAfterLabel = await textBlock.getAttribute('aria-label')
    m.inEvents = events.slice(-4)
    await undo(page).click()
    await page.waitForTimeout(500)
    m.afterUndoLabel = await textBlock.getAttribute('aria-label')
    events.length = 0

    // As the PR's test does: released at x = box.x + box.width - 2 - box.width - 200.
    box = (await textBlock.boundingBox())!
    const offTarget = box.x + box.width - 2 + (-box.width - 200)
    m.offTargetX = offTarget
    await page.mouse.move(box.x + box.width - 2, y)
    await page.mouse.down()
    await page.mouse.move(offTarget, y, { steps: 10 })
    m.offMidResizing = await textBlock.evaluate((el) => el.classList.contains('tt-block-resizing'))
    m.offMidLabel = await textBlock.getAttribute('aria-label')
    await page.mouse.up()
    await page.waitForTimeout(500)
    m.offAfterResizing = await textBlock.evaluate((el) => el.classList.contains('tt-block-resizing'))
    m.offAfterLabel = await textBlock.getAttribute('aria-label')
    m.offEvents = events.slice(-6)
    console.log('MEASURE1142 ' + JSON.stringify(m))
    throw new Error('MEASURE1142 ' + JSON.stringify(m))
  })
})

test.describe('dragging blocks on the Timeline (#1141, part 1)', () => {
  test('dragging the first sequence block past the third puts it third, with a drop marker on the way; one Undo puts it back', async ({
    page,
  }, testInfo) => {
    await setUp(page)
    const before = await read(page)
    expect(before.rows).toEqual([
      `${CLIP} at position 1`,
      `${CLIP} at position 2`,
      `${STILL} at position 3`,
      'Color slate at position 4',
    ])
    expectTouching(before.blocks, 'before the drag')
    const [first, , third] = before.blocks
    const y = (await videoLane(page).boundingBox())!.y + 10

    // Press the first block's middle and move it until its middle is past
    // the third block's middle, in steps, as a hand would.
    const from = (first.left + first.right) / 2
    const to = (third.left + third.right) / 2 + 6
    await page.mouse.move(from, y)
    await page.mouse.down()
    await page.mouse.move(to, y, { steps: 12 })

    // Mid-drag: the block is lifted, and the marker stands on the boundary
    // it would land at, the third block's right edge, and spans the lane.
    const marker = timeline(page).getByTestId('tt-drop-marker')
    await expect(marker).toBeVisible()
    const mid = await page.evaluate(() => {
      const section = document.querySelector<HTMLElement>('section.track-timeline')!
      const lane = section.querySelector('ol[aria-label="Video track"]')!.getBoundingClientRect()
      const box = section.querySelector('.tt-drop-marker')!.getBoundingClientRect()
      const blocks = Array.from(section.querySelectorAll<HTMLElement>('ol[aria-label="Video track"] .tt-block'))
      return {
        markerX: (box.left + box.right) / 2,
        markerTop: box.top,
        markerBottom: box.bottom,
        laneTop: lane.top,
        laneBottom: lane.bottom,
        dragging: blocks.filter((block) => block.classList.contains('tt-block-dragging')).map((block) => block.dataset.id),
      }
    })
    expect(mid.dragging).toEqual([first.id])
    expect(Math.abs(mid.markerX - third.right), 'the marker is on the third block’s right edge').toBeLessThanOrEqual(1)
    expect(mid.markerTop, 'the marker reaches the lane’s top').toBeLessThanOrEqual(mid.laneTop)
    expect(mid.markerBottom, 'the marker reaches the lane’s bottom').toBeGreaterThanOrEqual(mid.laneBottom - 1)
    await timeline(page).screenshot({ path: testInfo.outputPath('timeline-drag-marker.png') })
    await page.mouse.up()

    // The first block is now third, in both views, and the sequence is still gapless.
    await expect(marker).toHaveCount(0)
    await expect(list(page).getByRole('button', { name: `More actions for ${STILL} at position 2` })).toBeVisible()
    const after = await read(page)
    expect(after.blocks.map((block) => block.id)).toEqual([before.blocks[1].id, before.blocks[2].id, first.id, before.blocks[3].id])
    expect(after.rows).toEqual([
      `${CLIP} at position 1`,
      `${STILL} at position 2`,
      `${CLIP} at position 3`,
      'Color slate at position 4',
    ])
    expectTouching(after.blocks, 'after the drop')
    // The drag selected the block it moved.
    await expect(videoLane(page).locator('.tt-block[aria-current="true"]')).toHaveAttribute('data-id', first.id)

    // One Undo restores the old order.
    await undo(page).click()
    await expect(list(page).getByRole('button', { name: `More actions for ${STILL} at position 3` })).toBeVisible()
    const undone = await read(page)
    expect(undone.blocks.map((block) => block.id)).toEqual(before.blocks.map((block) => block.id))
    expect(undone.rows).toEqual(before.rows)
  })

  test('dragging a text overlay block 2 s to the right moves its start by 2 s, and the Timeline List shows it', async ({ page }) => {
    await setUp(page)
    const textBlock = timeline(page).locator('.tt-block-text')
    const startField = list(page).getByRole('spinbutton', { name: 'Start time of text overlay at position 1 in seconds' })
    const { pxPerSecond } = await read(page)
    const label = (await textBlock.getAttribute('aria-label'))!
    const { start } = span(label)
    const box = (await textBlock.boundingBox())!
    const x = box.x + Math.min(box.width / 2, 20)
    const y = box.y + box.height / 2

    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 2 * pxPerSecond, y, { steps: 10 })
    await page.mouse.up()

    // Its start moved by 2 s, within the time of 1 px at this zoom.
    await expect.poll(async () => span((await textBlock.getAttribute('aria-label'))!).start).not.toBe(start)
    const moved = span((await textBlock.getAttribute('aria-label'))!).start
    expect(Math.abs(moved - (start + 2)), `${moved} s is 2 s after ${start} s, within 1 px (${(1 / pxPerSecond).toFixed(3)} s)`).toBeLessThanOrEqual(
      1 / pxPerSecond,
    )
    // The Timeline List's start field shows the new time.
    await expect.poll(async () => Number(await startField.inputValue())).toBeCloseTo(moved, 2)
    await expect(textBlock).toHaveAttribute('aria-current', 'true')
  })

  test('Escape mid-drag cancels it: nothing moves, and no Undo step is added', async ({ page }) => {
    await setUp(page)
    const before = await read(page)
    const textBlock = timeline(page).locator('.tt-block-text')
    const textLabel = await textBlock.getAttribute('aria-label')
    const [first, , third] = before.blocks
    const y = (await videoLane(page).boundingBox())!.y + 10

    // A sequence block, dragged past the third, then Escape.
    await page.mouse.move((first.left + first.right) / 2, y)
    await page.mouse.down()
    await page.mouse.move((third.left + third.right) / 2 + 6, y, { steps: 12 })
    await expect(timeline(page).getByTestId('tt-drop-marker')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(timeline(page).getByTestId('tt-drop-marker')).toHaveCount(0)
    await expect(timeline(page).locator('.tt-block-dragging')).toHaveCount(0)
    // Moving on and releasing does nothing either.
    await page.mouse.move((third.left + third.right) / 2 + 40, y, { steps: 4 })
    await page.mouse.up()

    // A text block, dragged right, then Escape.
    const box = (await textBlock.boundingBox())!
    await page.mouse.move(box.x + 10, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 10 + 80, box.y + box.height / 2, { steps: 8 })
    await expect(textBlock).toHaveClass(/tt-block-dragging/)
    await page.keyboard.press('Escape')
    await page.mouse.up()

    const after = await read(page)
    expect(after.blocks.map(({ id, left, right }) => ({ id, left, right }))).toEqual(
      before.blocks.map(({ id, left, right }) => ({ id, left, right })),
    )
    expect(after.rows).toEqual(before.rows)
    await expect(textBlock).toHaveAttribute('aria-label', textLabel!)
    // The Escape cancelled the drag and did nothing else: the block the
    // drag selected is still selected.
    await expect(textBlock).toHaveAttribute('aria-current', 'true')

    // No step was added: one Undo takes back the last edit of the set-up,
    // the text overlay's add, not a drag.
    await undo(page).click()
    await expect(list(page).getByRole('list', { name: 'Text overlays', exact: true }).locator(':scope > li')).toHaveCount(0)
    expect((await read(page)).rows).toEqual(before.rows)
  })
})
