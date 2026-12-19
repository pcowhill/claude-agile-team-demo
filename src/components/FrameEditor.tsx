import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react'
import { createSnapshotSession, snapshotTimelineFrame } from '../lib/frameSnapshot'
import { withoutSequenceFades } from '../lib/sequenceFade'
import type { SnapshotSession } from '../lib/frameSnapshot'
import { rectKeyStep } from '../lib/frameEditor'
import type { Corner, Edge, FrameRect, RectGesture, RectHandle, RectKeyStep } from '../lib/frameEditor'
import { inscribedEllipse, roundedCornerRadius } from '../lib/shapeMask'
import type { ShapeMask } from '../lib/shapeMask'
import type { TimelineState } from '../lib/timeline'
import './FrameEditor.css'

/**
 * The frame editor (#413, from #402 / #396): a still of the composed frame
 * with a draggable rectangle on it. The snapshot is the export's own draw
 * (`snapshotTimelineFrame`, #237), rendered when the editor opens and again
 * whenever the caller names a different instant — never during a drag — and
 * shown at the output frame's aspect.
 *
 * The rectangle is generic: this component measures pointers, reports a
 * gesture (a move by an offset, or a corner dragged to a point, both as
 * frame fractions) and draws whatever rectangle the caller's *handle model*
 * (`applyGesture`) returns for it. The zoom editor's model keeps the aspect
 * locked and the region inside the frame; later editors (overlay placement,
 * crop, text) bring their own. Live values flow through `onLive` while the
 * pointer is down; `onCommit` fires once, on release, so a drag is one edit.
 * A key press is its own language (`RectKeyStep`) and commits on its own —
 * one press, one edit (#421).
 */

const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']
/** The handles a caller gets unless it asks for others — the zoom's four. */
const DEFAULT_HANDLES: readonly RectHandle[] = CORNERS
/** Handle size in CSS pixels — the target a fingertip or a pointer can hit. */
const HANDLE = 12
/**
 * How thick an edge handle's grab strip is, and how far along its edge it
 * runs (#422). Both are small on purpose, and looking at the rendered panel
 * is what set them: a 10 px strip running half its side read as a second
 * rectangle nested inside the first, competing with the region's own outline
 * and with an overlay's mask silhouette, and slabbed over the very picture
 * the placement is being judged against. Under a third of the side keeps the
 * corners — the primary handles — obviously dominant, and leaves plenty of
 * room either side of each strip for them.
 */
const EDGE_THICKNESS = 7
const EDGE_LENGTH = 0.3

const isEdge = (handle: RectHandle): handle is Edge => handle.length === 1
/**
 * How many rendered stills one editor keeps (#421). Scrubbing an envelope
 * asks for a still per slider stop, and each is a full output-resolution
 * PNG, so the cache is bounded rather than "everything until close": at
 * 1080p a few dozen frames is already hundreds of megabytes. Oldest goes
 * first, and a revisited time inside the window still costs no render.
 */
const STILL_CACHE_LIMIT = 24

