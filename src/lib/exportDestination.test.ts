import { afterEach, describe, expect, it, vi } from 'vitest'
import { EXPORT_PICKER_ID, createExportSavePort, numberedFileName } from './exportDestination'
import type { ExportSavePort } from './exportDestination'

type Pickers = { showSaveFilePicker?: unknown; showDirectoryPicker?: unknown }
const pickers = window as unknown as Pickers

afterEach(() => {
  delete pickers.showSaveFilePicker
  delete pickers.showDirectoryPicker
})

/** A file handle whose writes land in `files`, or fail with `failWith`. */
function fakeFile(name: string, files: Map<string, string>, failWith?: DOMException) {
  return {
    kind: 'file',
    name,
    createWritable: vi.fn(async () => {
      let text = ''
      return {
        write: async (blob: Blob) => {
          if (failWith !== undefined) throw failWith
          text += await blob.text()
        },
        close: async () => {
          files.set(name, text)
        },
        abort: vi.fn(async () => {}),
      }
    }),
  }
}

/** A folder holding `existing`, plus `folders` that are sub-folders. */
function fakeFolder(existing: string[], folders: string[] = []) {
  const files = new Map(existing.map((name) => [name, 'old']))
  const handle = {
    kind: 'directory',
    name: 'Trips',
    getFileHandle: vi.fn(async (name: string, options?: { create?: boolean }) => {
      if (folders.includes(name)) throw new DOMException('a folder', 'TypeMismatchError')
      if (!files.has(name) && options?.create !== true) throw new DOMException('missing', 'NotFoundError')
      return fakeFile(name, files)
    }),
  }
  return { handle, files }
}

const fileSystemPort = (port: ExportSavePort) => {
  if (port.kind !== 'file-system-access') throw new Error('expected the File System Access port')
  return port
}

describe('createExportSavePort (#1259)', () => {
  it('is the download path where the browser has no Save window', () => {
    expect(createExportSavePort()).toEqual({ kind: 'download' })
  })

  it('is the File System Access path where showSaveFilePicker exists, with the folder window where it does', () => {
    pickers.showSaveFilePicker = vi.fn()
    const saveOnly = fileSystemPort(createExportSavePort())
    expect(saveOnly.pickFolder).toBeUndefined()
    pickers.showDirectoryPicker = vi.fn()
    expect(fileSystemPort(createExportSavePort()).pickFolder).toBeTypeOf('function')
  })
})

describe('the Save window (#1259)', () => {
  it('starts in Downloads under the export id, offers the format, and writes the blob to the file picked', async () => {
    const files = new Map<string, string>()
    const picker = vi.fn(async () => fakeFile('Maui.webm', files))
    pickers.showSaveFilePicker = picker
    const picked = await fileSystemPort(createExportSavePort()).pickFile('Hawaii Vacation 2025.webm', 'webm', 'WebM')
    expect(picker).toHaveBeenCalledExactlyOnceWith({
      id: EXPORT_PICKER_ID,
      startIn: 'downloads',
      suggestedName: 'Hawaii Vacation 2025.webm',
      types: [{ description: 'WebM', accept: { 'video/webm': ['.webm'] } }],
    })
    expect(EXPORT_PICKER_ID).toBe('export')
    if (picked.kind !== 'picked') throw new Error('expected a pick')
    expect(picked.target.name).toBe('Maui.webm')
    await picked.target.write(new Blob(['the video']))
    expect(files.get('Maui.webm')).toBe('the video')
  })

  it('offers an extension it has no type for as plain bytes', async () => {
    const picker = vi.fn(async () => fakeFile('x.abc', new Map()))
    pickers.showSaveFilePicker = picker
    await fileSystemPort(createExportSavePort()).pickFile('x.abc', 'abc', 'Something')
    expect(picker.mock.calls[0]).toEqual([
      expect.objectContaining({ types: [{ description: 'Something', accept: { 'application/octet-stream': ['.abc'] } }] }),
    ])
  })

  it('reads a closed window as canceled, and passes any other failure on', async () => {
    pickers.showSaveFilePicker = vi.fn(async () => {
      throw new DOMException('The user aborted a request.', 'AbortError')
    })
    await expect(fileSystemPort(createExportSavePort()).pickFile('a.webm', 'webm', 'WebM')).resolves.toEqual({
      kind: 'canceled',
    })
    pickers.showSaveFilePicker = vi.fn(async () => {
      throw new DOMException('Must be handling a user gesture.', 'SecurityError')
    })
    await expect(fileSystemPort(createExportSavePort()).pickFile('a.webm', 'webm', 'WebM')).rejects.toThrow(
      'Must be handling a user gesture.',
    )
  })

  it('a write that fails aborts the file and rejects, rather than closing it as saved', async () => {
    const files = new Map<string, string>()
    const handle = fakeFile('Trip.webm', files, new DOMException('The disk is full.', 'QuotaExceededError'))
    pickers.showSaveFilePicker = vi.fn(async () => handle)
    const picked = await fileSystemPort(createExportSavePort()).pickFile('Trip.webm', 'webm', 'WebM')
    if (picked.kind !== 'picked') throw new Error('expected a pick')
    await expect(picked.target.write(new Blob(['x']))).rejects.toThrow('The disk is full.')
    const writable = await handle.createWritable.mock.results[0].value
    expect(writable.abort).toHaveBeenCalledOnce()
    expect(files.has('Trip.webm')).toBe(false)
  })
})

