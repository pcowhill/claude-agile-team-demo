import { GIF_FRAME_RATE, GIF_MAX_DIMENSION } from '../../plugins/gifLimits'
import { APNG_FRAME_RATE, APNG_MAX_DIMENSION, WEBP_FRAME_RATE, WEBP_MAX_DIMENSION } from '../../plugins/moreFormatsLimits'
import { markersOf, totalDuration } from '../timeline'
import type { Walkthrough, WalkthroughStep, WalkthroughTarget, WalkthroughWorld } from './engine'
import { isStepDone } from './engine'
import { chapterMarkerSteps, EXPORT_BUTTON, exportDialogSteps, inExportDialog, sequenceShownStep, withPlugin } from './sequences'

/**
 * The walkthroughs of the guide's **Export** page (`export.md`): the
 * dialog's own controls (#1307, batch 5), and the formats that come with a
 * plugin (batch 13), and chapters (batch 18). None asks for **Export** to be
 * pressed: that opens the browser's Save window, or starts a download, and
 * a bubble cannot follow into either.
 */

/** The dialog's Format group. */
export const FORMAT_GROUP: WalkthroughTarget = { selector: '.export-format-options:not(.export-range-options)' }
/** The Output group's size drop-down, in the page for every format with a picture. */
const SIZE: WalkthroughTarget = { selector: '.export-settings [aria-label="Export size preset"]' }
/** The Size limit, in the page for the formats whose recorder takes a bitrate (#726). */
const SIZE_LIMIT: WalkthroughTarget = { selector: '.export-settings [aria-label="Export size limit"]' }

/**
 * A settings step in the dialog. The dialog fills its fields in afresh each
 * time it opens, so **Next** is remembered for the walkthrough's run, not
 * for a subject.
 */
export const exportSetting = (id: string, text: string, target: WalkthroughTarget): WalkthroughStep => ({
  id,
  text,
  next: true,
  target: () => target,
  done: () => true,
})

/**
 * A format that offers `control`, chosen in the Format group, in front of
 * the steps about it. It is a step only while the open dialog lacks the
 * control, and not once `last`, the walkthrough's last step, is passed.
 */
const formatWith = (control: WalkthroughTarget, text: string, last: WalkthroughStep): WalkthroughStep => ({
  id: 'choose-format',
  text,
  target: () => FORMAT_GROUP,
  done: (world) => isStepDone(last, world) || !inExportDialog(world) || world.present(control),
})

export const EXPORT_DIALOG_WALKTHROUGH: Walkthrough = {
  id: 'export-dialog',
  title: 'Export',
  guide: { section: 'export', anchor: 'opening-the-export-dialog' },
  steps: exportDialogSteps([
    exportSetting(
      'export-start',
      '**Export** makes the file, from the settings above it. It runs in real time: 30 seconds of video take about 30 seconds. **Cancel** closes the dialog instead. Press **Next** first, since exporting closes the dialog.',
      EXPORT_BUTTON,
    ),
  ]),
  finish:
    'Done: every export starts from this dialog. Press **Export** when you are ready, and a bar shows how far it has got. **File ▾** › **Export ▸** opens the same dialog on a format you pick.',
}

export const EXPORT_FILE_NAME_WALKTHROUGH: Walkthrough = {
  id: 'export-file-name',
  title: 'File name',
  guide: { section: 'export', anchor: 'the-file-name' },
  steps: exportDialogSteps([
    exportSetting(
      'export-file-name',
      'Type the file\'s name in **File name**. The ending beside it follows the format, so leave that out. Then press **Next**.',
      { selector: '.export-file-name-field' },
    ),
  ]),
  finish:
    'Done: **Export** saves the file under that name. Each time the dialog opens, it starts from the project\'s title, so naming the project names its exports.',
}

export const EXPORT_FORMAT_WALKTHROUGH: Walkthrough = {
  id: 'export-format',
  title: 'Export format',
  guide: { section: 'export', anchor: 'formats-and-what-decides-them' },
  steps: exportDialogSteps([
    exportSetting(
      'export-format',
      'Pick a **Format**: these are the ones your browser can make. A format with limits of its own says so underneath. Then press **Next**.',
      FORMAT_GROUP,
    ),
  ]),
  finish:
    'Done: **Export** makes the file in that format. Plugins add more, such as Animated GIF, from **File ▾** › **Plugins…**. The format the dialog opens on is in **File ▾** › **Settings…**.',
}

