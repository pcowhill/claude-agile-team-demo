import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createPlayheadStore } from '../lib/playheadStore'
import type { TimelineEntry, TimelineState } from '../lib/timeline'
import { TrackTimeline } from './TrackTimeline'

/**
 * The graphical Timeline's playhead and ruler (#1138). jsdom has no layout,
 * so the panel measures no width and draws at its floor zoom, 0.5 px per
 * second; these tests use that scale. Where the line lands at a real zoom,
 * and how it follows playback, is measured in a browser
 * (`e2e/graphical-timeline.spec.ts`).
 */

const PX_PER_SECOND = 0.5
const HEADER_PX = 76

const entry = (id: string, duration: number): TimelineEntry => ({
  id,
  clipId: `clip-${id}`,
  name: `${id}.webm`,
  duration,
  url: `blob:${id}`,
  inPoint: 0,
  outPoint: duration,
})

/** Two 10 s clips end to end: a 20 s sequence. */
const timeline: TimelineState = { entries: [entry('a', 10), entry('b', 10)] }

const ruler = () => screen.getByRole('slider', { name: 'Playhead' })
const lineLeft = () => Number.parseFloat(screen.getByTestId('tt-playhead').style.left)

describe('the graphical Timeline selection (#1139)', () => {
  const withAudio: TimelineState = {
    ...timeline,
    audioTracks: [
      { id: 'm', clipId: 'clip-m', name: 'music.wav', url: 'blob:m', duration: 30, offset: 0, inPoint: 0, outPoint: 12 },
    ],
  }
  const block = (name: RegExp) => screen.getByRole('listitem', { name })

  it("a click on a block selects its element, and the selection's block is ringed", () => {
    const onSelect = vi.fn()
    const { rerender } = render(<TrackTimeline timeline={withAudio} onSelect={onSelect} />)
    fireEvent.click(block(/^b\.webm/))
    expect(onSelect).toHaveBeenLastCalledWith({ kind: 'entry', id: 'b' })
    // A click on the block's name is a click on the block.
    fireEvent.click(block(/^music\.wav/).querySelector('.tt-block-name')!)
    expect(onSelect).toHaveBeenLastCalledWith({ kind: 'audio-track', id: 'm' })
    rerender(<TrackTimeline timeline={withAudio} onSelect={onSelect} selection={{ kind: 'audio-track', id: 'm' }} />)
    expect(block(/^music\.wav/)).toHaveAttribute('aria-current', 'true')
    expect(block(/^music\.wav/)).toHaveClass('tt-block-selected')
    expect(block(/^b\.webm/)).not.toHaveAttribute('aria-current')
  })

  it('empty track space clears it; the ruler, the zoom buttons and the track headers leave it alone', () => {
    const onSelect = vi.fn()
    render(<TrackTimeline timeline={withAudio} onSelect={onSelect} selection={{ kind: 'entry', id: 'a' }} />)
    fireEvent.click(ruler())
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    fireEvent.click(screen.getByText('Video', { selector: '.tt-header' }))
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('list', { name: 'Text track' }))
    expect(onSelect).toHaveBeenLastCalledWith(null)
  })

  it('Escape in the panel clears it, and does nothing with nothing selected', () => {
    const onSelect = vi.fn()
    const { rerender } = render(<TrackTimeline timeline={withAudio} onSelect={onSelect} />)
    fireEvent.keyDown(ruler(), { key: 'Escape' })
    expect(onSelect).not.toHaveBeenCalled()
    rerender(<TrackTimeline timeline={withAudio} onSelect={onSelect} selection={{ kind: 'entry', id: 'a' }} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Fit' }), { key: 'Escape' })
    expect(onSelect).toHaveBeenLastCalledWith(null)
  })

  it("a double-click on a block opens the Inspector on its element (#1140); elsewhere it does not", () => {
    const onOpenProperties = vi.fn()
    render(<TrackTimeline timeline={withAudio} onSelect={vi.fn()} onOpenProperties={onOpenProperties} />)
    fireEvent.doubleClick(block(/^music\.wav/).querySelector('.tt-block-name')!)
    expect(onOpenProperties).toHaveBeenLastCalledWith({ kind: 'audio-track', id: 'm' })
    fireEvent.doubleClick(block(/^a\.webm/))
    expect(onOpenProperties).toHaveBeenLastCalledWith({ kind: 'entry', id: 'a' })
    // Empty track space, the ruler and a header open nothing.
    fireEvent.doubleClick(screen.getByRole('list', { name: 'Text track' }))
    fireEvent.doubleClick(ruler())
    fireEvent.doubleClick(screen.getByText('Video', { selector: '.tt-header' }))
    expect(onOpenProperties).toHaveBeenCalledTimes(2)
  })
})

