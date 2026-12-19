import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { blockDropAction } from '../lib/blockDrag'
import type { BlockDrop } from '../lib/blockDrag'
import { createPlayheadStore } from '../lib/playheadStore'
import { LIBRARY_CLIPS_TYPE } from '../lib/libraryDrop'
import type { LibraryClip } from '../lib/mediaLibrary'
import { DEFAULT_TEXT } from '../lib/textOverlay'
import { timelineReducer } from '../lib/timeline'
import type { TimelineEntry, TimelineState } from '../lib/timeline'
import type { Selection } from '../lib/selection'
import { trackModel } from '../lib/trackLayout'
import { TrackTimeline } from './TrackTimeline'

/**
 * The graphical Timeline's playhead and ruler (#1138). jsdom has no layout,
 * so the panel measures no width and draws at its floor zoom, 0.5 px per
 * second; these tests use that scale. Where the line lands at a real zoom,
 * and how it follows playback, is measured in a browser
 * (`e2e/graphical-timeline.spec.ts`).
 */

const PX_PER_SECOND = 0.5
const HEADER_PX = 136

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

describe('several selected on the graphical Timeline (#1145, step 1)', () => {
  /** Three clips on the video track, and a text overlay on its own track. */
  const three: TimelineState = {
    entries: [entry('a', 10), entry('b', 10), entry('c', 10)],
    texts: [{ ...DEFAULT_TEXT, id: 't', content: 'Hello', offset: 2, duration: 3 }],
  }
  const block = (name: RegExp) => screen.getByRole('listitem', { name })
  const a = { kind: 'entry', id: 'a' } as const
  const b = { kind: 'entry', id: 'b' } as const
  const c = { kind: 'entry', id: 'c' } as const

  it('Ctrl-click and Cmd-click add a block to the selection, and take a selected one out', () => {
    const onSelect = vi.fn()
    const onSelectMany = vi.fn()
    render(<TrackTimeline timeline={three} onSelect={onSelect} onSelectMany={onSelectMany} selections={[a]} selection={a} />)
    fireEvent.click(block(/^c\.webm/), { ctrlKey: true })
    expect(onSelectMany).toHaveBeenLastCalledWith([a, c])
    fireEvent.click(block(/^Hello/), { metaKey: true })
    expect(onSelectMany).toHaveBeenLastCalledWith([a, { kind: 'text', id: 't' }])
    fireEvent.click(block(/^a\.webm/), { ctrlKey: true })
    expect(onSelectMany).toHaveBeenLastCalledWith([])
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('Shift-click selects the blocks of the track from the anchor, and a block on another track alone', () => {
    const onSelect = vi.fn()
    const onSelectMany = vi.fn()
    render(<TrackTimeline timeline={three} onSelect={onSelect} onSelectMany={onSelectMany} selections={[a]} selection={a} />)
    fireEvent.click(block(/^c\.webm/), { shiftKey: true })
    expect(onSelectMany).toHaveBeenLastCalledWith([b, c, a])
    fireEvent.click(block(/^Hello/), { shiftKey: true })
    expect(onSelectMany).toHaveBeenLastCalledWith([{ kind: 'text', id: 't' }])
  })

  it('every selected block is ringed, and a plain click still selects one alone', () => {
    const onSelect = vi.fn()
    render(<TrackTimeline timeline={three} onSelect={onSelect} onSelectMany={vi.fn()} selections={[a, c]} selection={c} />)
    expect(block(/^a\.webm/)).toHaveClass('tt-block-selected')
    expect(block(/^c\.webm/)).toHaveAttribute('aria-current', 'true')
    expect(block(/^b\.webm/)).not.toHaveAttribute('aria-current')
    fireEvent.click(block(/^b\.webm/))
    expect(onSelect).toHaveBeenLastCalledWith(b)
  })

  it('without onSelectMany a modified click selects the block alone, as before', () => {
    const onSelect = vi.fn()
    render(<TrackTimeline timeline={three} onSelect={onSelect} selection={a} />)
    fireEvent.click(block(/^c\.webm/), { ctrlKey: true })
    expect(onSelect).toHaveBeenLastCalledWith(c)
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

describe('dragging blocks on the graphical Timeline (#1141, part 1)', () => {
  // Three 10 s clips (0–10, 10–20, 20–30) and a 12 s track from 0. At
  // jsdom's 0.5 px per second, 1 px of drag is 2 s.
  const project: TimelineState = {
    entries: [entry('a', 10), entry('b', 10), entry('c', 10)],
    audioTracks: [
      { id: 'm', clipId: 'clip-m', name: 'music.wav', url: 'blob:m', duration: 30, offset: 0, inPoint: 0, outPoint: 12 },
    ],
  }
  const block = (name: RegExp) => screen.getByRole('listitem', { name })
  const marker = () => document.querySelector<HTMLElement>('.tt-drop-marker')
  const setUp = () => {
    const onMoveBlock = vi.fn()
    const onSelect = vi.fn()
    render(<TrackTimeline timeline={project} onMoveBlock={onMoveBlock} onSelect={onSelect} selection={{ kind: 'entry', id: 'b' }} />)
    return { onMoveBlock, onSelect }
  }

  it('a press that moves less than the threshold is not a drag', () => {
    const { onMoveBlock, onSelect } = setUp()
    fireEvent.pointerDown(block(/^a\.webm/), { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(block(/^a\.webm/), { pointerId: 1, clientX: 103 })
    expect(block(/^a\.webm/)).not.toHaveClass('tt-block-dragging')
    fireEvent.pointerUp(block(/^a\.webm/), { pointerId: 1, clientX: 103 })
    expect(onMoveBlock).not.toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('a sequence block follows the pointer with a drop marker, and its drop asks for one reorder', () => {
    const { onMoveBlock, onSelect } = setUp()
    const a = block(/^a\.webm/)
    fireEvent.pointerDown(a, { pointerId: 1, button: 0, clientX: 100 })
    // 12 px is 24 s: a's middle (5 s) passes b's (15 s) and c's (25 s).
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 112 })
    expect(onSelect).toHaveBeenLastCalledWith({ kind: 'entry', id: 'a' })
    expect(a).toHaveClass('tt-block-dragging')
    expect(a.style.transform).toBe('translateX(12px)')
    // After c, which ends at 30 s: 15 px.
    expect(marker()?.style.left).toBe('15px')
    // Back to 6 px (12 s): past b's middle only, so the marker moves to b's end, 20 s.
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 106 })
    expect(marker()?.style.left).toBe('10px')
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 112 })
    fireEvent.pointerUp(a, { pointerId: 1, clientX: 112 })
    // The release's click, landing on another block, does not select it.
    fireEvent.click(block(/^c\.webm/))
    expect(onSelect).toHaveBeenLastCalledWith({ kind: 'entry', id: 'a' })
    expect(onMoveBlock).toHaveBeenCalledTimes(1)
    expect(onMoveBlock).toHaveBeenCalledWith({ type: 'reorder', id: 'a', to: 2 })
    expect(a).not.toHaveClass('tt-block-dragging')
    expect(marker()).toBeNull()
  })

  it('a sequence block dropped short of a neighbour\'s middle shows no marker and asks for nothing', () => {
    const { onMoveBlock } = setUp()
    const b = block(/^b\.webm/)
    fireEvent.pointerDown(b, { pointerId: 1, button: 0, clientX: 100 })
    // 2 s: b's middle (15 s) to 17 s, short of c's (25 s).
    fireEvent.pointerMove(b, { pointerId: 1, clientX: 101 })
    fireEvent.pointerMove(b, { pointerId: 1, clientX: 105 })
    expect(b).toHaveClass('tt-block-dragging')
    expect(marker()).toBeNull()
    fireEvent.pointerUp(b, { pointerId: 1, clientX: 105 })
    expect(onMoveBlock).not.toHaveBeenCalled()
  })

  it('any other block retimes by the drag, and stops at the sequence start', () => {
    const { onMoveBlock, onSelect } = setUp()
    const music = block(/^music\.wav/)
    fireEvent.pointerDown(music, { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(music, { pointerId: 1, clientX: 104 })
    expect(onSelect).toHaveBeenLastCalledWith({ kind: 'audio-track', id: 'm' })
    expect(music.style.transform).toBe('translateX(4px)')
    expect(marker()).toBeNull()
    fireEvent.pointerUp(music, { pointerId: 1, clientX: 104 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'retime', id: 'm', kind: 'audio', start: 8 })
    // Leftwards from 0 it is drawn where it is, and its drop asks for nothing.
    fireEvent.pointerDown(music, { pointerId: 2, button: 0, clientX: 100 })
    fireEvent.pointerMove(music, { pointerId: 2, clientX: 90 })
    expect(music.style.transform).toBe('translateX(0px)')
    fireEvent.pointerUp(music, { pointerId: 2, clientX: 90 })
    expect(onMoveBlock).toHaveBeenCalledTimes(1)
  })

  it('Escape mid-drag cancels it with nothing asked for, and does not also clear the selection', () => {
    const { onMoveBlock, onSelect } = setUp()
    const a = block(/^a\.webm/)
    fireEvent.pointerDown(a, { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 112 })
    onSelect.mockClear()
    fireEvent.keyDown(a, { key: 'Escape' })
    expect(a).not.toHaveClass('tt-block-dragging')
    expect(a.style.transform).toBe('')
    expect(marker()).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
    // The rest of the gesture does nothing, and the click its release makes
    // over empty track space does not clear the selection either.
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 120 })
    fireEvent.pointerUp(a, { pointerId: 1, clientX: 120 })
    fireEvent.click(screen.getByRole('list', { name: 'Video track' }))
    expect(a).not.toHaveClass('tt-block-dragging')
    expect(onMoveBlock).not.toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalled()
    // The next click is a click again.
    fireEvent.pointerDown(screen.getByRole('list', { name: 'Video track' }), { pointerId: 2, button: 0, clientX: 300 })
    fireEvent.click(screen.getByRole('list', { name: 'Video track' }))
    expect(onSelect).toHaveBeenLastCalledWith(null)
  })

  it('a cancelled pointer ends the drag with nothing asked for; a right-button press never starts one', () => {
    const { onMoveBlock } = setUp()
    const a = block(/^a\.webm/)
    fireEvent.pointerDown(a, { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 112 })
    fireEvent.pointerCancel(a, { pointerId: 1 })
    expect(a).not.toHaveClass('tt-block-dragging')
    fireEvent.pointerUp(a, { pointerId: 1, clientX: 112 })
    fireEvent.pointerDown(a, { pointerId: 2, button: 2, clientX: 100 })
    fireEvent.pointerMove(a, { pointerId: 2, clientX: 112 })
    expect(a).not.toHaveClass('tt-block-dragging')
    fireEvent.pointerUp(a, { pointerId: 2, clientX: 112 })
    expect(onMoveBlock).not.toHaveBeenCalled()
  })
})

describe('snapping a dragged block on the graphical Timeline (#1141, part 2)', () => {
  // Three 10 s clips (0–30) and a 12 s track from 0, with the playhead at
  // 13 s. At jsdom's 0.5 px per second the reach, 8 px, is 16 s, and 1 px of
  // drag is 2 s. Dragged 6 px (12 s), the track would start at 12 s; its
  // start is 1 s from the playhead, nearer than any other target.
  const project: TimelineState = {
    entries: [entry('a', 10), entry('b', 10), entry('c', 10)],
    audioTracks: [
      { id: 'm', clipId: 'clip-m', name: 'music.wav', url: 'blob:m', duration: 30, offset: 0, inPoint: 0, outPoint: 12 },
    ],
  }
  const music = () => screen.getByRole('listitem', { name: /^music\.wav/ })
  const snapLine = () => document.querySelector<HTMLElement>('.tt-snap-line')
  const snapButton = () => screen.getByRole('button', { name: 'Snap' })
  const setUp = () => {
    const onMoveBlock = vi.fn()
    render(<TrackTimeline timeline={project} playhead={createPlayheadStore(13)} onMoveBlock={onMoveBlock} />)
    return { onMoveBlock }
  }
  const drag = (altKey = false) => {
    fireEvent.pointerDown(music(), { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(music(), { pointerId: 1, clientX: 106, altKey })
  }

  it('a block held within reach of the playhead is drawn on it with a snap line, and dropped exactly there', () => {
    const { onMoveBlock } = setUp()
    expect(snapButton()).toHaveAttribute('aria-pressed', 'true')
    drag()
    expect(music().style.transform).toBe('translateX(6.5px)')
    expect(snapLine()?.style.left).toBe(`${HEADER_PX + 13 * PX_PER_SECOND}px`)
    fireEvent.pointerUp(music(), { pointerId: 1, clientX: 106 })
    expect(onMoveBlock).toHaveBeenCalledWith({ type: 'retime', id: 'm', kind: 'audio', start: 13 })
    expect(snapLine()).toBeNull()
  })

  it('Alt held while dragging suspends snapping, and pressing or letting go of it mid-drag takes effect at once', () => {
    const { onMoveBlock } = setUp()
    drag(true)
    expect(music().style.transform).toBe('translateX(6px)')
    expect(snapLine()).toBeNull()
    // Let go of Alt without moving: it snaps again.
    fireEvent.keyUp(window, { key: 'Alt' })
    expect(music().style.transform).toBe('translateX(6.5px)')
    expect(snapLine()).not.toBeNull()
    fireEvent.keyDown(window, { key: 'Alt', altKey: true })
    expect(music().style.transform).toBe('translateX(6px)')
    expect(snapLine()).toBeNull()
    // The release decides: Alt is still down, so the drop is the drag's own.
    fireEvent.pointerUp(music(), { pointerId: 1, clientX: 106, altKey: true })
    expect(onMoveBlock).toHaveBeenCalledWith({ type: 'retime', id: 'm', kind: 'audio', start: 12 })
  })

  it('the Snap button turns snapping off and on again', () => {
    const { onMoveBlock } = setUp()
    fireEvent.click(snapButton())
    expect(snapButton()).toHaveAttribute('aria-pressed', 'false')
    drag()
    expect(snapLine()).toBeNull()
    fireEvent.pointerUp(music(), { pointerId: 1, clientX: 106 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'retime', id: 'm', kind: 'audio', start: 12 })
    fireEvent.click(snapButton())
    expect(snapButton()).toHaveAttribute('aria-pressed', 'true')
    drag()
    fireEvent.pointerUp(music(), { pointerId: 1, clientX: 106 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'retime', id: 'm', kind: 'audio', start: 13 })
  })

  it('a sequence block is not snapped: it reorders, with no snap line', () => {
    setUp()
    const a = screen.getByRole('listitem', { name: /^a\.webm/ })
    fireEvent.pointerDown(a, { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 106 })
    expect(a.style.transform).toBe('translateX(6px)')
    expect(snapLine()).toBeNull()
  })
})

describe("dragging a block's edge on the graphical Timeline (#1142)", () => {
  // A 10 s clip, a 4 s still and a 10 s clip (0–10, 10–14, 14–24), a text
  // overlay at 2–8, a video overlay playing 2–6 of a 10 s clip at 10–14,
  // and a 12 s audio track. At 0.5 px per second, 1 px of drag is 2 s. Snap
  // is turned off first, so the arithmetic is the drag's.
  const project: TimelineState = {
    entries: [entry('a', 10), { ...entry('pic', 4), name: 'pic.png', kind: 'image' }, entry('b', 10)],
    texts: [{ ...DEFAULT_TEXT, id: 't', content: 'Title', offset: 2, duration: 6 }],
    videoOverlays: [
      { id: 'v', clipId: 'clip-v', name: 'pip.webm', url: 'blob:v', duration: 10, inPoint: 2, outPoint: 6, offset: 10, x: 0.6, y: 0.6, width: 0.3, height: 0.3 },
    ],
    audioTracks: [
      { id: 'm', clipId: 'clip-m', name: 'music.wav', url: 'blob:m', duration: 30, offset: 0, inPoint: 0, outPoint: 12 },
    ],
  }
  const block = (name: RegExp) => screen.getByRole('listitem', { name })
  const edge = (of: HTMLElement, which: 'start' | 'end') => of.querySelector<HTMLElement>(`.tt-edge-${which}`)!
  const readout = () => document.querySelector<HTMLElement>('.tt-edge-readout')
  const setUp = (withMove = true) => {
    const onMoveBlock = vi.fn()
    render(<TrackTimeline timeline={project} onMoveBlock={withMove ? onMoveBlock : undefined} />)
    if (withMove) fireEvent.click(screen.getByRole('button', { name: 'Snap' }))
    return { onMoveBlock }
  }

  it('every kind of block has a grab area at each edge, an overlay and an audio track included (#1142, part 2b)', () => {
    setUp()
    for (const name of [/^Title/, /^pic\.png/, /^a\.webm/, /^pip\.webm/, /^music\.wav/]) {
      expect(edge(block(name), 'start')).not.toBeNull()
      expect(edge(block(name), 'end')).not.toBeNull()
    }
  })

  it('no grab areas without onMoveBlock', () => {
    setUp(false)
    expect(document.querySelector('.tt-edge')).toBeNull()
  })

  it("a text overlay's end edge changes its length and keeps its start; its start edge keeps its end", () => {
    const { onMoveBlock } = setUp()
    const title = block(/^Title/)
    fireEvent.pointerDown(edge(title, 'end'), { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(title, { pointerId: 1, clientX: 105 })
    // 5 px is 10 s: 2–18, drawn 1–9 px, with the length beside the edge.
    expect(title).toHaveClass('tt-block-resizing')
    expect(title.style.left).toBe('1px')
    expect(title.style.width).toBe('8px')
    expect(readout()?.textContent).toBe('16s long')
    expect(readout()?.style.left).toBe('9px')
    fireEvent.pointerUp(title, { pointerId: 1, clientX: 105 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 't', kind: 'text', edge: 'end', start: 2, duration: 16 })
    expect(readout()).toBeNull()

    fireEvent.pointerDown(edge(title, 'start'), { pointerId: 2, button: 0, clientX: 100 })
    fireEvent.pointerMove(title, { pointerId: 2, clientX: 96 })
    // −4 px is −8 s, but the start stops at 0: 0–8.
    expect(title.style.left).toBe('0px')
    expect(title.style.width).toBe('4px')
    expect(readout()?.textContent).toBe('Starts 0s · 8s long')
    fireEvent.pointerUp(title, { pointerId: 2, clientX: 96 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 't', kind: 'text', edge: 'start', start: 0, duration: 8 })
  })

  it("a still's end edge lengthens it, and the clips after it are drawn moved, as the drop ripples them", () => {
    const { onMoveBlock } = setUp()
    const pic = block(/^pic\.png/)
    const b = block(/^b\.webm/)
    fireEvent.pointerDown(edge(pic, 'end'), { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(pic, { pointerId: 1, clientX: 104 })
    // 4 px is 8 s: 10–22, so b moves 8 s (4 px) later.
    expect(pic.style.left).toBe('5px')
    expect(pic.style.width).toBe('6px')
    expect(b.style.transform).toBe('translateX(4px)')
    expect(block(/^a\.webm/).style.transform).toBe('')
    expect(readout()?.textContent).toBe('12s long')
    // An edge drag is not a reorder: no drop marker.
    expect(document.querySelector('.tt-drop-marker')).toBeNull()
    fireEvent.pointerUp(pic, { pointerId: 1, clientX: 104 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 'pic', kind: 'image', edge: 'end', start: 10, duration: 12 })
    expect(b.style.transform).toBe('')
  })

  it("a still's start edge, dragged left, lengthens it too; it cannot go under the shortest length", () => {
    const { onMoveBlock } = setUp()
    const pic = block(/^pic\.png/)
    fireEvent.pointerDown(edge(pic, 'start'), { pointerId: 1, button: 0, clientX: 100 })
    // −4 px is −8 s: 12 s long, drawn from its own start.
    fireEvent.pointerMove(pic, { pointerId: 1, clientX: 96 })
    expect(pic.style.left).toBe('5px')
    expect(pic.style.width).toBe('6px')
    fireEvent.pointerMove(pic, { pointerId: 1, clientX: 140 })
    expect(readout()?.textContent).toBe('0.1s long')
    fireEvent.pointerUp(pic, { pointerId: 1, clientX: 140 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 'pic', kind: 'image', edge: 'start', start: 10, duration: 0.1 })
  })

  it("a video entry's end edge moves its Out, the clips after it are drawn moved, and it stops at the source's end (#1142, part 2a)", () => {
    const { onMoveBlock } = setUp()
    const a = block(/^a\.webm/)
    const pic = block(/^pic\.png/)
    fireEvent.pointerDown(edge(a, 'end'), { pointerId: 1, button: 0, clientX: 100 })
    // −4 px is −8 s: Out 10 → 2, and the still after it is drawn 8 s (4 px) earlier.
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 96 })
    expect(a.style.left).toBe('0px')
    expect(a.style.width).toBe('1px')
    expect(pic.style.transform).toBe('translateX(-4px)')
    expect(readout()?.textContent).toBe('Out 2s · 2s long')
    expect(document.querySelector('.tt-drop-marker')).toBeNull()
    fireEvent.pointerUp(a, { pointerId: 1, clientX: 96 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 'a', kind: 'video', edge: 'end', start: 0, duration: 2 })

    // The clip already plays to its source's end (Out 10 of 10): dragged
    // right, it stays 10 s long, and nothing is asked for.
    onMoveBlock.mockClear()
    fireEvent.pointerDown(edge(a, 'end'), { pointerId: 2, button: 0, clientX: 100 })
    fireEvent.pointerMove(a, { pointerId: 2, clientX: 110 })
    expect(a.style.width).toBe('5px')
    expect(readout()?.textContent).toBe('Out 10s · 10s long')
    fireEvent.pointerUp(a, { pointerId: 2, clientX: 110 })
    expect(onMoveBlock).not.toHaveBeenCalled()
  })

  it("a video entry's start edge moves its In and keeps its place, and stops at the source's start (#1142, part 2a)", () => {
    const { onMoveBlock } = setUp()
    const a = block(/^a\.webm/)
    fireEvent.pointerDown(edge(a, 'start'), { pointerId: 1, button: 0, clientX: 100 })
    // +4 px is +8 s: In 0 → 8, 2 s long, drawn from its own start.
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 104 })
    expect(a.style.left).toBe('0px')
    expect(a.style.width).toBe('1px')
    expect(readout()?.textContent).toBe('In 8s · 2s long')
    // Back past the source's start: In stops at 0.
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 90 })
    expect(readout()?.textContent).toBe('In 0s · 10s long')
    fireEvent.pointerMove(a, { pointerId: 1, clientX: 104 })
    fireEvent.pointerUp(a, { pointerId: 1, clientX: 104 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 'a', kind: 'video', edge: 'start', start: 0, duration: 2 })
  })

  it("an audio track's end edge moves its Out; its start edge moves its start and In together, and keeps its end (#1142, part 2b)", () => {
    const { onMoveBlock } = setUp()
    const music = block(/^music\.wav/)
    fireEvent.pointerDown(edge(music, 'end'), { pointerId: 1, button: 0, clientX: 100 })
    // +4 px is +8 s: Out 12 → 20.
    fireEvent.pointerMove(music, { pointerId: 1, clientX: 104 })
    expect(music.style.width).toBe('10px')
    expect(readout()?.textContent).toBe('Out 20s · 20s long')
    // Past the source's end (30 s): it stops there.
    fireEvent.pointerMove(music, { pointerId: 1, clientX: 140 })
    expect(readout()?.textContent).toBe('Out 30s · 30s long')
    fireEvent.pointerMove(music, { pointerId: 1, clientX: 104 })
    fireEvent.pointerUp(music, { pointerId: 1, clientX: 104 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 'm', kind: 'audio', edge: 'end', start: 0, duration: 20 })

    fireEvent.pointerDown(edge(music, 'start'), { pointerId: 2, button: 0, clientX: 100 })
    // +4 px is +8 s: the start and In both move to 8, and the end stays at 12.
    fireEvent.pointerMove(music, { pointerId: 2, clientX: 104 })
    expect(music.style.left).toBe('4px')
    expect(music.style.width).toBe('2px')
    expect(readout()?.textContent).toBe('In 8s · Starts 8s · 4s long')
    fireEvent.pointerUp(music, { pointerId: 2, clientX: 104 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 'm', kind: 'audio', edge: 'start', start: 8, duration: 4 })
  })

  it("a video overlay's start edge stops where its In reaches the source's start (#1142, part 2b)", () => {
    const { onMoveBlock } = setUp()
    const pip = block(/^pip\.webm/)
    fireEvent.pointerDown(edge(pip, 'start'), { pointerId: 1, button: 0, clientX: 100 })
    // −10 px is −20 s, but In can only go back 2 s (2 → 0): the start stops at 8.
    fireEvent.pointerMove(pip, { pointerId: 1, clientX: 90 })
    expect(pip.style.left).toBe('4px')
    expect(pip.style.width).toBe('3px')
    expect(readout()?.textContent).toBe('In 0s · Starts 8s · 6s long')
    fireEvent.pointerUp(pip, { pointerId: 1, clientX: 90 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 'v', kind: 'video-overlay', edge: 'start', start: 8, duration: 6 })
    // The end edge: −4 px is −8 s, past In, so it stops 0.1 s after In.
    fireEvent.pointerDown(edge(pip, 'end'), { pointerId: 2, button: 0, clientX: 100 })
    fireEvent.pointerMove(pip, { pointerId: 2, clientX: 96 })
    expect(readout()?.textContent).toBe('Out 2.1s · 0.1s long')
    fireEvent.keyDown(window, { key: 'Escape' })
  })

  it('Escape mid-drag cancels an edge drag with nothing asked for', () => {
    const { onMoveBlock } = setUp()
    const title = block(/^Title/)
    fireEvent.pointerDown(edge(title, 'end'), { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(title, { pointerId: 1, clientX: 105 })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(title).not.toHaveClass('tt-block-resizing')
    expect(title.style.width).toBe('3px')
    expect(readout()).toBeNull()
    fireEvent.pointerUp(title, { pointerId: 1, clientX: 105 })
    expect(onMoveBlock).not.toHaveBeenCalled()
  })

  it('with Snap on, the dragged edge snaps to another block’s edge and shows the snap line', () => {
    const onMoveBlock = vi.fn()
    render(<TrackTimeline timeline={project} onMoveBlock={onMoveBlock} />)
    const title = block(/^Title/)
    // The end (8 s) dragged 4 px (8 s) to 16 s. The reach is 16 s at this
    // zoom; the nearest target is the still's end and b's start, 14 s.
    fireEvent.pointerDown(edge(title, 'end'), { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(title, { pointerId: 1, clientX: 104 })
    expect(document.querySelector<HTMLElement>('.tt-snap-line')?.style.left).toBe(`${HEADER_PX + 14 * PX_PER_SECOND}px`)
    fireEvent.pointerUp(title, { pointerId: 1, clientX: 104 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'resize', id: 't', kind: 'text', edge: 'end', start: 2, duration: 12 })
  })
})

describe('an edge drag that clamps a transition draws the sequence where the drop puts it (#1174)', () => {
  // A 10 s clip, the dragged 4 s block, and a 10 s clip (0–10, 10–14,
  // 14–24 before any transition), with a 3 s crossfade on one of the
  // dragged block's boundaries. The block is dragged 3 s shorter, to 1 s,
  // which is shorter than the crossfade, so the drop clamps it. At 0.5 px
  // per second, 1.5 px of drag is 3 s. Snap is turned off first.
  const still = (): TimelineEntry => ({ ...entry('mid', 4), name: 'mid.png', kind: 'image' })
  // A clip playing 2–6 of a 20 s source, so either edge has room to move.
  const clip = (): TimelineEntry => ({ ...entry('mid', 20), inPoint: 2, outPoint: 6 })
  const projectWith = (middle: TimelineEntry, side: 'before' | 'after'): TimelineState => ({
    entries: [entry('a', 10), middle, entry('b', 10)],
    transitions: [
      side === 'before'
        ? { beforeId: 'a', afterId: 'mid', type: 'crossfade', duration: 3 }
        : { beforeId: 'mid', afterId: 'b', type: 'crossfade', duration: 3 },
    ],
  })
  const px = (value: string) => (value === '' ? 0 : Number.parseFloat(value))
  const translated = (element: HTMLElement) => {
    const match = /^translateX\((.+)px\)$/.exec(element.style.transform)
    return match === null ? 0 : Number(match[1])
  }
  /** Each drawn block's and transition's extent in seconds, from its style. */
  const drawn = () => {
    const extent = (element: HTMLElement) => {
      const start = (px(element.style.left) + translated(element)) / PX_PER_SECOND
      return { start, end: start + px(element.style.width) / PX_PER_SECOND }
    }
    const lane = screen.getByRole('list', { name: 'Video track' })
    return {
      blocks: Array.from(lane.querySelectorAll<HTMLElement>('.tt-block'), (block) => ({ id: block.dataset.id, ...extent(block) })),
      transitions: Array.from(lane.querySelectorAll<HTMLElement>('.tt-transition'), extent),
    }
  }
  const expectExtents = (actual: { start: number; end: number }[], expected: { start: number; end: number }[], what: string) => {
    expect(actual.length, what).toBe(expected.length)
    actual.forEach((each, index) => {
      expect(Math.abs(each.start - expected[index].start), `${what} ${index}: start ${each.start} vs ${expected[index].start}`).toBeLessThan(1e-6)
      expect(Math.abs(each.end - expected[index].end), `${what} ${index}: end ${each.end} vs ${expected[index].end}`).toBeLessThan(1e-6)
    })
  }

  // A still's or a clip's start edge shortens it dragged right, as its
  // end edge does dragged left: either way the block keeps its start.
  const cases = [
    { block: 'a still', make: still, which: 'end', side: 'after', dx: -1.5 },
    { block: 'a still', make: still, which: 'start', side: 'after', dx: 1.5 },
    { block: 'a still', make: still, which: 'end', side: 'before', dx: -1.5 },
    { block: 'a still', make: still, which: 'start', side: 'before', dx: 1.5 },
    { block: 'a video clip', make: clip, which: 'end', side: 'after', dx: -1.5 },
    { block: 'a video clip', make: clip, which: 'start', side: 'after', dx: 1.5 },
    { block: 'a video clip', make: clip, which: 'end', side: 'before', dx: -1.5 },
    { block: 'a video clip', make: clip, which: 'start', side: 'before', dx: 1.5 },
  ] as const

  it.each(cases)('$block, its $which edge, with the crossfade $side it', ({ make, which, side, dx }) => {
    const project = projectWith(make(), side)
    const onMoveBlock = vi.fn()
    render(<TrackTimeline timeline={project} onMoveBlock={onMoveBlock} />)
    fireEvent.click(screen.getByRole('button', { name: 'Snap' }))
    const mid = document.querySelector<HTMLElement>('.tt-block[data-id="mid"]')!
    fireEvent.pointerDown(mid.querySelector<HTMLElement>(`.tt-edge-${which}`)!, { pointerId: 1, button: 0, clientX: 100 })
    // Past the drag threshold first, then back to 3 s shorter.
    fireEvent.pointerMove(mid, { pointerId: 1, clientX: 100 + Math.sign(dx) * 5 })
    fireEvent.pointerMove(mid, { pointerId: 1, clientX: 100 + dx })
    const during = drawn()
    fireEvent.pointerUp(mid, { pointerId: 1, clientX: 100 + dx })

    // What the drop asked for, applied as App applies it.
    const drop = onMoveBlock.mock.lastCall![0] as BlockDrop
    expect(drop).toMatchObject({ type: 'resize', id: 'mid', duration: 1 })
    const action = blockDropAction(project, drop)
    expect(action).not.toBeNull()
    const after = trackModel(timelineReducer(project, action!))
    const video = after.tracks.find((track) => track.kind === 'video')!.lanes[0]
    // The drop clamps the crossfade to the block's 1 s: otherwise this
    // case proves nothing.
    expect(after.transitions).toHaveLength(1)
    expect(after.transitions[0].end - after.transitions[0].start).toBeCloseTo(1, 6)
    expect(during.blocks.map((block) => block.id)).toEqual(video.map((block) => block.id))
    expectExtents(during.blocks, video, 'block')
    expectExtents(during.transitions, after.transitions, 'transition')
  })
})

describe('the marquee on the graphical Timeline (#1145, step 2)', () => {
  /** Three clips on the video track, and a text overlay on its own track. */
  const three: TimelineState = {
    entries: [entry('a', 10), entry('b', 10), entry('c', 10)],
    texts: [{ ...DEFAULT_TEXT, id: 't', content: 'Hello', offset: 2, duration: 3 }],
  }
  const a = { kind: 'entry', id: 'a' } as const
  const b = { kind: 'entry', id: 'b' } as const
  const c = { kind: 'entry', id: 'c' } as const
  const t = { kind: 'text', id: 't' } as const
  /**
   * jsdom has no layout, so each block is given a box: the clips side by
   * side on one row, the text below the first. Everything else measures
   * (0, 0), the grid's origin included. Where the boxes really fall is
   * measured in a browser (`e2e/multi-select.spec.ts`).
   */
  const boxes: Record<string, [number, number, number, number]> = {
    a: [100, 20, 200, 40],
    b: [200, 20, 300, 40],
    c: [300, 20, 400, 40],
    t: [100, 42, 150, 62],
  }
  const laid = () =>
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const box = this.classList.contains('tt-block') ? boxes[this.dataset.id ?? ''] : undefined
      const [left, top, right, bottom] = box ?? [0, 0, 0, 0]
      return { left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => ({}) }
    })
  const lane = () => screen.getByRole('list', { name: 'Video track' })
  const setUp = (selections: Selection[] = []) => {
    const onSelect = vi.fn()
    const onSelectMany = vi.fn()
    const anchor = selections.length === 0 ? null : selections[selections.length - 1]
    render(
      <TrackTimeline timeline={three} onSelect={onSelect} onSelectMany={onSelectMany} selections={selections} selection={anchor} />,
    )
    return { onSelect, onSelectMany }
  }

  it('a drag from empty track space selects the blocks it touches as it grows, and its release does not clear them', () => {
    const spy = laid()
    try {
      const { onSelect, onSelectMany } = setUp([t])
      fireEvent.pointerDown(lane(), { pointerId: 1, button: 0, clientX: 450, clientY: 70 })
      // Under the threshold: still a click, nothing drawn or asked for.
      fireEvent.pointerMove(lane(), { pointerId: 1, clientX: 447, clientY: 68 })
      expect(screen.queryByTestId('tt-marquee')).toBeNull()
      expect(onSelectMany).not.toHaveBeenCalled()
      // Up and left into c only: c alone, replacing the selection.
      fireEvent.pointerMove(lane(), { pointerId: 1, clientX: 350, clientY: 30 })
      expect(onSelectMany).toHaveBeenLastCalledWith([c])
      const drawn = screen.getByTestId('tt-marquee')
      expect([drawn.style.left, drawn.style.top, drawn.style.width, drawn.style.height]).toEqual(['350px', '30px', '100px', '40px'])
      // On across b and a's row and down onto the text: left to right.
      fireEvent.pointerMove(lane(), { pointerId: 1, clientX: 120, clientY: 30 })
      expect(onSelectMany).toHaveBeenLastCalledWith([a, t, b, c])
      // Back out of a and the text: they leave the selection again.
      fireEvent.pointerMove(lane(), { pointerId: 1, clientX: 250, clientY: 30 })
      expect(onSelectMany).toHaveBeenLastCalledWith([b, c])
      const calls = onSelectMany.mock.calls.length
      fireEvent.pointerUp(lane(), { pointerId: 1, clientX: 250, clientY: 30 })
      fireEvent.click(lane())
      expect(screen.queryByTestId('tt-marquee')).toBeNull()
      expect(onSelectMany).toHaveBeenCalledTimes(calls)
      expect(onSelect).not.toHaveBeenCalled()
      // The next click on empty space is a click again, and clears.
      fireEvent.pointerDown(lane(), { pointerId: 2, button: 0, clientX: 450, clientY: 30 })
      fireEvent.pointerUp(lane(), { pointerId: 2, clientX: 450, clientY: 30 })
      fireEvent.click(lane())
      expect(onSelect).toHaveBeenLastCalledWith(null)
    } finally {
      spy.mockRestore()
    }
  })

  it('with Ctrl/Cmd or Shift held at the press, the marquee adds to the selection', () => {
    const spy = laid()
    try {
      for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
        const { onSelectMany } = setUp([t])
        fireEvent.pointerDown(lane(), { pointerId: 1, button: 0, clientX: 450, clientY: 30, ...modifier })
        fireEvent.pointerMove(lane(), { pointerId: 1, clientX: 250, clientY: 25 })
        expect(onSelectMany).toHaveBeenLastCalledWith([t, b, c])
        fireEvent.pointerUp(lane(), { pointerId: 1, clientX: 250, clientY: 25 })
        cleanup()
      }
    } finally {
      spy.mockRestore()
    }
  })

  it('Escape, or a cancelled pointer, puts back the selection the press started with', () => {
    const spy = laid()
    try {
      const { onSelectMany } = setUp([t])
      fireEvent.pointerDown(lane(), { pointerId: 1, button: 0, clientX: 450, clientY: 30 })
      fireEvent.pointerMove(lane(), { pointerId: 1, clientX: 250, clientY: 25 })
      expect(onSelectMany).toHaveBeenLastCalledWith([b, c])
      fireEvent.keyDown(lane(), { key: 'Escape' })
      expect(onSelectMany).toHaveBeenLastCalledWith([t])
      expect(screen.queryByTestId('tt-marquee')).toBeNull()
      // The pointer moving on after the Escape draws nothing more.
      fireEvent.pointerMove(lane(), { pointerId: 1, clientX: 120, clientY: 25 })
      expect(onSelectMany).toHaveBeenLastCalledWith([t])

      fireEvent.pointerDown(lane(), { pointerId: 2, button: 0, clientX: 450, clientY: 30 })
      fireEvent.pointerMove(lane(), { pointerId: 2, clientX: 350, clientY: 25 })
      expect(onSelectMany).toHaveBeenLastCalledWith([c])
      fireEvent.pointerCancel(lane(), { pointerId: 2 })
      expect(onSelectMany).toHaveBeenLastCalledWith([t])
    } finally {
      spy.mockRestore()
    }
  })

  it('a press on a block, the ruler or a header never draws one', () => {
    const spy = laid()
    try {
      const { onSelectMany } = setUp()
      for (const target of [screen.getByRole('listitem', { name: /^b\.webm/ }), ruler(), screen.getByText('Video', { selector: '.tt-header' })]) {
        fireEvent.pointerDown(target, { pointerId: 1, button: 0, clientX: 250, clientY: 30 })
        fireEvent.pointerMove(target, { pointerId: 1, clientX: 120, clientY: 60 })
        fireEvent.pointerUp(target, { pointerId: 1, clientX: 120, clientY: 60 })
        expect(screen.queryByTestId('tt-marquee')).toBeNull()
      }
      expect(onSelectMany).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })
})

describe('Delete on the graphical Timeline selection (#1145, step 3)', () => {
  /** Three clips on the video track, and a text overlay on its own track. */
  const three: TimelineState = {
    entries: [entry('a', 10), entry('b', 10), entry('c', 10)],
    texts: [{ ...DEFAULT_TEXT, id: 't', content: 'Hello', offset: 2, duration: 3 }],
  }
  const b = { kind: 'entry', id: 'b' } as const
  const t = { kind: 'text', id: 't' } as const
  const panel = () => screen.getByRole('region', { name: 'Timeline' })
  const block = (name: RegExp) => screen.getByRole('listitem', { name })
  const setUp = (selections: Selection[]) => {
    const onRemoveSelected = vi.fn()
    const onMoveBlock = vi.fn()
    const anchor = selections.length === 0 ? null : selections[selections.length - 1]
    render(
      <TrackTimeline
        timeline={three}
        onSelect={vi.fn()}
        onSelectMany={vi.fn()}
        selections={selections}
        selection={anchor}
        onMoveBlock={onMoveBlock}
        onRemoveSelected={onRemoveSelected}
      />,
    )
    return onRemoveSelected
  }

  it('Delete and Backspace in the panel ask to remove every selected element at once, and go no further', () => {
    const onRemoveSelected = setUp([b, t])
    const transport = vi.fn()
    window.addEventListener('keydown', transport)
    try {
      act(() => panel().focus())
      fireEvent.keyDown(panel(), { key: 'Delete' })
      expect(onRemoveSelected).toHaveBeenCalledTimes(1)
      expect(onRemoveSelected).toHaveBeenLastCalledWith([b, t])
      // From a focused block, on a zoom button: still the whole selection.
      fireEvent.keyDown(block(/^a\.webm/), { key: 'Backspace' })
      fireEvent.keyDown(screen.getByRole('button', { name: 'Zoom out' }), { key: 'Delete' })
      expect(onRemoveSelected).toHaveBeenCalledTimes(3)
      expect(onRemoveSelected).toHaveBeenLastCalledWith([b, t])
      expect(transport).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', transport)
    }
  })

  it('does nothing with nothing selected, with a modifier held, or for a key already handled', () => {
    const onRemoveSelected = setUp([b])
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
      fireEvent.keyDown(panel(), { key: 'Delete', [modifier]: true })
    }
    const handled = createEvent.keyDown(panel(), { key: 'Delete' })
    handled.preventDefault()
    fireEvent(panel(), handled)
    expect(onRemoveSelected).not.toHaveBeenCalled()
    cleanup()
    const none = setUp([])
    fireEvent.keyDown(panel(), { key: 'Delete' })
    expect(none).not.toHaveBeenCalled()
  })

  it('does nothing while a block is dragged; once it is dropped, Delete acts again', () => {
    const onRemoveSelected = setUp([b])
    const held = block(/^b\.webm/)
    fireEvent.pointerDown(held, { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(held, { pointerId: 1, clientX: 140 })
    fireEvent.keyDown(panel(), { key: 'Delete' })
    expect(onRemoveSelected).not.toHaveBeenCalled()
    fireEvent.pointerUp(held, { pointerId: 1, clientX: 140 })
    fireEvent.keyDown(panel(), { key: 'Delete' })
    expect(onRemoveSelected).toHaveBeenCalledTimes(1)
  })

  it('a focused block that is being removed hands the focus to the panel; an unselected one keeps it', () => {
    const onRemoveSelected = setUp([b])
    act(() => block(/^b\.webm/).focus())
    fireEvent.keyDown(document.activeElement!, { key: 'Delete' })
    expect(onRemoveSelected).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(panel())
    act(() => block(/^c\.webm/).focus())
    fireEvent.keyDown(document.activeElement!, { key: 'Delete' })
    expect(onRemoveSelected).toHaveBeenCalledTimes(2)
    expect(document.activeElement).toBe(block(/^c\.webm/))
  })
})

describe('dragging several selected blocks together on the graphical Timeline (#1145, step 4a)', () => {
  // Two 10 s clips (0–20), a text at 4–7 and a 12 s track from 8. At
  // jsdom's 0.5 px per second, 1 px of drag is 2 s. Snap is off, so the
  // numbers are the drag's own.
  const project: TimelineState = {
    entries: [entry('a', 10), entry('b', 10)],
    texts: [{ ...DEFAULT_TEXT, id: 't', content: 'Hello', offset: 4, duration: 3 }],
    audioTracks: [
      { id: 'm', clipId: 'clip-m', name: 'music.wav', url: 'blob:m', duration: 30, offset: 8, inPoint: 0, outPoint: 12 },
    ],
  }
  const a = { kind: 'entry', id: 'a' } as const
  const t = { kind: 'text', id: 't' } as const
  const m = { kind: 'audio-track', id: 'm' } as const
  const block = (name: RegExp) => screen.getByRole('listitem', { name })
  const setUp = (selections: Selection[]) => {
    const onMoveBlock = vi.fn()
    const onSelect = vi.fn()
    render(
      <TrackTimeline
        timeline={project}
        onMoveBlock={onMoveBlock}
        onSelect={onSelect}
        onSelectMany={vi.fn()}
        selections={selections}
        selection={selections[selections.length - 1] ?? null}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Snap' }))
    return { onMoveBlock, onSelect }
  }
  const drag = (name: RegExp, to: number) => {
    fireEvent.pointerDown(block(name), { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(block(name), { pointerId: 1, clientX: to })
  }

  it('a selected text dragged with a selected track and clip moves the track with it, as one edit; the clip stays', () => {
    const { onMoveBlock, onSelect } = setUp([a, t, m])
    drag(/^Hello/, 104)
    // 4 px is 8 s: both are drawn moved, and the selection is kept.
    expect(onSelect).not.toHaveBeenCalled()
    expect(block(/^Hello/).style.transform).toBe('translateX(4px)')
    expect(block(/^music\.wav/).style.transform).toBe('translateX(4px)')
    expect(block(/^music\.wav/)).toHaveClass('tt-block-dragging')
    expect(block(/^a\.webm/).style.transform).toBe('')
    expect(block(/^a\.webm/)).not.toHaveClass('tt-block-dragging')
    fireEvent.pointerUp(block(/^Hello/), { pointerId: 1, clientX: 104 })
    expect(onMoveBlock).toHaveBeenCalledTimes(1)
    expect(onMoveBlock).toHaveBeenCalledWith({
      type: 'retime-many',
      moves: [
        { id: 't', kind: 'text', start: 12 },
        { id: 'm', kind: 'audio', start: 16 },
      ],
    })
    expect(block(/^music\.wav/).style.transform).toBe('')
  })

  it('stops the group when its earliest block reaches the start', () => {
    const { onMoveBlock } = setUp([t, m])
    // Dragged by the track 6 px left (12 s): the text, at 4 s, stops the group at -4 s.
    drag(/^music\.wav/, 94)
    expect(block(/^Hello/).style.transform).toBe('translateX(-2px)')
    expect(block(/^music\.wav/).style.transform).toBe('translateX(-2px)')
    fireEvent.pointerUp(block(/^music\.wav/), { pointerId: 1, clientX: 94 })
    expect(onMoveBlock).toHaveBeenCalledWith({
      type: 'retime-many',
      moves: [
        { id: 't', kind: 'text', start: 0 },
        { id: 'm', kind: 'audio', start: 4 },
      ],
    })
  })

  it('a block outside the selection and an edge still move alone', () => {
    const { onMoveBlock, onSelect } = setUp([t, a])
    // The track is not selected: it moves alone and becomes the selection.
    drag(/^music\.wav/, 104)
    expect(onSelect).toHaveBeenLastCalledWith(m)
    expect(block(/^Hello/).style.transform).toBe('')
    fireEvent.pointerUp(block(/^music\.wav/), { pointerId: 1, clientX: 104 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'retime', id: 'm', kind: 'audio', start: 16 })
    cleanup()
    const edge = setUp([t, m])
    // The text's end edge resizes the text only.
    const end = block(/^Hello/).querySelector<HTMLElement>('.tt-edge-end')!
    fireEvent.pointerDown(end, { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(end, { pointerId: 1, clientX: 105 })
    expect(block(/^music\.wav/).style.transform).toBe('')
    fireEvent.pointerUp(end, { pointerId: 1, clientX: 105 })
    expect(edge.onMoveBlock).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'resize', id: 't' }))
  })

  it('a selected text dragged with only a clip also selected moves alone, and both stay selected', () => {
    const { onMoveBlock, onSelect } = setUp([a, t])
    drag(/^Hello/, 104)
    expect(onSelect).not.toHaveBeenCalled()
    expect(block(/^a\.webm/).style.transform).toBe('')
    fireEvent.pointerUp(block(/^Hello/), { pointerId: 1, clientX: 104 })
    expect(onMoveBlock).toHaveBeenCalledWith({ type: 'retime', id: 't', kind: 'text', start: 12 })
  })

  it('Escape mid-drag puts the whole group back with nothing asked for', () => {
    const { onMoveBlock } = setUp([t, m])
    drag(/^Hello/, 104)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(block(/^Hello/).style.transform).toBe('')
    expect(block(/^music\.wav/).style.transform).toBe('')
    fireEvent.pointerUp(block(/^Hello/), { pointerId: 1, clientX: 104 })
    expect(onMoveBlock).not.toHaveBeenCalled()
  })
})

describe('dragging several selected clips together on the graphical Timeline (#1145, step 4b)', () => {
  // Three 10 s clips (0–30) and a text at 12–15. At jsdom's 0.5 px per
  // second, 1 px of drag is 2 s. The clips do not snap.
  const project: TimelineState = {
    entries: [entry('a', 10), entry('b', 10), entry('c', 10)],
    texts: [{ ...DEFAULT_TEXT, id: 't', content: 'Hello', offset: 12, duration: 3 }],
  }
  const a = { kind: 'entry', id: 'a' } as const
  const b = { kind: 'entry', id: 'b' } as const
  const c = { kind: 'entry', id: 'c' } as const
  const t = { kind: 'text', id: 't' } as const
  const block = (name: RegExp) => screen.getByRole('listitem', { name })
  const marker = () => document.querySelector<HTMLElement>('.tt-drop-marker')
  const setUp = (selections: Selection[]) => {
    const onMoveBlock = vi.fn()
    const onSelect = vi.fn()
    render(
      <TrackTimeline
        timeline={project}
        onMoveBlock={onMoveBlock}
        onSelect={onSelect}
        onSelectMany={vi.fn()}
        selections={selections}
        selection={selections[selections.length - 1] ?? null}
      />,
    )
    return { onMoveBlock, onSelect }
  }
  const drag = (name: RegExp, to: number) => {
    fireEvent.pointerDown(block(name), { pointerId: 1, button: 0, clientX: 100 })
    fireEvent.pointerMove(block(name), { pointerId: 1, clientX: to })
  }

  it('two selected clips and a selected text follow the dragged clip; the drop asks for one run, and the selection is kept', () => {
    const { onMoveBlock, onSelect } = setUp([a, c, t])
    // a's middle (5 s) dragged 12 px (24 s) is past b's (15 s) and not past
    // anything else that stays, so the run lands after b: b, a, c.
    drag(/^a\.webm/, 112)
    expect(onSelect).not.toHaveBeenCalled()
    for (const name of [/^a\.webm/, /^c\.webm/, /^Hello/]) {
      expect(block(name).style.transform).toBe('translateX(12px)')
      expect(block(name)).toHaveClass('tt-block-dragging')
    }
    expect(block(/^b\.webm/).style.transform).toBe('')
    expect(block(/^b\.webm/)).not.toHaveClass('tt-block-dragging')
    // The marker stands at b's end, 20 s: 10 px.
    expect(marker()?.style.left).toBe('10px')
    fireEvent.pointerUp(block(/^a\.webm/), { pointerId: 1, clientX: 112 })
    expect(onMoveBlock).toHaveBeenCalledTimes(1)
    expect(onMoveBlock).toHaveBeenCalledWith({
      type: 'reorder-many',
      id: 'a',
      ids: ['a', 'c'],
      to: 1,
      follow: [{ id: 't', kind: 'text' }],
    })
    expect(block(/^Hello/).style.transform).toBe('')
    expect(marker()).toBeNull()
  })

  it('a selected clip with only a text also selected takes the text with it', () => {
    const { onMoveBlock, onSelect } = setUp([t, b])
    // b's middle (15 s) dragged 10 px (20 s) is past c's (25 s): b goes last.
    drag(/^b\.webm/, 110)
    expect(onSelect).not.toHaveBeenCalled()
    expect(block(/^Hello/).style.transform).toBe('translateX(10px)')
    fireEvent.pointerUp(block(/^b\.webm/), { pointerId: 1, clientX: 110 })
    expect(onMoveBlock).toHaveBeenCalledWith({
      type: 'reorder-many',
      id: 'b',
      ids: ['b'],
      to: 2,
      follow: [{ id: 't', kind: 'text' }],
    })
  })

  it('a run that would land where it already is draws no marker and asks for nothing', () => {
    const { onMoveBlock } = setUp([a, b])
    // a and b are already a run at the start. a dragged 6 px (12 s) passes
    // b's middle, but b moves with it, and c's, which stays, is not passed.
    drag(/^a\.webm/, 106)
    expect(block(/^b\.webm/).style.transform).toBe('translateX(6px)')
    expect(marker()).toBeNull()
    fireEvent.pointerUp(block(/^a\.webm/), { pointerId: 1, clientX: 106 })
    expect(onMoveBlock).not.toHaveBeenCalled()
  })

  it('a clip that is not selected still moves alone and becomes the selection', () => {
    const { onMoveBlock, onSelect } = setUp([a, t])
    drag(/^b\.webm/, 110)
    expect(onSelect).toHaveBeenLastCalledWith(b)
    expect(block(/^a\.webm/).style.transform).toBe('')
    expect(block(/^Hello/).style.transform).toBe('')
    fireEvent.pointerUp(block(/^b\.webm/), { pointerId: 1, clientX: 110 })
    expect(onMoveBlock).toHaveBeenLastCalledWith({ type: 'reorder', id: 'b', to: 2 })
  })

  it('Escape mid-drag puts every block back with nothing asked for', () => {
    const { onMoveBlock } = setUp([a, c, t])
    drag(/^a\.webm/, 112)
    fireEvent.keyDown(window, { key: 'Escape' })
    for (const name of [/^a\.webm/, /^c\.webm/, /^Hello/]) expect(block(name).style.transform).toBe('')
    expect(marker()).toBeNull()
    fireEvent.pointerUp(block(/^a\.webm/), { pointerId: 1, clientX: 112 })
    expect(onMoveBlock).not.toHaveBeenCalled()
  })
})

describe('dropping clips from the Media library on the graphical Timeline (#1144)', () => {
  // Three 10 s clips (0–10, 10–20, 20–30). jsdom has no layout, so a lane's
  // left edge is at 0 and its scale is 0.5 px per second: clientX 1 is 2 s.
  const project: TimelineState = { entries: [entry('a', 10), entry('b', 10), entry('c', 10)] }
  const lane = (name: string) => screen.getByRole('list', { name: `${name} track` })
  const marker = () => screen.queryByTestId('tt-media-drop-marker')
  /** A drag event over `target` at `clientX`, carrying the library's type, or `types`. */
  const dragEvent = (kind: 'dragOver' | 'drop', target: Element, clientX: number, types = [LIBRARY_CLIPS_TYPE]) => {
    const event = createEvent[kind](target, { dataTransfer: { types, dropEffect: 'none' } })
    Object.defineProperty(event, 'clientX', { value: clientX })
    fireEvent(target, event)
    return event
  }
  const setUp = (mediaDrag: readonly Pick<LibraryClip, 'kind'>[] | null) => {
    const onDropMedia = vi.fn()
    render(<TrackTimeline timeline={project} mediaDrag={mediaDrag} onDropMedia={onDropMedia} />)
    return onDropMedia
  }

  it('a video clip over the Video track marks the nearest boundary, and its drop lands there', () => {
    const onDropMedia = setUp([{ kind: 'video' }])
    // 13 px is 26 s: past b's middle (15 s) and c's (25 s), so after c.
    const over = dragEvent('dragOver', lane('Video'), 13)
    expect(over.defaultPrevented).toBe(true)
    expect(marker()?.style.left).toBe('15px')
    // 8 px is 16 s: past b's middle only, so between b and c, at 20 s.
    dragEvent('dragOver', lane('Video'), 8)
    expect(marker()?.style.left).toBe('10px')
    // Over a block is over its lane.
    dragEvent('dragOver', screen.getByRole('listitem', { name: /^a\.webm/ }), 1)
    expect(marker()?.style.left).toBe('0px')
    dragEvent('drop', lane('Video'), 8)
    expect(onDropMedia).toHaveBeenCalledExactlyOnceWith({ track: 'video', at: 2 })
    expect(marker()).toBeNull()
  })

  it('on the Overlays and Audio tracks the marker and the drop are at the pointer’s time', () => {
    const onDropMedia = setUp([{ kind: 'image' }])
    dragEvent('dragOver', lane('Overlays'), 2.5)
    expect(marker()?.style.left).toBe('2.5px')
    dragEvent('drop', lane('Overlays'), 2.5)
    expect(onDropMedia).toHaveBeenLastCalledWith({ track: 'overlays', start: 5 })
    cleanup()
    const onDropAudio = setUp([{ kind: 'audio' }])
    dragEvent('drop', lane('Audio'), 2)
    expect(onDropAudio).toHaveBeenLastCalledWith({ track: 'audio', start: 4 })
  })

  it('a track that cannot take every dragged clip shows no marker and refuses the drop', () => {
    const onDropMedia = setUp([{ kind: 'video' }, { kind: 'audio' }])
    for (const name of ['Video', 'Overlays', 'Audio', 'Text', 'Shapes']) {
      const over = dragEvent('dragOver', lane(name), 4)
      expect(over.defaultPrevented, name).toBe(false)
      expect(marker(), name).toBeNull()
      dragEvent('drop', lane(name), 4)
    }
    expect(onDropMedia).not.toHaveBeenCalled()
  })

  it('a drag that is not the library’s, or with nothing dragged, is left alone', () => {
    const onDropMedia = setUp([{ kind: 'video' }])
    // Files from the desktop are the page's drop-files-anywhere target's.
    expect(dragEvent('dragOver', lane('Video'), 4, ['Files']).defaultPrevented).toBe(false)
    expect(marker()).toBeNull()
    cleanup()
    const onNothing = setUp(null)
    expect(dragEvent('dragOver', lane('Video'), 4).defaultPrevented).toBe(false)
    dragEvent('drop', lane('Video'), 4)
    expect(onNothing).not.toHaveBeenCalled()
    expect(onDropMedia).not.toHaveBeenCalled()
  })

  it('the marker goes when the drag leaves the tracks or ends', () => {
    const onDropMedia = vi.fn()
    const { rerender } = render(<TrackTimeline timeline={project} mediaDrag={[{ kind: 'video' }]} onDropMedia={onDropMedia} />)
    dragEvent('dragOver', lane('Video'), 8)
    expect(marker()).not.toBeNull()
    fireEvent.dragLeave(lane('Video'), { relatedTarget: document.body })
    expect(marker()).toBeNull()
    dragEvent('dragOver', lane('Video'), 8)
    expect(marker()).not.toBeNull()
    rerender(<TrackTimeline timeline={project} mediaDrag={null} onDropMedia={onDropMedia} />)
    expect(marker()).toBeNull()
  })
})

describe('track heights on the graphical Timeline (#1146, step 2)', () => {
  const withAudio: TimelineState = {
    ...timeline,
    audioTracks: [
      { id: 'm', clipId: 'clip-m', name: 'music.wav', url: 'blob:m', duration: 30, offset: 0, inPoint: 0, outPoint: 12 },
    ],
  }
  const edge = (track: string) =>
    document.querySelector<HTMLElement>(`.tt-header-edge[data-track="${track.toLowerCase()}"]`)!
  const rows = () => document.querySelector<HTMLElement>('.tt-grid')!.style.gridTemplateRows
  const dragEdge = (track: string, dy: number) => {
    fireEvent.pointerDown(edge(track), { pointerId: 1, button: 0, clientY: 100 })
    fireEvent.pointerMove(edge(track), { pointerId: 1, clientY: 100 + dy })
    fireEvent.pointerUp(edge(track), { pointerId: 1, clientY: 100 + dy })
  }

  it('dragging a header\'s lower edge down 30px makes that track\'s rows 30px taller, and the others stay', () => {
    render(<TrackTimeline timeline={withAudio} />)
    // The ruler, then Text, Shapes, Overlays, Video and Audio: one row each.
    expect(rows()).toBe('22px repeat(1, 22px) repeat(1, 22px) repeat(1, 22px) repeat(1, 22px) repeat(1, 22px)')
    dragEdge('Audio', 30)
    expect(edge('Audio')).toHaveAttribute('data-height', '52')
    expect(edge('Video')).toHaveAttribute('data-height', '22')
    expect(rows()).toBe('22px repeat(1, 22px) repeat(1, 22px) repeat(1, 22px) repeat(1, 22px) repeat(1, 52px)')
  })

  it('stops at the minimum and the maximum', () => {
    render(<TrackTimeline timeline={withAudio} />)
    dragEdge('Video', -40)
    expect(edge('Video')).toHaveAttribute('data-height', '22')
    dragEdge('Video', 400)
    expect(edge('Video')).toHaveAttribute('data-height', '88')
  })

  it('remembers the heights for the next time the panel opens', () => {
    const { unmount } = render(<TrackTimeline timeline={withAudio} />)
    dragEdge('Text', 18)
    unmount()
    render(<TrackTimeline timeline={withAudio} />)
    expect(edge('Text')).toHaveAttribute('data-height', '40')
  })

  it('↺ and a double-click on the edge each put a track back to the default', () => {
    render(<TrackTimeline timeline={withAudio} />)
    expect(screen.queryByRole('button', { name: /track's height$/ })).toBeNull()
    dragEdge('Audio', 30)
    dragEdge('Video', 10)
    fireEvent.click(screen.getByRole('button', { name: "Reset the Audio track's height" }))
    expect(edge('Audio')).toHaveAttribute('data-height', '22')
    expect(screen.queryByRole('button', { name: "Reset the Audio track's height" })).toBeNull()
    expect(edge('Video')).toHaveAttribute('data-height', '32')
    fireEvent.doubleClick(edge('Video'))
    expect(edge('Video')).toHaveAttribute('data-height', '22')
  })

  it('a drag on the edge selects nothing and leaves the selection alone', () => {
    const onSelect = vi.fn()
    const onSelectMany = vi.fn()
    render(
      <TrackTimeline timeline={withAudio} onSelect={onSelect} onSelectMany={onSelectMany} selection={{ kind: 'entry', id: 'a' }} />,
    )
    dragEdge('Audio', 30)
    fireEvent.click(edge('Audio'))
    expect(onSelect).not.toHaveBeenCalled()
    expect(onSelectMany).not.toHaveBeenCalled()
  })
})

describe('Split at the playhead on the graphical Timeline (#1146, step 1)', () => {
  const split = () => screen.getByRole('button', { name: 'Split' })

  it('splits the selected entry at the playhead', () => {
    const onSplitAtPlayhead = vi.fn()
    render(
      <TrackTimeline
        timeline={timeline}
        playhead={createPlayheadStore(4)}
        selection={{ kind: 'entry', id: 'a' }}
        onSplitAtPlayhead={onSplitAtPlayhead}
      />,
    )
    expect(split()).not.toHaveAttribute('aria-disabled')
    expect(split()).toHaveAttribute('title', expect.stringContaining('(S)'))
    fireEvent.click(split())
    expect(onSplitAtPlayhead).toHaveBeenCalledExactlyOnceWith({ kind: 'entry', id: 'a', atSourceTime: 4 })
  })

  it('splits the entry under the playhead with nothing selected', () => {
    const onSplitAtPlayhead = vi.fn()
    render(<TrackTimeline timeline={timeline} playhead={createPlayheadStore(13)} onSplitAtPlayhead={onSplitAtPlayhead} />)
    fireEvent.click(split())
    expect(onSplitAtPlayhead).toHaveBeenCalledExactlyOnceWith({ kind: 'entry', id: 'b', atSourceTime: 3 })
  })

  it('with the playhead outside the selected element, changes nothing and says why', () => {
    const onSplitAtPlayhead = vi.fn()
    const playhead = createPlayheadStore(13)
    render(
      <TrackTimeline
        timeline={timeline}
        playhead={playhead}
        selection={{ kind: 'entry', id: 'a' }}
        onSplitAtPlayhead={onSplitAtPlayhead}
      />,
    )
    expect(split()).toHaveAttribute('aria-disabled', 'true')
    expect(split()).toHaveAttribute('title', 'Move the playhead over the selected element to split it')
    fireEvent.click(split())
    expect(onSplitAtPlayhead).not.toHaveBeenCalled()
    // The button follows the playhead: back inside a, it splits again.
    act(() => {
      playhead.current = 2
    })
    expect(split()).not.toHaveAttribute('aria-disabled')
    fireEvent.click(split())
    expect(onSplitAtPlayhead).toHaveBeenCalledExactlyOnceWith({ kind: 'entry', id: 'a', atSourceTime: 2 })
  })

  it('is absent without the app’s handler', () => {
    render(<TrackTimeline timeline={timeline} />)
    expect(screen.queryByRole('button', { name: 'Split' })).toBeNull()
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
