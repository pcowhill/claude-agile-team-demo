import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PROGRESS_BAR,
  MAX_PROGRESS_BAR_THICKNESS,
  MIN_PROGRESS_BAR_THICKNESS,
  drawProgressBar,
  isValidProgressBar,
  normalizeProgressBar,
  progressBarGeometry,
} from './progressBar'
import type { ProgressBar } from './progressBar'
import { timelineHistoryReducer } from './history'
import type { TimelineHistory } from './history'
import type { TimelineEntry, TimelineState } from './timeline'
import { timelineReducer } from './timeline'

/**
 * The progress bar (#1292, from the approved #1237): the geometry the one
 * draw routine paints, the routine's calls, and the reducer that stores the
 * project's bar.
 */

/** A bar with every field set apart from the defaults, so a test reads which one it checks. */
const bar = (fields: Partial<ProgressBar> = {}): ProgressBar => ({
  position: 'bottom',
  thickness: 0.01,
  color: '#ff0000',
  trackColor: '#000000',
  trackOpacity: 0.5,
  chapterTicks: true,
  ...fields,
})

/** To a thousandth of a pixel, so a sum's float error does not read as a different rectangle. */
const round = (value: number) => Math.round(value * 1000) / 1000

/** Records each fill with its colour, rectangle and alpha, as `sequenceFade.test.ts` does. */
const recorder = () => {
  const calls: string[] = []
  const context = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    save: () => calls.push('save'),
    restore: () => {
      context.globalAlpha = 1
      calls.push('restore')
    },
    fillRect: (x: number, y: number, width: number, height: number) =>
      calls.push(`fill(${context.fillStyle}, ${round(x)}, ${y}, ${round(width)}, ${height}) at ${context.globalAlpha}`),
  }
  return { context, calls, ctx: context as unknown as CanvasRenderingContext2D }
}

describe('progressBarGeometry (#1292)', () => {
  it('fills 25%, 50% and 75% of the width at 25%, 50% and 75% of the sequence', () => {
    for (const [time, filled] of [
      [10, 320],
      [20, 640],
      [30, 960],
    ] as const) {
      expect(progressBarGeometry(bar(), [], time, 40, 1280, 720)?.filled).toBe(filled)
    }
  })

  it('is empty at the start, full at the end, and clamped past either', () => {
    expect(progressBarGeometry(bar(), [], 0, 40, 1280, 720)?.filled).toBe(0)
    expect(progressBarGeometry(bar(), [], -1, 40, 1280, 720)?.filled).toBe(0)
    expect(progressBarGeometry(bar(), [], 40, 40, 1280, 720)?.filled).toBe(1280)
    expect(progressBarGeometry(bar(), [], 41, 40, 1280, 720)?.filled).toBe(1280)
  })

  it('sits along the bottom edge or the top edge', () => {
    expect(progressBarGeometry(bar(), [], 1, 4, 1280, 720)).toMatchObject({ top: 713, height: 7 })
    expect(progressBarGeometry(bar({ position: 'top' }), [], 1, 4, 1280, 720)).toMatchObject({ top: 0, height: 7 })
  })

  it('is its thickness of the frame height, in whole pixels: 1% and 0.5% of 720 and 1080', () => {
    const height = (thickness: number, frame: number) =>
      progressBarGeometry(bar({ thickness }), [], 1, 4, frame * (16 / 9), frame)?.height
    // 7.2 → 7, 3.6 → 4, 10.8 → 11, 5.4 → 5.
    expect(height(0.01, 720)).toBe(7)
    expect(height(0.005, 720)).toBe(4)
    expect(height(0.01, 1080)).toBe(11)
    expect(height(0.005, 1080)).toBe(5)
    // Never thinner than a pixel, on however small a frame.
    expect(height(0.005, 90)).toBe(1)
  })

  it('cuts a gap at each marker, but not at 0 or at or past the end', () => {
    const geometry = progressBarGeometry(bar(), [0, 10, 30, 40, 55], 5, 40, 1280, 720)!
    // 0.5% of 1280 is 6.4 px, centred on 320 and 960.
    expect(geometry.ticks).toEqual([320, 960])
    expect(geometry.spans).toEqual([
      { from: 0, to: 316.8 },
      { from: 323.2, to: 956.8 },
      { from: 963.2, to: 1280 },
    ])
  })

  it('cuts no gap while ticks are off, or with no markers', () => {
    expect(progressBarGeometry(bar({ chapterTicks: false }), [10, 30], 5, 40, 1280, 720)?.spans).toEqual([
      { from: 0, to: 1280 },
    ])
    expect(progressBarGeometry(bar(), [], 5, 40, 1280, 720)?.spans).toEqual([{ from: 0, to: 1280 }])
  })

  it('keeps a gap at least 2 px wide on a small frame, and sorts markers by time', () => {
    const geometry = progressBarGeometry(bar(), [3, 1], 0, 4, 160, 90)!
    expect(geometry.ticks).toEqual([40, 120])
    expect(geometry.spans).toEqual([
      { from: 0, to: 39 },
      { from: 41, to: 119 },
      { from: 121, to: 160 },
    ])
  })

  it('merges gaps that overlap, rather than drawing a span backwards', () => {
    // Two markers 0.05 s apart on a 40 s sequence: 1.6 px apart, under one gap's width.
    const geometry = progressBarGeometry(bar(), [10, 10.05], 0, 40, 1280, 720)!
    for (const span of geometry.spans) expect(span.to).toBeGreaterThan(span.from)
    expect(geometry.spans).toHaveLength(2)
  })

  it('has no geometry for an empty sequence', () => {
    expect(progressBarGeometry(bar(), [], 0, 0, 1280, 720)).toBeNull()
  })
})

