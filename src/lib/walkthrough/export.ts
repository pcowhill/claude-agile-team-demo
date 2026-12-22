import type { Walkthrough, WalkthroughStep, WalkthroughTarget } from './engine'
import { isStepDone } from './engine'
import { EXPORT_BUTTON, exportDialogSteps, inExportDialog } from './sequences'

/**
 * The walkthroughs of the guide's **Export** page (`export.md`), for the
 * dialog's own controls (#1307, batch 5). None asks for **Export** to be
 * pressed: that opens the browser's Save window, or starts a download, and
 * a bubble cannot follow into either.
 */

const FORMAT_GROUP: WalkthroughTarget = { selector: '.export-format-options:not(.export-range-options)' }
/** The Output group's size drop-down, in the page for every format with a picture. */
const SIZE: WalkthroughTarget = { selector: '.export-settings [aria-label="Export size preset"]' }
/** The Size limit, in the page for the formats whose recorder takes a bitrate (#726). */
const SIZE_LIMIT: WalkthroughTarget = { selector: '.export-settings [aria-label="Export size limit"]' }

/**
 * A settings step in the dialog. The dialog fills its fields in afresh each
 * time it opens, so **Next** is remembered for the walkthrough's run, not
 * for a subject.
 */
const setting = (id: string, text: string, target: WalkthroughTarget): WalkthroughStep => ({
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
    setting(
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
    setting(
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
    setting(
      'export-format',
      'Pick a **Format**: these are the ones your browser can make. A format with limits of its own says so underneath. Then press **Next**.',
      FORMAT_GROUP,
    ),
  ]),
  finish:
    'Done: **Export** makes the file in that format. Plugins add more, such as Animated GIF, from **File ▾** › **Plugins…**. The format the dialog opens on is in **File ▾** › **Settings…**.',
}

const frameStep = setting(
  'export-frame',
  '**Width**, **Height** and **Frame rate** show what the file will have. Typing in one sets your own. Then press **Next**.',
  { selector: '.export-settings > div.export-settings-row:not(.export-limit-row)' },
)

export const EXPORT_OUTPUT_WALKTHROUGH: Walkthrough = {
  id: 'export-output',
  title: 'Output settings',
  guide: { section: 'export', anchor: 'output-settings' },
  steps: exportDialogSteps([
    formatWith(SIZE, 'An audio-only file has no picture to size. Pick a video format under **Format**, such as **WebM**.', frameStep),
    setting(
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
const limitStep = setting(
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
    setting(
      'export-range',
      '**Range** is how much of the project the file holds. Leave it on **Whole project**, or type a start and an end in **Custom range**, such as 0:05 and 1:30. Then press **Next**.',
      { selector: '.export-range-options' },
    ),
  ]),
  finish:
    'Done: **Export** makes a file of that range, in any format. With an in and an out mark set in the **Preview**, **Marked range** is offered here too.',
}

const soundStep = setting(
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

/** The page's walkthroughs. */
export const EXPORT_WALKTHROUGHS: readonly Walkthrough[] = [
  EXPORT_DIALOG_WALKTHROUGH,
  EXPORT_FILE_NAME_WALKTHROUGH,
  EXPORT_FORMAT_WALKTHROUGH,
  EXPORT_OUTPUT_WALKTHROUGH,
  EXPORT_LIMIT_WALKTHROUGH,
  EXPORT_RANGE_WALKTHROUGH,
  EXPORT_AUDIO_WALKTHROUGH,
]
