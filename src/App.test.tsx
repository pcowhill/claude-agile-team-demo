import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { deserializeProject } from './lib/projectFile'
import type { SaveDestination, SavePort } from './lib/saveProject'
import { chooseClipAction } from './test/clipMenu'
import { chooseFromFileMenu } from './test/fileMenu'
import { openPicture } from './test/pictureDisclosure'
import { LIST_LAYOUT_JSON, LIST_LAYOUT_KEY } from './test/listLayout'
import {
  COPY_SETTINGS,
  DUPLICATE,
  PASTE_SETTINGS,
  PROPERTIES,
  chooseRowAction,
} from './test/timelineRowMenu'
import { ADD_SHAPES, ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './test/timelineMenu'

/** Confirms the first-save mode dialog (#98), choosing references-only —
 * these tests exercise dirty tracking and open/re-link, not embedding, and
 * jsdom cannot fetch the object URLs an embedded save reads. */
async function saveAsReferences(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await screen.findByRole('dialog', { name: 'Save project' })
  await user.click(within(dialog).getByRole('radio', { name: 'Store references only' }))
  await user.click(within(dialog).getByRole('button', { name: 'Save…' }))
}

describe('App shell', () => {
  it('renders the application title', () => {
    render(<App />)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Browser Video Editor' }),
    ).toBeInTheDocument()
  })

  it('renders the three editor regions the MVP will fill in', () => {
    render(<App />)
    expect(screen.getByRole('region', { name: 'Media library' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Preview' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Timeline List' })).toBeInTheDocument()
  })
})

describe('unsaved-changes tracking (#76)', () => {
  function stubPort() {
    const writes: Uint8Array<ArrayBuffer>[] = []
    const destination: SaveDestination = {
      name: 'project.bvep',
      write: (bytes: Uint8Array<ArrayBuffer>) => {
        writes.push(bytes)
        return Promise.resolve()
      },
    }
    const port: SavePort = {
      kind: 'file-system-access',
      pickDestination: vi.fn(() => Promise.resolve({ kind: 'picked' as const, destination })),
    }
    return { port, writes }
  }

  const probeMedia = (file: File) =>
    Promise.resolve({ duration: 5, url: `blob:probe/${file.name}`, kind: 'video' as const })

  it('starts clean, dirties on edits, and clears on each save', async () => {
    const { port, writes } = stubPort()
    const user = userEvent.setup()
    render(<App probeMedia={probeMedia} savePort={port} />)

    // A fresh, empty session shows no unsaved-changes indicator.
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()

    // The first change — importing a clip — raises it.
    await user.upload(
      screen.getByTestId('clip-file-input'),
      new File(['x'], 'clip.webm', { type: 'video/webm' }),
    )
    await screen.findByRole('button', { name: 'Add clip.webm to timeline' })
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()

    // Further edits keep it raised.
    await user.click(screen.getByRole('button', { name: 'Add clip.webm to timeline' }))
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()

    // A successful save clears it, and the saved file carries the state.
    // The first save asks what the file carries (#98).
    await user.click(screen.getByRole('button', { name: 'Save (unsaved changes)' }))
    await saveAsReferences(user)
    await screen.findByText('Saved as project.bvep')
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(writes).toHaveLength(1)
    const saved = await deserializeProject(writes[0])
    expect(saved.ok).toBe(true)
    if (saved.ok) {
      expect(saved.project.clips.map((clip) => clip.name)).toEqual(['clip.webm'])
      expect(saved.project.timeline.entries).toHaveLength(1)
    }

    // The next edit raises it again; the next save clears it again.
    await user.click(screen.getByRole('button', { name: 'Add clip.webm to timeline' }))
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save (unsaved changes)' }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()

    // Duplicating a row is an ordinary edit (#314): it dirties the project,
    // and the copy is in the next save.
    await chooseRowAction('clip.webm at position 1', DUPLICATE, user)
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save (unsaved changes)' }))
    await waitFor(() => expect(writes).toHaveLength(3))
    const withDuplicate = await deserializeProject(writes[2])
    expect(withDuplicate.ok).toBe(true)
    if (withDuplicate.ok) {
      expect(withDuplicate.project.timeline.entries).toHaveLength(3)
    }

    // Copy settings (#315) is session state, not an edit: the project stays
    // clean. The paste is an ordinary edit: it dirties, and the pasted
    // settings — never the clipboard itself — are in the next save.
    // The grade below sits behind the row's Picture disclosure since #420;
    // reaching it takes one more click and dirties nothing by itself.
    await openPicture('clip.webm at position 1', user)
    const saturation = screen.getByRole('spinbutton', {
      name: 'Saturation of clip.webm at position 1 (percent)',
    })
    fireEvent.change(saturation, { target: { value: '0' } })
    fireEvent.blur(saturation)
    await user.click(screen.getByRole('button', { name: 'Save (unsaved changes)' }))
    await waitFor(() => expect(writes).toHaveLength(4))

    await chooseRowAction('clip.webm at position 1', COPY_SETTINGS, user)
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()

    await chooseRowAction('clip.webm at position 2', PASTE_SETTINGS, user)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Apply' }))
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save (unsaved changes)' }))
    await waitFor(() => expect(writes).toHaveLength(5))
    const withPaste = await deserializeProject(writes[4])
    expect(withPaste.ok).toBe(true)
    if (withPaste.ok) {
      expect(withPaste.project.timeline.entries[1].colorAdjustments).toEqual({ saturation: 0 })
    }
    // The clipboard never reaches a saved file: the bytes carry no trace of
    // the copied-settings session state.
    expect(new TextDecoder().decode(writes[4])).not.toMatch(/clipboard|copiedSettings/i)
  })

  it('Ctrl+S mid-edit saves the committed state and leaves the field alone', async () => {
    const { port, writes } = stubPort()
    const user = userEvent.setup()
    render(<App probeMedia={probeMedia} savePort={port} />)

    await user.upload(
      screen.getByTestId('clip-file-input'),
      new File(['x'], 'clip.webm', { type: 'video/webm' }),
    )
    await user.click(await screen.findByRole('button', { name: 'Add clip.webm to timeline' }))

    // Establish mode and destination first — a first save would surface the
    // mode dialog (#98), and clicking it would blur (commit) the mid-edit
    // field this test needs to stay uncommitted.
    await user.click(screen.getByRole('button', { name: 'Save (unsaved changes)' }))
    await saveAsReferences(user)
    await waitFor(() => expect(writes).toHaveLength(1))

    // Start editing a trim field but do not commit (no blur, no Enter).
    const inField = screen.getByRole('spinbutton', {
      name: 'Trim in point of clip.webm at position 1 in seconds',
    })
    await user.clear(inField)
    await user.type(inField, '3')

    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true })
    let defaultPrevented = false
    act(() => {
      defaultPrevented = !window.dispatchEvent(event)
    })
    expect(defaultPrevented).toBe(true)

    await waitFor(() => expect(writes).toHaveLength(2))
    // The in-progress edit is untouched, and only committed state was saved.
    expect(inField).toHaveValue(3)
    const saved = await deserializeProject(writes[1])
    expect(saved.ok).toBe(true)
    if (saved.ok) expect(saved.project.timeline.entries[0].inPoint).toBe(0)
  })
})

