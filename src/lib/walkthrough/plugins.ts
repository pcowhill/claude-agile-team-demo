import { isFontPackFont } from '../../plugins/fontPackIds'
import { isPatternTransition } from '../../plugins/patternTransitionsIds'
import { isShapedWipeTransition } from '../../plugins/shapedWipesIds'
import { isTitleTemplateGroup } from '../../plugins/titleTemplateNames'
import type { MediaKind } from '../mediaLibrary'
import { shapeGroupsOf, textsOf, transitionsOf } from '../timeline'
import { firstTransition, transitionOnTimelineSteps, VIGNETTE_WALKTHROUGH } from './editingVideo'
import { allOf, isStepDone } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'
import { EXPORT_GIF_WALKTHROUGH, exportSetting, FORMAT_GROUP, MORE_FORMATS_PLUGIN } from './export'
import {
  addMenuSteps,
  closeButtonOf,
  controlsIn,
  exportDialogSteps,
  FREE_MEDIA_BUTTON,
  FREE_MEDIA_DIALOG,
  inList,
  inListUnfolded,
  openPluginsTarget,
  pictureSteps,
  PLUGINS_DIALOG,
  pluginSteps,
  SAMPLE_MEDIA_PLUGIN,
  SOUND_LIBRARY_PLUGIN,
  TIMELINE_LIST,
  withPlugin,
} from './sequences'
import { firstText, textOverlaySteps } from './textAndSubtitles'

/**
 * The walkthroughs of the guide's **Plugins** page (`plugins.md`, #1307,
 * batch 17): the plugin manager, then each plugin turned on and the first
 * thing it adds used once. The page of what it adds has the walkthroughs in
 * full, so two of these are those, from this page's section.
 */

const section = (anchor: string) => ({ section: 'plugins', anchor })
/** What the step says while the plugin is off. */
const turnOn = (name: string): string => `In **File ▾** › **Plugins…**, turn on **${name}**.`

const pluginListStep: WalkthroughStep = {
  id: 'plugin-list',
  text:
    'Each plugin is here with what it adds. **Enable** turns one on, and the button then reads **Disable**. Try one if you like, then press **Next**.',
  target: () => ({ selector: PLUGINS_DIALOG }),
  next: true,
  done: () => true,
}

/** **The plugin manager**: **File ▾** › **Plugins…**, the list with **Next**, then **Close**. */
export const PLUGIN_MANAGER_WALKTHROUGH: Walkthrough = {
  id: 'plugin-manager',
  title: 'Plugins',
  guide: section('the-plugin-manager'),
  steps: [
    {
      id: 'open-plugins',
      text: 'Open **File ▾** and choose **Plugins…**.',
      target: openPluginsTarget,
      done: (world) => isStepDone(pluginListStep, world) || world.present({ selector: PLUGINS_DIALOG }),
    },
    pluginListStep,
    {
      id: 'close-plugins',
      text: 'What you turn on is remembered in this browser. Close **Plugins**.',
      target: () => closeButtonOf(PLUGINS_DIALOG),
      done: (world) => !world.present({ selector: PLUGINS_DIALOG }),
    },
  ],
  finish: 'Done: the plugins you turned on are ready to use. The guide\'s **Plugins** page says where each one shows up.',
}

/** **GIF export**: the Export page's **Animated GIF**, which is all the plugin adds. */
export const GIF_EXPORT_PLUGIN_WALKTHROUGH: Walkthrough = {
  ...EXPORT_GIF_WALKTHROUGH,
  id: 'gif-export-plugin',
  title: 'GIF export',
  guide: section('gif-export'),
}

/** A plugin of transitions: two clips and a transition, then one of the plugin's types chosen for it. */
function transitionPackWalkthrough({ id, name, isOfPack, choose, finish }: {
  /** The plugin's catalog id, which is its guide section's anchor too. */
  id: string
  name: string
  isOfPack: (type: string) => boolean
  choose: string
  finish: string
}): Walkthrough {
  return {
    id,
    title: name,
    guide: section(id),
    steps: withPlugin({ id, name, text: turnOn(name) }, [
      ...transitionOnTimelineSteps,
      {
        id: 'choose-pack-transition',
        text: choose,
        panel: 'timeline',
        target: (world) => {
          const first = firstTransition(world)
          return first === null ? null : inListUnfolded(world, inList(`Transition type ${first.boundary}`), first.position)
        },
        done: (world) => transitionsOf(world.timeline).some((transition) => isOfPack(transition.type)),
      },
    ]),
    finish,
  }
}

