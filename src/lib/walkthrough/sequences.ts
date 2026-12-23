import { splitTargetAt } from '../playback'
import type { PanelId } from '../panelLayout'
import type { SelectedElement } from '../sharedSettings'
import { audioTracksOf, isStillEntry, shapeGroupsOf, textsOf, videoOverlaysOf, zoomsOf } from '../timeline'
import type { TimelineEntry, TimelineState, VideoOverlay, ZoomEffect } from '../timeline'
import { allOf, isStepDone } from './engine'
import type { WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'

// ---------------------------------------------------------------------------
// What the shared sequences read.

/** The sequence's video entries: zooms and the other picture effects work on these. */
export function videoEntries(timeline: TimelineState): TimelineEntry[] {
  return timeline.entries.filter((entry) => !isStillEntry(entry))
}

/** Every element on the timeline, each of which has a block and can be selected. */
export const elementsOn = (timeline: TimelineState): SelectedElement[] => [
  ...timeline.entries.map((element) => ({ kind: 'entry' as const, id: element.id, element })),
  ...videoOverlaysOf(timeline).map((element) => ({ kind: 'video-overlay' as const, id: element.id, element })),
  ...textsOf(timeline).map((element) => ({ kind: 'text' as const, id: element.id, element })),
  ...shapeGroupsOf(timeline).map((element) => ({ kind: 'shape-group' as const, id: element.id, element })),
  ...audioTracksOf(timeline).map((element) => ({ kind: 'audio-track' as const, id: element.id, element })),
]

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

/** The selected overlay, a video or a picture, or null. */
export function selectedOverlay(world: WalkthroughWorld): { overlay: VideoOverlay; position: string } | null {
  const selection = world.selection
  if (selection === null || selection.kind !== 'video-overlay') return null
  const overlays = videoOverlaysOf(world.timeline)
  const index = overlays.findIndex((overlay) => overlay.id === selection.id)
  if (index < 0) return null
  // The row's accessible names (`Timeline.tsx`): "overlay <name> at position <n>".
  return { overlay: overlays[index], position: `overlay ${overlays[index].name} at position ${index + 1}` }
}

/** CSS attribute values are quoted with `"`; a clip's name may hold one. */
export const quoted = (value: string): string => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

/** An element's block on the Timeline, or a part of it. */
export const blockOf = (id: string | undefined, part = ''): WalkthroughTarget | null =>
  id === undefined ? null : { selector: `.track-timeline .tt-block[data-id=${quoted(id)}]${part}` }

/** The accessible names of the controls a step is about: one, or several it asks for together (#1375). */
export type FieldNames = string | readonly [string, ...string[]]

/** The controls `names`, of the element `tag` when given, in the part of the page `scope` selects. */
export function controlsIn(scope: string, names: FieldNames, tag = ''): WalkthroughTarget {
  const [first, ...others] = (typeof names === 'string' ? [names] : names).map((name) => ({
    selector: `${scope} ${tag}[aria-label=${quoted(name)}]`,
  }))
  return allOf(first, others)
}

/** A control in the Inspector, or several, by accessible name. */
export const inInspector = (names: FieldNames): WalkthroughTarget => controlsIn('section.inspector', names)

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

/** The header's File ▾, where Plugins… and Save As… are. */
const FILE_MENU_TARGET: WalkthroughTarget = { selector: '.project-file-menu > .menu-trigger' }
const FILE_MENU = '[role="menu"][aria-label="File menu"]'
/** The Plugins dialog (`PluginManager.tsx`), named by its heading, so found by its class. */
export const PLUGINS_DIALOG = '.plugin-manager'
/** Free media… (#1304), named by its heading, so found by its class. */
export const FREE_MEDIA_DIALOG = '.free-media-dialog'
/** The library header's **Free media…**, there while a media plugin is on. */
export const FREE_MEDIA_BUTTON: WalkthroughTarget = { selector: '.library-panel .library-header > button', text: 'Free media…' }
/** The Media library's **Import clips**. */
const IMPORT_CLIPS_BUTTON: WalkthroughTarget = { selector: '.library-panel .library-header > button', text: 'Import clips' }
/** A dialog's Close, the only button in its actions row. */
export const closeButtonOf = (dialog: string): WalkthroughTarget => ({ selector: `${dialog} .dialog-actions > button`, text: 'Close' })

/**
 * The way to a plugin's **Enable**, named as the Plugins dialog names it:
 * File ▾ while it is closed, then its Plugins…, then the plugin's Enable.
 */
function enablePluginTarget(world: WalkthroughWorld, name: string): WalkthroughTarget {
  const enable = { selector: `${PLUGINS_DIALOG} [aria-label=${quoted(`Enable ${name}`)}]` }
  return world.present(enable) ? enable : openPluginsTarget(world)
}

/** The way to an item of **File ▾**: the menu's button while it is closed, then the item. */
export function fileMenuTarget(world: WalkthroughWorld, item: string): WalkthroughTarget {
  if (world.present({ selector: FILE_MENU })) return { selector: `${FILE_MENU} [role="menuitem"]`, text: item }
  return FILE_MENU_TARGET
}

/** The way to the Plugins dialog: File ▾ while it is closed, then its Plugins…. */
export const openPluginsTarget = (world: WalkthroughWorld): WalkthroughTarget => fileMenuTarget(world, 'Plugins…')

/** A plugin a walkthrough needs: its catalog id and name (`src/plugins/catalog.ts`), and the step that asks for it. */
interface NeededPlugin {
  id: string
  name: string
  /** What the step says while the plugin is off. */
  text: string
  /** The Close step's id, unique within a walkthrough. */
  closeId?: string
  /** When neither step is needed whatever the plugin is, as once a clip is in the library. Never, by default. */
  passed?: (world: WalkthroughWorld) => boolean
}

/**
 * **Plugin** (#1307, batch 12): a plugin turned on in the Plugins dialog,
 * then the dialog closed, since it is modal and covers what comes next.
 * The Close step is needed only once the plugin is on: before that, the
 * first step points into the open dialog.
 */
export function pluginSteps({ id, name, text, closeId = `close-plugins-${id}`, passed = () => false }: NeededPlugin): WalkthroughStep[] {
  return [
    {
      id: `enable-${id}`,
      text,
      target: (world) => enablePluginTarget(world, name),
      done: (world) => passed(world) || world.pluginOn(id),
    },
    {
      id: closeId,
      text: `${name} is on. Close **Plugins**.`,
      target: () => closeButtonOf(PLUGINS_DIALOG),
      done: (world) => passed(world) || !world.pluginOn(id) || !world.present({ selector: PLUGINS_DIALOG }),
    },
  ]
}

/** The add-to-timeline control of the library's first clip of `kind`, or null. */
function addFirstOf(world: WalkthroughWorld, kind: 'video' | 'image'): WalkthroughTarget | null {
  const clip = world.library.find((each) => each.kind === kind)
  return clip === undefined ? null : { selector: `.library-panel [aria-label=${quoted(`Add ${clip.name} to timeline`)}]` }
}

/**
 * The first video clip's: the Clip opening's last step points at it, and
 * Two clips points at it again.
 */
const addFirstVideoClip = (world: WalkthroughWorld): WalkthroughTarget | null => addFirstOf(world, 'video')

/** What can go on the sequence after the first entry: a video clip, or a photo in a project without one (#1403). */
const addSecondClip = (world: WalkthroughWorld): WalkthroughTarget | null => addFirstVideoClip(world) ?? addFirstOf(world, 'image')

/**
 * **Something in the library** (#1303), with the sample clips (#1306, the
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
 * Every one of these steps is done once `enough` holds, so importing one's
 * own clip skips them all, as in #1303. The last is passed whatever is open
 * once the clip is `used`. `section` is the part of Sample media it points
 * at.
 */
export function addToLibrarySteps(
  texts: { enable: string; add: string; close: string },
  enough: (world: WalkthroughWorld) => boolean,
  used: (world: WalkthroughWorld) => boolean = () => false,
  section: 'Clips' | 'Images' = 'Clips',
): WalkthroughStep[] {
  return [
    ...pluginSteps({ id: SAMPLE_MEDIA_PLUGIN, name: 'Sample media', text: texts.enable, closeId: 'close-plugins', passed: enough }),
    {
      id: 'add-clip',
      text: texts.add,
      panel: 'library',
      target: (world) => {
        // Sample media's whole Clips section, not one Add: the bubble never
        // covers what it points at, so every clip's Add stays in reach.
        const sample = { selector: `${FREE_MEDIA_DIALOG} [role="group"][aria-label="Sample media"] section[aria-label="${section}"]` }
        return world.present(sample) ? sample : FREE_MEDIA_BUTTON
      },
      done: enough,
    },
    {
      id: 'close-free-media',
      text: texts.close,
      target: () => closeButtonOf(FREE_MEDIA_DIALOG),
      // Needed only once the clip is in the library: before that, the step
      // above points into the open dialog.
      done: (world) => used(world) || !enough(world) || !world.present({ selector: FREE_MEDIA_DIALOG }),
    },
  ]
}

const ONE_CLIP_ADDED = 'The clip is in your library. Close **Free media**.'

/** **A video clip in the library**, or already on the timeline: what most walkthroughs open with. */
export const clipInLibrarySteps: readonly WalkthroughStep[] = addToLibrarySteps(
  {
    enable:
      'Add a video clip to work with: turn on **Sample media** from **File ▾** › **Plugins…** for a sample clip, ' +
      'or click **Import clips** and choose one of your own.',
    add:
      'Add a video clip to work with: open **Free media…** and **Add** one of the sample **Clips**, ' +
      'or click **Import clips** and choose one of your own.',
    close: ONE_CLIP_ADDED,
  },
  hasVideoClip,
  (world) => videoEntries(world.timeline).length > 0,
)

/** **A clip of any kind in the library** (#1307, batch 14), for what a sound or an image can do too. */
export const anyClipInLibrarySteps: readonly WalkthroughStep[] = addToLibrarySteps(
  {
    enable:
      'Add a clip to work with: turn on **Sample media** from **File ▾** › **Plugins…** for a sample one, ' +
      'or click **Import clips** and choose a file of your own.',
    add:
      'Add a clip to work with: open **Free media…** and **Add** one of the sample **Clips**, ' +
      'or click **Import clips** and choose a file of your own.',
    close: ONE_CLIP_ADDED,
  },
  (world) => world.library.length > 0,
)

/**
 * An item in a library clip's open **⋯** menu, whichever clip's it is: no two
 * menus are open at once. A Timeline List row's menu, named "More actions for
 * <name> at position <n>", is not one, though it has a **Rename…** too.
 */
const libraryMenuItem = (item: string): WalkthroughTarget => ({
  selector: '[role="menu"][aria-label^="More actions for "]:not([aria-label*=" at position "]) [role="menuitem"]',
  text: item,
})

/** Where `item` of the library clip `name` is chosen: the item while the menu is open, else the clip's **⋯**. */
export function libraryMenuTarget(world: WalkthroughWorld, name: string | undefined, item: string): WalkthroughTarget | null {
  if (world.present(libraryMenuItem(item))) return libraryMenuItem(item)
  return name === undefined ? null : { selector: `.library-panel [aria-label=${quoted(`More actions for ${name}`)}]` }
}

/**
 * **Library ⋯** (#1307, batch 14): the **⋯** of a clip in the library, open,
 * then `item` in it, until `chosen` holds. As with **Row ⋯**, a walkthrough
 * passes what its item leaves behind, so the menu step is done once it is
 * there.
 */
export function libraryMenuSteps(
  item: string,
  chosen: (world: WalkthroughWorld) => boolean,
  {
    ids = ['open-library-menu', 'choose-library-item'],
    open = 'In the **Media library**, click the **⋯** on the clip.',
    clipOf = (world: WalkthroughWorld) => world.library[0],
  }: { ids?: readonly [string, string]; open?: string; clipOf?: (world: WalkthroughWorld) => { name: string } | undefined } = {},
): WalkthroughStep[] {
  const target = (world: WalkthroughWorld) => libraryMenuTarget(world, clipOf(world)?.name, item)
  return [
    { id: ids[0], text: open, panel: 'library', target, done: (world) => chosen(world) || world.present(libraryMenuItem(item)) },
    { id: ids[1], text: `Choose **${item}**.`, panel: 'library', target, done: chosen },
  ]
}

/** **A clip on the timeline** (#1303): a clip in the library, then its **Add**. */
export const clipOnTimelineSteps: readonly WalkthroughStep[] = [
  ...clipInLibrarySteps,
  {
    id: 'add-to-timeline',
    text: 'Add the clip to the timeline: press its **Add**.',
    panel: 'library',
    target: addFirstVideoClip,
    done: (world) => videoEntries(world.timeline).length > 0,
  },
]

/**
 * **A picture on the timeline** (#1364): the Clip opening, passed over once
 * the sequence holds anything at all, a photo or a slate included. It opens
 * a walkthrough that needs something in the frame and not a video clip:
 * text and shapes, which **Add ▾** adds without one but which show nowhere
 * while the Preview is empty, and the export dialog.
 */
export const pictureSteps: readonly WalkthroughStep[] = clipOnTimelineSteps.map((step) => ({
  ...step,
  done: (world: WalkthroughWorld) => world.timeline.entries.length > 0 || step.done(world),
}))

/**
 * **An element on the timeline** (#1307, batch 20): the Clip opening, passed
 * over once the timeline holds anything at all, a sound or a text included,
 * for what can be done to an element of any kind.
 */
export const anyElementSteps: readonly WalkthroughStep[] = clipOnTimelineSteps.map((step) => ({
  ...step,
  done: (world: WalkthroughWorld) => elementsOn(world.timeline).length > 0 || step.done(world),
}))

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

/**
 * **+ Effect ▾ open** in the Inspector (#862), on the selected clip or what
 * `selectedOf` finds, until `added` holds: an effect walkthrough passes what
 * its effect's presence is, so the menu step is done once the effect is
 * there and the menu has closed.
 */
export function effectMenuSteps(
  item: string,
  added: (world: WalkthroughWorld) => boolean,
  selectedOf: (world: WalkthroughWorld) => { position: string } | null = selectedVideoEntry,
): WalkthroughStep[] {
  const effectMenuLabel = (world: WalkthroughWorld): string | null => {
    const selected = selectedOf(world)
    return selected === null ? null : `+ Effect on ${selected.position}`
  }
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

/** The Settings dialog (`SettingsControl.tsx`), named by its heading, so found by its class. */
const SETTINGS_DIALOG = '.settings-dialog'
const VISUAL_EDITORS_SETTING: WalkthroughTarget = { selector: `${SETTINGS_DIALOG} .settings-label`, text: 'Visual editors' }

/**
 * **Editor** (#1307, batch 22): a visual editor open, by its **Adjust
 * visually…** or **Draw shapes…**, until `passed` holds. With *Visual
 * editors* off in Settings there is no such button, so a step before it
 * turns them on. That step is needed only while `beside`, a field the button
 * stands next to, shows without it: before that, nobody can tell.
 */
export function editorSteps({
  editor,
  text,
  panel,
  button,
  beside,
  passed = () => false,
}: {
  /** The open editor's selector. */
  editor: string
  /** What the step that opens it says. */
  text: string
  panel: PanelId
  button: (world: WalkthroughWorld) => WalkthroughTarget | null
  beside: (world: WalkthroughWorld) => WalkthroughTarget | null
  passed?: (world: WalkthroughWorld) => boolean
}): WalkthroughStep[] {
  const shows = (world: WalkthroughWorld, target: WalkthroughTarget | null) => target !== null && world.present(target)
  const opened = (world: WalkthroughWorld) => passed(world) || world.present({ selector: editor })
  return [
    {
      id: 'visual-editors-on',
      text: 'The visual editors are off. In **File ▾** › **Settings…**, set **Visual editors** to **On**, then close **Settings**.',
      target: (world) =>
        world.present(VISUAL_EDITORS_SETTING)
          ? allOf(VISUAL_EDITORS_SETTING, [closeButtonOf(SETTINGS_DIALOG)])
          : fileMenuTarget(world, 'Settings…'),
      done: (world) =>
        opened(world) || !shows(world, beside(world)) || (shows(world, button(world)) && !world.present(VISUAL_EDITORS_SETTING)),
    },
    { id: 'open-editor', text, panel, target: button, done: opened },
  ]
}

/** The opening of the trim walkthroughs (#1307): a clip, selected, its Timing group open. */
export const clipTimingOpeningSteps: readonly WalkthroughStep[] = [
  ...clipOnTimelineSteps,
  selectClipStep,
  inspectorGroupStep('timing-group', 'Timing'),
]

/**
 * **Picture ▸** (#1307, batch 10): a clip, selected, its Picture group open.
 * It is the one group that starts closed, so its step usually shows.
 */
export const clipPictureOpeningSteps: readonly WalkthroughStep[] = [
  ...clipOnTimelineSteps,
  selectClipStep,
  inspectorGroupStep('picture-group', 'Picture'),
]

/** The library's first clip with a picture, a video or an image: what **Add as overlay** can place. */
const firstPictureClip = (world: WalkthroughWorld) => world.library.find((clip) => clip.kind !== 'audio')
const hasOverlay = (world: WalkthroughWorld): boolean => videoOverlaysOf(world.timeline).length > 0

/**
 * **Overlay** (#1307, batch 11): an overlay on the timeline, over something
 * on the sequence. The Clip opening runs first, until the sequence holds
 * anything at all and there is an overlay or a clip to make one of, so a
 * photo will do for both. Its two Close steps keep their own checks: a
 * dialog still open covers the library whatever the project holds. Then the
 * library clip's **⋯** › **Add as overlay**. The same clip as is on the
 * sequence will do, since the overlay shows small, in a corner.
 */
export const overlayOnTimelineSteps: readonly WalkthroughStep[] = [
  ...clipOnTimelineSteps.map((step) =>
    step.id.startsWith('close-')
      ? step
      : {
          ...step,
          done: (world: WalkthroughWorld) =>
            (world.timeline.entries.length > 0 && (hasOverlay(world) || firstPictureClip(world) !== undefined)) || step.done(world),
        },
  ),
  ...libraryMenuSteps('Add as overlay', hasOverlay, {
    ids: ['open-library-menu', 'add-as-overlay'],
    open: 'Now a picture to lay over it: click the **⋯** on a clip in the **Media library**. The same clip will do.',
    clipOf: firstPictureClip,
  }),
]

/** **The overlay selected**, as `selectClipStep` selects the clip: its block double-clicked, which opens the Inspector on it. */
export const selectOverlayStep: WalkthroughStep = {
  id: 'select-overlay',
  text: 'Double-click the overlay on the **Overlays** track of the **Timeline** to select it and open its settings.',
  panel: 'tracks',
  target: (world) => {
    const overlay = videoOverlaysOf(world.timeline)[0]
    return overlay === undefined ? null : { selector: `.tt-block[data-id=${quoted(overlay.id)}]` }
  },
  done: (world) => selectedOverlay(world) !== null,
}

/** The opening of the overlay's picture walkthroughs: an overlay, selected, its Picture group open. */
export const overlayPictureOpeningSteps: readonly WalkthroughStep[] = [
  ...overlayOnTimelineSteps,
  selectOverlayStep,
  inspectorGroupStep('picture-group', 'Picture'),
]

/** The opening of the overlay's effect walkthroughs: an overlay, selected, its Effects group open. */
export const overlayEffectOpeningSteps: readonly WalkthroughStep[] = [
  ...overlayOnTimelineSteps,
  selectOverlayStep,
  inspectorGroupStep('effects-group', 'Effects'),
]

/**
 * `plugin` on, then `steps`, which open with the Clip opening (#1307,
 * batches 12 and 13). The plugin comes first, so in a brand-new project one
 * visit to **Plugins** turns on both it and Sample media: its Close step
 * waits while the first of `steps` still points into the dialog.
 */
export function withPlugin(plugin: NeededPlugin, steps: readonly WalkthroughStep[]): WalkthroughStep[] {
  const [enable, close] = pluginSteps(plugin)
  return [enable, { ...close, done: (world) => close.done(world) || !isStepDone(steps[0], world) }, ...steps]
}

/** The Visual effects plugin's catalog id (`src/plugins/catalog.ts`, #862). */
export const VISUAL_EFFECTS_PLUGIN = 'visual-effects'

/** The Visual effects plugin on, then `opening`, an effect walkthrough's opening on a clip or an overlay. */
export const withVisualEffects = (opening: readonly WalkthroughStep[]): WalkthroughStep[] =>
  withPlugin(
    {
      id: VISUAL_EFFECTS_PLUGIN,
      name: 'Visual effects',
      text: 'This effect comes with the **Visual effects** plugin. In **File ▾** › **Plugins…**, turn it on.',
    },
    opening,
  )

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

/**
 * **The sequence in the Preview** (#1307, batch 15): a library clip
 * previewed there hides the seek bar and the transport, so a step that
 * points at them first asks for **Back to sequence**, until `passed` holds.
 */
export const sequenceShownStep = (passed: (world: WalkthroughWorld) => boolean = () => false): WalkthroughStep => ({
  id: 'back-to-sequence',
  text: 'The **Preview** is showing one clip of your library on its own. Press **Back to sequence** to see your video again.',
  panel: 'preview',
  target: () => ({ selector: '.source-preview .source-preview-actions > button', text: 'Back to sequence' }),
  done: (world) => passed(world) || !world.present({ selector: '.source-preview' }),
})

/** The Preview's seek bar, where the playhead is moved. */
export const SEEK_BAR: WalkthroughTarget = { selector: '.preview-seek input[aria-label="Seek within sequence"]' }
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
    ...(from === 'preview' ? [sequenceShownStep(passed)] : []),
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

/** The Preview's **Frame ▾** (#417), closed and open. */
const FRAME_MENU_TRIGGER: WalkthroughTarget = { selector: '.preview-frame-menu > .menu-trigger' }
const FRAME_MENU = '[role="menu"][aria-label="Frame menu"]'

/**
 * **Frame ▾** (#1307): the Preview's **Frame ▾** open, then `item` in it,
 * until `chosen` holds. As with **Add ▾**, a walkthrough passes what its
 * item leaves behind, so Undo of it brings the menu back. `open` is the
 * first step's words, and `also` what else they name.
 */
export function frameMenuSteps(
  item: string,
  chosen: (world: WalkthroughWorld) => boolean,
  {
    id = 'choose-frame-item',
    open = 'Click **Frame ▾** under the **Preview**.',
    also = [],
  }: { id?: string; open?: string; also?: readonly WalkthroughTarget[] } = {},
): WalkthroughStep[] {
  return [
    {
      id: 'open-frame-menu',
      text: open,
      panel: 'preview',
      target: () => allOf(FRAME_MENU_TRIGGER, also),
      done: (world) => chosen(world) || world.present({ selector: FRAME_MENU }),
    },
    {
      id,
      text: `Choose **${item}**.`,
      panel: 'preview',
      target: () => ({ selector: `${FRAME_MENU} [role="menuitem"]`, text: item }),
      done: chosen,
    },
  ]
}

/** A control of the Preview's transport, by accessible name. */
export const inTransport = (name: string, state = ''): WalkthroughTarget => ({
  selector: `.preview-controls [aria-label="${name}"]${state}`,
})

/** The amber span between the marks, there once the in mark lies before the out mark. */
export const MARKED_RANGE: WalkthroughTarget = { selector: '.preview-seek .preview-marked-range' }

/**
 * **Marks** (#1307, batches 15 and 18): **⇥** and **⇤**, each at the
 * playhead, until the range between them shows or `passed` holds. `texts`
 * say where to put them.
 */
export function markRangeSteps(
  passed: (world: WalkthroughWorld) => boolean,
  texts: { markIn: string; markOut: string },
): WalkthroughStep[] {
  const marked = (world: WalkthroughWorld): boolean => passed(world) || world.present(MARKED_RANGE)
  return [
    {
      id: 'mark-in',
      text: texts.markIn,
      panel: 'preview',
      target: () => allOf(inTransport('Mark in'), [SEEK_BAR]),
      done: (world) => marked(world) || world.present({ selector: '.preview-seek .preview-mark-in' }),
    },
    {
      id: 'mark-out',
      text: texts.markOut,
      panel: 'preview',
      target: () => allOf(inTransport('Mark out'), [SEEK_BAR]),
      done: marked,
    },
  ]
}

const MARKER_NAME: WalkthroughTarget = { selector: '.preview-marker-naming input' }

/**
 * **Chapter marker** (#1307, batches 15 and 18): **Frame ▾** › **Add chapter
 * marker at playhead**, until `hasMarker` holds, then its name, until
 * `passed` does.
 */
export function chapterMarkerSteps(
  hasMarker: (world: WalkthroughWorld) => boolean,
  passed: (world: WalkthroughWorld) => boolean,
): WalkthroughStep[] {
  return [
    ...frameMenuSteps('Add chapter marker at playhead', hasMarker, {
      open: 'Click the seek bar where a chapter should begin, then click **Frame ▾**.',
      also: [SEEK_BAR],
    }),
    {
      id: 'name-chapter',
      text: 'Type the chapter\'s name, then press **Enter**. **Esc** keeps the name it has.',
      panel: 'preview',
      target: () => MARKER_NAME,
      done: (world) => passed(world) || !world.present(MARKER_NAME),
    },
  ]
}

/**
 * Whether two video entries side by side are parts of one library clip, the
 * first's end and the second's start in the source as `meet` says. With
 * `id`, only a pair that entry is one of counts.
 */
function hasClipParts(world: WalkthroughWorld, meet: (end: number, start: number) => boolean, id?: string): boolean {
  const entries = world.timeline.entries
  return entries.some((entry, index) => {
    const next = entries[index + 1]
    return (
      next !== undefined &&
      (id === undefined || entry.id === id || next.id === id) &&
      !isStillEntry(entry) &&
      !isStillEntry(next) &&
      entry.clipId === next.clipId &&
      meet(entry.outPoint, next.inPoint)
    )
  })
}

/**
 * Whether the project has a clip cut in two (#1307), or the entry `id` is
 * half of one: the first ends where the second starts in the source. That
 * is what a split leaves (`entry-split`), so Undo of the split takes it
 * away again.
 */
export const hasSplitClip = (world: WalkthroughWorld, id?: string): boolean =>
  hasClipParts(world, (end, start) => end === start, id)

/**
 * Whether a part was cut out of the middle of a clip (#1307, batch 18), the
 * entry `id`'s when given: the second starts later in the source than the
 * first ends. That is what Cut out marked range and Cut… leave.
 */
export const hasCutClip = (world: WalkthroughWorld, id?: string): boolean => hasClipParts(world, (end, start) => end < start, id)

/** The question a cut asks first when it would change more than clips (#824), by its button. */
const CUT_OUT_BUTTON: WalkthroughTarget = { selector: '[role="dialog"] .dialog-danger', text: 'Cut out' }
/** Whether that question is open: the cut was chosen, and waits for the answer. */
export const cutAsked = (world: WalkthroughWorld): boolean => world.present(CUT_OUT_BUTTON)

/**
 * The answer to that question: a step only while it is open. The steps
 * before it count as done then, so **Cancel** brings them back.
 */
export const confirmCutStep: WalkthroughStep = {
  id: 'confirm-cut',
  text: 'This cut also changes what the question says. Press **Cut out** to go ahead, or **Cancel** to leave everything as it was.',
  target: () => CUT_OUT_BUTTON,
  done: (world) => !cutAsked(world),
}

/**
 * **Two clips** (#1307, batch 2): a second entry on the sequence after the
 * first, so the two meet at a boundary, until `passed` holds. The step
 * points at the same **Add** as the Clip opening's last step: the same
 * clip twice is two entries. Any second entry will do, a still or a slate
 * included, since a boundary is what the walkthroughs that use it need.
 * `passed` is what the walkthrough's own task leaves behind (a
 * transition), so removing an entry afterwards does not bring the step
 * back once the task is done. `second` is what counts as the second clip,
 * for a task that needs more of it than its place.
 *
 * A walkthrough that opens with `pictureSteps` can get here with no video
 * clip in the library (#1403): with a photo, whose **Add** the step then
 * points at, or with a slate alone, when a step of its own asks for a clip.
 */
export function twoClipsSteps(
  passed: (world: WalkthroughWorld) => boolean,
  second: (world: WalkthroughWorld) => boolean = (world) => world.timeline.entries.length >= 2,
): WalkthroughStep[] {
  const done = (world: WalkthroughWorld) => passed(world) || second(world)
  return [
    {
      id: 'import-second-clip',
      text: 'Your library has no clip to add after the first one. Click **Import clips** and choose a video or a photo.',
      panel: 'library',
      target: () => IMPORT_CLIPS_BUTTON,
      done: (world) => done(world) || addSecondClip(world) !== null,
    },
    {
      id: 'add-second-clip',
      text: 'Add a second clip after the first: press the clip\'s **Add** again. The same clip twice will do.',
      panel: 'library',
      target: addSecondClip,
      done,
    },
  ]
}

/** The Timeline List panel (`Timeline.tsx`). */
export const TIMELINE_LIST = 'section[aria-label="Timeline List"]'
/** A control in the Timeline List, or several, by accessible name. */
export const inList = (names: FieldNames): WalkthroughTarget => controlsIn(TIMELINE_LIST, names)

/**
 * `target` in the Timeline List, or, while it is hidden by a fold, the
 * fold's **▸**: its section folded (#300), the Sequence by default, then
 * the row `rowPosition` collapsed, which hides the row's controls.
 */
export function inListUnfolded(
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

/** An open row's **⋯** menu (#419), named for the row by its position: "<name> at position <n>". */
const rowMenu = (position: string): string => `[role="menu"][aria-label=${quoted(`More actions for ${position}`)}]`

/**
 * Where `item` in the **⋯** menu of the Timeline List's row `position` is
 * chosen: the item while the menu is open, else the row's **⋯**, or the
 * fold's **▸** while its section, the Sequence by default, is folded.
 */
export function rowMenuTarget(world: WalkthroughWorld, position: string, item: string, section?: string): WalkthroughTarget {
  const inMenu = { selector: `${rowMenu(position)} [role="menuitem"]`, text: item }
  return world.present(inMenu) ? inMenu : inListUnfolded(world, inList(`More actions for ${position}`), undefined, section)
}

/**
 * **Row ⋯** (#1307, batch 8): the **⋯** of the row `rowOf` names, open,
 * then `item` in it, until `chosen` holds. As with **Add ▾**, a walkthrough
 * passes what its item leaves behind (a copy, the name's field), so the
 * menu step is done once it is there, and Undo of it brings the menu back.
 * `row` says whose row it is, and `section` the part of the list it is in.
 */
export function rowMenuSteps(
  rowOf: (world: WalkthroughWorld) => string | null,
  item: string,
  chosen: (world: WalkthroughWorld) => boolean,
  { row = 'the clip\'s row', section }: { row?: string; section?: string } = {},
): WalkthroughStep[] {
  const target = (world: WalkthroughWorld): WalkthroughTarget | null => {
    const position = rowOf(world)
    return position === null ? null : rowMenuTarget(world, position, item, section)
  }
  return [
    {
      id: 'open-row-menu',
      text: `In the **Timeline List**, click the **⋯** on ${row}.`,
      panel: 'timeline',
      target,
      done: (world) => {
        const position = rowOf(world)
        return chosen(world) || (position !== null && world.present({ selector: rowMenu(position) }))
      },
    },
    { id: 'choose-row-item', text: `Choose **${item}**.`, panel: 'timeline', target, done: chosen },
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
  ...pluginSteps({
    id: SOUND_LIBRARY_PLUGIN,
    name: 'Sound library',
    text:
      'Add a sound to work with: turn on **Sound library** from **File ▾** › **Plugins…** for a free music track, ' +
      'or click **Import clips** and choose a sound of your own.',
    closeId: 'close-plugins-sound',
    passed: hasSound,
  }),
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
      return FREE_MEDIA_BUTTON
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

/**
 * The export dialog (#164), named by its heading, so found by its actions
 * row: open while that row is in the page.
 */
const EXPORT_ACTIONS = '.export-dialog-actions'
/** The dialog's **Export**, which a walkthrough points at and never asks to be pressed. */
export const EXPORT_BUTTON: WalkthroughTarget = { selector: `${EXPORT_ACTIONS} > button`, text: 'Export' }
export const inExportDialog = (world: WalkthroughWorld): boolean => world.present({ selector: EXPORT_ACTIONS })

/**
 * **Export dialog** (#1307, batch 5): something on the timeline to export,
 * then **Export Project…**, then `steps` inside the dialog. Any entry on the
 * sequence enables **Export Project…**, which is when `pictureSteps` are done.
 *
 * The last of `steps` is a settings step. Once it is passed, the dialog may
 * close: exporting closes it, and that must not bring **Export Project…**
 * back. Before that, closing it does. `before` is what the project needs
 * first, such as a chapter marker.
 */
export function exportDialogSteps(steps: readonly WalkthroughStep[], before: readonly WalkthroughStep[] = []): WalkthroughStep[] {
  const last = steps[steps.length - 1]
  return [
    ...pictureSteps,
    ...before,
    {
      id: 'open-export',
      text: 'Click **Export Project…**, at the top of the window.',
      target: () => ({ selector: '.project-controls > button', text: 'Export Project…' }),
      done: (world) => isStepDone(last, world) || inExportDialog(world),
    },
    ...steps,
  ]
}
