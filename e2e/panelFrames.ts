import { expect } from '@playwright/test'
import { sineWav } from './sineWav'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'
import { showTimelineList } from './timelineListTab'

type Page = import('@playwright/test').Page
export type Box = { x: number; y: number; width: number; height: number }

/**
 * Measuring the editor's panel frames (#1104, #1105), shared by the specs
 * that close, reopen, dock and stack panels. Moved here from
 * `panels-close.spec.ts` when #1105's `panels-dock.spec.ts` needed the same
 * reads. One change on the way: a frame is keyed by `data-panels`, the
 * panels it holds in tab order, which for a frame of one panel is that
 * panel's id, as before, and for a stack names each of its panels
 * ("timeline library").
 */

/**
 * A populated project (#549): 12 clips in the library, 8 rows on the
 * timeline. Add ▾ is in the Timeline List, which on a fresh profile is a
 * tab behind the graphical Timeline (#1143), so the List is brought to the
 * front first. That changes no frame, and stores no layout.
 */
export async function populate(page: Page) {
  await showTimelineList(page)
  await page.getByTestId('clip-file-input').setInputFiles(
    Array.from({ length: 12 }, (_, i) => ({
      name: `clip-${String(i + 1).padStart(2, '0')}.wav`,
      mimeType: 'audio/wav',
      buffer: sineWav(0.2),
    })),
  )
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(12)
  for (let i = 0; i < 8; i += 1) await chooseFromAddMenu(page, ADD_SLATE)
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(8)
}

/** The open frames' boxes, and the dividers', in one page read so all come from one layout. */
export async function layoutBoxes(
  page: Page,
): Promise<{ area: Box; frames: Partial<Record<string, Box>>; dividers: Box[] }> {
  return page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    }
    const frames: Record<string, Box> = {}
    for (const frame of document.querySelectorAll('.panel-frame')) {
      frames[frame.getAttribute('data-panels')!] = box(frame)
    }
    return {
      area: box(document.querySelector('main')!),
      frames,
      dividers: Array.from(document.querySelectorAll('.panel-divider'), box),
    }
  }) as Promise<{ area: Box; frames: Partial<Record<string, Box>>; dividers: Box[] }>
}

/**
 * The open frames and the dividers between them tile the editor's area,
 * whatever arrangement is left: every box lies inside the area, no two
 * overlap, and together they cover it. Coverage is checked by area — what
 * the boxes add up to against the area's own — which, with no overlap,
 * leaves no room for a gap. The tolerance is one pixel along the area's
 * perimeter: box edges are fractional, and a real gap — a closed panel's
 * room left empty — is a whole panel's width or height, thousands of
 * square pixels.
 */
export async function expectTiled(page: Page, where: string, open: readonly string[]) {
  const { area, frames, dividers } = await layoutBoxes(page)
  expect(Object.keys(frames).sort(), `open frames (${where})`).toEqual([...open].sort())
  const boxes = [...Object.values(frames), ...dividers] as Box[]
  for (const box of boxes) {
    expect(box.x, `a box's left edge inside the area (${where})`).toBeGreaterThanOrEqual(area.x - 1)
    expect(box.y, `a box's top edge inside the area (${where})`).toBeGreaterThanOrEqual(area.y - 1)
    expect(box.x + box.width, `a box's right edge inside (${where})`).toBeLessThanOrEqual(area.x + area.width + 1)
    expect(box.y + box.height, `a box's bottom edge inside (${where})`).toBeLessThanOrEqual(area.y + area.height + 1)
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const [a, b] = [boxes[i], boxes[j]]
      const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
      const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      expect(Math.min(overlapX, overlapY), `two boxes overlap (${where})`).toBeLessThanOrEqual(1)
    }
  }
  const covered = boxes.reduce((sum, box) => sum + box.width * box.height, 0)
  const tolerance = 2 * (area.width + area.height)
  expect(Math.abs(covered - area.width * area.height), `the boxes cover the area (${where})`).toBeLessThanOrEqual(
    tolerance,
  )
}

export function expectSameBox(actual: Box | undefined, expected: Box | undefined, within: number, what: string) {
  expect(actual, `${what}: no box`).toBeDefined()
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(actual![key] - expected![key]), `${what}: ${key} ${actual![key]} vs ${expected![key]}`).toBeLessThanOrEqual(
      within,
    )
  }
}