export const SHAPED_WIPES_WALKTHROUGH = transitionPackWalkthrough({
  id: 'shaped-wipes',
  name: 'Shaped wipes',
  isOfPack: isShapedWipeTransition,
  choose:
    'Open the transition\'s type and choose one of the plugin\'s seven: **Box open**, **Barn doors open**, **Letterbox open**, or a wipe from a corner, such as **Wipe from top left**.',
  finish:
    'Done: the second clip now opens over the first in that shape. Play it in the **Preview** to see it. Every transition\'s type offers these while the plugin is on.',
})

export const PATTERN_TRANSITIONS_WALKTHROUGH = transitionPackWalkthrough({
  id: 'pattern-transitions',
  name: 'Pattern transitions',
  isOfPack: isPatternTransition,
  choose: 'Open the transition\'s type and choose one of the plugin\'s nine, such as **Checkerboard**, **Clock wipe** or **Heart iris**.',
  finish:
    'Done: the second clip now appears in that pattern. Play it in the **Preview** to see it. Every transition\'s type offers these while the plugin is on.',
})

/** **Visual effects**: the Editing video page's Vignette, with what else is in the menu in the last bubble. */
export const VISUAL_EFFECTS_WALKTHROUGH: Walkthrough = {
  ...VIGNETTE_WALKTHROUGH,
  id: 'visual-effects-plugin',
  title: 'Visual effects',
  guide: section('visual-effects'),
  finish:
    'Done: play that part of the clip in the **Preview** to see its edges go dark. The plugin\'s other seven effects are in the same **+ Effect ▾**, and each is set the same way.',
}

/** One of the plugin's formats in the dialog's Format group. */
const formatOption = (label: string): WalkthroughTarget => ({ selector: `${FORMAT_GROUP.selector} .export-format-option`, text: label })

const newFormatsStep = exportSetting(
  'new-formats',
  'These come with the plugin: **Animated WebP**, where your browser can make one, **Animated PNG (APNG)**, **PNG image sequence (ZIP)** and **WAV audio (uncompressed)**. Choose one if you like, then press **Next**.',
  allOf(formatOption('Animated PNG (APNG)'), [
    formatOption('Animated WebP'),
    formatOption('PNG image sequence (ZIP)'),
    formatOption('WAV audio (uncompressed)'),
  ]),
)

/** **More export formats**: the export dialog open, then its four formats, with **Next**. */
export const MORE_FORMATS_WALKTHROUGH: Walkthrough = {
  id: 'more-export-formats',
  title: 'More export formats',
  guide: section('more-export-formats'),
  steps: withPlugin(
    { ...MORE_FORMATS_PLUGIN, text: turnOn(MORE_FORMATS_PLUGIN.name), passed: (world) => isStepDone(newFormatsStep, world) },
    exportDialogSteps([newFormatsStep]),
  ),
  finish: 'Done: press **Export** when you are ready to save in the format you chose. The guide\'s **Export** page has a walkthrough for each.',
}

const TITLE_TEMPLATES_DIALOG = '.title-templates-dialog'
const hasTitle = (world: WalkthroughWorld): boolean =>
  shapeGroupsOf(world.timeline).some((group) => group.name !== undefined && isTitleTemplateGroup(group.name))

/** **Title templates**: something for the title to show on, **Add ▾** › **Title template…**, then **Place**. */
export const TITLE_TEMPLATES_WALKTHROUGH: Walkthrough = {
  id: 'title-templates',
  title: 'Title templates',
  guide: section('title-templates'),
  steps: withPlugin({ id: 'title-templates', name: 'Title templates', text: turnOn('Title templates') }, [
    ...pictureSteps,
    ...addMenuSteps('Title template…', (world) => hasTitle(world) || world.present({ selector: TITLE_TEMPLATES_DIALOG })),
    {
      id: 'place-title',
      text: 'Choose a template in the gallery, type its words under it, and press **Place**.',
      target: () =>
        allOf({ selector: `${TITLE_TEMPLATES_DIALOG} .title-templates-fields` }, [
          { selector: `${TITLE_TEMPLATES_DIALOG} .dialog-actions > button`, text: 'Place' },
        ]),
      done: hasTitle,
    },
  ]),
  finish:
    'Done: the title starts at the playhead. Its words are ordinary text and its bars and badges ordinary shapes, so you can change them on the timeline. **Undo** takes it all away at once.',
}

