import type { GuideLinkTarget } from './guide/document'
import type { MediaKind } from './mediaLibrary'
import { PANEL_TITLES } from './panelLayout'
import { splitTargetAt } from './playback'
import type { PanelId } from './panelLayout'
import type { Selection } from './selection'
import { audioTracksOf, isStillEntry, sequenceFadeOf, textsOf, transitionsOf, zoomsOf } from './timeline'
import type { AudioTrack, SequenceFadeEnd, TimelineEntry, TimelineState, ZoomEffect } from './timeline'

/**
 * Guide walkthroughs (#1303, the design approved in #1301 for the customer's
 * #1300): **Show me in my project** on a guide section starts a walkthrough
 * on the user's own project. A bubble points at the next control and says
 * what to do; the user does it; the walkthrough moves on.
 *
 * A walkthrough is not a script. It is a list of steps, each with a
 * **done when** check on the project and the editor as they stand now, and
 * the bubble always shows **the first step that is not done**
 * (`currentStep`). That one rule is what makes it follow the user: a step
 * already done is skipped, and undoing one (closing the Inspector, Undo)
 * brings it back, with no code for going backwards.
 *
 * A step may name the **panel** its control lives in. When that panel is
 * closed, or a tab behind another, a layout step is put in front of it
 * ("Open the Inspector: View ▾ › Inspector", "Click the Inspector tab"),
 * read from the panel arrangement rather than guessed.
 *
 * Steps come in **shared sequences** (the customer's point on #1301): the
 * opening "a clip on the timeline", "the clip selected", "+ Effect ▾ open"
 * run the same for every effect, so a walkthrough is its sequences plus the
 * steps where it diverges, and each sequence is tested once.
 *
 * The walkthrough never edits. Nothing here dispatches: the checks read
 * state, and the user does every action, so an edit made during one is an
 * ordinary edit that Undo takes back.
 */

/**
 * What a step's control is: the first element matching `selector`, or,
 * with `text`, the first whose text is `text` (a menu item has no label of
 * its own). Selectors use the app's own accessible names and data
 * attributes, so a renamed control fails the walkthrough's browser test.
 */
export interface WalkthroughTarget {
  selector: string
  text?: string
}

/** The element a target names, or null: the first match, by text when it gives one. */
export function findTarget(target: WalkthroughTarget, root: ParentNode = document): HTMLElement | null {
  const matches = Array.from(root.querySelectorAll<HTMLElement>(target.selector))
  if (target.text === undefined) return matches[0] ?? null
  return (
    matches.find((element) => {
      // A menu item's name is its label; its shortcut sits beside it.
      const label = element.querySelector('.menu-item-label') ?? element
      return label.textContent?.trim() === target.text
    }) ?? null
  )
}

/** What the steps read: the project, the panels, and the page. */
export interface WalkthroughWorld {
  timeline: TimelineState
  library: readonly { kind: MediaKind; name: string }[]
  /** The selection's anchor, or null. */
  selection: Selection | null
  panelOpen: (id: PanelId) => boolean
  panelShowing: (id: PanelId) => boolean
  /** Whether a target is in the page now: an open menu, an expanded group. */
  present: (target: WalkthroughTarget) => boolean
  /** The settings steps the user moved past with **Next**, by `acknowledgedKey`. */
  acknowledged: ReadonlySet<string>
  /** Whether the plugin with this catalog id is on (#1306: the opening offers Sample media's clips). */
  pluginOn: (id: string) => boolean
  /** The playhead, in seconds of the sequence (#1307: the Playhead sequence reads it). */
  playhead: number
}

export interface WalkthroughStep {
  /** Unique within its walkthrough. */
  id: string
  /** What to do, with `**bold**` for the names of controls. */
  text: string
  /** The panel the control lives in, when it lives in one. */
  panel?: PanelId
  /** The control to point at, or null when there is nothing to point at. */
  target: (world: WalkthroughWorld) => WalkthroughTarget | null
  /** Whether the step is done, read afresh after every change. */
  done: (world: WalkthroughWorld) => boolean
  /**
   * A settings step: the user may change the field or leave it, so it is
   * done once they press **Next** (`acknowledged`) and `done` holds.
   */
  next?: boolean
  /**
   * What a settings step is about, such as the zoom's id: **Next** is
   * remembered for that subject only, so a zoom undone and added again is
   * walked through afresh, while closing and reopening a group is not.
   */
  subject?: (world: WalkthroughWorld) => string | null
}

/** The key **Next** records a settings step under: the step and its subject. */
export function acknowledgedKey(step: WalkthroughStep, world: WalkthroughWorld): string {
  return `${step.id}@${step.subject?.(world) ?? ''}`
}

/** Whether a step is done: its check, and for a settings step, **Next** on its subject. */
export function isStepDone(step: WalkthroughStep, world: WalkthroughWorld): boolean {
  if (!step.done(world)) return false
  return step.next !== true || world.acknowledged.has(acknowledgedKey(step, world))
}

export interface Walkthrough {
  id: string
  /** Its name in the bubble's heading: "Show me: Zoom". */
  title: string
  /** The guide section whose **Show me in my project** starts it. */
  guide: GuideLinkTarget
  steps: readonly WalkthroughStep[]
  /** The last bubble's sentence, once every step is done. */
  finish: string
}

/** The step the bubble shows: one of the walkthrough's, a layout step, or the finish. */
export type CurrentStep =
  | { kind: 'step'; step: WalkthroughStep }
  | { kind: 'layout'; step: WalkthroughStep; panel: PanelId }
  | { kind: 'finish' }

/** The header's View ▾, where every panel is opened. */
export const VIEW_MENU_TARGET: WalkthroughTarget = { selector: '.project-view-menu > .menu-trigger' }

/** A panel's tab (#1105): the button that brings it to the front of its stack. */
export const panelTabTarget = (panel: PanelId): WalkthroughTarget => ({
  selector: `.panel-tab-label[data-tab="${panel}"]`,
})

/**
 * The step to put in front of `step` when its panel cannot be seen: open
 * it from View ▾ when it is closed, or click its tab when it is stacked
 * behind another. Null when the panel shows, or the step names none.
 */
export function layoutStepFor(step: WalkthroughStep, world: WalkthroughWorld): WalkthroughStep | null {
  const panel = step.panel
  if (panel === undefined || world.panelShowing(panel)) return null
  const title = PANEL_TITLES[panel]
  if (!world.panelOpen(panel)) {
    return {
      id: `open-panel:${panel}`,
      text: `Open the **${title}**: **View ▾** › **${title}**.`,
      target: () => VIEW_MENU_TARGET,
      done: (next) => next.panelOpen(panel),
    }
  }
  return {
    id: `show-panel:${panel}`,
    text: `Click the **${title}** tab to bring it to the front.`,
    target: () => panelTabTarget(panel),
    done: (next) => next.panelShowing(panel),
  }
}