describe('the folder window for Each chapter (#1259)', () => {
  it('starts in Downloads under the same export id, asking to read and write at once', async () => {
    const { handle } = fakeFolder([])
    const picker = vi.fn(async () => handle)
    pickers.showSaveFilePicker = vi.fn()
    pickers.showDirectoryPicker = picker
    const picked = await fileSystemPort(createExportSavePort()).pickFolder!()
    expect(picker).toHaveBeenCalledExactlyOnceWith({ id: EXPORT_PICKER_ID, startIn: 'downloads', mode: 'readwrite' })
    expect(picked).toMatchObject({ kind: 'picked', target: { name: 'Trips' } })
  })

  it('reads a closed folder window as canceled', async () => {
    pickers.showSaveFilePicker = vi.fn()
    pickers.showDirectoryPicker = vi.fn(async () => {
      throw new DOMException('The user aborted a request.', 'AbortError')
    })
    await expect(fileSystemPort(createExportSavePort()).pickFolder!()).resolves.toEqual({ kind: 'canceled' })
  })

  it('writes a free name as it is, and numbers a name already taken rather than overwriting it', async () => {
    const { handle, files } = fakeFolder(['01 Intro.webm', '01 Intro (1).webm'], ['02 Beach.webm'])
    pickers.showSaveFilePicker = vi.fn()
    pickers.showDirectoryPicker = vi.fn(async () => handle)
    const picked = await fileSystemPort(createExportSavePort()).pickFolder!()
    if (picked.kind !== 'picked') throw new Error('expected a pick')
    await expect(picked.target.writeFile('03 End.webm', new Blob(['c']))).resolves.toBe('03 End.webm')
    await expect(picked.target.writeFile('01 Intro.webm', new Blob(['a']))).resolves.toBe('01 Intro (2).webm')
    // A folder of that name is taken too.
    await expect(picked.target.writeFile('02 Beach.webm', new Blob(['b']))).resolves.toBe('02 Beach (1).webm')
    expect(files.get('01 Intro.webm')).toBe('old')
    expect(files.get('01 Intro (1).webm')).toBe('old')
    expect(files.get('01 Intro (2).webm')).toBe('a')
    expect(files.get('03 End.webm')).toBe('c')
  })
})

describe('numberedFileName (#1259)', () => {
  it('puts the number before the extension, and leaves the first try as it is', () => {
    expect(numberedFileName('Trip - 01 Intro.webm', 0)).toBe('Trip - 01 Intro.webm')
    expect(numberedFileName('Trip - 01 Intro.webm', 1)).toBe('Trip - 01 Intro (1).webm')
    expect(numberedFileName('frames.v2.zip', 3)).toBe('frames.v2 (3).zip')
    expect(numberedFileName('noext', 2)).toBe('noext (2)')
  })
})
