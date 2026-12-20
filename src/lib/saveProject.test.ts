import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LibraryClip } from './mediaLibrary'
import {
  DEFAULT_PROJECT_FILE_NAME,
  collectClipMedia,
  createSavePort,
  fetchClipMedia,
  projectFileNameFromTitle,
} from './saveProject'

const bytes = new TextEncoder().encode('project bytes')

describe('createSavePort feature detection', () => {
  afterEach(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })

  it('uses the File System Access port when showSaveFilePicker exists', () => {
    window.showSaveFilePicker = vi.fn()
    expect(createSavePort().kind).toBe('file-system-access')
  })

  it('falls back to the download port without it', () => {
    expect(window.showSaveFilePicker).toBeUndefined()
    expect(createSavePort().kind).toBe('download')
  })
})

describe('the File System Access port', () => {
  afterEach(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })

  it('picks a handle and writes through it', async () => {
    const write = vi.fn()
    const close = vi.fn()
    const picker = vi.fn().mockResolvedValue({
      name: 'my-edit.bvep',
      createWritable: () => Promise.resolve({ write, close }),
    })
    window.showSaveFilePicker = picker

    const picked = await createSavePort().pickDestination('project.bvep')
    expect(picker).toHaveBeenCalledWith(
      expect.objectContaining({ suggestedName: 'project.bvep' }),
    )
    expect(picked.kind).toBe('picked')
    if (picked.kind !== 'picked') return
    expect(picked.destination.name).toBe('my-edit.bvep')

    await picked.destination.write(bytes)
    expect(write).toHaveBeenCalledWith(bytes)
    expect(close).toHaveBeenCalledOnce()
  })

  it('reports a dismissed picker as canceled, not an error', async () => {
    window.showSaveFilePicker = vi
      .fn()
      .mockRejectedValue(new DOMException('The user aborted a request.', 'AbortError'))
    await expect(createSavePort().pickDestination('project.bvep')).resolves.toEqual({
      kind: 'canceled',
    })
  })

  it('propagates real picker failures', async () => {
    window.showSaveFilePicker = vi
      .fn()
      .mockRejectedValue(new DOMException('blocked', 'SecurityError'))
    await expect(createSavePort().pickDestination('project.bvep')).rejects.toThrow('blocked')
  })
})

describe('the download port', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:project-save'),
      revokeObjectURL: vi.fn(),
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.runAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('"picks" the suggested name without asking and downloads on write', async () => {
    const clicked: { download: string; href: string }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ download: this.download, href: this.href })
    })

    const picked = await createSavePort().pickDestination(DEFAULT_PROJECT_FILE_NAME)
    expect(picked.kind).toBe('picked')
    if (picked.kind !== 'picked') return
    expect(picked.destination.name).toBe(DEFAULT_PROJECT_FILE_NAME)

    await picked.destination.write(bytes)
    expect(clicked).toEqual([{ download: DEFAULT_PROJECT_FILE_NAME, href: 'blob:project-save' }])
    // The object URL is released only after the download had time to start.
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:project-save')
  })
})

describe('opening a project file through the port (#1074)', () => {
  afterEach(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
    delete (window as { showOpenFilePicker?: unknown }).showOpenFilePicker
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** A handle as the open picker returns it, with its permission calls. */
  function openedHandle(permission: { query: PermissionState; request?: PermissionState }) {
    const write = vi.fn()
    const close = vi.fn()
    const handle = {
      name: 'trip.bvep',
      getFile: () => Promise.resolve(new File(['project bytes'], 'trip.bvep')),
      createWritable: vi.fn(() => Promise.resolve({ write, close })),
      queryPermission: vi.fn(() => Promise.resolve(permission.query)),
      requestPermission: vi.fn(() => Promise.resolve(permission.request ?? permission.query)),
    }
    return { handle, write, close }
  }

  it('opens through showOpenFilePicker and keeps a destination that rewrites the opened file', async () => {
    const { handle, write, close } = openedHandle({ query: 'granted' })
    window.showSaveFilePicker = vi.fn()
    const openPicker = vi.fn().mockResolvedValue([handle])
    window.showOpenFilePicker = openPicker

    const port = createSavePort()
    const picked = await port.pickProjectFile!()
    expect(openPicker).toHaveBeenCalledWith(
      expect.objectContaining({ types: [expect.objectContaining({ accept: { 'application/gzip': ['.bvep'] } })] }),
    )
    expect(picked.kind).toBe('picked')
    if (picked.kind !== 'picked') return
    expect(picked.file.name).toBe('trip.bvep')
    expect(await picked.file.text()).toBe('project bytes')
    expect(picked.destination.name).toBe('trip.bvep')
    expect(picked.destination.opened).toBe(true)

    // Permission already granted: prepare asks nothing more.
    await picked.destination.prepare!()
    expect(handle.requestPermission).not.toHaveBeenCalled()
    await picked.destination.write(bytes)
    expect(handle.createWritable).toHaveBeenCalledOnce()
    expect(write).toHaveBeenCalledWith(bytes)
    expect(close).toHaveBeenCalledOnce()
  })

  it('asks for write permission once, and throws when the browser does not grant it', async () => {
    window.showSaveFilePicker = vi.fn()
    const granted = openedHandle({ query: 'prompt', request: 'granted' })
    window.showOpenFilePicker = vi.fn().mockResolvedValue([granted.handle])
    let picked = await createSavePort().pickProjectFile!()
    if (picked.kind !== 'picked') throw new Error('expected a pick')
    await picked.destination.prepare!()
    expect(granted.handle.requestPermission).toHaveBeenCalledExactlyOnceWith({ mode: 'readwrite' })

    const refused = openedHandle({ query: 'prompt', request: 'denied' })
    window.showOpenFilePicker = vi.fn().mockResolvedValue([refused.handle])
    picked = await createSavePort().pickProjectFile!()
    if (picked.kind !== 'picked') throw new Error('expected a pick')
    await expect(picked.destination.prepare!()).rejects.toThrow(
      'permission to save changes to "trip.bvep" was not given',
    )
  })

  it('reports a dismissed open picker as canceled', async () => {
    window.showSaveFilePicker = vi.fn()
    window.showOpenFilePicker = vi
      .fn()
      .mockRejectedValue(new DOMException('The user aborted a request.', 'AbortError'))
    await expect(createSavePort().pickProjectFile!()).resolves.toEqual({ kind: 'canceled' })
  })

  it('without showOpenFilePicker, opens through the input and has nothing to write an opened file back to', () => {
    window.showSaveFilePicker = vi.fn()
    const port = createSavePort()
    expect(port.pickProjectFile).toBeUndefined()
    expect(port.destinationForOpenedName?.('trip.bvep') ?? null).toBeNull()
  })

  it('on the download path, an opened file saves as a download under its own name', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:opened'), revokeObjectURL: vi.fn() })
    const clicked: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download)
    })
    const port = createSavePort()
    expect(port.kind).toBe('download')
    expect(port.pickProjectFile).toBeUndefined()
    const destination = port.destinationForOpenedName!('trip.bvep')
    expect(destination?.name).toBe('trip.bvep')
    expect(destination?.opened).toBe(true)
    await destination!.write(bytes)
    expect(clicked).toEqual(['trip.bvep'])
    vi.runAllTimers()
    vi.useRealTimers()
  })
})

