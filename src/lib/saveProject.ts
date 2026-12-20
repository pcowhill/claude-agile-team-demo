/**
 * Where project files go when the user saves (#76). Two write paths exist in
 * browsers, so saving is expressed as a port with one implementation per
 * path, picked by feature detection:
 *
 * - **File System Access** (`window.showSaveFilePicker` — Chromium-family
 *   browsers): Save As… opens a real file picker, and Save rewrites the
 *   picked file in place, matching the desktop-app behavior the customer
 *   described (#71).
 * - **Download** (everything else, notably Firefox and Safari): the only
 *   write primitive is triggering a download, so both Save and Save As…
 *   download the file under the established name and the browser decides
 *   where it lands.
 *
 * Opening a project establishes its destination too (#1074), so Save after
 * Open writes back to the opened file rather than asking where to save:
 *
 * - **File System Access**: Open Project… uses `window.showOpenFilePicker`,
 *   which hands back a handle Save can rewrite in place, once the browser
 *   has granted write permission.
 * - **Download**: an opened `File` carries no handle, so Save downloads under
 *   the opened file's name instead of the default one.
 *
 * Components depend only on {@link SavePort}, which also gives tests a seam:
 * the real pickers cannot be driven by automated tests.
 */

import type { LibraryClip } from './mediaLibrary'
import type { ClipMedia } from './projectFile'
import { projectFileStem } from './projectTitle'

/** Extension of a saved project (the gzip'd JSON of `projectFile.ts`). */
export const PROJECT_FILE_EXTENSION = '.bvep'
export const DEFAULT_PROJECT_FILE_NAME = `project${PROJECT_FILE_EXTENSION}`

/**
 * The project file name the project's title suggests (#1257, from the
 * customer's #1249; design approved on #1252): the title through #1256's
 * file-name helper, plus the extension, so *Hawaii Vacation 2025* suggests
 * *Hawaii Vacation 2025.bvep*. `undefined` for an untitled project, or a
 * title the helper leaves nothing of, so the caller suggests the name it
 * always did.
 */
export function projectFileNameFromTitle(title: string | undefined): string | undefined {
  const stem = projectFileStem(title)
  return stem === undefined ? undefined : `${stem}${PROJECT_FILE_EXTENSION}`
}

/**
 * What a saved project file carries (#98): 'embed' writes the media bytes
 * into the file (schema version 2, self-contained, opens with no re-link
 * step); 'references' writes clip metadata only (version 1, small, opens
 * through the re-link dialog). Embedding is the customer's default (#92).
 */
export type SaveMode = 'embed' | 'references'

/**
 * Reads one clip's bytes back through its object URL, for embedding (#98).
 * The URL's blob IS the imported file (or the previously embedded bytes),
 * so no second copy exists until this reads one out.
 */
export async function fetchClipMedia(clip: LibraryClip): Promise<ClipMedia> {
  const response = await fetch(clip.url)
  if (!response.ok) throw new Error(`the media could not be read back (HTTP ${response.status})`)
  const blob = await response.blob()
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return blob.type === '' ? { bytes } : { bytes, mimeType: blob.type }
}

/**
 * Collects every clip's media for an embedded save, in the shape
 * `serializeProject` expects. A clip whose bytes cannot be read fails the
 * whole save, by name — an embedded file missing one clip would be refused
 * by the deserializer anyway. `fetchMedia` is injectable because jsdom
 * cannot fetch object URLs.
 */
export async function collectClipMedia(
  clips: readonly LibraryClip[],
  fetchMedia: (clip: LibraryClip) => Promise<ClipMedia> = fetchClipMedia,
): Promise<Map<string, ClipMedia>> {
  const media = new Map<string, ClipMedia>()
  for (const clip of clips) {
    try {
      media.set(clip.id, await fetchMedia(clip))
    } catch (error) {
      const reason = error instanceof Error && error.message !== '' ? ` (${error.message})` : ''
      throw new Error(`could not read the media for clip "${clip.name}"${reason}`)
    }
  }
  return media
}

/** An established place to write project bytes; Save re-uses it silently. */
export interface SaveDestination {
  /** Filename, for display and for re-saves on the download path. */
  readonly name: string
  /**
   * True for the file a project was opened from (#1074), rather than one
   * the user picked to save to. Save falls back to the save picker when
   * such a destination cannot be prepared or written.
   */
  readonly opened?: boolean
  /**
   * Readies the destination for a write, before anything slow happens, so
   * a permission prompt it needs still has the click or key press that
   * started the save. The opened file's handle asks for write permission
   * here (#1074). Throws when the destination cannot be written.
   */
  prepare?(): Promise<void>
  write(bytes: Uint8Array<ArrayBuffer>): Promise<void>
}

export type PickResult =
  | { kind: 'picked'; destination: SaveDestination }
  | { kind: 'canceled' }

/** A project file chosen through Open Project… and where Save writes it back. */
export type OpenPickResult =
  | { kind: 'picked'; file: File; destination: SaveDestination }
  | { kind: 'canceled' }

