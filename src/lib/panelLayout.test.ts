import { describe, expect, it } from 'vitest'
import {
  WORKSPACES,
  workspaceArrangement,
  canDock,
  canDockAtEdge,
  canInsertTab,
  closePanel,
  defaultArrangement,
  defaultPanelLayout,
  dockPanel,
  dockPanelAtEdge,
  dockZoneAt,
  frontTabs,
  insertTab,
  isPanelOpen,
  isPanelShowing,
  layoutChangeToStore,
  loadPanelTabs,
  onlyFrontTabsDiffer,
  openPanel,
  parsePanelArrangement,
  loadPanelLayout,
  moveTab,
  MIN_PANEL_PX,
  OUTSIDE_DEFAULT_WIDTH_PX,
  PANEL_IDS,
  PANEL_LAYOUT_KEY,
  PANEL_TITLES,
  panelIdsIn,
  parsePanelLayout,
  resizeSplit,
  savePanelLayout,
  savePanelTabs,
  showPanel,
  splitAt,
  WINDOW_EDGE_BAND_PX,
  WINDOW_EDGE_HEIGHT_SHARE,
  windowEdgeAt,
  windowEdgeShare,
  withFrontTabs,
} from './panelLayout'
// Most of these tests run on the Timeline List layout (`listLayout` in
// src/test/listLayoutTree.ts), written out so they test the same trees
// whatever the default becomes (#1143). Tests of the default itself use it.
import { listArrangement, listLayout } from '../test/listLayoutTree'
import type { PanelArrangement, PanelId, PanelLayoutStorage, PanelNode, PanelSplit } from './panelLayout'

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

/** `actual` is `expected`'s tree, with every share equal to 12 places (shares are re-derived by division). */
function expectSameTree(actual: PanelNode | null, expected: PanelNode | null, what = '') {
  expect(actual?.kind, what).toBe(expected?.kind)
  if (actual === null || expected === null) return expect(actual, what).toBe(expected)
  if (actual.kind !== 'split' || expected.kind !== 'split') return expect(actual, what).toEqual(expected)
  expect(actual.direction, what).toBe(expected.direction)
  expect(actual.children.length, what).toBe(expected.children.length)
  actual.sizes.forEach((share, index) => expect(share, what).toBeCloseTo(expected.sizes[index], 12))
  actual.children.forEach((child, index) => expectSameTree(child, expected.children[index], what))
}

describe('defaultPanelLayout (#1103, #1143)', () => {
  it('holds every panel but the user guide exactly once: library and preview on top, the two timelines stacked below, the Inspector on the right', () => {
    const layout = defaultPanelLayout()
    expect(panelIdsIn(layout)).toEqual(['library', 'preview', 'tracks', 'timeline', 'inspector'])
    // Every panel but the user guide, which opens from Help ▾ (#1106).
    expect(new Set(panelIdsIn(layout))).toEqual(new Set(PANEL_IDS.filter((id) => id !== 'guide')))
    // The Inspector at the window's full height: the root's last child, alone.
    expect(layout).toMatchObject({ kind: 'split', direction: 'row' })
    expect((layout as PanelSplit).children[1]).toEqual({ kind: 'panel', id: 'inspector' })
    expect(sizesAt(layout, [])).toEqual([0.75, 0.25])
    expect(splitAt(layout, [0])).toMatchObject({ direction: 'column' })
    expect(splitAt(layout, [0, 0])).toMatchObject({ direction: 'row' })
    // The Timeline and the Timeline List as tabs, the Timeline in front (#1135).
    expect((splitAt(layout, [0]) as PanelSplit).children[1]).toEqual({
      kind: 'stack',
      ids: ['tracks', 'timeline'],
      active: 'tracks',
    })
    expect(isPanelShowing(defaultArrangement(), 'tracks')).toBe(true)
    expect(isPanelShowing(defaultArrangement(), 'timeline')).toBe(false)
  })

  it('gives every split shares that sum to 1', () => {
    for (const path of [[], [0], [0, 0]]) {
      const sum = sizesAt(defaultPanelLayout(), path).reduce((a, b) => a + b, 0)
      expect(sum).toBeCloseTo(1, 12)
    }
    expect(sizesAt(defaultPanelLayout(true), []).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12)
  })

  it('keeps three rows on a narrow window, the Inspector a third tab of the bottom stack', () => {
    const narrow = defaultPanelLayout(true)
    expect(narrow).toMatchObject({ kind: 'split', direction: 'column', sizes: [0.3, 0.35, 0.35] })
    expect((narrow as PanelSplit).children).toEqual([
      { kind: 'panel', id: 'library' },
      { kind: 'panel', id: 'preview' },
      { kind: 'stack', ids: ['tracks', 'timeline', 'inspector'], active: 'tracks' },
    ])
    expect(new Set(panelIdsIn(narrow))).toEqual(new Set(panelIdsIn(defaultPanelLayout())))
    // A tab chosen on one width's default shows on the other's too.
    expect(isPanelShowing(defaultArrangement(true, ['timeline']), 'timeline')).toBe(true)
    expect(isPanelShowing(defaultArrangement(false, ['timeline']), 'timeline')).toBe(true)
    // One shown only on the narrow window leaves the wide default as it is.
    expect(defaultArrangement(false, ['inspector']).root).toEqual(defaultPanelLayout())
  })

  it('reads back what it saves, at either width', () => {
    for (const narrow of [false, true]) {
      const storage = fakeStorage()
      savePanelLayout(defaultArrangement(narrow), storage)
      expectSameTree(loadPanelLayout(storage)?.root ?? null, defaultPanelLayout(narrow), `narrow ${narrow}`)
    }
  })

  it("still reads #1103's bare tree, which held the three panels of its day's default", () => {
    expect(parsePanelLayout(listLayout())).toEqual(listLayout())
    // The new default is not a bare tree #1103 ever wrote.
    expect(parsePanelLayout(defaultPanelLayout())).toBeNull()
  })
})

describe('resizeSplit (#1103)', () => {
  it('moves the divider by the dragged distance, changing only its two neighbours', () => {
    // The top row is 900px of room: library 300, preview 600.
    const next = resizeSplit(listLayout(), [0], 0, 200, 900)
    const [library, preview] = sizesAt(next, [0]).map((share) => share * 900)
    expect(library).toBeCloseTo(500, 9)
    expect(preview).toBeCloseTo(400, 9)
    // The outer split is untouched, and so is the tree it came from.
    expect(sizesAt(next, [])).toEqual(sizesAt(listLayout(), []))
    expect(sizesAt(listLayout(), [0])[0]).toBeCloseTo(1 / 3, 12)
  })

  it('stops a neighbour at the minimum size, on either side', () => {
    const shrunk = resizeSplit(listLayout(), [0], 0, -1000, 900)
    expect(sizesAt(shrunk, [0])[0] * 900).toBeCloseTo(MIN_PANEL_PX, 9)
    const grown = resizeSplit(listLayout(), [0], 0, 1000, 900)
    expect(sizesAt(grown, [0])[1] * 900).toBeCloseTo(MIN_PANEL_PX, 9)
  })

  it('changes nothing when the room cannot give both neighbours the minimum, or the path is wrong', () => {
    const layout = listLayout()
    expect(resizeSplit(layout, [0], 0, 10, 2 * MIN_PANEL_PX - 1)).toBe(layout)
    expect(resizeSplit(layout, [1], 0, 10, 900)).toBe(layout) // a panel, not a split
    expect(resizeSplit(layout, [0], 1, 10, 900)).toBe(layout) // no divider after the last child
    expect(resizeSplit(layout, [0], 0, 0, 900)).toBe(layout)
    expect(resizeSplit(layout, [0], 0, Number.NaN, 900)).toBe(layout)
  })
})

