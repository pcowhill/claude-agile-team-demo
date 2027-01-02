import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { TimelineEntry, TimelineState, ChapterMarker } from '../lib/timeline'
import { clampToSequence } from '../lib/playheadStore'
import {
  audioTracksOf,
  boundaryTransitions,
  effectiveDuration,
  entryOutputDuration,
  isSlateEntry,
  isStillEntry,
  remapsForEntry,
  remapsOf,
  shapeGroupsOf,
  textsOf,
  totalDuration,
  isImageOverlay,
  videoOverlaysOf,
  markerAt,
  markersOf,
  nextMarkerName,
  rangeCutPlanFor,
  rangeCutRipple,
} from '../lib/timeline'
import { rippleSummary } from '../lib/ripple'
import { overlayPlacedAt } from '../lib/overlayMove'
import { RANGE_CUT_EPSILON } from '../lib/rangeCut'
import { fontRegistry, textActiveAt, textFontStack, textMotionAt } from '../lib/textOverlay'
import { activeShapeGroups, drawShapeGroups } from '../lib/shapes'
import type { ShapeGroup } from '../lib/shapes'
import { drawProgressBar } from '../lib/progressBar'
import type { ProgressBar } from '../lib/progressBar'
import { outputTimeAtSource, playingPosition, rateAtSourceTime, remapPlaybackAt } from '../lib/remap'
import {
  DEFAULT_REVIEW_RATE,
  REVIEW_RATES,
  formatReviewRate,
  nextReviewRate,
  type ReviewRate,
} from '../lib/reviewSpeed'
import {
  audioTrackPlaybackAt,
  drawnLocation,
  drawnMoment,
  insideEnd,
  videoOverlayPlaybackAt,
  entryStartTime,
  frontedLocation,
  isTransitionOverlayActive,
  locateInSequence,
  navigationBoundaries,
  playheadTrimAt,
  sequenceTimeAt,
  splitTargetAt,
} from '../lib/playback'
import type { PlaybackLocation, PlayheadTrim, TransitionOverlap } from '../lib/playback'
import {
  audioTrackGainAt,
  mixFactorAt,
  mixFactors,
  trackMixFactorAt,
  videoEntryGainAt,
  videoOverlayGainAt,
} from '../lib/gain'
import { colorFilterFor } from '../lib/colorAdjustments'
import type { ColorAdjustments } from '../lib/colorAdjustments'
import { orientationTransform, orientedDimensions } from '../lib/orientation'
import type { Orientation } from '../lib/orientation'
import { croppedDimensions, cropMediaPlacement } from '../lib/crop'
import type { Crop } from '../lib/crop'
import {
  BACKDROP_BLUR_FRACTION,
  BACKDROP_BUFFER_WIDTH,
  backdropRect,
} from '../lib/backgroundFill'
import { maskClipPath } from '../lib/shapeMask'
import {
  HOLD_SEEK_EPSILON,
  drawLayerSource,
  drawOverlayBorder,
  drawOverlayShadow,
  fitRect,
  intersectRects,
  overlayPictureRect,
  overlayChangesRate,
  overlayPixelateArea,
  pixelateAreaGrid,
  pixelatedCard,
  syncAudioTwin,
  withFilterFunctions,
  withLayerOrientation,
  zoomRect,
  zoomRectWithin,
} from '../lib/exportVideo'
import type { FitRect } from '../lib/exportVideo'
import type { OverlayBorder } from '../lib/overlayBorder'
import type { OverlayShadow } from '../lib/overlayShadow'
import type { VideoOverlay } from '../lib/videoOverlay'
import type { RedactablePicture, RedactionRegion } from '../lib/redaction'
import { activeRedactions, createSourceRedactor, drawRedactions, redactionsEqual } from '../lib/redaction'
import { createPictureClock, createPictureSpans, shownTime } from '../lib/pictureTime'
import { whenShown } from '../lib/presentedFrame'
import type { PictureSpan } from '../lib/pictureTime'
import type { SpotlightRegion } from '../lib/spotlight'
import { drawSpotlights } from '../lib/spotlight'
import {
  transitionLabel,
  transitionLayerSpec,
  transitionRegistry,
  windRevealPolygons,
} from '../lib/transitionRender'
import type {
  TransitionClipRect,
  TransitionEllipse,
  TransitionPoint,
  TransitionPolygon,
} from '../lib/transitionRender'
import { sequenceFadeAlphaAt } from '../lib/sequenceFade'
import { canvasFrameSize, frameAspect } from '../lib/frameSize'
import type { SourceDimensions } from '../lib/frameSize'
import { IDENTITY_ZOOM, overlayZoomAt, zoomAt } from '../lib/zoom'
import { overlayPictureLookAt, pictureFilterFunctions, pictureLookAt } from '../lib/pictureLook'
import { channelOffsetFilterUrl, previewChannelShift } from '../lib/channelOffsetFilter'
import { bandsWithin, previewSlices, slicesFilterUrl } from '../lib/slicesFilter'
import {
  NO_PICTURE_LOOK,
  pictureEffectRegistry,
  pixelateBlock,
  pixelateGrid,
  textureTile,
  textureTileKey,
  vignetteStops,
} from '../lib/pictureEffect'
import type { PictureLook, TextureLayer } from '../lib/pictureEffect'
import type { ZoomState } from '../lib/zoom'
import { formatDuration } from '../lib/mediaLibrary'
import type { LibraryClip } from '../lib/mediaLibrary'
import { frameFileName, snapshotTimelineFrame } from '../lib/frameSnapshot'
import { markedExportRange } from '../lib/exportVideo'
import { automaticExportFrame } from '../lib/exportSettings'
import { freezeTargetAt } from '../lib/freezeFrame'
import type { FreezePlacementMode, FreezeTarget } from '../lib/freezeFrame'
import {
  modalDialogOpen,
  nextBoundary,
  previousBoundary,
  snapThresholdSeconds,
  snapToBoundary,
  stepTarget,
  targetClaimsKeys,
  loopPlayStart,
  loopWrapTarget,
  transportActionForKey,
} from '../lib/transport'
import type { LoopSpan } from '../lib/transport'
import { Menu } from './Menu'
import { fullScreenRefusal } from '../lib/fullScreen'
import { NameField } from './NameField'
import type { MenuItem } from './Menu'
import { ShortcutHelpDialog } from './ShortcutHelpDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { SourcePreview } from './SourcePreview'
import { TransportIcon } from './TransportIcon'
import type { MainsHz } from '../lib/cleanUpVoice'
import { changeRate } from '../lib/changeRate'
import { cueInStep, keepInStep, leaveStep } from '../lib/keepInStep'
import {
  boostOf,
  capturedElementsHonourPlaybackRate,
  previewBoostRoute,
  previewOwnFileRoute,
  previewTwinOf,
  previewTwinRoute,
  releasePreviewTwin,
  setMediaGain,
  wakePreviewAudio,
} from '../lib/mediaGain'
import './PreviewPlayer.css'

interface PreviewPlayerProps {
  timeline: TimelineState
  /**
   * Split the entry at the playhead (#190). The preview owns the playhead,
   * so the razor lives here; the split itself is App's dispatch. Optional so
   * the player renders without editing wiring (tests, read-only embeds).
   */
  onSplit?: (entryId: string, atSourceTime: number) => void
  /**
   * Trim the entry under the playhead to start (Q) or end (W) there (#710),
   * as one `entry-trimmed`. The keys resolve here, where the playhead is;
   * the trim is App's dispatch. Optional like `onSplit`: without it Q and W
   * do nothing.
   */
  onTrimEntry?: (entryId: string, inPoint: number, outPoint: number) => void
  /**
   * Cut out marked range (#823): remove the sequence time between the
   * marks, as one `range-cut`. The preview owns the marks' display and the
   * playhead, so Frame ▾'s item and X resolve here; the cut, and clearing
   * the marks it used, are App's. Optional like `onSplit`: without it the
   * item disables and X does nothing.
   */
  onCutRange?: (from: number, to: number) => void
  /**
   * Freeze frame (#379): the captured PNG of the playhead's composed frame,
   * with the output frame it was composed at, the sequence time it holds,
   * and the resolved placement. The preview owns the playhead and the
   * capture (the same snapshot path as Save frame); turning the blob into a
   * library clip and the one-step timeline change is App's dispatch.
   * Optional like `onSplit` — without it the control disables.
   */
  onFreezeFrame?: (
    blob: Blob,
    frame: SourceDimensions,
    sequenceTime: number,
    target: FreezeTarget,
  ) => void
  /**
   * How far ← / → and Shift + ← / → move the playhead, in seconds — user
   * settings (#286). Optional so every existing caller and test keeps
   * today's behaviour without passing anything.
   */
  stepSeconds?: number
  largeStepSeconds?: number
  /**
   * Export-range marks (#385): App owns them (the export modal needs the
   * range too), the transport sets them at the playhead and shows the span
   * on the seek bar. Session-only by design — never project state. Optional
   * like `onSplit`: without the callbacks the mark buttons disable and no
   * highlight renders.
   */
  markIn?: number | null
  markOut?: number | null
  /**
   * Where the playhead stands (#683), written on every published time so a
   * caller can read it on demand — Add ▾ › Shape group places the new group
   * there — without re-rendering on every frame, as a prop callback would.
   */
  playheadRef?: { current: number }
  /**
   * Filled with a function that seeks the sequence to a time (#1138), as
   * the seek slider does, so the graphical Timeline's ruler can scrub
   * while this component stays the one owner of playback. Null until the
   * preview mounts.
   */
  seekPreviewRef?: { current: ((time: number) => void) | null }
  /**
   * Filled with a function that pauses whatever the preview is playing, the
   * sequence or a source clip (#722), and does nothing when it is not. The
   * Trim window calls it on opening, from the timeline, which has no other
   * handle on this component's playback.
   */
  pauseRef?: { current: (() => void) | null }
  /**
   * Reports the output frame the preview composes (#683), whenever its size
   * changes, so the timeline can show shape thickness in px at that frame.
   */
  onFrameSize?: (frame: { width: number; height: number }) => void
  onMarkIn?: (time: number) => void
  onMarkOut?: (time: number) => void
  onClearMarks?: () => void
  /**
   * Source preview (#403): a library clip to show alone in the panel instead
   * of the sequence, or null for the sequence. App owns it (the library's
   * Preview action sets it, removing the clip clears it); this component
   * renders the source in place of its stage and transport, which stay
   * mounted — only hidden — so the sequence comes back exactly as left.
   * Optional like the rest: without it the panel is the sequence preview.
   */
  sourceClip?: LibraryClip | null
  onExitSourcePreview?: () => void
  /** The library row's Add / Overlay actions, offered in the source header. */
  onAddSourceToTimeline?: (clip: LibraryClip) => void
  onAddSourceAsOverlay?: (clip: LibraryClip) => void
  /**
   * Chapter markers (#487, the approved #461): App dispatches each as one
   * timeline edit. The player composes a new marker — an id, the playhead's
   * time, the default name — and owns the inline name field that opens on
   * it. Optional like the rest: without the callbacks the Frame ▾ item and
   * the tick menus disable and M does nothing, while the ticks still draw
   * for a state that carries markers.
   */
  onAddMarker?: (marker: ChapterMarker) => void
  onRenameMarker?: (id: string, name: string) => void
  onMoveMarker?: (id: string, time: number) => void
  onRemoveMarker?: (id: string) => void
  /**
   * The help surfaces (#478): `?` opens the shortcut cheat sheet and F1 the
   * user guide. When App supplies these, the keys call them, so Help ▾'s
   * items and the keys open one and the same dialog or panel. Without them
   * `?` opens the sheet this component renders itself — the #203 behaviour
   * every standalone test relies on — and F1 does nothing.
   */
  onShortcutHelp?: () => void
  onOpenGuide?: () => void
}

/**
 * How close the playhead must be to a marker for the readout to name it
 * (#487): the seek slider's own step. A landing by ↑ / ↓ or a snap is exact;
 * this covers a slider parked one notch away from exact by rounding.
 */
const MARKER_READOUT_TOLERANCE = 0.01

/**
 * A marker's time is the playhead's, rounded to the millisecond (#487): the
 * arrow keys accumulate binary fractions (2.5 arrives as 2.5000000000000004),
 * and a chapter time is a number a person reads and a file keeps. A
 * thousandth of a second is finer than any frame.
 */
const markerTime = (time: number): number => Math.round(time * 1000) / 1000

/** For the source preview's Back without App wiring: a stable no-op, so the
 * source's key handler is not re-subscribed on every render (#403). */
const noop = () => {}

/**
 * Plays a media element at a composed gain (#692). Up to 1 that is its
 * `volume`, as it always was; above 1 — a Volume past 100 % — the element
 * is routed into Web Audio, once, and a boost after it carries the rest
 * (`mediaGain.ts`). So is one whose sound is cleaned up (#1417), at any
 * gain. Every gain this player sets goes through here, with the `cleanUpHz`
 * of what the element plays. A track's and an overlay's element, which play
 * one file for life, pass `previewOwnFileRoute`: Firefox can route those (#1428).
 * An overlay that changes rate passes `previewTwinRoute` there (#1549).
 */
const playGain = (
  element: HTMLMediaElement,
  gain: number,
  cleanUp: MainsHz | undefined,
  route = previewBoostRoute,
) => {
  setMediaGain(element, gain, cleanUp, route)
  if (boostOf(element) !== undefined) wakePreviewAudio()
}

/** Whether an overlay's sound goes into Web Audio through an element of its own, should it have to go there (#1549). */
const takesTwin = (overlay: VideoOverlay) => !capturedElementsHonourPlaybackRate() && overlayChangesRate(overlay)

/**
 * Tolerance (seconds) when comparing a <video>'s clock against an entry's
 * out-point: currentTime advances in discrete steps, so an exact match would
 * overshoot into the next clip's source material before switching.
 */
const BOUNDARY_EPSILON = 0.02

/** Stops a clip that has played out, on its last picture: the clock runs a little past the Out point. */
function standAtEnd(video: HTMLVideoElement, entry: TimelineEntry) {
  if (video.paused) return
  video.pause()
  const last = insideEnd(video.currentTime, entry)
  if (last !== video.currentTime) video.currentTime = last
}

/**
 * Keeps a paused overlay cued to its frame (its In point while the position is
 * before its window) so resuming starts aligned, and so a paused scrub through
 * the window shows the right frame. On its Out point or past it, however
 * little, the element shows a picture that was trimmed away (#1458).
 */
function standOverlay(overlay: VideoOverlay, element: HTMLVideoElement, sourceTime: number, drift: number) {
  leaveStep(element)
  if (!element.paused) element.pause()
  if (Math.abs(element.currentTime - sourceTime) > drift || element.currentTime >= overlay.outPoint) {
    element.currentTime = sourceTime
  }
}

/**
 * How long a snapped release ignores the slider's own value events when no
 * `click` ends the gesture (#598). Firefox's trailing `input` / `change`
 * arrive within a few milliseconds of `pointerup` (1–3 ms in CI); this is
 * long enough for a loaded machine and far shorter than a deliberate
 * follow-up seek, which begins with a press or a key that ends the hold.
 */
const SNAP_HOLD_MS = 250

/**
 * Tolerance (seconds) between an audio track element's clock and the
 * position the sequence publishes (#103). Element clocks drift a few tens of
 * milliseconds apart; re-seeking on every frame would stutter the audio, so
 * a track is only snapped back when it strays audibly far.
 */
const AUDIO_DRIFT_EPSILON = 0.25

/**
 * Tolerance (seconds) between the incoming (secondary) element's clock and
 * the source position the remapped mapping expects for the published
 * sequence time (#141). Same reasoning as AUDIO_DRIFT_EPSILON: with the
 * playback rate driven every frame the drift stays tiny, so only visible
 * strays re-seek.
 */
const VIDEO_DRIFT_EPSILON = 0.25

/**
 * Loop's wrap target as the idle secondary element holds it (#585): the
 * sequence time, the entry there, and the remapped source instant and rate
 * it was cued to — everything the swap at the wrap needs, so the wrap does
 * not have to resolve or seek anything.
 */
type LoopCue = {
  element: HTMLVideoElement
  time: number
  index: number
  entry: TimelineEntry
  outputInto: number
  sourceTime: number
  /**
   * `sourceTime` from the entry's In point, as the mapping gave it. Taken
   * from `sourceTime` again it can come out a hair under a Pause that the
   * target stands at the end of, which would then be held again (#1495).
   */
  relSource: number
  rate: number
}

/**
 * The HTMLMediaElement readyState at which the element has the current
 * frame decoded (HAVE_CURRENT_DATA). A pre-cued element below it would show
 * nothing when it takes over, so the wrap falls back to the seek.
 */
const HAVE_CURRENT_DATA = 2

// The now-playing transition label comes from the registry (#199) via
// `transitionLabel` — core plus whatever enabled plugins contribute.

/**
 * Styles for the two stacked video elements mid-transition, mapped from the
 * shared layer spec (transitionRender.ts) that also drives the exporter, so
 * preview and export render the same effect (#66). For a crossfade the
 * outgoing element fades to black at `1 − progress` while the incoming one
 * is ADDED at `progress` (`plus-lighter`): covered regions blend exactly as
 * a plain opacity crossfade did, and any margin only one clip reaches fades
 * to/from the stage's black instead of popping at the handover. Slides move
 * the incoming element as a full-frame card — the element's own opaque black
 * background fills whatever its fitted clip does not (#74) — over an
 * undimmed outgoing clip, so margins are covered by sliding black instead of
 * popping at the handover. Pushes (#181) add the same translate to the
 * outgoing element; wipes (#181) pass the spec's clip rectangle through to
 * `withZoom`, which cuts the incoming card to it; irises (#181) pass the
 * spec's ellipse the same way, becoming a mask on the incoming element;
 * cross-zoom (#181) adds a scale about the element centre to each layer;
 * fades through a color (#181) put a full-frame veil above both elements.
 */
function transitionLayerStyles(
  overlap: TransitionOverlap,
  aspect: number,
): {
  outgoing: CSSProperties
  incoming: CSSProperties
  incomingClip: TransitionClipRect | null
  incomingEllipse: TransitionEllipse | null
  incomingPolygons: readonly TransitionPolygon[] | null
  veil: CSSProperties | null
} {
  const spec = transitionLayerSpec(overlap.type, overlap.progress, transitionRegistry, aspect)
  // A push's translate and a cross-zoom's scale never co-occur today, but
  // composing them in this order (translate outermost, matching the export's
  // scale-about-centre-then-offset) keeps any future combination drift-free.
  const outgoingTransforms = [
    ...(spec.outgoingOffsetXFraction !== 0 || spec.outgoingOffsetYFraction !== 0
      ? [
          `translate(${spec.outgoingOffsetXFraction * 100}%, ${spec.outgoingOffsetYFraction * 100}%)`,
        ]
      : []),
    ...(spec.outgoingScale !== 1 ? [`scale(${spec.outgoingScale})`] : []),
  ]
  return {
    outgoing: {
      opacity: spec.outgoingAlpha,
      // Only pushes and cross-zoom transform the outgoing layer; every other
      // type keeps the exact pre-#181 style object (no identity transform).
      ...(outgoingTransforms.length > 0 ? { transform: outgoingTransforms.join(' ') } : {}),
    },
    incoming: {
      opacity: spec.incomingAlpha,
      transform: `translate(${spec.incomingOffsetXFraction * 100}%, ${spec.incomingOffsetYFraction * 100}%)${spec.incomingScale !== 1 ? ` scale(${spec.incomingScale})` : ''}`,
      mixBlendMode: spec.additive ? 'plus-lighter' : undefined,
      backgroundColor: spec.incomingBacking ? '#000' : undefined,
    },
    incomingClip: spec.incomingClip,
    incomingEllipse: spec.incomingEllipse,
    incomingPolygons: spec.incomingPolygons,
    veil:
      spec.veil === null ? null : { backgroundColor: spec.veil.color, opacity: spec.veil.alpha },
  }
}

/**
 * Composes a layer's styles with its entry's color adjustments (#192): the
 * shared filter string (colorAdjustments.ts — the same string the export
 * will hand the canvas context, #195) set as the element's CSS `filter`.
 * Identity adds nothing, so unadjusted layers keep their exact style
 * objects. Applied to the media element itself (video/image), outside the
 * transition and zoom styling — the adjustment belongs to the clip, so it
 * rides along through overlaps exactly like the clip's pixels do.
 */
function withColorFilter(
  style: CSSProperties | undefined,
  adjustments: ColorAdjustments | undefined,
): CSSProperties | undefined {
  const filter = colorFilterFor(adjustments)
  if (filter === 'none') return style
  return { ...style, filter }
}

/**
 * What a picture effect's channel offset (#870) needs to know about the
 * element it filters: the frame's width in CSS px, and the element's own
 * orientation and crop scale, which its transform applies after the
 * filter. A slate has neither.
 */
interface PreviewFilterMedia {
  framePx: number
  /** The frame's height in CSS px, for slices' bands (#871). */
  frameHeightPx: number
  orientation?: Orientation
  cropScale?: number
  /** The crop's translate, in % of the element's box, for slices' bands (#871). */
  cropTranslateX?: number
  cropTranslateY?: number
  /**
   * Whether a media element draws the picture, with the output frame's
   * size (#871): a pixelating look hides it under `PixelateLayer`'s
   * canvas. A slate has none, and a flat colour pixelates to itself.
   */
  pixelate?: { frame: SourceDimensions }
}

/**
 * A media element's style under a canvas that draws its picture (a
 * pixelate's, #871, #872, or `CanvasPicture`'s, #1479, #1460): hidden, and
 * unfiltered, since the canvas draws the picture with its colour
 * adjustments and the look's other filters. It still plays, and the canvas
 * and the region overlays sample it.
 */
function hiddenUnderCanvas(style: CSSProperties | undefined): CSSProperties {
  const hidden: CSSProperties = { ...style, opacity: 0 }
  delete hidden.filter
  return hidden
}

/**
 * Device px per CSS px, which the preview's channel offset rounds its
 * shift to (#980), and its slices their band edges and shifts (#1021). 1
 * where there is no window, as in a test without one.
 */
function screenDensity(): number {
  const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio
  return ratio > 0 && Number.isFinite(ratio) ? ratio : 1
}

/**
 * Device px on the screen per px of a filtered media element (#1021): the
 * screen's density times the scales between the element and the screen,
 * the card's zoom and the element's own crop. A browser rasterizes the
 * element's filter at the size it is shown, so a slices filter's band
 * edges and shifts land on whole device px only when they are rounded at
 * this ratio. Measured on #1021's PR: at a 2x zoom, a band shift rounded
 * to whole element px drew 26 px on the screen in Chromium, where the
 * exact 26.97 px drew 27 before.
 */
function filterRasterDensity(zoomScale: number, cropScale: number): number {
  const scale = (zoomScale > 0 ? zoomScale : 1) * (cropScale > 0 ? cropScale : 1)
  return screenDensity() * scale
}

/**
 * Composes a layer's styles with its entry's picture-effect filters (#862):
 * the look's filter functions appended to the element's CSS `filter`, after
 * its colour adjustments, the order the export's canvas `filter` uses. A
 * blur's radius is a fraction of the frame width, written in the frame's
 * `cqw` (the frame is the size container), and divided by the zoom's scale
 * because the card's zoom transform magnifies it again: so a blur reads the
 * same at any zoom, as the export's blur of its already-zoomed draw does.
 * No filters adds nothing, so an entry without effects keeps its style.
 */
function withPictureFilters(
  style: CSSProperties | undefined,
  look: PictureLook,
  zoom: ZoomState,
  media: PreviewFilterMedia,
): CSSProperties | undefined {
  if (look.filters.length === 0) return style
  // Pixelate (#871): `PixelateLayer`'s canvas draws the picture, with the
  // colour adjustments and every other filter, so the element is hidden
  // under it and filters nothing. It still plays, and the canvas and the
  // region overlays sample it.
  if (media.pixelate !== undefined && previewPixelateGrid(look, media.pixelate.frame) !== null) {
    return hiddenUnderCanvas(style)
  }
  // A channel offset (#870) is an SVG filter whose shift is in the
  // element's own CSS px: the frame's measured width turns the offset into
  // px on the screen, and `previewChannelShift` turns that back through
  // the element's own transform. The shift is then rounded to whole device
  // px (#980), which Chromium and Firefox both draw as written. Until the
  // frame is measured it draws none. Making the filter is idempotent, so a
  // render may do it.
  //
  // Slices (#871) are the same, their bands taken back from the frame
  // through the card's zoom and the element's own transform into its px,
  // and their edges and shifts rounded to whole device px of the screen,
  // through the zoom's and the crop's scales (#1021).
  const functions = pictureFilterFunctions(
    look.filters,
    100,
    'cqw',
    zoom.scale,
    (offset) =>
      media.framePx > 0 && typeof document !== 'undefined'
        ? channelOffsetFilterUrl(
            document,
            previewChannelShift((offset * media.framePx) / zoom.scale, media.orientation, media.cropScale),
            screenDensity(),
          )
        : null,
    (bands) =>
      media.framePx > 0 && typeof document !== 'undefined'
        ? slicesFilterUrl(
            document,
            previewSlices(bands, {
              frameWidth: media.framePx,
              frameHeight: media.frameHeightPx,
              zoom,
              orientation: media.orientation,
              crop: {
                scale: media.cropScale ?? 1,
                translateX: media.cropTranslateX ?? 0,
                translateY: media.cropTranslateY ?? 0,
              },
            }),
            filterRasterDensity(zoom.scale, media.cropScale ?? 1),
          )
        : null,
  ).join(' ')
  if (functions === '') return style
  const previous = style?.filter
  return { ...style, filter: previous === undefined || previous === 'none' ? functions : `${previous} ${functions}` }
}

/**
 * A picture effect's layers (#862) as one element over the entry's media,
 * inside its card. The element fills the zoom's visible region in the
 * card's pre-transform space, so once the card's zoom transform applies it
 * covers the frame-shaped card exactly: a vignette stays on the frame's
 * edges while the zoom moves inside it, and travels with the card through
 * a transition. Each layer is one child filling it, in the look's order, so
 * the last layer draws on top, as in the export:
 * - a vignette is a CSS radial gradient on an ellipse of the card's aspect
 *   through its corners (`farthest-corner`), with the stops the export's
 *   canvas gradient takes from the same `vignetteStops`;
 * - grain, scratches, dust, scanlines and the tracking band (#870) are each a canvas holding their
 *   `textureTile` for the frame's `aspect`, stretched over the box with
 *   smoothing, as the export stretches the same tile over its card.
 */
