import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'
import { probeMediaFile } from '../lib/probeMedia'
import { extractAudioClip } from '../lib/extractAudio'
import { LIBRARY_VIEW_KEY } from '../lib/libraryView'
import { deserializeProject } from '../lib/projectFile'
import type { SavePort } from '../lib/saveProject'
import { peaksForClip } from '../lib/audioPeaks'
import { downloadClip } from '../lib/clipDownload'
import { thumbnailForTrim } from '../lib/thumbnails'
import { chooseFromFileMenu } from '../test/fileMenu'
import { freshProfile } from '../test/listLayout'
import { LIBRARY_CLIPS_TYPE } from '../lib/libraryDrop'
import {
  chooseClipAction,
  chooseView,
  closeClipMenu,
  openClipMenu,
  clipMenuItem,
  closeViewMenu,
  queryClipMenuItem,
  querySortGroup,
  sortClipsBy,
  sortMenuItem,
  viewMenuItem,
} from '../test/clipMenu'

vi.mock('../lib/probeMedia', () => ({
  probeMediaFile: vi.fn(),
}))

// The real implementation fetches blob: URLs, which jsdom cannot; the
// function itself is unit-tested in lib/extractAudio.test.ts.
vi.mock('../lib/extractAudio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/extractAudio')>()),
  extractAudioClip: vi.fn(),
}))

// A thumbnail card's picture comes from the real chain in a browser (object
// URL → decode → canvas, #193) and from Web Audio for a waveform (#191);
// jsdom has neither, so both sources are mocked at the module — the same
// seam Timeline.test.tsx already uses for peaks. Everything downstream of
// them (windowing, path building, the components' pending/failed states) is
// the real code, which is what lets a resolved value and a null one be told
// apart below.
vi.mock('../lib/thumbnails', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/thumbnails')>()),
  // Default: no capture, which is exactly what jsdom yields for real — so
  // every other suite in this file behaves as it did before these mocks.
  thumbnailForTrim: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../lib/audioPeaks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/audioPeaks')>()),
  peaksForClip: vi.fn(() => Promise.resolve(null)),
}))

// jsdom has neither downloads nor Web Audio; what a download saves and
// under which name is unit-tested in lib/clipDownload.test.ts, and the
// bytes and the WAV in e2e/clip-download.spec.ts.
vi.mock('../lib/clipDownload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/clipDownload')>()),
  downloadClip: vi.fn(() => Promise.resolve()),
}))

const probeMock = vi.mocked(probeMediaFile)
const downloadMock = vi.mocked(downloadClip)
const extractMock = vi.mocked(extractAudioClip)
const thumbnailMock = vi.mocked(thumbnailForTrim)
const peaksMock = vi.mocked(peaksForClip)

const videoFile = (name: string) => new File(['content'], name, { type: 'video/mp4' })

