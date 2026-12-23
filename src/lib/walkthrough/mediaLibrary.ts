import { audioTracksOf, videoOverlaysOf } from '../timeline'
import { allOf, isStepDone } from './engine'
import type { Walkthrough, WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'
import {
  addToLibrarySteps,
  anyClipInLibrarySteps,
  closeButtonOf,
  FREE_MEDIA_BUTTON,
  FREE_MEDIA_DIALOG,
  libraryMenuSteps,
  libraryMenuTarget,
  PLUGINS_DIALOG,
  pluginSteps,
  quoted,
  SAMPLE_MEDIA_PLUGIN,
  SOUND_LIBRARY_PLUGIN,
} from './sequences'

/**
 * The walkthroughs of the guide's **Media library** page
 * (`media-library.md`, #1307, batch 14). Any clip will do for all of them,
 * a sound or an image included.
 */

/** A control of the library's first clip, by its accessible name. */
const ofFirstClip =
  (label: (name: string) => string) =>
  (world: WalkthroughWorld): WalkthroughTarget | null => {
    const clip = world.library[0]
    return clip === undefined ? null : { selector: `.library-panel [aria-label=${quoted(label(clip.name))}]` }
  }

const hasClip = (world: WalkthroughWorld): boolean => world.library.length > 0
/** Sample media or the Sound library, either of which brings **Free media…**. */
const mediaPluginOn = (world: WalkthroughWorld): boolean => world.pluginOn(SAMPLE_MEDIA_PLUGIN) || world.pluginOn(SOUND_LIBRARY_PLUGIN)

const freeMediaStep: WalkthroughStep = {
  id: 'add-free-media',
  text: 'This is everything the plugins you turned on offer. Press **Add** on whatever you like, as often as you like. Then press **Next**.',
  target: () => ({ selector: FREE_MEDIA_DIALOG }),
  next: true,
  done: hasClip,
}
const freeMediaPassed = (world: WalkthroughWorld): boolean => isStepDone(freeMediaStep, world)

const [enableSampleMedia, closePlugins] = pluginSteps({
  id: SAMPLE_MEDIA_PLUGIN,
  name: 'Sample media',
  text:
    'Free media comes with a plugin. In **File ▾** › **Plugins…**, turn on **Sample media** for clips and images, ' +
    'or **Sound library** for sounds and music.',
})

/** **Free media** (#1307, batch 14): either media plugin on, **Free media…**, then its **Add**, with **Next**. */
export const FREE_MEDIA_WALKTHROUGH: Walkthrough = {
  id: 'free-media',
  title: 'Free media',
  guide: { section: 'media-library', anchor: 'free-media' },
  steps: [
    { ...enableSampleMedia, done: (world) => freeMediaPassed(world) || mediaPluginOn(world) },
    {
      ...closePlugins,
      text: 'The plugin is on. Turn on the other one too if you want both, then close **Plugins**.',
      done: (world) => freeMediaPassed(world) || !mediaPluginOn(world) || !world.present({ selector: PLUGINS_DIALOG }),
    },
    {
      id: 'open-free-media',
      text: 'Click **Free media…** at the top of the **Media library**.',
      panel: 'library',
      target: () => FREE_MEDIA_BUTTON,
      done: (world) => freeMediaPassed(world) || world.present({ selector: FREE_MEDIA_DIALOG }),
    },
    freeMediaStep,
    {
      id: 'close-free-media',
      text: 'What you added is in your library. Close **Free media**.',
      target: () => closeButtonOf(FREE_MEDIA_DIALOG),
      done: (world) => !world.present({ selector: FREE_MEDIA_DIALOG }),
    },
  ],
  finish:
    'Done: what you added is an ordinary clip in the **Media library**, yours to use for free. Press its **Add** to put it on the timeline.',
}

/** Two clips ticked: a ticked one with another ticked one after it. */
const TWO_TICKED: WalkthroughTarget = {
  selector: '.library-panel .clip-item:has(.clip-select:checked) ~ .clip-item .clip-select:checked',
}

const selectionBarStep: WalkthroughStep = {
  id: 'selection-bar',
  text:
    'This bar acts on every clip you ticked: **Add to timeline**, **Remove**, or **⋯** for **Add as overlay** and **Extract audio**. ' +
    'Press **Next** first, since using the bar clears the ticks.',
  panel: 'library',
  target: () => ({ selector: '.library-panel .clip-selection-bar' }),
  next: true,
  done: () => true,
}

/** **Selecting several clips** (#1307, batch 14): two clips in the library, both ticked, then the bar they bring, with **Next**. */
export const SELECT_CLIPS_WALKTHROUGH: Walkthrough = {
  id: 'select-clips',
  title: 'Selecting several clips',
  guide: { section: 'media-library', anchor: 'selecting-several-clips' },
  steps: [
    ...addToLibrarySteps(
      {
        enable:
          'You need two clips to select: turn on **Sample media** from **File ▾** › **Plugins…** for sample ones, ' +
          'or click **Import clips** and choose files of your own.',
        add:
          'You need two clips to select: open **Free media…** and **Add** sample **Clips** until you have two, ' +
          'or click **Import clips** and choose files of your own.',
        close: 'You have two clips in your library. Close **Free media**.',
      },
      (world) => world.library.length >= 2 || isStepDone(selectionBarStep, world),
    ),
    {
      id: 'tick-clips',
      text: 'Tick the box at the start of two clips. With **Shift** held, a click ticks every clip in between as well.',
      panel: 'library',
      target: (world) => {
        const [first, ...others] = world.library.slice(0, 2).map((clip) => ({
          selector: `.library-panel .clip-select[aria-label=${quoted(`Select ${clip.name}`)}]`,
        }))
        return first === undefined ? null : allOf(first, others)
      },
      done: (world) => isStepDone(selectionBarStep, world) || world.present(TWO_TICKED),
    },
    selectionBarStep,
  ],
  finish:
    'Done: press **Add to timeline** to place them all in one go, in the library\'s order, or **Clear** to untick them. **Select all** ticks every clip.',
}

const sourcePreviewStep: WalkthroughStep = {
  id: 'play-preview',
  text: 'The **Preview** now shows this clip on its own. Play it, or drag its slider. An image has neither, and just shows. Then press **Next**.',
  panel: 'preview',
  target: (world) => {
    // An image has no transport, so there it is the picture itself.
    const controls = { selector: '.source-preview .source-preview-controls' }
    return world.present(controls) ? controls : { selector: '.source-preview .source-preview-frame' }
  },
  next: true,
  done: () => true,
}

/** **Preview a clip** (#1307, batch 14): a clip in the library, its **▶**, then its own transport, with **Next**. */
export const PREVIEW_CLIP_WALKTHROUGH: Walkthrough = {
  id: 'preview-clip',
  title: 'Preview a clip',
  guide: { section: 'media-library', anchor: 'preview-a-clip' },
  steps: [
    ...anyClipInLibrarySteps,
    {
      id: 'preview-clip',
      text: 'Click the **▶** on the clip. Double-clicking its name does the same.',
      panel: 'library',
      target: ofFirstClip((name) => `Preview ${name}`),
      done: (world) => isStepDone(sourcePreviewStep, world) || world.present({ selector: '.source-preview' }),
    },
    sourcePreviewStep,
  ],
  finish:
    'Done: nothing was added to your project. **Back to sequence**, above the picture, or **Esc** returns to the video you are making. **Add to timeline** beside it places the clip.',
}

/** **Add** (#1307, batch 14): a clip in the library, then its **Add**, with **Next**, since the project may hold it already. */
export const ADD_CLIP_WALKTHROUGH: Walkthrough = {
  id: 'add-clip',
  title: 'Add',
  guide: { section: 'media-library', anchor: 'add' },
  steps: [
    ...anyClipInLibrarySteps,
    {
      id: 'press-add',
      text: 'Press **Add** on the clip. A video or an image goes at the end of your video, and a sound on an audio track. Then press **Next**.',
      panel: 'library',
      target: ofFirstClip((name) => `Add ${name} to timeline`),
      next: true,
      done: hasClip,
    },
  ],
  finish:
    'Done: the clip stays in the library too, so you can add it again. To put it somewhere else, drag it by its name onto the **Timeline**. **Undo** takes it off again.',
}

/** The name's field on a library clip, open. */
const NAME_FIELD: WalkthroughTarget = { selector: '.library-panel .clip-name-field' }
/** Whether a clip has a name other than its file's (`LibraryClip`). */
const hasRenamedClip = (world: WalkthroughWorld): boolean => world.library.some((clip) => clip.fileName !== undefined)

/** **Renaming a clip** (#1307, batch 14): a clip in the library, its **⋯** › **Rename…**, then a new name in the field. */
export const RENAME_CLIP_WALKTHROUGH: Walkthrough = {
  id: 'rename-clip',
  title: 'Renaming a clip',
  guide: { section: 'media-library', anchor: 'renaming-a-clip' },
  steps: [
    ...anyClipInLibrarySteps,
    ...libraryMenuSteps('Rename…', (world) => hasRenamedClip(world) || world.present(NAME_FIELD)),
    {
      id: 'type-clip-name',
      text: 'Type the new name, then press **Enter**. **Esc** keeps the old one.',
      panel: 'library',
      target: () => NAME_FIELD,
      done: hasRenamedClip,
    },
  ],
  finish:
    'Done: the clip has its new name, and what you add from it now takes that name too. Whatever is on the timeline already keeps the name it had. The file on your disk is not touched.',
}

/** Properties… (#804), named by its heading, so found by its class. */
const PROPERTIES_DIALOG: WalkthroughTarget = { selector: '.clip-properties-dialog' }
const propertiesStep: WalkthroughStep = {
  id: 'read-properties',
  text: 'This is what the clip\'s file is: its type, size and length, and for a picture its dimensions. Then press **Next**.',
  target: () => PROPERTIES_DIALOG,
  next: true,
  done: () => true,
}

/** **A clip's properties** (#1307, batch 14): a clip in the library, its **⋯** › **Properties…**, then the dialog, with **Next**. */
export const CLIP_PROPERTIES_WALKTHROUGH: Walkthrough = {
  id: 'clip-properties',
  title: 'A clip\'s properties',
  guide: { section: 'media-library', anchor: 'a-clip-s-properties' },
  steps: [
    ...anyClipInLibrarySteps,
    ...libraryMenuSteps('Properties…', (world) => isStepDone(propertiesStep, world) || world.present(PROPERTIES_DIALOG)),
    propertiesStep,
  ],
  finish: 'Done: **Close** or **Esc** closes the dialog. Looking changes nothing in your project.',
}

/**
 * **Downloading a clip** (#1307, batch 14): a clip in the library, then its
 * **⋯** › **Download**. One step with **Next**, since a download leaves
 * nothing behind in the project.
 */
export const DOWNLOAD_CLIP_WALKTHROUGH: Walkthrough = {
  id: 'download-clip',
  title: 'Downloading a clip',
  guide: { section: 'media-library', anchor: 'downloading-a-clip' },
  steps: [
    ...anyClipInLibrarySteps,
    {
      id: 'download-clip',
      text: 'Click the clip\'s **⋯** and choose **Download**. Your browser saves the file as it does any download. Then press **Next**.',
      panel: 'library',
      target: (world) => libraryMenuTarget(world, world.library[0]?.name, 'Download'),
      next: true,
      done: hasClip,
    },
  ],
  finish:
    'Done: the file is the clip as it is in the library, without the trims and effects you gave it on the timeline. For those, use **Export Project…**.',
}

/** The library's first clip that nothing on the timeline is made from, or else its first. */
function clipToRemove(world: WalkthroughWorld): { name: string } | undefined {
  const { timeline, library } = world
  const placed = new Set([...timeline.entries, ...audioTracksOf(timeline), ...videoOverlaysOf(timeline)].map((each) => each.clipId))
  return library.find((clip) => clip.id === undefined || !placed.has(clip.id)) ?? library[0]
}

/** The *Remove clip.mp4?* question (`ConfirmDialog.tsx`), by its **Remove**. */
const REMOVE_BUTTON: WalkthroughTarget = { selector: '[role="dialog"] .dialog-danger', text: 'Remove' }
const CANCEL_BUTTON: WalkthroughTarget = { selector: '[role="dialog"]:has(.dialog-danger) .dialog-actions > button', text: 'Cancel' }

const removeClipStep: WalkthroughStep = {
  id: 'confirm-remove',
  text:
    'This question says what goes with the clip. **Remove** takes it out, which **Undo** cannot take back, and **Cancel** keeps it. ' +
    'Press **Next** first, since both close the question.',
  target: () => allOf(REMOVE_BUTTON, [CANCEL_BUTTON]),
  next: true,
  done: () => true,
}
const removeClipPassed = (world: WalkthroughWorld): boolean => isStepDone(removeClipStep, world)

/**
 * **Removing a clip** (#1307, batch 20): a clip in the library, its **⋯** ›
 * **Remove**, then the question it asks, with **Next**. It does not ask for
 * the clip to be removed: that cannot be undone, and takes what was made
 * from the clip off the timeline too.
 */
export const REMOVE_CLIP_WALKTHROUGH: Walkthrough = {
  id: 'remove-clip',
  title: 'Removing a clip',
  guide: { section: 'media-library', anchor: 'removing-a-clip' },
  steps: [
    ...[
      ...anyClipInLibrarySteps,
      ...libraryMenuSteps('Remove', (world) => world.present(REMOVE_BUTTON), {
        open: 'In the **Media library**, click the **⋯** on a clip you do not need. Nothing is removed until you say so.',
        clipOf: clipToRemove,
      }),
    ].map((step) => ({ ...step, done: (world: WalkthroughWorld) => removeClipPassed(world) || step.done(world) })),
    removeClipStep,
  ],
  finish:
    'Done: press **Remove** if you do not need the clip, or **Cancel** to keep it. The file on your disk is not touched. To take a clip off the timeline and keep it here, use the **✕** on its row in the **Timeline List**.',
}

/** The page's walkthroughs. */
export const MEDIA_LIBRARY_WALKTHROUGHS: readonly Walkthrough[] = [
  FREE_MEDIA_WALKTHROUGH,
  SELECT_CLIPS_WALKTHROUGH,
  PREVIEW_CLIP_WALKTHROUGH,
  ADD_CLIP_WALKTHROUGH,
  RENAME_CLIP_WALKTHROUGH,
  CLIP_PROPERTIES_WALKTHROUGH,
  DOWNLOAD_CLIP_WALKTHROUGH,
  REMOVE_CLIP_WALKTHROUGH,
]
