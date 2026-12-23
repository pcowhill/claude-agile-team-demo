import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MAX_STYLE_NAME_LENGTH, settingsGroupLabel } from '../lib/savedStyles'
import type { ChangeStyleResult, SavedStyle } from '../lib/savedStyles'
import { copiedSettingsGroups } from '../lib/settingsClipboard'
import { ConfirmDialog } from './ConfirmDialog'
import { NameField } from './NameField'

/** What the section does to a style, found by its name; the list it shows comes back changed. */
export interface ChangeStyles {
  rename: (name: string, to: string) => ChangeStyleResult
  remove: (name: string) => ChangeStyleResult
}

interface SavedStylesSettingsProps {
  styles: readonly SavedStyle[]
  change: ChangeStyles
  /** The Remove question has opened or closed. It is a dialog of its own, over the one this is in. */
  onAsking: (asking: boolean) => void
  /** A style has gone, and its buttons with it: the focus needs somewhere to be. */
  onRemoved: () => void
}

const NOT_STORED =
  'This browser did not store the change. Its storage may be full or turned off. The style is as it was.'

/** A message under the last row on screen would open below the fold. (jsdom has no scrollIntoView.) */
const showWhole = (node: HTMLElement | null) => node?.scrollIntoView?.({ block: 'nearest' })

/**
 * Settings › Saved styles (#1427): every style of this browser with the
 * groups it holds, to rename in place or to remove. A name in use is
 * refused with a message, unlike Save style…, which offers to replace: a
 * rename that took another style away would be a removal nobody asked for.
 */
export function SavedStylesSettings({ styles, change, onAsking, onRemoved }: SavedStylesSettingsProps) {
  const [renaming, setRenaming] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  /** Why the last change was refused, under the style it was asked of. */
  const [problem, setProblem] = useState<{ name: string; text: string } | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  /** Puts the focus back, once the page no longer has the field or the question that held it. */
  const focusNext = useRef<(() => void) | null>(null)
  const headingId = useId()

  useEffect(() => {
    const focus = focusNext.current
    focusNext.current = null
    focus?.()
  })
  /** A style's own button, found by the style, since a new name can move its row. */
  const focusButton = (name: string, action: 'rename' | 'remove') => {
    const rows = [...(listRef.current?.children ?? [])] as HTMLElement[]
    rows.find((row) => row.dataset.style === name)?.querySelector<HTMLElement>(`[data-action="${action}"]`)?.focus()
  }

  const ask = useCallback(
    (name: string | null) => {
      setRemoving(name)
      onAsking(name !== null)
    },
    [onAsking],
  )
  const keep = useCallback(() => {
    if (removing !== null) focusNext.current = () => focusButton(removing, 'remove')
    ask(null)
  }, [ask, removing])

  const rename = (name: string, to: string) => {
    setRenaming(null)
    const result = to === name ? 'changed' : change.rename(name, to)
    if (result === 'exists') {
      setProblem({ name, text: `Another style is already named ${to}, so this one keeps its name.` })
    } else if (result === 'refused') setProblem({ name, text: NOT_STORED })
    // Enter leaves the focus nowhere, and it goes to the style wherever its
    // new name sorts. A click elsewhere has already put it where it belongs.
    if (listRef.current?.contains(document.activeElement)) {
      focusNext.current = () => focusButton(result === 'changed' ? to : name, 'rename')
    }
  }

  const remove = (name: string) => {
    const result = change.remove(name)
    if (result === 'refused') {
      setProblem({ name, text: NOT_STORED })
      keep()
      return
    }
    focusNext.current = onRemoved
    ask(null)
  }

  return (
    <section className="saved-styles" aria-labelledby={headingId}>
      <h4 id={headingId}>Saved styles</h4>
      <p className="settings-hint">
        {styles.length === 0
          ? 'None yet. To save one, choose Save style… in the ⋯ menu of a timeline row.'
          : 'Looks you saved from a row’s ⋯ menu, to use again under Apply style there. Renaming or removing one changes no row it was used on.'}
      </p>
      {styles.length > 0 && (
        <ul ref={listRef} aria-labelledby={headingId}>
          {styles.map(({ name, settings }) => (
            <li key={name} data-style={name}>
              <div className="saved-style-row">
                <div className="saved-style-text">
                  {renaming === name ? (
                    <NameField
                      label={`Name of style ${name}`}
                      value={name}
                      maxLength={MAX_STYLE_NAME_LENGTH}
                      onCommit={(to) => rename(name, to)}
                      onCancel={() => rename(name, name)}
                    />
                  ) : (
                    <span className="saved-style-name">{name}</span>
                  )}
                  <span className="settings-hint">
                    {copiedSettingsGroups(settings).map(settingsGroupLabel).join(', ')}
                  </span>
                </div>
                <div className="saved-style-actions">
                  <button
                    type="button"
                    data-action="rename"
                    aria-label={`Rename style ${name}`}
                    onClick={() => {
                      setProblem(null)
                      setRenaming(name)
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    data-action="remove"
                    aria-label={`Remove style ${name}`}
                    onClick={() => {
                      setProblem(null)
                      ask(name)
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
              {problem?.name === name && (
                <p role="alert" className="saved-style-problem" ref={showWhole}>
                  {problem.text}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* On the page itself: the Settings dialog underneath is inert meanwhile. */}
      {removing !== null &&
        createPortal(
          <ConfirmDialog
            title={`Remove the style ${removing}?`}
            body="It goes from this browser, for every project, and Undo does not bring it back. Rows it was used on keep their look."
            confirmLabel="Remove"
            onCancel={keep}
            onConfirm={() => remove(removing)}
          />,
          document.body,
        )}
    </section>
  )
}
