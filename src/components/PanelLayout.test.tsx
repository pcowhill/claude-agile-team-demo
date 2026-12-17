import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { PanelLayout } from './PanelLayout'
import { closePanel, defaultArrangement, defaultPanelLayout } from '../lib/panelLayout'
import type { PanelId } from '../lib/panelLayout'

/** A panel with state of its own, the way the timeline's expanded rows are. */
function Counter({ id }: { id: PanelId }) {
  const [count, setCount] = useState(0)
  return (
    <section className="panel" aria-label={id}>
      <button type="button" onClick={() => setCount((value) => value + 1)}>
        {`${id} ${count}`}
      </button>
    </section>
  )
}

const panels = {
  library: <Counter id="library" />,
  preview: <Counter id="preview" />,
  timeline: <Counter id="timeline" />,
}

describe('PanelLayout (#1103)', () => {
  it('keeps each panel mounted, state and element, when the layout changes shape', () => {
    const { rerender, container } = render(
      <PanelLayout layout={defaultPanelLayout(false)} onChange={() => {}} panels={panels} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'timeline 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'library 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'library 1' }))
    const timeline = screen.getByRole('region', { name: 'timeline' })

    // The narrow default stacks the panels: every frame sits somewhere else
    // in the tree than it did, which remounted every panel before the
    // panels were portalled into hosts that move between frames.
    rerender(<PanelLayout layout={defaultPanelLayout(true)} onChange={() => {}} panels={panels} />)
    expect(screen.getByRole('button', { name: 'timeline 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'library 2' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'timeline' })).toBe(timeline)
    // And each panel is inside its own frame, in the layout's order.
    const frames = Array.from(container.querySelectorAll('.panel-frame'), (frame) => [
      frame.getAttribute('data-panel'),
      frame.querySelector('section')?.getAttribute('aria-label'),
    ])
    expect(frames).toEqual([
      ['library', 'library'],
      ['preview', 'preview'],
      ['timeline', 'timeline'],
    ])

    rerender(<PanelLayout layout={defaultPanelLayout(false)} onChange={() => {}} panels={panels} />)
    expect(screen.getByRole('button', { name: 'timeline 1' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'timeline' })).toBe(timeline)
  })

  it("unmounts a closed panel and keeps the others' state; with none open, shows the way back (#1104)", () => {
    const closed: PanelId[] = []
    const { rerender, container } = render(
      <PanelLayout
        layout={defaultPanelLayout(false)}
        onChange={() => {}}
        onClosePanel={(id) => closed.push(id)}
        panels={panels}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'library 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'timeline 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close Timeline panel' }))
    expect(closed).toEqual(['timeline'])

    const without = closePanel(defaultArrangement(), 'timeline').root
    rerender(<PanelLayout layout={without} onChange={() => {}} onClosePanel={() => {}} panels={panels} />)
    expect(screen.queryByRole('region', { name: 'timeline' })).toBeNull()
    expect(screen.getByRole('button', { name: 'library 1' })).toBeInTheDocument()
    expect(container.querySelectorAll('.panel-frame')).toHaveLength(2)

    // Reopened, it mounts afresh: a closed panel keeps no state.
    rerender(<PanelLayout layout={defaultPanelLayout(false)} onChange={() => {}} panels={panels} />)
    expect(screen.getByRole('button', { name: 'timeline 0' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Close / })).toBeNull()

    rerender(<PanelLayout layout={null} onChange={() => {}} panels={panels} />)
    expect(container.querySelectorAll('.panel-frame')).toHaveLength(0)
    expect(screen.queryByRole('region')).toBeNull()
    expect(container).toHaveTextContent('Every panel is closed. Open one from View ▾ in the menu bar.')
  })
})
