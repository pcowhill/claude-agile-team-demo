import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { intendedGain, previewTwinOf } from '../lib/mediaGain'
import type { TimelineState } from '../lib/timeline'
import { PreviewPlayer } from './PreviewPlayer'

/**
 * In Firefox an element in the audio graph ignores its rate once its file's
 * sound is over, so an overlay that changes rate has another element carry its
 * sound there (#1549). A file of its own, since the page's one AudioContext is
 * asked for once. What is heard is in `e2e/preview-boost.spec.ts`.
 */
describe("a raised overlay with a speed segment in Firefox's preview (#1549)", () => {
  const routed: HTMLMediaElement[] = []
  const entry = { id: 'e1', clipId: 'c1', name: 'a.webm', duration: 10, url: 'blob:a', inPoint: 0, outPoint: 10 }
  const overlay = { id: 'o1', clipId: 'c2', name: 'b.webm', duration: 6, url: 'blob:b', inPoint: 0, outPoint: 6, offset: 0, x: 0.1, y: 0.1, width: 0.4, height: 0.4 }
  const remaps = [{ id: 'r1', kind: 'speed' as const, start: 1, end: 3, factor: 2 }]
  const withOverlay = (changes: object): TimelineState => ({ entries: [entry], videoOverlays: [{ ...overlay, ...changes }] })
  const seekTo = (value: string) =>
    fireEvent.change(screen.getByRole('slider', { name: 'Seek within sequence' }), { target: { value } })
  const element = () => screen.getByTestId<HTMLVideoElement>('preview-overlay-0')

  beforeEach(() => {
    routed.length = 0
    const node = () => ({ gain: { value: 1 }, connect: () => {}, disconnect: () => {} })
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running'
        createGain = node
        createMediaElementSource = (media: HTMLMediaElement) => {
          routed.push(media)
          return node()
        }
      },
    )
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
    Object.assign(HTMLMediaElement.prototype, { mozCaptureStream: () => {} })
    Object.assign(HTMLVideoElement.prototype, { mozHasAudio: true })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    delete (HTMLMediaElement.prototype as { mozCaptureStream?: unknown }).mozCaptureStream
    delete (HTMLVideoElement.prototype as { mozHasAudio?: unknown }).mozHasAudio
  })

  it('has an audio element carry its sound, and is muted and stays out of the graph itself', () => {
    render(<PreviewPlayer timeline={withOverlay({ volume: 2, remaps })} />)
    seekTo('0.5')
    const twin = previewTwinOf(element())
    expect(twin).toBeInstanceOf(HTMLAudioElement)
    expect(routed).toEqual([twin])
    expect(element().muted).toBe(true)
    expect(intendedGain(element())).toBe(2)
  })

  it('is in the graph itself without a segment, and stays out of it where it is not raised', () => {
    const { rerender } = render(<PreviewPlayer timeline={withOverlay({ remaps })} />)
    seekTo('0.5')
    expect(routed).toEqual([])
    rerender(<PreviewPlayer timeline={withOverlay({ volume: 2 })} />)
    seekTo('0.6')
    expect(routed).toEqual([element()])
    expect(previewTwinOf(element())).toBeUndefined()
    expect(element().muted).toBe(false)
  })

  it('gets a new element, which takes a twin, where the segment comes after', () => {
    const { rerender } = render(<PreviewPlayer timeline={withOverlay({ volume: 2 })} />)
    seekTo('0.5')
    const before = element()
    expect(routed).toEqual([before])
    rerender(<PreviewPlayer timeline={withOverlay({ volume: 2, remaps })} />)
    expect(element()).not.toBe(before)
    expect(previewTwinOf(element())).toBeInstanceOf(HTMLAudioElement)
    expect(element().currentTime).toBe(0.5)
    // Once only.
    const after = element()
    rerender(<PreviewPlayer timeline={withOverlay({ volume: 3, remaps })} />)
    expect(element()).toBe(after)
  })

  it('lets go of the twin with its overlay, and with the preview', () => {
    const { rerender, unmount } = render(<PreviewPlayer timeline={withOverlay({ volume: 2, remaps })} />)
    seekTo('0.5')
    const first = element()
    rerender(<PreviewPlayer timeline={{ entries: [entry] }} />)
    expect(previewTwinOf(first)).toBeUndefined()
    rerender(<PreviewPlayer timeline={withOverlay({ volume: 2, remaps })} />)
    seekTo('0.7')
    const second = element()
    expect(previewTwinOf(second)).toBeDefined()
    unmount()
    expect(previewTwinOf(second)).toBeUndefined()
  })
})
