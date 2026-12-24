import { Fragment, useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { anchorOf, rangeSelection, toggledSelection } from '../lib/selection'
import type { Selection, Selections } from '../lib/selection'
import { textName } from '../lib/trackLayout'
import type {
  AudioTrack,
  ColorAdjustments,
  ColorLook,
  RemapSpec,
  SequenceFadeEnd,
  TextOverlaySpec,
  TimelineEntry,
  TimelineState,
  TransitionSpec,
  TransitionType,
  VideoOverlay,
  ImageOverlayPlacement,
  OverlayPlacement,
  VideoOverlayPlacement,
  ZoomSpec,
} from '../lib/timeline'
import {
  COLOR_ADJUSTMENT_IDENTITY,
  COLOR_ADJUSTMENT_MAX,
  COLOR_ADJUSTMENT_MIN,
  COLOR_LOOKS,
} from '../lib/colorAdjustments'
import { MAX_VOLUME } from '../lib/volume'
import { MAINS_FREQUENCIES } from '../lib/cleanUpVoice'
import type { MainsHz } from '../lib/cleanUpVoice'
import { localMainsHz } from '../lib/mainsFrequency'
import type { VolumeChange, VolumeChangeSpec } from '../lib/volumeChange'
import { defaultVolumeChangeFor } from '../lib/volumeChange'
import { ORIENTATION_ROTATIONS } from '../lib/orientation'
import type { Orientation } from '../lib/orientation'
import type { Crop } from '../lib/crop'
import type { CropSubject } from '../lib/frameEditor'
import { DEFAULT_FILL_COLOR } from '../lib/backgroundFill'
import type { BackgroundFill, BackgroundFillInput } from '../lib/backgroundFill'
import { DEFAULT_ROUNDED_RADIUS, MAX_ROUNDED_RADIUS } from '../lib/shapeMask'
import type { RedactionRegion, RedactionStyle } from '../lib/redaction'
import {
  DEFAULT_BLUR_STRENGTH,
  DEFAULT_PIXELATE_BLOCK,
  DEFAULT_REDACTION_COLOR,
  DEFAULT_REDACTION_STYLE,
  DEFAULT_REGION_RECT,
  MAX_REDACTION_STRENGTH,
  MIN_WINDOW_SECONDS,
} from '../lib/redaction'
import type { SpotlightRegion, SpotlightShape } from '../lib/spotlight'
import {
  DEFAULT_SPOTLIGHT_DIM,
  DEFAULT_SPOTLIGHT_RECT,
  DEFAULT_SPOTLIGHT_SHAPE,
  MAX_SPOTLIGHT_SOFTEN,
  softenOf,
} from '../lib/spotlight'
import type { ShapeMask, ShapeMaskInput } from '../lib/shapeMask'
import type { OverlayBorder } from '../lib/overlayBorder'
import {
  DEFAULT_OVERLAY_BORDER_COLOR,
  DEFAULT_OVERLAY_BORDER_PX,
  MAX_OVERLAY_BORDER,
} from '../lib/overlayBorder'
import type { OverlayShadow } from '../lib/overlayShadow'
import {
  DEFAULT_OVERLAY_SHADOW_BLUR_PX,
  DEFAULT_OVERLAY_SHADOW_COLOR,
  DEFAULT_OVERLAY_SHADOW_OFFSET_PX,
  DEFAULT_OVERLAY_SHADOW_OPACITY,
  MAX_OVERLAY_SHADOW_BLUR,
  MAX_OVERLAY_SHADOW_OFFSET,
} from '../lib/overlayShadow'
import {
  DEFAULT_GAP_DURATION,
  DEFAULT_SEQUENCE_FADE_DURATION,
  DEFAULT_TRANSITION_DURATION,
  audioTracksOf,
  boundaryTransitions,
  transitionEverywhereChanges,
  defaultZoomFor,
  effectiveDuration,
  entryOutputDuration,
  isGapEntry,
  isSlateEntry,
  isImageOverlay,
  isStillEntry,
  markersOf,
  pictureEffectsForEntry,
  remapsForEntry,
  rangeCutRipple,
  remapsOf,
  sequenceFadeOf,
  sequenceFadeRoom,
  shapeGroupsOf,
  textsOf,
  totalDuration,
  endWithVideoOutPoint,
  fitPhotosShare,
  repeatToEndPlan,
  videoOverlaysOf,
  zoomsForEntry,
} from '../lib/timeline'
import { DEFAULT_DUCK_LEVEL } from '../lib/gain'
import { transitionRegistry } from '../lib/transitionRender'
import {
  defaultPictureEffectWindow,
  pictureEffectNames,
  pictureEffectParamsFor,
  pictureEffectRegistry,
} from '../lib/pictureEffect'
import type { OverlayPictureEffect, PictureEffectSpec } from '../lib/pictureEffect'
import { defaultPauseFor, defaultSpeedFor } from '../lib/remap'
import {
  DEFAULT_SUBTITLE_STYLE,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  subtitleStylesEqual,
  TEXT_ENTRANCES,
  TEXT_ENTRANCE_LABELS,
  TEXT_EXITS,
  TEXT_EXIT_LABELS,
  textEntranceChoice,
  textExitChoice,
  withTextEntrance,
  withTextExit,
} from '../lib/textOverlay'
import type { SubtitleStyle, TextOverlay } from '../lib/textOverlay'
import { FontSelect } from './FontSelect'
import { MIN_OVERLAY_SIZE, overlayOutputDuration, overlayPlacementOf } from '../lib/videoOverlay'
import type { OverlayMoveSpec } from '../lib/overlayMove'
import { defaultMoveFor } from '../lib/overlayMove'
import type {
  ArrowEnds,
  ArrowHeads,
  ArrowHeadSize,
  ArrowShape,
  BadgeShape,
  BoxShape,
  LineStyle,
  Shape,
  ShapeGroup,
  ShapeEntrance,
  ShapeGroupSpec,
  ShapeKind,
} from '../lib/shapes'
import {
  ARROW_HEAD_LABELS,
  ARROW_HEAD_SIZE_LABELS,
  ARROW_HEAD_SIZES,
  ARROW_HEADS,
  arrowHasLength,
  defaultShape,
  isInvisibleShape,
  LINE_STYLE_LABELS,
  LINE_STYLES,
  MAX_BADGE_NUMBER,
  MAX_BADGE_SIZE,
  MAX_CORNER_RADIUS,
  MAX_SHAPE_THICKNESS,
  MIN_BADGE_SIZE,
  MIN_SHAPE_SIZE,
  newBadge,
  SHAPE_ENTRANCE_LABELS,
  SHAPE_ENTRANCES,
  SHAPE_KIND_LABELS,
  SHAPE_KINDS,
  shapeGroupEntrance,
  shapeGroupName,
  shorterSideFraction,
  shorterSidePixels,
  styleForNextShape,
  withLineStyle,
  withShapeEntrance,
} from '../lib/shapes'
import { addMenuContributions } from '../lib/addMenu'
import { MAX_PROGRESS_BAR_THICKNESS, MIN_PROGRESS_BAR_THICKNESS } from '../lib/progressBar'
import type { ProgressBar, ProgressBarPosition } from '../lib/progressBar'
import type { AddMenuRegistry, PlacedElements } from '../lib/addMenu'
import {
  SETTINGS_GROUPS,
  compatibleSettingsGroups,
  copiedSettingsGroups,
  copyElementSettings,
  filterSettings,
  heldSettingsGroups,
} from '../lib/settingsClipboard'
import { settingsGroupLabel, styleGroupsOf, styleSettingsFor, stylesFor } from '../lib/savedStyles'
import type { SaveStyleResult, SavedStyle } from '../lib/savedStyles'
import type {
  CopiedSettings,
  SettingsElement,
  SettingsElementKind,
  SettingsGroup,
  ShapeTimingSettings,
  TextStyleSettings,
} from '../lib/settingsClipboard'
import {
  clearedForEach,
  colorDial,
  colorLook,
  isSharedFieldGroup,
  isWholeValueGroup,
  mixedColorSwatch,
  orientationFlip,
  orientationRotation,
  settingsForEach,
  sharedCleanUp,
  sharedReading,
  sharedSettingsGroups,
  sharedValue,
  timingEntrance,
  timingWithEntrance,
  sharedWhole,
  wholeValueSummary,
  withColorChange,
  withOrientationChange,
} from '../lib/sharedSettings'
import type { CleanUpReading, SelectedElement, SharedValue, WholeValueGroup } from '../lib/sharedSettings'
import { CANVAS_PRESETS } from '../lib/frameSize'
import type { CanvasPreset } from '../lib/frameSize'
import { formatDuration } from '../lib/mediaLibrary'
import { AudioWaveform } from './AudioWaveform'
import { ClipThumbnail } from './ClipThumbnail'
import { ConfirmDialog } from './ConfirmDialog'
import { SaveStyleDialog } from './SaveStyleDialog'
// The visual editors are lazy chunks (#537): see visualEditors.tsx.
import {
  CropEditor,
  OverlayEditor,
  RedactionEditor,
  ShapeEditor,
  SpotlightEditor,
  TextEditor,
  ZoomEditor,
} from './visualEditors'
import { Menu } from './Menu'
import type { MenuItem } from './Menu'
import { NameField } from './NameField'
import { InspectorNameField } from './InspectorNameField'
import { TrimDialog } from './TrimDialog'
import { SplitDialog } from './SplitDialog'
import { CutDialog } from './CutDialog'
import type { CutClamps } from '../lib/cutWindow'
import { entryCutRefusal, entryCutSpan } from '../lib/cutWindow'
import { rippleSummary } from '../lib/ripple'
import { entrySplitRefusal } from '../lib/playback'
import { audioTrackTrimEffectsPreview, overlayTrimEffectsPreview, trimEffectsPreview } from '../lib/trimEffects'
import { DEFAULT_SETTINGS } from '../lib/settings'
import {
  formatMinutesField,
  minutesFieldCommit,
  parseMinutesField,
  steppedTime,
} from '../lib/timeFormat'
import { useTimeFormat } from './timeFormatContext'
import './Timeline.css'
// PasteSettingsDialog below renders the shared modal idiom directly.
import './dialog.css'

/**
 * A removal waiting on its confirmation: a row's ✕ and its ⋯ › Remove (#622)
 * both set the same one, so the two are indistinguishable after the dialog.
 */
interface PendingRemoval {
  name: string
  consequence: string
  action: () => void
}

interface TimelineProps {
  timeline: TimelineState
  /** Whether an earlier state exists to undo to (#189). */
  canUndo: boolean
  /** Whether an undone state exists to redo to (#189). */
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  /**
   * Match levels (#691): measures every element with sound, sets their
   * Volumes toward the Settings target as one undo step, and resolves to
   * the report sentence the timeline shows. Absent hides the control.
   */
  onMatchLevels?: () => Promise<string>
  onMoveEntry: (id: string, direction: 'up' | 'down') => void
  /**
   * Duplicates a timeline element (#314): an exact copy of the row with all
   * its settings, as one undo step — the reducer's `element-duplicated`
   * semantics. Optional so tests that predate it keep compiling; the
   * Duplicate controls render only when the app supplies it.
   */
  onDuplicate?: (kind: SettingsElementKind, id: string) => void
  /**
   * Renames a sequence entry, slate, audio track, overlay (#405) or shape
   * group (#687) — the reducer's `element-renamed`, one undo step. For a
   * shape group an empty name clears its own name. Optional so tests that
   * predate it keep compiling; without it no rename control is offered.
   */
  onRenameElement?: (id: string, name: string) => void
  /**
   * The app's one selection (#1139), shared with the graphical Timeline and
   * the visual editors: its element's row is highlighted, and scrolled into
   * view when the selection comes from elsewhere.
   */
  selection?: Selection | null
  /**
   * Selects an element, or clears the selection with null (#1139): a click
   * on a row's main line, opening one of its visual editors, or Escape.
   * Without it, rows are not selectable.
   */
  onSelect?: (selection: Selection | null) => void
  /**
   * Every selected element (#1145), the anchor (`selection`) last: each one's
   * row is highlighted, and the Inspector shows how many there are. Defaults
   * to `selection` alone.
   */
  selections?: Selections
  /**
   * Replaces the selection with several elements (#1145): Ctrl/Cmd-click on a
   * row toggles it, and Shift-click selects the rows of its section from the
   * anchor to it. Without it, those clicks select the row alone.
   */
  onSelectMany?: (selections: Selections) => void
  /**
   * Which view this is (#1140). `list`, the default, is the Timeline List.
   * `inspector` is the Inspector panel: the selected element's settings
   * alone, in collapsible groups, through the same render functions the
   * list's rows use, so every control and reducer action is the list's own.
   */
  variant?: 'list' | 'inspector'
  /**
   * Opens the Inspector on an element (#1140): **Properties** in a row's ⋯
   * menu. Without it the menu has no Properties item.
   */
  onOpenProperties?: (selection: Selection) => void
  /**
   * The Inspector's groups that the user opened or closed, by element kind
   * and group name (`entry:Picture`), for the session (#1140). A group
   * not named here has its default state.
   */
  inspectorGroups?: Readonly<Record<string, boolean>>
  onSetInspectorGroup?: (key: string, open: boolean) => void
  /**
   * Offers the visual editors (#413): an Adjust visually… toggle beside the
   * fields it stands in for, opening that editor under the row. One flag
   * covers every editor this row family offers, so it is worded for the set
   * rather than for whichever one came first — naming them is what went
   * stale three times as editors were added (#453). Off by default so tests
   * that predate it render as before; App passes the Settings switch
   * (`visualEditors`), whose Off never renders a frame.
   */
  visualEditors?: boolean
  /**
   * Sets the project's canvas preset (#273) — `undefined` is Auto. It sits
   * in this header rather than the page header since #415 (the approved
   * redesign #401 put it beside the timeline it describes). Optional so
   * tests that predate the move keep compiling; without it no control
   * renders, exactly as in ProjectControls before.
   */
  onSetCanvasPreset?: (preset: CanvasPreset | undefined) => void
  /**
   * Pastes copied settings onto a timeline element (#315): the reducer's
   * `settings-pasted` semantics — one action, one undo step, only the
   * checklist's chosen groups. The copied settings themselves are session
   * state owned by this component (like the collapse state, #299) and never
   * reach the model; only this callback does. Optional so tests that
   * predate it keep compiling; the Copy/Paste controls render only when the
   * app supplies it.
   */
  onPasteSettings?: (kind: SettingsElementKind, id: string, settings: CopiedSettings) => void
  /**
   * Paste settings to all… (#1058): pastes one copied set onto many
   * elements as one action, so one undo step — the reducer's
   * `settings-pasted-to-many`. Without it the menu offers no such item.
   */
  onPasteSettingsToMany?: (
    targets: { kind: SettingsElementKind; id: string }[],
    settings: CopiedSettings,
  ) => void
  /**
   * A field set in the Inspector with several elements selected (#1145,
   * step 5): each element pasted with settings of its own, as one action,
   * so one undo step — the reducer's `settings-pasted-to-each`. Without it
   * the Inspector offers no fields for several elements.
   */
  onPasteSettingsToEach?: (
    targets: { kind: SettingsElementKind; id: string; settings: CopiedSettings }[],
  ) => void
  /**
   * Saved styles (#1426): the ones this browser holds, and storing one. The
   * ⋯ menus offer Save style… only with `onSaveStyle`, and Apply style on a
   * row that shares a group with some style. Applying is `onPasteSettings`.
   */
  savedStyles?: readonly SavedStyle[]
  onSaveStyle?: (style: SavedStyle, replace: boolean) => SaveStyleResult
  onRemoveEntry: (id: string) => void
  onTrimEntry: (id: string, inPoint: number, outPoint: number) => void
  /**
   * Split… on a video entry (#825): split it at a source time, picked in the
   * Split window — Split at playhead's own `entry-split` (#190). Optional so
   * tests that predate it keep compiling; the button renders only when the
   * app supplies it.
   */
  onSplitEntry?: (id: string, atSourceTime: number) => void
  /**
   * Cut… on a video entry (#827): remove a span of sequence time, the part
   * of the entry between the Cut window's two clamps — Cut out marked
   * range's own `range-cut` (#823), ripple included (#824). Optional, as
   * `onSplitEntry` is; the button renders only when the app supplies it.
   */
  onCutRange?: (from: number, to: number) => void
  /**
   * Split… on an audio track or a video overlay (#826): split it at a source
   * time picked in the Split window — `element-split`. Optional, as
   * `onSplitEntry` is; the buttons render only when the app supplies it.
   */
  onSplitElement?: (kind: 'audio-track' | 'video-overlay', id: string, atSourceTime: number) => void
  /**
   * Cut… on an audio track or a video overlay (#828): remove the part
   * between the Cut window's two clamps (source seconds) from that one
   * element, the later part closing up behind the earlier — `element-cut`.
   * Nothing else moves, so there is no confirmation. Optional, as
   * `onSplitElement` is; the button renders only when the app supplies it.
   */
  onCutElement?: (
    kind: 'audio-track' | 'video-overlay',
    id: string,
    from: number,
    to: number,
  ) => void
  /**
   * The Trim window's clamp steps (#707): the nudge and jump sizes from
   * Settings, as the transport's arrows use. Optional so tests that predate
   * the window keep compiling; the defaults are Settings' own.
   */
  stepSeconds?: number
  largeStepSeconds?: number
  /**
   * Pauses the preview (#722). The Trim window calls it on opening: the
   * window is modal, so a sequence left playing behind it could be neither
   * seen nor paused, and its sound would mix with Play trim's.
   */
  onPausePreview?: () => void
  /** Sets a still entry's on-screen duration (#140); stills have no trim. */
  onSetStillDuration: (id: string, duration: number) => void
  /** Appends a solid-color slate to the sequence (#143) — no import involved. */
  onAddSlate: () => void
  /** Sets a slate's fill color (#143), as lowercase #rrggbb from the picker. */
  onSetSlateColor: (id: string, color: string) => void
  /**
   * Add ▾ → Gap (#1147): inserts a gap in the sequence at the playhead.
   * Optional, so a caller without a playhead offers no Gap item.
   */
  onAddGap?: () => void
  onSetTransition: (beforeId: string, afterId: string, transition: TransitionSpec) => void
  onRemoveTransition: (beforeId: string, afterId: string) => void
  /**
   * Use on every boundary (#1059): this transition's type and duration on
   * every boundary of the sequence, as one undo step — the reducer's
   * `transition-set-everywhere`. Without it the row shows no such button.
   */
  onSetTransitionEverywhere?: (transition: TransitionSpec) => void
  /**
   * The sequence's end fades (#1233, from the approved #1081): sets the
   * fade in from black (`in`) or out to black (`out`) to a length in
   * seconds, and removes it — #1232's `sequence-fade-set` and
   * `sequence-fade-removed`, one Undo step each. Without them the list
   * shows no **+ Fade in from black** or **+ Fade out to black**.
   */
  onSetSequenceFade?: (end: SequenceFadeEnd, duration: number) => void
  onRemoveSequenceFade?: (end: SequenceFadeEnd) => void
  /**
   * Ticks or unticks a fade's **With sound** (#1234): the whole mix fades
   * with the picture. #1234's `sequence-fade-sound-set`, one Undo step
   * each. Without it a set fade shows no checkbox.
   */
  onSetSequenceFadeSound?: (end: SequenceFadeEnd, withSound: boolean) => void
  /** Adds a new zoom to the entry (#129); the id is the caller's to mint. */
  onAddZoom: (entryId: string, zoom: ZoomSpec) => void
  onUpdateZoom: (id: string, zoom: ZoomSpec) => void
  onRemoveZoom: (id: string) => void
  /** Adds a time-remap effect to the entry (#141); the id is the caller's to mint. */
  onAddRemap: (entryId: string, remap: RemapSpec) => void
  onUpdateRemap: (id: string, remap: RemapSpec) => void
  onRemoveRemap: (id: string) => void
  /**
   * Picture effects (#862): + Effect ▾ adds one of a registered type with
   * its default window and parameters (the caller mints the id), a field
   * commit replaces its window and parameters, ✕ removes it. Optional so
   * callers that predate picture effects keep compiling; without
   * `onAddPictureEffect` + Effect ▾ offers none, and without the other two
   * the rows are not drawn.
   */
  onAddPictureEffect?: (entryId: string, type: string, spec: PictureEffectSpec) => void
  onUpdatePictureEffect?: (id: string, spec: PictureEffectSpec) => void
  onRemovePictureEffect?: (id: string) => void
  /**
   * A video entry's volume changes (#1026), as a track's (#1025): + Effect ▾
   * › Volume change adds one, and each change's row edits or removes it.
   * Without `onAddEntryVolumeChange` an entry's + Effect ▾ offers no Volume
   * change; a still's or a slate's never does, since it has no sound.
   */
  onAddEntryVolumeChange?: (entryId: string, change: VolumeChangeSpec) => void
  onUpdateEntryVolumeChange?: (entryId: string, id: string, change: VolumeChangeSpec) => void
  onRemoveEntryVolumeChange?: (entryId: string, id: string) => void
  /** Adds a text overlay with the default spec (#139); the id is the caller's to mint. */
  onAddText: () => void
  /**
   * Imports an `.srt` subtitle file as text overlays (#249): parsing,
   * validation, dispatch, and failure reporting all live with the caller —
   * this component only surfaces the picker.
   */
  onImportSubtitles: (file: File) => void
  onUpdateText: (id: string, text: TextOverlaySpec) => void
  onRemoveText: (id: string) => void
  /**
   * Shape groups (#683): Add ▾ › Shape group adds the default group at the
   * playhead (the caller mints ids and reads the playhead); a field commit
   * replaces the group whole; removal takes it off. Optional so callers
   * that predate Shapes keep compiling; without `onAddShapeGroup` the Add
   * item is not offered.
   */
  onAddShapeGroup?: () => void
  onUpdateShapeGroup?: (id: string, group: ShapeGroupSpec) => void
  onRemoveShapeGroup?: (id: string) => void
  /**
   * The project's progress bar (#1293, the controls for #1292's bar): Add ▾
   * › Progress bar adds one with the defaults, the bar's row changes some
   * of its fields, and its ✕ removes it — #1292's `progress-bar-added`,
   * `progress-bar-changed` and `progress-bar-removed`, one Undo step each.
   * Without `onAddProgressBar` Add ▾ offers no Progress bar; without the
   * other two the row is not drawn.
   */
  onAddProgressBar?: () => void
  onChangeProgressBar?: (changes: Partial<ProgressBar>) => void
  onRemoveProgressBar?: () => void
  /**
   * Places what an Add ▾ contribution's dialog returns (#860), such as a
   * title template, at the Preview time as one edit. The caller mints ids
   * and reads the Preview time (`placeElementsAt`). Without it, plugins'
   * Add ▾ items are not offered.
   */
  onPlaceElements?: (elements: PlacedElements) => void
  /** Injectable for tests: the Add ▾ contributions to offer (#860). */
  addMenuRegistry?: AddMenuRegistry
  /**
   * The output frame the preview composes, for the px a shape's thickness
   * and corner radius are shown in (#681 answer 4a). Defaults to 1920×1080.
   */
  frameSize?: { width: number; height: number }
  /**
   * The project's customized default subtitle style (#250); undefined means
   * the built-in default. Shown and edited by the controls beside the
   * subtitle import.
   */
  subtitleStyle: SubtitleStyle | undefined
  /** Sets the default subtitle style whole (#250); committing the built-in
   * default is the reset. */
  onSetSubtitleStyle: (style: SubtitleStyle) => void
  onUpdateVideoOverlay: (id: string, placement: OverlayPlacement) => void
  onRemoveVideoOverlay: (id: string) => void
  onRemoveAudioTrack: (id: string) => void
  onRetimeAudioTrack: (id: string, offset: number) => void
  onTrimAudioTrack: (id: string, inPoint: number, outPoint: number) => void
  /**
   * The audio track ⋯ menu's End with video (#1040): trims the track to end
   * where the sequence does, with a fade-out, as one undo step. Without it
   * the menu offers no such item.
   */
  onEndAudioTrackWithVideo?: (id: string) => void
  /**
   * The audio track ⋯ menu's Fit photos to this track (#1055): every photo
   * still gets the same length, so the sequence ends where the track does,
   * as one undo step. Without it the menu offers no such item.
   */
  onFitPhotosToAudioTrack?: (id: string) => void
  /**
   * The audio track ⋯ menu's Repeat to end of video (#1079): copies of the
   * track back to back until the video ends, the last trimmed to end with
   * it, as one undo step. Without it the menu offers no such item.
   */
  onRepeatAudioTrackToEnd?: (id: string) => void
  onSetEntryVolume: (id: string, volume: number) => void
  onSetEntryMuted: (id: string, muted: boolean) => void
  /**
   * Clean up voice (#1418) on an element with sound: the mains frequency to
   * filter it at, or undefined to stop. Without it no row offers the switch.
   */
  onSetCleanUp?: (kind: 'entry' | 'audio-track' | 'video-overlay', id: string, cleanUpHz: MainsHz | undefined) => void
  onSetEntryFades: (id: string, fadeIn: number, fadeOut: number) => void
  /** Sets a video/image entry's color adjustments whole (#192); `{}` resets. */
  onSetEntryColor: (id: string, adjustments: ColorAdjustments) => void
  onSetVideoOverlayColor: (id: string, adjustments: ColorAdjustments) => void
  /** Sets a video/image entry's orientation whole (#232); `{}` resets. */
  onSetEntryOrientation: (id: string, orientation: Orientation) => void
  onSetVideoOverlayOrientation: (id: string, orientation: Orientation) => void
  /** Sets a video/image entry's crop whole (#255); `{}` resets. */
  onSetEntryCrop: (id: string, crop: Crop) => void
  /** Commits an entry's whole redaction list (#492); `[]` clears it. */
  onSetEntryRedactions: (id: string, redactions: RedactionRegion[]) => void
  onSetVideoOverlayCrop: (id: string, crop: Crop) => void
  /** Commits a video overlay's whole redaction list (#492); `[]` clears it. */
  onSetVideoOverlayRedactions: (id: string, redactions: RedactionRegion[]) => void

  /** Commits an entry's whole spotlight list (#532); `[]` clears it. */
  onSetEntrySpotlights: (id: string, spotlights: SpotlightRegion[]) => void

  /** Commits a video overlay's whole spotlight list (#532); `[]` clears it. */
  onSetVideoOverlaySpotlights: (id: string, spotlights: SpotlightRegion[]) => void
  /** Sets a video overlay's shape mask whole (#266);
   * `{ kind: 'rectangle' }` resets. */
  onSetVideoOverlayMask: (id: string, mask: ShapeMaskInput) => void
  /** Sets an overlay's border (#697); a thickness of 0 clears it. */
  onSetVideoOverlayBorder?: (id: string, border: OverlayBorder) => void
  /** Turns an overlay's drop shadow on or edits it (#698); `null` turns it off. */
  onSetVideoOverlayShadow?: (id: string, shadow: OverlayShadow | null) => void
  /** Adds a zoom on an overlay's own picture (#699); the id is the caller's to mint. */
  onAddVideoOverlayZoom?: (overlayId: string, zoom: ZoomSpec) => void
  onUpdateVideoOverlayZoom?: (overlayId: string, id: string, zoom: ZoomSpec) => void
  onRemoveVideoOverlayZoom?: (overlayId: string, id: string) => void
  /** Adds a speed segment or pause to a video overlay (#700); the id is the caller's to mint. */
  onAddVideoOverlayRemap?: (overlayId: string, remap: RemapSpec) => void
  onUpdateVideoOverlayRemap?: (overlayId: string, id: string, remap: RemapSpec) => void
  onRemoveVideoOverlayRemap?: (overlayId: string, id: string) => void
  /** Adds a Move to an overlay (#834); the id is the caller's to mint. */
  onAddVideoOverlayMove?: (overlayId: string, move: OverlayMoveSpec) => void
  onUpdateVideoOverlayMove?: (overlayId: string, id: string, move: OverlayMoveSpec) => void
  onRemoveVideoOverlayMove?: (overlayId: string, id: string) => void
  /**
   * Picture effects on a video or image overlay (#872, step 4), as an
   * entry's (`onAddPictureEffect`): + Effect ▾ adds one of a registered type
   * with its default window and parameters (the caller mints the id), a
   * field commit replaces its window and parameters, ✕ removes it. The
   * window is in seconds since the overlay appears, as a Move's is.
   * Without `onAddVideoOverlayPictureEffect` the overlay's + Effect ▾ offers
   * none, and without the other two its rows are not drawn.
   */
  onAddVideoOverlayPictureEffect?: (overlayId: string, type: string, spec: PictureEffectSpec) => void
  onUpdateVideoOverlayPictureEffect?: (overlayId: string, id: string, spec: PictureEffectSpec) => void
  onRemoveVideoOverlayPictureEffect?: (overlayId: string, id: string) => void
  /**
   * A video overlay's volume changes (#1027), as an entry's (#1026): + Effect
   * ▾ › Volume change adds one, and each change's row edits or removes it.
   * Without `onAddVideoOverlayVolumeChange` an overlay's + Effect ▾ offers no
   * Volume change; an image overlay's never does, since it has no sound.
   */
  onAddVideoOverlayVolumeChange?: (overlayId: string, change: VolumeChangeSpec) => void
  onUpdateVideoOverlayVolumeChange?: (overlayId: string, id: string, change: VolumeChangeSpec) => void
  onRemoveVideoOverlayVolumeChange?: (overlayId: string, id: string) => void
  /** Sets a video/image entry's background fill whole (#259);
   * `{ kind: 'none' }` resets. */
  onSetEntryBackgroundFill: (id: string, fill: BackgroundFillInput) => void
  onSetAudioTrackVolume: (id: string, volume: number) => void
  onSetAudioTrackFades: (id: string, fadeIn: number, fadeOut: number) => void
  /**
   * Toggles ducking on an audio track (#241); `duckLevel` undefined keeps
   * the track's stored level (or the shared default when none is stored).
   */
  onSetAudioTrackDuck: (id: string, duck: boolean, duckLevel?: number) => void
  /**
   * A track's volume changes (#1025): + Effect ▾ › Volume change adds one,
   * and each change's row edits or removes it. Without
   * `onAddAudioTrackVolumeChange` a track's row has no + Effect ▾.
   */
  onAddAudioTrackVolumeChange?: (trackId: string, change: VolumeChangeSpec) => void
  onUpdateAudioTrackVolumeChange?: (trackId: string, id: string, change: VolumeChangeSpec) => void
  onRemoveAudioTrackVolumeChange?: (trackId: string, id: string) => void
}

/** A stored overlay re-expressed as the spec `onUpdateText` takes (no id). */
const textSpecOf = ({
  content,
  offset,
  duration,
  x,
  y,
  font,
  size,
  color,
  bold,
  italic,
  fadeIn,
  fadeOut,
  entrance,
  exit,
  subtitle,
  styleOverrides,
}: TextOverlaySpec): TextOverlaySpec => ({
  content,
  offset,
  duration,
  x,
  y,
  font,
  size,
  color,
  bold,
  italic,
  ...(fadeIn === undefined ? {} : { fadeIn }),
  ...(fadeOut === undefined ? {} : { fadeOut }),
  ...(entrance === undefined ? {} : { entrance }),
  ...(exit === undefined ? {} : { exit }),
  // The subtitle-import marker (#249) rides along so edits never strip it;
  // so does the override record (#250) — the reducer recomputes it anyway.
  ...(subtitle === undefined ? {} : { subtitle }),
  ...(styleOverrides === undefined ? {} : { styleOverrides }),
})

interface TextContentFieldProps {
  label: string
  value: string
  onCommit: (value: string) => void
}

/**
 * Multi-line content editor for a text overlay (#139), committing on blur
 * like SecondsField: the draft is local so typing is free (Enter inserts a
 * newline rather than committing), and an empty commit is rejected by the
 * reducer, snapping the field back to the stored content.
 */
function TextContentField({ label, value, onCommit }: TextContentFieldProps) {
  const [draft, setDraft] = useState(value)

  useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = () => {
    if (draft !== value && draft !== '') onCommit(draft)
    // If the reducer rejected the commit, no prop change arrives — reset the
    // draft to the stored state explicitly.
    setDraft(value)
  }

  return (
    <textarea
      aria-label={label}
      rows={2}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
    />
  )
}

/**
 * A stored **image** overlay re-expressed as its placement (#294): the
 * rectangle plus the explicit offset + duration window. No trim and no
 * audio — the reducer refuses those on an image overlay.
 */
const imageOverlayPlacementOf = ({
  offset,
  duration,
  x,
  y,
  width,
  height,
}: VideoOverlay): ImageOverlayPlacement => ({ offset, duration, x, y, width, height })

/**
 * One zoom's fields (#129): its window, scale and centre, and its remove
 * button, then whatever the owner adds (`children` — the entry's visual
 * editor toggle). Shared by an entry's zooms and an overlay's (#699), so
 * the two read alike and their accessible names follow one pattern; the
 * centre is a fraction of whatever the zoom magnifies, the frame or the
 * overlay's rectangle.
 */
function ZoomFieldsRow({
  zoom,
  zoomIndex,
  position,
  maxStart,
  onUpdate,
  onRemove,
  children,
}: {
  zoom: ZoomSpec
  zoomIndex: number
  position: string
  /** The owner's trimmed length: the window fields' upper bound. */
  maxStart: number
  onUpdate: (spec: ZoomSpec) => void
  onRemove: () => void
  children?: ReactNode
}) {
  const zoomName = `Zoom ${zoomIndex + 1}`
  const set = (change: Partial<ZoomSpec>) => onUpdate({ ...zoomSpecOf(zoom), ...change })
  return (
    <div className="timeline-entry-zoom">
      <span>{zoomName} at</span>
      <SecondsField
        label={`${zoomName} start of ${position} in seconds`}
        value={zoom.start}
        max={maxStart}
        onCommit={(start) => set({ start })}
        unit="s"
      />
      <span>in</span>
      <SecondsField
        label={`${zoomName} ramp-in of ${position} in seconds`}
        value={zoom.rampIn}
        max={maxStart}
        onCommit={(rampIn) => set({ rampIn })}
        unit="s"
      />
      <span>hold</span>
      <SecondsField
        label={`${zoomName} hold of ${position} in seconds`}
        value={zoom.hold}
        max={maxStart}
        onCommit={(hold) => set({ hold })}
        unit="s"
      />
      <span>out</span>
      <SecondsField
        label={`${zoomName} ramp-out of ${position} in seconds`}
        value={zoom.rampOut}
        max={maxStart}
        onCommit={(rampOut) => set({ rampOut })}
        unit="s"
      />
      <LabelledField text="scale">
        <SecondsField
          label={`${zoomName} scale of ${position}`}
          value={zoom.scale}
          min={1}
          max={10}
          step={0.25}
          onCommit={(scale) => set({ scale })}
          unit="×"
        />
      </LabelledField>
      <span>centre</span>
      <LabelledField text="x">
        <SecondsField
          label={`${zoomName} centre X of ${position} (0 to 1)`}
          value={zoom.centerX}
          max={1}
          step={0.05}
          onCommit={(centerX) => set({ centerX })}
        />
      </LabelledField>
      <LabelledField text="y">
        <SecondsField
          label={`${zoomName} centre Y of ${position} (0 to 1)`}
          value={zoom.centerY}
          max={1}
          step={0.05}
          onCommit={(centerY) => set({ centerY })}
        />
      </LabelledField>
      <button
        type="button"
        aria-label={`Remove zoom ${zoomIndex + 1} from ${position}`}
        onClick={onRemove}
      >
        ✕
      </button>
      {children}
    </div>
  )
}

/**
 * One Move's fields on an overlay's row (#834), in the zoom rows' pattern:
 * when it starts (seconds since the overlay appears), how long it glides,
 * and the destination rectangle in the placement fields' units.
 */
function MoveFieldsRow({
  move,
  moveIndex,
  position,
  maxStart,
  onUpdate,
  onRemove,
}: {
  move: OverlayMoveSpec
  moveIndex: number
  position: string
  /** The overlay's on-screen length: the time fields' upper bound. */
  maxStart: number
  onUpdate: (spec: OverlayMoveSpec) => void
  onRemove: () => void
}) {
  const moveName = `Move ${moveIndex + 1}`
  const { start, glide, x, y, width, height } = move
  const set = (change: Partial<OverlayMoveSpec>) =>
    onUpdate({ start, glide, x, y, width, height, ...change })
  return (
    <div className="timeline-entry-zoom timeline-overlay-move">
      <span>{moveName} at</span>
      <SecondsField
        label={`${moveName} start of ${position} in seconds`}
        value={start}
        max={maxStart}
        onCommit={(value) => set({ start: value })}
        unit="s"
      />
      <span>glide</span>
      <SecondsField
        label={`${moveName} glide of ${position} in seconds`}
        value={glide}
        max={maxStart}
        onCommit={(value) => set({ glide: value })}
        unit="s"
      />
      <span>to</span>
      <LabelledField text="left">
        <SecondsField
          label={`${moveName} left edge of ${position} (percent of frame width)`}
          value={toPercent(x)}
          max={100}
          step={1}
          onCommit={(value) => set({ x: value / 100 })}
          unit="%"
        />
      </LabelledField>
      <LabelledField text="top">
        <SecondsField
          label={`${moveName} top edge of ${position} (percent of frame height)`}
          value={toPercent(y)}
          max={100}
          step={1}
          onCommit={(value) => set({ y: value / 100 })}
          unit="%"
        />
      </LabelledField>
      <LabelledField text="width">
        <SecondsField
          label={`${moveName} width of ${position} (percent of frame width)`}
          value={toPercent(width)}
          min={MIN_OVERLAY_SIZE * 100}
          max={100}
          step={1}
          onCommit={(value) => set({ width: value / 100 })}
          unit="%"
        />
      </LabelledField>
      <LabelledField text="height">
        <SecondsField
          label={`${moveName} height of ${position} (percent of frame height)`}
          value={toPercent(height)}
          min={MIN_OVERLAY_SIZE * 100}
          max={100}
          step={1}
          onCommit={(value) => set({ height: value / 100 })}
          unit="%"
        />
      </LabelledField>
      <button
        type="button"
        aria-label={`Remove move ${moveIndex + 1} from ${position}`}
        onClick={onRemove}
      >
        ✕
      </button>
    </div>
  )
}

/**
 * One volume change's fields on an audio track's row (#1025), a video
 * entry's (#1026) or a video overlay's (#1027), in the zoom rows' pattern: when it starts and how long
 * it lasts (seconds into the element's trimmed range), and its Level, in
 * the Volume field's units and with the Volume field's slider and mark at 1.
 */
function VolumeChangeFieldsRow({
  change,
  changeIndex,
  position,
  maxStart,
  testId,
  onUpdate,
  onRemove,
}: {
  change: VolumeChange
  changeIndex: number
  position: string
  /** The element's trimmed length: the time fields' upper bound. */
  maxStart: number
  /**
   * Which element's row this is, for tests: `audio-track-volume-change`,
   * `entry-volume-change` or `video-overlay-volume-change`.
   */
  testId: string
  onUpdate: (spec: VolumeChangeSpec) => void
  onRemove: () => void
}) {
  const changeName = `Volume change ${changeIndex + 1}`
  const { start, length, level } = change
  const set = (next: Partial<VolumeChangeSpec>) => onUpdate({ start, length, level, ...next })
  return (
    <div className="volume-change-row" data-testid={testId}>
      <LabelledField text={`${changeName} at`}>
        <SecondsField
          label={`${changeName} start of ${position} in seconds`}
          value={start}
          max={maxStart}
          onCommit={(value) => set({ start: value })}
          unit="s"
        />
      </LabelledField>
      <LabelledField text="length">
        <SecondsField
          label={`${changeName} length of ${position} in seconds`}
          value={length}
          max={maxStart}
          onCommit={(value) => set({ length: value })}
          unit="s"
        />
      </LabelledField>
      <LabelledField text="level">
        <SecondsField
          label={`${changeName} level of ${position} (0 to ${MAX_VOLUME})`}
          value={level}
          max={MAX_VOLUME}
          mark={1}
          step={0.05}
          slider
          onCommit={(value) => set({ level: value })}
        />
      </LabelledField>
      <button
        type="button"
        aria-label={`Remove volume change ${changeIndex + 1} from ${position}`}
        onClick={onRemove}
      >
        ✕
      </button>
    </div>
  )
}

/** A stored zoom re-expressed as the spec `onSetZoom` takes (no entryId). */
const zoomSpecOf = ({ start, rampIn, hold, rampOut, scale, centerX, centerY }: ZoomSpec): ZoomSpec => ({
  start,
  rampIn,
  hold,
  rampOut,
  scale,
  centerX,
  centerY,
})

// Transition names come from the registry (#199): core plus whatever enabled
// plugins contribute, in registration order. See the select's options below.

/** Seconds as a plain number string with at most two decimals, e.g. 1.25 → "1.25", 3 → "3". */
const formatSeconds = (seconds: number) => String(Math.round(seconds * 100) / 100)

/**
 * An overlay's placement as the Rect and Move fields show it (#892): percent
 * of the frame, as the redaction and spotlight Area fields show theirs. The
 * model and the project file stay fractions; only the fields convert.
 */
const toPercent = (fraction: number) => fraction * 100

interface SecondsFieldProps {
  label: string
  value: number
  max: number
  min?: number
  step?: number
  onCommit: (value: number) => void
  /**
   * Show a range slider beside the number, on the same value (#426, from
   * #402's approved slider polish). Opt-in per field rather than automatic:
   * a slider is only meaningful where the range is bounded and small enough
   * to feel — a volume, a fade, a percentage — and a trim point on an
   * hour-long clip is neither.
   */
  slider?: boolean
  /**
   * The unit drawn inside the box, after the number (#665): `s`, `%`, `px`
   * or `×`. It is not part of the value — the input stays `type="number"`,
   * so typing, the spinner, step and min/max work exactly as without it.
   * Absent for a value that truly is just a number (a 0–1 fraction).
   */
  unit?: FieldUnit
  /**
   * A value the slider marks with a tick under its track (#692): Volume's
   * 1, the source as recorded, which sits a quarter of the way along once
   * the range runs to `MAX_VOLUME`. Only drawn with `slider`.
   */
  mark?: number
  /**
   * The elements this field sets disagree (#1145, step 5): the Inspector
   * with several selected. The box is empty, with a "Mixed" placeholder,
   * and any value typed into it commits, even one equal to `value`, since
   * it is new to the elements that hold another. No slider is drawn while
   * mixed, because a slider has no position that means several values.
   */
  mixed?: boolean
}

/** The units a field can carry (#665). */
type FieldUnit = 's' | '%' | 'px' | '×'

/**
 * The word an accessible name uses for each unit. When the field's label
 * already says it ("in seconds", "(percent)", "in pixels"), the drawn unit
 * is hidden from assistive technology so it is not read twice; `×` has no
 * word in today's names, so it stays readable, as the loose `×` span it
 * replaces was.
 */
const UNIT_WORDS: Record<FieldUnit, string | undefined> = {
  s: 'seconds',
  '%': 'percent',
  px: 'pixels',
  '×': undefined,
}

/**
 * A visible label and the box it names, kept together (#664).
 *
 * In a row of several boxes for one value — a crop's four edges, an area's
 * left/top/width/height, a centre's x and y — the row's own caption
 * ("Crop", "Area", "centre") names the group, not its first box, so each
 * box gets a word of its own. The two are one non-wrapping item in the
 * row's flex flow, so a narrow row breaks *between* label–box pairs and
 * never leaves a label at the end of one line with its box on the next.
 * Purely visible: each box's accessible name is still its own `aria-label`.
 */
/** A stored shape group re-expressed as the spec an update takes (no id). */
function shapeGroupSpecOf(group: ShapeGroup): ShapeGroupSpec {
  const { id: _id, ...spec } = group
  return spec
}

/**
 * A change to one shape's fields (#683, #684, #689): any field of any kind
 * except its identity. The row only ever offers a kind's own fields, so the
 * merge stays a shape of that kind.
 */
type ShapeChange = Partial<Omit<BoxShape, 'id' | 'kind'>> &
  Partial<Omit<ArrowShape, 'id' | 'kind'>> &
  Partial<Omit<BadgeShape, 'id' | 'kind'>>

/** A frame-fraction field: an edge, a size or a point (0 to 1). */
function FractionField({
  text,
  label,
  value,
  min,
  onCommit,
}: {
  text: string
  label: string
  value: number
  min?: number
  onCommit: (value: number) => void
}) {
  return (
    <LabelledField text={text}>
      <SecondsField label={label} value={value} min={min} max={1} step={0.01} onCommit={onCommit} />
    </LabelledField>
  )
}

/**
 * One shape's fields in its group's row (#683): kind, placement, border and
 * fill — every property the shape editor (#685) will also set, so the
 * keyboard alone can do everything and the two can never disagree (#681
 * §3). A rectangle or ellipse is placed by its box; an arrow (#684) by its
 * tail and tip, with its heads where a box shape has its fill. Thickness
 * and corner radius are stored as fractions of the frame's shorter side and
 * shown in px at the current output frame (#681 answer 4a); opacities are
 * stored 0–1 and shown as percentages.
 */
function ShapeFields({
  shape,
  name,
  frameSize,
  onChange,
  onRemove,
}: {
  shape: Shape
  /** The shape's accessible name, e.g. "Ellipse 1 of shape group at position 1". */
  name: string
  frameSize: { width: number; height: number }
  onChange: (change: ShapeChange) => void
  /** Absent for a group's only shape: a group always holds one. */
  onRemove?: () => void
}) {
  const toPx = (fraction: number) => shorterSidePixels(fraction, frameSize.width, frameSize.height)
  const fromPx = (px: number) => shorterSideFraction(px, frameSize.width, frameSize.height)
  const maxThicknessPx = Math.floor(toPx(MAX_SHAPE_THICKNESS))
  // An arrow's ends are typed one coordinate at a time, so an edit on the way
  // to a valid arrow can pass through one with no length, which the reducer
  // refuses (#706). Such ends are held here as a draft, with a note saying
  // so, and the next edit that gives the arrow a length applies them all as
  // one edit. Nothing without a length reaches the timeline or a file.
  const [draftEnds, setDraftEnds] = useState<ArrowEnds | null>(null)
  const storedEnds: ArrowEnds | null =
    shape.kind === 'arrow'
      ? { tailX: shape.tailX, tailY: shape.tailY, tipX: shape.tipX, tipY: shape.tipY }
      : null
  // The stored ends moving by any other way (an undo, a drag in the shape
  // editor, the draft applied) means the draft no longer describes them.
  const endsKey = storedEnds === null ? '' : Object.values(storedEnds).join(' ')
  useEffect(() => {
    setDraftEnds(null)
  }, [endsKey])
  const ends = draftEnds ?? storedEnds
  const commitEnd = (change: Partial<ArrowEnds>) => {
    if (ends === null) return
    const next = { ...ends, ...change }
    if (arrowHasLength(next)) {
      setDraftEnds(null)
      onChange(next)
    } else {
      setDraftEnds(next)
    }
  }
  return (
    <li className="shape-row" aria-label={name}>
      <div className="text-overlay-controls">
        <span className="shape-row-kind">{name.split(' of ')[0]}</span>
        {shape.kind === 'badge' ? (
          <>
            {/* A badge (#689) is placed by its centre and sized by its
                diameter, shown in px at the output frame as thickness is. */}
            <span className="shape-row-point">
              <span>Centre</span>
              <FractionField
                text="x"
                label={`Centre X of ${name} (0 to 1)`}
                value={shape.centerX}
                onCommit={(centerX) => onChange({ centerX })}
              />
              <FractionField
                text="y"
                label={`Centre Y of ${name} (0 to 1)`}
                value={shape.centerY}
                onCommit={(centerY) => onChange({ centerY })}
              />
            </span>
            <LabelledField text="Size">
              <SecondsField
                label={`Diameter of ${name} in pixels`}
                value={Math.round(toPx(shape.size) * 100) / 100}
                min={Math.ceil(toPx(MIN_BADGE_SIZE))}
                max={Math.floor(toPx(MAX_BADGE_SIZE))}
                step={1}
                onCommit={(px) =>
                  onChange({ size: Math.min(Math.max(fromPx(px), MIN_BADGE_SIZE), MAX_BADGE_SIZE) })
                }
                unit="px"
              />
            </LabelledField>
            <LabelledField text="Number">
              <SecondsField
                label={`Number of ${name}`}
                value={shape.number}
                max={MAX_BADGE_NUMBER}
                step={1}
                onCommit={(number) => onChange({ number: Math.round(number) })}
              />
            </LabelledField>
          </>
        ) : shape.kind === 'arrow' ? (
          <>
            {/* An arrow's two ends (#684), each a point in frame fractions. */}
            <span className="shape-row-point">
              <span>Tail</span>
              <FractionField
                text="x"
                label={`Tail x of ${name} (0 to 1)`}
                value={ends?.tailX ?? shape.tailX}
                onCommit={(tailX) => commitEnd({ tailX })}
              />
              <FractionField
                text="y"
                label={`Tail y of ${name} (0 to 1)`}
                value={ends?.tailY ?? shape.tailY}
                onCommit={(tailY) => commitEnd({ tailY })}
              />
            </span>
            <span className="shape-row-point">
              <span>Tip</span>
              <FractionField
                text="x"
                label={`Tip x of ${name} (0 to 1)`}
                value={ends?.tipX ?? shape.tipX}
                onCommit={(tipX) => commitEnd({ tipX })}
              />
              <FractionField
                text="y"
                label={`Tip y of ${name} (0 to 1)`}
                value={ends?.tipY ?? shape.tipY}
                onCommit={(tipY) => commitEnd({ tipY })}
              />
            </span>
          </>
        ) : (
          <>
            <span>Box</span>
            <FractionField
              text="x"
              label={`Left edge of ${name} (0 to 1)`}
              value={shape.x}
              onCommit={(x) => onChange({ x })}
            />
            <FractionField
              text="y"
              label={`Top edge of ${name} (0 to 1)`}
              value={shape.y}
              onCommit={(y) => onChange({ y })}
            />
            <FractionField
              text="w"
              label={`Width of ${name} (fraction of frame width)`}
              value={shape.width}
              min={MIN_SHAPE_SIZE}
              onCommit={(width) => onChange({ width })}
            />
            <FractionField
              text="h"
              label={`Height of ${name} (fraction of frame height)`}
              value={shape.height}
              min={MIN_SHAPE_SIZE}
              onCommit={(height) => onChange({ height })}
            />
          </>
        )}
        {onRemove !== undefined && (
          <button
            type="button"
            className="shape-row-remove"
            aria-label={`Remove ${name}`}
            onClick={onRemove}
          >
            ✕
          </button>
        )}
      </div>
      <div className="text-overlay-controls">
        {/* A colour and its opacity are one item (#683), so a narrow row
            never strands an opacity box on a line away from its swatch. */}
        <LabelledField text="Border">
          <input
            type="color"
            aria-label={`Border colour of ${name}`}
            value={shape.stroke}
            onChange={(event) => onChange({ stroke: event.target.value })}
          />
          <SecondsField
            label={`Border opacity of ${name} (percent)`}
            value={Math.round(shape.strokeOpacity * 100)}
            max={100}
            step={5}
            onCommit={(percent) => onChange({ strokeOpacity: percent / 100 })}
            unit="%"
          />
        </LabelledField>
        <LabelledField text="Thickness">
          <SecondsField
            label={`Border thickness of ${name} in pixels`}
            value={toPx(shape.thickness)}
            max={maxThicknessPx}
            step={1}
            onCommit={(px) => onChange({ thickness: Math.min(fromPx(px), MAX_SHAPE_THICKNESS) })}
            unit="px"
          />
        </LabelledField>
        {/* A box's border, an arrow's shaft (#688); heads stay solid. */}
        <LabelledField text="Line">
          <select
            aria-label={`Line style of ${name}`}
            value={shape.lineStyle ?? 'solid'}
            onChange={(event) => onChange({ lineStyle: event.target.value as LineStyle })}
          >
            {LINE_STYLES.map((lineStyle) => (
              <option key={lineStyle} value={lineStyle}>
                {LINE_STYLE_LABELS[lineStyle]}
              </option>
            ))}
          </select>
        </LabelledField>
        {shape.kind === 'arrow' ? (
          <>
            {/* An arrow has no fill: its heads take that place (#684). */}
            <LabelledField text="Heads">
              <select
                aria-label={`Arrow heads of ${name}`}
                value={shape.heads}
                onChange={(event) => onChange({ heads: event.target.value as ArrowHeads })}
              >
                {ARROW_HEADS.map((heads) => (
                  <option key={heads} value={heads}>
                    {ARROW_HEAD_LABELS[heads]}
                  </option>
                ))}
              </select>
            </LabelledField>
            {shape.heads !== 'none' && (
              <LabelledField text="Head size">
                <select
                  aria-label={`Head size of ${name}`}
                  value={shape.headSize}
                  onChange={(event) => onChange({ headSize: event.target.value as ArrowHeadSize })}
                >
                  {ARROW_HEAD_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {ARROW_HEAD_SIZE_LABELS[size]}
                    </option>
                  ))}
                </select>
              </LabelledField>
            )}
          </>
        ) : (
          <LabelledField text="Fill">
            <input
              type="color"
              aria-label={`Fill colour of ${name}`}
              value={shape.fill}
              onChange={(event) => onChange({ fill: event.target.value })}
            />
            <SecondsField
              label={`Fill opacity of ${name} (percent)`}
              value={Math.round(shape.fillOpacity * 100)}
              max={100}
              step={5}
              onCommit={(percent) => onChange({ fillOpacity: percent / 100 })}
              unit="%"
            />
          </LabelledField>
        )}
        {shape.kind === 'badge' && (
          <LabelledField text="Number colour">
            <input
              type="color"
              aria-label={`Number colour of ${name}`}
              value={shape.numberColor}
              onChange={(event) => onChange({ numberColor: event.target.value })}
            />
          </LabelledField>
        )}
        {shape.kind === 'rectangle' && (
          <LabelledField text="Corners">
            <SecondsField
              label={`Corner radius of ${name} in pixels`}
              value={toPx(shape.cornerRadius ?? 0)}
              max={Math.floor(toPx(MAX_CORNER_RADIUS))}
              step={1}
              onCommit={(px) =>
                onChange({ cornerRadius: Math.min(fromPx(px), MAX_CORNER_RADIUS) })
              }
              unit="px"
            />
          </LabelledField>
        )}
      </div>
      {draftEnds !== null && (
        <p className="shape-row-warning" role="note">
          The tail and tip are at the same point, so this arrow has no length. Move either end to
          apply the change; until then the arrow stays where it was.
        </p>
      )}
      {isInvisibleShape(shape) && (
        <p className="shape-row-warning" role="note">
          {shape.kind === 'arrow'
            ? 'This arrow is invisible: give it a border thickness and opacity.'
            : 'This shape is invisible: give it a border or a fill.'}
        </p>
      )}
    </li>
  )
}

