import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import {
  DIVIDER_PX,
  PANEL_IDS,
  PANEL_LARGE_STEP_PX,
  PANEL_STEP_PX,
  PANEL_TITLES,
  canDock,
  canDockAtEdge,
  canInsertTab,
  dockPanel,
  dockPanelAtEdge,
  dockZoneAt,
  insertTab,
  moveTab,
  panelIdsIn,
  resizeSplit,
  showStackedPanel,
  windowEdgeAt,
  windowEdgeShare,
} from '../lib/panelLayout'
import type { DockZone, PanelId, PanelNode, SplitPath, WindowEdge } from '../lib/panelLayout'
import { Menu } from './Menu'
import type { MenuItem } from './Menu'
import './PanelLayout.css'

/** How far, in px, a pressed tab must move before it is being dragged rather than clicked. */
const TAB_DRAG_THRESHOLD_PX = 5

/** The insertion marker's width, in px (#1127; `.panel-tab-marker` in PanelLayout.css). */
const TAB_MARKER_PX = 3

/** A tab being dragged (#1105): which panel, and where the pointer went down. */
interface TabDrag {
  id: PanelId
  pointerId: number
  x: number
  y: number
  /** Past the threshold: a drag, not a click. */
  moving: boolean
  /** Escape pressed: the drag is over, and the release does nothing. */
  cancelled: boolean
}

/**
 * The drop the pointer is over: the frame's panels, and either a zone of
 * its body (#1105) or a gap in its tab row (#1127). A gap carries where the
 * insertion marker goes, in px from the frame's top-left corner. Or, in the
 * band along an outer edge of the whole area (#1165), that edge, and the
 * share of the area the panel would take there.
 */
type DropTarget =
  | { kind: 'zone'; frame: PanelId[]; zone: DockZone }
  | { kind: 'tab'; frame: PanelId[]; index: number; x: number; top: number; height: number }
  | { kind: 'edge'; edge: WindowEdge; share: number }

function sameTarget(a: DropTarget | null, b: DropTarget | null): boolean {
  if (a === null || b === null) return a === b
  if (a.kind === 'edge' || b.kind === 'edge') {
    return a.kind === 'edge' && b.kind === 'edge' && a.edge === b.edge && a.share === b.share
  }
  if (a.kind !== b.kind || a.frame.join(' ') !== b.frame.join(' ')) return false
  if (a.kind === 'zone' && b.kind === 'zone') return a.zone === b.zone
  return a.kind === 'tab' && b.kind === 'tab' && a.index === b.index && a.x === b.x && a.top === b.top && a.height === b.height
}

const ZONE_WORDS: Record<Exclude<DockZone, 'center'>, string> = {
  left: 'Left of',
  right: 'Right of',
  top: 'Above',
  bottom: 'Below',
}

/** The ≡ menu's words for each outer edge of the area (#1165). */
const EDGE_WORDS: Readonly<Record<WindowEdge, string>> = {
  left: 'Left',
  right: 'Right',
  top: 'Top',
  bottom: 'Bottom',
}

interface PanelLayoutProps {
  /** The open panels' tree, or null when every panel is closed (#1104). */
  layout: PanelNode | null
  /**
   * Every change to the tree: a divider moved (#1103), a tab dragged to
   * dock or stack its panel, a stacked tab chosen (#1105).
   */
  onChange: (layout: PanelNode) => void
  /** The ✕ on a panel's tab (#1104). Without it, tabs have no ✕. */
  onClosePanel?: (id: PanelId) => void
  /** Each panel's content. A panel brings its own `<section>` (#1103). */
  panels: Readonly<Record<PanelId, ReactNode>>
}