/**
 * The step the bubble shows (#1301's rule): the first step that is not
 * done, behind its layout step when its panel cannot be seen, or the
 * finish when every step is done.
 */
export function currentStep(walkthrough: Walkthrough, world: WalkthroughWorld): CurrentStep {
  for (const step of walkthrough.steps) {
    if (isStepDone(step, world)) continue
    const layout = layoutStepFor(step, world)
    if (layout !== null) return { kind: 'layout', step: layout, panel: step.panel as PanelId }
    return { kind: 'step', step }
  }
  return { kind: 'finish' }
}

// ---------------------------------------------------------------------------
// What the shared sequences read.

/** The sequence's video entries: zooms and the other picture effects work on these. */
function videoEntries(timeline: TimelineState): TimelineEntry[] {
  return timeline.entries.filter((entry) => !isStillEntry(entry))
}

/** The selected entry when it is a video entry on the sequence, or null. */
export function selectedVideoEntry(world: WalkthroughWorld): { entry: TimelineEntry; position: string } | null {
  const selection = world.selection
  if (selection === null || selection.kind !== 'entry') return null
  const index = world.timeline.entries.findIndex((entry) => entry.id === selection.id)
  if (index < 0) return null
  const entry = world.timeline.entries[index]
  if (isStillEntry(entry)) return null
  // The row's accessible names (`Timeline.tsx`): "<name> at position <n>".
  return { entry, position: `${entry.name} at position ${index + 1}` }
}

/** The selected entry's first zoom, or null. */
export function selectedZoom(world: WalkthroughWorld): ZoomEffect | null {
  const selected = selectedVideoEntry(world)
  if (selected === null) return null
  return zoomsOf(world.timeline).find((zoom) => zoom.entryId === selected.entry.id) ?? null
}

/** CSS attribute values are quoted with `"`; a clip's name may hold one. */
const quoted = (value: string): string => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

/** A control in the Inspector, by its accessible name. */
const inInspector = (label: string): WalkthroughTarget => ({
  selector: `section.inspector [aria-label=${quoted(label)}]`,
})

/** An Inspector group's disclosure (#1140), by the group's name: Effects, Timing. */
const inspectorGroupToggle = (name: string): string =>
  `section.inspector [role="group"][aria-label=${quoted(name)}] > .timeline-picture-summary > .timeline-disclosure`

// ---------------------------------------------------------------------------
// The shared sequences (#1303). Each later walkthrough reuses them (#1307).

/** Whether the project has a video clip to work on: in the library, or already on the timeline. */
function hasVideoClip(world: WalkthroughWorld): boolean {
  return videoEntries(world.timeline).length > 0 || world.library.some((clip) => clip.kind === 'video')
}

/** The Sample media plugin's catalog id (`src/plugins/catalog.ts`, #1305). */
export const SAMPLE_MEDIA_PLUGIN = 'sample-media'

/** The header's File ▾, where Plugins… is. */
const FILE_MENU_TARGET: WalkthroughTarget = { selector: '.project-file-menu > .menu-trigger' }
const FILE_MENU = '[role="menu"][aria-label="File menu"]'
/** The Plugins dialog (`PluginManager.tsx`), named by its heading, so found by its class. */
const PLUGINS_DIALOG = '.plugin-manager'
/** Free media… (#1304), named by its heading, so found by its class. */
const FREE_MEDIA_DIALOG = '.free-media-dialog'
/** A dialog's Close, the only button in its actions row. */
const closeButtonOf = (dialog: string): WalkthroughTarget => ({ selector: `${dialog} .dialog-actions > button`, text: 'Close' })

/**
 * The way to a plugin's **Enable**, named as the Plugins dialog names it:
 * File ▾ while it is closed, then its Plugins…, then the plugin's Enable.
 */
function enablePluginTarget(world: WalkthroughWorld, name: string): WalkthroughTarget {
  const enable = { selector: `${PLUGINS_DIALOG} [aria-label=${quoted(`Enable ${name}`)}]` }
  if (world.present(enable)) return enable
  if (world.present({ selector: FILE_MENU })) return { selector: `${FILE_MENU} [role="menuitem"]`, text: 'Plugins…' }
  return FILE_MENU_TARGET
}

/**
 * The add-to-timeline control of the library's first video clip: the
 * Clip opening's last step points at it, and Two clips points at it again.
 */
function addFirstVideoClip(world: WalkthroughWorld): WalkthroughTarget | null {
  const clip = world.library.find((each) => each.kind === 'video')
  return clip === undefined ? null : { selector: `.library-panel [aria-label=${quoted(`Add ${clip.name} to timeline`)}]` }
}

/**
 * **A clip on the timeline** (#1303), with the sample clips (#1306, the
 * design approved in #1301): a brand-new project has nothing to work on,
 * so the first step offers a sample clip from Sample media (#1305) through
 * **Free media…**, or one of the user's own through **Import clips**.
 *
 * Sample media starts off (#1301, question 5), so while it is off the
 * first step is to turn it on, pointing at File ▾, then Plugins…, then its
 * Enable. Each dialog the samples go through is then closed by a step of
 * its own, since a modal dialog covers the control the next step needs.
 * A Close step is not done only once its dialog has served (the plugin
 * on, a clip added), so "Step n of m" grows by one exactly when one is
 * needed.
 * Every one of these steps is done once a video clip is in the library, so
 * importing one's own clip skips them all, as in #1303.
 */
export const clipOnTimelineSteps: readonly WalkthroughStep[] = [
  {
    id: 'enable-sample-media',
    text:
      'Add a video clip to work with: turn on **Sample media** from **File ▾** › **Plugins…** for a sample clip, ' +
      'or click **Import clips** and choose one of your own.',
    target: (world) => enablePluginTarget(world, 'Sample media'),
    done: (world) => hasVideoClip(world) || world.pluginOn(SAMPLE_MEDIA_PLUGIN),
  },
  {
    id: 'close-plugins',
    text: 'Sample media is on. Close **Plugins**.',
    target: () => closeButtonOf(PLUGINS_DIALOG),
    // Needed only once the plugin is on: before that, the step above
    // points into the open dialog.
    done: (world) =>
      hasVideoClip(world) || !world.pluginOn(SAMPLE_MEDIA_PLUGIN) || !world.present({ selector: PLUGINS_DIALOG }),
  },
  {
    id: 'add-clip',
    text:
      'Add a video clip to work with: open **Free media…** and **Add** one of the sample **Clips**, ' +
      'or click **Import clips** and choose one of your own.',
    panel: 'library',
    target: (world) => {
      // Sample media's whole Clips section, not one Add: the bubble never
      // covers what it points at, so every clip's Add stays in reach.
      const sample = { selector: `${FREE_MEDIA_DIALOG} [role="group"][aria-label="Sample media"] section[aria-label="Clips"]` }
      if (world.present(sample)) return sample
      return { selector: '.library-panel .library-header > button', text: 'Free media…' }
    },
    done: hasVideoClip,
  },
  {
    id: 'close-free-media',
    text: 'The clip is in your library. Close **Free media**.',
    target: () => closeButtonOf(FREE_MEDIA_DIALOG),
    // Needed only once a clip is in the library: before that, the step
    // above points into the open dialog.
    done: (world) =>
      videoEntries(world.timeline).length > 0 ||
      !world.library.some((clip) => clip.kind === 'video') ||
      !world.present({ selector: FREE_MEDIA_DIALOG }),
  },
  {
    id: 'add-to-timeline',
    text: 'Add the clip to the timeline: press its **Add**.',
    panel: 'library',
    target: addFirstVideoClip,
    done: (world) => videoEntries(world.timeline).length > 0,
  },
]