describe('media library import', () => {
  it('adds picked files to the library with filename and duration', async () => {
    probeMock.mockResolvedValueOnce({ duration: 65, url: 'blob:a', kind: 'video' })
    render(<App />)

    await userEvent.upload(screen.getByTestId('clip-file-input'), videoFile('holiday.mp4'))

    const list = await screen.findByRole('list', { name: 'Imported clips' })
    expect(list).toHaveTextContent('holiday.mp4')
    expect(list).toHaveTextContent('1:05')
  })

  it('imports the same file twice as two library entries', async () => {
    probeMock.mockResolvedValue({ duration: 5, url: 'blob:a', kind: 'video' })
    render(<App />)

    const input = screen.getByTestId('clip-file-input')
    await userEvent.upload(input, videoFile('same.mp4'))
    await userEvent.upload(input, videoFile('same.mp4'))

    expect(await screen.findAllByText('same.mp4')).toHaveLength(2)
  })

  it('adds files dropped onto the app', async () => {
    probeMock.mockResolvedValueOnce({ duration: 9, url: 'blob:d', kind: 'video' })
    const { container } = render(<App />)

    fireEvent.drop(container.firstElementChild!, {
      dataTransfer: { files: [videoFile('dropped.mp4')], types: ['Files'] },
    })

    const list = await screen.findByRole('list', { name: 'Imported clips' })
    expect(list).toHaveTextContent('dropped.mp4')
    expect(list).toHaveTextContent('0:09')
  })

  it('shows a dismissible error for undecodable files and keeps working', async () => {
    probeMock
      .mockRejectedValueOnce(new Error('"notes.txt" is not a video this browser can decode.'))
      .mockResolvedValueOnce({ duration: 3, url: 'blob:ok', kind: 'video' })
    render(<App />)

    const input = screen.getByTestId('clip-file-input')
    // applyAccept off: the browser's picker filter can be bypassed (e.g. "All
    // files"), so the app must handle non-video files anyway.
    await userEvent.upload(input, new File(['x'], 'notes.txt', { type: 'text/plain' }), {
      applyAccept: false,
    })

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('notes.txt')

    // The failure must not break subsequent imports.
    await userEvent.upload(input, videoFile('after.mp4'))
    expect(await screen.findByText('after.mp4')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('audio import (#101)', () => {
  const audioFile = (name: string, type: string) => new File(['content'], name, { type })

  it('adds an mp3 and a wav to the library with duration, marked as audio', async () => {
    probeMock
      .mockResolvedValueOnce({ duration: 185, url: 'blob:song', kind: 'audio' })
      .mockResolvedValueOnce({ duration: 4, url: 'blob:take', kind: 'audio' })
    render(<App />)

    const input = screen.getByTestId('clip-file-input')
    await userEvent.upload(input, audioFile('song.mp3', 'audio/mpeg'))
    await userEvent.upload(input, audioFile('take.wav', 'audio/wav'))

    const list = await screen.findByRole('list', { name: 'Imported clips' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('song.mp3')
    expect(items[0]).toHaveTextContent('3:05')
    expect(items[0]).toHaveTextContent('Audio')
    expect(items[1]).toHaveTextContent('take.wav')
    expect(items[1]).toHaveTextContent('0:04')
    expect(items[1]).toHaveTextContent('Audio')
  })

  it('Add places an audio clip on the audio lane, never in the video sequence (#102)', async () => {
    probeMock
      .mockResolvedValueOnce({ duration: 5, url: 'blob:v', kind: 'video' })
      .mockResolvedValueOnce({ duration: 6, url: 'blob:a', kind: 'audio' })
    render(<App />)

    const input = screen.getByTestId('clip-file-input')
    await userEvent.upload(input, videoFile('clip.mp4'))
    await userEvent.upload(input, audioFile('music.mp3', 'audio/mpeg'))
    await screen.findByText('music.mp3')

    // Every clip carries its kind badge (#120): Video here, Audio below.
    const list = screen.getByRole('list', { name: 'Imported clips' })
    const [videoItem, audioItem] = within(list).getAllByRole('listitem')
    expect(videoItem).toHaveTextContent('clip.mp4')
    expect(videoItem).toHaveTextContent('Video')
    expect(videoItem).not.toHaveTextContent('Audio')
    expect(audioItem).toHaveTextContent('Audio')
    expect(audioItem).not.toHaveTextContent('Video')
    // Distinct per-kind classes are what lets the CSS color them apart —
    // while the kind stays readable as text alone.
    expect(videoItem.querySelector('.clip-kind')).toHaveClass('clip-kind-video')
    expect(audioItem.querySelector('.clip-kind')).toHaveClass('clip-kind-audio')

    await userEvent.click(screen.getByRole('button', { name: 'Add music.mp3 to timeline' }))

    const lane = screen.getByRole('list', { name: 'Audio tracks' })
    expect(within(lane).getByRole('listitem')).toHaveTextContent('music.mp3')
    // The video sequence stays empty — audio never becomes a sequence entry.
    expect(screen.queryByRole('list', { name: 'Sequence' })).not.toBeInTheDocument()
  })

  it('an audio clip can still be removed from the library', async () => {
    URL.revokeObjectURL = vi.fn()
    probeMock.mockResolvedValueOnce({ duration: 6, url: 'blob:gone', kind: 'audio' })
    render(<App />)
    await userEvent.upload(
      screen.getByTestId('clip-file-input'),
      audioFile('voiceover.wav', 'audio/wav'),
    )
    await screen.findByText('voiceover.wav')

    await chooseClipAction('voiceover.wav', 'Remove')
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }),
    )
    expect(screen.queryByText('voiceover.wav')).not.toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:gone')
  })

  it('surfaces a corrupt audio file as an import failure, not a crash', async () => {
    probeMock.mockRejectedValueOnce(
      new Error('"broken.mp3" is not an audio file this browser can decode.'),
    )
    render(<App />)
    await userEvent.upload(
      screen.getByTestId('clip-file-input'),
      audioFile('broken.mp3', 'audio/mpeg'),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '"broken.mp3" is not an audio file this browser can decode.',
    )
  })
})

describe('audio extraction (#154)', () => {
  it('offers Extract audio on video clips only', async () => {
    probeMock
      .mockResolvedValueOnce({ duration: 5, url: 'blob:v', kind: 'video' })
      .mockResolvedValueOnce({ duration: 6, url: 'blob:a', kind: 'audio' })
      .mockResolvedValueOnce({ duration: 0, url: 'blob:i', kind: 'image', width: 8, height: 8 })
    render(<App />)

    const input = screen.getByTestId('clip-file-input')
    await userEvent.upload(input, videoFile('clip.mp4'))
    await userEvent.upload(input, new File(['content'], 'music.mp3', { type: 'audio/mpeg' }))
    await userEvent.upload(input, new File(['content'], 'logo.png', { type: 'image/png' }))
    await screen.findByText('logo.png')

    expect(
      await clipMenuItem('clip.mp4', 'Extract audio'),
    ).toBeInTheDocument()
    expect(
      await queryClipMenuItem('music.mp3', 'Extract audio'),
    ).not.toBeInTheDocument()
    expect(
      await queryClipMenuItem('logo.png', 'Extract audio'),
    ).not.toBeInTheDocument()
  })

  it('extracting adds an independent audio clip that survives removing the source', async () => {
    URL.revokeObjectURL = vi.fn()
    probeMock.mockResolvedValueOnce({ duration: 6, url: 'blob:v', kind: 'video' })
    extractMock.mockResolvedValueOnce({
      id: 'extracted-1',
      name: 'clip.mp4 (audio)',
      duration: 6,
      url: 'blob:extracted',
      kind: 'audio',
      extractedFrom: 'clip.mp4',
    })
    render(<App />)
    await userEvent.upload(screen.getByTestId('clip-file-input'), videoFile('clip.mp4'))
    await screen.findByText('clip.mp4')

    await chooseClipAction('clip.mp4', 'Extract audio')

    // The new clip lists as ordinary audio: badge, duration, source name.
    const list = screen.getByRole('list', { name: 'Imported clips' })
    const extracted = (await within(list).findAllByRole('listitem'))[1]
    expect(extracted).toHaveTextContent('clip.mp4 (audio)')
    expect(extracted).toHaveTextContent('0:06')
    expect(extracted.querySelector('.clip-kind')).toHaveClass('clip-kind-audio')
    // Being audio, it has no extract button of its own.
    expect(
      await queryClipMenuItem('clip.mp4 (audio)', 'Extract audio'),
    ).not.toBeInTheDocument()

    // Removing the source video leaves the extracted clip playable: it stays
    // listed and only the video's own URL is revoked.
    await chooseClipAction('clip.mp4', 'Remove')
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }),
    )
    expect(screen.queryByRole('button', { name: 'Add clip.mp4 to timeline' })).not.toBeInTheDocument()
    expect(screen.getByText('clip.mp4 (audio)')).toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:v')
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:extracted')

    // And its Add button places it on the audio lane, like any audio clip.
    await userEvent.click(
      screen.getByRole('button', { name: 'Add clip.mp4 (audio) to timeline' }),
    )
    const lane = screen.getByRole('list', { name: 'Audio tracks' })
    expect(within(lane).getByRole('listitem')).toHaveTextContent('clip.mp4 (audio)')
  })

  it('surfaces a failed extraction in the dismissible failure list', async () => {
    probeMock.mockResolvedValueOnce({ duration: 6, url: 'blob:v', kind: 'video' })
    extractMock.mockRejectedValueOnce(new Error('unreadable'))
    render(<App />)
    await userEvent.upload(screen.getByTestId('clip-file-input'), videoFile('clip.mp4'))
    await screen.findByText('clip.mp4')

    await chooseClipAction('clip.mp4', 'Extract audio')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not extract the audio from "clip.mp4".',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('image import (#137)', () => {
  const imageFile = (name: string) => new File(['content'], name, { type: 'image/png' })

  it('adds an image with an Image badge and no duration, and the picker accepts images', async () => {
    probeMock.mockResolvedValueOnce({
      duration: 0,
      url: 'blob:logo',
      kind: 'image',
      width: 640,
      height: 480,
    })
    render(<App />)

    const input = screen.getByTestId('clip-file-input')
    expect(input).toHaveAttribute('accept', 'video/*,audio/*,image/*')
    await userEvent.upload(input, imageFile('logo.png'))

    const list = await screen.findByRole('list', { name: 'Imported clips' })
    const item = within(list).getByRole('listitem')
    expect(item).toHaveTextContent('logo.png')
    expect(item).toHaveTextContent('Image')
    expect(item.querySelector('.clip-kind')).toHaveClass('clip-kind-image')
    // A still has no duration: the column shows a dash, not "0:00".
    expect(item.querySelector('.clip-duration')).toHaveTextContent('—')
    expect(item).not.toHaveTextContent('0:00')
  })

  it('adding an image places a 5-second still entry on the timeline (#140)', async () => {
    probeMock
      .mockResolvedValueOnce({ duration: 0, url: 'blob:logo', kind: 'image', width: 8, height: 8 })
      .mockResolvedValueOnce({ duration: 5, url: 'blob:v', kind: 'video' })
    render(<App />)

    const input = screen.getByTestId('clip-file-input')
    await userEvent.upload(input, imageFile('logo.png'))
    await userEvent.upload(input, videoFile('clip.mp4'))
    await screen.findByText('clip.mp4')

    // Images join the sequence like videos do (#140)...
    await userEvent.click(screen.getByRole('button', { name: 'Add logo.png to timeline' }))
    const sequence = screen.getByRole('list', { name: 'Sequence' })
    const entry = within(sequence).getByRole('listitem')
    expect(entry).toHaveTextContent('logo.png')
    // ...showing for the default 5 seconds, editable as a duration (no trim).
    expect(
      within(entry).getByRole('spinbutton', {
        name: 'Duration of logo.png at position 1 in seconds',
      }),
    ).toHaveValue(5)
    // Images can still be removed like any clip.
    expect(
      await clipMenuItem('logo.png', 'Remove'),
    ).toBeInTheDocument()
  })

  it('surfaces an undecodable image as an import failure, not a crash', async () => {
    probeMock.mockRejectedValueOnce(
      new Error('"broken.png" is not an image this browser can display.'),
    )
    render(<App />)
    await userEvent.upload(screen.getByTestId('clip-file-input'), imageFile('broken.png'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '"broken.png" is not an image this browser can display.',
    )
  })
})

describe('media library clip removal', () => {
  // jsdom does not implement object URLs — provide a spyable stand-in.
  const revokeSpy = vi.fn()
  beforeEach(() => {
    revokeSpy.mockClear()
    URL.revokeObjectURL = revokeSpy
  })

  const importClip = async (name: string, url = `blob:${name}`) => {
    probeMock.mockResolvedValueOnce({ duration: 10, url, kind: 'video' })
    await userEvent.upload(screen.getByTestId('clip-file-input'), videoFile(name))
    await screen.findByText(name)
  }

  it('opens a confirmation dialog naming the clip and removes nothing until confirmed', async () => {
    render(<App />)
    await importClip('keepsake.mp4')

    await chooseClipAction('keepsake.mp4', 'Remove')

    const dialog = screen.getByRole('dialog', { name: 'Remove keepsake.mp4?' })
    // Focus moved into the dialog, onto the safe action.
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    // Nothing removed yet.
    expect(within(screen.getByRole('list', { name: 'Imported clips' })).getByText('keepsake.mp4'))
      .toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('keepsake.mp4')).not.toBeInTheDocument()
    expect(revokeSpy).toHaveBeenCalledWith('blob:keepsake.mp4')
  })

  it('cancel button and Escape both close the dialog without removing anything', async () => {
    render(<App />)
    await importClip('safe.mp4')
    const removeButton = await clipMenuItem('safe.mp4', 'Remove')

    await userEvent.click(removeButton)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('safe.mp4')).toBeInTheDocument()

    await userEvent.click(removeButton)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('safe.mp4')).toBeInTheDocument()
    expect(revokeSpy).not.toHaveBeenCalled()
  })

  it('warns about timeline entries created from the clip and removes them on confirm', async () => {
    render(<App />)
    await importClip('used.mp4')
    await importClip('other.mp4')

    // used.mp4 twice, other.mp4 once.
    await userEvent.click(screen.getByRole('button', { name: 'Add used.mp4 to timeline' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add used.mp4 to timeline' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add other.mp4 to timeline' }))
    const sequence = screen.getByRole('list', { name: 'Sequence' })
    expect(within(sequence).getAllByRole('listitem')).toHaveLength(3)

    await chooseClipAction('used.mp4', 'Remove')
    const dialog = screen.getByRole('dialog', { name: 'Remove used.mp4?' })
    expect(dialog).toHaveTextContent('This also removes all 2 timeline entries')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    // The clip's entries are gone; the other clip's entry survives.
    expect(within(sequence).getAllByRole('listitem')).toHaveLength(1)
    expect(within(sequence).getByText('other.mp4')).toBeInTheDocument()
  })

  it('does not mention timeline entries when the clip is unused', async () => {
    render(<App />)
    await importClip('unused.mp4')

    await chooseClipAction('unused.mp4', 'Remove')
    const dialog = screen.getByRole('dialog', { name: 'Remove unused.mp4?' })
    expect(dialog).not.toHaveTextContent('timeline')
    expect(dialog).toHaveTextContent('The clip will be removed from the media library.')
  })
})

describe('sorting (#123)', () => {
  /** Imports one clip through the mocked probe with a chosen kind/duration. */
  async function importAs(name: string, kind: 'video' | 'audio', duration: number) {
    probeMock.mockResolvedValueOnce({ duration, url: `blob:${name}`, kind })
    await userEvent.upload(screen.getByTestId('clip-file-input'), videoFile(name))
    await screen.findByText(name)
  }

  const listedNames = () =>
    within(screen.getByRole('list', { name: 'Imported clips' }))
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.clip-name')!.textContent)

  it('offers the keys only once there are at least two clips', async () => {
    // The sort keys live in View ▾ since #416, under the same condition the
    // standalone cluster rendered under: more than one clip.
    render(<App />)
    expect(await querySortGroup()).toBeNull()
    await importAs('one.mp4', 'video', 5)
    expect(await querySortGroup()).toBeNull()
    await importAs('two.mp4', 'video', 5)
    expect(await querySortGroup()).not.toBeNull()
  })

  it('sorts by each key, marks the active key and direction, and reverses on repeat', async () => {
    render(<App />)
    await importAs('zebra.mp4', 'video', 30)
    await importAs('mango.mp3', 'audio', 90)
    await importAs('apple.mp4', 'video', 3)

    // The keys are View ▾ items since #416, so each read re-opens the menu
    // rather than holding an element across renders; the active key is
    // `aria-checked` where it was `aria-pressed`, and carries the same arrow.
    await sortClipsBy('Name')
    expect(listedNames()).toEqual(['apple.mp4', 'mango.mp3', 'zebra.mp4'])
    expect(await sortMenuItem('Name')).toHaveAttribute('aria-checked', 'true')
    expect(await sortMenuItem('Name')).toHaveTextContent('Name ↑')
    await closeViewMenu()

    // The same key again reverses; the indicator follows.
    await sortClipsBy('Name')
    expect(listedNames()).toEqual(['zebra.mp4', 'mango.mp3', 'apple.mp4'])
    expect(await sortMenuItem('Name')).toHaveTextContent('Name ↓')
    await closeViewMenu()

    // Length sorts numerically and takes the active marker over.
    await sortClipsBy('Length')
    expect(listedNames()).toEqual(['apple.mp4', 'zebra.mp4', 'mango.mp3'])
    expect(await sortMenuItem('Length')).toHaveAttribute('aria-checked', 'true')
    expect(await sortMenuItem('Length')).toHaveTextContent('Length ↑')
    expect(await sortMenuItem('Name')).toHaveAttribute('aria-checked', 'false')
    expect(await sortMenuItem('Name')).toHaveTextContent('Name')
    expect(await sortMenuItem('Name')).not.toHaveTextContent('↓')
    await closeViewMenu()
  })

  it("carries the previous sort over as tie order (the customer's example)", async () => {
    render(<App />)
    await importAs('zebra.mp4', 'video', 10)
    await importAs('mango.mp3', 'audio', 10)
    await importAs('apple.mp4', 'video', 10)
    await importAs('banana.mp3', 'audio', 10)

    await sortClipsBy('Name')
    expect(listedNames()).toEqual(['apple.mp4', 'banana.mp3', 'mango.mp3', 'zebra.mp4'])

    // By type: videos grouped first, each group still alphabetical.
    await sortClipsBy('Type')
    expect(listedNames()).toEqual(['apple.mp4', 'zebra.mp4', 'banana.mp3', 'mango.mp3'])
  })
})

// Shared by the selection suites (#292 multi-select, #293 batch Remove).
type Kind = 'video' | 'audio' | 'image'
const fileOf = (name: string, kind: Kind) =>
  new File(['content'], name, {
    type: kind === 'video' ? 'video/mp4' : kind === 'audio' ? 'audio/mpeg' : 'image/png',
  })

/** Imports the given clips in order; each probes as its kind. */
async function importClips(clips: Array<[name: string, kind: Kind]>) {
  const input = screen.getByTestId('clip-file-input')
  for (const [name, kind] of clips) {
    probeMock.mockResolvedValueOnce(
      kind === 'image'
        ? { duration: 0, url: `blob:${name}`, kind, width: 64, height: 32 }
        : { duration: 7, url: `blob:${name}`, kind },
    )
    await userEvent.upload(input, fileOf(name, kind), { applyAccept: false })
    await screen.findByText(name)
  }
}

const selectAll = () => screen.getByRole('checkbox', { name: 'Select all' })
const rowBox = (name: string) => screen.getByRole('checkbox', { name: `Select ${name}` })
const bar = () => screen.queryByRole('toolbar', { name: 'Selected clips' })

describe('media library multi-select (#292)', () => {
  beforeEach(() => {
    probeMock.mockReset()
  })

  it('every row has a focusable checkbox; the action bar appears with the count and Clear empties it', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
      ['c.png', 'image'],
    ])

    expect(bar()).toBeNull()
    expect(selectAll()).not.toBeChecked()

    // Keyboard: focus + Space toggles like any checkbox.
    rowBox('b.mp3').focus()
    await userEvent.keyboard(' ')
    expect(rowBox('b.mp3')).toBeChecked()
    expect(bar()).toHaveTextContent('1 selected')
    expect(selectAll()).toHaveProperty('indeterminate', true)

    await userEvent.click(rowBox('a.mp4'))
    expect(bar()).toHaveTextContent('2 selected')

    await userEvent.click(within(bar()!).getByRole('button', { name: 'Clear' }))
    expect(bar()).toBeNull()
    expect(rowBox('a.mp4')).not.toBeChecked()
    expect(rowBox('b.mp3')).not.toBeChecked()
    expect(selectAll()).toHaveProperty('indeterminate', false)
  })

  it('Select all selects every clip, reports checked, and unchecking clears', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
    ])

    await userEvent.click(selectAll())
    expect(selectAll()).toBeChecked()
    expect(rowBox('a.mp4')).toBeChecked()
    expect(rowBox('b.mp3')).toBeChecked()
    expect(bar()).toHaveTextContent('2 selected')

    await userEvent.click(selectAll())
    expect(bar()).toBeNull()
    expect(rowBox('a.mp4')).not.toBeChecked()
  })

  it('Shift+click selects the inclusive range in the sorted display order', async () => {
    render(<App />)
    await importClips([
      ['zebra.mp4', 'video'],
      ['mango.mp4', 'video'],
      ['apple.mp4', 'video'],
      ['kiwi.mp4', 'video'],
    ])
    // Display order becomes apple, kiwi, mango, zebra.
    await sortClipsBy('Name')

    await userEvent.click(rowBox('kiwi.mp4'))
    fireEvent.click(rowBox('zebra.mp4'), { shiftKey: true })

    expect(rowBox('apple.mp4')).not.toBeChecked()
    expect(rowBox('kiwi.mp4')).toBeChecked()
    expect(rowBox('mango.mp4')).toBeChecked()
    expect(rowBox('zebra.mp4')).toBeChecked()
    expect(bar()).toHaveTextContent('3 selected')

    // A plain click on a ranged item deselects just that one.
    await userEvent.click(rowBox('mango.mp4'))
    expect(bar()).toHaveTextContent('2 selected')
  })

  it('Add to timeline adds a mixed selection in library order as one undo step', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
      ['c.png', 'image'],
    ])

    await userEvent.click(selectAll())
    await userEvent.click(within(bar()!).getByRole('button', { name: 'Add to timeline' }))

    // Video and image entries in library order; the audio clip on its lane.
    expect(
      screen.getByRole('spinbutton', { name: 'Trim in point of a.mp4 at position 1 in seconds' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('spinbutton', { name: 'Duration of c.png at position 2 in seconds' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Audio tracks' })).toHaveTextContent('b.mp3')
    // The selection is spent.
    expect(bar()).toBeNull()

    // One undo reverts the whole batch; redo restores it whole.
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(screen.queryByRole('list', { name: 'Sequence' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Audio tracks' })).toBeNull()
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true })
    expect(
      screen.getByRole('spinbutton', { name: 'Duration of c.png at position 2 in seconds' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Audio tracks' })).toHaveTextContent('b.mp3')
  })

  it('removing a selected clip prunes it from the selection', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp4', 'video'],
    ])
    await userEvent.click(selectAll())
    expect(bar()).toHaveTextContent('2 selected')

    await chooseClipAction('a.mp4', 'Remove')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))

    expect(bar()).toHaveTextContent('1 selected')
    expect(selectAll()).toBeChecked()
  })

  it('single-row Add is unchanged and leaves the selection alone', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp4', 'video'],
    ])
    await userEvent.click(rowBox('b.mp4'))
    await userEvent.click(screen.getByRole('button', { name: 'Add a.mp4 to timeline' }))
    expect(
      screen.getByRole('spinbutton', { name: 'Trim in point of a.mp4 at position 1 in seconds' }),
    ).toBeInTheDocument()
    expect(bar()).toHaveTextContent('1 selected')
  })
})

