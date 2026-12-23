import type { CopiedSettings, SettingsElement, SettingsElementKind, SettingsGroup } from './settingsClipboard'
import {
  SETTINGS_GROUPS,
  compatibleSettingsGroups,
  copiedSettingsGroups,
  filterSettings,
  heldSettingsGroups,
} from './settingsClipboard'
import {
  asBackgroundFill,
  asBoolean,
  asColorAdjustments,
  asCrop,
  asFraction,
  asMainsHz,
  asNonNegative,
  asOrientation,
  asRecord,
  asString,
  asTextEntrance,
  asTextExit,
  asVolume,
} from './projectFile'
import { storageName } from './storageNames'
import { MAX_TEXT_SIZE, MIN_TEXT_SIZE, isValidTextColor } from './textOverlay'

/**
 * Saved styles (#1426, from the approved #1421): a row's settings kept under
 * a name, in this browser, to paste onto a row of any project. A style is a
 * set of groups as Copy settings makes it (`settingsClipboard.ts`), so
 * applying one is an ordinary paste and one undo step, and it is a copy:
 * nothing links it to the rows it was used on.
 *
 * Kept in localStorage like the settings (#286), and outside the project
 * file: it describes how this person's videos look, across projects.
 */

export const SAVED_STYLES_KEY = storageName('browser-video-editor.saved-styles')

/** The longest name a style can have: a menu item, not a description. */
export const MAX_STYLE_NAME_LENGTH = 60

/**
 * The groups a style leaves out, because they say where something is in one
 * element rather than how it looks. A shape group's *Timing and fades* is
 * its moment. *Spotlight* and *Redact* are regions drawn over one clip's
 * picture, at times in that clip. A style holding them would also be
 * dangerous: a group pastes its effective value, so one saved from a clip
 * with nothing redacted would remove the redactions of every clip it was
 * applied to, and applying a style shows no checklist.
 */
const NOT_A_LOOK = ['shape-timing', 'spotlight', 'redaction'] as const satisfies readonly SettingsGroup[]
type StyleGroup = Exclude<SettingsGroup, (typeof NOT_A_LOOK)[number]>

const isStyleGroup = (group: SettingsGroup): group is StyleGroup =>
  !(NOT_A_LOOK as readonly SettingsGroup[]).includes(group)

export interface SavedStyle {
  name: string
  settings: CopiedSettings
}

/** The groups of a row a style can keep, canonical order. Empty for a slate and a shape group. */
export const styleGroupsOf = (kind: SettingsElementKind, element: SettingsElement): SettingsGroup[] =>
  heldSettingsGroups(kind, element).filter(isStyleGroup)

/** The styles that hold at least one group the row holds. */
export const stylesFor = (
  styles: readonly SavedStyle[],
  kind: SettingsElementKind,
  element: SettingsElement,
): SavedStyle[] =>
  styles.filter(({ settings }) => compatibleSettingsGroups(settings, kind, element).length > 0)

/** What applying a style to a row pastes: the groups the row holds. */
export const styleSettingsFor = (
  style: SavedStyle,
  kind: SettingsElementKind,
  element: SettingsElement,
): CopiedSettings =>
  filterSettings(style.settings, compatibleSettingsGroups(style.settings, kind, element))

/** Two names are one style's when they differ only in case and outer spaces. */
const sameName = (a: string, b: string): boolean =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()

type Read<T> = (value: unknown, path: string) => T

/**
 * A reader for every field of a group. The mapped type is the point: a
 * field added to a group's settings fails to compile here until it is read,
 * so Copy settings cannot come to carry something a saved style loses.
 */
type FieldReaders<T> = { [K in keyof T]-?: Read<T[K]> }

function reads<T extends object>(fields: FieldReaders<T>): Read<T> {
  return (value, path) => {
    const raw = asRecord(value, path)
    const result: Partial<T> = {}
    for (const key of Object.keys(fields) as (keyof T & string)[]) {
      const field = fields[key](raw[key], `${path}.${key}`)
      if (field !== undefined) result[key] = field
    }
    return result as T
  }
}

/** Absent stays absent: the group's identity, or a field its source has not. */
const optional =
  <T>(read: Read<T>): Read<T | undefined> =>
  (value, path) =>
    value === undefined ? undefined : read(value, path)

/** Each group read as a project file reads the same values. */
const READERS: { [G in StyleGroup]: Read<NonNullable<CopiedSettings[G]>> } = {
  color: reads<NonNullable<CopiedSettings['color']>>({ adjustments: optional(asColorAdjustments) }),
  orientation: reads<NonNullable<CopiedSettings['orientation']>>({ orientation: optional(asOrientation) }),
  crop: reads<NonNullable<CopiedSettings['crop']>>({ crop: optional(asCrop) }),
  'background-fill': reads<NonNullable<CopiedSettings['background-fill']>>({
    fill: optional(asBackgroundFill),
  }),
  'audio-volume': reads<NonNullable<CopiedSettings['audio-volume']>>({
    volume: asVolume,
    muted: optional(asBoolean),
  }),
  'clean-up': reads<NonNullable<CopiedSettings['clean-up']>>({ cleanUpHz: optional(asMainsHz) }),
  'audio-fades': reads<NonNullable<CopiedSettings['audio-fades']>>({
    fadeIn: asNonNegative,
    fadeOut: asNonNegative,
  }),
  'text-style': reads<NonNullable<CopiedSettings['text-style']>>({
    x: asFraction,
    y: asFraction,
    font: asString,
    size: (value, path) => {
      const size = asNonNegative(value, path)
      if (size < MIN_TEXT_SIZE || size > MAX_TEXT_SIZE) throw new Error(`${path} is out of range`)
      return size
    },
    color: (value, path) => {
      const color = asString(value, path)
      if (!isValidTextColor(color)) throw new Error(`${path} is not a lowercase #rrggbb color`)
      return color
    },
    bold: asBoolean,
    italic: asBoolean,
    fadeIn: asNonNegative,
    fadeOut: asNonNegative,
    entrance: optional(asTextEntrance),
    exit: optional(asTextExit),
  }),
}