/** The Output group's row of Width, Height and Frame rate. */
const FRAME_ROW: WalkthroughTarget = { selector: '.export-settings > div.export-settings-row:not(.export-limit-row)' }

const frameStep = exportSetting(
  'export-frame',
  '**Width**, **Height** and **Frame rate** show what the file will have. Typing in one sets your own. Then press **Next**.',
  FRAME_ROW,
)

export const EXPORT_OUTPUT_WALKTHROUGH: Walkthrough = {
  id: 'export-output',
  title: 'Output settings',
  guide: { section: 'export', anchor: 'output-settings' },
  steps: exportDialogSteps([
    formatWith(SIZE, 'An audio-only file has no picture to size. Pick a video format under **Format**, such as **WebM**.', frameStep),
    exportSetting(
      'export-size',
      'Choose the picture\'s **Size**. **Auto (match sources)** keeps the size the preview shows. Then press **Next**.',
      SIZE,
    ),
    frameStep,
  ]),
  finish:
    'Done: **Export** makes the picture at that size and frame rate. This is for one export: the next time the dialog opens, it is back on **Auto (match sources)**.',
}

/**
 * The whole Output group, not the drop-down alone: the bubble never covers
 * what it points at, and the line that says what a limit means appears
 * under the drop-down, where the bubble would sit.
 */
const limitStep = exportSetting(
  'export-limit',
  'In **Output**, choose a **Size limit** the file should stay under, such as **25 MB** for an e-mail. The line that appears under it says what to expect. Then press **Next**.',
  { selector: '.export-settings' },
)

export const EXPORT_LIMIT_WALKTHROUGH: Walkthrough = {
  id: 'export-limit',
  title: 'Size limit',
  guide: { section: 'export', anchor: 'the-size-limit' },
  steps: exportDialogSteps([
    formatWith(
      SIZE_LIMIT,
      'This format has no size limit to set. Pick **WebM**, **MP4** or **Audio only (WebM/Opus)** under **Format**.',
      limitStep,
    ),
    limitStep,
  ]),
  finish:
    'Done: **Export** aims under that size, and the dialog then says what the file came to. If it came out over, **Export again smaller** tries once more.',
}

export const EXPORT_RANGE_WALKTHROUGH: Walkthrough = {
  id: 'export-range',
  title: 'Export range',
  guide: { section: 'export', anchor: 'the-range-line' },
  steps: exportDialogSteps([
    exportSetting(
      'export-range',
      '**Range** is how much of the project the file holds. Leave it on **Whole project**, or type a start and an end in **Custom range**, such as 0:05 and 1:30. Then press **Next**.',
      { selector: '.export-range-options' },
    ),
  ]),
  finish:
    'Done: **Export** makes a file of that range, in any format. With an in and an out mark set in the **Preview**, **Marked range** is offered here too.',
}

/** Whether the project has a chapter to export: a marker before the video's end (`chapterSpans`). */
const hasChapter = (world: WalkthroughWorld): boolean =>
  markersOf(world.timeline).some((marker) => marker.time < totalDuration(world.timeline))

/**
 * The dialog open on a project with a chapter marker (#1307, batch 18), one
 * added on the way when there is none, then `steps`. Once the last is
 * passed, removing the marker brings nothing back.
 */
function chapterDialogSteps(steps: readonly WalkthroughStep[]): WalkthroughStep[] {
  const passed = (world: WalkthroughWorld): boolean => isStepDone(steps[steps.length - 1], world)
  const marked = (world: WalkthroughWorld): boolean => passed(world) || hasChapter(world)
  return exportDialogSteps(steps, [sequenceShownStep(marked), ...chapterMarkerSteps(marked, passed)])
}

const EACH_CHAPTER = '[data-testid="export-scope-chapters"]'
const chapterFilesStep = exportSetting(
  'chapter-files',
  'This line says how the files will be named: **NN** is each chapter\'s number, and **Name** the name you gave its marker. Press **Next**.',
  { selector: '[data-testid="export-chapter-naming"]' },
)

/** **Exporting each chapter as its own file** (#1307, batch 18): **Each chapter** in **Range**, then how its files are named. */
export const EXPORT_CHAPTERS_WALKTHROUGH: Walkthrough = {
  id: 'export-chapters',
  title: 'Each chapter',
  guide: { section: 'export', anchor: 'exporting-each-chapter-as-its-own-file' },
  steps: chapterDialogSteps([
    {
      id: 'choose-each-chapter',
      text: 'Under **Range**, choose **Each chapter**. It says how many files that makes.',
      target: () => ({ selector: `.export-range-options .export-format-option:has(${EACH_CHAPTER})` }),
      done: (world) => isStepDone(chapterFilesStep, world) || world.present({ selector: `${EACH_CHAPTER}:checked` }),
    },
    chapterFilesStep,
  ]),
  finish:
    'Done: press **Export** when you are ready, and each chapter is saved as a file of its own. The dialog stays open and lists what it saved.',
}