describe('drawProgressBar (#1292)', () => {
  it('fills the played part in the bar colour and the rest in the track colour at its opacity', () => {
    const { calls, ctx } = recorder()
    drawProgressBar(ctx, bar({ chapterTicks: false }), [], 1, 4, 1280, 720)
    expect(calls).toEqual(['save', 'fill(#ff0000, 0, 713, 320, 7) at 1', 'fill(#000000, 320, 713, 960, 7) at 0.5', 'restore'])
  })

  it('draws no track at all when it is transparent', () => {
    const { calls, ctx } = recorder()
    drawProgressBar(ctx, bar({ chapterTicks: false, trackOpacity: 0 }), [], 2, 4, 1280, 720)
    expect(calls).toEqual(['save', 'fill(#ff0000, 0, 713, 640, 7) at 1', 'restore'])
  })

  it('leaves each tick gap undrawn, in the filled part and in the track', () => {
    const { calls, ctx } = recorder()
    // Markers at 25% and 75%, the playhead at 50%.
    drawProgressBar(ctx, bar({ position: 'top' }), [1, 3], 2, 4, 1280, 720)
    expect(calls).toEqual([
      'save',
      'fill(#ff0000, 0, 0, 316.8, 7) at 1',
      'fill(#ff0000, 323.2, 0, 316.8, 7) at 1',
      'fill(#000000, 640, 0, 316.8, 7) at 0.5',
      'fill(#000000, 963.2, 0, 316.8, 7) at 0.5',
      'restore',
    ])
  })

  it('draws nothing without a bar, so a project without one keeps its exact calls', () => {
    const { calls, ctx } = recorder()
    drawProgressBar(ctx, undefined, [1], 2, 4, 1280, 720)
    drawProgressBar(ctx, bar(), [], 0, 0, 1280, 720)
    expect(calls).toEqual([])
  })
})

describe('isValidProgressBar and normalizeProgressBar (#1292)', () => {
  it('accepts the default and refuses each malformed field', () => {
    expect(isValidProgressBar(DEFAULT_PROGRESS_BAR)).toBe(true)
    expect(isValidProgressBar(bar({ position: 'left' as 'top' }))).toBe(false)
    expect(isValidProgressBar(bar({ thickness: Number.NaN }))).toBe(false)
    expect(isValidProgressBar(bar({ color: 'red' }))).toBe(false)
    expect(isValidProgressBar(bar({ trackColor: '#12345' }))).toBe(false)
    expect(isValidProgressBar(bar({ trackOpacity: 1.5 }))).toBe(false)
    expect(isValidProgressBar(bar({ trackOpacity: -0.1 }))).toBe(false)
    expect(isValidProgressBar({ ...bar(), chapterTicks: 'yes' })).toBe(false)
    expect(isValidProgressBar(null)).toBe(false)
  })

  it('clamps the thickness, lowercases the colours and drops stray keys', () => {
    const normalized = normalizeProgressBar({
      ...bar({ thickness: 0.5, color: '#FFAA00' }),
      stray: true,
    } as ProgressBar)
    expect(normalized).toEqual(bar({ thickness: MAX_PROGRESS_BAR_THICKNESS, color: '#ffaa00' }))
    expect(normalizeProgressBar(bar({ thickness: 0.001 })).thickness).toBe(MIN_PROGRESS_BAR_THICKNESS)
  })
})

