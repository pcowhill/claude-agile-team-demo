import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../App'
import { FreeMediaDialog } from '../../components/FreeMediaDialog'
import { libraryHeaderContributions } from '../../lib/libraryHeader'
import type { LibraryHeaderContentProps } from '../../lib/libraryHeader'
import type { ProbedMedia } from '../../lib/probeMedia'
import { builtInPlugins } from '../catalog'
import { activate as activateSoundLibrary } from '../soundLibrary/index'
import { activate, SAMPLE_MEDIA_ITEM_ID } from './index'
import { SampleMediaContent } from './SampleMediaContent'
import { sampleDetails, sampleFileName, sampleMimeType, SAMPLES } from './samples'
import type { Sample } from './samples'
import manifest from './samples/manifest.json'

/**
 * The Sample media plugin (#1305), against the app's real Media Library
 * header registry: `activate` is what the plugin runtime calls after loading
 * the lazy chunk, and the deactivate it returns is the cleanup.
 */

const deactivations: (() => void)[] = []

afterEach(() => {
  for (const deactivate of deactivations.splice(0).reverse()) deactivate()
})

const enable = (plugin: () => () => void = activate) =>
  act(() => {
    deactivations.push(plugin())
  })

/** A probe that accepts any file as a 1 s video clip: jsdom cannot decode. */
const probeMedia = async (): Promise<ProbedMedia> => ({ duration: 1, url: 'blob:probed', kind: 'video' })

const twoSamples: Sample[] = [
  { id: 'shapes', name: 'Shapes', kind: 'video', duration: 15, width: 1280, height: 720, licence: 'CC0-1.0', source: 's', extension: 'webm', url: '/samples/shapes.webm' },
  { id: 'logo', name: 'Logo', kind: 'image', width: 640, height: 240, licence: 'CC0-1.0', source: 's', extension: 'png', url: '/samples/logo.png' },
]

/** The plugin's sections inside the core Free media… dialog (#1304), as the header opens them. */
function renderInDialog(options: Partial<Pick<Parameters<typeof SampleMediaContent>[0], 'samples' | 'fetchSample'>>, onImportFiles = vi.fn()) {
  const Content = (props: LibraryHeaderContentProps) => <SampleMediaContent {...props} {...options} />
  return render(
    <FreeMediaDialog sources={[{ id: 'sample-media:test', name: 'Sample media', Content }]} onImportFiles={onImportFiles} onClose={vi.fn()} />,
  )
}