/** **Copying a chapter list** (#1307, batch 18): **Copy chapter list** in **Range**, with **Next**. */
export const COPY_CHAPTERS_WALKTHROUGH: Walkthrough = {
  id: 'copy-chapters',
  title: 'Copy chapter list',
  guide: { section: 'export', anchor: 'copying-a-chapter-list' },
  steps: chapterDialogSteps([
    exportSetting(
      'copy-chapter-list',
      'Press **Copy chapter list**. It copies the time and name of every chapter inside the **Range** chosen above it, and says so beside the button. Then press **Next**.',
      { selector: '.export-chapter-row' },
    ),
  ]),
  finish:
    'Done: paste the list into your video\'s description, on YouTube for example. **Cancel** closes the dialog, since there is no need to export for this.',
}

const soundStep = exportSetting(
  'export-sound',
  '**Export** now saves only the sound, mixed as the **Preview** plays it. The picture\'s size and frame rate are gone from the dialog. Press **Next** first, since exporting closes the dialog.',
  EXPORT_BUTTON,
)

export const EXPORT_AUDIO_WALKTHROUGH: Walkthrough = {
  id: 'export-audio',
  title: 'Audio only',
  guide: { section: 'export', anchor: 'audio-only-webm-opus-and-mp3' },
  steps: exportDialogSteps([
    {
      id: 'choose-audio-format',
      text: 'Under **Format**, choose **Audio only (MP3)** or **Audio only (WebM/Opus)**.',
      target: () => FORMAT_GROUP,
      // An audio-only format is what takes the picture's size away.
      done: (world) => isStepDone(soundStep, world) || (inExportDialog(world) && !world.present(SIZE)),
    },
    soundStep,
  ]),
  finish: 'Done: press **Export** when you are ready to save the sound on its own. **MP3** plays almost anywhere.',
}

/** A format that comes with a plugin (#1307, batch 13), and what its walkthrough says about it. */
interface PluginFormat {
  /** The walkthrough's id, title and guide section. */
  id: string
  title: string
  anchor: string
  /** The plugin's catalog id and name (`src/plugins/catalog.ts`). */
  plugin: { id: string; name: string }
  /** The format's id and label, as the plugin registers them. */
  format: { id: string; label: string }
  /** What to do when the browser cannot make the format, which is then not in the list. */
  missing?: string
  /** What **Export** makes now, or the fields that decide it. */
  last: WalkthroughStep
  finish: string
}

/**
 * The plugin turned on, something to export, the dialog open, the format
 * chosen, then `last`. Once `last` is passed, neither turning the plugin
 * off nor picking another format brings a step back.
 */
function pluginFormatWalkthrough({ id, title, anchor, plugin, format, missing, last, finish }: PluginFormat): Walkthrough {
  const option: WalkthroughTarget = { selector: `${FORMAT_GROUP.selector} .export-format-option`, text: format.label }
  const chosen: WalkthroughTarget = { selector: `${FORMAT_GROUP.selector} input[data-format="${format.id}"]:checked` }
  return {
    id,
    title,
    guide: { section: 'export', anchor },
    steps: withPlugin(
      {
        ...plugin,
        text: `This format comes with the **${plugin.name}** plugin. In **File ▾** › **Plugins…**, turn it on.`,
        passed: (world) => isStepDone(last, world),
      },
      exportDialogSteps([
        {
          id: 'choose-plugin-format',
          text: `Under **Format**, choose **${format.label}**.${missing === undefined ? '' : ` ${missing}`}`,
          target: (world) => (world.present(option) ? option : FORMAT_GROUP),
          done: (world) => isStepDone(last, world) || world.present(chosen),
        },
        last,
      ]),
    ),
    finish,
  }
}

const GIF_PLUGIN = { id: 'gif-export', name: 'GIF export' }
export const MORE_FORMATS_PLUGIN = { id: 'more-export-formats', name: 'More export formats' }

/** The last step of an animation's walkthrough: what **Export** makes now, and its fixed rate and size. */
const animationStep = (what: string, frameRate: number, maxDimension: number): WalkthroughStep =>
  exportSetting(
    'export-animation',
    `**Export** now makes ${what}, with no sound: ${frameRate} frames a second, and at most ${maxDimension} px on its longer side whatever **Output** says. Press **Next** first, since exporting closes the dialog.`,
    EXPORT_BUTTON,
  )