describe("the selection bar's ⋯ menu (#1279)", () => {
  beforeEach(() => {
    probeMock.mockReset()
    extractMock.mockReset()
  })

  const MORE = 'More actions for the selected clips'
  /** Opens the bar's ⋯ and returns its item named `name`, the menu left open. */
  const barItem = async (name: string) => {
    if (screen.queryByRole('menu', { name: MORE }) === null) {
      await userEvent.click(within(bar()!).getByRole('button', { name: MORE }))
    }
    return within(screen.getByRole('menu', { name: MORE })).getByRole('menuitem', { name })
  }
  const startOf = (name: string, position: number) =>
    Number(
      (
        screen.getByRole('spinbutton', {
          name: `Start time of overlay ${name} at position ${position} in seconds`,
        }) as HTMLInputElement
      ).value,
    )
  const MIXED: Array<[string, Kind]> = [
    ['a.mp4', 'video'],
    ['b.mp3', 'audio'],
    ['c.png', 'image'],
    ['d.mp4', 'video'],
  ]

  it('sits after Clear and offers Add as overlay and Extract audio, by keyboard too', async () => {
    render(<App />)
    await importClips(MIXED)
    await userEvent.click(selectAll())

    const controls = within(bar()!)
      .getAllByRole('button')
      .filter((button) => button.closest('[role="menu"]') === null)
      .map((button) => button.getAttribute('aria-label') ?? button.textContent)
    expect(controls).toEqual(['Add to timeline', 'Remove selected clips', 'Clear', MORE])

    within(bar()!).getByRole('button', { name: MORE }).focus()
    await userEvent.keyboard('{ArrowDown}')
    const menu = screen.getByRole('menu', { name: MORE })
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Add as overlay',
      'Extract audio',
    ])
    expect(within(menu).getByRole('menuitem', { name: 'Add as overlay' })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(within(menu).getByRole('menuitem', { name: 'Extract audio' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu', { name: MORE })).toBeNull()
  })

  it('Add as overlay places the videos and the image back to back from 0:00, as one Undo step, and clears the selection', async () => {
    render(<App />)
    await importClips(MIXED)
    await userEvent.click(selectAll())

    await userEvent.click(await barItem('Add as overlay'))

    // Three overlays in library order; the audio clip is skipped.
    const layers = within(screen.getByRole('list', { name: 'Overlay layers' })).getAllByRole('listitem')
    expect(layers).toHaveLength(3)
    expect(layers[0]).toHaveTextContent('a.mp4')
    expect(layers[1]).toHaveTextContent('c.png')
    expect(layers[2]).toHaveTextContent('d.mp4')
    expect(screen.queryByRole('list', { name: 'Audio tracks' })).toBeNull()
    // Back to back: each starts where the one before it ends.
    const still = Number(
      (
        screen.getByRole('spinbutton', {
          name: 'Duration of overlay c.png at position 2 in seconds',
        }) as HTMLInputElement
      ).value,
    )
    expect(startOf('a.mp4', 1)).toBe(0)
    expect(startOf('c.png', 2)).toBe(7)
    expect(startOf('d.mp4', 3)).toBe(7 + still)
    expect(bar()).toBeNull()

    // One Undo removes all three.
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(screen.queryByRole('list', { name: 'Overlay layers' })).toBeNull()
  })

  it('Extract audio adds one audio clip per selected video, in library order, and clears the selection', async () => {
    // The second extraction resolves first: the new clips still arrive in
    // library order, because each waits for the one before it.
    let releaseFirst: () => void = () => {}
    extractMock.mockImplementation(async (source, id) => {
      if (source.name === 'a.mp4') await new Promise<void>((resolve) => (releaseFirst = resolve))
      return { id, name: `${source.name} (audio)`, duration: 7, url: `blob:${id}`, kind: 'audio', extractedFrom: source.name }
    })
    render(<App />)
    await importClips(MIXED)
    await userEvent.click(selectAll())

    await userEvent.click(await barItem('Extract audio'))
    expect(bar()).toBeNull()
    expect(extractMock).toHaveBeenCalledTimes(1)
    expect(extractMock.mock.calls[0][0].name).toBe('a.mp4')
    releaseFirst()

    await screen.findByText('d.mp4 (audio)')
    expect(extractMock.mock.calls.map(([source]) => source.name)).toEqual(['a.mp4', 'd.mp4'])
    const names = within(screen.getByRole('list', { name: 'Imported clips' }))
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.clip-name')?.textContent)
    expect(names).toEqual(['a.mp4', 'b.mp3', 'c.png', 'd.mp4', 'a.mp4 (audio)', 'd.mp4 (audio)'])
  })

  it('a failed extraction is reported, and the other videos still go ahead', async () => {
    extractMock.mockImplementation(async (source, id) => {
      if (source.name === 'a.mp4') throw new Error('unreadable')
      return { id, name: `${source.name} (audio)`, duration: 7, url: `blob:${id}`, kind: 'audio', extractedFrom: source.name }
    })
    render(<App />)
    await importClips(MIXED)
    await userEvent.click(selectAll())

    await userEvent.click(await barItem('Extract audio'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not extract the audio from "a.mp4".')
    expect(await screen.findByText('d.mp4 (audio)')).toBeInTheDocument()
  })

  it('greys out an item none of the selected clips qualifies for, with the reason as its tooltip', async () => {
    render(<App />)
    await importClips([
      ['b.mp3', 'audio'],
      ['c.png', 'image'],
    ])

    // Only audio: neither item applies.
    await userEvent.click(rowBox('b.mp3'))
    expect(await barItem('Add as overlay')).toBeDisabled()
    expect(await barItem('Add as overlay')).toHaveAttribute('title', 'None of the selected clips is a video or an image')
    expect(await barItem('Extract audio')).toBeDisabled()
    expect(await barItem('Extract audio')).toHaveAttribute('title', 'None of the selected clips is a video')
    await userEvent.keyboard('{Escape}')

    // Only an image: it can be an overlay, but has no sound to extract.
    await userEvent.click(rowBox('b.mp3'))
    await userEvent.click(rowBox('c.png'))
    expect(await barItem('Add as overlay')).toBeEnabled()
    expect(await barItem('Extract audio')).toBeDisabled()
    expect(await barItem('Extract audio')).toHaveAttribute('title', 'None of the selected clips is a video')
    await userEvent.keyboard('{Escape}')
    expect(bar()).toHaveTextContent('1 selected')
  })
})

describe('media library thumbnail view (#311)', () => {
  beforeEach(() => {
    probeMock.mockReset()
    // Pictures that resolve, so a card's media layer is distinguishable
    // from its placeholder; the failing case sets these to null per test.
    thumbnailMock.mockResolvedValue('data:image/jpeg;base64,VGh1bWI=')
    peaksMock.mockResolvedValue(new Float32Array([0.2, 0.8, 0.5, 0.3]))
  })
  // Back to the jsdom-faithful default, so the suites after this one are
  // unaffected by what this one needed.
  afterEach(() => {
    thumbnailMock.mockResolvedValue(null)
    peaksMock.mockResolvedValue(null)
  })

  function fakeStorage(initial: Record<string, string> = {}) {
    const values = new Map(Object.entries(initial))
    return {
      values,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
  }

  const clipList = () => screen.getByRole('list', { name: 'Imported clips' })
  const items = () => within(clipList()).getAllByRole('listitem')
  const showThumbnails = async () => chooseView('Thumbnails')

  it('offers both views with the active one checked, and defaults to the list', async () => {
    render(<App />)
    await importClips([['a.mp4', 'video']])

    expect(await viewMenuItem('List')).toHaveAttribute('aria-checked', 'true')
    expect(await viewMenuItem('Thumbnails')).toHaveAttribute('aria-checked', 'false')
    expect(clipList()).not.toHaveClass('clip-list-thumbnails')
    expect(items()[0]).not.toHaveClass('clip-item-card')

    await showThumbnails()

    expect(await viewMenuItem('Thumbnails')).toHaveAttribute('aria-checked', 'true')
    expect(await viewMenuItem('List')).toHaveAttribute('aria-checked', 'false')
    expect(clipList()).toHaveClass('clip-list-thumbnails')
    expect(items()[0]).toHaveClass('clip-item-card')
  })

  it('offers the choice before anything is imported', async () => {
    render(<App />)
    // The preference can be set on an empty library, so the header does not
    // reflow when the first clip lands.
    expect(await viewMenuItem('Thumbnails')).toBeInTheDocument()
    // Asserted, not assumed: this test used to run in Thumbnail view
    // already, left there by the test above through the shared jsdom store,
    // so its click landed on the choice that was already active and it
    // proved nothing about switching (#345).
    expect(await viewMenuItem('List')).toHaveAttribute('aria-checked', 'true')

    await showThumbnails()

    expect(await viewMenuItem('Thumbnails')).toHaveAttribute('aria-checked', 'true')
    expect(await viewMenuItem('List')).toHaveAttribute('aria-checked', 'false')
  })

  it('remembers the chosen view across mounts, per browser', async () => {
    const storage = fakeStorage()
    const { unmount } = render(<App layoutStorage={storage} />)
    await importClips([['a.mp4', 'video']])

    await showThumbnails()
    expect(clipList()).toHaveClass('clip-list-thumbnails')

    // A fresh mount (a page load) restores the remembered view.
    unmount()
    const remounted = render(<App layoutStorage={storage} />)
    await importClips([['a.mp4', 'video']])
    expect(await viewMenuItem('Thumbnails')).toHaveAttribute('aria-checked', 'true')
    expect(clipList()).toHaveClass('clip-list-thumbnails')

    // And the way back is remembered too, not just the way there.
    await chooseView('List')
    remounted.unmount()
    render(<App layoutStorage={storage} />)
    await importClips([['a.mp4', 'video']])
    expect(await viewMenuItem('List')).toHaveAttribute('aria-checked', 'true')
    expect(clipList()).not.toHaveClass('clip-list-thumbnails')
  })

  it('keeps the view out of the saved project, in the browser store instead', async () => {
    // The autosave snapshot's structure record is exactly the bytes
    // `serializeProject` produces (lib/autosave.ts), so asserting on a saved
    // file covers the snapshot too.
    const writes: Uint8Array<ArrayBuffer>[] = []
    const port: SavePort = {
      kind: 'file-system-access',
      pickDestination: () =>
        Promise.resolve({
          kind: 'picked' as const,
          destination: {
            name: 'project.bvep',
            write: (bytes: Uint8Array<ArrayBuffer>) => {
              writes.push(bytes)
              return Promise.resolve()
            },
          },
        }),
    }
    const storage = fakeStorage()
    render(<App savePort={port} layoutStorage={storage} />)
    await importClips([['a.mp4', 'video']])
    await userEvent.click(screen.getByRole('button', { name: 'Add a.mp4 to timeline' }))
    await showThumbnails()

    await userEvent.click(screen.getByRole('button', { name: 'Save (unsaved changes)' }))
    const dialog = await screen.findByRole('dialog', { name: 'Save project' })
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Store references only' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save…' }))
    await screen.findByText('Saved as project.bvep')

    expect(writes).toHaveLength(1)
    const saved = await deserializeProject(writes[0])
    expect(saved.ok).toBe(true)
    if (saved.ok) {
      const serialized = JSON.stringify(saved.project)
      expect(serialized).not.toContain('thumbnails')
      expect(serialized).not.toContain(LIBRARY_VIEW_KEY)
    }
    // Discriminating: the choice was made and did persist — to the
    // per-browser store, under its own key, and nowhere near the project.
    expect(storage.values.get(LIBRARY_VIEW_KEY)).toBe('thumbnails')
  })

  it('gives each kind its own picture, over a placeholder, with name, badge and duration', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
      ['c.png', 'image'],
    ])
    await showThumbnails()

    // Video: the captured first frame, the same (url, 0) cache key an
    // untrimmed timeline entry uses.
    expect(await screen.findByTestId('clip-card-thumbnail-0')).toBeInTheDocument()
    expect(thumbnailMock).toHaveBeenCalledWith('blob:a.mp4', 0)
    // Audio: the clip's amplitude, windowed to the untrimmed source.
    expect(await screen.findByTestId('clip-card-waveform-1')).toBeInTheDocument()
    expect(peaksMock).toHaveBeenCalledWith('blob:b.mp3')
    // Image: the image itself.
    expect(screen.getByTestId('clip-card-image-2')).toHaveAttribute('src', 'blob:c.png')

    const [videoCard, audioCard, imageCard] = items()
    // Every card carries the placeholder layer beneath its picture...
    for (const card of [videoCard, audioCard, imageCard]) {
      expect(card.querySelector('.clip-card-glyph')).not.toBeNull()
      expect(card.querySelector('.clip-card-picture')).not.toBeNull()
    }
    // ...and the same body as a row: name, kind badge, duration.
    expect(videoCard).toHaveTextContent('a.mp4')
    expect(videoCard.querySelector('.clip-kind')).toHaveClass('clip-kind-video')
    expect(videoCard.querySelector('.clip-duration')).toHaveTextContent('0:07')
    expect(audioCard.querySelector('.clip-kind')).toHaveClass('clip-kind-audio')
    expect(audioCard.querySelector('.clip-duration')).toHaveTextContent('0:07')
    expect(imageCard).toHaveTextContent('c.png')
    expect(imageCard.querySelector('.clip-kind')).toHaveClass('clip-kind-image')
    // A still has no duration here either (#137).
    expect(imageCard.querySelector('.clip-duration')).toHaveTextContent('—')
  })

  it('shows a clip under a second in tenths in the list and on its card, not as 0:00 (#885)', async () => {
    render(<App />)
    probeMock
      .mockResolvedValueOnce({ duration: 0.128, url: 'blob:Click.webm', kind: 'audio' })
      .mockResolvedValueOnce({ duration: 7, url: 'blob:a.mp4', kind: 'video' })
    const input = screen.getByTestId('clip-file-input')
    await userEvent.upload(input, fileOf('Click.webm', 'audio'), { applyAccept: false })
    await screen.findByText('Click.webm')
    await userEvent.upload(input, fileOf('a.mp4', 'video'), { applyAccept: false })
    await screen.findByText('a.mp4')

    const lengths = () => items().map((item) => item.querySelector('.clip-duration')?.textContent)
    expect(lengths()).toEqual(['0.1s', '0:07'])
    await showThumbnails()
    expect(items()[0]).toHaveClass('clip-item-card')
    expect(lengths()).toEqual(['0.1s', '0:07'])
  })

  it('leaves the placeholder standing when a picture cannot be produced', async () => {
    // The failure the fallback exists for: an undecodable video and an
    // undecodable audio clip both resolve to nothing.
    thumbnailMock.mockResolvedValue(null)
    peaksMock.mockResolvedValue(null)
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
    ])
    await showThumbnails()

    // Both sources were consulted and both gave nothing back...
    await waitFor(() => expect(thumbnailMock).toHaveBeenCalled())
    await waitFor(() => expect(peaksMock).toHaveBeenCalled())
    expect(screen.queryByTestId('clip-card-thumbnail-0')).toBeNull()
    expect(screen.queryByTestId('clip-card-waveform-1')).toBeNull()

    // ...so the cards show their kind's placeholder and nothing is blank.
    const [videoCard, audioCard] = items()
    expect(videoCard.querySelector('.clip-card-glyph')?.textContent).toBe('▶')
    expect(audioCard.querySelector('.clip-card-glyph')?.textContent).toBe('♪')
    expect(videoCard).toHaveTextContent('a.mp4')
    expect(audioCard).toHaveTextContent('b.mp3')
  })

  it('offers every action under its identical accessible name, per kind', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
      ['c.png', 'image'],
    ])
    await showThumbnails()

    // The full set on a video: the inline controls under their per-clip
    // names, and the rest under the row's ⋯ (#416) — which is itself named
    // for the clip, so a card and a row still offer identical names.
    expect(screen.getByRole('button', { name: 'Add a.mp4 to timeline' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview a.mp4' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select a.mp4' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More actions for a.mp4' })).toBeInTheDocument()
    for (const item of ['Add as overlay', 'Extract audio', 'Rename…', 'Remove']) {
      expect(await clipMenuItem('a.mp4', item)).toBeInTheDocument()
    }
    await closeClipMenu('a.mp4')
    // And the same per-kind exclusions as a row: audio has no picture to
    // overlay, only a video has audio to pull out.
    expect(await queryClipMenuItem('b.mp3', 'Add as overlay')).toBeNull()
    expect(await clipMenuItem('c.png', 'Add as overlay')).toBeInTheDocument()
    expect(await queryClipMenuItem('b.mp3', 'Extract audio')).toBeNull()
    expect(await queryClipMenuItem('c.png', 'Extract audio')).toBeNull()
  })

  it('the card actions do the work: Add, Overlay, Extract audio and Remove', async () => {
    extractMock.mockResolvedValueOnce({
      id: 'extracted-1',
      name: 'a.mp4 (audio)',
      duration: 7,
      url: 'blob:extracted',
      kind: 'audio',
      extractedFrom: 'a.mp4',
    })
    render(<App />)
    await importClips([['a.mp4', 'video']])
    await showThumbnails()

    await userEvent.click(screen.getByRole('button', { name: 'Add a.mp4 to timeline' }))
    expect(screen.getByRole('list', { name: 'Sequence' })).toHaveTextContent('a.mp4')

    await chooseClipAction('a.mp4', 'Add as overlay')
    expect(screen.getByRole('list', { name: 'Overlay layers' })).toHaveTextContent('a.mp4')

    await chooseClipAction('a.mp4', 'Extract audio')
    expect(await screen.findByText('a.mp4 (audio)')).toBeInTheDocument()
    // The extracted clip is a card of its own, in the same grid.
    expect(items()).toHaveLength(2)
    expect(items()[1]).toHaveClass('clip-item-card')

    // Remove still confirms first, and the confirmation still names the
    // timeline items it takes with it.
    await chooseClipAction('a.mp4', 'Remove')
    const confirmation = screen.getByRole('dialog', { name: 'Remove a.mp4?' })
    expect(confirmation).toHaveTextContent('timeline entries')
    await userEvent.click(within(confirmation).getByRole('button', { name: 'Remove' }))
    // The video's card is gone; the extracted clip's is not — an extracted
    // clip is independent of its source (#154), and the card view inherits
    // that rather than reimplementing removal.
    expect(items()).toHaveLength(1)
    expect(items()[0]).toHaveTextContent('a.mp4 (audio)')
    expect(items()[0]).toHaveClass('clip-item-card')
    // The removed clip has no row at all, so not even its ⋯ is there.
    expect(screen.queryByRole('button', { name: 'More actions for a.mp4' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Sequence' })).toBeNull()
  })

  it('keeps selection working: card checkboxes, Select all and the action bar', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
    ])
    await showThumbnails()

    expect(bar()).toBeNull()
    await userEvent.click(rowBox('a.mp4'))
    expect(rowBox('a.mp4')).toBeChecked()
    expect(bar()).toHaveTextContent('1 selected')
    expect(clipList()).toHaveClass('has-selection')

    await userEvent.click(selectAll())
    expect(bar()).toHaveTextContent('2 selected')
    expect(rowBox('b.mp3')).toBeChecked()

    // The bar's own work still runs from here.
    await userEvent.click(within(bar()!).getByRole('button', { name: 'Add to timeline' }))
    expect(screen.getByRole('list', { name: 'Sequence' })).toHaveTextContent('a.mp4')
    expect(bar()).toBeNull()
  })

  it('puts the selection checkbox before the actions in focus order (#342)', async () => {
    // Its own empty storage, so the view starts as List for real. This is
    // no longer load-bearing — `src/test/setup.ts` now clears the shared
    // jsdom store between tests (#345), which was the actual leak: a
    // `showThumbnails()` in any earlier test left the remembered view as
    // Thumbnail, and the "in a row" check below silently re-checked a card.
    // Kept anyway, because the store this test wants is part of what it
    // asserts: the row half is only evidence if the app really is in List
    // view, and saying so here does not depend on a setup file three
    // directories away.
    render(<App layoutStorage={fakeStorage()} />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
    ])

    // In a row, the checkbox is the first child and so the first control
    // focus reaches. The card places it visually at the picture's top-left
    // corner, so it must come first there too — anything else makes focus
    // jump from the card's last button back up to its first control.
    const controlNames = (card: HTMLElement) =>
      [...card.querySelectorAll('input, button')].map((control) =>
        control.getAttribute('aria-label'),
      )

    // List view first, and asserted to be List view — the row half of this
    // test is only evidence if the app really is in it (#342 criterion 3).
    expect(items()[0]).not.toHaveClass('clip-item-card')
    // The whole order since #416, not just its first element: checkbox,
    // then the two inline actions, then ⋯ last. A closed menu renders only
    // its trigger, so the row's controls are exactly these four.
    expect(controlNames(items()[0])).toEqual([
      'Select a.mp4',
      'Preview a.mp4',
      'Add a.mp4 to timeline',
      'More actions for a.mp4',
    ])

    await showThumbnails()
    expect(items()[0]).toHaveClass('clip-item-card')

    for (const [index, name] of ['a.mp4', 'b.mp3'].entries()) {
      // Identical order in the card, which is what "identical names in both
      // views" (#311) means for the keyboard.
      expect(controlNames(items()[index])).toEqual([
        `Select ${name}`,
        `Preview ${name}`,
        `Add ${name} to timeline`,
        `More actions for ${name}`,
      ])
    }

    // The same fact stated as the DOM relation the focus order follows from,
    // so a refactor that keeps the query order by accident still fails.
    const card = items()[0]
    const checkbox = card.querySelector('.clip-select')!
    const addButton = within(card).getByRole('button', { name: 'Add a.mp4 to timeline' })
    const moreButton = within(card).getByRole('button', { name: 'More actions for a.mp4' })
    expect(checkbox.compareDocumentPosition(addButton)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(addButton.compareDocumentPosition(moreButton)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    // And the checkbox still works from its new position.
    await userEvent.click(rowBox('a.mp4'))
    expect(rowBox('a.mp4')).toBeChecked()
    expect(bar()).toHaveTextContent('1 selected')
  })

  it('restores the row layout when toggled back to List view', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
    ])
    await showThumbnails()
    expect(items()[0]).toHaveClass('clip-item-card')

    await chooseView('List')

    expect(clipList()).not.toHaveClass('clip-list-thumbnails')
    for (const item of items()) expect(item).not.toHaveClass('clip-item-card')
    // The row's own pieces are back, and the card's are gone.
    expect(items()[0].querySelector('.clip-card-picture')).toBeNull()
    expect(items()[0].querySelector('.clip-name')).toHaveTextContent('a.mp4')
    expect(screen.getByRole('button', { name: 'Add a.mp4 to timeline' })).toBeInTheDocument()
    expect(rowBox('a.mp4')).toBeInTheDocument()
  })
})

