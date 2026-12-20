/**
 * Where an exported file goes (#1259, from the customer's #1249; design
 * approved on #1252, section 1, with Question 1a answered "the folder you
 * used last"). Like the project save (`saveProject.ts`, #76), this is a
 * port with one implementation per write path, picked by feature
 * detection, so the components depend on {@link ExportSavePort} and tests
 * pass a fake: no automated test can drive a native Save window.
 *
 * - **File System Access** (`window.showSaveFilePicker`, Chrome and Edge):
 *   **Export** opens the system's Save window before the export runs, with
 *   the File name (#1258) and the format's extension filled in, and the
 *   finished file is written to what the user picked. **Each chapter** asks
 *   for a folder once (`showDirectoryPicker`) and writes every chapter's
 *   file into it.
 * - **Download** (everything else, notably Firefox and Safari): there is no
 *   picker, so `kind` is `'download'` and the dialog downloads as it always
 *   has, to wherever the browser puts downloads.
 *
 * Both pickers start in **Downloads** the first time and in the folder
 * last used for an export after that: the picker `id` below is remembered
 * by the browser per origin, it is consulted before `startIn`, and it is
 * kept apart from the project save's pickers, which pass no `id`.
 */

/** The browser's memory of the last folder an export went to, shared by both pickers. */
export const EXPORT_PICKER_ID = 'export'

/** A file the user picked in the Save window; written once the export finishes. */
export interface ExportFileTarget {
  /** The name the user kept or typed in the Save window. */
  readonly name: string
  write(blob: Blob): Promise<void>
}

/** A folder the user picked for an **Each chapter** run. */
export interface ExportFolderTarget {
  /** The folder's own name, for the dialog. */
  readonly name: string
  /**
   * Writes one chapter's file into the folder and resolves to the name it
   * was written under. A file of that name already there is not
   * overwritten: the new one is numbered, *01 Intro (1).webm*, the way a
   * browser numbers a download whose name is taken.
   */
  writeFile(fileName: string, blob: Blob): Promise<string>
}

export type ExportPick<T> = { kind: 'picked'; target: T } | { kind: 'canceled' }

export type ExportSavePort =
  | { readonly kind: 'download' }
  | {
      readonly kind: 'file-system-access'
      /**
       * Opens the Save window. Must be called straight from the click that
       * started the export: a browser opens it only on a user gesture.
       */
      pickFile(suggestedName: string, extension: string, description: string): Promise<ExportPick<ExportFileTarget>>
      /**
       * Opens the folder window, on the same user-gesture terms as
       * `pickFile`. Absent where the browser has a Save window but no
       * folder window, and then **Each chapter** downloads as before.
       */
      pickFolder?(): Promise<ExportPick<ExportFolderTarget>>
    }

// WICG File System Access, not in lib.dom; the handle types they resolve to are.
interface ExportSaveFilePickerOptions {
  id?: string
  startIn?: 'downloads'
  suggestedName?: string
  types?: { description?: string; accept: Record<string, string[]> }[]
}
interface DirectoryPickerOptions {
  id?: string
  startIn?: 'downloads'
  mode?: 'read' | 'readwrite'
}
type ShowSaveFilePicker = (options?: ExportSaveFilePickerOptions) => Promise<FileSystemFileHandle>
type ShowDirectoryPicker = (options?: DirectoryPickerOptions) => Promise<FileSystemDirectoryHandle>

/**
 * The type the Save window lists for an extension. Formats state their
 * extension, not a plain MIME type (`candidates` carry codecs), and a
 * picker's `accept` needs one; an extension this does not know is offered
 * as plain bytes, which the Save window still shows by its extension.
 */
const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  webm: 'video/webm',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  gif: 'image/gif',
  webp: 'image/webp',
  png: 'image/png',
  zip: 'application/zip',
}

/** A DOMException's name, read without `instanceof`, which differs across realms. */
const errorName = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'name' in error ? error.name : undefined

/** Closing a picker without choosing is an AbortError, not a failure. */
const isAbort = (error: unknown) => errorName(error) === 'AbortError'