export const EXPORT_GIF_WALKTHROUGH = pluginFormatWalkthrough({
  id: 'export-gif',
  title: 'Animated GIF',
  anchor: 'animated-gif-plugin',
  plugin: GIF_PLUGIN,
  format: { id: 'gif', label: 'Animated GIF' },
  last: animationStep('an animation', GIF_FRAME_RATE, GIF_MAX_DIMENSION),
  finish: 'Done: press **Export** when you are ready to save the GIF. A shorter **Range** makes a smaller file.',
})

export const EXPORT_WEBP_WALKTHROUGH = pluginFormatWalkthrough({
  id: 'export-webp',
  title: 'Animated WebP',
  anchor: 'animated-webp-plugin',
  plugin: MORE_FORMATS_PLUGIN,
  format: { id: 'webp', label: 'Animated WebP' },
  missing: 'If it is not in the list, this browser cannot make one.',
  last: animationStep('a looping animation in full colour', WEBP_FRAME_RATE, WEBP_MAX_DIMENSION),
  finish: 'Done: press **Export** when you are ready to save the animation. It usually comes out smaller than a GIF of the same project.',
})

export const EXPORT_APNG_WALKTHROUGH = pluginFormatWalkthrough({
  id: 'export-apng',
  title: 'Animated PNG',
  anchor: 'animated-png-plugin',
  plugin: MORE_FORMATS_PLUGIN,
  format: { id: 'apng', label: 'Animated PNG (APNG)' },
  last: animationStep('a looping animation that keeps every colour exactly', APNG_FRAME_RATE, APNG_MAX_DIMENSION),
  finish:
    'Done: press **Export** when you are ready to save the animation. It is much larger than a GIF of the same project, so it suits short ones: set a **Range** if you need only a part.',
})

export const EXPORT_PNG_SEQUENCE_WALKTHROUGH = pluginFormatWalkthrough({
  id: 'export-png-sequence',
  title: 'PNG image sequence',
  anchor: 'png-image-sequence-plugin',
  plugin: MORE_FORMATS_PLUGIN,
  format: { id: 'png-sequence', label: 'PNG image sequence (ZIP)' },
  last: exportSetting(
    'export-pictures',
    'The ZIP will hold one picture for every frame, at this **Width**, **Height** and **Frame rate**. A lower frame rate makes fewer of them. Then press **Next**.',
    FRAME_ROW,
  ),
  finish:
    'Done: press **Export** when you are ready to save the ZIP. Its pictures are numbered in order, for another tool to read. It gets large, so set a **Range** if you need only a part.',
})

export const EXPORT_WAV_WALKTHROUGH = pluginFormatWalkthrough({
  id: 'export-wav',
  title: 'WAV audio',
  anchor: 'wav-audio-plugin',
  plugin: MORE_FORMATS_PLUGIN,
  format: { id: 'audio-wav', label: 'WAV audio (uncompressed)' },
  last: exportSetting(
    'export-wav-sound',
    '**Export** now saves only the sound, mixed as the **Preview** plays it and not compressed. The picture\'s size and frame rate are gone from the dialog. Press **Next** first, since exporting closes the dialog.',
    EXPORT_BUTTON,
  ),
  finish:
    'Done: press **Export** when you are ready to save the sound for an audio editor. It takes 10 to 12 MB a minute. **Audio only (MP3)** is much smaller.',
})

/** The page's walkthroughs. */
export const EXPORT_WALKTHROUGHS: readonly Walkthrough[] = [
  EXPORT_DIALOG_WALKTHROUGH,
  EXPORT_FILE_NAME_WALKTHROUGH,
  EXPORT_FORMAT_WALKTHROUGH,
  EXPORT_OUTPUT_WALKTHROUGH,
  EXPORT_LIMIT_WALKTHROUGH,
  EXPORT_RANGE_WALKTHROUGH,
  EXPORT_CHAPTERS_WALKTHROUGH,
  COPY_CHAPTERS_WALKTHROUGH,
  EXPORT_AUDIO_WALKTHROUGH,
  EXPORT_GIF_WALKTHROUGH,
  EXPORT_WEBP_WALKTHROUGH,
  EXPORT_APNG_WALKTHROUGH,
  EXPORT_PNG_SEQUENCE_WALKTHROUGH,
  EXPORT_WAV_WALKTHROUGH,
]
