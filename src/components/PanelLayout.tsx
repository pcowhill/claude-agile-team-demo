import { Fragment, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import {
  DIVIDER_PX,
  PANEL_IDS,
  PANEL_LARGE_STEP_PX,
  PANEL_STEP_PX,
  PANEL_TITLES,
  panelIdsIn,
  resizeSplit,
} from '../lib/panelLayout'
import type { PanelId, PanelNode, SplitPath } from '../lib/panelLayout'
import './PanelLayout.css'

interface PanelLayoutProps {
  layout: PanelNode
  onChange: (layout: PanelNode) => void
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
 * The tab names the panel and does nothing else yet. Closing a panel from
 * its tab is #1104, and dragging it to dock or stack is #1105.
 */
export function PanelLayout({ layout, onChange, panels }: PanelLayoutProps) {
  const [resizing, setResizing] = useState<'row' | 'column' | null>(null)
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

  function roomOf(divider: HTMLElement, direction: 'row' | 'column', children: number): number {
    const box = divider.parentElement?.getBoundingClientRect()
    if (box === undefined) return 0
    return (direction === 'row' ? box.width : box.height) - (children - 1) * DIVIDER_PX
  }

  function startDrag(event: PointerEvent<HTMLDivElement>, direction: 'row' | 'column', children: number) {
    if (event.button !== 0) return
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
    if (event.key !== back && event.key !== forward) return
    event.preventDefault()
    // The arrows move only this divider: the preview's transport keys
    // (Space, ←/→) are listened for on the window, and a resize is not a seek.
    event.stopPropagation()
    const step = (event.shiftKey ? PANEL_LARGE_STEP_PX : PANEL_STEP_PX) * (event.key === back ? -1 : 1)
    const next = resizeSplit(layout, path, index, step, roomOf(event.currentTarget, direction, children))
    if (next !== layout) onChange(next)
  }

  function renderNode(node: PanelNode, path: SplitPath): ReactNode {
    if (node.kind === 'panel') {
      return (
        <div className="panel-frame" data-panel={node.id}>
          {/* Presentational: the region inside carries the panel's
              accessible name, so the tab is not announced twice. #1104
              gives it a close button and #1105 makes it a real tab. */}
          <div className="panel-tabs" aria-hidden="true">
            <span className="panel-tab">{PANEL_TITLES[node.id]}</span>
          </div>
          <div
            className="panel-body"
            ref={(body) => {
              if (body !== null && hosts[node.id].parentNode !== body) body.appendChild(hosts[node.id])
            }}
          />
        </div>
      )
    }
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
      className={
        resizing === null ? 'panel-layout' : `panel-layout panel-layout-resizing panel-layout-resizing-${resizing}`
      }
      data-testid="panel-layout"
    >
      {renderNode(layout, [])}
      {PANEL_IDS.map((id) => (
        <Fragment key={id}>{createPortal(panels[id], hosts[id])}</Fragment>
      ))}
    </div>
  )
}

function names(node: PanelNode): string {
  return panelIdsIn(node)
    .map((id) => PANEL_TITLES[id])
    .join(', ')
}
