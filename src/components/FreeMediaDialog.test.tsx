import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FreeMediaDialog } from './FreeMediaDialog'
import type { LibraryHeaderContentProps, LibraryHeaderContribution } from '../lib/libraryHeader'

/**
 * Media Library › Free media… (#1304): one dialog for every media plugin
 * that is on. Each source's sections sit in a group named for it, in
 * registration order; the dialog owns the list, the status line and Close.
 */

/** A stand-in source with one section and one button that reports and imports. */
function source(id: string, name: string, section: string): LibraryHeaderContribution {
  const Content = ({ onImportFiles, onStatus }: LibraryHeaderContentProps) => (
    <section className="free-media-section" aria-label={section}>
      <h4>{section}</h4>
      <button
        type="button"
        onClick={() => {
          onImportFiles([new File(['x'], `${section}.webm`)])
          onStatus(`Added ${section}.`)
        }}
      >
        Add {section}
      </button>
    </section>
  )
  return { id, name, Content }
}

describe('Free media… (#1304)', () => {
  it('lists each source in a group named for it, in order, and focuses the first button', () => {
    render(
      <FreeMediaDialog
        sources={[source('a', 'Sound library', 'Sounds'), source('b', 'Sample media', 'Sample clips')]}
        onImportFiles={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    const dialog = screen.getByRole('dialog', { name: 'Free media' })
    const groups = within(dialog).getAllByRole('group')
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual(['Sound library', 'Sample media'])
    expect(within(groups[1]).getByRole('region', { name: 'Sample clips' })).toBeInTheDocument()
    // Every section lives inside the one list that scrolls.
    const list = screen.getByTestId('free-media-list')
    expect(within(list).getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual([
      'Sounds',
      'Sample clips',
    ])
    expect(screen.getByRole('button', { name: 'Add Sounds' })).toHaveFocus()
  })

  it("hands a source's files to the import path, and shows its message in the one status line", async () => {
    const onImportFiles = vi.fn()
    render(<FreeMediaDialog sources={[source('a', 'Sound library', 'Sounds')]} onImportFiles={onImportFiles} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add Sounds' }))
    expect(onImportFiles).toHaveBeenCalledTimes(1)
    expect((onImportFiles.mock.calls[0] as [File[]])[0][0].name).toBe('Sounds.webm')
    expect(screen.getByRole('status')).toHaveTextContent('Added Sounds.')
    // The status line is outside the list, so it stays in view as the list scrolls.
    expect(screen.getByTestId('free-media-list').contains(screen.getByRole('status'))).toBe(false)
  })

  it('Escape, Close and a click on the backdrop close it', async () => {
    const onClose = vi.fn()
    const { container } = render(
      <FreeMediaDialog sources={[source('a', 'Sound library', 'Sounds')]} onImportFiles={vi.fn()} onClose={onClose} />,
    )
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(2)
    // A click inside the dialog does not.
    await userEvent.click(screen.getByRole('heading', { name: 'Free media' }))
    expect(onClose).toHaveBeenCalledTimes(2)
    await userEvent.click(container.querySelector('.dialog-overlay')!)
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})