interface FrameEditorProps {
  timeline: TimelineState
  /** The instant to render — the caller's choice (a zoom's scrub position). */
  sequenceTime: number
  /**
   * Re-renders the snapshot only when this, or `sequenceTime`, changes. The
   * timeline itself is deliberately not a trigger: a committed drag changes
   * it, and the editor's picture (with the edited effect bypassed) does not.
   * Callers that *do* want the picture to follow an edit — a result preview,
   * which draws the effect rather than bypassing it — say so by putting the
   * committed values in this key.
   */
  frameKey: string
  rect: FrameRect
  /** The handle model: the rectangle a gesture that began at `start` yields. */
  applyGesture: (start: FrameRect, gesture: RectGesture) => FrameRect
  onLive?: (rect: FrameRect) => void
  onCommit: (rect: FrameRect) => void
  /** One key press on the focused rectangle; the caller commits it (#421). */
  onKeyStep?: (step: RectKeyStep) => void
  /** Accessible name of the rectangle. */
  label: string
  /** Id of the text describing how to drive the rectangle, for its focus. */
  describedBy?: string
  /**
   * Whether to draw the region at all (#421). A result preview shows the
   * frame the viewer will see, where the region is the whole picture and
   * drawing it would say nothing.
   */
  showRegion?: boolean
  /**
   * Whether the region responds to a pointer or a key (#421). False leaves
   * it drawn but inert — the state a scrub part-way through a ramp is in,
   * where the rectangle shows the motion and no drag on it has a meaning.
   */
  interactive?: boolean
  /**
   * Whether to flag a render in progress over the still (#425). On by
   * default: a scrub stop that takes a moment says so. A loop lands a frame
   * every few dozen milliseconds, so there the badge would only flicker over
   * the motion that is itself the sign of progress, and the caller turns it
   * off for the duration.
   */
  showRenderingIndicator?: boolean
  /**
   * Alignment guides to draw while a gesture is in progress, as frame
   * fractions — the caller's model says which ones the rectangle is on.
   */
  guides?: { x: number | null; y: number | null }
  /**
   * Which resize handles to offer (#422). Corners only by default, which is
   * all an aspect-locked region can use; a free rectangle asks for the edges
   * too, so one dimension can be changed without the other.
   */
  handles?: readonly RectHandle[]
  /**
   * The silhouette the effect will actually paint inside the rectangle
   * (#422), when it is not the rectangle itself — an overlay's shape mask
   * (#266). Drawn as an outline over the picture so the placement shows the
   * shape it will really have; the geometry is `shapeMask.ts`'s own, so the
   * outline cannot disagree with what the preview clips or the export draws.
   */
  silhouette?: ShapeMask
  /**
   * The box the silhouette is drawn on, from the live rectangle and the
   * frame's size in pixels (#795). Absent, it is the rectangle itself. An
   * overlay's mask is cut from its *picture* — the crop letterboxed inside
   * the placed rectangle (`overlayPictureRect`, #791) — so the overlay
   * editor passes that rule, and the outline follows the picture while the
   * rectangle is dragged. Returns frame pixels, as the rule does.
   */
  silhouetteOutline?: (
    rect: FrameRect,
    frame: { width: number; height: number },
  ) => { x: number; y: number; width: number; height: number }
  /**
   * Whether to dim the picture outside the rectangle (#493). On by default:
   * for a zoom, a placement and a crop, the outside is what the effect
   * leaves out. A redaction hides the *inside*, and dimming the outside
   * would read as a crop, so that editor turns the shade off.
   */
  shade?: boolean
  /**
   * The hole the shade leaves (#533). `rect` — the default and every
   * earlier editor — cuts the rectangle itself out of the shade. `ellipse`
   * cuts the ellipse inscribed in it, for an effect whose lit area really is
   * that ellipse: a spotlight drawn as an oval dims the rectangle's own
   * corners, and a shade that left them bright would show a different
   * picture from the one Show result and the export paint.
   */
  shadeHole?: 'rect' | 'ellipse'
  /**
   * Other rectangles of the same kind on this picture, drawn as inert
   * outlines so the user sees what is already placed (#493's sibling
   * regions). They take no pointer and no key: a drag on one falls through
   * to nothing, exactly as a drag on bare picture does.
   */
  outlines?: readonly FrameRect[]
  /** Aspect to show until the snapshot arrives (the output frame's, if known). */
  fallbackAspect?: number
  /**
   * The part of the still to show, as frame fractions (#734); the whole
   * still when absent. The editor's box is then that part alone, at its
   * aspect, and every fraction this component measures or draws — the
   * rectangle, its gestures, guides and outlines — is a fraction of the
   * part rather than of the frame. An overlay zoom's centre is a fraction
   * of the overlay's placement rectangle, so its editor passes that
   * rectangle and draws the composed still's own pixels there: no second
   * pipeline, and no mapping between the two spaces.
   */
  view?: FrameRect
  /**
   * Reports the still's pixel size once it has loaded (#424) — the output
   * frame the snapshot composed, which is the resolution the frame's text
   * was drawn at. A caller whose rectangle is *measured* rather than stored
   * (a text block's width is a property of the rendered text) measures at
   * this size so its box is the drawn text's, and until it arrives it has
   * only a guess to measure at.
   */
  onFrame?: (frame: { width: number; height: number }) => void
  /**
   * A caller's own layer over the still, given the frame's laid-out size in
   * CSS pixels (#685). The shape editor edits many shapes rather than one
   * rectangle, so it passes `showRegion={false}` and draws its shapes and
   * handles here. It keeps the still, its cache, its latest-wins rendering
   * and its layout, which are this component's real work.
   */
  layer?: (size: { width: number; height: number }) => ReactNode
  /** Injectable for tests: jsdom has no canvas to compose on. */
  snapshot?: typeof snapshotTimelineFrame
}

