import type {
  AudioFadesSettings,
  AudioVolumeSettings,
  CleanUpSettings,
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
import type { MainsHz } from './cleanUpVoice'
import { cropsEqual } from './crop'
import type { Crop } from './crop'
import { backgroundFillsEqual } from './backgroundFill'
import type { BackgroundFill } from './backgroundFill'
import { spotlightsEqual } from './spotlight'
import type { SpotlightRegion } from './spotlight'
import { redactionsEqual } from './redaction'
import type { RedactionRegion } from './redaction'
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
 * sound (step 5a, and Clean up voice, #1418), Text style and a shape group's Timing and fades (step
 * 5b), and the picture's Color and Orientation (step 5c-i). The other
 * picture groups are whole values, read and cleared as wholes
 * (`WHOLE_VALUE_GROUPS`, steps 5c-ii and 5c-iii).
 */
export const SHARED_FIELD_GROUPS = [
  'color',
  'orientation',
  'audio-volume',
  'clean-up',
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
  'clean-up': CleanUpSettings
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

/** What *Clean up voice* shows: off, on at a frequency, or `mixed` where the elements differ in either. */
export type CleanUpReading = { on: false | 'mixed' } | { on: true; mains: MainsHz | 'mixed' }

/** What *Clean up voice* shows across the selected elements (#1418). */
export function sharedCleanUp(elements: readonly SelectedElement[]): CleanUpReading {
  const on = sharedReading(elements, 'clean-up', ({ cleanUpHz }) => cleanUpHz !== undefined)
  if (on.state === 'mixed') return { on: 'mixed' }
  if (on.state === 'absent' || !on.value) return { on: false }
  const mains = sharedReading(elements, 'clean-up', ({ cleanUpHz }) => cleanUpHz)
  return { on: true, mains: mains.state === 'same' ? mains.value : 'mixed' }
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

/**
 * The picture groups that are one whole value each (#1145, steps 5c-ii and
 * 5c-iii): a crop rectangle, a fill, or a list of regions. They are edited
 * in a visual editor over one element's picture, so with several selected
 * the Inspector shows each as None, the same value, or Mixed, and offers to
 * clear it on all of them. Editing the value itself stays per element (or
 * Paste settings to all…).
 */
export const WHOLE_VALUE_GROUPS = ['crop', 'background-fill', 'spotlight', 'redaction'] as const
export type WholeValueGroup = (typeof WHOLE_VALUE_GROUPS)[number]

/** Whether the Inspector shows this group whole for several elements. */
export function isWholeValueGroup(group: SettingsGroup): group is WholeValueGroup {
  return (WHOLE_VALUE_GROUPS as readonly SettingsGroup[]).includes(group)
}

/** Each whole-value group's value, as an element holds it. */
export interface WholeValues {
  crop: Crop
  'background-fill': BackgroundFill
  spotlight: readonly SpotlightRegion[]
  redaction: readonly RedactionRegion[]
}

/**
 * What a whole-value group shows across the selected elements: `none` when
 * none of them has it set, `same` with the value when every one has an
 * equal value, and `mixed` otherwise (some set and some not, or set
 * differently). `absent` when some element does not hold the group.
 */
export type WholeReading<T> = { state: 'none' } | { state: 'same'; value: T } | { state: 'mixed' } | { state: 'absent' }

/** A region list with its ids blanked, for comparing two elements' lists. */
const withoutIds = <R extends { id: string }>(regions: readonly R[] | undefined): R[] | undefined =>
  regions?.map((region) => ({ ...region, id: '' }))

/**
 * Each group's value from the settings a copy takes, and its equality: the
 * one the paste uses to tell a change from a no-op. Region ids name a region
 * within one element's list (`CopiedSettings`), so two elements whose
 * regions were drawn alike, each with its own ids, hold the same regions.
 */
const WHOLE: { [G in WholeValueGroup]: {
  value: (settings: NonNullable<CopiedSettings[G]>) => WholeValues[G] | undefined
  equal: (a: WholeValues[G], b: WholeValues[G]) => boolean
} } = {
  crop: { value: (settings) => settings.crop, equal: cropsEqual },
  'background-fill': { value: (settings) => settings.fill, equal: backgroundFillsEqual },
  spotlight: {
    value: (settings) => (settings.spotlights?.length ? settings.spotlights : undefined),
    equal: (a, b) => spotlightsEqual(withoutIds(a), withoutIds(b)),
  },
  redaction: {
    value: (settings) => (settings.redactions?.length ? settings.redactions : undefined),
    equal: (a, b) => redactionsEqual(withoutIds(a), withoutIds(b)),
  },
}

/** What one whole-value group shows across the selected elements (#1145, steps 5c-ii and 5c-iii). */
export function sharedWhole<G extends WholeValueGroup>(
  elements: readonly SelectedElement[],
  group: G,
): WholeReading<WholeValues[G]> {
  const { value, equal } = WHOLE[group]
  const values: (WholeValues[G] | undefined)[] = []
  for (const { kind, element } of elements) {
    const settings = copyElementSettings(kind, element)?.[group] as NonNullable<CopiedSettings[G]> | undefined
    if (settings === undefined) return { state: 'absent' }
    values.push(value(settings))
  }
  if (values.length === 0) return { state: 'absent' }
  const [first, ...rest] = values
  if (first === undefined) return rest.every((each) => each === undefined) ? { state: 'none' } : { state: 'mixed' }
  return rest.every((each) => each !== undefined && equal(first, each)) ? { state: 'same', value: first } : { state: 'mixed' }
}

/** Each group as a paste carries it when it is cleared. */
const CLEARED: { [G in WholeValueGroup]: NonNullable<CopiedSettings[G]> } = {
  crop: { crop: undefined },
  'background-fill': { fill: undefined },
  spotlight: { spotlights: undefined },
  redaction: { redactions: undefined },
}

/**
 * The `settings-pasted-to-each` targets for Clear on all (#1145, steps 5c-ii
 * and 5c-iii): no crop, no fill, or no regions, on every selected element
 * that holds the group. The paste stores a cleared group as no key.
 */
export function clearedForEach(
  elements: readonly SelectedElement[],
  group: WholeValueGroup,
): { kind: SettingsElementKind; id: string; settings: CopiedSettings }[] {
  return elements.flatMap(({ kind, id, element }) =>
    heldSettingsGroups(kind, element).includes(group) ? [{ kind, id, settings: { [group]: CLEARED[group] } }] : [],
  )
}

/**
 * A whole value in a few words, for the Inspector's reading when every
 * selected element has the same one: how much of the picture a crop keeps
 * (width × height), the fill's kind, or how many regions.
 */
export function wholeValueSummary<G extends WholeValueGroup>(group: G, value: WholeValues[G]): string {
  if (group === 'crop') {
    const crop = value as Crop
    const percent = (kept: number) => `${Math.round(kept * 100)}%`
    return `keeps ${percent(1 - (crop.left ?? 0) - (crop.right ?? 0))} × ${percent(1 - (crop.top ?? 0) - (crop.bottom ?? 0))}`
  }
  if (group === 'background-fill') {
    const fill = value as BackgroundFill
    return fill.kind === 'blur' ? 'Blurred' : `Color ${fill.color}`
  }
  const count = (value as readonly unknown[]).length
  return `${count} region${count === 1 ? '' : 's'}`
}
