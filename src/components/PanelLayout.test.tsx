import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { PanelLayout } from './PanelLayout'
import { closePanel, dockPanel } from '../lib/panelLayout'
// The default before #1143 (`listLayout`), so these keep testing the same trees.
import { listArrangement, listLayout } from '../test/listLayoutTree'
import type { PanelId, PanelNode } from '../lib/panelLayout'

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
  tracks: <Counter id="tracks" />,
  timeline: <Counter id="timeline" />,
  inspector: <Counter id="inspector" />,
  guide: <Counter id="guide" />,
}

/** PanelLayout holding its own tree, as App does, so a tab or menu change shows. */
function Controlled({ initial, onLayout }: { initial: PanelNode; onLayout?: (layout: PanelNode) => void }) {
  const [layout, setLayout] = useState<PanelNode>(initial)
  return (
    <PanelLayout
      layout={layout}
      onChange={(next) => {
        setLayout(next)
        onLayout?.(next)
      }}
      onClosePanel={() => {}}
      panels={panels}
    />
  )
}

describe('PanelLayout (#1103)', () => {
  it('keeps each panel mounted, state and element, when the layout changes shape', () => {
    const { rerender, container } = render(
      <PanelLayout layout={listLayout(false)} onChange={() => {}} panels={panels} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'timeline 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'library 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'library 1' }))
    const timeline = screen.getByRole('region', { name: 'timeline' })

    // The narrow default stacks the panels: every frame sits somewhere else
    // in the tree than it did, which remounted every panel before the
    // panels were portalled into hosts that move between frames.
    rerender(<PanelLayout layout={listLayout(true)} onChange={() => {}} panels={panels} />)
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

    rerender(<PanelLayout layout={listLayout(false)} onChange={() => {}} panels={panels} />)
    expect(screen.getByRole('button', { name: 'timeline 1' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'timeline' })).toBe(timeline)
  })

  it('a stack shows one panel at a time, keeps the others mounted, and switches by tab, click or arrow keys (#1105)', async () => {
    const user = userEvent.setup()
    const stacked = dockPanel(listLayout(false), 'library', ['timeline'], 'center')
    const { container } = render(<Controlled initial={stacked} />)
    const stack = container.querySelector('.panel-frame[data-panels="timeline library"]') as HTMLElement
    const tabs = within(stack).getByRole('tablist', { name: 'Stacked panels: Timeline List, Media library' })
    expect(within(tabs).getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Timeline List', 'Media library'])
    expect(within(tabs).getByRole('tab', { name: 'Media library' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('region', { name: 'library' })).toBeVisible()
    // The timeline is behind: still mounted, not shown.
    expect(screen.queryByRole('region', { name: 'timeline' })).toBeNull()
    expect(container.querySelector('[data-panel-host="timeline"]')).not.toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'library 0' }))
    await user.click(within(tabs).getByRole('tab', { name: 'Timeline List' }))
    expect(screen.getByRole('region', { name: 'timeline' })).toBeVisible()
    expect(screen.queryByRole('region', { name: 'library' })).toBeNull()

    // Arrow keys move along the row, wrapping; the library kept its count.
    // The focus follows the choice a frame later (a requestAnimationFrame in
    // handleTabKeyDown), so each press waits for it before the next one:
    // pressed sooner, the second arrow would act on the first tab again (#1170).
    within(tabs).getByRole('tab', { name: 'Timeline List' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(within(tabs).getByRole('tab', { name: 'Media library' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'library 1' })).toBeVisible()
    await waitFor(() => expect(within(tabs).getByRole('tab', { name: 'Media library' })).toHaveFocus())
    await user.keyboard('{ArrowRight}')
    expect(within(tabs).getByRole('tab', { name: 'Timeline List' })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(within(tabs).getByRole('tab', { name: 'Timeline List' })).toHaveFocus())
  })

  it("the ≡ panel menu moves and stacks the panel showing without a pointer: the keyboard route (#1105)", async () => {
    const user = userEvent.setup()
    const layouts: PanelNode[] = []
    const { container } = render(<Controlled initial={listLayout(false)} onLayout={(next) => layouts.push(next)} />)
    // Stack the timeline with the media library, by keyboard alone.
    screen.getByRole('button', { name: 'Timeline List panel menu' }).focus()
    await user.keyboard('{Enter}')
    const menu = screen.getByRole('menu', { name: 'Timeline List panel menu' })
    // Less each submenu's ▸.
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent?.replace('▸', ''))).toEqual([
      'Move Timeline List next to Media library',
      'Move Timeline List next to Preview',
      'Move Timeline List to an edge of the window',
      'Close Timeline List',
    ])
    await user.keyboard('{ArrowRight}')
    const submenu = screen.getByRole('menu', { name: 'Move Timeline List next to Media library' })
    expect(within(submenu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Left of Media library',
      'Right of Media library',
      'Above Media library',
      'Below Media library',
      'Stack with Media library',
    ])
    await user.keyboard('{End}{Enter}')
    expect(layouts.at(-1)).toEqual({
      kind: 'split',
      direction: 'row',
      sizes: [1 / 3, 2 / 3],
      children: [
        { kind: 'stack', ids: ['library', 'timeline'], active: 'timeline' },
        { kind: 'panel', id: 'preview' },
      ],
    })
    expect(container.querySelectorAll('.panel-frame')).toHaveLength(2)

    // Then move it out of the stack, below the preview.
    screen.getByRole('button', { name: 'Timeline List panel menu' }).focus()
    await user.keyboard('{Enter}')
    await user.click(screen.getByRole('menuitem', { name: 'Move Timeline List next to Preview' }))
    await user.click(screen.getByRole('menuitem', { name: 'Below Preview' }))
    expect(layouts.at(-1)).toEqual({
      kind: 'split',
      direction: 'row',
      sizes: [1 / 3, 2 / 3],
      children: [
        { kind: 'panel', id: 'library' },
        {
          kind: 'split',
          direction: 'column',
          sizes: [0.5, 0.5],
          children: [
            { kind: 'panel', id: 'preview' },
            { kind: 'panel', id: 'timeline' },
          ],
        },
      ],
    })
  })

  it('the ≡ panel menu moves a stacked tab left or right along its row, and not past either end (#1127)', async () => {
    const user = userEvent.setup()
    const layouts: PanelNode[] = []
    const initial = dockPanel(listLayout(false), 'library', ['timeline'], 'center')
    render(<Controlled initial={initial} onLayout={(next) => layouts.push(next)} />)
    const tabs = () => screen.getAllByRole('tab').map((tab) => tab.textContent)
    expect(tabs()).toEqual(['Preview', 'Timeline List', 'Media library'])
    screen.getByRole('button', { name: 'Media library panel menu' }).focus()
    await user.keyboard('{Enter}')
    const menu = screen.getByRole('menu', { name: 'Media library panel menu' })
    expect(within(menu).getAllByRole('menuitem').slice(0, 2).map((item) => item.textContent)).toEqual([
      'Move Media library tab left',
      'Move Media library tab right',
    ])
    // Already last: right is there but disabled.
    expect(within(menu).getByRole('menuitem', { name: 'Move Media library tab right' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(within(menu).getByRole('menuitem', { name: 'Move Media library tab left' }))
    expect(tabs()).toEqual(['Preview', 'Media library', 'Timeline List'])
    expect(layouts.at(-1)).toMatchObject({ children: [{ id: 'preview' }, { kind: 'stack', ids: ['library', 'timeline'], active: 'library' }] })
    // A lone panel's menu has no tab moves.
    screen.getByRole('button', { name: 'Preview panel menu' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('menuitem', { name: /tab (left|right)/ })).toBeNull()
  })

  it('the ≡ panel menu moves the panel showing to an outer edge of the window, and greys the edge it already spans alone (#1165)', async () => {
    const user = userEvent.setup()
    const layouts: PanelNode[] = []
    // The customer's case (#1163): the preview over the Timeline List on the right.
    const initial = dockPanel(listLayout(false), 'timeline', ['preview'], 'bottom')
    render(<Controlled initial={initial} onLayout={(next) => layouts.push(next)} />)
    screen.getByRole('button', { name: 'Media library panel menu' }).focus()
    await user.keyboard('{Enter}')
    await user.click(screen.getByRole('menuitem', { name: 'Move Media library to an edge of the window' }))
    const submenu = screen.getByRole('menu', { name: 'Move Media library to an edge of the window' })
    const items = within(submenu).getAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Left edge of the window',
      'Right edge of the window',
      'Top edge of the window',
      'Bottom edge of the window',
    ])
    // The library already runs down the whole left edge alone.
    expect(items.map((item) => item.getAttribute('aria-disabled') === 'true')).toEqual([true, false, false, false])
    await user.click(within(submenu).getByRole('menuitem', { name: 'Right edge of the window' }))
    // jsdom has no layout, so the area's width is 0 and the share is a third.
    expect(layouts.at(-1)).toMatchObject({
      kind: 'split',
      direction: 'row',
      children: [
        { kind: 'split', direction: 'column', children: [{ id: 'preview' }, { id: 'timeline' }] },
        { kind: 'panel', id: 'library' },
      ],
    })
    expect((layouts.at(-1) as { sizes: number[] }).sizes[1]).toBeCloseTo(1 / 3, 12)
  })

  it('offers no edge move with one panel open (#1165)', async () => {
    const user = userEvent.setup()
    render(<Controlled initial={{ kind: 'panel', id: 'preview' }} />)
    screen.getByRole('button', { name: 'Preview panel menu' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('menuitem', { name: /to an edge of the window/ })).toBeNull()
  })

  it("unmounts a closed panel and keeps the others' state; with none open, shows the way back (#1104)", () => {
    const closed: PanelId[] = []
    const { rerender, container } = render(
      <PanelLayout
        layout={listLayout(false)}
        onChange={() => {}}
        onClosePanel={(id) => closed.push(id)}
        panels={panels}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'library 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'timeline 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close Timeline List panel' }))
    expect(closed).toEqual(['timeline'])

    const without = closePanel(listArrangement(), 'timeline').root
    rerender(<PanelLayout layout={without} onChange={() => {}} onClosePanel={() => {}} panels={panels} />)
    expect(screen.queryByRole('region', { name: 'timeline' })).toBeNull()
    expect(screen.getByRole('button', { name: 'library 1' })).toBeInTheDocument()
    expect(container.querySelectorAll('.panel-frame')).toHaveLength(2)

    // Reopened, it mounts afresh: a closed panel keeps no state.
    rerender(<PanelLayout layout={listLayout(false)} onChange={() => {}} panels={panels} />)
    expect(screen.getByRole('button', { name: 'timeline 0' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Close / })).toBeNull()

    rerender(<PanelLayout layout={null} onChange={() => {}} panels={panels} />)
    expect(container.querySelectorAll('.panel-frame')).toHaveLength(0)
    expect(screen.queryByRole('region')).toBeNull()
    expect(container).toHaveTextContent('Every panel is closed. Open one from View ▾ in the menu bar.')
  })
})