describe('Open and New Project (#77)', () => {
  function stubPort() {
    const writes: Uint8Array<ArrayBuffer>[] = []
    const destination: SaveDestination = {
      name: 'project.bvep',
      write: (bytes: Uint8Array<ArrayBuffer>) => {
        writes.push(bytes)
        return Promise.resolve()
      },
    }
    const port: SavePort = {
      kind: 'file-system-access',
      pickDestination: vi.fn(() => Promise.resolve({ kind: 'picked' as const, destination })),
    }
    return { port, writes }
  }

  const probeMedia = (file: File) =>
    Promise.resolve({ duration: 5, url: `blob:probe/${file.name}`, kind: 'video' as const })

  it('New Project discards the current state after confirmation and starts clean', async () => {
    const revokeSpy = vi.fn()
    URL.revokeObjectURL = revokeSpy
    const { port } = stubPort()
    const user = userEvent.setup()
    render(<App probeMedia={probeMedia} savePort={port} />)

    await user.upload(
      screen.getByTestId('clip-file-input'),
      new File(['x'], 'clip.webm', { type: 'video/webm' }),
    )
    await user.click(await screen.findByRole('button', { name: 'Add clip.webm to timeline' }))
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()

    await chooseFromFileMenu('New Project', user)
    await user.click(screen.getByRole('button', { name: 'Discard and start new' }))

    // Library and timeline are back to the empty startup state, dirty is
    // cleared, and the discarded clip's memory was released.
    expect(screen.getByText(/No clips yet/)).toBeInTheDocument()
    expect(screen.getByText('Add clips to the timeline to preview your edit.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(revokeSpy).toHaveBeenCalledWith('blob:probe/clip.webm')
  })

  it('a saved project reopens through re-linking and starts clean', async () => {
    URL.revokeObjectURL = vi.fn()
    const { port, writes } = stubPort()
    const user = userEvent.setup()
    render(<App probeMedia={probeMedia} savePort={port} />)

    // Build: one clip on the timeline, trimmed to [1, 4].
    await user.upload(
      screen.getByTestId('clip-file-input'),
      new File(['x'], 'clip.webm', { type: 'video/webm' }),
    )
    await user.click(await screen.findByRole('button', { name: 'Add clip.webm to timeline' }))
    const inField = screen.getByRole('spinbutton', {
      name: 'Trim in point of clip.webm at position 1 in seconds',
    })
    await user.clear(inField)
    await user.type(inField, '1')
    await user.tab()
    const outField = screen.getByRole('spinbutton', {
      name: 'Trim out point of clip.webm at position 1 in seconds',
    })
    await user.clear(outField)
    await user.type(outField, '4')
    await user.tab()

    // Save, then wipe with New Project (clean after saving → no guard).
    await chooseFromFileMenu('Save As…', user)
    await saveAsReferences(user)
    await waitFor(() => expect(writes).toHaveLength(1))
    await chooseFromFileMenu('New Project', user)
    expect(screen.getByText(/No clips yet/)).toBeInTheDocument()

    // Open the saved bytes and re-link the media file.
    await user.upload(
      screen.getByTestId('project-file-input'),
      new File([writes[0] as unknown as BlobPart], 'trip.bvep', { type: 'application/gzip' }),
    )
    await screen.findByRole('dialog', { name: 'Open trip.bvep' })
    await user.upload(
      screen.getByTestId('relink-file-input'),
      new File(['x'], 'clip.webm', { type: 'video/webm' }),
    )
    const open = screen.getByRole('button', { name: 'Open project' })
    await waitFor(() => expect(open).toBeEnabled())
    await user.click(open)

    // The editing state is back — library clip, trimmed entry — and clean.
    expect(
      screen.getByRole('button', { name: 'Add clip.webm to timeline' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('spinbutton', {
        name: 'Trim in point of clip.webm at position 1 in seconds',
      }),
    ).toHaveValue(1)
    expect(
      screen.getByRole('spinbutton', {
        name: 'Trim out point of clip.webm at position 1 in seconds',
      }),
    ).toHaveValue(4)
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()

    // The next edit dirties the reopened project again.
    await user.click(screen.getByRole('button', { name: 'Add clip.webm to timeline' }))
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()
  })
})

describe('chapter markers through the app (#487)', () => {
  it('a marker is an edit: it dirties the project, one undo step removes it, redo restores it', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: /^Add$/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Color slate' }))
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', cancelable: true }))
    })
    const field = await screen.findByRole('textbox', { name: /^Name of chapter marker at 0:00/ })
    await user.clear(field)
    await user.type(field, 'Start{Enter}')
    expect(screen.getByRole('button', { name: 'Chapter marker Start at 0:00' })).toBeInTheDocument()

    // Two edits (add, rename): undo twice empties the ticks; redo brings both back.
    const undo = screen.getByRole('button', { name: 'Undo last timeline edit' })
    await user.click(undo)
    expect(screen.getByRole('button', { name: 'Chapter marker Chapter 1 at 0:00' })).toBeInTheDocument()
    await user.click(undo)
    expect(screen.queryByTestId('preview-marker')).toBeNull()
    const redo = screen.getByRole('button', { name: 'Redo timeline edit' })
    await user.click(redo)
    await user.click(redo)
    expect(screen.getByRole('button', { name: 'Chapter marker Start at 0:00' })).toBeInTheDocument()
  })
})

describe('undo and redo wait behind a modal dialog (#559)', () => {
  const chord = (key: string, shiftKey = false) =>
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey, cancelable: true }),
      )
    })

  it('Ctrl+Z and Ctrl+Shift+Z do nothing while a dialog is open, and work again once it closes', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: /^Add$/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Color slate' }))
    const slate = () => screen.queryByRole('list', { name: 'Sequence' })
    expect(slate()).not.toBeNull()

    // The removal confirmation (#178) is a modal like the export dialog —
    // role="dialog" with aria-modal — and the one that opens in jsdom
    // without media. Under it, the undo chord leaves the edit standing:
    // undo would have emptied the sequence.
    await user.click(
      screen.getByRole('button', { name: 'Remove Color slate at position 1 from timeline' }),
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    chord('z')
    expect(slate()).not.toBeNull()
    expect(screen.getByRole('dialog')).toBe(dialog)

    // Closed, the same chord undoes the add, and the redo chord restores it.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    chord('z')
    expect(slate()).toBeNull()
    chord('z', true)
    expect(slate()).not.toBeNull()
  })

  it('redo through Ctrl+Y waits behind a dialog too', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: /^Add$/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Color slate' }))
    // Undo the add through the toolbar, so there is a step to redo, then
    // open a dialog over the empty timeline: the cheat sheet, the one
    // modal that needs no row. Ctrl+Y under it restores nothing.
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(screen.queryByRole('list', { name: 'Sequence' })).toBeNull()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', cancelable: true }))
    })
    const sheet = await screen.findByRole('dialog', { name: /shortcuts/i })
    expect(sheet).toHaveAttribute('aria-modal', 'true')
    chord('y')
    expect(screen.queryByRole('list', { name: 'Sequence' })).toBeNull()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    chord('y')
    expect(screen.getByRole('list', { name: 'Sequence' })).toBeInTheDocument()
  })
})

describe('Q and W trim at the playhead through the app (#710)', () => {
  const probeMedia = (file: File) =>
    Promise.resolve({ duration: 5, url: `blob:probe/${file.name}`, kind: 'video' as const })
  const press = (key: string, init: Partial<KeyboardEventInit> = {}) =>
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true, ...init }))
    })
  const field = (edge: 'in' | 'out') =>
    screen.getByRole('spinbutton', { name: `Trim ${edge} point of clip.webm at position 1 in seconds` })

  async function oneClip(user: ReturnType<typeof userEvent.setup>) {
    render(<App probeMedia={probeMedia} />)
    await user.upload(screen.getByTestId('clip-file-input'), new File(['x'], 'clip.webm', { type: 'video/webm' }))
    await user.click(await screen.findByRole('button', { name: 'Add clip.webm to timeline' }))
    expect(field('in')).toHaveValue(0)
    expect(field('out')).toHaveValue(5)
  }

  it('Q, 1 s in, starts the entry on that frame and leaves it 1 s shorter; one Undo restores it', async () => {
    const user = userEvent.setup()
    await oneClip(user)
    // Shift + → is the 1 s step.
    press('ArrowRight', { shiftKey: true })
    press('q')
    expect(field('in')).toHaveValue(1)
    expect(field('out')).toHaveValue(5)
    expect(screen.getByText('plays 4s of 5s')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(field('in')).toHaveValue(0)
    expect(field('out')).toHaveValue(5)
  })

  it('W, 1 s before the end, ends the entry on that frame; one Undo restores it', async () => {
    const user = userEvent.setup()
    await oneClip(user)
    press('End')
    press('ArrowLeft', { shiftKey: true })
    press('w')
    expect(field('in')).toHaveValue(0)
    expect(field('out')).toHaveValue(4)
    expect(screen.getByText('plays 4s of 5s')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(field('out')).toHaveValue(5)
  })
})

