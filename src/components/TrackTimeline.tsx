import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { TimelineState } from '../lib/timeline'
import {
  BLOCK_KIND_LABELS,
  TRACK_TITLES,
  ZOOM_STEP,
  blockTime,
  clampZoom,
  fitZoom,
  rulerLabel,
  rulerStep,
  rulerTicks,
  trackModel,
} from '../lib/trackLayout'
import type { TrackBlock } from '../lib/trackLayout'
import { useTimeFormat } from './timeFormatContext'
import './TrackTimeline.css'

/**
 * The graphical Timeline panel (#1137, step 2 of the customer's #1135; ADR
 * 0009): the project on tracks, as Premiere, Resolve and CapCut draw it.
 * The sequence's entries sit end to end on the Video track, in the middle;
 * text, shapes and overlays above it, audio below. Elements of one kind
 * that overlap in time take extra lanes of their track, so none hides
 * another.
 *
 * This step is a view. It reads the same `TimelineState` the Timeline List
 * edits, so an edit there shows here at once. Selection, the playhead and
 * editing by dragging are later steps (#1138 onwards).
 *
 * Plain DOM, positioned in px from one number, `pxPerSecond`: blocks are
 * elements with accessible names, so specs and screen readers find them as
 * they find everything else in the app (ADR 0009).
 */

/** The track headers' column, in px. TrackTimeline.css's `--tt-header` says the same. */
const HEADER_PX = 76
/** Room past the last block, so its end is not flush against the panel's edge. */
const END_PAD_PX = 12

interface TrackTimelineProps {
  timeline: TimelineState
}