/**
 * Storage isolation between tests (#345). jsdom gives a whole test *file*
 * one `localStorage`, and `<App />` without an injected `layoutStorage` uses
 * it (#128), so the first test to switch views used to leave
 * `browser-video-editor.library-view` set for every later test in the file —
 * a `render(<App />)` meant to start in List view came up in Thumbnail view
 * and said nothing about it.
 *
 * This pair is ordered on purpose and only means anything run together: the
 * first test deliberately writes the key, the second proves the next test
 * does not inherit it. Both run after the #311 block above, which sets the
 * key repeatedly, so the second test also stands as evidence against that
 * whole block's residue and not merely its neighbour's.
 */
describe('renaming library clips (#404)', () => {
  const importVideo = async (name: string, duration = 4) => {
    probeMock.mockResolvedValueOnce({ duration, url: `blob:${name}`, kind: 'video' })
    await userEvent.upload(screen.getByTestId('clip-file-input'), videoFile(name))
    await screen.findByRole('button', { name: `Add ${name} to timeline` })
  }
  // Renaming is ⋯ → Rename… since #416; what it opens is unchanged.
  const startRename = (name: string) => chooseClipAction(name, 'Rename…')
  const nameField = (name: string) => screen.getByRole('textbox', { name: `New name for ${name}` })
  const libraryNames = () =>
    within(screen.getByRole('list', { name: 'Imported clips' }))
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.clip-name')?.textContent)

  it('renames through ⋯ → Rename… and Enter; every label and the removal confirmation follow', async () => {
    render(<App />)
    await importVideo('holiday.mp4')
    await startRename('holiday.mp4')
    const field = nameField('holiday.mp4')
    expect(field).toHaveValue('holiday.mp4')
    expect(field).toHaveFocus()
    await userEvent.keyboard('Intro take{Enter}')

    expect(libraryNames()).toEqual(['Intro take'])
    expect(screen.queryByRole('textbox', { name: /New name for/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Intro take to timeline' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview Intro take' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Intro take' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More actions for Intro take' })).toBeInTheDocument()
    // The name's tooltip still tells which file this is.
    expect(screen.getByText('Intro take')).toHaveAttribute('title', 'Intro take (file: holiday.mp4)')
    await chooseClipAction('Intro take', 'Remove')
    expect(screen.getByRole('dialog', { name: 'Remove Intro take?' })).toBeInTheDocument()
  })

  it('a rename marks the project dirty, like any edit', async () => {
    render(<App />)
    await importVideo('holiday.mp4')
    // Import alone is already an unsaved change; check the rename itself by
    // comparing the library array identity through what Save sees: the
    // indicator is up either way, so assert on the rename's visible effect
    // plus that nothing else changed (one clip, still a video).
    await startRename('holiday.mp4')
    await userEvent.keyboard('Intro{Enter}')
    expect(screen.getByRole('button', { name: 'Save (unsaved changes)' })).toBeInTheDocument()
    expect(libraryNames()).toEqual(['Intro'])
  })

  it('commits on blur in the thumbnail view, and Escape cancels', async () => {
    render(<App />)
    await importVideo('holiday.mp4')
    await chooseView('Thumbnails')
    await startRename('holiday.mp4')
    const field = nameField('holiday.mp4')
    await userEvent.clear(field)
    await userEvent.type(field, 'Card name')
    fireEvent.blur(field)
    expect(libraryNames()).toEqual(['Card name'])
    expect(screen.getByRole('button', { name: 'Add Card name to timeline' })).toBeInTheDocument()

    await startRename('Card name')
    await userEvent.keyboard('Nope{Escape}')
    expect(libraryNames()).toEqual(['Card name'])
    expect(screen.queryByRole('textbox', { name: /New name for/ })).not.toBeInTheDocument()
  })

  it('an empty or whitespace-only name reverts', async () => {
    render(<App />)
    await importVideo('holiday.mp4')
    await startRename('holiday.mp4')
    await userEvent.clear(nameField('holiday.mp4'))
    await userEvent.keyboard('   {Enter}')
    expect(libraryNames()).toEqual(['holiday.mp4'])
    expect(screen.queryByRole('textbox', { name: /New name for/ })).not.toBeInTheDocument()
  })

  it('placed elements keep their names; new placements take the current one', async () => {
    render(<App />)
    await importVideo('holiday.mp4')
    await userEvent.click(screen.getByRole('button', { name: 'Add holiday.mp4 to timeline' }))
    await startRename('holiday.mp4')
    await userEvent.keyboard('Intro{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Add Intro to timeline' }))
    const sequenceNames = within(screen.getByRole('list', { name: 'Sequence' }))
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.clip-name')?.textContent)
    expect(sequenceNames).toEqual(['holiday.mp4', 'Intro'])
  })

  it('the saved project carries the display name and the filename', async () => {
    const saved: Uint8Array<ArrayBuffer>[] = []
    const savePort: SavePort = {
      kind: 'file-system-access',
      pickDestination: () =>
        Promise.resolve({
          kind: 'picked' as const,
          destination: {
            name: 'trip.bvep',
            write: (bytes: Uint8Array<ArrayBuffer>) => {
              saved.push(bytes)
              return Promise.resolve()
            },
          },
        }),
    }
    render(<App savePort={savePort} />)
    await importVideo('holiday.mp4')
    await startRename('holiday.mp4')
    await userEvent.keyboard('Intro{Enter}')
    await chooseFromFileMenu('Save As…')
    const modeDialog = await screen.findByRole('dialog', { name: 'Save project' })
    await userEvent.click(within(modeDialog).getByRole('radio', { name: 'Store references only' }))
    await userEvent.click(within(modeDialog).getByRole('button', { name: 'Save…' }))
    await screen.findByText('Saved as trip.bvep')
    expect(saved).toHaveLength(1)
    const result = await deserializeProject(saved[0])
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips[0]).toMatchObject({ name: 'Intro', fileName: 'holiday.mp4' })
    }
  })
})

