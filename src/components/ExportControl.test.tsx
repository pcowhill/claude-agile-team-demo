import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ExportControl } from './ExportControl'
import type { DoExport } from './ExportControl'
import { ExportCanceledError } from '../lib/exportVideo'
import { exportFormats } from '../lib/exportFormats'
import { FALLBACK_FRAME, presetFrame } from '../lib/frameSize'
import { slateEntry } from '../lib/timeline'
import { activate as activateGif } from '../plugins/gif'
import type { TimelineState } from '../lib/timeline'
import { numberedFileName } from '../lib/exportDestination'
import type { ExportSavePort } from '../lib/exportDestination'

const timeline: TimelineState = {
  entries: [
    {
      id: 'e1',
      clipId: 'c1',
      name: 'first.webm',
      duration: 10,
      url: 'blob:first',
      inPoint: 0,
      outPoint: 10,
    },
  ],
}

// jsdom implements neither object URLs nor anchor navigation; the real
// media pipeline is covered by e2e/export.spec.ts.
beforeEach(() => {
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn(() => 'blob:export-result'),
    revokeObjectURL: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// What the injected detector reports drives the offered formats (#114); the
// real default consults MediaRecorder.isTypeSupported, absent in jsdom.
const recordsEverything = () => true
const recordsWebmOnly = (type: string) => type.startsWith('video/webm')

const openButton = () => screen.getByRole('button', { name: 'Export Project…' })
const exportButton = () => screen.getByRole('button', { name: 'Export' })

describe('ExportControl', () => {
  it('disables the toolbar button while the timeline is empty', () => {
    render(<ExportControl timeline={{ entries: [] }} />)
    expect(openButton()).toBeDisabled()
  })

  it('opens the modal, and Cancel closes it without exporting', async () => {
    const doExport = vi.fn<DoExport>()
    const user = userEvent.setup()
    render(
      <ExportControl timeline={timeline} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(openButton())
    expect(screen.getByRole('dialog', { name: 'Export project' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(doExport).not.toHaveBeenCalled()
  })

  it('shows progress while exporting, then downloads and closes the modal', async () => {
    let reportProgress: ((fraction: number) => void) | undefined
    let finish: ((blob: Blob) => void) | undefined
    const doExport: DoExport = (_timeline, options) => {
      reportProgress = options.onProgress
      return new Promise((resolve) => {
        finish = resolve
      })
    }
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} doExport={doExport} />)

    await user.click(openButton())
    await user.click(exportButton())
    expect(exportButton()).toBeDisabled()
    expect(screen.getByRole('progressbar', { name: 'Export progress' })).toBeInTheDocument()

    act(() => reportProgress!(0.5))
    expect(screen.getByTestId('export-progress-text')).toHaveTextContent('50%')

    // Resolve inside act() so the finished render AND its passive effects are
    // flushed before asserting (#47): the download anchor enters the DOM at
    // commit, but the auto-click fires from a useEffect afterwards.
    await act(async () => {
      finish!(new Blob(['x'.repeat(2000)], { type: 'video/webm' }))
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const link = screen.getByTestId('export-download')
    expect(link).toHaveAttribute('href', 'blob:export-result')
    expect(link).toHaveAttribute('download', 'sequence-export.webm')
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce()
  })

  it('cancel mid-export aborts it and closes the modal quietly', async () => {
    const doExport: DoExport = (_timeline, options) =>
      new Promise((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => reject(new ExportCanceledError()))
      })
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} doExport={doExport} />)

    await user.click(openButton())
    await user.click(exportButton())
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByTestId('export-download')).not.toBeInTheDocument()
    expect(openButton()).toBeEnabled()
  })

  it('offers exactly the formats the browser reports recordable (#114)', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    // The format fieldset's radios only: the Range fieldset (#385, #400)
    // carries radios of its own.
    const formatFieldset = screen.getByRole('radio', { name: 'WebM' }).closest('fieldset')!
    const radios = within(formatFieldset).getAllByRole('radio')
    expect(radios.map((radio) => radio.closest('label')?.textContent)).toEqual(['WebM', 'MP4'])
    // No behavior change for existing users: WebM stays the default.
    expect(screen.getByRole('radio', { name: 'WebM' })).toBeChecked()
  })

  it('offers only WebM when MP4 is not recordable (#114)', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} isTypeSupported={recordsWebmOnly} />)
    await user.click(openButton())
    expect(screen.queryByRole('radio', { name: 'MP4' })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'WebM' })).toBeChecked()
  })

  it('exports the selected format and names the download after it (#114)', async () => {
    let requestedFormat: string | undefined
    const doExport: DoExport = (_timeline, options) => {
      requestedFormat = options.format
      return Promise.resolve(new Blob(['x'], { type: 'video/mp4' }))
    }
    const user = userEvent.setup()
    render(
      <ExportControl timeline={timeline} doExport={doExport} isTypeSupported={recordsEverything} />,
    )

    await user.click(openButton())
    await user.click(screen.getByRole('radio', { name: 'MP4' }))
    await user.click(exportButton())

    const link = await screen.findByTestId('export-download')
    expect(requestedFormat).toBe('mp4')
    expect(link).toHaveAttribute('download', 'sequence-export.mp4')
  })

  it('surfaces failures in the modal, which stays open for a retry', async () => {
    const doExport: DoExport = () =>
      Promise.reject(new Error('This browser cannot encode WebM video.'))
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} doExport={doExport} />)

    await user.click(openButton())
    await user.click(exportButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This browser cannot encode WebM video.',
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(exportButton()).toBeEnabled()
  })

  it('does not carry a stale error into a reopened modal', async () => {
    const doExport: DoExport = () => Promise.reject(new Error('boom'))
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} doExport={doExport} />)

    await user.click(openButton())
    await user.click(exportButton())
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await user.click(openButton())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('output settings (#179)', () => {
  const probeHD = () => Promise.resolve({ width: 1280, height: 720 })
  const widthField = () => screen.getByRole('spinbutton', { name: 'Export width in pixels' })
  const heightField = () => screen.getByRole('spinbutton', { name: 'Export height in pixels' })
  const frameRateField = () =>
    screen.getByRole('spinbutton', { name: 'Export frame rate in frames per second' })
  const sizeSelect = () => screen.getByRole('combobox', { name: 'Export size preset' })

  it('pre-fills the fields with the automatic frame and default frame rate', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} probeFrame={probeHD} />)
    await user.click(openButton())

    expect(sizeSelect()).toHaveValue('auto')
    await waitFor(() => expect(widthField()).toHaveValue(1280))
    expect(heightField()).toHaveValue(720)
    expect(frameRateField()).toHaveValue(30)
  })

  it('presets populate the fields; Auto restores the automatic values', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} probeFrame={probeHD} />)
    await user.click(openButton())
    await waitFor(() => expect(widthField()).toHaveValue(1280))

    await user.selectOptions(sizeSelect(), 'uhd')
    expect(widthField()).toHaveValue(3840)
    expect(heightField()).toHaveValue(2160)

    await user.selectOptions(sizeSelect(), 'auto')
    await waitFor(() => expect(widthField()).toHaveValue(1280))
    expect(heightField()).toHaveValue(720)
  })

  it('editing a field switches the selector to Custom and the export honors the values', async () => {
    let requested: { frame?: { width: number; height: number }; frameRate?: number } = {}
    const doExport: DoExport = (_timeline, options) => {
      requested = { frame: options.frame, frameRate: options.frameRate }
      return Promise.resolve(new Blob(['x'], { type: 'video/webm' }))
    }
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} doExport={doExport} probeFrame={probeHD} />)
    await user.click(openButton())
    await waitFor(() => expect(widthField()).toHaveValue(1280))

    await user.clear(widthField())
    await user.type(widthField(), '640')
    expect(sizeSelect()).toHaveValue('custom')
    await user.clear(heightField())
    await user.type(heightField(), '360')
    await user.clear(frameRateField())
    await user.type(frameRateField(), '24')

    await user.click(exportButton())
    await screen.findByTestId('export-download')
    expect(requested.frame).toEqual({ width: 640, height: 360 })
    expect(requested.frameRate).toBe(24)
  })

  it('the automatic size reflects the project canvas preset, still sending no override (#274)', async () => {
    // The default probe (automaticExportFrame) applies the preset to the
    // same shared rule the export uses; a slate-only timeline probes no
    // media in jsdom, so the shown values are the fallback frame reshaped
    // to 9:16. Auto stays "no frame override" — the export derives the
    // preset frame itself, rather than the modal baking it into a one-off
    // override.
    let requested: { frame?: unknown } = { frame: 'unset' }
    const doExport: DoExport = (_timeline, options) => {
      requested = { frame: options.frame }
      return Promise.resolve(new Blob(['x'], { type: 'video/webm' }))
    }
    const preset = presetFrame(FALLBACK_FRAME, '9:16')
    const user = userEvent.setup()
    render(
      <ExportControl
        timeline={{ entries: [slateEntry('s1')], canvasPreset: '9:16' }}
        doExport={doExport}
      />,
    )
    await user.click(openButton())

    expect(sizeSelect()).toHaveValue('auto')
    await waitFor(() => expect(widthField()).toHaveValue(preset.width))
    expect(heightField()).toHaveValue(preset.height)

    await user.click(exportButton())
    await screen.findByTestId('export-download')
    expect(requested.frame).toBeUndefined()
  })

  it('Auto sends no frame override, keeping the automatic export path', async () => {
    let requested: { frame?: unknown; frameRate?: number } = { frame: 'unset' }
    const doExport: DoExport = (_timeline, options) => {
      requested = { frame: options.frame, frameRate: options.frameRate }
      return Promise.resolve(new Blob(['x'], { type: 'video/webm' }))
    }
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} doExport={doExport} probeFrame={probeHD} />)
    await user.click(openButton())
    await waitFor(() => expect(widthField()).toHaveValue(1280))

    await user.click(exportButton())
    await screen.findByTestId('export-download')
    expect(requested.frame).toBeUndefined()
    expect(requested.frameRate).toBe(30)
  })

  it('invalid input disables Export and explains the bounds', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} probeFrame={probeHD} />)
    await user.click(openButton())
    await waitFor(() => expect(widthField()).toHaveValue(1280))

    await user.clear(widthField())
    await user.type(widthField(), '0')
    expect(exportButton()).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('whole numbers')

    await user.clear(widthField())
    await user.type(widthField(), '854')
    expect(exportButton()).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.clear(frameRateField())
    await user.type(frameRateField(), '-5')
    expect(exportButton()).toBeDisabled()
  })

  it('reopening the modal returns to the automatic settings', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} probeFrame={probeHD} />)
    await user.click(openButton())
    await waitFor(() => expect(widthField()).toHaveValue(1280))
    await user.selectOptions(sizeSelect(), 'web')
    expect(widthField()).toHaveValue(854)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    // One-export-only settings (#169): a fresh open follows the sources again.
    await user.click(openButton())
    expect(sizeSelect()).toHaveValue('auto')
    await waitFor(() => expect(widthField()).toHaveValue(1280))
    expect(frameRateField()).toHaveValue(30)
  })
})

