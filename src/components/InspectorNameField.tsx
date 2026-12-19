import { useEffect, useState } from 'react'

interface InspectorNameFieldProps {
  label: string
  value: string
  onCommit: (value: string) => void
  /**
   * Commit an emptied field as `''`, for a name that can be cleared back to
   * a derived one: a shape group's (#687), as the row's Rename does.
   */
  allowEmpty?: boolean
}

/**
 * The Inspector's Name field (#1190): the element's name, always shown, so
 * renaming is a visible field rather than a gesture to discover. The row's
 * Rename (`NameField`, #405) takes the name's place for one edit and then
 * goes away; this one stays, so it does not take the focus when it appears
 * and is not settled once. The rules are the row's: Enter or leaving the
 * field commits, Escape puts the stored name back, the name is trimmed, and
 * an empty name reverts unless `allowEmpty`. A name that did not change is
 * not committed, so leaving the field untouched is no undo step.
 */
export function InspectorNameField({ label, value, onCommit, allowEmpty = false }: InspectorNameFieldProps) {
  const [draft, setDraft] = useState(value)

  // The stored name changed elsewhere (the row's Rename, Undo): show it.
  useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = () => {
    const trimmed = draft.trim()
    if (trimmed !== value && (trimmed !== '' || allowEmpty)) onCommit(trimmed)
    // A rejected or unchanged commit brings no new value: show the stored
    // one. An accepted one arrives as `value` and the effect above shows it.
    setDraft(value)
  }

  return (
    <input
      type="text"
      className="inspector-name-field"
      aria-label={label}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          setDraft(value)
        }
      }}
    />
  )
}