function PictureLayers({
  look,
  zoom,
  aspect,
  testId,
}: {
  look: PictureLook
  zoom: ZoomState
  aspect: number
  testId: string
}) {
  if (look.layers.length === 0) return null
  const size = 100 / zoom.scale
  return (
    <div
      className="preview-picture-layers"
      data-testid={testId}
      aria-hidden="true"
      style={{
        left: `${(zoom.centerX - 0.5 / zoom.scale) * 100}%`,
        top: `${(zoom.centerY - 0.5 / zoom.scale) * 100}%`,
        width: `${size}%`,
        height: `${size}%`,
      }}
    >
      {look.layers.map((layer, index) =>
        layer.kind !== 'vignette' ? (
          <TextureLayerCanvas key={index} layer={layer} aspect={aspect} />
        ) : (
          <div
            key={index}
            style={{
              background: `radial-gradient(ellipse farthest-corner at 50% 50%, ${vignetteStops(layer)
                .map((stop) => `rgba(0, 0, 0, ${Number(stop.alpha.toFixed(4))}) ${Number((stop.offset * 100).toFixed(3))}%`)
                .join(', ')})`,
            }}
          />
        ),
      )}
    </div>
  )
}

/**
 * A texture layer (#870): a canvas one pixel per tile cell, painted with
 * the tile for its step. `data-seed` names the step drawn, so a test can
 * wait for the step a seek publishes rather than read the canvas once. Its
 * test id names the kind: `preview-picture-grain`, `-scratches`, `-dust`,
 * `-scanlines`, `-tracking`.
 */