/** Writes the blob to the handle's file, leaving nothing half-written on failure. */
async function writeBlob(handle: FileSystemFileHandle, blob: Blob): Promise<void> {
  const writable = await handle.createWritable()
  try {
    await writable.write(blob)
  } catch (error) {
    await writable.abort().catch(() => {})
    throw error
  }
  await writable.close()
}

/**
 * The names tried, in order, for a chapter file whose name may be taken:
 * the name itself, then *Name (1).ext*, *Name (2).ext* and so on, the
 * number before the extension so the file still opens as what it is.
 */
export function numberedFileName(fileName: string, n: number): string {
  if (n === 0) return fileName
  const dot = fileName.lastIndexOf('.')
  return dot > 0 ? `${fileName.slice(0, dot)} (${n})${fileName.slice(dot)}` : `${fileName} (${n})`
}

/** How many numbered names a chapter file tries before the write gives up. */
const MAX_NUMBERED_NAMES = 1000

/** Whether the folder already holds an entry (a file, or a folder) of that name. */
async function taken(directory: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await directory.getFileHandle(name)
    return true
  } catch (error) {
    if (errorName(error) === 'NotFoundError') return false
    // A folder of that name is a TypeMismatchError: taken all the same.
    if (errorName(error) === 'TypeMismatchError') return true
    throw error
  }
}

function folderTarget(directory: FileSystemDirectoryHandle): ExportFolderTarget {
  return {
    name: directory.name,
    async writeFile(fileName, blob) {
      for (let n = 0; n < MAX_NUMBERED_NAMES; n++) {
        const name = numberedFileName(fileName, n)
        if (await taken(directory, name)) continue
        await writeBlob(await directory.getFileHandle(name, { create: true }), blob)
        return name
      }
      throw new Error(`"${fileName}" and its numbered names are all taken in "${directory.name}"`)
    },
  }
}

function fileSystemAccessPort(
  showSaveFilePicker: ShowSaveFilePicker,
  showDirectoryPicker: ShowDirectoryPicker | undefined,
): ExportSavePort {
  return {
    kind: 'file-system-access',
    async pickFile(suggestedName, extension, description) {
      let handle: FileSystemFileHandle
      try {
        handle = await showSaveFilePicker({
          id: EXPORT_PICKER_ID,
          startIn: 'downloads',
          suggestedName,
          types: [
            {
              description,
              accept: { [MIME_BY_EXTENSION[extension] ?? 'application/octet-stream']: [`.${extension}`] },
            },
          ],
        })
      } catch (error) {
        if (isAbort(error)) return { kind: 'canceled' }
        throw error
      }
      return { kind: 'picked', target: { name: handle.name, write: (blob) => writeBlob(handle, blob) } }
    },
    ...(showDirectoryPicker === undefined
      ? {}
      : {
          async pickFolder(): Promise<ExportPick<ExportFolderTarget>> {
            let directory: FileSystemDirectoryHandle
            try {
              // Read and write asked for together, so the browser asks once.
              directory = await showDirectoryPicker({
                id: EXPORT_PICKER_ID,
                startIn: 'downloads',
                mode: 'readwrite',
              })
            } catch (error) {
              if (isAbort(error)) return { kind: 'canceled' }
              throw error
            }
            return { kind: 'picked', target: folderTarget(directory) }
          },
        }),
  }
}

/**
 * The export port for the current browser, by feature detection: the Save
 * window where `showSaveFilePicker` exists, the download everywhere else.
 * The pickers stay bound to `window`: extracted, they throw on call.
 */
export function createExportSavePort(): ExportSavePort {
  const pickers = window as unknown as {
    showSaveFilePicker?: ShowSaveFilePicker
    showDirectoryPicker?: ShowDirectoryPicker
  }
  const save = pickers.showSaveFilePicker
  return save === undefined
    ? { kind: 'download' }
    : fileSystemAccessPort(save.bind(window), pickers.showDirectoryPicker?.bind(window))
}