describe('parsePanelLayout (#1103)', () => {
  it('accepts a layout it wrote, normalising the shares', () => {
    const layout = listLayout()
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
      // #1103 wrote the default's three panels and nothing else; the guide
      // (#1106) was never in a bare tree.
      row([panel('library'), panel('preview'), panel('timeline'), panel('guide')]),
      row([panel('library'), panel('preview'), panel('guide')]),
    ]) {
      expect(parsePanelLayout(bad)).toBeNull()
    }
  })
})

describe('closing and reopening panels (#1104)', () => {
  const close = (arrangement: PanelArrangement, ...ids: Parameters<typeof closePanel>[1][]) =>
    ids.reduce(closePanel, arrangement)

  it('closing a panel gives its room to its neighbours, which still tile the area', () => {
    const closed = closePanel(listArrangement(), 'timeline')
    // The top row is all that is left, and it takes the whole area.
    expect(closed.root).toEqual(splitAt(listLayout(), [0]))
    expect(isPanelOpen(closed, 'timeline')).toBe(false)
    // Three stacked panels: the two left share the closed one's room in
    // proportion to what they had (0.3 : 0.35).
    const stacked = closePanel(listArrangement(true), 'preview')
    expect(panelIdsIn(stacked.root!)).toEqual(['library', 'timeline'])
    const [library, timeline] = sizesAt(stacked.root!, [])
    expect(library).toBeCloseTo(0.3 / 0.65, 12)
    expect(timeline).toBeCloseTo(0.35 / 0.65, 12)
  })

  it('reopening a panel puts it back exactly where and at the size it was closed', () => {
    for (const narrow of [false, true]) {
      for (const start of [listArrangement(narrow), defaultArrangement(narrow)]) {
        for (const id of panelIdsIn(start.root!)) {
          const reopened = openPanel(closePanel(start, id), id, narrow)
          const what = `${id}, narrow ${narrow}`
          expect(reopened.restore, what).toEqual({})
          if (start.root?.kind === 'split' && closePanel(start, id).restore[id]?.side === 'stack') {
            // A tab of the default's stack (#1143) goes back into the stack,
            // as the tab showing, as any stacked panel does ("closing a
            // stack's showing tab…" below).
            expect(isPanelShowing(reopened, id), what).toBe(true)
            expect(panelIdsIn(reopened.root!).sort(), what).toEqual(panelIdsIn(start.root!).sort())
            continue
          }
          expectSameTree(reopened.root, start.root, what)
        }
      }
    }
    // And from a resized layout, not only the default.
    const resized: PanelArrangement = {
      root: resizeSplit(resizeSplit(listLayout(), [], 0, -100, 600), [0], 0, 150, 900),
      restore: {},
    }
    expectSameTree(openPanel(closePanel(resized, 'preview'), 'preview').root, resized.root)
  })

  it('closing every panel leaves nothing, and the first panel opened then fills the area', () => {
    const empty = close(listArrangement(), 'library', 'preview', 'timeline')
    expect(empty.root).toBeNull()
    expect(openPanel(empty, 'preview').root).toEqual({ kind: 'panel', id: 'preview' })
  })

  it('a panel whose neighbour has gone reopens where the default arrangement puts it', () => {
    // Library closed beside the preview; then the preview closes too. The
    // library's neighbour no longer exists, so it goes where the default
    // puts it among the open panels: above the timeline.
    const both = close(listArrangement(), 'library', 'preview')
    const library = openPanel(both, 'library')
    expect(library.root).toMatchObject({ kind: 'split', direction: 'column' })
    expect(panelIdsIn(library.root!)).toEqual(['library', 'timeline'])
    expect(sizesAt(library.root!, [])[0]).toBeCloseTo(0.55, 12)
    // The preview was closed from above the timeline, and the timeline is
    // still there, so that is where it goes back: its own place wins over
    // the default's while it exists. Reset panel layout is the way back to
    // the default.
    const all = openPanel(library, 'preview')
    expect(panelIdsIn(all.root!)).toEqual(['library', 'preview', 'timeline'])
    expect(all.root).toMatchObject({ kind: 'split', direction: 'column' })
  })

  it('the user guide, which the default does not hold, opens beside everything: 24rem to the right, or along the bottom on a narrow window (#1106)', () => {
    const wide = openPanel(listArrangement(), 'guide', false, 1280)
    expect(wide.root).toMatchObject({ kind: 'split', direction: 'row' })
    expect(panelIdsIn(wide.root!)).toEqual(['library', 'preview', 'timeline', 'guide'])
    expectSameTree(splitAt(wide.root!, [])!.children[0], listLayout(), 'the editor, untouched beside it')
    expect(sizesAt(wide.root!, [])[1]).toBeCloseTo(OUTSIDE_DEFAULT_WIDTH_PX / 1280, 12)
    // Kept between a fifth and a half of the area.
    expect(sizesAt(openPanel(listArrangement(), 'guide', false, 3840).root!, [])[1]).toBeCloseTo(0.2, 12)
    expect(sizesAt(openPanel(listArrangement(), 'guide', false, 600).root!, [])[1]).toBeCloseTo(0.5, 12)
    // No width known: a third.
    expect(sizesAt(openPanel(listArrangement(), 'guide').root!, [])[1]).toBeCloseTo(1 / 3, 12)

    const narrow = openPanel(listArrangement(true), 'guide', true, 360)
    expect(narrow.root).toMatchObject({ kind: 'split', direction: 'column' })
    expect(panelIdsIn(narrow.root!)).toEqual(['library', 'preview', 'timeline', 'guide'])
    expect(sizesAt(narrow.root!, [])).toEqual([0.5, 0.5])

    // Closed and reopened, it goes back where it was, at the size it had.
    const resized: PanelArrangement = { root: resizeSplit(wide.root!, [], 0, 200, 1276), restore: {} }
    const closed = closePanel(resized, 'guide')
    expect(panelIdsIn(closed.root!)).toEqual(['library', 'preview', 'timeline'])
    expectSameTree(openPanel(closed, 'guide', false, 1280).root, resized.root)
  })

  it('opening an open panel and closing a closed one change nothing', () => {
    const start = listArrangement()
    expect(openPanel(start, 'library')).toBe(start)
    const closed = closePanel(start, 'library')
    expect(closePanel(closed, 'library')).toBe(closed)
  })
})

describe('parsePanelArrangement (#1104)', () => {
  it('reads what it wrote: a partial tree, an empty one, and the places of closed panels', () => {
    for (const arrangement of [
      closePanel(listArrangement(), 'timeline'),
      closePanel(closePanel(listArrangement(true), 'library'), 'preview'),
      { root: null, restore: {} },
    ]) {
      const written = JSON.parse(JSON.stringify({ kind: 'arrangement', ...arrangement }))
      expect(parsePanelArrangement(written)).toEqual(arrangement)
    }
  })

  it("reads #1103's bare tree as nothing closed, and refuses a malformed one", () => {
    expect(parsePanelArrangement(listLayout())).toEqual(listArrangement())
    expect(parsePanelArrangement({ kind: 'panel', id: 'timeline' })).toBeNull()
    expect(parsePanelArrangement({ kind: 'arrangement', root: { kind: 'panel', id: 'scopes' } })).toBeNull()
    const twice = { kind: 'split', direction: 'row', sizes: [1, 1], children: [
      { kind: 'panel', id: 'library' },
      { kind: 'panel', id: 'library' },
    ] }
    expect(parsePanelArrangement({ kind: 'arrangement', root: twice, restore: {} })).toBeNull()
  })

  it("drops a place it cannot read, or one for a panel that is open, keeping the rest", () => {
    const parsed = parsePanelArrangement({
      kind: 'arrangement',
      root: { kind: 'panel', id: 'library' },
      restore: {
        preview: { anchor: ['library'], direction: 'row', side: 'after', size: 0.6 },
        timeline: { anchor: ['library'], direction: 'diagonal', side: 'after', size: 0.4 },
        library: { anchor: ['preview'], direction: 'row', side: 'before', size: 0.4 },
      },
    })
    expect(parsed).toEqual({
      root: { kind: 'panel', id: 'library' },
      restore: { preview: { anchor: ['library'], direction: 'row', side: 'after', size: 0.6 } },
    })
  })
})

