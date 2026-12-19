import { useEffect, useRef, useState } from 'react'
import { NameField } from './NameField'
import { UNTITLED_PROJECT } from '../lib/projectTitle'
import './ProjectTitle.css'

interface ProjectTitleProps {
  /** The project's title; `undefined` while it is untitled. */
  title: string | undefined
  /** A new title, as typed: the reducer normalizes it, and one with nothing left clears it. */
  onRename: (title: string) => void
}

/**
 * The project's title at the centre of the header (#1256, from the
 * customer's #1249, design approved on #1252), like a Google Docs title:
 * *Untitled project* in a faded grey until named, then white. Mouse-over
 * shows that it can be changed (a brighter text, a thin outline, a text
 * cursor and a *Rename project* tooltip); a click turns it into a text
 * field with the title selected. Enter or clicking elsewhere keeps the new
 * name, Escape cancels, and clearing the field makes the project untitled
 * again. A long title is cut short with "…", and the tooltip carries it
 * whole.
 */
export function ProjectTitle({ title, onRename }: ProjectTitleProps) {
  const [editing, setEditing] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  // Whether the field was closed by a key (Enter or Escape) rather than by
  // clicking elsewhere: only then does focus come back to the title, so a
  // keyboard user is where they were, and a click elsewhere keeps its focus.
  const closedByKey = useRef(false)

  useEffect(() => {
    if (!editing && closedByKey.current) {
      closedByKey.current = false
      buttonRef.current?.focus()
    }
  }, [editing])

  if (editing) {
    return (
      <span
        className="project-title project-title-editing"
        onKeyDownCapture={(event) => {
          if (event.key === 'Enter' || event.key === 'Escape') closedByKey.current = true
        }}
      >
        <NameField
          label="Project title"
          value={title ?? ''}
          allowEmpty
          onCommit={(value) => {
            setEditing(false)
            onRename(value)
          }}
          onCancel={() => setEditing(false)}
        />
      </span>
    )
  }

  const named = title !== undefined
  return (
    <span className="project-title">
      <button
        ref={buttonRef}
        type="button"
        className={named ? 'project-title-button project-title-named' : 'project-title-button'}
        title={named ? `${title} — Rename project` : 'Rename project'}
        onClick={() => setEditing(true)}
      >
        <span className="project-title-text">{title ?? UNTITLED_PROJECT}</span>
      </button>
    </span>
  )
}
