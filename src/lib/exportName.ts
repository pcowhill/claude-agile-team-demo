/**
 * The name an export is saved under (#1258, from the customer's #1249;
 * design approved on #1252, section 1): the Export dialog's **File name**
 * field, filled in from the project's title, plus the format's extension.
 *
 * Pure and separately tested, like `chapterExport.ts`: every edge case lives
 * here (no title, a name typed down to nothing, the extension typed into the
 * field, the chapter prefix), and none of them needs a dialog to exercise.
 */

import { chapterFileName } from './chapterExport'
import type { ChapterSpan } from './chapterExport'
import { projectFileStem } from './projectTitle'

/**
 * The name every export had before #1258, and still the one an untitled
 * project's export starts at, or a name with nothing usable left falls
 * back to.
 */
export const DEFAULT_EXPORT_STEM = 'sequence-export'

/**
 * What the File name field holds when the dialog opens: the title through
 * #1256's file-name helper (*Hawaii Vacation 2025*), or
 * {@link DEFAULT_EXPORT_STEM} for an untitled project or a title with
 * nothing usable in it.
 */
export function defaultExportStem(title: string | undefined): string {
  return projectFileStem(title) ?? DEFAULT_EXPORT_STEM
}

/**
 * What the field's text is saved as, before the extension: the characters
 * no file system accepts are left out, as they are from the default, and a
 * name with nothing left falls back to {@link DEFAULT_EXPORT_STEM}.
 *
 * The extension is shown beside the field so it cannot be typed wrong, but
 * a user who types it anyway (*Trip.webm* with WebM picked) means *Trip*,
 * not *Trip.webm.webm*: a trailing copy of the format's own extension is
 * dropped, in any case. Any other ending is part of the name.
 */
export function exportStem(typed: string, extension: string): string {
  const suffix = `.${extension}`
  const trimmed = typed.trim()
  const withoutExtension = trimmed.toLowerCase().endsWith(suffix.toLowerCase())
    ? trimmed.slice(0, trimmed.length - suffix.length)
    : trimmed
  return projectFileStem(withoutExtension) ?? DEFAULT_EXPORT_STEM
}

/**
 * What an **Each chapter** run puts in front of each chapter's own file
 * name (#1258): the export's name and a dash, so the files read
 * *Hawaii Vacation 2025 - 01 Intro.webm*.
 *
 * Nothing at {@link DEFAULT_EXPORT_STEM}, so an untitled project whose field
 * was left alone names its chapters exactly as before (`01 Intro.webm`),
 * rather than as *sequence-export - 01 Intro.webm*. The dialog's note on
 * chapter names reads it too, so the two cannot disagree.
 */
export function chapterFilePrefix(stem: string): string {
  return stem === DEFAULT_EXPORT_STEM ? '' : `${stem} - `
}

/** One chapter's file in an **Each chapter** run: {@link chapterFilePrefix}, then `NN Name.ext`. */
export function chapterExportFileName(
  stem: string,
  span: ChapterSpan,
  count: number,
  extension: string,
): string {
  return `${chapterFilePrefix(stem)}${chapterFileName(span, count, extension)}`
}