describe('docking and stacking panels (#1105)', () => {
  const desk = listLayout()

  it('reads the zone under a point: an edge within a quarter of it, the nearest in a corner, else the centre', () => {
    expect(dockZoneAt(0.1, 0.5)).toBe('left')
    expect(dockZoneAt(0.9, 0.5)).toBe('right')
    expect(dockZoneAt(0.5, 0.05)).toBe('top')
    expect(dockZoneAt(0.5, 0.8)).toBe('bottom')
    expect(dockZoneAt(0.5, 0.5)).toBe('center')
    expect(dockZoneAt(0.26, 0.74)).toBe('center')
    expect(dockZoneAt(0.05, 0.2)).toBe('left')
    expect(dockZoneAt(0.2, 0.05)).toBe('top')
  })

  it('docks the timeline to the right of the library: the top row gains it, halving the library', () => {
    const docked = dockPanel(desk, 'timeline', ['library'], 'right')
    expectSameTree(docked, {
      kind: 'split',
      direction: 'row',
      sizes: [1 / 6, 1 / 6, 2 / 3],
      children: [
        { kind: 'panel', id: 'library' },
        { kind: 'panel', id: 'timeline' },
        { kind: 'panel', id: 'preview' },
      ],
    })
  })

  it('docks across the axis by splitting the target in half', () => {
    const docked = dockPanel(desk, 'timeline', ['preview'], 'bottom')
    expectSameTree(docked, {
      kind: 'split',
      direction: 'row',
      sizes: [1 / 3, 2 / 3],
      children: [
        { kind: 'panel', id: 'library' },
        {
          kind: 'split',
          direction: 'column',
          sizes: [0.5, 0.5],
          children: [
            { kind: 'panel', id: 'preview' },
            { kind: 'panel', id: 'timeline' },
          ],
        },
      ],
    })
  })

  it('stacks into the centre, showing the dropped panel; the split it left collapses', () => {
    const stacked = dockPanel(desk, 'library', ['timeline'], 'center')
    expectSameTree(stacked, {
      kind: 'split',
      direction: 'column',
      sizes: [0.55, 0.45],
      children: [
        { kind: 'panel', id: 'preview' },
        { kind: 'stack', ids: ['timeline', 'library'], active: 'library' },
      ],
    })
    const arrangement = { root: stacked, restore: {} }
    expect(isPanelOpen(arrangement, 'timeline')).toBe(true)
    expect(isPanelShowing(arrangement, 'timeline')).toBe(false)
    expect(isPanelShowing(arrangement, 'library')).toBe(true)
  })

  it('undocks a tab out of a stack onto another edge, or beside the tabs it leaves', () => {
    const stacked = dockPanel(desk, 'library', ['timeline'], 'center')
    // Back in the default's places: the library takes half of the preview's room.
    expectSameTree(
      dockPanel(stacked, 'library', ['preview'], 'left'),
      {
        kind: 'split',
        direction: 'column',
        sizes: [0.55, 0.45],
        children: [
          {
            kind: 'split',
            direction: 'row',
            sizes: [0.5, 0.5],
            children: [
              { kind: 'panel', id: 'library' },
              { kind: 'panel', id: 'preview' },
            ],
          },
          { kind: 'panel', id: 'timeline' },
        ],
      },
      'onto the preview',
    )
    expectSameTree(
      dockPanel(stacked, 'library', ['timeline', 'library'], 'right'),
      {
        kind: 'split',
        direction: 'column',
        sizes: [0.55, 0.45],
        children: [
          { kind: 'panel', id: 'preview' },
          {
            kind: 'split',
            direction: 'row',
            sizes: [0.5, 0.5],
            children: [
              { kind: 'panel', id: 'timeline' },
              { kind: 'panel', id: 'library' },
            ],
          },
        ],
      },
      'beside its own stack',
    )
  })

  it('changes nothing for a drop that would not move anything, or a frame that is not there', () => {
    expect(canDock('library', ['library'], 'left')).toBe(false)
    expect(canDock('library', ['library', 'timeline'], 'center')).toBe(false)
    expect(canDock('library', ['library', 'timeline'], 'top')).toBe(true)
    expect(dockPanel(desk, 'library', ['library'], 'right')).toBe(desk)
    expect(dockPanel(desk, 'library', ['library', 'preview'], 'right')).toBe(desk)
    const stacked = dockPanel(desk, 'library', ['timeline'], 'center')
    expect(dockPanel(stacked, 'library', ['timeline', 'library'], 'center')).toBe(stacked)
  })

  it("closing a stack's showing tab shows the next; reopening puts it back in the stack, showing", () => {
    let arrangement: PanelArrangement = { root: dockPanel(desk, 'preview', ['timeline'], 'center'), restore: {} }
    arrangement = { ...arrangement, root: dockPanel(arrangement.root!, 'library', ['timeline', 'preview'], 'center') }
    expect(arrangement.root).toEqual({ kind: 'stack', ids: ['timeline', 'preview', 'library'], active: 'library' })
    const shown = showPanel(arrangement, 'preview')
    expect(shown.root).toEqual({ kind: 'stack', ids: ['timeline', 'preview', 'library'], active: 'preview' })
    expect(showPanel(shown, 'preview')).toBe(shown)
    const closed = closePanel(shown, 'preview')
    expect(closed.root).toEqual({ kind: 'stack', ids: ['timeline', 'library'], active: 'library' })
    expect(closePanel(closed, 'library').root).toEqual({ kind: 'panel', id: 'timeline' })
    const reopened = openPanel(closed, 'preview')
    expect(reopened.root).toEqual({ kind: 'stack', ids: ['timeline', 'library', 'preview'], active: 'preview' })
  })

  it('round-trips a stacked layout, and refuses a malformed stack or one naming an unknown panel', () => {
    const storage = fakeStorage()
    const stacked = closePanel({ root: dockPanel(desk, 'library', ['timeline'], 'center'), restore: {} }, 'library')
    const restacked = openPanel(stacked, 'library')
    savePanelLayout(restacked, storage)
    expect(loadPanelLayout(storage)).toEqual(restacked)
    savePanelLayout(stacked, storage)
    expect(loadPanelLayout(storage)).toEqual(stacked)
    const stackOf = (ids: unknown, active: unknown) => ({
      kind: 'arrangement',
      root: { kind: 'split', direction: 'row', sizes: [1, 1], children: [{ kind: 'panel', id: 'preview' }, { kind: 'stack', ids, active }] },
      restore: {},
    })
    expect(parsePanelArrangement(stackOf(['library', 'timeline'], 'timeline'))).not.toBeNull()
    for (const bad of [
      stackOf(['library', 'scopes'], 'library'),
      stackOf(['library', 'timeline'], 'scopes'),
      stackOf(['library', 'timeline'], 'preview'),
      stackOf(['library'], 'library'),
      stackOf(['library', 'library'], 'library'),
      stackOf(['library', 'preview'], 'library'),
      stackOf('library', 'library'),
    ]) {
      expect(parsePanelArrangement(bad), JSON.stringify(bad)).toBeNull()
    }
    for (const text of ['{"kind":"arrangement","root":{"kind":"stack"', JSON.stringify(stackOf(['library', 'scopes'], 'library'))]) {
      expect(loadPanelLayout(fakeStorage({ [PANEL_LAYOUT_KEY]: text })), text).toBeNull()
    }
  })
})

