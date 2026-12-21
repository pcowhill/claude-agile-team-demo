import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { DragEvent, FocusEvent, KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import {
  BLOCK_SNAP_PIXELS,
  DRAG_THRESHOLD_PX,
  dropMarkerTime,
  edgeLongest,
  edgeShortest,
  edgeSnapTargets,
  groupRetime,
  sourceTrimForLength,
  isSequenceBlock,
  reorderIndex,
  resizedBlock,
  sequenceAfterResize,
  snappedStart,
  snapTargets,
  transitionKey,
} from '../lib/blockDrag'
import type { BlockDrop, BlockEdge, GroupRetime, ResizedBlock, SnappedStart } from '../lib/blockDrag'
import { targetEditsText } from '../lib/history'
import { LIBRARY_CLIPS_TYPE, canDropOn, dropStart, sequenceDropIndex, sequenceDropTime } from '../lib/libraryDrop'
import type { MediaDrop } from '../lib/libraryDrop'
import type { LibraryClip } from '../lib/mediaLibrary'
import type { PlayheadStore } from '../lib/playheadStore'
import { PLAYHEAD_SPLIT_REFUSALS, playheadSplitAt } from '../lib/playheadSplit'
import type { PlayheadSplit } from '../lib/playheadSplit'
import {
  DEFAULT_LANE_PX,
  draggedLaneHeight,
  laneHeightOf,
  loadTrackHeights,
  saveTrackHeights,
  withLaneHeight,
} from '../lib/trackHeights'
import type { TrackHeights } from '../lib/trackHeights'
import {
  boxBetween,
  marqueeHits,
  marqueeSelection,
  rangeSelection,
  sameSelections,
  selectionOfBlock,
  toggledSelection,
} from '../lib/selection'
import type { Box, Selection, Selections } from '../lib/selection'
import type { TimelineState } from '../lib/timeline'
import { totalDuration, withRunAt } from '../lib/timeline'
import { LARGE_STEP_SECONDS, STEP_SECONDS } from '../lib/transport'
import {
  blockKindLabel,
  TRACK_TITLES,
  ZOOM_STEP,
  blockTime,
  clampZoom,
  fitZoom,
  followScrollLeft,
  rulerLabel,
  rulerStep,
  rulerTicks,
  timeAtX,
  trackModel,
} from '../lib/trackLayout'
import type { BlockKind, TrackBlock, TrackKind } from '../lib/trackLayout'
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
 * It reads the same `TimelineState` the Timeline List edits, so an edit
 * there shows here at once. A block dragged sideways (#1141) asks for one
 * edit when it is dropped (`onMoveBlock`): a sequence block reorders the
 * sequence, any other block starts at a new time.
 *
 * The playhead (#1138) is the Preview's: the line across the tracks is
 * drawn at the time the Preview publishes (`playhead`), and the ruler
 * scrubs by asking the Preview to seek (`onSeek`). The Preview stays the
 * one owner of playback. With the Preview closed, the app moves the
 * playhead itself on the same `onSeek` (#1268), and the line follows.
 *
 * The selection (#1139) is the app's, shared with the Timeline List and the
 * visual editors: a click on a block selects its element (`onSelect`), and
 * the selected element's block is highlighted (`selection`). A click on
 * empty track space, or Escape while the focus is in the panel, clears it.
 * Several can be selected (#1145): Ctrl/Cmd-click toggles a block, and
 * Shift-click selects the blocks of one track from the anchor to it
 * (`onSelectMany`); every selected block is highlighted (`selections`).
 * A drag from empty track space draws a marquee that selects the blocks it
 * touches (#1145, step 2).
 *
 * Clips dragged from the Media library (#1144) drop on the track that takes
 * them (`mediaDrag`, `onDropMedia`): a marker shows where they would land,
 * a boundary of the sequence on the Video track or a time on the Overlays
 * and Audio tracks, and a track that cannot take them shows none.
 *
 * Plain DOM, positioned in px from one number, `pxPerSecond`: blocks are
 * elements with accessible names, so specs and screen readers find them as
 * they find everything else in the app (ADR 0009).
 */

/**
 * The track headers' column, in px. TrackTimeline.css's `--tt-header` says
 * the same. Wide enough for the top-left toolbar's −, +, Fit, Snap and
 * Split (#1146: 129px in Chromium with its padding; 98px before Split),
 * with a few px to spare for another browser's font.
 */
const HEADER_PX = 136
/** Room past the last block, so its end is not flush against the panel's edge. */
const END_PAD_PX = 12

interface TrackTimelineProps {
  timeline: TimelineState
  /** The Preview's playhead, which the line across the tracks follows (#1138). */
  playhead?: PlayheadStore
  /** Asks the Preview to seek to a time, in seconds of the sequence: the ruler's click, drag and keys (#1138). */
  onSeek?: (time: number) => void
  /** The ruler's ← / → step, and with Shift its larger step: the transport's own, from Settings (#203). */
  stepSeconds?: number
  largeStepSeconds?: number
  /** The app's selection (#1139), highlighted on its block. */
  selection?: Selection | null
  /** Selects an element, or clears the selection with null (#1139). */
  onSelect?: (selection: Selection | null) => void
  /**
   * Every selected element (#1145), the anchor (`selection`) last. Defaults
   * to `selection` alone.
   */
  selections?: Selections
  /** Replaces the selection with several elements: Ctrl/Cmd- and Shift-click (#1145). */
  onSelectMany?: (selections: Selections) => void
  /** Opens the Inspector on an element (#1140): a double-click on its block. */
  onOpenProperties?: (selection: Selection) => void
  /**
   * Split at the playhead (#1146, step 1): the toolbar's **Split** button,
   * with what `playheadSplitAt` found to cut. The button renders only when
   * the app supplies this.
   */
  onSplitAtPlayhead?: (split: PlayheadSplit) => void
  /**
   * A dropped drag (#1141): a sequence entry moved to an index, or another
   * element given a new start. Or a dropped edge (#1142): an element given
   * a new start and duration.
   */
  onMoveBlock?: (drop: BlockDrop) => void
  /**
   * Delete or Backspace with the focus in the panel (#1145, step 3): remove
   * every selected element, as one edit.
   */
  onRemoveSelected?: (selections: Selections) => void
  /**
   * The clips being dragged from the Media library (#1144), or null: what
   * says which tracks take the drag, since a drag's data cannot be read
   * before its drop.
   */
  mediaDrag?: readonly Pick<LibraryClip, 'kind'>[] | null
  /** A library drag dropped on a track that takes it (#1144): where it lands. */
  onDropMedia?: (drop: MediaDrop) => void
}

/**
 * Where a library drag over the tracks would land (#1144): the lane under
 * the pointer, the marker's time on it, and the drop.
 */
interface MediaOver {
  lane: string
  time: number
  drop: MediaDrop
}

/**
 * A press on empty track space (#1145, step 2): a marquee once it has moved
 * DRAG_THRESHOLD_PX, until then a click. Corners in px from the grid's
 * top-left, so a scroll mid-drag does not move the corner it started at.
 */
interface MarqueePress {
  pointerId: number
  x0: number
  y0: number
  /** Ctrl/Cmd or Shift held at the press: add to the selection rather than replace it. */
  additive: boolean
  /** The selection the press started with, which Escape puts back. */
  before: Selections
  /** The selection the marquee last asked for. */
  last: Selections
  /** The marquee's box, or null while the press is still a click. */
  box: Box | null
}

/** A press on a block that has not yet moved far enough to be a drag. */
interface BlockPress {
  id: string
  kind: BlockKind
  pointerId: number
  startX: number
  element: HTMLElement
  /** The edge pressed, for an edge drag (#1142), or null for the block itself. */
  edge: BlockEdge | null
}

/**
 * A drag under way: which block, how far the pointer has moved, in px, and
 * whether Alt is held, which suspends snapping (#1141, part 2).
 */
interface BlockDrag {
  id: string
  kind: BlockKind
  dx: number
  alt: boolean
  /** The edge being dragged (#1142), or null when the whole block is. */
  edge: BlockEdge | null
  /**
   * The ids of the blocks the drag moves, the dragged one included (#1145,
   * step 4a): every selected block that retimes, when the dragged block is
   * one of them, and otherwise the dragged block alone. Fixed when the
   * press becomes a drag.
   */
  group: readonly string[]
}

const subscribeNowhere = () => () => {}

/**
 * How near, in seconds, the drop's place for a block must be to where the
 * ripple draws it for the ripple's drawing to stand (#1174): well under a
 * millisecond, so float noise between the two sums never moves a block.
 */
const SAME_TIME = 1e-6
const sameExtent = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  Math.abs(a.start - b.start) <= SAME_TIME && Math.abs(a.end - b.end) <= SAME_TIME

export function TrackTimeline({
  timeline,
  playhead,
  onSeek,
  stepSeconds = STEP_SECONDS,
  largeStepSeconds = LARGE_STEP_SECONDS,
  selection = null,
  onSelect,
  selections: selectionsProp,
  onSelectMany,
  onOpenProperties,
  onSplitAtPlayhead,
  onMoveBlock,
  onRemoveSelected,
  mediaDrag = null,
  onDropMedia,
}: TrackTimelineProps) {
  const format = useTimeFormat()
  const model = useMemo(() => trackModel(timeline), [timeline])
  const total = totalDuration(timeline)
  // The Preview's time, clamped to the sequence as its own readout is. This
  // component re-renders on every change of it, and App does not; the
  // tracks themselves are memoised below, so a frame of playback redraws
  // the line, not every block.
  const rawTime = useSyncExternalStore(
    playhead?.subscribe ?? subscribeNowhere,
    () => playhead?.current ?? 0,
  )
  const time = Math.min(rawTime, total)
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

  // Page-style follow (#1138): when the playhead's time moves it out of
  // the view (playing past the right edge, Home, a loop's wrap), the view
  // turns a page so it is in sight again. Only on a change of time: a user
  // scrolling the view away while paused is left where they scrolled to,
  // and a scrub is not followed while it drags, or the view would run away
  // under the pointer.
  const scrubbing = useRef(false)
  useLayoutEffect(() => {
    const element = scrollRef.current
    if (element === null || scrubbing.current) return
    const next = followScrollLeft(
      time * pxPerSecondRef.current,
      element.scrollLeft,
      Math.max(element.clientWidth - HEADER_PX, 0),
    )
    if (next !== null) element.scrollLeft = next
  }, [time])

  // The ruler scrubs: a press seeks to the time under the pointer, and a
  // drag keeps seeking until it is released. The ruler's box starts at the
  // tracks' time zero and scrolls with them, so the pointer's offset in it
  // is the x the scale maps back to a time.
  const seekAtPointer = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    onSeek?.(timeAtX(event.clientX - box.left, pxPerSecond, total))
  }
  const handleRulerPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || onSeek === undefined) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture?.(event.pointerId)
    scrubbing.current = true
    seekAtPointer(event)
  }
  const handleRulerPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (scrubbing.current) seekAtPointer(event)
  }
  const endScrub = () => {
    scrubbing.current = false
  }
  // The ruler's keyboard route: ← / → step the playhead as the transport
  // does (Shift for the larger step), Home and End go to the start and the
  // end. They stop here, so the transport's own window-level handler does
  // not step a second time (ADR 0008 does the same for dividers). Every
  // other key, Space included, goes on to the transport.
  const handleRulerKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (onSeek === undefined || event.ctrlKey || event.metaKey || event.altKey) return
    const step = event.shiftKey ? largeStepSeconds : stepSeconds
    let to: number
    if (event.key === 'ArrowLeft') to = time - step
    else if (event.key === 'ArrowRight') to = time + step
    else if (event.key === 'Home') to = 0
    else if (event.key === 'End') to = total
    else return
    event.preventDefault()
    event.stopPropagation()
    onSeek(Math.min(Math.max(to, 0), total))
  }

  // The selection (#1139). One handler on the grid: a click on a block
  // selects its element, a click on empty track space (a lane between
  // blocks, or below the tracks) clears the selection, and a click on the
  // ruler, the corner, a track header or a transition leaves it alone.
  const blockKinds = useMemo(() => {
    const kinds = new Map<string, BlockKind>()
    for (const track of model.tracks) for (const lane of track.lanes) for (const block of lane) kinds.set(block.id, block.kind)
    return kinds
  }, [model])
  // The run a Shift-click ranges over (#1145): every block of the clicked
  // block's track, all its lanes, by start (and by lane where two start
  // together), as the selections they stand for.
  const trackOrder = (id: string): Selections => {
    const track = model.tracks.find((each) => each.lanes.some((lane) => lane.some((block) => block.id === id)))
    if (track === undefined) return []
    return track.lanes
      .flatMap((lane, at) => lane.map((block) => ({ block, at })))
      .sort((a, b) => a.block.start - b.block.start || a.at - b.at)
      .map(({ block }) => selectionOfBlock(block.kind, block.id))
  }
  // A library drag over the tracks (#1144): where it would land, for the
  // marker. Cleared when the pointer leaves the tracks or the drag ends.
  const [mediaOver, setMediaOver] = useState<MediaOver | null>(null)
  useEffect(() => {
    if (mediaDrag === null) setMediaOver(null)
  }, [mediaDrag])
  /** Where a library drag at this event would land, or null where no track takes it. */
  const mediaDropAt = (event: DragEvent<HTMLDivElement>): MediaOver | null => {
    if (mediaDrag === null || onDropMedia === undefined) return null
    if (!event.dataTransfer.types.includes(LIBRARY_CLIPS_TYPE)) return null
    const lane = (event.target as Element).closest<HTMLElement>('.tt-lane')
    const track = lane?.dataset.track as TrackKind | undefined
    if (lane === null || track === undefined || !canDropOn(track, mediaDrag)) return null
    const time = Math.max(0, (event.clientX - lane.getBoundingClientRect().left) / pxPerSecond)
    if (track === 'video') {
      const blocks = model.tracks.find((each) => each.kind === 'video')?.lanes[0] ?? []
      const at = sequenceDropIndex(blocks, time)
      return { lane: lane.dataset.lane ?? '', time: sequenceDropTime(blocks, at), drop: { track, at } }
    }
    const start = dropStart(time)
    return { lane: lane.dataset.lane ?? '', time: start, drop: { track, start } }
  }
  const handleGridDragOver = (event: DragEvent<HTMLDivElement>) => {
    const over = mediaDropAt(event)
    if (over === null) {
      if (mediaOver !== null) setMediaOver(null)
      return
    }
    // Only a track that takes the clips accepts the drop.
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    if (mediaOver === null || mediaOver.lane !== over.lane || mediaOver.time !== over.time) setMediaOver(over)
  }
  const handleGridDragLeave = (event: DragEvent<HTMLDivElement>) => {
    // Leaving for somewhere outside the tracks, not for a block within them.
    const next = event.relatedTarget as Node | null
    if (next === null || !event.currentTarget.contains(next)) setMediaOver(null)
  }
  const handleGridDrop = (event: DragEvent<HTMLDivElement>) => {
    const over = mediaDropAt(event)
    setMediaOver(null)
    if (over === null) return
    // The drop is the Timeline's: never also the page's drop-files-anywhere
    // target's (App), should a browser have put a file on the drag.
    event.preventDefault()
    event.stopPropagation()
    onDropMedia?.(over.drop)
  }

  const handleGridClick = (event: MouseEvent<HTMLDivElement>) => {
    // The click that ends a drag (#1141) is not a click: the drag has
    // already selected its block, and the release may be over empty space
    // or another block, which would clear or move the selection.
    if (dragEnded.current) {
      dragEnded.current = false
      return
    }
    if (onSelect === undefined || !(event.target instanceof Element)) return
    const block = event.target.closest<HTMLElement>('.tt-block')
    if (block !== null) {
      const id = block.dataset.id
      const kind = id === undefined ? undefined : blockKinds.get(id)
      if (id === undefined || kind === undefined) return
      const element = selectionOfBlock(kind, id)
      // Ctrl/Cmd-click toggles the block, Shift-click ranges over its track
      // from the anchor (#1145); a plain click selects it alone.
      if (onSelectMany !== undefined && (event.ctrlKey || event.metaKey)) {
        onSelectMany(toggledSelection(selections, element))
      } else if (onSelectMany !== undefined && event.shiftKey) {
        onSelectMany(rangeSelection(selections, trackOrder(id), element))
      } else onSelect(element)
      return
    }
    if (event.target.closest('.tt-ruler, .tt-corner, .tt-header, .tt-transition') !== null) return
    onSelect(null)
  }
  // A double-click on a block opens the Inspector on its element (#1140),
  // the explicit request #1135 asks for. Its first click has already
  // selected the element.
  const handleGridDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (onOpenProperties === undefined || !(event.target instanceof Element)) return
    const id = event.target.closest<HTMLElement>('.tt-block')?.dataset.id
    const kind = id === undefined ? undefined : blockKinds.get(id)
    if (id !== undefined && kind !== undefined) onOpenProperties(selectionOfBlock(kind, id))
  }
  // Escape with the focus anywhere in the panel clears the selection, as a
  // click on empty track space does. A key something inside already
  // handled is left alone. One Escape does one thing: one that clears the
  // selection stops here, so it does not also leave a library clip's
  // preview (#403), whose Escape listens on the window.
  const handleSectionKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      removeSelected(event)
      return
    }
    if (event.key !== 'Escape' || event.defaultPrevented || selection === null || onSelect === undefined) return
    event.preventDefault()
    event.stopPropagation()
    onSelect(null)
  }
  const selectedId = selection?.id ?? null
  const selections = useMemo(
    () => selectionsProp ?? (selection === null ? [] : [selection]),
    [selectionsProp, selection],
  )
  // What Split at the playhead (#1146) would cut now, or why nothing: the
  // toolbar's Split button reads it on every frame the playhead moves.
  const playheadSplit = playheadSplitAt(timeline, selections, time)
  const selectedIds = useMemo(() => new Set(selections.map((each) => each.id)), [selections])

  // The keyboard route to the blocks (#1140, part 3). Each lane is one Tab
  // stop, a roving `tabIndex`: the block last focused in it, or else the
  // selected block, or else its first. Within a lane ← / → move to the
  // previous / next block and Home / End to the first / last; Space
  // selects the focused block, as a click does, and Enter also opens the
  // Inspector on it, as a double-click does. Focus alone does not select,
  // so arrowing past blocks leaves the selection where it is. The keys stop
  // here, so the transport's window-level handler does not also step, jump
  // or play (the panel tabs and dividers do the same, ADR 0008). A key with
  // a modifier, ↑ / ↓ and Escape go on as before.
  const [laneFocus, setLaneFocus] = useState<Readonly<Record<string, string>>>({})
  const handleGridFocus = (event: FocusEvent<HTMLDivElement>) => {
    const block = event.target instanceof HTMLElement && event.target.classList.contains('tt-block') ? event.target : null
    const lane = block?.parentElement?.dataset.lane
    const id = block?.dataset.id
    if (lane === undefined || id === undefined) return
    setLaneFocus((focused) => (focused[lane] === id ? focused : { ...focused, [lane]: id }))
  }
  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    const block = event.target instanceof HTMLElement && event.target.classList.contains('tt-block') ? event.target : null
    if (block === null || block.parentElement === null) return
    const siblings = Array.from(block.parentElement.querySelectorAll<HTMLElement>(':scope > .tt-block'))
    const at = siblings.indexOf(block)
    const id = block.dataset.id
    const kind = id === undefined ? undefined : blockKinds.get(id)
    let next: HTMLElement | undefined
    if (event.key === 'ArrowLeft') next = siblings[Math.max(at - 1, 0)]
    else if (event.key === 'ArrowRight') next = siblings[Math.min(at + 1, siblings.length - 1)]
    else if (event.key === 'Home') next = siblings[0]
    else if (event.key === 'End') next = siblings[siblings.length - 1]
    else if (event.key === ' ' || event.key === 'Enter') {
      if (id === undefined || kind === undefined) return
      event.preventDefault()
      event.stopPropagation()
      onSelect?.(selectionOfBlock(kind, id))
      if (event.key === 'Enter') onOpenProperties?.(selectionOfBlock(kind, id))
      return
    } else return
    event.preventDefault()
    event.stopPropagation()
    next?.focus()
  }
  // A press on a block leaves the focus on the panel, as it was before the
  // blocks took the focus (#1139), and does not give it to the block. A
  // clicked block holding the focus would claim the keys above, so "click a
  // clip, then Space" would select instead of play, and → would walk the
  // focus to the next block instead of stepping the playhead. Only Tab and
  // the arrows put the focus on a block. The pressed block becomes its
  // lane's Tab stop, so Tab from here lands on it.
  const handleGridMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return
    // A press on empty track space may become a marquee (#1145, step 2):
    // its drag must not select the ruler's or the headers' text. The focus
    // still goes to the panel, as a click there has put it since #1139.
    if (event.button === 0 && onSelectMany !== undefined && isEmptyTrackSpace(event.target)) {
      event.preventDefault()
      scrollRef.current?.focus({ preventScroll: true })
      return
    }
    const block = event.target.closest<HTMLElement>('.tt-block')
    const lane = block?.parentElement?.dataset.lane
    const id = block?.dataset.id
    if (lane === undefined || id === undefined) return
    event.preventDefault()
    scrollRef.current?.focus({ preventScroll: true })
    setLaneFocus((focused) => (focused[lane] === id ? focused : { ...focused, [lane]: id }))
  }
  // Dragging a block (#1141, part 1). A press on a block becomes a drag
  // once the pointer has moved DRAG_THRESHOLD_PX sideways, so a click still
  // selects and a double-click still opens the Inspector. The drag selects
  // the block, which follows the pointer; a sequence block shows a marker
  // where it would land. Releasing it asks for one edit (`onMoveBlock`), so
  // the drag is one Undo step. Escape, a cancelled pointer or a lost
  // capture ends it with nothing changed. Pointer events, so the
  // `mousedown` handler above still keeps the focus off the block.
  const press = useRef<BlockPress | null>(null)
  // Set when a press became a drag, dropped or cancelled, so the click its
  // release makes is skipped (handleGridClick). Cleared by the next press.
  const dragEnded = useRef(false)
  const [drag, setDrag] = useState<BlockDrag | null>(null)
  const dragRef = useRef<BlockDrag | null>(null)
  const updateDrag = (next: BlockDrag | null) => {
    dragRef.current = next
    setDrag(next)
  }
  const cancelDrag = () => {
    const pressed = press.current
    press.current = null
    if (pressed !== null && pressed.element.hasPointerCapture?.(pressed.pointerId)) {
      pressed.element.releasePointerCapture(pressed.pointerId)
    }
    if (dragRef.current !== null) updateDrag(null)
  }
  const handleGridPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return
    dragEnded.current = false
    if (onSelectMany !== undefined && isEmptyTrackSpace(event.target) && gridRef.current !== null) {
      const at = gridPoint(gridRef.current, event)
      marquee.current = {
        pointerId: event.pointerId,
        x0: at.x,
        y0: at.y,
        additive: event.ctrlKey || event.metaKey || event.shiftKey,
        before: selections,
        last: selections,
        box: null,
      }
      return
    }
    if (onMoveBlock === undefined) return
    const block = event.target.closest<HTMLElement>('.tt-block')
    const id = block?.dataset.id
    const kind = id === undefined ? undefined : blockKinds.get(id)
    if (block === null || id === undefined || kind === undefined) return
    // A press on an edge's grab area drags that edge (#1142).
    const edge = event.target.closest<HTMLElement>('.tt-edge')?.dataset.edge
    press.current = {
      id,
      kind,
      pointerId: event.pointerId,
      startX: event.clientX,
      element: block,
      edge: edge === 'start' || edge === 'end' ? edge : null,
    }
  }
  const handleGridPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (moveMarquee(event)) return
    const pressed = press.current
    if (pressed === null || event.pointerId !== pressed.pointerId) return
    const dx = event.clientX - pressed.startX
    let group = dragRef.current?.group
    if (group === undefined) {
      if (Math.abs(dx) < DRAG_THRESHOLD_PX) return
      pressed.element.setPointerCapture?.(pressed.pointerId)
      dragEnded.current = true
      group = draggedTogether(pressed)
      // A selected block keeps the selection it is part of, and the
      // selected blocks it does not move stay selected too. Any other drag
      // makes its block the selection, as before (#1141).
      if (!keepsSelection(pressed)) onSelect?.(selectionOfBlock(pressed.kind, pressed.id))
    }
    updateDrag({ id: pressed.id, kind: pressed.kind, dx, alt: event.altKey, edge: pressed.edge, group })
  }
  // Which blocks a press moves once it is a drag (#1145, steps 4a and 4b,
  // from the customer's #1135). A text, shape group, overlay or audio block
  // that is one of several selected takes every selected block that
  // retimes with it, and leaves the selected clips where they are (4a). A
  // selected clip takes every selected block: the selected clips land with
  // it as one run, and the others move by as much as it does (4b). An edge
  // resizes, so it moves its block alone, as does a block not selected.
  const keepsSelection = (pressed: BlockPress) => pressed.edge === null && selectedIds.has(pressed.id)
  const draggedTogether = (pressed: BlockPress): readonly string[] => {
    if (!keepsSelection(pressed)) return [pressed.id]
    const byClip = isSequenceBlock(pressed.kind)
    const together = selections
      .map((each) => each.id)
      .filter((id) => {
        const kind = blockKinds.get(id)
        return kind !== undefined && (byClip || !isSequenceBlock(kind))
      })
    return together.includes(pressed.id) ? together : [pressed.id]
  }
  const handleGridPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drawn = marquee.current
    if (drawn !== null && event.pointerId === drawn.pointerId) {
      // The release keeps what the marquee selected. Its click is skipped
      // (dragEnded), so it does not clear it as a click on empty space would.
      endMarquee()
      if (drawn.box !== null && gridRef.current?.hasPointerCapture?.(event.pointerId)) {
        gridRef.current.releasePointerCapture(event.pointerId)
      }
      return
    }
    const pressed = press.current
    if (pressed === null || event.pointerId !== pressed.pointerId) return
    const current = dragRef.current
    cancelDrag()
    if (current === null || onMoveBlock === undefined) return
    const delta = current.dx / pxPerSecondRef.current
    if (current.edge !== null) {
      const block = blockById.get(current.id)
      if (block === undefined) return
      const { start, end, duration } = resizeOf(block, current.edge, current.dx, event.altKey)
      if (start !== block.start || end !== block.end) {
        onMoveBlock({ type: 'resize', id: current.id, kind: current.kind, edge: current.edge, start, duration })
      }
      return
    }
    if (isSequenceBlock(current.kind)) {
      const lane = model.tracks.find((track) => track.kind === 'video')?.lanes[0] ?? []
      if (current.group.length > 1) {
        // Several blocks dragged by a clip (#1145, step 4b): one edit for
        // all. The selected clips land as one run where the dragged one
        // does; the other blocks follow it.
        const moving = new Set(current.group)
        const ids = lane.filter((block) => moving.has(block.id)).map((block) => block.id)
        const to = reorderIndex(lane, current.id, delta, moving)
        const follow = current.group.flatMap((id) => {
          const kind = blockKinds.get(id)
          return kind === undefined || isSequenceBlock(kind) ? [] : [{ id, kind }]
        })
        if (to !== -1 && withRunAt(lane, ids, to) !== null) {
          onMoveBlock({ type: 'reorder-many', id: current.id, ids, to, follow })
        }
        return
      }
      const to = reorderIndex(lane, current.id, delta)
      if (to !== -1 && to !== lane.findIndex((block) => block.id === current.id)) {
        onMoveBlock({ type: 'reorder', id: current.id, to })
      }
      return
    }
    const block = blockById.get(current.id)
    if (block === undefined) return
    if (current.group.length > 1) {
      // Several blocks dragged together (#1145, step 4a): one edit for all.
      const { starts } = groupRetimeOf(block, current.group, current.dx, event.altKey)
      const moves = [...starts].flatMap(([id, start]) => {
        const moved = blockById.get(id)
        return moved === undefined || moved.start === start ? [] : [{ id, kind: moved.kind, start }]
      })
      if (moves.length > 0) onMoveBlock({ type: 'retime-many', moves })
      return
    }
    const { start } = retimeOf(block, current.dx, event.altKey)
    if (start !== block.start) onMoveBlock({ type: 'retime', id: current.id, kind: current.kind, start })
  }
  // The marquee (#1145, step 2, from the customer's #1135: "Select one or
  // multiple elements"). A press on empty track space that moves
  // DRAG_THRESHOLD_PX either way draws a box, and the blocks it touches are
  // selected in both views as it grows: measured from the blocks as drawn,
  // so what is selected is what the box is seen to cover. Ctrl/Cmd or Shift
  // at the press adds to the selection instead of replacing it. Escape, a
  // cancelled pointer or a lost capture puts back the selection the press
  // started with. A press that never moves stays a click, which clears.
  const gridRef = useRef<HTMLDivElement>(null)
  const marquee = useRef<MarqueePress | null>(null)
  const [marqueeBox, setMarqueeBox] = useState<Box | null>(null)
  const moveMarquee = (event: PointerEvent<HTMLDivElement>): boolean => {
    const pressed = marquee.current
    const grid = gridRef.current
    if (pressed === null || event.pointerId !== pressed.pointerId) return false
    if (grid === null || onSelectMany === undefined) return true
    const at = gridPoint(grid, event)
    if (pressed.box === null) {
      if (Math.max(Math.abs(at.x - pressed.x0), Math.abs(at.y - pressed.y0)) < DRAG_THRESHOLD_PX) return true
      grid.setPointerCapture?.(event.pointerId)
      dragEnded.current = true
    }
    const box = boxBetween(pressed.x0, pressed.y0, at.x, at.y)
    pressed.box = box
    setMarqueeBox(box)
    const origin = grid.getBoundingClientRect()
    const drawn = Array.from(grid.querySelectorAll<HTMLElement>('.tt-block'), (element) => {
      const id = element.dataset.id
      const kind = id === undefined ? undefined : blockKinds.get(id)
      if (id === undefined || kind === undefined) return null
      const rect = element.getBoundingClientRect()
      return {
        selection: selectionOfBlock(kind, id),
        box: {
          left: rect.left - origin.left,
          top: rect.top - origin.top,
          right: rect.right - origin.left,
          bottom: rect.bottom - origin.top,
        },
      }
    }).filter((each) => each !== null)
    const next = marqueeSelection(pressed.before, marqueeHits(box, drawn), pressed.additive)
    if (!sameSelections(next, pressed.last)) {
      pressed.last = next
      onSelectMany(next)
    }
    return true
  }
  const endMarquee = () => {
    marquee.current = null
    setMarqueeBox(null)
  }
  const cancelMarquee = () => {
    const pressed = marquee.current
    if (pressed === null) return
    endMarquee()
    if (pressed.box !== null && !sameSelections(pressed.before, pressed.last)) onSelectMany?.(pressed.before)
  }
  const cancelMarqueeRef = useRef(cancelMarquee)
  cancelMarqueeRef.current = cancelMarquee
  const marqueeDrawn = marqueeBox !== null
  // Escape mid-marquee puts the selection back, and only that, as Escape
  // mid-drag does below.
  useEffect(() => {
    if (!marqueeDrawn) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      cancelMarqueeRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [marqueeDrawn])
  const handleGridPointerCancel = () => {
    cancelMarquee()
    cancelDrag()
  }

  // Delete or Backspace removes every selected element (#1145, step 3, from
  // the customer's #1135), as one edit, so one Undo puts them all back. Only
  // with the focus in this panel, and not while a block is dragged or a
  // marquee drawn: the gesture is finished or cancelled first. A key held
  // with a modifier, or typed in a field, is left alone. A focused block
  // that goes hands the focus to the panel, so Escape and Tab still reach it.
  const removeSelected = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    if (onRemoveSelected === undefined || selections.length === 0 || targetEditsText(event.target)) return
    if (dragRef.current !== null || (marquee.current?.box ?? null) !== null) return
    event.preventDefault()
    event.stopPropagation()
    const focusedBlock = document.activeElement?.closest<HTMLElement>('.tt-block')
    if (focusedBlock?.dataset.id !== undefined && selectedIds.has(focusedBlock.dataset.id)) {
      scrollRef.current?.focus({ preventScroll: true })
    }
    onRemoveSelected(selections)
  }

  const cancelDragRef = useRef(cancelDrag)
  cancelDragRef.current = cancelDrag
  // Escape mid-drag cancels it, and only that: caught on the window before
  // anything else sees it, so it does not also clear the selection (the
  // panel's Escape) or leave a library clip's preview (#403). Alt pressed or
  // let go mid-drag suspends or restores snapping at once, without waiting
  // for the pointer to move (#1141, part 2); its default is prevented so a
  // browser does not also take it to its own menu bar.
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Alt') {
        event.preventDefault()
        const current = dragRef.current
        if (current !== null && current.alt !== (event.type === 'keydown')) {
          updateDragRef.current({ ...current, alt: event.type === 'keydown' })
        }
        return
      }
      if (event.key !== 'Escape' || event.type !== 'keydown') return
      event.preventDefault()
      event.stopPropagation()
      cancelDragRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKey, true)
    }
  }, [dragging])
  const updateDragRef = useRef(updateDrag)
  updateDragRef.current = updateDrag

  // Snapping (#1141, part 2). A retimed block's edges snap to the other
  // blocks' edges, the playhead, the chapter markers and the sequence's
  // start and end, within BLOCK_SNAP_PIXELS at the current zoom. The Snap
  // button turns it off, and Alt held while dragging suspends it. Like the
  // zoom, the toggle is not saved.
  const [snapping, setSnapping] = useState(true)

  // Track heights (#1146, step 2): each track's row height, dragged at the
  // lower edge of its header and remembered per browser (trackHeights.ts).
  const [laneHeights, setLaneHeights] = useState<TrackHeights>(() => loadTrackHeights())
  useEffect(() => saveTrackHeights(laneHeights), [laneHeights])
  const laneHeightsRef = useRef(laneHeights)
  laneHeightsRef.current = laneHeights
  // The header edge being dragged: which track, its rows, and the row
  // height and pointer y the drag began at.
  const heightDrag = useRef<{ kind: TrackKind; lanes: number; from: number; startY: number; pointerId: number } | null>(
    null,
  )
  // Stable across renders, so the memoised tracks below need not redraw
  // for them: they read the heights through the ref.
  const [heightEdge] = useState(() => ({
    down(kind: TrackKind, lanes: number, event: PointerEvent<HTMLElement>) {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      heightDrag.current = {
        kind,
        lanes,
        from: laneHeightOf(laneHeightsRef.current, kind),
        startY: event.clientY,
        pointerId: event.pointerId,
      }
    },
    move(event: PointerEvent<HTMLElement>) {
      const held = heightDrag.current
      if (held === null || held.pointerId !== event.pointerId) return
      const height = draggedLaneHeight(held.from, event.clientY - held.startY, held.lanes)
      setLaneHeights((heights) =>
        laneHeightOf(heights, held.kind) === height ? heights : withLaneHeight(heights, held.kind, height),
      )
    },
    end() {
      heightDrag.current = null
    },
    reset(kind: TrackKind) {
      setLaneHeights((heights) => withLaneHeight(heights, kind, DEFAULT_LANE_PX))
    },
  }))
  // The grid's rows: the ruler's, then each track's rows at its height.
  // Rows past these (the empty timeline's message) take `grid-auto-rows`.
  const gridRows = [
    `${DEFAULT_LANE_PX}px`,
    ...model.tracks.map((track) => `repeat(${Math.max(track.lanes.length, 1)}, ${laneHeightOf(laneHeights, track.kind)}px)`),
  ].join(' ')
  const blockById = useMemo(() => {
    const blocks = new Map<string, TrackBlock>()
    for (const track of model.tracks) for (const lane of track.lanes) for (const block of lane) blocks.set(block.id, block)
    return blocks
  }, [model])
  // Where a block dragged `dx` px would start, snapped or not. The blocks
  // in `moving` move with it, so their edges are not snap targets.
  const retimeOf = (block: TrackBlock, dx: number, alt: boolean, moving: string | ReadonlySet<string> = block.id): SnappedStart => {
    const perSecond = pxPerSecondRef.current
    const reach = snapping && !alt ? BLOCK_SNAP_PIXELS / perSecond : 0
    return snappedStart(block, dx / perSecond, reach > 0 ? snapTargets(model, moving, time) : [], reach)
  }
  // Where each block of a group dragged by `block` would start (#1145,
  // step 4a): moved by as much as `block`, and none before the start.
  const groupRetimeOf = (block: TrackBlock, group: readonly string[], dx: number, alt: boolean): GroupRetime => {
    const members = group.flatMap((id) => blockById.get(id) ?? [])
    return groupRetime(block, members, retimeOf(block, dx, alt, new Set(group)))
  }
  // Where a block would be with its `edge` dragged `dx` px (#1142), snapped
  // or not, and no longer than a clip's source allows, nor shorter than its
  // pauses' holds (part 2).
  const resizeOf = (block: TrackBlock, edge: BlockEdge, dx: number, alt: boolean): ResizedBlock => {
    const perSecond = pxPerSecondRef.current
    const reach = snapping && !alt ? BLOCK_SNAP_PIXELS / perSecond : 0
    const targets = reach > 0 ? edgeSnapTargets(model, block.id, time) : []
    const longest = edgeLongest(timeline, block.id, block.kind, edge)
    return resizedBlock(block, edge, dx / perSecond, targets, reach, longest, edgeShortest(timeline, block.id, block.kind))
  }
  const draggedBlock = drag === null ? undefined : blockById.get(drag.id)
  // The dragged block's retime while it is held: drawn where the drop would
  // put it, with a line at the time it snapped to. Null for a sequence
  // block, which reorders instead, and for an edge drag.
  const retime =
    drag === null || drag.edge !== null || draggedBlock === undefined || isSequenceBlock(draggedBlock.kind) || drag.group.length > 1
      ? null
      : retimeOf(draggedBlock, drag.dx, drag.alt)
  // The blocks dragged together while they are held (#1145, step 4a), each
  // drawn where the drop would put it. Null unless several are dragged.
  const groupMove =
    drag === null || draggedBlock === undefined || drag.group.length < 2 || isSequenceBlock(draggedBlock.kind)
      ? null
      : groupRetimeOf(draggedBlock, drag.group, drag.dx, drag.alt)
  const groupStarts = groupMove?.starts ?? null
  // The blocks dragged with a clip (#1145, step 4b), drawn following the
  // pointer with it: the drop marker shows where the clips will land, and
  // the others follow the dragged clip there. Null unless several are.
  const runMoving =
    drag === null || draggedBlock === undefined || drag.group.length < 2 || !isSequenceBlock(draggedBlock.kind)
      ? null
      : new Set(drag.group)
  // The dragged block's extent during an edge drag (#1142): drawn where the
  // drop would put its edges, with the entries after a still or a slate
  // moved by its change, as the drop will ripple them.
  const resize =
    drag === null || drag.edge === null || draggedBlock === undefined
      ? null
      : resizeOf(draggedBlock, drag.edge, drag.dx, drag.alt)
  const ripple =
    resize === null || draggedBlock === undefined || !isSequenceBlock(draggedBlock.kind) ? 0 : resize.end - draggedBlock.end
  const snappedTo = retime?.snappedTo ?? groupMove?.snappedTo ?? resize?.snappedTo ?? null
  // Where the drop will leave the Video track, during a sequence block's
  // edge drag (#1174). The ripple above is right until a transition beside
  // the block is clamped, because the block is dragged shorter than it:
  // then the drop moves the blocks after it, or its own start, by more. So
  // the drag reads the state the drop produces, once per change of the
  // drag's result.
  const droppedId = draggedBlock !== undefined && isSequenceBlock(draggedBlock.kind) ? draggedBlock.id : undefined
  const droppedKind = draggedBlock?.kind
  const droppedEdge = drag?.edge ?? null
  const droppedStart = resize?.start
  const droppedDuration = resize?.duration
  const dropped = useMemo(
    () =>
      droppedId === undefined || droppedKind === undefined || droppedEdge === null || droppedStart === undefined || droppedDuration === undefined
        ? null
        : sequenceAfterResize(timeline, {
            type: 'resize',
            id: droppedId,
            kind: droppedKind,
            edge: droppedEdge,
            start: droppedStart,
            duration: droppedDuration,
          }),
    [timeline, droppedId, droppedKind, droppedEdge, droppedStart, droppedDuration],
  )

  const laneTabStop = (laneKey: string, lane: readonly TrackBlock[]) => {
    const remembered = laneFocus[laneKey]
    if (remembered !== undefined && lane.some((block) => block.id === remembered)) return remembered
    if (selectedId !== null && lane.some((block) => block.id === selectedId)) return selectedId
    return lane[0]?.id
  }

  // Ids of the sequence entries after a still or slate whose edge is being
  // dragged (#1142): drawn moved by its change in length, as the drop
  // ripples them.
  const rippled = useMemo(() => {
    if (ripple === 0 || draggedBlock === undefined) return new Set<string>()
    const video = model.tracks.find((track) => track.kind === 'video')?.lanes[0] ?? []
    const at = video.findIndex((block) => block.id === draggedBlock.id)
    return new Set(video.slice(at + 1).map((block) => block.id))
  }, [model, draggedBlock, ripple])
  // What the readout beside a dragged edge says (#1142): the new length,
  // and the new start too when the start is what moves. For a clip with a
  // source (part 2), the In or the Out the edge moves, in the source's time,
  // and an overlay's or a track's start with its In.
  const edgeReadout = (block: TrackBlock, resized: ResizedBlock, edge: BlockEdge) => {
    const length = `${Number(resized.duration.toFixed(2))}s long`
    const starts = `Starts ${blockTime(resized.start, format)}`
    const trim = sourceTrimForLength(timeline, block.id, block.kind, edge, resized.duration)
    if (trim !== null) {
      if (edge === 'end') return `Out ${blockTime(trim.outPoint, format)} · ${length}`
      const moved = `In ${blockTime(trim.inPoint, format)}`
      return isSequenceBlock(block.kind) ? `${moved} · ${length}` : `${moved} · ${starts} · ${length}`
    }
    return edge === 'start' && !isSequenceBlock(block.kind) ? `${starts} · ${length}` : length
  }

  // Where a sequence block's dragged end is drawn, and its readout with it:
  // where the drop puts it, which differs from the drag's own end only when
  // the drop clamps a transition before the block (#1174).
  const readoutEnd = (block: TrackBlock, resized: ResizedBlock) => {
    const after = dropped?.blocks.get(block.id)
    return after === undefined || Math.abs(after.end - resized.end) <= SAME_TIME ? resized.end : after.end
  }

  const blockLabel = (block: TrackBlock) =>
    `${block.name}, ${blockKindLabel(block)}, ${blockTime(block.start, format)} to ${blockTime(block.end, format)}`

  // The tracks, memoised on what they are drawn from: a change of the
  // playhead's time re-renders this component but not every block (#1138).
  const trackRows = useMemo(
    () =>
      model.tracks.map((track) => (
        <TrackRow
          key={track.kind}
          kind={track.kind}
          title={TRACK_TITLES[track.kind]}
          lanes={track.lanes.length}
          height={laneHeightOf(laneHeights, track.kind)}
          edge={heightEdge}
        >
          {track.lanes.map((lane, laneIndex) => {
            const laneKey = `${track.kind}-${laneIndex}`
            const tabStop = laneTabStop(laneKey, lane)
            const dragged = drag === null ? undefined : lane.find((block) => block.id === drag.id)
            // How far the dragged block is drawn from its place, in px: a
            // retimed block stops at the sequence's start, as its drop will.
            const shift =
              drag === null || dragged === undefined || resize !== null
                ? 0
                : retime === null
                  ? drag.dx
                  : x(retime.start) - x(dragged.start)
            const markerTime =
              drag === null || dragged === undefined || resize !== null || !isSequenceBlock(dragged.kind)
                ? null
                : dropMarkerTime(
                    lane,
                    dragged.id,
                    reorderIndex(lane, dragged.id, drag.dx / pxPerSecond, runMoving ?? undefined),
                    runMoving ?? undefined,
                  )
            return (
              <ol
                key={laneIndex}
                className="tt-lane"
                data-lane={laneKey}
                data-track={track.kind}
                aria-label={
                  track.lanes.length === 1
                    ? `${TRACK_TITLES[track.kind]} track`
                    : `${TRACK_TITLES[track.kind]} track, lane ${laneIndex + 1}`
                }
              >
                {lane.map((block) => {
                  // During an edge drag (#1142) the block is drawn at its new
                  // extent; a rippled entry after a still is drawn moved.
                  let extent: { start: number; end: number } = block === dragged && resize !== null ? resize : block
                  const groupStart = groupStarts?.get(block.id)
                  const withClip = runMoving?.has(block.id) === true
                  let moved =
                    groupStart !== undefined
                      ? x(groupStart) - x(block.start)
                      : block === dragged
                        ? shift
                        : withClip
                          ? (drag?.dx ?? 0)
                          : rippled.has(block.id)
                            ? x(ripple)
                            : 0
                  // Unless the drop puts it elsewhere, because it clamps a
                  // transition (#1174): then it is drawn where the drop puts it.
                  const after = dropped?.blocks.get(block.id)
                  const by = rippled.has(block.id) ? ripple : 0
                  if (after !== undefined && !sameExtent({ start: extent.start + by, end: extent.end + by }, after)) {
                    extent = { start: block.start, end: block.start + (after.end - after.start) }
                    moved = x(after.start - block.start)
                  }
                  return (
                    <li
                      key={block.id}
                      className={`tt-block tt-block-${block.kind}${block.gap === true ? ' tt-block-gap' : ''}${selectedIds.has(block.id) ? ' tt-block-selected' : ''}${block === dragged || groupStart !== undefined || withClip ? ' tt-block-dragging' : ''}${block === dragged && resize !== null ? ' tt-block-resizing' : ''}`}
                      aria-current={selectedIds.has(block.id) ? 'true' : undefined}
                      aria-label={blockLabel(block)}
                      title={blockLabel(block)}
                      data-id={block.id}
                      tabIndex={block.id === tabStop ? 0 : -1}
                      style={{
                        left: x(extent.start),
                        width: Math.max(x(extent.end) - x(extent.start), 0),
                        ...(block.color === undefined ? {} : { background: block.color }),
                        ...(moved !== 0 || block === dragged ? { transform: `translateX(${moved}px)` } : {}),
                      }}
                    >
                      <span className="tt-block-name" aria-hidden="true">
                        {block.name}
                      </span>
                      {/* The grab areas at each edge (#1142): drag one to change the length. */}
                      {onMoveBlock !== undefined && (
                        <>
                          <span className="tt-edge tt-edge-start" data-edge="start" aria-hidden="true" />
                          <span className="tt-edge tt-edge-end" data-edge="end" aria-hidden="true" />
                        </>
                      )}
                    </li>
                  )
                })}
                {track.kind === 'video' &&
                  model.transitions.map((transition) => {
                    // Moved with the blocks after a dragged edge, and drawn
                    // where the drop puts it when the drop clamps it (#1174):
                    // one the drop removes is drawn empty.
                    let { end } = transition
                    let moved = rippled.has(transition.afterId) ? ripple : 0
                    if (dropped !== null) {
                      const ripples = { start: transition.start + moved, end: transition.end + moved }
                      const after = dropped.transitions.get(transitionKey(transition)) ?? { start: ripples.start, end: ripples.start }
                      if (!sameExtent(ripples, after)) {
                        end = transition.start + (after.end - after.start)
                        moved = after.start - transition.start
                      }
                    }
                    return (
                      <li
                        key={transitionKey(transition)}
                        className="tt-transition"
                        aria-label={`${transition.type} transition, ${blockTime(transition.start, format)} to ${blockTime(transition.end, format)}`}
                        title={`${transition.type} transition`}
                        style={{
                          left: x(transition.start),
                          width: Math.max(x(end) - x(transition.start), 0),
                          ...(moved !== 0 ? { transform: `translateX(${x(moved)}px)` } : {}),
                        }}
                      />
                    )
                  })}
                {/* Where a dragged sequence block would land (#1141). */}
                {markerTime !== null && (
                  <li className="tt-drop-marker" data-testid="tt-drop-marker" aria-hidden="true" style={{ left: x(markerTime) }} />
                )}
                {/* Where clips dragged from the library would land (#1144). */}
                {mediaOver?.lane === laneKey && (
                  <li
                    className="tt-drop-marker"
                    data-testid="tt-media-drop-marker"
                    aria-hidden="true"
                    style={{ left: x(mediaOver.time) }}
                  />
                )}
                {/* The new length beside a dragged edge (#1142), inside the block's new extent. */}
                {dragged !== undefined && resize !== null && drag !== null && drag.edge !== null && (
                  <li
                    className={`tt-edge-readout tt-edge-readout-${drag.edge === 'start' && !isSequenceBlock(dragged.kind) ? 'start' : 'end'}`}
                    data-testid="tt-edge-readout"
                    aria-hidden="true"
                    style={
                      drag.edge === 'start' && !isSequenceBlock(dragged.kind)
                        ? { left: x(resize.start) }
                        : {
                            left: x(readoutEnd(dragged, resize)),
                            // Against the edge, inside the block, but never
                            // past the lane's start into the track names: a
                            // label wider than what lies before the edge
                            // starts at 0 and runs past the edge instead.
                            transform: `translateX(max(calc(-100% - 4px), ${-x(resize.end)}px))`,
                          }
                    }
                  >
                    {edgeReadout(dragged, resize, drag.edge)}
                  </li>
                )}
              </ol>
            )
          })}
        </TrackRow>
      )),
    // `x`, `blockLabel` and `laneTabStop` are derived from these each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, pxPerSecond, format, selectedId, selectedIds, laneFocus, drag, retime?.start, groupStarts, runMoving, resize?.start, resize?.end, rippled, dropped, mediaOver, laneHeights],
  )

  const empty = model.tracks.every((track) => track.lanes.every((lane) => lane.length === 0))

  return (
    <section
      ref={scrollRef}
      className="panel track-timeline"
      aria-label="Timeline"
      style={{ ['--tt-header' as string]: `${HEADER_PX}px` }}
      // Focusable by a click, not by Tab (#1139), so a click on empty track
      // space, a header or the ruler's gap puts the focus in the panel and
      // the Escape that follows reaches it. A press on a block puts it here
      // too, not on the block (#1140, handleGridMouseDown).
      tabIndex={-1}
      onKeyDown={handleSectionKeyDown}
    >
      <h2 className="track-timeline-heading">Timeline</h2>
      <div
        ref={gridRef}
        className="tt-grid"
        style={{ width: HEADER_PX + contentWidth, gridTemplateRows: gridRows }}
        onClick={handleGridClick}
        onDoubleClick={handleGridDoubleClick}
        onMouseDown={handleGridMouseDown}
        onPointerDown={handleGridPointerDown}
        onPointerMove={handleGridPointerMove}
        onPointerUp={handleGridPointerUp}
        onPointerCancel={handleGridPointerCancel}
        onLostPointerCapture={handleGridPointerCancel}
        onDragOver={handleGridDragOver}
        onDragLeave={handleGridDragLeave}
        onDrop={handleGridDrop}
        onFocus={handleGridFocus}
        onKeyDown={handleGridKeyDown}
      >
        <div className="tt-corner" role="toolbar" aria-label="Timeline tools">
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
          <button
            type="button"
            className="tt-zoom-button"
            title="Snap dragged blocks to other blocks, the playhead and chapter markers (hold Alt while dragging to place freely)"
            aria-pressed={snapping}
            onClick={() => setSnapping((on) => !on)}
          >
            Snap
          </button>
          {onSplitAtPlayhead !== undefined && (
            <button
              type="button"
              className="tt-zoom-button"
              data-testid="tt-split"
              title={
                'split' in playheadSplit
                  ? 'Split the selected element, or the clip under the playhead, at the playhead (S)'
                  : PLAYHEAD_SPLIT_REFUSALS[playheadSplit.refusal]
              }
              // aria-disabled, not disabled: a disabled button shows no
              // tooltip in some browsers, and the tooltip is what says why
              // there is nothing to split (#1146).
              aria-disabled={'refusal' in playheadSplit || undefined}
              onClick={() => {
                if ('split' in playheadSplit) onSplitAtPlayhead(playheadSplit.split)
              }}
            >
              Split
            </button>
          )}
        </div>
        <div
          className="tt-ruler"
          data-testid="tt-ruler"
          role="slider"
          tabIndex={0}
          aria-label="Playhead"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={time}
          aria-valuetext={blockTime(time, format)}
          title="Click or drag to move the playhead"
          onPointerDown={handleRulerPointerDown}
          onPointerMove={handleRulerPointerMove}
          onPointerUp={endScrub}
          onPointerCancel={endScrub}
          onLostPointerCapture={endScrub}
          onKeyDown={handleRulerKeyDown}
        >
          {ticks.map((tick) => (
            <span key={tick} className="tt-tick" style={{ left: x(tick) }} aria-hidden="true">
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
              aria-hidden="true"
            />
          ))}
          <span className="tt-playhead-head" data-testid="tt-playhead-head" aria-hidden="true" style={{ left: x(time) }} />
        </div>
        {trackRows}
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
        {/* The playhead (#1138): the Preview's time, across every track. */}
        <div className="tt-playhead" data-testid="tt-playhead" aria-hidden="true" style={{ left: HEADER_PX + x(time) }} />
        {/* The time a held block has snapped to (#1141, part 2), across every track. */}
        {snappedTo !== null && (
          <div className="tt-snap-line" data-testid="tt-snap-line" aria-hidden="true" style={{ left: HEADER_PX + x(snappedTo) }} />
        )}
        {/* The marquee being drawn (#1145, step 2). */}
        {marqueeBox !== null && (
          <div
            className="tt-marquee"
            data-testid="tt-marquee"
            aria-hidden="true"
            style={{
              left: marqueeBox.left,
              top: marqueeBox.top,
              width: marqueeBox.right - marqueeBox.left,
              height: marqueeBox.bottom - marqueeBox.top,
            }}
          />
        )}
      </div>
    </section>
  )
}