describe("the graphical Timeline blocks' keyboard route (#1140, part 3)", () => {
  /** Three clips on the Video track, and one audio track on the Audio track. */
  const threeClips: TimelineState = {
    entries: [entry('a', 10), entry('b', 10), entry('c', 10)],
    audioTracks: [
      { id: 'm', clipId: 'clip-m', name: 'music.wav', url: 'blob:m', duration: 30, offset: 0, inPoint: 0, outPoint: 12 },
    ],
  }
  const block = (name: RegExp) => screen.getByRole('listitem', { name })
  const tabStops = () =>
    Array.from(document.querySelectorAll<HTMLElement>('.tt-block'))
      .filter((each) => each.tabIndex === 0)
      .map((each) => each.dataset.id)

  /** Runs `body` with a stand-in for the transport, which listens on the window (#203). */
  const withTransport = (body: (transport: ReturnType<typeof vi.fn>) => void) => {
    const transport = vi.fn()
    window.addEventListener('keydown', transport)
    try {
      body(transport)
    } finally {
      window.removeEventListener('keydown', transport)
    }
  }

  it("each lane is one Tab stop: its first block, or the selected block, or the one last focused", () => {
    const { rerender } = render(<TrackTimeline timeline={threeClips} onSelect={vi.fn()} />)
    expect(tabStops()).toEqual(['a', 'm'])
    rerender(<TrackTimeline timeline={threeClips} onSelect={vi.fn()} selection={{ kind: 'entry', id: 'b' }} />)
    expect(tabStops()).toEqual(['b', 'm'])
    act(() => block(/^c\.webm/).focus())
    expect(tabStops()).toEqual(['c', 'm'])
    // A transition is not a stop.
    expect(document.querySelectorAll('.tt-transition[tabindex]')).toHaveLength(0)
  })

  it('← / → and Home / End move the focus along the lane, without selecting, and stop there', () => {
    const onSelect = vi.fn()
    render(<TrackTimeline timeline={threeClips} onSelect={onSelect} />)
    withTransport((transport) => {
      act(() => block(/^a\.webm/).focus())
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
      expect(document.activeElement).toBe(block(/^b\.webm/))
      fireEvent.keyDown(document.activeElement!, { key: 'End' })
      expect(document.activeElement).toBe(block(/^c\.webm/))
      // At the lane's end the focus stays, rather than leaving the lane.
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
      expect(document.activeElement).toBe(block(/^c\.webm/))
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
      expect(document.activeElement).toBe(block(/^b\.webm/))
      fireEvent.keyDown(document.activeElement!, { key: 'Home' })
      expect(document.activeElement).toBe(block(/^a\.webm/))
      expect(transport).not.toHaveBeenCalled()
      expect(onSelect).not.toHaveBeenCalled()
      // The audio track is its own lane: the arrows do not cross to it.
      act(() => block(/^music\.wav/).focus())
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
      expect(document.activeElement).toBe(block(/^music\.wav/))
    })
  })

  it('Space selects the focused block and Enter also opens the Inspector on it; neither reaches the transport', () => {
    const onSelect = vi.fn()
    const onOpenProperties = vi.fn()
    render(<TrackTimeline timeline={threeClips} onSelect={onSelect} onOpenProperties={onOpenProperties} />)
    withTransport((transport) => {
      act(() => block(/^b\.webm/).focus())
      fireEvent.keyDown(document.activeElement!, { key: ' ' })
      expect(onSelect).toHaveBeenLastCalledWith({ kind: 'entry', id: 'b' })
      expect(onOpenProperties).not.toHaveBeenCalled()
      act(() => block(/^music\.wav/).focus())
      fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
      expect(onSelect).toHaveBeenLastCalledWith({ kind: 'audio-track', id: 'm' })
      expect(onOpenProperties).toHaveBeenLastCalledWith({ kind: 'audio-track', id: 'm' })
      expect(transport).not.toHaveBeenCalled()
    })
  })

  it('a press on a block leaves the focus on the panel, not the block, and makes the block its lane\'s Tab stop', () => {
    render(<TrackTimeline timeline={threeClips} onSelect={vi.fn()} />)
    const press = createEvent.mouseDown(block(/^c\.webm/))
    fireEvent(block(/^c\.webm/), press)
    // The default would focus the block; the panel takes the focus instead.
    expect(press.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Timeline' }))
    expect(tabStops()).toEqual(['c', 'm'])
    // A press elsewhere in the grid is left alone.
    const elsewhere = createEvent.mouseDown(screen.getByRole('slider', { name: 'Playhead' }))
    fireEvent(screen.getByRole('slider', { name: 'Playhead' }), elsewhere)
    expect(elsewhere.defaultPrevented).toBe(false)
  })

  it('a key with a modifier, ↑ / ↓ and the other keys go on to the transport; Escape still clears the selection', () => {
    const onSelect = vi.fn()
    render(<TrackTimeline timeline={threeClips} onSelect={onSelect} selection={{ kind: 'entry', id: 'a' }} />)
    withTransport((transport) => {
      act(() => block(/^a\.webm/).focus())
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight', shiftKey: true })
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
      fireEvent.keyDown(document.activeElement!, { key: 'm' })
      expect(transport).toHaveBeenCalledTimes(3)
      expect(document.activeElement).toBe(block(/^a\.webm/))
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
      expect(onSelect).toHaveBeenLastCalledWith(null)
    })
  })
})

describe('the graphical Timeline playhead (#1138)', () => {
  it("draws the line at the Preview's time and follows it, clamped to the sequence", () => {
    const playhead = createPlayheadStore()
    render(<TrackTimeline timeline={timeline} playhead={playhead} />)
    expect(lineLeft()).toBe(HEADER_PX)
    act(() => {
      playhead.current = 8
    })
    expect(lineLeft()).toBe(HEADER_PX + 8 * PX_PER_SECOND)
    expect(ruler()).toHaveAttribute('aria-valuenow', '8')
    expect(ruler()).toHaveAttribute('aria-valuetext', '8s')
    expect(ruler()).toHaveAttribute('aria-valuemax', '20')
    // A time past the end (an edit shortened the sequence under it) is
    // drawn at the end, as the Preview's readout clamps it.
    act(() => {
      playhead.current = 31
    })
    expect(lineLeft()).toBe(HEADER_PX + 20 * PX_PER_SECOND)
  })

  it('a press on the ruler seeks to the time under the pointer, a drag keeps seeking, and a release stops', () => {
    const onSeek = vi.fn()
    render(<TrackTimeline timeline={timeline} playhead={createPlayheadStore()} onSeek={onSeek} />)
    // The ruler's box starts at the tracks' time zero, 100 px into the window.
    vi.spyOn(ruler(), 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 0, 600, 22))
    fireEvent.pointerDown(ruler(), { pointerId: 1, button: 0, clientX: 100 + 3 })
    expect(onSeek).toHaveBeenLastCalledWith(3 / PX_PER_SECOND)
    fireEvent.pointerMove(ruler(), { pointerId: 1, clientX: 100 + 7 })
    expect(onSeek).toHaveBeenLastCalledWith(7 / PX_PER_SECOND)
    // Dragged past the end of the sequence, or before its start: held to it.
    fireEvent.pointerMove(ruler(), { pointerId: 1, clientX: 100 + 500 })
    expect(onSeek).toHaveBeenLastCalledWith(20)
    fireEvent.pointerMove(ruler(), { pointerId: 1, clientX: 40 })
    expect(onSeek).toHaveBeenLastCalledWith(0)
    fireEvent.pointerUp(ruler(), { pointerId: 1, clientX: 40 })
    const calls = onSeek.mock.calls.length
    fireEvent.pointerMove(ruler(), { pointerId: 1, clientX: 100 + 5 })
    expect(onSeek).toHaveBeenCalledTimes(calls)
    // Only the main button scrubs.
    fireEvent.pointerDown(ruler(), { pointerId: 2, button: 2, clientX: 100 + 5 })
    expect(onSeek).toHaveBeenCalledTimes(calls)
  })

  it("the ruler's keys step and jump the playhead, and stop there so the transport does not act on them too", () => {
    const playhead = createPlayheadStore(6)
    const onSeek = vi.fn((time: number) => {
      playhead.current = time
    })
    render(<TrackTimeline timeline={timeline} playhead={playhead} onSeek={onSeek} stepSeconds={1} largeStepSeconds={5} />)
    // The transport listens on the window (#203).
    const transport = vi.fn()
    window.addEventListener('keydown', transport)
    try {
      fireEvent.keyDown(ruler(), { key: 'ArrowRight' })
      expect(onSeek).toHaveBeenLastCalledWith(7)
      fireEvent.keyDown(ruler(), { key: 'ArrowLeft', shiftKey: true })
      expect(onSeek).toHaveBeenLastCalledWith(2)
      fireEvent.keyDown(ruler(), { key: 'ArrowLeft', shiftKey: true })
      expect(onSeek).toHaveBeenLastCalledWith(0)
      fireEvent.keyDown(ruler(), { key: 'End' })
      expect(onSeek).toHaveBeenLastCalledWith(20)
      fireEvent.keyDown(ruler(), { key: 'Home' })
      expect(onSeek).toHaveBeenLastCalledWith(0)
      expect(transport).not.toHaveBeenCalled()
      // Any other key, Space for play included, goes on to the transport.
      fireEvent.keyDown(ruler(), { key: ' ' })
      expect(transport).toHaveBeenCalledTimes(1)
      expect(onSeek).toHaveBeenCalledTimes(5)
    } finally {
      window.removeEventListener('keydown', transport)
    }
  })
})