describe('format notes (#198)', () => {
  it('shows the selected format\'s note and nothing for formats without one', async () => {
    const user = userEvent.setup()
    exportFormats.register({
      id: 'noted',
      label: 'Noted format',
      extension: 'noted',
      candidates: [],
      candidatesWithAudio: [],
      isSupported: () => true,
      note: 'Noted exports are capped for the test.',
      encode: () => Promise.resolve(new Blob()),
    })
    try {
      render(<ExportControl timeline={timeline} isTypeSupported={recordsEverything} />)
      await user.click(openButton())
      // WebM is the default selection and carries no note.
      expect(screen.queryByText('Noted exports are capped for the test.')).not.toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: 'Noted format' }))
      expect(screen.getByText('Noted exports are capped for the test.')).toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: 'WebM' }))
      expect(screen.queryByText('Noted exports are capped for the test.')).not.toBeInTheDocument()
    } finally {
      exportFormats.unregister('noted')
    }
  })
})

describe('audio-only export format (#245)', () => {
  // The audio format's support probe needs Web Audio; jsdom has none, so
  // tests that offer the format stub the constructor (the URL stub in
  // beforeEach shows unstubAllGlobals cleans these up per test).
  const withWebAudio = () => vi.stubGlobal('AudioContext', class {})

  it('is not offered without Web Audio, whatever MediaRecorder reports', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} isTypeSupported={() => true} />)
    await user.click(openButton())
    expect(screen.queryByRole('radio', { name: 'Audio only (WebM/Opus)' })).not.toBeInTheDocument()
    // MP3 (#269) needs the same mix capture, so it is withheld alike.
    expect(screen.queryByRole('radio', { name: 'Audio only (MP3)' })).not.toBeInTheDocument()
  })

  it('hides the video-only output settings while selected, and restores them after', async () => {
    withWebAudio()
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} isTypeSupported={() => true} />)
    await user.click(openButton())

    // The video default shows the output settings.
    expect(screen.getByRole('spinbutton', { name: 'Export width in pixels' })).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Audio only (WebM/Opus)' }))
    expect(
      screen.queryByRole('spinbutton', { name: 'Export width in pixels' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('spinbutton', { name: 'Export height in pixels' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('spinbutton', { name: 'Export frame rate in frames per second' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Export size preset' })).not.toBeInTheDocument()
    // The format states its shape right where it is chosen.
    expect(
      screen.getByText('Saves just the mixed soundtrack — the file has no video track.'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'WebM' }))
    expect(screen.getByRole('spinbutton', { name: 'Export width in pixels' })).toBeInTheDocument()
  })

  it('exports with no frame or frame-rate overrides', async () => {
    withWebAudio()
    const calls: { format: string; frame?: unknown; frameRate?: unknown }[] = []
    const doExport: DoExport = (_timeline, options) => {
      calls.push({ format: options.format, frame: options.frame, frameRate: options.frameRate })
      return Promise.resolve(new Blob(['x']))
    }
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} doExport={doExport} isTypeSupported={() => true} />)
    await user.click(openButton())
    await user.click(screen.getByRole('radio', { name: 'Audio only (WebM/Opus)' }))
    await user.click(exportButton())

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(calls).toEqual([{ format: 'audio-webm', frame: undefined, frameRate: undefined }])
  })

  it('invalid video-settings drafts neither gate nor reach an audio-only export', async () => {
    withWebAudio()
    const calls: string[] = []
    const doExport: DoExport = (_timeline, options) => {
      calls.push(options.format)
      return Promise.resolve(new Blob(['x']))
    }
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} doExport={doExport} isTypeSupported={() => true} />)
    await user.click(openButton())

    // Make the video settings invalid: the video export button locks.
    const width = screen.getByRole('spinbutton', { name: 'Export width in pixels' })
    await user.clear(width)
    await user.type(width, '0')
    expect(exportButton()).toBeDisabled()

    // The audio-only format does not consume them, so it stays exportable.
    await user.click(screen.getByRole('radio', { name: 'Audio only (WebM/Opus)' }))
    expect(exportButton()).toBeEnabled()
    await user.click(exportButton())
    await waitFor(() => expect(calls).toEqual(['audio-webm']))
  })
})

describe('MP3 export format (#269)', () => {
  const withWebAudio = () => vi.stubGlobal('AudioContext', class {})

  it('is offered wherever Web Audio exists, even when no audio MIME is recordable', async () => {
    // The picker-visible difference from the WebM audio format: MP3 encodes
    // its own audio, so MediaRecorder's audio support is irrelevant to it.
    withWebAudio()
    const user = userEvent.setup()
    render(
      <ExportControl timeline={timeline} isTypeSupported={(type) => type.startsWith('video/')} />,
    )
    await user.click(openButton())
    expect(screen.queryByRole('radio', { name: 'Audio only (WebM/Opus)' })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Audio only (MP3)' })).toBeInTheDocument()
  })

  it('exports through the registry as audio-mp3, with no video overrides', async () => {
    withWebAudio()
    const calls: { format: string; frame?: unknown; frameRate?: unknown }[] = []
    const doExport: DoExport = (_timeline, options) => {
      calls.push({ format: options.format, frame: options.frame, frameRate: options.frameRate })
      return Promise.resolve(new Blob(['x']))
    }
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} doExport={doExport} isTypeSupported={() => true} />)
    await user.click(openButton())
    await user.click(screen.getByRole('radio', { name: 'Audio only (MP3)' }))
    // The audioOnly contract (#245) applies to this format too.
    expect(
      screen.queryByRole('spinbutton', { name: 'Export width in pixels' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Saves just the mixed soundtrack as an MP3 file — the file has no video track.'),
    ).toBeInTheDocument()
    await user.click(exportButton())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(calls).toEqual([{ format: 'audio-mp3', frame: undefined, frameRate: undefined }])
  })
})

describe('default export format setting (#286)', () => {
  const formatRadio = (label: string) => screen.getByRole('radio', { name: label })

  it('opens preselected on the configured format', async () => {
    const user = userEvent.setup()
    render(
      <ExportControl timeline={timeline} defaultFormat="mp4" isTypeSupported={recordsEverything} />,
    )

    await user.click(openButton())
    expect(formatRadio('MP4')).toBeChecked()
    expect(formatRadio('WebM')).not.toBeChecked()
  })

  it('falls back to WebM when the configured format is not recordable here', async () => {
    // The setting is a preference, not a promise: which formats exist is a
    // property of the running browser (#114) and of the enabled plugins
    // (#197). A stored id that is not on offer must not be exported.
    const user = userEvent.setup()
    render(
      <ExportControl timeline={timeline} defaultFormat="mp4" isTypeSupported={recordsWebmOnly} />,
    )

    await user.click(openButton())
    expect(formatRadio('WebM')).toBeChecked()
    expect(screen.queryByRole('radio', { name: 'MP4' })).not.toBeInTheDocument()
  })

  it('treats the format as a one-export choice, like the other output settings', async () => {
    // Deliberate change from before there was a setting, and the same rule
    // #169 already set for the size fields: an override picked for one
    // export does not quietly become the next one's format. The setting is
    // what the modal opens on, every time.
    const user = userEvent.setup()
    render(
      <ExportControl timeline={timeline} defaultFormat="webm" isTypeSupported={recordsEverything} />,
    )

    await user.click(openButton())
    await user.click(formatRadio('MP4'))
    expect(formatRadio('MP4')).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await user.click(openButton())
    expect(formatRadio('WebM')).toBeChecked()
  })
})

describe('export range option (#385)', () => {
  const range = { start: 2, end: 8.5 }

  it('offers whole project and a custom range without marks, and the marked range only with them (#400)', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(screen.queryByTestId('export-scope-range')).not.toBeInTheDocument()
    expect(screen.getByTestId('export-scope-whole')).toBeChecked()
    expect(screen.getByTestId('export-scope-custom')).not.toBeChecked()
    // Pre-filled from the whole 10 s sequence when no marks form a range.
    expect(screen.getByTestId('export-range-start')).toHaveValue('0:00')
    expect(screen.getByTestId('export-range-end')).toHaveValue('0:10')
    // Whole project is what a default export gets: no error shown for the
    // custom fields while they are not the chosen scope.
    expect(screen.queryByTestId('export-range-error')).not.toBeInTheDocument()
  })

  it('pre-fills the custom range from the marks when they form one (#400)', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} range={range} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(screen.getByTestId('export-range-start')).toHaveValue('0:02')
    expect(screen.getByTestId('export-range-end')).toHaveValue('0:08.5')
    expect(screen.getByTestId('export-scope-whole')).toBeChecked()
  })

  it('sends the typed range, and typing into a field selects Custom (#400)', async () => {
    const doExport = vi.fn<DoExport>(() =>
      Promise.resolve(new Blob(['x'], { type: 'video/webm' })),
    )
    const user = userEvent.setup()
    render(
      <ExportControl timeline={timeline} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    const start = screen.getByTestId('export-range-start')
    const end = screen.getByTestId('export-range-end')
    await user.clear(start)
    await user.type(start, '1.5')
    expect(screen.getByTestId('export-scope-custom')).toBeChecked()
    await user.clear(end)
    await user.type(end, '0:03')
    expect(screen.queryByTestId('export-range-error')).not.toBeInTheDocument()
    expect(exportButton()).toBeEnabled()
    await user.click(exportButton())
    await waitFor(() => expect(doExport).toHaveBeenCalledOnce())
    expect(doExport.mock.calls[0][1].range).toEqual({ start: 1.5, end: 3 })

    // Reopening resets to the whole project and re-fills the fields (#179's
    // reset rule applied to the range).
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(openButton())
    expect(screen.getByTestId('export-scope-whole')).toBeChecked()
    expect(screen.getByTestId('export-range-start')).toHaveValue('0:00')
    expect(screen.getByTestId('export-range-end')).toHaveValue('0:10')
  })

  it('an invalid custom range disables Export and says why; Whole project is unaffected (#400)', async () => {
    const doExport = vi.fn<DoExport>()
    const user = userEvent.setup()
    render(
      <ExportControl timeline={timeline} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    const end = screen.getByTestId('export-range-end')
    await user.clear(end)
    await user.type(end, '12')
    expect(screen.getByTestId('export-range-error')).toHaveTextContent(
      'The end cannot be past the end of the sequence (0:10).',
    )
    expect(exportButton()).toBeDisabled()
    await user.clear(end)
    await user.type(end, '0:00')
    expect(screen.getByTestId('export-range-error')).toHaveTextContent(
      'The end must come after the start.',
    )
    expect(exportButton()).toBeDisabled()
    await user.clear(end)
    await user.type(end, 'soon')
    expect(screen.getByTestId('export-range-error')).toHaveTextContent(
      'Enter the end as m:ss or in seconds.',
    )
    expect(exportButton()).toBeDisabled()
    // Back to Whole project: the broken fields no longer gate anything.
    await user.click(screen.getByTestId('export-scope-whole'))
    expect(screen.queryByTestId('export-range-error')).not.toBeInTheDocument()
    expect(exportButton()).toBeEnabled()
    expect(doExport).not.toHaveBeenCalled()
  })

  it('defaults to the whole project and sends no range with it', async () => {
    const doExport = vi.fn<DoExport>(() =>
      Promise.resolve(new Blob(['x'], { type: 'video/webm' })),
    )
    const user = userEvent.setup()
    render(
      <ExportControl
        timeline={timeline}
        range={range}
        doExport={doExport}
        isTypeSupported={recordsEverything}
      />,
    )
    await user.click(openButton())
    expect(screen.getByTestId('export-scope-whole')).toBeChecked()
    // The marked range's times are visible where it is offered.
    expect(screen.getByTestId('export-scope-range').closest('label')).toHaveTextContent(
      'Marked range (0:02 – 0:09)',
    )
    await user.click(exportButton())
    await waitFor(() => expect(doExport).toHaveBeenCalledOnce())
    expect(doExport.mock.calls[0][1].range).toBeUndefined()
  })

  it('sends the marked range when selected, and resets to whole project on reopen', async () => {
    const doExport = vi.fn<DoExport>(() =>
      Promise.resolve(new Blob(['x'], { type: 'video/webm' })),
    )
    const user = userEvent.setup()
    render(
      <ExportControl
        timeline={timeline}
        range={range}
        doExport={doExport}
        isTypeSupported={recordsEverything}
      />,
    )
    await user.click(openButton())
    await user.click(screen.getByTestId('export-scope-range'))
    await user.click(exportButton())
    await waitFor(() => expect(doExport).toHaveBeenCalledOnce())
    expect(doExport.mock.calls[0][1].range).toEqual(range)

    // A range picked for the last export never quietly becomes this one's —
    // the size-settings reset rule (#179) applied to scope.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(openButton())
    expect(screen.getByTestId('export-scope-whole')).toBeChecked()
  })
})