/**
 * The whole-value picture groups (#1145, steps 5c-ii and 5c-iii) as the
 * Inspector names them with several selected: the row's caption, and what
 * Clear on all clears, in a sentence.
 */
const WHOLE_GROUP_TEXT: Record<WholeValueGroup, { name: string; what: string }> = {
  crop: { name: 'Crop', what: 'crop' },
  'background-fill': { name: 'Background fill', what: 'background fill' },
  spotlight: { name: 'Spotlight', what: 'spotlight regions' },
  redaction: { name: 'Redact', what: 'redaction regions' },
}

/** "A", "A and B", "A, B and C": the names of a short list, in a sentence. */
function listOf(names: readonly string[]): string {
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * *Clean up voice* (#1418): the switch, and while it is on, the mains
 * frequency of the place the sound was recorded in. `of` names whose sound
 * it is, one row's or every selected element's (`reading` is then Mixed
 * where they differ).
 */
function CleanUpFields({
  of,
  reading,
  onSwitch,
  onSetMains,
}: {
  of: string
  reading: CleanUpReading
  onSwitch: (on: boolean) => void
  onSetMains: (mains: MainsHz) => void
}) {
  return (
    <>
      <label className="timeline-mute" title="Cut low rumble and mains hum from this sound, in the preview and the export">
        <input
          type="checkbox"
          aria-label={`Clean up voice of ${of}`}
          checked={reading.on === true}
          ref={(box) => {
            if (box !== null) box.indeterminate = reading.on === 'mixed'
          }}
          onChange={(event) => onSwitch(event.target.checked)}
        />
        Clean up voice
      </label>
      {reading.on === true && (
        <LabelledField text="Mains">
          <select
            aria-label={`Mains frequency of ${of}`}
            title="The mains frequency where this was recorded: 60 Hz in most of the Americas, 50 Hz in most other places"
            value={reading.mains === 'mixed' ? '' : String(reading.mains)}
            onChange={(event) => onSetMains(Number(event.target.value) as MainsHz)}
          >
            {reading.mains === 'mixed' && (
              <option value="" disabled>
                Mixed
              </option>
            )}
            {MAINS_FREQUENCIES.map((mains) => (
              <option key={mains} value={String(mains)}>
                {mains} Hz
              </option>
            ))}
          </select>
        </LabelledField>
      )}
    </>
  )
}

/**
 * A text's **Entrance** or **Exit** (#1422, #1424): the menu, and in
 * `children` the field for the time it takes. `value` is '' while the texts
 * selected differ, which the menu shows as Mixed.
 */
function TextMotionFields<Choice extends string>({
  name,
  of,
  value,
  choices,
  labels,
  onChoose,
  children,
}: {
  name: 'Entrance' | 'Exit'
  of: string
  value: Choice | ''
  choices: readonly Choice[]
  labels: Record<Choice, string>
  onChoose: (choice: Choice) => void
  children: ReactNode
}) {
  return (
    <span className="timeline-entrance">
      <LabelledField text={name}>
        <select aria-label={`${name} of ${of}`} value={value} onChange={(event) => onChoose(event.target.value as Choice)}>
          {value === '' && (
            <option value="" disabled>
              Mixed
            </option>
          )}
          {choices.map((each) => (
            <option key={each} value={each}>
              {labels[each]}
            </option>
          ))}
        </select>
      </LabelledField>
      {children !== false && <LabelledField text="over">{children}</LabelledField>}
    </span>
  )
}

function LabelledField({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="timeline-labelled">
      <span>{text}</span>
      {children}
    </span>
  )
}

/**
 * Numeric input (trim points, transition durations, zoom parameters) that
 * commits on blur/Enter. The draft is local so the user can type freely; the
 * committed value is validated — and possibly clamped — by the reducer, and
 * the field snaps back to (or shows) the stored state either way, so a
 * clamp is visible rather than silent.
 *
 * With `slider` (#426) a range input sits beside it on the same draft, so
 * the two always read the same number. Dragging updates the draft on every
 * step and commits **once, on release** — one gesture, one undo step — the
 * same bargain the visual editors strike (#413). A key press on the focused
 * slider is its own gesture and commits on its key-up.
 */
function SecondsField({
  label,
  value,
  max,
  min = 0,
  step = 0.1,
  onCommit,
  slider = false,
  unit,
  mark,
  mixed = false,
}: SecondsFieldProps) {
  // Minutes and seconds (#848): a seconds field shows and takes `m:ss.mmm`
  // in a text box, since a number box cannot hold a colon. Every other
  // unit is untouched by the setting.
  const minutes = useTimeFormat() === 'minutes' && unit === 's'
  const show = minutes ? formatMinutesField : formatSeconds
  const [draft, setDraft] = useState(() => (mixed ? '' : show(value)))
  // Whether the slider has moved since it last committed (#426). A gesture
  // ends on a pointer-up, a key-up or a blur, and those fire for far more
  // than this control's own gestures: a release over a slider nobody
  // dragged would otherwise commit whatever the number field beside it
  // happens to be holding, and the key-up of a Ctrl+Z pressed on the
  // focused slider arrives after the undo has changed `value`, putting the
  // undone value straight back (the browser spec caught that one).
  const slid = useRef(false)

  useEffect(() => {
    setDraft(mixed ? '' : minutes ? formatMinutesField(value) : formatSeconds(value))
  }, [value, minutes, mixed])

  const commitText = (text: string) => {
    if (mixed) {
      // Mixed (#1145, step 5): whatever is typed is new to some element,
      // so it commits as it stands. An empty box commits nothing, and the
      // box empties again until the elements agree.
      const parsed = minutes ? parseMinutesField(text) : text.trim() === '' ? null : Number(text)
      if (parsed !== null && Number.isFinite(parsed)) onCommit(parsed)
      setDraft('')
      return
    }
    if (minutes) {
      // Equal to the stored value at the millisecond the box shows is no
      // change: a focus-and-blur, or retyping what is there, must not
      // round a finer stored value (#848's criterion 4).
      const parsed = minutesFieldCommit(text, value)
      if (parsed !== null) onCommit(parsed)
      setDraft(formatMinutesField(value))
      return
    }
    const parsed = Number(text)
    // The box shows the stored value at two decimals, so a focus-and-blur,
    // or retyping what is there, must not commit that rounding over a finer
    // stored value: a third of the frame from the visual editor shows as
    // 33.33 % and stays a third (#892, #848's rule for the minutes box).
    const unchanged = text.trim() === formatSeconds(value)
    if (text.trim() !== '' && Number.isFinite(parsed) && parsed !== value && !unchanged) {
      onCommit(parsed)
    }
    // If the reducer rejected (or clamped to) the same value, no prop change
    // arrives — reset the draft to the current state explicitly.
    setDraft(formatSeconds(value))
  }
  const commit = () => commitText(draft)

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur()
    // A text box has no spinner, so ↑ / ↓ step it as the number box's
    // arrows would, committing at once (#848's criterion 5).
    if (minutes && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault()
      const from = parseMinutesField(draft) ?? value
      const next = steppedTime(from, step, event.key === 'ArrowUp' ? 1 : -1, min, max)
      if (mixed || next !== value) onCommit(next)
      setDraft(mixed ? '' : formatMinutesField(value))
    }
  }

  const endGesture = () => {
    if (!slid.current) return
    slid.current = false
    commit()
  }

  const number = (
    <input
      {...(minutes
        ? {
            type: 'text',
            className: 'timeline-unit-input timeline-time-input',
            // Wide enough for what it holds, hours included, rather than a
            // fixed width that clips `1:02:05.250`.
            style: { width: `${Math.max(draft.length, 8) + 1}ch` },
          }
        : {
            type: 'number',
            inputMode: 'decimal',
            step,
            min,
            max,
            className: unit === undefined ? undefined : 'timeline-unit-input',
          })}
      aria-label={label}
      value={draft}
      placeholder={mixed ? 'Mixed' : undefined}
      onChange={(event) => {
        // Firefox's spinner arrows step the value without focusing the field
        // (#593): the click fires input and change but never focus or blur,
        // so a draft waiting for blur would never commit, and the field would
        // show a number the timeline does not have. A change that arrives
        // while the field is not focused is no typing in progress — it is a
        // whole gesture of its own, so it commits at once. Chromium focuses
        // the field on a spinner click, so there this never fires and the
        // arrows commit on blur exactly as before.
        if (document.activeElement !== event.currentTarget) commitText(event.target.value)
        else setDraft(event.target.value)
      }}
      onBlur={commit}
      onKeyDown={handleKeyDown}
    />
  )
  // With a unit, the border belongs to the wrapper and the input sits in it
  // borderless, right-aligned, so the unit reads directly after the number
  // inside one box — `[ 0 s]` — rather than as loose text beside the row.
  const word = unit === undefined ? undefined : UNIT_WORDS[unit]
  const field =
    unit === undefined ? (
      number
    ) : (
      <span className="timeline-unit-box">
        {number}
        {/* In minutes the colon says what the number is (#848). */}
        {!minutes && (
          <span
            className="timeline-unit"
            aria-hidden={word !== undefined && label.includes(word) ? true : undefined}
          >
            {unit}
          </span>
        )}
      </span>
    )
  if (!slider || mixed) return field

  // A range takes a number or nothing; a half-typed "1." or an emptied
  // field is neither, so the stored value stands in until the field commits
  // or snaps back. Clamped as well, because the number field lets a value
  // outside the range be typed (the reducer clamps it) and a range would
  // silently pin itself to an end without saying so.
  const drafted = minutes ? (parseMinutesField(draft) ?? Number.NaN) : Number(draft)
  const position =
    draft.trim() !== '' && Number.isFinite(drafted)
      ? Math.min(Math.max(drafted, min), max)
      : value
  const range = (
    <input
      type="range"
      aria-label={`${label} slider`}
      step={step}
      min={min}
      max={max}
      value={position}
      onChange={(event) => {
        slid.current = true
        setDraft(minutes ? formatMinutesField(Number(event.target.value)) : event.target.value)
      }}
      // Not on change: that fires on every step of a drag, and each one
      // would be its own undo step. Release ends the gesture — by pointer,
      // by key, or by the focus leaving mid-gesture — and only a release
      // that ends a gesture this slider actually made commits anything.
      onPointerUp={endGesture}
      onKeyUp={endGesture}
      onBlur={endGesture}
    />
  )
  return (
    <span className="timeline-field">
      {field}
      {mark === undefined || max <= min ? (
        range
      ) : (
        // The tick sits under the track at the mark's share of the range,
        // inset by half a thumb at each end, where the thumb's centre
        // stands at the slider's ends (#692).
        <span className="timeline-slider">
          {range}
          <span
            className="timeline-slider-mark"
            aria-hidden
            style={{ '--mark': (mark - min) / (max - min) } as CSSProperties}
          />
        </span>
      )}
    </span>
  )
}

interface ColorAdjustmentControlsProps {
  /** The accessible name of the row's owner (entry or overlay). */
  position: string
  adjustments: ColorAdjustments | undefined
  /** Receives the full set on every edit; `{}` is the reset (#192). */
  onCommit: (adjustments: ColorAdjustments) => void
}

/**
 * Per-entry color controls (#192): the three percent dials, the one-click
 * looks, and a reset — one row in the per-entry-controls idiom, shared by
 * video/image sequence entries and video overlays (slates carry no
 * adjustments; their color is set directly, #143). Every edit commits the
 * full set; the reducer normalizes (identity fields drop away, so Reset —
 * committing `{}` — returns the entry to its stored-key-free identity).
 */
function ColorAdjustmentControls({ position, adjustments, onCommit }: ColorAdjustmentControlsProps) {
  const brightness = adjustments?.brightness ?? COLOR_ADJUSTMENT_IDENTITY
  const contrast = adjustments?.contrast ?? COLOR_ADJUSTMENT_IDENTITY
  const saturation = adjustments?.saturation ?? COLOR_ADJUSTMENT_IDENTITY
  const look = adjustments?.look
  const commit = (change: Partial<ColorAdjustments>) => {
    const next = { brightness, contrast, saturation, look, ...change }
    onCommit({
      brightness: next.brightness,
      contrast: next.contrast,
      saturation: next.saturation,
      ...(next.look === undefined ? {} : { look: next.look }),
    })
  }
  return (
    <div className="timeline-entry-color">
      <span>Color</span>
      <LabelledField text="brightness">
        <SecondsField
          label={`Brightness of ${position} (percent)`}
          value={brightness}
          min={COLOR_ADJUSTMENT_MIN}
          max={COLOR_ADJUSTMENT_MAX}
          step={5}
          slider
          onCommit={(value) => commit({ brightness: value })}
          unit="%"
        />
      </LabelledField>
      <LabelledField text="contrast">
        <SecondsField
          label={`Contrast of ${position} (percent)`}
          value={contrast}
          min={COLOR_ADJUSTMENT_MIN}
          max={COLOR_ADJUSTMENT_MAX}
          step={5}
          slider
          onCommit={(value) => commit({ contrast: value })}
          unit="%"
        />
      </LabelledField>
      <LabelledField text="saturation">
        <SecondsField
          label={`Saturation of ${position} (percent)`}
          value={saturation}
          min={COLOR_ADJUSTMENT_MIN}
          max={COLOR_ADJUSTMENT_MAX}
          step={5}
          slider
          onCommit={(value) => commit({ saturation: value })}
          unit="%"
        />
      </LabelledField>
      <select
        aria-label={`Look of ${position}`}
        value={look ?? 'none'}
        onChange={(event) =>
          commit({ look: event.target.value === 'none' ? undefined : (event.target.value as ColorLook) })
        }
      >
        <option value="none">No look</option>
        <option value="grayscale">Grayscale</option>
        <option value="sepia">Sepia</option>
      </select>
      <button
        type="button"
        aria-label={`Reset color of ${position}`}
        disabled={adjustments === undefined}
        onClick={() => onCommit({})}
      >
        Reset
      </button>
    </div>
  )
}

interface OrientationControlsProps {
  /** The accessible name of the row's owner (entry or overlay). */
  position: string
  orientation: Orientation | undefined
  /** Receives the full orientation on every edit; `{}` is the reset (#232). */
  onCommit: (orientation: Orientation) => void
}

/**
 * Per-entry orientation controls (#232): a rotate button cycling the
 * quarter turns (0° → 90° → 180° → 270° → 0°), flip toggles, and a reset —
 * one row in the per-entry-controls idiom, shared by video/image sequence
 * entries and video overlays (slates carry no orientation; a flat color has
 * no sideways). Every edit commits the full orientation; the reducer
 * normalizes (identity fields drop away, so Reset — committing `{}` —
 * returns the item to its stored-key-free identity).
 */
function OrientationControls({ position, orientation, onCommit }: OrientationControlsProps) {
  const rotation = orientation?.rotation ?? 0
  const flipH = orientation?.flipH ?? false
  const flipV = orientation?.flipV ?? false
  const commit = (change: Orientation) => {
    const next = { rotation: orientation?.rotation, flipH, flipV, ...change }
    onCommit({
      ...(next.rotation === undefined ? {} : { rotation: next.rotation }),
      flipH: next.flipH,
      flipV: next.flipV,
    })
  }
  return (
    <div className="timeline-entry-color">
      <span>Orientation</span>
      <button
        type="button"
        aria-label={`Rotate ${position} 90 degrees clockwise (currently ${rotation} degrees)`}
        onClick={() => {
          const turned = (rotation + 90) % 360
          commit({ rotation: turned === 0 ? undefined : (turned as 90 | 180 | 270) })
        }}
      >
        Rotate {rotation}°
      </button>
      <label>
        <input
          type="checkbox"
          aria-label={`Flip ${position} horizontally`}
          checked={flipH}
          onChange={(event) => commit({ flipH: event.target.checked })}
        />
        Flip H
      </label>
      <label>
        <input
          type="checkbox"
          aria-label={`Flip ${position} vertically`}
          checked={flipV}
          onChange={(event) => commit({ flipV: event.target.checked })}
        />
        Flip V
      </label>
      <button
        type="button"
        aria-label={`Reset orientation of ${position}`}
        disabled={orientation === undefined}
        onClick={() => onCommit({})}
      >
        Reset
      </button>
    </div>
  )
}

interface CropControlsProps {
  /** The accessible name of the row's owner (entry or overlay). */
  position: string
  crop: Crop | undefined
  /** Receives the full crop on every edit; `{}` is the reset (#255). */
  onCommit: (crop: Crop) => void
  /**
   * The visual editor's toggle (#423), when the Visual editors setting has
   * one to offer. A slot rather than a flag: the row knows where the button
   * belongs — beside the fields it edits — and the caller knows what it
   * does, exactly as the overlay row holds its own `Adjust visually…`.
   */
  adjust?: ReactNode
}

/**
 * Per-entry crop controls (#255): a percent field per edge (the fraction
 * trimmed from that edge) and a reset — one row in the per-entry-controls
 * idiom, shared by video/image sequence entries and video overlays (slates
 * carry no crop; a flat color has nothing to trim). Every edit commits the
 * full crop; the reducer normalizes (zero fields drop away, deep pairs
 * clamp to the minimum kept fraction, and Reset — committing `{}` — returns
 * the item to its stored-key-free identity), and the fields snap back to
 * the stored state, so a clamp is visible rather than silent.
 */
function CropControls({ position, crop, onCommit, adjust }: CropControlsProps) {
  const percent = (value: number | undefined) => (value ?? 0) * 100
  const commit = (change: Partial<Record<keyof Crop, number>>) => {
    const next = {
      left: percent(crop?.left),
      right: percent(crop?.right),
      top: percent(crop?.top),
      bottom: percent(crop?.bottom),
      ...change,
    }
    onCommit({
      left: next.left / 100,
      right: next.right / 100,
      top: next.top / 100,
      bottom: next.bottom / 100,
    })
  }
  const field = (edge: keyof Crop, label: string) => (
    <LabelledField text={label}>
      <SecondsField
        label={`Crop ${label} of ${position} (percent)`}
        value={percent(crop?.[edge])}
        min={0}
        max={90}
        step={5}
        onCommit={(value) => commit({ [edge]: value })}
        unit="%"
      />
    </LabelledField>
  )
  return (
    <div className="timeline-entry-color">
      <span>Crop</span>
      {field('left', 'left')}
      {field('right', 'right')}
      {field('top', 'top')}
      {field('bottom', 'bottom')}
      <button
        type="button"
        aria-label={`Reset crop of ${position}`}
        disabled={crop === undefined}
        onClick={() => onCommit({})}
      >
        Reset
      </button>
      {adjust}
    </div>
  )
}

interface RedactionControlsProps {
  /** The accessible name of the row's owner. */
  position: string
  regions: readonly RedactionRegion[] | undefined
  /**
   * The element the regions sit on, for the visual editor's still (#493) —
   * an entry or a video overlay, which carry the same source description
   * under the same names (`CropSubject`).
   */
  subject: CropSubject
  /** Whether the Visual editors setting offers `Adjust visually…` (#413). */
  visualEditors: boolean
  /** The element's trim, which a fresh region's window defaults to (#492). */
  inPoint: number
  outPoint: number
  /** The source's length — the furthest a window can reach. */
  duration: number
  /** Receives the full list on every edit; an empty list resets (#492). */
  onCommit: (regions: RedactionRegion[]) => void
}

/**
 * Per-element redaction controls (#492): the list of regions, a button that
 * adds one, and per region its rectangle (percent of the source frame), its
 * window (seconds into the source), its style and that style's own
 * parameter, plus Remove.
 *
 * Every edit commits the WHOLE list, exactly as the crop and orientation
 * controls commit a whole value — so adding, editing and removing are one
 * reducer action apiece and therefore one undo step apiece, with no partial
 * region ever reaching the model. A fresh region covers the middle of the
 * frame and the element's current trim, which is the common case (a whole
 * clip's header bar) and is trivially narrowed.
 */
function RedactionControls({
  position,
  regions,
  subject,
  visualEditors,
  inPoint,
  outPoint,
  duration,
  onCommit,
}: RedactionControlsProps) {
  const list = regions ?? []
  // Which region's visual editor is open (#493), by the region's stable id
  // so a Remove above it does not shift the panel onto a neighbour. One at
  // a time, as the other editors are: the button is a toggle.
  const [editingId, setEditingId] = useState<string | null>(null)
  const percent = (value: number) => value * 100
  const replace = (index: number, change: Partial<RedactionRegion>) => {
    const next = list.map((region, at) => (at === index ? { ...region, ...change } : region))
    onCommit(next)
  }
  const add = () => {
    onCommit([
      ...list,
      {
        id: `rd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        ...DEFAULT_REGION_RECT,
        start: inPoint,
        // A zero-length element cannot happen, but a window must outlast its
        // start whatever the trim is.
        end: Math.max(outPoint, inPoint + MIN_WINDOW_SECONDS),
        style: DEFAULT_REDACTION_STYLE,
        blockSize: DEFAULT_PIXELATE_BLOCK,
      },
    ])
  }
  /** Switching style swaps in that style's own parameter and drops the rest. */
  const restyle = (index: number, style: RedactionStyle) => {
    const region = list[index]
    if (region === undefined || region.style === style) return
    const base = {
      id: region.id,
      left: region.left,
      top: region.top,
      width: region.width,
      height: region.height,
      start: region.start,
      end: region.end,
    }
    const next: RedactionRegion =
      style === 'blur'
        ? { ...base, style, strength: DEFAULT_BLUR_STRENGTH }
        : style === 'pixelate'
          ? { ...base, style, blockSize: DEFAULT_PIXELATE_BLOCK }
          : { ...base, style, color: DEFAULT_REDACTION_COLOR }
    onCommit(list.map((each, at) => (at === index ? next : each)))
  }
  return (
    <div className="timeline-redactions">
      <div className="timeline-entry-color">
        <span>Redact</span>
        <button
          type="button"
          aria-label={`Add a redaction region on ${position}`}
          onClick={add}
        >
          + Add region
        </button>
        {list.length === 0 && <span className="timeline-hint">Nothing hidden</span>}
      </div>
      {list.map((region, index) => {
        // Regions are addressed by their position in the list, which is what
        // the user sees; ids are stable but meaningless to read aloud.
        // The region's place in the list, which is what the user sees;
        // ids are stable but meaningless to read aloud. The number sits
        // where the Feature Index walk's shape rules can lift it out, so
        // every region's controls normalize to one entry name.
        const which = `Redaction region ${index + 1}`
        return (
          <div className="timeline-redaction" key={region.id}>
            <div className="timeline-entry-color">
              <span>Area</span>
              <LabelledField text="left">
                <SecondsField
                  label={`${which} left of ${position} (percent)`}
                  value={percent(region.left)}
                  min={0}
                  max={99}
                  step={1}
                  onCommit={(value) => replace(index, { left: value / 100 })}
                  unit="%"
                />
              </LabelledField>
              <LabelledField text="top">
                <SecondsField
                  label={`${which} top of ${position} (percent)`}
                  value={percent(region.top)}
                  min={0}
                  max={99}
                  step={1}
                  onCommit={(value) => replace(index, { top: value / 100 })}
                  unit="%"
                />
              </LabelledField>
              <LabelledField text="width">
                <SecondsField
                  label={`${which} width of ${position} (percent)`}
                  value={percent(region.width)}
                  min={1}
                  max={100}
                  step={1}
                  onCommit={(value) => replace(index, { width: value / 100 })}
                  unit="%"
                />
              </LabelledField>
              <LabelledField text="height">
                <SecondsField
                  label={`${which} height of ${position} (percent)`}
                  value={percent(region.height)}
                  min={1}
                  max={100}
                  step={1}
                  onCommit={(value) => replace(index, { height: value / 100 })}
                  unit="%"
                />
              </LabelledField>
            </div>
            <div className="timeline-entry-color">
              <span>Shows from</span>
              <SecondsField
                label={`${which} start of ${position} in seconds`}
                value={region.start}
                min={0}
                max={duration}
                step={0.1}
                onCommit={(value) => replace(index, { start: value })}
                unit="s"
              />
              <span>to</span>
              <SecondsField
                label={`${which} end of ${position} in seconds`}
                value={region.end}
                min={0}
                max={duration}
                step={0.1}
                onCommit={(value) => replace(index, { end: value })}
                unit="s"
              />
            </div>
            <div className="timeline-entry-color">
              <span>Style</span>
              <select
                aria-label={`${which} style of ${position}`}
                value={region.style}
                onChange={(event) => restyle(index, event.target.value as RedactionStyle)}
              >
                <option value="blur">Blur</option>
                <option value="pixelate">Pixelate</option>
                <option value="solid">Solid</option>
              </select>
              {region.style === 'blur' && (
                <>
                  <span>strength</span>
                  <SecondsField
                    label={`${which} blur strength of ${position} in pixels`}
                    value={region.strength ?? DEFAULT_BLUR_STRENGTH}
                    min={0}
                    max={MAX_REDACTION_STRENGTH}
                    step={1}
                    slider
                    onCommit={(value) => replace(index, { strength: value })}
                    unit="px"
                  />
                </>
              )}
              {region.style === 'pixelate' && (
                <>
                  <span>block size</span>
                  <SecondsField
                    label={`${which} block size of ${position} in pixels`}
                    value={region.blockSize ?? DEFAULT_PIXELATE_BLOCK}
                    min={1}
                    max={MAX_REDACTION_STRENGTH}
                    step={1}
                    slider
                    onCommit={(value) => replace(index, { blockSize: value })}
                    unit="px"
                  />
                </>
              )}
              {region.style === 'solid' && (
                <input
                  type="color"
                  aria-label={`${which} colour of ${position}`}
                  value={region.color ?? DEFAULT_REDACTION_COLOR}
                  onChange={(event) => replace(index, { color: event.target.value })}
                />
              )}
              <button
                type="button"
                aria-label={`Remove ${which.toLowerCase()} of ${position}`}
                onClick={() => onCommit(list.filter((_, at) => at !== index))}
              >
                Remove
              </button>
              {visualEditors && (
                // A toggle, so the same button closes what it opened — the
                // zoom's rule (#413); the editor draws under this region's
                // rows (#493).
                <button
                  type="button"
                  className="timeline-adjust-button"
                  aria-label={`Adjust ${which} of ${position} visually`}
                  aria-expanded={editingId === region.id}
                  title="Drag the region on a still of the source"
                  onClick={() => setEditingId(editingId === region.id ? null : region.id)}
                >
                  Adjust visually…
                </button>
              )}
            </div>
            <p className="timeline-hint">
              Text that must stay secret needs Solid: a Blur can be partly reversed, and a Pixelate’s
              blocks can be compared with guesses.
            </p>
            {visualEditors && editingId === region.id && (
              <RedactionEditor
                subject={subject}
                regions={list}
                index={index}
                regionName={which}
                position={position}
                onCommit={onCommit}
                onClose={() => setEditingId(null)}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

interface SpotlightControlsProps {
  /** The accessible name of the row's owner. */
  position: string
  regions: readonly SpotlightRegion[] | undefined
  /**
   * The element the regions sit on, for the visual editor's still (#533) —
   * an entry or a video overlay, which carry the same source description
   * under the same names (`CropSubject`).
   */
  subject: CropSubject
  /** Whether the Visual editors setting offers `Adjust visually…` (#413). */
  visualEditors: boolean
  /** The element's trim, which a fresh region's window defaults to (#532). */
  inPoint: number
  outPoint: number
  /** The source's length — the furthest a window can reach. */
  duration: number
  /** Receives the full list on every edit; an empty list resets (#532). */
  onCommit: (regions: SpotlightRegion[]) => void
}

/**
 * Per-element spotlight controls (#532): the list of regions, a button that
 * adds one, and per region its rectangle (percent of the source frame), its
 * window (seconds into the source), its shape and its dim, plus Remove.
 *
 * `RedactionControls` above is the model — same commit-the-whole-list rule,
 * so adding, editing and removing are one reducer action and therefore one
 * undo step apiece, with no partial region ever reaching the model; same
 * fresh-region rectangle and window, which is the common case and trivially
 * narrowed. What differs is the two controls the feature actually has:
 * Shape, which changes only the drawn edge, and Dim, which is the one
 * number saying how far the outside drops.
 *
 * `Adjust visually…` (#533) opens the spotlight editor under the region's
 * rows, exactly as #493 followed #492; **soften** (#533) is the width of
 * the edge's ramp, a percent of the picture's shorter side, off at 0.
 */
function SpotlightControls({
  position,
  regions,
  subject,
  visualEditors,
  inPoint,
  outPoint,
  duration,
  onCommit,
}: SpotlightControlsProps) {
  const list = regions ?? []
  // Which region's visual editor is open (#533), by the region's stable id
  // so a Remove above it does not shift the panel onto a neighbour. One at
  // a time, as the other editors are: the button is a toggle.
  const [editingId, setEditingId] = useState<string | null>(null)
  const percent = (value: number) => value * 100
  const replace = (index: number, change: Partial<SpotlightRegion>) => {
    onCommit(list.map((region, at) => (at === index ? { ...region, ...change } : region)))
  }
  const add = () => {
    onCommit([
      ...list,
      {
        id: `sp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        ...DEFAULT_SPOTLIGHT_RECT,
        start: inPoint,
        // A zero-length element cannot happen, but a window must outlast
        // its start whatever the trim is.
        end: Math.max(outPoint, inPoint + MIN_WINDOW_SECONDS),
        shape: DEFAULT_SPOTLIGHT_SHAPE,
        dim: DEFAULT_SPOTLIGHT_DIM,
      },
    ])
  }
  return (
    <div className="timeline-spotlights">
      <div className="timeline-entry-color">
        <span>Spotlight</span>
        <button type="button" aria-label={`Add a spotlight region on ${position}`} onClick={add}>
          + Add region
        </button>
        {list.length === 0 && <span className="timeline-hint">Nothing spotlit</span>}
      </div>
      {list.map((region, index) => {
        // The region's place in the list, which is what the user sees; ids
        // are stable but meaningless to read aloud. The number sits where
        // the Feature Index walk's shape rules can lift it out, so every
        // region's controls normalize to one entry name.
        const which = `Spotlight region ${index + 1}`
        return (
          <div className="timeline-spotlight" key={region.id}>
            <div className="timeline-entry-color">
              <span>Area</span>
              <LabelledField text="left">
                <SecondsField
                  label={`${which} left of ${position} (percent)`}
                  value={percent(region.left)}
                  min={0}
                  max={99}
                  step={1}
                  onCommit={(value) => replace(index, { left: value / 100 })}
                  unit="%"
                />
              </LabelledField>
              <LabelledField text="top">
                <SecondsField
                  label={`${which} top of ${position} (percent)`}
                  value={percent(region.top)}
                  min={0}
                  max={99}
                  step={1}
                  onCommit={(value) => replace(index, { top: value / 100 })}
                  unit="%"
                />
              </LabelledField>
              <LabelledField text="width">
                <SecondsField
                  label={`${which} width of ${position} (percent)`}
                  value={percent(region.width)}
                  min={1}
                  max={100}
                  step={1}
                  onCommit={(value) => replace(index, { width: value / 100 })}
                  unit="%"
                />
              </LabelledField>
              <LabelledField text="height">
                <SecondsField
                  label={`${which} height of ${position} (percent)`}
                  value={percent(region.height)}
                  min={1}
                  max={100}
                  step={1}
                  onCommit={(value) => replace(index, { height: value / 100 })}
                  unit="%"
                />
              </LabelledField>
            </div>
            <div className="timeline-entry-color">
              <span>Shows from</span>
              <SecondsField
                label={`${which} start of ${position} in seconds`}
                value={region.start}
                min={0}
                max={duration}
                step={0.1}
                onCommit={(value) => replace(index, { start: value })}
                unit="s"
              />
              <span>to</span>
              <SecondsField
                label={`${which} end of ${position} in seconds`}
                value={region.end}
                min={0}
                max={duration}
                step={0.1}
                onCommit={(value) => replace(index, { end: value })}
                unit="s"
              />
            </div>
            <div className="timeline-entry-color">
              <span>Shape</span>
              <select
                aria-label={`${which} shape of ${position}`}
                value={region.shape}
                onChange={(event) =>
                  replace(index, { shape: event.target.value as SpotlightShape })
                }
              >
                <option value="rectangle">Rectangle</option>
                <option value="oval">Oval</option>
              </select>
              <span>dim</span>
              <SecondsField
                label={`${which} dim of ${position} (percent)`}
                value={percent(region.dim)}
                min={0}
                max={100}
                step={1}
                slider
                onCommit={(value) => replace(index, { dim: value / 100 })}
                unit="%"
              />
              <span>soften</span>
              <SecondsField
                label={`${which} soften of ${position} (percent)`}
                value={percent(softenOf(region))}
                min={0}
                max={percent(MAX_SPOTLIGHT_SOFTEN)}
                step={1}
                slider
                onCommit={(value) => replace(index, { soften: value / 100 })}
                unit="%"
              />
              <button
                type="button"
                aria-label={`Remove ${which.toLowerCase()} of ${position}`}
                onClick={() => onCommit(list.filter((_, at) => at !== index))}
              >
                Remove
              </button>
              {visualEditors && (
                // A toggle, so the same button closes what it opened — the
                // zoom's rule (#413); the editor draws under this region's
                // rows (#533).
                <button
                  type="button"
                  className="timeline-adjust-button"
                  aria-label={`Adjust ${which} of ${position} visually`}
                  aria-expanded={editingId === region.id}
                  title="Drag the region on a still of the source"
                  onClick={() => setEditingId(editingId === region.id ? null : region.id)}
                >
                  Adjust visually…
                </button>
              )}
            </div>
            <p className="timeline-hint">
              An oval fills the same box — a square area draws a circle. Overlapping regions stay
              bright together. Soften widens the edge into a gradient; 0 is a hard edge.
            </p>
            {visualEditors && editingId === region.id && (
              <SpotlightEditor
                subject={subject}
                regions={list}
                index={index}
                regionName={which}
                position={position}
                onCommit={onCommit}
                onClose={() => setEditingId(null)}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

interface ShapeMaskControlsProps {
  /** The accessible name of the row's owner (a video overlay). */
  position: string
  mask: ShapeMask | undefined
  /** Receives the full mask on every edit; `{ kind: 'rectangle' }` resets (#266). */
  onCommit: (mask: ShapeMaskInput) => void
}

/**
 * Per-overlay shape-mask controls (#266): a shape selector (rectangle —
 * today's hard outline — rounded, or ellipse) plus the corner-radius amount
 * shown for `rounded` — one row in the per-item-controls idiom, on video
 * overlay rows only (the mask is an overlay treatment). Every edit commits
 * the full mask; the reducer normalizes (`rectangle` — and a radius that
 * clamps to zero — returns the overlay to its stored-key-free identity).
 * The radius is entered as a percent of the placed rectangle's shorter side.
 */
function ShapeMaskControls({ position, mask, onCommit }: ShapeMaskControlsProps) {
  return (
    <div className="timeline-entry-color">
      <span>Shape</span>
      <select
        aria-label={`Shape mask of ${position}`}
        value={mask?.kind ?? 'rectangle'}
        onChange={(event) => {
          const kind = event.target.value as ShapeMaskInput['kind']
          if (kind === 'rounded') {
            onCommit({
              kind: 'rounded',
              radius: mask?.kind === 'rounded' ? mask.radius : DEFAULT_ROUNDED_RADIUS,
            })
          } else {
            onCommit({ kind })
          }
        }}
      >
        <option value="rectangle">Rectangle</option>
        <option value="rounded">Rounded</option>
        <option value="ellipse">Ellipse</option>
      </select>
      {mask?.kind === 'rounded' && (
        <>
          <span>radius</span>
          <SecondsField
            label={`Corner radius of ${position} (percent)`}
            value={mask.radius * 100}
            min={0}
            max={MAX_ROUNDED_RADIUS * 100}
            step={5}
            slider
            onCommit={(value) => onCommit({ kind: 'rounded', radius: value / 100 })}
            unit="%"
          />
        </>
      )}
    </div>
  )
}

interface RemapFieldRowsProps {
  /** The accessible name of the row's owner (a sequence entry or a video overlay). */
  position: string
  /** The owner's speed segments and pauses, normalized: sorted by window start. */
  effects: readonly (RemapSpec & { id: string })[]
  /** The owner's trimmed source length — every position's upper bound. */
  trimmed: number
  onUpdate: (id: string, remap: RemapSpec) => void
  onRemove: (id: string) => void
}

/**
 * The rows of an owner's time-remap effects (#141): one per speed segment
 * or pause, each independently editable like a zoom. Accessible names
 * number each kind separately, in window order — the order the normalized
 * state stores them in. Shared by sequence entries and video overlays
 * (#700), so the two read alike.
 */
function RemapFieldRows({ position, effects, trimmed, onUpdate, onRemove }: RemapFieldRowsProps) {
  const kindIndex = (id: string, kind: RemapSpec['kind']) =>
    effects.filter((effect) => effect.kind === kind).findIndex((effect) => effect.id === id) + 1
  return (
    <>
      {effects.map((effect) =>
        effect.kind === 'speed' ? (
          (() => {
            const name = `Speed segment ${kindIndex(effect.id, 'speed')}`
            const set = (change: Partial<Omit<typeof effect, 'kind'>>) =>
              onUpdate(effect.id, {
                kind: 'speed',
                start: effect.start,
                end: effect.end,
                factor: effect.factor,
                ...change,
              })
            return (
              <div key={effect.id} className="timeline-entry-remap">
                <span>{name} from</span>
                <SecondsField
                  label={`${name} start of ${position} in seconds`}
                  value={effect.start}
                  max={trimmed}
                  onCommit={(start) => set({ start })}
                  unit="s"
                />
                <span>to</span>
                <SecondsField
                  label={`${name} end of ${position} in seconds`}
                  value={effect.end}
                  max={trimmed}
                  onCommit={(end) => set({ end })}
                  unit="s"
                />
                <span>at</span>
                <SecondsField
                  label={`${name} factor of ${position}`}
                  value={effect.factor}
                  min={0.05}
                  max={10}
                  step={0.25}
                  onCommit={(factor) => set({ factor })}
                  unit="×"
                />
                <button
                  type="button"
                  aria-label={`Remove speed segment ${kindIndex(effect.id, 'speed')} from ${position}`}
                  onClick={() => onRemove(effect.id)}
                >
                  ✕
                </button>
              </div>
            )
          })()
        ) : (
          (() => {
            const name = `Pause ${kindIndex(effect.id, 'pause')}`
            return (
              <div key={effect.id} className="timeline-entry-remap">
                <span>{name} at</span>
                <SecondsField
                  label={`${name} position of ${position} in seconds`}
                  value={effect.at}
                  max={trimmed}
                  onCommit={(at) =>
                    onUpdate(effect.id, { kind: 'pause', at, hold: effect.hold })
                  }
                  unit="s"
                />
                <span>hold</span>
                <SecondsField
                  label={`${name} hold of ${position} in seconds`}
                  value={effect.hold}
                  min={0.1}
                  max={86400}
                  onCommit={(hold) =>
                    onUpdate(effect.id, { kind: 'pause', at: effect.at, hold })
                  }
                  unit="s"
                />
                <button
                  type="button"
                  aria-label={`Remove pause ${kindIndex(effect.id, 'pause')} from ${position}`}
                  onClick={() => onRemove(effect.id)}
                >
                  ✕
                </button>
              </div>
            )
          })()
        ),
      )}
    </>
  )
}

/** A picture-effect parameter's unit as a field unit, when it is one the field can draw (#665). */
const PARAM_FIELD_UNITS: Record<string, FieldUnit> = { '%': '%', px: 'px', '×': '×' }
/** The words a parameter field's accessible name ends with, by unit, as the other fields' names do. */
const PARAM_LABEL_SUFFIXES: Record<string, string> = { '%': ' (percent)', px: ' in pixels' }

interface PictureEffectRowsProps {
  /** The accessible name of the row's owner (a sequence entry, or a video or image overlay, #872). */
  position: string
  /** The owner's picture effects, normalized: sorted by window start. */
  effects: readonly OverlayPictureEffect[]
  /**
   * The window fields' upper bound: an entry's trimmed source length, or
   * an overlay's on-screen length (`overlayOutputDuration`), since an
   * overlay's windows are seconds since it appears (#872).
   */
  trimmed: number
  onUpdate: (id: string, spec: PictureEffectSpec) => void
  onRemove: (id: string) => void
}

/**
 * The rows of an entry's or an overlay's picture effects (#862, #872): one
 * per effect, in window order, each with its Start and End on the owner's
 * own time (an entry's trimmed source, an overlay's time on screen), a field per
 * parameter its definition declares, and ✕, shaped like the speed segment
 * rows above. An effect whose type no registered definition covers (its
 * plugin disabled) keeps its row, named "(unavailable)": its window can
 * still be moved and it can be removed, but its parameters, which only
 * the definition can label and range, are kept untouched and not shown.
 */
function PictureEffectRows({ position, effects, trimmed, onUpdate, onRemove }: PictureEffectRowsProps) {
  const names = pictureEffectNames(effects)
  return (
    <>
      {effects.map((effect) => {
        const name = names.get(effect.id) ?? effect.type
        const definition = pictureEffectRegistry.find(effect.type)
        const set = (change: Partial<PictureEffectSpec>) =>
          onUpdate(effect.id, { start: effect.start, end: effect.end, params: effect.params, ...change })
        return (
          <div key={effect.id} className="timeline-entry-picture-effect" data-testid="picture-effect-row">
            <span>{name} from</span>
            <SecondsField
              label={`${name} start of ${position} in seconds`}
              value={effect.start}
              max={trimmed}
              onCommit={(start) => set({ start })}
              unit="s"
            />
            <span>to</span>
            <SecondsField
              label={`${name} end of ${position} in seconds`}
              value={effect.end}
              max={trimmed}
              onCommit={(end) => set({ end })}
              unit="s"
            />
            {definition?.params.map((param) => (
              <LabelledField key={param.key} text={param.label.toLowerCase()}>
                <SecondsField
                  label={`${name} ${param.label.toLowerCase()} of ${position}${PARAM_LABEL_SUFFIXES[param.unit ?? ''] ?? ''}`}
                  value={Number.isFinite(effect.params[param.key]) ? effect.params[param.key] : param.default}
                  min={param.min}
                  max={param.max}
                  step={param.max - param.min >= 20 ? 5 : 0.5}
                  // The model checks structure only, so the field holds
                  // the value to the definition's range, as a zoom's scale
                  // field is held by its reducer.
                  onCommit={(value) =>
                    set({ params: { ...effect.params, [param.key]: Math.min(param.max, Math.max(param.min, value)) } })
                  }
                  unit={PARAM_FIELD_UNITS[param.unit ?? '']}
                />
              </LabelledField>
            ))}
            {/* Lower case, as Remove speed segment 1 and Remove zoom 1 read,
                but an initialism keeps its capitals: Remove VHS 1 (#870). */}
            <button
              type="button"
              aria-label={`Remove ${/^[A-Z]{2}/.test(name) ? name : `${name.charAt(0).toLowerCase()}${name.slice(1)}`} from ${position}`}
              onClick={() => onRemove(effect.id)}
            >
              ✕
            </button>
          </div>
        )
      })}
    </>
  )
}

interface BorderControlsProps {
  /** The accessible name of the row's owner (a video or image overlay). */
  position: string
  border: OverlayBorder | undefined
  /** The output frame, which the thickness is shown in px against. */
  frameSize: { width: number; height: number }
  /** Receives the full border on every edit; a thickness of 0 clears it (#697). */
  onCommit: (border: OverlayBorder) => void
}

/**
 * Per-overlay border controls (#697): a colour and a thickness, one row in
 * the per-item-controls idiom, beside Shape — the border hugs the silhouette
 * the shape mask cuts. The thickness is stored as a fraction of the output
 * frame's shorter side and shown in px at the current output frame, as a
 * shape's border is (#683); 0 is no border. Choosing a colour with no border
 * yet starts one at a default 4 px, so the choice shows rather than being
 * discarded with the absent border.
 */
function BorderControls({ position, border, frameSize, onCommit }: BorderControlsProps) {
  const toPx = (fraction: number) => shorterSidePixels(fraction, frameSize.width, frameSize.height)
  const fromPx = (px: number) => shorterSideFraction(px, frameSize.width, frameSize.height)
  const color = border?.color ?? DEFAULT_OVERLAY_BORDER_COLOR
  return (
    <div className="timeline-entry-color">
      <span>Border</span>
      <LabelledField text="colour">
        <input
          type="color"
          aria-label={`Border colour of ${position}`}
          value={color}
          onChange={(event) =>
            onCommit({
              color: event.target.value,
              thickness: border?.thickness ?? fromPx(DEFAULT_OVERLAY_BORDER_PX),
            })
          }
        />
      </LabelledField>
      <LabelledField text="thickness">
        <SecondsField
          label={`Border thickness of ${position} in pixels`}
          // Hundredths, so a thickness typed at another frame size reads
          // without float noise.
          value={border === undefined ? 0 : Math.round(toPx(border.thickness) * 100) / 100}
          max={Math.floor(toPx(MAX_OVERLAY_BORDER))}
          step={1}
          slider
          onCommit={(px) => onCommit({ color, thickness: Math.min(fromPx(px), MAX_OVERLAY_BORDER) })}
          unit="px"
        />
      </LabelledField>
    </div>
  )
}

interface ShadowControlsProps {
  /** The accessible name of the row's owner (a video or image overlay). */
  position: string
  shadow: OverlayShadow | undefined
  /** The output frame, which blur and offsets are shown in px against. */
  frameSize: { width: number; height: number }
  /** Receives the full shadow on every edit, or `null` when it is turned off (#698). */
  onCommit: (shadow: OverlayShadow | null) => void
}

/**
 * Per-overlay drop-shadow controls (#698), beside Border: a Shadow checkbox
 * turns it on (black, 50 %, a soft blur, down and to the right) and off;
 * while on, its colour, opacity, blur and x/y offset. Blur and offsets are
 * stored as fractions of the output frame's shorter side and shown in px at
 * the current output frame, as the border's thickness is (#697); an offset
 * may be negative, so the shadow can fall up or left.
 */
function ShadowControls({ position, shadow, frameSize, onCommit }: ShadowControlsProps) {
  const toPx = (fraction: number) => shorterSidePixels(fraction, frameSize.width, frameSize.height)
  const fromPx = (px: number) => shorterSideFraction(px, frameSize.width, frameSize.height)
  // Hundredths, so a value typed at another frame size reads without float noise.
  const shownPx = (fraction: number) => Math.round(toPx(fraction) * 100) / 100
  const maxBlurPx = Math.floor(toPx(MAX_OVERLAY_SHADOW_BLUR))
  const maxOffsetPx = Math.floor(toPx(MAX_OVERLAY_SHADOW_OFFSET))
  const set = (change: Partial<OverlayShadow>) => {
    if (shadow !== undefined) onCommit({ ...shadow, ...change })
  }
  return (
    <div className="timeline-entry-color">
      <label>
        <input
          type="checkbox"
          aria-label={`Shadow of ${position}`}
          checked={shadow !== undefined}
          onChange={(event) =>
            onCommit(
              event.target.checked
                ? {
                    color: DEFAULT_OVERLAY_SHADOW_COLOR,
                    opacity: DEFAULT_OVERLAY_SHADOW_OPACITY,
                    blur: fromPx(DEFAULT_OVERLAY_SHADOW_BLUR_PX),
                    offsetX: fromPx(DEFAULT_OVERLAY_SHADOW_OFFSET_PX),
                    offsetY: fromPx(DEFAULT_OVERLAY_SHADOW_OFFSET_PX),
                  }
                : null,
            )
          }
        />
        Shadow
      </label>
      {shadow !== undefined && (
        <>
          <LabelledField text="colour">
            <input
              type="color"
              aria-label={`Shadow colour of ${position}`}
              value={shadow.color}
              onChange={(event) => set({ color: event.target.value })}
            />
          </LabelledField>
          <LabelledField text="opacity">
            <SecondsField
              label={`Shadow opacity of ${position} in percent`}
              value={Math.round(shadow.opacity * 100)}
              max={100}
              step={5}
              slider
              onCommit={(percent) => set({ opacity: percent / 100 })}
              unit="%"
            />
          </LabelledField>
          <LabelledField text="blur">
            <SecondsField
              label={`Shadow blur of ${position} in pixels`}
              value={shownPx(shadow.blur)}
              max={maxBlurPx}
              step={1}
              slider
              onCommit={(px) => set({ blur: Math.min(fromPx(px), MAX_OVERLAY_SHADOW_BLUR) })}
              unit="px"
            />
          </LabelledField>
          <LabelledField text="x">
            <SecondsField
              label={`Shadow x offset of ${position} in pixels`}
              value={shownPx(shadow.offsetX)}
              min={-maxOffsetPx}
              max={maxOffsetPx}
              step={1}
              onCommit={(px) => set({ offsetX: fromPx(px) })}
              unit="px"
            />
          </LabelledField>
          <LabelledField text="y">
            <SecondsField
              label={`Shadow y offset of ${position} in pixels`}
              value={shownPx(shadow.offsetY)}
              min={-maxOffsetPx}
              max={maxOffsetPx}
              step={1}
              onCommit={(px) => set({ offsetY: fromPx(px) })}
              unit="px"
            />
          </LabelledField>
        </>
      )}
    </div>
  )
}

interface BackgroundFillControlsProps {
  /** The accessible name of the row's owner (a video/image entry). */
  position: string
  fill: BackgroundFill | undefined
  /** Receives the full fill on every edit; `{ kind: 'none' }` resets (#259). */
  onCommit: (fill: BackgroundFillInput) => void
}

/**
 * Per-entry background-fill controls (#259): a kind selector (none — today's
 * black bars — blur, or a flat color) plus the color input when `color` is
 * picked — one row in the per-entry-controls idiom, on video/image sequence
 * entries only (a slate fills its frame by construction; an overlay renders
 * in its own rectangle with no bars behind it). Every edit commits the full
 * fill; the reducer normalizes (`none` returns the entry to its
 * stored-key-free identity).
 */
function BackgroundFillControls({ position, fill, onCommit }: BackgroundFillControlsProps) {
  return (
    <div className="timeline-entry-color">
      <span>Background</span>
      <select
        aria-label={`Background fill of ${position}`}
        value={fill?.kind ?? 'none'}
        onChange={(event) => {
          const kind = event.target.value as BackgroundFillInput['kind']
          if (kind === 'color') {
            onCommit({
              kind: 'color',
              color: fill?.kind === 'color' ? fill.color : DEFAULT_FILL_COLOR,
            })
          } else {
            onCommit({ kind })
          }
        }}
      >
        <option value="none">None</option>
        <option value="blur">Blur</option>
        <option value="color">Color</option>
      </select>
      {fill?.kind === 'color' && (
        <input
          type="color"
          aria-label={`Background fill color of ${position}`}
          value={fill.color}
          onChange={(event) => onCommit({ kind: 'color', color: event.target.value })}
        />
      )}
    </div>
  )
}

interface SubtitleStyleControlsProps {
  /** The stored default; undefined means the built-in subtitle default. */
  style: SubtitleStyle | undefined
  /** Receives the full style on every edit; the built-in default resets. */
  onCommit: (style: SubtitleStyle) => void
}


/**
 * The default-subtitle-style editor (#250), beside the subtitle import: the
 * text-overlay style surface (font, size, color, bold/italic, centre) for
 * the whole project's imported subtitles at once. Every edit commits the
 * full style; the reducer restyles every subtitle overlay's
 * non-individually-overridden fields and normalizes the stored default
 * (equal to the built-in default means no stored key — Reset commits
 * exactly that). Undoable like any timeline edit (#189).
 */
function SubtitleStyleControls({ style, onCommit }: SubtitleStyleControlsProps) {
  const effective = style ?? DEFAULT_SUBTITLE_STYLE
  const commit = (change: Partial<SubtitleStyle>) => onCommit({ ...effective, ...change })
  return (
    <div className="timeline-entry-color">
      {/* No "Subtitle style" caption here: since #418 the disclosure button
          that reveals these controls carries that name, and repeating it
          inside would read the heading twice. */}
      <FontSelect
        label="Default subtitle font"
        value={effective.font}
        onChange={(font) => commit({ font })}
      />
      <span>Size</span>
      <SecondsField
        label="Default subtitle size (fraction of frame height)"
        value={effective.size}
        min={MIN_TEXT_SIZE}
        max={MAX_TEXT_SIZE}
        step={0.01}
        onCommit={(size) => commit({ size })}
      />
      <input
        type="color"
        aria-label="Default subtitle color"
        value={effective.color}
        onChange={(event) => commit({ color: event.target.value })}
      />
      <label className="timeline-mute">
        <input
          type="checkbox"
          aria-label="Default subtitle bold"
          checked={effective.bold}
          onChange={(event) => commit({ bold: event.target.checked })}
        />
        Bold
      </label>
      <label className="timeline-mute">
        <input
          type="checkbox"
          aria-label="Default subtitle italic"
          checked={effective.italic}
          onChange={(event) => commit({ italic: event.target.checked })}
        />
        Italic
      </label>
      <span>centre</span>
      <LabelledField text="x">
        <SecondsField
          label="Default subtitle centre X (0 to 1)"
          value={effective.x}
          max={1}
          step={0.05}
          onCommit={(x) => commit({ x })}
        />
      </LabelledField>
      <LabelledField text="y">
        <SecondsField
          label="Default subtitle centre Y (0 to 1)"
          value={effective.y}
          max={1}
          step={0.05}
          onCommit={(y) => commit({ y })}
        />
      </LabelledField>
      <button
        type="button"
        aria-label="Reset default subtitle style"
        disabled={style === undefined || subtitleStylesEqual(style, DEFAULT_SUBTITLE_STYLE)}
        onClick={() => onCommit(DEFAULT_SUBTITLE_STYLE)}
      >
        Reset
      </button>
    </div>
  )
}

/**
 * The timeline's five sections (#300; Shapes since #683), each foldable to
 * its heading. Fixed ids: the sections are structural, not data.
 */
type TimelineSection = 'sequence' | 'audio' | 'overlays' | 'shapes' | 'text'

interface PasteSettingsDialogProps {
  /** The target row's accessible name (its `position` string). */
  name: string
  /** The groups both the copied set and the target hold, canonical order. */
  groups: readonly SettingsGroup[]
  onCancel: () => void
  onApply: (chosen: SettingsGroup[]) => void
}

/**
 * The paste checklist (#315): the ConfirmDialog idiom with a checkbox per
 * compatible settings group, everything checked by default, so a paste is
 * never a surprise overwrite — the user sees exactly what will change
 * before applying. No compatible group means the dialog says so instead of
 * presenting an empty checklist.
 */
function PasteSettingsDialog({ name, groups, onCancel, onApply }: PasteSettingsDialogProps) {
  const [chosen, setChosen] = useState<ReadonlySet<SettingsGroup>>(() => new Set(groups))
  const cancelRef = useRef<HTMLButtonElement>(null)
  const headingId = useId()

  useEffect(() => {
    // Focus starts on the safe action; Escape cancels from anywhere — the
    // ConfirmDialog rules.
    cancelRef.current?.focus()
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="dialog paste-settings-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={headingId}>Paste settings onto {name}?</h3>
        <div className="dialog-body">
          {groups.length === 0 ? (
            <p>None of the copied settings apply to this element.</p>
          ) : (
            <>
              <p>Only the checked settings are applied, as one undoable edit.</p>
              <div className="paste-settings-groups">
                {SETTINGS_GROUPS.filter(({ id }) => groups.includes(id)).map(({ id, label }) => (
                  <label key={id}>
                    <input
                      type="checkbox"
                      checked={chosen.has(id)}
                      onChange={(event) => {
                        const next = new Set(chosen)
                        if (event.target.checked) next.add(id)
                        else next.delete(id)
                        setChosen(next)
                      }}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="dialog-actions">
          <button type="button" ref={cancelRef} onClick={onCancel}>
            Cancel
          </button>
          {groups.length > 0 && (
            <button
              type="button"
              disabled={chosen.size === 0}
              onClick={() => onApply(groups.filter((group) => chosen.has(group)))}
            >
              Apply
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** One row Paste settings to all… (#1058) can paste onto. */
interface PasteTargetRow {
  kind: SettingsElementKind
  id: string
  /** The section heading it sits under, as the timeline titles it. */
  section: string
  /** What the dialog calls it: its number in its section and its name. */
  label: string
  /** The copied groups this row can hold (`compatibleSettingsGroups`). */
  groups: SettingsGroup[]
}

/**
 * Every row on the timeline that holds at least one of the copied groups,
 * in timeline order, section by section — the rows Paste settings to all…
 * (#1058) offers. A row holding none of them (a slate, or a still under an
 * Audio-only copy) is left out, exactly as its own ⋯ offers no paste.
 */
function pasteTargetRows(timeline: TimelineState, copied: CopiedSettings): PasteTargetRow[] {
  const rows: PasteTargetRow[] = []
  const add = (
    kind: SettingsElementKind,
    section: string,
    elements: readonly SettingsElement[],
    name: (element: SettingsElement) => string,
  ) => {
    elements.forEach((element, index) => {
      const groups = compatibleSettingsGroups(copied, kind, element)
      if (groups.length > 0) {
        rows.push({ kind, id: element.id, section, label: `${index + 1}. ${name(element)}`, groups })
      }
    })
  }
  add('entry', 'Sequence', timeline.entries, (element) => (element as TimelineEntry).name)
  add('audio-track', 'Audio', audioTracksOf(timeline), (element) => (element as AudioTrack).name)
  add('video-overlay', 'Overlays', videoOverlaysOf(timeline), (element) => (element as VideoOverlay).name)
  add('shape-group', 'Shapes', shapeGroupsOf(timeline), (element) => shapeGroupName(element as ShapeGroup))
  add('text', 'Text', textsOf(timeline), (element) => (element as TextOverlay).content.split('\n')[0])
  return rows
}

interface PasteSettingsToAllDialogProps {
  /** The groups the copied set holds, canonical order. */
  groups: readonly SettingsGroup[]
  /** Every row that holds at least one of them, timeline order. */
  rows: readonly PasteTargetRow[]
  onCancel: () => void
  onApply: (chosen: SettingsGroup[], targets: { kind: SettingsElementKind; id: string }[]) => void
}

/**
 * Paste settings to all… (#1058, from the approved #1057): Paste settings'
 * checklist of groups, plus a checklist of rows, so one copied set reaches
 * every row the user picks as one undoable edit. Every group and every row
 * starts checked. A row that holds none of the checked groups is greyed and
 * left out — a group unchecked can leave a row nothing to receive. The rows
 * scroll inside the dialog's body (#948), so Paste stays on screen however
 * long the timeline is.
 */
function PasteSettingsToAllDialog({ groups, rows, onCancel, onApply }: PasteSettingsToAllDialogProps) {
  const [chosen, setChosen] = useState<ReadonlySet<SettingsGroup>>(() => new Set(groups))
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(rows.map((row) => row.id)))
  const cancelRef = useRef<HTMLButtonElement>(null)
  const headingId = useId()

  useEffect(() => {
    // The ConfirmDialog rules, as Paste settings follows them.
    cancelRef.current?.focus()
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  const receives = (row: PasteTargetRow) => row.groups.some((group) => chosen.has(group))
  const targets = rows.filter((row) => receives(row) && picked.has(row.id))
  const sections = [...new Set(rows.map((row) => row.section))]
  const toggle = <T,>(set: ReadonlySet<T>, item: T, on: boolean): Set<T> => {
    const next = new Set(set)
    if (on) next.add(item)
    else next.delete(item)
    return next
  }

  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="dialog paste-settings-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={headingId}>Paste settings to all?</h3>
        <div className="dialog-body">
          <p>The checked settings go onto every checked row, as one undoable edit.</p>
          <fieldset className="paste-settings-groups">
            <legend>Settings</legend>
            {SETTINGS_GROUPS.filter(({ id }) => groups.includes(id)).map(({ id, label }) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={chosen.has(id)}
                  onChange={(event) => setChosen(toggle(chosen, id, event.target.checked))}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset className="paste-settings-groups paste-settings-rows">
            <legend>Rows</legend>
            <div className="paste-settings-select">
              <button type="button" onClick={() => setPicked(new Set(rows.map((row) => row.id)))}>
                Select all
              </button>
              <button type="button" onClick={() => setPicked(new Set())}>
                Select none
              </button>
            </div>
            {sections.map((section) => (
              <div key={section} role="group" aria-label={section} className="paste-settings-section">
                <span className="paste-settings-section-title" aria-hidden="true">
                  {section}
                </span>
                {rows
                  .filter((row) => row.section === section)
                  .map((row) => (
                    <label key={row.id}>
                      <input
                        type="checkbox"
                        disabled={!receives(row)}
                        checked={receives(row) && picked.has(row.id)}
                        onChange={(event) => setPicked(toggle(picked, row.id, event.target.checked))}
                      />
                      <span className="paste-settings-row-label">{row.label}</span>
                    </label>
                  ))}
              </div>
            ))}
          </fieldset>
        </div>
        <div className="dialog-actions">
          <button type="button" ref={cancelRef} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            disabled={chosen.size === 0 || targets.length === 0}
            onClick={() =>
              onApply(
                groups.filter((group) => chosen.has(group)),
                targets.map(({ kind, id }) => ({ kind, id })),
              )
            }
          >
            Paste
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Which sections the timeline currently renders — a lane without elements is
 * not rendered, so it has nothing to fold. Both the fold-state pruning and
 * the timeline-wide Collapse all read this, so folding can only ever apply
 * to a section the user can actually see.
 */
function renderedSectionsOf(timeline: TimelineState): ReadonlySet<TimelineSection> {
  const rendered = new Set<TimelineSection>()
  if (timeline.entries.length > 0) rendered.add('sequence')
  if (audioTracksOf(timeline).length > 0) rendered.add('audio')
  if (videoOverlaysOf(timeline).length > 0) rendered.add('overlays')
  if (shapeGroupsOf(timeline).length > 0) rendered.add('shapes')
  if (textsOf(timeline).length > 0) rendered.add('text')
  return rendered
}

/** A row's main line (#1139): its coverage strip and the line with its name. */
const ROW_MAIN_LINE =
  '.timeline-entry-main, .audio-track-main, .video-overlay-main, .shape-group-main, .text-overlay-main, .audio-track-strip'
/** What on a row's main line keeps its own click, so it does not select the row (#1139). */
const ROW_CONTROLS = 'button, input, select, textarea, a[href], label, [role="menu"], [role="menuitem"], [role="dialog"]'
/** Where an Escape belongs to something else, so it does not clear the selection (#1139). */
const ESCAPE_OWNERS = 'input, select, textarea, [role="menu"], [role="menuitem"], [role="dialog"], [role="listbox"]'

const NO_INSPECTOR_GROUPS: Readonly<Record<string, boolean>> = {}

/**
 * Each element kind's name in the Inspector's heading (#1140), the words
 * the graphical Timeline's blocks use (`BLOCK_KIND_LABELS`), capitalised.
 */
function inspectedKindLabel(entry: TimelineEntry): string {
  if (isGapEntry(entry)) return 'Gap'
  if (isSlateEntry(entry)) return 'Color slate'
  if (isStillEntry(entry)) return 'Still'
  return 'Video clip'
}

export function Timeline({
  timeline,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onMatchLevels,
  onMoveEntry,
  onDuplicate,
  onRenameElement,
  selection = null,
  onSelect,
  selections: selectionsProp,
  onSelectMany,
  variant = 'list',
  onOpenProperties,
  inspectorGroups = NO_INSPECTOR_GROUPS,
  onSetInspectorGroup,
  visualEditors = false,
  onSetCanvasPreset,
  onPasteSettings,
  onPasteSettingsToMany,
  onPasteSettingsToEach,
  savedStyles = [],
  onSaveStyle,
  onRemoveEntry,
  onTrimEntry,
  onSplitEntry,
  onCutRange,
  onSplitElement,
  onCutElement,
  stepSeconds = DEFAULT_SETTINGS.stepSeconds,
  largeStepSeconds = DEFAULT_SETTINGS.largeStepSeconds,
  onPausePreview,
  onSetStillDuration,
  onAddSlate,
  onAddGap,
  onSetSlateColor,
  onSetTransition,
  onRemoveTransition,
  onSetTransitionEverywhere,
  onSetSequenceFade,
  onRemoveSequenceFade,
  onSetSequenceFadeSound,
  onAddZoom,
  onUpdateZoom,
  onRemoveZoom,
  onAddRemap,
  onUpdateRemap,
  onRemoveRemap,
  onAddPictureEffect,
  onUpdatePictureEffect,
  onRemovePictureEffect,
  onAddText,
  subtitleStyle,
  onSetSubtitleStyle,
  onImportSubtitles,
  onUpdateText,
  onRemoveText,
  onAddShapeGroup,
  onUpdateShapeGroup,
  onRemoveShapeGroup,
  onAddProgressBar,
  onChangeProgressBar,
  onRemoveProgressBar,
  onPlaceElements,
  addMenuRegistry = addMenuContributions,
  frameSize = { width: 1920, height: 1080 },
  onUpdateVideoOverlay,
  onRemoveVideoOverlay,
  onRemoveAudioTrack,
  onRetimeAudioTrack,
  onTrimAudioTrack,
  onEndAudioTrackWithVideo,
  onFitPhotosToAudioTrack,
  onRepeatAudioTrackToEnd,
  onSetEntryVolume,
  onSetEntryMuted,
  onSetCleanUp,
  onSetEntryFades,
  onSetEntryColor,
  onSetVideoOverlayColor,
  onSetEntryOrientation,
  onSetVideoOverlayOrientation,
  onSetEntryCrop,
  onSetEntryRedactions,
  onSetEntrySpotlights,
  onSetVideoOverlayCrop,
  onSetVideoOverlayRedactions,
  onSetVideoOverlaySpotlights,
  onSetVideoOverlayMask,
  onSetVideoOverlayBorder,
  onSetVideoOverlayShadow,
  onAddVideoOverlayZoom,
  onUpdateVideoOverlayZoom,
  onRemoveVideoOverlayZoom,
  onAddVideoOverlayRemap,
  onAddVideoOverlayMove,
  onUpdateVideoOverlayMove,
  onRemoveVideoOverlayMove,
  onAddVideoOverlayPictureEffect,
  onUpdateVideoOverlayPictureEffect,
  onRemoveVideoOverlayPictureEffect,
  onUpdateVideoOverlayRemap,
  onRemoveVideoOverlayRemap,
  onSetEntryBackgroundFill,
  onSetAudioTrackVolume,
  onSetAudioTrackFades,
  onSetAudioTrackDuck,
  onAddAudioTrackVolumeChange,
  onUpdateAudioTrackVolumeChange,
  onRemoveAudioTrackVolumeChange,
  onAddEntryVolumeChange,
  onUpdateEntryVolumeChange,
  onRemoveEntryVolumeChange,
  onAddVideoOverlayVolumeChange,
  onUpdateVideoOverlayVolumeChange,
  onRemoveVideoOverlayVolumeChange,
}: TimelineProps) {
  const { entries } = timeline
  // The transition picker's options live in the registry (#199), which an
  // enabled plugin changes at runtime — subscribe so the select re-renders.
  useSyncExternalStore(transitionRegistry.subscribe, () => transitionRegistry.version)
  const transitionOptions = transitionRegistry.list()
  // + Effect ▾'s picture effects (#862) are the registry's too: enabling or
  // disabling the Visual effects plugin adds or removes its items, and a
  // row's name turns "(unavailable)" or back.
  useSyncExternalStore(pictureEffectRegistry.subscribe, () => pictureEffectRegistry.version)
  // The rows' "plays 6.01s of 6.01s" summaries follow Settings › Time
  // fields as the boxes beside them do (#849): `plays 0:06.010 of 0:06.010`
  // on minutes and seconds, today's text byte for byte on seconds.
  const timeFormat = useTimeFormat()
  const summaryTime = (seconds: number) =>
    timeFormat === 'minutes' ? formatMinutesField(seconds) : `${formatSeconds(seconds)}s`
  const transitions = boundaryTransitions(timeline)
  const audioTracks = audioTracksOf(timeline)
  const texts = textsOf(timeline)
  const shapeGroups = shapeGroupsOf(timeline)
  const videoOverlays = videoOverlaysOf(timeline)
  // The lane's visual scale is the video sequence duration — what preview
  // and export actually cover (#180, the customer's ask in #170). An item
  // running past the sequence end (an audio track's silent tail, a late
  // overlay or text) renders clamped to the end; one entirely past it (it
  // never plays) renders as a zero-width bar. With no sequence entries
  // nothing plays at all, so every bar is empty — the rows themselves stay.
  const laneSpan = totalDuration(timeline)
  const laneBar = (offset: number, length: number) => {
    const start = Math.min(Math.max(offset, 0), laneSpan)
    const end = Math.min(Math.max(offset + length, start), laneSpan)
    if (laneSpan <= 0 || end <= start) {
      // Zero-width means invisible: the bar's 2px minimum exists to keep
      // tiny playing items visible, and must not resurrect items that
      // never play.
      return { left: '0%', width: '0%', minWidth: 0 }
    }
    return {
      left: `${(start / laneSpan) * 100}%`,
      width: `${((end - start) / laneSpan) * 100}%`,
    }
  }
  // Where each entry's output interval begins (#180): the bar counterpart
  // of playback.ts's entryStartTime, off the already-normalized boundary
  // transitions — each overlap pulls the next entry's start earlier.
  const remaps = remapsOf(timeline)
  const entryStarts: number[] = []
  {
    let start = 0
    for (let index = 0; index < entries.length; index++) {
      entryStarts.push(start)
      start += entryOutputDuration(entries[index], remaps) - (transitions[index]?.duration ?? 0)
    }
  }

  // Removing an item asks first (#178): a mis-click must not silently cost
  // an edit. Only item removals confirm — sequence entries, audio tracks,
  // text overlays, overlay video layers; removing an *effect* (a zoom, a
  // remap, a transition) stays immediate, since re-adding one is cheap.
  // `name` heads the dialog; `consequence` says what goes with the item;
  // `action` fires the removal callback on confirm.
  // The subtitle import's hidden picker (#249), clicked by Add ▾'s
  // subtitle item (#418) — the same idiom as the media library's clip input.
  const subtitleInputRef = useRef<HTMLInputElement | null>(null)
  // Whether the "Subtitle style ▸" disclosure is open (#418). Session UI
  // state, like `collapsed` below: it is a view of the project's default
  // style, not part of it. Closed to begin with, because the style is
  // something you adjust after seeing imported cues, not before — and an
  // import opens it, which is where the state is set.
  const [subtitleStyleOpen, setSubtitleStyleOpen] = useState(false)
  /**
   * Add ▾'s items (#418). Each says only what it adds: the menu is named
   * for adding, so an item that repeated the word ("Add color slate") would
   * read "Add · Add color slate" — the same reasoning #416 applied to a
   * row's ⋯. None carries a disabled rule, because none of the three
   * buttons had one: all three add something that needs no imported media.
   */
  // Add ▾'s plugin items (#860) re-read the registry when a plugin arrives
  // or leaves. The open one is held by id, so a plugin disabled while its
  // dialog is open closes the dialog rather than leaving it orphaned.
  useSyncExternalStore(addMenuRegistry.subscribe, () => addMenuRegistry.version)
  const [openContributionId, setOpenContribution] = useState<string | null>(null)
  const openContribution =
    openContributionId === null || onPlaceElements === undefined
      ? undefined
      : addMenuRegistry.find(openContributionId)
  // Forget a dialog whose item has left, so re-enabling the plugin later
  // does not reopen it unasked.
  useEffect(() => {
    if (openContributionId !== null && openContribution === undefined) setOpenContribution(null)
  }, [openContributionId, openContribution])
  const addItems: MenuItem[] = [
    { kind: 'action', label: 'Color slate', onSelect: onAddSlate },
    ...(onAddGap === undefined
      ? []
      : [
          {
            kind: 'action',
            label: 'Gap',
            title: `Insert a ${DEFAULT_GAP_DURATION}-second gap in the sequence at the playhead`,
            onSelect: onAddGap,
          } as MenuItem,
        ]),
    { kind: 'action', label: 'Text overlay', onSelect: onAddText },
    ...(onAddShapeGroup === undefined
      ? []
      : [{ kind: 'action', label: 'Shape group', onSelect: onAddShapeGroup } as MenuItem]),
    // The progress bar (#1293): a project holds at most one (#1237), so
    // the item is greyed out while it has one, and its title says where
    // the bar is edited instead.
    ...(onAddProgressBar === undefined
      ? []
      : [
          {
            kind: 'action',
            label: 'Progress bar',
            disabled: timeline.progressBar !== undefined,
            title:
              timeline.progressBar !== undefined
                ? 'This project already has a progress bar: change or remove it in its row under the header'
                : 'Add a bar along the bottom of the video that fills as it plays, with a gap at each chapter marker',
            onSelect: onAddProgressBar,
          } as MenuItem,
        ]),
    {
      kind: 'action',
      label: 'Subtitles from .srt file…',
      onSelect: () => subtitleInputRef.current?.click(),
    },
    // Plugins' items (#860), after the core five, in registration order.
    ...(onPlaceElements === undefined
      ? []
      : addMenuRegistry.list().map(
          (contribution): MenuItem => ({
            kind: 'action',
            label: contribution.label,
            onSelect: () => setOpenContribution(contribution.id),
          }),
        )),
  ]
  // Collapsed rows (#299): session UI state only — a set of element ids,
  // never part of the project model, the autosave snapshot, or the undo
  // history (collapsing is not an edit). A collapsed row keeps its coverage
  // strip and main line and renders none of its control blocks. Ids of
  // elements no longer on the timeline are pruned after each timeline
  // change, so an element brought back by undo comes back expanded.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set<string>())
  const isCollapsed = (id: string) => collapsed.has(id)
  const toggleCollapsed = (id: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const allElementIds = () => [
    ...entries.map((entry) => entry.id),
    ...audioTracks.map((track) => track.id),
    ...videoOverlays.map((overlay) => overlay.id),
    ...shapeGroups.map((group) => group.id),
    ...texts.map((text) => text.id),
  ]
  // Open "Picture" disclosures (#420, from the approved redesign #401 /
  // feedback #395): the same shape of session UI state as `collapsed`
  // above — a set of element ids, pruned with it, never an edit — but
  // inverted, because a picture group starts closed. An expanded row showed
  // every picture treatment at once: ten to fifteen fields between the
  // timing the user opened the row for and the effects below it. They are
  // one disclosure now, in the `.timeline-disclosure` idiom #418 introduced
  // for "Subtitle style".
  const [pictureOpen, setPictureOpen] = useState<ReadonlySet<string>>(() => new Set<string>())
  const isPictureOpen = (id: string) => pictureOpen.has(id)
  const togglePictureOpen = (id: string) =>
    setPictureOpen((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  useEffect(() => {
    // The timeline reference changes on every committed edit (and never
    // otherwise), which is exactly when an element can have disappeared.
    const live = new Set([
      ...timeline.entries.map((entry) => entry.id),
      ...audioTracksOf(timeline).map((track) => track.id),
      ...videoOverlaysOf(timeline).map((overlay) => overlay.id),
      ...shapeGroupsOf(timeline).map((group) => group.id),
      ...textsOf(timeline).map((text) => text.id),
    ])
    setCollapsed((previous) => {
      const next = new Set([...previous].filter((id) => live.has(id)))
      return next.size === previous.size ? previous : next
    })
    // Picture disclosures are pruned with the collapse set and for the same
    // reason: an element brought back by undo comes back in its default
    // state, which for a picture group is closed.
    setPictureOpen((previous) => {
      const next = new Set([...previous].filter((id) => live.has(id)))
      return next.size === previous.size ? previous : next
    })
  }, [timeline])
  // The selection (#1139). A row is selected by a click on its main line
  // (the coverage strip and the line with its name) that lands on no
  // control, so ▾, the name's double-click rename, ↑ ↓ ✕ and ⋯ do what
  // they did. Opening one of the row's visual editors (Adjust visually…,
  // Draw shapes…) selects it too: that is editing the element on a picture
  // of the Preview's frame.
  const timelineRootRef = useRef<HTMLElement>(null)
  const selectedId = selection?.id ?? null
  const selections = selectionsProp ?? (selection === null ? [] : [selection])
  const selectedIds = new Set(selections.map((each) => each.id))
  // The id this list selected itself, so the effect below scrolls only for
  // a selection made elsewhere: the row clicked here is already in view.
  const selectedHere = useRef<string | null>(null)
  const rowClass = (base: string, id: string) =>
    selectedIds.has(id) ? `${base} timeline-row-selected` : base
  const selectRow = (kind: SettingsElementKind, id: string) => (event: MouseEvent<HTMLLIElement>) => {
    if (onSelect === undefined || !(event.target instanceof Element)) return
    const row = event.currentTarget
    const adjust = event.target.closest('.timeline-adjust-button')
    if (adjust !== null) {
      // Opening, not closing: the toggle still reads its state before the click.
      if (row.contains(adjust) && adjust.getAttribute('aria-expanded') !== 'true') {
        markSelectedHere(id)
        onSelect({ kind, id })
      }
      return
    }
    const main = event.target.closest(ROW_MAIN_LINE)
    if (main === null || main.parentElement !== row) return
    if (event.target.closest(ROW_CONTROLS) !== null) return
    // Ctrl/Cmd-click toggles the row, Shift-click ranges over its section
    // from the anchor (#1145); a plain click selects it alone.
    if (onSelectMany !== undefined && (event.ctrlKey || event.metaKey || event.shiftKey)) {
      const next =
        event.ctrlKey || event.metaKey
          ? toggledSelection(selections, { kind, id })
          : rangeSelection(selections, sectionOrder(kind), { kind, id })
      markSelectedHere(anchorOf(next)?.id ?? null)
      onSelectMany(next)
    } else {
      markSelectedHere(id)
      onSelect({ kind, id })
    }
  }
  // Records the anchor a click here leaves, so the effect below does not
  // scroll to it. That is the anchor, not always the clicked row: a
  // Shift-click keeps the anchor, and a Ctrl/Cmd-click on the anchor hands
  // it to the element added before it. When the anchor does not change,
  // the effect does not run to consume the mark, so none is left: a stale
  // mark would stop the list scrolling to that row when the Timeline
  // selects it later (#1202's review).
  const markSelectedHere = (anchorId: string | null) => {
    selectedHere.current = anchorId === selectedId ? null : anchorId
  }
  // The run a Shift-click ranges over (#1145): the rows of one section, in
  // the order the list shows them.
  const sectionOrder = (kind: SettingsElementKind): Selections => {
    const ids =
      kind === 'entry'
        ? entries.map((each) => each.id)
        : kind === 'audio-track'
          ? audioTracks.map((each) => each.id)
          : kind === 'video-overlay'
            ? videoOverlays.map((each) => each.id)
            : kind === 'shape-group'
              ? shapeGroups.map((each) => each.id)
              : texts.map((each) => each.id)
    return ids.map((id) => ({ kind, id }))
  }
  // A Shift-press on a row's main line would extend the page's text
  // selection across the rows; the click that follows selects rows instead.
  const keepTextSelection = (event: MouseEvent<HTMLLIElement>) => {
    if (onSelectMany === undefined || !event.shiftKey || !(event.target instanceof Element)) return
    const main = event.target.closest(ROW_MAIN_LINE)
    if (main === null || main.parentElement !== event.currentTarget) return
    if (event.target.closest(ROW_CONTROLS) !== null) return
    event.preventDefault()
  }
  // Escape with the focus in the list clears the selection, unless it was
  // meant for something inside: a field, a menu or a dialog has its own
  // Escape, and a key already handled is left alone. One Escape does one
  // thing: one that clears the selection stops here, so it does not also
  // leave a library clip's preview (#403), whose Escape listens on the
  // window.
  const handleTimelineKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented || selection === null || onSelect === undefined) return
    if (event.target instanceof Element && event.target.closest(ESCAPE_OWNERS) !== null) return
    event.preventDefault()
    event.stopPropagation()
    onSelect(null)
  }
  useEffect(() => {
    if (selectedId === null) return
    const own = selectedHere.current === selectedId
    selectedHere.current = null
    if (own) return
    const rows = timelineRootRef.current?.querySelectorAll<HTMLElement>('[data-selection-id]') ?? []
    const row = Array.from(rows).find((each) => each.dataset.selectionId === selectedId)
    // `?.` for jsdom, which has no scrollIntoView.
    row?.scrollIntoView?.({ block: 'nearest' })
  }, [selectedId])

  /** The row's collapse/expand toggle (#299): first item of its main line. */
  const collapseToggle = (id: string, position: string) => (
    <button
      type="button"
      className="timeline-collapse-toggle"
      aria-expanded={!isCollapsed(id)}
      aria-label={`${isCollapsed(id) ? 'Expand' : 'Collapse'} ${position}`}
      title={isCollapsed(id) ? 'Expand' : 'Collapse'}
      onClick={() => toggleCollapsed(id)}
    >
      {isCollapsed(id) ? '▸' : '▾'}
    </button>
  )
  /**
   * The picture treatments of one row (#420, from the approved redesign
   * #401 / feedback #395), behind one disclosure: Look/color (#192, #233),
   * orientation (#232), crop (#255), then the one treatment that belongs to
   * the row's kind — a shape mask on an overlay (#266), a background fill
   * on a sequence entry (#259). Timing and Audio stay open above it,
   * because those are what a row is usually expanded for; these are the
   * ten-to-fifteen fields that were in the way.
   *
   * Closed by default and remembered per row for the session, in the
   * `.timeline-disclosure` shape #418 introduced: a `<button
   * aria-expanded>` whose ▸/▾ marker is decorative, since `aria-expanded`
   * is the state assistive tech reads.
   *
   * The summary says which groups are applied, so a closed disclosure still
   * tells you something is on the row. "Applied" is each group's own
   * stored-key-free identity — exactly the condition its Reset button is
   * disabled under, since the reducer normalizes an identity edit back to
   * absent. It sits *outside* the button: the button's visible label is
   * then exactly "Picture", which its accessible name contains (Label in
   * Name, WCAG 2.5.3), and `aria-describedby` still hands the list to a
   * screen reader on focus.
   */
  /**
   * The Crop group's controls (#255) plus, where the Visual editors setting
   * allows (#413), the `Adjust visually…` toggle and the panel it opens
   * (#423). One builder for both wearers: an entry and a video overlay carry
   * the same source description under the same names, so the editor takes
   * either (`CropSubject`) and only the commit differs.
   */
  const cropGroupControls = (
    key: string,
    subject: CropSubject,
    position: string,
    commit: (crop: Crop) => void,
  ) => {
    const editing = editingCropKey === key
    return (
      <>
        <CropControls
          position={position}
          crop={subject.crop}
          onCommit={commit}
          {...(visualEditors
            ? {
                adjust: (
                  // A toggle, so the same button closes what it opened —
                  // the zoom's rule (#413).
                  <button
                    type="button"
                    className="timeline-adjust-button"
                    aria-label={`Adjust the crop of ${position} visually`}
                    aria-expanded={editing}
                    title="Drag the kept region on a still of the source"
                    onClick={() => setEditingCropKey(editing ? null : key)}
                  >
                    Adjust visually…
                  </button>
                ),
              }
            : {})}
        />
        {visualEditors && editing && (
          <CropEditor subject={subject} position={position} onCommit={commit} onClose={() => setEditingCropKey(null)} />
        )}
      </>
    )
  }
  /**
   * The progress bar's row (#1293): the project's one bar (#1292), under
   * the header with the project-level controls, since it belongs to no
   * section. Position, thickness, colour, the track's colour and opacity
   * (0% is a transparent track), Chapter ticks while the project has
   * markers, and ✕. Each field commits one `progress-bar-changed`, one
   * Undo step; the reducer clamps the thickness and the field shows what
   * it kept.
   */
  const progressBarRow = () => {
    const bar = timeline.progressBar
    if (bar === undefined || onChangeProgressBar === undefined || onRemoveProgressBar === undefined) return null
    // Tenths of a percent: the thinnest bar is 0.5%.
    const thicknessPercent = Math.round(bar.thickness * 1000) / 10
    return (
      <div className="timeline-progress-bar" data-testid="timeline-progress-bar">
        <span className="timeline-progress-bar-name">Progress bar</span>
        <LabelledField text="Position">
          <select
            aria-label="Progress bar position"
            value={bar.position}
            onChange={(event) => onChangeProgressBar({ position: event.target.value as ProgressBarPosition })}
          >
            <option value="bottom">Bottom</option>
            <option value="top">Top</option>
          </select>
        </LabelledField>
        <LabelledField text="Thickness">
          <SecondsField
            label="Progress bar thickness (percent of frame height)"
            value={thicknessPercent}
            min={MIN_PROGRESS_BAR_THICKNESS * 100}
            max={MAX_PROGRESS_BAR_THICKNESS * 100}
            step={0.5}
            onCommit={(percent) => onChangeProgressBar({ thickness: percent / 100 })}
            unit="%"
          />
        </LabelledField>
        <LabelledField text="Colour">
          <input
            type="color"
            aria-label="Progress bar colour"
            title="The filled part of the bar"
            value={bar.color}
            onChange={(event) => onChangeProgressBar({ color: event.target.value })}
          />
        </LabelledField>
        {/* A colour and its opacity are one item (#683), so a narrow row
            never strands the opacity away from its swatch. */}
        <LabelledField text="Track">
          <input
            type="color"
            aria-label="Progress bar track colour"
            title="The part of the bar still to fill"
            value={bar.trackColor}
            onChange={(event) => onChangeProgressBar({ trackColor: event.target.value })}
          />
          <SecondsField
            label="Progress bar track opacity (percent)"
            value={Math.round(bar.trackOpacity * 100)}
            max={100}
            step={5}
            onCommit={(percent) => onChangeProgressBar({ trackOpacity: percent / 100 })}
            unit="%"
          />
        </LabelledField>
        {/* Ticks are gaps at chapter markers, so the box is offered only
            while there are markers to cut them at (#1293). */}
        {markersOf(timeline).length > 0 && (
          <label
            className="timeline-mute timeline-progress-bar-ticks"
            title="Cut a small gap in the bar at each chapter marker"
          >
            <input
              type="checkbox"
              aria-label="Progress bar chapter ticks"
              checked={bar.chapterTicks}
              onChange={(event) => onChangeProgressBar({ chapterTicks: event.target.checked })}
            />
            Chapter ticks
          </label>
        )}
        <button type="button" aria-label="Remove progress bar" title="Remove the progress bar" onClick={onRemoveProgressBar}>
          ✕
        </button>
      </div>
    )
  }
  /**
   * The sequence's end fades (#1233, from the approved #1081): **+ Fade in
   * from black** above the first entry and **+ Fade out to black** below
   * the last, in **+ Transition**'s idiom, since a fade is the sequence's
   * one boundary with a single side. Once added, a fade shows its length
   * in seconds, bounded by `sequenceFadeRoom` as the reducer clamps it
   * (its end entry, and the sequence), a **With sound** checkbox (#1234)
   * that fades the whole mix with the picture, unticked by default, and a
   * ✕. Each is one Undo step, through #1232's and #1234's actions. Outside
   * the rows, so a collapsed first or last entry still shows its fade.
   */
  const sequenceFadeControl = (end: SequenceFadeEnd) => {
    if (onSetSequenceFade === undefined || onRemoveSequenceFade === undefined) return null
    const name = end === 'in' ? 'Fade in from black' : 'Fade out to black'
    const fade = sequenceFadeOf(timeline, end)
    return (
      <div
        className={`timeline-sequence-fade timeline-sequence-fade-${end}`}
        data-testid={`timeline-sequence-fade-${end}`}
      >
        {fade === undefined ? (
          <button
            type="button"
            className="timeline-sequence-fade-add"
            title={
              end === 'in'
                ? 'Start the video from black: the picture rises to full over the fade\'s length'
                : 'End the video on black: the picture falls to black over the fade\'s length'
            }
            onClick={() => onSetSequenceFade(end, DEFAULT_SEQUENCE_FADE_DURATION)}
          >
            + {name}
          </button>
        ) : (
          <>
            <span>{name}</span>
            <SecondsField
              label={`${name} duration in seconds`}
              value={fade.duration}
              max={sequenceFadeRoom(timeline, end)}
              onCommit={(duration) => onSetSequenceFade(end, duration)}
              unit="s"
            />
            {onSetSequenceFadeSound !== undefined && (
              <label
                className="timeline-mute timeline-sequence-fade-sound"
                title={
                  end === 'in'
                    ? 'Fade the sound in with the picture: from silence at the start to its own level'
                    : 'Fade the sound out with the picture: from its own level to silence at the end'
                }
              >
                <input
                  type="checkbox"
                  aria-label={`${name} with sound`}
                  checked={fade.withSound === true}
                  onChange={(event) => onSetSequenceFadeSound(end, event.target.checked)}
                />
                With sound
              </label>
            )}
            <button
              type="button"
              aria-label={`Remove ${name.toLowerCase()}`}
              onClick={() => onRemoveSequenceFade(end)}
            >
              ✕
            </button>
          </>
        )}
      </div>
    )
  }
  /** *Clean up voice* on one element's row (#1418), beside its Volume. */
  const cleanUpFields = (
    kind: 'entry' | 'audio-track' | 'video-overlay',
    { id, cleanUpHz }: { id: string; cleanUpHz?: MainsHz },
    position: string,
  ) =>
    onSetCleanUp !== undefined && (
      <CleanUpFields
        of={position}
        reading={cleanUpHz === undefined ? { on: false } : { on: true, mains: cleanUpHz }}
        onSwitch={(on) => onSetCleanUp(kind, id, on ? localMainsHz() : undefined)}
        onSetMains={(mains) => onSetCleanUp(kind, id, mains)}
      />
    )

  // The Inspector's collapsible groups (#1140). In the list a group is its
  // controls and nothing more, so a row renders exactly what it did. In the
  // Inspector it is a disclosure headed by its name, in the idiom of the
  // row's Picture ▸ (#420), and open or closed as the user last left that
  // group for that kind of element this session (App holds it, so closing
  // and reopening the panel keeps it). By default a group is open, except
  // Picture, which starts closed for the reason it does in a row.
  const inspectorGroup = (
    // `several`: the Inspector with several elements selected (#1145, step 5).
    kind: SettingsElementKind | 'several',
    name: string,
    controls: ReactNode,
    { summary = '', initiallyOpen = true }: { summary?: string; initiallyOpen?: boolean } = {},
  ) => {
    if (variant !== 'inspector') return controls
    const key = `${kind}:${name}`
    const open = inspectorGroups[key] ?? initiallyOpen
    return (
      <div className="inspector-group" role="group" aria-label={name}>
        <div className="timeline-picture-summary">
          <button
            type="button"
            className="timeline-disclosure"
            aria-expanded={open}
            onClick={() => onSetInspectorGroup?.(key, !open)}
          >
            <span aria-hidden="true">{open ? '▾' : '▸'}</span> {name}
          </button>
          {summary !== '' && <span className="timeline-picture-applied">· {summary}</span>}
        </div>
        {open && <div className="inspector-group-body">{controls}</div>}
      </div>
    )
  }
  const pictureDisclosure = (
    id: string,
    position: string,
    groups: readonly { name: string; applied: boolean; controls: ReactNode }[],
    kind: SettingsElementKind,
  ) => {
    const applied = groups.filter((group) => group.applied).map((group) => group.name)
    // In the Inspector, Picture is one of its groups (#1140): the same
    // controls, under the group's own disclosure rather than a second one.
    if (variant === 'inspector') {
      return inspectorGroup(
        kind,
        'Picture',
        groups.map((group) => <Fragment key={group.name}>{group.controls}</Fragment>),
        { summary: applied.join(', '), initiallyOpen: false },
      )
    }
    const open = isPictureOpen(id)
    const appliedId = `picture-applied-${id}`
    return (
      <div className="timeline-picture">
        <div className="timeline-picture-summary">
          <button
            type="button"
            className="timeline-disclosure"
            aria-expanded={open}
            aria-label={`Picture of ${position}`}
            aria-describedby={applied.length > 0 ? appliedId : undefined}
            onClick={() => togglePictureOpen(id)}
          >
            <span aria-hidden="true">{open ? '▾' : '▸'}</span> Picture
          </button>
          {applied.length > 0 && (
            <span className="timeline-picture-applied" id={appliedId}>
              · {applied.join(', ')}
            </span>
          )}
        </div>
        {open && groups.map((group) => <Fragment key={group.name}>{group.controls}</Fragment>)}
      </div>
    )
  }
  // Folded sections (#300): the second level of the same view state. A
  // folded section shows only its heading row; unfolding brings its list
  // back with each element's own collapsed/expanded state untouched. Like
  // the element set, this never reaches the project model, autosave, or the
  // undo history, and a section that stops being rendered (its last element
  // removed) is dropped so it comes back unfolded if it is re-created.
  const [folded, setFolded] = useState<ReadonlySet<TimelineSection>>(
    () => new Set<TimelineSection>(),
  )
  const isFolded = (section: TimelineSection) => folded.has(section)
  const toggleFolded = (section: TimelineSection) =>
    setFolded((previous) => {
      const next = new Set(previous)
      if (next.has(section)) next.delete(section)
      else next.add(section)
      return next
    })
  useEffect(() => {
    const rendered = renderedSectionsOf(timeline)
    setFolded((previous) => {
      const next = new Set([...previous].filter((section) => rendered.has(section)))
      return next.size === previous.size ? previous : next
    })
  }, [timeline])
  /** Collapses or expands only the given elements, leaving the rest as they are. */
  const setElementsCollapsed = (ids: readonly string[], collapse: boolean) =>
    setCollapsed((previous) => {
      const next = new Set(previous)
      for (const id of ids) {
        if (collapse) next.add(id)
        else next.delete(id)
      }
      return next
    })
  /**
   * A section's heading row (#300): the lane title, its fold/unfold toggle,
   * and Collapse all / Expand all for just that section's elements.
   */
  const sectionHeading = (
    section: TimelineSection,
    title: string,
    headingClassName: string,
    elementIds: readonly string[],
  ) => (
    <div className="lane-heading-row">
      <button
        type="button"
        className="timeline-collapse-toggle"
        aria-expanded={!isFolded(section)}
        aria-label={`${isFolded(section) ? 'Expand' : 'Collapse'} ${title} section`}
        title={isFolded(section) ? 'Expand section' : 'Collapse section'}
        onClick={() => toggleFolded(section)}
      >
        {isFolded(section) ? '▸' : '▾'}
      </button>
      <h3 className={headingClassName}>{title}</h3>
      <button
        type="button"
        className="lane-heading-action"
        aria-label={`Collapse all ${title} elements`}
        onClick={() => setElementsCollapsed(elementIds, true)}
      >
        Collapse all
      </button>
      <button
        type="button"
        className="lane-heading-action"
        aria-label={`Expand all ${title} elements`}
        onClick={() => {
          // Expand all unfolds the section too (#360, from feedback #354):
          // on a folded section the heading row — this button included —
          // still shows, so expanding only the hidden elements looked like
          // the button did nothing. The timeline-wide Expand all already
          // behaved this way. Collapse all deliberately keeps folding
          // nothing: the customer's stated constraint.
          setFolded((previous) => {
            if (!previous.has(section)) return previous
            const next = new Set(previous)
            next.delete(section)
            return next
          })
          setElementsCollapsed(elementIds, false)
        }}
      >
        Expand all
      </button>
    </div>
  )
  // Inline rename (#405): which element's name is being edited, if any —
  // one at a time, since the field takes the name's place in its row. View
  // state only; the committed name is the reducer's.
  const [renaming, setRenaming] = useState<string | null>(null)
  // Which sequence entry's Trim window (#707) is open, if any: one at a
  // time, since it is a modal dialog. View state only; Apply is the one
  // edit it makes.
  const [trimmingId, setTrimmingId] = useState<string | null>(null)
  // Which entry's, overlay's or track's Split window (#825, #826) is open,
  // if any — the same rule.
  const [splittingId, setSplittingId] = useState<string | null>(null)
  // Which entry's, overlay's or track's Cut window (#827, #828) is open, if
  // any — the same rule.
  const [cuttingId, setCuttingId] = useState<string | null>(null)
  // The ripple's confirmation for a Cut window's Apply (#827, #824's): open
  // while it asks, holding the span and the one line it states.
  const [pendingEntryCut, setPendingEntryCut] = useState<{
    from: number
    to: number
    summary: string
  } | null>(null)
  /**
   * Cut…'s Apply (#827): the clamps become their span of sequence time, cut
   * out by Cut out marked range. When the cut would also move, shorten or
   * remove anything placed in sequence time, it asks first and says what,
   * with the counts from the ripple the reducer applies — the Frame ▾
   * item's own confirmation (#824).
   */
  const cutEntryPart = (entryId: string, clamps: CutClamps) => {
    setCuttingId(null)
    if (onCutRange === undefined) return
    if (entryCutRefusal(timeline, entryId, clamps) !== null) return
    const span = entryCutSpan(timeline, entryId, clamps)
    if (span === null) return
    const summary = rippleSummary(rangeCutRipple(timeline, span.from, span.to), span.to - span.from)
    if (summary !== null) setPendingEntryCut({ ...span, summary })
    else onCutRange(span.from, span.to)
  }
  // Match levels (#691): whether a run is measuring, and the last run's
  // report — a status line under the header, not a dialog (#395), until
  // dismissed or replaced by the next run's.
  const [matching, setMatching] = useState(false)
  const [matchReport, setMatchReport] = useState<string | null>(null)
  const matchLevels = () => {
    if (onMatchLevels === undefined || matching) return
    setMatching(true)
    onMatchLevels()
      .then((report) => setMatchReport(report))
      .catch(() => setMatchReport('Match levels could not measure the sound; no Volume was changed.'))
      .finally(() => setMatching(false))
  }
  const nameCell = (
    id: string,
    name: string,
    position: string,
    /** A shape group's own name can be cleared, back to the derived one (#687). */
    clearable = false,
  ) =>
    renaming === id ? (
      <NameField
        label={`New name for ${position}`}
        value={name}
        allowEmpty={clearable}
        onCommit={(next) => {
          setRenaming(null)
          if (next !== name) onRenameElement?.(id, next)
        }}
        onCancel={() => setRenaming(null)}
      />
    ) : (
      /* Double-clicking the name edits it. Since #419 that is the only
         gesture on the row itself: the ✎ that sat beside the name moved
         into the row's ⋯ menu, because renaming is infrequent and the
         plan's rule is frequent → visible. The double-click is why it
         could move without costing anyone a click. */
      <span
        className="clip-name timeline-name"
        title={name}
        onDoubleClick={onRenameElement === undefined ? undefined : () => setRenaming(id)}
      >
        {name}
      </span>
    )
  // Which zoom's visual editor (#413) is open, if any — one at a time, since
  // each renders a still of the frame. View state only.
  const [editingZoomId, setEditingZoomId] = useState<string | null>(null)
  // Which overlay's placement editor is open (#422) — session UI, like the
  // zoom's above and the collapse set (#299): never part of the project
  // model, the autosave snapshot, or the undo history.
  const [editingOverlayId, setEditingOverlayId] = useState<string | null>(null)
  // Which element's crop editor is open (#423), as `entry:<id>` or
  // `overlay:<id>` — session UI like the two above. Prefixed because an
  // entry and an overlay are separate id spaces, and one editor is open at a
  // time because each renders a still of its own source.
  const [editingCropKey, setEditingCropKey] = useState<string | null>(null)
  // Which text overlay's placement editor is open (#424) — session UI like
  // the three above, and one at a time for the same reason.
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  // The shape group whose shapes are open in the shape editor (#685).
  const [editingShapeGroupId, setEditingShapeGroupId] = useState<string | null>(null)
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(null)

  // Copy settings / Paste settings (#315). The copied settings are SESSION
  // state, owned here exactly like the collapse state above: never written
  // to the project model, project files, or the autosave snapshot — a
  // reload starts with nothing copied, and copying is not an edit. Only a
  // paste reaches the model, through onPasteSettings.
  const [copiedSettings, setCopiedSettings] = useState<CopiedSettings | null>(null)
  // Paste settings to all… (#1058): whether its dialog is open. The rows it
  // offers are read from the timeline as it renders, never stored here.
  const [pastingToAll, setPastingToAll] = useState(false)
  const [pendingPaste, setPendingPaste] = useState<{
    kind: SettingsElementKind
    id: string
    name: string
    groups: SettingsGroup[]
  } | null>(null)
  // Save style… (#1426): the row whose settings the dialog is about to name.
  // They are taken when the menu item is chosen, as Copy settings takes them.
  const [savingStyle, setSavingStyle] = useState<{
    name: string
    groups: SettingsGroup[]
    settings: CopiedSettings
  } | null>(null)
  const closeSaveStyle = useCallback(() => setSavingStyle(null), [])
  /**
   * A row's ⋯ menu (#419, from the approved redesign #401 / feedback #395).
   * Each item is present exactly where its button was: Duplicate only where
   * App wires it, Copy settings only on a row holding at least one settings
   * group (a slate holds none), Paste only on those same rows once
   * something is copied (#315), Rename only where the row shows a name to
   * edit — a text overlay's row shows its content, and had no ✎ either.
   *
   * The menu also repeats the main line's single-operation buttons (#622,
   * the customer's #619): Move up and Move down where the row has ↑ ↓ (a
   * sequence entry), disabled exactly where the arrows are, and Remove on
   * every row. Each goes through the same path as its button — Remove opens
   * the same confirmation with the same text — and the buttons stay.
   *
   * Items say only what they do and the panel is named for the row, which
   * is what #416 settled: an item labelled for the row as well ("Duplicate
   * a.mp4 at position 1" over a visible "Duplicate") would be an accessible
   * name that does not contain its own visible label (WCAG 2.5.3).
   */
  const rowActionsMenu = (
    kind: SettingsElementKind,
    element: Parameters<typeof copyElementSettings>[1],
    position: string,
    {
      renamable = true,
      removal,
      move,
      timing = [],
    }: {
      renamable?: boolean
      /**
       * Items that fit the row's timing to the video's, or the video's to
       * it, as a group of their own after ↑ ↓'s: an audio track's End with
       * video (#1040), Fit photos to this track (#1055) and Repeat to end of
       * video (#1079).
       */
      timing?: MenuItem[]
      /** What the row's ✕ asks to confirm; the menu's Remove asks the same. */
      removal: PendingRemoval
      /** The row's ↑ ↓, where it has them: which way it can move, and how. */
      move?: { canMoveUp: boolean; canMoveDown: boolean; onMove: (direction: 'up' | 'down') => void }
    },
  ) => {
    const order: MenuItem[] =
      move === undefined
        ? []
        : [
            {
              kind: 'action',
              label: 'Move up',
              disabled: !move.canMoveUp,
              onSelect: () => move.onMove('up'),
            },
            {
              kind: 'action',
              label: 'Move down',
              disabled: !move.canMoveDown,
              onSelect: () => move.onMove('down'),
            },
          ]
    // Duplicating and the settings clipboard both copy what the row holds,
    // so they group together; renaming edits its identity, which is the
    // grouping the library's ⋯ uses (#416).
    const copies: MenuItem[] = []
    if (onDuplicate !== undefined) {
      copies.push({
        kind: 'action',
        label: 'Duplicate',
        onSelect: () => onDuplicate(kind, element.id),
      })
    }
    if (onPasteSettings !== undefined && heldSettingsGroups(kind, element).length > 0) {
      copies.push({
        kind: 'action',
        label: 'Copy settings',
        onSelect: () => setCopiedSettings(copyElementSettings(kind, element) ?? null),
      })
      if (copiedSettings !== null) {
        copies.push({
          kind: 'action',
          label: 'Paste settings',
          onSelect: () =>
            setPendingPaste({
              kind,
              id: element.id,
              name: position,
              groups: compatibleSettingsGroups(copiedSettings, kind, element),
            }),
        })
        if (onPasteSettingsToMany !== undefined) {
          copies.push({
            kind: 'action',
            label: 'Paste settings to all…',
            title: 'Paste the copied settings onto every row that holds them, as one undoable edit',
            onSelect: () => setPastingToAll(true),
          })
        }
      }
    }
    // Saved styles (#1426), after the clipboard they are the lasting form of.
    const styleGroups = styleGroupsOf(kind, element)
    if (onSaveStyle !== undefined && styleGroups.length > 0) {
      copies.push({
        kind: 'action',
        label: 'Save style…',
        title: 'Keep these settings under a name, to use in any project',
        onSelect: () => {
          const settings = copyElementSettings(kind, element)
          if (settings !== undefined) setSavingStyle({ name: position, groups: styleGroups, settings })
        },
      })
    }
    const styles = stylesFor(savedStyles, kind, element)
    if (onPasteSettings !== undefined && styles.length > 0) {
      copies.push({
        kind: 'submenu',
        label: 'Apply style',
        scrolls: true,
        items: styles.map((style) => ({
          kind: 'action',
          label: style.name,
          title: `${style.name}: ${copiedSettingsGroups(styleSettingsFor(style, kind, element)).map(settingsGroupLabel).join(', ')}`,
          onSelect: () => onPasteSettings(kind, element.id, styleSettingsFor(style, kind, element)),
        })),
      })
    }
    const identity: MenuItem[] =
      renamable && onRenameElement !== undefined
        ? [
            {
              kind: 'action',
              label: 'Rename…',
              title: 'Rename (or double-click the name)',
              onSelect: () => setRenaming(element.id),
            },
          ]
        : []
    // Properties (#1140): the explicit request to see the element in the
    // Inspector, opening it if it is closed. With the identity items, since
    // it is about the element as a whole. Every kind has it: the Inspector
    // shows all five.
    if (onOpenProperties !== undefined) {
      identity.push({
        kind: 'action',
        label: 'Properties',
        title: 'Show its settings in the Inspector',
        onSelect: () => onOpenProperties({ kind, id: element.id }),
      })
    }
    // Destructive last, as the library's ⋯ puts it (#416).
    const remove: MenuItem[] = [
      { kind: 'action', label: 'Remove', onSelect: () => setPendingRemoval(removal) },
    ]
    // Groups are joined only where both sides exist, so no menu opens on a
    // separator — a text overlay's opens on Duplicate.
    const items = [order, timing, copies, identity, remove]
      .filter((group) => group.length > 0)
      .flatMap((group, index) =>
        index === 0 ? group : [{ kind: 'separator' } as MenuItem, ...group],
      )
    return (
      <Menu
        label="⋯"
        caret={false}
        ariaLabel={`More actions for ${position}`}
        menuLabel={`More actions for ${position}`}
        className="timeline-row-more"
        items={items}
      />
    )
  }

  /**
   * A sequence entry's settings (#1140): the body of its row in the list
   * once expanded, and what the Inspector shows for it. One function for
   * both, so the Inspector reuses every control, its reducer action and
   * its plugin-driven visibility rather than rewriting them. Moved here
   * verbatim from the row; `inspectorGroup` is all the Inspector adds.
   */
  const entryBody = (entry: TimelineEntry, index: number, position: string) => (
                  <>
                {isStillEntry(entry) ? (
                  /* A still has no source material (#140): no trim window to
                     edit, just the one duration, and no audio to control. A
                     slate (#143) adds its color, pickable in full 24-bit. A
                     gap (#1147) is black by definition: its length is all
                     it has. */
                  inspectorGroup('entry', 'Timing', <div className="timeline-entry-trim">
                    {isSlateEntry(entry) && !isGapEntry(entry) && (
                      <>
                        <span>Color</span>
                        <input
                          type="color"
                          aria-label={`Color of ${position}`}
                          value={entry.color}
                          onChange={(event) => onSetSlateColor(entry.id, event.target.value)}
                        />
                      </>
                    )}
                    <LabelledField text={isGapEntry(entry) ? 'Lasts' : 'Shows for'}>
                      <SecondsField
                        label={`Duration of ${position} in seconds`}
                        value={effectiveDuration(entry)}
                        min={0.1}
                        max={86400}
                        onCommit={(duration) => onSetStillDuration(entry.id, duration)}
                        unit="s"
                      />
                    </LabelledField>
                  </div>)
                ) : (
                  <>
                    {inspectorGroup('entry', 'Timing', <div className="timeline-entry-trim">
                      <span>In</span>
                      <SecondsField
                        label={`Trim in point of ${position} in seconds`}
                        value={entry.inPoint}
                        max={entry.duration}
                        onCommit={(inPoint) => onTrimEntry(entry.id, inPoint, entry.outPoint)}
                        unit="s"
                      />
                      <span>Out</span>
                      <SecondsField
                        label={`Trim out point of ${position} in seconds`}
                        value={entry.outPoint}
                        max={entry.duration}
                        onCommit={(outPoint) => onTrimEntry(entry.id, entry.inPoint, outPoint)}
                        unit="s"
                      />
                      {/* Trim… Cut… Split… wrap as one group, as an
                          overlay's and a track's do (#828): in a row a
                          little wider than a 360px column, In and Out took
                          Trim… onto their line and left Cut… and Split…
                          alone on the next (#1103's panels). */}
                      <span className="timeline-trim-group">
                      {/* The Trim window (#707): a second way to set the
                          same two numbers, watching the clip. */}
                      <button
                        type="button"
                        className="timeline-trim-open"
                        aria-label={`Trim ${position} in the Trim window`}
                        aria-haspopup="dialog"
                        title="Trim in a window: watch the clip and drag In and Out on it"
                        onClick={() => setTrimmingId(entry.id)}
                      >
                        Trim…
                      </button>
                      {trimmingId === entry.id && (
                        <TrimDialog
                          entry={entry}
                          position={position}
                          stepSeconds={stepSeconds}
                          largeStepSeconds={largeStepSeconds}
                          onOpen={onPausePreview}
                          onApply={(inPoint, outPoint) => {
                            setTrimmingId(null)
                            onTrimEntry(entry.id, inPoint, outPoint)
                          }}
                          onClose={() => setTrimmingId(null)}
                          effectsFor={(range) => trimEffectsPreview(timeline, entry.id, range)}
                        />
                      )}
                      {/* Cut… (#827): Trim…'s inverse, the part between two
                          clamps removed and the rest closing up — Cut out
                          marked range over the entry's span. Between Trim…
                          and Split…, in the order the customer named. */}
                      {onCutRange !== undefined && (
                        <button
                          type="button"
                          className="timeline-trim-open"
                          aria-label={`Cut a part out of ${position} in the Cut window`}
                          aria-haspopup="dialog"
                          title="Cut in a window: mark a part of the clip and remove it, the rest closing up"
                          onClick={() => setCuttingId(entry.id)}
                        >
                          Cut…
                        </button>
                      )}
                      {onCutRange !== undefined && cuttingId === entry.id && (
                        <CutDialog
                          entry={entry}
                          position={position}
                          stepSeconds={stepSeconds}
                          largeStepSeconds={largeStepSeconds}
                          onOpen={onPausePreview}
                          refusalFor={(clamps) => entryCutRefusal(timeline, entry.id, clamps)}
                          onApply={(clamps) => cutEntryPart(entry.id, clamps)}
                          onClose={() => setCuttingId(null)}
                        />
                      )}
                      {/* Split… (#825): the moment picked on the clip's own
                          strip, then Split at playhead's razor. After
                          Trim…, in the order the customer named (Trim…,
                          Cut…, Split…). */}
                      {onSplitEntry !== undefined && (
                        <button
                          type="button"
                          className="timeline-trim-open"
                          aria-label={`Split ${position} in the Split window`}
                          aria-haspopup="dialog"
                          title="Split in a window: pick the moment on the clip and split it into two there"
                          onClick={() => setSplittingId(entry.id)}
                        >
                          Split…
                        </button>
                      )}
                      {onSplitEntry !== undefined && splittingId === entry.id && (
                        <SplitDialog
                          entry={entry}
                          position={position}
                          stepSeconds={stepSeconds}
                          largeStepSeconds={largeStepSeconds}
                          onOpen={onPausePreview}
                          refusalAt={(atSourceTime) => entrySplitRefusal(timeline, entry.id, atSourceTime)}
                          onApply={(atSourceTime) => {
                            setSplittingId(null)
                            onSplitEntry(entry.id, atSourceTime)
                          }}
                          onClose={() => setSplittingId(null)}
                        />
                      )}
                      </span>
                      <span className="timeline-entry-effective">
                        plays {summaryTime(effectiveDuration(entry))} of{' '}
                        {summaryTime(entry.duration)}
                        {/* Time-remap effects (#141) change what the entry
                            occupies in the sequence — say so where the trim
                            math is shown. */}
                        {entryOutputDuration(entry, remapsOf(timeline)) !==
                          effectiveDuration(entry) &&
                          ` — ${summaryTime(entryOutputDuration(entry, remapsOf(timeline)))} remapped`}
                      </span>
                    </div>)}
                    {inspectorGroup('entry', 'Audio', <div className="timeline-entry-audio">
                      <span>Volume</span>
                      <SecondsField
                        label={`Volume of ${position} (0 to ${MAX_VOLUME})`}
                        value={entry.volume ?? 1}
                        max={MAX_VOLUME}
                        mark={1}
                        step={0.05}
                        slider
                        onCommit={(volume) => onSetEntryVolume(entry.id, volume)}
                      />
                      <label className="timeline-mute">
                        <input
                          type="checkbox"
                          aria-label={`Mute ${position}`}
                          checked={entry.muted ?? false}
                          onChange={(event) => onSetEntryMuted(entry.id, event.target.checked)}
                        />
                        Mute
                      </label>
                      {cleanUpFields('entry', entry, position)}
                      {/* Audio fades (#220), in the audio-track fade-fields
                          idiom (#104) — over the entry's output window, so
                          the max is the remapped duration when remaps exist. */}
                      <LabelledField text="Fade in">
                        <SecondsField
                          label={`Audio fade-in of ${position} in seconds`}
                          value={entry.fadeIn ?? 0}
                          max={entryOutputDuration(entry, remapsOf(timeline))}
                          slider
                          onCommit={(fadeIn) => onSetEntryFades(entry.id, fadeIn, entry.fadeOut ?? 0)}
                          unit="s"
                        />
                      </LabelledField>
                      <LabelledField text="out">
                        <SecondsField
                          label={`Audio fade-out of ${position} in seconds`}
                          value={entry.fadeOut ?? 0}
                          max={entryOutputDuration(entry, remapsOf(timeline))}
                          slider
                          onCommit={(fadeOut) => onSetEntryFades(entry.id, entry.fadeIn ?? 0, fadeOut)}
                          unit="s"
                        />
                      </LabelledField>
                    </div>)}
                  </>
                )}
                {/* The entry's picture treatments (#420), under one
                    disclosure. Each was its own always-visible row until
                    then, and each still renders only for video and image
                    entries — a slate's color is set directly above (#143),
                    and a flat color has no sideways (#232), nothing to trim
                    (#255) and no bars to fill behind it (#259) — so a slate
                    has no picture group at all rather than an empty one. */}
                {!isSlateEntry(entry) &&
                  pictureDisclosure(entry.id, position, [
                    {
                      name: 'Color',
                      applied: entry.colorAdjustments !== undefined,
                      controls: (
                        <ColorAdjustmentControls
                          position={position}
                          adjustments={entry.colorAdjustments}
                          onCommit={(adjustments) => onSetEntryColor(entry.id, adjustments)}
                        />
                      ),
                    },
                    {
                      name: 'Orientation',
                      applied: entry.orientation !== undefined,
                      controls: (
                        <OrientationControls
                          position={position}
                          orientation={entry.orientation}
                          onCommit={(orientation) => onSetEntryOrientation(entry.id, orientation)}
                        />
                      ),
                    },
                    {
                      name: 'Crop',
                      applied: entry.crop !== undefined,
                      controls: cropGroupControls(`entry:${entry.id}`, entry, position, (crop) =>
                        onSetEntryCrop(entry.id, crop),
                      ),
                    },
                    {
                      name: 'Background',
                      applied: entry.backgroundFill !== undefined,
                      controls: (
                        <BackgroundFillControls
                          position={position}
                          fill={entry.backgroundFill}
                          onCommit={(fill) => onSetEntryBackgroundFill(entry.id, fill)}
                        />
                      ),
                    },
                    {
                      name: 'Spotlight',
                      applied: entry.spotlights !== undefined,
                      controls: (
                        <SpotlightControls
                          position={position}
                          regions={entry.spotlights}
                          subject={entry}
                          visualEditors={visualEditors}
                          inPoint={entry.inPoint}
                          outPoint={entry.outPoint}
                          duration={entry.duration}
                          onCommit={(regions) => onSetEntrySpotlights(entry.id, regions)}
                        />
                      ),
                    },
                    {
                      name: 'Redact',
                      applied: entry.redactions !== undefined,
                      controls: (
                        <RedactionControls
                          position={position}
                          regions={entry.redactions}
                          subject={entry}
                          visualEditors={visualEditors}
                          inPoint={entry.inPoint}
                          outPoint={entry.outPoint}
                          duration={entry.duration}
                          onCommit={(regions) => onSetEntryRedactions(entry.id, regions)}
                        />
                      ),
                    },
                  ], 'entry')}
                {/* A gap (#1147) is the absence of a picture: nothing to
                    zoom into or treat, so it has no Effects group. */}
                {!isGapEntry(entry) && inspectorGroup('entry', 'Effects', <>
                {(() => {
                  // An entry carries any number of non-overlapping zooms
                  // (#129), each independently editable; the accessible
                  // names number them per entry, in window (start) order —
                  // the order the normalized state stores them in.
                  const entryZooms = zoomsForEntry(timeline, entry.id)
                  return (
                    <>
                      {entryZooms.map((entryZoom, zoomIndex) => {
                        const zoomName = `Zoom ${zoomIndex + 1}`
                        const editing = editingZoomId === entryZoom.id
                        return (
                          <Fragment key={entryZoom.id}>
                            <ZoomFieldsRow
                              zoom={entryZoom}
                              zoomIndex={zoomIndex}
                              position={position}
                              maxStart={effectiveDuration(entry)}
                              onUpdate={(spec) => onUpdateZoom(entryZoom.id, spec)}
                              onRemove={() => onRemoveZoom(entryZoom.id)}
                            >
                              {visualEditors && (
                                // The visual editor (#413): a toggle, so the
                                // same button closes what it opened.
                                <button
                                  type="button"
                                  className="timeline-adjust-button"
                                  aria-label={`Adjust ${zoomName} of ${position} visually`}
                                  aria-expanded={editing}
                                  title="Drag the zoom's region on a still of the frame"
                                  onClick={() => setEditingZoomId(editing ? null : entryZoom.id)}
                                >
                                  Adjust visually…
                                </button>
                              )}
                            </ZoomFieldsRow>
                            {visualEditors && editing && (
                              <ZoomEditor
                                timeline={timeline}
                                entryIndex={index}
                                zoom={entryZoom}
                                zoomName={zoomName}
                                position={position}
                                onUpdate={(spec) => onUpdateZoom(entryZoom.id, spec)}
                                onClose={() => setEditingZoomId(null)}
                              />
                            )}
                          </Fragment>
                        )
                      })}
                    </>
                  )
                })()}
                {!isStillEntry(entry) && (
                  // Time-remap effects (#141): speed segments and pauses,
                  // each independently editable like a zoom. Stills carry
                  // none — their one duration already sets their timing
                  // (#138).
                  <RemapFieldRows
                    position={position}
                    effects={remapsForEntry(timeline, entry.id)}
                    trimmed={effectiveDuration(entry)}
                    onUpdate={onUpdateRemap}
                    onRemove={onRemoveRemap}
                  />
                )}
                {onUpdatePictureEffect && onRemovePictureEffect && (
                  // Picture effects (#862): stills and slates carry them as
                  // clips do, since they change the picture, not its timing.
                  <PictureEffectRows
                    position={position}
                    effects={pictureEffectsForEntry(timeline, entry.id)}
                    trimmed={effectiveDuration(entry)}
                    onUpdate={onUpdatePictureEffect}
                    onRemove={onRemovePictureEffect}
                  />
                )}
                {/* Volume changes (#1026), after the zoom, remap and
                    picture-effect rows, in the track's row idiom (#1025):
                    numbered in time order, the order the normalized entry
                    stores them in, with times in seconds into its trimmed
                    range. A still or a slate carries none. */}
                {!isStillEntry(entry) &&
                  (entry.volumeChanges ?? []).map((change, changeIndex) => (
                    <VolumeChangeFieldsRow
                      key={change.id}
                      change={change}
                      changeIndex={changeIndex}
                      position={position}
                      maxStart={effectiveDuration(entry)}
                      testId="entry-volume-change"
                      onUpdate={(spec) => onUpdateEntryVolumeChange?.(entry.id, change.id, spec)}
                      onRemove={() => onRemoveEntryVolumeChange?.(entry.id, change.id)}
                    />
                  ))}
                {/* + Effect ▾ (#419, from the approved redesign #401 /
                    feedback #395): the three things an expanded entry can
                    grow — a zoom (#129), a speed segment and a pause (#141)
                    — behind one menu, below the lists of the ones it
                    already has. Each item does exactly what its button did
                    and is enabled under exactly the same condition: the
                    default the library offers for the next one, or nothing
                    if there is no room left for it. A still carries no time
                    remapping at all (#138, its one duration is its timing),
                    so its menu offers Zoom alone rather than two items
                    permanently disabled. */}
                {(() => {
                  const addableZoom = defaultZoomFor(
                    zoomsForEntry(timeline, entry.id),
                    effectiveDuration(entry),
                  )
                  const items: MenuItem[] = [
                    {
                      kind: 'action',
                      label: 'Zoom',
                      disabled: addableZoom === null,
                      onSelect: () => addableZoom !== null && onAddZoom(entry.id, addableZoom),
                    },
                  ]
                  if (!isStillEntry(entry)) {
                    const entryRemaps = remapsForEntry(timeline, entry.id)
                    const trimmed = effectiveDuration(entry)
                    const addableSpeed = defaultSpeedFor(entryRemaps, trimmed)
                    const addablePause = defaultPauseFor(entryRemaps, trimmed)
                    items.push(
                      {
                        kind: 'action',
                        label: 'Speed segment',
                        disabled: addableSpeed === null,
                        onSelect: () => addableSpeed !== null && onAddRemap(entry.id, addableSpeed),
                      },
                      {
                        kind: 'action',
                        label: 'Pause',
                        disabled: addablePause === null,
                        onSelect: () => addablePause !== null && onAddRemap(entry.id, addablePause),
                      },
                    )
                    if (onAddEntryVolumeChange !== undefined) {
                      // Volume change (#1026), after the remap items: the
                      // track's default (#1025), 2 s at Level 0.5 after the
                      // last change, greyed when no room is left.
                      const addableChange = defaultVolumeChangeFor(entry.volumeChanges, trimmed)
                      items.push({
                        kind: 'action',
                        label: 'Volume change',
                        disabled: addableChange === null,
                        onSelect: () =>
                          addableChange !== null && onAddEntryVolumeChange(entry.id, addableChange),
                      })
                    }
                  }
                  if (onAddPictureEffect) {
                    // One item per registered picture effect (#862), after
                    // the built-in three, in registration order: none at all
                    // until a plugin such as Visual effects registers some.
                    const entryEffects = pictureEffectsForEntry(timeline, entry.id)
                    for (const definition of pictureEffectRegistry.list()) {
                      const addable = defaultPictureEffectWindow(
                        entryEffects.filter((effect) => effect.type === definition.id),
                        effectiveDuration(entry),
                      )
                      items.push({
                        kind: 'action',
                        label: definition.name,
                        disabled: addable === null,
                        onSelect: () =>
                          addable !== null &&
                          onAddPictureEffect(entry.id, definition.id, {
                            ...addable,
                            params: pictureEffectParamsFor(definition),
                          }),
                      })
                    }
                  }
                  return (
                    <div className="timeline-entry-effects">
                      <Menu
                        label="+ Effect"
                        ariaLabel={`+ Effect on ${position}`}
                        menuLabel={`+ Effect on ${position}`}
                        triggerClassName="timeline-effect-add"
                        items={items}
                      />
                    </div>
                  )
                })()}
                </>)}
                {index < entries.length - 1 &&
                  inspectorGroup('entry', 'Transition', (() => {
                    const next = entries[index + 1]
                    const boundary = `between position ${index + 1} and ${index + 2}`
                    const transition = transitions[index]
                    return transition === undefined ? (
                      <div className="timeline-transition">
                        <button
                          type="button"
                          className="timeline-transition-add"
                          aria-label={`Add transition ${boundary}`}
                          onClick={() =>
                            onSetTransition(entry.id, next.id, {
                              type: 'crossfade',
                              duration: DEFAULT_TRANSITION_DURATION,
                            })
                          }
                        >
                          + Transition
                        </button>
                      </div>
                    ) : (
                      <div className="timeline-transition">
                        <select
                          aria-label={`Transition type ${boundary}`}
                          value={transition.type}
                          onChange={(event) =>
                            onSetTransition(entry.id, next.id, {
                              type: event.target.value as TransitionType,
                              duration: transition.duration,
                            })
                          }
                        >
                          {transitionOptions.map((definition) => (
                            <option key={definition.id} value={definition.id}>
                              {definition.name}
                            </option>
                          ))}
                          {!transitionRegistry.has(transition.type) && (
                            // A type whose plugin is disabled (#199): keep the
                            // stored value selectable and name it, instead of
                            // the select silently showing the first option.
                            <option value={transition.type}>
                              {transition.type} (unavailable)
                            </option>
                          )}
                        </select>
                        <SecondsField
                          label={`Transition duration ${boundary} in seconds`}
                          value={transition.duration}
                          max={Math.min(effectiveDuration(entry), effectiveDuration(next))}
                          onCommit={(duration) =>
                            onSetTransition(entry.id, next.id, {
                              type: transition.type,
                              duration,
                            })
                          }
                          unit="s"
                        />
                        {onSetTransitionEverywhere !== undefined &&
                          (() => {
                            const spec = { type: transition.type, duration: transition.duration }
                            // Greyed when it would change nothing, compared
                            // after the clamp, or when this type's plugin is
                            // disabled: spreading an "(unavailable)" type
                            // would only multiply what cannot play (#1059).
                            const usable =
                              transitionRegistry.has(transition.type) &&
                              transitionEverywhereChanges(timeline, spec)
                            return (
                              <button
                                type="button"
                                className="timeline-transition-everywhere"
                                aria-label={`Use transition ${boundary} on every boundary`}
                                title="Set this transition's type and duration on every boundary, replacing any other transition there"
                                disabled={!usable}
                                onClick={() => onSetTransitionEverywhere(spec)}
                              >
                                Use on every boundary
                              </button>
                            )
                          })()}
                        <button
                          type="button"
                          aria-label={`Remove transition ${boundary}`}
                          onClick={() => onRemoveTransition(entry.id, next.id)}
                        >
                          ✕
                        </button>
                      </div>
                    )
                  })())}
                  </>
  )

  /**
   * An audio track's settings (#1140): the body of its row in the list once
   * expanded, and what the Inspector shows for it, as `entryBody` is for
   * a sequence entry. Moved here verbatim from the row.
   */
  const audioTrackBody = (track: AudioTrack, position: string) => {
    const trimmedLength = effectiveDuration(track)
    return (
                    <>
                  {inspectorGroup('audio-track', 'Timing', <div className="audio-track-controls">
                    <span>Starts at</span>
                    <SecondsField
                      label={`Start time of ${position} in seconds`}
                      value={track.offset}
                      // Not laneSpan: a track may start past the video
                      // sequence's end (silent tail, #102) even though its
                      // bar renders empty there (#180). Same free bound as
                      // overlay and text start times.
                      max={86400}
                      onCommit={(offset) => onRetimeAudioTrack(track.id, offset)}
                      unit="s"
                    />
                    <span>In</span>
                    <SecondsField
                      label={`Trim in point of ${position} in seconds`}
                      value={track.inPoint}
                      max={track.duration}
                      onCommit={(inPoint) => onTrimAudioTrack(track.id, inPoint, track.outPoint)}
                      unit="s"
                    />
                    <span>Out</span>
                    <SecondsField
                      label={`Trim out point of ${position} in seconds`}
                      value={track.outPoint}
                      max={track.duration}
                      onCommit={(outPoint) => onTrimAudioTrack(track.id, track.inPoint, outPoint)}
                      unit="s"
                    />
                    {/* Trim… Cut… Split… (#828) wrap as one group: the row
                        is a wrapping line, and at 360px a third button
                        left Split… alone on the next line. */}
                    <span className="timeline-trim-group">
                      {/* The Trim window (#711), as a sequence entry has it
                          (#707): with no picture, its strip is the waveform
                          alone and Play trim plays the sound. A track has no
                          zooms, speed segments or transitions, so there are
                          no effects to mark. */}
                      <button
                        type="button"
                        className="timeline-trim-open"
                        aria-label={`Trim ${position} in the Trim window`}
                        aria-haspopup="dialog"
                        title="Trim in a window: listen to the track and drag In and Out on its waveform"
                        onClick={() => setTrimmingId(track.id)}
                      >
                        Trim…
                      </button>
                      {trimmingId === track.id && (
                        <TrimDialog
                          entry={track}
                          audioOnly
                          position={position}
                          stepSeconds={stepSeconds}
                          largeStepSeconds={largeStepSeconds}
                          onOpen={onPausePreview}
                          onApply={(inPoint, outPoint) => {
                            setTrimmingId(null)
                            onTrimAudioTrack(track.id, inPoint, outPoint)
                          }}
                          onClose={() => setTrimmingId(null)}
                          effectsFor={(range) => audioTrackTrimEffectsPreview(timeline, track.id, range)}
                        />
                      )}
                      {/* Cut… (#828): the Cut window with no picture, as
                          Split… has for a track (#826). Apply removes the
                          part between the clamps and the later part closes
                          up; nothing else moves. Between Trim… and Split…,
                          in the order the customer named. */}
                      {onCutElement !== undefined && (
                        <button
                          type="button"
                          className="timeline-trim-open"
                          aria-label={`Cut a part out of ${position} in the Cut window`}
                          aria-haspopup="dialog"
                          title="Cut in a window: mark a part of the track on its waveform and remove it, the rest closing up"
                          onClick={() => setCuttingId(track.id)}
                        >
                          Cut…
                        </button>
                      )}
                      {onCutElement !== undefined && cuttingId === track.id && (
                        <CutDialog
                          entry={track}
                          audioOnly
                          position={position}
                          stepSeconds={stepSeconds}
                          largeStepSeconds={largeStepSeconds}
                          onOpen={onPausePreview}
                          onApply={(clamps) => {
                            setCuttingId(null)
                            onCutElement('audio-track', track.id, clamps.from, clamps.to)
                          }}
                          onClose={() => setCuttingId(null)}
                        />
                      )}
                      {/* Split… (#826): the Split window with no picture, as
                          Trim… has for a track (#711); Apply makes two
                          tracks that play exactly as this one did. */}
                      {onSplitElement !== undefined && (
                        <button
                          type="button"
                          className="timeline-trim-open"
                          aria-label={`Split ${position} in the Split window`}
                          aria-haspopup="dialog"
                          title="Split in a window: pick the moment on the track's waveform and split it into two there"
                          onClick={() => setSplittingId(track.id)}
                        >
                          Split…
                        </button>
                      )}
                      {onSplitElement !== undefined && splittingId === track.id && (
                        <SplitDialog
                          entry={track}
                          audioOnly
                          position={position}
                          stepSeconds={stepSeconds}
                          largeStepSeconds={largeStepSeconds}
                          onOpen={onPausePreview}
                          onApply={(atSourceTime) => {
                            setSplittingId(null)
                            onSplitElement('audio-track', track.id, atSourceTime)
                          }}
                          onClose={() => setSplittingId(null)}
                        />
                      )}
                    </span>
                    <span className="timeline-entry-effective">
                      plays {summaryTime(trimmedLength)} of {summaryTime(track.duration)}
                    </span>
                  </div>)}
                  {inspectorGroup('audio-track', 'Audio', <div className="audio-track-gain">
                    <span>Volume</span>
                    <SecondsField
                      label={`Volume of ${position} (0 to ${MAX_VOLUME})`}
                      value={track.volume ?? 1}
                      max={MAX_VOLUME}
                      mark={1}
                      step={0.05}
                      slider
                      onCommit={(volume) => onSetAudioTrackVolume(track.id, volume)}
                    />
                    {cleanUpFields('audio-track', track, position)}
                    <LabelledField text="Fade in">
                      <SecondsField
                        label={`Fade-in of ${position} in seconds`}
                        value={track.fadeIn ?? 0}
                        max={trimmedLength}
                        slider
                        onCommit={(fadeIn) =>
                          onSetAudioTrackFades(track.id, fadeIn, track.fadeOut ?? 0)
                        }
                        unit="s"
                      />
                    </LabelledField>
                    <LabelledField text="out">
                      <SecondsField
                        label={`Fade-out of ${position} in seconds`}
                        value={track.fadeOut ?? 0}
                        max={trimmedLength}
                        slider
                        onCommit={(fadeOut) =>
                          onSetAudioTrackFades(track.id, track.fadeIn ?? 0, fadeOut)
                        }
                        unit="s"
                      />
                    </LabelledField>
                    {/* Auto-ducking (#241): while this track plays, every
                        other sound source drops to the duck level. The level
                        field appears only while the toggle is on — absent
                        fields mean the shared default, like every gain
                        field. */}
                    <label className="timeline-mute">
                      <input
                        type="checkbox"
                        aria-label={`Duck other audio while ${position} plays`}
                        checked={track.duck ?? false}
                        onChange={(event) =>
                          onSetAudioTrackDuck(track.id, event.target.checked, track.duckLevel)
                        }
                      />
                      Duck others
                    </label>
                    {track.duck === true && (
                      <>
                        <span>to</span>
                        <SecondsField
                          label={`Duck level of ${position} (0 to 1)`}
                          value={track.duckLevel ?? DEFAULT_DUCK_LEVEL}
                          max={1}
                          step={0.05}
                          onCommit={(level) => onSetAudioTrackDuck(track.id, true, level)}
                        />
                      </>
                    )}
                  </div>)}
                  {inspectorGroup('audio-track', 'Effects', <>
                  {/* Volume changes (#1025), after the gain row, in the zoom
                      rows' idiom: numbered in time order, the order the
                      normalized track stores them in. Times are seconds into
                      the track's trimmed range. */}
                  {(track.volumeChanges ?? []).map((change, changeIndex) => (
                    <VolumeChangeFieldsRow
                      key={change.id}
                      change={change}
                      changeIndex={changeIndex}
                      position={position}
                      maxStart={trimmedLength}
                      testId="audio-track-volume-change"
                      onUpdate={(spec) => onUpdateAudioTrackVolumeChange?.(track.id, change.id, spec)}
                      onRemove={() => onRemoveAudioTrackVolumeChange?.(track.id, change.id)}
                    />
                  ))}
                  {/* + Effect ▾ (#1025): a track's menu holds one item,
                      Volume change, enabled while the track's window has
                      room after its last change (`defaultVolumeChangeFor`). */}
                  {onAddAudioTrackVolumeChange !== undefined &&
                    (() => {
                      const addable = defaultVolumeChangeFor(track.volumeChanges, trimmedLength)
                      return (
                        <div className="timeline-entry-effects">
                          <Menu
                            label="+ Effect"
                            ariaLabel={`+ Effect on ${position}`}
                            menuLabel={`+ Effect on ${position}`}
                            triggerClassName="timeline-effect-add"
                            items={[
                              {
                                kind: 'action',
                                label: 'Volume change',
                                disabled: addable === null,
                                onSelect: () =>
                                  addable !== null && onAddAudioTrackVolumeChange(track.id, addable),
                              },
                            ]}
                          />
                        </div>
                      )
                    })()}
                  </>)}
                    </>
    )
  }

  /**
   * A video or image overlay's settings (#1140): the body of its row in the list once
   * expanded, and what the Inspector shows for it, as `entryBody` is for
   * a sequence entry. Moved here verbatim from the row.
   */
  const overlayBody = (overlay: VideoOverlay, position: string) => {
    const trimmedLength = effectiveDuration(overlay)
    // What the overlay occupies on screen: its trim, through its
    // speed segments and pauses (#700) — the bar and the length
    // shown, as an entry's remapped length is.
    const outputLength = overlayOutputDuration(overlay)
    // A still overlay (#294) has no source to trim and no audio:
    // its window is offset + duration, and the audio controls are
    // absent rather than disabled — there is nothing to control.
    const isImage = isImageOverlay(overlay)
    const editingOverlay = editingOverlayId === overlay.id
    const set = (change: Partial<VideoOverlayPlacement>) =>
      onUpdateVideoOverlay(overlay.id, { ...overlayPlacementOf(overlay), ...change })
    const setImage = (change: Partial<ImageOverlayPlacement>) =>
      onUpdateVideoOverlay(overlay.id, { ...imageOverlayPlacementOf(overlay), ...change })
    // The placement fields and the audio fields share one line in a row.
    // The Inspector puts each in its own group (#1140), so they are
    // drawn once here and placed by the variant below.
    const placementFields = (
      <>
                    <span>Rect</span>
                    <LabelledField text="left">
                      <SecondsField
                        label={`Left edge of ${position} (percent of frame width)`}
                        value={toPercent(overlay.x)}
                        max={100}
                        step={1}
                        onCommit={(percent) => {
                          const x = percent / 100
                          return isImage ? setImage({ x }) : set({ x })
                        }}
                        unit="%"
                      />
                    </LabelledField>
                    <LabelledField text="top">
                      <SecondsField
                        label={`Top edge of ${position} (percent of frame height)`}
                        value={toPercent(overlay.y)}
                        max={100}
                        step={1}
                        onCommit={(percent) => {
                          const y = percent / 100
                          return isImage ? setImage({ y }) : set({ y })
                        }}
                        unit="%"
                      />
                    </LabelledField>
                    <LabelledField text="width">
                      <SecondsField
                        label={`Width of ${position} (percent of frame width)`}
                        value={toPercent(overlay.width)}
                        min={MIN_OVERLAY_SIZE * 100}
                        max={100}
                        step={1}
                        onCommit={(percent) => {
                          const width = percent / 100
                          return isImage ? setImage({ width }) : set({ width })
                        }}
                        unit="%"
                      />
                    </LabelledField>
                    <LabelledField text="height">
                      <SecondsField
                        label={`Height of ${position} (percent of frame height)`}
                        value={toPercent(overlay.height)}
                        min={MIN_OVERLAY_SIZE * 100}
                        max={100}
                        step={1}
                        onCommit={(percent) => {
                          const height = percent / 100
                          return isImage ? setImage({ height }) : set({ height })
                        }}
                        unit="%"
                      />
                    </LabelledField>
                    {visualEditors && (
                      // The visual editor (#422): a toggle, so the same
                      // button closes what it opened — the zoom's rule
                      // (#413). It sits with the placement fields it edits
                      // rather than at the row's end, which the audio group
                      // owns.
                      <button
                        type="button"
                        className="timeline-adjust-button"
                        aria-label={`Adjust the placement of ${position} visually`}
                        aria-expanded={editingOverlay}
                        title="Drag the overlay's rectangle on a still of the frame"
                        onClick={() => setEditingOverlayId(editingOverlay ? null : overlay.id)}
                      >
                        Adjust visually…
                      </button>
                    )}
      </>
    )
    // A still overlay is soundless (#294/#220): the audio controls are
    // absent, not disabled.
    const audioFields = !isImage && (
                      <>
                        <span>Volume</span>
                        <SecondsField
                          label={`Volume of ${position} (0 to ${MAX_VOLUME})`}
                          value={overlay.volume ?? 1}
                          max={MAX_VOLUME}
                          mark={1}
                          step={0.05}
                          slider
                          onCommit={(volume) => set({ volume })}
                        />
                        <label className="timeline-mute">
                          <input
                            type="checkbox"
                            aria-label={`Mute ${position}`}
                            checked={overlay.muted ?? false}
                            onChange={(event) => set({ muted: event.target.checked })}
                          />
                          Mute
                        </label>
                        {cleanUpFields('video-overlay', overlay, position)}
                        {/* Audio fades (#220), in the audio-track fade-fields
                            idiom (#104), over the overlay's window — its
                            remapped length (#700), as an entry's fades span
                            its output duration. */}
                        <LabelledField text="Fade in">
                          <SecondsField
                            label={`Audio fade-in of ${position} in seconds`}
                            value={overlay.fadeIn ?? 0}
                            max={outputLength}
                            slider
                            onCommit={(fadeIn) => set({ fadeIn })}
                            unit="s"
                          />
                        </LabelledField>
                        <LabelledField text="out">
                          <SecondsField
                            label={`Audio fade-out of ${position} in seconds`}
                            value={overlay.fadeOut ?? 0}
                            max={outputLength}
                            slider
                            onCommit={(fadeOut) => set({ fadeOut })}
                            unit="s"
                          />
                        </LabelledField>
                      </>
    )
    const placementEditor = visualEditors && editingOverlay && (
                    <OverlayEditor
                      timeline={timeline}
                      overlay={overlay}
                      position={position}
                      onUpdate={(rect) => (isImage ? setImage(rect) : set(rect))}
                      // A Move's destination (#835): the Move fields' own callback.
                      onUpdateMove={(id, move) => onUpdateVideoOverlayMove?.(overlay.id, id, move)}
                      onClose={() => setEditingOverlayId(null)}
                    />
    )
    return (
                    <>
                  {inspectorGroup('video-overlay', 'Timing', <div className="video-overlay-controls">
                    {/* A still shows for a length you set, as a text or a
                        shape group does; a video plays its trim from where
                        it starts, as an audio track does (#950). */}
                    <LabelledField text={isImage ? 'Shows at' : 'Starts at'}>
                      <SecondsField
                        label={`Start time of ${position} in seconds`}
                        value={overlay.offset}
                        max={86400}
                        onCommit={(offset) => (isImage ? setImage({ offset }) : set({ offset }))}
                        unit="s"
                      />
                    </LabelledField>
                    {isImage ? (
                      <>
                        {/* A still's window is its length (#294), edited
                            directly — the still-entry control (#140), not a
                            trim of a source that does not exist. */}
                        <LabelledField text="Shows for">
                          <SecondsField
                            label={`Duration of ${position} in seconds`}
                            value={overlay.duration}
                            max={86400}
                            onCommit={(duration) => setImage({ duration })}
                            unit="s"
                          />
                        </LabelledField>
                        <span className="timeline-entry-effective">
                          shows {summaryTime(overlay.duration)}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>In</span>
                        <SecondsField
                          label={`Trim in point of ${position} in seconds`}
                          value={overlay.inPoint}
                          max={overlay.duration}
                          onCommit={(inPoint) => set({ inPoint })}
                          unit="s"
                        />
                        <span>Out</span>
                        <SecondsField
                          label={`Trim out point of ${position} in seconds`}
                          value={overlay.outPoint}
                          max={overlay.duration}
                          onCommit={(outPoint) => set({ outPoint })}
                          unit="s"
                        />
                        {/* Trim… Cut… Split… (#828) wrap as one group, as on
                            a track's row. */}
                        <span className="timeline-trim-group">
                          {/* The Trim window (#711), as an entry has it (#707):
                              watching the overlay's own source, with its own
                              zooms, speed segments and pauses marked. An
                              overlay sits on no boundary, so no transition
                              spans. Apply is one `video-overlay-updated`. */}
                          <button
                            type="button"
                            className="timeline-trim-open"
                            aria-label={`Trim ${position} in the Trim window`}
                            aria-haspopup="dialog"
                            title="Trim in a window: watch the overlay's clip and drag In and Out on it"
                            onClick={() => setTrimmingId(overlay.id)}
                          >
                            Trim…
                          </button>
                          {trimmingId === overlay.id && (
                            <TrimDialog
                              entry={overlay}
                              position={position}
                              stepSeconds={stepSeconds}
                              largeStepSeconds={largeStepSeconds}
                              onOpen={onPausePreview}
                              onApply={(inPoint, outPoint) => {
                                setTrimmingId(null)
                                set({ inPoint, outPoint })
                              }}
                              onClose={() => setTrimmingId(null)}
                              effectsFor={(range) => overlayTrimEffectsPreview(timeline, overlay.id, range)}
                            />
                          )}
                          {/* Cut… (#828): as an entry's (#827), but Apply
                              closes up this overlay alone: the part between
                              the clamps goes, the later part starts where the
                              earlier now ends, and nothing else moves. */}
                          {onCutElement !== undefined && (
                            <button
                              type="button"
                              className="timeline-trim-open"
                              aria-label={`Cut a part out of ${position} in the Cut window`}
                              aria-haspopup="dialog"
                              title="Cut in a window: mark a part of the overlay's clip and remove it, the rest closing up"
                              onClick={() => setCuttingId(overlay.id)}
                            >
                              Cut…
                            </button>
                          )}
                          {onCutElement !== undefined && cuttingId === overlay.id && (
                            <CutDialog
                              entry={overlay}
                              position={position}
                              stepSeconds={stepSeconds}
                              largeStepSeconds={largeStepSeconds}
                              onOpen={onPausePreview}
                              onApply={(clamps) => {
                                setCuttingId(null)
                                onCutElement('video-overlay', overlay.id, clamps.from, clamps.to)
                              }}
                              onClose={() => setCuttingId(null)}
                            />
                          )}
                          {/* Split… (#826): as an entry's (#825). Apply makes
                              two overlays that play exactly as this one did,
                              its speed segments, pauses and zooms cut by the
                              razor's rules. An image overlay has no source to
                              cut, so it has no Trim… and no Split…. */}
                          {onSplitElement !== undefined && (
                            <button
                              type="button"
                              className="timeline-trim-open"
                              aria-label={`Split ${position} in the Split window`}
                              aria-haspopup="dialog"
                              title="Split in a window: pick the moment on the overlay's clip and split it into two there"
                              onClick={() => setSplittingId(overlay.id)}
                            >
                              Split…
                            </button>
                          )}
                          {onSplitElement !== undefined && splittingId === overlay.id && (
                            <SplitDialog
                              entry={overlay}
                              position={position}
                              stepSeconds={stepSeconds}
                              largeStepSeconds={largeStepSeconds}
                              onOpen={onPausePreview}
                              onApply={(atSourceTime) => {
                                setSplittingId(null)
                                onSplitElement('video-overlay', overlay.id, atSourceTime)
                              }}
                              onClose={() => setSplittingId(null)}
                            />
                          )}
                        </span>
                        <span className="timeline-entry-effective">
                          plays {summaryTime(trimmedLength)} of {summaryTime(overlay.duration)}
                          {/* Its speed segments and pauses (#700) change
                              how long it shows — said where the trim math
                              is, as on an entry (#141). */}
                          {outputLength !== trimmedLength &&
                            ` — ${summaryTime(outputLength)} remapped`}
                        </span>
                      </>
                    )}
                  </div>)}
                  {variant === 'inspector' ? (
                    <>
                      {inspectorGroup('video-overlay', 'Placement', <>
                        <div className="video-overlay-controls">{placementFields}</div>
                        {placementEditor}
                      </>)}
                      {audioFields !== false &&
                        inspectorGroup('video-overlay', 'Audio', <div className="video-overlay-controls">{audioFields}</div>)}
                    </>
                  ) : (
                    <>
                      <div className="video-overlay-controls">
                        {placementFields}
                        {audioFields}
                      </div>
                      {placementEditor}
                    </>
                  )}
                  {/* The overlay's picture treatments (#420), under the same
                      disclosure a sequence entry gets — the same three
                      groups, and Shape in place of Background: the mask is
                      the placed rectangle's outline (#266), an overlay
                      treatment, where an overlay has no bars behind it to
                      fill. */}
                  {pictureDisclosure(overlay.id, position, [
                    {
                      name: 'Color',
                      applied: overlay.colorAdjustments !== undefined,
                      controls: (
                        <ColorAdjustmentControls
                          position={position}
                          adjustments={overlay.colorAdjustments}
                          onCommit={(adjustments) => onSetVideoOverlayColor(overlay.id, adjustments)}
                        />
                      ),
                    },
                    {
                      name: 'Orientation',
                      applied: overlay.orientation !== undefined,
                      controls: (
                        <OrientationControls
                          position={position}
                          orientation={overlay.orientation}
                          onCommit={(orientation) =>
                            onSetVideoOverlayOrientation(overlay.id, orientation)
                          }
                        />
                      ),
                    },
                    {
                      name: 'Crop',
                      applied: overlay.crop !== undefined,
                      controls: cropGroupControls(
                        `overlay:${overlay.id}`,
                        overlay,
                        position,
                        (crop) => onSetVideoOverlayCrop(overlay.id, crop),
                      ),
                    },
                    {
                      name: 'Shape',
                      applied: overlay.shapeMask !== undefined,
                      controls: (
                        <ShapeMaskControls
                          position={position}
                          mask={overlay.shapeMask}
                          onCommit={(mask) => onSetVideoOverlayMask(overlay.id, mask)}
                        />
                      ),
                    },
                    {
                      name: 'Border',
                      applied: overlay.border !== undefined,
                      controls: (
                        <BorderControls
                          position={position}
                          border={overlay.border}
                          frameSize={frameSize}
                          onCommit={(border) => onSetVideoOverlayBorder?.(overlay.id, border)}
                        />
                      ),
                    },
                    {
                      name: 'Shadow',
                      applied: overlay.shadow !== undefined,
                      controls: (
                        <ShadowControls
                          position={position}
                          shadow={overlay.shadow}
                          frameSize={frameSize}
                          onCommit={(shadow) => onSetVideoOverlayShadow?.(overlay.id, shadow)}
                        />
                      ),
                    },
                    {
                      name: 'Spotlight',
                      applied: overlay.spotlights !== undefined,
                      controls: (
                        <SpotlightControls
                          position={position}
                          regions={overlay.spotlights}
                          subject={overlay}
                          visualEditors={visualEditors}
                          inPoint={overlay.inPoint}
                          outPoint={overlay.outPoint}
                          duration={overlay.duration}
                          onCommit={(regions) =>
                            onSetVideoOverlaySpotlights(overlay.id, regions)
                          }
                        />
                      ),
                    },
                    {
                      name: 'Redact',
                      applied: overlay.redactions !== undefined,
                      controls: (
                        <RedactionControls
                          position={position}
                          regions={overlay.redactions}
                          subject={overlay}
                          visualEditors={visualEditors}
                          inPoint={overlay.inPoint}
                          outPoint={overlay.outPoint}
                          duration={overlay.duration}
                          onCommit={(regions) =>
                            onSetVideoOverlayRedactions(overlay.id, regions)
                          }
                        />
                      ),
                    },
                  ], 'video-overlay')}
                  {inspectorGroup('video-overlay', 'Effects', <>
                  {/* The overlay's zooms (#699), in the entry's zoom-row
                      idiom: numbered in window order, the order the
                      normalized overlay stores them in. Their centre is a
                      fraction of the overlay's rectangle, and the visual
                      editor (#734) shows exactly that rectangle of the
                      frame, with the zoom left out. */}
                  {(overlay.zooms ?? []).map((overlayZoom, zoomIndex) => {
                    const zoomName = `Zoom ${zoomIndex + 1}`
                    const editing = editingZoomId === overlayZoom.id
                    const update = (spec: ZoomSpec) =>
                      onUpdateVideoOverlayZoom?.(overlay.id, overlayZoom.id, spec)
                    return (
                      <Fragment key={overlayZoom.id}>
                        <ZoomFieldsRow
                          zoom={overlayZoom}
                          zoomIndex={zoomIndex}
                          position={position}
                          maxStart={trimmedLength}
                          onUpdate={update}
                          onRemove={() => onRemoveVideoOverlayZoom?.(overlay.id, overlayZoom.id)}
                        >
                          {visualEditors && (
                            <button
                              type="button"
                              className="timeline-adjust-button"
                              aria-label={`Adjust ${zoomName} of ${position} visually`}
                              aria-expanded={editing}
                              title="Drag the zoom's region on a still of the overlay's picture"
                              onClick={() => setEditingZoomId(editing ? null : overlayZoom.id)}
                            >
                              Adjust visually…
                            </button>
                          )}
                        </ZoomFieldsRow>
                        {visualEditors && editing && (
                          <ZoomEditor
                            timeline={timeline}
                            overlayId={overlay.id}
                            zoom={overlayZoom}
                            zoomName={zoomName}
                            position={position}
                            onUpdate={update}
                            onClose={() => setEditingZoomId(null)}
                          />
                        )}
                      </Fragment>
                    )
                  })}
                  {/* The overlay's Moves (#834), after its zooms, in the
                      zoom rows' idiom: numbered in time order, the order
                      the normalized overlay stores them in. Times are
                      seconds since the overlay appears. */}
                  {(overlay.moves ?? []).map((overlayMove, moveIndex) => (
                    <MoveFieldsRow
                      key={overlayMove.id}
                      move={overlayMove}
                      moveIndex={moveIndex}
                      position={position}
                      maxStart={outputLength}
                      onUpdate={(spec) => onUpdateVideoOverlayMove?.(overlay.id, overlayMove.id, spec)}
                      onRemove={() => onRemoveVideoOverlayMove?.(overlay.id, overlayMove.id)}
                    />
                  ))}
                  {/* The overlay's speed segments and pauses (#700), in the
                      entry's rows. A still overlay carries none, as a still
                      entry does not. */}
                  {!isImage && (
                    <RemapFieldRows
                      position={position}
                      effects={overlay.remaps ?? []}
                      trimmed={trimmedLength}
                      onUpdate={(id, remap) => onUpdateVideoOverlayRemap?.(overlay.id, id, remap)}
                      onRemove={(id) => onRemoveVideoOverlayRemap?.(overlay.id, id)}
                    />
                  )}
                  {onUpdateVideoOverlayPictureEffect && onRemoveVideoOverlayPictureEffect && (
                    // Picture effects (#872), last, in the entry's rows: on a
                    // video or an image overlay alike, since they change the
                    // picture, not its timing. Times are seconds since the
                    // overlay appears, bounded by its time on screen, as a
                    // Move's are.
                    <PictureEffectRows
                      position={position}
                      effects={overlay.pictureEffects ?? []}
                      trimmed={outputLength}
                      onUpdate={(id, spec) => onUpdateVideoOverlayPictureEffect(overlay.id, id, spec)}
                      onRemove={(id) => onRemoveVideoOverlayPictureEffect(overlay.id, id)}
                    />
                  )}
                  {/* Volume changes (#1027), last, in the entry's rows
                      (#1026): numbered in time order, the order the
                      normalized overlay stores them in, with times in
                      seconds into its trimmed range, the base its zooms
                      use. An image overlay carries none: it has no sound. */}
                  {!isImage &&
                    (overlay.volumeChanges ?? []).map((change, changeIndex) => (
                      <VolumeChangeFieldsRow
                        key={change.id}
                        change={change}
                        changeIndex={changeIndex}
                        position={position}
                        maxStart={trimmedLength}
                        testId="video-overlay-volume-change"
                        onUpdate={(spec) => onUpdateVideoOverlayVolumeChange?.(overlay.id, change.id, spec)}
                        onRemove={() => onRemoveVideoOverlayVolumeChange?.(overlay.id, change.id)}
                      />
                    ))}
                  {/* + Effect ▾ (#699): the entry's menu, offering what an
                      overlay can carry — Zoom, enabled while the overlay's
                      window has room for one (`defaultZoomFor`, the entry's
                      rule), and on a video overlay Speed segment and Pause
                      (#700), under the entry's rules (`defaultSpeedFor`,
                      `defaultPauseFor`). A still overlay has no time to
                      remap, so its menu offers no remap items, as a still
                      entry's does. A video overlay's Volume change (#1027)
                      follows its remap items, as on an entry. Move (#834)
                      and the registered picture effects (#872) follow on
                      both. */}
                  {(() => {
                    const addableZoom = defaultZoomFor(overlay.zooms ?? [], trimmedLength)
                    const items: MenuItem[] = [
                      {
                        kind: 'action',
                        label: 'Zoom',
                        disabled: addableZoom === null,
                        onSelect: () =>
                          addableZoom !== null && onAddVideoOverlayZoom?.(overlay.id, addableZoom),
                      },
                    ]
                    if (!isImage) {
                      const overlayRemaps = overlay.remaps ?? []
                      const addableSpeed = defaultSpeedFor(overlayRemaps, trimmedLength)
                      const addablePause = defaultPauseFor(overlayRemaps, trimmedLength)
                      items.push(
                        {
                          kind: 'action',
                          label: 'Speed segment',
                          disabled: addableSpeed === null,
                          onSelect: () =>
                            addableSpeed !== null && onAddVideoOverlayRemap?.(overlay.id, addableSpeed),
                        },
                        {
                          kind: 'action',
                          label: 'Pause',
                          disabled: addablePause === null,
                          onSelect: () =>
                            addablePause !== null && onAddVideoOverlayRemap?.(overlay.id, addablePause),
                        },
                      )
                      if (onAddVideoOverlayVolumeChange !== undefined) {
                        // Volume change (#1027), after the remap items, as on
                        // an entry (#1026): the track's default (#1025), 2 s
                        // at Level 0.5 after the last change, greyed when no
                        // room is left in the overlay's trimmed range.
                        const addableChange = defaultVolumeChangeFor(overlay.volumeChanges, trimmedLength)
                        items.push({
                          kind: 'action',
                          label: 'Volume change',
                          disabled: addableChange === null,
                          onSelect: () =>
                            addableChange !== null && onAddVideoOverlayVolumeChange(overlay.id, addableChange),
                        })
                      }
                    }
                    // Move (#834), last, on a video or an image overlay: a glide
                    // after the last Move, to where the overlay already is,
                    // so adding one changes nothing until it is edited.
                    const addableMove = defaultMoveFor(overlay)
                    items.push({
                      kind: 'action',
                      label: 'Move',
                      disabled: addableMove === null || onAddVideoOverlayMove === undefined,
                      onSelect: () =>
                        addableMove !== null && onAddVideoOverlayMove?.(overlay.id, addableMove),
                    })
                    if (onAddVideoOverlayPictureEffect) {
                      // One item per registered picture effect (#872), after
                      // Move, in registration order, as on an entry: the
                      // default window placed in the overlay's time on
                      // screen, where its effects' windows lie.
                      const overlayEffects = overlay.pictureEffects ?? []
                      for (const definition of pictureEffectRegistry.list()) {
                        const addable = defaultPictureEffectWindow(
                          overlayEffects.filter((effect) => effect.type === definition.id),
                          outputLength,
                        )
                        items.push({
                          kind: 'action',
                          label: definition.name,
                          disabled: addable === null,
                          onSelect: () =>
                            addable !== null &&
                            onAddVideoOverlayPictureEffect(overlay.id, definition.id, {
                              ...addable,
                              params: pictureEffectParamsFor(definition),
                            }),
                        })
                      }
                    }
                    return (
                      <div className="timeline-entry-effects">
                        <Menu
                          label="+ Effect"
                          ariaLabel={`+ Effect on ${position}`}
                          menuLabel={`+ Effect on ${position}`}
                          triggerClassName="timeline-effect-add"
                          items={items}
                        />
                      </div>
                    )
                  })()}
                  </>)}
                    </>
    )
  }

  /**
   * A shape group's settings (#1140): the body of its row in the list once
   * expanded, and what the Inspector shows for it, as `entryBody` is for
   * a sequence entry. Moved here verbatim from the row.
   */
  const shapeGroupBody = (group: ShapeGroup, position: string) => {
    const set = (change: Partial<ShapeGroupSpec>) =>
      onUpdateShapeGroup?.(group.id, { ...shapeGroupSpecOf(group), ...change })
    const setShape = (shapeIndex: number, change: ShapeChange) =>
      set({
        shapes: group.shapes.map((shape, i) => {
          if (i !== shapeIndex) return shape
          // The row offers only the shape's own kind's fields;
          // solid is stored as no key (#688).
          const { lineStyle, ...rest } = change
          const next = { ...shape, ...rest } as Shape
          return lineStyle === undefined ? next : withLineStyle(next, lineStyle)
        }),
      })
    // A new shape takes the style of the group's last shape — the
    // fields' form of #681 §2's "the last shape you drew or edited".
    // A badge (#689) takes the next number and the last badge's
    // look instead, and is passed over by the other kinds.
    const addShape = (kind: ShapeKind) =>
      set({
        shapes: [
          ...group.shapes,
          kind === 'badge'
            ? newBadge(crypto.randomUUID(), group.shapes)
            : defaultShape(crypto.randomUUID(), kind, styleForNextShape(group.shapes)),
        ],
      })
    return (
                    <>
                      {inspectorGroup('shape-group', 'Timing', <div className="text-overlay-controls">
                        <LabelledField text="Shows at">
                          <SecondsField
                            label={`Start time of ${position} in seconds`}
                            value={group.offset}
                            max={86400}
                            onCommit={(offset) => set({ offset })}
                            unit="s"
                          />
                        </LabelledField>
                        <LabelledField text="Shows for">
                          <SecondsField
                            label={`Duration of ${position} in seconds`}
                            value={group.duration}
                            min={0.1}
                            max={86400}
                            onCommit={(duration) => set({ duration })}
                            unit="s"
                          />
                        </LabelledField>
                        {/* The entrance (#690): fade in, or draw the shapes
                            on. Switching replaces the whole spec, since the
                            two lengths are alternatives and one key must go;
                            the length carries over (`withShapeEntrance`). */}
                        <LabelledField text="Entrance">
                          <select
                            aria-label={`Entrance of ${position}`}
                            value={shapeGroupEntrance(group)}
                            onChange={(event) =>
                              onUpdateShapeGroup?.(
                                group.id,
                                withShapeEntrance(
                                  shapeGroupSpecOf(group),
                                  event.target.value as ShapeEntrance,
                                ),
                              )
                            }
                          >
                            {SHAPE_ENTRANCES.map((entrance) => (
                              <option key={entrance} value={entrance}>
                                {SHAPE_ENTRANCE_LABELS[entrance]}
                              </option>
                            ))}
                          </select>
                        </LabelledField>
                        {group.drawOn === undefined ? (
                          <LabelledField text="Fade in">
                            <SecondsField
                              label={`Fade-in of ${position} in seconds`}
                              value={group.fadeIn ?? 0}
                              max={group.duration}
                              onCommit={(fadeIn) => set({ fadeIn })}
                              unit="s"
                            />
                          </LabelledField>
                        ) : (
                          <LabelledField text="over">
                            <SecondsField
                              label={`Draw-on time of ${position} in seconds`}
                              value={group.drawOn}
                              min={0.1}
                              max={group.duration}
                              onCommit={(drawOn) => set({ drawOn })}
                              unit="s"
                            />
                          </LabelledField>
                        )}
                        <LabelledField text={group.drawOn === undefined ? 'out' : 'Fade out'}>
                          <SecondsField
                            label={`Fade-out of ${position} in seconds`}
                            value={group.fadeOut ?? 0}
                            max={group.duration}
                            onCommit={(fadeOut) => set({ fadeOut })}
                            unit="s"
                          />
                        </LabelledField>
                      </div>)}
                      {inspectorGroup('shape-group', 'Shapes', <>
                      <ol className="shape-list" aria-label={`Shapes in ${position}`}>
                        {group.shapes.map((shape, shapeIndex) => (
                          <ShapeFields
                            key={shape.id}
                            shape={shape}
                            name={`${SHAPE_KIND_LABELS[shape.kind]} ${shapeIndex + 1} of ${position}`}
                            frameSize={frameSize}
                            onChange={(change) => setShape(shapeIndex, change)}
                            onRemove={
                              group.shapes.length > 1
                                ? () =>
                                    set({
                                      shapes: group.shapes.filter((_, i) => i !== shapeIndex),
                                    })
                                : undefined
                            }
                          />
                        ))}
                      </ol>
                      <div className="text-overlay-controls">
                        <Menu
                          label="+ Add shape"
                          ariaLabel={`Add a shape to ${position}`}
                          menuLabel={`Add a shape to ${position}`}
                          items={SHAPE_KINDS.map((kind) => ({
                            kind: 'action',
                            label: SHAPE_KIND_LABELS[kind],
                            onSelect: () => addShape(kind),
                          }))}
                        />
                        {visualEditors && (
                          // The shape editor (#685): a toggle, as every
                          // Adjust visually… button is, so the same button
                          // closes what it opened.
                          <button
                            type="button"
                            className="timeline-adjust-button"
                            aria-label={`Draw the shapes of ${position} visually`}
                            aria-expanded={editingShapeGroupId === group.id}
                            title="Draw, select, move and resize this group's shapes on a still of the frame"
                            onClick={() =>
                              setEditingShapeGroupId(
                                editingShapeGroupId === group.id ? null : group.id,
                              )
                            }
                          >
                            Draw shapes…
                          </button>
                        )}
                      </div>
                      {visualEditors && editingShapeGroupId === group.id && (
                        <ShapeEditor
                          timeline={timeline}
                          group={group}
                          position={position}
                          frameSize={frameSize}
                          onCommit={(shapes) => set({ shapes })}
                          onClose={() => setEditingShapeGroupId(null)}
                        />
                      )}
                      </>)}
                    </>
    )
  }

  /**
   * A text overlay's settings (#1140): the body of its row in the list once
   * expanded, and what the Inspector shows for it, as `entryBody` is for
   * a sequence entry. Moved here verbatim from the row.
   */
  const textBody = (text: TextOverlay, position: string) => {
    const editingText = editingTextId === text.id
    const { entrance, exit } = text
    const set = (change: Partial<TextOverlaySpec>) =>
      onUpdateText(text.id, { ...textSpecOf(text), ...change })
    // One line of a row holds the timing, the centre and the fades. The
    // Inspector puts the centre in a group of its own (#1140), so the
    // three are drawn once here and placed by the variant below.
    const timingFields = (
      <>
                    <LabelledField text="Shows at">
                      <SecondsField
                        label={`Start time of ${position} in seconds`}
                        value={text.offset}
                        max={86400}
                        onCommit={(offset) => set({ offset })}
                        unit="s"
                      />
                    </LabelledField>
                    <LabelledField text="Shows for">
                      <SecondsField
                        label={`Duration of ${position} in seconds`}
                        value={text.duration}
                        min={0.1}
                        max={86400}
                        onCommit={(duration) => set({ duration })}
                        unit="s"
                      />
                    </LabelledField>
      </>
    )
    const centreFields = (
      <>
                    <span>centre</span>
                    <LabelledField text="x">
                      <SecondsField
                        label={`Centre X of ${position} (0 to 1)`}
                        value={text.x}
                        max={1}
                        step={0.05}
                        onCommit={(x) => set({ x })}
                      />
                    </LabelledField>
                    <LabelledField text="y">
                      <SecondsField
                        label={`Centre Y of ${position} (0 to 1)`}
                        value={text.y}
                        max={1}
                        step={0.05}
                        onCommit={(y) => set({ y })}
                      />
                    </LabelledField>
                    {visualEditors && (
                      // The visual editor (#424): a toggle, so the same
                      // button closes what it opened — the zoom's rule
                      // (#413). Beside the centre fields it edits.
                      <button
                        type="button"
                        className="timeline-adjust-button"
                        aria-label={`Adjust the placement of ${position} visually`}
                        aria-expanded={editingText}
                        title="Drag the text block on a still of the frame"
                        onClick={() => setEditingTextId(editingText ? null : text.id)}
                      >
                        Adjust visually…
                      </button>
                    )}
      </>
    )
    const fadeFields = (
      <>
                    {/* The entrance (#1422), as a shape group's (#690):
                        switching replaces the whole spec, since the fade-in
                        and the entrance are alternatives and the length
                        carries over (`withTextEntrance`). The exit (#1424)
                        is the same for the fade-out. */}
                    <TextMotionFields
                      name="Entrance"
                      of={position}
                      value={textEntranceChoice(text)}
                      choices={TEXT_ENTRANCES}
                      labels={TEXT_ENTRANCE_LABELS}
                      onChoose={(choice) => onUpdateText(text.id, withTextEntrance(textSpecOf(text), choice, text.duration))}
                    >
                      {entrance === undefined ? (
                        <SecondsField
                          label={`Fade-in of ${position} in seconds`}
                          value={text.fadeIn ?? 0}
                          max={text.duration}
                          onCommit={(fadeIn) => set({ fadeIn })}
                          unit="s"
                        />
                      ) : (
                        <SecondsField
                          label={`Entrance time of ${position} in seconds`}
                          value={entrance.duration}
                          min={0.1}
                          max={text.duration}
                          onCommit={(duration) => set({ entrance: { kind: entrance.kind, duration } })}
                          unit="s"
                        />
                      )}
                    </TextMotionFields>
                    <TextMotionFields
                      name="Exit"
                      of={position}
                      value={textExitChoice(text)}
                      choices={TEXT_EXITS}
                      labels={TEXT_EXIT_LABELS}
                      onChoose={(choice) => onUpdateText(text.id, withTextExit(textSpecOf(text), choice, text.duration))}
                    >
                      {exit === undefined ? (
                        <SecondsField
                          label={`Fade-out of ${position} in seconds`}
                          value={text.fadeOut ?? 0}
                          max={text.duration}
                          onCommit={(fadeOut) => set({ fadeOut })}
                          unit="s"
                        />
                      ) : (
                        <SecondsField
                          label={`Exit time of ${position} in seconds`}
                          value={exit.duration}
                          min={0.1}
                          max={text.duration}
                          onCommit={(duration) => set({ exit: { kind: exit.kind, duration } })}
                          unit="s"
                        />
                      )}
                    </TextMotionFields>
      </>
    )
    const placementEditor = visualEditors && editingText && (
                    <TextEditor
                      timeline={timeline}
                      text={text}
                      position={position}
                      onUpdate={(placement) => set(placement)}
                      onClose={() => setEditingTextId(null)}
                    />
    )
    return (
                    <>
                  {variant === 'inspector' ? (
                    <>
                      {inspectorGroup('text', 'Timing', <div className="text-overlay-controls">
                        {timingFields}
                        {fadeFields}
                      </div>)}
                      {inspectorGroup('text', 'Placement', <>
                        <div className="text-overlay-controls">{centreFields}</div>
                        {placementEditor}
                      </>)}
                    </>
                  ) : (
                    <div className="text-overlay-controls">
                      {timingFields}
                      {centreFields}
                      {fadeFields}
                    </div>
                  )}
                  {inspectorGroup('text', 'Style', <div className="text-overlay-controls">
                    <FontSelect
                      label={`Font of ${position}`}
                      value={text.font}
                      onChange={(font) => set({ font })}
                    />
                    <span>Size</span>
                    <SecondsField
                      label={`Size of ${position} (fraction of frame height)`}
                      value={text.size}
                      min={MIN_TEXT_SIZE}
                      max={MAX_TEXT_SIZE}
                      step={0.01}
                      onCommit={(size) => set({ size })}
                    />
                    <input
                      type="color"
                      aria-label={`Color of ${position}`}
                      value={text.color}
                      onChange={(event) => set({ color: event.target.value })}
                    />
                    <label className="timeline-mute">
                      <input
                        type="checkbox"
                        aria-label={`Bold ${position}`}
                        checked={text.bold}
                        onChange={(event) => set({ bold: event.target.checked })}
                      />
                      Bold
                    </label>
                    <label className="timeline-mute">
                      <input
                        type="checkbox"
                        aria-label={`Italic ${position}`}
                        checked={text.italic}
                        onChange={(event) => set({ italic: event.target.checked })}
                      />
                      Italic
                    </label>
                  </div>)}
                  {variant !== 'inspector' && placementEditor}
                    </>
    )
  }

  // Cut…'s ripple confirmation (#827), which a row's or the Inspector's
  // Cut window asks through.
  const entryCutConfirmation = pendingEntryCut !== null && (
    <ConfirmDialog
      title="Cut out this part?"
      body={pendingEntryCut.summary}
      confirmLabel="Cut out"
      onCancel={() => setPendingEntryCut(null)}
      onConfirm={() => {
        setPendingEntryCut(null)
        onCutRange?.(pendingEntryCut.from, pendingEntryCut.to)
      }}
    />
  )

  // The Inspector (#1140): the selected element's settings, headed by its
  // name and kind, in the groups `inspectorGroup` draws. Keyed by the
  // element, so a field part-typed for one element is not carried to the
  // next. Each kind's settings are its row's body, with the accessible
  // names its row gives them (`position`).
  if (variant === 'inspector') {
    // Several selected (#1145, step 5): how many, and the settings they all
    // hold. A field shows their value when they agree and "Mixed" when they
    // do not, and setting it gives every one of them that value, as one
    // Undo step. Keyed by the set, so a field part-typed for one set is not
    // carried to the next.
    const selectedElementOf = ({ kind, id }: Selection): SettingsElement | undefined => {
      switch (kind) {
        case 'entry':
          return entries.find((entry) => entry.id === id)
        case 'audio-track':
          return audioTracks.find((track) => track.id === id)
        case 'video-overlay':
          return videoOverlays.find((overlay) => overlay.id === id)
        case 'text':
          return texts.find((text) => text.id === id)
        case 'shape-group':
          return shapeGroups.find((group) => group.id === id)
      }
    }
    // How long an element's sound plays, which bounds its fades: the same
    // lengths its own row's fade fields take.
    const soundLengthOf = ({ kind, element }: SelectedElement): number => {
      if (kind === 'entry') return entryOutputDuration(element as TimelineEntry, remapsOf(timeline))
      if (kind === 'audio-track') return effectiveDuration(element as AudioTrack)
      if (kind === 'video-overlay') return overlayOutputDuration(element as VideoOverlay)
      return 0
    }
    const severalBody = (): ReactNode => {
      const elements = selections.flatMap((selected): SelectedElement[] => {
        const element = selectedElementOf(selected)
        return element === undefined ? [] : [{ kind: selected.kind, id: selected.id, element }]
      })
      const who = `the ${selections.length} selected elements`
      const shared = sharedSettingsGroups(elements)
      // Every group two elements can share is shown here since step 5c-ii
      // and 5c-iii: fields edited field by field, and the whole-value
      // picture groups read and cleared whole. Without the paste-to-each
      // handler nothing can be set, so nothing is offered.
      const editable =
        onPasteSettingsToEach === undefined
          ? []
          : shared.filter((group) => isSharedFieldGroup(group) || isWholeValueGroup(group))
      const wholeGroups = editable.filter(isWholeValueGroup)
      const apply = (targets: ReturnType<typeof settingsForEach>) => {
        if (targets.length > 0) onPasteSettingsToEach?.(targets)
      }
      const volume = sharedValue(elements, 'audio-volume', 'volume')
      const muted = sharedValue(elements, 'audio-volume', 'muted')
      const fadeIn = sharedValue(elements, 'audio-fades', 'fadeIn')
      const fadeOut = sharedValue(elements, 'audio-fades', 'fadeOut')
      // The longest sound among them bounds the fade fields; the reducer
      // clamps each element's fades to its own length, as a paste does.
      const fadeMax = Math.max(0, ...elements.map(soundLengthOf))
      // Text style and a shape group's timing (#1145, step 5b): the same
      // rule, field by field. The longest window among them bounds a fade,
      // and each element is clamped to its own, as its paste clamps it.
      const longestWindow = Math.max(
        0,
        ...elements.map(({ kind, element }) =>
          kind === 'text' ? (element as TextOverlay).duration : kind === 'shape-group' ? (element as ShapeGroup).duration : 0,
        ),
      )
      const setStyle = (change: Partial<TextStyleSettings>) => apply(settingsForEach(elements, 'text-style', change))
      const setTiming = (change: Partial<ShapeTimingSettings>) => apply(settingsForEach(elements, 'shape-timing', change))
      const style = <F extends keyof TextStyleSettings>(field: F) => sharedValue(elements, 'text-style', field)
      const timing = <F extends keyof ShapeTimingSettings>(field: F) => sharedValue(elements, 'shape-timing', field)
      /** A number field that reads Mixed where the elements differ. */
      const sharedNumber = (
        shared: SharedValue<number>,
        fallback: number,
        props: Omit<SecondsFieldProps, 'value' | 'mixed'>,
      ) => <SecondsField {...props} value={shared.state === 'same' ? shared.value : fallback} mixed={shared.state === 'mixed'} />
      /** A checkbox that shows a dash where the elements differ, as Mute does. */
      const sharedCheckbox = (
        text: string,
        shared: SharedValue<boolean>,
        onChange: (checked: boolean) => void,
        label = `${text} ${who}`,
      ) => (
        <label className="timeline-mute">
          <input
            type="checkbox"
            aria-label={label}
            checked={shared.state === 'same' && shared.value}
            ref={(box) => {
              if (box !== null) box.indeterminate = shared.state === 'mixed'
            }}
            onChange={(event) => onChange(event.target.checked)}
          />
          {text}
        </label>
      )
      const font = style('font')
      const color = style('color')
      const entrance = sharedReading(elements, 'shape-timing', timingEntrance)
      const textEntrance = sharedReading(elements, 'text-style', textEntranceChoice)
      const textEntranceTime = sharedReading(elements, 'text-style', (settings) => settings.entrance?.duration)
      const textExit = sharedReading(elements, 'text-style', textExitChoice)
      const textExitTime = sharedReading(elements, 'text-style', (settings) => settings.exit?.duration)
      // The picture's Color and Orientation (#1145, step 5c-i), field by
      // field: each element keeps its other dials, look, rotation and flips.
      const setColor = (change: Partial<ColorAdjustments>) =>
        apply(settingsForEach(elements, 'color', withColorChange(change)))
      const setOrientation = (change: Orientation) =>
        apply(settingsForEach(elements, 'orientation', withOrientationChange(change)))
      const look = sharedReading(elements, 'color', colorLook)
      const rotation = sharedReading(elements, 'orientation', orientationRotation)
      // Reset is offered while any of them has a value set, as one
      // element's Reset is while it has one.
      const noColor = sharedReading(elements, 'color', (settings) => settings.adjustments === undefined)
      const noOrientation = sharedReading(elements, 'orientation', (settings) => settings.orientation === undefined)
      const anyColor = !(noColor.state === 'same' && noColor.value)
      const anyOrientation = !(noOrientation.state === 'same' && noOrientation.value)
      const colorDialField = (dial: 'brightness' | 'contrast' | 'saturation', text: string) => (
        <LabelledField text={dial}>
          {sharedNumber(sharedReading(elements, 'color', colorDial(dial)), COLOR_ADJUSTMENT_IDENTITY, {
            label: `${text} of ${who} (percent)`,
            min: COLOR_ADJUSTMENT_MIN,
            max: COLOR_ADJUSTMENT_MAX,
            step: 5,
            onCommit: (value) => setColor({ [dial]: value }),
            unit: '%',
          })}
        </LabelledField>
      )
      const wholeReadings = Object.fromEntries(wholeGroups.map((group) => [group, sharedWhole(elements, group)])) as {
        [G in WholeValueGroup]: ReturnType<typeof sharedWhole<G>>
      }
      return (
        <div className="inspector-element" key={selections.map(({ kind, id }) => `${kind}:${id}`).join(' ')}>
          <h3 className="inspector-heading">
            <span className="inspector-name">{selections.length} elements</span>
          </h3>
          {shared.length === 0 && <p className="placeholder">These elements have no settings in common.</p>}
          {editable.includes('audio-volume') &&
            inspectorGroup('several', 'Volume and mute', <div className="timeline-entry-audio">
              <span>Volume</span>
              <SecondsField
                label={`Volume of ${who} (0 to ${MAX_VOLUME})`}
                value={volume.state === 'same' ? volume.value : 1}
                mixed={volume.state === 'mixed'}
                max={MAX_VOLUME}
                step={0.05}
                onCommit={(value) => apply(settingsForEach(elements, 'audio-volume', { volume: value }))}
              />
              {/* Only when every one of them has a mute: an audio track has none. */}
              {muted.state !== 'absent' && (
                <label className="timeline-mute">
                  <input
                    type="checkbox"
                    aria-label={`Mute ${who}`}
                    checked={muted.state === 'same' && muted.value}
                    ref={(box) => {
                      if (box !== null) box.indeterminate = muted.state === 'mixed'
                    }}
                    onChange={(event) =>
                      apply(settingsForEach(elements, 'audio-volume', { muted: event.target.checked }))
                    }
                  />
                  Mute
                </label>
              )}
              {editable.includes('clean-up') && (
                <CleanUpFields
                  of={who}
                  reading={sharedCleanUp(elements)}
                  // One that is cleaned up already keeps its own frequency.
                  onSwitch={(on) =>
                    apply(
                      settingsForEach(elements, 'clean-up', (own) => ({
                        cleanUpHz: on ? (own.cleanUpHz ?? localMainsHz()) : undefined,
                      })),
                    )
                  }
                  onSetMains={(cleanUpHz) => apply(settingsForEach(elements, 'clean-up', { cleanUpHz }))}
                />
              )}
            </div>)}
          {editable.includes('audio-fades') &&
            inspectorGroup('several', 'Fades', <div className="timeline-entry-audio">
              <LabelledField text="Fade in">
                <SecondsField
                  label={`Audio fade-in of ${who} in seconds`}
                  value={fadeIn.state === 'same' ? fadeIn.value : 0}
                  mixed={fadeIn.state === 'mixed'}
                  max={fadeMax}
                  onCommit={(value) => apply(settingsForEach(elements, 'audio-fades', { fadeIn: value }))}
                  unit="s"
                />
              </LabelledField>
              <LabelledField text="out">
                <SecondsField
                  label={`Audio fade-out of ${who} in seconds`}
                  value={fadeOut.state === 'same' ? fadeOut.value : 0}
                  mixed={fadeOut.state === 'mixed'}
                  max={fadeMax}
                  onCommit={(value) => apply(settingsForEach(elements, 'audio-fades', { fadeOut: value }))}
                  unit="s"
                />
              </LabelledField>
            </div>)}
          {(editable.includes('color') || editable.includes('orientation') || wholeGroups.length > 0) &&
            inspectorGroup(
              'several',
              'Picture',
              <>
                {editable.includes('color') && (
                  <div className="timeline-entry-color">
                    <span>Color</span>
                    {colorDialField('brightness', 'Brightness')}
                    {colorDialField('contrast', 'Contrast')}
                    {colorDialField('saturation', 'Saturation')}
                    <select
                      aria-label={`Look of ${who}`}
                      value={look.state === 'same' ? look.value : ''}
                      onChange={(event) =>
                        setColor({ look: event.target.value === 'none' ? undefined : (event.target.value as ColorLook) })
                      }
                    >
                      {look.state === 'mixed' && (
                        <option value="" disabled>
                          Mixed
                        </option>
                      )}
                      <option value="none">No look</option>
                      {COLOR_LOOKS.map((each) => (
                        <option key={each} value={each}>
                          {each === 'grayscale' ? 'Grayscale' : 'Sepia'}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label={`Reset color of ${who}`}
                      disabled={!anyColor}
                      onClick={() => apply(settingsForEach(elements, 'color', { adjustments: undefined }))}
                    >
                      Reset
                    </button>
                  </div>
                )}
                {/* A rotation is set, not turned: the rotate button of one
                    element's row turns it a quarter from where it is, which
                    with rotations that differ would leave them differing. */}
                {editable.includes('orientation') && (
                  <div className="timeline-entry-color">
                    <span>Orientation</span>
                    <LabelledField text="rotation">
                      <select
                        aria-label={`Rotation of ${who} (degrees clockwise)`}
                        value={rotation.state === 'same' ? String(rotation.value) : ''}
                        onChange={(event) => {
                          const turn = Number(event.target.value)
                          setOrientation({ rotation: turn === 0 ? undefined : (turn as Orientation['rotation']) })
                        }}
                      >
                        {rotation.state === 'mixed' && (
                          <option value="" disabled>
                            Mixed
                          </option>
                        )}
                        {[0, ...ORIENTATION_ROTATIONS].map((turn) => (
                          <option key={turn} value={String(turn)}>
                            {turn}°
                          </option>
                        ))}
                      </select>
                    </LabelledField>
                    {sharedCheckbox(
                      'Flip H',
                      sharedReading(elements, 'orientation', orientationFlip('flipH')),
                      (flipH) => setOrientation({ flipH }),
                      `Flip ${who} horizontally`,
                    )}
                    {sharedCheckbox(
                      'Flip V',
                      sharedReading(elements, 'orientation', orientationFlip('flipV')),
                      (flipV) => setOrientation({ flipV }),
                      `Flip ${who} vertically`,
                    )}
                    <button
                      type="button"
                      aria-label={`Reset orientation of ${who}`}
                      disabled={!anyOrientation}
                      onClick={() => apply(settingsForEach(elements, 'orientation', { orientation: undefined }))}
                    >
                      Reset
                    </button>
                  </div>
                )}
                {/* Crop, Background fill, Spotlight and Redact are whole
                    values, edited in a visual editor over one picture
                    (#1145, steps 5c-ii and 5c-iii): read whole, and
                    cleared on all as one edit. */}
                {wholeGroups.map((group) => {
                  const { name, what } = WHOLE_GROUP_TEXT[group]
                  const reading = wholeReadings[group]
                  const text =
                    reading.state === 'same'
                      ? `${wholeValueSummary(group, reading.value)} on all`
                      : reading.state === 'mixed'
                        ? 'Mixed'
                        : 'None'
                  return (
                    <div className="timeline-entry-color" key={group} role="group" aria-label={`${name} of ${who}`}>
                      <span>{name}</span>
                      <span className="inspector-whole-reading">{text}</span>
                      <button
                        type="button"
                        aria-label={`Clear the ${what} of ${who}`}
                        disabled={reading.state === 'none'}
                        onClick={() => apply(clearedForEach(elements, group))}
                      >
                        Clear on all
                      </button>
                    </div>
                  )
                })}
                {wholeGroups.length > 0 && (
                  <p className="placeholder">
                    To change the {listOf(wholeGroups.map((group) => WHOLE_GROUP_TEXT[group].what))} themselves, select
                    one element at a time, or use Paste settings to all…
                  </p>
                )}
              </>,
              // Closed at first, with what is set named beside it, as one
              // element's Picture group is.
              {
                summary: [
                  ...(anyColor && editable.includes('color') ? ['Color'] : []),
                  ...(anyOrientation && editable.includes('orientation') ? ['Orientation'] : []),
                  ...wholeGroups.filter((group) => wholeReadings[group].state !== 'none').map((group) => WHOLE_GROUP_TEXT[group].name),
                ].join(', '),
                initiallyOpen: false,
              },
            )}
          {editable.includes('text-style') && (
            <>
              {inspectorGroup('several', 'Placement', <div className="text-overlay-controls">
                <span>centre</span>
                <LabelledField text="x">
                  {sharedNumber(style('x'), 0.5, {
                    label: `Centre X of ${who} (0 to 1)`,
                    max: 1,
                    step: 0.05,
                    onCommit: (x) => setStyle({ x }),
                  })}
                </LabelledField>
                <LabelledField text="y">
                  {sharedNumber(style('y'), 0.5, {
                    label: `Centre Y of ${who} (0 to 1)`,
                    max: 1,
                    step: 0.05,
                    onCommit: (y) => setStyle({ y }),
                  })}
                </LabelledField>
              </div>)}
              {inspectorGroup('several', 'Style', <div className="text-overlay-controls">
                <FontSelect
                  label={`Font of ${who}`}
                  value={font.state === 'same' ? font.value : ''}
                  mixed={font.state === 'mixed'}
                  onChange={(value) => setStyle({ font: value })}
                />
                <span>Size</span>
                {sharedNumber(style('size'), MIN_TEXT_SIZE, {
                  label: `Size of ${who} (fraction of frame height)`,
                  min: MIN_TEXT_SIZE,
                  max: MAX_TEXT_SIZE,
                  step: 0.01,
                  onCommit: (size) => setStyle({ size }),
                })}
                {/* A colour box cannot be empty, so a mixed colour shows
                    a near-black none of them has, with the word beside it;
                    picking any colour, black included, sets all. */}
                <input
                  type="color"
                  aria-label={`Color of ${who}`}
                  value={color.state === 'same' ? color.value : mixedColorSwatch(elements)}
                  onChange={(event) => setStyle({ color: event.target.value })}
                />
                {color.state === 'mixed' && <span className="inspector-mixed">Mixed</span>}
                {sharedCheckbox('Bold', style('bold'), (bold) => setStyle({ bold }))}
                {sharedCheckbox('Italic', style('italic'), (italic) => setStyle({ italic }))}
              </div>)}
              {inspectorGroup('several', 'Fades', <div className="text-overlay-controls">
                {/* Each text switches its own entrance and exit and keeps
                    their lengths (#1422, #1424), as shape groups do below. A
                    length means a fade on some and an entrance on others
                    while they are mixed, so it shows once they agree. */}
                <TextMotionFields
                  name="Entrance"
                  of={who}
                  value={textEntrance.state === 'same' ? textEntrance.value : ''}
                  choices={TEXT_ENTRANCES}
                  labels={TEXT_ENTRANCE_LABELS}
                  onChoose={(choice) => apply(settingsForEach(elements, 'text-style', (own) => withTextEntrance(own, choice)))}
                >
                  {textEntrance.state === 'same' &&
                    (textEntrance.value === 'fade'
                      ? sharedNumber(style('fadeIn'), 0, {
                          label: `Fade-in of ${who} in seconds`,
                          max: longestWindow,
                          onCommit: (fadeIn) => setStyle({ fadeIn }),
                          unit: 's',
                        })
                      : sharedNumber(textEntranceTime, 0.1, {
                          label: `Entrance time of ${who} in seconds`,
                          min: 0.1,
                          max: longestWindow,
                          onCommit: (duration) =>
                            apply(
                              settingsForEach(elements, 'text-style', (own) =>
                                own.entrance === undefined ? own : { ...own, entrance: { kind: own.entrance.kind, duration } },
                              ),
                            ),
                          unit: 's',
                        }))}
                </TextMotionFields>
                <TextMotionFields
                  name="Exit"
                  of={who}
                  value={textExit.state === 'same' ? textExit.value : ''}
                  choices={TEXT_EXITS}
                  labels={TEXT_EXIT_LABELS}
                  onChoose={(choice) => apply(settingsForEach(elements, 'text-style', (own) => withTextExit(own, choice)))}
                >
                  {textExit.state === 'same' &&
                    (textExit.value === 'fade'
                      ? sharedNumber(style('fadeOut'), 0, {
                          label: `Fade-out of ${who} in seconds`,
                          max: longestWindow,
                          onCommit: (fadeOut) => setStyle({ fadeOut }),
                          unit: 's',
                        })
                      : sharedNumber(textExitTime, 0.1, {
                          label: `Exit time of ${who} in seconds`,
                          min: 0.1,
                          max: longestWindow,
                          onCommit: (duration) =>
                            apply(
                              settingsForEach(elements, 'text-style', (own) =>
                                own.exit === undefined ? own : { ...own, exit: { kind: own.exit.kind, duration } },
                              ),
                            ),
                          unit: 's',
                        }))}
                </TextMotionFields>
              </div>)}
            </>
          )}
          {editable.includes('shape-timing') &&
            inspectorGroup('several', 'Timing', <div className="text-overlay-controls">
              <LabelledField text="Shows at">
                {sharedNumber(timing('offset'), 0, {
                  label: `Start time of ${who} in seconds`,
                  max: 86400,
                  onCommit: (offset) => setTiming({ offset }),
                  unit: 's',
                })}
              </LabelledField>
              <LabelledField text="Shows for">
                {sharedNumber(timing('duration'), 0.1, {
                  label: `Duration of ${who} in seconds`,
                  min: 0.1,
                  max: 86400,
                  onCommit: (duration) => setTiming({ duration }),
                  unit: 's',
                })}
              </LabelledField>
              {/* Each group switches its own entrance and keeps its own
                  length (#690), so the switch is per element. */}
              <LabelledField text="Entrance">
                <select
                  aria-label={`Entrance of ${who}`}
                  value={entrance.state === 'same' ? entrance.value : ''}
                  onChange={(event) =>
                    apply(
                      settingsForEach(elements, 'shape-timing', (own) =>
                        timingWithEntrance(own, event.target.value as ShapeEntrance),
                      ),
                    )
                  }
                >
                  {entrance.state === 'mixed' && (
                    <option value="" disabled>
                      Mixed
                    </option>
                  )}
                  {SHAPE_ENTRANCES.map((each) => (
                    <option key={each} value={each}>
                      {SHAPE_ENTRANCE_LABELS[each]}
                    </option>
                  ))}
                </select>
              </LabelledField>
              {/* The length means a fade-in on some and a draw-on on others
                  while the entrances differ, so it shows only once they agree. */}
              {entrance.state === 'same' && entrance.value === 'fade' && (
                <LabelledField text="Fade in">
                  {sharedNumber(timing('fadeIn'), 0, {
                    label: `Fade-in of ${who} in seconds`,
                    max: longestWindow,
                    onCommit: (fadeIn) => setTiming({ fadeIn }),
                    unit: 's',
                  })}
                </LabelledField>
              )}
              {entrance.state === 'same' && entrance.value === 'draw-on' && (
                <LabelledField text="over">
                  {sharedNumber(timing('drawOn'), 0.1, {
                    label: `Draw-on time of ${who} in seconds`,
                    min: 0.1,
                    max: longestWindow,
                    onCommit: (drawOn) => setTiming({ drawOn }),
                    unit: 's',
                  })}
                </LabelledField>
              )}
              <LabelledField text={entrance.state === 'same' && entrance.value === 'fade' ? 'out' : 'Fade out'}>
                {sharedNumber(timing('fadeOut'), 0, {
                  label: `Fade-out of ${who} in seconds`,
                  max: longestWindow,
                  onCommit: (fadeOut) => setTiming({ fadeOut }),
                  unit: 's',
                })}
              </LabelledField>
            </div>)}
        </div>
      )
    }
    // The field under the heading (#1190): what the row's main line edits.
    // A text overlay's content, in the row's own field and commit; every
    // other kind's name, with the row's Rename rules. A text overlay has no
    // name, as in the row: its content names it.
    const identityField = (text: string, field: ReactNode) => (
      <div className="inspector-identity">
        <span className="inspector-identity-label" aria-hidden="true">
          {text}
        </span>
        {field}
      </div>
    )
    const nameField = (id: string, name: string, position: string, clearable = false) =>
      onRenameElement === undefined
        ? null
        : identityField(
            'Name',
            <InspectorNameField
              label={`Name of ${position}`}
              value={name}
              allowEmpty={clearable}
              onCommit={(next) => onRenameElement(id, next)}
            />,
          )
    const inspected = ((): { id: string; name: string; kind: string; identity: ReactNode; body: ReactNode } | null => {
      if (selection === null) return null
      const { kind, id } = selection
      if (kind === 'entry') {
        const index = entries.findIndex((entry) => entry.id === id)
        if (index === -1) return null
        const entry = entries[index]
        const position = `${entry.name} at position ${index + 1}`
        const body = entryBody(entry, index, position)
        return { id, name: entry.name, kind: inspectedKindLabel(entry), identity: nameField(id, entry.name, position), body }
      }
      if (kind === 'audio-track') {
        const index = audioTracks.findIndex((track) => track.id === id)
        if (index === -1) return null
        const track = audioTracks[index]
        const position = `audio track ${track.name} at position ${index + 1}`
        const body = audioTrackBody(track, position)
        return { id, name: track.name, kind: 'Audio track', identity: nameField(id, track.name, position), body }
      }
      if (kind === 'video-overlay') {
        const index = videoOverlays.findIndex((overlay) => overlay.id === id)
        if (index === -1) return null
        const overlay = videoOverlays[index]
        const position = `overlay ${overlay.name} at position ${index + 1}`
        const body = overlayBody(overlay, position)
        return {
          id,
          name: overlay.name,
          kind: isImageOverlay(overlay) ? 'Image overlay' : 'Video overlay',
          identity: nameField(id, overlay.name, position),
          body,
        }
      }
      if (kind === 'shape-group') {
        const index = shapeGroups.findIndex((group) => group.id === id)
        if (index === -1) return null
        const group = shapeGroups[index]
        const position = `shape group at position ${index + 1}`
        const body = shapeGroupBody(group, position)
        // Clearable, as in the row (#687): an emptied name returns to the
        // one taken from its shapes.
        const name = shapeGroupName(group)
        return { id, name, kind: 'Shape group', identity: nameField(id, name, position, true), body }
      }
      const index = texts.findIndex((text) => text.id === id)
      if (index === -1) return null
      const text = texts[index]
      const position = `text overlay at position ${index + 1}`
      const body = textBody(text, position)
      const content = identityField(
        'Content',
        <TextContentField
          label={`Content of ${position}`}
          value={text.content}
          onCommit={(next) => onUpdateText(text.id, { ...textSpecOf(text), content: next })}
        />,
      )
      return { id, name: textName(text.content), kind: 'Text overlay', identity: content, body }
    })()
    return (
      <section className="panel inspector" aria-label="Inspector">
        <h2 className="inspector-title">Inspector</h2>
        {selections.length > 1 ? (
          severalBody()
        ) : inspected === null ? (
          <p className="placeholder">Select an element in the Timeline or the Timeline List to see its settings.</p>
        ) : (
          <div className="inspector-element" key={inspected.id}>
            <h3 className="inspector-heading">
              <span className="inspector-name">{inspected.name}</span>
              <span className="inspector-kind">{inspected.kind}</span>
            </h3>
            {inspected.identity}
            {inspected.body}
          </div>
        )}
        {entryCutConfirmation}
      </section>
    )
  }

  return (
    <section
      className="panel panel-wide"
      aria-label="Timeline List"
      ref={timelineRootRef}
      // Focusable by a click, not by Tab (#1139): a click on a row's name or
      // its coverage bar selects the row, and leaves the focus here rather
      // than on the page, so the Escape that follows reaches
      // handleTimelineKeyDown and clears the selection.
      tabIndex={-1}
      onKeyDown={handleTimelineKeyDown}
    >
      <div className="timeline-header">
        <h2>Timeline List</h2>
        {/* Undo/redo (#189) act on the whole edit history, so they live on
            the timeline itself rather than any one item. The keyboard
            shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y) are wired
            app-wide; the title advertises them. */}
        <button
          type="button"
          aria-label="Undo last timeline edit"
          title="Undo (Ctrl+Z)"
          disabled={!canUndo}
          onClick={onUndo}
        >
          ↺ Undo
        </button>
        <button
          type="button"
          aria-label="Redo timeline edit"
          title="Redo (Ctrl+Shift+Z)"
          disabled={!canRedo}
          onClick={onRedo}
        >
          ↻ Redo
        </button>
        {/* Collapse/expand every element on the timeline at once (#299) and,
            since #300, fold/unfold every section with it; the per-row and
            per-section toggles sit on the rows and the section headings. */}
        {/* The pair stays a pair (#418 asks for "one compact pair"): the
            header is `justify-content: space-between`, so two bare glyph
            buttons were spread to opposite ends of it — measured 119px
            apart at 1280, reading as two unrelated controls rather than one
            collapse/expand control. Grouping them is what #416 did for the
            library row's actions, for the same reason. */}
        <div className="timeline-fold-group">
          <button
            type="button"
            className="timeline-fold-all"
            aria-label="Collapse all timeline elements"
            title="Collapse all timeline elements"
            onClick={() => {
              setCollapsed(new Set(allElementIds()))
              // Only the sections on the timeline now — like the element
              // set above, which names existing ids only. Folding a section
              // that is not rendered yet would outlive this click: the
              // pruning effect keeps a fold whose section is rendered by the
              // time the timeline next changes, so the lane that change
              // creates would arrive folded and hide the element the user
              // just added.
              setFolded(new Set(renderedSectionsOf(timeline)))
            }}
          >
            ▲
          </button>
          <button
            type="button"
            className="timeline-fold-all"
            aria-label="Expand all timeline elements"
            title="Expand all timeline elements"
            onClick={() => {
              setCollapsed(new Set<string>())
              setFolded(new Set<TimelineSection>())
            }}
          >
            ▼
          </button>
        </div>
        {/* Add ▾ (#418, from the approved redesign #401 option T1 / feedback
            #395): the three things that can join the timeline without any
            imported media, behind one labelled menu. Each item calls exactly
            what its button called — a slate needs no media (#143), a text
            overlay is anchored to sequence time rather than to a clip
            (#139), and subtitles are sequence-anchored text overlays (#249),
            which is why all three were here rather than in the library. The
            third still opens the same hidden input below. */}
        <Menu label="Add" menuLabel="Add menu" className="timeline-add-menu" items={addItems} />
        {openContribution !== undefined && onPlaceElements !== undefined && (
          <openContribution.Dialog
            frame={frameSize}
            shapeGroups={shapeGroups}
            onPlace={(elements) => {
              setOpenContribution(null)
              onPlaceElements(elements)
            }}
            onClose={() => setOpenContribution(null)}
          />
        )}
        {/* Match levels (#691): in the header rather than the Audio
            heading the issue suggested, because that heading exists only
            while the project has an audio track, and the action covers
            video entries and overlays too. */}
        {onMatchLevels !== undefined && (
          <button
            type="button"
            className="timeline-match-levels"
            title="Match levels: measure the sound of every video clip, video overlay and audio track, in every section, and set each one's Volume toward the target in Settings. One Undo restores them all."
            disabled={matching}
            onClick={matchLevels}
          >
            {matching ? 'Matching…' : 'Match levels'}
          </button>
        )}
        <input
          ref={subtitleInputRef}
          type="file"
          accept=".srt"
          hidden
          data-testid="subtitle-file-input"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file !== undefined) {
              onImportSubtitles(file)
              // The import opens the style disclosure (#418): the cues that
              // just arrived are the reason to look at their style, and the
              // disclosure is not rendered at all until they exist. The
              // rule is the simpler of the two the issue allows — every
              // import opens it, rather than only the first, or only when
              // the user has not closed it before. That needs no memory of
              // what the user did earlier, and re-opening after an import
              // the user asked for is not a surprise; a "they closed it
              // deliberately" flag could be added if it turns out to be.
              // A failed import leaves no cues, so the disclosure stays
              // unrendered and this open state is simply not visible.
              setSubtitleStyleOpen(true)
            }
            // Allow re-importing the same file (e.g. after fixing it).
            event.target.value = ''
          }}
        />
        <span className="timeline-total">
          Total: <span data-testid="timeline-total">{formatDuration(totalDuration(timeline))}</span>
        </span>
        {/* The canvas aspect (#273) describes this sequence, so #415 moved
            it here from the page header, unchanged: same label, same Auto
            semantics, same reducer action. */}
        {onSetCanvasPreset !== undefined && (
          <label className="project-canvas-preset">
            Canvas
            <select
              aria-label="Canvas aspect"
              // Auto is the absent preset (#273), so the empty option value is
              // what maps to it — never an 'auto' identifier.
              value={timeline.canvasPreset ?? ''}
              onChange={(event) =>
                onSetCanvasPreset(
                  event.target.value === '' ? undefined : (event.target.value as CanvasPreset),
                )
              }
            >
              <option value="">Auto (match sources)</option>
              {CANVAS_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {matchReport !== null && (
        <p className="timeline-match-report" role="status" aria-label="Match levels report">
          <span>{matchReport}</span>
          <button
            type="button"
            className="timeline-match-report-dismiss"
            aria-label="Dismiss the Match levels report"
            onClick={() => setMatchReport(null)}
          >
            ✕
          </button>
        </p>
      )}

      {/* The default subtitle style (#250) lives beside the import it
          governs — all imported subtitles restyle at once. Since #418 it is
          a collapsed disclosure rather than an always-visible row: eight
          controls that most sessions never touch cost the header's whole
          second line, which is what feedback #395 was about. It renders
          only where it can do something — with no text overlays there is
          nothing to restyle — so the "editable before the first import"
          part of #250 is what this trades away, deliberately: an import
          opens the disclosure, and every cue it brings in takes the default
          style anyway, so adjusting it immediately after is the same edit
          one keystroke later. */}
      {texts.length > 0 && (
        <div className="timeline-subtitle-style">
          <button
            type="button"
            className="timeline-disclosure"
            aria-expanded={subtitleStyleOpen}
            onClick={() => setSubtitleStyleOpen((open) => !open)}
          >
            {/* The marker is decorative: `aria-expanded` above is the state
                assistive tech reads, so a screen reader is not told "right
                pointing triangle". */}
            <span aria-hidden="true">{subtitleStyleOpen ? '▾' : '▸'}</span> Subtitle style
          </button>
          {subtitleStyleOpen && (
            <SubtitleStyleControls style={subtitleStyle} onCommit={onSetSubtitleStyle} />
          )}
        </div>
      )}

      {progressBarRow()}

      {entries.length === 0 ? (
        <p className="placeholder">
          The sequence is empty. Add clips from the media library to start building your edit.
        </p>
      ) : (
        <div className="sequence-lane">
          {/* The main section gets a subtitle like every other lane (#299):
              video clips, images, and color slates are the sequence. */}
          {sectionHeading(
            'sequence',
            'Sequence',
            'sequence-lane-heading',
            entries.map((entry) => entry.id),
          )}
        {!isFolded('sequence') && (
        <>
        {sequenceFadeControl('in')}
        <ol className="timeline-list" aria-label="Sequence">
          {entries.map((entry, index) => {
            const position = `${entry.name} at position ${index + 1}`
            // One confirmation for the ✕ and the ⋯'s Remove (#622).
            const entryRemoval: PendingRemoval = {
              name: position,
              consequence:
                'Transitions at its boundaries and any zooms or time remapping on it are removed with it.',
              action: () => onRemoveEntry(entry.id),
            }
            return (
              <li
                key={entry.id}
                className={rowClass('timeline-entry', entry.id)}
                data-selection-id={entry.id}
                aria-current={selectedIds.has(entry.id) ? 'true' : undefined}
                onClick={selectRow('entry', entry.id)}
                onMouseDown={keepTextSelection}
              >
                {/* Coverage at a glance (#180), like the audio lane's strip:
                    the entry's output interval against the sequence span.
                    Adjacent bars overlap exactly where transitions do. Kind
                    colors follow the media library's badges; a slate's bar
                    is its own color — the strip doubles as a swatch. */}
                <div className="audio-track-strip" aria-hidden="true">
                  <div
                    className={`audio-track-bar ${
                      isGapEntry(entry)
                        ? 'timeline-entry-bar-gap'
                        : isSlateEntry(entry)
                        ? 'timeline-entry-bar-slate'
                        : isStillEntry(entry)
                          ? 'timeline-entry-bar-image'
                          : 'timeline-entry-bar-video'
                    }`}
                    data-testid={`timeline-entry-bar-${index}`}
                    style={{
                      ...laneBar(entryStarts[index], entryOutputDuration(entry, remaps)),
                      ...(isSlateEntry(entry) && !isGapEntry(entry) ? { background: entry.color } : {}),
                    }}
                  >
                    {/* The clip's audio amplitude (#230), exactly the audio
                        lane's waveform (#191) — the decoder reads the audio
                        track out of the video container, and a soundless or
                        undecodable clip renders the plain bar. Stills and
                        slates have no audio to draw. */}
                    {!isStillEntry(entry) && (
                      <AudioWaveform
                        url={entry.url}
                        duration={entry.duration}
                        inPoint={entry.inPoint}
                        outPoint={entry.outPoint}
                        data-testid={`timeline-entry-waveform-${index}`}
                      />
                    )}
                  </div>
                </div>
                <div className="timeline-entry-main">
                  {collapseToggle(entry.id, position)}
                  {/* A recognizable still per row (#193): videos get a
                      captured frame of their trimmed range, images show
                      themselves scaled, and a slate's color is its identity —
                      a swatch, no capture. All decorative; the name stays
                      the accessible identification. */}
                  {isGapEntry(entry) ? (
                    /* A gap (#1147) shows nothing: an empty, outlined box. */
                    <span
                      className="clip-thumbnail clip-thumbnail-gap"
                      aria-hidden="true"
                      data-testid={`timeline-entry-thumbnail-${index}`}
                    />
                  ) : isSlateEntry(entry) ? (
                    <span
                      className="clip-thumbnail clip-thumbnail-swatch"
                      style={{ background: entry.color }}
                      aria-hidden="true"
                      data-testid={`timeline-entry-thumbnail-${index}`}
                    />
                  ) : isStillEntry(entry) ? (
                    <img
                      className="clip-thumbnail"
                      src={entry.url}
                      alt=""
                      aria-hidden="true"
                      data-testid={`timeline-entry-thumbnail-${index}`}
                    />
                  ) : (
                    <ClipThumbnail
                      url={entry.url}
                      inPoint={entry.inPoint}
                      data-testid={`timeline-entry-thumbnail-${index}`}
                    />
                  )}
                  {nameCell(entry.id, entry.name, position)}
                  <span className="clip-duration">{formatDuration(effectiveDuration(entry))}</span>
                  {/* One cluster, not loose buttons (#416's lesson): the
                      row's remaining actions stay together at its right
                      edge whatever the name's width. */}
                  <span className="timeline-row-actions">
                    <button
                      type="button"
                      aria-label={`Move ${position} up`}
                      disabled={index === 0}
                      onClick={() => onMoveEntry(entry.id, 'up')}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${position} down`}
                      disabled={index === entries.length - 1}
                      onClick={() => onMoveEntry(entry.id, 'down')}
                    >
                      ↓
                    </button>
                    {rowActionsMenu('entry', entry, position, {
                      removal: entryRemoval,
                      move: {
                        canMoveUp: index > 0,
                        canMoveDown: index < entries.length - 1,
                        onMove: (direction) => onMoveEntry(entry.id, direction),
                      },
                    })}
                    <button
                      type="button"
                      aria-label={`Remove ${position} from timeline`}
                      onClick={() => setPendingRemoval(entryRemoval)}
                    >
                      ✕
                    </button>
                  </span>
                </div>
                {!isCollapsed(entry.id) && entryBody(entry, index, position)}
              </li>
            )
          })}
        </ol>
        {sequenceFadeControl('out')}
        </>
        )}
        </div>
      )}

      {audioTracks.length > 0 && (
        <div className="audio-lane">
          {sectionHeading('audio', 'Audio', 'audio-lane-heading', audioTracks.map((track) => track.id))}
          {!isFolded('audio') && (
          <ol className="audio-track-list" aria-label="Audio tracks">
            {audioTracks.map((track, index) => {
              const position = `audio track ${track.name} at position ${index + 1}`
              const trackRemoval: PendingRemoval = {
                name: position,
                consequence: 'The clip itself stays in the media library.',
                action: () => onRemoveAudioTrack(track.id),
              }
              const trimmedLength = effectiveDuration(track)
              return (
                <li
                  key={track.id}
                  className={rowClass('audio-track', track.id)}
                  data-selection-id={track.id}
                  aria-current={selectedIds.has(track.id) ? 'true' : undefined}
                  onClick={selectRow('audio-track', track.id)}
                  onMouseDown={keepTextSelection}
                >
                  {/* Position/size at a glance; the numeric fields below are
                      the precise, accessible controls. */}
                  <div className="audio-track-strip" aria-hidden="true">
                    <div
                      className="audio-track-bar"
                      data-testid={`audio-track-bar-${index}`}
                      style={laneBar(track.offset, trimmedLength)}
                    >
                      <AudioWaveform
                        url={track.url}
                        duration={track.duration}
                        inPoint={track.inPoint}
                        outPoint={track.outPoint}
                        data-testid={`audio-track-waveform-${index}`}
                      />
                    </div>
                  </div>
                  <div className="audio-track-main">
                    {collapseToggle(track.id, position)}
                    {nameCell(track.id, track.name, position)}
                    <span className="clip-duration">{formatDuration(trimmedLength)}</span>
                    <span className="timeline-row-actions">
                      {rowActionsMenu('audio-track', track, position, {
                        removal: trackRemoval,
                        // End with video (#1040), Fit photos to this track
                        // (#1055) and Repeat to end of video (#1079): each
                        // greyed wherever the reducer would do nothing, by
                        // the same rule it reads.
                        timing: [
                          ...(onEndAudioTrackWithVideo === undefined
                            ? []
                            : [
                                {
                                  kind: 'action',
                                  label: 'End with video',
                                  title: 'Trim this track to end where the video ends, with a fade-out',
                                  disabled: endWithVideoOutPoint(timeline, track.id) === null,
                                  onSelect: () => onEndAudioTrackWithVideo(track.id),
                                } satisfies MenuItem,
                              ]),
                          ...(onFitPhotosToAudioTrack === undefined
                            ? []
                            : [
                                {
                                  kind: 'action',
                                  label: 'Fit photos to this track',
                                  title: 'Give every photo the same length, so the video ends where this track ends',
                                  disabled: fitPhotosShare(timeline, track.id) === null,
                                  onSelect: () => onFitPhotosToAudioTrack(track.id),
                                } satisfies MenuItem,
                              ]),
                          ...(onRepeatAudioTrackToEnd === undefined
                            ? []
                            : [
                                {
                                  kind: 'action',
                                  label: 'Repeat to end of video',
                                  title: 'Play this track again, back to back, until the video ends',
                                  disabled: repeatToEndPlan(timeline, track.id) === null,
                                  onSelect: () => onRepeatAudioTrackToEnd(track.id),
                                } satisfies MenuItem,
                              ]),
                        ],
                      })}
                      <button
                        type="button"
                        aria-label={`Remove ${position} from timeline`}
                        onClick={() => setPendingRemoval(trackRemoval)}
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                  {!isCollapsed(track.id) && audioTrackBody(track, position)}
                </li>
              )
            })}
          </ol>
          )}
        </div>
      )}

      {videoOverlays.length > 0 && (
        <div className="overlay-lane">
          {sectionHeading(
            'overlays',
            'Overlays',
            'overlay-lane-heading',
            videoOverlays.map((overlay) => overlay.id),
          )}
          {!isFolded('overlays') && (
          <ol className="video-overlay-list" aria-label="Overlay layers">
            {videoOverlays.map((overlay, index) => {
              const position = `overlay ${overlay.name} at position ${index + 1}`
              const overlayRemoval: PendingRemoval = {
                name: position,
                consequence: 'The clip itself stays in the media library.',
                action: () => onRemoveVideoOverlay(overlay.id),
              }
              // What the overlay occupies on screen: its trim, through its
              // speed segments and pauses (#700) — the bar and the length
              // shown, as an entry's remapped length is.
              const outputLength = overlayOutputDuration(overlay)
              // A still overlay (#294) has no source to trim and no audio:
              // its window is offset + duration, and the audio controls are
              // absent rather than disabled — there is nothing to control.
              const isImage = isImageOverlay(overlay)
              return (
                <li
                  key={overlay.id}
                  className={rowClass('video-overlay', overlay.id)}
                  data-selection-id={overlay.id}
                  aria-current={selectedIds.has(overlay.id) ? 'true' : undefined}
                  onClick={selectRow('video-overlay', overlay.id)}
                  onMouseDown={keepTextSelection}
                >
                  {/* Position/size at a glance, like the audio lane's strip;
                      the numeric fields below are the precise controls. */}
                  <div className="audio-track-strip" aria-hidden="true">
                    <div
                      className="audio-track-bar video-overlay-bar"
                      data-testid={`video-overlay-bar-${index}`}
                      style={laneBar(overlay.offset, outputLength)}
                    >
                      {/* A video overlay shows the same audio amplitude
                          visual as the sequence entries (#230); a still
                          overlay (#294) is soundless, so it shows none. */}
                      {!isImage && (
                        <AudioWaveform
                          url={overlay.url}
                          duration={overlay.duration}
                          inPoint={overlay.inPoint}
                          outPoint={overlay.outPoint}
                          data-testid={`video-overlay-waveform-${index}`}
                        />
                      )}
                    </div>
                  </div>
                  <div className="video-overlay-main">
                    {collapseToggle(overlay.id, position)}
                    {/* A video overlay gets the captured first frame of its
                        trim (#193); a still overlay shows the image itself,
                        exactly as a still sequence entry's row does (#140). */}
                    {isImage ? (
                      <img
                        className="clip-thumbnail"
                        src={overlay.url}
                        alt=""
                        aria-hidden="true"
                        data-testid={`video-overlay-thumbnail-${index}`}
                      />
                    ) : (
                      <ClipThumbnail
                        url={overlay.url}
                        inPoint={overlay.inPoint}
                        data-testid={`video-overlay-thumbnail-${index}`}
                      />
                    )}
                    {nameCell(overlay.id, overlay.name, position)}
                    <span className="clip-duration">{formatDuration(outputLength)}</span>
                    <span className="timeline-row-actions">
                      {rowActionsMenu('video-overlay', overlay, position, { removal: overlayRemoval })}
                      <button
                        type="button"
                        aria-label={`Remove ${position} from timeline`}
                        onClick={() => setPendingRemoval(overlayRemoval)}
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                  {!isCollapsed(overlay.id) && overlayBody(overlay, position)}
                </li>
              )
            })}
          </ol>
          )}
        </div>
      )}

      {shapeGroups.length > 0 && (
        <div className="shape-lane">
          {sectionHeading(
            'shapes',
            'Shapes',
            'shape-lane-heading',
            shapeGroups.map((group) => group.id),
          )}
          {!isFolded('shapes') && (
          <ol className="shape-group-list" aria-label="Shape groups">
            {shapeGroups.map((group, index) => {
              const position = `shape group at position ${index + 1}`
              const removal: PendingRemoval = {
                name: position,
                consequence: `Its ${group.shapes.length === 1 ? 'shape is' : `${group.shapes.length} shapes are`} discarded.`,
                action: () => onRemoveShapeGroup?.(group.id),
              }
              return (
                <li
                  key={group.id}
                  className={rowClass('shape-group', group.id)}
                  data-selection-id={group.id}
                  aria-current={selectedIds.has(group.id) ? 'true' : undefined}
                  onClick={selectRow('shape-group', group.id)}
                  onMouseDown={keepTextSelection}
                >
                  <div className="audio-track-strip" aria-hidden="true">
                    <div
                      className="audio-track-bar shape-group-bar"
                      data-testid={`shape-group-bar-${index}`}
                      style={laneBar(group.offset, group.duration)}
                    />
                  </div>
                  <div className="shape-group-main">
                    {collapseToggle(group.id, position)}
                    {nameCell(group.id, shapeGroupName(group), position, true)}
                    <span className="timeline-row-actions">
                      {rowActionsMenu('shape-group', group, position, { removal })}
                      <button
                        type="button"
                        aria-label={`Remove ${position} from timeline`}
                        onClick={() => setPendingRemoval(removal)}
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                  {!isCollapsed(group.id) && shapeGroupBody(group, position)}
                </li>
              )
            })}
          </ol>
          )}
        </div>
      )}

      {texts.length > 0 && (
        <div className="text-lane">
          {sectionHeading('text', 'Text', 'text-lane-heading', texts.map((text) => text.id))}
          {!isFolded('text') && (
          <ol className="text-overlay-list" aria-label="Text overlays">
            {texts.map((text, index) => {
              const position = `text overlay at position ${index + 1}`
              const textRemoval: PendingRemoval = {
                name: position,
                consequence: 'Its text content is discarded.',
                action: () => onRemoveText(text.id),
              }
              const set = (change: Partial<TextOverlaySpec>) =>
                onUpdateText(text.id, { ...textSpecOf(text), ...change })
              return (
                <li
                  key={text.id}
                  className={rowClass('text-overlay', text.id)}
                  data-selection-id={text.id}
                  aria-current={selectedIds.has(text.id) ? 'true' : undefined}
                  onClick={selectRow('text', text.id)}
                  onMouseDown={keepTextSelection}
                >
                  {/* Coverage at a glance (#180): the overlay's window
                      against the sequence span, like every other lane. */}
                  <div className="audio-track-strip" aria-hidden="true">
                    <div
                      className="audio-track-bar text-overlay-bar"
                      data-testid={`text-overlay-bar-${index}`}
                      style={laneBar(text.offset, text.duration)}
                    />
                  </div>
                  <div className="text-overlay-main">
                    {collapseToggle(text.id, position)}
                    {isCollapsed(text.id) ? (
                      /* Collapsed (#299): the content on one line, read-only
                         until expanded — the editor is a control block. */
                      <span className="text-overlay-summary" title={text.content}>
                        {text.content}
                      </span>
                    ) : (
                      <TextContentField
                        label={`Content of ${position}`}
                        value={text.content}
                        onCommit={(content) => set({ content })}
                      />
                    )}
                    {/* No Rename: this row shows the overlay's content
                        rather than a name, and carried no ✎ before #419
                        either. */}
                    <span className="timeline-row-actions">
                      {rowActionsMenu('text', text, position, { renamable: false, removal: textRemoval })}
                      <button
                        type="button"
                        aria-label={`Remove ${position} from timeline`}
                        onClick={() => setPendingRemoval(textRemoval)}
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                  {!isCollapsed(text.id) && textBody(text, position)}
                </li>
              )
            })}
          </ol>
          )}
        </div>
      )}

      {pendingPaste && copiedSettings && (
        <PasteSettingsDialog
          name={pendingPaste.name}
          groups={pendingPaste.groups}
          onCancel={() => setPendingPaste(null)}
          onApply={(chosen) => {
            onPasteSettings?.(
              pendingPaste.kind,
              pendingPaste.id,
              filterSettings(copiedSettings, chosen),
            )
            setPendingPaste(null)
          }}
        />
      )}
      {savingStyle && onSaveStyle !== undefined && (
        <SaveStyleDialog
          name={savingStyle.name}
          groups={savingStyle.groups}
          onSave={(name, chosen, replace) =>
            onSaveStyle({ name, settings: filterSettings(savingStyle.settings, chosen) }, replace)
          }
          onClose={closeSaveStyle}
        />
      )}
      {pastingToAll && copiedSettings && (
        <PasteSettingsToAllDialog
          groups={copiedSettingsGroups(copiedSettings)}
          rows={pasteTargetRows(timeline, copiedSettings)}
          onCancel={() => setPastingToAll(false)}
          onApply={(chosen, targets) => {
            onPasteSettingsToMany?.(targets, filterSettings(copiedSettings, chosen))
            setPastingToAll(false)
          }}
        />
      )}
      {entryCutConfirmation}
      {pendingRemoval && (
        <ConfirmDialog
          title={`Remove ${pendingRemoval.name}?`}
          body={pendingRemoval.consequence}
          confirmLabel="Remove"
          onCancel={() => setPendingRemoval(null)}
          onConfirm={() => {
            pendingRemoval.action()
            setPendingRemoval(null)
          }}
        />
      )}
    </section>
  )
}