/**
 * The editor's panels (#1103, part 1 of the customer's #1102): the layout
 * tree from `lib/panelLayout.ts`, rendered edge to edge. Every panel gets a
 * frame with a tab naming it, and every split gets a draggable divider
 * between neighbouring children. The frame, not the content, decides the
 * panel's size: the content scrolls inside it when it is taller or wider
 * (`PanelLayout.css`).
 *
 * The tab names the panel and closes it with its ✕ (#1104). A closed
 * panel's content is not rendered at all, so it unmounts: a closed preview
 * stops playing, and its keys stop answering. Reopening mounts it afresh.
 * With every panel closed, the area shows a hint pointing to View ▾.
 *
 * Docking and stacking (#1105). A frame is one panel or a stack of them,
 * and its tab row is a WAI-ARIA tablist: clicking a tab, or the arrow keys
 * along the row, shows that panel. A stacked panel that is not showing
 * stays mounted, hidden, so switching tabs keeps its state. Dragging a tab
 * past `TAB_DRAG_THRESHOLD_PX` starts a dock: the frame under the pointer
 * shows the zone a drop would use (`dockZoneAt`) — an edge splits that
 * frame, the centre stacks into it — and releasing there docks the panel
 * (`dockPanel`). Releasing anywhere else, or Escape, changes nothing. The
 * keyboard route is the frame's ≡ panel menu, which offers the same drops
 * as menu items for the panel showing.
 *
 * Tab rows are drop targets too (#1127), as VS Code's are: over a frame's
 * row of tabs, the ≡ included, a thin bar marks the gap between tabs
 * nearest the pointer, and releasing there puts the tab at that place
 * (`insertTab`) — reordering its own stack, or joining another frame's
 * tabs. Below the row, in the frame's body, the zones above apply as
 * before. The ≡ menu's Move tab left / right is the keyboard route.
 *
 * The outer edges of the whole area are drop targets too (#1165): in a
 * band `WINDOW_EDGE_BAND_PX` wide inside each one, the edge wins over the
 * frame under the pointer, the lit zone runs the whole length of that
 * edge, as deep as the panel would be there, and releasing there moves the
 * panel along it, beside everything (`dockPanelAtEdge`). An edge the panel
 * already spans alone is no target, and the frame under the pointer is.
 * The keyboard route is the ≡ menu's *Move … to an edge of the window*.
 */