describe('Copy chapter list (#488)', () => {
  const marked: TimelineState = {
    ...timeline,
    markers: [
      { id: 'm1', time: 2, name: 'First look' },
      { id: 'm2', time: 5.5, name: 'The demo' },
    ],
  }
  const WHOLE_LIST = '00:00 Intro\n00:02 First look\n00:05 The demo'
  const copyButton = () => screen.getByRole('button', { name: 'Copy chapter list' })

  /**
   * Replaces whatever clipboard the environment has — user-event installs
   * its own stub in `setup()`, so this is defined after it and wins.
   */
  const stubClipboard = (writeText: () => Promise<void>) => {
    const spy = vi.fn(writeText)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: spy },
      configurable: true,
    })
    return spy
  }

  it('copies the markers in the exported span, with the inserted first line', async () => {
    const user = userEvent.setup()
    const writeText = stubClipboard(() => Promise.resolve())
    render(<ExportControl timeline={marked} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.click(copyButton())
    // 5.5 s floors to 00:05, and no marker sits at zero, so Intro is added.
    expect(writeText).toHaveBeenCalledWith(WHOLE_LIST)
    expect(await screen.findByText('Chapter list copied')).toBeInTheDocument()
  })

  it('offsets the times to the marked range, and drops what lies outside it', async () => {
    const user = userEvent.setup()
    const writeText = stubClipboard(() => Promise.resolve())
    render(
      <ExportControl
        timeline={marked}
        range={{ start: 2, end: 8.5 }}
        isTypeSupported={recordsEverything}
      />,
    )
    await user.click(openButton())
    await user.click(screen.getByTestId('export-scope-range'))
    await user.click(copyButton())
    // The marker AT the range start becomes 00:00, so nothing is inserted;
    // 5.5 − 2 = 3.5 s floors to 00:03.
    expect(writeText).toHaveBeenCalledWith('00:00 First look\n00:03 The demo')
  })

  it('shows the list in a read-only field when the clipboard refuses', async () => {
    const user = userEvent.setup()
    stubClipboard(() => Promise.reject(new Error('denied')))
    render(<ExportControl timeline={marked} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.click(copyButton())
    // Failing silently would leave the user with no list and no reason.
    const field = await screen.findByLabelText('Chapter list')
    expect(field).toHaveValue(WHOLE_LIST)
    expect(field).toHaveAttribute('readonly')
    expect(screen.queryByText('Chapter list copied')).not.toBeInTheDocument()
  })

  it('survives a browser with no clipboard at all, by the same path', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    render(<ExportControl timeline={marked} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.click(copyButton())
    expect(await screen.findByLabelText('Chapter list')).toHaveValue(WHOLE_LIST)
  })

  it('is disabled, saying why, when the range holds no markers', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(copyButton()).toBeDisabled()
    expect(copyButton()).toHaveAttribute('title', 'No chapter markers in the exported range.')
  })

  it('is disabled while the typed range is not a range', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={marked} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.clear(screen.getByTestId('export-range-end'))
    await user.type(screen.getByTestId('export-range-end'), 'nonsense')
    expect(copyButton()).toBeDisabled()
    expect(copyButton()).toHaveAttribute('title', 'Set a range that can be exported first.')
  })

  it('stops confirming once the range would write a different list', async () => {
    const user = userEvent.setup()
    stubClipboard(() => Promise.resolve())
    render(
      <ExportControl
        timeline={marked}
        range={{ start: 2, end: 8.5 }}
        isTypeSupported={recordsEverything}
      />,
    )
    await user.click(openButton())
    await user.click(copyButton())
    expect(await screen.findByText('Chapter list copied')).toBeInTheDocument()
    // The confirmation described the whole-project list; the marked range
    // writes a different one, so it is no longer true of this button.
    await user.click(screen.getByTestId('export-scope-range'))
    expect(screen.queryByText('Chapter list copied')).not.toBeInTheDocument()
  })
})