describe('reordering tabs and dropping a tab at a place in a tab row (#1127)', () => {
  const desk = listLayout()
  // [Timeline, Media library] stacked along the bottom, the Preview alone above.
  const stacked = dockPanel(desk, 'library', ['timeline'], 'center')
  const stackIn = (root: PanelNode) => {
    const found = JSON.stringify(root).match(/"kind":"stack","ids":(\[[^\]]*\]),"active":"(\w+)"/)
    return found === null ? null : { ids: JSON.parse(found[1]) as string[], active: found[2] }
  }

  it('reorders a stack: the dragged tab lands at the gap, showing, and the stack keeps its place and share', () => {
    expect(stackIn(stacked)).toEqual({ ids: ['timeline', 'library'], active: 'library' })
    const reordered = insertTab(stacked, 'library', ['timeline', 'library'], 0)
    expect(stackIn(reordered)).toEqual({ ids: ['library', 'timeline'], active: 'library' })
    // Only the stack changed: the same splits, the same shares.
    expectSameTree(
      JSON.parse(JSON.stringify(reordered).replace('["library","timeline"]', '["timeline","library"]')),
      stacked,
    )
    // A tab behind another, dragged to the end, comes to the front.
    const back = insertTab(reordered, 'library', ['library', 'timeline'], 2)
    expect(stackIn(back)).toEqual({ ids: ['timeline', 'library'], active: 'library' })
    const behind = insertTab(reordered, 'timeline', ['library', 'timeline'], 0)
    expect(stackIn(behind)).toEqual({ ids: ['timeline', 'library'], active: 'timeline' })
  })

  it("puts another frame's panel into a stack at the gap, showing, and closes up where it was", () => {
    const three = insertTab(stacked, 'preview', ['timeline', 'library'], 1)
    expect(three).toEqual({ kind: 'stack', ids: ['timeline', 'preview', 'library'], active: 'preview' })
    expect(insertTab(stacked, 'preview', ['timeline', 'library'], 0)).toMatchObject({ ids: ['preview', 'timeline', 'library'] })
    expect(insertTab(stacked, 'preview', ['timeline', 'library'], 2)).toMatchObject({ ids: ['timeline', 'library', 'preview'] })
  })

  it("stacks a lone panel's frame, the dragged tab before or after it by the gap", () => {
    const before = insertTab(desk, 'timeline', ['library'], 0)
    expect(panelIdsIn(before)).toEqual(['timeline', 'library', 'preview'])
    expect(stackIn(before)).toEqual({ ids: ['timeline', 'library'], active: 'timeline' })
    const after = insertTab(desk, 'timeline', ['library'], 1)
    expect(stackIn(after)).toEqual({ ids: ['library', 'timeline'], active: 'timeline' })
    // The timeline left the bottom: the top row fills the area, as for a dock.
    expect(after).toMatchObject({ kind: 'split', direction: 'row' })
  })

  it("changes nothing on a lone panel's own tab row, at either gap beside a tab's own place, or at a gap that is not one", () => {
    for (const index of [0, 1]) {
      expect(canInsertTab('library', ['library'], index)).toBe(false)
      expect(insertTab(desk, 'library', ['library'], index)).toBe(desk)
    }
    // [timeline, library]: library sits between gaps 1 and 2, timeline between 0 and 1.
    for (const [id, index] of [['library', 1], ['library', 2], ['timeline', 0], ['timeline', 1]] as const) {
      expect(canInsertTab(id, ['timeline', 'library'], index), `${id} at ${index}`).toBe(false)
      expect(insertTab(stacked, id, ['timeline', 'library'], index)).toBe(stacked)
    }
    for (const index of [-1, 3, 0.5]) {
      expect(canInsertTab('preview', ['timeline', 'library'], index), `gap ${index}`).toBe(false)
      expect(insertTab(stacked, 'preview', ['timeline', 'library'], index)).toBe(stacked)
    }
    expect(canInsertTab('preview', ['timeline', 'library'], 1)).toBe(true)
    expect(canInsertTab('library', ['timeline', 'library'], 0)).toBe(true)
    // A frame nobody holds, or a split's panels, is not a tab row.
    expect(insertTab(stacked, 'preview', ['library'], 0)).toBe(stacked)
    expect(insertTab(desk, 'timeline', ['library', 'preview'], 1)).toBe(desk)
  })

  it('moves a tab one place left or right along its stack, and not past either end (the ≡ menu, #1127)', () => {
    const three = insertTab(stacked, 'preview', ['timeline', 'library'], 1) // [timeline, preview, library]
    expect(moveTab(three, 'preview', -1)).toMatchObject({ ids: ['preview', 'timeline', 'library'], active: 'preview' })
    expect(moveTab(three, 'preview', 1)).toMatchObject({ ids: ['timeline', 'library', 'preview'], active: 'preview' })
    expect(moveTab(three, 'timeline', -1)).toBe(three)
    expect(moveTab(three, 'library', 1)).toBe(three)
    expect(moveTab(three, 'timeline', 1)).toMatchObject({ ids: ['preview', 'timeline', 'library'], active: 'timeline' })
    // Not stacked: nothing to reorder.
    expect(moveTab(desk, 'library', 1)).toBe(desk)
  })

  it('keeps the new order and showing tab through storage', () => {
    const reordered = insertTab(stacked, 'library', ['timeline', 'library'], 0)
    const storage = fakeStorage()
    savePanelLayout({ root: reordered, restore: {} }, storage)
    expect(stackIn(loadPanelLayout(storage)!.root!)).toEqual({ ids: ['library', 'timeline'], active: 'library' })
  })
})

describe('the Timeline List rename (#1136)', () => {
  it('titles the timeline panel Timeline List and keeps its id, so a layout stored before the rename finds it in place', () => {
    expect(PANEL_TITLES.timeline).toBe('Timeline List')
    // An arrangement as a build before #1136 wrote it: the panel docked to
    // the right of the library, stacked in front of the preview.
    const stored =
      '{"kind":"arrangement","root":{"kind":"split","direction":"row","sizes":[0.4,0.6],"children":' +
      '[{"kind":"panel","id":"library"},{"kind":"stack","ids":["timeline","preview"],"active":"timeline"}]},' +
      '"restore":{}}'
    const loaded = loadPanelLayout(fakeStorage({ [PANEL_LAYOUT_KEY]: stored }))
    expect(loaded).toEqual({
      root: {
        kind: 'split',
        direction: 'row',
        sizes: [0.4, 0.6],
        children: [
          { kind: 'panel', id: 'library' },
          { kind: 'stack', ids: ['timeline', 'preview'], active: 'timeline' },
        ],
      },
      restore: {},
    })
    expect(loaded === null ? false : isPanelShowing(loaded, 'timeline')).toBe(true)
  })
})

