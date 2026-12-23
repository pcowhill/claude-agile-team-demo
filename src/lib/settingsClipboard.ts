import type { ColorAdjustments } from './colorAdjustments'
import type { Orientation } from './orientation'
import type { Crop } from './crop'
import type { MainsHz } from './cleanUpVoice'
import type { RedactionRegion } from './redaction'
import type { SpotlightRegion } from './spotlight'
import type { BackgroundFill } from './backgroundFill'
import type { TextEntrance, TextExit, TextFontId } from './textOverlay'
import type { ShapeGroup } from './shapes'
import type { AudioTrack, TimelineEntry, TextOverlay } from './timeline'
import { isSlateEntry, isStillEntry } from './timeline'
import type { VideoOverlay } from './videoOverlay'
import { isImageOverlay } from './videoOverlay'

/**
 * Copy settings / Paste settings between timeline elements (#315): the pure
 * rules for what a row's copiable settings are, which groups a row can hold,
 * and which of a copied set applies to a given target. The copied settings
 * themselves are SESSION STATE, owned by the Timeline component like the
 * collapse state (#299) — never written to the project model, project files,
 * or the autosave snapshot. Only a paste — an ordinary reducer action — ever
 * reaches the model.
 *
 * Copy semantics are "make the target look like the source": each group
 * records the source's *effective* value, identity included. A source with
 * no crop copies "whole frame", and pasting the Crop group resets the
 * target's crop — the exact-match behavior of every mainstream editor's
 * Paste Attributes, and the reason a group's value may be `undefined`
 * (identity / none) while the group itself is present.
 */

/**
 * The kind discriminator paste actions carry — the #314 duplicate kinds,
 * and shape groups since #687.
 */
export type SettingsElementKind = 'entry' | 'audio-track' | 'video-overlay' | 'text' | 'shape-group'

/** Any row Copy settings and Paste settings act on. */
export type SettingsElement = TimelineEntry | AudioTrack | VideoOverlay | TextOverlay | ShapeGroup

export const SETTINGS_GROUPS = [
  { id: 'color', label: 'Color' },
  { id: 'orientation', label: 'Orientation' },
  { id: 'crop', label: 'Crop' },
  { id: 'background-fill', label: 'Background fill' },
  { id: 'spotlight', label: 'Spotlight' },
  { id: 'redaction', label: 'Redact' },
  { id: 'audio-volume', label: 'Volume and mute' },
  { id: 'clean-up', label: 'Clean up voice' },
  { id: 'audio-fades', label: 'Fades' },
  { id: 'text-style', label: 'Text style' },
  { id: 'shape-timing', label: 'Timing and fades' },
] as const

export type SettingsGroup = (typeof SETTINGS_GROUPS)[number]['id']

/**
 * A row's level and its fades are groups of their own (#1060), so the fades can be pasted without
 * overwriting a clip's own level: the customer's "a fade in and fade out
 * on all clips" (#1057) through Paste settings to all… (#1058) would
 * otherwise reset every clip's volume to the source's. Every row that
 * holds one holds both, and pasting both does exactly what the single
 * Audio group (#104/#220) did before the split.
 *
 * Volume and mute: effective values, so identity (full volume, unmuted)
 * pastes as the reset it is. `muted` is present only when the source kind
 * holds a mute at all (sequence entries and video overlays; an audio track
 * has none) — absent means "leave the target's mute alone", never "unmute".
 */
export interface AudioVolumeSettings {
  volume: number
  muted?: boolean
}

/**
 * Clean up voice (#1418): the mains frequency the sound is filtered at, or
 * undefined where it is not cleaned up. Apart from *Volume and mute*, so
 * pasting a level never changes a clip's tone unnoticed, and Paste settings
 * to all… can clean up every clip of a recording and leave their levels.
 */
export interface CleanUpSettings {
  cleanUpHz: MainsHz | undefined
}

/** Fades: the sound's fade-in and fade-out, effective values (0 = none). */
export interface AudioFadesSettings {
  fadeIn: number
  fadeOut: number
}

/**
 * The text-style group: the subtitle-style surface (#250's
 * SUBTITLE_STYLE_FIELDS — position, type, color, emphasis) plus the visual
 * fades (#177), which the customer's motivating case names alongside them.
 * `x`/`y` are the block's on-frame centre — style, not timeline placement;
 * a paste never touches offset or duration.
 */
export interface TextStyleSettings {
  x: number
  y: number
  font: TextFontId
  size: number
  color: string
  bold: boolean
  italic: boolean
  fadeIn: number
  fadeOut: number
  /** The entrance (#1422), when it is not *Fade in*; `fadeIn` is then 0. */
  entrance?: TextEntrance
  /** The exit (#1424), when it is not *Fade out*; `fadeOut` is then 0. */
  exit?: TextExit
}