/**
 * **The clip selected, the Inspector showing it**: double-click the clip's
 * block in the Timeline, which selects it and opens the Inspector (#1140).
 * The Inspector's own step is its panel's layout step, so closing the
 * Inspector brings back "Open the Inspector".
 */
export const selectClipStep: WalkthroughStep = {
  id: 'select-clip',
  text: 'Double-click the clip in the **Timeline** to select it and open its settings.',
  panel: 'tracks',
  target: (world) => {
    const entry = videoEntries(world.timeline)[0]
    return entry === undefined ? null : { selector: `.tt-block[data-id=${quoted(entry.id)}]` }
  },
  done: (world) => selectedVideoEntry(world) !== null,
}

/**
 * The Inspector's group `name` open (#1140): a step of its own only while
 * the group is closed, since every group but a few starts open.
 */
export function inspectorGroupStep(id: string, name: string): WalkthroughStep {
  const toggle = inspectorGroupToggle(name)
  return {
    id,
    text: `Open the **${name}** group in the Inspector.`,
    panel: 'inspector',
    target: () => ({ selector: toggle }),
    done: (world) => world.present({ selector: `${toggle}[aria-expanded="true"]` }),
  }
}

/** **Inspector**: the clip selected, its Effects group open, for the effect walkthroughs. */
export const inspectorOnClipSteps: readonly WalkthroughStep[] = [selectClipStep, inspectorGroupStep('effects-group', 'Effects')]

/** The selected clip's **+ Effect ▾** (#862), in the Inspector. */
const effectMenuLabel = (world: WalkthroughWorld): string | null => {
  const selected = selectedVideoEntry(world)
  return selected === null ? null : `+ Effect on ${selected.position}`
}

/**
 * **+ Effect ▾ open** on the selected clip, until `added` holds: an effect
 * walkthrough passes what its effect's presence is, so the menu step is
 * done once the effect is there and the menu has closed.
 */
export function effectMenuSteps(item: string, added: (world: WalkthroughWorld) => boolean): WalkthroughStep[] {
  const menuOpen = (world: WalkthroughWorld): boolean => {
    const label = effectMenuLabel(world)
    return label !== null && world.present({ selector: `[role="menu"][aria-label=${quoted(label)}]` })
  }
  return [
    {
      id: 'open-effect-menu',
      text: 'Click **+ Effect ▾**.',
      panel: 'inspector',
      target: (world) => {
        const label = effectMenuLabel(world)
        return label === null ? null : inInspector(label)
      },
      done: (world) => added(world) || menuOpen(world),
    },
    {
      id: 'choose-effect',
      text: `Choose **${item}**.`,
      panel: 'inspector',
      target: (world) => {
        const label = effectMenuLabel(world)
        return label === null ? null : { selector: `[role="menu"][aria-label=${quoted(label)}] [role="menuitem"]`, text: item }
      },
      done: added,
    },
  ]
}

/** The opening every clip-effect walkthrough shares: a clip, selected, its Effects group open. */
export const clipEffectOpeningSteps: readonly WalkthroughStep[] = [...clipOnTimelineSteps, ...inspectorOnClipSteps]

/** The opening of the trim walkthroughs (#1307): a clip, selected, its Timing group open. */
export const clipTimingOpeningSteps: readonly WalkthroughStep[] = [
  ...clipOnTimelineSteps,
  selectClipStep,
  inspectorGroupStep('timing-group', 'Timing'),
]

/**
 * Whether the playhead is inside a video entry where it can be cut: off
 * its start and end and outside any transition's overlap. That is the
 * Preview's razor rule (`splitTargetAt`), so Split at playhead is enabled
 * exactly when this holds.
 */
export function playheadInClip(world: WalkthroughWorld): boolean {
  const target = splitTargetAt(world.timeline, world.playhead)
  if (target === null) return false
  const entry = world.timeline.entries.find((each) => each.id === target.entryId)
  return entry !== undefined && !isStillEntry(entry)
}

/** The Preview's seek bar, where the playhead is moved. */
const SEEK_BAR: WalkthroughTarget = { selector: '.preview-seek input[aria-label="Seek within sequence"]' }
/** The Timeline panel's ruler (#1138), which moves the playhead too. */
const TIMELINE_RULER: WalkthroughTarget = { selector: '.track-timeline .tt-ruler[aria-label="Playhead"]' }

/**
 * **Playhead** (#1307): the playhead moved into the clip, where it can be
 * cut, until `passed` holds. A walkthrough passes what its own task leaves
 * behind (a split), so moving the playhead afterwards, for example by
 * playing the result, does not bring the step back. `from` is where the
 * step points: the Preview's seek bar, or the Timeline's ruler for a task
 * done in the Timeline. Either moves the same playhead, so either does the
 * step.
 */
export function playheadSteps(from: 'preview' | 'tracks', passed: (world: WalkthroughWorld) => boolean): WalkthroughStep[] {
  return [
    {
      id: 'move-playhead',
      text:
        from === 'preview'
          ? 'Move the playhead into the clip, away from its start and end: click part way along the **Preview**\'s seek bar.'
          : 'Move the playhead into the clip, away from its start and end: click the **Timeline**\'s ruler above the clip.',
      panel: from,
      target: () => (from === 'preview' ? SEEK_BAR : TIMELINE_RULER),
      done: (world) => passed(world) || playheadInClip(world),
    },
  ]
}

/**
 * Whether the project has a clip cut in two (#1307): two video entries side
 * by side from one library clip, the first ending where the second starts
 * in the source. That is what a split leaves (`entry-split`), so Undo of
 * the split takes it away again.
 */