export interface SavePort {
  /**
   * 'file-system-access' when Save can rewrite the picked file in place;
   * 'download' when every save is a new download.
   */
  readonly kind: 'file-system-access' | 'download'
  /** Asks the user where the project goes. Must be called on a user gesture. */
  pickDestination(suggestedName: string): Promise<PickResult>
  /**
   * Asks the user for a project file to open, keeping a destination that
   * writes back to it (#1074). Present only where the browser can hand back
   * a writable handle (`showOpenFilePicker`); absent, Open Project… uses its
   * `<input type="file">`. Must be called on a user gesture.
   */
  pickProjectFile?(): Promise<OpenPickResult>
  /**
   * Where Save writes a project opened through the `<input type="file">`,
   * which yields no handle (#1074): on the download path, a download under
   * the opened file's name. Null, or absent, where that cannot stand in for
   * the file itself, so the first Save asks, suggesting the name. Optional
   * so test ports that predate #1074 keep compiling.
   */
  destinationForOpenedName?(name: string): SaveDestination | null
}

// `showSaveFilePicker` is WICG File System Access, not in lib.dom — but the
// handle type it resolves to is.
interface SaveFilePickerOptions {
  suggestedName?: string
  types?: { description?: string; accept: Record<string, string[]> }[]
}
interface OpenFilePickerOptions {
  multiple?: boolean
  types?: { description?: string; accept: Record<string, string[]> }[]
}
/** The permission calls on a handle (WICG File System Access, not in lib.dom). */
interface HandlePermissions {
  queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
}
declare global {
  interface Window {
    showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>
    showOpenFilePicker?: (options?: OpenFilePickerOptions) => Promise<FileSystemFileHandle[]>
  }
}

const PROJECT_FILE_TYPES = [
  {
    description: 'Browser Video Editor project',
    accept: { 'application/gzip': [PROJECT_FILE_EXTENSION] },
  },
]

/** Closing a picker without choosing is an AbortError, not a failure. */
const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'

/** Rewrites the handle's file in place with the project bytes. */
async function writeHandle(handle: FileSystemFileHandle, bytes: Uint8Array<ArrayBuffer>) {
  const writable = await handle.createWritable()
  await writable.write(bytes)
  await writable.close()
}

/**
 * The opened file as a destination (#1074). A handle from the open picker
 * is granted read access only, so `prepare` asks for write access, which
 * the browser shows as its own "save changes to this file?" prompt, once
 * per session. A refusal throws, and Save falls back to the save picker.
 */
function openedHandleDestination(handle: FileSystemFileHandle): SaveDestination {
  const permissions = handle as FileSystemFileHandle & HandlePermissions
  return {
    name: handle.name,
    opened: true,
    async prepare() {
      if ((await permissions.queryPermission?.({ mode: 'readwrite' })) === 'granted') return
      // A browser without the permission calls is left to createWritable.
      if (permissions.requestPermission === undefined) return
      if ((await permissions.requestPermission({ mode: 'readwrite' })) !== 'granted') {
        throw new Error(`permission to save changes to "${handle.name}" was not given`)
      }
    },
    write: (bytes) => writeHandle(handle, bytes),
  }
}

function fileSystemAccessPort(
  showSaveFilePicker: NonNullable<Window['showSaveFilePicker']>,
  showOpenFilePicker: Window['showOpenFilePicker'],
): SavePort {
  return {
    kind: 'file-system-access',
    async pickDestination(suggestedName) {
      let handle: FileSystemFileHandle
      try {
        handle = await showSaveFilePicker({ suggestedName, types: PROJECT_FILE_TYPES })
      } catch (error) {
        if (isAbort(error)) return { kind: 'canceled' }
        throw error
      }
      return {
        kind: 'picked',
        destination: { name: handle.name, write: (bytes) => writeHandle(handle, bytes) },
      }
    },
    ...(showOpenFilePicker === undefined
      ? {}
      : {
          async pickProjectFile(): Promise<OpenPickResult> {
            let handles: FileSystemFileHandle[]
            try {
              handles = await showOpenFilePicker({ types: PROJECT_FILE_TYPES })
            } catch (error) {
              if (isAbort(error)) return { kind: 'canceled' }
              throw error
            }
            const handle = handles[0]
            if (handle === undefined) return { kind: 'canceled' }
            return {
              kind: 'picked',
              file: await handle.getFile(),
              destination: openedHandleDestination(handle),
            }
          },
        }),
    // An opened File carries no handle to write back through, so the first
    // Save asks, suggesting the opened name.
    destinationForOpenedName: () => null,
  }
}

/**
 * A "destination" on the download path: every write downloads under the
 * name (the browser adds " (1)" etc. rather than overwriting — the closest
 * a download can get to Save).
 */
function downloadDestination(name: string, opened = false): SaveDestination {
  return {
    name,
    ...(opened ? { opened } : {}),
    write(bytes) {
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/gzip' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = name
      anchor.click()
      // Deferred: revoking synchronously can abort the download the
      // click just started; a minute comfortably outlives it.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      return Promise.resolve()
    },
  }
}

function downloadPort(): SavePort {
  return {
    kind: 'download',
    pickDestination(suggestedName) {
      // There is no picker to show: the "destination" is the filename.
      return Promise.resolve({ kind: 'picked', destination: downloadDestination(suggestedName) })
    },
    // No browser on this path can write to an opened file: Save downloads
    // under its name instead (#1074).
    destinationForOpenedName: (name) => downloadDestination(name, true),
  }
}

/** The save port for the current browser, by feature detection. */
export function createSavePort(): SavePort {
  const picker = window.showSaveFilePicker
  // The pickers must stay bound to window — extracted, they throw on call.
  return picker !== undefined
    ? fileSystemAccessPort(picker.bind(window), window.showOpenFilePicker?.bind(window))
    : downloadPort()
}