describe('Each chapter export (#529)', () => {
  const marked: TimelineState = {
    ...timeline,
    markers: [
      { id: 'm1', time: 2, name: 'First look' },
      { id: 'm2', time: 5.5, name: 'The demo' },
    ],
  }
  // The whole project is 10 s, so the markers split it into Intro [0, 2),
  // First look [2, 5.5) and The demo [5.5, 10).
  const SPANS = [
    { start: 0, end: 2 },
    { start: 2, end: 5.5 },
    { start: 5.5, end: 10 },
  ]
  const chapterRadio = () => screen.getByTestId('export-scope-chapters')

  /** Captures what each download anchor was told to save the blob as. */
  const captureDownloads = () => {
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download)
    })
    return names
  }

  /** A doExport whose n-th call the test resolves by hand. */
  const deferredExport = () => {
    const resolvers: ((blob: Blob) => void)[] = []
    const doExport = vi.fn<DoExport>(
      () => new Promise<Blob>((resolve) => resolvers.push(resolve)),
    )
    return { doExport, resolvers }
  }

  const finish = async (resolve: (blob: Blob) => void) => {
    await act(async () => {
      resolve(new Blob(['chapter']))
      await Promise.resolve()
    })
  }

  it('offers the option only when the project has a chapter marker', async () => {
    const user = userEvent.setup()
    const { unmount } = render(
      <ExportControl timeline={timeline} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    expect(screen.queryByTestId('export-scope-chapters')).not.toBeInTheDocument()
    unmount()

    render(<ExportControl timeline={marked} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(chapterRadio()).toBeInTheDocument()
    // The count is on the label, so the choice says how many files it means.
    expect(screen.getByText('Each chapter (3 files)')).toBeInTheDocument()
  })

  it('exports one file per chapter, in order, over the spans the markers make', async () => {
    const user = userEvent.setup()
    const names = captureDownloads()
    const doExport = vi.fn<DoExport>(() => Promise.resolve(new Blob(['chapter'])))
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.click(chapterRadio())
    await user.click(exportButton())

    await waitFor(() => expect(doExport).toHaveBeenCalledTimes(3))
    expect(doExport.mock.calls.map((call) => call[1].range)).toEqual(SPANS)
    expect(names).toEqual(['01 Intro.webm', '02 First look.webm', '03 The demo.webm'])
  })

  it('sends every chapter the same output settings', async () => {
    const user = userEvent.setup()
    captureDownloads()
    const doExport = vi.fn<DoExport>(() => Promise.resolve(new Blob(['chapter'])))
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.selectOptions(screen.getByLabelText('Export size preset'), 'hd')
    await user.click(chapterRadio())
    await user.click(exportButton())

    await waitFor(() => expect(doExport).toHaveBeenCalledTimes(3))
    const hd = { width: 1280, height: 720 }
    // One chapter recorded at a different size from its neighbours is the
    // bug nobody would think to look for, so this pins all three.
    expect(doExport.mock.calls.map((call) => call[1].frame)).toEqual([hd, hd, hd])
  })

  it('names the chapter and the count while the run is in flight', async () => {
    const user = userEvent.setup()
    captureDownloads()
    const { doExport, resolvers } = deferredExport()
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.click(chapterRadio())
    await user.click(exportButton())

    expect(await screen.findByTestId('export-chapter-progress')).toHaveTextContent(
      'Chapter 1 of 3: Intro',
    )
    await finish(resolvers[0])
    await waitFor(() =>
      expect(screen.getByTestId('export-chapter-progress')).toHaveTextContent(
        'Chapter 2 of 3: First look',
      ),
    )
  })

  it('lists every file it produced when the run finishes, and stays open to show it', async () => {
    const user = userEvent.setup()
    captureDownloads()
    const doExport = vi.fn<DoExport>(() => Promise.resolve(new Blob(['chapter'])))
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.click(chapterRadio())
    await user.click(exportButton())

    const results = await screen.findByTestId('export-chapter-results')
    expect(within(results).getByRole('heading', { name: 'Exported 3 files' })).toBeInTheDocument()
    const rows = within(results).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('1. Intro')
    expect(rows[0]).toHaveTextContent('01 Intro.webm')
    // 0:02, 0:04 (3.5 s rounds) and 0:05 (4.5 s rounds) — the spans' lengths.
    expect(rows[0]).toHaveTextContent('0:02')
    expect(rows[2]).toHaveTextContent('3. The demo')
    expect(rows[2]).toHaveTextContent('03 The demo.webm')
    // The dialog stays up: the list is the point of the run.
    expect(screen.getByRole('dialog', { name: 'Export project' })).toBeInTheDocument()
  })

  it('stops between chapters when cancelled, keeping the files already saved and the dialog open on where it stopped (#530)', async () => {
    const user = userEvent.setup()
    const names = captureDownloads()
    const { doExport, resolvers } = deferredExport()
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.click(chapterRadio())
    await user.click(exportButton())
    await waitFor(() => expect(doExport).toHaveBeenCalledTimes(1))

    // Cancel lands while chapter 1 is still recording; the first file then
    // finishes and is saved, and the loop stops before chapter 2 starts —
    // which is the gap the signal check at the top of the loop exists for.
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await finish(resolvers[0])

    await waitFor(() => expect(names).toEqual(['01 Intro.webm']))
    expect(doExport).toHaveBeenCalledTimes(1)

    // The dialog stays (#530): which chapter it stopped at and why, the file
    // that did land, and the offer to carry on. A cancel is the user's own
    // doing, so the line is status rather than an alert.
    const dialog = screen.getByRole('dialog', { name: 'Export project' })
    const results = within(dialog).getByTestId('export-chapter-results')
    expect(
      within(results).getByRole('heading', { name: 'Exported 1 of 3 files' }),
    ).toBeInTheDocument()
    const stopped = screen.getByTestId('export-chapter-stopped')
    expect(stopped).toHaveTextContent('Stopped at chapter 2 of 3: First look — cancelled.')
    expect(stopped).toHaveAttribute('role', 'status')
    expect(within(results).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Resume from chapter 2' })).toBeEnabled()
    expect(screen.getByTestId('export-chapter-resume-note')).toHaveTextContent(
      'Resume from chapter 2 writes the 2 files still missing',
    )
    expect(exportButton()).toBeEnabled()

    // Cancel on the stopped dialog closes it, as it always closed an idle one.
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // And a second export can start: the dialog reopens on Whole project,
    // with no stopped run to resume — the offer lives in the open dialog.
    await user.click(openButton())
    expect(screen.getByTestId('export-scope-whole')).toBeChecked()
    expect(screen.queryByTestId('export-chapter-results')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Resume from chapter/ })).not.toBeInTheDocument()
    expect(exportButton()).toBeEnabled()
  })

  it('Escape during a run stops it the way Cancel does, and leaves the dialog open (#530)', async () => {
    // The Escape listener is registered once per open; had it captured the
    // cancel of the render it opened on, Escape mid-run would close the
    // dialog and lose the stopped state. This is the test that fails then.
    const user = userEvent.setup()
    const names = captureDownloads()
    const { doExport, resolvers } = deferredExport()
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.click(chapterRadio())
    await user.click(exportButton())
    await waitFor(() => expect(doExport).toHaveBeenCalledTimes(1))
    await user.keyboard('{Escape}')
    await finish(resolvers[0])
    await waitFor(() => expect(names).toEqual(['01 Intro.webm']))
    expect(screen.getByRole('dialog', { name: 'Export project' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resume from chapter 2' })).toBeInTheDocument()
    // Escape on the stopped dialog closes it.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('reports the files that were written when a chapter fails', async () => {
    const user = userEvent.setup()
    const names = captureDownloads()
    let call = 0
    const doExport = vi.fn<DoExport>(() => {
      call += 1
      return call === 2
        ? Promise.reject(new Error('The encoder gave up.'))
        : Promise.resolve(new Blob(['chapter']))
    })
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.click(chapterRadio())
    await user.click(exportButton())

    // The reason is an alert, as a single export's failure is, and it names
    // the chapter that did not get written (#530).
    const stopped = await screen.findByRole('alert')
    expect(stopped).toHaveTextContent('Stopped at chapter 2 of 3: First look — The encoder gave up.')
    expect(stopped).toHaveAttribute('data-testid', 'export-chapter-stopped')
    expect(names).toEqual(['01 Intro.webm'])
    const results = screen.getByTestId('export-chapter-results')
    expect(
      within(results).getByRole('heading', { name: 'Exported 1 of 3 files' }),
    ).toBeInTheDocument()
    expect(within(results).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Resume from chapter 2' })).toBeEnabled()
    // The dialog stays up on the stopped state, as it does on a finished one.
    expect(screen.getByRole('dialog', { name: 'Export project' })).toBeInTheDocument()
  })

  /** A finished per-chapter run, its completion list showing, dialog still open. */
  const finishedChapterRun = async (
    user: ReturnType<typeof userEvent.setup>,
    resolvers: ((blob: Blob) => void)[],
  ) => {
    await user.click(openButton())
    await user.click(chapterRadio())
    await user.click(exportButton())
    for (let index = 0; index < 3; index += 1) {
      await waitFor(() => expect(resolvers.length).toBeGreaterThan(index))
      await finish(resolvers[index])
    }
    await screen.findByTestId('export-chapter-results')
  }

  it('clears the completion list when another export starts from the same open dialog (#541)', async () => {
    const user = userEvent.setup()
    captureDownloads()
    const { doExport, resolvers } = deferredExport()
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await finishedChapterRun(user, resolvers)

    // Whole project from the same open dialog: the moment its progress is
    // up, the previous run's list is gone — not sitting finished-looking
    // under a bar that has not finished.
    await user.click(screen.getByTestId('export-scope-whole'))
    await user.click(exportButton())
    expect(await screen.findByTestId('export-progress-text')).toBeInTheDocument()
    expect(screen.queryByTestId('export-chapter-results')).not.toBeInTheDocument()
    expect(doExport).toHaveBeenCalledTimes(4)
    await finish(resolvers[3])
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows a failed second export with no completion list under it (#541)', async () => {
    const user = userEvent.setup()
    captureDownloads()
    const resolvers: ((blob: Blob) => void)[] = []
    let call = 0
    const doExport = vi.fn<DoExport>(() => {
      call += 1
      // The three chapters are resolved by hand; the fourth call — the
      // single export started afterwards — fails.
      return call === 4
        ? Promise.reject(new Error('The encoder gave up.'))
        : new Promise<Blob>((resolve) => resolvers.push(resolve))
    })
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await finishedChapterRun(user, resolvers)

    await user.click(screen.getByTestId('export-scope-whole'))
    await user.click(exportButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('The encoder gave up.')
    expect(screen.queryByTestId('export-chapter-results')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Export project' })).toBeInTheDocument()
  })

  it('says "1 file" when the markers make one chapter, and "files" otherwise (#541)', async () => {
    const user = userEvent.setup()
    // A single marker inside the first second floors to 0:00, gets no Intro,
    // and makes exactly one span (#529's own tested case).
    const oneChapter: TimelineState = {
      ...timeline,
      markers: [{ id: 'm1', time: 0, name: 'Everything' }],
    }
    const { unmount } = render(
      <ExportControl timeline={oneChapter} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    expect(screen.getByText('Each chapter (1 file)')).toBeInTheDocument()
    unmount()

    render(<ExportControl timeline={marked} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(screen.getByText('Each chapter (3 files)')).toBeInTheDocument()
  })

  // Resuming a stopped run (#530, the second half of the approved #523).

  /** A doExport whose second call fails, so the run stops at chapter 2 with one file written. */
  const failingSecondChapter = () => {
    let call = 0
    return vi.fn<DoExport>(() => {
      call += 1
      return call === 2
        ? Promise.reject(new Error('The encoder gave up.'))
        : Promise.resolve(new Blob(['chapter']))
    })
  }

  it('Resume from chapter N writes only the missing chapters, with the settings the run started with, and the list then names them all (#530)', async () => {
    const user = userEvent.setup()
    const names = captureDownloads()
    const doExport = failingSecondChapter()
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.selectOptions(screen.getByLabelText('Export size preset'), 'hd')
    await user.click(chapterRadio())
    await user.click(exportButton())
    const resume = await screen.findByRole('button', { name: 'Resume from chapter 2' })
    expect(names).toEqual(['01 Intro.webm'])

    // The dialog's controls move on; the run's settings must not. A resumed
    // chapter recorded at the size the picker now shows would be the one
    // file in the set that differs from its neighbours.
    await user.selectOptions(screen.getByLabelText('Export size preset'), 'fullhd')
    await user.click(resume)

    await waitFor(() => expect(doExport).toHaveBeenCalledTimes(4))
    const hd = { width: 1280, height: 720 }
    // Calls 3 and 4 are the two spans the first run did not write — chapter
    // 1 is not re-exported — at the frame the run started with.
    expect(doExport.mock.calls.slice(2).map((call) => call[1].range)).toEqual([SPANS[1], SPANS[2]])
    expect(doExport.mock.calls.slice(2).map((call) => call[1].frame)).toEqual([hd, hd])
    await waitFor(() =>
      expect(names).toEqual(['01 Intro.webm', '02 First look.webm', '03 The demo.webm']),
    )

    // The list is the whole set, in order, and reads as a finished run.
    const results = await screen.findByTestId('export-chapter-results')
    await waitFor(() =>
      expect(within(results).getByRole('heading', { name: 'Exported 3 files' })).toBeInTheDocument(),
    )
    const rows = within(results).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('1. Intro'),
      expect.stringContaining('2. First look'),
      expect.stringContaining('3. The demo'),
    ])
    expect(rows[1]).toHaveTextContent('02 First look.webm')
    expect(screen.queryByTestId('export-chapter-stopped')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Resume from chapter/ })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Export project' })).toBeInTheDocument()
  })

  it('Cancel during a resumed run stops it as it stops a first run, and the list keeps accumulating (#530)', async () => {
    const user = userEvent.setup()
    const names = captureDownloads()
    // Honours the abort, as the real pipeline does: a cancelled chapter
    // rejects with ExportCanceledError rather than finishing.
    const resolvers: ((blob: Blob) => void)[] = []
    const doExport = vi.fn<DoExport>(
      (_timeline, options) =>
        new Promise<Blob>((resolve, reject) => {
          options.signal?.addEventListener('abort', () => reject(new ExportCanceledError()))
          resolvers.push(resolve)
        }),
    )
    render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.click(chapterRadio())
    await user.click(exportButton())
    await waitFor(() => expect(resolvers.length).toBe(1))
    await finish(resolvers[0])
    await waitFor(() => expect(resolvers.length).toBe(2))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    const firstResume = await screen.findByRole('button', { name: 'Resume from chapter 2' })
    expect(names).toEqual(['01 Intro.webm'])

    // Resume, let chapter 2 land, cancel inside chapter 3: stopped again,
    // one chapter further on, with both files listed.
    await user.click(firstResume)
    await waitFor(() => expect(resolvers.length).toBe(3))
    await finish(resolvers[2])
    await waitFor(() => expect(resolvers.length).toBe(4))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    const secondResume = await screen.findByRole('button', { name: 'Resume from chapter 3' })
    expect(screen.getByTestId('export-chapter-stopped')).toHaveTextContent(
      'Stopped at chapter 3 of 3: The demo — cancelled.',
    )
    const results = screen.getByTestId('export-chapter-results')
    expect(
      within(results).getByRole('heading', { name: 'Exported 2 of 3 files' }),
    ).toBeInTheDocument()
    expect(within(results).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByTestId('export-chapter-resume-note')).toHaveTextContent(
      'writes the one file still missing',
    )
    expect(names).toEqual(['01 Intro.webm', '02 First look.webm'])

    // And a second resume finishes the set. The block is re-queried: a run
    // in flight unmounts it, and the finished one is a new element.
    await user.click(secondResume)
    await waitFor(() => expect(resolvers.length).toBe(5))
    await finish(resolvers[4])
    await waitFor(() =>
      expect(
        within(screen.getByTestId('export-chapter-results')).getByRole('heading', {
          name: 'Exported 3 files',
        }),
      ).toBeInTheDocument(),
    )
    expect(names).toEqual(['01 Intro.webm', '02 First look.webm', '03 The demo.webm'])
    expect(doExport).toHaveBeenCalledTimes(5)
  })

  it('withdraws the offer when the project changes while the dialog is open, and says so (#530)', async () => {
    const user = userEvent.setup()
    captureDownloads()
    const doExport = failingSecondChapter()
    const { rerender } = render(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    await user.click(chapterRadio())
    await user.click(exportButton())
    await screen.findByRole('button', { name: 'Resume from chapter 2' })

    // The dialog is modal, but Ctrl/Cmd+Z still reaches the reducer while it
    // is open (App.tsx), so the timeline can change underneath a stopped
    // run. A new timeline object is what an edit produces.
    rerender(
      <ExportControl
        timeline={{ ...marked, markers: [...marked.markers!, { id: 'm3', time: 8, name: 'Outro' }] }}
        doExport={doExport}
        isTypeSupported={recordsEverything}
      />,
    )
    expect(screen.queryByRole('button', { name: /^Resume from chapter/ })).not.toBeInTheDocument()
    expect(screen.getByTestId('export-chapter-resume-withdrawn')).toHaveTextContent(
      'The project changed while this dialog was open, so this run cannot be carried on against it.',
    )
    // What did happen stays on record, and Export runs against the project as
    // it is now — four chapters, not the stopped run's three.
    expect(screen.getByTestId('export-chapter-stopped')).toBeInTheDocument()
    expect(screen.getByText('Each chapter (4 files)')).toBeInTheDocument()
    expect(exportButton()).toBeEnabled()

    // Undone back to the very object the run started on, the offer returns:
    // the project is what it was.
    rerender(
      <ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />,
    )
    expect(screen.getByRole('button', { name: 'Resume from chapter 2' })).toBeInTheDocument()
  })
})

describe('Size limit (#726)', () => {
  const withWebAudio = () => vi.stubGlobal('AudioContext', class {})
  const limitSelect = () => screen.getByRole('combobox', { name: 'Export size limit' })
  /** A 100 s timeline, so the expected rates are easy to work by hand. */
  const long: TimelineState = {
    entries: [{ ...timeline.entries[0], duration: 100, outPoint: 100 }],
  }
  const captureOptions = () => {
    const calls: Parameters<DoExport>[1][] = []
    const doExport: DoExport = (_timeline, options) => {
      calls.push(options)
      return Promise.resolve(new Blob(['x'.repeat(1000)]))
    }
    return { calls, doExport }
  }

  it('sends no limit with No limit, the default, so the recorder is created as before', async () => {
    const { calls, doExport } = captureOptions()
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(limitSelect()).toHaveValue('none')
    expect(screen.queryByTestId('export-limit-estimate')).not.toBeInTheDocument()
    await user.click(exportButton())
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).not.toHaveProperty('sizeLimitBytes')
    // And the dialog closes on the download, as an unlimited export always has.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('offers 10, 25 and 100 MB and Custom…, and sends the chosen limit in bytes', async () => {
    const { calls, doExport } = captureOptions()
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(within(limitSelect()).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'No limit',
      '10 MB',
      '25 MB',
      '100 MB',
      'Custom…',
    ])
    await user.selectOptions(limitSelect(), '25 MB')
    await user.click(exportButton())
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].sizeLimitBytes).toBe(25_000_000)
  })

  it('takes a Custom limit in MB, and will not export while the field is not a size', async () => {
    const { calls, doExport } = captureOptions()
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), 'Custom…')
    const field = screen.getByRole('spinbutton', { name: 'Custom size limit in MB' })
    expect(exportButton()).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the size limit as a number of MB above 0.')
    await user.type(field, '7.5')
    expect(exportButton()).toBeEnabled()
    await user.click(exportButton())
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].sizeLimitBytes).toBe(7_500_000)
  })

  it('states the rate the limit implies and reads it at the output size, before Export', async () => {
    // 25 MB over 100 s with the 10 % margin is 1.8 Mbit/s; with Web Audio
    // the sound keeps 128 kbit/s, leaving 1,672,000 bit/s: "1.7 Mbit/s".
    withWebAudio()
    const user = userEvent.setup()
    render(<ExportControl timeline={long} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Export size preset' }),
      'HD 1280×720',
    )
    await user.selectOptions(limitSelect(), '25 MB')
    const estimate = screen.getByTestId('export-limit-estimate')
    expect(estimate).toHaveTextContent(
      'Aims at about 1.7 Mbit/s: fine for screen text at 1280×720. The limit is aimed at, not guaranteed',
    )
    // 10 MB is 720,000 bit/s in all, 592 kbit/s for the picture: under
    // 0.03 bits per pixel per frame at 1280×720 and 30 fps.
    await user.selectOptions(limitSelect(), '10 MB')
    expect(screen.getByTestId('export-limit-estimate')).toHaveTextContent(
      'Aims at about 592 kbit/s: text will be blurry at 1280×720; consider a larger limit or a smaller output size.',
    )
    // The dialog never changes the output size on its own.
    expect(screen.getByRole('spinbutton', { name: 'Export width in pixels' })).toHaveValue(1280)
  })

  it('asks for less where the recorder writes over a tight rate: Chromium’s VP8, not an MP4’s (#1667)', async () => {
    // 7 MB over 100 s is 504 kbit/s less the margin, so 376 beside the
    // sound. The limit has room for 421 with the file's 2 %, and VP8 writes
    // up to 152 over at 1280×720: 269.
    withWebAudio()
    const user = userEvent.setup()
    render(<ExportControl timeline={long} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(screen.getByRole('combobox', { name: 'Export size preset' }), 'HD 1280×720')
    await user.selectOptions(limitSelect(), 'Custom…')
    await user.type(screen.getByRole('spinbutton', { name: 'Custom size limit in MB' }), '7')
    expect(screen.getByTestId('export-limit-estimate')).toHaveTextContent('Aims at about 269 kbit/s')
    await user.click(screen.getByRole('radio', { name: 'MP4' }))
    expect(screen.getByTestId('export-limit-estimate')).toHaveTextContent('Aims at about 376 kbit/s')
  })

  it('is sized by the range being exported, not the whole project', async () => {
    const { calls, doExport } = captureOptions()
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), '10 MB')
    // Over 100 s, 10 MB without sound is 720 kbit/s; over a 50 s range, twice that.
    expect(screen.getByTestId('export-limit-estimate')).toHaveTextContent('about 720 kbit/s')
    const start = screen.getByRole('textbox', { name: 'Custom range start' })
    await user.clear(start)
    await user.type(start, '50')
    expect(screen.getByTestId('export-limit-estimate')).toHaveTextContent('about 1.4 Mbit/s')
    await user.click(exportButton())
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ sizeLimitBytes: 10_000_000, range: { start: 50, end: 100 } })
  })

  it('refuses a limit too small to leave the picture any bitrate, with the reason', async () => {
    withWebAudio()
    const user = userEvent.setup()
    render(<ExportControl timeline={long} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), 'Custom…')
    await user.type(screen.getByRole('spinbutton', { name: 'Custom size limit in MB' }), '1')
    expect(screen.getByTestId('export-limit-error')).toHaveTextContent(
      'A 1 MB limit leaves no room for the picture over 1:40 once the sound has its 128 kbit/s.',
    )
    expect(exportButton()).toBeDisabled()
  })

  it('is hidden for MP3 and GIF, which do not encode through the recorder, and not sent', async () => {
    withWebAudio()
    // The GIF plugin's support probe is a 2D canvas, which jsdom lacks.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      {} as CanvasRenderingContext2D,
    )
    const deactivate = activateGif()
    try {
      const { calls, doExport } = captureOptions()
      const user = userEvent.setup()
      render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={() => true} />)
      await user.click(openButton())
      await user.selectOptions(limitSelect(), '25 MB')
      await user.click(screen.getByRole('radio', { name: 'Audio only (MP3)' }))
      expect(screen.queryByRole('combobox', { name: 'Export size limit' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: 'Animated GIF' }))
      expect(screen.queryByRole('combobox', { name: 'Export size limit' })).not.toBeInTheDocument()
      await user.click(exportButton())
      await waitFor(() => expect(calls).toHaveLength(1))
      expect(calls[0].format).toBe('gif')
      expect(calls[0]).not.toHaveProperty('sizeLimitBytes')
      // Audio-only WebM records through the recorder, so it keeps the limit.
      await user.click(openButton())
      await user.click(screen.getByRole('radio', { name: 'Audio only (WebM/Opus)' }))
      expect(limitSelect()).toBeInTheDocument()
      await user.selectOptions(limitSelect(), '10 MB')
      expect(screen.getByTestId('export-limit-estimate')).toHaveTextContent(
        'Aims at about 510 kbit/s for the sound.',
      )
    } finally {
      deactivate()
    }
  })

  it('stays open after a limited export to state the file’s size against the limit', async () => {
    const doExport: DoExport = () => Promise.resolve(new Blob([new Uint8Array(1_234_567)]))
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), '10 MB')
    await user.click(exportButton())
    await waitFor(() =>
      expect(screen.getByTestId('export-size-result')).toHaveTextContent(
        'Saved sequence-export.webm: 1.2 MB (limit 10 MB).',
      ),
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('says plainly when the file came out over the limit', async () => {
    const doExport: DoExport = () => Promise.resolve(new Blob([new Uint8Array(10_040_000)]))
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), '10 MB')
    await user.click(exportButton())
    await waitFor(() =>
      expect(screen.getByTestId('export-size-result')).toHaveTextContent(
        'Saved sequence-export.webm: 10.04 MB — over the 10 MB limit.',
      ),
    )
  })

  it('states the limit to the size’s precision when a file is just over it (#905)', async () => {
    // Firefox's CI case: a 762,933 B limit and a 782,907 B file read
    // "0.78 MB — over the 0.8 MB limit" before #905.
    const doExport: DoExport = () => Promise.resolve(new Blob([new Uint8Array(782_907)]))
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), 'custom')
    const field = screen.getByRole('spinbutton', { name: 'Custom size limit in MB' })
    await user.clear(field)
    await user.type(field, '0.762933')
    await user.click(exportButton())
    await waitFor(() =>
      expect(screen.getByTestId('export-size-result')).toHaveTextContent(
        'Saved sequence-export.webm: 0.78 MB — over the 0.76 MB limit.',
      ),
    )
  })

  it('resets to No limit when the dialog opens again', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={long} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), '25 MB')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(openButton())
    expect(limitSelect()).toHaveValue('none')
  })
})