function TextureLayerCanvas({ layer, aspect }: { layer: TextureLayer; aspect: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const key = textureTileKey(layer, aspect)
  // The look is rebuilt every render, so the tile is keyed on what it is
  // made from (`key` covers every input), not on the layer object.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tile = useMemo(() => textureTile(layer, aspect), [key])
  useLayoutEffect(() => {
    const context = ref.current?.getContext('2d')
    if (!context) return
    context.putImageData(new ImageData(tile.data as Uint8ClampedArray<ArrayBuffer>, tile.width, tile.height), 0, 0)
  }, [tile])
  return (
    <canvas
      ref={ref}
      width={tile.width}
      height={tile.height}
      data-testid={`preview-picture-${layer.kind}`}
      data-seed={layer.seed}
    />
  )
}

/**
 * Whether a layer's picture is drawn by `CanvasPicture`: it has a redaction,
 * or it is cropped and has a look that filters it (#1482). While a pixelate
 * canvas draws the picture (`pixelated`), that one redacts and crops what it
 * samples.
 */
function needsCanvasPicture(
  look: PictureLook,
  { crop, redactions }: Pick<TimelineEntry, 'crop' | 'redactions'>,
  pixelated: boolean,
): boolean {
  if (pixelated) return false
  return (look.filters.length > 0 && crop !== undefined) || (redactions ?? []).length > 0
}

/**
 * The source time by which what is on a layer's picture is drawn: a video's
 * own clock, since the frame on screen is the one being judged, or for a
 * still the time it is given. Never the Out point or later (#1458). A
 * video's clock stands there at the video's end and in a Pause at a clip's
 * end, and a playing one runs a little past it before the player acts;
 * there, a redaction that lasts to the end would be gone.
 */
function pictureTime(source: HTMLVideoElement | HTMLImageElement, sourceTime: number, outPoint: number): number {
  return source instanceof HTMLVideoElement ? insideEnd(source.currentTime, { outPoint }) : sourceTime
}

/** When the picture a video shows is from (`pictureTime.ts`, #1460): one reader for every layer. */
const readPictureClock = createPictureClock()
const readPictureSpans = createPictureSpans({ onPage: true })

/** For the Preview's two video elements, the clips whose pictures each can have on, in the order it was cued to them. */
type ClipsOn = Readonly<Record<'a' | 'b', readonly TimelineEntry[]>>

/**
 * The clips of `entries` that have the picture of `clip`, which an element was cued to
 * before. Where an edit has changed it since, that is `clip` as it was, and each clip that
 * has a part of it now: with a redaction given meanwhile, or as one half of it (#1582).
 */
function asEdited(clip: TimelineEntry, entries: readonly TimelineEntry[]): readonly TimelineEntry[] {
  if (entries.includes(clip)) return [clip]
  return [clip, ...entries.filter(({ url, inPoint, outPoint }) =>
    url === clip.url && inPoint < clip.outPoint && outPoint > clip.inPoint)]
}

/** `entry` with the redactions of the other `clips` too: before its own, which are drawn last and so on top. */
function withRedactionsOf(clips: readonly TimelineEntry[], entry: TimelineEntry): TimelineEntry {
  const own = entry.redactions ?? []
  // The halves of a split clip can have the same one.
  const others = clips.flatMap(({ id, redactions }) => (id === entry.id ? [] : (redactions ?? [])))
    .filter((region) => !own.some((other) => redactionsEqual([region], [other])))
  return others.length === 0 ? entry : { ...entry, redactions: [...others, ...own] }
}

/**
 * The longest side a playing video's picture is copied at (`CanvasPicture`).
 * A larger one is copied smaller, since the copies are what costs: at 3840 ×
 * 2160, in Chromium without a GPU, the page made 22 frames a second so, 16
 * with whole copies, and 60 without any.
 */
const PLAYING_COPY_SIDE = 1920
/** The same for a still or a paused video, as in `createSourceRedactor`. */
const STANDING_COPY_SIDE = 4096

/** The size at which a layer's picture, `width` × `height`, is copied. */
function previewCopySize(source: HTMLVideoElement | HTMLImageElement, { width, height }: SourceDimensions): SourceDimensions {
  const longest = source instanceof HTMLVideoElement && !source.paused ? PLAYING_COPY_SIDE : STANDING_COPY_SIDE
  const scale = Math.min(1, longest / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/**
 * How often a still's picture of `size` is halved before it is put on
 * `canvas` (#1502): as long as that leaves at least the pixels its box has on
 * the screen. A browser makes a large image smaller by averaging its pixels,
 * and a canvas by skipping some of them, which broke up the text of a
 * 3840 × 2160 screenshot. In steps, a zoom does not redraw it on each frame.
 */
function stillHalvings(canvas: HTMLCanvasElement, size: SourceDimensions): number {
  const box = canvas.getBoundingClientRect()
  const shown = Math.max(box.width, box.height) * window.devicePixelRatio
  return shown > 0 ? Math.max(0, Math.floor(Math.log2(Math.max(size.width, size.height) / shown))) : 0
}

const halved = ({ width, height }: SourceDimensions, times: number): SourceDimensions => (
  { width: Math.max(1, Math.round(width / 2 ** times)), height: Math.max(1, Math.round(height / 2 ** times)) })

/**
 * Draws what `crop` keeps of `picture` on `context`, halved `times` times
 * from `size`. One halving at a time averages every pixel, in any browser.
 */
function drawHalved(
  context: CanvasRenderingContext2D,
  picture: RedactablePicture,
  crop: Crop | undefined,
  size: SourceDimensions,
  times: number,
  scratch: HTMLCanvasElement,
) {
  const keep = (into: CanvasRenderingContext2D, to: SourceDimensions) =>
    drawLayerSource(into, picture.source, crop, picture.width, picture.height, { x: 0, y: 0, ...to })
  const steps = times > 1 ? scratch.getContext('2d') : null
  if (steps === null) return keep(context, halved(size, times))
  const first = halved(size, 1)
  scratch.width = first.width
  scratch.height = first.height
  keep(steps, first)
  // Replaces what is there, also where the picture is see-through.
  steps.globalCompositeOperation = 'copy'
  for (let time = 2; time <= times; time++) {
    const [from, to] = [halved(size, time - 1), halved(size, time)]
    const into = time === times ? context : steps
    into.drawImage(scratch, 0, 0, from.width, from.height, 0, 0, to.width, to.height)
  }
}

/** What `createPreviewRedactor` needs to know of a layer. */
interface PreviewRedactions {
  regions: readonly RedactionRegion[] | undefined
  sourceTime: number
  outPoint: number
}

/**
 * A layer's picture with its redactions on it (`createSourceRedactor`), read
 * off its media element. A video's picture is copied first and its regions
 * chosen by when that copy is from (#1460), since the element can show the
 * next picture at any moment, and not when its clock says.
 */
function createPreviewRedactor() {
  const redact = createSourceRedactor()
  let copy: HTMLCanvasElement | null = null
  return (
    source: HTMLVideoElement | HTMLImageElement,
    { width, height }: SourceDimensions,
    { regions, sourceTime, outPoint }: PreviewRedactions,
  ): RedactablePicture => {
    const at = pictureTime(source, sourceTime, outPoint)
    if (!(source instanceof HTMLVideoElement) || (regions ?? []).length === 0) {
      return redact({ source, width, height }, { regions, sourceTime: at })
    }
    const picture = previewCopySize(source, { width, height })
    copy ??= document.createElement('canvas')
    const canvas = copy
    if (canvas.width !== picture.width) canvas.width = picture.width
    if (canvas.height !== picture.height) canvas.height = picture.height
    const context = canvas.getContext('2d')
    // Without a context the copy is empty: no picture is better than a bare one.
    const shown = readPictureSpans(source, readPictureClock(source), () => {
      context?.clearRect(0, 0, picture.width, picture.height)
      context?.drawImage(source, 0, 0, picture.width, picture.height)
    })
    return redact({ source: canvas, ...picture }, { regions, sourceTime: at, shown })
  }
}

/**
 * A media element's picture with its redactions already on it, and only what
 * its crop keeps, as a canvas in the hidden element's place. It is styled as
 * the element would be without a crop. Four things need it, and
 * `RegionOverlay` still draws above it, so a region itself stays sharp:
 *
 * - **A playing video** (#1460). The browser puts its next picture on the
 *   screen whenever it is due, and a canvas over it only follows on the
 *   page's next frame. So what a region hides stood uncovered for two to
 *   four frames where it appeared, each time it was played. Here the picture
 *   and its redactions come on together.
 * - **The look's filters** (#1479). A filter can move what a region hides
 *   out beside it, as Glitch's tears do, and `RegionOverlay` only covers
 *   where the region lies. The export gives its filters the same copy.
 * - **The look's filters on a cropped picture** (#1482). CSS filters an
 *   element before it clips it, so an effect brought what the crop cut away
 *   back in at the crop's edge. Here it is not there to be moved, as in the
 *   export.
 * - **A still's own edge** (#1502). The browser puts an image's edge between
 *   two pixels, while `RegionOverlay` has a whole number of them. So a line
 *   of a covered image showed along its edge.
 *
 * Painted before it is first shown, so that no frame lacks the picture.
 */
function CanvasPicture({
  sourceRef,
  crop,
  regions,
  sourceTime,
  outPoint,
  style,
  testId,
}: {
  sourceRef: RefObject<HTMLVideoElement | HTMLImageElement | null>
  crop: Crop | undefined
  regions: readonly RedactionRegion[] | undefined
  /** The element's own source time, for sources that do not clock themselves. */
  sourceTime: number
  /** Where the clip or the overlay ends in its source (`pictureTime`). */
  outPoint: number
  /** The style the media element would have without its crop: its placement and its filter. */
  style: CSSProperties | undefined
  testId: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const redactRef = useRef<ReturnType<typeof createPreviewRedactor> | null>(null)
  const scratchRef = useRef<HTMLCanvasElement | null>(null)
  const drawRef = useRef({ crop, regions, sourceTime, outPoint })
  drawRef.current = { crop, regions, sourceTime, outPoint }
  useLayoutEffect(() => {
    let paintFrame = 0
    /** What was last drawn, unless it is a video with regions: the same again is not drawn twice. */
    let drawn: { src: string; time: number; crop: Crop | undefined; width: number; on: readonly RedactionRegion[] } | null = null
    const paint = () => {
      paintFrame = requestAnimationFrame(paint)
      const canvas = canvasRef.current
      const source = sourceRef.current
      if (canvas === null || source === null) return
      const isVideo = source instanceof HTMLVideoElement
      if (isVideo ? source.readyState < HTMLMediaElement.HAVE_CURRENT_DATA : !source.complete) return
      const width = isVideo ? source.videoWidth : source.naturalWidth
      const height = isVideo ? source.videoHeight : source.naturalHeight
      if (width <= 0 || height <= 0) return
      const context = canvas.getContext('2d')
      if (context === null) return
      const { crop, regions, sourceTime, outPoint } = drawRef.current
      const kept = croppedDimensions(previewCopySize(source, { width, height }), crop)
      const halvings = isVideo ? 0 : stillHalvings(canvas, kept)
      const size = halved(kept, halvings)
      const src = source.currentSrc
      // Null where the browser does not say which picture a video shows.
      const time = isVideo ? shownTime(source) : 0
      // A still's picture only changes with the regions that are on it now.
      const on = isVideo ? [] : activeRedactions(regions, sourceTime)
      const lasts = !isVideo || (regions ?? []).length === 0
      if (
        lasts && drawn !== null && drawn.src === src && drawn.time === time && drawn.crop === crop &&
        drawn.width === size.width && drawn.on.length === on.length && drawn.on.every((region, index) => region === on[index])
      ) return
      drawn = lasts && time !== null ? { src, time, crop, width: size.width, on } : null
      redactRef.current ??= createPreviewRedactor()
      const picture = redactRef.current(source, { width, height }, { regions, sourceTime, outPoint })
      if (canvas.width !== size.width) canvas.width = size.width
      if (canvas.height !== size.height) canvas.height = size.height
      context.clearRect(0, 0, size.width, size.height)
      scratchRef.current ??= document.createElement('canvas')
      drawHalved(context, picture, crop, kept, halvings, scratchRef.current)
    }
    paint()
    return () => cancelAnimationFrame(paintFrame)
  }, [sourceRef])
  return <canvas ref={canvasRef} className="preview-media" style={style} data-testid={testId} aria-hidden="true" />
}

/**
 * The grid a look pixelates the output `frame` into (#871), the export's
 * card at scale 1, or null when it does not pixelate.
 */
function previewPixelateGrid(look: PictureLook, frame: SourceDimensions): { columns: number; rows: number } | null {
  const block = pixelateBlock(look.filters)
  return block === undefined ? null : pixelateGrid(block, frame.width, frame.height)
}

/**
 * Pixelate (#871, step 3b(ii)) in the preview: a canvas over the hidden
 * media element whose buffer is the export's grid, `pixelateGrid`'s
 * columns × rows, one pixel per block, stretched over the frame by CSS
 * with `image-rendering: pixelated`. #871's step 3a measured that stretch
 * against the export's: every block one colour, its edges within a device
 * pixel of the export's. (A downscaled copy scaled up by a CSS transform
 * was measured not to pixelate at all.)
 *
 * The grid is filled by the export's own `pixelatedCard`, on a rAF loop
 * as `RegionOverlay` draws: the media element is composed into a scratch
 * the size of the output `frame` through the export's rules (`fitRect`,
 * `zoomRect`, `withLayerOrientation`, `drawLayerSource`), under the
 * colour adjustments and the look's other filters at the frame's own
 * size, then averaged into the grid. So each block averages the same
 * pixels the same way as a saved frame's. A downscale straight from the
 * element into the grid was measured to differ from it by up to 42
 * levels at 50 px blocks (107 of 832 blocks within 4), where a bilinear
 * downscale samples sparsely.
 *
 * The blocks are a share of the frame, as the export's are: the canvas is
 * placed at the zoom's visible region in the card, like `PictureLayers`,
 * so the card's zoom transform lays it over the frame, and the zoom is
 * drawn into the scratch. A transition's transform carries it with the
 * card. Redactions, spotlights and layers are the card's later children,
 * so they stay sharp above it, as in the export.
 */
function PixelateLayer({
  sourceRef,
  crop,
  orientation,
  colorAdjustments,
  regions,
  sourceTime,
  outPoint,
  look,
  zoom,
  frame,
  testId,
}: {
  sourceRef: RefObject<HTMLVideoElement | HTMLImageElement | null>
  crop: Crop | undefined
  orientation: Orientation | undefined
  colorAdjustments: ColorAdjustments | undefined
  /** The layer's redactions, put on the picture before it is averaged (#1479). */
  regions: readonly RedactionRegion[] | undefined
  /** The element's own source time, for sources that do not clock themselves. */
  sourceTime: number
  /** Where the clip or the overlay ends in its source (`pictureTime`). */
  outPoint: number
  look: PictureLook
  zoom: ZoomState
  /** The output frame's size: the export's card, which the scratch matches. */
  frame: SourceDimensions
  testId: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const redactRef = useRef<ReturnType<typeof createPreviewRedactor> | null>(null)
  const grid = previewPixelateGrid(look, frame)
  // The loop reads the current values without re-subscribing every frame:
  // the look and the zoom are rebuilt on every render.
  const drawRef = useRef({ crop, orientation, colorAdjustments, regions, sourceTime, outPoint, look, zoom, frame, grid })
  drawRef.current = { crop, orientation, colorAdjustments, regions, sourceTime, outPoint, look, zoom, frame, grid }
  const active = grid !== null
  useEffect(() => {
    if (!active) return
    let paintFrame = 0
    const paint = () => {
      paintFrame = requestAnimationFrame(paint)
      const canvas = canvasRef.current
      const source = sourceRef.current
      const { crop, orientation, colorAdjustments, regions, sourceTime, outPoint, look, zoom, frame, grid } = drawRef.current
      if (canvas === null || source === null || grid === null) return
      const isVideo = source instanceof HTMLVideoElement
      if (isVideo && source.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
      if (!isVideo && !source.complete) return
      const sourceWidth = isVideo ? source.videoWidth : source.naturalWidth
      const sourceHeight = isVideo ? source.videoHeight : source.naturalHeight
      if (sourceWidth <= 0 || sourceHeight <= 0 || frame.width <= 0 || frame.height <= 0) return
      const card = { width: frame.width, height: frame.height }
      const dims = orientedDimensions(
        croppedDimensions({ width: sourceWidth, height: sourceHeight }, crop),
        orientation,
      )
      const rect = fitRect(dims.width, dims.height, card.width, card.height)
      const dest = zoom.scale === 1 ? rect : zoomRect(rect, zoom, card.width, card.height)
      redactRef.current ??= createPreviewRedactor()
      const picture = redactRef.current(
        source,
        { width: sourceWidth, height: sourceHeight },
        { regions, sourceTime, outPoint },
      )
      const small = pixelatedCard(
        card,
        grid,
        { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
        withFilterFunctions(colorFilterFor(colorAdjustments), look.filters, { y: 0, ...card }),
        { enabled: true, quality: 'low' },
        (target) => {
          withLayerOrientation(target, orientation, dest, (drawRect) => {
            drawLayerSource(target, picture.source, crop, picture.width, picture.height, drawRect)
          })
        },
      )
      if (small === null) return
      if (canvas.width !== grid.columns) canvas.width = grid.columns
      if (canvas.height !== grid.rows) canvas.height = grid.rows
      const context = canvas.getContext('2d')
      if (context === null) return
      context.clearRect(0, 0, grid.columns, grid.rows)
      context.drawImage(small, 0, 0)
    }
    paintFrame = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(paintFrame)
  }, [sourceRef, active])
  if (grid === null) return null
  const size = 100 / zoom.scale
  return (
    <canvas
      ref={canvasRef}
      className="preview-pixelate"
      data-testid={testId}
      data-grid={`${grid.columns}x${grid.rows}`}
      aria-hidden="true"
      style={{
        left: `${(zoom.centerX - 0.5 / zoom.scale) * 100}%`,
        top: `${(zoom.centerY - 0.5 / zoom.scale) * 100}%`,
        width: `${size}%`,
        height: `${size}%`,
      }}
    />
  )
}

/**
 * Where a video or image overlay's pixelate (#872, step 3b(ii)) draws, in
 * the output frame's px, as the export's overlay path has it: the outline
 * (the export's card, which the block is a share of), the zoomed picture
 * `dest` the source is drawn into, the `area` the blocks cover
 * (`overlayPixelateArea`: the outline, or zoomed, the zoomed picture inside
 * the rectangle, gutters included, #999) and its `grid`
 * (`pixelateAreaGrid`). Null when the look does not pixelate or the
 * geometry has no area.
 */
interface OverlayPixelateGeometry {
  placed: FitRect
  outline: FitRect
  dest: FitRect
  area: FitRect
  grid: { columns: number; rows: number }
}

function overlayPixelateGeometry(
  look: PictureLook,
  placed: { x: number; y: number; width: number; height: number },
  outline: { x: number; y: number; width: number; height: number },
  zoom: ZoomState,
  frame: SourceDimensions,
): OverlayPixelateGeometry | null {
  if (pixelateBlock(look.filters) === undefined) return null
  if (!(frame.width > 0 && frame.height > 0 && placed.width > 0 && placed.height > 0)) return null
  const toPx = (rect: { x: number; y: number; width: number; height: number }): FitRect => ({
    x: rect.x * frame.width,
    y: rect.y * frame.height,
    width: rect.width * frame.width,
    height: rect.height * frame.height,
  })
  const placedPx = toPx(placed)
  const outlinePx = toPx(outline)
  const dest = zoomRectWithin(outlinePx, zoom, placedPx)
  const area = overlayPixelateArea(outlinePx, dest, placedPx, zoom)
  if (!(area.width > 0 && area.height > 0)) return null
  const grid = pixelateAreaGrid(look.filters, outlinePx, area)
  return grid === null ? null : { placed: placedPx, outline: outlinePx, dest, area, grid }
}

/**
 * The overlay pixelate canvas's box in the zoom box (#872): the area in the
 * card's own percentages, taken back through the zoom box's map
 * p ↦ 0.5 + scale·(q − centre), so q = centre + (p − 0.5) / scale. Unzoomed
 * it is the area in the card.
 */
function overlayPixelateBox(geometry: OverlayPixelateGeometry, zoom: ZoomState): CSSProperties {
  const { area, placed } = geometry
  const left = (area.x - placed.x) / placed.width
  const top = (area.y - placed.y) / placed.height
  const back = (p: number, centre: number) => centre + (p - 0.5) / zoom.scale
  return {
    left: `${styleNumber(back(left, zoom.centerX) * 100)}%`,
    top: `${styleNumber(back(top, zoom.centerY) * 100)}%`,
    width: `${styleNumber((area.width / placed.width / zoom.scale) * 100)}%`,
    height: `${styleNumber((area.height / placed.height / zoom.scale) * 100)}%`,
  }
}

/**
 * An overlay's pixelate (#872, step 3b(ii)) in the preview: `PixelateLayer`'s
 * canvas at an overlay's scale. Its buffer is the export's grid over the
 * pixelate area, one pixel per block, stretched by CSS with
 * `image-rendering: pixelated`, and filled on a rAF loop by the export's
 * own `pixelatedCard`: the media element drawn into a scratch the area's
 * size through the export's overlay rules (`withLayerOrientation` into the
 * zoomed picture, `drawLayerSource` with the crop), under the colour
 * adjustments and the look's other filters sized from the outline, then
 * downscaled. So each block averages the pixels a saved frame's does.
 *
 * It sits in the overlay's zoom box, before the regions, so redactions and
 * spotlights stay sharp above it, as the export draws them after the
 * picture. The zoom is already drawn into the scratch, so the canvas is
 * placed at the area taken back through the zoom box's transform
 * (`overlayZoomStyle`), which lays it on the area again.
 */
function OverlayPixelateLayer({
  sourceRef,
  crop,
  orientation,
  colorAdjustments,
  regions,
  sourceTime,
  outPoint,
  look,
  geometry,
  zoom,
  testId,
}: {
  sourceRef: RefObject<HTMLVideoElement | HTMLImageElement | null>
  crop: Crop | undefined
  orientation: Orientation | undefined
  colorAdjustments: ColorAdjustments | undefined
  /** The layer's redactions, put on the picture before it is averaged (#1479). */
  regions: readonly RedactionRegion[] | undefined
  /** The element's own source time, for sources that do not clock themselves. */
  sourceTime: number
  /** Where the clip or the overlay ends in its source (`pictureTime`). */
  outPoint: number
  look: PictureLook
  geometry: OverlayPixelateGeometry
  zoom: ZoomState
  testId: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const redactRef = useRef<ReturnType<typeof createPreviewRedactor> | null>(null)
  const drawRef = useRef({ crop, orientation, colorAdjustments, regions, sourceTime, outPoint, look, geometry })
  drawRef.current = { crop, orientation, colorAdjustments, regions, sourceTime, outPoint, look, geometry }
  useEffect(() => {
    let paintFrame = 0
    const paint = () => {
      paintFrame = requestAnimationFrame(paint)
      const canvas = canvasRef.current
      const source = sourceRef.current
      const { crop, orientation, colorAdjustments, regions, sourceTime, outPoint, look, geometry } = drawRef.current
      if (canvas === null || source === null) return
      const isVideo = source instanceof HTMLVideoElement
      if (isVideo && source.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
      if (!isVideo && !source.complete) return
      const sourceWidth = isVideo ? source.videoWidth : source.naturalWidth
      const sourceHeight = isVideo ? source.videoHeight : source.naturalHeight
      if (sourceWidth <= 0 || sourceHeight <= 0) return
      const { outline, dest, area, grid } = geometry
      redactRef.current ??= createPreviewRedactor()
      const picture = redactRef.current(
        source,
        { width: sourceWidth, height: sourceHeight },
        { regions, sourceTime, outPoint },
      )
      const small = pixelatedCard(
        area,
        grid,
        { a: 1, b: 0, c: 0, d: 1, e: -area.x, f: -area.y },
        withFilterFunctions(colorFilterFor(colorAdjustments), look.filters, { ...outline, y: outline.y - area.y }),
        { enabled: true, quality: 'low' },
        (target) => {
          withLayerOrientation(target, orientation, dest, (drawRect) => {
            drawLayerSource(target, picture.source, crop, picture.width, picture.height, drawRect)
          })
        },
      )
      if (small === null) return
      if (canvas.width !== grid.columns) canvas.width = grid.columns
      if (canvas.height !== grid.rows) canvas.height = grid.rows
      const context = canvas.getContext('2d')
      if (context === null) return
      context.clearRect(0, 0, grid.columns, grid.rows)
      context.drawImage(small, 0, 0)
    }
    paintFrame = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(paintFrame)
  }, [sourceRef])
  const { grid } = geometry
  return (
    <canvas
      ref={canvasRef}
      className="preview-pixelate"
      data-testid={testId}
      data-grid={`${grid.columns}x${grid.rows}`}
      aria-hidden="true"
      style={overlayPixelateBox(geometry, zoom)}
    />
  )
}

/**
 * The media element's styles for its orientation (#232), mapped from the
 * shared transform rule (orientation.ts) that the export will also consume
 * (#233). The media element sits inside its layer card (the frame-shaped —
 * or, for an overlay, rectangle-shaped — box that transitions and zooms
 * style), so orientation composes *inside* everything downstream: a push
 * slides the oriented card, a zoom magnifies the oriented picture.
 *
 * A quarter turn (90°/270°) additionally swaps the element's box to the
 * card's transposed rectangle, centred: `object-fit: contain` then fits the
 * source into the swapped box, and rotating that box back over the card
 * yields exactly the rotated source contained in the card — the two
 * letterbox ratios are the same two numbers — with no need to know the
 * source's own dimensions. `cardAspect` is the card box's width ÷ height
 * (the percentages resolve against the card), so the swapped box is
 * height × width of the card exactly.
 *
 * The identity orientation returns no style at all, keeping unoriented
 * layers' style objects untouched.
 */
function orientedMediaStyle(
  orientation: Orientation | undefined,
  cardAspect: number,
): CSSProperties | undefined {
  if (orientation === undefined) return undefined
  const { rotation, scaleX, scaleY } = orientationTransform(orientation)
  const flip = scaleX === -1 || scaleY === -1 ? `scale(${scaleX}, ${scaleY})` : ''
  if ((rotation === 90 || rotation === 270) && Number.isFinite(cardAspect) && cardAspect > 0) {
    return {
      left: '50%',
      top: '50%',
      width: `${100 / cardAspect}%`,
      height: `${100 * cardAspect}%`,
      transform: `translate(-50%, -50%) rotate(${rotation}deg)${flip === '' ? '' : ` ${flip}`}`,
    }
  }
  const parts = [...(rotation !== 0 ? [`rotate(${rotation}deg)`] : []), ...(flip !== '' ? [flip] : [])]
  return parts.length === 0 ? undefined : { transform: parts.join(' ') }
}

/** Style numbers rounded so inline styles stay readable and stable. */
const styleNumber = (value: number) => String(Math.round(value * 10000) / 10000)

/**
 * The crop's placement in the media element's box (#255): the card, or
 * the transposed card a quarter turn swaps to. Undefined for no crop, or
 * until the source's dimensions are probed.
 */
function cropPlacementFor(
  crop: Crop | undefined,
  orientation: Orientation | undefined,
  cardAspect: number,
  sourceAspect: number | undefined,
): ReturnType<typeof cropMediaPlacement> {
  if (crop === undefined) return undefined
  const swapped =
    (orientation?.rotation === 90 || orientation?.rotation === 270) &&
    Number.isFinite(cardAspect) &&
    cardAspect > 0
  return cropMediaPlacement(crop, sourceAspect, swapped ? 1 / cardAspect : cardAspect)
}

/**
 * The media element's styles for its crop (#255) composed with its
 * orientation (#232): the orientation style is untouched (crop-free layers
 * keep byte-identical styles), and a crop appends the shared placement
 * rule's three pieces — a clip-path cutting the element to the kept region,
 * then (rightmost in the transform, so innermost in CSS order) the scale
 * and centring translate that contain-fit the kept region in the element
 * box. The box is the card, or the transposed card a quarter turn already
 * swaps to — `cropMediaPlacement` works in that box, which is exactly why
 * crop-then-rotate needs no new cases here. Until the source's dimensions
 * are probed (`sourceAspect` undefined) the crop styles nothing, exactly as
 * the frame rule waits for the same probe.
 */
function croppedOrientedMediaStyle(
  crop: Crop | undefined,
  orientation: Orientation | undefined,
  cardAspect: number,
  sourceAspect: number | undefined,
): CSSProperties | undefined {
  const base = orientedMediaStyle(orientation, cardAspect)
  const placement = cropPlacementFor(crop, orientation, cardAspect, sourceAspect)
  if (placement === undefined) return base
  const cropTransform = `translate(${styleNumber(placement.translateX)}%, ${styleNumber(placement.translateY)}%) scale(${styleNumber(placement.scale)})`
  return {
    ...base,
    clipPath: `inset(${styleNumber(placement.insetTop)}% ${styleNumber(placement.insetRight)}% ${styleNumber(placement.insetBottom)}% ${styleNumber(placement.insetLeft)}%)`,
    transform: base?.transform === undefined ? cropTransform : `${base.transform} ${cropTransform}`,
  }
}

/**
 * The blur-fill backdrop (#259): a low-resolution canvas behind the fitted
 * media element, repainting the same element's current frame on its own rAF
 * loop — sampling the element the user already sees, so the backdrop can
 * never drift from playback. The picture is composed exactly as the export
 * composes a layer — the shared crop rule (#255) then orientation (#232)
 * via the compositor's own `drawLayerSource`/`withLayerOrientation`, into
 * `backdropRect` (the shared cover-fit rule) — and the blur itself is CSS
 * on the element, `BACKDROP_BLUR_FRACTION` of the frame's shorter side in
 * cq units (the frame is the size container), so the strength matches the
 * export's frame-relative radius at any rendered size.
 *
 * It is a copy of the entry's own picture, so the entry's redactions go on
 * it too, as in the export (#1480): softened, a face or a logo would still
 * be there to see.
 */
function BlurBackdrop({
  sourceRef,
  crop,
  orientation,
  regions,
  sourceTime,
  outPoint,
}: {
  sourceRef: RefObject<HTMLVideoElement | HTMLImageElement | null>
  crop: Crop | undefined
  orientation: Orientation | undefined
  regions: readonly RedactionRegion[] | undefined
  /** The element's own source time, for sources that do not clock themselves. */
  sourceTime: number
  /** Where the clip ends in its source (`pictureTime`). */
  outPoint: number
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawRef = useRef({ regions, sourceTime, outPoint })
  drawRef.current = { regions, sourceTime, outPoint }
  useEffect(() => {
    let frame = 0
    const paint = () => {
      frame = requestAnimationFrame(paint)
      const canvas = canvasRef.current
      const source = sourceRef.current
      if (canvas === null || source === null) return
      // Unlaid-out (or jsdom) canvases have no box to shape the buffer by.
      if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return
      const isVideo = source instanceof HTMLVideoElement
      if (isVideo && source.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
      const sourceWidth = isVideo ? source.videoWidth : source.naturalWidth
      const sourceHeight = isVideo ? source.videoHeight : source.naturalHeight
      if (sourceWidth <= 0 || sourceHeight <= 0) return
      // The buffer mirrors the element box's aspect (the frame's), so the
      // CSS stretch to 100%/100% never distorts.
      const width = BACKDROP_BUFFER_WIDTH
      const height = Math.max(1, Math.round((width * canvas.clientHeight) / canvas.clientWidth))
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const context = canvas.getContext('2d')
      if (context === null) return
      const dims = orientedDimensions(
        croppedDimensions({ width: sourceWidth, height: sourceHeight }, crop),
        orientation,
      )
      const rect = backdropRect(dims, { width, height })
      withLayerOrientation(context, orientation, rect, (drawRect) => {
        const { regions, sourceTime, outPoint } = drawRef.current
        const draw = () => drawLayerSource(context, source, crop, sourceWidth, sourceHeight, drawRect)
        if ((regions ?? []).length === 0) {
          draw()
          return
        }
        const at = pictureTime(source, sourceTime, outPoint)
        // Chosen by when the drawn picture is from, as in `createPreviewRedactor`.
        let shown: PictureSpan[] | undefined
        if (isVideo) shown = readPictureSpans(source, readPictureClock(source), draw)
        else draw()
        drawRedactions({ context, source, regions, sourceTime: at, shown, crop, sourceWidth, sourceHeight, drawRect })
      })
    }
    frame = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(frame)
  }, [sourceRef, crop, orientation])
  return (
    <canvas
      ref={canvasRef}
      className="preview-backfill"
      data-testid="preview-backfill-blur"
      aria-hidden="true"
      style={{
        filter: `blur(min(${styleNumber(BACKDROP_BLUR_FRACTION * 100)}cqw, ${styleNumber(BACKDROP_BLUR_FRACTION * 100)}cqh))`,
      }}
    />
  )
}

/**
 * A layer's region effects — redactions (#492) and spotlights (#532) —
 * rendered as one canvas in FRONT of the fitted media element, the mirror
 * of `BlurBackdrop` behind it and for the same reason: it paints through
 * the export's own shared rules (`fitRect`, `withLayerOrientation`,
 * `drawSpotlights`, `drawRedactions`) on its own rAF loop, sampling the
 * element the user is already watching. Parity with the export is then
 * structural rather than something two implementations have to keep
 * agreeing about (#66) — the pixels come from the same source, the geometry
 * from the same functions, and the draw ORDER from the same line of code.
 *
 * One canvas rather than one per kind: the spotlight's dim must land on
 * the redaction's mask as it lands on the rest of the picture (#663), and
 * two stacked canvases would leave that order to CSS instead of to the call
 * sequence the export uses.
 *
 * The canvas is the card's box, so the card's zoom and transition
 * transforms carry it exactly as they carry the media. Its buffer is the
 * element box in device-independent pixels: a redaction must resolve what
 * it hides, so unlike the backdrop this cannot use a low-resolution buffer.
 *
 * A video clocks itself from `currentTime` — the frame on screen is the
 * frame being judged — while a still takes the entry's source time as a
 * prop, kept in a ref so the loop reads the current value without
 * re-subscribing every frame.
 *
 * Painted before it is first shown (#1480): a still comes on in the frame
 * that puts it there, and stood bare for a frame or two while its regions
 * waited for the loop.
 */
function RegionOverlay({
  sourceRef,
  crop,
  orientation,
  regions,
  spotlights,
  sourceTime,
  outPoint,
  testId,
}: {
  sourceRef: RefObject<HTMLVideoElement | HTMLImageElement | null>
  crop: Crop | undefined
  orientation: Orientation | undefined
  regions: readonly RedactionRegion[] | undefined
  spotlights: readonly SpotlightRegion[] | undefined
  /** The element's own source time, for sources that do not clock themselves. */
  sourceTime: number
  /** Where the clip or the overlay ends in its source (`pictureTime`). */
  outPoint: number
  testId: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const timeRef = useRef(sourceTime)
  timeRef.current = sourceTime
  const nothingToDraw =
    (regions === undefined || regions.length === 0) &&
    (spotlights === undefined || spotlights.length === 0)
  useLayoutEffect(() => {
    if (nothingToDraw) return
    let frame = 0
    const paint = () => {
      frame = requestAnimationFrame(paint)
      const canvas = canvasRef.current
      const source = sourceRef.current
      if (canvas === null || source === null) return
      if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return
      const isVideo = source instanceof HTMLVideoElement
      if (isVideo && source.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
      const sourceWidth = isVideo ? source.videoWidth : source.naturalWidth
      const sourceHeight = isVideo ? source.videoHeight : source.naturalHeight
      if (sourceWidth <= 0 || sourceHeight <= 0) return
      const width = Math.round(canvas.clientWidth)
      const height = Math.round(canvas.clientHeight)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const context = canvas.getContext('2d')
      if (context === null) return
      context.clearRect(0, 0, width, height)
      // The media element contain-fits the oriented, cropped picture in this
      // same box, so the export's own fit rule lands the regions exactly
      // where the pixels they cover are being shown.
      const dims = orientedDimensions(
        croppedDimensions({ width: sourceWidth, height: sourceHeight }, crop),
        orientation,
      )
      const rect = fitRect(dims.width, dims.height, width, height)
      withLayerOrientation(context, orientation, rect, (drawRect) => {
        const at = pictureTime(source, timeRef.current, outPoint)
        const shown = isVideo ? readPictureSpans(source, readPictureClock(source)) : undefined
        // Redaction first, spotlight second — the export's order (#663).
        // The redaction paints its masked pixels onto the canvas, then the
        // dim lands on them as it lands on the canvas's own transparency
        // around them, where the video shows through; in the export it
        // lands on the picture. Same functions, same order, same result.
        drawRedactions({
          context,
          source,
          regions,
          sourceTime: at,
          shown,
          crop,
          sourceWidth,
          sourceHeight,
          drawRect,
        })
        drawSpotlights({
          context,
          regions: spotlights,
          sourceTime: at,
          crop,
          sourceWidth,
          sourceHeight,
          drawRect,
        })
      })
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [sourceRef, crop, orientation, regions, spotlights, outPoint, nothingToDraw])
  if (nothingToDraw) return null
  return (
    <canvas
      ref={canvasRef}
      className="preview-redactions"
      data-testid={testId}
      aria-hidden="true"
    />
  )
}

/**
 * The shape groups (#683) visible at the published sequence time, drawn on
 * one frame-sized canvas by the export's own routine (`drawShapeGroups`),
 * so the preview and every export draw the same pixels. It sits above the
 * overlay layers and below text (#681 §4): the overlays' z-index, later in
 * the DOM, with text's higher z-index above it. Rendered only while a group
 * is visible, so a shape-free preview is unchanged.
 */
function ShapeLayer({ groups, time }: { groups: readonly ShapeGroup[]; time: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const visible = activeShapeGroups(groups, time).length > 0
  useEffect(() => {
    const canvas = canvasRef.current
    if (!visible || canvas === null) return
    const paint = () => {
      // Unlaid-out (or jsdom) canvases have no box to draw into.
      if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return
      // Device pixels, so a thin border stays crisp; thickness is a
      // fraction of the shorter side, so the proportion is the export's.
      const scale = window.devicePixelRatio || 1
      const width = Math.round(canvas.clientWidth * scale)
      const height = Math.round(canvas.clientHeight * scale)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const context = canvas.getContext('2d')
      if (context === null) return
      context.clearRect(0, 0, width, height)
      drawShapeGroups(context, groups, time, width, height)
    }
    paint()
    // A resize while paused (the View ▾ layouts, a window drag) redraws at
    // the new size rather than leaving the old pixels stretched.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(paint)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [groups, time, visible])
  if (!visible) return null
  return (
    <canvas
      ref={canvasRef}
      className="preview-shapes"
      data-testid="preview-shapes"
      aria-hidden="true"
    />
  )
}

/**
 * The project's progress bar (#1292), drawn on one frame-sized canvas by
 * the export's own routine (`drawProgressBar`), so the Preview, Save frame
 * and every export draw the same bar — the ShapeLayer pattern. Mounted
 * after the shape layer at the same z-index, so it paints above the shapes
 * and below text, as the export stacks it. Rendered only while the project
 * has a bar, so a project without one previews exactly as before.
 */
function ProgressBarLayer({
  bar,
  markerTimes,
  time,
  total,
}: {
  bar: ProgressBar
  markerTimes: readonly number[]
  time: number
  total: number
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const paint = () => {
      // Unlaid-out (or jsdom) canvases have no box to draw into.
      if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return
      // Device pixels, so a thin bar stays crisp; its thickness is a
      // fraction of the frame's height, so the proportion is the export's.
      const scale = window.devicePixelRatio || 1
      const width = Math.round(canvas.clientWidth * scale)
      const height = Math.round(canvas.clientHeight * scale)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const context = canvas.getContext('2d')
      if (context === null) return
      context.clearRect(0, 0, width, height)
      drawProgressBar(context, bar, markerTimes, time, total, width, height)
    }
    paint()
    // A resize while paused redraws at the new size, as ShapeLayer does.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(paint)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [bar, markerTimes, time, total])
  return (
    <canvas
      ref={canvasRef}
      className="preview-shapes"
      data-testid="preview-progress-bar"
      aria-hidden="true"
    />
  )
}

/**
 * An overlay's outline (#791) in frame fractions: the visible picture —
 * `overlayPictureRect`, the rule the export draws the mask, border and
 * shadow on — given the source's probed dimensions and the frame. Before
 * the probe reports, it is the placed rectangle itself, which is also
 * what it equals whenever the picture fills its rectangle.
 */
function overlayOutline(
  overlay: VideoOverlay,
  dims: SourceDimensions | undefined,
  frame: { width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  const placed = { x: overlay.x, y: overlay.y, width: overlay.width, height: overlay.height }
  if (dims === undefined || frame.width <= 0 || frame.height <= 0) return placed
  const picture = overlayPictureRect(overlay, dims.width, dims.height, frame.width, frame.height)
  return {
    x: picture.x / frame.width,
    y: picture.y / frame.height,
    width: picture.width / frame.width,
    height: picture.height / frame.height,
  }
}

/**
 * `style` with a look's filter functions appended to its CSS `filter`,
 * after the colour adjustments, the order the export's canvas `filter`
 * uses. An empty string adds nothing, so an effect-free overlay keeps its
 * exact style object.
 */
function withLookFilter(style: CSSProperties | undefined, filter: string): CSSProperties | undefined {
  if (filter === '') return style
  const previous = style?.filter
  return { ...style, filter: previous === undefined || previous === 'none' ? filter : `${previous} ${filter}` }
}

/**
 * What an overlay's channel offset and slices (#872, step 3b) need to
 * reach its media element's own px: the frame's measured width and its
 * aspect, and the element's orientation and crop placement, the
 * transforms it applies after its filter. The crop is the identity until
 * the source is probed or when there is none.
 */
interface OverlayFilterMedia {
  framePx: number
  frameAspect: number
  orientation?: Orientation
  crop: { scale: number; translateX: number; translateY: number }
}

/**
 * How the preview draws a video or image overlay's picture effects (#872,
 * step 3a), the export's overlay path (`drawFrame`) in CSS:
 * - `filter`: the look's filter functions for the media element. Their
 *   card is the outline, so a blur's radius is a fraction of the outline's
 *   width, in the frame's `cqw` (the frame is the size container). It is
 *   divided by the overlay's zoom and by the crop's scale, the two
 *   transforms that magnify the element after its filter, so it reads as
 *   the export's blur of its already-placed draw. A channel offset
 *   (step 3b) is the outline's share in screen px, turned back through
 *   the zoom, the orientation and the crop by `previewChannelShift`, as
 *   an entry's is through its own. Slices' bands are a share of the
 *   outline too: `bandsWithin` re-expresses them as a share of the placed
 *   rectangle, the box the media element fills, and `previewSlices` takes
 *   them back through the same transforms. Both wait for the frame to be
 *   measured, as an entry's do. Pixelate writes nothing here: while the
 *   look pixelates, `OverlayPixelateLayer` draws the picture and the
 *   element is hidden (step 3b(ii)).
 * - `clipPath`: while a filter writes anything, the card is cut to what of
 *   the picture shows (the outline, or zoomed, the zoomed picture inside
 *   the rectangle), the export's `intersectRects(dest, placed)` clip. So a
 *   blur's spread never reaches the frame around the overlay. The caller
 *   uses a shape mask's clip-path instead when there is one, which already
 *   insets to the outline.
 * - `layersBox`: where the look's layers go, the outline in the card's own
 *   percentages, with `outlineAspect` for a texture's tile.
 * An effect-free look gives none of them, so the overlay renders as before.
 */
function overlayLookStyles(
  look: PictureLook,
  placed: { x: number; y: number; width: number; height: number },
  outline: { x: number; y: number; width: number; height: number },
  zoom: ZoomState,
  media: OverlayFilterMedia,
): { filter: string; clipPath?: string; layersBox?: CSSProperties; outlineAspect: number } {
  const { framePx, frameAspect, orientation, crop } = media
  const outlineAspect = outline.height > 0 ? frameAspect * (outline.width / outline.height) : 1
  const frameHeightPx = frameAspect > 0 ? framePx / frameAspect : 0
  const measured = framePx > 0 && frameHeightPx > 0 && typeof document !== 'undefined'
  const filter =
    look.filters.length === 0
      ? ''
      : pictureFilterFunctions(
          look.filters,
          outline.width * 100,
          'cqw',
          zoom.scale * crop.scale,
          (offset) =>
            measured
              ? channelOffsetFilterUrl(
                  document,
                  previewChannelShift((offset * outline.width * framePx) / zoom.scale, orientation, crop.scale),
                  screenDensity(),
                )
              : null,
          (bands) =>
            measured && placed.width > 0 && placed.height > 0
              ? slicesFilterUrl(
                  document,
                  previewSlices(bandsWithin(bands, outline, placed), {
                    frameWidth: placed.width * framePx,
                    frameHeight: placed.height * frameHeightPx,
                    zoom,
                    orientation,
                    crop,
                  }),
                  filterRasterDensity(zoom.scale, crop.scale),
                )
              : null,
        ).join(' ')
  const inCard = (rect: { x: number; y: number; width: number; height: number }) => ({
    left: ((rect.x - placed.x) / placed.width) * 100,
    top: ((rect.y - placed.y) / placed.height) * 100,
    width: (rect.width / placed.width) * 100,
    height: (rect.height / placed.height) * 100,
  })
  const usable = placed.width > 0 && placed.height > 0
  let clipPath: string | undefined
  if (filter !== '' && usable) {
    const visible = inCard(intersectRects(zoomRectWithin(outline, zoom, placed), placed))
    clipPath = `inset(${styleNumber(visible.top)}% ${styleNumber(100 - visible.left - visible.width)}% ${styleNumber(
      100 - visible.top - visible.height,
    )}% ${styleNumber(visible.left)}%)`
  }
  let layersBox: CSSProperties | undefined
  if (look.layers.length > 0 && usable) {
    const box = inCard(outline)
    layersBox = {
      left: `${styleNumber(box.left)}%`,
      top: `${styleNumber(box.top)}%`,
      width: `${styleNumber(box.width)}%`,
      height: `${styleNumber(box.height)}%`,
    }
  }
  return { filter, clipPath, layersBox, outlineAspect }
}

/**
 * An overlay's drop shadow (#698), drawn on a frame-sized canvas by the
 * export's own routine (`drawOverlayShadow`), so the preview and every
 * export cast the same shadow — the OverlayBorderLayer pattern. It is the
 * card's earliest sibling, so the border and the picture paint over it and
 * a later overlay covers it, exactly the export's order. Rendered only while
 * the overlay shows, so a shadow-free (or off-window) overlay adds nothing.
 */
function OverlayShadowLayer({
  overlay,
  testId,
}: {
  overlay: Pick<VideoOverlay, 'x' | 'y' | 'width' | 'height' | 'shapeMask' | 'border'> & {
    shadow: OverlayShadow
  }
  testId: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const silhouetteRef = useRef<HTMLCanvasElement | null>(null)
  const scratchRef = useRef<HTMLCanvasElement | null>(null)
  const { x, y, width: w, height: h, shapeMask, border, shadow } = overlay
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const paint = () => {
      // Unlaid-out (or jsdom) canvases have no box to draw into.
      if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return
      // Device pixels, as the border's layer; blur and offsets are fractions
      // of the shorter side, so the proportions are the export's.
      const scale = window.devicePixelRatio || 1
      const width = Math.round(canvas.clientWidth * scale)
      const height = Math.round(canvas.clientHeight * scale)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const buffers = [
        (silhouetteRef.current ??= document.createElement('canvas')),
        (scratchRef.current ??= document.createElement('canvas')),
      ]
      for (const buffer of buffers) {
        if (buffer.width !== width) buffer.width = width
        if (buffer.height !== height) buffer.height = height
      }
      const context = canvas.getContext('2d')
      const silhouetteContext = buffers[0].getContext('2d')
      const scratchContext = buffers[1].getContext('2d')
      if (context === null || silhouetteContext === null || scratchContext === null) return
      context.clearRect(0, 0, width, height)
      drawOverlayShadow(
        context,
        { canvas: buffers[0], context: silhouetteContext },
        { canvas: buffers[1], context: scratchContext },
        shadow,
        shapeMask,
        border,
        { x: x * width, y: y * height, width: w * width, height: h * height },
        width,
        height,
      )
    }
    paint()
    // A resize while paused redraws at the new size, as ShapeLayer does.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(paint)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [x, y, w, h, shapeMask, border, shadow])
  return (
    <canvas
      ref={canvasRef}
      className="preview-shapes"
      data-testid={testId}
      aria-hidden="true"
    />
  )
}

/**
 * An overlay's border (#697), drawn on a frame-sized canvas by the export's
 * own routine (`drawOverlayBorder`), so the preview and every export draw
 * the same band — the ShapeLayer pattern. It is rendered as the card's
 * previous sibling at the card's z-index, so the overlay's picture paints
 * over its inner edge and a later overlay covers it, exactly the export's
 * order. Rendered only while the overlay shows, so a border-free (or
 * off-window) overlay adds nothing.
 */
function OverlayBorderLayer({
  overlay,
  testId,
}: {
  overlay: Pick<VideoOverlay, 'x' | 'y' | 'width' | 'height' | 'shapeMask'> & {
    border: OverlayBorder
  }
  testId: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const scratchRef = useRef<HTMLCanvasElement | null>(null)
  const { x, y, width: w, height: h, shapeMask, border } = overlay
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const paint = () => {
      // Unlaid-out (or jsdom) canvases have no box to draw into.
      if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return
      // Device pixels, so a thin border stays crisp; the thickness is a
      // fraction of the shorter side, so the proportion is the export's.
      const scale = window.devicePixelRatio || 1
      const width = Math.round(canvas.clientWidth * scale)
      const height = Math.round(canvas.clientHeight * scale)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const scratch = (scratchRef.current ??= document.createElement('canvas'))
      if (scratch.width !== width) scratch.width = width
      if (scratch.height !== height) scratch.height = height
      const context = canvas.getContext('2d')
      const scratchContext = scratch.getContext('2d')
      if (context === null || scratchContext === null) return
      context.clearRect(0, 0, width, height)
      drawOverlayBorder(
        context,
        { canvas: scratch, context: scratchContext },
        border,
        shapeMask,
        { x: x * width, y: y * height, width: w * width, height: h * height },
        width,
        height,
      )
    }
    paint()
    // A resize while paused redraws at the new size, as ShapeLayer does.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(paint)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [x, y, w, h, shapeMask, border])
  return (
    <canvas
      ref={canvasRef}
      className="preview-shapes"
      data-testid={testId}
      aria-hidden="true"
    />
  )
}

/**
 * An entry's background-fill backdrop (#259), rendered as its layer card's
 * first child so the fitted media element paints above it and the bars the
 * fit leaves show it: a flat color as a plain div, blur as the sampled
 * canvas. Fill-free entries render nothing at all, keeping their cards'
 * DOM byte-identical (the #255 discipline). Inside the card, the backdrop
 * rides transitions and zooms with the entry — the backdrop is part of the
 * entry's rendered frame, exactly the export's compositing order (#260).
 */
function entryBackdrop(
  entry: TimelineEntry | undefined,
  sourceRef: RefObject<HTMLVideoElement | HTMLImageElement | null>,
  sourceTime = 0,
) {
  const fill = entry?.backgroundFill
  if (entry === undefined || fill === undefined) return null
  if (fill.kind === 'color') {
    return (
      <div
        className="preview-backfill"
        data-testid="preview-backfill-color"
        style={{ backgroundColor: fill.color }}
      />
    )
  }
  return (
    <BlurBackdrop
      sourceRef={sourceRef}
      crop={entry.crop}
      orientation={entry.orientation}
      regions={entry.redactions}
      sourceTime={sourceTime}
      outPoint={entry.outPoint}
    />
  )
}

/**
 * An overlay's zoom (#699) as a CSS transform on the box that fills its
 * card: each card fraction p lands at 0.5 + scale·(p − centre), the
 * mapping `zoomRectWithin` gives the export. With the origin at the box's
 * top-left, that is a scale followed by a translate of (0.5 − scale·centre)
 * of the box, whose own size is the card's. No style at all for the
 * identity zoom.
 */
function overlayZoomStyle(zoom: ZoomState): CSSProperties | undefined {
  if (zoom.scale === 1) return undefined
  const { scale, centerX, centerY } = zoom
  return {
    transformOrigin: '0 0',
    transform: `translate(${(0.5 - scale * centerX) * 100}%, ${(0.5 - scale * centerY) * 100}%) scale(${scale})`,
  }
}

/**
 * Composes an element's transition styles with its entry's zoom state (#64).
 * The element box is the frame (it fills the stage), so the transform maps a
 * frame fraction p to 0.5 + scale·(p − centre): the visible region
 * centre ± 1/(2·scale) lands exactly on the frame edges. Uniform scale on
 * both axes preserves the aspect ratio by construction, and the reducer's
 * centre clamp keeps the region inside the frame, so nothing beyond a frame
 * edge is ever pulled into view. The clip-path pre-cuts the element to that
 * same region — the piece the transform maps onto the (possibly
 * slide-translated) frame card — so a zoomed element, backing included
 * (#74), never paints outside where its unzoomed card would be, and a
 * zoomed slide still covers exactly its slice of the stage. The identity
 * zoom returns the transition styles untouched, transform format included.
 *
 * `frameClip` is a wipe's reveal rectangle (#181), in the card's own
 * space. Unzoomed it becomes the element's clip-path directly; zoomed it is
 * mapped through the inverse zoom into the element's pre-transform space
 * and intersected with the zoom's own visible region, so one inset carries
 * both cuts — the canvas export nests its two clips the same way.
 *
 * `frameEllipse` is an iris's reveal ellipse (#181), likewise in the card's
 * own space: it becomes a hard-edged radial-gradient mask on the element
 * (mask and clip-path intersect, exactly as the export's nested clips do),
 * mapped through the same inverse zoom when the incoming entry is zoomed.
 */
function withZoom(
  style: CSSProperties | undefined,
  zoom: ZoomState,
  frameClip: TransitionClipRect | null = null,
  frameEllipse: TransitionEllipse | null = null,
  framePolygons: readonly (readonly TransitionPoint[])[] | null = null,
): CSSProperties | undefined {
  if (zoom.scale === 1 && frameClip === null && frameEllipse === null && framePolygons === null) {
    return style
  }
  const { scale, centerX, centerY } = zoom
  const half = 1 / (2 * scale)
  const pct = (value: number) => `${value * 100}%`
  let maskStyle: CSSProperties = {}
  if (frameEllipse !== null) {
    const { radiusFraction, invert } = frameEllipse
    if (radiusFraction === 0 && !invert) {
      // A zero-radius reveal shows nothing; a degenerate zero-size gradient
      // is UB across browsers, so hide the element outright instead.
      maskStyle = { visibility: 'hidden' }
    } else if (radiusFraction === 0 && invert) {
      // A zero-radius hole hides nothing — no mask at all.
    } else {
      // The ellipse is centred on the card (frame fraction 0.5), radii a
      // fraction of each frame dimension; in the element's pre-transform
      // space the inverse zoom moves the centre to the zoom's own centre and
      // divides the radii by the scale. Radial-gradient percentages resolve
      // the horizontal radius against the element width and the vertical one
      // against its height — the same axes the export's canvas ellipse uses.
      const rx = (radiusFraction / scale) * 100
      const ry = (radiusFraction / scale) * 100
      const at = `at ${pct(centerX)} ${pct(centerY)}`
      const stops = invert ? 'transparent 100%, #000 100%' : '#000 100%, transparent 100%'
      const mask = `radial-gradient(ellipse ${rx}% ${ry}% ${at}, ${stops})`
      maskStyle = { maskImage: mask, WebkitMaskImage: mask }
    }
  }
  if (framePolygons !== null) {
    // A pattern reveal (#857): the polygons, in frame fractions and wound
    // alike (`windRevealPolygons`), drawn as one SVG path filled under the
    // non-zero rule — the export's canvas clip fills the same path the same
    // way — and used as the element's mask. Each frame-fraction point maps
    // through the inverse zoom to the element's pre-transform space, as the
    // ellipse's centre and radii do above; the SVG's unit viewBox stretched
    // over the element (preserveAspectRatio none) makes those fractions its
    // coordinates directly. An empty path is a fully transparent mask, so a
    // zero-area reveal hides the card, as it must at progress 0.
    const round = (value: number) => Number(value.toFixed(5))
    const path = framePolygons
      .filter((polygon) => polygon.length > 0)
      .map(
        (polygon) =>
          `M${polygon
            .map(
              (point) =>
                `${round(centerX + (point.x - 0.5) / scale)} ${round(centerY + (point.y - 0.5) / scale)}`,
            )
            .join('L')}Z`,
      )
      .join('')
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" preserveAspectRatio="none">` +
      `<path fill="#000" fill-rule="nonzero" d="${path}"/></svg>`
    const polygonMask = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
    // A card with an ellipse as well paints only where both allow — the
    // export intersects its successive clips the same way. No registered
    // transition sets both today.
    const ellipseMask = maskStyle.maskImage
    maskStyle =
      maskStyle.visibility === 'hidden'
        ? maskStyle
        : {
            maskImage: ellipseMask === undefined ? polygonMask : `${polygonMask}, ${ellipseMask}`,
            WebkitMaskImage:
              ellipseMask === undefined ? polygonMask : `${polygonMask}, ${ellipseMask}`,
            maskSize: '100% 100%',
            maskRepeat: 'no-repeat',
            ...(ellipseMask === undefined ? {} : { maskComposite: 'intersect' }),
          }
  }
  // The zoom's visible region in the element's pre-transform space; the
  // identity zoom sees the whole element.
  let x0 = centerX - half
  let x1 = centerX + half
  let y0 = centerY - half
  let y1 = centerY + half
  if (frameClip !== null) {
    // Map the card-space rectangle through the inverse zoom (frame fraction
    // q lands at centre + (q − 0.5) / scale) and intersect. A degenerate
    // (zero-area) result clips the element away entirely — progress 0 of a
    // wipe shows nothing of the incoming card.
    const inverseX = (q: number) => centerX + (q - 0.5) / scale
    const inverseY = (q: number) => centerY + (q - 0.5) / scale
    x0 = Math.max(x0, inverseX(frameClip.x))
    x1 = Math.min(x1, inverseX(frameClip.x + frameClip.width))
    y0 = Math.max(y0, inverseY(frameClip.y))
    y1 = Math.min(y1, inverseY(frameClip.y + frameClip.height))
    x1 = Math.max(x0, x1)
    y1 = Math.max(y0, y1)
  }
  const clipPath = `inset(${pct(y0)} ${pct(1 - x1)} ${pct(1 - y1)} ${pct(x0)})`
  if (zoom.scale === 1) return { ...style, clipPath, ...maskStyle }
  return {
    ...style,
    transform: [
      ...(style?.transform ? [style.transform] : []),
      `scale(${scale})`,
      `translate(${pct(0.5 - centerX)}, ${pct(0.5 - centerY)})`,
    ].join(' '),
    clipPath,
    ...maskStyle,
  }
}

/**
 * View ▾: Full screen (#958). Until #1103 the menu also held the panel's
 * layouts, Default / Expanded / Fit to width (#128, #667); the panel layout
 * replaced them, since dragging the preview panel's borders is how its
 * picture gets bigger now. `refusal` disables the item and says why
 * (`fullScreenRefusal`).
 */
function viewItems(onFullScreen: () => void, refusal: string | null): MenuItem[] {
  return [
    {
      kind: 'action',
      label: 'Full screen',
      shortcut: 'F',
      onSelect: onFullScreen,
      disabled: refusal !== null,
      ...(refusal === null ? {} : { title: refusal }),
    },
  ]
}

/**
 * Plays the timeline sequence — each entry from its in-point to its
 * out-point, in order — through two stacked <video> elements. Outside a
 * transition only the primary element is visible and plays the current
 * entry, src-switching at hard cuts exactly as before. Inside a transition
 * overlap (#42) the secondary element plays the incoming entry on top of the
 * still-playing outgoing one, styled by the transition's progress; when the
 * outgoing entry ends the elements swap roles, so the incoming clip never
 * has to be re-cued at the handover.
 *
 * Still entries (#140) render as an <img> in the same stacked slots, styled
 * by the same transition/zoom mapping; having no element clock, a fronting
 * still is timed by a wall clock the rAF loop advances while playing.
 */
export function PreviewPlayer({
  timeline,
  onSplit,
  onTrimEntry,
  onCutRange,
  onFreezeFrame,
  stepSeconds,
  largeStepSeconds,
  markIn = null,
  markOut = null,
  playheadRef,
  seekPreviewRef,
  pauseRef,
  onFrameSize,
  onMarkIn,
  onMarkOut,
  onClearMarks,
  sourceClip = null,
  onExitSourcePreview,
  onAddSourceToTimeline,
  onAddSourceAsOverlay,
  onAddMarker,
  onRenameMarker,
  onMoveMarker,
  onRemoveMarker,
  onShortcutHelp,
  onOpenGuide,
}: PreviewPlayerProps) {
  // Text resolves its font through the registry (#859), which a plugin
  // changes at runtime: re-render so a font that arrives or leaves (to the
  // fallback stack) shows without waiting for the next seek.
  useSyncExternalStore(fontRegistry.subscribe, () => fontRegistry.version)
  // Picture effects draw through their registry too (#862): enabling or
  // disabling Visual effects shows or drops them at once, not on the next
  // seek. Without this the picture kept a disabled plugin's vignette until
  // the playhead moved.
  useSyncExternalStore(pictureEffectRegistry.subscribe, () => pictureEffectRegistry.version)
  const videoARef = useRef<HTMLVideoElement>(null)
  const videoBRef = useRef<HTMLVideoElement>(null)
  // The still layers' <img> elements (#140) — what a blur backdrop (#259)
  // samples when a still fronts (or transitions into) the sequence.
  const stillImageRef = useRef<HTMLImageElement>(null)
  const stillIncomingImageRef = useRef<HTMLImageElement>(null)
  const frameRef = useRef(0)
  // The entry index the primary element is currently cued to. The ref is for
  // the rAF loop, which reads and writes it between renders; the state mirror
  // is what the render fronts, so an entry the player has already left is
  // never painted again even while the published sequence time still trails
  // inside the overlap it just finished (#318 — the same clock drift #61
  // fixed on the incoming side).
  const indexRef = useRef(0)
  const [playedIndex, setPlayedIndex] = useState(0)
  // A still entry has no element clock (#140): while one fronts the
  // sequence, this wall clock stands in for `video.currentTime`, advanced
  // by the rAF loop only while playing (so pausing freezes it for free).
  const stillClockRef = useRef<{ sourceTime: number; lastNow: number } | null>(null)
  // An active pause plateau on the fronting entry (#141): the element is
  // paused on the frozen instant (`at`, relative to the entry's in-point)
  // while this wall clock — the still clock's pattern — advances the
  // sequence's output position from `outputNow` to `outputEnd` (output
  // seconds into the entry). Advanced only while playing, so pausing the
  // preview freezes the hold too.
  const holdRef = useRef<{ at: number; outputEnd: number; outputNow: number; lastNow: number } | null>(
    null,
  )
  // The fronting video entry's last observed source position relative to its
  // in-point, for detecting that the element's clock crossed a pause instant
  // between frames (#141). Reset on every cue.
  const lastRelSourceRef = useRef(0)
  /**
   * Where a transition handed over to the clip that is on, in output seconds
   * into it, until that clip has got there (#1553). Its element may stand up to
   * `VIDEO_DRIFT_EPSILON` behind, and further where its file is slow to seek,
   * and is the sequence's clock from there on. Read as it is, the playhead and
   * everything placed on the timeline went back by as much. So they stand, as
   * in an export (#1525), and the clip plays on. `quiet` is for a clip further
   * behind than the sound beside it may stray: that stands too, or it would be
   * sought back and heard twice.
   */
  const handedOverRef = useRef<{ into: number; quiet: boolean } | null>(null)
  // Which element is primary: a ref for the rAF loop, mirrored into state so
  // the render can assign roles (testids, stacking, transition styles).
  const primaryIsARef = useRef(true)
  const [primaryIsA, setPrimaryIsA] = useState(true)
  // Outgoing-entry index the secondary element is engaged for, or null while
  // it is idle. Prevents re-cueing the incoming clip on every overlap frame.
  // The ref is for the rAF loop; the state mirror is what the render keys
  // the overlay on, so a role swap hides the outgoing element immediately
  // even while the published sequence time still trails inside the overlap
  // (#61 — element clocks drift, so that happens routinely at handover).
  // For an incoming video the mirror follows only once the element has a
  // picture of that clip on (#1541), so until then the outgoing clip is drawn
  // alone. `arrivedRef` is the entry that has, for the engagement there is.
  const engagedForRef = useRef<number | null>(null)
  const [engagedFor, setEngagedFor] = useState<number | null>(null)
  const arrivedRef = useRef<string | null>(null)
  /** Calls off the wait for that picture. */
  const arrivalRef = useRef<(() => void) | null>(null)
  // Loop's wrap target, cued paused in the idle secondary element (#585):
  // the sequence time it stands for and what the swap at the wrap needs to
  // take over from there. Null while nothing is cued.
  const loopCueRef = useRef<LoopCue | null>(null)
  // The cue each video element is still waiting to apply on loadedmetadata
  // (cueElement). At most one per element: a newer cue removes it (#607).
  const pendingCueRef = useRef(new WeakMap<HTMLVideoElement, () => void>())
  // The clips whose pictures each video element can have on: the one it was
  // cued to last, and before it any with redactions whose picture may still
  // be there, since a seek takes as long as it takes (#1565, `cueClip`). The
  // render draws the redactions of all of them over the primary element.
  const clipsOnRef = useRef<ClipsOn>({ a: [], b: [] })
  const [clipsOn, setClipsOn] = useState<ClipsOn>(clipsOnRef.current)
  /** Calls off each element's wait for its clip's own picture. */
  const clipWaitRef = useRef<{ a?: () => void; b?: () => void }>({})
  const [playing, setPlaying] = useState(false)
  // A Preview opened again starts where the playhead stands (#1268): the
  // playhead outlives a closed Preview panel, and the Timeline's ruler moves
  // it meanwhile. Read once, on mount; from then on this component owns it.
  const [startTime] = useState(() => clampToSequence(playheadRef?.current ?? 0, totalDuration(timeline)))
  const [sequenceTime, setSequenceTime] = useState(startTime)
  /** Q's trim, waiting for the trimmed timeline to land the playhead (#754). */
  const trimLandingRef = useRef<PlayheadTrim | null>(null)
  // A layout effect, so a subscriber to the playhead (the graphical
  // Timeline, #1138) re-renders before this render is painted, and its
  // playhead line and this readout show the same time.
  useLayoutEffect(() => {
    if (playheadRef !== undefined) playheadRef.current = sequenceTime
  }, [playheadRef, sequenceTime])
  // The keyboard-shortcut cheat sheet (#203), opened with `?`.
  const [helpOpen, setHelpOpen] = useState(false)
  // Chapter markers (#487): which marker's inline name field is open, or
  // null. Resolved against the timeline on every render, so a marker that
  // is undone or removed while its field is up simply takes the field with
  // it; the id is all that is stored.
  const [namingMarkerId, setNamingMarkerId] = useState<string | null>(null)
  // Save frame (#237): one snapshot at a time; a failure reports where the
  // transport lives rather than failing silently.
  const [savingFrame, setSavingFrame] = useState(false)
  const [saveFrameError, setSaveFrameError] = useState<string | null>(null)
  // Freeze frame (#379): same one-at-a-time and error discipline as Save
  // frame. The placement is no longer state (#417): Frame ▾ offers one item
  // per placement, so the item picked *is* the choice for that freeze.
  const [freezing, setFreezing] = useState(false)
  const [freezeError, setFreezeError] = useState<string | null>(null)
  // The snap tick (#391): where a committed seek just snapped onto a
  // boundary, or null while nothing recent snapped. Transient by a timeout —
  // a flash that says "the landing was adjusted", not a persistent marker.
  const [snapTick, setSnapTick] = useState<number | null>(null)
  const snapTickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // A release that snapped holds the slider for the rest of its gesture
  // (#598): Firefox ends a range press or drag with one more `input` and
  // `change` carrying its own pointer value, after `pointerup`, which would
  // otherwise seek straight back off the cut the snap just landed on. Set
  // by the snap; cleared by the gesture's `click`, the next press or key,
  // or SNAP_HOLD_MS as a fallback for a release that ends off the slider.
  const snapHold = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Intrinsic dimensions per source URL, probed off-DOM as sources join the
  // sequence, feeding the shared output-frame rule (frameSize.ts, #176) that
  // shapes the preview frame. Sources still probing simply don't contribute
  // yet (the frame settles as metadata arrives — in-memory blob metadata, so
  // effectively immediately).
  const [sourceDims, setSourceDims] = useState<ReadonlyMap<string, SourceDimensions>>(
    () => new Map(),
  )

  const total = totalDuration(timeline)
  const markers = markersOf(timeline)
  // The progress bar's tick times (#1292): a stable list while the markers
  // are unchanged, so the bar's canvas repaints on time, not every render.
  const storedMarkers = timeline.markers
  const progressBarMarkerTimes = useMemo(
    () => (storedMarkers ?? []).map((marker) => marker.time),
    [storedMarkers],
  )
  const namingMarker =
    namingMarkerId === null ? null : (markers.find((marker) => marker.id === namingMarkerId) ?? null)
  // Frame ▾'s item and the M key (#487) share this: a new marker at the
  // clamped playhead with the default name, and its name field opened —
  // or, where a marker already sits on this instant, that marker's field,
  // since a second tick at one time would be one tick with two names.
  const addMarkerAtPlayhead = useCallback(() => {
    if (onAddMarker === undefined || timeline.entries.length === 0) return
    const at = markerTime(Math.min(sequenceTime, total))
    const existing = markerAt(timeline, at)
    if (existing !== null) {
      setNamingMarkerId(existing.id)
      return
    }
    const marker: ChapterMarker = { id: crypto.randomUUID(), time: at, name: nextMarkerName(timeline) }
    onAddMarker(marker)
    setNamingMarkerId(marker.id)
  }, [onAddMarker, timeline, sequenceTime, total])
  // The marked export range's visible span (#385): the shared rule
  // (markedExportRange) that also decides what the export modal offers, so
  // the highlight and the offered range can never disagree — and, since
  // #459, the span Loop repeats, so the loop and the highlight agree too.
  const markedSpan = markedExportRange(markIn, markOut, total)
  // Cut out marked range (#823): enabled exactly where the reducer would
  // carry the cut out — the one rule both read (`rangeCutPlanFor`) — so the
  // item is never live on a range the cut would refuse.
  const canCutRange =
    onCutRange !== undefined &&
    markedSpan !== null &&
    rangeCutPlanFor(timeline, markedSpan.start, markedSpan.end) !== null
  // Where the playhead lands after a cut: the join, once the cut timeline
  // arrives. `total` is the length that timeline will have, so an edit that
  // is not this cut (the cut refused, say) consumes the landing unused.
  const cutLandingRef = useRef<{ time: number; total: number } | null>(null)
  // The ripple's confirmation (#824): open while it asks, holding the range
  // and the one line it states.
  const [pendingCut, setPendingCut] = useState<{ from: number; to: number; summary: string } | null>(
    null,
  )
  const performCut = useCallback(
    (from: number, to: number) => {
      if (onCutRange === undefined) return
      if (rangeCutPlanFor(timeline, from, to) === null) return
      cutLandingRef.current = { time: from, total: total - (to - from) }
      onCutRange(from, to)
    },
    [total, timeline, onCutRange],
  )
  const cutMarkedRange = useCallback(() => {
    const span = markedExportRange(markIn, markOut, total)
    if (span === null || onCutRange === undefined) return
    if (rangeCutPlanFor(timeline, span.start, span.end) === null) return
    // When the cut would also move, shorten or remove anything placed in
    // sequence time, it asks first and says what (#824). The counts come
    // from the ripple the reducer applies, so they are what the cut does.
    const summary = rippleSummary(
      rangeCutRipple(timeline, span.start, span.end),
      span.end - span.start,
    )
    if (summary !== null) {
      setPendingCut({ from: span.start, to: span.end, summary })
      return
    }
    performCut(span.start, span.end)
  }, [markIn, markOut, total, timeline, onCutRange, performCut])
  // Loop (#459): plays the marked span on repeat, or the whole sequence
  // without one. Session-only like the marks, and the player's own state —
  // nothing else reads it, so it does not climb to App the way the marks
  // did for the export modal. The rAF tick is a closure over the render that
  // started playback, so it reads the live values through refs, as it does
  // for everything else that can change under it.
  const [loop, setLoop] = useState(false)
  const loopRef = useRef(false)
  loopRef.current = loop
  const loopSpanRef = useRef<LoopSpan>(null)
  loopSpanRef.current = markedSpan
  // Review speed (#522, the approved suggestion #515): how fast the preview
  // plays, multiplied into whatever rate the timeline's own effects already
  // give a clip. Session-only exactly as Loop and the marks are — not in the
  // project, the autosave, the settings or any export — and the player's own
  // state for the same reason: nothing outside reads it. The tick and the
  // sync callbacks read it through a ref, so changing the rate never
  // re-creates them and interrupts playback.
  const [reviewRate, setReviewRate] = useState<ReviewRate>(DEFAULT_REVIEW_RATE)
  const reviewRateRef = useRef<number>(DEFAULT_REVIEW_RATE)
  reviewRateRef.current = reviewRate
  // seek() is defined below the tick and re-created as `playing` changes;
  // the tick wraps through whichever is current.
  const seekRef = useRef<(time: number) => void>(() => {})
  const empty = timeline.entries.length === 0
  // Whether a library clip is being auditioned in place of the sequence (#403).
  const sourceMode = sourceClip !== null

  // Full screen (#958): the stage alone, through the browser's Fullscreen
  // API. The stage holds only the frame, so the transport, the seek bar and
  // the panel header stay behind; the frame's own fit-inside rule, against
  // the stage's container size, letterboxes the picture on the screen. The
  // state follows the document's, because Esc leaves full screen without
  // asking the app.
  const stageRef = useRef<HTMLDivElement>(null)
  const [fullScreen, setFullScreen] = useState(false)
  useEffect(() => {
    const onChange = () =>
      setFullScreen(stageRef.current !== null && document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  // The keys follow the picture: entered from View ▾, the focus would
  // return to its trigger, a button, which keeps Space and the letters to
  // itself (targetClaimsKeys) — so Space would not play. The stage takes
  // the focus instead while it is full screen.
  useEffect(() => {
    if (fullScreen) stageRef.current?.focus({ preventScroll: true })
  }, [fullScreen])
  const fullScreenBlocked = fullScreenRefusal({
    enabled: typeof document !== 'undefined' && document.fullscreenEnabled === true,
    empty,
    sourceMode,
  })
  const toggleFullScreen = useCallback(() => {
    const stage = stageRef.current
    if (stage !== null && document.fullscreenElement === stage) {
      void document.exitFullscreen().catch(noop)
      return
    }
    if (fullScreenBlocked !== null || stage === null) return
    // A refusal leaves everything as it was: no state changed before it.
    void stage.requestFullscreen().catch(noop)
  }, [fullScreenBlocked])
  // The frame's width in CSS px (#870): a channel offset's SVG filter
  // shifts in px, which the frame's cq units that size a blur cannot give.
  // Measured as laid out, so a layout change or a resize re-measures it.
  const [frameElement, setFrameElement] = useState<HTMLDivElement | null>(null)
  const [framePx, setFramePx] = useState(0)
  useEffect(() => {
    if (frameElement === null) return
    const measure = () => setFramePx(frameElement.getBoundingClientRect().width)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(frameElement)
    return () => observer.disconnect()
  }, [frameElement])
  const audioTracks = audioTracksOf(timeline)
  // One <audio> element per track, keyed by track id (#103). A ref map, not
  // state: the rAF loop reads it every frame.
  const audioRefs = useRef(new Map<string, HTMLAudioElement | null>())
  const videoOverlays = videoOverlaysOf(timeline)
  // One <video> element per overlay layer (#145), keyed by overlay id —
  // rendered inside the stage at its rectangle, synced like an audio track.
  const overlayRefs = useRef(new Map<string, HTMLVideoElement | null>())
  /** The overlays' elements whose sound another one carries (`previewTwinRoute`). */
  const twinnedRef = useRef(new Set<HTMLVideoElement>())
  /** How often an overlay was given a new element, by its id. */
  const [overlayRemounts, setOverlayRemounts] = useState<ReadonlyMap<string, number>>(new Map())
  /**
   * A stable ref object per overlay for its *media* element of either kind
   * (#492) — `overlayRefs` above holds video elements only, because it
   * exists to drive playback, and a still overlay has nothing to drive.
   * `RegionOverlay` needs whichever element is showing, so it gets its
   * own map, created lazily and kept for the overlay's lifetime so the
   * canvas's effect does not re-subscribe on every render.
   */
  const overlayMediaRefs = useRef(new Map<string, RefObject<HTMLVideoElement | HTMLImageElement | null>>())
  const overlayMediaRef = (id: string) => {
    const existing = overlayMediaRefs.current.get(id)
    if (existing !== undefined) return existing
    const created: RefObject<HTMLVideoElement | HTMLImageElement | null> = { current: null }
    overlayMediaRefs.current.set(id, created)
    return created
  }
  // Duck windows (#241) and the end fades' sound (#1234), resolved once per
  // timeline change: every gain assignment below multiplies in the shared
  // mix factor, exactly as the export mix does, so the two renders duck and
  // fade identically.
  const mixing = useMemo(() => mixFactors(timeline), [timeline])

  const primaryVideo = () => (primaryIsARef.current ? videoARef.current : videoBRef.current)
  const secondaryVideo = () => (primaryIsARef.current ? videoBRef.current : videoARef.current)

  /**
   * The rate to hand a media element: the rate the timeline itself asks for
   * at that instant, times the review rate (#522). Every `playbackRate` this
   * component assigns goes through it — including the literal 1s for an
   * un-remapped element and for the audio tracks and video overlays, which
   * are the ones a rate applied site by site forgets.
   */
  const playedRate = useCallback((base = 1) => base * reviewRateRef.current, [])

  /**
   * Aligns every audio track element with a sequence position (#103): a
   * track whose window covers the position plays from the matching source
   * time while `running`, and is paused otherwise. Its volume is set to the
   * track's effective gain at that position on every call — the rAF loop
   * calls this each frame, which is what renders fades as continuous ramps
   * (#104). Elements are re-cued exactly when they start; while running they
   * keep their own clock unless it drifts audibly. Each element keeps a
   * single source for the track's lifetime (src set in the render), so
   * cueing is only ever a seek — never the video elements' src-switch dance.
   */
  const waitFromRef = useRef<number | null>(null)
  const syncAudioTracks = useCallback(
    (sequenceTime: number, running: boolean) => {
      for (const track of audioTracks) {
        const element = audioRefs.current.get(track.id)
        if (!element) continue
        const { shouldPlay, sourceTime } = audioTrackPlaybackAt(track, sequenceTime)
        playGain(
          element,
          audioTrackGainAt(track, sequenceTime) * trackMixFactorAt(track, mixing, sequenceTime),
          track.cleanUpHz,
          previewOwnFileRoute,
        )
        // A track plays at its natural rate times the review rate (#522).
        // Without this the position it is corrected towards would advance
        // faster than the element does and the drift test below would fire
        // every frame — a track re-seeking continuously, which stutters
        // rather than merely drifting. Set even while paused, so resuming
        // starts at the right speed.
        const rate = playedRate()
        if (element.playbackRate !== rate && (element as unknown as { nudging?: boolean }).nudging !== true) element.playbackRate = rate
        // The tolerance is a wall-clock one, so in source seconds it scales
        // with the rate: the same sampling jitter between two frames is
        // twice as many seconds of source at 2×.
        const drift = AUDIO_DRIFT_EPSILON * rate
        const waits = (window as unknown as { probe?: { wait?: boolean } }).probe?.wait === true && element.paused && shouldPlay && running &&
          Math.abs(element.currentTime - sourceTime) <= 0.05 && (primaryVideo()?.seeking === true || waitFromRef.current === sequenceTime)
        if (waits) continue
        if (shouldPlay && running) {
          if (element.paused) {
            if (!(Math.abs(element.currentTime - sourceTime) <= ((window as unknown as { probe?: { track?: number; overlay?: number } }).probe?.track ?? -1))) cueInStep(element, sourceTime)
            // play() rejects (AbortError) when interrupted by pause — an
            // expected outcome, matching the video elements.
            element.play().catch(() => {})
          } else {
            const probe = (window as unknown as { probe?: { nudge?: number } }).probe
            if (probe?.nudge !== undefined) {
              const store = element as unknown as { offs?: number[]; nudging?: boolean }
              const offs = (store.offs ??= [])
              offs.push((element.currentTime - sourceTime) / rate)
              if (offs.length > 15) offs.shift()
              if (offs.length === 15) {
                const off = [...offs].sort((a, b) => a - b)[7]
                store.nudging = Math.abs(off) > (store.nudging === true ? 0.015 : 0.04)
                const to = store.nudging ? rate * (1 - Math.sign(off) * probe.nudge) : rate
                if (element.playbackRate !== to) element.playbackRate = to
              }
            }
            keepInStep(element, sourceTime, drift, rate)
          }
        } else {
          ;(element as unknown as { offs?: number[] }).offs = []
          leaveStep(element)
          if (!element.paused) element.pause()
          // Keep the paused element cued to the position (its in-point while
          // the position is before the window) so resuming starts aligned.
          if (Math.abs(element.currentTime - sourceTime) > ((window as unknown as { probe?: { track?: number; overlay?: number } }).probe?.track ?? drift)) {
            element.currentTime = sourceTime
          }
        }
      }
    },
    [audioTracks, mixing, playedRate],
  )

  const pauseAudioTracks = useCallback(() => {
    for (const element of audioRefs.current.values()) {
      if (element && !element.paused) element.pause()
    }
  }, [])

  /**
   * Aligns every overlay video layer's element with a sequence position
   * (#145), exactly as syncAudioTracks aligns the audio tracks — the same
   * window math (offset + length, half-open; `videoOverlayPlaybackAt`, the
   * remap-aware twin of `audioTrackPlaybackAt`, #700) and the same drift
   * tolerance. Inside an overlay's speed segment the element plays at the
   * segment's factor times the review rate, as a remapped entry does; on a
   * pause plateau it is paused on the frozen instant. Volume is the overlay's
   * own volume × mute × fade envelope (`videoOverlayGainAt`, #220), set
   * every call — the rAF loop calls this each frame, which is what renders
   * fades as continuous ramps, as for the audio tracks. Each element keeps
   * a single source for the overlay's lifetime (src set in the render), so
   * cueing is only ever a seek.
   */
  const syncVideoOverlays = useCallback(
    (sequenceTime: number, running: boolean) => {
      for (const overlay of videoOverlays) {
        // A still overlay (#294) has no media element to drive: it is
        // soundless and renders declaratively from the published time.
        if (isImageOverlay(overlay)) continue
        const element = overlayRefs.current.get(overlay.id)
        if (!element) continue
        const playback = videoOverlayPlaybackAt(overlay, sequenceTime)
        const sourceTime = insideEnd(playback.sourceTime, overlay)
        // A pause plateau (#700) holds the frame: the element stays paused
        // on it, exactly as outside the window.
        const shouldPlay = playback.shouldPlay && !playback.holding
        playGain(
          element,
          videoOverlayGainAt(overlay, sequenceTime) * mixFactorAt(mixing, sequenceTime),
          overlay.cleanUpHz,
          takesTwin(overlay) ? previewTwinRoute : previewOwnFileRoute,
        )
        // The review rate and its rate-relative tolerance, for the same
        // reason as the audio tracks above (#522) — this function is their
        // twin, down to sharing the epsilon, so an overlay left at 1× would
        // drift against the picture it sits on. The overlay's own speed
        // segment (#700) multiplies in, as `rateAtSourceTime` does for a
        // remapped entry.
        const rate = playedRate(shouldPlay ? playback.rate : 1)
        changeRate(element, rate)
        // A pause shows one frame, so the element is cued to it exactly: the
        // overlay's own Pause, and the paused Preview, where the overlay
        // follows the playhead by any step, as the clip under it does (#1491).
        const drift = playback.holding || !running ? HOLD_SEEK_EPSILON : AUDIO_DRIFT_EPSILON * rate
        if (shouldPlay && running) {
          if (element.paused) {
            if (!(Math.abs(element.currentTime - sourceTime) <= ((window as unknown as { probe?: { track?: number; overlay?: number } }).probe?.overlay ?? -1))) cueInStep(element, sourceTime)
            // play() rejects (AbortError) when interrupted by pause — an
            // expected outcome, matching the other media elements.
            element.play().catch(() => {})
          } else {
            keepInStep(element, sourceTime, drift, rate)
          }
        } else {
          standOverlay(overlay, element, sourceTime, drift)
        }
        // After all of the above, which it follows.
        const twin = previewTwinOf(element)
        if (twin !== undefined) {
          twinnedRef.current.add(element)
          syncAudioTwin(element, twin)
        }
      }
    },
    [videoOverlays, mixing, playedRate],
  )

  /**
   * Has every overlay that is on at a sequence position show its frame there,
   * paused, as the sync above does for a seek. Its sound is left to that:
   * nothing is heard before the next play. The same function until the next
   * edit, as the effect that calls it needs: without an overlay,
   * `videoOverlays` is new each time.
   *
   * One that is not on is left alone. Cued to its start while it is hidden, it
   * begins to play in Firefox with a picture from later in its file, before a
   * redaction that starts there is on. With all of them cued here, every play
   * of a project just opened showed one (#1640).
   */
  const cueVideoOverlays = useCallback(
    (sequenceTime: number) => {
      for (const overlay of videoOverlaysOf(timeline)) {
        const element = overlayRefs.current.get(overlay.id)
        if (isImageOverlay(overlay) || !element) continue
        const { shouldPlay, sourceTime } = videoOverlayPlaybackAt(overlay, sequenceTime)
        if (!shouldPlay) continue
        standOverlay(overlay, element, insideEnd(sourceTime, overlay), HOLD_SEEK_EPSILON)
        const twin = previewTwinOf(element)
        if (twin !== undefined) syncAudioTwin(element, twin)
      }
    },
    [timeline],
  )

  const pauseVideoOverlays = useCallback(() => {
    for (const element of overlayRefs.current.values()) {
      if (!element) continue
      if (!element.paused) element.pause()
      previewTwinOf(element)?.pause()
    }
  }, [])

  /**
   * An overlay that was raised or cleaned up before it got its speed segment
   * is in the audio graph already, and a media element never leaves one. So it
   * gets a new element, which takes a twin (#1549). Its layers go with it,
   * since they hold on to the element that they draw from.
   */
  useEffect(() => {
    const routed = videoOverlays.filter((overlay) => {
      const element = overlayRefs.current.get(overlay.id)
      return takesTwin(overlay) && element != null && boostOf(element) !== undefined && previewTwinOf(element) === undefined
    })
    if (routed.length === 0) return
    setOverlayRemounts((counts) => {
      const next = new Map(counts)
      for (const { id } of routed) next.set(id, (counts.get(id) ?? 0) + 1)
      return next
    })
  }, [videoOverlays])
  // A new element starts at the file's first picture, so it is cued.
  useEffect(() => {
    if (overlayRemounts.size > 0) syncVideoOverlays(sequenceTimeRef.current, false)
    // Only as elements are new: an edit cues nothing else.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayRemounts])
  // The twin of an overlay that is gone would play on.
  useEffect(() => {
    const twinned = twinnedRef.current
    for (const element of twinned) {
      if (element.isConnected) continue
      releasePreviewTwin(element)
      twinned.delete(element)
    }
  }, [videoOverlays, overlayRemounts])
  useEffect(() => {
    const twinned = twinnedRef.current
    return () => {
      for (const element of twinned) releasePreviewTwin(element)
      twinned.clear()
    }
  }, [])

  /** Single writer for the engagement, keeping the ref and its state mirror in step. An incoming video goes through `engageVideo`. */
  const setEngaged = useCallback((value: number | null) => {
    // An engaged overlap cues the secondary element to its incoming entry,
    // so whatever Loop had cued there is gone (#585).
    if (value !== null) loopCueRef.current = null
    engagedForRef.current = value
    arrivedRef.current = null
    arrivalRef.current?.()
    arrivalRef.current = null
    setEngagedFor(value)
  }, [])

  /** Single writer for the played index, keeping the ref and its mirror in step. */
  const setIndex = useCallback((value: number) => {
    indexRef.current = value
    setPlayedIndex(value)
  }, [])

  /**
   * Cues one element to a source time, switching src when it plays a
   * different source clip. currentTime is only settable once metadata is
   * loaded, so after a src switch the seek (and optional play) waits for
   * loadedmetadata. `rate` is the remapped playback rate at the cue point
   * (#141) — set with the seek so a cue into a speed segment starts at the
   * segment's speed rather than at whatever the element last played.
   *
   * The latest cue wins (#607). A cue still waiting on loadedmetadata is
   * withdrawn when a newer one arrives for the same element. Otherwise the
   * old cue runs when metadata lands and overwrites the newer one. The
   * window is open once the load has begun (currentSrc already reads `url`)
   * and before metadata arrives. In Firefox, a paused seek just after adding
   * a clip fell into it: the add's cue to 0 ran after the seek's cue and left
   * the element on frame 0 under a playhead at the seek's position.
   *
   * The newer cue waits for the metadata in its place. A time set before that
   * is only where the file will begin, and at 0 that takes no seek: no
   * `seeked` came, and the end of a transition waited for one for ever
   * (#1567).
   */
  const cueElement = useCallback(
    (video: HTMLVideoElement, url: string, sourceTime: number, thenPlay: boolean, rate = 1) => {
      const start = () => {
        video.playbackRate = playedRate(rate)
        video.currentTime = sourceTime
        // play() rejects (AbortError) when interrupted by pause or a src
        // switch — an expected outcome here, not an error to surface.
        if (thenPlay) video.play().catch(() => {})
      }
      const pending = pendingCueRef.current
      const superseded = pending.get(video)
      if (superseded) {
        video.removeEventListener('loadedmetadata', superseded)
        pending.delete(video)
      }
      if (superseded || video.currentSrc !== url) {
        // The load that the cue before began goes on, where it is of this file.
        if (!superseded || video.src !== url) video.src = url
        const deferred = () => {
          pending.delete(video)
          start()
        }
        pending.set(video, deferred)
        video.addEventListener('loadedmetadata', deferred, { once: true })
      } else {
        start()
      }
    },
    [playedRate],
  )

  /**
   * Cues one element to a clip (`cueElement`). Until the seek is over the
   * element shows the clip it was on before, whose redactions this one need
   * not have (#1565). So that one's stay on with this one's own, until the
   * element has a picture of this clip on: `clipsOn` names both. Which of
   * them cover the picture is then a matter of when it is from, as always.
   */
  const cueClip = useCallback(
    (video: HTMLVideoElement, entry: TimelineEntry, sourceTime: number, thenPlay: boolean, rate = 1) => {
      const slot = video === videoARef.current ? 'a' : 'b'
      const put = (clips: readonly TimelineEntry[]) => {
        clipsOnRef.current = { ...clipsOnRef.current, [slot]: clips }
        setClipsOn(clipsOnRef.current)
      }
      // An edit cues the element again, but not under a still.
      const before = clipsOnRef.current[slot].flatMap((clip) => asEdited(clip, timeline.entries))
        .filter(({ id, redactions }) => id !== entry.id && (redactions ?? []).length > 0)
      clipWaitRef.current[slot]?.()
      clipWaitRef.current[slot] = undefined
      // At a cut a frame loop cues it, and React may render that only after a
      // quick seek is over. So what has to be covered is on the page first.
      if (thenPlay && (before.length > 0 || (entry.redactions ?? []).length > 0)) flushSync(() => put([...before, entry]))
      else put([...before, entry])
      const wait = () => {
        if (before.length > 0) clipWaitRef.current[slot] = whenShown(video, sourceTime, () => put([entry]))
      }
      // As in `engageVideo`: with another source there is no picture from before to look at.
      const sameSource = video.currentSrc === entry.url
      if (sameSource) wait()
      cueElement(video, entry.url, sourceTime, thenPlay, rate)
      if (!sameSource) wait()
    },
    [cueElement, timeline],
  )

  /**
   * Engages the overlap after entry `index` for the video that comes in
   * through it, and cues that. Its element has played an earlier clip, or has
   * only just loaded the file. Until its seek is over it shows that clip, or
   * the file's first picture, and what has to be hidden there is not covered
   * by this clip's regions (#1541). So the overlap shows once the element has
   * a picture of this clip on. Cued again for the same clip, as by the slider
   * inside the overlap, it keeps showing.
   */
  const engageVideo = useCallback(
    (video: HTMLVideoElement, index: number, next: TimelineEntry, sourceTime: number, thenPlay: boolean, rate: number) => {
      if (engagedForRef.current === index && arrivedRef.current === next.id) {
        cueClip(video, next, sourceTime, thenPlay, rate)
        return
      }
      setEngaged(null)
      loopCueRef.current = null
      engagedForRef.current = index
      const wait = () => {
        arrivalRef.current = whenShown(video, sourceTime, () => {
          arrivedRef.current = next.id
          setEngagedFor(index)
        })
      }
      // The wait looks at the picture that is on before the seek. With another
      // source that is none.
      const sameSource = video.currentSrc === next.url
      if (sameSource) wait()
      cueClip(video, next, sourceTime, thenPlay, rate)
      if (!sameSource) wait()
    },
    [cueClip, setEngaged],
  )

  /**
   * Cues the primary element to a position given as *output* seconds into
   * the entry (#141) — the remapped currency locateInSequence's results are
   * found at — resolving the source instant, playback rate, and (inside a
   * pause plateau) the hold to freeze through via remapPlaybackAt. For an
   * entry without effects this is the identity: source = output, rate 1,
   * never a hold.
   */
  const cuePrimary = useCallback(
    (location: PlaybackLocation, outputInto: number, thenPlay: boolean) => {
      const video = primaryVideo()
      if (!video) return
      setIndex(location.index)
      holdRef.current = null
      handedOverRef.current = null
      if (isStillEntry(location.entry)) {
        // A still fronts declaratively (#140): its <img> renders from the
        // published location, so cueing is just starting its wall clock;
        // the idle primary video element must not keep sounding underneath.
        stillClockRef.current = { sourceTime: location.sourceTime, lastNow: performance.now() }
        if (!video.paused) video.pause()
        return
      }
      stillClockRef.current = null
      const trimmed = effectiveDuration(location.entry)
      const state = remapPlaybackAt(trimmed, remapsForEntry(timeline, location.entry.id), outputInto)
      lastRelSourceRef.current = state.sourceTime
      if (state.hold) {
        // Inside a pause plateau: freeze the element on the instant's frame;
        // the rAF loop advances the hold while playing.
        holdRef.current = {
          at: state.sourceTime,
          outputEnd: state.hold.outputEnd,
          outputNow: Math.min(Math.max(outputInto, state.hold.outputStart), state.hold.outputEnd),
          lastNow: performance.now(),
        }
        if (!video.paused) video.pause()
        cueClip(video, location.entry, insideEnd(location.entry.inPoint + state.sourceTime, location.entry), false)
      } else {
        cueClip(
          video,
          location.entry,
          insideEnd(location.entry.inPoint + state.sourceTime, location.entry),
          thenPlay,
          state.rate,
        )
      }
    },
    [cueClip, setIndex, timeline],
  )

  /**
   * Aligns the secondary element with a location: inside an overlap it is
   * cued to the incoming entry and the two elements' audio is split by the
   * transition's progress (a volume crossfade, for both transition types);
   * outside one it is silenced and paused. Every volume routes through the
   * composed gain (#104), so a muted or reduced entry stays that way through
   * a transition.
   */
  const syncSecondary = useCallback(
    (location: PlaybackLocation, thenPlay: boolean, sequenceTime: number) => {
      const primary = primaryVideo()
      const secondary = secondaryVideo()
      if (!primary || !secondary) return
      const overlap = location.transition
      // Output seconds into the fronting entry — the position its fade
      // envelope (#220) is evaluated at, like every gain call here.
      const outputInto = sequenceTime - entryStartTime(timeline, location.index)
      // Video-entry audio ducks (#241) and fades (#1234) with the rest of the mix.
      const mixFactor = mixFactorAt(mixing, sequenceTime)
      const outputLength = entryOutputDuration(location.entry, remapsOf(timeline))
      if (overlap) {
        // A still layer has no audio to ramp (#140); only video elements
        // carry gain through the crossfade.
        if (!isStillEntry(location.entry)) {
          playGain(
            primary,
            videoEntryGainAt(location.entry, remapsOf(timeline), outputInto, outputLength, 1 - overlap.progress) * mixFactor,
            location.entry.cleanUpHz,
          )
        }
        if (isStillEntry(overlap.entry)) {
          setEngaged(location.index)
          // The incoming still renders declaratively — nothing to cue, and
          // whatever clip the secondary element held must not keep playing.
          if (!secondary.paused) secondary.pause()
        } else {
          const duration = boundaryTransitions(timeline)[location.index]?.duration ?? 0
          playGain(
            secondary,
            videoEntryGainAt(
              overlap.entry,
              remapsOf(timeline),
              overlap.progress * duration,
              entryOutputDuration(overlap.entry, remapsOf(timeline)),
              overlap.progress,
            ) * mixFactor,
            overlap.entry.cleanUpHz,
          )
          // The incoming entry's remap state at this point of the overlap
          // (#141): output seconds into it are the overlap's elapsed output.
          const inState = remapPlaybackAt(
            effectiveDuration(overlap.entry),
            remapsForEntry(timeline, overlap.entry.id),
            overlap.progress * duration,
          )
          engageVideo(
            secondary,
            location.index,
            overlap.entry,
            insideEnd(overlap.sourceTime, overlap.entry),
            thenPlay && inState.hold === null,
            inState.hold === null ? inState.rate : 1,
          )
        }
      } else {
        if (!isStillEntry(location.entry)) {
          playGain(primary, videoEntryGainAt(location.entry, remapsOf(timeline), outputInto, outputLength) * mixFactor, location.entry.cleanUpHz)
        }
        if (engagedForRef.current !== null) {
          setEngaged(null)
          secondary.pause()
        }
      }
    },
    [engageVideo, setEngaged, timeline, mixing],
  )

  const stopLoop = useCallback(() => {
    cancelAnimationFrame(frameRef.current)
  }, [])

  /**
   * Loop's pre-cue (#585). A wrap used to seek the playing element back to
   * the mark-in, and the pass could not resume until that seek completed:
   * about two frames in Chromium, but 100–170 ms in Firefox (more on a
   * MediaRecorder WebM, which has no cues). On a short span that froze a
   * quarter of every pass on the mark-in frame, which is the stutter the
   * customer saw. So while Loop plays and the secondary element is idle
   * (no transition engaged), it stands paused on the wrap target, already
   * seeked and decoded. The wrap then swaps roles and plays it, the way a
   * transition handover promotes the incoming element, and nothing seeks.
   *
   * Cheap when nothing changed: the cue is re-made only when it was
   * dropped (an overlap engaged the element, an edit) or no longer fits (a
   * handover swapped roles, the marks moved). A target the idle element
   * cannot stand on has no cue, and the wrap seeks as before: inside a
   * transition overlap (the secondary element is the incoming layer
   * there), on a still (no element), or inside a pause plateau (a hold is
   * a wall clock, not a frame to pre-roll).
   */
  const preCueLoopTarget = useCallback(() => {
    const secondary = secondaryVideo()
    if (!secondary || engagedForRef.current !== null) return
    const span = loopSpanRef.current
    const target = span === null ? 0 : span.start
    // Identity, not the element's clock: right after a src switch the
    // element's currentSrc and currentTime still read the old clip, and
    // re-cueing on that would restart its load every frame.
    const held = loopCueRef.current
    if (held !== null && held.element === secondary && held.time === target) return
    loopCueRef.current = null
    const location = locateInSequence(timeline, target)
    if (location === null || location.transition !== undefined || isStillEntry(location.entry)) return
    const outputInto = target - entryStartTime(timeline, location.index)
    const state = remapPlaybackAt(
      effectiveDuration(location.entry),
      remapsForEntry(timeline, location.entry.id),
      outputInto,
    )
    if (state.hold !== null) return
    const sourceTime = location.entry.inPoint + state.sourceTime
    if (!secondary.paused) secondary.pause()
    cueClip(secondary, location.entry, sourceTime, false, state.rate)
    loopCueRef.current = {
      element: secondary,
      time: target,
      index: location.index,
      entry: location.entry,
      outputInto,
      sourceTime,
      relSource: state.sourceTime,
      rate: state.rate,
    }
  }, [cueClip, timeline])

  /**
   * The wrap through the pre-cue (#585): when the idle secondary element
   * stands ready on `target`, promote it to primary and play it, then
   * publish the target, exactly where a seek would have landed. Returns
   * false, changing nothing, when it is not ready (still seeking, frame
   * not decoded, or the cue no longer matches), and the caller seeks.
   */
  const wrapToLoopCue = useCallback(
    (target: number): boolean => {
      const cue = loopCueRef.current
      const incoming = secondaryVideo()
      if (cue === null || cue.time !== target || cue.element !== incoming || engagedForRef.current !== null) {
        return false
      }
      if (
        incoming.currentSrc !== cue.entry.url ||
        incoming.seeking ||
        incoming.readyState < HAVE_CURRENT_DATA ||
        Math.abs(incoming.currentTime - cue.sourceTime) > BOUNDARY_EPSILON
      ) {
        return false
      }
      primaryVideo()?.pause()
      loopCueRef.current = null
      primaryIsARef.current = !primaryIsARef.current
      setPrimaryIsA(primaryIsARef.current)
      setIndex(cue.index)
      holdRef.current = null
      handedOverRef.current = null
      stillClockRef.current = null
      lastRelSourceRef.current = cue.relSource
      incoming.playbackRate = playedRate(cue.rate)
      playGain(
        incoming,
        videoEntryGainAt(cue.entry, remapsOf(timeline), cue.outputInto, entryOutputDuration(cue.entry, remapsOf(timeline))) *
        mixFactorAt(mixing, target),
        cue.entry.cleanUpHz,
      )
      incoming.play().catch(() => {})
      setSequenceTime(target)
      syncAudioTracks(target, true)
      syncVideoOverlays(target, true)
      return true
    },
    [timeline, mixing, playedRate, setIndex, syncAudioTracks, syncVideoOverlays],
  )

  /**
   * Per-frame while playing: publish the current sequence position, run the
   * transition overlap (engage the secondary element, split the audio), and
   * when the outgoing clip reaches its out-point (or actually ends) either
   * hand over to the next entry or finish the sequence.
   *
   * Under time remapping (#141) the entry's position is tracked in *output*
   * seconds into it: outside a pause the element clock is authoritative and
   * maps to output through the entry's effects (its rate driven to the
   * active segment's factor); inside a pause the element freezes on the
   * instant's frame and the hold's wall clock is authoritative. An entry
   * without effects reduces exactly to the pre-remap math.
   */
  const tick = useCallback(() => {
    const video = primaryVideo()
    if (!video) return
    const index = indexRef.current
    const entry = timeline.entries[index]
    if (!entry) return
    const next = timeline.entries[index + 1]
    const overlap = boundaryTransitions(timeline)[index]
    const still = isStillEntry(entry)
    const effects = still ? [] : remapsForEntry(timeline, entry.id)
    const trimmed = effectiveDuration(entry)

    // The fronting entry's source-clip clock: the element's for a video, the
    // wall clock for a still (#140), advanced here — only while playing —
    // so pausing freezes it and edits/seeks reset it via cuePrimary.
    let sourceTime: number
    // Output seconds into the entry at this frame — what the sequence
    // position and transition progress are measured in (#141). For an entry
    // with no effects it equals sourceTime − inPoint.
    let outputInto: number
    // Whether the entry has played out: its source consumed *and* no pause
    // still holding or left to hold.
    let reachedOut = false
    if (still) {
      const clock = stillClockRef.current
      if (!clock) return
      const now = performance.now()
      // A still has no element to carry the review rate (#522), so its wall
      // clock takes it here: without this a still would hold for the same
      // wall seconds while the video either side of it played twice as
      // fast, and the playhead would jump at every boundary between them.
      clock.sourceTime += ((now - clock.lastNow) / 1000) * reviewRateRef.current
      clock.lastNow = now
      sourceTime = clock.sourceTime
      outputInto = sourceTime - entry.inPoint
      reachedOut = sourceTime >= entry.outPoint - BOUNDARY_EPSILON
    } else if (holdRef.current) {
      // A pause plateau in progress: the element stays frozen while the wall
      // clock advances the output position through the hold.
      const hold = holdRef.current
      const now = performance.now()
      // The other wall clock (#522): a pause plateau scales with the review
      // rate for the same reason a still does.
      hold.outputNow += ((now - hold.lastNow) / 1000) * reviewRateRef.current
      hold.lastNow = now
      sourceTime = entry.inPoint + hold.at
      if (hold.outputNow < hold.outputEnd) {
        outputInto = hold.outputNow
      } else {
        outputInto = hold.outputEnd
        // Plateau over: re-resolve the position rather than assume playback
        // resumes — a second pause at the same instant plateaus again right
        // where this one ends (#153), so back-to-back holds chain into
        // their combined duration instead of the sequence clock jumping
        // over the later one. Chained plateaus share the frozen instant, so
        // the element simply stays paused where it is.
        const chained = remapPlaybackAt(trimmed, effects, hold.outputEnd)
        if (chained.hold !== null && chained.hold.outputEnd > hold.outputEnd) {
          holdRef.current = {
            at: chained.sourceTime,
            outputEnd: chained.hold.outputEnd,
            outputNow: hold.outputEnd,
            lastNow: now,
          }
          lastRelSourceRef.current = chained.sourceTime
        } else if (hold.at < trimmed - BOUNDARY_EPSILON && !video.ended) {
          // Resume the element from the frozen instant — unless the entry's
          // source is already consumed (an end-of-entry pause), in which
          // case the branch below hands over. play() on an ended element
          // would restart it from the beginning.
          holdRef.current = null
          lastRelSourceRef.current = hold.at
          video.playbackRate = playedRate(rateAtSourceTime(effects, hold.at))
          video.play().catch(() => {})
        } else {
          holdRef.current = null
          lastRelSourceRef.current = hold.at
          reachedOut = true
        }
      }
    } else {
      sourceTime = video.currentTime
      const position = playingPosition(trimmed, effects, sourceTime - entry.inPoint, lastRelSourceRef.current)
      const { relSource } = position
      const sourceDone = relSource >= trimmed - BOUNDARY_EPSILON || video.ended
      // Crossing a pause instant between frames starts its hold (#141):
      // freeze the element on the instant's frame. An end-of-entry pause is
      // reached through `sourceDone` — the element clock stops just short of
      // the exact out-point.
      const crossed = effects.find(
        (effect) =>
          effect.kind === 'pause' &&
          effect.at > lastRelSourceRef.current &&
          (effect.at <= relSource || sourceDone),
      )
      if (crossed !== undefined && crossed.kind === 'pause') {
        video.pause()
        video.currentTime = insideEnd(entry.inPoint + crossed.at, entry)
        const outputStart = outputTimeAtSource(trimmed, effects, crossed.at)
        holdRef.current = {
          at: crossed.at,
          outputEnd: outputStart + crossed.hold,
          outputNow: outputStart,
          lastNow: performance.now(),
        }
        lastRelSourceRef.current = crossed.at
        sourceTime = entry.inPoint + crossed.at
        outputInto = outputStart
      } else {
        lastRelSourceRef.current = relSource
        const rate = playedRate(rateAtSourceTime(effects, relSource))
        changeRate(video, rate)
        outputInto = position.outputInto
        if (handedOverRef.current !== null) {
          if (outputInto < handedOverRef.current.into) outputInto = handedOverRef.current.into
          else handedOverRef.current = null
        }
        reachedOut = sourceDone
      }
    }

    if (reachedOut) {
      if (next && overlap && isStillEntry(next)) {
        // Handover into a still (#140): nothing was cued — the incoming
        // still has been rendering declaratively through the overlap — so
        // just start its wall clock where the overlap ends.
        if (!still) video.pause()
        setEngaged(null)
        setIndex(index + 1)
        stillClockRef.current = {
          sourceTime: next.inPoint + overlap.duration,
          lastNow: performance.now(),
        }
        const time = sequenceTimeAt(timeline, index + 1, next.inPoint + overlap.duration)
        setSequenceTime(time)
        syncAudioTracks(time, true)
        syncVideoOverlays(time, true)
      } else if (next && overlap) {
        // Handover mid-transition: the incoming entry is already playing in
        // the secondary element — promote it to primary instead of re-cueing.
        const incoming = secondaryVideo()
        if (!incoming) return
        if (engagedForRef.current !== index) {
          // The overlap was shorter than a frame.
          const into = remapPlaybackAt(effectiveDuration(next), remapsForEntry(timeline, next.id), overlap.duration)
          engageVideo(incoming, index, next, insideEnd(next.inPoint + into.sourceTime, next), into.hold === null, into.hold === null ? into.rate : 1)
        }
        if (arrivedRef.current !== next.id && !incoming.error) {
          // The clip is not there yet (#1541): the last picture stands, as in
          // an export, and the playhead with it.
          if (!still) standAtEnd(video, entry)
          syncAudioTracks(sequenceTimeRef.current, true)
          syncVideoOverlays(sequenceTimeRef.current, true)
          frameRef.current = requestAnimationFrame(tick)
          return
        }
        const wasEngaged = engagedForRef.current === index
        if (!still) video.pause()
        // The incoming entry leaves its transition ramp for its own gain at
        // the handover point — overlap.duration output seconds in (#220);
        // the outgoing element is paused, its volume set when next cued.
        playGain(
          incoming,
          videoEntryGainAt(next, remapsOf(timeline), overlap.duration, entryOutputDuration(next, remapsOf(timeline))) *
          mixFactorAt(mixing, entryStartTime(timeline, index + 1) + overlap.duration),
          next.cleanUpHz,
        )
        setEngaged(null)
        setIndex(index + 1)
        stillClockRef.current = null
        primaryIsARef.current = !primaryIsARef.current
        setPrimaryIsA(primaryIsARef.current)
        const nextEffects = remapsForEntry(timeline, next.id)
        if (wasEngaged && nextEffects.length === 0) {
          const behind = overlap.duration - (incoming.currentTime - next.inPoint)
          const quiet = behind > AUDIO_DRIFT_EPSILON * playedRate(1)
          handedOverRef.current = behind > 0 ? { into: overlap.duration, quiet } : null
          const time = Math.max(
            entryStartTime(timeline, index + 1) + overlap.duration,
            sequenceTimeAt(timeline, index + 1, incoming.currentTime),
          )
          setSequenceTime(time)
          syncAudioTracks(time, !quiet)
          syncVideoOverlays(time, !quiet)
          holdRef.current = null
          lastRelSourceRef.current = incoming.currentTime - next.inPoint
          changeRate(incoming, playedRate(1))
        } else {
          // A remapped incoming entry (or an overlap shorter than a frame,
          // where engagement raced the out-point): land on the geometric
          // handover point — overlap.duration output seconds into the
          // incoming entry — and let cuePrimary resolve its rate or hold.
          // For an already-engaged element this is at most a drift-sized
          // snap.
          const time = entryStartTime(timeline, index + 1) + overlap.duration
          setSequenceTime(time)
          syncAudioTracks(time, true)
          syncVideoOverlays(time, true)
          cuePrimary({ index: index + 1, entry: next, sourceTime: next.inPoint }, overlap.duration, true)
        }
      } else if (next) {
        const time = entryStartTime(timeline, index + 1)
        setSequenceTime(time)
        syncAudioTracks(time, true)
        syncVideoOverlays(time, true)
        // A hard cut continues in the same element — apply the next entry's
        // gain (#104) at its start where the transition path would have
        // swapped roles. (A still has no element or gain; cuePrimary starts
        // its clock.)
        if (!isStillEntry(next)) {
          playGain(
            video,
            videoEntryGainAt(next, remapsOf(timeline), 0, entryOutputDuration(next, remapsOf(timeline))) *
            mixFactorAt(mixing, time),
            next.cleanUpHz,
          )
        }
        cuePrimary({ index: index + 1, entry: next, sourceTime: next.inPoint }, 0, true)
      } else if (loopRef.current) {
        // Loop (#459): the sequence end is the end of a pass, not of
        // playback — back to the mark-in (a span ending here loops from its
        // own start) or to 0. The pre-cued idle element takes over there
        // when it is ready (#585); otherwise through the same seek a slider
        // drag makes, so every element re-cues together. The tick carries on.
        const sequenceEnd = totalDuration(timeline)
        const target = loopWrapTarget(sequenceEnd, loopSpanRef.current, sequenceEnd) ?? 0
        if (!wrapToLoopCue(target)) seekRef.current(target)
        frameRef.current = requestAnimationFrame(tick)
        return
      } else {
        video.pause()
        secondaryVideo()?.pause()
        setPlaying(false)
        setSequenceTime(totalDuration(timeline))
        // End of the video sequence ends the mix: any track still inside its
        // window (a silent tail per #102) pauses with everything else. An
        // overlay that lasts to the end stays on screen, so one whose clock
        // ran past its Out point is brought back inside it (#1458).
        pauseAudioTracks()
        syncVideoOverlays(totalDuration(timeline), false)
        return
      }
    } else {
      const time = entryStartTime(timeline, index) + outputInto
      // Loop (#459): a pass ends the moment the published position reaches
      // the mark-out — half-open, so the out-point's frame never shows twice
      // and nothing past it plays. The wrap swaps to the element pre-cued
      // on the mark-in (#585), or, when that is not ready, seeks there
      // while playing. This frame's remaining work (gain, the overlap)
      // belongs to a position that is no longer current. Not while the clip
      // still has to catch up with that position (`handedOverRef`).
      if (loopRef.current && handedOverRef.current === null) {
        const wrap = loopWrapTarget(time, loopSpanRef.current, total)
        if (wrap !== null) {
          if (!wrapToLoopCue(wrap)) seekRef.current(wrap)
          frameRef.current = requestAnimationFrame(tick)
          return
        }
      }
      setSequenceTime(time)
      // Tracks start and stop mid-play as the position crosses their
      // windows, and drifting clocks are snapped back (#103).
      const plays = handedOverRef.current?.quiet !== true
      syncAudioTracks(time, plays)
      syncVideoOverlays(time, plays)
      const outDuration = entryOutputDuration(entry, remapsOf(timeline))
      // The entry's own gain every frame (#220), ducked with the rest of the
      // mix (#241): its fade envelope ramps continuously, exactly as the
      // audio tracks' do. Inside a transition overlap the branch below
      // re-sets it with the crossfade ramp.
      const mixFactor = mixFactorAt(mixing, time)
      if (!still) playGain(video, videoEntryGainAt(entry, remapsOf(timeline), outputInto, outDuration) * mixFactor, entry.cleanUpHz)
      if (next && overlap) {
        // The overlap plays out in output seconds (#141): it starts where
        // the entry's remaining *output* equals the transition's duration —
        // for an entry without effects, exactly the old source-time math.
        const overlapStartOut = outDuration - overlap.duration
        if (outputInto >= overlapStartOut) {
          const progress = Math.min((outputInto - overlapStartOut) / overlap.duration, 1)
          if (isStillEntry(next)) {
            // The incoming still renders declaratively from the published
            // time (#140) — engagement just marks the overlay active. Only
            // the outgoing side has audio to ramp.
            if (engagedForRef.current !== index) setEngaged(index)
            if (!still) {
              playGain(video, videoEntryGainAt(entry, remapsOf(timeline), outputInto, outDuration, 1 - progress) * mixFactor, entry.cleanUpHz)
            }
          } else {
            const secondary = secondaryVideo()
            if (secondary) {
              // The incoming entry's remap state this far into the overlap
              // (#141): where its source should stand, at what rate — or
              // frozen inside a pause plateau. Its element free-runs between
              // frames; the published mapping is authoritative, so a clock
              // that strays visibly is snapped back (the drift correction,
              // now against the remapped mapping).
              const inState = remapPlaybackAt(
                effectiveDuration(next),
                remapsForEntry(timeline, next.id),
                outputInto - overlapStartOut,
              )
              const expected = insideEnd(next.inPoint + inState.sourceTime, next)
              if (engagedForRef.current !== index) {
                leaveStep(secondary)
                engageVideo(
                  secondary,
                  index,
                  next,
                  expected,
                  inState.hold === null,
                  inState.hold === null ? inState.rate : 1,
                )
              } else if (inState.hold !== null) {
                leaveStep(secondary)
                if (!secondary.paused) secondary.pause()
                if (Math.abs(secondary.currentTime - expected) > VIDEO_DRIFT_EPSILON) {
                  secondary.currentTime = expected
                }
              } else {
                const inRate = playedRate(inState.rate)
                changeRate(secondary, inRate)
                if (secondary.paused) {
                  cueInStep(secondary, expected)
                  secondary.play().catch(() => {})
                } else {
                  // No further than where the overlap hands over to this clip.
                  const handover = remapPlaybackAt(
                    effectiveDuration(next),
                    remapsForEntry(timeline, next.id),
                    overlap.duration,
                  )
                  keepInStep(secondary, expected, VIDEO_DRIFT_EPSILON, inRate, next.inPoint + handover.sourceTime)
                }
              }
              if (!still) {
                playGain(video, videoEntryGainAt(entry, remapsOf(timeline), outputInto, outDuration, 1 - progress) * mixFactor, entry.cleanUpHz)
              }
              playGain(
                secondary,
                videoEntryGainAt(
                  next,
                  remapsOf(timeline),
                  outputInto - overlapStartOut,
                  entryOutputDuration(next, remapsOf(timeline)),
                  progress,
                ) * mixFactor,
                next.cleanUpHz,
              )
            }
          }
        }
      }
    }
    // Last, so a frame that engaged an overlap above leaves the element to it.
    if (loopRef.current) preCueLoopTarget()
    frameRef.current = requestAnimationFrame(tick)
  }, [timeline, total, cuePrimary, setEngaged, engageVideo, setIndex, syncAudioTracks, syncVideoOverlays, pauseAudioTracks, mixing, playedRate, preCueLoopTarget, wrapToLoopCue])

  const play = useCallback(() => {
    // Play from the end restarts the sequence; with Loop on (#459), Play
    // from outside the marked span starts at the mark-in.
    const from = loop
      ? loopPlayStart(sequenceTime, markedSpan, total)
      : sequenceTime >= total
        ? 0
        : sequenceTime
    const location = locateInSequence(timeline, from)
    if (!location) return
    setPlaying(true)
    setSequenceTime(from)
    waitFromRef.current = from
    cuePrimary(location, from - entryStartTime(timeline, location.index), true)
    syncSecondary(location, true, from)
    syncAudioTracks(from, true)
    syncVideoOverlays(from, true)
    stopLoop()
    frameRef.current = requestAnimationFrame(tick)
  }, [sequenceTime, total, timeline, loop, markedSpan, cuePrimary, syncSecondary, syncAudioTracks, syncVideoOverlays, stopLoop, tick])

  const pause = useCallback(() => {
    stopLoop()
    primaryVideo()?.pause()
    secondaryVideo()?.pause()
    pauseAudioTracks()
    pauseVideoOverlays()
    if ((window as unknown as { probe?: { track?: number; overlay?: number } }).probe?.track !== undefined) syncAudioTracks(sequenceTimeRef.current, false)
    if ((window as unknown as { probe?: { track?: number; overlay?: number } }).probe?.overlay !== undefined) syncVideoOverlays(sequenceTimeRef.current, false)
    setPlaying(false)
  }, [stopLoop, pauseAudioTracks, pauseVideoOverlays, syncAudioTracks, syncVideoOverlays])

  // Entering the source preview (#403) pauses the sequence and leaves it
  // there: the sequence's elements stay mounted but hidden, and nothing else
  // about them changes — playhead, marks and the idle-cued frame are exactly
  // what Back returns to. While a source is up the sequence never plays.
  useEffect(() => {
    if (sourceMode && playing) pause()
  }, [sourceMode, playing, pause])

  // The pause the rest of the app can ask for (#722): the sequence's, when
  // it plays, and the source preview's, which registers its own below.
  const sourcePauseRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (pauseRef === undefined) return
    pauseRef.current = () => {
      if (playing) pause()
      sourcePauseRef.current?.()
    }
    return () => {
      pauseRef.current = null
    }
  }, [pauseRef, playing, pause])

  /**
   * Save frame (#237): compose the playhead's frame through the export's own
   * draw path (frameSnapshot.ts) at the output resolution and download it as
   * a PNG. The snapshot cues its own off-DOM elements, so it neither
   * disturbs playback nor reads the on-screen preview.
   */
  const saveFrame = () => {
    if (savingFrame || timeline.entries.length === 0) return
    setSavingFrame(true)
    setSaveFrameError(null)
    const time = Math.min(sequenceTime, total)
    void (async () => {
      try {
        const blob = await snapshotTimelineFrame(timeline, time)
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = frameFileName(time)
        anchor.click()
        URL.revokeObjectURL(url)
      } catch (error) {
        setSaveFrameError(error instanceof Error ? error.message : 'Saving the frame failed.')
      } finally {
        setSavingFrame(false)
      }
    })()
  }

  /**
   * Freeze frame (#379): capture the playhead's composed frame — the exact
   * Save frame snapshot, at the export's own output frame — and hand it to
   * App with the placement resolved at the moment of the click, which is
   * when the freeze semantically happens (#316: a snapshot of the
   * composition, never a live reference). The reducer re-validates the
   * placement, so a timeline that changed under the capture refuses cleanly
   * instead of freezing onto the wrong entry. The mode comes from which of
   * the two Frame ▾ items was picked (#417).
   */
  const freezeFrame = (mode: FreezePlacementMode) => {
    if (freezing || onFreezeFrame === undefined) return
    const time = Math.min(sequenceTime, total)
    const target = freezeTargetAt(timeline, time, mode)
    if (target === null) return
    setFreezing(true)
    setFreezeError(null)
    void (async () => {
      try {
        // The explicit frame keeps the clip's recorded dimensions and the
        // captured pixels the same derivation (#274's automatic rule).
        const frame = await automaticExportFrame(timeline)
        const blob = await snapshotTimelineFrame(timeline, time, { frame })
        onFreezeFrame(blob, frame, time, target)
      } catch (error) {
        setFreezeError(error instanceof Error ? error.message : 'Freezing the frame failed.')
      } finally {
        setFreezing(false)
      }
    })()
  }

  const seek = useCallback(
    (time: number) => {
      const location = locateInSequence(timeline, time)
      if (!location) return
      setSequenceTime(time)
      cuePrimary(location, time - entryStartTime(timeline, location.index), playing)
      syncSecondary(location, playing, time)
      // Scrubbing re-cues every track: active ones re-seek (and keep playing
      // if we are playing), the rest pause where they would next start.
      syncAudioTracks(time, playing)
      syncVideoOverlays(time, playing)
    },
    [timeline, cuePrimary, syncSecondary, syncAudioTracks, syncVideoOverlays, playing],
  )
  seekRef.current = seek
  // The seek the rest of the app can ask for (#1138): the same seek the
  // slider makes, through the ref, so it always uses the current timeline.
  useEffect(() => {
    if (seekPreviewRef === undefined) return
    seekPreviewRef.current = (time: number) => seekRef.current(time)
    return () => {
      seekPreviewRef.current = null
    }
  }, [seekPreviewRef])
  // Mounted at a playhead past the start (#1268), the Preview cues there as
  // a seek to it would: the frame, the second video under a transition, the
  // audio tracks and the video overlays. The idle cue below leaves the
  // tracks. At the start there is nothing to move, which keeps a first
  // mount as it was. A library clip shown instead (#403) cues nothing here;
  // Back to sequence returns to this time.
  const startSeekRef = useRef(startTime > 0 && !sourceMode)
  useEffect(() => {
    if (!startSeekRef.current) return
    startSeekRef.current = false
    seekRef.current(startTime)
  }, [startTime])

  // Snap on committed seek (#391): only when the pointer releases the slider
  // — never on intermediate drag positions (scrubbing stays live and free)
  // and never on the focused slider's own arrow keys, which must keep their
  // native stepping or a 0.01 s step near a cut could never escape the snap
  // zone. Alt held at release bypasses the snap for deliberate near-boundary
  // positions. The threshold is SNAP_PIXELS of this slider's rendered travel
  // (with a small fixed fallback where layout reports no width — jsdom).
  const commitSeekWithSnap = (event: ReactPointerEvent<HTMLInputElement>) => {
    if (event.altKey) return
    const committed = Number(event.currentTarget.value)
    const snapped = snapToBoundary(
      committed,
      navigationBoundaries(timeline),
      snapThresholdSeconds(total, event.currentTarget.getBoundingClientRect().width),
    )
    if (snapped === null) return
    seek(snapped)
    if (snapTickTimer.current !== null) clearTimeout(snapTickTimer.current)
    setSnapTick(snapped)
    snapTickTimer.current = setTimeout(() => setSnapTick(null), 800)
    releaseSnapHold()
    snapHold.current = setTimeout(releaseSnapHold, SNAP_HOLD_MS)
  }
  const releaseSnapHold = () => {
    if (snapHold.current !== null) clearTimeout(snapHold.current)
    snapHold.current = null
  }
  // While a snap holds, the slider's own value events are the gesture's
  // tail, not a new seek: ignoring them leaves the controlled value on the
  // snapped time, which React writes back to the element.
  const seekFromSlider = (value: number) => {
    if (snapHold.current !== null) return
    seek(value)
  }
  // The tick and the hold never outlive the component.
  useEffect(
    () => () => {
      if (snapTickTimer.current !== null) clearTimeout(snapTickTimer.current)
      if (snapHold.current !== null) clearTimeout(snapHold.current)
    },
    [],
  )

  // Transport keyboard shortcuts (#203): Space play/pause, arrow stepping,
  // Home/End jumps, and ? for the cheat sheet. Window-level like the #189
  // undo/redo handler in App (which requires Ctrl/Cmd, so the two never
  // claim the same event); inert while focus sits on a control with its own
  // keyboard behavior (a text field keeps its typing, a button keeps
  // Space-to-activate, the seek slider keeps its arrows) or while any modal
  // dialog is open — the export modal, a removal confirmation, or the cheat
  // sheet itself.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = transportActionForKey(event, {
        step: stepSeconds,
        largeStep: largeStepSeconds,
      })
      if (action === null) return
      // While a library clip is previewed (#403) the transport keys drive the
      // source — SourcePreview owns that handler — and the sequence stands
      // down for every key but `?` and F1, which open the cheat sheet and
      // the user guide in either mode.
      if (sourceMode && action.kind !== 'shortcut-help' && action.kind !== 'user-guide') return
      if (targetClaimsKeys(event.target) || modalDialogOpen(document)) return
      event.preventDefault()
      // In full screen (#958) only the stage is drawn. A key that opens
      // something beside it — the cheat sheet, the guide, X's confirmation —
      // leaves full screen first, or what it opened would be out of sight
      // while, as a modal, it held every other key.
      if (
        (action.kind === 'shortcut-help' || action.kind === 'user-guide' || action.kind === 'cut-range') &&
        stageRef.current !== null &&
        document.fullscreenElement === stageRef.current
      ) {
        void document.exitFullscreen().catch(noop)
      }
      switch (action.kind) {
        case 'toggle-play':
          if (playing) pause()
          else play()
          break
        case 'step':
          // Stepping routes through seek(), so the stepped frame renders
          // exactly as an equivalent slider seek would — text overlays,
          // transitions, and remaps all reflect the new time. From a
          // position past the end (stale after an edit) a step re-clamps.
          seek(stepTarget(Math.min(sequenceTime, total), action.delta, total))
          break
        case 'jump':
          seek(action.to === 'start' ? 0 : total)
          break
        case 'jump-boundary': {
          // Up/Down land on edit points (#391): the adjacent boundary from
          // the clamped position, exact by construction — the same numbers
          // entryStartTime produces, so split/freeze/marks at the landing
          // act precisely on the cut.
          const boundaries = navigationBoundaries(timeline)
          const position = Math.min(sequenceTime, total)
          seek(
            action.direction === 'previous'
              ? previousBoundary(boundaries, position)
              : nextBoundary(boundaries, position),
          )
          break
        }
        case 'mark': {
          // I / O (#417) record exactly what the ⇥ / ⇤ buttons record: the
          // clamped playhead, through the same App callbacks — so a key and
          // a click can never mark different instants. Inert under the same
          // conditions the buttons disable: nothing on the timeline, or no
          // wiring.
          if (timeline.entries.length === 0) break
          const at = Math.min(sequenceTime, total)
          if (action.which === 'in') onMarkIn?.(at)
          else onMarkOut?.(at)
          break
        }
        case 'shortcut-help':
          if (onShortcutHelp !== undefined) onShortcutHelp()
          else setHelpOpen(true)
          break
        case 'user-guide':
          onOpenGuide?.()
          break
        case 'add-marker':
          // M (#487) does exactly what Frame ▾'s item does, guards included:
          // inert with nothing on the timeline or no wiring.
          addMarkerAtPlayhead()
          break
        case 'review-speed':
          // R (#522) steps the same four rates the control offers, wrapping
          // past 2× back to 0.5×. No guard: it changes how the preview
          // plays, which is meaningful with an empty timeline too, and the
          // next Play honours it.
          setReviewRate((rate) => nextReviewRate(rate))
          break
        case 'cut-range':
          // X (#823) does exactly what Frame ▾'s item does, guards included.
          cutMarkedRange()
          break
        case 'full-screen':
          // F (#958) does what View ▾'s item does, and leaves full screen
          // as well, since in full screen the menu is out of sight.
          toggleFullScreen()
          break
        case 'trim-to-playhead': {
          // Q / W (#710): the entry under the clamped playhead, trimmed to
          // start or end on its frame. Inert wherever playheadTrimAt says
          // there is nothing to trim (a still, an edge, a transition
          // overlap, a kept part under the minimum) or without wiring.
          const trim = playheadTrimAt(timeline, Math.min(sequenceTime, total), action.edge)
          if (trim === null || onTrimEntry === undefined) break
          // Q leaves the playhead on the entry's new start (#754), where the
          // frame it was showing now plays; the trimmed timeline has not
          // arrived yet, so the landing waits for it. W needs no landing:
          // the playhead already sits on the entry's new end.
          if (action.edge === 'start') trimLandingRef.current = trim
          onTrimEntry(trim.entryId, trim.inPoint, trim.outPoint)
          break
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    playing,
    play,
    pause,
    addMarkerAtPlayhead,
    onShortcutHelp,
    onOpenGuide,
    seek,
    sequenceTime,
    total,
    stepSeconds,
    largeStepSeconds,
    timeline,
    sourceMode,
    onMarkIn,
    onMarkOut,
    onTrimEntry,
    cutMarkedRange,
    toggleFullScreen,
  ])

  // Edits to the timeline invalidate the playback position (entries or
  // tracks may be gone, reordered, or retrimmed): stop and re-clamp rather
  // than guessing.
  useEffect(() => {
    stopLoop()
    for (const video of [videoARef.current, videoBRef.current]) {
      if (video && !video.paused) video.pause()
    }
    pauseAudioTracks()
    pauseVideoOverlays()
    // A clip that is on in a transition, and has its place there after the edit
    // too, stays on: the idle cue below only moves it (#1640).
    const location = locateInSequence(timeline, Math.min(sequenceTimeRef.current, totalDuration(timeline)))
    const incoming = location?.index === engagedForRef.current ? location.transition : undefined
    if (incoming === undefined || arrivedRef.current !== incoming.entry.id) setEngaged(null)
    // A cue names an entry the edit may have changed or removed (#585).
    loopCueRef.current = null
    // The played index (#318) is position state like the rest: after an edit
    // the entry it named may be gone or renumbered, so it stops guarding
    // anything until the next cue re-establishes it. Index 0 can never be
    // ahead of a location, so the guard is simply inert until then.
    setIndex(0)
    holdRef.current = null
    setPlaying(false)
    setSequenceTime((time) => Math.min(time, totalDuration(timeline)))
  }, [timeline, stopLoop, setEngaged, setIndex, pauseAudioTracks, pauseVideoOverlays])

  useEffect(() => stopLoop, [stopLoop])

  // The published position, readable outside the reactive graph: the
  // idle-cue effect below must not re-run on every published frame (that is
  // just playback), only when the content or idleness changes.
  const sequenceTimeRef = useRef(startTime)
  useEffect(() => {
    sequenceTimeRef.current = sequenceTime
  }, [sequenceTime])

  // Q's landing (#754): once the trimmed timeline arrives, the playhead moves
  // to the entry's new start, where the frame Q was pressed on now plays —
  // entryStartTime, so a transition into the entry is allowed for. Declared
  // after the effect above that re-clamps the position on any edit, so this
  // position wins, and before the idle cue below, which reads the ref to show
  // the frame there. Any edit consumes the landing: one that is not Q's own
  // trim (the entry's In differs) leaves the playhead alone, as edits do.
  useEffect(() => {
    const landing = trimLandingRef.current
    if (landing === null) return
    trimLandingRef.current = null
    const index = timeline.entries.findIndex((entry) => entry.id === landing.entryId)
    if (index === -1 || timeline.entries[index].inPoint !== landing.inPoint) return
    const start = entryStartTime(timeline, index)
    sequenceTimeRef.current = start
    setSequenceTime(start)
  }, [timeline])

  // A cut's landing (#823): the playhead goes to the join, where the marked
  // range began, since the instant it stood on may now be later material or
  // past the end. Placed like Q's landing above, and consumed by any edit.
  useEffect(() => {
    const landing = cutLandingRef.current
    if (landing === null) return
    cutLandingRef.current = null
    if (Math.abs(totalDuration(timeline) - landing.total) > RANGE_CUT_EPSILON) return
    sequenceTimeRef.current = landing.time
    setSequenceTime(landing.time)
  }, [timeline])

  // Idle frame (#382): the video elements have no declarative src — cueing
  // is imperative, and before this effect it only happened on play, seek,
  // and the rAF tick. A player never yet played or seeked (the first clip
  // added, a restored session) therefore held an element with no media at
  // all, rendering black. Whenever the timeline changes while the player is
  // idle — mount with restored content, the first add, any edit — cue the
  // primary element to the frame under the playhead, paused: exactly the
  // frame a slider seek to this position would show, trim and remaps
  // included (cuePrimary resolves both). While playing this does nothing —
  // the rAF loop owns the elements — and on pause the re-cue lands on the
  // published position the pause itself just left, within the drift
  // tolerances, so it never fights the #318/#61 handover discipline.
  //
  // So are the other pictures that a seek would place (#1640): the overlays,
  // whose moment an edit can change and whose element is new after an undo,
  // and the clip coming in through a transition.
  useEffect(() => {
    if (playing) return
    const time = Math.min(sequenceTimeRef.current, totalDuration(timeline))
    const location = locateInSequence(timeline, time)
    if (location === null) return
    cuePrimary(location, time - entryStartTime(timeline, location.index), false)
    if (location.transition || engagedForRef.current !== null) syncSecondary(location, false, time)
    cueVideoOverlays(time)
  }, [playing, timeline, cuePrimary, syncSecondary, cueVideoOverlays])

  // What is drawn is the last moment inside an end, never the end itself
  // (#1458): the export's frames there, and Save frame's. At the end of the
  // video or in a Pause at a clip's end, a redaction, a text or an overlay
  // that lasts to it is still on. The readouts and the controls below keep
  // the playhead's own time.
  const drawnTime = drawnMoment(timeline, sequenceTime)
  // Never front an entry the player has already left (#318): at a handover
  // the published time comes off the incoming element's lagging clock, so the
  // raw location can still name the entry whose transition just ended.
  const fronted = frontedLocation(timeline, locateInSequence(timeline, drawnTime), playedIndex)
  const location = fronted === null ? null : drawnLocation(fronted)
  // The end fades (#1232), read from the published time like the text
  // overlays' opacity, so playing, pausing and scrubbing all show the
  // instant's fade.
  const sequenceFadeAlpha = sequenceFadeAlphaAt(timeline, drawnTime, total)
  // What the Split control would cut at the playhead (#190), or null where
  // splitting is disabled. Clamped like the seek slider's value, so a
  // published time past the end reads as the end (not splittable).
  const splitTarget = splitTargetAt(timeline, Math.min(sequenceTime, total))
  // Whether Freeze frame (#379) has anything to freeze here — null exactly
  // where the snapshot has no frame to compose. `freezeTargetAt` is null for
  // one placement mode precisely when it is for the other (both need only a
  // frame under the playhead), so one probe decides both Frame ▾ items (#417).
  const freezeTarget = freezeTargetAt(timeline, Math.min(sequenceTime, total), 'split')
  const canFreeze = freezeTarget !== null && !freezing && onFreezeFrame !== undefined
  /** The Frame ▾ items (#417); see the menu's comment in the transport. */
  const frameItems: MenuItem[] = [
    {
      kind: 'action',
      label: 'Split at playhead',
      title: 'Split the clip at the playhead (disabled at boundaries and inside transitions)',
      testId: 'preview-split',
      disabled: splitTarget === null || onSplit === undefined,
      onSelect: () => {
        if (splitTarget !== null) onSplit?.(splitTarget.entryId, splitTarget.atSourceTime)
      },
    },
    {
      kind: 'action',
      label: 'Cut out marked range',
      shortcut: 'X',
      title:
        'Remove the part of the video between the in and out marks, closing the gap (X) — disabled without a marked range, when a mark is inside a transition, or when the range is the whole video',
      testId: 'preview-cut-range',
      disabled: !canCutRange,
      onSelect: cutMarkedRange,
    },
    { kind: 'separator' },
    {
      kind: 'action',
      label: 'Save frame as PNG…',
      title: 'Save the current frame as a PNG image at the output resolution',
      testId: 'preview-save-frame',
      disabled: timeline.entries.length === 0 || savingFrame,
      onSelect: saveFrame,
    },
    {
      kind: 'action',
      label: 'Freeze frame — split & hold',
      title:
        'Freeze the frame at the playhead as a 2-second still on the timeline, cutting the clip here and holding between the halves (a snapshot of the composition at this instant, not a live reference)',
      testId: 'preview-freeze-frame',
      disabled: !canFreeze,
      onSelect: () => freezeFrame('split'),
    },
    {
      kind: 'action',
      label: 'Freeze frame — append after clip',
      title:
        'Freeze the frame at the playhead as a 2-second still after the clip, without cutting it (a snapshot of the composition at this instant, not a live reference)',
      testId: 'preview-freeze-frame-append',
      disabled: !canFreeze,
      onSelect: () => freezeFrame('append'),
    },
    { kind: 'separator' },
    {
      kind: 'action',
      label: 'Add chapter marker at playhead',
      shortcut: 'M',
      testId: 'preview-add-marker',
      // The marks' own rule (#385): nothing on the timeline, or no wiring.
      disabled: timeline.entries.length === 0 || onAddMarker === undefined,
      title:
        'Add a named chapter marker at the playhead (M) — saved with the project; ↑ / ↓ jump to it',
      onSelect: addMarkerAtPlayhead,
    },
  ]
  // Gate the overlay on the actual engagement, not the recomputed location
  // alone: right after a handover the published time can still trail inside
  // the overlap, and then the top-layer element holds the outgoing clip (#61).
  const overlap = isTransitionOverlayActive(location, engagedFor)
    ? location?.transition
    : undefined

  // Which layers are stills (#140): a still renders in the same stacked slot
  // a video element would occupy, styled identically — an <img> for an image
  // still, a solid-color div for a slate (#143).
  const stillPrimary = location !== null && isStillEntry(location.entry)
  const stillIncoming = overlap !== undefined && isStillEntry(overlap.entry)
  const slatePrimary = location !== null && isSlateEntry(location.entry)
  const slateIncoming = overlap !== undefined && isSlateEntry(overlap.entry)

  // Every real source's intrinsic dimensions, read via off-DOM metadata-only
  // elements: the stacked elements are cued lazily (on play or seek), so
  // their own metadata may not exist before anything played — and the frame
  // rule (#176) needs *all* sources, fronting or not, exactly like the
  // export's sizing pass. Blob metadata is in memory — this is cheap. An
  // image still probes through an <img> (#140), a video cannot decode it.
  // Slates (#143) have no dimensions of their own and overlay layers
  // deliberately never shape the frame (#145), so neither is probed. The
  // signature string keys the effect on the distinct source set, not on the
  // entries array's identity, so ordinary edits don't re-probe anything.
  const probeSignature = useMemo(() => {
    const targets: string[] = []
    const seen = new Set<string>()
    for (const entry of timeline.entries) {
      if (isSlateEntry(entry) || seen.has(entry.url)) continue
      seen.add(entry.url)
      targets.push(`${isStillEntry(entry) ? 'image' : 'video'} ${entry.url}`)
    }
    // Overlay sources are probed too (#255) — their crop placement needs
    // the source's aspect — but the frame rule above still reads only the
    // base entries, so overlays keep never shaping the frame (#145).
    for (const overlay of videoOverlaysOf(timeline)) {
      if (seen.has(overlay.url)) continue
      seen.add(overlay.url)
      // A still overlay's source is decoded as an image (#294), exactly as a
      // still entry's is — its aspect is what crop placement needs too.
      targets.push(`${isImageOverlay(overlay) ? 'image' : 'video'} ${overlay.url}`)
    }
    return targets.join('\n')
  }, [timeline])
  useEffect(() => {
    if (probeSignature === '') {
      setSourceDims(new Map())
      return undefined
    }
    let stale = false
    const found = new Map<string, SourceDimensions>()
    const cleanups: Array<() => void> = []
    for (const target of probeSignature.split('\n')) {
      const separator = target.indexOf(' ')
      const kind = target.slice(0, separator)
      const url = target.slice(separator + 1)
      const record = (width: number, height: number) => {
        if (stale || width <= 0 || height <= 0) return
        found.set(url, { width, height })
        setSourceDims(new Map(found))
      }
      if (kind === 'image') {
        const probe = new Image()
        probe.onload = () => record(probe.naturalWidth, probe.naturalHeight)
        probe.src = url
        cleanups.push(() => {
          probe.onload = null
          probe.removeAttribute('src')
        })
      } else {
        const probe = document.createElement('video')
        probe.preload = 'metadata'
        probe.addEventListener(
          'loadedmetadata',
          () => record(probe.videoWidth, probe.videoHeight),
          { once: true },
        )
        probe.src = url
        cleanups.push(() => probe.removeAttribute('src'))
      }
    }
    return () => {
      stale = true
      for (const cleanup of cleanups) cleanup()
    }
  }, [probeSignature])

  // The output frame the preview letterboxes into (#176): the shared rule
  // over the current entries' known dimensions, composed with the project's
  // canvas preset (#273) — Auto is that rule untouched. Until anything is
  // known the fallback frame (16:9) applies — the historical default — and a
  // preset reshapes that fallback the same way it reshapes a real frame.
  //
  // Everything frame-relative follows from this one value: the stage's
  // aspect, and the letterboxing of each layer inside it. Overlay rectangles
  // (#145), text positions (#139) and zoom centres (#64) are fractions of
  // this frame, so they need no migration when the preset changes — they
  // stay proportional, which the component tests pin rather than assume.
  const frame = canvasFrameSize(
    timeline.entries.flatMap((entry) => {
      if (isSlateEntry(entry)) return []
      const dims = sourceDims.get(entry.url)
      // A cropped source presents its kept region (#255), then an oriented
      // source its oriented shape (#232), to the frame rule — crop before
      // orientation: a quarter-turned landscape clip is a portrait source.
      return dims === undefined
        ? []
        : [orientedDimensions(croppedDimensions(dims, entry.crop), entry.orientation)]
    }),
    timeline.canvasPreset,
  )
  const previewAspect = frameAspect(frame)
  // The transition's layer styles, from the frame's own aspect (#857): a
  // pattern reveal that keeps its proportions is drawn from it, exactly as
  // the export does.
  const layerStyles = overlap ? transitionLayerStyles(overlap, previewAspect) : undefined
  // A pattern transition's reveal (#857), wound for the mask once per
  // render for every incoming layer that carries it.
  const incomingFramePolygons =
    layerStyles?.incomingPolygons == null ? null : windRevealPolygons(layerStyles.incomingPolygons)
  useEffect(() => {
    onFrameSize?.({ width: frame.width, height: frame.height })
  }, [onFrameSize, frame.width, frame.height])

  // A source's own aspect for the crop placement rule (#255), from the same
  // probe that shapes the frame; undefined until (or unless) it reports.
  const sourceAspectOf = (url: string | undefined): number | undefined => {
    if (url === undefined) return undefined
    const dims = sourceDims.get(url)
    return dims === undefined || dims.height <= 0 ? undefined : dims.width / dims.height
  }
  // What a channel offset (#870) on this entry's media element needs: the
  // frame's width, and the element's orientation and crop scale.
  // Slices (#871) need the frame's height and the crop's translate too.
  const filterMedia = (entry: TimelineEntry | undefined): PreviewFilterMedia => {
    const placement = cropPlacementFor(entry?.crop, entry?.orientation, previewAspect, sourceAspectOf(entry?.url))
    return {
      framePx,
      frameHeightPx: previewAspect > 0 ? framePx / previewAspect : 0,
      orientation: entry?.orientation,
      cropScale: placement?.scale ?? 1,
      cropTranslateX: placement?.translateX ?? 0,
      cropTranslateY: placement?.translateY ?? 0,
      ...(entry === undefined ? {} : { pixelate: { frame } }),
    }
  }

  // The clip under the playhead, as its element is drawn: with the redactions
  // of the clips before it whose picture can still be on there (#1565).
  const primaryClips = primaryIsA ? clipsOn.a : clipsOn.b
  const primaryEntry = location?.entry
  const drawnEntry = useMemo(
    () => primaryEntry && withRedactionsOf(primaryClips, primaryEntry),
    [primaryClips, primaryEntry],
  )

  // Each element's zoom (#64) at its entry's current source time: the
  // primary element renders `location`'s entry, the incoming element (only
  // while the overlay is active) the transition's incoming entry — so a zoom
  // follows its clip through a transition on either side. Both derive from
  // the published sequence time, exactly like the transition styles, so a
  // rAF tick and a paused seek update them the same way. All easing lives in
  // zoomAt (#63); this component only maps its output to CSS.
  const primaryZoom = location
    ? zoomAt(timeline, location.index, location.sourceTime)
    : IDENTITY_ZOOM
  const incomingZoom = overlap ? zoomAt(timeline, overlap.index, overlap.sourceTime) : IDENTITY_ZOOM
  // Each element's picture effects (#862), from the same source times: the
  // shared resolver gives the look, and this component only maps it to CSS.
  const primaryLook = location
    ? pictureLookAt(timeline, location.index, location.sourceTime)
    : NO_PICTURE_LOOK
  const incomingLook = overlap
    ? pictureLookAt(timeline, overlap.index, overlap.sourceTime)
    : NO_PICTURE_LOOK

  /** The style an entry's picture is drawn with: its placement, colours and look. */
  const entryPictureStyle = (entry: TimelineEntry | undefined, look: PictureLook, zoom: ZoomState) =>
    withPictureFilters(
      withColorFilter(
        croppedOrientedMediaStyle(entry?.crop, entry?.orientation, previewAspect, sourceAspectOf(entry?.url)),
        entry?.colorAdjustments,
      ),
      look,
      zoom,
      filterMedia(entry),
    )
  /** That style on the entry's media element, which hides where a `CanvasPicture` draws it (#1479). */
  const entryMediaStyle = (entry: TimelineEntry | undefined, look: PictureLook, zoom: ZoomState) => {
    const style = entryPictureStyle(entry, look, zoom)
    return entry !== undefined && needsCanvasPicture(look, entry, previewPixelateGrid(look, frame) !== null)
      ? hiddenUnderCanvas(style)
      : style
  }
  const entryCanvasPicture = (
    entry: TimelineEntry,
    look: PictureLook,
    zoom: ZoomState,
    sourceRef: RefObject<HTMLVideoElement | HTMLImageElement | null>,
    sourceTime: number,
    testId: string,
  ) =>
    needsCanvasPicture(look, entry, previewPixelateGrid(look, frame) !== null) ? (
      <CanvasPicture
        sourceRef={sourceRef}
        crop={entry.crop}
        regions={entry.redactions}
        sourceTime={sourceTime}
        outPoint={entry.outPoint}
        style={entryPictureStyle({ ...entry, crop: undefined }, look, zoom)}
        testId={testId}
      />
    ) : null

  /**
   * Role-dependent props for one of the two stacked video slots, each a
   * layer card (the frame-shaped box transitions and zooms style) wrapping
   * the media element (which carries the clip's own looks — color filter,
   * #192, and orientation, #232 — so they ride the clip through overlaps
   * exactly like its pixels, while a push slides and a zoom magnifies the
   * *oriented* card). A still layer (#140) takes over its slot with an
   * <img> instead, so the video slot standing in that role hides as idle.
   */
  const videoSlotProps = (isA: boolean) => {
    const isPrimary = isA === primaryIsA
    // The slot's own element — what a blur backdrop (#259) samples.
    const slotVideoRef = isA ? videoARef : videoBRef
    if (isPrimary) {
      if (stillPrimary) {
        return {
          card: { className: 'preview-video preview-video-idle' },
          media: {},
          backdrop: null,
          canvasPicture: null,
          pixelate: null,
          redactions: null,
          layers: null,
        }
      }
      return {
        card: {
          className: 'preview-video',
          'data-testid': 'preview-video-card',
          style: withZoom(layerStyles?.outgoing, primaryZoom),
        },
        media: {
          'data-testid': 'preview-video',
          style: entryMediaStyle(drawnEntry, primaryLook, primaryZoom),
        },
        layers: (
          <PictureLayers look={primaryLook} zoom={primaryZoom} aspect={previewAspect} testId="preview-picture-layers" />
        ),
        backdrop: entryBackdrop(drawnEntry, slotVideoRef, location?.sourceTime),
        canvasPicture:
          location === null || drawnEntry === undefined
            ? null
            : entryCanvasPicture(
                drawnEntry, primaryLook, primaryZoom, slotVideoRef, location.sourceTime, 'preview-canvas-picture',
              ),
        pixelate:
          location === null || drawnEntry === undefined ? null : (
            <PixelateLayer
              sourceRef={slotVideoRef}
              crop={drawnEntry.crop}
              orientation={drawnEntry.orientation}
              colorAdjustments={drawnEntry.colorAdjustments}
              regions={drawnEntry.redactions}
              sourceTime={location.sourceTime}
              outPoint={drawnEntry.outPoint}
              look={primaryLook}
              zoom={primaryZoom}
              frame={frame}
              testId="preview-pixelate"
            />
          ),
        redactions:
          location === null || drawnEntry === undefined ? null : (
            <RegionOverlay
              sourceRef={slotVideoRef}
              crop={drawnEntry.crop}
              orientation={drawnEntry.orientation}
              regions={drawnEntry.redactions}
              spotlights={drawnEntry.spotlights}
              sourceTime={location.sourceTime}
              outPoint={drawnEntry.outPoint}
              testId="preview-redactions"
            />
          ),
      }
    }
    const videoOverlap = overlap !== undefined && !stillIncoming
    return {
      card: {
        className: `preview-video preview-video-incoming${videoOverlap ? '' : ' preview-video-idle'}`,
        style: videoOverlap ? withZoom(layerStyles?.incoming, incomingZoom, layerStyles?.incomingClip ?? null, layerStyles?.incomingEllipse ?? null, incomingFramePolygons) : undefined,
        'data-testid': videoOverlap ? 'preview-video-incoming-card' : undefined,
      },
      media: {
        style: videoOverlap
          ? entryMediaStyle(overlap.entry, incomingLook, incomingZoom)
          : undefined,
        'data-testid': videoOverlap ? 'preview-video-incoming' : undefined,
      },
      layers: videoOverlap ? (
        <PictureLayers
          look={incomingLook}
          zoom={incomingZoom}
          aspect={previewAspect}
          testId="preview-picture-layers-incoming"
        />
      ) : null,
      backdrop: videoOverlap ? entryBackdrop(overlap.entry, slotVideoRef, overlap.sourceTime) : null,
      canvasPicture: videoOverlap
        ? entryCanvasPicture(
            overlap.entry, incomingLook, incomingZoom, slotVideoRef, overlap.sourceTime, 'preview-canvas-picture-incoming',
          )
        : null,
      pixelate: videoOverlap ? (
        <PixelateLayer
          sourceRef={slotVideoRef}
          crop={overlap.entry.crop}
          orientation={overlap.entry.orientation}
          colorAdjustments={overlap.entry.colorAdjustments}
          regions={overlap.entry.redactions}
          sourceTime={overlap.sourceTime}
          outPoint={overlap.entry.outPoint}
          look={incomingLook}
          zoom={incomingZoom}
          frame={frame}
          testId="preview-pixelate-incoming"
        />
      ) : null,
      redactions:
        videoOverlap ? (
          <RegionOverlay
            sourceRef={slotVideoRef}
            crop={overlap.entry.crop}
            orientation={overlap.entry.orientation}
            regions={overlap.entry.redactions}
            spotlights={overlap.entry.spotlights}
            sourceTime={overlap.sourceTime}
            outPoint={overlap.entry.outPoint}
            testId="preview-redactions-incoming"
          />
        ) : null,
    }
  }
  const slotA = videoSlotProps(true)
  const slotB = videoSlotProps(false)

  return (
    <section className="panel preview-panel" aria-label="Preview">
      <div className="preview-header">
        <h2>Preview</h2>
        <Menu
          label="View"
          ariaLabel="Preview view"
          menuLabel="Preview view menu"
          className="preview-view-menu"
          items={viewItems(toggleFullScreen, fullScreenBlocked)}
        />
      </div>
      {/* Source preview (#403): one library clip alone, in place of the
          sequence. The sequence's stage and transport below are hidden, not
          unmounted — their elements keep their cued frames and state, so
          Back shows exactly what was there. */}
      {sourceClip !== null && (
        <SourcePreview
          clip={sourceClip}
          aspect={previewAspect}
          onBack={onExitSourcePreview ?? noop}
          pauseRef={sourcePauseRef}
          onAddToTimeline={onAddSourceToTimeline}
          onAddOverlay={onAddSourceAsOverlay}
          {...(stepSeconds === undefined ? {} : { stepSeconds })}
          {...(largeStepSeconds === undefined ? {} : { largeStepSeconds })}
        />
      )}
      {empty ? (
        <p className="placeholder" hidden={sourceMode}>
          Add clips to the timeline to preview your edit.
        </p>
      ) : (
        <div className="preview-player" hidden={sourceMode}>
          {/* Sized by CSS; sequence audio plays. Controls are the app's own.
              The stage is the layout box; the frame inside it (#176) renders
              at exactly the export frame's aspect ratio — the CSS variable
              drives the frame's fit-inside math. */}
          <div
            ref={stageRef}
            className="preview-stage"
            style={{ '--preview-aspect': String(previewAspect) } as CSSProperties}
            data-testid="preview-stage"
            {...(fullScreen ? { tabIndex: -1 } : {})}
          >
            <div className="preview-frame" data-testid="preview-frame" ref={setFrameElement}>
              <div {...slotA.card}>
                {slotA.backdrop}
                <video ref={videoARef} playsInline preload="auto" className="preview-media" {...slotA.media} />
                {slotA.canvasPicture}
                {slotA.pixelate}
                {slotA.redactions}
                {slotA.layers}
              </div>
              <div {...slotB.card}>
                {slotB.backdrop}
                <video ref={videoBRef} playsInline preload="auto" className="preview-media" {...slotB.media} />
                {slotB.canvasPicture}
                {slotB.pixelate}
                {slotB.redactions}
                {slotB.layers}
              </div>
              {/* Still layers (#140): an <img> in the same stacked slot,
                  sharing the video layers' classes so transitions and zooms
                  style it identically. Decorative — the still's name is
                  announced by the now-playing line below. A slate (#143)
                  renders as its flat color instead: same slot, same styles,
                  no media behind it. */}
              {slatePrimary && location ? (
                <div
                  className="preview-video"
                  data-testid="preview-slate"
                  style={withPictureFilters(
                    {
                      ...withZoom(layerStyles?.outgoing, primaryZoom),
                      backgroundColor: location.entry.color,
                    },
                    primaryLook,
                    primaryZoom,
                    filterMedia(undefined),
                  )}
                >
                  <PictureLayers look={primaryLook} zoom={primaryZoom} aspect={previewAspect} testId="preview-picture-layers" />
                </div>
              ) : (
                stillPrimary &&
                location && (
                  <div
                    className="preview-video"
                    data-testid="preview-image-card"
                    style={withZoom(layerStyles?.outgoing, primaryZoom)}
                  >
                    {entryBackdrop(location.entry, stillImageRef, location.sourceTime)}
                    <img
                      ref={stillImageRef}
                      className="preview-media"
                      data-testid="preview-image"
                      alt=""
                      src={location.entry.url}
                      style={entryMediaStyle(location.entry, primaryLook, primaryZoom)}
                    />
                    {entryCanvasPicture(
                      location.entry, primaryLook, primaryZoom, stillImageRef, location.sourceTime, 'preview-canvas-picture',
                    )}
                    <PixelateLayer
                      sourceRef={stillImageRef}
                      crop={location.entry.crop}
                      orientation={location.entry.orientation}
                      colorAdjustments={location.entry.colorAdjustments}
                      regions={location.entry.redactions}
                      sourceTime={location.sourceTime}
                      outPoint={location.entry.outPoint}
                      look={primaryLook}
                      zoom={primaryZoom}
                      frame={frame}
                      testId="preview-pixelate"
                    />
                    <RegionOverlay
                      sourceRef={stillImageRef}
                      crop={location.entry.crop}
                      orientation={location.entry.orientation}
                      regions={location.entry.redactions}
                      spotlights={location.entry.spotlights}
                      sourceTime={location.sourceTime}
                      outPoint={location.entry.outPoint}
                      testId="preview-redactions-still"
                    />
                    <PictureLayers look={primaryLook} zoom={primaryZoom} aspect={previewAspect} testId="preview-picture-layers" />
                  </div>
                )
              )}
              {slateIncoming && overlap ? (
                <div
                  className="preview-video preview-video-incoming"
                  data-testid="preview-slate-incoming"
                  style={withPictureFilters(
                    {
                      ...withZoom(layerStyles?.incoming, incomingZoom, layerStyles?.incomingClip ?? null, layerStyles?.incomingEllipse ?? null, incomingFramePolygons),
                      backgroundColor: overlap.entry.color,
                    },
                    incomingLook,
                    incomingZoom,
                    filterMedia(undefined),
                  )}
                >
                  <PictureLayers
                    look={incomingLook}
                    zoom={incomingZoom}
                    aspect={previewAspect}
                    testId="preview-picture-layers-incoming"
                  />
                </div>
              ) : (
                stillIncoming &&
                overlap && (
                  <div
                    className="preview-video preview-video-incoming"
                    data-testid="preview-image-incoming-card"
                    style={withZoom(layerStyles?.incoming, incomingZoom, layerStyles?.incomingClip ?? null, layerStyles?.incomingEllipse ?? null, incomingFramePolygons)}
                  >
                    {entryBackdrop(overlap.entry, stillIncomingImageRef, overlap.sourceTime)}
                    <img
                      ref={stillIncomingImageRef}
                      className="preview-media"
                      data-testid="preview-image-incoming"
                      alt=""
                      src={overlap.entry.url}
                      style={entryMediaStyle(overlap.entry, incomingLook, incomingZoom)}
                    />
                    {entryCanvasPicture(
                      overlap.entry, incomingLook, incomingZoom, stillIncomingImageRef, overlap.sourceTime,
                      'preview-canvas-picture-incoming',
                    )}
                    <PixelateLayer
                      sourceRef={stillIncomingImageRef}
                      crop={overlap.entry.crop}
                      orientation={overlap.entry.orientation}
                      colorAdjustments={overlap.entry.colorAdjustments}
                      regions={overlap.entry.redactions}
                      sourceTime={overlap.sourceTime}
                      outPoint={overlap.entry.outPoint}
                      look={incomingLook}
                      zoom={incomingZoom}
                      frame={frame}
                      testId="preview-pixelate-incoming"
                    />
                    <RegionOverlay
                      sourceRef={stillIncomingImageRef}
                      crop={overlap.entry.crop}
                      orientation={overlap.entry.orientation}
                      regions={overlap.entry.redactions}
                      spotlights={overlap.entry.spotlights}
                      sourceTime={overlap.sourceTime}
                      outPoint={overlap.entry.outPoint}
                      testId="preview-redactions-still-incoming"
                    />
                    <PictureLayers
                      look={incomingLook}
                      zoom={incomingZoom}
                      aspect={previewAspect}
                      testId="preview-picture-layers-incoming"
                    />
                  </div>
                )
              )}
              {/* A fade-through-color's veil (#181): a full-frame color layer
                  above the outgoing and incoming clips — the dip itself — but
                  beneath overlay video layers and text overlays, exactly
                  where the export paints it. */}
              {overlap && layerStyles?.veil && (
                <div className="preview-veil" data-testid="preview-veil" style={layerStyles.veil} />
              )}
              {/* Overlay video layers (#145): one <video> per layer, kept
                  mounted for the overlay's lifetime (so scrubbing never
                  re-loads a source) and positioned at its fractional rectangle
                  within the stage — the same frame proxy text overlays and
                  zoom fractions address. The clip letterboxes inside the
                  rectangle (object-fit: contain) with transparent gutters, so
                  the base video shows through rather than black bars.
                  Stacking, bottom to top: base video/still layers (transitions
                  and zooms apply to those), then overlay layers in add order,
                  then text overlays — a title is never hidden by a
                  picture-in-picture. Visibility is declarative from the
                  published time (hidden outside the window); playback and
                  audio follow via syncVideoOverlays each frame. */}
              {videoOverlays.map((stored, index) => {
                const active = videoOverlayPlaybackAt(stored, drawnTime).shouldPlay
                // Its Moves (#834): the placement at this moment of its
                // window, the export's `overlayPlacedAt`. The card, outline,
                // mask, border and shadow below all read it; with no Moves
                // it is the stored overlay itself.
                const overlay = overlayPlacedAt(stored, drawnTime)
                // The overlay's card is its fractional rectangle; the media
                // element inside carries the clip's own looks (filter,
                // orientation) — the base slots' split, at rectangle scale.
                // The card's aspect is the rectangle's: frame aspect times
                // the fractions' ratio (both resolve against the frame).
                const cardAspect =
                  overlay.height > 0 ? previewAspect * (overlay.width / overlay.height) : 0
                // The overlay's outline (#791): its picture — crop and
                // orientation, letterboxed in the card — in frame fractions,
                // the export's `overlayPictureRect`. The shape mask, border
                // and shadow are drawn on it, so they follow what a crop
                // kept. Until the source's dimensions are probed it is the
                // card itself, as the crop placement waits for the same probe.
                const outline = overlayOutline(overlay, sourceDims.get(overlay.url), frame)
                // Shape mask (#266): the card's box is the placed rectangle,
                // so the shared rule's clip-path insets to the outline inside
                // it — after crop/orientation shaped the picture. Mask-free
                // overlays get no clipPath key at all (the #255 discipline).
                const clipPath = maskClipPath(overlay.shapeMask, overlay, outline)
                const overlayTime = insideEnd(videoOverlayPlaybackAt(overlay, drawnTime).sourceTime, overlay)
                // The overlay's own zoom (#699), the export's
                // `zoomRectWithin`: the picture and its regions magnify
                // inside the card, which clips them while it zooms.
                const overlayZoom = overlayZoomAt(overlay, overlayTime)
                // The overlay's picture effects (#872), read in its on-screen
                // time, as the export reads them (`overlayPictureLookAt`).
                // Their card is the outline: `overlayLookStyles` says how
                // the preview draws them on it.
                const look = overlayPictureLookAt(overlay, drawnTime, overlayTime)
                // Pixelate (#872, step 3b(ii)): `OverlayPixelateLayer`'s
                // canvas draws the picture, with its colour adjustments and
                // every other filter, so the element is hidden under it
                // and filters nothing, as an entry's is.
                const pixelate = overlayPixelateGeometry(look, overlay, outline, overlayZoom, frame)
                // Or `CanvasPicture` draws it, where an entry's would be:
                // already cropped, so the styles for it have no crop.
                const onCanvas = active && needsCanvasPicture(look, overlay, pixelate !== null)
                const styledCrop = onCanvas ? undefined : overlay.crop
                const overlayCrop = cropPlacementFor(
                  styledCrop,
                  overlay.orientation,
                  cardAspect,
                  sourceAspectOf(overlay.url),
                )
                const lookStyles = overlayLookStyles(look, overlay, outline, overlayZoom, {
                  framePx,
                  frameAspect: previewAspect,
                  orientation: overlay.orientation,
                  crop: {
                    scale: overlayCrop?.scale ?? 1,
                    translateX: overlayCrop?.translateX ?? 0,
                    translateY: overlayCrop?.translateY ?? 0,
                  },
                })
                const cardClipPath = clipPath ?? lookStyles.clipPath
                const pictureStyle = withColorFilter(
                  croppedOrientedMediaStyle(
                    styledCrop,
                    overlay.orientation,
                    cardAspect,
                    sourceAspectOf(overlay.url),
                  ),
                  overlay.colorAdjustments,
                )
                const mediaStyle =
                  pixelate !== null || onCanvas
                    ? hiddenUnderCanvas(pictureStyle)
                    : withLookFilter(pictureStyle, lookStyles.filter)
                const border = overlay.border
                const shadow = overlay.shadow
                return (
                  <Fragment key={`${overlay.id} ${overlayRemounts.get(overlay.id) ?? 0}`}>
                  {active && shadow !== undefined && (
                    <OverlayShadowLayer
                      overlay={{ ...overlay, ...outline, shadow }}
                      testId={`preview-overlay-shadow-${index}`}
                    />
                  )}
                  {active && border !== undefined && (
                    <OverlayBorderLayer
                      overlay={{ ...overlay, ...outline, border }}
                      testId={`preview-overlay-border-${index}`}
                    />
                  )}
                  <div
                    className={`preview-overlay-video${active ? '' : ' preview-overlay-hidden'}`}
                    data-testid={`preview-overlay-card-${index}`}
                    style={{
                      left: `${overlay.x * 100}%`,
                      top: `${overlay.y * 100}%`,
                      width: `${overlay.width * 100}%`,
                      height: `${overlay.height * 100}%`,
                      ...(cardClipPath === undefined ? {} : { clipPath: cardClipPath }),
                      ...(overlayZoom.scale === 1 ? {} : { overflow: 'hidden' }),
                    }}
                  >
                    {/* Always mounted, so a zoom starting or ending never
                        remounts the media element (and reloads its source). */}
                    <div
                      className="preview-overlay-zoom"
                      data-testid={`preview-overlay-zoom-${index}`}
                      style={overlayZoomStyle(overlayZoom)}
                    >
                      {/* A still overlay (#294) is an <img>, exactly as a
                          still sequence entry is (#140) — no element to drive,
                          and a transparent PNG's alpha shows the layers below
                          it through, since the card paints no background. */}
                      {isImageOverlay(overlay) ? (
                        <img
                          ref={(element) => {
                            overlayMediaRef(overlay.id).current = element
                          }}
                          src={overlay.url}
                          alt=""
                          className="preview-media"
                          data-testid={`preview-overlay-${index}`}
                          style={mediaStyle}
                        />
                      ) : (
                        <video
                          ref={(element) => {
                            overlayRefs.current.set(overlay.id, element)
                            overlayMediaRef(overlay.id).current = element
                          }}
                          src={overlay.url}
                          preload="auto"
                          playsInline
                          className="preview-media"
                          data-testid={`preview-overlay-${index}`}
                          style={mediaStyle}
                        />
                      )}
                      {onCanvas && (
                        <CanvasPicture
                          sourceRef={overlayMediaRef(overlay.id)}
                          crop={overlay.crop}
                          regions={overlay.redactions}
                          sourceTime={overlayTime}
                          outPoint={overlay.outPoint}
                          style={withLookFilter(pictureStyle, lookStyles.filter)}
                          testId={`preview-overlay-canvas-picture-${index}`}
                        />
                      )}
                      {active && pixelate !== null && (
                        <OverlayPixelateLayer
                          sourceRef={overlayMediaRef(overlay.id)}
                          crop={overlay.crop}
                          orientation={overlay.orientation}
                          colorAdjustments={overlay.colorAdjustments}
                          regions={overlay.redactions}
                          sourceTime={overlayTime}
                          outPoint={overlay.outPoint}
                          look={look}
                          geometry={pixelate}
                          zoom={overlayZoom}
                          testId={`preview-overlay-pixelate-${index}`}
                        />
                      )}
                      <RegionOverlay
                        sourceRef={overlayMediaRef(overlay.id)}
                        crop={overlay.crop}
                        orientation={overlay.orientation}
                        regions={overlay.redactions}
                        spotlights={overlay.spotlights}
                        sourceTime={overlayTime}
                        outPoint={overlay.outPoint}
                        testId={`preview-overlay-redactions-${index}`}
                      />
                    </div>
                    {/* The look's layers (#872) over the outline, outside the
                        zoom (they stay on the outline while the picture
                        magnifies, as an entry's stay on its card) and inside
                        the card, so its shape mask cuts them with the
                        picture. After the regions, as the export draws them. */}
                    {lookStyles.layersBox !== undefined && (
                      <div
                        className="preview-overlay-look"
                        data-testid={`preview-overlay-look-${index}`}
                        style={lookStyles.layersBox}
                      >
                        <PictureLayers
                          look={look}
                          zoom={IDENTITY_ZOOM}
                          aspect={lookStyles.outlineAspect}
                          testId={`preview-overlay-picture-layers-${index}`}
                        />
                      </div>
                    )}
                  </div>
                  </Fragment>
                )
              })}
              <ShapeLayer
                groups={shapeGroupsOf(timeline)}
                time={drawnTime}
              />
              {/* The progress bar (#1292): above the shapes, below text. */}
              {timeline.progressBar !== undefined && (
                <ProgressBarLayer
                  bar={timeline.progressBar}
                  markerTimes={progressBarMarkerTimes}
                  time={drawnTime}
                  total={total}
                />
              )}
              {/* Text overlays (#139): items whose window covers the published
                  sequence time, drawn above the composed frame. Stacking order,
                  bottom to top: video/still layers (transitions and zooms apply
                  to them below), then overlays in add order — an overlay never
                  zooms or slides with a clip; it annotates the output frame.
                  Position is the block's centre in frame fractions; size is a
                  fraction of the frame height, realized via container-query
                  height units against the stage (the frame proxy the preview
                  already letterboxes real sources into). Declarative from the
                  published time, so playing, pausing, and scrubbing all show
                  exactly the overlays for the current instant. */}
              {textsOf(timeline).map(
                (text, index) => {
                  if (!textActiveAt(text, drawnTime)) return null
                  // The entrance and the fades (#177, #1422), from the one
                  // function the export's canvas draws from. A text in its
                  // place keeps the stylesheet's centring transform.
                  const { offsetY, scale, opacity, typed } = textMotionAt(text, drawnTime)
                  return (
                    <p
                      key={text.id}
                      className="preview-text"
                      data-testid={`preview-text-${index}`}
                      style={{
                        left: `${text.x * 100}%`,
                        top: `${text.y * 100}%`,
                        fontSize: `${text.size * 100}cqh`,
                        fontFamily: textFontStack(text.font),
                        fontWeight: text.bold ? 700 : 400,
                        fontStyle: text.italic ? 'italic' : 'normal',
                        color: text.color,
                        opacity,
                        ...(offsetY === 0 && scale === 1
                          ? {}
                          : {
                              transform: `translate(-50%, calc(-50% + ${offsetY * 100}cqh)) scale(${scale})`,
                            }),
                      }}
                    >
                      {/* While it is typed (#1423), the letters to come are
                          laid out unseen, so the typed ones stay put. */}
                      {typed === undefined ? (
                        text.content
                      ) : (
                        <>
                          {typed}
                          <span className="preview-text-untyped">{text.content.slice(typed.length)}</span>
                        </>
                      )}
                    </p>
                  )
                },
              )}
              {/* The sequence's end fades (#1232): a full-frame black layer
                  over everything, text included, at the opacity the export
                  paints its black fill with (sequenceFade.ts). Mounted only
                  while a fade darkens the frame. */}
              {sequenceFadeAlpha > 0 && (
                <div
                  className="preview-sequence-fade"
                  data-testid="preview-sequence-fade"
                  style={{ opacity: sequenceFadeAlpha }}
                />
              )}
            </div>
          </div>
          {/* One element per audio track (#103), driven by syncAudioTracks.
              Sound only — nothing rendered, nothing announced. Keyed by track
              id so retiming or trimming a track never re-creates (and never
              re-loads) another track's element. */}
          {audioTracks.map((track, index) => (
            <audio
              key={track.id}
              ref={(element) => {
                audioRefs.current.set(track.id, element)
              }}
              src={track.url}
              preload="auto"
              data-testid={`preview-audio-${index}`}
            />
          ))}
          <div className="preview-controls">
            <button
              type="button"
              aria-label={playing ? 'Pause preview' : 'Play preview'}
              onClick={playing ? pause : play}
            >
              <TransportIcon kind={playing ? 'pause' : 'play'} />
            </button>
            {/* Jump to cuts (#391): the playhead lands exactly on the
                adjacent boundary — entry cuts, both edges of a transition
                blend, the sequence ends — the same instants split, freeze
                and range marks act on. Keyboard: ↑ / ↓. The transport only
                renders with a sequence to jump in (the empty placeholder
                replaces it), and at an extreme the jump clamps there — so
                the buttons never need a disabled state. */}
            <button
              type="button"
              data-testid="preview-jump-previous"
              aria-label="Jump to previous cut"
              title="Jump the playhead to the previous cut or transition edge (↑)"
              onClick={() =>
                seek(previousBoundary(navigationBoundaries(timeline), Math.min(sequenceTime, total)))
              }
            >
              <TransportIcon kind="previous" />
            </button>
            <button
              type="button"
              data-testid="preview-jump-next"
              aria-label="Jump to next cut"
              title="Jump the playhead to the next cut or transition edge (↓)"
              onClick={() =>
                seek(nextBoundary(navigationBoundaries(timeline), Math.min(sequenceTime, total)))
              }
            >
              <TransportIcon kind="next" />
            </button>
            {/* Export-range marks (#385): each button records the playhead's
                position as the range's start or end; the export modal offers
                the span when both are set the right way round. Session-only
                state — marks live in App component state, never in the
                project file, so they are gone on reload by design. Compact
                glyphs since #417, with I / O as their keys; the name carries
                the meaning the glyph alone lacks. */}
            <button
              type="button"
              data-testid="preview-mark-in"
              aria-label="Mark in"
              title="Mark the start of the export range at the playhead (I) — marks last for this session only"
              disabled={timeline.entries.length === 0 || onMarkIn === undefined}
              onClick={() => onMarkIn?.(Math.min(sequenceTime, total))}
            >
              ⇥
            </button>
            <button
              type="button"
              data-testid="preview-mark-out"
              aria-label="Mark out"
              title="Mark the end of the export range at the playhead (O) — marks last for this session only"
              disabled={timeline.entries.length === 0 || onMarkOut === undefined}
              onClick={() => onMarkOut?.(Math.min(sequenceTime, total))}
            >
              ⇤
            </button>
            {/* Loop (#459, the approved #392): plays the marked span on
                repeat — reaching the mark-out jumps back to the mark-in
                and carries on until paused — or the whole sequence when no
                valid span is marked. A pressed toggle rather than a mode
                elsewhere, because it belongs with the marks it repeats;
                session-only like them. It needs marks for nothing, so it is
                never disabled while there is a sequence to play. */}
            <button
              type="button"
              data-testid="preview-loop"
              aria-label="Loop playback"
              aria-pressed={loop}
              title="Loop playback: repeat the marked range, or the whole sequence when no range is marked"
              onClick={() => setLoop((on) => !on)}
            >
              <TransportIcon kind="loop" />
            </button>
            {/* Review speed (#522, the approved #515): how fast the preview
                plays, for finding a moment in a long take without watching
                it at length. One `select` rather than a button per rate —
                the transport is the row #395 called too busy, and a select
                shows the current rate in the space of one control. Named
                *Review speed*, never *Speed*, so it cannot be read as the
                speed-segment effect, which does change the output; this
                changes nothing but the watching. */}
            <select
              className="preview-review-speed"
              data-testid="preview-review-speed"
              aria-label="Review speed"
              title="How fast the preview plays (R) — this session only, never in an export; it multiplies with a clip's own speed segments"
              value={reviewRate}
              onChange={(event) => setReviewRate(Number(event.target.value) as ReviewRate)}
            >
              {REVIEW_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {formatReviewRate(rate)}
                </option>
              ))}
            </select>
            {/* Frame ▾ (#417, from the approved redesign #401 / feedback
                #395 — the customer named the preview as the busiest region
                and asked for Split to live here too): the frame-level
                actions behind one labelled menu. Each item calls exactly
                what its former button called, with the same disabled rule —
                the razor (#190) where there is nothing to split (a boundary,
                a transition overlap; see splitTargetAt); Save frame (#237)
                and both Freeze frame placements (#379) where there is no
                frame to compose or no App wiring. The placement `<select>`
                is gone: the freeze item you pick is the placement. */}
            <Menu
              label="Frame"
              menuLabel="Frame menu"
              className="preview-frame-menu"
              testId="preview-frame-menu"
              items={frameItems}
            />
            {(markIn !== null || markOut !== null) && (
              <button
                type="button"
                data-testid="preview-clear-marks"
                title="Clear the export range marks"
                onClick={() => onClearMarks?.()}
              >
                ✕ Marks
              </button>
            )}
            <div className="preview-seek">
              {markedSpan !== null && (
                <span
                  className="preview-marked-range"
                  data-testid="preview-marked-range"
                  title={`Marked range: ${formatDuration(markedSpan.start)} – ${formatDuration(markedSpan.end)}`}
                  style={{
                    left: `${(markedSpan.start / total) * 100}%`,
                    width: `${((markedSpan.end - markedSpan.start) / total) * 100}%`,
                  }}
                />
              )}
              {/* Each mark shows on its own the moment it is set (#399): a
                  bracket at its position, opening right for in and left for
                  out, so a lone mark — or an inverted pair, which offers no
                  span — is still somewhere the eye can find it. The band
                  above needs both marks; these need one. */}
              {markIn !== null && total > 0 && (
                <span
                  className="preview-mark preview-mark-in"
                  data-testid="preview-mark-in-marker"
                  title={`Mark in: ${formatDuration(Math.min(markIn, total))}`}
                  style={{ left: `${(Math.min(markIn, total) / total) * 100}%` }}
                />
              )}
              {markOut !== null && total > 0 && (
                <span
                  className="preview-mark preview-mark-out"
                  data-testid="preview-mark-out-marker"
                  title={`Mark out: ${formatDuration(Math.min(markOut, total))}`}
                  style={{ left: `${(Math.min(markOut, total) / total) * 100}%` }}
                />
              )}
              {/* The snap tick (#391): a brief flash where the committed
                  seek just landed by snapping, so the adjustment is visible
                  rather than mysterious. */}
              {snapTick !== null && total > 0 && (
                <span
                  className="preview-snap-tick"
                  data-testid="preview-snap-tick"
                  style={{ left: `${(Math.min(snapTick, total) / total) * 100}%` }}
                />
              )}
              {/* Chapter markers (#487): a numbered tick below the track at
                  each marker inside the sequence, painted above the input
                  so it can be pressed with the thumb parked on it. The
                  number is the chapter's order; the name is the tick's
                  accessible name and its hover title, and the readout
                  beside the bar says it when the playhead is on the marker.
                  Nothing here changes the row's height — the ticks are
                  positioned, like the marks and the snap tick. */}
              {total > 0 &&
                markers.map((marker, index) =>
                  marker.time > total ? null : (
                    <span
                      key={marker.id}
                      className="preview-marker"
                      data-testid="preview-marker"
                      data-marker-time={marker.time}
                      style={{ left: `${(marker.time / total) * 100}%` }}
                    >
                      <Menu
                        label={<span className="preview-marker-badge">{index + 1}</span>}
                        caret={false}
                        ariaLabel={`Chapter marker ${marker.name} at ${formatDuration(marker.time)}`}
                        menuLabel={`Chapter marker ${marker.name}`}
                        title={marker.name}
                        triggerClassName="preview-marker-tick"
                        items={[
                          {
                            kind: 'action',
                            label: 'Rename…',
                            disabled: onRenameMarker === undefined,
                            onSelect: () => setNamingMarkerId(marker.id),
                          },
                          {
                            kind: 'action',
                            label: 'Move to playhead',
                            disabled: onMoveMarker === undefined,
                            onSelect: () =>
                              onMoveMarker?.(marker.id, markerTime(Math.min(sequenceTime, total))),
                          },
                          {
                            kind: 'action',
                            label: 'Remove',
                            disabled: onRemoveMarker === undefined,
                            onSelect: () => onRemoveMarker?.(marker.id),
                          },
                        ]}
                      />
                    </span>
                  ),
                )}
              <input
                type="range"
                aria-label="Seek within sequence"
                title="Releasing near a cut snaps onto it; hold Alt while releasing to place freely"
                min={0}
                max={total}
                step={0.01}
                value={Math.min(sequenceTime, total)}
                onChange={(event) => seekFromSlider(Number(event.target.value))}
                onPointerDown={releaseSnapHold}
                onPointerUp={commitSeekWithSnap}
                onClick={releaseSnapHold}
                onKeyDown={releaseSnapHold}
              />
            </div>
            <span className="preview-position" data-testid="preview-position">
              {formatDuration(Math.min(sequenceTime, total))} / {formatDuration(total)}
              {/* The rate beside the playhead while it is not 1× (#522), so
                  a preview running fast reads as a choice rather than a bug
                  — and beside the time, where the eye already is, rather
                  than only in the transport row. At 1× it says nothing, and
                  the row is exactly as it was (#395). */}
              {reviewRate !== DEFAULT_REVIEW_RATE && (
                <span className="preview-position-review-rate" data-testid="preview-review-rate">
                  {' · '}
                  {formatReviewRate(reviewRate)}
                </span>
              )}
              {(() => {
                const current = markerAt(timeline, Math.min(sequenceTime, total), MARKER_READOUT_TOLERANCE)
                return current === null ? null : (
                  <span className="preview-position-marker" data-testid="preview-position-marker">
                    {' · '}
                    {current.name}
                  </span>
                )
              })()}
            </span>
            {markers.some((marker) => marker.time > total) && (
              /* A marker past the sequence's end is kept, not drawn (#487):
                 said here so it is not lost silently. */
              <span className="preview-markers-beyond" data-testid="preview-markers-beyond">
                {(() => {
                  const beyond = markers.filter((marker) => marker.time > total).length
                  return `${beyond} chapter marker${beyond === 1 ? '' : 's'} past the end`
                })()}
              </span>
            )}
            {namingMarker !== null && (
              /* The inline name field (#487), the NameField the rows use
                 (#405): opens on the marker's current name selected; Enter
                 or clicking away commits, Escape (or an empty name) keeps
                 what it had. */
              <span className="preview-marker-naming" data-testid="preview-marker-naming">
                <span>Chapter at {formatDuration(namingMarker.time)}:</span>
                <NameField
                  key={namingMarker.id}
                  label={`Name of chapter marker at ${formatDuration(namingMarker.time)}`}
                  value={namingMarker.name}
                  onCommit={(name) => {
                    onRenameMarker?.(namingMarker.id, name)
                    setNamingMarkerId(null)
                  }}
                  onCancel={() => setNamingMarkerId(null)}
                />
              </span>
            )}
          </div>
          {saveFrameError !== null && (
            <p className="preview-save-frame-error" role="alert">
              Could not save the frame: {saveFrameError}
            </p>
          )}
          {freezeError !== null && (
            <p className="preview-save-frame-error" role="alert">
              Could not freeze the frame: {freezeError}
            </p>
          )}
          {location && (
            <p className="preview-now-playing" data-testid="preview-now-playing">
              Clip {location.index + 1} of {timeline.entries.length}: {location.entry.name}
              {overlap ? ` → ${overlap.entry.name} (${transitionLabel(overlap.type)})` : ''}
            </p>
          )}
        </div>
      )}
      {/* Rendered at the panel level, not inside the player block: `?`
          answers even while the timeline is empty (#203). */}
      {pendingCut !== null && (
        <ConfirmDialog
          title="Cut out marked range?"
          body={pendingCut.summary}
          confirmLabel="Cut out"
          onCancel={() => setPendingCut(null)}
          onConfirm={() => {
            setPendingCut(null)
            performCut(pendingCut.from, pendingCut.to)
          }}
        />
      )}
      {helpOpen && (
        <ShortcutHelpDialog
          onClose={() => setHelpOpen(false)}
          {...(stepSeconds === undefined ? {} : { stepSeconds })}
          {...(largeStepSeconds === undefined ? {} : { largeStepSeconds })}
        />
      )}
    </section>
  )
}