export function TrackTimeline({ timeline }: TrackTimelineProps) {
  const format = useTimeFormat()
  const model = useMemo(() => trackModel(timeline), [timeline])
  const scrollRef = useRef<HTMLElement>(null)
  // The width the tracks have to show in: the panel's, less the headers.
  // Measured, since the panel's size is the layout's to say (ADR 0008).
  const [trackWidth, setTrackWidth] = useState(0)
  // The zoom the user chose, in px per second, or null for Fit: Fit follows
  // the panel's width and the project's length as they change, a chosen
  // zoom stays where it was put.
  const [chosenZoom, setChosenZoom] = useState<number | null>(null)

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (element === null) return
    const measure = () => setTrackWidth(Math.max(element.clientWidth - HEADER_PX - END_PAD_PX, 0))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const fit = fitZoom(model.contentEnd, trackWidth)
  const pxPerSecond = chosenZoom ?? fit
  const x = (seconds: number) => seconds * pxPerSecond
  // The tracks are drawn to the end of the content, or across the room the
  // panel has when the content is shorter.
  const contentWidth = Math.max(Math.ceil(x(Math.max(model.contentEnd, 1))) + END_PAD_PX, trackWidth + END_PAD_PX)
  const step = rulerStep(pxPerSecond)
  const ticks = rulerTicks(contentWidth / pxPerSecond, step)

  // A zoom that keeps the time at `anchorPx` (from the tracks' left edge,
  // within the view) where it is, as a wheel zoom under the pointer does.
  const pxPerSecondRef = useRef(pxPerSecond)
  pxPerSecondRef.current = pxPerSecond
  const pendingScroll = useRef<number | null>(null)
  const zoomTo = (next: number, anchorPx?: number) => {
    const element = scrollRef.current
    const current = pxPerSecondRef.current
    const target = clampZoom(next)
    if (element !== null) {
      const anchor = anchorPx ?? Math.max(element.clientWidth - HEADER_PX, 0) / 2
      const time = (element.scrollLeft + anchor) / current
      pendingScroll.current = Math.max(time * target - anchor, 0)
    }
    setChosenZoom(target)
  }
  const zoomToRef = useRef(zoomTo)
  zoomToRef.current = zoomTo
  useLayoutEffect(() => {
    if (pendingScroll.current === null || scrollRef.current === null) return
    scrollRef.current.scrollLeft = pendingScroll.current
    pendingScroll.current = null
  })

  // Ctrl or Cmd + wheel over the tracks zooms, about the pointer. A plain
  // vertical wheel scrolls the tracks sideways when there is nothing to
  // scroll up and down, as a mouse without a horizontal wheel needs; a
  // trackpad's sideways swipe and Shift + wheel scroll sideways natively.
  // Not passive, so the page's own zoom and scroll can be prevented: React's
  // `onWheel` is passive.
  useEffect(() => {
    const element = scrollRef.current
    if (element === null) return
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault()
        if (event.deltaY === 0) return
        const box = element.getBoundingClientRect()
        const anchor = Math.max(event.clientX - box.left - HEADER_PX, 0)
        zoomToRef.current(pxPerSecondRef.current * (event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP), anchor)
        return
      }
      const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      const scrollsVertically = element.scrollHeight > element.clientHeight
      if (!sideways && !event.shiftKey && !scrollsVertically && element.scrollWidth > element.clientWidth) {
        event.preventDefault()
        element.scrollLeft += event.deltaY
      }
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  const blockLabel = (block: TrackBlock) =>
    `${block.name}, ${BLOCK_KIND_LABELS[block.kind]}, ${blockTime(block.start, format)} to ${blockTime(block.end, format)}`

  const empty = model.tracks.every((track) => track.lanes.every((lane) => lane.length === 0))

  return (
    <section
      ref={scrollRef}
      className="panel track-timeline"
      aria-label="Timeline"
      style={{ ['--tt-header' as string]: `${HEADER_PX}px` }}
    >
      <h2 className="track-timeline-heading">Timeline</h2>
      <div className="tt-grid" style={{ width: HEADER_PX + contentWidth }}>
        <div className="tt-corner" role="toolbar" aria-label="Timeline zoom">
          <button
            type="button"
            className="tt-zoom-button"
            aria-label="Zoom out"
            title="Zoom out (Ctrl or Cmd + wheel)"
            onClick={() => zoomTo(pxPerSecond / ZOOM_STEP)}
          >
            −
          </button>
          <button
            type="button"
            className="tt-zoom-button"
            aria-label="Zoom in"
            title="Zoom in (Ctrl or Cmd + wheel)"
            onClick={() => zoomTo(pxPerSecond * ZOOM_STEP)}
          >
            +
          </button>
          <button
            type="button"
            className="tt-zoom-button"
            title="Show the whole timeline"
            aria-pressed={chosenZoom === null}
            onClick={() => {
              setChosenZoom(null)
              if (scrollRef.current !== null) scrollRef.current.scrollLeft = 0
            }}
          >
            Fit
          </button>
        </div>
        <div className="tt-ruler" data-testid="tt-ruler" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} className="tt-tick" style={{ left: x(tick) }}>
              {rulerLabel(tick, format, step)}
            </span>
          ))}
          {model.markers.map((marker) => (
            <span
              key={marker.id}
              className="tt-marker"
              style={{ left: x(marker.time) }}
              title={`${marker.name} (${blockTime(marker.time, format)})`}
              data-testid="tt-marker"
            />
          ))}
        </div>
        {model.tracks.map((track) => (
          <TrackRow key={track.kind} title={TRACK_TITLES[track.kind]} lanes={track.lanes.length}>
            {track.lanes.map((lane, laneIndex) => (
              <ol
                key={laneIndex}
                className="tt-lane"
                aria-label={
                  track.lanes.length === 1
                    ? `${TRACK_TITLES[track.kind]} track`
                    : `${TRACK_TITLES[track.kind]} track, lane ${laneIndex + 1}`
                }
              >
                {lane.map((block) => (
                  <li
                    key={block.id}
                    className={`tt-block tt-block-${block.kind}`}
                    aria-label={blockLabel(block)}
                    title={blockLabel(block)}
                    data-id={block.id}
                    style={{
                      left: x(block.start),
                      width: Math.max(x(block.end) - x(block.start), 0),
                      ...(block.color === undefined ? {} : { background: block.color }),
                    }}
                  >
                    <span className="tt-block-name" aria-hidden="true">
                      {block.name}
                    </span>
                  </li>
                ))}
                {track.kind === 'video' &&
                  model.transitions.map((transition) => (
                    <li
                      key={`${transition.beforeId}-${transition.afterId}`}
                      className="tt-transition"
                      aria-label={`${transition.type} transition, ${blockTime(transition.start, format)} to ${blockTime(transition.end, format)}`}
                      title={`${transition.type} transition`}
                      style={{ left: x(transition.start), width: Math.max(x(transition.end) - x(transition.start), 0) }}
                    />
                  ))}
              </ol>
            ))}
          </TrackRow>
        ))}
        {empty && (
          <p className="tt-empty">Nothing on the timeline yet. Add clips from the Media library.</p>
        )}
        {model.sequenceEnd > 0 && (
          <div
            className="tt-sequence-end"
            aria-hidden="true"
            style={{ left: HEADER_PX + x(model.sequenceEnd) }}
          />
        )}
      </div>
    </section>
  )
}

/** A track's header, which stays put while the tracks scroll sideways, and its lanes. */
function TrackRow({ title, lanes, children }: { title: string; lanes: number; children: ReactNode }) {
  return (
    <>
      <div className="tt-header" style={{ gridColumn: 1, gridRow: `span ${lanes}` }}>
        {title}
      </div>
      {children}
    </>
  )
}