describe('Export again smaller (#727)', () => {
  const limitSelect = () => screen.getByRole('combobox', { name: 'Export size limit' })
  const againButton = () => screen.queryByRole('button', { name: 'Export again smaller' })
  /** A 100 s timeline, as in the Size limit tests. */
  const long: TimelineState = {
    entries: [{ ...timeline.entries[0], duration: 100, outPoint: 100 }],
  }
  /**
   * A stubbed recorder: each export writes a file of the next size in
   * `sizes`, and reports the rates it was given (or, for the first, the
   * ones it worked out: `reported`), as the pipeline does.
   */
  const recorder = (sizes: number[], reported: { videoBitsPerSecond: number; audioBitsPerSecond?: number }) => {
    const calls: Parameters<DoExport>[1][] = []
    const doExport: DoExport = (_timeline, options) => {
      calls.push(options)
      options.onBitrates?.(options.bitrates ?? reported)
      return Promise.resolve(new Blob([new Uint8Array(sizes[calls.length - 1])]))
    }
    return { calls, doExport }
  }

  it('offers it for a file over its limit, and re-runs the same export at the reduced rate', async () => {
    // The pipeline reports 1,672,000 bit/s of picture and 128 kbit/s of
    // sound for 10 MB over 100 s... in a world where it overshot to 12.5 MB:
    // 1,672,000 × (10e6 / 12.5e6) × 0.9 = 1,203,840. Worked by hand.
    const { calls, doExport } = recorder([12_500_000, 9_000_000], {
      videoBitsPerSecond: 1_672_000,
      audioBitsPerSecond: 128_000,
    })
    const user = userEvent.setup()
    render(
      <ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} range={{ start: 10, end: 60 }} />,
    )
    await user.click(openButton())
    await user.click(screen.getByRole('radio', { name: /Marked range/ }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Export size preset' }), 'HD 1280×720')
    await user.selectOptions(limitSelect(), '10 MB')
    await user.click(exportButton())
    await waitFor(() =>
      expect(screen.getByTestId('export-size-result')).toHaveTextContent('12.5 MB — over the 10 MB limit.'),
    )
    expect(calls[0]).not.toHaveProperty('bitrates')
    expect(screen.getByText(/Same export, at about/)).toHaveTextContent('Same export, at about 1.2 Mbit/s.')

    // The fields change after the first export; the second is still the
    // first one's export: same format, range, size and limit.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Export size preset' }), 'Full HD 1920×1080')
    await user.click(againButton()!)
    await waitFor(() => expect(calls).toHaveLength(2))
    const { signal: _s1, onProgress: _p1, onBitrates: _b1, ...first } = calls[0]
    const { signal: _s2, onProgress: _p2, onBitrates: _b2, bitrates, ...second } = calls[1]
    expect(second).toEqual(first)
    expect(first).toMatchObject({ format: 'webm', range: { start: 10, end: 60 }, sizeLimitBytes: 10_000_000 })
    expect(first.frame).toEqual({ width: 1280, height: 720 })
    expect(bitrates).toEqual({ videoBitsPerSecond: 1_203_840, audioBitsPerSecond: 128_000 })

    // The second file came out under: stated, and nothing more to offer.
    await waitFor(() =>
      expect(screen.getByTestId('export-size-result')).toHaveTextContent('9 MB (limit 10 MB).'),
    )
    expect(againButton()).not.toBeInTheDocument()
  })

  it('scales from the rates the over-limit run was given, again and again', async () => {
    // 12 MB, then still 11 MB over a 10 MB limit:
    // 1,000,000 × (10 / 12) × 0.9 = 750,000; then 750,000 × (10 / 11) × 0.9
    // = 613,636.36…, floored.
    const { calls, doExport } = recorder([12e6, 11e6, 9e6], { videoBitsPerSecond: 1_000_000 })
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), '10 MB')
    await user.click(exportButton())
    await waitFor(() => expect(againButton()).toBeInTheDocument())
    await user.click(againButton()!)
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1].bitrates).toEqual({ videoBitsPerSecond: 750_000 })
    await waitFor(() =>
      expect(screen.getByTestId('export-size-result')).toHaveTextContent('11 MB — over the 10 MB limit.'),
    )
    await user.click(againButton()!)
    await waitFor(() => expect(calls).toHaveLength(3))
    expect(calls[2].bitrates).toEqual({ videoBitsPerSecond: 613_636 })
  })

  it('does not show when the file came out under its limit, or with No limit', async () => {
    const { doExport } = recorder([9_990_000], { videoBitsPerSecond: 1_000_000 })
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), '10 MB')
    await user.click(exportButton())
    await waitFor(() => expect(screen.getByTestId('export-size-result')).toHaveTextContent('(limit 10 MB)'))
    expect(againButton()).not.toBeInTheDocument()
  })

  it('says so instead of offering it when the rate cannot go lower', async () => {
    // An audio-only export at Opus's floor has nowhere to go: 12 MB over a
    // 10 MB limit would scale 6,000 bit/s to 4,500, below the floor.
    const floorExport: DoExport = (_timeline, options) => {
      options.onBitrates?.({ audioBitsPerSecond: 6_000 })
      return Promise.resolve(new Blob([new Uint8Array(12_000_000)]))
    }
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={floorExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(limitSelect(), '10 MB')
    await user.click(exportButton())
    await waitFor(() =>
      expect(screen.getByTestId('export-again-smaller-refused')).toHaveTextContent(
        'The file cannot be made smaller than this under a 10 MB limit.',
      ),
    )
    expect(againButton()).not.toBeInTheDocument()
  })
})