export function hasSplitClip(world: WalkthroughWorld): boolean {
  const entries = world.timeline.entries
  return entries.some((entry, index) => {
    const next = entries[index + 1]
    return (
      next !== undefined &&
      !isStillEntry(entry) &&
      !isStillEntry(next) &&
      entry.clipId === next.clipId &&
      entry.outPoint === next.inPoint
    )
  })
}

/**
 * **Two clips** (#1307, batch 2): a second entry on the sequence after the
 * first, so the two meet at a boundary, until `passed` holds. The step
 * points at the same **Add** as the Clip opening's last step: the same
 * clip twice is two entries. Any second entry will do, a still or a slate
 * included, since a boundary is what the walkthroughs that use it need.
 * `passed` is what the walkthrough's own task leaves behind (a
 * transition), so removing an entry afterwards does not bring the step
 * back once the task is done.
 */
export function twoClipsSteps(passed: (world: WalkthroughWorld) => boolean): WalkthroughStep[] {
  return [
    {
      id: 'add-second-clip',
      text: 'Add a second clip after the first: press the clip\'s **Add** again. The same clip twice will do.',
      panel: 'library',
      target: addFirstVideoClip,
      done: (world) => passed(world) || world.timeline.entries.length >= 2,
    },
  ]
}

/** The Timeline List panel (`Timeline.tsx`). */
const TIMELINE_LIST = 'section[aria-label="Timeline List"]'
/** A control in the Timeline List, by its accessible name. */
const inList = (label: string): WalkthroughTarget => ({ selector: `${TIMELINE_LIST} [aria-label=${quoted(label)}]` })

/**
 * `target` in the Timeline List, or, while it is hidden by a fold, the
 * fold's **▸**: its section folded (#300), the Sequence by default, then
 * the row `rowPosition` collapsed, which hides the row's controls.
 */
function inListUnfolded(
  world: WalkthroughWorld,
  target: WalkthroughTarget,
  rowPosition?: string,
  sectionTitle = 'Sequence',
): WalkthroughTarget {
  if (world.present(target)) return target
  const section = inList(`Expand ${sectionTitle} section`)
  if (world.present(section)) return section
  if (rowPosition !== undefined) {
    const row = inList(`Expand ${rowPosition}`)
    if (world.present(row)) return row
  }
  return target
}

/** The Timeline List header's **Add ▾** (#418), and its open menu. */
const ADD_MENU_TRIGGER: WalkthroughTarget = { selector: `${TIMELINE_LIST} .timeline-add-menu > .menu-trigger` }
const ADD_MENU = '[role="menu"][aria-label="Add menu"]'

/**
 * **Add ▾** (#1307, batch 3): the Timeline List header's **Add ▾** open,
 * then `item` in it, until `added` holds. As with **+ Effect ▾**, a
 * walkthrough passes what its item's presence is, so the menu step is done
 * once the item is there, and Undo of it brings the menu step back.
 */
export function addMenuSteps(item: string, added: (world: WalkthroughWorld) => boolean): WalkthroughStep[] {
  return [
    {
      id: 'open-add-menu',
      text: 'In the **Timeline List**, click **Add ▾** at the top.',
      panel: 'timeline',
      target: () => ADD_MENU_TRIGGER,
      done: (world) => added(world) || world.present({ selector: ADD_MENU }),
    },
    {
      id: 'choose-add-item',
      text: `Choose **${item}**.`,
      panel: 'timeline',
      target: () => ({ selector: `${ADD_MENU} [role="menuitem"]`, text: item }),
      done: added,
    },
  ]
}

/** The Sound library plugin's catalog id (`src/plugins/catalog.ts`, #861). */
export const SOUND_LIBRARY_PLUGIN = 'sound-library'

/** Whether the project has a sound to work on: in the library, or already a track on the timeline. */
function hasSound(world: WalkthroughWorld): boolean {
  return audioTracksOf(world.timeline).length > 0 || world.library.some((clip) => clip.kind === 'audio')
}

/** The add-to-timeline control of the library's first audio clip, which makes it a track. */
function addFirstSound(world: WalkthroughWorld): WalkthroughTarget | null {
  const clip = world.library.find((each) => each.kind === 'audio')
  return clip === undefined ? null : { selector: `.library-panel [aria-label=${quoted(`Add ${clip.name} to timeline`)}]` }
}

/**
 * **Sound** (#1307, batch 4): a sound on the timeline, as a track in the
 * Audio section. It is the Clip opening's twin for a sound: a music track
 * from the Sound library plugin (#861) through **Free media…**, with the
 * steps that turn the plugin on and close each dialog, or one of the
 * user's own through **Import clips**. Every step but the last is done
 * once an audio clip is in the library, so importing one skips them all.
 * The ids differ from the Clip opening's, since a walkthrough may hold
 * both.
 */
export const soundOnTimelineSteps: readonly WalkthroughStep[] = [
  {
    id: 'enable-sound-library',
    text:
      'Add a sound to work with: turn on **Sound library** from **File ▾** › **Plugins…** for a free music track, ' +
      'or click **Import clips** and choose a sound of your own.',
    target: (world) => enablePluginTarget(world, 'Sound library'),
    done: (world) => hasSound(world) || world.pluginOn(SOUND_LIBRARY_PLUGIN),
  },
  {
    id: 'close-plugins-sound',
    text: 'Sound library is on. Close **Plugins**.',
    target: () => closeButtonOf(PLUGINS_DIALOG),
    // Needed only once the plugin is on, as in the Clip opening.
    done: (world) =>
      hasSound(world) || !world.pluginOn(SOUND_LIBRARY_PLUGIN) || !world.present({ selector: PLUGINS_DIALOG }),
  },
  {
    id: 'add-sound',
    text:
      'Add a sound to work with: open **Free media…** and **Add** one of the Sound library\'s **Music** tracks, ' +
      'or click **Import clips** and choose a sound of your own.',
    panel: 'library',
    target: (world) => {
      // The whole Music section, so every track's ▶ and Add stay in reach.
      const music = { selector: `${FREE_MEDIA_DIALOG} [role="group"][aria-label="Sound library"] section[aria-label="Music"]` }
      if (world.present(music)) return music
      return { selector: '.library-panel .library-header > button', text: 'Free media…' }
    },
    done: hasSound,
  },
  {
    id: 'close-free-media-sound',
    text: 'The sound is in your library. Close **Free media**.',
    target: () => closeButtonOf(FREE_MEDIA_DIALOG),
    // Needed only once a sound is in the library, as in the Clip opening.
    done: (world) =>
      audioTracksOf(world.timeline).length > 0 ||
      !world.library.some((clip) => clip.kind === 'audio') ||
      !world.present({ selector: FREE_MEDIA_DIALOG }),
  },
  {
    id: 'add-sound-to-timeline',
    text: 'Add the sound to the timeline: press its **Add**. It becomes a track in the **Audio** section.',
    panel: 'library',
    target: addFirstSound,
    done: (world) => audioTracksOf(world.timeline).length > 0,
  },
]

