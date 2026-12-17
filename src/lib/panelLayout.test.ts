import { describe, expect, it } from 'vitest'
import {
  defaultPanelLayout,
  loadPanelLayout,
  MIN_PANEL_PX,
  PANEL_IDS,
  PANEL_LAYOUT_KEY,
  panelIdsIn,
  parsePanelLayout,
  resizeSplit,
  savePanelLayout,
  splitAt,
} from './panelLayout'
import type { PanelLayoutStorage, PanelNode, PanelSplit } from './panelLayout'

function fakeStorage(initial: Record<string, string> = {}): PanelLayoutStorage & {
  values: Map<string, string>
} {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
}

const sizesAt = (root: PanelNode, path: number[]) => (splitAt(root, path) as PanelSplit).sizes

describe('defaultPanelLayout (#1103)', () => {
  it('holds every panel exactly once: library and preview on top, the timeline below', () => {
    const layout = defaultPanelLayout()
    expect(panelIdsIn(layout)).toEqual(['library', 'preview', 'timeline'])
    expect(new Set(panelIdsIn(layout))).toEqual(new Set(PANEL_IDS))
    expect(layout).toMatchObject({ kind: 'split', direction: 'column' })
    expect(splitAt(layout, [0])).toMatchObject({ direction: 'row' })
  })

  it('gives every split shares that sum to 1', () => {
    for (const path of [[], [0]]) {
      const sum = sizesAt(defaultPanelLayout(), path).reduce((a, b) => a + b, 0)
      expect(sum).toBeCloseTo(1, 12)
    }
    expect(sizesAt(defaultPanelLayout(true), []).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12)
  })

  it('stacks the same three panels, in the same order, on a narrow window', () => {
    const narrow = defaultPanelLayout(true)
    expect(narrow).toMatchObject({ kind: 'split', direction: 'column' })
    expect((narrow as PanelSplit).children.every((child) => child.kind === 'panel')).toBe(true)
    expect(panelIdsIn(narrow)).toEqual(panelIdsIn(defaultPanelLayout()))
    expect(parsePanelLayout(narrow)).not.toBeNull()
  })
})

describe('resizeSplit (#1103)', () => {
  it('moves the divider by the dragged distance, changing only its two neighbours', () => {
    // The top row is 900px of room: library 300, preview 600.
    const next = resizeSplit(defaultPanelLayout(), [0], 0, 200, 900)
    const [library, preview] = sizesAt(next, [0]).map((share) => share * 900)
    expect(library).toBeCloseTo(500, 9)
    expect(preview).toBeCloseTo(400, 9)
    // The outer split is untouched, and so is the tree it came from.
    expect(sizesAt(next, [])).toEqual(sizesAt(defaultPanelLayout(), []))
    expect(sizesAt(defaultPanelLayout(), [0])[0]).toBeCloseTo(1 / 3, 12)
  })

  it('stops a neighbour at the minimum size, on either side', () => {
    const shrunk = resizeSplit(defaultPanelLayout(), [0], 0, -1000, 900)
    expect(sizesAt(shrunk, [0])[0] * 900).toBeCloseTo(MIN_PANEL_PX, 9)
    const grown = resizeSplit(defaultPanelLayout(), [0], 0, 1000, 900)
    expect(sizesAt(grown, [0])[1] * 900).toBeCloseTo(MIN_PANEL_PX, 9)
  })

  it('changes nothing when the room cannot give both neighbours the minimum, or the path is wrong', () => {
    const layout = defaultPanelLayout()
    expect(resizeSplit(layout, [0], 0, 10, 2 * MIN_PANEL_PX - 1)).toBe(layout)
    expect(resizeSplit(layout, [1], 0, 10, 900)).toBe(layout) // a panel, not a split
    expect(resizeSplit(layout, [0], 1, 10, 900)).toBe(layout) // no divider after the last child
    expect(resizeSplit(layout, [0], 0, 0, 900)).toBe(layout)
    expect(resizeSplit(layout, [0], 0, Number.NaN, 900)).toBe(layout)
  })
})

describe('parsePanelLayout (#1103)', () => {
  it('accepts a layout it wrote, normalising the shares', () => {
    const layout = defaultPanelLayout()
    expect(parsePanelLayout(JSON.parse(JSON.stringify(layout)))).toEqual(layout)
    const doubled = { ...layout, sizes: [1.1, 0.9] }
    expect(sizesAt(parsePanelLayout(doubled) as PanelNode, [])).toEqual([0.55, 0.45])
  })

  it('refuses anything this build cannot show', () => {
    const row = (children: unknown[], sizes: unknown[] = children.map(() => 1)) => ({
      kind: 'split',
      direction: 'row',
      children,
      sizes,
    })
    const panel = (id: unknown) => ({ kind: 'panel', id })
    for (const bad of [
      null,
      'library',
      [],
      panel('library'), // two panels missing
      row([panel('library'), panel('preview'), panel('scopes')]), // a panel this build does not know
      row([panel('library'), panel('preview'), panel('preview')]), // one twice, one missing
      row([panel('library'), panel('preview'), panel('timeline')], [1, 1]), // sizes do not match
      row([panel('library'), panel('preview'), panel('timeline')], [1, 0, 1]), // a zero share
      row([panel('library'), panel('preview'), panel('timeline')], [1, '1', 1]),
      row([row([panel('library')]), panel('preview'), panel('timeline')]), // a one-child split
      { ...row([panel('library'), panel('preview'), panel('timeline')]), direction: 'diagonal' },
    ]) {
      expect(parsePanelLayout(bad)).toBeNull()
    }
  })
})

describe('panel layout persistence (#1103)', () => {
  it('has none with nothing stored, a blocked store, or something malformed, so the default applies', () => {
    expect(loadPanelLayout(fakeStorage())).toBeNull()
    expect(loadPanelLayout(null)).toBeNull()
    expect(loadPanelLayout(fakeStorage({ [PANEL_LAYOUT_KEY]: '{not json' }))).toBeNull()
    expect(loadPanelLayout(fakeStorage({ [PANEL_LAYOUT_KEY]: '{"kind":"panel","id":"timeline"}' }))).toBeNull()
    const throwing: PanelLayoutStorage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(loadPanelLayout(throwing)).toBeNull()
    expect(() => savePanelLayout(defaultPanelLayout(), throwing)).not.toThrow()
  })

  it('round-trips a resized layout', () => {
    const storage = fakeStorage()
    const resized = resizeSplit(defaultPanelLayout(), [], 0, -120, 600)
    savePanelLayout(resized, storage)
    expect(loadPanelLayout(storage)).toEqual(resized)
  })
})