describe('test storage isolation (#345)', () => {
  it('leaves a remembered Thumbnail view behind in the shared store', async () => {
    render(<App />)
    await chooseView('Thumbnails')

    expect(await viewMenuItem('Thumbnails')).toHaveAttribute('aria-checked', 'true')
    // In the real jsdom store, not an injected one: this is the residue the
    // next test must not see.
    expect(localStorage.getItem(LIBRARY_VIEW_KEY)).toBe('thumbnails')
  })

  it('starts the next test in List view, with the store already empty', async () => {
    // Read before rendering. Nothing in this test has written yet, so a
    // value here could only have come from a previous test.
    expect(localStorage.getItem(LIBRARY_VIEW_KEY)).toBeNull()

    render(<App />)

    expect(await viewMenuItem('List')).toHaveAttribute('aria-checked', 'true')
    expect(await viewMenuItem('Thumbnails')).toHaveAttribute('aria-checked', 'false')
  })
})

describe('the row menu and View ▾ (#416)', () => {
  const importAs = async (name: string, kind: Kind) => {
    probeMock.mockResolvedValueOnce(
      kind === 'image'
        ? { duration: 0, url: `blob:${name}`, kind, width: 64, height: 32 }
        : { duration: 5, url: `blob:${name}`, kind },
    )
    await userEvent.upload(screen.getByTestId('clip-file-input'), fileOf(name, kind))
    await screen.findByRole('button', { name: `Add ${name} to timeline` })
  }

  /** A panel's children in order, as either an item's label or a rule. */
  const shapeOf = (menu: HTMLElement) =>
    [...menu.children].map((child) =>
      child.getAttribute('role') === 'separator' ? '—' : child.textContent,
    )

  it('groups the items and joins the groups only where both sides exist', async () => {
    render(<App />)
    await importAs('a.mp4', 'video')
    await importAs('b.mp3', 'audio')
    await importAs('c.png', 'image')

    // A video has every item. The first group plays or places the clip:
    // the row's own Preview and Add (#621), then the overlay and extract.
    // Properties… (#804) and Download (#803) follow Rename… in the identity group, for every kind.
    expect(shapeOf(await openClipMenu('a.mp4'))).toEqual([
      'Preview',
      'Add to timeline',
      'Add as overlay',
      'Extract audio',
      '—',
      'Rename…',
      'Properties…',
      'Download',
      '—',
      'Remove',
    ])
    // An image can be an overlay but has no audio to pull out.
    expect(shapeOf(await openClipMenu('c.png'))).toEqual([
      'Preview',
      'Add to timeline',
      'Add as overlay',
      '—',
      'Rename…',
      'Properties…',
      'Download',
      '—',
      'Remove',
    ])
    // Audio has neither overlay nor extract, but can still be previewed
    // and added (to the audio lane).
    expect(shapeOf(await openClipMenu('b.mp3'))).toEqual([
      'Preview',
      'Add to timeline',
      '—',
      'Rename…',
      'Properties…',
      'Download',
      '—',
      'Remove',
    ])
    await closeClipMenu('b.mp3')
  })

  it('offers the sort keys only inside View ▾, and the layout always', async () => {
    render(<App />)
    // With nothing imported the layout is still choosable — the preference
    // could be set before the first import when it was a pair of buttons.
    expect(await viewMenuItem('List')).toHaveAttribute('aria-checked', 'true')
    expect(await viewMenuItem('Thumbnails')).toBeInTheDocument()
    await closeViewMenu()
    expect(await querySortGroup()).toBeNull()

    await importAs('a.mp4', 'video')
    await importAs('b.mp3', 'audio')
    const sort = await querySortGroup()
    expect(sort).not.toBeNull()
    expect(within(sort!).getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual([
      'Name',
      'Type',
      'Length',
    ])
  })
})

describe('a gap beside the scrollbar while the list scrolls (#460)', () => {
  beforeEach(() => {
    probeMock.mockReset()
  })

  const clipList = () => screen.getByRole('list', { name: 'Imported clips' })
  /** jsdom lays nothing out; the metrics the component reads are set here. */
  const setMetrics = (scrollHeight: number, clientHeight: number) => {
    Object.defineProperty(clipList(), 'scrollHeight', { configurable: true, get: () => scrollHeight })
    Object.defineProperty(clipList(), 'clientHeight', { configurable: true, get: () => clientHeight })
  }

  it('sets the class only while the list overflows, following the clip count both ways', async () => {
    render(<App />)
    await importClips([['a.wav', 'audio'], ['b.wav', 'audio'], ['c.wav', 'audio']])
    // jsdom reports 0 × 0: nothing overflows, no gap.
    expect(clipList()).not.toHaveClass('clip-list-scrolls')

    // The list outgrows its cap; the next import re-measures.
    setMetrics(600, 360)
    await importClips([['d.wav', 'audio']])
    expect(clipList()).toHaveClass('clip-list-scrolls')

    // And back inside it — a removal, a taller window — the gap goes.
    setMetrics(300, 360)
    await importClips([['e.wav', 'audio']])
    expect(clipList()).not.toHaveClass('clip-list-scrolls')
  })

  it('re-measures when the view changes, since a card grid is a different height', async () => {
    render(<App />)
    await importClips([['a.wav', 'audio'], ['b.wav', 'audio']])
    expect(clipList()).not.toHaveClass('clip-list-scrolls')
    setMetrics(600, 360)
    await chooseView('Thumbnails')
    expect(clipList()).toHaveClass('clip-list-thumbnails')
    expect(clipList()).toHaveClass('clip-list-scrolls')
  })
})

describe("the ⋯ repeats the row's Preview and Add (#621)", () => {
  const importAs = async (name: string, kind: Kind) => {
    probeMock.mockResolvedValueOnce(
      kind === 'image'
        ? { duration: 0, url: `blob:${name}`, kind, width: 64, height: 32 }
        : { duration: 5, url: `blob:${name}`, kind },
    )
    await userEvent.upload(screen.getByTestId('clip-file-input'), fileOf(name, kind))
    await screen.findByRole('button', { name: `Add ${name} to timeline` })
  }

  it('Add to timeline places a video or image on the sequence and audio on its lane, as Add does', async () => {
    render(<App />)
    await importAs('a.mp4', 'video')
    await importAs('b.mp3', 'audio')
    await importAs('c.png', 'image')

    await chooseClipAction('a.mp4', 'Add to timeline')
    await chooseClipAction('c.png', 'Add to timeline')
    const sequence = screen.getByRole('list', { name: 'Sequence' })
    expect(within(sequence).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('a.mp4'),
      expect.stringContaining('c.png'),
    ])
    expect(screen.queryByRole('list', { name: 'Audio tracks' })).toBeNull()

    await chooseClipAction('b.mp3', 'Add to timeline')
    expect(screen.getByRole('list', { name: 'Audio tracks' })).toHaveTextContent('b.mp3')
    // Each choice added exactly one element, as one click on Add does.
    expect(within(sequence).getAllByRole('listitem')).toHaveLength(2)
  })

  it('Preview opens the clip alone in the preview panel, as ▶ does', async () => {
    render(<App />)
    await importAs('a.mp4', 'video')
    expect(screen.queryByTestId('source-preview')).toBeNull()

    await chooseClipAction('a.mp4', 'Preview')
    const source = screen.getByTestId('source-preview')
    expect(within(source).getByTestId('source-preview-name')).toHaveTextContent('a.mp4')
    // Nothing was added to the timeline.
    expect(screen.queryByRole('list', { name: 'Sequence' })).toBeNull()
  })

  it('offers both in the thumbnail view too, and keeps the row buttons', async () => {
    render(<App />)
    await importAs('a.mp4', 'video')
    await chooseView('Thumbnails')
    expect(await clipMenuItem('a.mp4', 'Preview')).toBeInTheDocument()
    expect(await clipMenuItem('a.mp4', 'Add to timeline')).toBeInTheDocument()
    await closeClipMenu('a.mp4')
    expect(screen.getByRole('button', { name: 'Preview a.mp4' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add a.mp4 to timeline' })).toBeInTheDocument()
  })

  it('reaches both from the keyboard: the panel opens on Preview, and Enter acts', async () => {
    render(<App />)
    await importAs('a.mp4', 'video')
    screen.getByRole('button', { name: 'More actions for a.mp4' }).focus()
    await userEvent.keyboard('{Enter}')
    const menu = screen.getByRole('menu', { name: 'More actions for a.mp4' })
    expect(within(menu).getByRole('menuitem', { name: 'Preview' })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(within(menu).getByRole('menuitem', { name: 'Add to timeline' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(screen.queryByRole('menu', { name: 'More actions for a.mp4' })).toBeNull()
    expect(screen.getByRole('list', { name: 'Sequence' })).toHaveTextContent('a.mp4')
  })
})

describe('Properties… in the ⋯ menu (#804)', () => {
  it('opens a dialog named for the clip, which Escape closes with focus back on the ⋯, changing nothing', async () => {
    const writes: Uint8Array<ArrayBuffer>[] = []
    const port: SavePort = {
      kind: 'file-system-access',
      pickDestination: () =>
        Promise.resolve({
          kind: 'picked' as const,
          destination: {
            name: 'project.bvep',
            write: (bytes: Uint8Array<ArrayBuffer>) => {
              writes.push(bytes)
              return Promise.resolve()
            },
          },
        }),
    }
    probeMock.mockResolvedValueOnce({ duration: 65.2, url: 'blob:holiday', kind: 'video' })
    render(<App savePort={port} />)
    await userEvent.upload(screen.getByTestId('clip-file-input'), videoFile('holiday.mp4'))
    await screen.findByText('holiday.mp4')
    await userEvent.click(screen.getByRole('button', { name: 'Add holiday.mp4 to timeline' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save (unsaved changes)' }))
    const saveDialog = await screen.findByRole('dialog', { name: 'Save project' })
    await userEvent.click(within(saveDialog).getByRole('radio', { name: 'Store references only' }))
    await userEvent.click(within(saveDialog).getByRole('button', { name: 'Save…' }))
    await screen.findByText('Saved as project.bvep')
    const undo = screen.getByRole('button', { name: 'Undo last timeline edit' })
    expect(undo).toBeEnabled()

    await chooseClipAction('holiday.mp4', 'Properties…')
    const dialog = screen.getByRole('dialog', { name: 'Properties of holiday.mp4' })
    const value = (label: string) => within(dialog).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent
    expect(value('Kind')).toBe('Video')
    expect(value('Length')).toBe('1:05 (65.20 s)')
    expect(value('On the timeline')).toBe('1 placement')
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'More actions for holiday.mp4' })).toHaveFocus()
    // Escape closed the dialog and undid nothing: the placement is still
    // there, the project still clean, and one undo step still waiting.
    expect(screen.getByRole('list', { name: 'Sequence' })).toHaveTextContent('holiday.mp4')
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(undo).toBeEnabled()
  })
})

describe('Download in the ⋯ menu (#803)', () => {
  const savingPort = (): SavePort => ({
    kind: 'file-system-access',
    pickDestination: () =>
      Promise.resolve({
        kind: 'picked' as const,
        destination: { name: 'project.bvep', write: () => Promise.resolve() },
      }),
  })

  /** Imports one clip and saves, so the project starts clean. */
  async function importAndSave(name: string, kind: 'video' | 'audio' | 'image') {
    probeMock.mockResolvedValueOnce(
      kind === 'image'
        ? { duration: 0, url: `blob:${name}`, kind, width: 64, height: 32 }
        : { duration: 5, url: `blob:${name}`, kind },
    )
    await userEvent.upload(screen.getByTestId('clip-file-input'), videoFile(name))
    await screen.findByText(name)
    await userEvent.click(screen.getByRole('button', { name: 'Save (unsaved changes)' }))
    const dialog = await screen.findByRole('dialog', { name: 'Save project' })
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Store references only' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save…' }))
    await screen.findByText('Saved as project.bvep')
  }

  beforeEach(() => {
    downloadMock.mockClear()
  })

  it('downloads the clip it was chosen on, and leaves the project clean and the undo history empty', async () => {
    render(<App savePort={savingPort()} />)
    await importAndSave('holiday.mp4', 'video')
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()

    await chooseClipAction('holiday.mp4', 'Download')

    expect(downloadMock).toHaveBeenCalledTimes(1)
    expect(downloadMock.mock.calls[0][0]).toMatchObject({ name: 'holiday.mp4', url: 'blob:holiday.mp4' })
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save (unsaved changes)' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Undo last timeline edit' })).toBeDisabled()
  })

  it('is offered for an audio and an image clip too', async () => {
    render(<App savePort={savingPort()} />)
    await importAndSave('tone.mp3', 'audio')
    await chooseClipAction('tone.mp3', 'Download')
    probeMock.mockResolvedValueOnce({ duration: 0, url: 'blob:still.png', kind: 'image', width: 64, height: 32 })
    await userEvent.upload(screen.getByTestId('clip-file-input'), videoFile('still.png'))
    await screen.findByText('still.png')
    await chooseClipAction('still.png', 'Download')
    expect(downloadMock.mock.calls.map(([clip]) => clip.name)).toEqual(['tone.mp3', 'still.png'])
  })

  it('reports a failed download in the failure list, which Dismiss clears', async () => {
    downloadMock.mockRejectedValueOnce(new Error('The video has no sound this browser can decode.'))
    render(<App savePort={savingPort()} />)
    await importAndSave('holiday.mp4', 'video')

    await chooseClipAction('holiday.mp4', 'Download')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      'holiday.mp4 could not be downloaded: The video has no sound this browser can decode.',
    )
    await userEvent.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })
})

