import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { FrameEditor } from './FrameEditor'
import type { snapshotTimelineFrame } from '../lib/frameSnapshot'
import type { TimelineState } from '../lib/timeline'

vi.mock('../lib/frameSnapshot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/frameSnapshot')>()),
  createSnapshotSession: vi.fn(() => ({ release: vi.fn() })),
}))

const entry = {
  id: 'a',
  clipId: 'c-a',
  name: 'a.webm',
  duration: 10,
  url: 'blob:a',
  inPoint: 0,
  outPoint: 4,
}

describe('the visual editors\' picture leaves out the sequence fades (#1232)', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:still'), revokeObjectURL: vi.fn() })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const renderAt = (timeline: TimelineState) => {
    const snapshot = vi.fn<typeof snapshotTimelineFrame>(async () => new Blob(['png'], { type: 'image/png' }))
    render(
      <FrameEditor
        timeline={timeline}
        sequenceTime={0.25}
        frameKey="k"
        rect={{ x: 0.25, y: 0.25, width: 0.5, height: 0.5 }}
        applyGesture={(start) => start}
        onCommit={() => {}}
        label="Region"
        snapshot={snapshot}
      />,
    )
    expect(snapshot).toHaveBeenCalledTimes(1)
    return snapshot.mock.calls[0]
  }

  it('renders the picture without the fades, at the instant asked for', () => {
    const plain: TimelineState = { entries: [entry] }
    const [timeline, time] = renderAt({ ...plain, fadeFromBlack: { duration: 1 }, fadeToBlack: { duration: 1 } })
    expect(timeline).toEqual(plain)
    expect(time).toBe(0.25)
  })

  it('hands a fade-free timeline over as it is', () => {
    const plain: TimelineState = { entries: [entry] }
    const [timeline] = renderAt(plain)
    expect(timeline).toBe(plain)
  })
})