// ---------------------------------------------------------------------------
// The walkthroughs.

/** A settings step on the selected clip's first zoom: the field by its accessible name. */
function zoomSettingStep(id: string, text: string, field: (position: string) => string): WalkthroughStep {
  return {
    id,
    text,
    panel: 'inspector',
    next: true,
    subject: (world) => selectedZoom(world)?.id ?? null,
    target: (world) => {
      const selected = selectedVideoEntry(world)
      return selected === null ? null : inInspector(field(selected.position))
    },
    done: (world) => selectedZoom(world) !== null,
  }
}

/**
 * **Zoom** (#1303, the pilot): the opening, + Effect ▾ › Zoom, then the
 * zoom's settings one field at a time, each with **Next**.
 */
export const ZOOM_WALKTHROUGH: Walkthrough = {
  id: 'zoom',
  title: 'Zoom',
  guide: { section: 'editing-video', anchor: 'zooms' },
  steps: [
    ...clipEffectOpeningSteps,
    ...effectMenuSteps('Zoom', (world) => selectedZoom(world) !== null),
    zoomSettingStep(
      'zoom-scale',
      '**scale** is how far it zooms in: 2× shows half the frame\'s width. Change it, or press **Next**.',
      (position) => `Zoom 1 scale of ${position}`,
    ),
    zoomSettingStep(
      'zoom-centre',
      '**centre** is the point it zooms towards, from 0 to 1 across and down. **Adjust visually…** sets it by dragging on the frame. Change it, or press **Next**.',
      (position) => `Zoom 1 centre X of ${position} (0 to 1)`,
    ),
    zoomSettingStep(
      'zoom-at',
      '**at** is when the zoom starts, in seconds into the clip. Change it, or press **Next**.',
      (position) => `Zoom 1 start of ${position} in seconds`,
    ),
    zoomSettingStep(
      'zoom-in',
      '**in** is how long it takes to zoom in. Change it, or press **Next**.',
      (position) => `Zoom 1 ramp-in of ${position} in seconds`,
    ),
    zoomSettingStep(
      'zoom-hold',
      '**hold** is how long it stays zoomed in. Change it, or press **Next**.',
      (position) => `Zoom 1 hold of ${position} in seconds`,
    ),
    zoomSettingStep(
      'zoom-out',
      '**out** is how long it takes to zoom back out. Change it, or press **Next**.',
      (position) => `Zoom 1 ramp-out of ${position} in seconds`,
    ),
  ],
  finish: 'Done: your clip zooms in. Play it in the **Preview** to see it. The **Zooms** section of the User Guide has the details.',
}

/** Whether the selected video entry plays less than its whole source: trimmed at either end. */
function selectedTrimmed(world: WalkthroughWorld): boolean {
  const selected = selectedVideoEntry(world)
  return selected !== null && (selected.entry.inPoint > 0 || selected.entry.outPoint < selected.entry.duration)
}

/** A settings step on the selected clip's trim: the field by its accessible name. */
function trimSettingStep(id: string, text: string, field: (position: string) => string): WalkthroughStep {
  return {
    id,
    text,
    panel: 'inspector',
    next: true,
    subject: (world) => selectedVideoEntry(world)?.entry.id ?? null,
    target: (world) => {
      const selected = selectedVideoEntry(world)
      return selected === null ? null : inInspector(field(selected.position))
    },
    done: (world) => selectedVideoEntry(world) !== null,
  }
}

/**
 * **Trimming** (#1307, batch 1): the opening, then the clip's **In** and
 * **Out** one at a time, each a settings step with **Next**, as a zoom's
 * fields are: the user may trim one end and leave the other.
 */
export const TRIM_WALKTHROUGH: Walkthrough = {
  id: 'trim',
  title: 'Trim',
  guide: { section: 'editing-video', anchor: 'trimming' },
  steps: [
    ...clipTimingOpeningSteps,
    trimSettingStep(
      'trim-in',
      '**In** is where the clip starts playing, in seconds into its file. Type a later time and press Enter to cut off its start. Change it if you like, then press **Next**.',
      (position) => `Trim in point of ${position} in seconds`,
    ),
    trimSettingStep(
      'trim-out',
      '**Out** is where the clip stops playing. Type an earlier time and press Enter to cut off its end. Change it if you like, then press **Next**.',
      (position) => `Trim out point of ${position} in seconds`,
    ),
  ],
  finish:
    'Done: your clip plays from its **In** to its **Out**. In the **Preview**, **Q** and **W** trim the clip at the playhead instead. The **Trimming** section of the User Guide has the details.',
}

/** The Trim window (#707), while it is open. */
const TRIM_DIALOG = '[data-testid="trim-dialog"]'
const trimWindowOpen = (world: WalkthroughWorld): boolean => world.present({ selector: TRIM_DIALOG })
/** Apply is enabled once a clamp has moved. */
const TRIM_APPLY_READY = `${TRIM_DIALOG} .trim-apply:not(:disabled)`

/**
 * **The Trim window** (#1307, batch 1): the opening, **Trim…**, a clamp
 * dragged, **Apply**. The task is done once the window has closed on a
 * trimmed clip, so a clip trimmed already counts as done, as a clip with
 * a zoom skips + Effect ▾ in the Zoom walkthrough. **Cancel** closes the
 * window on an untrimmed clip, and the bubble goes back to **Trim…**.
 */
export const TRIM_WINDOW_WALKTHROUGH: Walkthrough = {
  id: 'trim-window',
  title: 'Trim window',
  guide: { section: 'editing-video', anchor: 'the-trim-window' },
  steps: [
    ...clipTimingOpeningSteps,
    {
      id: 'open-trim-window',
      text: 'Click **Trim…** beside **In** and **Out** to open the Trim window.',
      panel: 'inspector',
      target: (world) => {
        const selected = selectedVideoEntry(world)
        return selected === null ? null : inInspector(`Trim ${selected.position} in the Trim window`)
      },
      done: (world) => trimWindowOpen(world) || selectedTrimmed(world),
    },
    {
      id: 'drag-clamp',
      text:
        'Drag the **In** clamp **[** along the strip to where the clip should start, or the **Out** clamp **]** to where it should end. **▶ Play trim** plays the part you keep.',
      target: () => ({ selector: `${TRIM_DIALOG} [data-testid="trim-strip"]` }),
      done: (world) => world.present({ selector: TRIM_APPLY_READY }) || (!trimWindowOpen(world) && selectedTrimmed(world)),
    },
    {
      id: 'apply-trim',
      text: 'Press **Apply** to trim the clip, or **Cancel** to leave it as it was.',
      target: () => ({ selector: `${TRIM_DIALOG} .trim-apply` }),
      done: (world) => !trimWindowOpen(world) && selectedTrimmed(world),
    },
  ],
  finish:
    'Done: your clip is trimmed. **Trim…** opens the window again whenever you want to change it, and **Undo** puts the clip back as it was.',
}