describe('Q lands the playhead on the trimmed entry’s new start (#754)', () => {
  const probeMedia = (file: File) =>
    Promise.resolve({ duration: 5, url: `blob:probe/${file.name}`, kind: 'video' as const })
  const press = (key: string, init: Partial<KeyboardEventInit> = {}) =>
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true, ...init }))
    })
  const playhead = () => Number(screen.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('value'))
  const inOf = (name: string, position: number) =>
    screen.getByRole('spinbutton', { name: `Trim in point of ${name} at position ${position} in seconds` })

  async function clips(user: ReturnType<typeof userEvent.setup>, names: string[]) {
    render(<App probeMedia={probeMedia} />)
    for (const name of names) {
      await user.upload(screen.getByTestId('clip-file-input'), new File(['x'], name, { type: 'video/webm' }))
      await user.click(await screen.findByRole('button', { name: `Add ${name} to timeline` }))
    }
  }

  it('Q 2 s into the first entry trims In to 2 and moves the playhead to 0; Undo leaves it there', async () => {
    const user = userEvent.setup()
    await clips(user, ['clip.webm'])
    press('ArrowRight', { shiftKey: true })
    press('ArrowRight', { shiftKey: true })
    expect(playhead()).toBe(2)
    press('q')
    expect(inOf('clip.webm', 1)).toHaveValue(2)
    // The entry now starts on the frame that was showing, and so does the
    // playhead: sequence 0 is source 2.
    expect(playhead()).toBe(0)
    // Undo restores the trim and, as any undo, leaves the playhead alone.
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(inOf('clip.webm', 1)).toHaveValue(0)
    expect(playhead()).toBe(0)
  })

  it('Q 1 s into a second entry lands on that entry’s start, after the first', async () => {
    const user = userEvent.setup()
    await clips(user, ['a.webm', 'b.webm'])
    // 6 s: 1 s into b.webm, which starts at 5 s.
    for (let i = 0; i < 6; i++) press('ArrowRight', { shiftKey: true })
    expect(playhead()).toBe(6)
    press('q')
    expect(inOf('b.webm', 2)).toHaveValue(1)
    expect(inOf('a.webm', 1)).toHaveValue(0)
    expect(playhead()).toBe(5)
  })

  it('W leaves the playhead where it was: already on the entry’s new end', async () => {
    const user = userEvent.setup()
    await clips(user, ['a.webm', 'b.webm'])
    for (let i = 0; i < 3; i++) press('ArrowRight', { shiftKey: true })
    press('w')
    expect(screen.getByRole('spinbutton', { name: 'Trim out point of a.webm at position 1 in seconds' })).toHaveValue(3)
    expect(playhead()).toBe(3)
  })

  it('an edit after a Q that did nothing does not move the playhead', async () => {
    const user = userEvent.setup()
    await clips(user, ['clip.webm'])
    // At 0 the entry's own edge: Q is inert, so nothing waits to land.
    press('q')
    expect(inOf('clip.webm', 1)).toHaveValue(0)
    press('ArrowRight', { shiftKey: true })
    press('ArrowRight', { shiftKey: true })
    // An ordinary edit through the row's field: the playhead stays at 2.
    await user.clear(screen.getByRole('spinbutton', { name: 'Trim out point of clip.webm at position 1 in seconds' }))
    await user.type(screen.getByRole('spinbutton', { name: 'Trim out point of clip.webm at position 1 in seconds' }), '4.5{Enter}')
    expect(playhead()).toBe(2)
  })
})

describe('a placeholder row while a file imports (#798)', () => {
  type Probed = { duration: number; url: string; kind: 'video' }

  /** A probe whose results the test settles by hand, one per file name. */
  function heldProbe() {
    const pending = new Map<string, { resolve: (value: Probed) => void; reject: (error: Error) => void }>()
    const started: string[] = []
    const probeMedia = vi.fn(
      (file: File) =>
        new Promise<Probed>((resolve, reject) => {
          started.push(file.name)
          pending.set(file.name, { resolve, reject })
        }),
    )
    const resolve = (name: string) =>
      act(async () => {
        pending.get(name)!.resolve({ duration: 5, url: `blob:probe/${name}`, kind: 'video' })
      })
    const reject = (name: string, reason: string) =>
      act(async () => {
        pending.get(name)!.reject(new Error(reason))
      })
    return { probeMedia, started, resolve, reject }
  }

  const upload = (user: ReturnType<typeof userEvent.setup>, names: string[]) =>
    user.upload(
      screen.getByTestId('clip-file-input'),
      names.map((name) => new File(['x'], name, { type: 'video/webm' })),
    )
  const importingList = () => screen.queryByRole('list', { name: 'Importing clips' })
  const clipNames = () =>
    within(screen.getByRole('list', { name: 'Imported clips' }))
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.clip-name')?.textContent)

  it('shows the row, bar and Cancel while the probe is pending, then the clip in its place', async () => {
    const user = userEvent.setup()
    const probe = heldProbe()
    render(<App probeMedia={probe.probeMedia} />)
    await upload(user, ['long.webm'])
    const row = within(importingList()!).getByRole('listitem')
    expect(row).toHaveTextContent('Importing long.webm…')
    expect(within(row).getByRole('progressbar', { name: 'Importing long.webm' })).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Cancel importing long.webm' })).toBeInTheDocument()
    // The empty library's hint would contradict the row beside it.
    expect(screen.queryByText(/No clips yet/)).toBeNull()
    expect(screen.queryByRole('list', { name: 'Imported clips' })).toBeNull()

    await probe.resolve('long.webm')
    expect(importingList()).toBeNull()
    expect(clipNames()).toEqual(['long.webm'])
    expect(screen.getByRole('button', { name: 'Add long.webm to timeline' })).toBeInTheDocument()
  })

  it('a failed probe removes the row and lists the file with its reason', async () => {
    const user = userEvent.setup()
    const probe = heldProbe()
    render(<App probeMedia={probe.probeMedia} />)
    await upload(user, ['broken.webm'])
    expect(importingList()).not.toBeNull()
    await probe.reject('broken.webm', '"broken.webm" is not a video this browser can decode.')
    expect(importingList()).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent(
      '"broken.webm" is not a video this browser can decode.',
    )
    expect(screen.queryByRole('list', { name: 'Imported clips' })).toBeNull()
  })

  it('Cancel removes the row at once; the late result is discarded and its URL revoked', async () => {
    const user = userEvent.setup()
    const probe = heldProbe()
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    try {
      render(<App probeMedia={probe.probeMedia} />)
      await upload(user, ['long.webm'])
      // A placeholder is not project content: the project stays clean.
      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Cancel importing long.webm' }))
      expect(importingList()).toBeNull()
      // The library is empty again, and says so.
      expect(screen.getByText(/No clips yet/)).toBeInTheDocument()

      await probe.resolve('long.webm')
      expect(screen.queryByRole('list', { name: 'Imported clips' })).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(revoke).toHaveBeenCalledWith('blob:probe/long.webm')
      // Nothing was added, so nothing is unsaved.
      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    } finally {
      revoke.mockRestore()
    }
  })

  it('a cancelled file whose probe later fails lists nothing', async () => {
    const user = userEvent.setup()
    const probe = heldProbe()
    render(<App probeMedia={probe.probeMedia} />)
    await upload(user, ['long.webm'])
    await user.click(screen.getByRole('button', { name: 'Cancel importing long.webm' }))
    await probe.reject('long.webm', 'Timed out reading media metadata from "long.webm".')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(importingList()).toBeNull()
  })

  it('several files show a row each at once; cancelling one still waiting skips it and the rest land in order', async () => {
    const user = userEvent.setup()
    const probe = heldProbe()
    render(<App probeMedia={probe.probeMedia} />)
    await upload(user, ['a.webm', 'b.webm', 'c.webm'])
    expect(
      within(importingList()!)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('.import-name')?.textContent),
    ).toEqual(['Importing a.webm…', 'Importing b.webm…', 'Importing c.webm…'])
    // Sequential: only the first file is being read.
    expect(probe.started).toEqual(['a.webm'])

    await user.click(screen.getByRole('button', { name: 'Cancel importing b.webm' }))
    expect(within(importingList()!).getAllByRole('listitem')).toHaveLength(2)

    await probe.resolve('a.webm')
    // b.webm is skipped without ever being read; c.webm is read next.
    expect(probe.started).toEqual(['a.webm', 'c.webm'])
    expect(clipNames()).toEqual(['a.webm'])
    expect(within(importingList()!).getByRole('listitem')).toHaveTextContent('Importing c.webm…')

    await probe.resolve('c.webm')
    expect(importingList()).toBeNull()
    expect(clipNames()).toEqual(['a.webm', 'c.webm'])
  })
})