/**
 * The shape-timing group (#687, from the approved design #681 §9): a shape
 * group's window and fades — *Shows at*, *for*, *Fade in* and *out*, and
 * since #690 its *Entrance* with a draw-on's length. Its
 * shapes are never carried. Only shape groups hold it, so it never meets
 * another kind's settings: a paste between a shape group and any other row
 * offers nothing, the rule for kinds that share no group.
 *
 * Timing is placement for every other kind, and placement is never a
 * setting there. A shape group has nothing else to carry, and matching one
 * annotation's moment and fades to another's is what #681 asked for.
 */
export interface ShapeTimingSettings {
  offset: number
  duration: number
  fadeIn: number
  fadeOut: number
  /**
   * The *Draw on* entrance's length (#690), present exactly when the source
   * draws on. The entrance is part of how the group arrives, so it travels
   * with the fades: pasting onto a group that fades in makes it draw on,
   * and pasting a fading group's timing onto one that draws on makes it fade.
   */
  drawOn?: number
}

/**
 * What Copy settings holds. A key is present exactly when the source row
 * holds that group; the value inside may be `undefined`, meaning the
 * source's effective value is the identity (see the module comment).
 */
export interface CopiedSettings {
  color?: { adjustments: ColorAdjustments | undefined }
  orientation?: { orientation: Orientation | undefined }
  crop?: { crop: Crop | undefined }
  'background-fill'?: { fill: BackgroundFill | undefined }
  /**
   * The redaction regions (#492), copied whole. Like every other group this
   * carries the source's *effective* value, so a source with no regions
   * copies "nothing hidden" and pasting the group clears the target's
   * regions — the exact-match rule the module comment states. Region ids
   * travel with the list; they identify a region within one element's list,
   * so two elements holding the same ids is not a collision.
   */
  redaction?: { redactions: readonly RedactionRegion[] | undefined }
  /**
   * The spotlight regions (#532), copied whole — the redaction group's rule
   * exactly, including the effective value: a source with no regions copies
   * "nothing spotlit" and pasting the group clears the target's regions.
   */
  spotlight?: { spotlights: readonly SpotlightRegion[] | undefined }
  'audio-volume'?: AudioVolumeSettings
  'clean-up'?: CleanUpSettings
  'audio-fades'?: AudioFadesSettings
  'text-style'?: TextStyleSettings
  'shape-timing'?: ShapeTimingSettings
}

/** The groups a copied set holds, in the canonical `SETTINGS_GROUPS` order. */
export const copiedSettingsGroups = (settings: CopiedSettings): SettingsGroup[] =>
  SETTINGS_GROUPS.filter(({ id }) => settings[id] !== undefined).map(({ id }) => id)
const groupsOf = copiedSettingsGroups

/** The groups a row with sound holds (#1060, #1418): always all of them, or none. */
const SOUND_GROUPS: readonly SettingsGroup[] = ['audio-volume', 'clean-up', 'audio-fades']

/**
 * The groups a row can hold, judged from the element (not just its kind):
 * a slate holds none — its color is set directly (#143) and it carries no
 * adjustments, orientation, crop, fill, or audio — and nothing soundless
 * holds audio (#220): neither a still image in the sequence nor a still
 * overlay above it (#294/#332). This is both what Copy takes and what a
 * paste checklist may offer the row as a target, which is why judging it
 * from the element rather than the kind matters: both lanes carry two kinds.
 */
export function heldSettingsGroups(
  kind: SettingsElementKind,
  element: SettingsElement,
): SettingsGroup[] {
  switch (kind) {
    case 'entry': {
      const entry = element as TimelineEntry
      if (isSlateEntry(entry)) return []
      const visual: SettingsGroup[] = [
        'color',
        'orientation',
        'crop',
        'background-fill',
        'spotlight',
        'redaction',
      ]
      return isStillEntry(entry) ? visual : [...visual, ...SOUND_GROUPS]
    }
    case 'audio-track':
      return [...SOUND_GROUPS]
    case 'video-overlay': {
      // The overlay lane holds both kinds since #294, so the groups are
      // judged from the element here too: a still overlay is soundless
      // (#220), exactly as a still entry is above (#332).
      const overlay = element as VideoOverlay
      const visual: SettingsGroup[] = ['color', 'orientation', 'crop', 'spotlight', 'redaction']
      return isImageOverlay(overlay) ? visual : [...visual, ...SOUND_GROUPS]
    }
    case 'text':
      return ['text-style']
    case 'shape-group':
      return ['shape-timing']
  }
}

/**
 * Copy settings (#315): the source row's settings, one entry per group the
 * row holds, effective values throughout. Returns `undefined` for a row
 * with nothing to copy (a slate), so the control can simply not render.
 */
