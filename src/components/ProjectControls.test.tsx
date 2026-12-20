import { describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProjectControls } from './ProjectControls'
import type { LibraryClip, MediaLibraryState } from '../lib/mediaLibrary'
import { deserializeProject, serializeProject } from '../lib/projectFile'
import type { ClipMedia } from '../lib/projectFile'
import type { SaveDestination, SavePort } from '../lib/saveProject'
import type { TimelineState } from '../lib/timeline'
import { DEFAULT_SETTINGS } from '../lib/settings'
import { PluginRuntime } from '../lib/plugins'
import { DEFAULT_TEXT, fontRegistry } from '../lib/textOverlay'
import { NO_PICTURE_LOOK, pictureEffectRegistry } from '../lib/pictureEffect'
import type { PluginSpec } from '../lib/plugins'
import { chooseFromFileMenu } from '../test/fileMenu'

const library: MediaLibraryState = {
  clips: [{ id: 'c1', name: 'holiday.mp4', duration: 10, url: 'blob:c1', kind: 'video' }],
  failures: [],
}
const timeline: TimelineState = {
  entries: [
    { id: 'e1', clipId: 'c1', name: 'holiday.mp4', duration: 10, url: 'blob:c1', inPoint: 1, outPoint: 8 },
  ],
  transitions: [],
  zooms: [],
}

/** ASCII bytes without TextEncoder, whose jsdom output fails toEqual against
 * same-realm Uint8Arrays despite identical contents. */
const asciiBytes = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(text, (char) => char.charCodeAt(0))

/** Deterministic clip media, standing in for fetching real object URLs. */
const stubClipMedia = (clip: LibraryClip): Promise<ClipMedia> =>
  Promise.resolve({ bytes: asciiBytes(`media:${clip.id}`), mimeType: 'video/mp4' })

/** Drives the save-mode dialog (#98): optionally switches mode, confirms. */
async function confirmSaveDialog(
  user: ReturnType<typeof userEvent.setup>,
  mode?: 'embed' | 'references',
) {
  const dialog = await screen.findByRole('dialog', { name: 'Save project' })
  if (mode === 'references') {
    await user.click(within(dialog).getByRole('radio', { name: 'Store references only' }))
  } else if (mode === 'embed') {
    await user.click(within(dialog).getByRole('radio', { name: 'Embed media in the project file' }))
  }
  await user.click(within(dialog).getByRole('button', { name: 'Save…' }))
}

/** A port whose picker always yields one recording destination. */
function stubPort(name = 'picked.bvep') {
  const writes: Uint8Array<ArrayBuffer>[] = []
  const destination: SaveDestination = {
    name,
    write: vi.fn((bytes: Uint8Array<ArrayBuffer>) => {
      writes.push(bytes)
      return Promise.resolve()
    }),
  }
  const pickDestination = vi.fn(() => Promise.resolve({ kind: 'picked' as const, destination }))
  const port: SavePort = { kind: 'file-system-access', pickDestination }
  return { port, pickDestination, destination, writes }
}

describe('ProjectControls saving', () => {
  it('first Save surfaces the mode choice defaulting to embed; confirming writes an embedded file', async () => {
    const { port, pickDestination, writes } = stubPort()
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty
        onSaved={onSaved}
        port={port}
        fetchClipMedia={stubClipMedia}
      />,
    )

    // The first save of a new project asks what the file should carry (#98),
    // with embedding preselected as the default.
    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Save project' })
    expect(
      within(dialog).getByRole('radio', { name: 'Embed media in the project file' }),
    ).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Save…' }))

    await screen.findByText('Saved as picked.bvep')
    expect(pickDestination).toHaveBeenCalledExactlyOnceWith('project.bvep')
    expect(onSaved).toHaveBeenCalledExactlyOnceWith({ clips: library.clips, timeline })

    // What was written is a real embedded project file carrying the state.
    expect(writes).toHaveLength(1)
    const result = await deserializeProject(writes[0])
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips).toEqual([{ id: 'c1', name: 'holiday.mp4', duration: 10, kind: 'video' }])
      expect(result.project.timeline.entries[0]).toMatchObject({ inPoint: 1, outPoint: 8 })
      expect(result.media?.get('c1')).toEqual({
        bytes: asciiBytes('media:c1'),
        mimeType: 'video/mp4',
      })
    }

    // A second Save re-uses destination AND mode: no dialog, no picker.
    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pickDestination).toHaveBeenCalledOnce()
  })

  it('choosing references-only writes a references file, and Save reuses the mode silently', async () => {
    const { port, pickDestination, writes } = stubPort()
    const user = userEvent.setup()
    // Deliberately no fetchClipMedia: an accidental embedded save would fail
    // loudly instead of passing this test.
    render(
      <ProjectControls library={library} timeline={timeline} dirty onSaved={vi.fn()} port={port} />,
    )

    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    await confirmSaveDialog(user, 'references')
    await waitFor(() => expect(writes).toHaveLength(1))
    const result = await deserializeProject(writes[0])
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.media).toBeUndefined()

    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pickDestination).toHaveBeenCalledOnce()
  })

  it('Save As… re-asks destination and mode, preselecting the remembered mode', async () => {
    const { port, pickDestination, writes } = stubPort()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty
        onSaved={vi.fn()}
        port={port}
        fetchClipMedia={stubClipMedia}
      />,
    )

    await chooseFromFileMenu('Save As…', user)
    await confirmSaveDialog(user, 'references')
    await waitFor(() => expect(writes).toHaveLength(1))

    // The second Save As… preselects the remembered mode; switch to embed.
    await chooseFromFileMenu('Save As…', user)
    const dialog = await screen.findByRole('dialog', { name: 'Save project' })
    expect(within(dialog).getByRole('radio', { name: 'Store references only' })).toBeChecked()
    await user.click(
      within(dialog).getByRole('radio', { name: 'Embed media in the project file' }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Save…' }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(pickDestination).toHaveBeenCalledTimes(2)
    // The established name is re-suggested the second time.
    expect(pickDestination).toHaveBeenLastCalledWith('picked.bvep')

    const first = await deserializeProject(writes[0])
    const second = await deserializeProject(writes[1])
    expect(first.ok && second.ok).toBe(true)
    if (first.ok) expect(first.media).toBeUndefined()
    if (second.ok) expect(second.media?.has('c1')).toBe(true)
  })

  it('cancelling the mode dialog saves nothing and asks nothing further', async () => {
    const { port, pickDestination, writes } = stubPort()
    const user = userEvent.setup()
    render(
      <ProjectControls library={library} timeline={timeline} dirty onSaved={vi.fn()} port={port} />,
    )
    await chooseFromFileMenu('Save As…', user)
    const dialog = await screen.findByRole('dialog', { name: 'Save project' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pickDestination).not.toHaveBeenCalled()
    expect(writes).toHaveLength(0)
  })

  it('a canceled picker saves nothing and reports nothing', async () => {
    const pickDestination = vi.fn(() => Promise.resolve({ kind: 'canceled' as const }))
    const port: SavePort = { kind: 'file-system-access', pickDestination }
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls library={library} timeline={timeline} dirty onSaved={onSaved} port={port} />,
    )

    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    await confirmSaveDialog(user)
    await waitFor(() => expect(pickDestination).toHaveBeenCalledOnce())
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText(/^Saved as/)).not.toBeInTheDocument()
  })

  it('a failing write surfaces as an alert and keeps the state unsaved', async () => {
    const destination: SaveDestination = {
      name: 'full.bvep',
      write: () => Promise.reject(new Error('disk full')),
    }
    const port: SavePort = {
      kind: 'file-system-access',
      pickDestination: () => Promise.resolve({ kind: 'picked', destination }),
    }
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls library={library} timeline={timeline} dirty onSaved={onSaved} port={port} />,
    )

    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    await confirmSaveDialog(user, 'references')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save: disk full')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('a clip whose media cannot be read fails an embedded save with its name', async () => {
    const { port } = stubPort()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty
        onSaved={vi.fn()}
        port={port}
        fetchClipMedia={() => Promise.reject(new Error('unreadable'))}
      />,
    )
    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    await confirmSaveDialog(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save: could not read the media for clip "holiday.mp4" (unreadable)',
    )
  })
})