export function PanelLayout({ layout, onChange, onClosePanel, panels }: PanelLayoutProps) {
  const [resizing, setResizing] = useState<'row' | 'column' | null>(null)
  const [dragging, setDragging] = useState<PanelId | null>(null)
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)
  const tabDragRef = useRef<TabDrag | null>(null)
  // A release that ended a drag must not also count as a click on the tab.
  const suppressClickRef = useRef(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const idBase = useId()
  // The tree as the drag found it, so each move is measured from where the
  // drag started rather than accumulating rounding from the last move.
  const dragRef = useRef<{ start: PanelNode; origin: number; room: number } | null>(null)
  // One host element per panel, made once and moved between frames. Each
  // panel's content is portalled into its host from a fixed place in the
  // React tree (the end of this component), so a layout of a different shape
  // — the narrow default's stack as the window crosses its width, and later
  // closing (#1104) and docking (#1105) — moves the panel's DOM rather than
  // remounting it: the timeline's expanded rows, the library's open menu and
  // the preview's media keep their state. Rendered straight into the frames,
  // a panel whose frame moved in the tree was a new component.
  const [hosts] = useState(() => {
    const made = {} as Record<PanelId, HTMLDivElement>
    for (const id of PANEL_IDS) {
      const host = document.createElement('div')
      host.className = 'panel-host'
      host.dataset.panelHost = id
      made[id] = host
    }
    return made
  })

  // The focus survives a move (#1158). A layout of a new shape, such as
  // opening a closed panel, puts the frames in a new tree. The hosts are
  // re-attached to the new frames, but a host that held the focus drops it
  // to <body> on the way: removing or moving a focused element blurs it, and
  // the browser fires no event a handler could answer. So the focused
  // element inside a host is noted as each render starts, while the old
  // tree is still in place, and the effect below puts the focus back once
  // the hosts are attached again. It does that only if the focus went to
  // <body> and the element is still in the page: a panel that moved the
  // focus on purpose, or one that closed, is left as it is.
  const focusBefore = useRef<HTMLElement | SVGElement | null>(null)
  const active = typeof document === 'undefined' ? null : document.activeElement
  focusBefore.current =
    (active instanceof HTMLElement || active instanceof SVGElement) &&
    PANEL_IDS.some((id) => hosts[id].contains(active))
      ? active
      : null
  useLayoutEffect(() => {
    const was = focusBefore.current
    if (was === null || document.activeElement === was) return
    if (document.activeElement !== null && document.activeElement !== document.body) return
    if (was.isConnected) was.focus({ preventScroll: true })
  })

  const open = layout === null ? [] : panelIdsIn(layout)

  function roomOf(divider: HTMLElement, direction: 'row' | 'column', children: number): number {
    const box = divider.parentElement?.getBoundingClientRect()
    if (box === undefined) return 0
    return (direction === 'row' ? box.width : box.height) - (children - 1) * DIVIDER_PX
  }

  function startDrag(event: PointerEvent<HTMLDivElement>, direction: 'row' | 'column', children: number) {
    if (event.button !== 0 || layout === null) return
    event.preventDefault()
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragRef.current = {
      start: layout,
      origin: direction === 'row' ? event.clientX : event.clientY,
      room: roomOf(event.currentTarget, direction, children),
    }
    setResizing(direction)
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>, path: SplitPath, index: number, direction: 'row' | 'column') {
    const drag = dragRef.current
    if (drag === null) return
    const delta = (direction === 'row' ? event.clientX : event.clientY) - drag.origin
    const next = resizeSplit(drag.start, path, index, delta, drag.room)
    if (next !== layout) onChange(next)
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (dragRef.current === null) return
    dragRef.current = null
    event.currentTarget.releasePointerCapture?.(event.pointerId)
    setResizing(null)
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLDivElement>,
    path: SplitPath,
    index: number,
    direction: 'row' | 'column',
    children: number,
  ) {
    const back = direction === 'row' ? 'ArrowLeft' : 'ArrowUp'
    const forward = direction === 'row' ? 'ArrowRight' : 'ArrowDown'
    if ((event.key !== back && event.key !== forward) || layout === null) return
    event.preventDefault()
    // The arrows move only this divider: the preview's transport keys
    // (Space, ←/→) are listened for on the window, and a resize is not a seek.
    event.stopPropagation()
    const step = (event.shiftKey ? PANEL_LARGE_STEP_PX : PANEL_STEP_PX) * (event.key === back ? -1 : 1)
    const next = resizeSplit(layout, path, index, step, roomOf(event.currentTarget, direction, children))
    if (next !== layout) onChange(next)
  }

  // Escape ends a tab drag with nothing changed. Listened for on the window
  // in the capture phase while a drag is under way, so it is the drag's
  // alone: the guide, a dialog or the transport never see it.
  useEffect(() => {
    if (dragging === null) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (tabDragRef.current !== null) tabDragRef.current.cancelled = true
      setDropTarget(null)
      setDragging(null)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [dragging])

  /**
   * The frame under a page point, and the gap of its tab row (#1127) or the
   * zone of its body (#1105) there, when a drop would change anything. In
   * the band along an outer edge of the area (#1165), that edge instead,
   * when moving the panel there would change anything; when it would not,
   * the frame under the point is the target as before.
   */
  function dropTargetAt(id: PanelId, x: number, y: number): DropTarget | null {
    const area = rootRef.current?.getBoundingClientRect()
    const edge = area === undefined ? null : windowEdgeAt(x, y, area)
    if (area !== undefined && edge !== null && layout !== null && canDockAtEdge(layout, id, edge)) {
      return { kind: 'edge', edge, share: windowEdgeShare(edge, area.width) }
    }
    const frames = rootRef.current?.querySelectorAll<HTMLElement>('.panel-frame') ?? []
    for (const element of frames) {
      const box = element.getBoundingClientRect()
      if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) continue
      const frame = (element.dataset.panels ?? '').split(' ') as PanelId[]
      const row = element.querySelector<HTMLElement>(':scope > .panel-tabs')?.getBoundingClientRect()
      if (row !== undefined && y < row.bottom) return tabTargetAt(id, element, frame, box, row, x)
      const zone = dockZoneAt((x - box.left) / box.width, (y - box.top) / box.height)
      return canDock(id, frame, zone) ? { kind: 'zone', frame, zone } : null
    }
    return null
  }

  /**
   * The gap in a frame's tab row nearest page x (#1127): before the first
   * tab whose middle lies right of it, else after the last. The marker sits
   * on the gap — between two tabs, the middle of the space between them.
   */
  function tabTargetAt(
    id: PanelId,
    element: HTMLElement,
    frame: PanelId[],
    box: DOMRect,
    row: DOMRect,
    x: number,
  ): DropTarget | null {
    const tabs = Array.from(element.querySelectorAll<HTMLElement>(':scope > .panel-tabs .panel-tab'), (tab) =>
      tab.getBoundingClientRect(),
    )
    if (tabs.length !== frame.length) return null
    let index = tabs.findIndex((tab) => x < tab.left + tab.width / 2)
    if (index === -1) index = tabs.length
    if (!canInsertTab(id, frame, index)) return null
    const gap =
      index === 0 ? tabs[0].left : index === tabs.length ? tabs[index - 1].right : (tabs[index - 1].right + tabs[index].left) / 2
    // Kept inside the row, so a bar at either end does not hang off the frame.
    const at = Math.min(Math.max(gap, row.left + TAB_MARKER_PX / 2), row.right - TAB_MARKER_PX / 2)
    return { kind: 'tab', frame, index, x: at - box.left, top: row.top - box.top, height: row.height }
  }

  function startTabDrag(event: PointerEvent<HTMLButtonElement>, id: PanelId) {
    if (event.button !== 0 || layout === null) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    tabDragRef.current = { id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, moving: false, cancelled: false }
  }

  function moveTabDrag(event: PointerEvent<HTMLButtonElement>) {
    const drag = tabDragRef.current
    if (drag === null || drag.pointerId !== event.pointerId || drag.cancelled) return
    if (!drag.moving) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < TAB_DRAG_THRESHOLD_PX) return
      drag.moving = true
      setDragging(drag.id)
    }
    const next = dropTargetAt(drag.id, event.clientX, event.clientY)
    setDropTarget((current) => (sameTarget(current, next) ? current : next))
  }

  function endTabDrag(event: PointerEvent<HTMLButtonElement>, drop: boolean) {
    const drag = tabDragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    tabDragRef.current = null
    event.currentTarget.releasePointerCapture?.(event.pointerId)
    if (!drag.moving) return
    suppressClickRef.current = true
    setDragging(null)
    setDropTarget(null)
    if (!drop || drag.cancelled || layout === null) return
    // Where the pointer is let go, not the last move's target: a release
    // with no move after the zone changed still lands where it shows.
    const target = dropTargetAt(drag.id, event.clientX, event.clientY)
    if (target === null) return
    const next =
      target.kind === 'edge'
        ? dockPanelAtEdge(layout, drag.id, target.edge, target.share)
        : target.kind === 'tab'
          ? insertTab(layout, drag.id, target.frame, target.index)
          : dockPanel(layout, drag.id, target.frame, target.zone)
    if (next !== layout) onChange(next)
  }

  function showTab(id: PanelId) {
    if (layout === null) return
    const next = showStackedPanel(layout, id)
    if (next !== layout) onChange(next)
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, ids: readonly PanelId[], id: PanelId) {
    const at = ids.indexOf(id)
    let to: number
    if (event.key === 'ArrowLeft') to = (at - 1 + ids.length) % ids.length
    else if (event.key === 'ArrowRight') to = (at + 1) % ids.length
    else if (event.key === 'Home') to = 0
    else if (event.key === 'End') to = ids.length - 1
    else return
    event.preventDefault()
    // The arrows switch tabs only: the transport's ←/→ are listened for on
    // the window, and choosing a tab is not a seek.
    event.stopPropagation()
    showTab(ids[to])
    const list = event.currentTarget.closest('[role="tablist"]')
    // Focus follows the choice once the re-render has made it the tab stop.
    requestAnimationFrame(() => list?.querySelector<HTMLElement>(`[data-tab="${ids[to]}"]`)?.focus())
  }

  /** The ≡ panel menu's drops for the panel showing in a frame: the keyboard route (#1105). */
  function panelMenuItems(active: PanelId): MenuItem[] {
    if (layout === null) return []
    const title = PANEL_TITLES[active]
    const frames = framesIn(layout)
    const dock = (frame: readonly PanelId[], zone: DockZone) => () => {
      const next = dockPanel(layout, active, frame, zone)
      if (next !== layout) onChange(next)
    }
    const items: MenuItem[] = []
    // In a stack, its tab can move along the row (#1127): the keyboard's
    // way to reorder, as dragging the tab along the row is the pointer's.
    const own = frames.find((frame) => frame.includes(active))
    if (own !== undefined && own.length > 1) {
      const at = own.indexOf(active)
      const move = (step: -1 | 1) => () => {
        const next = moveTab(layout, active, step)
        if (next !== layout) onChange(next)
      }
      items.push(
        { kind: 'action', label: `Move ${title} tab left`, disabled: at === 0, onSelect: move(-1) },
        { kind: 'action', label: `Move ${title} tab right`, disabled: at === own.length - 1, onSelect: move(1) },
        { kind: 'separator' },
      )
    }
    for (const frame of frames) {
      const own = frame.includes(active)
      // Its own frame only when stacked there: moving it beside the tabs it leaves.
      if (own && frame.length === 1) continue
      const others = frame.filter((each) => each !== active)
      const name = others.map((each) => PANEL_TITLES[each]).join(', ')
      const zones: DockZone[] = own ? ['left', 'right', 'top', 'bottom'] : ['left', 'right', 'top', 'bottom', 'center']
      items.push({
        kind: 'submenu',
        label: `Move ${title} next to ${name}`,
        testId: `panel-move-${others.join('-')}`,
        items: zones.map(
          (zone): MenuItem => ({
            kind: 'action',
            label: zone === 'center' ? `Stack with ${name}` : `${ZONE_WORDS[zone]} ${name}`,
            onSelect: dock(frame, zone),
          }),
        ),
      })
    }
    // Along a whole outer edge of the area (#1165): beside everything,
    // rather than beside one frame. Left out when no edge would change
    // anything (one panel open); an edge it already spans alone is greyed.
    const edges: WindowEdge[] = ['left', 'right', 'top', 'bottom']
    if (edges.some((edge) => canDockAtEdge(layout, active, edge))) {
      const toEdge = (edge: WindowEdge) => () => {
        const share = windowEdgeShare(edge, rootRef.current?.getBoundingClientRect().width)
        const next = dockPanelAtEdge(layout, active, edge, share)
        if (next !== layout) onChange(next)
      }
      items.push({
        kind: 'submenu',
        label: `Move ${title} to an edge of the window`,
        testId: 'panel-move-window-edge',
        items: edges.map(
          (edge): MenuItem => ({
            kind: 'action',
            label: `${EDGE_WORDS[edge]} edge of the window`,
            disabled: !canDockAtEdge(layout, active, edge),
            onSelect: toEdge(edge),
          }),
        ),
      })
    }
    if (onClosePanel !== undefined) {
      if (items.length > 0) items.push({ kind: 'separator' })
      items.push({ kind: 'action', label: `Close ${title}`, onSelect: () => onClosePanel(active) })
    }
    return items
  }

  function renderFrame(ids: PanelId[], active: PanelId): ReactNode {
    const key = ids.join('-')
    const tabId = (id: PanelId) => `${idBase}-tab-${id}`
    const bodyId = `${idBase}-body-${key}`
    const target =
      dropTarget !== null && dropTarget.kind !== 'edge' && dropTarget.frame.join(' ') === ids.join(' ') ? dropTarget : null
    const marker = target?.kind === 'tab' ? target : null
    const zone = target?.kind === 'zone' ? target : null
    const activeTitle = PANEL_TITLES[active]
    return (
      <div className="panel-frame" data-panel={active} data-panels={ids.join(' ')}>
        <div className="panel-tabs">
          <div
            className="panel-tablist"
            role="tablist"
            aria-label={ids.length === 1 ? `${activeTitle} panel` : `Stacked panels: ${ids.map((id) => PANEL_TITLES[id]).join(', ')}`}
          >
            {ids.map((id) => {
              const title = PANEL_TITLES[id]
              const showing = id === active
              return (
                <span
                  key={id}
                  role="presentation"
                  className={[
                    'panel-tab',
                    showing ? 'panel-tab-active' : '',
                    dragging === id ? 'panel-tab-dragging' : '',
                  ].join(' ').trim()}
                >
                  <button
                    type="button"
                    role="tab"
                    id={tabId(id)}
                    data-tab={id}
                    className="panel-tab-label"
                    aria-selected={showing}
                    aria-controls={bodyId}
                    tabIndex={showing ? 0 : -1}
                    title={`${title} — drag to move or stack the panel`}
                    onClick={() => {
                      if (suppressClickRef.current) {
                        suppressClickRef.current = false
                        return
                      }
                      showTab(id)
                    }}
                    onPointerDown={(event) => {
                      suppressClickRef.current = false
                      startTabDrag(event, id)
                    }}
                    onPointerMove={moveTabDrag}
                    onPointerUp={(event) => endTabDrag(event, true)}
                    onPointerCancel={(event) => endTabDrag(event, false)}
                    onKeyDown={(event) => handleTabKeyDown(event, ids, id)}
                  >
                    {title}
                  </button>
                  {onClosePanel !== undefined && (
                    <button
                      type="button"
                      className="panel-tab-close"
                      aria-label={`Close ${title} panel`}
                      title={`Close ${title} panel`}
                      onClick={() => onClosePanel(id)}
                    >
                      ✕
                    </button>
                  )}
                </span>
              )
            })}
          </div>
          <Menu
            label="≡"
            caret={false}
            ariaLabel={`${activeTitle} panel menu`}
            title={`${activeTitle} panel menu: move, stack or close the panel`}
            menuLabel={`${activeTitle} panel menu`}
            items={panelMenuItems(active)}
            className="panel-menu"
            triggerClassName="panel-menu-trigger"
          />
        </div>
        <div
          className="panel-body"
          id={bodyId}
          role="tabpanel"
          aria-labelledby={tabId(active)}
          ref={(body) => {
            if (body === null) return
            for (const id of ids) {
              if (hosts[id].parentNode !== body) body.appendChild(hosts[id])
              // A stacked panel behind another stays mounted, hidden, so
              // its state survives switching tabs (#1105).
              hosts[id].hidden = id !== active
            }
          }}
        />
        {zone !== null && (
          <div
            className={`panel-drop-zone panel-drop-zone-${zone.zone}`}
            data-testid="panel-drop-zone"
            data-zone={zone.zone}
            aria-hidden="true"
          />
        )}
        {/* Where a dropped tab would go in this row (#1127): a bar on the gap. */}
        {marker !== null && (
          <div
            className="panel-tab-marker"
            data-testid="panel-tab-marker"
            data-index={marker.index}
            aria-hidden="true"
            style={{ left: `${marker.x}px`, top: `${marker.top}px`, width: `${TAB_MARKER_PX}px`, height: `${marker.height}px` }}
          />
        )}
      </div>
    )
  }

  function renderNode(node: PanelNode, path: SplitPath): ReactNode {
    if (node.kind === 'panel') return renderFrame([node.id], node.id)
    if (node.kind === 'stack') return renderFrame(node.ids, node.active)
    return (
      <div className={`panel-split panel-split-${node.direction}`}>
        {node.children.map((child, index) => (
          <Fragment key={panelIdsIn(child).join('+')}>
            {index > 0 && (
              <div
                className="panel-divider"
                role="separator"
                tabIndex={0}
                aria-orientation={node.direction === 'row' ? 'vertical' : 'horizontal'}
                aria-label={`Resize ${names(node.children[index - 1])} | ${names(child)}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(node.sizes[index - 1] * 100)}
                onPointerDown={(event) => startDrag(event, node.direction, node.children.length)}
                onPointerMove={(event) => moveDrag(event, path, index - 1, node.direction)}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onKeyDown={(event) => handleKeyDown(event, path, index - 1, node.direction, node.children.length)}
              />
            )}
            {/* flex-grow carries the share, scaled up: shares that sum to
                a hair under 1 would otherwise hand out only that fraction
                of the free space and leave a sliver empty. */}
            <div className="panel-slot" style={{ flex: `${node.sizes[index] * 1000} 1 0px` }}>
              {renderNode(child, [...path, index])}
            </div>
          </Fragment>
        ))}
      </div>
    )
  }

  return (
    <div
      ref={rootRef}
      className={[
        'panel-layout',
        resizing === null ? '' : `panel-layout-resizing panel-layout-resizing-${resizing}`,
        dragging === null ? '' : 'panel-layout-docking',
      ]
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()}
      data-testid="panel-layout"
    >
      {layout === null ? (
        <p className="panel-layout-empty">
          Every panel is closed. Open one from <strong>View ▾</strong> in the menu bar.
        </p>
      ) : (
        renderNode(layout, [])
      )}
      {/* Along a whole outer edge (#1165): the part of the area the panel
          would take there, lit over every frame it would push aside. */}
      {dropTarget?.kind === 'edge' && (
        <div
          className={`panel-drop-zone panel-drop-zone-window panel-drop-zone-window-${dropTarget.edge}`}
          data-testid="panel-edge-zone"
          data-edge={dropTarget.edge}
          aria-hidden="true"
          style={{ [dropTarget.edge === 'left' || dropTarget.edge === 'right' ? 'width' : 'height']: `${dropTarget.share * 100}%` }}
        />
      )}
      {/* Only the open panels: a closed one unmounts (#1104). */}
      {open.map((id) => (
        <Fragment key={id}>{createPortal(panels[id], hosts[id])}</Fragment>
      ))}
    </div>
  )
}

/** Every frame's panels, in document order: a leaf's one, a stack's in tab order. */
function framesIn(node: PanelNode): PanelId[][] {
  if (node.kind === 'panel') return [[node.id]]
  if (node.kind === 'stack') return [node.ids.slice()]
  return node.children.flatMap(framesIn)
}

function names(node: PanelNode): string {
  return panelIdsIn(node)
    .map((id) => PANEL_TITLES[id])
    .join(', ')
}