interface Drag {
  pointerId: number
  start: FrameRect
  origin: { x: number; y: number }
  /** The handle being pulled, or null for a move from inside the region. */
  handle: RectHandle | null
  live: FrameRect
}

const revoke = (url: string) => {
  if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url)
}

export function FrameEditor({
  timeline,
  sequenceTime,
  frameKey,
  rect,
  applyGesture,
  onLive,
  onCommit,
  onKeyStep,
  label,
  describedBy,
  showRegion = true,
  interactive = true,
  showRenderingIndicator = true,
  guides,
  handles = DEFAULT_HANDLES,
  silhouette,
  silhouetteOutline,
  shade = true,
  shadeHole = 'rect',
  outlines,
  fallbackAspect = 16 / 9,
  view,
  onFrame,
  layer,
  snapshot = snapshotTimelineFrame,
}: FrameEditorProps) {
  const frameRef = useRef<HTMLDivElement>(null)
  // The region, which holds the keyboard nudges (#662).
  const regionRef = useRef<SVGRectElement>(null)
  /**
   * The modifiers of the last pointermove of the current drag, or null
   * before its first, set as the move is handled rather than when it
   * renders (#729). A release reads it to tell a click (no move: the region
   * stays as it was) from a drag (the region is recomputed at the release
   * point, with the snapping the last move showed), and it must not wait
   * for a render: a release dispatched before React has rendered the last
   * move would otherwise see the drag one move short, as #728 did.
   */
  const lastMoveRef = useRef<{ altKey: boolean; shiftKey: boolean } | null>(null)
  const timelineRef = useRef(timeline)
  timelineRef.current = timeline
  // The stills rendered so far, by the instant that produced them. Scrubbing
  // back and forth across an envelope must not re-render what it has already
  // drawn, and the previous still has to stay valid while the next one
  // renders — so a URL is released when it is evicted or the editor closes,
  // never when it stops being the one on screen.
  const cacheRef = useRef(new Map<string, string>())
  // One snapshot session per mounted editor (#458): the sources the first
  // still loads stay loaded, so every later instant is a seek on them rather
  // than a reload of each from scratch. Released with the cache when the
  // editor closes — or, if a render is mid-flight then, once it lands.
  const sessionRef = useRef<SnapshotSession | null>(null)
  // Latest-wins scheduling (#458). One render is in flight at a time; an
  // instant asked for while it runs waits in `pendingRef`, replacing any
  // earlier one still waiting, so a slider dragged across forty stops renders
  // the one it started on and the one it stopped at — not forty, each with
  // its own decode competing for the machine. `wantedRef` is the instant on
  // order right now: it is what the rendering badge waits for, and every
  // render that lands is cached for a revisit.
  //
  // What is *shown* is the newest picture there is (#425): requests are
  // numbered, and a landed render goes on screen unless something asked for
  // later is already up. A still that lands after the slider has moved on is
  // still newer than the one on screen, so it shows — the motion in the
  // drag's direction — and a loop whose frames take longer than its clock
  // grants them shows every frame it manages, late, rather than only the
  // ones that happen to land while their instant is still the one on order.
  const wantedRef = useRef<string | null>(null)
  const inFlightRef = useRef(false)
  const pendingRef = useRef<{ key: string; time: number; seq: number } | null>(null)
  const requestSeqRef = useRef(0)
  const shownSeqRef = useRef(0)
  const unmountedRef = useRef(false)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [rendering, setRendering] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The still's own aspect; what the box shows is `view`'s part of it.
  const [stillAspect, setAspect] = useState(fallbackAspect)
  const aspect = view === undefined ? stillAspect : (stillAspect * view.width) / view.height
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [drag, setDrag] = useState<Drag | null>(null)

  // Every still the editor rendered, and every source its session loaded,
  // released together when it closes. A render still in flight at that
  // moment holds the session's elements, so it releases them when it lands
  // (below) rather than having them pulled out from under its seek.
  useEffect(() => {
    unmountedRef.current = false
    if (sessionRef.current === null) sessionRef.current = createSnapshotSession()
    const cache = cacheRef.current
    return () => {
      unmountedRef.current = true
      for (const url of cache.values()) revoke(url)
      cache.clear()
      if (!inFlightRef.current) {
        sessionRef.current?.release()
        sessionRef.current = null
      }
    }
  }, [])

  // The still for the instant asked for: taken from the cache when it has
  // been drawn before, rendered otherwise. The one on screen is left there
  // meanwhile, so scrubbing shows motion rather than flashing black.
  useEffect(() => {
    const startRender = (request: { key: string; time: number; seq: number }) => {
      const session = sessionRef.current ?? createSnapshotSession()
      sessionRef.current = session
      inFlightRef.current = true
      // The sequence's end fades (#1232) are left out: the editor shows the
      // picture to place its rectangle on, not a frame on its way to black.
      snapshot(withoutSequenceFades(timelineRef.current), request.time, { session })
        .then((blob) => {
          const url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null
          if (unmountedRef.current) {
            if (url !== null) revoke(url)
            return
          }
          if (url !== null) {
            const cache = cacheRef.current
            cache.set(request.key, url)
            while (cache.size > STILL_CACHE_LIMIT) {
              const oldest = cache.keys().next()
              if (oldest.done === true) break
              const evicted = cache.get(oldest.value)
              cache.delete(oldest.value)
              // Never release what is about to be shown: object URLs repeat in
              // tests, and a revoked-but-shown URL is a broken image.
              if (evicted !== undefined && evicted !== url) revoke(evicted)
            }
          }
          // Never behind a later picture; on screen otherwise, and the badge
          // comes down only when the instant on order is the one up.
          if (request.seq < shownSeqRef.current) return
          shownSeqRef.current = request.seq
          setImageUrl(url)
          if (wantedRef.current === request.key) setRendering(false)
        })
        .catch((reason: unknown) => {
          if (unmountedRef.current || wantedRef.current !== request.key) return
          setRendering(false)
          setError(reason instanceof Error ? reason.message : 'The frame could not be rendered.')
        })
        .finally(() => {
          inFlightRef.current = false
          if (unmountedRef.current) {
            sessionRef.current?.release()
            sessionRef.current = null
            return
          }
          const next = pendingRef.current
          pendingRef.current = null
          if (next === null) return
          // What waited may have landed meanwhile — the user scrubbed away
          // and back while the same instant rendered — so the cache is
          // checked before a render is spent on it.
          const cached = cacheRef.current.get(next.key)
          if (cached === undefined) {
            startRender(next)
            return
          }
          if (wantedRef.current !== next.key) return
          shownSeqRef.current = next.seq
          setRendering(false)
          setImageUrl(cached)
        })
    }

    const key = `${frameKey}@${sequenceTime}`
    wantedRef.current = key
    const seq = ++requestSeqRef.current
    const cached = cacheRef.current.get(key)
    if (cached !== undefined) {
      // Shown at once, and nothing else is owed: an instant still waiting
      // to render was asked for before this one.
      pendingRef.current = null
      shownSeqRef.current = seq
      setError(null)
      setRendering(false)
      setImageUrl(cached)
      return
    }
    setError(null)
    setRendering(true)
    const request = { key, time: sequenceTime, seq }
    if (inFlightRef.current) {
      pendingRef.current = request
      return
    }
    startRender(request)
  }, [frameKey, sequenceTime, snapshot])

  // The handle layer is drawn in CSS pixels over the frame, so it tracks
  // the frame's laid-out size (jsdom reports zero: tests stub the box).
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (frame === null) return
    const measure = () => {
      const box = frame.getBoundingClientRect()
      setSize({ width: box.width, height: box.height })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [aspect, imageUrl])

  const toFraction = (event: Pick<ReactPointerEvent, 'clientX' | 'clientY'>) => {
    const box = frameRef.current?.getBoundingClientRect()
    if (box === undefined || box.width === 0 || box.height === 0) return { x: 0, y: 0 }
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }
  }

  const beginDrag = (event: ReactPointerEvent, handle: RectHandle | null) => {
    if (event.button !== 0) return
    event.preventDefault()
    // That `preventDefault` also cancels the browser's focus-on-press, so a
    // region pressed or dragged never took focus and the arrow, + and − keys
    // the editor's hint names went nowhere (#662) — measured on main: a click
    // on the crop region left `document.activeElement` on <body>, and no key
    // changed a field until the region was focused some other way (Tab from
    // ✕, or a spec's `focus()`). Focused by hand instead, from the region
    // itself or any of its handles, since the keys live on the region.
    // `preventScroll`: the press is already where the person is looking, and
    // a scroll here would move the frame out from under the drag it starts.
    regionRef.current?.focus({ preventScroll: true })
    // Capture on the layer, so the move and release reach it wherever the
    // pointer goes (jsdom has no capture; tests fire on the layer directly).
    ;(event.currentTarget as SVGGraphicsElement).ownerSVGElement?.setPointerCapture?.(
      event.pointerId,
    )
    lastMoveRef.current = null
    setDrag({ pointerId: event.pointerId, start: rect, origin: toFraction(event), handle, live: rect })
  }

  const gestureOf = (
    current: Drag,
    event: Pick<ReactPointerEvent, 'clientX' | 'clientY' | 'altKey' | 'shiftKey'>,
  ): RectGesture => {
    const point = toFraction(event)
    // Both modifiers travel raw: this component says what the pointer did,
    // and the caller's handle model decides what Alt and Shift mean for it.
    const modifiers = { altKey: event.altKey, shiftKey: event.shiftKey }
    if (current.handle === null) {
      return {
        kind: 'move',
        dx: point.x - current.origin.x,
        dy: point.y - current.origin.y,
        ...modifiers,
      }
    }
    return isEdge(current.handle)
      ? { kind: 'edge', edge: current.handle, x: point.x, y: point.y, ...modifiers }
      : { kind: 'corner', corner: current.handle, x: point.x, y: point.y, ...modifiers }
  }

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (drag === null || event.pointerId !== drag.pointerId) return
    lastMoveRef.current = { altKey: event.altKey, shiftKey: event.shiftKey }
    const live = applyGesture(drag.start, gestureOf(drag, event))
    setDrag({ ...drag, live })
    onLive?.(live)
  }

  const endDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (drag === null || event.pointerId !== drag.pointerId) return
    event.currentTarget.releasePointerCapture?.(event.pointerId)
    setDrag(null)
    // A release after a move commits the region at its own position (#729),
    // the same gesture the move handler applies, so it does not depend on
    // the last move having rendered. Its modifiers are the last move's: the
    // snapping (Alt) and mirroring (Shift) the drag showed are what it
    // commits, even if a key was let go before the button. A press released
    // with no move commits the region unchanged: recomputed, it would snap a
    // clicked handle to wherever on the handle the press landed. A cancel
    // has no release point worth committing to, and commits the drag as it
    // stood.
    const lastMove = lastMoveRef.current
    lastMoveRef.current = null
    const final =
      lastMove !== null && event.type !== 'pointercancel'
        ? applyGesture(
            drag.start,
            gestureOf(drag, { clientX: event.clientX, clientY: event.clientY, ...lastMove }),
          )
        : drag.live
    onCommit(final)
  }

  const handleKeyDown = (event: ReactKeyboardEvent<SVGRectElement>) => {
    if (onKeyStep === undefined) return
    const step = rectKeyStep(event)
    // Anything else — Escape, Tab — belongs to the panel around us.
    if (step === null) return
    event.preventDefault()
    onKeyStep(step)
  }

  const shown = drag?.live ?? rect
  // Rounded to a hundredth of a pixel: tidy attributes, and fractions like
  // 0.3 − 0.25 do not leave 19.999… in the markup.
  const toPx = (value: number) => Math.round(value * 100) / 100
  const px = {
    x: toPx(shown.x * size.width),
    y: toPx(shown.y * size.height),
    width: toPx(shown.width * size.width),
    height: toPx(shown.height * size.height),
  }
  const cornerPoint = (corner: Corner) => ({
    x: corner.endsWith('w') ? px.x : px.x + px.width,
    y: corner.startsWith('n') ? px.y : px.y + px.height,
  })
  // An edge handle is a strip centred on the middle of its side, running
  // half its length, so the two corners it sits between stay grabbable.
  const edgeBox = (edge: Edge) => {
    const vertical = edge === 'n' || edge === 's'
    const along = vertical ? px.width * EDGE_LENGTH : px.height * EDGE_LENGTH
    const midX = px.x + px.width / 2
    const midY = px.y + px.height / 2
    const at = edge === 'n' ? px.y : edge === 's' ? px.y + px.height : edge === 'w' ? px.x : px.x + px.width
    return vertical
      ? { x: midX - along / 2, y: at - EDGE_THICKNESS / 2, width: along, height: EDGE_THICKNESS }
      : { x: at - EDGE_THICKNESS / 2, y: midY - along / 2, width: EDGE_THICKNESS, height: along }
  }
  const ellipse = inscribedEllipse(px)
  // The silhouette's own box: the rectangle, unless the caller says the
  // effect paints a smaller part of it (an overlay's picture, #795).
  const outlinePx = (() => {
    if (silhouetteOutline === undefined || size.width <= 0 || size.height <= 0) return px
    const box = silhouetteOutline(shown, size)
    return { x: toPx(box.x), y: toPx(box.y), width: toPx(box.width), height: toPx(box.height) }
  })()
  const silhouetteEllipse = inscribedEllipse(outlinePx)
  // Guides mark the alignment a gesture is holding, so they belong to the
  // gesture: at rest the default centre sits on one, and a permanent cross
  // through the frame would say nothing.
  const shownGuides = drag === null ? { x: null, y: null } : (guides ?? { x: null, y: null })

  return (
    <div className="frame-editor">
      <div
        ref={frameRef}
        className="frame-editor-frame"
        data-testid="frame-editor-frame"
        style={{ '--frame-editor-aspect': String(aspect) } as CSSProperties}
      >
        {imageUrl !== null && (
          <img
            className="frame-editor-image"
            data-testid="frame-editor-image"
            src={imageUrl}
            alt=""
            draggable={false}
            // A view (#734) scales the whole still up behind the box, so the
            // box's overflow clips it to exactly the part asked for.
            style={
              view === undefined
                ? undefined
                : {
                    position: 'absolute',
                    maxWidth: 'none',
                    width: `${100 / view.width}%`,
                    height: `${100 / view.height}%`,
                    left: `${(-100 * view.x) / view.width}%`,
                    top: `${(-100 * view.y) / view.height}%`,
                  }
            }
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget
              if (naturalWidth > 0 && naturalHeight > 0) {
                setAspect(naturalWidth / naturalHeight)
                onFrame?.({ width: naturalWidth, height: naturalHeight })
              }
            }}
          />
        )}
        {imageUrl === null && error === null && (
          <p className="frame-editor-pending" data-testid="frame-editor-pending">
            Rendering the frame…
          </p>
        )}
        {imageUrl !== null && rendering && showRenderingIndicator && (
          <span
            className="frame-editor-updating"
            data-testid="frame-editor-updating"
            aria-hidden="true"
          >
            Rendering…
          </span>
        )}
        {error !== null && (
          <p className="frame-editor-error" role="alert">
            {error}
          </p>
        )}
        {layer?.(size)}
        {showRegion && (
          <svg
            className={
              drag === null ? 'frame-editor-handles' : 'frame-editor-handles frame-editor-dragging'
            }
            data-testid="frame-editor-handles"
            width={size.width}
            height={size.height}
            viewBox={`0 0 ${size.width} ${size.height}`}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {/* Everything outside the rectangle is dimmed: what the effect
                leaves out. Even-odd fill cuts the rectangle out of the frame. */}
            {shade && (
              <path
                className="frame-editor-shade"
                data-testid="frame-editor-shade"
                data-hole={shadeHole}
                fillRule="evenodd"
                d={`M0 0H${size.width}V${size.height}H0Z ${
                  shadeHole === 'ellipse'
                    ? // Two half-turn arcs make the inscribed ellipse a closed
                      // subpath, which even-odd then cuts out of the frame.
                      `M${toPx(ellipse.cx - ellipse.rx)} ${toPx(ellipse.cy)}a${toPx(ellipse.rx)} ${toPx(ellipse.ry)} 0 1 0 ${toPx(ellipse.rx * 2)} 0a${toPx(ellipse.rx)} ${toPx(ellipse.ry)} 0 1 0 ${toPx(-ellipse.rx * 2)} 0Z`
                    : `M${px.x} ${px.y}h${px.width}v${px.height}h${-px.width}Z`
                }`}
              />
            )}
            {/* Siblings (#493): the other rectangles already on this picture,
                as outlines under the one being edited. */}
            {outlines?.map((outline, index) => (
              <rect
                key={index}
                className="frame-editor-outline"
                data-testid="frame-editor-outline"
                x={toPx(outline.x * size.width)}
                y={toPx(outline.y * size.height)}
                width={toPx(outline.width * size.width)}
                height={toPx(outline.height * size.height)}
              />
            ))}
            {shownGuides.x !== null && (
              <line
                className="frame-editor-guide"
                data-testid="frame-editor-guide-x"
                x1={toPx(shownGuides.x * size.width)}
                y1={0}
                x2={toPx(shownGuides.x * size.width)}
                y2={size.height}
              />
            )}
            {shownGuides.y !== null && (
              <line
                className="frame-editor-guide"
                data-testid="frame-editor-guide-y"
                x1={0}
                y1={toPx(shownGuides.y * size.height)}
                x2={size.width}
                y2={toPx(shownGuides.y * size.height)}
              />
            )}
            <rect
              className={
                interactive ? 'frame-editor-rect' : 'frame-editor-rect frame-editor-rect-inert'
              }
              ref={regionRef}
              data-testid="frame-editor-rect"
              role="img"
              aria-label={label}
              {...(describedBy === undefined ? {} : { 'aria-describedby': describedBy })}
              {...(interactive
                ? {
                    tabIndex: 0,
                    onPointerDown: (event: ReactPointerEvent) => beginDrag(event, null),
                    onKeyDown: handleKeyDown,
                  }
                : {})}
              x={px.x}
              y={px.y}
              width={px.width}
              height={px.height}
            />
            {/* The shape the effect will really paint, inside the box that
                positions it (#422/#266) — drawn whether or not the region
                takes drags, since it describes the placement rather than
                the gesture. */}
            {silhouette !== undefined &&
              (silhouette.kind === 'ellipse' ? (
                <ellipse
                  className="frame-editor-silhouette"
                  data-testid="frame-editor-silhouette"
                  data-shape="ellipse"
                  cx={toPx(silhouetteEllipse.cx)}
                  cy={toPx(silhouetteEllipse.cy)}
                  rx={toPx(silhouetteEllipse.rx)}
                  ry={toPx(silhouetteEllipse.ry)}
                />
              ) : (
                <rect
                  className="frame-editor-silhouette"
                  data-testid="frame-editor-silhouette"
                  data-shape="rounded"
                  x={outlinePx.x}
                  y={outlinePx.y}
                  width={outlinePx.width}
                  height={outlinePx.height}
                  rx={toPx(roundedCornerRadius(outlinePx, silhouette.radius))}
                />
              ))}
            {interactive &&
              handles.map((handle) => {
                if (isEdge(handle)) {
                  const box = edgeBox(handle)
                  return (
                    <rect
                      key={handle}
                      className={`frame-editor-edge frame-editor-edge-${handle}`}
                      data-testid={`frame-editor-edge-${handle}`}
                      x={toPx(box.x)}
                      y={toPx(box.y)}
                      width={toPx(box.width)}
                      height={toPx(box.height)}
                      onPointerDown={(event) => beginDrag(event, handle)}
                    />
                  )
                }
                const point = cornerPoint(handle)
                return (
                  <rect
                    key={handle}
                    className={`frame-editor-corner frame-editor-corner-${handle}`}
                    data-testid={`frame-editor-corner-${handle}`}
                    x={point.x - HANDLE / 2}
                    y={point.y - HANDLE / 2}
                    width={HANDLE}
                    height={HANDLE}
                    onPointerDown={(event) => beginDrag(event, handle)}
                  />
                )
              })}
          </svg>
        )}
      </div>
    </div>
  )
}