/** A track's header, which stays put while the tracks scroll sideways, and its lanes. */
/** The header edge's handlers (#1146, step 2), one object for the panel's life. */
interface HeightEdge {
  down(kind: TrackKind, lanes: number, event: PointerEvent<HTMLElement>): void
  move(event: PointerEvent<HTMLElement>): void
  end(): void
  reset(kind: TrackKind): void
}

function TrackRow({
  kind,
  title,
  lanes,
  height,
  edge,
  children,
}: {
  kind: TrackKind
  title: string
  lanes: number
  /** Each of the track's rows, in px (#1146, step 2). */
  height: number
  edge: HeightEdge
  children: ReactNode
}) {
  return (
    <>
      <div className="tt-header" style={{ gridColumn: 1, gridRow: `span ${Math.max(lanes, 1)}` }}>
        {title}
        {height !== DEFAULT_LANE_PX && (
          <button
            type="button"
            className="tt-header-reset"
            aria-label={`Reset the ${title} track's height`}
            title="Back to the default height"
            onClick={() => edge.reset(kind)}
          >
            ↺
          </button>
        )}
        {/* Its lower edge (#1146, step 2): drag to make the track's rows
            taller or shorter, double-click for the default height. */}
        {/* A pointer's grab area, like a block's edges (#1142): hidden
            from the accessibility tree, as they are. The ↺ button is the
            control a screen reader meets once a track has been resized. */}
        <div
          className="tt-header-edge"
          data-track={kind}
          data-height={height}
          aria-hidden="true"
          title="Drag to make the track taller or shorter; double-click for the default height"
          onPointerDown={(event) => edge.down(kind, Math.max(lanes, 1), event)}
          onPointerMove={(event) => edge.move(event)}
          onPointerUp={() => edge.end()}
          onPointerCancel={() => edge.end()}
          onLostPointerCapture={() => edge.end()}
          onDoubleClick={(event) => {
            event.stopPropagation()
            edge.reset(kind)
          }}
        />
      </div>
      {children}
    </>
  )
}

/**
 * Whether a press lands on empty track space (#1145, step 2): in the grid
 * but on no block, nor the ruler, the zoom corner, a track's header or a
 * transition. The same places a click clears the selection from.
 */
function isEmptyTrackSpace(target: Element): boolean {
  return target.closest('.tt-block, .tt-ruler, .tt-corner, .tt-header, .tt-transition') === null
}

/** Where a pointer is, in px from the grid's top-left. */
function gridPoint(grid: HTMLElement, event: { clientX: number; clientY: number }): { x: number; y: number } {
  const origin = grid.getBoundingClientRect()
  return { x: event.clientX - origin.left, y: event.clientY - origin.top }
}