/** A plugin that fills **Free media…**: its part of the list, with **Next**, then the list closed. */
function mediaPluginWalkthrough({ id, name, add, kinds, finish }: {
  /** The plugin's catalog id, which is its guide section's anchor too. */
  id: string
  name: string
  add: string
  /** The kinds of clip it adds. */
  kinds: readonly MediaKind[]
  finish: string
}): Walkthrough {
  const addStep: WalkthroughStep = {
    id: 'add-from-plugin',
    text: add,
    target: () => ({ selector: FREE_MEDIA_DIALOG }),
    next: true,
    done: (world) => world.library.some((clip) => kinds.includes(clip.kind)),
  }
  const passed = (world: WalkthroughWorld): boolean => isStepDone(addStep, world)
  return {
    id,
    title: name,
    guide: section(id),
    steps: [
      ...pluginSteps({ id, name, text: turnOn(name), passed }),
      {
        id: 'open-free-media',
        text: 'Click **Free media…** at the top of the **Media library**.',
        panel: 'library',
        target: () => FREE_MEDIA_BUTTON,
        done: (world) => passed(world) || world.present({ selector: FREE_MEDIA_DIALOG }),
      },
      addStep,
      {
        id: 'close-free-media',
        text: 'What you added is in your library. Close **Free media**.',
        target: () => closeButtonOf(FREE_MEDIA_DIALOG),
        done: (world) => !world.present({ selector: FREE_MEDIA_DIALOG }),
      },
    ],
    finish,
  }
}

export const SOUND_LIBRARY_WALKTHROUGH = mediaPluginWalkthrough({
  id: SOUND_LIBRARY_PLUGIN,
  name: 'Sound library',
  add: '**Sounds** are short effects, and **Music** tracks last over a minute. **▶** plays one so you can hear it, and **Add** puts it in your library. Add at least one, then press **Next**.',
  kinds: ['audio'],
  finish:
    'Done: press the sound\'s **Add** in the **Media library** to put it on the timeline, where it is trimmed and faded like any sound. All of them are free to use, with no credit.',
})

export const SAMPLE_MEDIA_WALKTHROUGH = mediaPluginWalkthrough({
  id: SAMPLE_MEDIA_PLUGIN,
  name: 'Sample media',
  add: 'There are three sample **Clips** and two **Images**. **Add** puts one in your library. Add at least one, then press **Next**.',
  kinds: ['video', 'image'],
  finish:
    'Done: press the sample\'s **Add** in the **Media library** to put it on the timeline, and edit it like a clip of your own. All of them are free to use, with no credit.',
})

/** An open **Font** menu's list (`FontSelect.tsx`), which the bubble keeps off: it stands in front of the page's lists. */
const FONT_LIST: WalkthroughTarget = { selector: '.font-select-list' }

/** **Font pack**: a text overlay, then one of the pack's faces chosen in its **Font**. */
export const FONT_PACK_WALKTHROUGH: Walkthrough = {
  id: 'font-pack',
  title: 'Font pack',
  guide: section('font-pack'),
  steps: withPlugin({ id: 'font-pack', name: 'Font pack', text: turnOn('Font pack') }, [
    ...textOverlaySteps,
    {
      id: 'choose-pack-font',
      text: 'Open the text\'s **Font** and choose one of the ten after **Display**, such as **Montserrat** or **Caveat**. Each name is drawn in its own face.',
      panel: 'timeline',
      target: (world) => {
        const text = firstText(world)
        if (text === null) return null
        if (world.present(FONT_LIST)) return FONT_LIST
        return inListUnfolded(world, controlsIn(TIMELINE_LIST, `Font of ${text.position}`, 'select'), text.position, 'Text')
      },
      done: (world) => textsOf(world.timeline).some((text) => isFontPackFont(text.font)),
    },
  ]),
  finish:
    'Done: the text is drawn in that face, in the **Preview** and in the export. Every **Font** menu offers the ten while the plugin is on. All of them are free to use in your videos.',
}

/** The page's walkthroughs. */
export const PLUGINS_WALKTHROUGHS: readonly Walkthrough[] = [
  PLUGIN_MANAGER_WALKTHROUGH,
  GIF_EXPORT_PLUGIN_WALKTHROUGH,
  SHAPED_WIPES_WALKTHROUGH,
  PATTERN_TRANSITIONS_WALKTHROUGH,
  VISUAL_EFFECTS_WALKTHROUGH,
  MORE_FORMATS_WALKTHROUGH,
  TITLE_TEMPLATES_WALKTHROUGH,
  SOUND_LIBRARY_WALKTHROUGH,
  SAMPLE_MEDIA_WALKTHROUGH,
  FONT_PACK_WALKTHROUGH,
]
