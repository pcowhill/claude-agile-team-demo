/**
 * Text overlays (#139): titles, subtitles, and labels drawn above the
 * composed video frame, as pure data and pure math. An overlay is anchored
 * to **sequence time** (offset + duration, exactly like an audio track's
 * window, #102): it covers both "title at the start" and "label during a
 * clip", and — the same decision as #102 — its offset is absolute and never
 * re-anchored or clamped by video edits, so shortening the sequence never
 * destructively retimes a title; an overlay whose window now lies past the
 * sequence's end simply never shows (playback stops at the sequence's end).
 *
 * This module owns the overlay types, the font registry (#859), validation and
 * clamping, and the visibility window; ownership, actions, and normalization
 * against the timeline live in `timeline.ts`, exactly as they do for time
 * remaps (#138).
 *
 * Position and size are resolution-independent: `x`/`y` are fractions of the
 * output frame (0..1, the overlay block's centre), and `size` is a fraction
 * of the frame's **height**, so the same overlay renders identically over a
 * 360p preview stage and a 4K export canvas (#142 is the export half).
 */

import { typedText } from './typewriter'

/** One font choice: an id stored in state/files, a UI label, and a CSS
 * stack. The core fonts are stacks of widely-available system fonts, so the
 * preview's DOM rendering and the canvas export (#142) resolve the same
 * stack to the same face with nothing to load; a plugin's font may carry a
 * `load` the export waits for (see `TextFontDefinition`). */
export interface TextFont {
  id: string
  label: string
  stack: string
}

/**
 * A font as the font registry holds it (#859): what a Font menu lists and
 * both renderers resolve. Built for the Font pack plugin (#856, part 2), and
 * shaped like the transition registry's definitions (#199, ADR 0003).
 */
export interface TextFontDefinition extends TextFont {
  /**
   * Makes the face available to the canvas, for a font that is not a system
   * stack — a webfont the plugin ships, typically through `FontFace` and
   * `document.fonts`. The export awaits it before drawing its first frame
   * (`loadTextFonts`), because a canvas `fillText` with a face that has not
   * loaded silently draws the stack's fallback instead. Absent for the core
   * fonts, which are system stacks and need nothing. May be called more
   * than once (once per export); a loader that has already loaded resolves
   * at once.
   */
  load?: () => Promise<void>
}

/**
 * The core fonts (#139): system stacks present on every mainstream
 * platform, so what the customer sees is what every viewer gets. The ids are
 * what state and project files store; the stacks are what CSS and canvas
 * `font` strings consume. They register into `fontRegistry` at startup, in
 * this order, which is Font-menu order; every reader goes through the
 * registry, so a plugin's font sits beside them (#859).
 */
