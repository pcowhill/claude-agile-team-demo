import type {
  AudioFadesSettings,
  AudioVolumeSettings,
  CopiedSettings,
  SettingsElement,
  SettingsElementKind,
  SettingsGroup,
} from './settingsClipboard'
import { SETTINGS_GROUPS, copyElementSettings, heldSettingsGroups } from './settingsClipboard'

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

/** The groups whose fields the Inspector edits for several elements. */
export const SHARED_FIELD_GROUPS = ['audio-volume', 'audio-fades'] as const
export type SharedFieldGroup = (typeof SHARED_FIELD_GROUPS)[number]

/** Whether the Inspector edits this group's fields for several elements. */
export function isSharedFieldGroup(group: SettingsGroup): group is SharedFieldGroup {
  return (SHARED_FIELD_GROUPS as readonly SettingsGroup[]).includes(group)
}

/** The settings each of these groups holds. */
interface SharedFieldSettings {
  'audio-volume': AudioVolumeSettings
  'audio-fades': AudioFadesSettings
}

/** Each element's settings in `group`, or undefined where it holds none. */
function groupSettingsOf<G extends SharedFieldGroup>(
  { kind, element }: SelectedElement,
  group: G,
): SharedFieldSettings[G] | undefined {
  return copyElementSettings(kind, element)?.[group] as SharedFieldSettings[G] | undefined
}

/** What one field of a shared group shows across the selected elements. */
export function sharedValue<G extends SharedFieldGroup, F extends keyof SharedFieldSettings[G]>(
  elements: readonly SelectedElement[],
  group: G,
  field: F,
): SharedValue<NonNullable<SharedFieldSettings[G][F]>> {
  type Value = NonNullable<SharedFieldSettings[G][F]>
  const values: Value[] = []
  for (const selected of elements) {
    const value = groupSettingsOf(selected, group)?.[field]
    if (value === undefined || value === null) return { state: 'absent' }
    values.push(value as Value)
  }
  if (values.length === 0) return { state: 'absent' }
  return values.every((value) => value === values[0]) ? { state: 'same', value: values[0] } : { state: 'mixed' }
}

/**
 * The `settings-pasted-to-each` targets for setting one field on every
 * selected element: each element's own group with that field replaced, so
 * every other value in the group stays as it was on that element. An
 * element that does not hold the group is left out.
 */
export function settingsForEach<G extends SharedFieldGroup>(
  elements: readonly SelectedElement[],
  group: G,
  change: Partial<SharedFieldSettings[G]>,
): { kind: SettingsElementKind; id: string; settings: CopiedSettings }[] {
  return elements.flatMap((selected) => {
    const own = groupSettingsOf(selected, group)
    if (own === undefined) return []
    const settings: CopiedSettings = { [group]: { ...own, ...change } }
    return [{ kind: selected.kind, id: selected.id, settings }]
  })
}
