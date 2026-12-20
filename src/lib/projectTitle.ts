/**
 * The project's title (#1256, from the customer's #1249; design approved on
 * #1252): the name shown at the centre of the header, *Untitled project*
 * until the user gives one. It is stored on the timeline state as `title`,
 * so renaming is an edit like any other (the unsaved dot, Undo), and it is
 * written into the project file and the autosave with the rest of the
 * timeline.
 *
 * This module holds the title's rules, away from the components that show
 * it: what a typed title becomes, the title a file opens with when it
 * stores none, and the file-name stem that Save As… (#1257) and Export
 * (#1258) build their default names from.
 */

/** What the header shows while the project has no title. */
export const UNTITLED_PROJECT = 'Untitled project'

/**
 * The longest title kept, in characters. Long enough for any real name; a
 * bound so that a pasted paragraph cannot become a 10 000-character file
 * name or header tooltip.
 */
export const MAX_PROJECT_TITLE_LENGTH = 200

/**
 * A control character (C0, DEL or C1), which a title has no use for and a
 * file name may not hold. Tested by code point, as `chapterExport.ts` does,
 * rather than as a regex range of literal control characters, which is
 * what `no-control-regex` exists to catch.
 */
const isControlCharacter = (character: string): boolean => {
  const code = character.codePointAt(0) ?? 0
  return code < 0x20 || (code >= 0x7f && code <= 0x9f)
}

/** The text with each control character replaced (a pasted line break becomes a space). */
const replacingControlCharacters = (text: string, replacement: string): string =>
  Array.from(text, (character) => (isControlCharacter(character) ? replacement : character)).join('')

/**
 * A typed (or stored) title in its kept form: control characters become
 * spaces, the ends are trimmed, and it is cut to
 * {@link MAX_PROJECT_TITLE_LENGTH}. Nothing left means no title, so the
 * project is untitled again: `undefined`, never `''`, which is what lets
 * the state leave the key out exactly when there is no title.
 */
export function normalizeProjectTitle(raw: string): string | undefined {
  const title = replacingControlCharacters(raw, ' ').trim().slice(0, MAX_PROJECT_TITLE_LENGTH).trim()
  return title === '' ? undefined : title
}

/**
 * The title a project file opens with when it stores none (#1249: "set the
 * name to the project filename basename"): the file's name without its
 * extension, so *Trip.bvep* opens as *Trip*. A name with no extension is
 * kept whole, and a leading dot (a hidden file) is not an extension.
 */
export function projectTitleFromFileName(fileName: string): string | undefined {
  const dot = fileName.lastIndexOf('.')
  return normalizeProjectTitle(dot > 0 ? fileName.slice(0, dot) : fileName)
}

// Characters that one file system or another refuses in a name (Windows'
// list is the widest). Control characters are left out as well, above.
const UNSAFE_IN_FILE_NAMES = /[/\\:*?"<>|]/g

/**
 * The stem of a file name made from the title, for the defaults that Save
 * As… (#1257) and Export (#1258) suggest: the characters no file system
 * accepts are left out (`/ \ : * ? " < > |` and control characters), runs
 * of spaces close up, and the ends are trimmed of spaces and dots (Windows
 * drops a trailing dot, and a leading one hides the file). `undefined` for
 * an untitled project, or a title with nothing left, so the caller falls
 * back to its own default name.
 */
export function projectFileStem(title: string | undefined): string | undefined {
  if (title === undefined) return undefined
  const stem = replacingControlCharacters(title, '')
    .replace(UNSAFE_IN_FILE_NAMES, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
  return stem === '' ? undefined : stem
}

/**
 * What the browser tab reads (#1260): `<title> — <page title>`, so
 * *Hawaii Vacation 2025 — Browser Video Editor*, or the page's own title
 * alone while the project is untitled.
 */
export function tabTitle(title: string | undefined, pageTitle: string): string {
  return title === undefined ? pageTitle : `${title} — ${pageTitle}`
}