export function copyElementSettings(
  kind: SettingsElementKind,
  element: SettingsElement,
): CopiedSettings | undefined {
  switch (kind) {
    case 'entry': {
      const entry = element as TimelineEntry
      if (isSlateEntry(entry)) return undefined
      const visual: CopiedSettings = {
        color: { adjustments: entry.colorAdjustments },
        orientation: { orientation: entry.orientation },
        crop: { crop: entry.crop },
        'background-fill': { fill: entry.backgroundFill },
        spotlight: { spotlights: entry.spotlights },
        redaction: { redactions: entry.redactions },
      }
      if (isStillEntry(entry)) return visual
      return {
        ...visual,
        'audio-volume': { volume: entry.volume ?? 1, muted: entry.muted ?? false },
        'clean-up': { cleanUpHz: entry.cleanUpHz },
        'audio-fades': { fadeIn: entry.fadeIn ?? 0, fadeOut: entry.fadeOut ?? 0 },
      }
    }
    case 'audio-track': {
      const track = element as AudioTrack
      // No `muted`: a track holds no mute, so a paste from it leaves the
      // target's mute alone rather than inventing a value.
      return {
        'audio-volume': { volume: track.volume ?? 1 },
        'clean-up': { cleanUpHz: track.cleanUpHz },
        'audio-fades': { fadeIn: track.fadeIn ?? 0, fadeOut: track.fadeOut ?? 0 },
      }
    }
    case 'video-overlay': {
      const overlay = element as VideoOverlay
      const visual: CopiedSettings = {
        color: { adjustments: overlay.colorAdjustments },
        orientation: { orientation: overlay.orientation },
        crop: { crop: overlay.crop },
        spotlight: { spotlights: overlay.spotlights },
        redaction: { redactions: overlay.redactions },
      }
      // A still overlay carries no audio at all (#294), so there is nothing
      // to copy — and no sound groups to hand a target. Copying identity
      // values from its absent fields would make a paste onto a clip *reset*
      // that clip's audio, which is the regression #332 fixes.
      if (isImageOverlay(overlay)) return visual
      return {
        ...visual,
        'audio-volume': { volume: overlay.volume ?? 1, muted: overlay.muted ?? false },
        'clean-up': { cleanUpHz: overlay.cleanUpHz },
        'audio-fades': { fadeIn: overlay.fadeIn ?? 0, fadeOut: overlay.fadeOut ?? 0 },
      }
    }
    case 'text': {
      const text = element as TextOverlay
      return {
        'text-style': {
          x: text.x,
          y: text.y,
          font: text.font,
          size: text.size,
          color: text.color,
          bold: text.bold,
          italic: text.italic,
          fadeIn: text.fadeIn ?? 0,
          fadeOut: text.fadeOut ?? 0,
          ...(text.entrance === undefined ? {} : { entrance: { ...text.entrance } }),
          ...(text.exit === undefined ? {} : { exit: { ...text.exit } }),
        },
      }
    }
    case 'shape-group': {
      const group = element as ShapeGroup
      return {
        'shape-timing': {
          offset: group.offset,
          duration: group.duration,
          fadeIn: group.fadeIn ?? 0,
          fadeOut: group.fadeOut ?? 0,
          ...(group.drawOn === undefined ? {} : { drawOn: group.drawOn }),
        },
      }
    }
  }
}

/**
 * The groups a paste checklist offers: exactly those both the copied set
 * and the target row hold, in the canonical `SETTINGS_GROUPS` order. Empty
 * means the paste has nothing to apply — the dialog says so instead of
 * presenting an empty checklist.
 */
export function compatibleSettingsGroups(
  copied: CopiedSettings,
  targetKind: SettingsElementKind,
  target: SettingsElement,
): SettingsGroup[] {
  const held = new Set(heldSettingsGroups(targetKind, target))
  return groupsOf(copied).filter((group) => held.has(group))
}

/** The subset of a copied set the checklist's chosen groups keep. */
export function filterSettings(
  copied: CopiedSettings,
  chosen: readonly SettingsGroup[],
): CopiedSettings {
  const keep = new Set(chosen)
  const filtered: CopiedSettings = {}
  if (keep.has('color') && copied.color !== undefined) filtered.color = copied.color
  if (keep.has('orientation') && copied.orientation !== undefined)
    filtered.orientation = copied.orientation
  if (keep.has('crop') && copied.crop !== undefined) filtered.crop = copied.crop
  if (keep.has('background-fill') && copied['background-fill'] !== undefined)
    filtered['background-fill'] = copied['background-fill']
  if (keep.has('spotlight') && copied.spotlight !== undefined)
    filtered.spotlight = copied.spotlight
  if (keep.has('redaction') && copied.redaction !== undefined)
    filtered.redaction = copied.redaction
  if (keep.has('audio-volume') && copied['audio-volume'] !== undefined)
    filtered['audio-volume'] = copied['audio-volume']
  if (keep.has('clean-up') && copied['clean-up'] !== undefined) filtered['clean-up'] = copied['clean-up']
  if (keep.has('audio-fades') && copied['audio-fades'] !== undefined)
    filtered['audio-fades'] = copied['audio-fades']
  if (keep.has('text-style') && copied['text-style'] !== undefined)
    filtered['text-style'] = copied['text-style']
  if (keep.has('shape-timing') && copied['shape-timing'] !== undefined)
    filtered['shape-timing'] = copied['shape-timing']
  return filtered
}
