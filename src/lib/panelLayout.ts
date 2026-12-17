import { storageName } from './storageNames'

/**
 * The editor's panel layout (#1103, part 1 of the customer's #1102; the
 * design is ADR 0008). The editor is no longer a CSS grid of boxes that
 * size themselves from their content: it is a tree of **splits** whose
 * leaves are **panels**. A split lays its children side by side (`row`) or
 * one above the other (`column`), each child taking a fraction of the
 * split's room, and the dividers between children are what the user drags
 * to resize. A panel's size therefore comes from the layout alone, never
 * from what it holds — content taller than its panel scrolls inside it.
 *
 * Parts 2–4 extend this same tree: closing a panel removes its leaf
 * (#1104), docking and stacking move leaves and add tab groups (#1105), and
 * the user guide becomes one more panel id (#1106). New panels are one more
 * entry in `PANEL_IDS` plus their content in `App`.
 *
 * The tree persists per browser, like the library's view (#311), through
 * `storageName` (#1086), so a preview build never reads or writes the live
 * app's layout.
 */

/** Every panel the layout can hold, in the order a fresh layout lists them. */
export const PANEL_IDS = ['library', 'preview', 'timeline'] as const

export type PanelId = (typeof PANEL_IDS)[number]

/** The name each panel's tab shows, and its region's accessible name. */
export const PANEL_TITLES: Readonly<Record<PanelId, string>> = {
  library: 'Media library',
  preview: 'Preview',
  timeline: 'Timeline',
}

export interface PanelLeaf {
  kind: 'panel'
  id: PanelId
}

/**
 * Children side by side (`row`) or stacked top to bottom (`column`).
 * `sizes[i]` is child i's share of the split's room once the dividers are
 * taken out; the shares sum to 1.
 */
export interface PanelSplit {
  kind: 'split'
  direction: 'row' | 'column'
  children: PanelNode[]
  sizes: number[]
}

export type PanelNode = PanelLeaf | PanelSplit

/** Where a split sits in the tree: child indices from the root. */
export type SplitPath = readonly number[]

/** The divider's thickness in px. App.css's `.panel-divider` says the same. */
export const DIVIDER_PX = 4

/**
 * No panel is dragged smaller than this along the split's axis. Room for a
 * tab and a line of content, so a panel can never be dragged to nothing
 * and lost. A window too small to give every panel this much still shrinks
 * them all in proportion: the minimum bounds what a drag can do, not what
 * the window can.
 */
export const MIN_PANEL_PX = 80

/** One arrow press on a focused divider moves it this far; with Shift, `PANEL_LARGE_STEP_PX`. */
export const PANEL_STEP_PX = 10
export const PANEL_LARGE_STEP_PX = 50

/**
 * A window this narrow or narrower gets the stacked default arrangement.
 * The grid's single-column breakpoint before #1103 (App.css's 700px), for
 * the same reason: beside the preview, a third of a phone's width leaves
 * the library about 117px at 360, where its buttons wrap a word to a line.
 */
export const NARROW_WINDOW_PX = 700

/**
 * The default arrangement. On a desktop-width window: the media library
 * top-left, the preview top-right, the timeline along the bottom at full
 * width. It is the editor's arrangement before #1103, kept so nothing
 * moves on the customer's first load. The library keeps the third of the
 * width the grid gave it (`1fr 2fr`), and the top row a little over half
 * the height, near where the grid's `minmax(40dvh, 1fr)` top row usually
 * landed.
 *
 * On a narrow window (`narrow`), the three are stacked at full width, in
 * the same order, as the grid's single column stacked them. The default is
 * only ever what shows until the user moves a divider: from then on the
 * stored tree is used at every width, so the panels never rearrange
 * themselves under a layout the user chose.
 */
export function defaultPanelLayout(narrow = false): PanelNode {
  if (narrow) {
    return {
      kind: 'split',
      direction: 'column',
      sizes: [0.3, 0.35, 0.35],
      children: [
        { kind: 'panel', id: 'library' },
        { kind: 'panel', id: 'preview' },
        { kind: 'panel', id: 'timeline' },
      ],
    }
  }
  return {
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
      { kind: 'panel', id: 'timeline' },
    ],
  }
}

/** The split at `path`, or undefined when the path leads elsewhere. */
export function splitAt(root: PanelNode, path: SplitPath): PanelSplit | undefined {
  let node: PanelNode | undefined = root
  for (const index of path) {
    if (node?.kind !== 'split') return undefined
    node = node.children[index]
  }
  return node?.kind === 'split' ? node : undefined
}