/** The Preview's Frame ▾ (#417), where Split at playhead is. */
const FRAME_MENU = '[role="menu"][aria-label="Frame menu"]'

/**
 * **Split at playhead** (#1307, batch 1): the opening, the playhead into
 * the clip, then **Frame ▾** › **Split at playhead**. The split is done
 * once the project holds a clip cut in two (`hasSplitClip`).
 */
export const SPLIT_AT_PLAYHEAD_WALKTHROUGH: Walkthrough = {
  id: 'split-at-playhead',
  title: 'Split at playhead',
  guide: { section: 'editing-video', anchor: 'split-at-playhead' },
  steps: [
    ...clipOnTimelineSteps,
    ...playheadSteps('preview', hasSplitClip),
    {
      id: 'open-frame-menu',
      text: 'Click **Frame ▾** under the **Preview**.',
      panel: 'preview',
      target: () => ({ selector: '.preview-frame-menu > .menu-trigger' }),
      done: (world) => hasSplitClip(world) || world.present({ selector: FRAME_MENU }),
    },
    {
      id: 'choose-split',
      text: 'Choose **Split at playhead**.',
      panel: 'preview',
      target: () => ({ selector: `${FRAME_MENU} [role="menuitem"]`, text: 'Split at playhead' }),
      done: hasSplitClip,
    },
  ],
  finish:
    'Done: the clip is cut in two at the playhead, and each part can be trimmed, moved or removed on its own. **Undo** takes the cut back.',
}

/**
 * **Splitting at the playhead** on the Timeline (#1307, batch 1): the
 * opening, the playhead into the clip from the Timeline's ruler, then the
 * Timeline's **Split**.
 */
export const TIMELINE_SPLIT_WALKTHROUGH: Walkthrough = {
  id: 'timeline-split',
  title: 'Split on the Timeline',
  guide: { section: 'graphical-timeline', anchor: 'splitting-at-the-playhead' },
  steps: [
    ...clipOnTimelineSteps,
    ...playheadSteps('tracks', hasSplitClip),
    {
      id: 'press-split',
      text: 'Press **Split**, at the top left of the **Timeline**. The **S** key does the same.',
      panel: 'tracks',
      target: () => ({ selector: '.track-timeline [data-testid="tt-split"]' }),
      done: hasSplitClip,
    },
  ],
  finish:
    'Done: the clip is cut in two at the playhead, each part a block of its own on the **Timeline**. **Undo** takes the cut back.',
}

/** The sequence's first transition, with the words the Timeline List names its boundary and its row by, or null. */
function firstTransition(world: WalkthroughWorld): { id: string; boundary: string; position: string } | null {
  const transition = transitionsOf(world.timeline)[0]
  if (transition === undefined) return null
  const index = world.timeline.entries.findIndex((entry) => entry.id === transition.beforeId)
  if (index < 0) return null
  return {
    id: `${transition.beforeId}>${transition.afterId}`,
    // The row's accessible names (`Timeline.tsx`): "between position <n> and <n + 1>".
    boundary: `between position ${index + 1} and ${index + 2}`,
    // Its fields sit in the row of the entry before the boundary.
    position: `${world.timeline.entries[index].name} at position ${index + 1}`,
  }
}
const hasTransition = (world: WalkthroughWorld): boolean => firstTransition(world) !== null

/**
 * A settings step on the first transition: its control in the Timeline
 * List, by accessible name, or the fold's **▸** while the Sequence section
 * is folded or the row collapsed (#1344).
 */
function transitionSettingStep(id: string, text: string, field: (boundary: string) => string): WalkthroughStep {
  return {
    id,
    text,
    panel: 'timeline',
    next: true,
    subject: (world) => firstTransition(world)?.id ?? null,
    target: (world) => {
      const transition = firstTransition(world)
      return transition === null ? null : inListUnfolded(world, inList(field(transition.boundary)), transition.position)
    },
    done: hasTransition,
  }
}

/**
 * **Transitions** (#1307, batch 2): the opening, a second clip (Two
 * clips), **+ Transition** between the first two entries in the Timeline
 * List, then the transition's type and duration, each a settings step
 * with **Next**. The task is done once the sequence has a transition, on
 * any boundary; the settings steps follow the first one.
 */
export const TRANSITION_WALKTHROUGH: Walkthrough = {
  id: 'transition',
  title: 'Transition',
  guide: { section: 'editing-video', anchor: 'transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom' },
  steps: [
    ...clipOnTimelineSteps,
    ...twoClipsSteps(hasTransition),
    {
      id: 'add-transition',
      text: 'In the **Timeline List**, press **+ Transition** between the first two entries of the **Sequence**. If they are folded away, unfold them with **▸** first.',
      panel: 'timeline',
      target: (world) => {
        const first = world.timeline.entries[0]
        const position = first === undefined ? undefined : `${first.name} at position 1`
        return inListUnfolded(world, inList('Add transition between position 1 and 2'), position)
      },
      done: hasTransition,
    },
    transitionSettingStep(
      'transition-type',
      'A new transition is a **Crossfade**. Choose another type here if you like: a slide, a wipe, a push, a fade through black or white, an iris or a cross-zoom. Then press **Next**.',
      (boundary) => `Transition type ${boundary}`,
    ),
    transitionSettingStep(
      'transition-duration',
      'This is how long the transition takes, in seconds. The two clips overlap by that much. Change it, or press **Next**.',
      (boundary) => `Transition duration ${boundary} in seconds`,
    ),
  ],
  finish:
    'Done: the first clip now blends into the second. Play it in the **Preview** to see it. **Use on every boundary** puts the same transition between every pair of entries.',
}

/** The Timeline List's control for one end's fade (`Timeline.tsx`): + Fade… before it is added. */
const fadeControl = (end: SequenceFadeEnd): string => `${TIMELINE_LIST} [data-testid="timeline-sequence-fade-${end}"]`
const fadeName = (end: SequenceFadeEnd): string => (end === 'in' ? 'Fade in from black' : 'Fade out to black')
const hasFade = (end: SequenceFadeEnd) => (world: WalkthroughWorld): boolean => sequenceFadeOf(world.timeline, end) !== undefined

/** **+ Fade in from black** or **+ Fade out to black**, in the Timeline List. */
function addFadeStep(end: SequenceFadeEnd, text: string): WalkthroughStep {
  return {
    id: `add-fade-${end}`,
    text,
    panel: 'timeline',
    target: (world) => inListUnfolded(world, { selector: `${fadeControl(end)} > button.timeline-sequence-fade-add` }),
    done: hasFade(end),
  }
}

