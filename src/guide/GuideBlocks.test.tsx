import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { GuideBlocks } from './GuideBlocks'
import { ShortcutHelpDialog } from '../components/ShortcutHelpDialog'
import { guideConstants } from '../lib/guide/constants'
import type { GuideBlock } from '../lib/guide/document'

/**
 * Show me in my project (#1303): a section with a walkthrough has the button
 * right under its heading, above its first paragraph (#1300), and it starts
 * that walkthrough. A section without one, or a guide with no way to start
 * one, shows none.
 */
describe('Show me in my project (#1303)', () => {
  const constants = guideConstants({ stepSeconds: 0.1, largeStepSeconds: 1 })
  const blocks: GuideBlock[] = [
    { kind: 'heading', level: 2, anchor: 'zooms', inlines: [{ kind: 'text', text: 'Zooms' }], text: 'Zooms' },
    { kind: 'paragraph', inlines: [{ kind: 'text', text: 'What it does.' }] },
    { kind: 'heading', level: 2, anchor: 'speed', inlines: [{ kind: 'text', text: 'Speed' }], text: 'Speed' },
  ]

  it('follows the heading of a section with a walkthrough, and starts it', () => {
    const onShowMe = vi.fn()
    const { container } = render(
      <GuideBlocks blocks={blocks} context={{ section: 'editing-video', constants, onNavigate: () => {}, onShowMe }} />,
    )
    const button = screen.getByRole('button', { name: 'Show me in my project' })
    // Under the Zooms heading, before its first paragraph; none under Speed.
    expect(container.querySelector('h3 + p.user-guide-show-me')?.contains(button)).toBe(true)
    expect(button.closest('p')?.previousElementSibling?.textContent).toBe('Zooms')
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(button)
    expect(onShowMe).toHaveBeenCalledWith('zoom')
  })

  it('is absent from another page with the same anchor, and without a way to start one', () => {
    render(<GuideBlocks blocks={blocks} context={{ section: 'audio', constants, onNavigate: () => {}, onShowMe: () => {} }} />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('is absent when the guide is given no way to start a walkthrough', () => {
    render(<GuideBlocks blocks={blocks} context={{ section: 'editing-video', constants, onNavigate: () => {} }} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

/**
 * The Keyboard shortcuts page's table is the cheat sheet's table (#482,
 * design #477 §6): both render `shortcutsFor`, so the rows must agree —
 * combos and descriptions alike — at the step sizes in force.
 */
describe('the generated shortcut table (#482)', () => {
  it('renders exactly the rows the ? cheat sheet shows, with the configured step sizes', () => {
    const settings = { stepSeconds: 0.25, largeStepSeconds: 2 }
    const constants = guideConstants(settings)
    render(
      <>
        <GuideBlocks blocks={[{ kind: 'shortcuts' }]} context={{ section: 'keyboard-shortcuts', constants, onNavigate: () => {} }} />
        <ShortcutHelpDialog onClose={() => {}} stepSeconds={settings.stepSeconds} largeStepSeconds={settings.largeStepSeconds} />
      </>,
    )
    const table = screen.getByTestId('user-guide-shortcuts')
    const guideRows = within(table)
      .getAllByRole('row')
      .slice(1)
      // A scope's heading row (#686) has no cells; it is checked below.
      .filter((row) => within(row).queryAllByRole('cell').length > 0)
      .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    const sheetRows = Array.from(sheet.querySelectorAll('.shortcut-row')).map((row) => [
      row.querySelector('dt')!.textContent,
      row.querySelector('dd')!.textContent,
    ])
    expect(guideRows).toEqual(sheetRows)
    expect(guideRows.length).toBeGreaterThan(10)
    // The live sizes, not the defaults.
    expect(guideRows.map((row) => row[1])).toContain('Step the playhead 0.25 s back / forward')
    expect(guideRows.map((row) => row[1])).toContain('Step the playhead 2 s back / forward')
  })

  it('shows the shape editor’s keys under their own heading in both (#686)', () => {
    const constants = guideConstants({ stepSeconds: 0.1, largeStepSeconds: 1 })
    render(
      <>
        <GuideBlocks blocks={[{ kind: 'shortcuts' }]} context={{ section: 'keyboard-shortcuts', constants, onNavigate: () => {} }} />
        <ShortcutHelpDialog onClose={() => {}} />
      </>,
    )
    const table = screen.getByTestId('user-guide-shortcuts')
    const heading = within(table).getByRole('columnheader', { name: 'In the shape editor' })
    // The editor's keys are the rows after its heading, and only those.
    const after = Array.from(heading.closest('tbody')!.querySelectorAll('tr')).slice(1)
    expect(after.map((row) => row.querySelector('td:last-child')!.textContent)).toEqual([
      'Remove the selected shapes',
      'Duplicate the selected shapes, slightly offset',
    ])
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    expect(within(sheet).getByRole('heading', { name: 'In the shape editor' })).toBeInTheDocument()
    const editorList = sheet.querySelector('dl[aria-label="In the shape editor"]')!
    expect(Array.from(editorList.querySelectorAll('kbd')).map((kbd) => kbd.textContent)).toEqual([
      'Delete',
      'Backspace',
      'Ctrl/Cmd + D',
    ])
  })

  it('shows the Trim window’s keys under their own heading in both, with the live step sizes (#707)', () => {
    const settings = { stepSeconds: 0.25, largeStepSeconds: 2 }
    const constants = guideConstants(settings)
    render(
      <>
        <GuideBlocks blocks={[{ kind: 'shortcuts' }]} context={{ section: 'keyboard-shortcuts', constants, onNavigate: () => {} }} />
        <ShortcutHelpDialog onClose={() => {}} stepSeconds={settings.stepSeconds} largeStepSeconds={settings.largeStepSeconds} />
      </>,
    )
    const table = screen.getByTestId('user-guide-shortcuts')
    const heading = within(table).getByRole('columnheader', { name: 'In the Trim window' })
    const after = Array.from(heading.closest('tbody')!.querySelectorAll('tr')).slice(1)
    expect(after.map((row) => row.querySelector('td:last-child')!.textContent)).toEqual([
      'Play / pause Play trim',
      'Set the In / Out clamp at the playhead',
      'Move the focused clamp 0.25 s back / forward',
      'Move the focused clamp 2 s back / forward',
      'Close the window without applying',
    ])
    const sheet = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    expect(within(sheet).getByRole('heading', { name: 'In the Trim window' })).toBeInTheDocument()
    const trimList = sheet.querySelector('dl[aria-label="In the Trim window"]')!
    expect(Array.from(trimList.querySelectorAll('kbd')).map((kbd) => kbd.textContent)).toEqual([
      'Space',
      'I / O',
      '← / →',
      'Shift + ← / →',
      'Esc',
    ])
  })
})