describe('one selection shared by the Timeline and the Timeline List (#1139)', () => {
  const probeMedia = (file: File) =>
    Promise.resolve({ duration: 5, url: `blob:probe/${file.name}`, kind: 'video' as const })

  /** Two entries of one clip, and the graphical Timeline opened beside the list. */
  async function twoEntries(user: ReturnType<typeof userEvent.setup>) {
    render(<App probeMedia={probeMedia} />)
    await user.upload(screen.getByTestId('clip-file-input'), new File(['x'], 'clip.webm', { type: 'video/webm' }))
    const add = await screen.findByRole('button', { name: 'Add clip.webm to timeline' })
    await user.click(add)
    await user.click(add)
    await user.click(screen.getByRole('button', { name: 'View' }))
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Timeline' }))
  }

  // The Timeline opens as a tab in front of the Timeline List (#1137), so
  // one of the two is behind the other, mounted and hidden. A click goes to
  // the one in front, as a user's would; what each view shows is read
  // from both, the hidden one included.
  const show = (panel: 'Timeline' | 'Timeline List') =>
    userEvent.click(screen.getByRole('tab', { name: panel }))
  /** The Sequence list's own rows, not the lists nested in them. */
  const rows = () => {
    const list = screen.getByRole('list', { name: 'Sequence', hidden: true })
    return Array.from(list.children) as HTMLElement[]
  }
  const rowName = (index: number) => rows()[index].querySelector<HTMLElement>('.timeline-name')!
  const blocks = () =>
    within(screen.getByRole('region', { name: 'Timeline', hidden: true }))
      .getAllByRole('listitem', { hidden: true })
      .filter((item) => item.classList.contains('tt-block'))
  const selectedRows = () => rows().filter((row) => row.getAttribute('aria-current') === 'true')
  const selectedBlocks = () => blocks().filter((block) => block.getAttribute('aria-current') === 'true')

  it("a click on a row's main line selects it in both views, and its controls keep their own clicks", async () => {
    const user = userEvent.setup()
    await twoEntries(user)
    const [first, second] = blocks()
    expect(selectedRows()).toEqual([])

    await show('Timeline List')
    await user.click(rowName(1))
    expect(selectedRows()).toEqual([rows()[1]])
    expect(selectedBlocks()).toEqual([second])
    expect(rows()[1]).toHaveClass('timeline-row-selected')

    // A control on the main line does what it did, and selects nothing:
    // ↓ on the first row moves it, the selection stays on what was second.
    await user.click(screen.getByRole('button', { name: 'Move clip.webm at position 1 down' }))
    expect(selectedBlocks()).toEqual([second])
    expect(selectedRows()).toEqual([rows()[0]])

    // A click on a block selects its element in both views.
    await show('Timeline')
    await user.click(first)
    expect(selectedBlocks()).toEqual([first])
    expect(first).toHaveClass('tt-block-selected')
    expect(selectedRows()).toEqual([rows()[1]])
  })

  it('Undo after a selection change undoes the last edit, and leaves the selection alone', async () => {
    const user = userEvent.setup()
    await twoEntries(user)
    const [first, second] = blocks()
    await show('Timeline List')
    await user.click(rowName(0))
    // The last edit: the first entry moves down.
    await user.click(screen.getByRole('button', { name: 'Move clip.webm at position 1 down' }))
    expect(blocks()).toEqual([second, first])
    // The selection changes, then Undo.
    await user.click(rowName(0))
    expect(selectedBlocks()).toEqual([second])
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    // The move is undone, and the selection is still the one made after it.
    expect(blocks()).toEqual([first, second])
    expect(selectedBlocks()).toEqual([second])
    // And one more Undo takes back the second add, not a selection.
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(rows()).toHaveLength(1)
    expect(selectedRows()).toEqual([])
  })

  it("opening a row's visual editor selects its element, and closing it leaves the selection", async () => {
    const user = userEvent.setup()
    await twoEntries(user)
    await show('Timeline List')
    await chooseClipAction('clip.webm', 'Add as overlay')
    await user.click(rowName(0))
    const overlayRow = () => screen.getByRole('list', { name: 'Overlay layers', hidden: true }).children[0]
    expect(overlayRow()).not.toHaveAttribute('aria-current')
    const adjust = screen.getByRole('button', { name: 'Adjust the placement of overlay clip.webm at position 1 visually' })
    await user.click(adjust)
    expect(overlayRow()).toHaveAttribute('aria-current', 'true')
    expect(selectedRows()).toEqual([])
    const overlayBlock = blocks().find((block) => block.classList.contains('tt-block-video-overlay'))!
    expect(selectedBlocks()).toEqual([overlayBlock])
    // Select something else, then close the editor with its own toggle:
    // closing is not a selection.
    await user.click(rowName(1))
    await user.click(adjust)
    expect(selectedRows()).toEqual([rows()[1]])
  })

  it('Escape in either view, a click on empty track space, and removing the element each clear it', async () => {
    const user = userEvent.setup()
    await twoEntries(user)
    const timeline = screen.getByRole('region', { name: 'Timeline' })

    // Escape with the focus in the Timeline.
    await user.click(blocks()[1])
    expect(selectedRows()).toEqual([rows()[1]])
    within(timeline).getByRole('slider', { name: 'Playhead' }).focus()
    await user.keyboard('{Escape}')
    expect(selectedRows()).toEqual([])
    expect(selectedBlocks()).toEqual([])

    // A click on empty track space: the video lane, past the last block.
    await user.click(blocks()[0])
    expect(selectedBlocks()).toEqual([blocks()[0]])
    await user.click(within(timeline).getByRole('list', { name: 'Video track' }))
    expect(selectedRows()).toEqual([])
    expect(selectedBlocks()).toEqual([])

    // Escape with the focus in the list.
    await show('Timeline List')
    await user.click(rowName(0))
    expect(selectedBlocks()).toHaveLength(1)
    screen.getByRole('button', { name: 'Move clip.webm at position 1 down' }).focus()
    await user.keyboard('{Escape}')
    expect(selectedBlocks()).toEqual([])
    expect(selectedRows()).toEqual([])

    // Escape in a field is the field's: renaming cancels, the selection stays.
    await user.click(rowName(0))
    await user.dblClick(rowName(0))
    expect(screen.getByRole('textbox', { name: 'New name for clip.webm at position 1' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'New name for clip.webm at position 1' })).toBeNull()
    expect(selectedRows()).toEqual([rows()[0]])

    // Removing the selected element clears the selection, and undoing the
    // removal brings the element back unselected.
    await user.click(rowName(1))
    await user.click(screen.getByRole('button', { name: 'Remove clip.webm at position 2 from timeline' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
    expect(rows()).toHaveLength(1)
    expect(selectedRows()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(rows()).toHaveLength(2)
    expect(selectedRows()).toEqual([])
    expect(selectedBlocks()).toEqual([])
  })
})

describe('the Inspector (#1140)', () => {
  const probeMedia = (file: File) =>
    Promise.resolve({ duration: 5, url: `blob:probe/${file.name}`, kind: 'video' as const })
  const inspector = () => screen.queryByRole('region', { name: 'Inspector' })
  const list = () => screen.getByRole('region', { name: 'Timeline List' })

  it('selecting leaves it closed; Properties opens it on the row, whose fields are the same edit, one undo step', async () => {
    const user = userEvent.setup()
    render(<App probeMedia={probeMedia} />)
    await user.upload(screen.getByTestId('clip-file-input'), new File(['x'], 'clip.webm', { type: 'video/webm' }))
    const add = await screen.findByRole('button', { name: 'Add clip.webm to timeline' })
    await user.click(add)
    await user.click(add)

    // A click on the second row's name selects it and opens nothing.
    const rows = () => Array.from(within(list()).getByRole('list', { name: 'Sequence' }).children) as HTMLElement[]
    await user.click(rows()[1].querySelector<HTMLElement>('.timeline-name')!)
    expect(rows()[1]).toHaveAttribute('aria-current', 'true')
    expect(inspector()).toBeNull()

    // Properties on the first row opens it there, and selects that row.
    await user.click(within(list()).getByRole('button', { name: 'More actions for clip.webm at position 1' }))
    await user.click(screen.getByRole('menuitem', { name: 'Properties' }))
    expect(inspector()).not.toBeNull()
    expect(rows()[0]).toHaveAttribute('aria-current', 'true')
    expect(within(inspector()!).getByRole('heading', { level: 3 })).toHaveTextContent('clip.webmVideo clip')

    // Mute ticked in the Inspector is the row's Mute, and one Undo clears both.
    const mute = (scope: HTMLElement) => within(scope).getByRole('checkbox', { name: 'Mute clip.webm at position 1' })
    await user.click(mute(inspector()!))
    expect(mute(list())).toBeChecked()
    expect(mute(inspector()!)).toBeChecked()
    await user.click(within(list()).getByRole('button', { name: 'Undo last timeline edit' }))
    expect(mute(list())).not.toBeChecked()
    expect(mute(inspector()!)).not.toBeChecked()
  })

  // The field under the heading (#1190): what the row's main line edits.
  describe("its Name and Content fields, the row's own edits (#1190)", () => {
    // Each kind of file probes as what it is, so a still, an image overlay
    // and an audio track can be made.
    const probeByType = (file: File) =>
      Promise.resolve(
        file.type.startsWith('image/')
          ? { duration: 0, url: `blob:probe/${file.name}`, kind: 'image' as const, width: 64, height: 36 }
          : file.type.startsWith('audio/')
            ? { duration: 4, url: `blob:probe/${file.name}`, kind: 'audio' as const }
            : { duration: 5, url: `blob:probe/${file.name}`, kind: 'video' as const },
      )
    const heading = () => within(inspector()!).getByRole('heading', { level: 3 })
    /**
     * Opens the graphical Timeline, then brings the Timeline List back in
     * front of it (#1137): the Timeline stays mounted behind it, hidden, and
     * its blocks are read from there.
     */
    const openTimelineBehindList = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(screen.getByRole('button', { name: 'View' }))
      await user.click(screen.getByRole('menuitemcheckbox', { name: 'Timeline' }))
      await user.click(screen.getByRole('tab', { name: 'Timeline List' }))
    }
    const graphical = () => screen.getByRole('region', { name: 'Timeline', hidden: true })
    const blockNames = () =>
      Array.from(graphical().querySelectorAll('.tt-block-name')).map((block) => block.textContent)
    const undo = () => within(list()).getByRole('button', { name: 'Undo last timeline edit' })
    const redo = () => within(list()).getByRole('button', { name: 'Redo timeline edit' })

    it("edits a text overlay's content: the row, the block and the heading follow, as one undo step", async () => {
      const user = userEvent.setup()
      render(<App probeMedia={probeByType} />)
      await user.upload(screen.getByTestId('clip-file-input'), new File(['x'], 'clip.webm', { type: 'video/webm' }))
      await user.click(await screen.findByRole('button', { name: 'Add clip.webm to timeline' }))
      await chooseFromAddMenu(ADD_TEXT)
      await openTimelineBehindList(user)
      await chooseRowAction('text overlay at position 1', PROPERTIES, user)

      const label = 'Content of text overlay at position 1'
      const inInspector = within(inspector()!).getByRole('textbox', { name: label })
      const inRow = within(list()).getByRole('textbox', { name: label })
      expect(inInspector).toHaveValue('Title')
      // Multi-line, as the row's: Enter is a new line, not a commit.
      expect(inInspector.tagName).toBe('TEXTAREA')
      await user.clear(inInspector)
      await user.type(inInspector, 'Welcome to my Talk!{Enter}Second line')
      expect(inRow).toHaveValue('Title')
      await user.tab()

      expect(inRow).toHaveValue('Welcome to my Talk!\nSecond line')
      expect(inInspector).toHaveValue('Welcome to my Talk!\nSecond line')
      // The heading names it by its first line (`textName`), as the block does.
      expect(heading()).toHaveTextContent('Welcome to my Talk!Text overlay')
      expect(blockNames()).toContain('Welcome to my Talk!')

      // One undo step puts the old words back everywhere.
      await user.click(undo())
      expect(inRow).toHaveValue('Title')
      expect(inInspector).toHaveValue('Title')
      expect(heading()).toHaveTextContent('TitleText overlay')
      expect(blockNames()).toContain('Title')

      // Emptied, it keeps the stored words: a text overlay needs some.
      await user.clear(inInspector)
      await user.tab()
      expect(inInspector).toHaveValue('Title')
      expect(inRow).toHaveValue('Title')
    })

    // Each kind is made on its own, with only what it needs, so each test
    // stays well inside the default timeout.
    const upload = (user: ReturnType<typeof userEvent.setup>, name: string, type: string) =>
      user.upload(screen.getByTestId('clip-file-input'), new File(['x'], name, { type }))
    const addClip = async (user: ReturnType<typeof userEvent.setup>) => {
      await upload(user, 'clip.webm', 'video/webm')
      await user.click(await screen.findByRole('button', { name: 'Add clip.webm to timeline' }))
    }
    const renamable: {
      kind: string
      make: (user: ReturnType<typeof userEvent.setup>) => Promise<void>
      from: string
      to: string
      renamed: string
    }[] = [
      { kind: 'Video clip', make: addClip, from: 'clip.webm at position 1', to: 'Intro', renamed: 'Intro at position 1' },
      {
        kind: 'Still',
        make: async (user) => {
          await upload(user, 'still.png', 'image/png')
          await user.click(await screen.findByRole('button', { name: 'Add still.png to timeline' }))
        },
        from: 'still.png at position 1',
        to: 'Photo',
        renamed: 'Photo at position 1',
      },
      {
        kind: 'Color slate',
        make: () => chooseFromAddMenu(ADD_SLATE),
        from: 'Color slate at position 1',
        to: 'Title card',
        renamed: 'Title card at position 1',
      },
      {
        kind: 'Audio track',
        make: async (user) => {
          await addClip(user)
          await upload(user, 'tone.wav', 'audio/wav')
          await user.click(await screen.findByRole('button', { name: 'Add tone.wav to timeline' }))
        },
        from: 'audio track tone.wav at position 1',
        to: 'Music',
        renamed: 'audio track Music at position 1',
      },
      {
        kind: 'Video overlay',
        make: async (user) => {
          await addClip(user)
          await chooseClipAction('clip.webm', 'Add as overlay')
        },
        from: 'overlay clip.webm at position 1',
        to: 'Face',
        renamed: 'overlay Face at position 1',
      },
      {
        kind: 'Image overlay',
        make: async (user) => {
          await addClip(user)
          await upload(user, 'still.png', 'image/png')
          await screen.findByRole('button', { name: 'Add still.png to timeline' })
          await chooseClipAction('still.png', 'Add as overlay')
        },
        from: 'overlay still.png at position 1',
        to: 'Logo',
        renamed: 'overlay Logo at position 1',
      },
      {
        kind: 'Shape group',
        make: async (user) => {
          await addClip(user)
          await chooseFromAddMenu(ADD_SHAPES)
        },
        from: 'shape group at position 1',
        to: 'Arrows',
        // A shape group's position does not carry its name.
        renamed: 'shape group at position 1',
      },
    ]
    it.each(renamable)('renames a $kind: trimmed, in the heading, the row and the block, as one undo step', async ({
      kind,
      make,
      from,
      to,
      renamed,
    }) => {
      const user = userEvent.setup()
      render(<App probeMedia={probeByType} />)
      await make(user)
      await openTimelineBehindList(user)
      await chooseRowAction(from, PROPERTIES, user)
      const field = within(inspector()!).getByRole('textbox', { name: `Name of ${from}` })
      const before = (field as HTMLInputElement).value
      expect(heading()).toHaveTextContent(`${before}${kind}`)
      await user.clear(field)
      await user.type(field, `  ${to} {Enter}`)
      expect(heading()).toHaveTextContent(`${to}${kind}`)
      expect(within(inspector()!).getByRole('textbox', { name: `Name of ${renamed}` })).toHaveValue(to)
      expect(within(list()).getByRole('button', { name: `More actions for ${renamed}` })).toBeInTheDocument()
      expect(blockNames()).toContain(to)
      // One undo step, and Redo puts it back.
      await user.click(undo())
      expect(heading()).toHaveTextContent(`${before}${kind}`)
      expect(within(inspector()!).getByRole('textbox', { name: `Name of ${from}` })).toHaveValue(before)
      expect(blockNames()).not.toContain(to)
      await user.click(redo())
      expect(heading()).toHaveTextContent(`${to}${kind}`)
    })

    it('offers a text overlay no Name: its content names it, as in the row', async () => {
      const user = userEvent.setup()
      render(<App probeMedia={probeByType} />)
      await addClip(user)
      await chooseFromAddMenu(ADD_TEXT)
      await chooseRowAction('text overlay at position 1', PROPERTIES, user)
      expect(within(inspector()!).queryByRole('textbox', { name: /^Name of/ })).toBeNull()
      expect(within(inspector()!).getByRole('textbox', { name: 'Content of text overlay at position 1' })).toBeInTheDocument()
    })

    it("Escape and an empty name revert; a shape group's empty name returns to the one from its shapes", async () => {
      const user = userEvent.setup()
      render(<App probeMedia={probeByType} />)
      await user.upload(screen.getByTestId('clip-file-input'), new File(['x'], 'clip.webm', { type: 'video/webm' }))
      await user.click(await screen.findByRole('button', { name: 'Add clip.webm to timeline' }))
      await openTimelineBehindList(user)
      await chooseRowAction('clip.webm at position 1', PROPERTIES, user)
      const clipField = () => within(inspector()!).getByRole('textbox', { name: /^Name of .* at position 1$/ })

      // Escape puts the stored name back, and nothing was edited.
      await user.clear(clipField())
      await user.type(clipField(), 'Draft{Escape}')
      expect(clipField()).toHaveValue('clip.webm')
      await user.tab()
      expect(clipField()).toHaveValue('clip.webm')
      // Emptied, or only spaces, it reverts too.
      await user.clear(clipField())
      await user.type(clipField(), '   {Enter}')
      expect(clipField()).toHaveValue('clip.webm')
      // Neither was an edit: the one undo step left is the add.
      await user.click(undo())
      expect(within(list()).queryByRole('list', { name: 'Sequence' })).toBeNull()
      await user.click(redo())

      // A shape group named, then emptied, takes its shapes' name again.
      await chooseFromAddMenu(ADD_SHAPES)
      await chooseRowAction('shape group at position 1', PROPERTIES, user)
      const groupField = () => within(inspector()!).getByRole('textbox', { name: 'Name of shape group at position 1' })
      const derived = (groupField() as HTMLInputElement).value
      await user.clear(groupField())
      await user.type(groupField(), 'Arrows{Enter}')
      expect(heading()).toHaveTextContent('ArrowsShape group')
      await user.clear(groupField())
      await user.tab()
      expect(groupField()).toHaveValue(derived)
      expect(heading()).toHaveTextContent(`${derived}Shape group`)
      expect(blockNames()).toContain(derived)
      // That was one step: Undo names it Arrows again.
      await user.click(undo())
      expect(groupField()).toHaveValue('Arrows')
    })
  })
})

describe('closing and reopening panels (#1104)', () => {
  /**
   * `App`'s preference store, holding the Timeline List layout every test
   * starts from (#1143, `src/test/listLayout.ts`).
   */
  function fakeStorage() {
    const values = new Map<string, string>([[LIST_LAYOUT_KEY, LIST_LAYOUT_JSON]])
    return {
      values,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
  }

  // The Sequence list is not rendered while the timeline is empty.
  const sequenceRows = () => {
    const list = screen.queryByRole('list', { name: 'Sequence' })
    return list === null ? [] : within(list).queryAllByRole('listitem')
  }
  const frames = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('.panel-frame'), (frame) => frame.getAttribute('data-panel'))

  async function openViewMenu(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'View' }))
    return screen.getByRole('menu', { name: 'View menu' })
  }

  async function addSlate(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: /^Add$/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Color slate' }))
  }

  it("closes a panel from its tab's ✕, and View ▾ lists every panel, checked while open, to reopen it", async () => {
    const user = userEvent.setup()
    const storage = fakeStorage()
    const { container, unmount } = render(<App layoutStorage={storage} />)
    const menu = await openViewMenu(user)
    expect(
      within(menu)
        .getAllByRole('menuitemcheckbox')
        .map((item) => [item.textContent, item.getAttribute('aria-checked')]),
    ).toEqual([
      ['✓Media library', 'true'],
      ['✓Preview', 'true'],
      // The graphical Timeline (#1137): closed until View ▾ opens it.
      ['Timeline', 'false'],
      ['✓Timeline List', 'true'],
      // The Inspector (#1140): closed until View ▾, a double-click on a
      // block or a row's Properties opens it.
      ['Inspector', 'false'],
      // The user guide (#1106): a panel, closed until Help ▾ opens it.
      ['User Guide', 'false'],
    ])
    expect(within(menu).getByRole('menuitem', { name: 'Reset panel layout' })).toBeInTheDocument()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Close Timeline List panel' }))
    expect(frames(container)).toEqual(['library', 'preview'])
    expect(screen.queryByRole('region', { name: 'Timeline List' })).toBeNull()
    expect(within(await openViewMenu(user)).getByRole('menuitemcheckbox', { name: 'Timeline List' })).toHaveAttribute(
      'aria-checked',
      'false',
    )
    await user.keyboard('{Escape}')

    // Still closed on the next load, and View ▾ brings it back.
    unmount()
    const again = render(<App layoutStorage={storage} />)
    expect(frames(again.container)).toEqual(['library', 'preview'])
    await user.click(within(await openViewMenu(user)).getByRole('menuitemcheckbox', { name: 'Timeline List' }))
    expect(frames(again.container)).toEqual(['library', 'preview', 'timeline'])
    // Unchecking closes it as the ✕ does.
    await user.click(within(await openViewMenu(user)).getByRole('menuitemcheckbox', { name: 'Media library' }))
    expect(frames(again.container)).toEqual(['preview', 'timeline'])
  })

  it('closing the Preview with a project loaded leaves the timeline as it was, and no layout change is an undo step', async () => {
    const user = userEvent.setup()
    render(<App layoutStorage={fakeStorage()} />)
    await addSlate(user)
    await addSlate(user)
    expect(sequenceRows()).toHaveLength(2)
    const before = sequenceRows().map((row) => row.textContent)

    await user.click(screen.getByRole('button', { name: 'Close Preview panel' }))
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull()
    expect(sequenceRows().map((row) => row.textContent)).toEqual(before)

    // One Undo takes back the second slate: the close was not a step.
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(sequenceRows()).toHaveLength(1)
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull()

    // Reopening the preview and closing and reopening the timeline are not
    // steps either, and the timeline comes back holding the same project:
    // one Redo restores the slate, and one more Undo then empties it.
    await user.click(within(await openViewMenu(user)).getByRole('menuitemcheckbox', { name: 'Preview' }))
    await user.click(screen.getByRole('button', { name: 'Close Timeline List panel' }))
    await user.click(within(await openViewMenu(user)).getByRole('menuitemcheckbox', { name: 'Timeline List' }))
    expect(sequenceRows()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Redo timeline edit' }))
    expect(sequenceRows().map((row) => row.textContent)).toEqual(before)
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(sequenceRows()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Undo last timeline edit' })).toBeDisabled()
  })

  it("with the Preview closed, ? and F1 still open help, and the preview's own keys do nothing", async () => {
    const user = userEvent.setup()
    render(<App layoutStorage={fakeStorage()} />)
    await addSlate(user)
    await user.click(screen.getByRole('button', { name: 'Close Preview panel' }))
    // Space, the arrows, M, Q and F have no preview to act on.
    for (const key of [' ', 'ArrowRight', 'm', 'q', 'f']) {
      expect(() =>
        act(() => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
        }),
      ).not.toThrow()
    }
    expect(sequenceRows()).toHaveLength(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true, cancelable: true }))
    })
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    await user.click(within(sheet).getByRole('button', { name: 'Close' }))
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', cancelable: true }))
    })
    expect(window.location.hash).toMatch(/^#guide/)
    window.location.hash = ''
  })

  it('with every panel closed shows a hint to View ▾, which reopens one; Reset panel layout restores the default', async () => {
    const user = userEvent.setup()
    const storage = fakeStorage()
    const { container } = render(<App layoutStorage={storage} />)
    for (const name of ['Media library', 'Preview', 'Timeline List']) {
      await user.click(screen.getByRole('button', { name: `Close ${name} panel` }))
    }
    expect(frames(container)).toEqual([])
    expect(screen.getByRole('main')).toHaveTextContent('Every panel is closed. Open one from View ▾ in the menu bar.')
    await user.click(within(await openViewMenu(user)).getByRole('menuitemcheckbox', { name: 'Preview' }))
    expect(frames(container)).toEqual(['preview'])
    expect(screen.queryByText(/Every panel is closed/)).toBeNull()

    await user.click(within(await openViewMenu(user)).getByRole('menuitem', { name: 'Reset panel layout' }))
    // The default (#1143): the graphical Timeline in front of its stack, and the Inspector.
    expect(frames(container)).toEqual(['library', 'preview', 'tracks', 'inspector'])
    expect(screen.getAllByRole('separator')).toHaveLength(3)
    // Forgotten, not stored: the next load is a fresh profile's.
    expect(storage.values.get('browser-video-editor.panel-layout')).toBe('null')
  })
})

