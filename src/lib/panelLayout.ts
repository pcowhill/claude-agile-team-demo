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
 * Parts 2–4 extend this same tree: closing a panel removes its leaf and
 * records where it was, so reopening puts it back (#1104, `closePanel` /
 * `openPanel`), docking and stacking move leaves and add tab groups (#1105), and
 * the user guide becomes one more panel id (#1106). New panels are one more
 * entry in `PANEL_IDS` plus their content in `App`.
 *
 * The tree persists per browser, like the library's view (#311), through
 * `storageName` (#1086), so a preview build never reads or writes the live
 * app's layout.
 */

/**
 * Every panel the layout can hold, in the order View ▾ lists them. The
 * user guide (#1106) is one a fresh layout does not hold: it opens
 * from Help ▾, F1 or a `#guide/…` link, and whether it is open is the URL
 * hash's to say (`useGuideLocation`), not the stored layout's.
 *
 * `tracks` is the graphical Timeline (#1137, ADR 0009). Since #1143 the
 * default arrangement holds it, as the tab in front of the Timeline List.
 * Its id is not `timeline` because that id is the Timeline List's, which
 * every stored layout already names (#1136).
 *
 * `inspector` (#1140) is the selected element's settings. Since #1143 the
 * default arrangement docks it on the right, or on a narrow window puts it
 * in the bottom stack. It also opens from View ▾, from a double-click on a
 * Timeline block, or from Properties in a Timeline List row's ⋯ menu.
 *
 * A layout stored before #1143 holds neither unless the user opened them;
 * one opened there goes where the default arrangement puts it (`openPanel`).
 */
export const PANEL_IDS = ['library', 'preview', 'tracks', 'timeline', 'inspector', 'guide'] as const

export type PanelId = (typeof PANEL_IDS)[number]

/**
 * The name each panel's tab shows, and its region's accessible name. The
 * `timeline` panel is titled Timeline List since #1136 (from the customer's
 * #1135), which frees "Timeline" for the graphical timeline. Its id stays
 * `timeline`, because the id is what a stored layout names: a layout saved
 * before the rename still finds the panel where it was.
 */
export const PANEL_TITLES: Readonly<Record<PanelId, string>> = {
  library: 'Media library',
  preview: 'Preview',
  tracks: 'Timeline',
  timeline: 'Timeline List',
  inspector: 'Inspector',
  guide: 'User Guide',
}

export interface PanelLeaf {
  kind: 'panel'
  id: PanelId
}

/**
 * Panels stacked in one area (#1105): a tab group. Its tab row shows every
 * panel in `ids`, in tab order, and only `active`'s content shows below
 * it. A group holds at least two panels; a group left with one is a plain
 * `PanelLeaf` again, so a frame with one tab is always a leaf.
 */
export interface PanelStack {
  kind: 'stack'
  ids: PanelId[]
  active: PanelId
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

export type PanelNode = PanelLeaf | PanelStack | PanelSplit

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
 * The width a panel the default arrangement does not hold (the user guide,
 * #1106) opens at, beside everything, when nothing says where it was: the
 * 24rem column the guide docked in before it was a panel (#478). As a share
 * of the area it is kept between `OUTSIDE_DEFAULT_MIN_SHARE` and
 * `OUTSIDE_DEFAULT_MAX_SHARE`, so a wide window does not leave it a sliver
 * and a small one still leaves the editor half.
 */
export const OUTSIDE_DEFAULT_WIDTH_PX = 384

/**
 * A panel that belongs with another one: opened with nothing saying where
 * it was, and no place for it among the open panels in the default
 * arrangement's shape, it goes in as a tab in front of that panel's frame,
 * while that panel is open. The graphical Timeline (#1137) is another view
 * of what the Timeline List shows, and #1135 asks for the two stacked at
 * the bottom. The default arrangement stacks them so since #1143, which
 * places it first; this is the fallback for a layout arranged unlike it.
 */
export const HOME_STACKS: Readonly<Partial<Record<PanelId, PanelId>>> = { tracks: 'timeline' }
export const OUTSIDE_DEFAULT_MIN_SHARE = 0.2
export const OUTSIDE_DEFAULT_MAX_SHARE = 0.5

/**
 * The default arrangement (#1143, from the customer's #1135). On a
 * desktop-width window: the media library top-left and the preview
 * top-right, as before; along the bottom, the graphical Timeline and the
 * Timeline List stacked as tabs, the Timeline in front; and the Inspector
 * docked on the right at the window's full height. The library keeps the
 * third of its row's width the pre-#1103 grid gave it (`1fr 2fr`), and the
 * top row a little over half the height. The Inspector takes a quarter of
 * the width (320px at 1280), near the 384px a panel the default does not
 * hold opens at (`OUTSIDE_DEFAULT_WIDTH_PX`).
 *
 * On a narrow window (`narrow`), the panels are one full-width column, as
 * the grid's single column stacked them: the library, the preview, and the
 * bottom stack, which there holds the Inspector too, as a third tab. A
 * fourth row would leave each a fifth of a phone's height, the library too
 * short to show one clip's row whole (measured on #1143's probe); a tab
 * keeps the three rows their sizes. The default is only ever what shows
 * until the user moves a divider: from then on the stored tree is used at
 * every width, so the panels never rearrange themselves under a layout the
 * user chose. Bringing a tab to the front does not count (#1143,
 * `layoutChangeToStore`). A browser that stored a layout before #1143
 * keeps it.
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
        { kind: 'stack', ids: ['tracks', 'timeline', 'inspector'], active: 'tracks' },
      ],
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
          { kind: 'stack', ids: ['tracks', 'timeline'], active: 'tracks' },
        ],
      },
      { kind: 'panel', id: 'inspector' },
    ],
  }
}

/** The library and the preview side by side, a third and two thirds, as the default's top row. */
const libraryBesidePreview = (sizes = [1 / 3, 2 / 3]): PanelNode => ({
  kind: 'split',
  direction: 'row',
  sizes,
  children: [
    { kind: 'panel', id: 'library' },
    { kind: 'panel', id: 'preview' },
  ],
})

/** The panels one above the other, at full width, as on a narrow window. */
const column = (sizes: number[], children: PanelNode[]): PanelNode => ({ kind: 'split', direction: 'column', sizes, children })

/** A workspace's id (#1143). */
export type WorkspaceId = 'recording' | 'basic' | 'advanced'

/**
 * A workspace (#1143, from the customer's #1135): a preset arrangement for
 * one way of using the editor, chosen from View ▾ › Workspace ▸. "The
 * presets should just be convenient starting points, and users should
 * still be able to customize their layout however they want": choosing one
 * stores it as the arrangement, which the user then changes as usual, and
 * Reset panel layout returns to the default. Each has a shape for a
 * desktop-width window and one for a narrow window (`NARROW_WINDOW_PX`),
 * where the panels are one full-width column, as in the default.
 */
export interface Workspace {
  id: WorkspaceId
  label: string
  wide: PanelNode
  narrow: PanelNode
}

/**
 * The workspaces, in View ▾'s order. Adding one is one entry here. A panel
 * a workspace leaves out is closed, and opens from View ▾ where the default
 * puts it.
 */
export const WORKSPACES: readonly Workspace[] = [
  {
    // Recording starts in the media library (Record ▾): a large preview
    // beside it to watch the take, and the Timeline List below, short, to
    // see it land. No Inspector or graphical Timeline.
    id: 'recording',
    label: 'Recording',
    wide: column([0.75, 0.25], [libraryBesidePreview([0.3, 0.7]), { kind: 'panel', id: 'timeline' }]),
    narrow: column(
      [0.25, 0.5, 0.25],
      [{ kind: 'panel', id: 'library' }, { kind: 'panel', id: 'preview' }, { kind: 'panel', id: 'timeline' }],
    ),
  },
  {
    // Arranging clips in rows: the Timeline List in front of the graphical
    // Timeline at the bottom, as the layout was before #1143. No Inspector:
    // a row holds its own settings.
    id: 'basic',
    label: 'Basic Editing',
    wide: column([0.55, 0.45], [libraryBesidePreview(), { kind: 'stack', ids: ['timeline', 'tracks'], active: 'timeline' }]),
    narrow: column(
      [0.3, 0.35, 0.35],
      [
        { kind: 'panel', id: 'library' },
        { kind: 'panel', id: 'preview' },
        { kind: 'stack', ids: ['timeline', 'tracks'], active: 'timeline' },
      ],
    ),
  },
  {
    // The default, with the timelines taller: more tracks in view, the
    // Inspector beside them.
    id: 'advanced',
    label: 'Advanced Editing',
    wide: {
      kind: 'split',
      direction: 'row',
      sizes: [0.75, 0.25],
      children: [
        column([0.4, 0.6], [libraryBesidePreview(), { kind: 'stack', ids: ['tracks', 'timeline'], active: 'tracks' }]),
        { kind: 'panel', id: 'inspector' },
      ],
    },
    narrow: column(
      [0.25, 0.3, 0.45],
      [
        { kind: 'panel', id: 'library' },
        { kind: 'panel', id: 'preview' },
        { kind: 'stack', ids: ['tracks', 'timeline', 'inspector'], active: 'tracks' },
      ],
    ),
  },
]

/**
 * The arrangement a workspace gives (#1143): its shape for the window's
 * width, with nothing to restore, so a panel it leaves out reopens where
 * the default puts it. An open User Guide panel stays open, put back where
 * `openPanel` places it, since whether the guide is open is the URL's to
 * say (`useGuideLocation`), not the arrangement's.
 */
export function workspaceArrangement(
  workspace: Workspace,
  current: PanelArrangement,
  narrow = false,
  areaWidth?: number,
): PanelArrangement {
  const arrangement: PanelArrangement = { root: narrow ? workspace.narrow : workspace.wide, restore: {} }
  return isPanelOpen(current, 'guide') ? openPanel(arrangement, 'guide', narrow, areaWidth) : arrangement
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

/** Every panel id in the tree, in document order; a stack's in tab order. */
export function panelIdsIn(node: PanelNode): PanelId[] {
  if (node.kind === 'panel') return [node.id]
  if (node.kind === 'stack') return node.ids.slice()
  return node.children.flatMap(panelIdsIn)
}

/**
 * The frame for `ids`: one panel's leaf, or a stack of them showing
 * `active` (the first when `active` is not among them).
 */
function frameOf(ids: readonly PanelId[], active: PanelId): PanelLeaf | PanelStack {
  if (ids.length === 1) return { kind: 'panel', id: ids[0] }
  return { kind: 'stack', ids: ids.slice(), active: ids.includes(active) ? active : ids[0] }
}

function isPanelId(value: unknown): value is PanelId {
  return typeof value === 'string' && (PANEL_IDS as readonly string[]).includes(value)
}

/**
 * `value` as a layout, or null when it is not one this build can show:
 * malformed, a panel this build does not know, a panel twice, not exactly
 * the three panels #1103's default held (the only bare tree #1103 wrote), a split with fewer than two children or sizes that are not positive
 * numbers, a stack (#1105) of fewer than two panels or showing one it does
 * not hold. Sizes are normalised to sum to exactly 1.
 */
export function parsePanelLayout(value: unknown): PanelNode | null {
  const node = parseNode(value, 0)
  if (node === null) return null
  // The panels #1103's bare tree always held: its default's. A panel added
  // since (the guide, #1106; the graphical Timeline and the Inspector, which
  // #1143 put in the default) was never in one.
  const ids = panelIdsIn(node)
  if (ids.length !== BARE_TREE_PANELS.length || !BARE_TREE_PANELS.every((id) => ids.includes(id))) return null
  return node
}

/**
 * The panels a bare tree, the only shape #1103 stored, holds: the default
 * arrangement of its day. A fixed list rather than read from
 * `defaultPanelLayout()`, which #1143 changed.
 */
const BARE_TREE_PANELS: readonly PanelId[] = ['library', 'preview', 'timeline']

function parseNode(value: unknown, depth: number): PanelNode | null {
  if (depth > 8 || typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (record.kind === 'panel') return isPanelId(record.id) ? { kind: 'panel', id: record.id } : null
  if (record.kind === 'stack') {
    const { ids, active } = record
    if (!Array.isArray(ids) || ids.length < 2 || !ids.every(isPanelId)) return null
    if (new Set(ids).size !== ids.length || !isPanelId(active) || !ids.includes(active)) return null
    return { kind: 'stack', ids: ids.slice(), active }
  }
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

/**
 * Where a closed panel goes back to (#1104): beside the neighbour it was
 * closed from, on the same side, along the same axis, at the share of the
 * split it had. The neighbour is named by the panels it holds — a panel, or
 * a split such as the top row — because a node has no identity of its own
 * that outlives a re-render or a reload.
 */
export interface PanelRestore {
  anchor: PanelId[]
  direction: 'row' | 'column'
  /**
   * `stack` (#1105): it was a tab in a stack, and `anchor` is the panels
   * left in that stack; it goes back in as a tab, and `direction` and
   * `size` say nothing.
   */
  side: 'before' | 'after' | 'stack'
  /** Its share of the split it was in, between 0 and 1. */
  size: number
}

/**
 * The whole layout (#1104): the open panels' tree, or null when every panel
 * is closed, and where each closed panel was. A panel in `PANEL_IDS` that
 * is not in `root` is closed; `restore` holds a place for it only when it
 * was closed from one, and a closed panel without one goes back to where
 * the default arrangement puts it.
 */
export interface PanelArrangement {
  root: PanelNode | null
  restore: Partial<Record<PanelId, PanelRestore>>
}

/**
 * The default arrangement for the window's width (`defaultPanelLayout`),
 * with nothing closed, and with the tabs `front` names in front of their
 * stacks: the tab choice made while nothing was stored (#1143).
 */
export function defaultArrangement(narrow = false, front: readonly PanelId[] = []): PanelArrangement {
  return { root: withFrontTabs(defaultPanelLayout(narrow), front), restore: {} }
}

/** Whether `id` is open in the arrangement. */
export function isPanelOpen(arrangement: PanelArrangement, id: PanelId): boolean {
  return arrangement.root !== null && panelIdsIn(arrangement.root).includes(id)
}

/** The path to the node holding exactly `ids` (in any order), or undefined. */
function pathToPanels(node: PanelNode, ids: readonly PanelId[], path: number[] = []): number[] | undefined {
  const held = panelIdsIn(node)
  if (held.length === ids.length && ids.every((id) => held.includes(id))) return path
  if (node.kind !== 'split') return undefined
  for (let index = 0; index < node.children.length; index += 1) {
    const found = pathToPanels(node.children[index], ids, [...path, index])
    if (found !== undefined) return found
  }
  return undefined
}

/** The path to the leaf or stack that holds `id`, or undefined. */
function pathToFrameOf(node: PanelNode, id: PanelId, path: number[] = []): number[] | undefined {
  if (node.kind !== 'split') return panelIdsIn(node).includes(id) ? path : undefined
  for (let index = 0; index < node.children.length; index += 1) {
    const found = pathToFrameOf(node.children[index], id, [...path, index])
    if (found !== undefined) return found
  }
  return undefined
}

function nodeAt(root: PanelNode, path: readonly number[]): PanelNode {
  let node = root
  for (const index of path) node = (node as PanelSplit).children[index]
  return node
}

function replaceAt(node: PanelNode, path: readonly number[], replacement: PanelNode): PanelNode {
  if (path.length === 0) return replacement
  const split = node as PanelSplit
  const [head, ...rest] = path
  const children = split.children.slice()
  children[head] = replaceAt(children[head], rest, replacement)
  return { ...split, children }
}

/**
 * The tree without panel `id`, and where it was. Its split's other children
 * share its room in proportion to their sizes, and a split left with one
 * child is replaced by that child, so the panels left still tile the area
 * with no gap. Removing the last panel leaves null, with no place to record.
 *
 * A panel in a stack (#1105) leaves the stack and nothing else: the stack
 * keeps its area, shows the tab after it when it was the one showing (the
 * tab before it when it was the last), and is a plain panel again when one
 * is left. Its place is the stack it was in.
 */
function removePanel(root: PanelNode, id: PanelId): { root: PanelNode | null; restore: PanelRestore | null } {
  const path = pathToFrameOf(root, id)
  if (path === undefined) return { root, restore: null }
  const frame = nodeAt(root, path)
  if (frame.kind === 'stack') {
    const at = frame.ids.indexOf(id)
    const ids = frame.ids.filter((each) => each !== id)
    const active = frame.active === id ? ids[Math.min(at, ids.length - 1)] : frame.active
    return {
      root: replaceAt(root, path, frameOf(ids, active)),
      restore: { anchor: ids, direction: 'row', side: 'stack', size: 0.5 },
    }
  }
  if (path.length === 0) return { root: null, restore: null }
  const parentPath = path.slice(0, -1)
  const index = path[path.length - 1]
  const parent = nodeAt(root, parentPath) as PanelSplit
  const first = index === 0
  const restore: PanelRestore = {
    anchor: panelIdsIn(parent.children[first ? 1 : index - 1]),
    direction: parent.direction,
    side: first ? 'before' : 'after',
    size: parent.sizes[index],
  }
  const children = parent.children.filter((_, each) => each !== index)
  const kept = parent.sizes.filter((_, each) => each !== index)
  const total = kept.reduce((sum, size) => sum + size, 0)
  const replacement: PanelNode =
    children.length === 1 ? children[0] : { ...parent, children, sizes: kept.map((size) => size / total) }
  return { root: replaceAt(root, parentPath, replacement), restore }
}

/**
 * The tree with panel `id` put back by `restore`: into the anchor's own
 * split when that split runs along the same axis, its siblings giving up
 * the share in proportion; otherwise the anchor and the panel become a new
 * split of their own, in the anchor's place. A panel closed from a stack
 * (#1105) goes back into it as the tab showing. Undefined when no node
 * holds exactly the anchor's panels any more.
 */
function insertPanel(root: PanelNode, id: PanelId, restore: PanelRestore): PanelNode | undefined {
  const anchorPath = pathToPanels(root, restore.anchor)
  if (anchorPath === undefined) return undefined
  if (restore.side === 'stack') {
    // Back in as a tab, showing — but only into a frame: when those panels
    // have been split apart since, there is no stack to go back into.
    const anchor = nodeAt(root, anchorPath)
    if (anchor.kind === 'split') return undefined
    return replaceAt(root, anchorPath, frameOf([...panelIdsIn(anchor), id], id))
  }
  // Kept off the extremes, so a place recorded in a very different split
  // still gives the panel, and the neighbour it shares with, real room.
  const size = Math.min(Math.max(restore.size, 0.1), 0.9)
  const leaf: PanelLeaf = { kind: 'panel', id }
  if (anchorPath.length > 0) {
    const parentPath = anchorPath.slice(0, -1)
    const parent = nodeAt(root, parentPath) as PanelSplit
    if (parent.direction === restore.direction) {
      const at = anchorPath[anchorPath.length - 1] + (restore.side === 'after' ? 1 : 0)
      const children = parent.children.slice()
      children.splice(at, 0, leaf)
      const sizes = parent.sizes.map((share) => share * (1 - size))
      sizes.splice(at, 0, size)
      return replaceAt(root, parentPath, { ...parent, children, sizes })
    }
  }
  const anchor = nodeAt(root, anchorPath)
  const split: PanelSplit = {
    kind: 'split',
    direction: restore.direction,
    children: restore.side === 'before' ? [leaf, anchor] : [anchor, leaf],
    sizes: restore.side === 'before' ? [size, 1 - size] : [1 - size, size],
  }
  return replaceAt(root, anchorPath, split)
}

/**
 * The arrangement with panel `id` closed (#1104): its leaf removed, and the
 * place it was recorded so reopening it puts it back. The same object when
 * it was not open.
 */
export function closePanel(arrangement: PanelArrangement, id: PanelId): PanelArrangement {
  if (arrangement.root === null || !isPanelOpen(arrangement, id)) return arrangement
  const { root, restore } = removePanel(arrangement.root, id)
  const rest = { ...arrangement.restore }
  if (restore === null) delete rest[id]
  else rest[id] = restore
  return { root, restore: rest }
}

/**
 * The arrangement with panel `id` open again (#1104). In order:
 * 1. where it was closed from, when that neighbour still exists;
 * 2. where the default arrangement for the window's width (`narrow`) puts
 *    it, among the panels open now — the default with every closed panel
 *    but this one taken out, and this one put back beside the neighbour it
 *    has there;
 * 3. with a home stack (`HOME_STACKS`: the graphical Timeline, #1137), as a
 *    tab in front of that panel, when it is open. This is also the fallback
 *    for a layout arranged unlike the default, where step 2's neighbour is
 *    not a frame of its own: the Timeline List stacked with the preview,
 *    say, when the default puts the graphical Timeline in a tab beside the
 *    List alone (#1143);
 * 4. beside everything, on the side and axis the default gives it, when it
 *    gives one that is not a tab;
 * 5. for a panel the default does not hold (the user guide, #1106), or one
 *    with nowhere above to go, beside everything: to the
 *    right, `OUTSIDE_DEFAULT_WIDTH_PX` wide when the area's width (`areaWidth`)
 *    is known; on a narrow window, along the bottom at half the height, since
 *    there the panels are one full-width column and a column to their right
 *    would leave it a third of a phone's width.
 * With nothing open it simply fills the area. The same object when it was
 * already open.
 *
 * `defaults` is the default arrangement to place by, `defaultPanelLayout`
 * for the window's width unless given: a test passes the shape #1143 gives
 * the default before the default itself changes.
 */
export function openPanel(
  arrangement: PanelArrangement,
  id: PanelId,
  narrow = false,
  areaWidth?: number,
  defaults: PanelNode = defaultPanelLayout(narrow),
): PanelArrangement {
  if (isPanelOpen(arrangement, id)) return arrangement
  const rest = { ...arrangement.restore }
  delete rest[id]
  const leaf: PanelLeaf = { kind: 'panel', id }
  if (arrangement.root === null) return { root: leaf, restore: rest }
  const stored = arrangement.restore[id]
  const restored = stored === undefined ? undefined : insertPanel(arrangement.root, id, stored)
  if (restored !== undefined) return { root: restored, restore: rest }
  const open = panelIdsIn(arrangement.root)
  let pruned: PanelNode | null = defaults
  for (const other of PANEL_IDS) {
    if (other !== id && !open.includes(other) && pruned !== null) pruned = removePanel(pruned, other).root
  }
  const inDefault = pruned === null ? null : removePanel(pruned, id).restore
  // Each place in turn, the first that fits the panels open now. Before
  // #1143 the last resort was the default's place anchored on everything,
  // and failing that the bare panel: a tab cannot go into a split, so a tab
  // place whose neighbour had moved replaced the whole layout with the one
  // panel (found by #1143's probe, 2026-12-19 00:55 on the issue).
  const places = [
    inDefault,
    homeStackPlace(arrangement.root, id),
    inDefault === null || inDefault.side === 'stack' ? null : { ...inDefault, anchor: open },
    outsideDefaultPlace(open, narrow, areaWidth),
  ]
  for (const place of places) {
    const placed = place === null ? undefined : insertPanel(arrangement.root, id, place)
    if (placed !== undefined) return { root: placed, restore: rest }
  }
  return { root: leaf, restore: rest }
}

/** A tab in the frame of the panel `id` belongs with (`HOME_STACKS`), when that panel is open. */
function homeStackPlace(root: PanelNode, id: PanelId): PanelRestore | null {
  const home = HOME_STACKS[id]
  const path = home === undefined ? undefined : pathToFrameOf(root, home)
  if (path === undefined) return null
  return { anchor: panelIdsIn(nodeAt(root, path)), direction: 'row', side: 'stack', size: 0.5 }
}

/** Where `openPanel` puts a panel the default does not hold, beside the panels `open`. */
function outsideDefaultPlace(open: PanelId[], narrow: boolean, areaWidth: number | undefined): PanelRestore {
  if (narrow) return { anchor: open, direction: 'column', side: 'after', size: 0.5 }
  const share =
    areaWidth === undefined || !(areaWidth > 0)
      ? 1 / 3
      : Math.min(Math.max(OUTSIDE_DEFAULT_WIDTH_PX / areaWidth, OUTSIDE_DEFAULT_MIN_SHARE), OUTSIDE_DEFAULT_MAX_SHARE)
  return { anchor: open, direction: 'row', side: 'after', size: share }
}

/** Where a dragged tab is dropped on a frame (#1105): an edge, or the centre, which stacks. */
export type DockZone = 'left' | 'right' | 'top' | 'bottom' | 'center'

/** The edge band a drop zone covers, as a share of the frame's width or height. */
export const DOCK_EDGE_SHARE = 0.25

/**
 * The zone of a frame under a point (#1105), the point given as fractions
 * of the frame's width (`fx`) and height (`fy`) from its top-left corner.
 * Within `DOCK_EDGE_SHARE` of an edge it is that edge — the nearest, in a
 * corner — and otherwise the centre. Premiere's drop zones, without its
 * drawn targets: the whole frame is the target.
 */
export function dockZoneAt(fx: number, fy: number): DockZone {
  const edges: [DockZone, number][] = [
    ['left', fx],
    ['right', 1 - fx],
    ['top', fy],
    ['bottom', 1 - fy],
  ]
  let best: DockZone = 'center'
  let nearest = DOCK_EDGE_SHARE
  for (const [zone, distance] of edges) {
    if (distance < nearest) {
      best = zone
      nearest = distance
    }
  }
  return best
}

/**
 * Whether dropping `id` on the frame holding `target` in `zone` would
 * change anything. A panel dropped on its own frame when it is alone
 * there, or on the centre of the stack it is already in, would not, and
 * the view shows no drop zone for it.
 */
export function canDock(id: PanelId, target: readonly PanelId[], zone: DockZone): boolean {
  if (!target.includes(id)) return true
  return target.length > 1 && zone !== 'center'
}

/**
 * The tree with panel `id` docked against the frame holding `target`
 * (#1105), the panels of a frame as the view shows them:
 * - `center` stacks it into that frame as a tab, showing;
 * - an edge splits that frame in half, the panel on that side. When the
 *   frame's own split already runs along that axis, the panel joins it
 *   beside the frame instead of nesting a split, and takes half the
 *   frame's share.
 *
 * The panel leaves wherever it was first, exactly as closing it would
 * (its neighbours take its room), so dragging a tab out of a stack onto an
 * edge of the same stack undocks it beside the panels left there. The same
 * tree when nothing would change (`canDock`) or `target` names no frame.
 */
export function dockPanel(root: PanelNode, id: PanelId, target: readonly PanelId[], zone: DockZone): PanelNode {
  if (!canDock(id, target, zone)) return root
  const held = panelIdsIn(root)
  if (!held.includes(id) || !target.every((each) => held.includes(each))) return root
  const framePath = pathToPanels(root, target)
  if (framePath === undefined || nodeAt(root, framePath).kind === 'split') return root
  const removed = removePanel(root, id).root
  const rest = target.filter((each) => each !== id)
  if (removed === null || rest.length === 0) return root
  const path = pathToPanels(removed, rest)
  if (path === undefined) return root
  const frame = nodeAt(removed, path)
  if (zone === 'center') return replaceAt(removed, path, frameOf([...panelIdsIn(frame), id], id))
  const direction = zone === 'left' || zone === 'right' ? 'row' : 'column'
  const before = zone === 'left' || zone === 'top'
  const leaf: PanelLeaf = { kind: 'panel', id }
  if (path.length > 0) {
    const parentPath = path.slice(0, -1)
    const parent = nodeAt(removed, parentPath) as PanelSplit
    if (parent.direction === direction) {
      const index = path[path.length - 1]
      const half = parent.sizes[index] / 2
      const children = parent.children.slice()
      const sizes = parent.sizes.slice()
      children.splice(before ? index : index + 1, 0, leaf)
      sizes.splice(index, 1, half, half)
      return replaceAt(removed, parentPath, { ...parent, children, sizes })
    }
  }
  return replaceAt(removed, path, {
    kind: 'split',
    direction,
    children: before ? [leaf, frame] : [frame, leaf],
    sizes: [0.5, 0.5],
  })
}

/** An outer edge of the whole panel area (#1165). */
export type WindowEdge = 'left' | 'right' | 'top' | 'bottom'

/**
 * A panel moved to the top or bottom edge (#1165) takes this share of the
 * area's height: half, as `openPanel` gives a panel opened along the
 * bottom of a narrow window. One moved to the left or right edge is
 * `OUTSIDE_DEFAULT_WIDTH_PX` wide (`windowEdgeShare`).
 */
export const WINDOW_EDGE_HEIGHT_SHARE = 0.5

/**
 * The share of the area a panel moved to `edge` takes (#1165). Left or
 * right, the width the user guide opens at beside everything (#1106):
 * `OUTSIDE_DEFAULT_WIDTH_PX`, kept between the same shares `openPanel`
 * keeps it to, or a third when the area's width is not known. Top or
 * bottom, `WINDOW_EDGE_HEIGHT_SHARE`.
 */
export function windowEdgeShare(edge: WindowEdge, areaWidth?: number): number {
  if (edge === 'top' || edge === 'bottom') return WINDOW_EDGE_HEIGHT_SHARE
  return outsideDefaultPlace([], false, areaWidth).size
}

/**
 * Whether moving `id` to the outer `edge` (#1165) would change anything.
 * It would not when `id` is not open, when it is the only panel open, or
 * when it already runs along that whole edge alone: the first (left, top)
 * or last (right, bottom) child of a root split along that edge's axis.
 */
export function canDockAtEdge(root: PanelNode, id: PanelId, edge: WindowEdge): boolean {
  if (!panelIdsIn(root).includes(id)) return false
  if (root.kind === 'panel') return false
  if (root.kind === 'stack') return true
  const direction = edge === 'left' || edge === 'right' ? 'row' : 'column'
  if (root.direction !== direction) return true
  const end = edge === 'left' || edge === 'top' ? root.children[0] : root.children[root.children.length - 1]
  return !(end.kind === 'panel' && end.id === id)
}

/**
 * The tree with panel `id` along one outer edge of the whole area (#1165),
 * the customer's #1163: "above everything, below everything, to the right
 * of everything, or to the left of everything". `dockPanel` docks against
 * one frame, so a panel docked beside one of two panels in a column only
 * ever shares that one panel's height. This spans the whole edge.
 *
 * The panel leaves wherever it was first, exactly as `dockPanel` has it
 * leave. What is left is then wrapped in a split along the edge's axis,
 * with the panel on that side, taking `share` of the area. When what is
 * left is already a split along that axis, the panel joins it as its
 * first or last child instead, so no split is nested, and the others give
 * up the share in proportion. The same tree when nothing would change
 * (`canDockAtEdge`).
 */
export function dockPanelAtEdge(root: PanelNode, id: PanelId, edge: WindowEdge, share: number): PanelNode {
  if (!canDockAtEdge(root, id, edge)) return root
  const removed = removePanel(root, id).root
  if (removed === null) return root
  const direction = edge === 'left' || edge === 'right' ? 'row' : 'column'
  const first = edge === 'left' || edge === 'top'
  // Kept off the extremes, as a restored place is, so both sides keep room.
  const size = Math.min(Math.max(Number.isFinite(share) ? share : 0.5, 0.1), 0.9)
  const leaf: PanelLeaf = { kind: 'panel', id }
  if (removed.kind === 'split' && removed.direction === direction) {
    const sizes = removed.sizes.map((each) => each * (1 - size))
    return {
      ...removed,
      children: first ? [leaf, ...removed.children] : [...removed.children, leaf],
      sizes: first ? [size, ...sizes] : [...sizes, size],
    }
  }
  return {
    kind: 'split',
    direction,
    children: first ? [leaf, removed] : [removed, leaf],
    sizes: first ? [size, 1 - size] : [1 - size, size],
  }
}

/**
 * How near an outer edge of the panel area, in px, a dragged tab moves its
 * panel along that whole edge (#1165): a band this wide inside each edge.
 * Narrow, so it takes as little as it can from the frames and tab rows
 * under it, which keep their own drops (#1105, #1127) everywhere else: the
 * top band takes the upper part of the top frames' tab rows, and leaves
 * the lower part, where the tabs' middles are, to the tab drops.
 */
export const WINDOW_EDGE_BAND_PX = 12

/** A box in page px, as `getBoundingClientRect` gives it. */
export interface AreaBox {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * The outer edge of `area` whose band (`band` px inside it) holds the point
 * (`x`, `y`), or null when the point is in no band or outside the area
 * (#1165). In a corner, where two bands cross, the nearer edge wins, and on
 * a tie the first of left, right, top and bottom.
 */
export function windowEdgeAt(x: number, y: number, area: AreaBox, band = WINDOW_EDGE_BAND_PX): WindowEdge | null {
  if (x < area.left || x >= area.right || y < area.top || y >= area.bottom) return null
  const distances: [WindowEdge, number][] = [
    ['left', x - area.left],
    ['right', area.right - x],
    ['top', y - area.top],
    ['bottom', area.bottom - y],
  ]
  let best: WindowEdge | null = null
  let nearest = band
  for (const [edge, distance] of distances) {
    if (distance < nearest) {
      best = edge
      nearest = distance
    }
  }
  return best
}

/**
 * Whether dropping `id`'s tab into the tab row of the frame holding
 * `target`, at gap `index` (0 before the first tab, `target.length` after
 * the last), would change anything (#1127). It would not on a lone panel's
 * own tab row, nor at either gap beside the tab's own place in its stack,
 * and the view shows no insertion marker there.
 */
export function canInsertTab(id: PanelId, target: readonly PanelId[], index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index > target.length) return false
  const at = target.indexOf(id)
  if (at === -1) return true
  return target.length > 1 && index !== at && index !== at + 1
}

/**
 * The tree with panel `id`'s tab put into the tab row of the frame holding
 * `target` at gap `index` (#1127), the panels of a frame in the order the
 * view shows its tabs, showing:
 * - in its own stack, the tabs are reordered, and the stack keeps its area;
 * - in another frame, the panel leaves wherever it was, exactly as for a
 *   dock (`dockPanel`), and joins that frame's tabs at that place. A lone
 *   panel's frame becomes a stack of two.
 * The same tree when nothing would change (`canInsertTab`) or `target`
 * names no frame.
 */
export function insertTab(root: PanelNode, id: PanelId, target: readonly PanelId[], index: number): PanelNode {
  if (!canInsertTab(id, target, index)) return root
  const held = panelIdsIn(root)
  if (!held.includes(id) || !target.every((each) => held.includes(each))) return root
  const framePath = pathToPanels(root, target)
  if (framePath === undefined) return root
  const frame = nodeAt(root, framePath)
  if (frame.kind === 'split') return root
  const ids = panelIdsIn(frame)
  const at = ids.indexOf(id)
  if (at !== -1) {
    // Its own stack: the gap counts the tabs as they are, this one among
    // them, so a gap after it lands one place earlier once it is lifted out.
    const order = ids.filter((each) => each !== id)
    order.splice(index > at ? index - 1 : index, 0, id)
    return replaceAt(root, framePath, frameOf(order, id))
  }
  const removed = removePanel(root, id).root
  if (removed === null) return root
  const path = pathToPanels(removed, ids)
  if (path === undefined) return root
  const order = ids.slice()
  order.splice(index, 0, id)
  return replaceAt(removed, path, frameOf(order, id))
}

/**
 * The tree with panel `id`'s tab moved one place left (`-1`) or right
 * (`1`) along its stack's tab row (#1127): the ≡ panel menu's keyboard
 * route to reordering. The same tree when it is not stacked or is already
 * at that end.
 */
export function moveTab(root: PanelNode, id: PanelId, step: -1 | 1): PanelNode {
  const path = pathToFrameOf(root, id)
  if (path === undefined) return root
  const frame = nodeAt(root, path)
  if (frame.kind !== 'stack') return root
  const at = frame.ids.indexOf(id)
  return insertTab(root, id, frame.ids, step < 0 ? at - 1 : at + 2)
}

/**
 * The tree with panel `id`'s tab brought to the front of its stack
 * (#1105). The same tree when it is not stacked, already showing, or not
 * open.
 */
export function showStackedPanel(root: PanelNode, id: PanelId): PanelNode {
  const path = pathToFrameOf(root, id)
  if (path === undefined) return root
  const frame = nodeAt(root, path)
  if (frame.kind !== 'stack' || frame.active === id) return root
  return replaceAt(root, path, { ...frame, active: id })
}

/** Whether `id` is open and its content showing: not a tab behind another in a stack (#1105). */
export function isPanelShowing(arrangement: PanelArrangement, id: PanelId): boolean {
  if (arrangement.root === null) return false
  const path = pathToFrameOf(arrangement.root, id)
  if (path === undefined) return false
  const frame = nodeAt(arrangement.root, path)
  return frame.kind !== 'stack' || frame.active === id
}

/**
 * The arrangement with panel `id` showing (#1105): opened when it is
 * closed (`openPanel`), its tab brought to the front when it is stacked
 * behind another. The same object when it already shows.
 */
export function showPanel(
  arrangement: PanelArrangement,
  id: PanelId,
  narrow = false,
  areaWidth?: number,
): PanelArrangement {
  if (!isPanelOpen(arrangement, id)) return openPanel(arrangement, id, narrow, areaWidth)
  const root = showStackedPanel(arrangement.root as PanelNode, id)
  return root === arrangement.root ? arrangement : { ...arrangement, root }
}

/** The tab in front of each stack in the tree (#1143), in document order. */
export function frontTabs(root: PanelNode | null): PanelId[] {
  if (root === null || root.kind === 'panel') return []
  if (root.kind === 'stack') return [root.active]
  return root.children.flatMap(frontTabs)
}

/**
 * The tree with each stack showing the first of `front` it holds (#1143),
 * and a stack that holds none of them as it was. The same tree when that
 * changes nothing.
 */
export function withFrontTabs(root: PanelNode, front: readonly PanelId[]): PanelNode {
  if (root.kind === 'panel') return root
  if (root.kind === 'stack') {
    const active = front.find((id) => root.ids.includes(id))
    return active === undefined || active === root.active ? root : { ...root, active }
  }
  const children = root.children.map((child) => withFrontTabs(child, front))
  return children.every((child, index) => child === root.children[index]) ? root : { ...root, children }
}

/**
 * Whether two trees differ at most in which tab is in front of their
 * stacks (#1143): the same splits, sizes, frames and tab order.
 */
export function onlyFrontTabsDiffer(a: PanelNode | null, b: PanelNode | null): boolean {
  if (a === null || b === null) return a === b
  if (a.kind === 'panel') return b.kind === 'panel' && a.id === b.id
  if (a.kind === 'stack') return b.kind === 'stack' && a.ids.length === b.ids.length && a.ids.every((id, i) => id === b.ids[i])
  return (
    b.kind === 'split' &&
    a.direction === b.direction &&
    a.children.length === b.children.length &&
    a.sizes.every((size, i) => size === b.sizes[i]) &&
    a.children.every((child, i) => onlyFrontTabsDiffer(child, b.children[i]))
  )
}

/**
 * What a change to the arrangement shown is remembered as (#1143): the
 * whole arrangement, or only which tabs were brought to the front.
 */
export type PanelLayoutChange =
  | { kind: 'arrangement'; arrangement: PanelArrangement }
  | { kind: 'tabs'; front: PanelId[] }

/**
 * What changing the arrangement shown (`shown`) to `next` stores (#1143,
 * option 1 at 00:55 on the issue). While nothing is stored (`derived`), the
 * default for the window's width shows and follows the window across
 * `NARROW_WINDOW_PX` (#1103), and a change that only brings another tab to
 * the front of a stack keeps that: it stores the tab choice, which is
 * applied to whichever default shows (`withFrontTabs`). Storing the
 * arrangement would pin the default of the moment at every width from the
 * first tab click, which with the default holding a stack is likely one of
 * a new user's first actions; the guide's derived opening (#1106) avoids
 * pinning for the same reason. Any other change, or any change once an
 * arrangement is stored, stores the arrangement.
 */
export function layoutChangeToStore(
  derived: boolean,
  shown: PanelArrangement,
  next: PanelArrangement,
): PanelLayoutChange {
  if (derived && onlyFrontTabsDiffer(shown.root, next.root)) return { kind: 'tabs', front: frontTabs(next.root) }
  return { kind: 'arrangement', arrangement: next }
}

function parseRestore(value: unknown): PanelRestore | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  const { anchor, direction, side, size } = record
  if (!Array.isArray(anchor) || anchor.length === 0 || !anchor.every(isPanelId)) return null
  if (direction !== 'row' && direction !== 'column') return null
  if (side !== 'before' && side !== 'after' && side !== 'stack') return null
  if (typeof size !== 'number' || !(size > 0 && size < 1)) return null
  return { anchor: anchor.slice(), direction, side, size }
}

/**
 * `value` as an arrangement, or null when it is not one this build can
 * show. Two shapes are read: `{ kind: 'arrangement', root, restore }`,
 * written since #1104, whose tree may hold any of the panels (each once)
 * or be null; and a bare tree, as #1103 wrote it, which must hold every
 * panel and is read as nothing closed. A place that cannot be read is
 * dropped rather than refusing the whole layout: the panel then reopens
 * where the default puts it.
 */
export function parsePanelArrangement(value: unknown): PanelArrangement | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (record.kind !== 'arrangement') {
    const root = parsePanelLayout(value)
    return root === null ? null : { root, restore: {} }
  }
  let root: PanelNode | null = null
  if (record.root !== null) {
    root = parseNode(record.root, 0)
    if (root === null) return null
    const ids = panelIdsIn(root)
    if (new Set(ids).size !== ids.length) return null
  }
  const restore: Partial<Record<PanelId, PanelRestore>> = {}
  if (typeof record.restore === 'object' && record.restore !== null) {
    for (const [id, place] of Object.entries(record.restore as Record<string, unknown>)) {
      const parsed = parseRestore(place)
      if (isPanelId(id) && parsed !== null && (root === null || !panelIdsIn(root).includes(id))) {
        restore[id] = parsed
      }
    }
  }
  return { root, restore }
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
 * The remembered arrangement, or null when there is none this build can
 * show — nothing stored, a blocked store, something malformed, or the
 * layout reset (#1104) — and the default arrangement for the window's
 * width applies. Never throws.
 */
export function loadPanelLayout(storage: PanelLayoutStorage | null = defaultStorage()): PanelArrangement | null {
  try {
    const stored = storage?.getItem(PANEL_LAYOUT_KEY) ?? null
    return stored === null ? null : parsePanelArrangement(JSON.parse(stored))
  } catch {
    return null
  }
}

/**
 * The remembered tab choice (#1143): the tabs brought to the front of the
 * default arrangement's stacks while no arrangement was stored
 * (`layoutChangeToStore`), or null when there is none. It shares the
 * layout's key, as `{ kind: 'tabs', front }`, so storing an arrangement
 * replaces it and Reset panel layout, which writes `null` there, forgets
 * it. Never throws.
 */
export function loadPanelTabs(storage: PanelLayoutStorage | null = defaultStorage()): PanelId[] | null {
  try {
    const stored = storage?.getItem(PANEL_LAYOUT_KEY) ?? null
    const value: unknown = stored === null ? null : JSON.parse(stored)
    if (typeof value !== 'object' || value === null) return null
    const { kind, front } = value as Record<string, unknown>
    if (kind !== 'tabs' || !Array.isArray(front) || !front.every(isPanelId)) return null
    return new Set(front).size === front.length ? front.slice() : null
  } catch {
    return null
  }
}

/** Remembers a tab choice (#1143) in place of any arrangement. Best-effort, as `savePanelLayout`. */
export function savePanelTabs(front: readonly PanelId[], storage: PanelLayoutStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(PANEL_LAYOUT_KEY, JSON.stringify({ kind: 'tabs', front }))
  } catch {
    // Losing the preference is acceptable.
  }
}

/**
 * Remembers the arrangement, or with null forgets it (Reset panel layout,
 * #1104), so the next load is a fresh profile's. Null is written as the
 * JSON `null`, which reads back as nothing stored: the storage slice every
 * preference shares has no `removeItem`. Best-effort: a full or blocked
 * store loses only the preference.
 */
export function savePanelLayout(
  arrangement: PanelArrangement | null,
  storage: PanelLayoutStorage | null = defaultStorage(),
): void {
  try {
    storage?.setItem(
      PANEL_LAYOUT_KEY,
      JSON.stringify(arrangement === null ? null : { kind: 'arrangement', ...arrangement }),
    )
  } catch {
    // Losing the preference is acceptable; breaking the resize is not.
  }
}