describe('the unsaved-changes indicator', () => {
  it('is part of the Save button and readable by name, not color-only', () => {
    const { port } = stubPort()
    const { rerender } = render(
      <ProjectControls library={library} timeline={timeline} dirty={false} onSaved={vi.fn()} port={port} />,
    )
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()

    rerender(
      <ProjectControls library={library} timeline={timeline} dirty onSaved={vi.fn()} port={port} />,
    )
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()
  })
})

describe('the keyboard shortcut', () => {
  const pressSave = (init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { key: 's', cancelable: true, ...init })
    let defaultPrevented = false
    act(() => {
      defaultPrevented = !window.dispatchEvent(event)
    })
    return defaultPrevented
  }

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    'suppresses the browser dialog on %o + S and saves silently once a mode is known',
    async (modifier) => {
      const { port, writes } = stubPort()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty
          onSaved={vi.fn()}
          port={port}
          fetchClipMedia={stubClipMedia}
        />,
      )
      // The shortcut is a Save: on a never-saved project it runs the
      // first-save flow, mode dialog included (#98).
      expect(pressSave(modifier)).toBe(true)
      await confirmSaveDialog(user)
      await waitFor(() => expect(writes).toHaveLength(1))

      // With mode and destination established, the shortcut asks nothing.
      expect(pressSave(modifier)).toBe(true)
      await waitFor(() => expect(writes).toHaveLength(2))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    },
  )

  it('ignores a plain S and modified combinations that are not Save', () => {
    const { port, pickDestination } = stubPort()
    render(
      <ProjectControls library={library} timeline={timeline} dirty onSaved={vi.fn()} port={port} />,
    )
    expect(pressSave({})).toBe(false)
    expect(pressSave({ ctrlKey: true, shiftKey: true })).toBe(false)
    expect(pressSave({ ctrlKey: true, altKey: true })).toBe(false)
    expect(pickDestination).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('New Project and Open Project (#77)', () => {
  /** Gzips a JSON document into project-file-shaped bytes. */
  async function gzipJson(document: unknown): Promise<Uint8Array<ArrayBuffer>> {
    const stream = new CompressionStream('gzip')
    const writer = stream.writable.getWriter()
    void writer.write(new TextEncoder().encode(JSON.stringify(document)))
    void writer.close()
    const chunks: Uint8Array[] = []
    const reader = stream.readable.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
    }
    const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
    let offset = 0
    for (const chunk of chunks) {
      out.set(chunk, offset)
      offset += chunk.length
    }
    return out
  }

  const uploadProjectFile = async (
    user: ReturnType<typeof userEvent.setup>,
    bytes: Uint8Array,
    name = 'trip.bvep',
  ) => {
    await user.upload(
      screen.getByTestId('project-file-input'),
      new File([bytes as unknown as BlobPart], name, { type: 'application/gzip' }),
    )
  }

  it('New Project with unsaved changes asks first, and cancelling keeps everything', async () => {
    const { port } = stubPort()
    const onProjectReplaced = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
      />,
    )

    await chooseFromFileMenu('New Project', user)
    const dialog = screen.getByRole('dialog', { name: 'Discard unsaved changes?' })
    expect(dialog).toHaveTextContent('Starting a new project will discard your unsaved changes.')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onProjectReplaced).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('confirming New Project resets to the empty startup state', async () => {
    const { port } = stubPort()
    const onProjectReplaced = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
      />,
    )

    await chooseFromFileMenu('New Project', user)
    await user.click(screen.getByRole('button', { name: 'Discard and start new' }))
    expect(onProjectReplaced).toHaveBeenCalledOnce()
    const replaced = onProjectReplaced.mock.calls[0][0]
    expect(replaced.clips).toHaveLength(0)
    expect(replaced.timeline.entries).toHaveLength(0)
  })

  it('New Project with a clean state resets without asking', async () => {
    const { port } = stubPort()
    const onProjectReplaced = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty={false}
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
      />,
    )
    await chooseFromFileMenu('New Project', user)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onProjectReplaced).toHaveBeenCalledOnce()
  })

  it('Open Project with unsaved changes asks first, and cancelling opens nothing', async () => {
    const { port } = stubPort()
    const onProjectReplaced = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
      />,
    )
    await chooseFromFileMenu('Open Project…', user)
    const dialog = screen.getByRole('dialog', { name: 'Discard unsaved changes?' })
    expect(dialog).toHaveTextContent('Opening a project will discard your unsaved changes.')
    expect(screen.getByRole('button', { name: 'Discard and open' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onProjectReplaced).not.toHaveBeenCalled()
  })

  it('a corrupt file reports the reason and leaves the current project untouched', async () => {
    const { port } = stubPort()
    const onProjectReplaced = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty={false}
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
      />,
    )
    await uploadProjectFile(user, new TextEncoder().encode('not gzip at all'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not open: not a project file (the data is not valid gzip)',
    )
    expect(onProjectReplaced).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a newer-version file reports the descriptive schema error', async () => {
    const { port } = stubPort()
    const onProjectReplaced = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty={false}
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
      />,
    )
    await uploadProjectFile(
      user,
      await gzipJson({
        format: 'browser-video-editor-project',
        schemaVersion: 99,
        clips: [],
        timeline: { entries: [], transitions: [], zooms: [] },
      }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'saved by a newer version of the editor',
    )
    expect(onProjectReplaced).not.toHaveBeenCalled()
  })

  it('opening a valid file runs the re-link dialog and replaces the project', async () => {
    const { port } = stubPort()
    const onProjectReplaced = vi.fn()
    const probeMedia = vi.fn((file: File) =>
      Promise.resolve({ duration: 10, url: `blob:probe/${file.name}`, kind: 'video' as const }),
    )
    URL.revokeObjectURL = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty={false}
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
        probeMedia={probeMedia}
      />,
    )

    const { serializeProject } = await import('../lib/projectFile')
    await uploadProjectFile(user, await serializeProject(library, timeline))

    await screen.findByRole('dialog', { name: 'Open trip.bvep' })
    await user.upload(
      screen.getByTestId('relink-file-input'),
      new File(['x'], 'holiday.mp4', { type: 'video/mp4' }),
    )
    const open = screen.getByRole('button', { name: 'Open project' })
    await waitFor(() => expect(open).toBeEnabled())
    await user.click(open)

    expect(onProjectReplaced).toHaveBeenCalledOnce()
    const replaced = onProjectReplaced.mock.calls[0][0]
    expect(replaced.clips).toEqual([
      { id: 'c1', name: 'holiday.mp4', duration: 10, kind: 'video', url: 'blob:probe/holiday.mp4' },
    ])
    expect(replaced.timeline.entries[0]).toMatchObject({
      clipId: 'c1',
      url: 'blob:probe/holiday.mp4',
      inPoint: 1,
      outPoint: 8,
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('save → open round-trips a mixed video + audio library through re-linking (#101)', async () => {
    const { port } = stubPort()
    const onProjectReplaced = vi.fn()
    // Kind follows the picked file's MIME type, as the real probe's would.
    const probeMedia = vi.fn((file: File) =>
      Promise.resolve({
        duration: file.type.startsWith('audio/') ? 185 : 10,
        url: `blob:probe/${file.name}`,
        kind: file.type.startsWith('audio/') ? ('audio' as const) : ('video' as const),
      }),
    )
    URL.revokeObjectURL = vi.fn()
    const user = userEvent.setup()
    const mixedLibrary: MediaLibraryState = {
      clips: [
        ...library.clips,
        { id: 'a1', name: 'music.mp3', duration: 185, url: 'blob:a1', kind: 'audio' },
      ],
      failures: [],
    }
    render(
      <ProjectControls
        library={mixedLibrary}
        timeline={timeline}
        dirty={false}
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
        probeMedia={probeMedia}
      />,
    )

    const { serializeProject } = await import('../lib/projectFile')
    await uploadProjectFile(user, await serializeProject(mixedLibrary, timeline))

    await screen.findByRole('dialog', { name: 'Open trip.bvep' })
    await user.upload(screen.getByTestId('relink-file-input'), [
      new File(['x'], 'holiday.mp4', { type: 'video/mp4' }),
      new File(['x'], 'music.mp3', { type: 'audio/mpeg' }),
    ])
    const open = screen.getByRole('button', { name: 'Open project' })
    await waitFor(() => expect(open).toBeEnabled())
    await user.click(open)

    const replaced = onProjectReplaced.mock.calls[0][0]
    expect(replaced.clips).toEqual([
      { id: 'c1', name: 'holiday.mp4', duration: 10, kind: 'video', url: 'blob:probe/holiday.mp4' },
      { id: 'a1', name: 'music.mp3', duration: 185, kind: 'audio', url: 'blob:probe/music.mp3' },
    ])
  })

  it('opening a project with no clips applies immediately, without the re-link step', async () => {
    const { port } = stubPort()
    const onProjectReplaced = vi.fn()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={{ clips: [], failures: [] }}
        timeline={{ entries: [] }}
        dirty={false}
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
      />,
    )
    const { serializeProject } = await import('../lib/projectFile')
    await uploadProjectFile(
      user,
      await serializeProject({ clips: [], failures: [] }, { entries: [] }),
    )
    await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onProjectReplaced.mock.calls[0][0].clips).toHaveLength(0)
  })

  it('replacing the project resets the save destination, status text, and mode', async () => {
    const { port, pickDestination, writes } = stubPort()
    const user = userEvent.setup()
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty
        onSaved={vi.fn()}
        onProjectReplaced={vi.fn()}
        port={port}
      />,
    )

    // Establish a destination and a mode, then start a new project.
    await chooseFromFileMenu('Save As…', user)
    await confirmSaveDialog(user, 'references')
    await screen.findByText('Saved as picked.bvep')
    await chooseFromFileMenu('New Project', user)
    await user.click(screen.getByRole('button', { name: 'Discard and start new' }))

    // The old project's status is gone, and the next Save is a first save
    // again: the mode dialog reappears defaulting to embed (not the previous
    // project's references choice), and the picker asks again.
    expect(screen.queryByText('Saved as picked.bvep')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Save project' })
    expect(
      within(dialog).getByRole('radio', { name: 'Embed media in the project file' }),
    ).toBeChecked()
    await user.click(within(dialog).getByRole('radio', { name: 'Store references only' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save…' }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(pickDestination).toHaveBeenCalledTimes(2)
  })

  describe('embedded project files (#98)', () => {
    const embeddedMedia = new Map<string, ClipMedia>([
      ['c1', { bytes: asciiBytes('embedded-bytes'), mimeType: 'video/mp4' }],
    ])

    it('an embedded file opens with no re-link step and re-saves embedded without asking', async () => {
      const { port, writes } = stubPort()
      const onProjectReplaced = vi.fn()
      const createMediaUrl = vi.fn((_blob: Blob) => 'blob:restored-c1')
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          createMediaUrl={createMediaUrl}
          fetchClipMedia={stubClipMedia}
        />,
      )

      const { serializeProject } = await import('../lib/projectFile')
      await uploadProjectFile(user, await serializeProject(library, timeline, embeddedMedia))

      // The project replaced immediately, fully linked — no re-link dialog.
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      const replaced = onProjectReplaced.mock.calls[0][0]
      expect(replaced.clips).toEqual([
        { id: 'c1', name: 'holiday.mp4', duration: 10, kind: 'video', url: 'blob:restored-c1' },
      ])
      expect(replaced.timeline.entries[0]).toMatchObject({ url: 'blob:restored-c1' })
      // The URL was minted from the embedded bytes.
      const blob = createMediaUrl.mock.calls[0][0]
      expect(new Uint8Array(await blob.arrayBuffer())).toEqual(asciiBytes('embedded-bytes'))

      // Save re-writes embedded without asking about the mode (#98).
      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await waitFor(() => expect(writes).toHaveLength(1))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      const saved = await deserializeProject(writes[0])
      expect(saved.ok).toBe(true)
      if (saved.ok) expect(saved.media?.has('c1')).toBe(true)
    })

    it('a references file opened through re-linking re-saves references-only without asking', async () => {
      const { port, writes } = stubPort()
      const onProjectReplaced = vi.fn()
      const probeMedia = vi.fn((file: File) =>
        Promise.resolve({ duration: 10, url: `blob:probe/${file.name}`, kind: 'video' as const }),
      )
      URL.revokeObjectURL = vi.fn()
      const user = userEvent.setup()
      // Deliberately no fetchClipMedia: an accidental embedded save would
      // fail loudly instead of passing this test.
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          probeMedia={probeMedia}
        />,
      )

      const { serializeProject } = await import('../lib/projectFile')
      await uploadProjectFile(user, await serializeProject(library, timeline))
      await screen.findByRole('dialog', { name: 'Open trip.bvep' })
      await user.upload(
        screen.getByTestId('relink-file-input'),
        new File(['x'], 'holiday.mp4', { type: 'video/mp4' }),
      )
      const open = screen.getByRole('button', { name: 'Open project' })
      await waitFor(() => expect(open).toBeEnabled())
      await user.click(open)
      expect(onProjectReplaced).toHaveBeenCalledOnce()

      // Save writes a references file without surfacing the mode dialog.
      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await waitFor(() => expect(writes).toHaveLength(1))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      const saved = await deserializeProject(writes[0])
      expect(saved.ok).toBe(true)
      if (saved.ok) expect(saved.media).toBeUndefined()
    })
  })

  describe('plugin dependencies (#197)', () => {
    /** A runtime over one fixture plugin whose features projects can use. */
    const fixtureRuntime = (
      overrides: Partial<PluginSpec> = {},
    ): { runtime: PluginRuntime; active: () => boolean } => {
      let active = false
      const runtime = new PluginRuntime(
        [
          {
            id: 'dep-plugin',
            name: 'Dependency plugin',
            description: 'A fixture plugin projects can depend on.',
            version: '1.0.0',
            load: () =>
              Promise.resolve({
                activate: () => {
                  active = true
                  return () => {
                    active = false
                  }
                },
              }),
            projectUses: { count: () => ({ count: 1, what: '1 thing' }), whileDisabled: 'it shows differently.' },
            ...overrides,
          },
        ],
        null,
      )
      return { runtime, active: () => active }
    }

    /** A version-6 references file (no clips, so it opens with no re-link). */
    const pluginDependentFile = () =>
      gzipJson({
        format: 'browser-video-editor-project',
        schemaVersion: 6,
        plugins: ['dep-plugin'],
        clips: [],
        timeline: { entries: [], transitions: [], zooms: [] },
      })

    it('saving records which enabled plugins the project uses', async () => {
      const { runtime } = fixtureRuntime()
      await runtime.enable('dep-plugin')
      const { port, writes } = stubPort()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty
          onSaved={vi.fn()}
          port={port}
          plugins={runtime}
        />,
      )
      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await confirmSaveDialog(user, 'references')
      await waitFor(() => expect(writes).toHaveLength(1))
      const saved = await deserializeProject(writes[0])
      expect(saved.ok).toBe(true)
      if (saved.ok) expect(saved.project.plugins).toEqual(['dep-plugin'])
    })

    it('saving with the plugin disabled still records the dependency (#199)', async () => {
      // Disabling tears down contributions, not user edits: state the
      // predicate recognizes (a pack transition on the timeline) survives a
      // disable, and a save right then must still name the dependency or the
      // file would reopen without prompting and silently render fallbacks.
      const { runtime } = fixtureRuntime()
      const { port, writes } = stubPort()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty
          onSaved={vi.fn()}
          port={port}
          plugins={runtime}
        />,
      )
      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await confirmSaveDialog(user, 'references')
      await waitFor(() => expect(writes).toHaveLength(1))
      const saved = await deserializeProject(writes[0])
      expect(saved.ok).toBe(true)
      if (saved.ok) expect(saved.project.plugins).toEqual(['dep-plugin'])
    })

    it('saving records no dependency when the project does not use the plugin', async () => {
      const { runtime } = fixtureRuntime({ projectUses: { count: () => ({ count: 0, what: '' }), whileDisabled: 'it shows differently.' } })
      const { port, writes } = stubPort()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty
          onSaved={vi.fn()}
          port={port}
          plugins={runtime}
        />,
      )
      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await confirmSaveDialog(user, 'references')
      await waitFor(() => expect(writes).toHaveLength(1))
      const saved = await deserializeProject(writes[0])
      expect(saved.ok).toBe(true)
      if (saved.ok) expect(saved.project.plugins).toBeUndefined()
    })

    it('opening a file that needs a disabled plugin prompts; accepting enables and opens', async () => {
      const { runtime, active } = fixtureRuntime()
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(user, await pluginDependentFile())
      const dialog = await screen.findByRole('dialog', { name: 'Enable plugins to open?' })
      expect(dialog).toHaveTextContent('Dependency plugin')
      expect(onProjectReplaced).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'Enable and open' }))
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())
      expect(runtime.isEnabled('dep-plugin')).toBe(true)
      expect(active()).toBe(true)
    })

    it('declining the prompt opens nothing and says why', async () => {
      const { runtime } = fixtureRuntime()
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(user, await pluginDependentFile())
      await screen.findByRole('dialog', { name: 'Enable plugins to open?' })
      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      // Not opened silently degraded (#197): the current project stays, the
      // plugin stays disabled, and the refusal names the plugin.
      expect(onProjectReplaced).not.toHaveBeenCalled()
      expect(runtime.isEnabled('dep-plugin')).toBe(false)
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('was not opened')
      expect(alert).toHaveTextContent('Dependency plugin')
    })

    it('opens without prompting when the needed plugin is already enabled', async () => {
      const { runtime } = fixtureRuntime()
      await runtime.enable('dep-plugin')
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(user, await pluginDependentFile())
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('refuses a file whose transition type is unknown after the plugin gate (#199)', async () => {
      // Parse validates transition types structurally; whether an id is a
      // *known* transition is enforced here, once plugin dependencies are
      // settled (a pack type is registered by a plugin the open may prompt
      // for). A type still unknown then is a corrupt file or a newer build's.
      const badTransitionTimeline: TimelineState = {
        entries: [
          { id: 'e1', clipId: 'c1', name: 'holiday.mp4', duration: 10, url: 'blob:c1', inPoint: 1, outPoint: 8 },
          { id: 'e2', clipId: 'c1', name: 'holiday.mp4', duration: 10, url: 'blob:c1', inPoint: 0, outPoint: 5 },
        ],
        transitions: [{ beforeId: 'e1', afterId: 'e2', type: 'star-wipe', duration: 1 }],
        zooms: [],
      }
      const { runtime } = fixtureRuntime()
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(user, await serializeProject(library, badTransitionTimeline))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('unknown transition')
      expect(alert).toHaveTextContent('"star-wipe"')
      expect(onProjectReplaced).not.toHaveBeenCalled()
    })

    // Fonts are checked at the same point as transition types (#859): after
    // the plugin gate, when a pack font's plugin has had its chance to
    // register it. Neither file has clips, so a file that passes opens at once.
    const textTimeline = (font: string): TimelineState => ({
      entries: [],
      transitions: [],
      zooms: [],
      texts: [{ ...DEFAULT_TEXT, id: 't1', font }],
    })

    it('refuses a file whose font is unknown after the plugin gate (#859)', async () => {
      const { runtime } = fixtureRuntime()
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(user, await serializeProject({ clips: [], failures: [] }, textTimeline('papyrus')))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('unknown font')
      expect(alert).toHaveTextContent('"papyrus"')
      expect(alert).toHaveTextContent('newer version')
      expect(onProjectReplaced).not.toHaveBeenCalled()
    })

    it('opens a file whose font a plugin the gate enables provides (#859)', async () => {
      const { runtime } = fixtureRuntime({
        load: () =>
          Promise.resolve({
            activate: () => {
              fontRegistry.register({ id: 'dep-font', label: 'Dependency font', stack: 'cursive' })
              return () => fontRegistry.unregister('dep-font')
            },
          }),
      })
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(
        user,
        await serializeProject({ clips: [], failures: [] }, textTimeline('dep-font'), undefined, ['dep-plugin']),
      )
      await screen.findByRole('dialog', { name: 'Enable plugins to open?' })
      await user.click(screen.getByRole('button', { name: 'Enable and open' }))
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())
      expect(onProjectReplaced.mock.calls[0][0].timeline.texts[0].font).toBe('dep-font')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      runtime.disable('dep-plugin')
      expect(fontRegistry.has('dep-font')).toBe(false)
    })

    // Picture-effect types are checked at the same point (#862): every
    // definition comes from a plugin, so only after the gate can an unknown
    // type be told from a known one. A slate needs no clip, so a file that
    // passes opens at once.
    const effectTimeline = (type: string): TimelineState => ({
      entries: [
        { id: 's1', clipId: '', name: 'Color slate', duration: 5, url: '', inPoint: 0, outPoint: 5, kind: 'slate', color: '#ff0000' },
      ],
      transitions: [],
      zooms: [],
      pictureEffects: [{ id: 'p1', entryId: 's1', type, start: 1, end: 3, params: { strength: 0.5 } }],
    })

    it('refuses a file whose picture effect is unknown after the plugin gate (#862)', async () => {
      const { runtime } = fixtureRuntime()
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(user, await serializeProject({ clips: [], failures: [] }, effectTimeline('swirl')))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('unknown picture effect')
      expect(alert).toHaveTextContent('"swirl"')
      expect(alert).toHaveTextContent('newer version')
      expect(onProjectReplaced).not.toHaveBeenCalled()
    })

    it('refuses a file whose overlay carries an unknown picture effect, as an entry\'s would (#872)', async () => {
      const { runtime } = fixtureRuntime()
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      const overlayLibrary = {
        clips: [{ id: 'c2', name: 'pip.mp4', duration: 10, url: 'blob:pip', kind: 'video' as const }],
        failures: [],
      }
      const withOverlayEffect: TimelineState = {
        ...effectTimeline('swirl'),
        pictureEffects: [],
        videoOverlays: [
          {
            id: 'o1',
            clipId: 'c2',
            name: 'pip.mp4',
            duration: 10,
            url: 'blob:pip',
            offset: 0,
            inPoint: 0,
            outPoint: 4,
            x: 0,
            y: 0,
            width: 0.5,
            height: 0.5,
            pictureEffects: [{ id: 'q1', type: 'swirl', start: 1, end: 3, params: {} }],
          },
        ],
      }
      await uploadProjectFile(user, await serializeProject(overlayLibrary, withOverlayEffect))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('unknown picture effect')
      expect(alert).toHaveTextContent('"swirl"')
      expect(onProjectReplaced).not.toHaveBeenCalled()
    })

    it('opens a file whose picture effect a plugin the gate enables provides (#862)', async () => {
      const { runtime } = fixtureRuntime({
        load: () =>
          Promise.resolve({
            activate: () => {
              pictureEffectRegistry.register({
                id: 'dep-effect',
                name: 'Dependency effect',
                params: [{ key: 'strength', label: 'Strength', min: 0, max: 1, default: 0.5 }],
                look: () => NO_PICTURE_LOOK,
              })
              return () => pictureEffectRegistry.unregister('dep-effect')
            },
          }),
      })
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(
        user,
        await serializeProject({ clips: [], failures: [] }, effectTimeline('dep-effect'), undefined, ['dep-plugin']),
      )
      await screen.findByRole('dialog', { name: 'Enable plugins to open?' })
      await user.click(screen.getByRole('button', { name: 'Enable and open' }))
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())
      expect(onProjectReplaced.mock.calls[0][0].timeline.pictureEffects).toEqual([
        { id: 'p1', entryId: 's1', type: 'dep-effect', start: 1, end: 3, params: { strength: 0.5 } },
      ])
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      runtime.disable('dep-plugin')
      expect(pictureEffectRegistry.has('dep-effect')).toBe(false)
    })

    it('refuses a file needing a plugin this build does not have, by name', async () => {
      const { runtime } = fixtureRuntime()
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(
        user,
        await gzipJson({
          format: 'browser-video-editor-project',
          schemaVersion: 6,
          plugins: ['from-the-future'],
          clips: [],
          timeline: { entries: [], transitions: [], zooms: [] },
        }),
      )
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('"from-the-future"')
      expect(alert).toHaveTextContent('newer version')
      expect(onProjectReplaced).not.toHaveBeenCalled()
    })

    it('a plugin that fails to enable on accept refuses the open with the reason', async () => {
      const { runtime } = fixtureRuntime({
        load: () => Promise.reject(new Error('chunk unreachable')),
      })
      const { port } = stubPort()
      const onProjectReplaced = vi.fn()
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          plugins={runtime}
        />,
      )
      await uploadProjectFile(user, await pluginDependentFile())
      await screen.findByRole('dialog', { name: 'Enable plugins to open?' })
      await user.click(screen.getByRole('button', { name: 'Enable and open' }))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('could not be enabled')
      expect(alert).toHaveTextContent('chunk unreachable')
      expect(onProjectReplaced).not.toHaveBeenCalled()
    })
  })

  /**
   * Save after Open (#1074, from #1071): opening a project establishes
   * where Save writes, so the customer's open → edit → Save rewrites the
   * opened file instead of asking where to save.
   */
  describe('Save after Open writes back to the opened file (#1074)', () => {
    /** A destination that records its writes, as an opened file's would. */
    function openedDestination(name = 'trip.bvep', prepare?: () => Promise<void>) {
      const writes: Uint8Array<ArrayBuffer>[] = []
      const destination: SaveDestination = {
        name,
        opened: true,
        ...(prepare === undefined ? {} : { prepare: vi.fn(prepare) }),
        write: vi.fn((bytes: Uint8Array<ArrayBuffer>) => {
          writes.push(bytes)
          return Promise.resolve()
        }),
      }
      return { destination, writes }
    }

    /** A File System Access port whose open picker yields `bytes` as trip.bvep. */
    function openPickerPort(bytes: Uint8Array, opened: SaveDestination) {
      const saved = stubPort()
      const pickProjectFile = vi.fn(() =>
        Promise.resolve({
          kind: 'picked' as const,
          file: new File([bytes as unknown as BlobPart], opened.name, { type: 'application/gzip' }),
          destination: opened,
        }),
      )
      const port: SavePort = { ...saved.port, pickProjectFile }
      return { ...saved, port, pickProjectFile }
    }

    const embeddedMedia = new Map<string, ClipMedia>([
      ['c1', { bytes: asciiBytes('embedded-bytes'), mimeType: 'video/mp4' }],
    ])

    const renderControls = (port: SavePort, extra: { onSaved?: () => void } = {}) => {
      const onProjectReplaced = vi.fn()
      const onSaved = extra.onSaved ?? vi.fn()
      const user = userEvent.setup()
      const view = render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={onSaved}
          onProjectReplaced={onProjectReplaced}
          port={port}
          createMediaUrl={() => 'blob:restored-c1'}
          fetchClipMedia={stubClipMedia}
        />,
      )
      return { user, onProjectReplaced, onSaved, view }
    }

    it('an embedded file opened through the open picker is rewritten in place by Save: no picker, no mode dialog', async () => {
      const opened = openedDestination('trip.bvep', () => Promise.resolve())
      const { port, pickDestination, pickProjectFile } = openPickerPort(
        await serializeProject(library, timeline, embeddedMedia),
        opened.destination,
      )
      const { user, onProjectReplaced, onSaved } = renderControls(port)

      await chooseFromFileMenu('Open Project…', user)
      expect(pickProjectFile).toHaveBeenCalledOnce()
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())

      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await screen.findByText('Saved as trip.bvep')
      expect(pickDestination).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      // Write permission is asked for before anything else happens (#1074).
      expect(opened.destination.prepare).toHaveBeenCalledOnce()
      expect(opened.writes).toHaveLength(1)
      expect(onSaved).toHaveBeenCalledOnce()
      // The opened file's own mode: embedded in, embedded out.
      const saved = await deserializeProject(opened.writes[0])
      expect(saved.ok).toBe(true)
      if (saved.ok) expect(saved.media?.has('c1')).toBe(true)

      // Ctrl+S goes to the same file.
      await user.keyboard('{Control>}s{/Control}')
      await waitFor(() => expect(opened.writes).toHaveLength(2))
      expect(pickDestination).not.toHaveBeenCalled()
    })

    it('a references file opened through the picker and re-linked re-saves references to the opened file', async () => {
      const opened = openedDestination()
      const { port, pickDestination } = openPickerPort(
        await serializeProject(library, timeline),
        opened.destination,
      )
      const probeMedia = vi.fn((file: File) =>
        Promise.resolve({ duration: 10, url: `blob:probe/${file.name}`, kind: 'video' as const }),
      )
      URL.revokeObjectURL = vi.fn()
      const user = userEvent.setup()
      const onProjectReplaced = vi.fn()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty={false}
          onSaved={vi.fn()}
          onProjectReplaced={onProjectReplaced}
          port={port}
          probeMedia={probeMedia}
        />,
      )

      await chooseFromFileMenu('Open Project…', user)
      await screen.findByRole('dialog', { name: 'Open trip.bvep' })
      await user.upload(
        screen.getByTestId('relink-file-input'),
        new File(['x'], 'holiday.mp4', { type: 'video/mp4' }),
      )
      const open = screen.getByRole('button', { name: 'Open project' })
      await waitFor(() => expect(open).toBeEnabled())
      await user.click(open)
      expect(onProjectReplaced).toHaveBeenCalledOnce()

      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await waitFor(() => expect(opened.writes).toHaveLength(1))
      expect(pickDestination).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      const saved = await deserializeProject(opened.writes[0])
      expect(saved.ok).toBe(true)
      if (saved.ok) expect(saved.media).toBeUndefined()
    })

    it('a refused write permission falls back to the save picker, suggesting the opened name', async () => {
      const opened = openedDestination('trip.bvep', () =>
        Promise.reject(new Error('permission to save changes to "trip.bvep" was not given')),
      )
      const { port, pickDestination, writes } = openPickerPort(
        await serializeProject(library, timeline, embeddedMedia),
        opened.destination,
      )
      const { user, onProjectReplaced } = renderControls(port)
      await chooseFromFileMenu('Open Project…', user)
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())

      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await screen.findByText('Saved as picked.bvep')
      expect(pickDestination).toHaveBeenCalledExactlyOnceWith('trip.bvep')
      expect(opened.writes).toHaveLength(0)
      expect(writes).toHaveLength(1)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('a failed write to the opened file falls back to the picker, and cancelling it leaves the project unsaved', async () => {
      const opened = openedDestination()
      opened.destination.write = vi.fn(() => Promise.reject(new Error('the file is locked')))
      const saved = stubPort()
      saved.pickDestination.mockImplementation(() =>
        Promise.resolve({ kind: 'canceled' } as never),
      )
      const port: SavePort = {
        ...saved.port,
        pickProjectFile: () =>
          serializeProject(library, timeline, embeddedMedia).then((bytes) => ({
            kind: 'picked' as const,
            file: new File([bytes as unknown as BlobPart], 'trip.bvep'),
            destination: opened.destination,
          })),
      }
      const onSaved = vi.fn()
      const { user, onProjectReplaced } = renderControls(port, { onSaved })
      await chooseFromFileMenu('Open Project…', user)
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())

      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await waitFor(() => expect(saved.pickDestination).toHaveBeenCalledExactlyOnceWith('trip.bvep'))
      // Cancelled: nothing saved, no error, the unsaved state stands.
      await waitFor(() => expect(screen.queryByText('Saving…')).not.toBeInTheDocument())
      expect(onSaved).not.toHaveBeenCalled()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText(/^Saved as/)).not.toBeInTheDocument()
    })

    it('a file opened through the input, on the download path, saves as a download under its own name', async () => {
      const { port: base, pickDestination } = stubPort()
      const opened = openedDestination('trip.bvep')
      const destinationForOpenedName = vi.fn(() => opened.destination)
      const port: SavePort = { ...base, kind: 'download', destinationForOpenedName }
      const { user, onProjectReplaced } = renderControls(port)

      await uploadProjectFile(user, await serializeProject(library, timeline, embeddedMedia))
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())
      expect(destinationForOpenedName).toHaveBeenCalledExactlyOnceWith('trip.bvep')

      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await screen.findByText('Saved as trip.bvep')
      expect(opened.writes).toHaveLength(1)
      expect(pickDestination).not.toHaveBeenCalled()
    })

    it('a file opened through the input with no way to write it back asks on Save, suggesting its name', async () => {
      const { port, pickDestination, writes } = stubPort()
      const { user, onProjectReplaced } = renderControls(port)
      await uploadProjectFile(user, await serializeProject(library, timeline, embeddedMedia))
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())

      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await screen.findByText('Saved as picked.bvep')
      expect(pickDestination).toHaveBeenCalledExactlyOnceWith('trip.bvep')
      expect(writes).toHaveLength(1)
    })

    it('Save As… after Open still asks for the mode and the place, and later saves go there', async () => {
      const opened = openedDestination()
      const { port, pickDestination, writes } = openPickerPort(
        await serializeProject(library, timeline, embeddedMedia),
        opened.destination,
      )
      const { user, onProjectReplaced } = renderControls(port)
      await chooseFromFileMenu('Open Project…', user)
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())

      await chooseFromFileMenu('Save As…', user)
      await confirmSaveDialog(user)
      await screen.findByText('Saved as picked.bvep')
      expect(pickDestination).toHaveBeenCalledExactlyOnceWith('trip.bvep')

      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await waitFor(() => expect(writes).toHaveLength(2))
      expect(opened.writes).toHaveLength(0)
      expect(pickDestination).toHaveBeenCalledOnce()
    })

    it('New Project after Open drops the opened file: its first Save asks again', async () => {
      const opened = openedDestination()
      const { port, pickDestination } = openPickerPort(
        await serializeProject(library, timeline, embeddedMedia),
        opened.destination,
      )
      const { user, onProjectReplaced } = renderControls(port)
      await chooseFromFileMenu('Open Project…', user)
      await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())
      await chooseFromFileMenu('New Project', user)
      expect(onProjectReplaced).toHaveBeenCalledTimes(2)

      await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
      await confirmSaveDialog(user)
      await screen.findByText('Saved as picked.bvep')
      expect(pickDestination).toHaveBeenCalledExactlyOnceWith('project.bvep')
      expect(opened.writes).toHaveLength(0)
    })

    it('Open Project… over unsaved changes asks first, then shows the open picker', async () => {
      const opened = openedDestination()
      const { port, pickProjectFile } = openPickerPort(
        await serializeProject(library, timeline, embeddedMedia),
        opened.destination,
      )
      const user = userEvent.setup()
      render(
        <ProjectControls
          library={library}
          timeline={timeline}
          dirty
          onSaved={vi.fn()}
          onProjectReplaced={vi.fn()}
          port={port}
          createMediaUrl={() => 'blob:restored-c1'}
        />,
      )
      await chooseFromFileMenu('Open Project…', user)
      expect(pickProjectFile).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Discard and open' }))
      expect(pickProjectFile).toHaveBeenCalledOnce()
    })
  })
})