describe('the project title in the header (#1256)', () => {
  function stubPort() {
    const writes: Uint8Array<ArrayBuffer>[] = []
    const destination: SaveDestination = {
      name: 'project.bvep',
      write: (bytes: Uint8Array<ArrayBuffer>) => {
        writes.push(bytes)
        return Promise.resolve()
      },
    }
    const port: SavePort = {
      kind: 'file-system-access',
      pickDestination: vi.fn(() => Promise.resolve({ kind: 'picked' as const, destination })),
    }
    return { port, writes }
  }

  it('reads Untitled project, faded, until renamed; Enter keeps a new name, shown named', async () => {
    const user = userEvent.setup()
    render(<App />)
    const untitled = screen.getByRole('button', { name: 'Untitled project' })
    expect(untitled).toHaveAttribute('title', 'Rename project')
    expect(untitled).not.toHaveClass('project-title-named')

    await user.click(untitled)
    const field = screen.getByRole('textbox', { name: 'Project title' })
    expect(field).toHaveFocus()
    expect(field).toHaveValue('')
    await user.type(field, 'Hawaii Vacation 2025{Enter}')

    const named = screen.getByRole('button', { name: 'Hawaii Vacation 2025' })
    expect(named).toHaveClass('project-title-named')
    expect(named).toHaveAttribute('title', 'Hawaii Vacation 2025 — Rename project')
    // Closed by a key, the field gives focus back to the title.
    expect(named).toHaveFocus()
  })

  it('opens the field with the title selected; Escape cancels and clearing makes it untitled again', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Untitled project' }))
    await user.type(screen.getByRole('textbox', { name: 'Project title' }), 'Trip{Enter}')

    await user.click(screen.getByRole('button', { name: 'Trip' }))
    const field = screen.getByRole('textbox', { name: 'Project title' }) as HTMLInputElement
    expect(field).toHaveValue('Trip')
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 4])
    await user.type(field, 'Something else{Escape}')
    expect(screen.getByRole('button', { name: 'Trip' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Trip' }))
    await user.clear(screen.getByRole('textbox', { name: 'Project title' }))
    // Clicking elsewhere keeps the (empty) name, as Enter does.
    await user.click(screen.getByRole('heading', { level: 1 }))
    expect(screen.getByRole('button', { name: 'Untitled project' })).toBeInTheDocument()
  })

  it('a rename is an edit: it shows the unsaved dot, Undo reverts it and Redo reapplies it', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Untitled project' }))
    await user.type(screen.getByRole('textbox', { name: 'Project title' }), 'Trip{Enter}')
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(screen.getByRole('button', { name: 'Untitled project' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Redo timeline edit' }))
    expect(screen.getByRole('button', { name: 'Trip' })).toBeInTheDocument()
  })

  it('is saved with the project and opened again; New Project starts untitled', async () => {
    URL.revokeObjectURL = vi.fn()
    const { port, writes } = stubPort()
    const user = userEvent.setup()
    render(<App savePort={port} />)
    await user.click(screen.getByRole('button', { name: 'Untitled project' }))
    await user.type(screen.getByRole('textbox', { name: 'Project title' }), 'Hawaii Vacation 2025{Enter}')
    await chooseFromFileMenu('Save As…', user)
    await saveAsReferences(user)
    await waitFor(() => expect(writes).toHaveLength(1))

    await chooseFromFileMenu('New Project', user)
    expect(screen.getByRole('button', { name: 'Untitled project' })).toBeInTheDocument()

    // Opened under another file name, the stored title wins over the name.
    await user.upload(
      screen.getByTestId('project-file-input'),
      new File([writes[0] as unknown as BlobPart], 'other.bvep', { type: 'application/gzip' }),
    )
    expect(await screen.findByRole('button', { name: 'Hawaii Vacation 2025' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('a file with no title opens titled with its name, without the extension, shown named and clean', async () => {
    URL.revokeObjectURL = vi.fn()
    const { port, writes } = stubPort()
    const user = userEvent.setup()
    render(<App savePort={port} />)
    // An untitled project's file stores no title.
    await user.click(screen.getByRole('button', { name: /^Add$/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Color slate' }))
    await chooseFromFileMenu('Save As…', user)
    await saveAsReferences(user)
    await waitFor(() => expect(writes).toHaveLength(1))
    const saved = await deserializeProject(writes[0])
    expect(saved.ok && 'title' in saved.project.timeline).toBe(false)

    await chooseFromFileMenu('New Project', user)
    await user.upload(
      screen.getByTestId('project-file-input'),
      new File([writes[0] as unknown as BlobPart], 'Trip.bvep', { type: 'application/gzip' }),
    )
    const named = await screen.findByRole('button', { name: 'Trip' })
    expect(named).toHaveClass('project-title-named')
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })
})

describe('the browser tab shows the project title (#1260)', () => {
  const PAGE_TITLE = 'Browser Video Editor'
  beforeEach(() => {
    // index.html's <title>, which jsdom does not load.
    document.title = PAGE_TITLE
  })

  async function rename(user: ReturnType<typeof userEvent.setup>, to: string) {
    await user.click(screen.getByTitle(/Rename project$/))
    const field = screen.getByRole('textbox', { name: 'Project title' })
    await user.clear(field)
    await user.type(field, `${to}{Enter}`)
  }

  it('reads the page title while untitled, and follows a rename, Undo, Redo and New Project', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(document.title).toBe(PAGE_TITLE)

    await rename(user, 'Hawaii Vacation 2025')
    expect(document.title).toBe('Hawaii Vacation 2025 — Browser Video Editor')
    await rename(user, 'Maui')
    expect(document.title).toBe('Maui — Browser Video Editor')

    await user.click(screen.getByRole('button', { name: 'Undo last timeline edit' }))
    expect(document.title).toBe('Hawaii Vacation 2025 — Browser Video Editor')
    await user.click(screen.getByRole('button', { name: 'Redo timeline edit' }))
    expect(document.title).toBe('Maui — Browser Video Editor')

    await chooseFromFileMenu('New Project', user)
    // The rename left unsaved changes, so New Project asks first.
    await user.click(await screen.findByRole('button', { name: 'Discard and start new' }))
    expect(screen.getByRole('button', { name: 'Untitled project' })).toBeInTheDocument()
    expect(document.title).toBe(PAGE_TITLE)
  })

  it('follows a project opened from a file, and gives the page its title back on unmount', async () => {
    URL.revokeObjectURL = vi.fn()
    const writes: Uint8Array<ArrayBuffer>[] = []
    const destination: SaveDestination = {
      name: 'project.bvep',
      write: (bytes: Uint8Array<ArrayBuffer>) => {
        writes.push(bytes)
        return Promise.resolve()
      },
    }
    const port: SavePort = {
      kind: 'file-system-access',
      pickDestination: vi.fn(() => Promise.resolve({ kind: 'picked' as const, destination })),
    }
    const user = userEvent.setup()
    const { unmount } = render(<App savePort={port} />)
    await rename(user, 'Trip')
    await chooseFromFileMenu('Save As…', user)
    await saveAsReferences(user)
    await waitFor(() => expect(writes).toHaveLength(1))
    await chooseFromFileMenu('New Project', user)
    expect(document.title).toBe(PAGE_TITLE)

    await user.upload(
      screen.getByTestId('project-file-input'),
      new File([writes[0] as unknown as BlobPart], 'other.bvep', { type: 'application/gzip' }),
    )
    await screen.findByRole('button', { name: 'Trip' })
    expect(document.title).toBe('Trip — Browser Video Editor')

    unmount()
    expect(document.title).toBe(PAGE_TITLE)
  })
})

describe('panel layout (#1103)', () => {
  /** `App`'s preference store, seeded with the Timeline List layout (#1143, `src/test/listLayout.ts`). */
  function fakeStorage(initial: Record<string, string> = {}) {
    const values = new Map(Object.entries({ [LIST_LAYOUT_KEY]: LIST_LAYOUT_JSON, ...initial }))
    return {
      values,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
  }

  /** jsdom lays nothing out; give every box a 900×600 room so a divider has something to divide. */
  function stubRoom() {
    return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: 900,
      height: 600,
      right: 900,
      bottom: 600,
      toJSON: () => ({}),
    })
  }

  const frameOf = (container: HTMLElement, id: string) => container.querySelector(`.panel-frame[data-panel="${id}"]`)

  it('puts each panel of the default in a frame with a tab naming it, inside the editor landmark, the Timeline List a tab behind the Timeline (#1143)', () => {
    // A fresh profile: nothing stored, so the default arrangement.
    const { container } = render(<App layoutStorage={fakeStorage({ [LIST_LAYOUT_KEY]: 'null' })} />)
    const main = screen.getByRole('main')
    for (const [id, name] of [
      ['library', 'Media library'],
      ['preview', 'Preview'],
      ['tracks', 'Timeline'],
      ['inspector', 'Inspector'],
    ]) {
      const frame = frameOf(container, id)
      expect(frame).not.toBeNull()
      expect(main).toContainElement(frame as HTMLElement)
      expect(frame?.querySelector('.panel-tab-active')).toHaveTextContent(name)
      expect(within(frame as HTMLElement).getByRole('region', { name: new RegExp(`^${name}$`) })).toBeInTheDocument()
    }
    // The List's tab sits beside the Timeline's, not selected.
    const list = within(frameOf(container, 'tracks') as HTMLElement).getByRole('tab', { name: 'Timeline List' })
    expect(list).toHaveAttribute('aria-selected', 'false')
    expect(screen.getAllByRole('separator')).toHaveLength(3)
  })

  it('reads a stored tab choice (#1143) as no layout, so the default shows, and a divider moved stores the layout over it', async () => {
    // A tab chosen while nothing was stored is kept apart from the layout,
    // under the same key (`layoutChangeToStore`), and applied to the default:
    // the Timeline List shows in front of the graphical Timeline.
    const room = stubRoom()
    try {
      const storage = fakeStorage({ [LIST_LAYOUT_KEY]: '{"kind":"tabs","front":["timeline"]}' })
      const user = userEvent.setup()
      const { container } = render(<App layoutStorage={storage} />)
      expect(Array.from(container.querySelectorAll('.panel-frame'), (frame) => frame.getAttribute('data-panel'))).toEqual([
        'library',
        'preview',
        'timeline',
        'inspector',
      ])
      screen.getByRole('separator', { name: 'Resize Media library | Preview' }).focus()
      await user.keyboard('{ArrowRight}')
      expect(JSON.parse(storage.values.get(LIST_LAYOUT_KEY) as string)).toMatchObject({ kind: 'arrangement' })
    } finally {
      room.mockRestore()
    }
  })

  it('moves a divider with the arrow keys, and remembers the sizes across mounts', async () => {
    const room = stubRoom()
    try {
      const storage = fakeStorage()
      const user = userEvent.setup()
      const { unmount } = render(<App layoutStorage={storage} />)
      const divider = screen.getByRole('separator', { name: 'Resize Media library | Preview' })
      expect(divider).toHaveAttribute('aria-orientation', 'vertical')
      expect(divider).toHaveAttribute('aria-valuenow', '33')
      divider.focus()
      // The row's room is 900 less one 4px divider: 50px is 5.6% of it.
      await user.keyboard('{Shift>}{ArrowRight}{/Shift}')
      expect(divider).toHaveAttribute('aria-valuenow', '39')
      await user.keyboard('{ArrowLeft}')
      expect(divider).toHaveAttribute('aria-valuenow', '38')

      unmount()
      render(<App layoutStorage={storage} />)
      expect(screen.getByRole('separator', { name: 'Resize Media library | Preview' })).toHaveAttribute(
        'aria-valuenow',
        '38',
      )
      // The other divider is the timeline's, and the arrows that move it are up and down.
      const lower = screen.getByRole('separator', { name: 'Resize Media library, Preview | Timeline List' })
      expect(lower).toHaveAttribute('aria-orientation', 'horizontal')
      expect(lower).toHaveAttribute('aria-valuenow', '55')
      lower.focus()
      await user.keyboard('{ArrowRight}')
      expect(lower).toHaveAttribute('aria-valuenow', '55')
      await user.keyboard('{ArrowUp}')
      expect(lower).toHaveAttribute('aria-valuenow', '53')
    } finally {
      room.mockRestore()
    }
  })

  it("ignores the preview's retired View ▾ layout keys: the panels open in the default arrangement", () => {
    const { container } = render(
      <App
        layoutStorage={fakeStorage({
          'browser-video-editor.preview-layout': 'expanded',
          'browser-video-editor.preview-expanded': '1',
        })}
      />,
    )
    expect(container.querySelector('main')).toHaveAttribute('class', 'app-main')
    expect(screen.getByRole('separator', { name: 'Resize Media library | Preview' })).toHaveAttribute(
      'aria-valuenow',
      '33',
    )
  })
})
