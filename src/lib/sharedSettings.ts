import type {
  AudioFadesSettings,
  AudioVolumeSettings,
  CopiedSettings,
  SettingsElement,
  SettingsElementKind,
  SettingsGroup,
  ShapeTimingSettings,
  TextStyleSettings,
} from './settingsClipboard'
import { SETTINGS_GROUPS, copyElementSettings, heldSettingsGroups } from './settingsClipboard'
import { COLOR_ADJUSTMENT_IDENTITY } from './colorAdjustments'
import type { ColorAdjustments, ColorLook } from './colorAdjustments'
import type { Orientation, OrientationRotation } from './orientation'
import { DEFAULT_DRAW_ON } from './shapes'
import type { ShapeEntrance } from './shapes'

/**
 * The Inspector with several elements selected (#1145, step 5): the pure
 * rules for which settings they have in common, what each shared field
 * shows, and what setting one does to each element.
 *
 * "In common" is the rule Paste settings already uses for two elements
 * (`compatibleSettingsGroups`): a group counts when every selected element
 * holds it (`heldSettingsGroups`), judged from the element, so a still
 * shares no sound with a clip and a slate shares nothing at all.
 */

/** One selected element, with its kind. */
export interface SelectedElement {
  kind: SettingsElementKind
  id: string
  element: SettingsElement
}

/** The groups every selected element holds, in `SETTINGS_GROUPS` order. */
export function sharedSettingsGroups(elements: readonly SelectedElement[]): SettingsGroup[] {
  if (elements.length === 0) return []
  const held = elements.map(({ kind, element }) => new Set(heldSettingsGroups(kind, element)))
  return SETTINGS_GROUPS.map(({ id }) => id).filter((group) => held.every((groups) => groups.has(group)))
}

/**
 * What a shared field shows: the value when every element has the same
 * one, or `mixed` when they differ. `absent` means some element has no
 * such field at all (an audio track has no mute), so the field is not
 * offered.
 */
export type SharedValue<T> = { state: 'same'; value: T } | { state: 'mixed' } | { state: 'absent' }

/**
 * The groups whose fields the Inspector edits for several elements: the
 * sound (step 5a), Text style and a shape group's Timing and fades (step
 * 5b), and the picture's Color and Orientation (step 5c-i). The other
 * picture groups (Crop, Background fill, Spotlight, Redact) are named, not
 * edited.
 */
export const SHARED_FIELD_GROUPS = [
  'color',
  'orientation',
  'audio-volume',
  'audio-fades',
  'text-style',
  'shape-timing',
] as const
export type SharedFieldGroup = (typeof SHARED_FIELD_GROUPS)[number]

/** Whether the Inspector edits this group's fields for several elements. */
export function isSharedFieldGroup(group: SettingsGroup): group is SharedFieldGroup {
  return (SHARED_FIELD_GROUPS as readonly SettingsGroup[]).includes(group)
}

/** The Color group as a paste carries it: the adjustments, or none. */
export type ColorSettings = NonNullable<CopiedSettings['color']>
/** The Orientation group as a paste carries it: the orientation, or none. */
export type OrientationSettings = NonNullable<CopiedSettings['orientation']>

/** The settings each of these groups holds. */
export interface SharedFieldSettings {
  color: ColorSettings
  orientation: OrientationSettings
  'audio-volume': AudioVolumeSettings
  'audio-fades': AudioFadesSettings
  'text-style': TextStyleSettings
  'shape-timing': ShapeTimingSettings
}

/** Each element's settings in `group`, or undefined where it holds none. */
function groupSettingsOf<G extends SharedFieldGroup>(
  { kind, element }: SelectedElement,
  group: G,
): SharedFieldSettings[G] | undefined {
  return copyElementSettings(kind, element)?.[group] as SharedFieldSettings[G] | undefined
}

/**
 * What one reading of a shared group shows across the selected elements:
 * `read` gives each element's value from its own settings in `group`, or
 * undefined where it has none, which makes the whole reading `absent`.
 */
export function sharedReading<G extends SharedFieldGroup, T>(
  elements: readonly SelectedElement[],
  group: G,
  read: (settings: SharedFieldSettings[G]) => T | undefined,
): SharedValue<T> {
  const values: T[] = []
  for (const selected of elements) {
    const settings = groupSettingsOf(selected, group)
    const value = settings === undefined ? undefined : read(settings)
    if (value === undefined || value === null) return { state: 'absent' }
    values.push(value)
  }
  if (values.length === 0) return { state: 'absent' }
  return values.every((value) => value === values[0]) ? { state: 'same', value: values[0] } : { state: 'mixed' }
}

/** What one field of a shared group shows across the selected elements. */
export function sharedValue<G extends SharedFieldGroup, F extends keyof SharedFieldSettings[G]>(
  elements: readonly SelectedElement[],
  group: G,
  field: F,
): SharedValue<NonNullable<SharedFieldSettings[G][F]>> {
  return sharedReading(elements, group, (settings) => settings[field] as NonNullable<SharedFieldSettings[G][F]> | undefined)
}