describe('the File name field (#1258)', () => {
  const titled: TimelineState = { ...timeline, title: 'Hawaii Vacation 2025' }
  const nameField = () => screen.getByRole('textbox', { name: 'File name' })
  const extension = () => screen.getByTestId('export-file-extension')
  /** Captures what each download anchor was told to save the blob as. */
  const captureDownloads = () => {
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download)
    })
    return names
  }
  const exportsAtOnce = () => vi.fn<DoExport>(() => Promise.resolve(new Blob(['x'])))

  it('starts at sequence-export with no title, and the extension shows beside the field, not in it', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(nameField()).toHaveValue('sequence-export')
    expect(extension()).toHaveTextContent('.webm')
  })

  it("starts at the project's title, through the title's file-name helper", async () => {
    const user = userEvent.setup()
    const { unmount } = render(<ExportControl timeline={titled} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(nameField()).toHaveValue('Hawaii Vacation 2025')
    unmount()

    // Characters no file system accepts are left out of the default.
    render(
      <ExportControl timeline={{ ...timeline, title: 'Trip: Maui / Oahu?' }} isTypeSupported={recordsEverything} />,
    )
    await user.click(openButton())
    expect(nameField()).toHaveValue('Trip Maui Oahu')
  })

  it('the extension follows the format, and changing the format keeps the typed name', async () => {
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.clear(nameField())
    await user.type(nameField(), 'My cut')
    await user.click(screen.getByRole('radio', { name: 'MP4' }))
    expect(extension()).toHaveTextContent('.mp4')
    expect(nameField()).toHaveValue('My cut')
  })

  it('downloads under the edited name plus the extension, unsafe characters left out', async () => {
    const user = userEvent.setup()
    const names = captureDownloads()
    render(<ExportControl timeline={titled} doExport={exportsAtOnce()} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.click(screen.getByRole('radio', { name: 'MP4' }))
    await user.clear(nameField())
    await user.type(nameField(), '  Maui: day 1 / beach  ')
    await user.click(exportButton())
    await waitFor(() => expect(names).toEqual(['Maui day 1 beach.mp4']))
  })

  it('a name typed with its own extension is not given it twice', async () => {
    const user = userEvent.setup()
    const names = captureDownloads()
    render(<ExportControl timeline={timeline} doExport={exportsAtOnce()} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.clear(nameField())
    await user.type(nameField(), 'Trip.WEBM')
    await user.click(exportButton())
    await waitFor(() => expect(names).toEqual(['Trip.webm']))
  })

  it('a name left empty, or with nothing usable in it, falls back to the default', async () => {
    const user = userEvent.setup()
    const names = captureDownloads()
    render(<ExportControl timeline={titled} doExport={exportsAtOnce()} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.clear(nameField())
    await user.click(exportButton())
    await waitFor(() => expect(names).toHaveLength(1))

    await user.click(openButton())
    expect(nameField()).toHaveValue('Hawaii Vacation 2025')
    await user.clear(nameField())
    await user.type(nameField(), ' /:*?"<>| ')
    await user.click(exportButton())
    await waitFor(() => expect(names).toEqual(['sequence-export.webm', 'sequence-export.webm']))
  })

  it('a size-limited export names the file as it was saved', async () => {
    vi.stubGlobal('AudioContext', class {})
    const long: TimelineState = {
      entries: [{ ...timeline.entries[0], duration: 100, outPoint: 100 }],
      title: 'Hawaii Vacation 2025',
    }
    const doExport: DoExport = () => Promise.resolve(new Blob([new Uint8Array(1_234_567)]))
    const user = userEvent.setup()
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.selectOptions(screen.getByRole('combobox', { name: 'Export size limit' }), '10 MB')
    await user.click(exportButton())
    await waitFor(() =>
      expect(screen.getByTestId('export-size-result')).toHaveTextContent(
        'Saved Hawaii Vacation 2025.webm: 1.2 MB (limit 10 MB).',
      ),
    )
  })

  it('Each chapter puts the name in front of every chapter file, and the note says so', async () => {
    const marked: TimelineState = {
      ...titled,
      markers: [
        { id: 'm1', time: 2, name: 'First look' },
        { id: 'm2', time: 5.5, name: 'The demo' },
      ],
    }
    const user = userEvent.setup()
    const names = captureDownloads()
    const doExport = exportsAtOnce()
    render(<ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.click(screen.getByTestId('export-scope-chapters'))
    expect(screen.getByTestId('export-chapter-naming')).toHaveTextContent(
      'named “Hawaii Vacation 2025 - NN Name”',
    )
    await user.click(exportButton())
    await waitFor(() => expect(doExport).toHaveBeenCalledTimes(3))
    expect(names).toEqual([
      'Hawaii Vacation 2025 - 01 Intro.webm',
      'Hawaii Vacation 2025 - 02 First look.webm',
      'Hawaii Vacation 2025 - 03 The demo.webm',
    ])
    expect(screen.getByRole('list', { name: 'Exported chapters' })).toHaveTextContent(
      'Hawaii Vacation 2025 - 01 Intro.webm',
    )
  })

  it('with no title and the field at its default, chapter files are named as before', async () => {
    const marked: TimelineState = { ...timeline, markers: [{ id: 'm1', time: 2, name: 'First look' }] }
    const user = userEvent.setup()
    const names = captureDownloads()
    const doExport = exportsAtOnce()
    render(<ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.click(screen.getByTestId('export-scope-chapters'))
    expect(screen.getByTestId('export-chapter-naming')).toHaveTextContent('named “NN Name”')
    await user.click(exportButton())
    await waitFor(() => expect(names).toEqual(['01 Intro.webm', '02 First look.webm']))
  })

  it('is filled in again at every open, from the title as it stands then', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<ExportControl timeline={timeline} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    await user.type(nameField(), ' draft')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    rerender(<ExportControl timeline={titled} isTypeSupported={recordsEverything} />)
    await user.click(openButton())
    expect(nameField()).toHaveValue('Hawaii Vacation 2025')
  })
})

describe('the Save window (#1259)', () => {
  const titled: TimelineState = { ...timeline, title: 'Hawaii Vacation 2025' }
  const marked: TimelineState = {
    ...titled,
    markers: [
      { id: 'm1', time: 2, name: 'First look' },
      { id: 'm2', time: 5.5, name: 'The demo' },
    ],
  }
  const nameField = () => screen.getByRole('textbox', { name: 'File name' })
  const exportsAtOnce = () => vi.fn<DoExport>(() => Promise.resolve(new Blob(['exported'])))
  /** Counts the download anchors clicked: none, on the Save window's path. */
  const captureDownloads = () => {
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download)
    })
    return names
  }

  /**
   * A fake File System Access port. The Save window returns `saveAs` (the
   * user's own choice of name) or is closed; the folder numbers the names
   * listed in `taken`, as the real one does.
   */
  const fakePort = (
    options: {
      saveAs?: string
      canceled?: boolean
      writeFails?: string
      taken?: string[]
      noFolderWindow?: boolean
    } = {},
  ) => {
    const written: { name: string; blob: Blob }[] = []
    const fail = () => {
      if (options.writeFails !== undefined) throw new DOMException(options.writeFails, 'QuotaExceededError')
    }
    const pickFile = vi.fn<Extract<ExportSavePort, { kind: 'file-system-access' }>['pickFile']>(
      (suggestedName) =>
        Promise.resolve(
          options.canceled === true
            ? { kind: 'canceled' as const }
            : {
                kind: 'picked' as const,
                target: {
                  name: options.saveAs ?? suggestedName,
                  write: async (blob: Blob) => {
                    fail()
                    written.push({ name: options.saveAs ?? suggestedName, blob })
                  },
                },
              },
        ),
    )
    const pickFolder = vi.fn(() =>
      Promise.resolve(
        options.canceled === true
          ? { kind: 'canceled' as const }
          : {
              kind: 'picked' as const,
              target: {
                name: 'Trips',
                writeFile: async (fileName: string, blob: Blob) => {
                  fail()
                  const name = options.taken?.includes(fileName) ? numberedFileName(fileName, 1) : fileName
                  written.push({ name, blob })
                  return name
                },
              },
            },
      ),
    )
    const port: ExportSavePort = {
      kind: 'file-system-access',
      pickFile,
      ...(options.noFolderWindow === true ? {} : { pickFolder }),
    }
    return { port, pickFile, pickFolder, written }
  }

  it('Export opens the Save window first, with the File name and extension, and writes the file to the one picked', async () => {
    const user = userEvent.setup()
    const downloads = captureDownloads()
    const doExport = exportsAtOnce()
    const { port, pickFile, written } = fakePort({ saveAs: 'Maui beach.webm' })
    render(<ExportControl timeline={titled} doExport={doExport} isTypeSupported={recordsEverything} savePort={port} />)
    await user.click(openButton())
    await user.click(exportButton())
    await waitFor(() => expect(written).toHaveLength(1))
    expect(pickFile).toHaveBeenCalledExactlyOnceWith('Hawaii Vacation 2025.webm', 'webm', 'WebM')
    // The window opened before the export ran.
    expect(pickFile.mock.invocationCallOrder[0]).toBeLessThan(doExport.mock.invocationCallOrder[0])
    expect(written[0].name).toBe('Maui beach.webm')
    expect(await written[0].blob.text()).toBe('exported')
    // Nothing downloads, and the dialog closes as it does on a download.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(downloads).toEqual([])
    expect(screen.queryByTestId('export-download')).not.toBeInTheDocument()
  })

  it('closing the Save window starts no export and leaves the dialog as it was', async () => {
    const user = userEvent.setup()
    const doExport = exportsAtOnce()
    const { port, pickFile } = fakePort({ canceled: true })
    render(<ExportControl timeline={titled} doExport={doExport} isTypeSupported={recordsEverything} savePort={port} />)
    await user.click(openButton())
    await user.clear(nameField())
    await user.type(nameField(), 'Kept')
    await user.click(screen.getByRole('radio', { name: 'MP4' }))
    await user.click(exportButton())
    await waitFor(() => expect(pickFile).toHaveBeenCalledExactlyOnceWith('Kept.mp4', 'mp4', 'MP4'))
    expect(doExport).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(nameField()).toHaveValue('Kept')
    expect(nameField()).toBeEnabled()
    expect(screen.getByRole('radio', { name: 'MP4' })).toBeChecked()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says so in the dialog when the Save window cannot open, and starts no export', async () => {
    const user = userEvent.setup()
    const doExport = exportsAtOnce()
    const port: ExportSavePort = {
      kind: 'file-system-access',
      pickFile: () => Promise.reject(new DOMException('Must be handling a user gesture.', 'SecurityError')),
    }
    render(<ExportControl timeline={titled} doExport={doExport} isTypeSupported={recordsEverything} savePort={port} />)
    await user.click(openButton())
    await user.click(exportButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The Save window could not open: Must be handling a user gesture.',
    )
    expect(doExport).not.toHaveBeenCalled()
  })

  it('a write that fails says so, keeps the dialog open, and does not report the file saved', async () => {
    vi.stubGlobal('AudioContext', class {})
    const long: TimelineState = { entries: [{ ...timeline.entries[0], duration: 100, outPoint: 100 }] }
    const user = userEvent.setup()
    const { port } = fakePort({ saveAs: 'Trip.webm', writeFails: 'The disk is full.' })
    render(<ExportControl timeline={long} doExport={exportsAtOnce()} isTypeSupported={recordsEverything} savePort={port} />)
    await user.click(openButton())
    // Under a Size limit, which would otherwise say "Saved …".
    await user.selectOptions(screen.getByRole('combobox', { name: 'Export size limit' }), '10 MB')
    await user.click(exportButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save Trip.webm: The disk is full.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByTestId('export-size-result')).not.toBeInTheDocument()
  })

  it('the size-limit message names the file picked, and Export again smaller writes to it again', async () => {
    vi.stubGlobal('AudioContext', class {})
    const long: TimelineState = { entries: [{ ...timeline.entries[0], duration: 100, outPoint: 100 }] }
    const sizes = [12_500_000, 9_000_000]
    let call = 0
    const doExport: DoExport = (_timeline, options) => {
      options.onBitrates?.(options.bitrates ?? { videoBitsPerSecond: 1_000_000 })
      return Promise.resolve(new Blob([new Uint8Array(sizes[call++])]))
    }
    const user = userEvent.setup()
    const { port, pickFile, written } = fakePort({ saveAs: 'Trip.webm' })
    render(<ExportControl timeline={long} doExport={doExport} isTypeSupported={recordsEverything} savePort={port} />)
    await user.click(openButton())
    await user.selectOptions(screen.getByRole('combobox', { name: 'Export size limit' }), '10 MB')
    await user.click(exportButton())
    await waitFor(() =>
      expect(screen.getByTestId('export-size-result')).toHaveTextContent(
        'Saved Trip.webm: 12.5 MB — over the 10 MB limit.',
      ),
    )
    await user.click(screen.getByRole('button', { name: 'Export again smaller' }))
    await waitFor(() =>
      expect(screen.getByTestId('export-size-result')).toHaveTextContent('Saved Trip.webm: 9 MB (limit 10 MB).'),
    )
    // One Save window: the smaller file replaces the one over the limit.
    expect(pickFile).toHaveBeenCalledTimes(1)
    expect(written.map(({ name, blob }) => [name, blob.size])).toEqual([
      ['Trip.webm', 12_500_000],
      ['Trip.webm', 9_000_000],
    ])
  })

  it('Each chapter asks for a folder once and lists each file under the name it was written as', async () => {
    const user = userEvent.setup()
    const downloads = captureDownloads()
    const doExport = exportsAtOnce()
    const { port, pickFile, pickFolder, written } = fakePort({
      taken: ['Hawaii Vacation 2025 - 01 Intro.webm'],
    })
    render(<ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} savePort={port} />)
    await user.click(openButton())
    await user.click(screen.getByTestId('export-scope-chapters'))
    expect(screen.getByTestId('export-chapter-naming')).toHaveTextContent('Export asks for the folder to save them in.')
    await user.click(exportButton())
    await waitFor(() => expect(written).toHaveLength(3))
    expect(pickFolder).toHaveBeenCalledOnce()
    expect(pickFolder.mock.invocationCallOrder[0]).toBeLessThan(doExport.mock.invocationCallOrder[0])
    expect(pickFile).not.toHaveBeenCalled()
    expect(written.map(({ name }) => name)).toEqual([
      'Hawaii Vacation 2025 - 01 Intro (1).webm',
      'Hawaii Vacation 2025 - 02 First look.webm',
      'Hawaii Vacation 2025 - 03 The demo.webm',
    ])
    const list = await screen.findByRole('list', { name: 'Exported chapters' })
    expect(list).toHaveTextContent('Hawaii Vacation 2025 - 01 Intro (1).webm')
    expect(screen.getByTestId('export-chapter-folder')).toHaveTextContent('Saved in the folder “Trips”.')
    expect(list).toHaveTextContent('Hawaii Vacation 2025 - 03 The demo.webm')
    expect(downloads).toEqual([])
  })

  it('closing the folder window starts no chapter run', async () => {
    const user = userEvent.setup()
    const doExport = exportsAtOnce()
    const { port, pickFolder } = fakePort({ canceled: true })
    render(<ExportControl timeline={marked} doExport={doExport} isTypeSupported={recordsEverything} savePort={port} />)
    await user.click(openButton())
    await user.click(screen.getByTestId('export-scope-chapters'))
    await user.click(exportButton())
    await waitFor(() => expect(pickFolder).toHaveBeenCalledOnce())
    expect(doExport).not.toHaveBeenCalled()
    expect(screen.getByTestId('export-scope-chapters')).toBeChecked()
    expect(screen.queryByTestId('export-chapter-results')).not.toBeInTheDocument()
  })

  it('a chapter write that fails stops the run there, saying which file, and does not list it', async () => {
    const user = userEvent.setup()
    const { port } = fakePort({ writeFails: 'Permission was refused.' })
    render(<ExportControl timeline={marked} doExport={exportsAtOnce()} isTypeSupported={recordsEverything} savePort={port} />)
    await user.click(openButton())
    await user.click(screen.getByTestId('export-scope-chapters'))
    await user.click(exportButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Stopped at chapter 1 of 3: Intro — Could not save Hawaii Vacation 2025 - 01 Intro.webm: Permission was refused.',
    )
    expect(screen.queryByRole('list', { name: 'Exported chapters' })).not.toBeInTheDocument()
  })

  it('without a folder window, Each chapter downloads as before', async () => {
    const user = userEvent.setup()
    const downloads = captureDownloads()
    const { port, pickFile } = fakePort({ noFolderWindow: true })
    render(<ExportControl timeline={marked} doExport={exportsAtOnce()} isTypeSupported={recordsEverything} savePort={port} />)
    await user.click(openButton())
    await user.click(screen.getByTestId('export-scope-chapters'))
    await user.click(exportButton())
    await waitFor(() => expect(downloads).toHaveLength(3))
    expect(downloads[0]).toBe('Hawaii Vacation 2025 - 01 Intro.webm')
    expect(pickFile).not.toHaveBeenCalled()
  })

  it('on the download path no window opens, and the file downloads as before', async () => {
    const user = userEvent.setup()
    const downloads = captureDownloads()
    render(
      <ExportControl
        timeline={titled}
        doExport={exportsAtOnce()}
        isTypeSupported={recordsEverything}
        savePort={{ kind: 'download' }}
      />,
    )
    await user.click(openButton())
    await user.click(exportButton())
    await waitFor(() => expect(downloads).toEqual(['Hawaii Vacation 2025.webm']))
  })
})