describe('Sample media plugin (#1305)', () => {
  it('is a catalog entry with a lazy load, after the Sound library, and needs no projectUses', async () => {
    const ids = builtInPlugins.map((plugin) => plugin.id)
    expect(ids.indexOf('sample-media')).toBe(ids.indexOf('sound-library') + 1)
    const spec = builtInPlugins.find((plugin) => plugin.id === 'sample-media')
    expect(spec?.name).toBe('Sample media')
    // An added sample is an ordinary library clip: no project depends on it.
    expect(spec?.projectUses).toBeUndefined()
    const module = await spec!.load()
    expect(module.activate).toBe(activate)
  })

  it('ships the set #1301 approved: three clips and two stills, at their sizes, each with a file, a licence and a source', () => {
    expect(SAMPLES).toHaveLength(manifest.samples.length)
    const set = SAMPLES.map(({ name, kind, width, height, hasAudio }) => ({ name, kind, size: `${width}×${height}`, sound: hasAudio === true }))
    expect(set).toEqual([
      { name: 'Screen demo', kind: 'video', size: '1280×720', sound: false },
      { name: 'Moving shapes', kind: 'video', size: '1280×720', sound: false },
      { name: 'Countdown', kind: 'video', size: '1280×720', sound: true },
      { name: 'Logo', kind: 'image', size: '640×240', sound: false },
      { name: 'Backdrop', kind: 'image', size: '1920×1080', sound: false },
    ])
    const lengths = Object.fromEntries(SAMPLES.filter((sample) => sample.kind === 'video').map((sample) => [sample.id, sample.duration]))
    expect(lengths['screen-demo']).toBeCloseTo(20, 0)
    expect(lengths['moving-shapes']).toBeCloseTo(15, 0)
    expect(lengths.countdown).toBeCloseTo(10, 0)
    for (const sample of SAMPLES) {
      expect(sample.url, sample.id).toMatch(sample.kind === 'image' ? /\.png(\?|$)/ : /\.webm(\?|$)/)
      expect(sample.licence).toBe('CC0-1.0')
      expect(sample.source).not.toBe('')
    }
  })

  it('names and types an added file by its sample, and describes each row', () => {
    const [shapes, logo] = twoSamples
    expect(sampleFileName(shapes)).toBe('Shapes.webm')
    expect(sampleFileName(logo)).toBe('Logo.png')
    expect(sampleMimeType(shapes)).toBe('video/webm')
    expect(sampleMimeType(logo)).toBe('image/png')
    expect(sampleDetails(shapes)).toBe('15 s')
    expect(sampleDetails({ ...shapes, duration: 10.008, hasAudio: true })).toBe('10 s, with sound')
    expect(sampleDetails(logo)).toBe('640 × 240')
  })

  it('adds Free media… while it is on, alone; the deactivate removes it', () => {
    render(<App probeMedia={probeMedia} />)
    expect(screen.queryByRole('button', { name: 'Free media…' })).toBeNull()
    enable()
    expect(libraryHeaderContributions.find(SAMPLE_MEDIA_ITEM_ID)?.name).toBe('Sample media')
    const button = screen.getByRole('button', { name: 'Free media…' })
    expect(screen.getByRole('button', { name: 'Import clips' }).nextElementSibling).toBe(button)
    act(() => deactivations.pop()!())
    expect(screen.queryByRole('button', { name: 'Free media…' })).toBeNull()
  })

  it('lists Clips and Images in Free media…, beside the Sound library\'s Sounds and Music when that is on too', async () => {
    enable(activateSoundLibrary)
    enable()
    render(<App probeMedia={probeMedia} />)
    await userEvent.click(screen.getByRole('button', { name: 'Free media…' }))
    const dialog = screen.getByRole('dialog', { name: 'Free media' })
    const regions = (group: string) =>
      within(within(dialog).getByRole('group', { name: group }))
        .getAllByRole('region')
        .map((section) => section.getAttribute('aria-label'))
    expect(regions('Sound library')).toEqual(['Sounds', 'Music'])
    expect(regions('Sample media')).toEqual(['Clips', 'Images'])
    const rows = (section: string) =>
      within(within(dialog).getByRole('region', { name: section }))
        .getAllByRole('listitem')
        .map((row) => [...row.children].map((part) => part.textContent))
    expect(rows('Clips')).toEqual(
      SAMPLES.filter((sample) => sample.kind === 'video').map((sample) => [sample.name, sampleDetails(sample), 'Add']),
    )
    expect(rows('Images')).toEqual([
      ['Logo', '640 × 240', 'Add'],
      ['Backdrop', '1920 × 1080', 'Add'],
    ])
  })

  it('Add imports the sample as an ordinary clip under its name, and it stays when the plugin is disabled', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response('webm bytes', { headers: { 'content-type': 'video/webm' } })))
    try {
      enable()
      render(<App probeMedia={probeMedia} />)
      await userEvent.click(screen.getByRole('button', { name: 'Free media…' }))
      const dialog = screen.getByRole('dialog', { name: 'Free media' })
      expect(fetchSpy).not.toHaveBeenCalled()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Add Screen demo to the library' }))
      expect(await within(dialog).findByText('Added Screen demo to the library.')).toBeInTheDocument()
      expect(fetchSpy).toHaveBeenCalledTimes(1)
      expect(String(fetchSpy.mock.calls[0][0])).toBe(SAMPLES.find((sample) => sample.id === 'screen-demo')!.url)
      const clips = screen.getByRole('list', { name: 'Imported clips' })
      await waitFor(() => expect(within(clips).getAllByRole('listitem')).toHaveLength(1))
      expect(within(clips).getByText('Screen demo.webm')).toBeInTheDocument()
      // The dialog stays open for the next sample.
      expect(screen.getByRole('dialog', { name: 'Free media' })).toBeInTheDocument()

      act(() => deactivations.pop()!())
      expect(screen.queryByRole('dialog', { name: 'Free media' })).toBeNull()
      expect(within(clips).getByText('Screen demo.webm')).toBeInTheDocument()
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('Add fetches only that file and hands the library a File of the sample\'s kind', async () => {
    const onImportFiles = vi.fn()
    const fetchSample = vi.fn(() => Promise.resolve(new Response('png')))
    renderInDialog({ samples: twoSamples, fetchSample }, onImportFiles)
    await userEvent.click(screen.getByRole('button', { name: 'Add Logo to the library' }))
    await screen.findByText('Added Logo to the library.')
    expect(fetchSample).toHaveBeenCalledTimes(1)
    expect(fetchSample).toHaveBeenCalledWith('/samples/logo.png')
    const [[file]] = onImportFiles.mock.calls[0] as [[File]]
    expect(file.name).toBe('Logo.png')
    expect(file.type).toBe('image/png')
    expect(await file.text()).toBe('png')
  })

  it('Add stays focusable while its sample downloads, and a second press then fetches nothing', async () => {
    let finish: (response: Response) => void = () => {}
    const fetchSample = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)))
    const onImportFiles = vi.fn()
    renderInDialog({ samples: twoSamples, fetchSample }, onImportFiles)
    const add = screen.getByRole('button', { name: 'Add Shapes to the library' })
    await userEvent.click(add)
    expect(screen.getByText('Adding Shapes…')).toBeInTheDocument()
    expect(add).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(add)
    expect(fetchSample).toHaveBeenCalledTimes(1)
    await act(async () => finish(new Response('webm')))
    await screen.findByText('Added Shapes to the library.')
    expect(onImportFiles).toHaveBeenCalledTimes(1)
    expect(add).not.toHaveAttribute('aria-disabled')
    expect(add).toHaveFocus()
  })

  it('a failed download imports nothing and says why', async () => {
    const onImportFiles = vi.fn()
    const fetchSample = vi.fn(() => Promise.resolve(new Response('', { status: 404 })))
    renderInDialog({ samples: twoSamples, fetchSample }, onImportFiles)
    await userEvent.click(screen.getByRole('button', { name: 'Add Shapes to the library' }))
    expect(await screen.findByText('Shapes could not be downloaded: the server answered 404.')).toBeInTheDocument()
    expect(onImportFiles).not.toHaveBeenCalled()
  })
})
