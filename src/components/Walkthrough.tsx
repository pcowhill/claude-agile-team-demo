import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PanelArrangement } from '../lib/panelLayout'
import type { PluginRuntime } from '../lib/plugins'
import { isPanelOpen, isPanelShowing } from '../lib/panelLayout'
import { createPlayheadStore } from '../lib/playheadStore'
import type { PlayheadStore } from '../lib/playheadStore'
import { anchorOf } from '../lib/selection'
import type { Selections } from '../lib/selection'
import type { TimelineState } from '../lib/timeline'
import { acknowledgedKey, currentStep, findTarget, findTargets, stepCount } from '../lib/walkthrough/engine'
import type { CurrentStep, Walkthrough as WalkthroughSpec, WalkthroughWorld } from '../lib/walkthrough/engine'
import { WALKTHROUGH_LARGE_NUDGE_PX, WALKTHROUGH_NUDGE_PX } from '../lib/shortcuts'
import { clipBox, placeBubble, union } from '../lib/walkthroughPlacement'
import type { Box } from '../lib/walkthroughPlacement'
import { pluginRuntime } from '../plugins/runtime'
import './Walkthrough.css'

/**
 * A guide walkthrough's bubble and highlight (#1303; the design is #1301,
 * the rule `src/lib/walkthrough/engine.ts`). It reads the project, the panels and
 * the page, shows the first step not done, points at that step's control
 * and outlines it, and waits for the user. It never edits: it has no
 * dispatch, so starting and ending one leaves the Undo history as it was.
 *
 * The page is read as well as the state, because some steps are about the
 * page alone (a menu open, a group expanded): a MutationObserver re-reads
 * it, and re-renders only when the step or its target changes.
 */

export interface WalkthroughProps {
  walkthrough: WalkthroughSpec
  timeline: TimelineState
  library: WalkthroughWorld['library']
  /** Every selected element, the anchor last (`App`'s selection). */
  selections: Selections
  panels: PanelArrangement
  /** End walkthrough, Close, and Escape in the bubble. */
  onEnd: () => void
  /** Injectable for tests; the app uses its plugin runtime singleton. Steps read which plugins are on (#1306). */
  runtime?: PluginRuntime
  /** The app's playhead (#1307: the Playhead sequence reads it). Without one, the playhead stands at 0. */
  playhead?: PlayheadStore
}

/** The playhead of a walkthrough given none: at 0, and never moving. */
const STILL_PLAYHEAD = createPlayheadStore()

/** A step's text, with its `**bold**` control names. */
function richText(text: string): ReactNode {
  return text.split(/\*\*(.+?)\*\*/g).map((part, index) =>
    index % 2 === 1 ? <strong key={index}>{part}</strong> : <Fragment key={index}>{part}</Fragment>,
  )
}

/** How long a moved bubble lets clicks through: longer than a double-click's interval. */
const SETTLE_MS = 600

/** How far the outline stands off its control, on every side. */
const OUTLINE_OFFSET = 3

/**
 * The ancestors whose overflow clips `element`: a panel's scrolling body,
 * a list. Read once per step, since these styles do not change while it
 * shows; their boxes are read every frame (#1309). Overflow clips only
 * along the chain of containing blocks, so a `position: fixed` box, such
 * as an open menu's panel, escapes every ancestor. An absolutely
 * positioned box skips the ancestors between it and its positioned one.
 * A transformed ancestor that holds a fixed box is not modelled: none of
 * the app's controls sit in one.
 */
function clippingAncestors(element: Element): Element[] {
  const found: Element[] = []
  let position = getComputedStyle(element).position
  for (let node = element.parentElement; node !== null && node !== document.body; node = node.parentElement) {
    if (position === 'fixed') break
    const style = getComputedStyle(node)
    if (position === 'absolute' && style.position === 'static') continue
    if (style.overflowX !== 'visible' || style.overflowY !== 'visible') found.push(node)
    position = style.position
  }
  return found
}

