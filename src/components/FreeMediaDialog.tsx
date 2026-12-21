import { useEffect, useId, useRef, useState } from 'react'
import type { LibraryHeaderContribution } from '../lib/libraryHeader'
import './dialog.css'
import './FreeMediaDialog.css'

interface FreeMediaDialogProps {
  /** The registered media sources, in registration order. Never empty: the header hides the button then. */
  sources: readonly LibraryHeaderContribution[]
  /** Imports files exactly as Import clips does. The dialog stays open. */
  onImportFiles: (files: File[]) => void
  /** Close, ✕ and Escape. */
  onClose: () => void
}

/**
 * Media Library › **Free media…** (#1304, from the design the customer
 * approved on #1301): one list for every media plugin that is on, each
 * plugin's sections in registration order. The sections are the plugins'
 * own (their content lives in their lazy chunks); this is the frame around
 * them: the heading, the list that scrolls, the one status line and Close.
 * Hand-rolled modal rather than `<dialog>`, as the other plugin dialogs are.
 */
export function FreeMediaDialog({ sources, onImportFiles, onClose }: FreeMediaDialogProps) {
  const headingId = useId()
  const [status, setStatus] = useState('')
  const listRef = useRef<HTMLDivElement>(null)

  // On open only: the first button in the list, which is the first source's
  // first ▶ (the Sound library) or Add (Sample media, #1305). The host
  // passes a new `onClose` on every render, and Add
  // re-renders the host (its clip list changes), so focusing in the Escape
  // effect below would send focus, and the scrolled list, back to the top
  // after every Add (#889's review).
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('button')?.focus()
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="dialog free-media-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={headingId}>Free media</h3>
        <div className="dialog-body">
          {/* The list scrolls inside the dialog rather than growing it past
              the window: the status line and Close stay in reach. */}
          <div ref={listRef} className="free-media-list" data-testid="free-media-list" tabIndex={-1}>
            {sources.map((source) => (
              <div key={source.id} role="group" aria-label={source.name} className="free-media-source">
                <source.Content onImportFiles={onImportFiles} onStatus={setStatus} />
              </div>
            ))}
          </div>
          <p className="free-media-status" role="status">
            {status}
          </p>
        </div>
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