describe('projectFileNameFromTitle (#1257)', () => {
  it("is the title's file-name stem plus the project extension", () => {
    expect(projectFileNameFromTitle('Hawaii Vacation 2025')).toBe('Hawaii Vacation 2025.bvep')
    expect(projectFileNameFromTitle('Trip: Maui / Oahu?')).toBe('Trip Maui Oahu.bvep')
  })

  it('is undefined for an untitled project and for a title stripped to nothing', () => {
    expect(projectFileNameFromTitle(undefined)).toBeUndefined()
    expect(projectFileNameFromTitle('???')).toBeUndefined()
    expect(projectFileNameFromTitle(' .. ')).toBeUndefined()
  })
})

describe('collecting clip media for an embedded save (#98)', () => {
  const clips: LibraryClip[] = [
    { id: 'c1', name: 'holiday.mp4', duration: 10, url: 'blob:c1', kind: 'video' },
    { id: 'c2', name: 'city.webm', duration: 5, url: 'blob:c2', kind: 'video' },
  ]

  it('collects every clip keyed by id, preserving each blob type', async () => {
    const fetchMedia = vi.fn((clip: LibraryClip) =>
      Promise.resolve({
        bytes: new TextEncoder().encode(clip.id) as Uint8Array<ArrayBuffer>,
        mimeType: 'video/mp4',
      }),
    )
    const media = await collectClipMedia(clips, fetchMedia)
    expect([...media.keys()]).toEqual(['c1', 'c2'])
    expect(media.get('c1')).toEqual({
      bytes: new TextEncoder().encode('c1'),
      mimeType: 'video/mp4',
    })
    expect(fetchMedia).toHaveBeenCalledTimes(2)
  })

  it('fails the whole collection by clip name when one clip cannot be read', async () => {
    const fetchMedia = (clip: LibraryClip) =>
      clip.id === 'c2'
        ? Promise.reject(new Error('gone'))
        : Promise.resolve({ bytes: new Uint8Array([1]) as Uint8Array<ArrayBuffer> })
    await expect(collectClipMedia(clips, fetchMedia)).rejects.toThrow(
      'could not read the media for clip "city.webm" (gone)',
    )
  })

  describe('the default fetcher', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('reads bytes and type back through the object URL', async () => {
      const payload = new Uint8Array([9, 8, 7])
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            blob: () =>
              Promise.resolve(new Blob([payload as unknown as BlobPart], { type: 'video/webm' })),
          }),
        ),
      )
      const media = await fetchClipMedia(clips[0])
      expect(fetch).toHaveBeenCalledWith('blob:c1')
      expect(media.bytes).toEqual(payload)
      expect(media.mimeType).toBe('video/webm')
    })

    it('omits mimeType for an untyped blob', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob([new Uint8Array([1]) as unknown as BlobPart])) }),
        ),
      )
      expect((await fetchClipMedia(clips[0])).mimeType).toBeUndefined()
    })

    it('reports a failed read as an error, not silent absence', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, status: 404 })))
      await expect(fetchClipMedia(clips[0])).rejects.toThrow(
        'the media could not be read back (HTTP 404)',
      )
    })
  })
})