/**
 * The `settings-pasted-to-each` targets for setting one field on every
 * selected element: each element's own group with that field replaced, so
 * every other value in the group stays as it was on that element. An
 * element that does not hold the group is left out.
 *
 * `change` may also be a function of the element's own settings, for an
 * edit whose result differs per element: a shape group's entrance (#690)
 * carries each group's own fade-in or draw-on length over to the other.
 */
export function settingsForEach<G extends SharedFieldGroup>(
  elements: readonly SelectedElement[],
  group: G,
  change: Partial<SharedFieldSettings[G]> | ((own: SharedFieldSettings[G]) => SharedFieldSettings[G]),
): { kind: SettingsElementKind; id: string; settings: CopiedSettings }[] {
  return elements.flatMap((selected) => {
    const own = groupSettingsOf(selected, group)
    if (own === undefined) return []
    const next = typeof change === 'function' ? change(own) : { ...own, ...change }
    const settings: CopiedSettings = { [group]: next }
    return [{ kind: selected.kind, id: selected.id, settings }]
  })
}

/** A shape group's entrance as its Timing and fades settings hold it. */
export function timingEntrance(timing: ShapeTimingSettings): ShapeEntrance {
  return timing.drawOn === undefined ? 'fade' : 'draw-on'
}

/**
 * A shape group's Timing and fades with its entrance switched, for the
 * Inspector's Entrance with several groups selected (#1145, step 5b). It is
 * `withShapeEntrance` (#690) on the settings a paste carries: the length
 * moves with the entrance, a fade-in becoming a draw-on of the same length
 * and back, and a group with no fade-in draws on over `DEFAULT_DRAW_ON`, or
 * its whole window if that is shorter. Unchanged when the entrance is
 * already the one asked for.
 */
export function timingWithEntrance(timing: ShapeTimingSettings, entrance: ShapeEntrance): ShapeTimingSettings {
  if (timingEntrance(timing) === entrance) return timing
  const { drawOn, ...rest } = timing
  if (entrance === 'fade') return { ...rest, fadeIn: drawOn ?? 0 }
  const length = timing.fadeIn > 0 ? timing.fadeIn : Math.min(DEFAULT_DRAW_ON, timing.duration)
  return { ...rest, fadeIn: 0, drawOn: length }
}

/**
 * The colour a mixed Color box holds while the selected texts' colours
 * differ (#1145, step 5b). A colour box cannot be empty, and picking the
 * colour it already holds fires no change, so a box holding black would
 * leave no way to set black on all of them (measured in #1214's review).
 * It holds a near-black that none of them has instead, which reads as
 * black, so picking black, or any colour one of them has, sets it on all.
 */
export function mixedColorSwatch(elements: readonly SelectedElement[]): string {
  const held = new Set(elements.map((selected) => groupSettingsOf(selected, 'text-style')?.color.toLowerCase()))
  for (let blue = 1; blue < 256; blue++) {
    const swatch = `#0000${blue.toString(16).padStart(2, '0')}`
    if (!held.has(swatch)) return swatch
  }
  return '#000001'
}

/** The three Color dials (#192), each a percentage. */
export type ColorDial = 'brightness' | 'contrast' | 'saturation'

/**
 * One Color dial's reading (#1145, step 5c-i): the element's percentage,
 * 100 where it has none set, so an element with no adjustments reads the
 * same as one set to 100 and the two are not Mixed.
 */
export const colorDial =
  (dial: ColorDial) =>
  (settings: ColorSettings): number =>
    settings.adjustments?.[dial] ?? COLOR_ADJUSTMENT_IDENTITY

/** The Look's reading: the element's look, or `none`. */
export const colorLook = (settings: ColorSettings): ColorLook | 'none' => settings.adjustments?.look ?? 'none'

/**
 * An element's Color with one dial or the look changed (#1145, step 5c-i):
 * its other dials and look stay as they were. For `settingsForEach`'s
 * function form. The paste normalises the result, so a dial set to 100, or
 * a look set to none, is stored as no field, as in the element's own row.
 */
export const withColorChange =
  (change: Partial<ColorAdjustments>) =>
  (own: ColorSettings): ColorSettings => ({ adjustments: { ...own.adjustments, ...change } })

/** The Rotation's reading: the element's clockwise quarter turns in degrees, 0 when none. */
export const orientationRotation = (settings: OrientationSettings): 0 | OrientationRotation =>
  settings.orientation?.rotation ?? 0

/** A flip's reading: whether the element is mirrored on that axis. */
export const orientationFlip =
  (flip: 'flipH' | 'flipV') =>
  (settings: OrientationSettings): boolean =>
    settings.orientation?.[flip] === true

/**
 * An element's Orientation with the rotation or a flip changed (#1145,
 * step 5c-i): the rest stays as it was. A rotation of 0 is given as
 * `rotation: undefined`. The paste normalises the result, as for Color.
 */
export const withOrientationChange =
  (change: Orientation) =>
  (own: OrientationSettings): OrientationSettings => ({ orientation: { ...own.orientation, ...change } })