describe('the graphical Timeline panel (#1137)', () => {
  it('is listed for View ▾ as Timeline, and shows in front of the Timeline List in a fresh layout (#1143)', () => {
    expect(PANEL_IDS).toContain('tracks')
    expect(PANEL_TITLES.tracks).toBe('Timeline')
    expect(isPanelShowing(defaultArrangement(), 'tracks')).toBe(true)
    expect(isPanelShowing(defaultArrangement(true), 'tracks')).toBe(true)
    // A layout stored before #1143 holds it only if the user opened it.
    expect(isPanelOpen(listArrangement(), 'tracks')).toBe(false)
  })

  it('loads a layout stored before it existed, with it closed and the rest where they were', () => {
    // As #1136's build wrote it: the Timeline List stacked in front of the
    // preview, to the right of the library.
    const stored =
      '{"kind":"arrangement","root":{"kind":"split","direction":"row","sizes":[0.4,0.6],"children":' +
      '[{"kind":"panel","id":"library"},{"kind":"stack","ids":["timeline","preview"],"active":"timeline"}]},' +
      '"restore":{}}'
    const loaded = loadPanelLayout(fakeStorage({ [PANEL_LAYOUT_KEY]: stored }))
    expect(loaded?.root).toEqual({
      kind: 'split',
      direction: 'row',
      sizes: [0.4, 0.6],
      children: [
        { kind: 'panel', id: 'library' },
        { kind: 'stack', ids: ['timeline', 'preview'], active: 'timeline' },
      ],
    })
    expect(loaded === null ? true : isPanelOpen(loaded, 'tracks')).toBe(false)
    // And #1103's bare tree still reads, as nothing but the new panel closed.
    const bare = JSON.stringify(listLayout())
    const fromBare = loadPanelLayout(fakeStorage({ [PANEL_LAYOUT_KEY]: bare }))
    expect(fromBare?.root).toEqual(listLayout())
    expect(fromBare === null ? true : isPanelOpen(fromBare, 'tracks')).toBe(false)
  })

  it('opens as a tab in front of the Timeline List, wherever that is, and beside everything without it', () => {
    const opened = openPanel(listArrangement(), 'tracks', false, 1280)
    expect(opened.root).toEqual({
      ...listLayout(),
      children: [
        (listLayout() as PanelSplit).children[0],
        { kind: 'stack', ids: ['timeline', 'tracks'], active: 'tracks' },
      ],
    })
    expect(isPanelShowing(opened, 'tracks')).toBe(true)
    // Into the Timeline List's stack, wherever the user put it.
    const stacked = parsePanelArrangement(
      JSON.parse(
        '{"kind":"arrangement","root":{"kind":"split","direction":"row","sizes":[0.4,0.6],"children":' +
          '[{"kind":"panel","id":"library"},{"kind":"stack","ids":["timeline","preview"],"active":"preview"}]},' +
          '"restore":{}}',
      ),
    ) as PanelArrangement
    expect((openPanel(stacked, 'tracks').root as PanelSplit).children[1]).toEqual({
      kind: 'stack',
      ids: ['timeline', 'preview', 'tracks'],
      active: 'tracks',
    })
    // With the Timeline List closed, it opens where the default puts it
    // (#1143): along the bottom, below the library and the preview.
    const withoutList = openPanel(closePanel(listArrangement(), 'timeline'), 'tracks', false, 1280)
    expect(withoutList.root).toMatchObject({ kind: 'split', direction: 'column' })
    expect(panelIdsIn(withoutList.root as PanelNode)).toEqual(['library', 'preview', 'tracks'])
    expect(sizesAt(withoutList.root as PanelNode, [])).toEqual([0.55, 0.45])
    // Closed and opened again, it goes back to the stack it was closed from.
    const reopened = openPanel(closePanel(opened, 'tracks'), 'tracks')
    expect(reopened.root).toEqual(opened.root)
  })
})

describe('the Inspector panel (#1140)', () => {
  it('is listed for View ▾ as Inspector after the Timeline List, and a fresh layout shows it (#1143)', () => {
    expect(PANEL_TITLES.inspector).toBe('Inspector')
    expect(PANEL_IDS.indexOf('inspector')).toBe(PANEL_IDS.indexOf('timeline') + 1)
    expect(isPanelShowing(defaultArrangement(), 'inspector')).toBe(true)
    // On a narrow window it is a tab behind the Timeline, in the bottom stack.
    expect(isPanelOpen(defaultArrangement(true), 'inspector')).toBe(true)
    expect(isPanelShowing(defaultArrangement(true), 'inspector')).toBe(false)
    // A layout stored before #1143 holds it only if the user opened it.
    expect(isPanelOpen(listArrangement(), 'inspector')).toBe(false)
  })

  it('opens where the default puts it (#1143): on the right at full height, or a tab beside the Timeline List on a narrow window, and back where it was', () => {
    // On a layout stored before #1143: the default's quarter of the width.
    const wide = openPanel(listArrangement(), 'inspector', false, 1280)
    expect(wide.root).toMatchObject({ kind: 'split', direction: 'row' })
    expect(panelIdsIn(wide.root!)).toEqual(['library', 'preview', 'timeline', 'inspector'])
    expectSameTree(splitAt(wide.root!, [])!.children[0], listLayout(), 'the editor, untouched beside it')
    expect(sizesAt(wide.root!, [])[1]).toBeCloseTo(0.25, 12)
    const narrow = openPanel(listArrangement(true), 'inspector', true, 360)
    expect(narrow.root).toMatchObject({ kind: 'split', direction: 'column' })
    expect((narrow.root as PanelSplit).children[2]).toEqual({ kind: 'stack', ids: ['timeline', 'inspector'], active: 'inspector' })
    expect(openPanel(closePanel(wide, 'inspector'), 'inspector').root).toEqual(wide.root)
  })
})