/**
 * The tree with the divider after child `index` of the split at `path`
 * moved by `deltaPx`, given the split's room along its axis (`roomPx`,
 * dividers excluded). Only the two children either side of the divider
 * change, and neither is left under `MIN_PANEL_PX` by the move — a divider
 * dragged past the limit stops there. When the room cannot give both
 * neighbours the minimum (a tiny window), nothing changes. Returns the same
 * tree object when nothing changes, so a caller can skip a re-render.
 */
export function resizeSplit(
  root: PanelNode,
  path: SplitPath,
  index: number,
  deltaPx: number,
  roomPx: number,
): PanelNode {
  const split = splitAt(root, path)
  if (split === undefined || index < 0 || index + 1 >= split.children.length) return root
  if (!(roomPx > 0) || !Number.isFinite(deltaPx)) return root
  const before = split.sizes[index] * roomPx
  const after = split.sizes[index + 1] * roomPx
  const pair = before + after
  if (pair < 2 * MIN_PANEL_PX) return root
  const nextBefore = Math.min(Math.max(before + deltaPx, MIN_PANEL_PX), pair - MIN_PANEL_PX)
  if (Math.abs(nextBefore - before) < 1e-9) return root
  const sizes = split.sizes.slice()
  sizes[index] = nextBefore / roomPx
  sizes[index + 1] = (pair - nextBefore) / roomPx
  return replaceSplit(root, path, { ...split, sizes })
}

function replaceSplit(node: PanelNode, path: SplitPath, replacement: PanelSplit): PanelNode {
  if (path.length === 0) return replacement
  if (node.kind !== 'split') return node
  const [head, ...rest] = path
  const children = node.children.slice()
  children[head] = replaceSplit(children[head], rest, replacement)
  return { ...node, children }
}

/** Every panel id in the tree, in document order. */
export function panelIdsIn(node: PanelNode): PanelId[] {
  return node.kind === 'panel' ? [node.id] : node.children.flatMap(panelIdsIn)
}

function isPanelId(value: unknown): value is PanelId {
  return typeof value === 'string' && (PANEL_IDS as readonly string[]).includes(value)
}

/**
 * `value` as a layout, or null when it is not one this build can show:
 * malformed, a panel this build does not know, a panel twice or missing,
 * a split with fewer than two children or sizes that are not positive
 * numbers. Sizes are normalised to sum to exactly 1.
 */
export function parsePanelLayout(value: unknown): PanelNode | null {
  const node = parseNode(value, 0)
  if (node === null) return null
  const ids = panelIdsIn(node)
  if (ids.length !== PANEL_IDS.length || new Set(ids).size !== ids.length) return null
  return node
}

function parseNode(value: unknown, depth: number): PanelNode | null {
  if (depth > 8 || typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (record.kind === 'panel') return isPanelId(record.id) ? { kind: 'panel', id: record.id } : null
  if (record.kind !== 'split') return null
  if (record.direction !== 'row' && record.direction !== 'column') return null
  const { children, sizes } = record
  if (!Array.isArray(children) || !Array.isArray(sizes)) return null
  if (children.length < 2 || sizes.length !== children.length) return null
  if (!sizes.every((size) => typeof size === 'number' && Number.isFinite(size) && size > 0)) return null
  const parsed: PanelNode[] = []
  for (const child of children) {
    const node = parseNode(child, depth + 1)
    if (node === null) return null
    parsed.push(node)
  }
  const total = (sizes as number[]).reduce((sum, size) => sum + size, 0)
  return {
    kind: 'split',
    direction: record.direction,
    children: parsed,
    sizes: (sizes as number[]).map((size) => size / total),
  }
}

export const PANEL_LAYOUT_KEY = storageName('browser-video-editor.panel-layout')

/** The slice of Storage this needs; injectable so tests stay deterministic. */
export type PanelLayoutStorage = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): PanelLayoutStorage | null {
  // Accessing localStorage itself can throw (storage disabled entirely).
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/**
 * The remembered layout, or null when there is none this build can show —
 * nothing stored, a blocked store, or something malformed — and the
 * default arrangement for the window's width applies. Never throws.
 */
export function loadPanelLayout(storage: PanelLayoutStorage | null = defaultStorage()): PanelNode | null {
  try {
    const stored = storage?.getItem(PANEL_LAYOUT_KEY) ?? null
    return stored === null ? null : parsePanelLayout(JSON.parse(stored))
  } catch {
    return null
  }
}

/** Remembers the layout. Best-effort: a full or blocked store loses only the preference. */
export function savePanelLayout(
  layout: PanelNode,
  storage: PanelLayoutStorage | null = defaultStorage(),
): void {
  try {
    storage?.setItem(PANEL_LAYOUT_KEY, JSON.stringify(layout))
  } catch {
    // Losing the preference is acceptable; breaking the resize is not.
  }
}