/**
 * The boxes of the menus open on the page (#1313): what a step has the user
 * click through, such as View ▾ › Timeline or + Effect ▾ › Zoom, which the
 * bubble keeps off when it can. Every open `role="menu"` counts, whichever
 * control opened it. A menu is open for the user to choose from, so
 * covering any of it is in the way, and the app's menus are in the
 * document only while open. Read each frame with the control, so the
 * bubble moves as a menu opens and comes back as it closes.
 */
function openMenus(): Box[] {
  return boxesOf('[role="menu"]')
}

/**
 * The buttons of the dialogs open on the page (#1307): **Export** and
 * **Cancel**, say. A bubble with no control to sit beside, such as the last
 * one, or with no room beside it, goes to the bottom of the window, where a
 * dialog has its buttons, and the export walkthroughs' last bubbles are
 * about them.
 */
function dialogButtons(): Box[] {
  return boxesOf('[role="dialog"] .dialog-actions')
}

/** The boxes of the elements matching `selector` that take up room. */
function boxesOf(selector: string): Box[] {
  return [...document.querySelectorAll(selector)].flatMap((element) => {
    const rect = element.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0 ? [{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }] : []
  })
}

/** An element's client area, inside its borders and scrollbars, in window coordinates. */
function clientBox(element: Element): Box {
  const rect = element.getBoundingClientRect()
  return {
    left: rect.left + element.clientLeft,
    top: rect.top + element.clientTop,
    width: element.clientWidth,
    height: element.clientHeight,
  }
}

/** What a step with nothing to point at has. One array, so it is the same from render to render. */
const NO_ELEMENTS: readonly HTMLElement[] = []

/** Whether two reads of a step's target found the same elements. */
const sameElements = (a: readonly HTMLElement[], b: readonly HTMLElement[]): boolean =>
  a.length === b.length && a.every((element, index) => element === b[index])

const stepKey = (current: CurrentStep): string => (current.kind === 'finish' ? 'finish' : current.step.id)

/**
 * Where the user dragged the bubble (#1314), and on which step: it stays
 * there for that step only, and the next step is placed automatically.
 */
interface MovedBubble {
  key: string
  left: number
  top: number
}

/** The arrow keys' directions, for moving the bubble from its handle (#1314). */
const ARROW_DELTAS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** `value` kept within [0, max], or 0 when nothing fits. */
const within = (value: number, max: number): number => Math.min(Math.max(value, 0), Math.max(max, 0))