describe('moving a panel to an outer edge of the window (#1165)', () => {
  const leaf = (id: PanelId): PanelNode => ({ kind: 'panel', id })
  // The customer's case (#1163): the library on the left, and on the right
  // two panels one above the other, the preview over the Timeline List.
  const customerCase: PanelNode = {
    kind: 'split',
    direction: 'row',
    children: [leaf('library'), { kind: 'split', direction: 'column', children: [leaf('preview'), leaf('timeline')], sizes: [0.6, 0.4] }],
    sizes: [0.3, 0.7],
  }

  it('the customer’s case: the panel moved to the right edge is the root split’s last child, alone, at full height', () => {
    // The Timeline List, from the bottom right, to the right edge: it
    // leaves the column, and the preview it shared that column with spans
    // the right-hand side alone, to its left.
    const moved = dockPanelAtEdge(customerCase, 'timeline', 'right', 0.25)
    expectSameTree(moved, {
      kind: 'split',
      direction: 'row',
      children: [leaf('library'), leaf('preview'), leaf('timeline')],
      sizes: [0.3 * 0.75, 0.7 * 0.75, 0.25],
    })
    // The library, from the left, to the right edge: what is left is the
    // column, which the library now sits beside at full height.
    expectSameTree(dockPanelAtEdge(customerCase, 'library', 'right', 0.25), {
      kind: 'split',
      direction: 'row',
      children: [{ kind: 'split', direction: 'column', children: [leaf('preview'), leaf('timeline')], sizes: [0.6, 0.4] }, leaf('library')],
      sizes: [0.75, 0.25],
    })
  })

  it('puts the panel along each edge: wrapping what is left, or joining it when it already runs along that axis', () => {
    const layout = listLayout() // column[row[library, preview], timeline]
    const [libraryShare, previewShare] = (splitAt(layout, [0]) as PanelSplit).sizes
    const rest = { kind: 'split', direction: 'row', children: [leaf('library'), leaf('preview')], sizes: [libraryShare, previewShare] } as PanelNode
    // Left and right: once the timeline leaves, what is left is the row of
    // library and preview, so the timeline joins that row at its end.
    expectSameTree(dockPanelAtEdge(layout, 'timeline', 'left', 0.3), {
      kind: 'split',
      direction: 'row',
      children: [leaf('timeline'), leaf('library'), leaf('preview')],
      sizes: [0.3, libraryShare * 0.7, previewShare * 0.7],
    })
    expectSameTree(dockPanelAtEdge(layout, 'timeline', 'right', 0.3), {
      kind: 'split',
      direction: 'row',
      children: [leaf('library'), leaf('preview'), leaf('timeline')],
      sizes: [libraryShare * 0.7, previewShare * 0.7, 0.3],
    })
    // The preview to the left: what is left is a column, so a new row wraps it.
    expectSameTree(dockPanelAtEdge(layout, 'preview', 'left', 0.3), {
      kind: 'split',
      direction: 'row',
      children: [leaf('preview'), { kind: 'split', direction: 'column', children: [leaf('library'), leaf('timeline')], sizes: (layout as PanelSplit).sizes }],
      sizes: [0.3, 0.7],
    })
    // Top: the timeline leaves the bottom, and the row is all that is left,
    // so the panel and the row make a new column.
    expectSameTree(dockPanelAtEdge(layout, 'timeline', 'top', 0.5), {
      kind: 'split',
      direction: 'column',
      children: [leaf('timeline'), rest],
      sizes: [0.5, 0.5],
    })
    // Bottom, for the library: the root is already a column, so the
    // library joins it as its last child, and nothing nests.
    const bottom = dockPanelAtEdge(layout, 'library', 'bottom', 0.5)
    const [topShare, timelineShare] = (layout as PanelSplit).sizes
    expectSameTree(bottom, {
      kind: 'split',
      direction: 'column',
      children: [leaf('preview'), leaf('timeline'), leaf('library')],
      sizes: [topShare * 0.5, timelineShare * 0.5, 0.5],
    })
  })

  it('joins a root split along the same axis as its first or last child, rather than nesting another', () => {
    const row: PanelNode = { kind: 'split', direction: 'row', children: [leaf('library'), leaf('preview'), leaf('timeline')], sizes: [0.2, 0.5, 0.3] }
    const moved = dockPanelAtEdge(row, 'timeline', 'left', 0.4) as PanelSplit
    expect(moved.direction).toBe('row')
    expect(moved.children.map((child) => (child.kind === 'panel' ? child.id : child.kind))).toEqual(['timeline', 'library', 'preview'])
    // The others share what is left in proportion: 0.2 : 0.5 as before.
    expect(moved.sizes[0]).toBeCloseTo(0.4, 12)
    expect(moved.sizes[1] / moved.sizes[2]).toBeCloseTo(0.2 / 0.5, 12)
    expect(moved.sizes.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 12)
  })

  it('takes a panel out of a stack to the edge, and leaves the stack’s other tab in place', () => {
    const stacked: PanelNode = {
      kind: 'split',
      direction: 'row',
      children: [leaf('library'), { kind: 'stack', ids: ['preview', 'timeline'], active: 'timeline' }],
      sizes: [0.4, 0.6],
    }
    expectSameTree(dockPanelAtEdge(stacked, 'timeline', 'right', 0.25), {
      kind: 'split',
      direction: 'row',
      children: [leaf('library'), leaf('preview'), leaf('timeline')],
      sizes: [0.3, 0.45, 0.25],
    })
  })

  it('gives the same tree when nothing would change', () => {
    const row: PanelNode = { kind: 'split', direction: 'row', children: [leaf('library'), leaf('preview')], sizes: [0.4, 0.6] }
    // Already along that whole edge, alone.
    expect(canDockAtEdge(row, 'preview', 'right')).toBe(false)
    expect(dockPanelAtEdge(row, 'preview', 'right', 0.3)).toBe(row)
    expect(canDockAtEdge(row, 'library', 'left')).toBe(false)
    expect(dockPanelAtEdge(row, 'library', 'left', 0.3)).toBe(row)
    // The only panel open, and a panel that is not open.
    const alone = leaf('preview')
    for (const edge of ['left', 'right', 'top', 'bottom'] as const) {
      expect(dockPanelAtEdge(alone, 'preview', edge, 0.3)).toBe(alone)
      expect(dockPanelAtEdge(row, 'timeline', edge, 0.3)).toBe(row)
    }
    // But the other edges of that row, and the stack's tabs, do change.
    expect(canDockAtEdge(row, 'preview', 'left')).toBe(true)
    expect(canDockAtEdge(row, 'preview', 'top')).toBe(true)
    expect(canDockAtEdge({ kind: 'stack', ids: ['library', 'preview'], active: 'library' }, 'preview', 'right')).toBe(true)
    // In a stack at the right end of the row is not alone there.
    const stackedEnd: PanelNode = { ...row, children: [leaf('library'), { kind: 'stack', ids: ['preview', 'timeline'], active: 'preview' }] }
    expect(canDockAtEdge(stackedEnd, 'preview', 'right')).toBe(true)
  })

  it('every move keeps each open panel exactly once, and parses back', () => {
    const layouts: PanelNode[] = [listLayout(), listLayout(true), customerCase]
    for (const layout of layouts) {
      for (const id of panelIdsIn(layout)) {
        for (const edge of ['left', 'right', 'top', 'bottom'] as const) {
          const moved = dockPanelAtEdge(layout, id, edge, windowEdgeShare(edge, 1280))
          expect([...panelIdsIn(moved)].sort()).toEqual([...panelIdsIn(layout)].sort())
          expectSameTree(parsePanelArrangement({ kind: 'arrangement', root: moved, restore: {} })?.root ?? null, moved)
        }
      }
    }
  })

  it('a left or right edge is as wide as the guide opens beside everything; a top or bottom edge is half the height', () => {
    expect(windowEdgeShare('right', 1280)).toBeCloseTo(OUTSIDE_DEFAULT_WIDTH_PX / 1280, 12)
    expect(windowEdgeShare('left', 1280)).toBeCloseTo(OUTSIDE_DEFAULT_WIDTH_PX / 1280, 12)
    // Kept to openPanel's bounds on a small or a huge area, and a third when unknown.
    expect(windowEdgeShare('right', 500)).toBe(0.5)
    expect(windowEdgeShare('right', 4000)).toBe(0.2)
    expect(windowEdgeShare('left')).toBeCloseTo(1 / 3, 12)
    expect(windowEdgeShare('top', 1280)).toBe(WINDOW_EDGE_HEIGHT_SHARE)
    expect(windowEdgeShare('bottom')).toBe(0.5)
  })

  it('a dragged tab is over an outer edge within WINDOW_EDGE_BAND_PX of it, the nearer edge in a corner (part 2)', () => {
    const area = { left: 100, top: 50, right: 1100, bottom: 650 }
    const band = WINDOW_EDGE_BAND_PX
    // Inside each band, just in from the edge, and just short of the band's inner side.
    expect(windowEdgeAt(100, 300, area)).toBe('left')
    expect(windowEdgeAt(100 + band - 0.5, 300, area)).toBe('left')
    expect(windowEdgeAt(1099.5, 300, area)).toBe('right')
    expect(windowEdgeAt(1100 - band + 0.5, 300, area)).toBe('right')
    expect(windowEdgeAt(600, 50, area)).toBe('top')
    expect(windowEdgeAt(600, 649, area)).toBe('bottom')
    // At the band's inner side and beyond, no edge: the frame under the point is the target.
    expect(windowEdgeAt(100 + band, 300, area)).toBeNull()
    expect(windowEdgeAt(1100 - band, 300, area)).toBeNull()
    expect(windowEdgeAt(600, 50 + band, area)).toBeNull()
    expect(windowEdgeAt(600, 300, area)).toBeNull()
    // Outside the area, nothing.
    expect(windowEdgeAt(99, 300, area)).toBeNull()
    expect(windowEdgeAt(1100, 300, area)).toBeNull()
    expect(windowEdgeAt(600, 650, area)).toBeNull()
    // In a corner the nearer edge wins, and on a tie the first of left, right, top, bottom.
    expect(windowEdgeAt(102, 55, area)).toBe('left')
    expect(windowEdgeAt(105, 52, area)).toBe('top')
    expect(windowEdgeAt(1095, 648, area)).toBe('bottom')
    expect(windowEdgeAt(103, 53, area)).toBe('left')
    // A band of another width.
    expect(windowEdgeAt(130, 300, area, 40)).toBe('left')
    expect(windowEdgeAt(130, 300, area)).toBeNull()
  })
})