describe('the progress bar in the reducer (#1292)', () => {
  const entry = (id: string, length: number): TimelineEntry => ({
    id,
    clipId: `c-${id}`,
    name: `${id}.webm`,
    duration: 20,
    url: `blob:${id}`,
    inPoint: 0,
    outPoint: length,
  })
  const two: TimelineState = { entries: [entry('a', 3), entry('b', 2)] }

  it('adds the default bar, or the bar given, and refuses a second', () => {
    const added = timelineReducer(two, { type: 'progress-bar-added' })
    expect(added.progressBar).toEqual(DEFAULT_PROGRESS_BAR)
    expect(timelineReducer(added, { type: 'progress-bar-added', bar: bar() })).toBe(added)
    const given = timelineReducer(two, { type: 'progress-bar-added', bar: bar({ color: '#00FF00' }) })
    expect(given.progressBar).toEqual(bar({ color: '#00ff00' }))
    expect(timelineReducer(two, { type: 'progress-bar-added', bar: bar({ color: 'green' }) })).toBe(two)
  })

  it('changes each field, clamps the thickness, and refuses a malformed change', () => {
    const added = timelineReducer(two, { type: 'progress-bar-added', bar: bar() })
    const changes: Array<[Partial<ProgressBar>, ProgressBar]> = [
      [{ position: 'top' }, bar({ position: 'top' })],
      [{ thickness: 0.02 }, bar({ thickness: 0.02 })],
      [{ thickness: 0 }, bar({ thickness: MIN_PROGRESS_BAR_THICKNESS })],
      [{ color: '#0000FF' }, bar({ color: '#0000ff' })],
      [{ trackColor: '#ffffff' }, bar({ trackColor: '#ffffff' })],
      [{ trackOpacity: 0 }, bar({ trackOpacity: 0 })],
      [{ chapterTicks: false }, bar({ chapterTicks: false })],
    ]
    for (const [change, expected] of changes) {
      expect(timelineReducer(added, { type: 'progress-bar-changed', changes: change }).progressBar).toEqual(expected)
    }
    expect(timelineReducer(added, { type: 'progress-bar-changed', changes: { trackOpacity: 2 } })).toBe(added)
    expect(timelineReducer(added, { type: 'progress-bar-changed', changes: { color: 'blue' } })).toBe(added)
  })

  it('a change to nothing, or to a project with no bar, is a same-reference no-op', () => {
    const added = timelineReducer(two, { type: 'progress-bar-added', bar: bar() })
    expect(timelineReducer(added, { type: 'progress-bar-changed', changes: { position: 'bottom' } })).toBe(added)
    expect(timelineReducer(added, { type: 'progress-bar-changed', changes: {} })).toBe(added)
    expect(timelineReducer(two, { type: 'progress-bar-changed', changes: { position: 'top' } })).toBe(two)
    expect(timelineReducer(two, { type: 'progress-bar-removed' })).toBe(two)
  })

  it('removing drops the key, leaving the state as it was before the add', () => {
    const added = timelineReducer(two, { type: 'progress-bar-added' })
    const removed = timelineReducer(added, { type: 'progress-bar-removed' })
    expect('progressBar' in removed).toBe(false)
    expect(removed).toEqual(two)
  })

  it('is carried, unchanged, across other edits: a trim, a reorder, a marker and a range cut', () => {
    const added = timelineReducer(two, { type: 'progress-bar-added', bar: bar() })
    const trimmed = timelineReducer(added, { type: 'entry-trimmed', id: 'a', inPoint: 0, outPoint: 1 })
    expect(trimmed.progressBar).toBe(added.progressBar)
    const moved = timelineReducer(trimmed, { type: 'entry-moved', id: 'b', direction: 'up' })
    expect(moved.entries.map((each) => each.id)).toEqual(['b', 'a'])
    expect(moved.progressBar).toBe(added.progressBar)
    const marked = timelineReducer(moved, { type: 'marker-added', marker: { id: 'm', time: 1, name: 'Intro' } })
    expect(marked.progressBar).toBe(added.progressBar)
    const cut = timelineReducer(marked, { type: 'range-cut', from: 0.5, to: 1, newEntryIds: ['x1', 'x2'] })
    expect(cut).not.toBe(marked)
    expect(cut.progressBar).toBe(added.progressBar)
  })

  it('each add, change and removal is one Undo step', () => {
    let history: TimelineHistory = { past: [], present: two, future: [] }
    const steps = [
      { type: 'progress-bar-added' },
      { type: 'progress-bar-changed', changes: { position: 'top' } },
      { type: 'progress-bar-changed', changes: { thickness: 0.03 } },
      { type: 'progress-bar-removed' },
    ] as const
    const states = [two]
    for (const step of steps) {
      history = timelineHistoryReducer(history, step)
      states.push(history.present)
    }
    expect(history.past).toHaveLength(steps.length)
    for (let index = steps.length - 1; index >= 0; index--) {
      history = timelineHistoryReducer(history, { type: 'edit-undone' })
      expect(history.present).toBe(states[index])
    }
  })
})