export function Walkthrough({
  walkthrough,
  timeline,
  library,
  selections,
  panels,
  onEnd,
  runtime = pluginRuntime,
  playhead = STILL_PLAYHEAD,
}: WalkthroughProps) {
  const [acknowledged, setAcknowledged] = useState<ReadonlySet<string>>(() => new Set())
  const [remembered, setRemembered] = useState<ReadonlySet<string>>(() => new Set())
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set())
  // Bumped when the page changes what a step reads (below).
  const [, pageChanged] = useReducer((count: number) => count + 1, 0)
  const bubbleRef = useRef<HTMLElement>(null)
  const highlightRef = useRef<HTMLDivElement>(null)
  const arrowRef = useRef<HTMLDivElement>(null)
  // Where the user dragged the bubble, read by the frame loop below
  // (#1314), and the drag in progress: the pointer, and where on the
  // bubble it took hold.
  const movedRef = useRef<MovedBubble | null>(null)
  const dragRef = useRef<{ pointerId: number; dx: number; dy: number } | null>(null)
  // Whether the pointer is down on the bubble, which then stays where it is.
  const pressedRef = useRef(false)
  // A plugin turned on or off is a change the steps read (#1306: the
  // opening waits for Sample media), so it re-renders the walkthrough.
  const pluginsVersion = useSyncExternalStore(runtime.subscribe, () => runtime.version)
  // The playhead is a change the steps read too (#1307: the Playhead
  // sequence). While the video plays this re-renders the bubble each
  // frame, which reads the steps afresh and moves nothing that has not
  // changed.
  const playheadTime = useSyncExternalStore(playhead.subscribe, () => playhead.current)

  const world = useMemo<WalkthroughWorld>(
    () => ({
      timeline,
      library,
      selection: anchorOf(selections),
      selections,
      panelOpen: (id) => isPanelOpen(panels, id),
      panelShowing: (id) => isPanelShowing(panels, id),
      present: (target) => findTarget(target) !== null,
      acknowledged,
      remembered,
      pluginOn: (id) => runtime.isEnabled(id),
      playhead: playheadTime,
    }),
    // pluginsVersion is not read in here: `pluginOn` reads the runtime
    // live. It is a dependency so a plugin turned on or off makes a new
    // world, and what is memoized on the world reads it afresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timeline, library, selections, panels, acknowledged, remembered, runtime, pluginsVersion, playheadTime],
  )
  // Read in render, not memoized on `world`: the page is part of what it reads.
  const current = currentStep(walkthrough, world)
  const target = current.kind === 'finish' ? null : current.step.target(world)
  // Every control the step names (#1375), kept as the one array while they
  // stay the same elements, so the effects below run only when they change.
  const elementsRef = useRef(NO_ELEMENTS)
  const found = target === null ? NO_ELEMENTS : findTargets(target)
  if (!sameElements(elementsRef.current, found)) elementsRef.current = found
  const elements = elementsRef.current
  const count = stepCount(walkthrough, world, current, shown)
  const key = stepKey(current)

  // What was rendered, for the observer to compare a fresh read with.
  const renderedRef = useRef({ key, elements })
  renderedRef.current = { key, elements }
  const readRef = useRef(() => ({ key, elements }))
  readRef.current = () => {
    const fresh = currentStep(walkthrough, world)
    const freshTarget = fresh.kind === 'finish' ? null : fresh.step.target(world)
    return { key: stepKey(fresh), elements: freshTarget === null ? NO_ELEMENTS : findTargets(freshTarget) }
  }

  useEffect(() => {
    let frame = 0
    const observer = new MutationObserver((records) => {
      // The bubble's own moves are not the project changing.
      const bubble = bubbleRef.current
      const highlight = highlightRef.current
      if (records.every((record) => bubble?.contains(record.target) || highlight?.contains(record.target))) return
      if (frame !== 0) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const fresh = readRef.current()
        const rendered = renderedRef.current
        if (fresh.key !== rendered.key || !sameElements(fresh.elements, rendered.elements)) pageChanged()
      })
    })
    observer.observe(document.body, { subtree: true, childList: true, attributes: true })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  // The render read the page as the previous commit left it, so after each
  // commit, read it again: a step that a just-rendered control completes
  // (the Inspector's Effects group, open as it mounts) is passed before the
  // browser paints it. Only a step that survives this read counts as shown
  // to the user, for "Step n of m". Every commit, so no dependency list: it
  // calls setState only when the read disagrees with what was rendered, or
  // for a step not yet recorded or something new to remember, and each
  // settles on the next render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const fresh = readRef.current()
    if (fresh.key !== key || !sameElements(fresh.elements, elements)) {
      pageChanged()
      return
    }
    if (current.kind === 'step' && !shown.has(current.step.id)) {
      setShown((before) => new Set(before).add(current.step.id))
    }
    const toRemember = current.kind === 'step' ? (current.step.remember?.(world) ?? []) : []
    if (toRemember.some((each) => !remembered.has(each))) {
      setRemembered((before) => new Set([...before, ...toRemember]))
    }
  })
  // Bring a new step's controls into view: a panel may have them scrolled
  // away. Each scroll is the least that shows its control, so when they all
  // fit in the panel they all end up showing. The step's first control goes
  // last, so when they do not all fit, it is one that shows (#1375).
  useEffect(() => {
    for (const element of elements.toReversed()) element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [elements, key])
  // A bubble that has just moved lets clicks through for a moment, so it
  // never takes the second click of a double-click whose first one moved
  // it: the clip's first click selects it, the next step's bubble can land
  // where the pointer is, and the second click must still reach the clip.
  useEffect(() => {
    const bubble = bubbleRef.current
    if (bubble === null) return
    bubble.dataset.settling = ''
    const timer = window.setTimeout(() => delete bubble.dataset.settling, SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [key])

  // A bubble that is pressed holds still until the release (#1411). Pressing
  // **Next** takes the focus off the field the step points at, which commits
  // it, and what it commits can move the field: a new name of fewer lines in
  // the Inspector's heading moves it up by one. The bubble would follow, and
  // the release land beside the button, so the press would do nothing.
  // Every press is read, so one whose release never came ends at the next.
  useEffect(() => {
    const press = (event: PointerEvent) => {
      pressedRef.current = event.button === 0 && bubbleRef.current?.contains(event.target as Node) === true
    }
    const release = () => {
      pressedRef.current = false
    }
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
    }
  }, [])

  // Follow the control as panels resize and lists scroll: one read a frame
  // while the walkthrough runs, written straight to the two elements. Only
  // the part of the control its panel shows counts (#1309): the outline is
  // fixed to the window, so a control scrolled out of its panel would
  // otherwise be outlined over whatever lies beyond the panel. Part shown,
  // the outline is cut at the panel's edge; none shown, there is no outline
  // and the bubble waits at the bottom of the window, as for a missing
  // control, until the control is scrolled back. A step on several controls
  // (#1375) is about the box around the parts of them that show.
  useLayoutEffect(() => {
    let frame = 0
    const controls = elements.map((element) => ({ element, ancestors: clippingAncestors(element) }))
    // A bubble dragged on another step goes back to automatic placement
    // (#1314), and stays there if that step comes back.
    if (movedRef.current !== null && movedRef.current.key !== key) movedRef.current = null
    const place = () => {
      const bubble = bubbleRef.current
      const highlight = highlightRef.current
      const arrow = arrowRef.current
      if (bubble !== null && highlight !== null && arrow !== null) {
        const view = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
        const parts = controls.flatMap(({ element, ancestors }) => {
          const rect = element.isConnected ? element.getBoundingClientRect() : null
          if (rect === null || rect.width <= 0 || rect.height <= 0) return []
          const clips = [...ancestors.map(clientBox), view]
          const part = clipBox(rect, clips)
          if (part === null) return []
          // Its share of the outline, cut at its panel's edge.
          const outlined = clipBox(
            {
              left: rect.left - OUTLINE_OFFSET,
              top: rect.top - OUTLINE_OFFSET,
              width: rect.width + 2 * OUTLINE_OFFSET,
              height: rect.height + 2 * OUTLINE_OFFSET,
            },
            clips,
          )
          return [{ part, outlined: outlined ?? part }]
        })
        const shown = parts.length === 0 ? null : union(parts.map(({ part }) => part))
        const outline = parts.length === 0 ? null : union(parts.map(({ outlined }) => outlined))
        highlight.hidden = outline === null
        if (outline !== null) {
          highlight.style.left = `${outline.left}px`
          highlight.style.top = `${outline.top}px`
          highlight.style.width = `${outline.width}px`
          highlight.style.height = `${outline.height}px`
        }
        const moved = movedRef.current
        if (moved !== null && moved.key === key) {
          // Dragged on this step (#1314): where the user put it, kept inside
          // the window as it resizes. The arrow belongs to a side of the
          // control, so it goes; the outline still shows the control.
          bubble.style.left = `${within(moved.left, window.innerWidth - bubble.offsetWidth)}px`
          bubble.style.top = `${within(moved.top, window.innerHeight - bubble.offsetHeight)}px`
          bubble.dataset.side = 'moved'
          arrow.hidden = true
        } else if (!pressedRef.current) {
          const size = { width: bubble.offsetWidth, height: bubble.offsetHeight }
          const beside = shown === null ? null : placeBubble(shown, size, view, openMenus())
          // Nothing to sit beside, or no side with room, as when the step
          // points at a dialog that fills a small window: the bottom of the
          // window, off an open dialog's buttons.
          const placed = beside === null || beside.side === 'none' ? placeBubble(null, size, view, dialogButtons()) : beside
          bubble.style.left = `${placed.left}px`
          bubble.style.top = `${placed.top}px`
          bubble.dataset.side = placed.side
          arrow.hidden = placed.side === 'none'
          arrow.style.left = placed.side === 'above' || placed.side === 'below' ? `${placed.arrow}px` : ''
          arrow.style.top = placed.side === 'left' || placed.side === 'right' ? `${placed.arrow}px` : ''
        }
      }
      frame = requestAnimationFrame(place)
    }
    place()
    return () => cancelAnimationFrame(frame)
  }, [elements, key])

  const acknowledge = useCallback(() => {
    if (current.kind !== 'step') return
    const ackKey = acknowledgedKey(current.step, world)
    setAcknowledged((before) => new Set(before).add(ackKey))
  }, [current, world])

  // Dragging the bubble by its handle (#1314). The handle holds the pointer
  // from press to release, so the release lands on the handle, and nothing
  // under the drop is clicked. The frame loop above writes the position.
  const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const bubble = bubbleRef.current
    if (event.button !== 0 || bubble === null) return
    event.preventDefault()
    const rect = bubble.getBoundingClientRect()
    dragRef.current = { pointerId: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const drag = (event: ReactPointerEvent<HTMLElement>) => {
    const held = dragRef.current
    if (held === null || held.pointerId !== event.pointerId) return
    movedRef.current = { key, left: event.clientX - held.dx, top: event.clientY - held.dy }
  }
  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  // The handle's arrows move the bubble too (#1314), as a focused panel
  // divider's move the divider (#1103): app-wide they step the playhead,
  // and a focused button already keeps them from the transport.
  const nudge = (event: ReactKeyboardEvent<HTMLElement>) => {
    const delta = ARROW_DELTAS[event.key]
    const bubble = bubbleRef.current
    if (delta === undefined || bubble === null) return
    event.preventDefault()
    event.stopPropagation()
    const step = event.shiftKey ? WALKTHROUGH_LARGE_NUDGE_PX : WALKTHROUGH_NUDGE_PX
    const rect = bubble.getBoundingClientRect()
    movedRef.current = {
      key,
      left: within(rect.left + delta[0] * step, window.innerWidth - rect.width),
      top: within(rect.top + delta[1] * step, window.innerHeight - rect.height),
    }
  }

  // Escape ends the walkthrough only while the focus is in the bubble
  // (#1301): every other Escape in the app keeps its meaning.
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    onEnd()
  }

  const finish = current.kind === 'finish'
  const text = finish ? walkthrough.finish : current.step.text
  return createPortal(
    <>
      <div ref={highlightRef} className="walkthrough-highlight" data-testid="walkthrough-highlight" aria-hidden="true" hidden />
      <aside
        ref={bubbleRef}
        className="walkthrough"
        aria-label={`Walkthrough: ${walkthrough.title}`}
        data-testid="walkthrough"
        data-step={key}
        data-target-found={finish ? undefined : String(elements.length > 0)}
        onKeyDown={onKeyDown}
      >
        <div ref={arrowRef} className="walkthrough-arrow" aria-hidden="true" />
        <p className="walkthrough-progress">
          {/* Not on the last bubble (#1314): it points at nothing, and
              Close, its only button, takes it away. */}
          {!finish && (
            <button
              type="button"
              className="walkthrough-handle"
              aria-label="Move this tip"
              title="Drag to move this tip out of the way, or use the arrow keys. It goes back beside the next step's control."
              data-testid="walkthrough-handle"
              onPointerDown={startDrag}
              onPointerMove={drag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={nudge}
            >
              ⠿
            </button>
          )}
          <span className="walkthrough-title">Show me: {walkthrough.title}</span>
          <span className="walkthrough-count">
            {finish ? 'Done' : `Step ${count.index} of ${count.total}`}
          </span>
        </p>
        <p className="walkthrough-text" aria-live="polite" data-testid="walkthrough-text">
          {richText(text)}
        </p>
        <div className="walkthrough-buttons">
          {current.kind === 'step' && current.step.next === true && (
            <button type="button" className="walkthrough-next" onClick={acknowledge}>
              Next
            </button>
          )}
          {finish ? (
            <button type="button" onClick={onEnd}>
              Close
            </button>
          ) : (
            <button type="button" onClick={onEnd}>
              End walkthrough
            </button>
          )}
        </div>
      </aside>
    </>,
    document.body,
  )
}