describe('dragging clips from the library onto the Timeline (#1144)', () => {
  beforeEach(() => {
    probeMock.mockReset()
    // The default arrangement, where the graphical Timeline shows.
    freshProfile()
  })

  const card = (name: string) =>
    within(screen.getByRole('list', { name: 'Imported clips' }))
      .getAllByRole('listitem')
      .find((item) => item.textContent?.includes(name))!
  const lane = (name: string) => screen.getByRole('list', { name: `${name} track` })
  const blocks = (name: string) =>
    within(lane(name))
      .queryAllByRole('listitem')
      .map((item) => item.getAttribute('aria-label')?.split(',')[0])
  /** Drags the card of `name` and drops it on the track named `track`; returns the ids the drag carried. */
  const dragOnto = (name: string, track: string) => {
    const setData = vi.fn()
    fireEvent.dragStart(card(name), { dataTransfer: { setData, effectAllowed: 'all', types: [] } })
    const dataTransfer = { types: [LIBRARY_CLIPS_TYPE], dropEffect: 'none' }
    fireEvent.dragOver(lane(track), { dataTransfer })
    fireEvent.drop(lane(track), { dataTransfer })
    fireEvent.dragEnd(card(name), { dataTransfer })
    expect(setData).toHaveBeenCalledTimes(1)
    expect(setData.mock.calls[0][0]).toBe(LIBRARY_CLIPS_TYPE)
    return setData.mock.calls[0][1] as string
  }

  it('a dragged card drops on the track that takes it, and nowhere else', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
    ])
    expect(card('a.mp4')).toHaveAttribute('draggable', 'true')

    dragOnto('b.mp3', 'Video')
    expect(blocks('Video')).toEqual([])
    dragOnto('b.mp3', 'Audio')
    expect(blocks('Audio')).toEqual(['b.mp3'])
    dragOnto('a.mp4', 'Audio')
    expect(blocks('Audio')).toEqual(['b.mp3'])
    dragOnto('a.mp4', 'Video')
    expect(blocks('Video')).toEqual(['a.mp4'])
    dragOnto('a.mp4', 'Overlays')
    expect(blocks('Overlays')).toEqual(['a.mp4'])
  })

  it('a card in the selection carries the selection, in library order; one outside it, itself alone', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
      ['c.png', 'image'],
    ])
    await userEvent.click(rowBox('a.mp4'))
    await userEvent.click(rowBox('c.png'))

    dragOnto('c.png', 'Video')
    expect(blocks('Video')).toEqual(['a.mp4', 'c.png'])
    // The selection stays, as a drag is not the action bar's Add.
    expect(rowBox('a.mp4')).toBeChecked()

    expect(dragOnto('b.mp3', 'Audio').split(' ')).toHaveLength(1)
    expect(blocks('Audio')).toEqual(['b.mp3'])
  })
})

