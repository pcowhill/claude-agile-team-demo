import { useEffect, useId, useRef, useState } from 'react'
import { MAX_STYLE_NAME_LENGTH, settingsGroupLabel } from '../lib/savedStyles'
import type { SaveStyleResult } from '../lib/savedStyles'
import type { SettingsGroup } from '../lib/settingsClipboard'
import { ConfirmDialog } from './ConfirmDialog'
import './dialog.css'

interface SaveStyleDialogProps {
  /** The row's accessible name (its `position` string). */
  name: string
  /** The groups the row holds that a style can keep, canonical order. */
  groups: readonly SettingsGroup[]
  /** Stores the chosen groups under a name; `replace` once the user agreed to. */
  onSave: (name: string, chosen: SettingsGroup[], replace: boolean) => SaveStyleResult
  onClose: () => void
}

/**
 * Save style… (#1426): a name and the paste checklist's groups, everything
 * checked. A name already in use asks before replacing that style, and
 * Cancel there returns to the name rather than losing it. A browser that
 * will not store the style says so, and the dialog stays open.
 */
export function SaveStyleDialog({ name, groups, onSave, onClose }: SaveStyleDialogProps) {
  const [styleName, setStyleName] = useState('')
  const [chosen, setChosen] = useState<ReadonlySet<SettingsGroup>>(() => new Set(groups))
  const [step, setStep] = useState<'form' | 'replace' | 'refused'>('form')
  const nameRef = useRef<HTMLInputElement>(null)
  const headingId = useId()
  const trimmed = styleName.trim()
  const canSave = trimmed !== '' && chosen.size > 0

  const save = (replace: boolean) => {
    if (!canSave) return
    const result = onSave(trimmed, groups.filter((group) => chosen.has(group)), replace)
    if (result === 'saved') onClose()
    else setStep(result === 'exists' ? 'replace' : 'refused')
  }

  const replacing = step === 'replace'
  useEffect(() => {
    // While the replace question is up, focus and Escape are its own.
    if (replacing) return
    nameRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [replacing, onClose])

  if (replacing) {
    return (
      <ConfirmDialog
        title={`Replace the style ${trimmed}?`}
        body="A style with this name is already saved. Rows it was used on keep their look."
        confirmLabel="Replace"
        onCancel={() => setStep('form')}
        onConfirm={() => save(true)}
      />
    )
  }

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="dialog save-style-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={headingId}>Save the style of {name}</h3>
        <div className="dialog-body">
          <label className="save-style-name">
            Name
            <input
              ref={nameRef}
              type="text"
              value={styleName}
              maxLength={MAX_STYLE_NAME_LENGTH}
              onChange={(event) => setStyleName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                // Or the same press would go on to the replace question's
                // Cancel, which has the focus by then, and answer it.
                event.preventDefault()
                save(false)
              }}
            />
          </label>
          <div className="paste-settings-groups" role="group" aria-label="Settings to keep">
            {groups.map((group) => (
              <label key={group}>
                <input
                  type="checkbox"
                  checked={chosen.has(group)}
                  onChange={(event) => {
                    const next = new Set(chosen)
                    if (event.target.checked) next.add(group)
                    else next.delete(group)
                    setChosen(next)
                  }}
                />
                {settingsGroupLabel(group)}
              </label>
            ))}
          </div>
          <p>Kept in this browser, for all your projects. Use it from a row’s ⋯ menu, under Apply style.</p>
          {step === 'refused' && (
            <p role="alert" className="save-style-refused">
              This browser did not store the style. Its storage may be full or turned off. Your
              project is not affected.
            </p>
          )}
        </div>
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" disabled={!canSave} onClick={() => save(false)}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