/**
 * A fade's length and **With sound**: a settings step on its length field,
 * or the Sequence section's **▸** while it is folded (#1344). No row holds
 * a fade, so only the section can hide it.
 */
function fadeSettingStep(end: SequenceFadeEnd, text: string): WalkthroughStep {
  return {
    id: `fade-${end}-length`,
    text,
    panel: 'timeline',
    next: true,
    target: (world) => inListUnfolded(world, inList(`${fadeName(end)} duration in seconds`)),
    done: hasFade(end),
  }
}

/**
 * **Fade in from black and fade out to black** (#1307, batch 2): the
 * opening, then each end in turn: its **+ Fade…** in the Timeline List,
 * then its length, a settings step with **Next** that also names
 * **With sound**. The fades belong to the sequence, not to a clip, so a
 * fade removed and added again is not walked through afresh.
 */
export const SEQUENCE_FADE_WALKTHROUGH: Walkthrough = {
  id: 'sequence-fade',
  title: 'Fade in and out',
  guide: { section: 'editing-video', anchor: 'fade-in-from-black-and-fade-out-to-black' },
  steps: [
    ...clipOnTimelineSteps,
    addFadeStep(
      'in',
      'In the **Timeline List**, press **+ Fade in from black**, above the first entry of the **Sequence**. If the Sequence is folded away, unfold it with **▸** first.',
    ),
    fadeSettingStep(
      'in',
      'The video now starts on black. Type another length for the fade if you like, and tick **With sound** to fade the sound in with it. Then press **Next**.',
    ),
    addFadeStep('out', 'Now press **+ Fade out to black**, below the last entry of the **Sequence**.'),
    fadeSettingStep(
      'out',
      'The video now ends on black. Type another length for the fade if you like, and tick **With sound** to fade the sound out with it. Then press **Next**.',
    ),
  ],
  finish:
    'Done: your video fades in from black and out to black. Play it in the **Preview** to see it. Each fade\'s **✕** takes it away again.',
}

/** The project's first text overlay, with the words its Timeline List row is named by, or null. */
function firstText(world: WalkthroughWorld): { id: string; position: string } | null {
  const text = textsOf(world.timeline)[0]
  // The row's accessible names (`Timeline.tsx`): "text overlay at position <n>".
  return text === undefined ? null : { id: text.id, position: 'text overlay at position 1' }
}
const hasText = (world: WalkthroughWorld): boolean => firstText(world) !== null

/** The Add ▾ steps every text walkthrough opens with: a text overlay on the timeline. */
const textOverlaySteps: readonly WalkthroughStep[] = addMenuSteps('Text overlay', hasText)

/**
 * A settings step on the first text overlay's row in the Timeline List:
 * `field` names its control from the row's position. While the Text
 * section is folded or the row collapsed, it points at the fold's **▸**.
 * **Next** is remembered for that overlay, so one removed and added again
 * is walked through afresh.
 */
function textSettingStep(id: string, text: string, field: (position: string) => string, tag = ''): WalkthroughStep {
  return {
    id,
    text,
    panel: 'timeline',
    next: true,
    subject: (world) => firstText(world)?.id ?? null,
    target: (world) => {
      const overlay = firstText(world)
      if (overlay === null) return null
      const control: WalkthroughTarget = { selector: `${TIMELINE_LIST} ${tag}[aria-label=${quoted(field(overlay.position))}]` }
      return inListUnfolded(world, control, overlay.position, 'Text')
    },
    done: hasText,
  }
}

const textContentStep = textSettingStep(
  'text-content',
  'A new text overlay reads “Title”. Type your own words in its **Content** field: a line break there is a line break in the frame. Then press **Next**.',
  (position) => `Content of ${position}`,
)

/**
 * **Adding a title or text overlay** (#1307, batch 3): **Add ▾** ›
 * **Text overlay**, then its words. It needs no clip: text is typed, not
 * placed from the library.
 */
export const TEXT_OVERLAY_WALKTHROUGH: Walkthrough = {
  id: 'text-overlay',
  title: 'Text overlay',
  guide: { section: 'text-and-subtitles', anchor: 'adding-a-title-or-text-overlay' },
  steps: [...textOverlaySteps, textContentStep],
  finish:
    'Done: your title shows on the picture, centred, from the start of the video. Play it in the **Preview** to see it. The row\'s **✕** takes it away again.',
}

/**
 * **The properties** (#1307, batch 3): a text overlay, then its
 * properties in the order its row shows them, each a settings step with
 * **Next**: the words, when it shows, where, the font, the size, and the
 * colour with Bold and Italic. The fades have a walkthrough of their own.
 */
export const TEXT_PROPERTIES_WALKTHROUGH: Walkthrough = {
  id: 'text-properties',
  title: 'Text properties',
  guide: { section: 'text-and-subtitles', anchor: 'the-properties' },
  steps: [
    ...textOverlaySteps,
    textContentStep,
    textSettingStep(
      'text-timing',
      '**Shows at** is the second the text appears, and the field after it, **Shows for**, how many seconds it stays. Change them, or press **Next**.',
      (position) => `Start time of ${position} in seconds`,
    ),
    textSettingStep(
      'text-centre',
      'The **centre** is where the middle of the text sits: x across and y down, each 0 to 1 of the frame. 0.5 and 0.5 is the middle. **Adjust visually…** beside them lets you drag it instead. Change them, or press **Next**.',
      (position) => `Centre X of ${position} (0 to 1)`,
    ),
    textSettingStep(
      'text-font',
      'Choose a **Font**. The list shows each name in its own face. Then press **Next**.',
      (position) => `Font of ${position}`,
      'select',
    ),
    textSettingStep(
      'text-size',
      '**Size** is the height of a line, as a fraction of the frame\'s height. Change it, or press **Next**.',
      (position) => `Size of ${position} (fraction of frame height)`,
    ),
    textSettingStep(
      'text-colour',
      'Pick the text\'s **Color** here, and tick **Bold** or **Italic** beside it if you like. Then press **Next**.',
      (position) => `Color of ${position}`,
    ),
  ],
  finish:
    'Done: that is every property of a text overlay but its fades. Each change you made is one step for **Undo**. The **Inspector** shows the same properties for a selected text overlay.',
}

/**
 * **Fade-in and fade-out** (#1307, batch 3): a text overlay, then its
 * **Fade in** and **out**, each a settings step with **Next**.
 */