describe("the default's Timeline stack, before it lands (#1143, step 2b-ii-1)", () => {
  /**
   * The shape #1143 gives the default (the probe at 00:55 on the issue):
   * library and preview over the graphical Timeline and the Timeline List
   * stacked, the Timeline in front, and the Inspector on the right; on a
   * narrow window, the same in one column. Written out here because the
   * default itself changes in step 2b-ii-2.
   */
  function stackedDefault(narrow = false): PanelNode {
    const timelines: PanelNode = { kind: 'stack', ids: ['tracks', 'timeline'], active: 'tracks' }
    if (narrow) {
      return {
        kind: 'split',
        direction: 'column',
        sizes: [0.2, 0.3, 0.3, 0.2],
        children: [{ kind: 'panel', id: 'library' }, { kind: 'panel', id: 'preview' }, timelines, { kind: 'panel', id: 'inspector' }],
      }
    }
    return {
      kind: 'split',
      direction: 'row',
      sizes: [0.75, 0.25],
      children: [
        {
          kind: 'split',
          direction: 'column',
          sizes: [0.55, 0.45],
          children: [
            {
              kind: 'split',
              direction: 'row',
              sizes: [1 / 3, 2 / 3],
              children: [
                { kind: 'panel', id: 'library' },
                { kind: 'panel', id: 'preview' },
              ],
            },
            timelines,
          ],
        },
        { kind: 'panel', id: 'inspector' },
      ],
    }
  }
  const shown = (root: PanelNode): PanelArrangement => ({ root, restore: {} })
  /** The tab row's click: the tree with `id` in front (`showStackedPanel` through `showPanel`). */
  const choose = (root: PanelNode, id: PanelId) => showPanel(shown(root), id).root as PanelNode

  it('reads and applies the tabs in front of the stacks', () => {
    expect(frontTabs(stackedDefault())).toEqual(['tracks'])
    expect(frontTabs(listLayout())).toEqual([])
    expect(frontTabs(null)).toEqual([])
    const listInFront = withFrontTabs(stackedDefault(), ['timeline'])
    expect(frontTabs(listInFront)).toEqual(['timeline'])
    // The same choice applies to the narrow default, which stacks the same two.
    expect(frontTabs(withFrontTabs(stackedDefault(true), ['timeline']))).toEqual(['timeline'])
    // A choice that changes nothing gives back the same tree, and so does one
    // naming no panel of any stack.
    const tree = stackedDefault()
    expect(withFrontTabs(tree, ['tracks'])).toBe(tree)
    expect(withFrontTabs(tree, ['guide'])).toBe(tree)
    // Since 2b-ii-2 the default holds the stack, so a stored choice shows.
    expect(frontTabs(defaultArrangement(false, ['timeline']).root)).toEqual(['timeline'])
    expect(frontTabs(defaultArrangement(true, ['timeline']).root)).toEqual(['timeline'])
  })

  it('tells a tab choice apart from every other change to the tree', () => {
    const tree = stackedDefault()
    expect(onlyFrontTabsDiffer(tree, choose(tree, 'timeline'))).toBe(true)
    expect(onlyFrontTabsDiffer(tree, stackedDefault())).toBe(true)
    expect(onlyFrontTabsDiffer(null, null)).toBe(true)
    // A divider moved, a tab moved along its row, a panel closed or docked,
    // or the other width's default: each is a change to the layout.
    expect(onlyFrontTabsDiffer(tree, resizeSplit(tree, [], 0, -40, 1280))).toBe(false)
    expect(onlyFrontTabsDiffer(tree, moveTab(tree, 'timeline', -1))).toBe(false)
    expect(onlyFrontTabsDiffer(tree, closePanel(shown(tree), 'inspector').root)).toBe(false)
    expect(onlyFrontTabsDiffer(tree, dockPanel(tree, 'timeline', ['inspector'], 'center'))).toBe(false)
    expect(onlyFrontTabsDiffer(tree, stackedDefault(true))).toBe(false)
    expect(onlyFrontTabsDiffer(tree, null)).toBe(false)
  })

  it('stores a tab chosen while nothing is stored as the tab choice, and any other change as the arrangement', () => {
    const before = shown(stackedDefault())
    const listChosen = shown(choose(stackedDefault(), 'timeline'))
    // Nothing stored: the choice alone, so the layout keeps following the window.
    expect(layoutChangeToStore(true, before, listChosen)).toEqual({ kind: 'tabs', front: ['timeline'] })
    // A stored arrangement is stored again, tab and all.
    expect(layoutChangeToStore(false, before, listChosen)).toEqual({ kind: 'arrangement', arrangement: listChosen })
    // A divider moved while nothing is stored pins the layout, as it always has (#1103).
    const resized = shown(resizeSplit(stackedDefault(), [], 0, -40, 1280))
    expect(layoutChangeToStore(true, before, resized)).toEqual({ kind: 'arrangement', arrangement: resized })
    const closed = closePanel(before, 'inspector')
    expect(layoutChangeToStore(true, before, closed)).toEqual({ kind: 'arrangement', arrangement: closed })
  })

  it('keeps the tab choice in the layout key, where an arrangement or a reset replaces it', () => {
    const storage = fakeStorage()
    savePanelTabs(['timeline'], storage)
    expect(loadPanelTabs(storage)).toEqual(['timeline'])
    // Read as no arrangement, so the default for the window's width shows.
    expect(loadPanelLayout(storage)).toBeNull()
    savePanelLayout(listArrangement(), storage)
    expect(loadPanelTabs(storage)).toBeNull()
    savePanelTabs(['timeline'], storage)
    savePanelLayout(null, storage)
    expect(loadPanelTabs(storage)).toBeNull()
    expect(loadPanelLayout(storage)).toBeNull()
    // Malformed: not a panel, a panel twice, not a list, not JSON.
    for (const stored of [
      '{"kind":"tabs","front":["nope"]}',
      '{"kind":"tabs","front":["timeline","timeline"]}',
      '{"kind":"tabs","front":"timeline"}',
      '{not json',
    ]) {
      expect(loadPanelTabs(fakeStorage({ [PANEL_LAYOUT_KEY]: stored })), stored).toBeNull()
    }
    expect(loadPanelTabs(null)).toBeNull()
  })

  it("opens the graphical Timeline in front of the List when the List is stacked elsewhere, not in place of the whole layout", () => {
    // The probe's case (00:55 on #1143): the default's place for the
    // Timeline is a tab beside the List alone, and no frame here holds the
    // List alone. Before, the open fell through to the bare panel.
    const stacked: PanelArrangement = {
      root: {
        kind: 'split',
        direction: 'row',
        sizes: [0.7, 0.3],
        children: [
          {
            kind: 'split',
            direction: 'column',
            sizes: [0.5, 0.5],
            children: [
              { kind: 'panel', id: 'library' },
              { kind: 'stack', ids: ['preview', 'timeline'], active: 'preview' },
            ],
          },
          { kind: 'panel', id: 'inspector' },
        ],
      },
      restore: {},
    }
    for (const narrow of [false, true]) {
      const opened = openPanel(stacked, 'tracks', narrow, 1280, stackedDefault(narrow))
      expect(panelIdsIn(opened.root as PanelNode).sort(), `narrow ${narrow}`).toEqual(
        ['inspector', 'library', 'preview', 'timeline', 'tracks'],
      )
      expect(((opened.root as PanelSplit).children[0] as PanelSplit).children[1], `narrow ${narrow}`).toEqual({
        kind: 'stack',
        ids: ['preview', 'timeline', 'tracks'],
        active: 'tracks',
      })
    }
  })

  it('opens a panel where the stacked default puts it, and beside everything when its neighbour there is gone', () => {
    // The List closed from the stacked default: it goes back as a tab
    // beside the graphical Timeline, where the default has it.
    const withoutList = closePanel(shown(stackedDefault()), 'timeline')
    const fresh = { ...withoutList, restore: {} }
    const reopened = openPanel(fresh, 'timeline', false, 1280, stackedDefault())
    expect(((reopened.root as PanelSplit).children[0] as PanelSplit).children[1]).toEqual({
      kind: 'stack',
      ids: ['tracks', 'timeline'],
      active: 'timeline',
    })
    // Everything else docked into one stack: the Inspector goes where the
    // default has it, to the right of the rest.
    const oneStack: PanelArrangement = {
      root: { kind: 'stack', ids: ['library', 'preview', 'tracks', 'timeline'], active: 'preview' },
      restore: {},
    }
    const inspector = openPanel(oneStack, 'inspector', false, 1280, stackedDefault())
    expect(inspector.root).toMatchObject({ kind: 'split', direction: 'row' })
    expect(panelIdsIn(inspector.root as PanelNode)).toEqual(['library', 'preview', 'tracks', 'timeline', 'inspector'])
  })
})