describe('format-note layout structure (#268)', () => {
  // jsdom computes no layout, so the geometry itself (the note below the
  // radio rows, everything inside the dialog) is evidenced by
  // e2e/export-modal-layout.spec.ts; these pin the structure that layout
  // relies on — the note is the format fieldset's own last element, after
  // every radio option, carrying the class the full-width flex rule targets.
  const withWebAudio = () => vi.stubGlobal('AudioContext', class {})

  it('renders the selected format note after every option, as the fieldset tail', async () => {
    withWebAudio()
    const user = userEvent.setup()
    render(<ExportControl timeline={timeline} isTypeSupported={() => true} />)
    await user.click(openButton())
    await user.click(screen.getByRole('radio', { name: 'Audio only (WebM/Opus)' }))

    const note = screen.getByText(
      'Saves just the mixed soundtrack — the file has no video track.',
    )
    expect(note).toHaveClass('export-format-note')
    const fieldset = note.closest('fieldset')
    expect(fieldset).not.toBeNull()
    expect(fieldset!.lastElementChild).toBe(note)
    // The format fieldset's own radios: the Range fieldset (#385, #400)
    // follows the note by design, so its radios are not this rule's.
    const radios = within(fieldset!).getAllByRole('radio')
    expect(radios.length).toBeGreaterThan(1)
    for (const radio of radios) {
      expect(note.compareDocumentPosition(radio) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    }
  })
})
