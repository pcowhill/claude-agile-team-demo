import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openClipMenu } from './clipMenu'
import { sineWav } from './sineWav'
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
/**
 * How far a block's end grab area may end from the block's own right edge,
 * in px. The grab area is `right: 0` inside the block, so it ends at the
 * padding box, 1 px (the block's border) short of the border box the block
 * is measured by. The 0.01 over that is for layout rounding: Firefox lays
 * out in 1/60 px, and with the header column at 136 px it read
 * 1.0000152587890625 on all three attempts of #1229's first run.
 */
const EDGE_TOLERANCE = 1.01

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
  test('the toolbar holds −, +, Fit, Snap and Split (#1146) inside its corner, on one row', async ({ page }) => {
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
    expect(read.buttons.map((button) => button.name)).toEqual(['−', '+', 'Fit', 'Snap', 'Split'])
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

test.describe("dragging a block's edge on the Timeline (#1142)", () => {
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
    expect(Math.abs(grab!.x + grab!.width - (box.x + box.width)), 'the grab area ends at the block’s right edge').toBeLessThanOrEqual(EDGE_TOLERANCE)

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
    // The still's change is read from its block's name, in milliseconds,
    // not from Shows for, which shows hundredths: in Firefox the drag lands
    // on 1.497 s and the field reads 1.5 s more (#1166's review, run
    // 50338251033).
    const slateBefore = span(before.blocks[3].label)
    const slateAfter = span(after.blocks[3].label)
    const stillAfter = span(after.blocks[2].label)
    const change = stillAfter.end - stillAfter.start - (was.end - was.start)
    expect(Math.abs(slateAfter.start - slateBefore.start - change), 'the slate moved by the still’s change').toBeLessThanOrEqual(0.001)
    expect(stillAfter.start, 'the still kept its start').toBe(was.start)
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

    // The right edge dragged past the left, and let go 10 px before the
    // block's start (0.1 s is about 1.4 px here): it stops at 0.1 s long.
    // The release stays inside the viewport. Firefox clamps a move off its
    // left to x = 0 and delivers no pointerup for it (#1166's review, run
    // 50338251033).
    box = (await textBlock.boundingBox())!
    await dragAt(page, box, box.x + box.width - 2, -(box.width - 2) - 10)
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

  test("a video clip's right edge moves its Out and the clips after it close up; its left edge moves its In; neither passes the source (#1142, part 2a)", async ({
    page,
  }, testInfo) => {
    await setUp(page)
    await timeline(page).getByRole('button', { name: 'Snap' }).click()
    const before = await read(page)
    const { pxPerSecond } = before
    const clip = videoLane(page).locator('.tt-block-video').first()
    const outField = list(page).getByRole('spinbutton', { name: `Trim out point of ${CLIP} at position 1 in seconds` })
    const inField = list(page).getByRole('spinbutton', { name: `Trim in point of ${CLIP} at position 2 in seconds` })
    const outWas = Number(await outField.inputValue())
    const was = span(before.blocks[0].label)

    // The grab area: a resize cursor, at the clip's right edge.
    let box = (await clip.boundingBox())!
    const endEdge = clip.locator('.tt-edge-end')
    expect(await endEdge.evaluate((edge) => getComputedStyle(edge).cursor)).toBe('ew-resize')
    const grab = (await endEdge.boundingBox())!
    expect(Math.abs(grab.x + grab.width - (box.x + box.width)), 'the grab area ends at the clip’s right edge').toBeLessThanOrEqual(EDGE_TOLERANCE)

    // The right edge 1 s to the left.
    await dragAt(page, box, box.x + box.width - 2, -1 * pxPerSecond, async () => {
      const readout = timeline(page).getByTestId('tt-edge-readout')
      await expect(readout).toBeVisible()
      await expect(readout).toHaveText(/^Out [\d.]+s · [\d.]+s long$/)
      // Mid-drag, the next clip has moved left by the same 1 s, and still touches it.
      const mid = await read(page)
      expect(Math.abs(mid.blocks[1].left - (before.blocks[1].left - pxPerSecond)), 'the next clip moved 1 s left, mid-drag').toBeLessThanOrEqual(1)
      expectTouching(mid.blocks, 'mid-drag')
      // The readout is wider than this 5 s clip at Fit, so it starts where the
      // lane starts (time 0) rather than over the track names, and still
      // reaches the moving edge.
      const label = (await readout.boundingBox())!
      expect(label.x, 'the readout does not run into the track names').toBeGreaterThanOrEqual(mid.blocks[0].left - 1)
      expect(label.x + label.width, 'the readout reaches the moving edge').toBeGreaterThanOrEqual(mid.blocks[0].right - 1)
      await expect(timeline(page).getByTestId('tt-drop-marker'), 'an edge drag is not a reorder').toHaveCount(0)
      await timeline(page).screenshot({ path: testInfo.outputPath('timeline-clip-out-readout.png') })
    })

    // Out is 1 s less, within the time of 1 px, and the Timeline List's Out field shows it.
    await expect.poll(async () => span((await clip.getAttribute('aria-label'))!).end).not.toBe(was.end)
    const after = await read(page)
    const clipAfter = span(after.blocks[0].label)
    expect(clipAfter.start, 'the clip kept its start').toBe(was.start)
    const cut = was.end - clipAfter.end
    expect(Math.abs(cut - 1), `cut ${cut} s, 1 s within 1 px`).toBeLessThanOrEqual(1 / pxPerSecond)
    await expect.poll(async () => Number(await outField.inputValue())).not.toBe(outWas)
    expect(Math.abs(Number(await outField.inputValue()) - (outWas - cut)), 'the Out field shows the new Out').toBeLessThanOrEqual(0.01)
    // The clips after it closed up by the same, from the blocks' names: Fit
    // re-scales the view once the sequence is shorter, so px do not compare.
    expectTouching(after.blocks, 'after the Out moved')
    for (let index = 1; index < after.blocks.length; index += 1) {
      const moved = span(before.blocks[index].label).start - span(after.blocks[index].label).start
      expect(Math.abs(moved - cut), `block ${index + 1} moved left by the cut`).toBeLessThanOrEqual(0.001)
    }

    // One Undo puts it back.
    await undo(page).click()
    await expect.poll(async () => Number(await outField.inputValue())).toBe(outWas)
    expect((await read(page)).blocks.map((block) => block.label)).toEqual(before.blocks.map((block) => block.label))

    // The right edge dragged far to the right: the clip already plays to its
    // source's end, so it is drawn no longer, and the drop changes nothing.
    box = (await clip.boundingBox())!
    await dragAt(page, box, box.x + box.width - 2, 200, async () => {
      await expect(clip).toHaveClass(/tt-block-resizing/)
      await expect(timeline(page).getByTestId('tt-edge-readout')).toHaveText(/^Out [\d.]+s · [\d.]+s long$/)
      const held = (await clip.boundingBox())!
      expect(Math.abs(held.x + held.width - (box.x + box.width)), 'drawn no longer than its source').toBeLessThanOrEqual(1)
    })
    await expect(clip).not.toHaveClass(/tt-block-resizing/)
    expect(Number(await outField.inputValue())).toBe(outWas)
    expect((await read(page)).blocks.map((block) => block.label)).toEqual(before.blocks.map((block) => block.label))

    // The second clip's left edge 1 s to the right: In moves 1 s, and the
    // clip keeps its place, as a ripple edit does.
    const second = videoLane(page).locator('.tt-block-video').nth(1)
    const secondWas = span((await second.getAttribute('aria-label'))!)
    box = (await second.boundingBox())!
    await dragAt(page, box, box.x + 2, 1 * pxPerSecond)
    await expect.poll(async () => Number(await inField.inputValue())).not.toBe(0)
    const secondAfter = span((await second.getAttribute('aria-label'))!)
    expect(secondAfter.start).toBe(secondWas.start)
    const trimmed = secondWas.end - secondAfter.end
    expect(Math.abs(trimmed - 1), `trimmed ${trimmed} s, 1 s within 1 px`).toBeLessThanOrEqual(1 / pxPerSecond)
    expect(Math.abs(Number(await inField.inputValue()) - trimmed), 'the In field shows the new In').toBeLessThanOrEqual(0.01)

    // Dragged back far to the left, inside the viewport: In stops at 0.
    box = (await second.boundingBox())!
    await dragAt(page, box, box.x + 2, -(box.x + 2 - 10))
    await expect.poll(async () => Number(await inField.inputValue())).toBe(0)
    expect(span((await second.getAttribute('aria-label'))!)).toEqual(secondWas)
  })
  test("an audio track's and an overlay's left edge moves the start and In together and keeps the end; the right edge moves Out; one Undo each (#1142, part 2b)", async ({
    page,
  }, testInfo) => {
    await setUp(page)
    // An 8 s tone as an audio track playing 2–8 from 3 s, so its left edge
    // has room both ways, and the clip as an overlay.
    // The Timeline is stacked in front of the Media library: show the library
    // to add them, then the Timeline again.
    const TONE = 'tone.wav'
    await page.getByRole('tab', { name: 'Media library', exact: true }).click()
    await page.getByTestId('clip-file-input').setInputFiles([{ name: TONE, mimeType: 'audio/wav', buffer: sineWav(8) }])
    await page.getByRole('button', { name: `Add ${TONE} to timeline` }).click()
    const menu = await openClipMenu(page, CLIP)
    await menu.getByRole('menuitem', { name: 'Add as overlay', exact: true }).click()
    await page.getByRole('tab', { name: 'Timeline', exact: true }).click()
    await expect(timeline(page).locator('.tt-block-audio')).toHaveCount(1)
    await expect(timeline(page).locator('.tt-block-video-overlay')).toHaveCount(1)
    const field = (what: string, of: string) => list(page).getByRole('spinbutton', { name: `${what} of ${of} at position 1 in seconds` })
    const track = `audio track ${TONE}`
    const overlay = `overlay ${CLIP}`
    for (const [what, value] of [['Trim in point', '2'], ['Start time', '3']] as const) {
      await field(what, track).fill(value)
      await field(what, track).blur()
      await expect(field(what, track)).toHaveValue(value)
    }
    await timeline(page).getByRole('button', { name: 'Snap' }).click()
    const { pxPerSecond } = await read(page)
    const audio = timeline(page).locator('.tt-block-audio')
    const label = async (block: typeof audio) => span((await block.getAttribute('aria-label'))!)
    const values = async (of: string) =>
      Promise.all(['Start time', 'Trim in point', 'Trim out point'].map(async (what) => Number(await field(what, of).inputValue())))
    const audioWas = await label(audio)
    expect(audioWas).toEqual({ start: 3, end: 9 })
    expect(await values(track)).toEqual([3, 2, 8])

    // The left edge 1 s to the right: the start and In both move 1 s, and
    // the end stays where it was.
    let box = (await audio.boundingBox())!
    expect(await audio.locator('.tt-edge-start').evaluate((edge) => getComputedStyle(edge).cursor)).toBe('ew-resize')
    await dragAt(page, box, box.x + 2, 1 * pxPerSecond, async () => {
      const readout = timeline(page).getByTestId('tt-edge-readout')
      await expect(readout).toHaveText(/^In [\d.]+s · Starts [\d.]+s · [\d.]+s long$/)
      // Mid-drag, the block's right edge has not moved.
      const held = (await audio.boundingBox())!
      expect(Math.abs(held.x + held.width - (box.x + box.width)), 'the end stays put, mid-drag').toBeLessThanOrEqual(1)
      expect(Math.abs(held.x - (box.x + pxPerSecond)), 'the start moved 1 s, mid-drag').toBeLessThanOrEqual(1)
      await timeline(page).screenshot({ path: testInfo.outputPath('timeline-track-in-readout.png') })
    })
    await expect.poll(async () => (await label(audio)).start).not.toBe(3)
    const moved = await label(audio)
    expect(moved.end, 'the track kept its end').toBe(audioWas.end)
    const shift = moved.start - audioWas.start
    expect(Math.abs(shift - 1), `the start moved ${shift} s, 1 s within 1 px`).toBeLessThanOrEqual(1 / pxPerSecond)
    // The Timeline List shows the start and In moved together, and Out kept.
    await expect.poll(async () => (await values(track))[1]).not.toBe(2)
    const [start, inPoint, outPoint] = await values(track)
    expect(Math.abs(start - moved.start), 'Starts at shows the new start').toBeLessThanOrEqual(0.01)
    expect(Math.abs(inPoint - 2 - shift), 'In moved by as much as the start').toBeLessThanOrEqual(0.01)
    expect(outPoint).toBe(8)

    // One Undo puts both back.
    await undo(page).click()
    await expect.poll(async () => values(track)).toEqual([3, 2, 8])
    expect(await label(audio)).toEqual(audioWas)

    // Dragged far to the left, inside the viewport: In stops at 0, so the
    // track starts 2 s earlier, at 1 s, and still ends at 9 s.
    box = (await audio.boundingBox())!
    await dragAt(page, box, box.x + 2, -(box.x + 2 - 10))
    await expect.poll(async () => values(track)).toEqual([1, 0, 8])
    expect(await label(audio)).toEqual({ start: 1, end: 9 })
    await undo(page).click()
    await expect.poll(async () => values(track)).toEqual([3, 2, 8])

    // The right edge 1 s to the left: Out moves 1 s, the start and In stay.
    box = (await audio.boundingBox())!
    await dragAt(page, box, box.x + box.width - 2, -1 * pxPerSecond, async () => {
      await expect(timeline(page).getByTestId('tt-edge-readout')).toHaveText(/^Out [\d.]+s · [\d.]+s long$/)
    })
    await expect.poll(async () => (await values(track))[2]).not.toBe(8)
    const [startAfter, inAfter, outAfter] = await values(track)
    expect([startAfter, inAfter]).toEqual([3, 2])
    expect(Math.abs(outAfter - 7), `Out ${outAfter}, 7 within 1 px`).toBeLessThanOrEqual(1 / pxPerSecond + 0.01)
    // Dragged far right: Out stops at the source's end, 8 s.
    box = (await audio.boundingBox())!
    await dragAt(page, box, box.x + box.width - 2, 200)
    await expect.poll(async () => (await values(track))[2]).toBe(8)

    // The overlay plays the whole clip from 0. Its left edge 1 s to the
    // right moves its start and In by 1 s and keeps its end.
    const pip = timeline(page).locator('.tt-block-video-overlay')
    const pipWas = await label(pip)
    const pipValues = await values(overlay)
    expect(pipValues[0]).toBe(0)
    expect(pipValues[1]).toBe(0)
    box = (await pip.boundingBox())!
    await dragAt(page, box, box.x + 2, 1 * pxPerSecond)
    await expect.poll(async () => (await values(overlay))[1]).not.toBe(0)
    const [pipStart, pipIn, pipOut] = await values(overlay)
    expect(Math.abs(pipStart - 1), 'the overlay starts 1 s later, within 1 px').toBeLessThanOrEqual(1 / pxPerSecond + 0.01)
    expect(Math.abs(pipIn - pipStart), 'its In moved as far').toBeLessThanOrEqual(0.01)
    expect(pipOut).toBe(pipValues[2])
    expect((await label(pip)).end, 'the overlay kept its end').toBe(pipWas.end)
    // Dragged back far to the left: In stops at 0, where it started.
    box = (await pip.boundingBox())!
    await dragAt(page, box, box.x + 2, -(box.x + 2 - 10))
    await expect.poll(async () => values(overlay)).toEqual(pipValues)
    expect(await label(pip)).toEqual(pipWas)
  })

  test('a still dragged shorter than the crossfade after it: mid-drag, the slate after it is drawn where the release puts it (#1174)', async ({
    page,
  }) => {
    await setUp(page)
    await timeline(page).getByRole('button', { name: 'Snap' }).click()
    // A 2 s crossfade between the still (position 3) and the slate (4).
    const boundary = 'between position 3 and 4'
    await list(page).getByRole('button', { name: `Add transition ${boundary}` }).click()
    const crossfade = list(page).getByRole('spinbutton', { name: `Transition duration ${boundary} in seconds` })
    await crossfade.fill('2')
    await crossfade.blur()
    await expect(crossfade).toHaveValue('2')
    await expect(videoLane(page).locator('.tt-transition')).toHaveCount(1)
    const stillBlock = videoLane(page).locator('.tt-block-image')
    const was = span((await stillBlock.getAttribute('aria-label'))!)
    expect(was.end - was.start, 'the still is longer than the crossfade').toBeGreaterThan(2.5)

    // Its start edge dragged right, which shortens a still and keeps its
    // start, to about 0.5 s long: shorter than the crossfade, so the release
    // clamps the crossfade to the still's length and the slate starts later
    // than the change in length alone would put it. (Its end edge lies
    // under the crossfade's block.)
    const before = await read(page)
    const box = (await stillBlock.boundingBox())!
    let mid: Read | undefined
    await dragAt(page, box, box.x + 2, (was.end - was.start - 0.5) * before.pxPerSecond, async () => {
      await expect(timeline(page).getByTestId('tt-edge-readout')).toBeVisible()
      mid = await read(page)
    })
    await expect.poll(async () => span((await stillBlock.getAttribute('aria-label'))!).end).not.toBe(was.end)
    const still = span((await stillBlock.getAttribute('aria-label'))!)
    expect(still.end - still.start, 'the still is shorter than the crossfade was').toBeLessThan(1)
    // The slate's start after the release, from its name, placed on the
    // mid-drag ruler: the view may re-fit once the sequence is shorter.
    const slate = span((await read(page)).blocks[3].label)
    // The crossfade was clamped to the whole still, so the slate starts
    // where the still starts.
    expect(slate.start, 'the crossfade was clamped').toBeCloseTo(still.start, 2)
    const releasedLeft = mid!.zeroX + slate.start * mid!.pxPerSecond
    expect(
      Math.abs(mid!.blocks[3].left - releasedLeft),
      `the slate drawn at ${mid!.blocks[3].left} px mid-drag, and at ${releasedLeft} px after the release`,
    ).toBeLessThanOrEqual(1)
  })

  test('the edges of the blocks beside a transition can be dragged, and the transition still covers their overlap (#1179)', async ({
    page,
  }) => {
    await setUp(page)
    await timeline(page).getByRole('button', { name: 'Snap' }).click()
    // A 2 s crossfade between the still (position 3) and the slate (4):
    // shorter than either, also once the slate is 0.5 s shorter below, so
    // no drag here clamps it, and wide enough at this zoom (about 29 px)
    // that its middle lies clear of both 6 px grab areas.
    const boundary = 'between position 3 and 4'
    await list(page).getByRole('button', { name: `Add transition ${boundary}` }).click()
    const crossfade = list(page).getByRole('spinbutton', { name: `Transition duration ${boundary} in seconds` })
    await crossfade.fill('2')
    await crossfade.blur()
    await expect(crossfade).toHaveValue('2')
    const transition = videoLane(page).locator('.tt-transition')
    await expect(transition).toHaveCount(1)
    const stillBlock = videoLane(page).locator('.tt-block-image')
    const slateBlock = videoLane(page).locator('.tt-block-slate')

    // The transition is still drawn over the two blocks' overlap: from the
    // slate's left edge to the still's right edge, within 1 px.
    const boxes = async () => ({
      still: (await stillBlock.boundingBox())!,
      slate: (await slateBlock.boundingBox())!,
      transition: (await transition.boundingBox())!,
    })
    const at = await boxes()
    expect(Math.abs(at.transition.x - at.slate.x), 'the transition starts where the slate does').toBeLessThanOrEqual(1)
    expect(
      Math.abs(at.transition.x + at.transition.width - (at.still.x + at.still.width)),
      'the transition ends where the still does',
    ).toBeLessThanOrEqual(1)
    expect(at.transition.width, 'the overlap leaves room between the two grab areas').toBeGreaterThan(20)

    // What a press meets at each point, at mid-height: the still's right
    // grab area 2 px inside its right edge, the slate's left one 2 px
    // inside its left edge, and the transition between them.
    const y = at.still.y + at.still.height / 2
    const hits = await page.evaluate(
      ({ points, y }) =>
        points.map((x) => {
          const hit = document.elementFromPoint(x, y)
          const block = hit?.closest<HTMLElement>('.tt-block')
          return { className: hit?.className ?? '', block: block?.dataset.id ?? null }
        }),
      {
        points: [at.still.x + at.still.width - 2, at.slate.x + 2, at.transition.x + at.transition.width / 2],
        y,
      },
    )
    const [stillId, slateId] = [await stillBlock.getAttribute('data-id'), await slateBlock.getAttribute('data-id')]
    expect(hits[0], "the still's right grab area").toEqual({ className: 'tt-edge tt-edge-end', block: stillId })
    expect(hits[1], "the slate's left grab area").toEqual({ className: 'tt-edge tt-edge-start', block: slateId })
    expect(hits[2], "the transition's middle").toEqual({ className: 'tt-transition', block: null })

    // A click on the transition's middle still leaves the selection alone.
    const selected = () => videoLane(page).locator('.tt-block-selected')
    await stillBlock.click({ position: { x: 10, y: at.still.height / 2 } })
    await expect(selected()).toHaveAttribute('data-id', stillId!)
    await page.mouse.click(at.transition.x + at.transition.width / 2, y)
    await expect(selected()).toHaveAttribute('data-id', stillId!)

    // The still's right edge, dragged 1 s right, makes it 1 s longer.
    const pxPerSecond = (await read(page)).pxPerSecond
    const length = async (block: typeof stillBlock) => {
      const { start, end } = span((await block.getAttribute('aria-label'))!)
      return end - start
    }
    const still = await length(stillBlock)
    await dragAt(page, at.still, at.still.x + at.still.width - 2, pxPerSecond, async () => {
      await expect(timeline(page).getByTestId('tt-edge-readout')).toBeVisible()
    })
    await expect.poll(async () => length(stillBlock), "the still's new length").toBeCloseTo(still + 1, 1)
    await undo(page).click()
    await expect.poll(async () => length(stillBlock), 'Undo restores it').toBeCloseTo(still, 3)

    // The slate's left edge, dragged 0.5 s right, makes it 0.5 s shorter: a
    // sequence block's start edge changes its length and keeps its start.
    const slate = await length(slateBlock)
    const now = await boxes()
    await dragAt(page, now.slate, now.slate.x + 2, 0.5 * pxPerSecond, async () => {
      await expect(timeline(page).getByTestId('tt-edge-readout')).toBeVisible()
    })
    await expect.poll(async () => length(slateBlock), "the slate's new length").toBeCloseTo(slate - 0.5, 1)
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