describe('workspaces (#1143)', () => {
  const shapes = WORKSPACES.flatMap((workspace) => [
    { name: `${workspace.label}, wide`, root: workspace.wide },
    { name: `${workspace.label}, narrow`, root: workspace.narrow },
  ])

  it('lists Recording, Basic Editing and Advanced Editing, in that order, each with its own id', () => {
    expect(WORKSPACES.map(({ label }) => label)).toEqual(['Recording', 'Basic Editing', 'Advanced Editing'])
    expect(new Set(WORKSPACES.map(({ id }) => id)).size).toBe(WORKSPACES.length)
  })

  it.each(shapes)('$name holds only known panels, each at most once, and parses as a stored arrangement', ({ root }) => {
    const ids = panelIdsIn(root)
    expect(ids.every((id) => (PANEL_IDS as readonly string[]).includes(id))).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
    // Neither the guide, which the URL opens, nor nothing at all.
    expect(ids).not.toContain('guide')
    expect(ids.length).toBeGreaterThan(0)
    // Through JSON, as the browser stores it, and back unchanged.
    const stored = JSON.parse(JSON.stringify({ kind: 'arrangement', root, restore: {} }))
    // Sizes come back normalised to sum to exactly 1, so to within rounding.
    const rounded = (node: PanelNode): unknown =>
      node.kind === 'split' ? { ...node, sizes: node.sizes.map((size) => Math.round(size * 1e9)), children: node.children.map(rounded) } : node
    const parsed = parsePanelArrangement(stored)
    expect(parsed?.restore).toEqual({})
    expect(rounded(parsed!.root!)).toEqual(rounded(root))
  })

  it('every one holds the library, the preview and the Timeline List; the Inspector only in Advanced Editing', () => {
    for (const { root, name } of shapes) {
      expect(panelIdsIn(root), name).toEqual(expect.arrayContaining(['library', 'preview', 'timeline']))
    }
    const withInspector = shapes.filter(({ root }) => panelIdsIn(root).includes('inspector')).map(({ name }) => name)
    expect(withInspector).toEqual(['Advanced Editing, wide', 'Advanced Editing, narrow'])
  })

  it('Advanced Editing is the default with the timelines taller', () => {
    const advanced = WORKSPACES.find(({ id }) => id === 'advanced')!
    const wide = defaultPanelLayout()
    // The same tree, with only the editor column's sizes changed.
    const editor = (root: PanelNode) => (root as PanelSplit).children[0] as PanelSplit
    expect({ ...editor(advanced.wide), sizes: editor(wide).sizes }).toEqual(editor(wide))
    expect(editor(advanced.wide).sizes[1]).toBeGreaterThan(editor(wide).sizes[1])
    expect(panelIdsIn(advanced.narrow)).toEqual(panelIdsIn(defaultPanelLayout(true)))
  })

  it('Basic Editing puts the Timeline List in front of the Timeline', () => {
    const basic = WORKSPACES.find(({ id }) => id === 'basic')!
    for (const root of [basic.wide, basic.narrow]) {
      const stack = (root as PanelSplit).children[(root as PanelSplit).children.length - 1]
      expect(stack).toEqual({ kind: 'stack', ids: ['timeline', 'tracks'], active: 'timeline' })
    }
  })

  it('the arrangement is the shape for the window, with nothing to restore, and keeps an open guide open', () => {
    const recording = WORKSPACES[0]
    const closed = { root: defaultPanelLayout(), restore: {} }
    expect(workspaceArrangement(recording, closed)).toEqual({ root: recording.wide, restore: {} })
    expect(workspaceArrangement(recording, closed, true)).toEqual({ root: recording.narrow, restore: {} })
    // A closed panel's remembered place does not carry over: the Inspector,
    // which Recording leaves out, reopens where the default puts it.
    const withPlace = closePanel({ root: defaultPanelLayout(), restore: {} }, 'inspector')
    expect(withPlace.restore.inspector).toBeDefined()
    expect(workspaceArrangement(recording, withPlace).restore).toEqual({})
    // The guide open before is open after, beside the workspace.
    const guideOpen = openPanel(closed, 'guide', false, 1280)
    const chosen = workspaceArrangement(recording, guideOpen, false, 1280)
    expect(isPanelOpen(chosen, 'guide')).toBe(true)
    expect(panelIdsIn(chosen.root!).filter((id) => id !== 'guide').sort()).toEqual(panelIdsIn(recording.wide).sort())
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
    expect(() => savePanelLayout(listArrangement(), throwing)).not.toThrow()
  })

  it('round-trips a resized layout, with a panel closed (#1104)', () => {
    const storage = fakeStorage()
    const resized = { root: resizeSplit(listLayout(), [], 0, -120, 600), restore: {} }
    savePanelLayout(resized, storage)
    expect(loadPanelLayout(storage)).toEqual(resized)
    const closed = closePanel(resized, 'timeline')
    savePanelLayout(closed, storage)
    expect(loadPanelLayout(storage)).toEqual(closed)
  })

  it('forgets the layout on a reset, so the default applies again (#1104)', () => {
    const storage = fakeStorage()
    savePanelLayout(closePanel(listArrangement(), 'timeline'), storage)
    savePanelLayout(null, storage)
    expect(loadPanelLayout(storage)).toBeNull()
  })
})