export const TEXT_FADE_WALKTHROUGH: Walkthrough = {
  id: 'text-fade',
  title: 'Text fade',
  guide: { section: 'text-and-subtitles', anchor: 'fade-in-and-fade-out' },
  steps: [
    ...textOverlaySteps,
    textSettingStep(
      'text-fade-in',
      'Type how many seconds the text takes to appear in **Fade in**, for example 0.5. 0 makes it appear at once. Then press **Next**.',
      (position) => `Fade-in of ${position} in seconds`,
    ),
    textSettingStep(
      'text-fade-out',
      'And in **out**, how many seconds it takes to disappear at the end of its window. Then press **Next**.',
      (position) => `Fade-out of ${position} in seconds`,
    ),
  ],
  finish:
    'Done: the text fades in and out over the times you typed. Play it in the **Preview** to see it. The two fades never overlap: together they are held within the text\'s own window.',
}

/** The project's first audio track, with the words its Timeline List row is named by, or null. */
function firstTrack(world: WalkthroughWorld): { track: AudioTrack; position: string } | null {
  const track = audioTracksOf(world.timeline)[0]
  // The row's accessible names (`Timeline.tsx`): "audio track <name> at position <n>".
  return track === undefined ? null : { track, position: `audio track ${track.name} at position 1` }
}
const ducks = (world: WalkthroughWorld): boolean => firstTrack(world)?.track.duck === true

/**
 * **Duck others** ticked on the first audio track's row in the Timeline
 * List, or the fold's **▸** while the Audio section is folded or the row
 * collapsed. Unticking it brings the step back.
 */
function duckOnStep(text: string): WalkthroughStep {
  return {
    id: 'duck-on',
    text,
    panel: 'timeline',
    target: (world) => {
      const first = firstTrack(world)
      if (first === null) return null
      return inListUnfolded(world, inList(`Duck other audio while ${first.position} plays`), first.position, 'Audio')
    },
    done: ducks,
  }
}

/**
 * **Duck others** (#1307, batch 4): a clip, whose own sound is what gets
 * lowered, then a sound on the timeline (Sound), then **Duck others** on
 * its row. The steps follow the first audio track, as the text
 * walkthroughs follow the first text overlay.
 */
export const DUCK_WALKTHROUGH: Walkthrough = {
  id: 'duck',
  title: 'Duck others',
  guide: { section: 'audio', anchor: 'duck-others' },
  steps: [
    ...clipOnTimelineSteps,
    ...soundOnTimelineSteps,
    duckOnStep(
      'In the **Timeline List**, tick **Duck others** on the sound\'s row in the **Audio** section. If it is folded away, unfold it with **▸** first.',
    ),
  ],
  finish:
    'Done: while this track plays, every other sound drops, the clip\'s own sound included (Sample media\'s Countdown has some). Play it in the **Preview** to hear it. The **to** field beside **Duck others** sets how far.',
}

/**
 * **The duck level** (#1307, batch 4): the same opening and **Duck
 * others**, since the level field shows only while it is on, then the
 * level, a settings step with **Next**. **Next** is remembered per track,
 * so a track removed and added again is walked through afresh.
 */
export const DUCK_LEVEL_WALKTHROUGH: Walkthrough = {
  id: 'duck-level',
  title: 'Duck level',
  guide: { section: 'audio', anchor: 'the-duck-level' },
  steps: [
    ...clipOnTimelineSteps,
    ...soundOnTimelineSteps,
    duckOnStep(
      'The duck level shows once **Duck others** is on. In the **Timeline List**, tick **Duck others** on the sound\'s row in the **Audio** section. If it is folded away, unfold it with **▸** first.',
    ),
    {
      id: 'duck-level',
      text:
        'The field after **to** is how far the other sound drops while this track plays: a fraction of its own volume, 0 for silence, 1 for no drop. Change it, or press **Next**.',
      panel: 'timeline',
      next: true,
      subject: (world) => firstTrack(world)?.track.id ?? null,
      target: (world) => {
        const first = firstTrack(world)
        if (first === null) return null
        return inListUnfolded(world, inList(`Duck level of ${first.position} (0 to 1)`), first.position, 'Audio')
      },
      done: ducks,
    },
  ],
  finish:
    'Done: the other sound drops to that level while the track plays. Each track has a level of its own, and turning **Duck others** off keeps it for next time.',
}

/** Every walkthrough, by id. */
export const WALKTHROUGHS: readonly Walkthrough[] = [
  ZOOM_WALKTHROUGH,
  TRIM_WALKTHROUGH,
  TRIM_WINDOW_WALKTHROUGH,
  SPLIT_AT_PLAYHEAD_WALKTHROUGH,
  TIMELINE_SPLIT_WALKTHROUGH,
  TRANSITION_WALKTHROUGH,
  SEQUENCE_FADE_WALKTHROUGH,
  TEXT_OVERLAY_WALKTHROUGH,
  TEXT_PROPERTIES_WALKTHROUGH,
  TEXT_FADE_WALKTHROUGH,
  DUCK_WALKTHROUGH,
  DUCK_LEVEL_WALKTHROUGH,
]

/** The walkthrough a guide heading starts, or undefined when it has none. */
export function walkthroughForHeading(section: string, anchor: string): Walkthrough | undefined {
  return WALKTHROUGHS.find((each) => each.guide.section === section && each.guide.anchor === anchor)
}

export function walkthroughById(id: string): Walkthrough | undefined {
  return WALKTHROUGHS.find((each) => each.id === id)
}

/**
 * The bubble's "Step n of m" (#1301): the steps still to do, plus those
 * the user has already been shown in this run. A step found done before
 * it was ever shown is skipped and not counted, so the count goes down as
 * steps are skipped. Each step is counted once, however often it is
 * undone and done again, since the count is a filter over the
 * walkthrough's own steps.
 *
 * A layout step on screen counts as a step of its own (#1312, the
 * customer's note on #1310): it takes the number of the step it stands in
 * front of, which moves up by one, and the total grows by one. Closing the
 * Inspector at "Step 1 of 6" reads "Step 1 of 7" for "Open the Inspector".
 * Only the layout step on screen is counted, so once the panel shows again
 * it drops out of the total, back to "Step 1 of 6": a panel opened and
 * closed again and again never makes the total grow beyond one.
 */
export function stepCount(
  walkthrough: Walkthrough,
  world: WalkthroughWorld,
  current: CurrentStep,
  shown: ReadonlySet<string>,
): { index: number; total: number } {
  const counted = walkthrough.steps.filter((step) => shown.has(step.id) || !isStepDone(step, world))
  if (current.kind === 'finish') return { index: counted.length, total: counted.length }
  if (current.kind === 'layout') {
    // It stands in front of the first step not done.
    const at = counted.findIndex((step) => !isStepDone(step, world))
    return { index: at < 0 ? 1 : at + 1, total: counted.length + 1 }
  }
  const at = counted.findIndex((step) => step.id === current.step.id)
  return { index: at < 0 ? 1 : at + 1, total: counted.length }
}