/**
 * The header's File ▾ (#415, from the approved redesign #401 / feedback
 * #395). What each item *does* is covered by the tests above, which now
 * reach it through the menu; these cover the menu itself — that it offers
 * the right items, that Export ▸ is built from the format registry, and that
 * the buttons it replaced are gone.
 */
describe('the header File menu (#415)', () => {
  const openFileMenu = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'File' }))
    return screen.getByRole('menu', { name: 'File menu' })
  }

  it('offers every former header action, in the approved order, with Save’s shortcut shown', async () => {
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty={false}
        onSaved={vi.fn()}
        settings={DEFAULT_SETTINGS}
        onSetSettings={vi.fn()}
        isTypeSupported={() => true}
      />,
    )
    const menu = await openFileMenu()
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual([
      'New Project',
      'Open Project…',
      'SaveCtrl+S',
      'Save As…',
      'Export▸',
      'Plugins…',
      'Settings…',
    ])
    // The shortcut is visual only: the item is still found by its label.
    expect(within(menu).getByRole('menuitem', { name: 'Save' })).toBeInTheDocument()
  })

  it('no longer renders the buttons those items replaced, and keeps Save and Export as buttons', () => {
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty={false}
        onSaved={vi.fn()}
        settings={DEFAULT_SETTINGS}
        onSetSettings={vi.fn()}
      />,
    )
    for (const gone of ['New Project', 'Open Project…', 'Save As…', 'Plugins…', 'Settings']) {
      expect(screen.queryByRole('button', { name: gone })).toBeNull()
    }
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export Project…' })).toBeInTheDocument()
  })

  it('shows the unsaved dot on the compact Save, in its accessible name', () => {
    const { rerender } = render(
      <ProjectControls library={library} timeline={timeline} dirty={false} onSaved={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    rerender(
      <ProjectControls library={library} timeline={timeline} dirty onSaved={vi.fn()} />,
    )
    // The ● alone would be colour-only, so the state lives in the name.
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()
  })

  it('renders Help ▾ only with both help callbacks, and then with both items (#478)', async () => {
    const { rerender } = render(
      <ProjectControls library={library} timeline={timeline} dirty={false} onSaved={vi.fn()} />,
    )
    expect(screen.queryByRole('button', { name: 'Help' })).toBeNull()

    const onOpenGuide = vi.fn()
    const onOpenShortcutHelp = vi.fn()
    rerender(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty={false}
        onSaved={vi.fn()}
        onOpenGuide={onOpenGuide}
        onOpenShortcutHelp={onOpenShortcutHelp}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Help' }))
    const menu = screen.getByRole('menu', { name: 'Help menu' })
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['User Guide…F1', 'Keyboard shortcuts…?'])
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'User Guide…' }))
    expect(onOpenGuide).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Help' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Keyboard shortcuts…' }))
    expect(onOpenShortcutHelp).toHaveBeenCalledTimes(1)
  })

  it('offers Settings… only with both halves of the settings wiring, as the gear did', async () => {
    render(
      <ProjectControls library={library} timeline={timeline} dirty={false} onSaved={vi.fn()} />,
    )
    const menu = await openFileMenu()
    expect(within(menu).queryByRole('menuitem', { name: 'Settings…' })).toBeNull()
    expect(within(menu).getByRole('menuitem', { name: 'Plugins…' })).toBeInTheDocument()
  })

  it('builds Export ▸ from the recordable formats, and a pick opens the modal on it', async () => {
    render(
      <ProjectControls
        library={library}
        timeline={timeline}
        dirty={false}
        onSaved={vi.fn()}
        isTypeSupported={() => true}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'File' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Export' }))
    const submenu = screen.getByRole('menu', { name: 'Export' })
    const formats = within(submenu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent)
    expect(formats).toContain('MP4')
    expect(formats).toContain('WebM')

    await userEvent.click(within(submenu).getByRole('menuitem', { name: 'MP4' }))
    // The same modal the Export Project… button opens, with that format
    // preselected — every other option there is untouched.
    const dialog = await screen.findByRole('dialog', { name: /export/i })
    expect(within(dialog).getByRole('radio', { name: 'MP4' })).toBeChecked()
    expect(within(dialog).getByRole('radio', { name: 'WebM' })).not.toBeChecked()
  })

  it('disables Export ▸ when there is nothing to export, like the Export button', async () => {
    render(
      <ProjectControls
        library={library}
        timeline={{ entries: [], transitions: [], zooms: [] }}
        dirty={false}
        onSaved={vi.fn()}
        isTypeSupported={() => true}
      />,
    )
    const menu = await openFileMenu()
    expect(within(menu).getByRole('menuitem', { name: 'Export' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Export Project…' })).toBeDisabled()
  })
})

describe('the name Save and Save As… suggest (#1257)', () => {
  const titled: TimelineState = { ...timeline, title: 'Hawaii Vacation 2025' }
  /** An embedded file opens with no re-link step. */
  const embedded = new Map<string, ClipMedia>([['c1', { bytes: asciiBytes('embedded-bytes'), mimeType: 'video/mp4' }]])

  /** Renders with the given title; `null` renders the project untitled. */
  const renderTitled = (port: SavePort, title: string | null = 'Hawaii Vacation 2025', dirty = true) => {
    const user = userEvent.setup()
    const onProjectReplaced = vi.fn()
    render(
      <ProjectControls
        library={library}
        timeline={title === null ? timeline : { ...timeline, title }}
        dirty={dirty}
        onSaved={vi.fn()}
        onProjectReplaced={onProjectReplaced}
        port={port}
        createMediaUrl={() => 'blob:restored-c1'}
        fetchClipMedia={stubClipMedia}
      />,
    )
    return { user, onProjectReplaced }
  }

  it("the first Save of a titled project suggests the title's file name", async () => {
    const { port, pickDestination } = stubPort()
    const { user } = renderTitled(port)
    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    await confirmSaveDialog(user)
    await waitFor(() => expect(pickDestination).toHaveBeenCalledExactlyOnceWith('Hawaii Vacation 2025.bvep'))
  })

  it('Save As… suggests the title even after the project was saved under another name', async () => {
    const { port, pickDestination, writes } = stubPort('picked.bvep')
    const { user } = renderTitled(port)
    await chooseFromFileMenu('Save As…', user)
    await confirmSaveDialog(user)
    await waitFor(() => expect(writes).toHaveLength(1))
    await chooseFromFileMenu('Save As…', user)
    await confirmSaveDialog(user)
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(pickDestination.mock.calls).toEqual([['Hawaii Vacation 2025.bvep'], ['Hawaii Vacation 2025.bvep']])
  })

  it('leaves out of the title the characters no file system accepts', async () => {
    const { port, pickDestination } = stubPort()
    const { user } = renderTitled(port, 'Trip: Maui / Oahu?')
    await chooseFromFileMenu('Save As…', user)
    await confirmSaveDialog(user)
    await waitFor(() => expect(pickDestination).toHaveBeenCalledExactlyOnceWith('Trip Maui Oahu.bvep'))
  })

  it('suggests project.bvep, as before, with no title or a title the helper leaves nothing of', async () => {
    const untitled = stubPort()
    let { user } = renderTitled(untitled.port, null)
    await chooseFromFileMenu('Save As…', user)
    await confirmSaveDialog(user)
    await waitFor(() => expect(untitled.pickDestination).toHaveBeenCalledExactlyOnceWith('project.bvep'))
    cleanup()

    const stripped = stubPort()
    ;({ user } = renderTitled(stripped.port, '???'))
    await chooseFromFileMenu('Save As…', user)
    await confirmSaveDialog(user)
    await waitFor(() => expect(stripped.pickDestination).toHaveBeenCalledExactlyOnceWith('project.bvep'))
  })

  it("a project opened from a file keeps that file's name for Save; Save As… suggests the title", async () => {
    // A port with no way to write the opened file back, so Save has to ask
    // (#1074): it suggests the opened file's own name, not the title.
    const { port, pickDestination, writes } = stubPort()
    // Clean, so opening a file asks nothing first.
    const { user, onProjectReplaced } = renderTitled(port, 'Hawaii Vacation 2025', false)
    await user.upload(
      screen.getByTestId('project-file-input'),
      new File([(await serializeProject(library, titled, embedded)) as unknown as BlobPart], 'trip.bvep', {
        type: 'application/gzip',
      }),
    )
    await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledOnce())

    await user.click(screen.getByRole('button', { name: /^Save(?! As)/ }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(pickDestination).toHaveBeenLastCalledWith('trip.bvep')

    await chooseFromFileMenu('Save As…', user)
    await confirmSaveDialog(user)
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(pickDestination).toHaveBeenLastCalledWith('Hawaii Vacation 2025.bvep')
  })
})

describe('crash-safe autosave (#194)', () => {
  /** In-memory AutosaveStore; the IndexedDB one runs only in e2e. */
  function fakeAutosaveStore() {
    const state = {
      structure: null as Uint8Array<ArrayBuffer> | null,
      saved: null as boolean | null,
      media: new Map<string, Blob>(),
      failMediaWrites: false,
      cleared: 0,
    }
    const store = {
      writeStructure: (bytes: Uint8Array<ArrayBuffer>, saved: boolean) => {
        state.structure = bytes
        state.saved = saved
        return Promise.resolve()
      },
      readStructure: () => Promise.resolve(state.structure),
      readSaved: () => Promise.resolve(state.saved),
      writeMedia: (clipId: string, blob: Blob) => {
        if (state.failMediaWrites) return Promise.reject(new Error('quota'))
        state.media.set(clipId, blob)
        return Promise.resolve()
      },
      listMediaIds: () => Promise.resolve([...state.media.keys()]),
      readAllMedia: () => Promise.resolve(new Map(state.media)),
      deleteMedia: (ids: readonly string[]) => {
        for (const id of ids) state.media.delete(id)
        return Promise.resolve()
      },
      clear: () => {
        state.cleared += 1
        state.structure = null
        state.saved = null
        state.media.clear()
        return Promise.resolve()
      },
    }
    return { store, state }
  }

  const renderWithAutosave = (
    store: ReturnType<typeof fakeAutosaveStore>['store'],
    overrides: Partial<Parameters<typeof ProjectControls>[0]> = {},
  ) => {
    const onProjectReplaced = vi.fn()
    render(
      <ProjectControls
        library={overrides.library ?? library}
        timeline={overrides.timeline ?? timeline}
        dirty={false}
        onSaved={() => {}}
        onProjectReplaced={onProjectReplaced}
        port={stubPort().port}
        fetchClipMedia={stubClipMedia}
        createMediaUrl={(_blob: Blob) => 'blob:restored-c1'}
        autosave={store}
        autosaveDebounceMs={1}
        {...overrides}
      />,
    )
    return { onProjectReplaced }
  }

  it('snapshots the session: structure round-trips and each blob is stored', async () => {
    const { store, state } = fakeAutosaveStore()
    renderWithAutosave(store)

    await waitFor(() => expect(state.structure).not.toBeNull())
    await waitFor(() => expect([...state.media.keys()]).toEqual(['c1']))
    // The structure is a real project file: the same deserializer opens it.
    const result = await deserializeProject(state.structure as Uint8Array<ArrayBuffer>)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips.map((clip) => clip.id)).toEqual(['c1'])
      expect(result.project.timeline.entries.map((entry) => entry.id)).toEqual(['e1'])
    }
    // The stored blob carries the clip's bytes (from the fetch stub).
    expect(await state.media.get('c1')?.text()).toBe('media:c1')
  })

  it('offers restore on startup and restores fully linked when every blob survived', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    state.media.set('c1', new Blob([asciiBytes('media:c1')], { type: 'video/mp4' }))
    const user = userEvent.setup()
    const { onProjectReplaced } = renderWithAutosave(store, {
      library: { clips: [], failures: [] },
      timeline: { entries: [], transitions: [], zooms: [] },
    })

    await user.click(await screen.findByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledTimes(1))
    const restored = onProjectReplaced.mock.calls[0][0]
    // The media library came back with a fresh object URL — no re-picking.
    expect(restored.clips).toEqual([
      { id: 'c1', name: 'holiday.mp4', duration: 10, url: 'blob:restored-c1', kind: 'video' },
    ])
    expect(restored.timeline.entries.map((entry: { id: string }) => entry.id)).toEqual(['e1'])
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
  })

  /**
   * The session-restore setting (#286). The three modes share one fixture: a
   * snapshot that deserializes, with every blob present. The 'ask' case is
   * the test above — it renders with no settings prop at all, which is the
   * default — so these two are read against it: same snapshot, different
   * mode, different outcome.
   */
  const restorableSnapshot = async (store: ReturnType<typeof fakeAutosaveStore>['store'], state: ReturnType<typeof fakeAutosaveStore>['state']) => {
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    state.media.set('c1', new Blob([asciiBytes('media:c1')], { type: 'video/mp4' }))
    return store
  }

  const emptyProject = {
    library: { clips: [], failures: [] },
    timeline: { entries: [], transitions: [], zooms: [] },
  }

  it('restores without asking when the setting says always (#286)', async () => {
    const { store, state } = fakeAutosaveStore()
    await restorableSnapshot(store, state)
    const { onProjectReplaced } = renderWithAutosave(store, {
      ...emptyProject,
      settings: { ...DEFAULT_SETTINGS, sessionRestore: 'always' },
      onSetSettings: () => {},
    })

    // No click: the same restore the button runs, started for the user.
    await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledTimes(1))
    expect(onProjectReplaced.mock.calls[0][0].timeline.entries.map((e: { id: string }) => e.id)).toEqual(['e1'])
    // The bar never appeared, so this is not "the offer, auto-clicked".
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
  })

  it('never offers, and lets autosave take over, when the setting says never (#286)', async () => {
    const { store, state } = fakeAutosaveStore()
    await restorableSnapshot(store, state)
    const stored = state.structure
    const { onProjectReplaced } = renderWithAutosave(store, {
      settings: { ...DEFAULT_SETTINGS, sessionRestore: 'never' },
      onSetSettings: () => {},
    })

    // The autosave gate opens straight away: the autosaver writes this
    // session over the old snapshot, which is what "autosave still writes,
    // only the offer changes" means.
    await waitFor(() => expect(state.structure).not.toBe(stored))
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
    expect(onProjectReplaced).not.toHaveBeenCalled()
    // Declining the offer clears the snapshot (#194/#240); this is not that
    // path, and must not clear anything.
    expect(state.cleared).toBe(0)
  })

  it('with always, a snapshot missing media shows the bar, and the re-link dialog waits for Restore (#1251)', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    // No media blobs stored — the structure-only degrade.
    const user = userEvent.setup()
    const { onProjectReplaced } = renderWithAutosave(store, {
      ...emptyProject,
      settings: { ...DEFAULT_SETTINGS, sessionRestore: 'always' },
      onSetSettings: () => {},
    })

    // The offer, not the dialog: nothing asks for files unasked.
    expect(await screen.findByRole('button', { name: 'Restore' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Open the autosaved session' })).toBeNull()
    expect(onProjectReplaced).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Restore' }))
    await screen.findByRole('dialog', { name: 'Open the autosaved session' })
  })

  it('with always, a snapshot missing media can still be discarded from the bar (#1251)', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    const user = userEvent.setup()
    renderWithAutosave(store, {
      ...emptyProject,
      settings: { ...DEFAULT_SETTINGS, sessionRestore: 'always' },
      onSetSettings: () => {},
    })

    await user.click(await screen.findByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(state.cleared).toBeGreaterThan(0))
    expect(screen.queryByRole('dialog', { name: 'Open the autosaved session' })).toBeNull()
  })

  it('restoring never-saved work reports it unsaved, so the indicator survives (#288)', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    state.saved = false
    state.media.set('c1', new Blob([asciiBytes('media:c1')], { type: 'video/mp4' }))
    const user = userEvent.setup()
    const { onProjectReplaced } = renderWithAutosave(store, {
      library: { clips: [], failures: [] },
      timeline: { entries: [], transitions: [], zooms: [] },
    })

    await user.click(await screen.findByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledTimes(1))
    expect(onProjectReplaced.mock.calls[0][1]).toEqual({ unsaved: true })
  })

  it('restoring a snapshot of saved work starts clean (#288)', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    state.saved = true
    state.media.set('c1', new Blob([asciiBytes('media:c1')], { type: 'video/mp4' }))
    const user = userEvent.setup()
    const { onProjectReplaced } = renderWithAutosave(store, {
      library: { clips: [], failures: [] },
      timeline: { entries: [], transitions: [], zooms: [] },
    })

    await user.click(await screen.findByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledTimes(1))
    expect(onProjectReplaced.mock.calls[0][1]).toEqual({ unsaved: false })
  })

  it('a snapshot with no saved marker (pre-#288) restores as unsaved', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    // state.saved stays null — a snapshot written before the marker existed.
    state.media.set('c1', new Blob([asciiBytes('media:c1')], { type: 'video/mp4' }))
    const user = userEvent.setup()
    const { onProjectReplaced } = renderWithAutosave(store, {
      library: { clips: [], failures: [] },
      timeline: { entries: [], transitions: [], zooms: [] },
    })

    await user.click(await screen.findByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledTimes(1))
    expect(onProjectReplaced.mock.calls[0][1]).toEqual({ unsaved: true })
  })

  it('the snapshot marker mirrors the dirty prop (#288)', async () => {
    const clean = fakeAutosaveStore()
    renderWithAutosave(clean.store) // dirty: false
    await waitFor(() => expect(clean.state.structure).not.toBeNull())
    expect(clean.state.saved).toBe(true)

    cleanup()
    const edited = fakeAutosaveStore()
    renderWithAutosave(edited.store, { dirty: true })
    await waitFor(() => expect(edited.state.structure).not.toBeNull())
    expect(edited.state.saved).toBe(false)
  })

  it('New Project replaces clean — never marked unsaved (#288)', async () => {
    const { store } = fakeAutosaveStore()
    const user = userEvent.setup()
    const { onProjectReplaced } = renderWithAutosave(store)
    await chooseFromFileMenu('New Project', user)
    await waitFor(() => expect(onProjectReplaced).toHaveBeenCalledTimes(1))
    expect(onProjectReplaced.mock.calls[0][1]).toEqual({ unsaved: false })
  })

  it('routes a structure-only snapshot through the existing re-link dialog', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    // No media blobs stored — the quota degrade case.
    const user = userEvent.setup()
    renderWithAutosave(store, {
      library: { clips: [], failures: [] },
      timeline: { entries: [], transitions: [], zooms: [] },
    })

    await user.click(await screen.findByRole('button', { name: 'Restore' }))
    await screen.findByRole('dialog', { name: 'Open the autosaved session' })

    // Canceling the re-link puts the offer back — the snapshot is not lost.
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByRole('button', { name: 'Restore' })).toBeInTheDocument()
  })

  it('discarding the offer clears the snapshot', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    const user = userEvent.setup()
    renderWithAutosave(store, {
      library: { clips: [], failures: [] },
      timeline: { entries: [], transitions: [], zooms: [] },
    })

    await user.click(await screen.findByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(state.cleared).toBeGreaterThan(0))
    expect(state.structure).toBeNull()
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
  })

  it('keeps the offer up, buttons disabled, until the discard clear commits (#240)', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    // A clear whose commit the test controls — the IndexedDB delete a
    // reload used to race.
    let commitClear!: () => void
    const baseClear = store.clear
    store.clear = () =>
      new Promise<void>((resolve) => {
        commitClear = () => {
          void baseClear()
          resolve()
        }
      })
    const user = userEvent.setup()
    renderWithAutosave(store, {
      library: { clips: [], failures: [] },
      timeline: { entries: [], transitions: [], zooms: [] },
    })

    const discard = await screen.findByRole('button', { name: 'Discard' })
    await user.click(discard)
    // Mid-clear: the offer is still up — dismissal must be the signal that
    // the delete committed — and neither button can act again.
    expect(discard).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled()
    expect(state.cleared).toBe(0)

    commitClear()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull())
    expect(state.cleared).toBe(1)
    expect(state.structure).toBeNull()
  })

  it('a failed discard clear still dismisses the offer and activates autosave (#240)', async () => {
    const { store, state } = fakeAutosaveStore()
    const { serializeProject } = await import('../lib/projectFile')
    state.structure = await serializeProject(library, timeline)
    store.clear = () => Promise.reject(new Error('storage gone'))
    const user = userEvent.setup()
    renderWithAutosave(store, {
      library: { clips: [], failures: [] },
      timeline: { entries: [], transitions: [], zooms: [] },
    })

    await user.click(await screen.findByRole('button', { name: 'Discard' }))
    // Storage trouble must never trap the user in the offer.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull())
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
  })

  it('degrades to structure-only on a failed blob write and says so unobtrusively', async () => {
    const { store, state } = fakeAutosaveStore()
    state.failMediaWrites = true
    renderWithAutosave(store)

    await waitFor(() => expect(state.structure).not.toBeNull())
    expect(
      await screen.findByText(/only the project structure is being kept/),
    ).toBeInTheDocument()
    expect(state.media.size).toBe(0)
  })

  it('a corrupt snapshot is cleared without an offer, and autosave proceeds', async () => {
    const { store, state } = fakeAutosaveStore()
    state.structure = asciiBytes('not a project file')
    renderWithAutosave(store)

    // No offer; the bad snapshot was replaced by a snapshot of the live state.
    await waitFor(() => expect(state.cleared).toBeGreaterThan(0), { timeout: 3000 })
    await waitFor(
      async () => {
        const structure = state.structure
        // Between the clear and the autosaver's first pass the structure is
        // null; deserializing must wait for real bytes.
        expect(structure).not.toBeNull()
        const result = await deserializeProject(structure as Uint8Array<ArrayBuffer>)
        expect(result.ok).toBe(true)
      },
      { timeout: 3000 },
    )
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
  })
})