/** Equal as JSON, whatever order the keys come in. */
function sameJson(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b
  const [left, right] = [a, b] as [Record<string, unknown>, Record<string, unknown>]
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...keys].every((key) => sameJson(left[key], right[key]))
}

/**
 * One stored style, or `undefined` when this build cannot read all of it: a
 * group or a field it does not know, or a value out of range. Reading back
 * less than was stored would paste a different look under the same name, so
 * the reading must equal what is stored.
 */
function readStyle(stored: unknown): SavedStyle | undefined {
  try {
    const raw = asRecord(stored, 'style')
    const name = asString(raw.name, 'style.name')
    if (name.trim() !== name || name.length > MAX_STYLE_NAME_LENGTH) return undefined
    const rawSettings = asRecord(raw.settings, 'style.settings')
    const settings: Partial<Record<StyleGroup, unknown>> = {}
    for (const group of Object.keys(READERS) as StyleGroup[]) {
      if (rawSettings[group] !== undefined) {
        settings[group] = READERS[group](rawSettings[group], `style.settings.${group}`)
      }
    }
    if (Object.keys(settings).length === 0) return undefined
    const style: SavedStyle = { name, settings: settings as CopiedSettings }
    return sameJson(style, stored) ? style : undefined
  } catch {
    return undefined
  }
}

/** The slice of Storage this needs; injectable so tests stay deterministic. */
export type SavedStylesStorage = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): SavedStylesStorage | null {
  // Accessing localStorage itself can throw (storage disabled entirely).
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Everything stored, unread; an empty list where that is not a list. */
function storedList(storage: SavedStylesStorage | null): unknown[] {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(SAVED_STYLES_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** The saved styles by name. Never throws; one it cannot read is left out. */
export function loadSavedStyles(storage: SavedStylesStorage | null = defaultStorage()): SavedStyle[] {
  return storedList(storage)
    .flatMap((stored) => readStyle(stored) ?? [])
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

/** A typed name as it is stored: no spaces around it, and no longer than a name can be. */
const storedName = (typed: string): string => typed.trim().slice(0, MAX_STYLE_NAME_LENGTH).trim()

/** `exists`: the name is taken, and replacing it was not asked for. `refused`: the browser would not store it. */
export type SaveStyleResult = 'saved' | 'exists' | 'refused'

/**
 * Stores a style under its name. It reads what is stored first rather than
 * trusting the page's copy, so a style another tab saved meanwhile is kept,
 * and asked about like any other when its name is this one's. Styles this
 * build cannot read stay stored as they are.
 */
export function saveStyle(
  { name, settings }: SavedStyle,
  replace: boolean,
  storage: SavedStylesStorage | null = defaultStorage(),
): SaveStyleResult {
  const chosen = copiedSettingsGroups(settings).filter(isStyleGroup)
  const style: SavedStyle = {
    name: storedName(name),
    settings: filterSettings(settings, chosen),
  }
  const stored = storedList(storage)
  const isTaken = (other: unknown) => {
    const read = readStyle(other)
    return read !== undefined && sameName(read.name, style.name)
  }
  if (!replace && stored.some(isTaken)) return 'exists'
  return store([...stored.filter((other) => !isTaken(other)), style], storage) ? 'saved' : 'refused'
}

/** Writes the whole list; false when the browser would not store it. */
function store(list: readonly unknown[], storage: SavedStylesStorage | null): boolean {
  if (storage === null) return false
  try {
    storage.setItem(SAVED_STYLES_KEY, JSON.stringify(list))
    return true
  } catch {
    return false
  }
}

/** `gone`: another tab renamed or removed the style meanwhile, so there was nothing to change. */
export type ChangeStyleResult = 'changed' | 'exists' | 'refused' | 'gone'

/**
 * Gives a style another name (#1427). Like `saveStyle` it reads what is
 * stored first, and leaves what this build cannot read as it is. A name
 * another style has is refused rather than replacing that style; its own
 * name in other capitals is not another style's.
 */
export function renameStyle(
  name: string,
  to: string,
  storage: SavedStylesStorage | null = defaultStorage(),
): ChangeStyleResult {
  const stored = storedList(storage)
  const names = stored.map((each) => readStyle(each)?.name)
  const at = names.indexOf(name)
  if (at === -1) return 'gone'
  const next = storedName(to)
  if (names.some((other, index) => index !== at && other !== undefined && sameName(other, next))) {
    return 'exists'
  }
  const renamed = stored.map((each, index) => (index === at ? { ...(each as SavedStyle), name: next } : each))
  return store(renamed, storage) ? 'changed' : 'refused'
}

/** Takes a style away (#1427), leaving every other one, readable or not, as it is stored. */
export function removeStyle(
  name: string,
  storage: SavedStylesStorage | null = defaultStorage(),
): ChangeStyleResult {
  const stored = storedList(storage)
  const kept = stored.filter((each) => readStyle(each)?.name !== name)
  if (kept.length === stored.length) return 'gone'
  return store(kept, storage) ? 'changed' : 'refused'
}

/** A group's name as the checklists show it. */
export const settingsGroupLabel = (group: SettingsGroup): string =>
  SETTINGS_GROUPS.find(({ id }) => id === group)!.label