export const CORE_TEXT_FONTS = [
  { id: 'sans', label: 'Sans-serif', stack: 'Arial, Helvetica, sans-serif' },
  { id: 'serif', label: 'Serif', stack: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Monospace', stack: '"Courier New", Courier, monospace' },
  { id: 'display', label: 'Display', stack: 'Impact, "Arial Black", sans-serif' },
] as const satisfies readonly TextFont[]

/**
 * A font id. A plain string since #859: plugins register fonts at runtime,
 * so the set is open, and validity is a registry question (`fontRegistry`),
 * not a type-level one, exactly as transition types became strings in #199.
 */
export type TextFontId = string

/**
 * The stack an id with no registered font renders in (#859): the core
 * sans-serif. Text keeps its stored id when the plugin that provided its
 * font is disabled (the #197 disable semantics tear down contributions, not
 * user edits), and the renderers must still draw it legibly.
 */
export const FALLBACK_TEXT_FONT_STACK: string = CORE_TEXT_FONTS[0].stack

/**
 * Registry of fonts, in registration order (which is Font-menu order). The
 * app uses the `fontRegistry` singleton; tests construct their own. Mirrors
 * the transition registry (#199): `register`/`unregister` are how a
 * plugin's fonts arrive and leave, and `subscribe` + `version` pair with
 * React's `useSyncExternalStore` so the Font menus re-read the registry
 * when plugins change it at runtime.
 */
export class FontRegistry {
  private readonly definitions = new Map<string, TextFontDefinition>()
  private readonly listeners = new Set<() => void>()
  /** Monotonic change counter — the snapshot for `useSyncExternalStore`. */
  version = 0

  /** Adds a font. A duplicate id is a programming error and throws. */
  register(definition: TextFontDefinition): void {
    if (this.definitions.has(definition.id)) {
      throw new Error(`Font '${definition.id}' is already registered.`)
    }
    this.definitions.set(definition.id, definition)
    this.notify()
  }

  /**
   * Removes a font — how a disabled plugin's fonts leave the Font menus.
   * Removing an id that is not registered is a no-op: a plugin's deactivate
   * must stay safe whatever order teardown runs in.
   */
  unregister(id: string): void {
    if (this.definitions.delete(id)) this.notify()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notify(): void {
    this.version++
    for (const listener of this.listeners) listener()
  }

  has(id: string): boolean {
    return this.definitions.has(id)
  }

  /** The definition for `id`, or undefined for an unregistered id — the
   * renderers fall back rather than throw (see `textFontStack`). */
  find(id: string): TextFontDefinition | undefined {
    return this.definitions.get(id)
  }

  /** All registered definitions, in registration order. */
  list(): TextFontDefinition[] {
    return [...this.definitions.values()]
  }
}

/**
 * Registers the core fonts in `CORE_TEXT_FONTS` order, so the Font menus
 * list them exactly as they always have. Exported so registry tests can
 * populate fresh instances; the app uses the singleton registration below.
 */
export function registerCoreFonts(registry: FontRegistry): void {
  for (const font of CORE_TEXT_FONTS) registry.register({ ...font })
}

/** The app's registry. The core fonts register into it at startup. */
export const fontRegistry = new FontRegistry()
registerCoreFonts(fontRegistry)

/** The CSS font-family stack for a stored font id: the registered font's,
 * or the core sans-serif for an id no registered font covers. */
export function textFontStack(id: TextFontId, registry: FontRegistry = fontRegistry): string {
  return registry.find(id)?.stack ?? FALLBACK_TEXT_FONT_STACK
}

/** Whether a registered font has this id — the open flow's check, once the
 * file's plugins are settled (`unregisteredTextFonts`). */
export function isTextFontId(value: string, registry: FontRegistry = fontRegistry): boolean {
  return registry.has(value)
}

/**
 * The font ids in `ids` that no registered font covers — what the
 * project-open flow checks *after* plugin dependencies are settled (#859,
 * as #199 does for transition types): an id still unknown then is either a
 * corrupt file or one saved by a newer build, and opening it would silently
 * render the fallback.
 */
export function unregisteredTextFonts(
  ids: Iterable<string>,
  registry: FontRegistry = fontRegistry,
): string[] {
  return [...new Set(ids)].filter((id) => !registry.has(id))
}

/**
 * Makes every font in `ids` that has a loader available, and settles when
 * all have loaded (#859): the export awaits it before its first frame. Ids
 * with no registered font, or whose font needs no loading (the core
 * fonts), contribute nothing, so with only core fonts it settles at once.
 */
export async function loadTextFonts(
  ids: Iterable<string>,
  registry: FontRegistry = fontRegistry,
): Promise<void> {
  const loads: Promise<void>[] = []
  for (const id of new Set(ids)) {
    const load = registry.find(id)?.load
    if (load !== undefined) loads.push(load())
  }
  await Promise.all(loads)
}

/**
 * Whether a font id is acceptable in timeline state: any non-empty string.
 * Whether it is *registered* is deliberately not asked here (#859): text
 * keeps its id after its plugin is disabled, and must stay editable —
 * moving or retyping it re-validates the whole spec, font included. The
 * Font menus offer only registered fonts, and the open flow refuses a file
 * naming an unknown one (`unregisteredTextFonts`).
 */
function isStoredTextFontId(value: unknown): boolean {
  return typeof value === 'string' && value !== ''
}

/**
 * Size bounds, as fractions of the frame height. The floor keeps a typo from
 * storing invisible text (which would read as "my title vanished"); the
 * ceiling is one full frame height for a single line — larger could never
 * fit the frame at all.
 */
export const MIN_TEXT_SIZE = 0.01
export const MAX_TEXT_SIZE = 1

/**
 * A text overlay's editable fields (#139). `content` may span multiple
 * lines (embedded newlines break lines; there is no automatic wrapping, so
 * rendering is deterministic and a canvas export can reproduce it line by
 * line).
 */
export interface TextOverlaySpec {
  /** The text shown. Multi-line via embedded newlines; never empty. */
  content: string
  /** Seconds into the composed timeline where the overlay appears. ≥ 0. */
  offset: number
  /** Seconds the overlay stays visible. > 0. */
  duration: number
  /** Centre of the overlay block, as a fraction of frame width (0..1). */
  x: number
  /** Centre of the overlay block, as a fraction of frame height (0..1). */
  y: number
  /** A font id (`fontRegistry`); one no registered font covers renders in
   * the fallback stack (#859). */
  font: TextFontId
  /** Line height as a fraction of the frame height (MIN..MAX_TEXT_SIZE). */
  size: number
  /** Any 24-bit color as lowercase #rrggbb — the slate rule (#143). */
  color: string
  bold: boolean
  italic: boolean
  /**
   * Fade durations in seconds (#177): opacity ramps 0→1 over the first
   * `fadeIn` seconds of the window and 1→0 over the last `fadeOut` seconds.
   * Absent means no fade — today's instant appearance. Clamping keeps the
   * pair within the overlay's duration (see `clampTextOverlay`), the same
   * rule audio-track fades follow (#104).
   */
  fadeIn?: number
  fadeOut?: number
  /**
   * How the text enters, when it does more than fade in (#1422), and over
   * how many seconds. Absent is the *Fade in* entrance, which every text
   * saved before it reads as. It takes `fadeIn`'s place in the window, as a
   * shape group's draw-on does (#690): a text never holds this and a
   * fade-in above 0 together, and `clampTextOverlay` fits it there as it
   * fits a fade-in.
   */
  entrance?: TextEntrance
  /**
   * How the text leaves, when it does more than fade out (#1424): an
   * entrance played backwards over the end of its window. Absent is the
   * *Fade out* exit, which every text saved before it reads as. It takes
   * `fadeOut`'s place as `entrance` takes `fadeIn`'s: a text never holds
   * this and a fade-out above 0 together.
   */
  exit?: TextExit
  /**
   * Subtitle-import provenance (#249): `true` on overlays created by the
   * SRT import, absent on hand-made ones — the persisted marker the default
   * subtitle style (#250) targets. Absent-as-default like every
   * optional field, so subtitle-free projects are unchanged; the marker
   * says where the overlay came from and changes nothing about how it
   * renders or edits.
   */
  subtitle?: boolean
  /**
   * Which style fields this subtitle overlay owns individually (#250):
   * present only on `subtitle: true` overlays the user has restyled by
   * hand, listing the fields (in `SUBTITLE_STYLE_FIELDS` order, no
   * duplicates) that a later default-subtitle-style edit must leave alone —
   * the overlay's other style fields keep following the default. Absent
   * means the overlay follows the default entirely; hand-made overlays
   * never carry the key (the default never touches them at all).
   */
  styleOverrides?: SubtitleStyleField[]
}

/** The entrances a text overlay can make (#1422, #1423), in the menu's order. */
export const TEXT_ENTRANCES = ['fade', 'slide-up', 'pop', 'typewriter'] as const
export type TextEntranceChoice = (typeof TEXT_ENTRANCES)[number]
/** Every entrance but *Fade in*, which is stored as `fadeIn`. */
export type TextEntranceKind = Exclude<TextEntranceChoice, 'fade'>

/** A stored entrance: which one, and its length in seconds. > 0. */
export interface TextEntrance {
  kind: TextEntranceKind
  duration: number
}

export const TEXT_ENTRANCE_LABELS: Record<TextEntranceChoice, string> = {
  fade: 'Fade in',
  'slide-up': 'Slide up',
  pop: 'Pop',
  typewriter: 'Typewriter',
}

/** Seconds an entrance or an exit takes when the text had no fade to keep. */
export const DEFAULT_TEXT_ENTRANCE = 0.5

/** The exits a text overlay can make (#1424), in the menu's order: each entrance, played backwards. */
export const TEXT_EXITS = ['fade', 'slide-down', 'pop', 'typewriter'] as const
export type TextExitChoice = (typeof TEXT_EXITS)[number]
/** Every exit but *Fade out*, which is stored as `fadeOut`. */
export type TextExitKind = Exclude<TextExitChoice, 'fade'>

/** A stored exit: which one, and its length in seconds. > 0. */
export interface TextExit {
  kind: TextExitKind
  duration: number
}

export const TEXT_EXIT_LABELS: Record<TextExitChoice, string> = {
  fade: 'Fade out',
  'slide-down': 'Slide down',
  pop: 'Pop',
  typewriter: 'Typewriter',
}

/** The entrance each exit plays backwards. */
const ENTRANCE_OF_EXIT: Record<TextExitChoice, TextEntranceChoice> = {
  fade: 'fade',
  'slide-down': 'slide-up',
  pop: 'pop',
  typewriter: 'typewriter',
}

/** Whether a value names an entrance that is stored as one. */
export function isTextEntranceKind(value: unknown): value is TextEntranceKind {
  return value !== 'fade' && (TEXT_ENTRANCES as readonly unknown[]).includes(value)
}

/** What the Entrance menu shows for a text, or for its copied style. */
export function textEntranceChoice(text: Pick<TextOverlaySpec, 'entrance'>): TextEntranceChoice {
  return text.entrance?.kind ?? 'fade'
}

/**
 * The text, or its copied style, with its entrance switched (#1422), by the
 * rule a shape group's switch follows (`withShapeEntrance`, #690): the
 * length moves with the entrance, so a fade-in becomes a slide of the same
 * length and back. A text with no fade-in takes `DEFAULT_TEXT_ENTRANCE`, or
 * its whole window if that is shorter. Same object when the entrance is
 * already the one asked for.
 */
export function withTextEntrance<T extends { fadeIn?: number; entrance?: TextEntrance }>(
  text: T,
  choice: TextEntranceChoice,
  window = Infinity,
): T {
  if (textEntranceChoice(text) === choice) return text
  const { entrance, ...rest } = text
  if (choice === 'fade') return { ...rest, fadeIn: entrance?.duration ?? 0 } as T
  const kept = entrance?.duration ?? text.fadeIn ?? 0
  const duration = kept > 0 ? kept : Math.min(DEFAULT_TEXT_ENTRANCE, window)
  return { ...rest, fadeIn: 0, entrance: { kind: choice, duration } } as T
}

/** Whether a value names an exit that is stored as one. */
export function isTextExitKind(value: unknown): value is TextExitKind {
  return value !== 'fade' && (TEXT_EXITS as readonly unknown[]).includes(value)
}

/** What the Exit menu shows for a text, or for its copied style. */
export function textExitChoice(text: Pick<TextOverlaySpec, 'exit'>): TextExitChoice {
  return text.exit?.kind ?? 'fade'
}

/** The text, or its copied style, with its exit switched (#1424), by the rule `withTextEntrance` follows. */
export function withTextExit<T extends { fadeOut?: number; exit?: TextExit }>(
  text: T,
  choice: TextExitChoice,
  window = Infinity,
): T {
  if (textExitChoice(text) === choice) return text
  const { exit, ...rest } = text
  if (choice === 'fade') return { ...rest, fadeOut: exit?.duration ?? 0 } as T
  const kept = exit?.duration ?? text.fadeOut ?? 0
  const duration = kept > 0 ? kept : Math.min(DEFAULT_TEXT_ENTRANCE, window)
  return { ...rest, fadeOut: 0, exit: { kind: choice, duration } } as T
}

/** A text overlay in the timeline state. The id is the edit handle. */
export type TextOverlay = TextOverlaySpec & { id: string }

/** What the "+ Text" control adds (#139): a centred white title. */
export const DEFAULT_TEXT: TextOverlaySpec = {
  content: 'Title',
  offset: 0,
  duration: 3,
  x: 0.5,
  y: 0.5,
  font: 'sans',
  size: 0.08,
  color: '#ffffff',
  bold: false,
  italic: false,
}

/**
 * Line height, as a multiple of the type size, shared by every renderer of
 * an overlay: `.preview-text` in PreviewPlayer.css mirrors this value (CSS
 * cannot import it), and the export's canvas draw (#142) consumes it
 * directly. The two must agree, or a multi-line block would occupy a
 * different height in the exported file than in the preview.
 */
export const TEXT_LINE_HEIGHT = 1.2

/** Lowercase #rrggbb — the one shape `<input type="color">` reads and
 * writes, matching the slate color rule (#143) so saved files never carry
 * the same color in two spellings. */
const TEXT_COLOR_PATTERN = /^#[0-9a-f]{6}$/

export function isValidTextColor(color: string): boolean {
  return TEXT_COLOR_PATTERN.test(color)
}

/**
 * Whether a spec is acceptable input at all: non-empty content, finite
 * numbers, a positive duration (a zero-length window is not an overlay,
 * mirroring the zero-duration transition rule), a known font, a storable
 * color, and boolean toggles. Out-of-range positions and sizes are not
 * rejected here — they clamp (see `clampTextOverlay`), like a zoom centre.
 */
export function isValidTextOverlaySpec(spec: TextOverlaySpec): boolean {
  return (
    typeof spec.content === 'string' &&
    spec.content !== '' &&
    Number.isFinite(spec.offset) &&
    Number.isFinite(spec.duration) &&
    spec.duration > 0 &&
    Number.isFinite(spec.x) &&
    Number.isFinite(spec.y) &&
    Number.isFinite(spec.size) &&
    isStoredTextFontId(spec.font) &&
    isValidTextColor(spec.color) &&
    typeof spec.bold === 'boolean' &&
    typeof spec.italic === 'boolean' &&
    (spec.fadeIn === undefined || Number.isFinite(spec.fadeIn)) &&
    (spec.fadeOut === undefined || Number.isFinite(spec.fadeOut)) &&
    // An entrance (#1422) is one of the kinds, over a positive time, and
    // stands in the fade-in's place, never beside one.
    (spec.entrance === undefined ||
      (isTextEntranceKind(spec.entrance.kind) &&
        Number.isFinite(spec.entrance.duration) &&
        spec.entrance.duration > 0 &&
        !((spec.fadeIn ?? 0) > 0))) &&
    // An exit (#1424), the same in the fade-out's place.
    (spec.exit === undefined ||
      (isTextExitKind(spec.exit.kind) &&
        Number.isFinite(spec.exit.duration) &&
        spec.exit.duration > 0 &&
        !((spec.fadeOut ?? 0) > 0))) &&
    (spec.subtitle === undefined || typeof spec.subtitle === 'boolean') &&
    // Style overrides (#250) only mean anything on a subtitle overlay, and
    // must name known style fields with no repeats.
    (spec.styleOverrides === undefined ||
      (spec.subtitle === true &&
        Array.isArray(spec.styleOverrides) &&
        spec.styleOverrides.every((field) => (SUBTITLE_STYLE_FIELDS as readonly string[]).includes(field)) &&
        new Set(spec.styleOverrides).size === spec.styleOverrides.length))
  )
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/**
 * Clamps one overlay's continuous fields into their ranges: offset at 0 but
 * unbounded above (the allowed-tail decision — see the module comment),
 * centre within the frame, size within its bounds, and fades (#177)
 * non-negative with the pair never exceeding the duration — `fadeIn` keeps
 * its value first and `fadeOut` absorbs the shortfall, the audio-track fade
 * rule (#104). An entrance (#1422) takes the fade-in's place in that rule,
 * and an exit (#1424) the fade-out's; an exit left no time at all is gone,
 * since a stored one lasts longer than 0.
 * Returns the same object when nothing changes, so no-op edits
 * are cheap to detect.
 */
export function clampTextOverlay(text: TextOverlay): TextOverlay {
  const offset = Math.max(0, text.offset)
  const x = clamp(text.x, 0, 1)
  const y = clamp(text.y, 0, 1)
  const size = clamp(text.size, MIN_TEXT_SIZE, MAX_TEXT_SIZE)
  const fadeIn = clamp(text.fadeIn ?? 0, 0, text.duration)
  const entering = Math.min(text.entrance?.duration ?? 0, text.duration)
  const left = text.duration - Math.max(fadeIn, entering)
  const fadeOut = clamp(text.fadeOut ?? 0, 0, left)
  const leaving = Math.min(text.exit?.duration ?? 0, left)
  if (
    offset === text.offset &&
    x === text.x &&
    y === text.y &&
    size === text.size &&
    fadeIn === (text.fadeIn ?? 0) &&
    fadeOut === (text.fadeOut ?? 0) &&
    entering === (text.entrance?.duration ?? 0) &&
    leaving === (text.exit?.duration ?? 0)
  ) {
    return text
  }
  const { exit, ...rest } = text
  return {
    ...rest,
    offset,
    x,
    y,
    size,
    fadeIn,
    fadeOut,
    ...(text.entrance === undefined ? {} : { entrance: { kind: text.entrance.kind, duration: entering } }),
    ...(exit === undefined || leaving <= 0 ? {} : { exit: { kind: exit.kind, duration: leaving } }),
  }
}

export function textOverlaysEqual(a: TextOverlay, b: TextOverlay): boolean {
  return (
    a.id === b.id &&
    a.content === b.content &&
    a.offset === b.offset &&
    a.duration === b.duration &&
    a.x === b.x &&
    a.y === b.y &&
    a.font === b.font &&
    a.size === b.size &&
    a.color === b.color &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    (a.fadeIn ?? 0) === (b.fadeIn ?? 0) &&
    (a.fadeOut ?? 0) === (b.fadeOut ?? 0) &&
    a.entrance?.kind === b.entrance?.kind &&
    a.entrance?.duration === b.entrance?.duration &&
    a.exit?.kind === b.exit?.kind &&
    a.exit?.duration === b.exit?.duration &&
    (a.subtitle ?? false) === (b.subtitle ?? false) &&
    // Overrides are stored normalized (canonical order, no repeats — see
    // normalizeStyleOverrides), so positional comparison is equality.
    (a.styleOverrides ?? []).length === (b.styleOverrides ?? []).length &&
    (a.styleOverrides ?? []).every((field, index) => field === (b.styleOverrides ?? [])[index])
  )
}

/**
 * Whether the overlay is visible at a sequence time. Half-open on the end —
 * at `offset + duration` the overlay has just disappeared — matching how an
 * audio track's window ends (#102/#103).
 */
export function textActiveAt(text: TextOverlay, sequenceTime: number): boolean {
  return sequenceTime >= text.offset && sequenceTime < text.offset + text.duration
}

/** How far below its place *Slide up* starts, in multiples of the type size. */
export const SLIDE_UP_DISTANCE = 1
/** The scale *Pop* starts from. */
export const POP_START_SCALE = 0.3
/** The part of a *Pop* over which the text goes from invisible to full. */
const POP_FADE = 1 / 3

/** Fast at first and slow at the end: how *Slide up* settles. 0→0, 1→1. */
const easeOut = (t: number) => 1 - (1 - t) ** 2
/**
 * Passes 1 by a tenth just after halfway, then comes back to it: *Pop*'s
 * overshoot. The usual "ease-out-back" curve. 0→0, 1→1.
 */
const easeOutBack = (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2

/** How a text is drawn at one moment, against its own place and size. */
export interface TextMotion {
  /** How far below its centre it stands, as a fraction of the frame height. */
  offsetY: number
  /** Its size as a multiple of its own, about its centre. */
  scale: number
  opacity: number
  /**
   * The beginning of its content that shows, while *Typewriter* types it
   * (#1423) or takes it away again (#1424). The rest is not drawn, but keeps
   * its room. Absent while the whole text shows.
   */
  typed?: string
}

/**
 * The text `elapsed` seconds into an entrance: linear 0→1 for a fade-in
 * (#177); lower and rising for *Slide up*, small and growing for *Pop*
 * (#1422), each with an opacity of its own; and its first letters, in full,
 * for *Typewriter* (#1423). Once it is over the offset is exactly 0 and the
 * scale and the opacity exactly 1.
 */
function entranceMotion(text: TextOverlay, entrance: TextEntranceChoice, duration: number, elapsed: number): TextMotion {
  const progress = duration > 0 ? Math.min(elapsed / duration, 1) : 1
  if (progress === 1) return { offsetY: 0, scale: 1, opacity: 1 }
  switch (entrance) {
    case 'fade':
      return { offsetY: 0, scale: 1, opacity: progress }
    case 'slide-up':
      return { offsetY: SLIDE_UP_DISTANCE * text.size * (1 - easeOut(progress)), scale: 1, opacity: progress }
    case 'pop':
      return {
        offsetY: 0,
        scale: POP_START_SCALE + (1 - POP_START_SCALE) * easeOutBack(progress),
        opacity: Math.min(progress / POP_FADE, 1),
      }
    case 'typewriter': {
      const typed = typedText(text.content, progress)
      return { offsetY: 0, scale: 1, opacity: 1, ...(typed === text.content ? {} : { typed }) }
    }
  }
}

/**
 * The text's place, size and opacity at a sequence time: opacity 0 outside
 * the window, otherwise its entrance, or the fade-in that stands for one,
 * and its exit (#1424). An exit is the same entrance read from the window's
 * end: the picture some time before the end is the one the entrance shows
 * that time after its start. The two never overlap (`clampTextOverlay`), so
 * at most one of them moves the text; where fades meet, the lower opacity
 * counts, the audio-track envelope shape (`audioTrackGainAt`, #104).
 *
 * The single source of truth for both renderers: the preview sets it as the
 * element's CSS transform and opacity and hides what is not typed, and the
 * export draws the canvas text from it (#66 pattern), so neither an entrance
 * nor an exit can render differently in the two.
 */
export function textMotionAt(text: TextOverlay, sequenceTime: number): TextMotion {
  if (!textActiveAt(text, sequenceTime)) return { offsetY: 0, scale: 1, opacity: 0 }
  const into = sequenceTime - text.offset
  const arriving = entranceMotion(text, textEntranceChoice(text), text.entrance?.duration ?? text.fadeIn ?? 0, into)
  const leaving = entranceMotion(
    text,
    ENTRANCE_OF_EXIT[textExitChoice(text)],
    text.exit?.duration ?? text.fadeOut ?? 0,
    text.duration - into,
  )
  const typed = arriving.typed ?? leaving.typed
  return {
    offsetY: arriving.offsetY + leaving.offsetY,
    scale: arriving.scale * leaving.scale,
    opacity: Math.min(arriving.opacity, leaving.opacity),
    ...(typed === undefined ? {} : { typed }),
  }
}

/**
 * The default subtitle style (#250): the style fields the SRT import (#249)
 * stamps on every cue, editable per project so all imported subtitles
 * restyle at once. Subtitle overlays keep **storing their effective style
 * in their own fields** — editing the default rewrites the non-overridden
 * fields of every `subtitle: true` overlay (see `applySubtitleStyle`), so
 * the preview and export render restyled subtitles through the existing
 * text draw path with zero new rendering code. Timing (`offset`/`duration`)
 * and `content` come from the cue, never from the style; fades, an
 * entrance and an exit are not part of the subtitle look either.
 */

/** The style fields the default subtitle style governs, in canonical
 * (stored) order — position, then type, then color and emphasis. */
export const SUBTITLE_STYLE_FIELDS = [
  'x',
  'y',
  'font',
  'size',
  'color',
  'bold',
  'italic',
] as const

export type SubtitleStyleField = (typeof SUBTITLE_STYLE_FIELDS)[number]

/** The default subtitle style's shape: exactly the text-overlay style
 * surface, every field present (the *stored project default* may be absent
 * as a whole — absent means this built-in default — but a style value is
 * always complete). */
export type SubtitleStyle = Pick<TextOverlaySpec, SubtitleStyleField>

/**
 * The built-in subtitle style (#249): bottom-center, a readable caption
 * size, white sans-serif — what every imported cue starts as, and what a
 * project's stored default is measured against (a stored default equal to
 * this normalizes to no key at all, keeping style-free projects
 * byte-identical).
 */
export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  x: 0.5,
  y: 0.9,
  font: 'sans',
  size: 0.05,
  color: '#ffffff',
  bold: false,
  italic: false,
}

/** Whether a style is acceptable input at all — the text-overlay rule over
 * just the style fields. Out-of-range positions and sizes clamp
 * (`clampSubtitleStyle`), like the overlay's own. */
export function isValidSubtitleStyle(style: SubtitleStyle): boolean {
  return (
    Number.isFinite(style.x) &&
    Number.isFinite(style.y) &&
    Number.isFinite(style.size) &&
    isStoredTextFontId(style.font) &&
    isValidTextColor(style.color) &&
    typeof style.bold === 'boolean' &&
    typeof style.italic === 'boolean'
  )
}

/** Clamps the style's continuous fields exactly as `clampTextOverlay`
 * clamps an overlay's: centre within the frame, size within its bounds.
 * Returns the same object when nothing changes. */
export function clampSubtitleStyle(style: SubtitleStyle): SubtitleStyle {
  const x = clamp(style.x, 0, 1)
  const y = clamp(style.y, 0, 1)
  const size = clamp(style.size, MIN_TEXT_SIZE, MAX_TEXT_SIZE)
  if (x === style.x && y === style.y && size === style.size) return style
  return { ...style, x, y, size }
}

export function subtitleStylesEqual(a: SubtitleStyle, b: SubtitleStyle): boolean {
  return SUBTITLE_STYLE_FIELDS.every((field) => a[field] === b[field])
}

/**
 * The canonical stored form of a project's default subtitle style (#250):
 * clamped, and `undefined` — no key at all — when equal to the built-in
 * default, so never-customized projects stay byte-identical to earlier
 * output (the #192/#232/#255 absent-as-default rule).
 */
export function normalizeSubtitleStyle(style: SubtitleStyle): SubtitleStyle | undefined {
  const clamped = clampSubtitleStyle(style)
  if (subtitleStylesEqual(clamped, DEFAULT_SUBTITLE_STYLE)) return undefined
  return {
    x: clamped.x,
    y: clamped.y,
    font: clamped.font,
    size: clamped.size,
    color: clamped.color,
    bold: clamped.bold,
    italic: clamped.italic,
  }
}

/**
 * The canonical stored form of an overlay's override list: unique fields in
 * `SUBTITLE_STYLE_FIELDS` order, `undefined` — no key — when empty, so the
 * same override set is never stored two ways.
 */
export function normalizeStyleOverrides(
  fields: readonly SubtitleStyleField[],
): SubtitleStyleField[] | undefined {
  const present = new Set(fields)
  if (present.size === 0) return undefined
  return SUBTITLE_STYLE_FIELDS.filter((field) => present.has(field))
}

/** The style fields whose values differ between two specs — what a
 * `text-updated` edit on a subtitle overlay marks as overridden (#250). */
export function changedStyleFields(
  a: Pick<TextOverlaySpec, SubtitleStyleField>,
  b: Pick<TextOverlaySpec, SubtitleStyleField>,
): SubtitleStyleField[] {
  return SUBTITLE_STYLE_FIELDS.filter((field) => a[field] !== b[field])
}

/**
 * One subtitle overlay after a default-style edit (#250): every style field
 * the overlay has not individually overridden takes the new default's
 * value; overridden fields — and everything that is not style (content,
 * timing, fades, provenance) — stay untouched. Returns the same object when
 * nothing changes, so a no-op restyle is free.
 */
export function applySubtitleStyle(text: TextOverlay, style: SubtitleStyle): TextOverlay {
  const overridden = new Set(text.styleOverrides ?? [])
  const changed = SUBTITLE_STYLE_FIELDS.filter(
    (field) => !overridden.has(field) && text[field] !== style[field],
  )
  if (changed.length === 0) return text
  const next = { ...text }
  for (const field of changed) {
    // Field-by-field so overridden values survive verbatim; the loop only
    // ever writes a style field with that same field's value.
    ;(next as Record<SubtitleStyleField, SubtitleStyle[SubtitleStyleField]>)[field] = style[field]
  }
  return next
}