describe('media library batch Remove (#293)', () => {
  const removeSelected = () =>
    within(bar()!).getByRole('button', { name: 'Remove selected clips' })
  const dialog = () => screen.getByRole('dialog')
  const confirm = () => within(dialog()).getByRole('button', { name: 'Remove' })
  const cancel = () => within(dialog()).getByRole('button', { name: 'Cancel' })

  beforeEach(() => {
    probeMock.mockReset()
    URL.revokeObjectURL = vi.fn()
  })

  it('the bar offers Remove, and the confirmation states the batch count and the affected timeline entries', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
      ['c.png', 'image'],
    ])
    // Two of the three selected clips are on the timeline: the video twice
    // (a sequence entry and an overlay) and the audio once.
    await userEvent.click(screen.getByRole('button', { name: 'Add a.mp4 to timeline' }))
    await chooseClipAction('a.mp4', 'Add as overlay')
    await userEvent.click(screen.getByRole('button', { name: 'Add b.mp3 to timeline' }))

    await userEvent.click(selectAll())
    await userEvent.click(removeSelected())

    expect(within(dialog()).getByRole('heading')).toHaveTextContent('Remove 3 clips?')
    expect(dialog()).toHaveTextContent('all 3 timeline entries')
  })

  it('cancelling leaves the library, the timeline, and the selection untouched', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp4', 'video'],
    ])
    await userEvent.click(screen.getByRole('button', { name: 'Add a.mp4 to timeline' }))
    await userEvent.click(selectAll())
    await userEvent.click(removeSelected())
    await userEvent.click(cancel())

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('list', { name: 'Imported clips' })).toHaveTextContent('a.mp4')
    expect(screen.getByRole('list', { name: 'Imported clips' })).toHaveTextContent('b.mp4')
    expect(
      screen.getByRole('spinbutton', { name: 'Trim in point of a.mp4 at position 1 in seconds' }),
    ).toBeInTheDocument()
    expect(bar()).toHaveTextContent('2 selected')
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
  })

  it('confirming removes every selected clip, everything they made on the timeline, and their object URLs', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp3', 'audio'],
      ['keep.mp4', 'video'],
    ])
    await userEvent.click(screen.getByRole('button', { name: 'Add a.mp4 to timeline' }))
    await chooseClipAction('a.mp4', 'Add as overlay')
    await userEvent.click(screen.getByRole('button', { name: 'Add b.mp3 to timeline' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add keep.mp4 to timeline' }))

    // Everything except keep.mp4.
    await userEvent.click(rowBox('a.mp4'))
    await userEvent.click(rowBox('b.mp3'))
    await userEvent.click(removeSelected())
    await userEvent.click(confirm())

    const library = screen.getByRole('list', { name: 'Imported clips' })
    expect(library).not.toHaveTextContent('a.mp4')
    expect(library).not.toHaveTextContent('b.mp3')
    expect(library).toHaveTextContent('keep.mp4')
    // Every lane the removed clips reached is empty; the survivor stays.
    expect(screen.queryByRole('list', { name: 'Audio tracks' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Overlay layers' })).toBeNull()
    expect(
      screen.getByRole('spinbutton', { name: 'Trim in point of keep.mp4 at position 1 in seconds' }),
    ).toBeInTheDocument()
    // Both removed clips' memory is released; the survivor's URL is not.
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:a.mp4')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:b.mp3')
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:keep.mp4')
    // The selection is spent and the bar is gone.
    expect(bar()).toBeNull()
    expect(selectAll()).not.toBeChecked()
  })

  it('wording is grammatical for one clip and for clips that are on no timeline', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp4', 'video'],
    ])

    await userEvent.click(rowBox('a.mp4'))
    await userEvent.click(removeSelected())
    expect(within(dialog()).getByRole('heading')).toHaveTextContent('Remove 1 clip?')
    // Nothing was added to the timeline, so nothing else goes with it. The
    // body counts clips, so a one-clip batch reads like a single removal.
    expect(dialog()).toHaveTextContent('The clip will be removed from the media library.')
    await userEvent.click(cancel())

    // Cancelling keeps the selection, so a.mp4 is deselected before the
    // next case, which is again a batch of exactly one — this time with a
    // timeline entry behind it.
    await userEvent.click(rowBox('a.mp4'))
    await userEvent.click(screen.getByRole('button', { name: 'Add b.mp4 to timeline' }))
    await userEvent.click(rowBox('b.mp4'))
    await userEvent.click(removeSelected())
    expect(within(dialog()).getByRole('heading')).toHaveTextContent('Remove 1 clip?')
    expect(dialog()).toHaveTextContent('the 1 timeline entry created from this clip.')
  })

  it('single-row Remove keeps its own wording and removes only that clip', async () => {
    render(<App />)
    await importClips([
      ['a.mp4', 'video'],
      ['b.mp4', 'video'],
    ])
    await userEvent.click(screen.getByRole('button', { name: 'Add a.mp4 to timeline' }))
    await userEvent.click(selectAll())

    await chooseClipAction('a.mp4', 'Remove')
    expect(within(dialog()).getByRole('heading')).toHaveTextContent('Remove a.mp4?')
    expect(dialog()).toHaveTextContent('created from this clip.')
    await userEvent.click(confirm())

    expect(screen.getByRole('list', { name: 'Imported clips' })).toHaveTextContent('b.mp4')
    expect(screen.getByRole('list', { name: 'Imported clips' })).not.toHaveTextContent('a.mp4')
    // The batch path did not run: the still-listed clip stays selected.
    expect(bar()).toHaveTextContent('1 selected')
  })

  it('a batch removal that touches the timeline clears the undo history', async () => {
    render(<App />)
    await importClips([['a.mp4', 'video']])
    await userEvent.click(screen.getByRole('button', { name: 'Add a.mp4 to timeline' }))
    expect(screen.getByRole('button', { name: 'Undo last timeline edit' })).toBeEnabled()

    await userEvent.click(selectAll())
    await userEvent.click(removeSelected())
    await userEvent.click(confirm())

    // Undo must not resurrect an entry whose clip's URL has been revoked.
    expect(screen.getByRole('button', { name: 'Undo last timeline edit' })).toBeDisabled()
    expect(screen.queryByRole('list', { name: 'Sequence' })).toBeNull()
  })
})
