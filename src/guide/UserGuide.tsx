import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import guide from 'virtual:user-guide'
import type { GuideConstants } from '../lib/guide/constantNames'
import type { GuideLinkTarget } from '../lib/guide/document'
import { guideHash, headingElementId } from '../lib/guide/location'
import type { GuideLocation } from '../lib/guide/location'
import { GuideBlocks } from './GuideBlocks'
import { buildIndex, searchGuide } from './search'
import type { SearchHit } from './search'
import './UserGuide.css'

/**
 * The in-app user guide (#478, from the approved design #477 §1 and §5;
 * customer feedback #476): a panel beside the editor's — one of the panel
 * layout's since #1106, so it is sized, moved and stacked like the others,
 * and its tab names and closes it — not a modal, so you can read what
 * *Duck others* does while looking at the checkbox — with a search field, a collapsible table of contents and the section
 * being read. Opened from Help ▾ → User Guide…, F1, or a `#guide/…` URL.
 *
 * Lazily loaded (`React.lazy` in App): this module, the search index and
 * the compiled guide are one chunk that downloads on first opening, so the
 * editor's entry bundle does not grow — the same discipline the plugins
 * follow (ADR 0003), enforced by `npm run check:bundle`.
 *
 * Keys: the editor's shortcuts keep working while the panel is open because
 * they are inert only over controls that claim them, and everything
 * focusable here — the search field, the links, the buttons — does. Escape
 * with focus inside the panel closes it (or clears a search first); Escape
 * in the editor is not the panel's to answer.
 */

export interface UserGuideProps {
  location: GuideLocation
  constants: GuideConstants
  onNavigate: (location: GuideLocation) => void
  onClose: () => void
  /** Starts a walkthrough from a section's **Show me in my project** (#1303). */
  onShowMe?: (walkthroughId: string) => void
}

export const HELP_MENU_TRIGGER_SELECTOR = '.project-help-menu .menu-trigger'

export default function UserGuide({ location, constants, onNavigate, onClose, onShowMe }: UserGuideProps) {
  const section = guide.sections.find((candidate) => candidate.id === location.section) ?? guide.sections[0]
  const index = guide.sections.indexOf(section)
  const previous = index > 0 ? guide.sections[index - 1] : null
  const next = index < guide.sections.length - 1 ? guide.sections[index + 1] : null

  const [query, setQuery] = useState('')
  const [contentsOpen, setContentsOpen] = useState(true)
  const passages = useMemo(() => buildIndex(guide, constants), [constants])
  const hits = useMemo(() => searchGuide(passages, query), [passages, query])
  const searching = query.trim().length > 0

  const searchRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const titleId = useId()
  const contentsId = useId()
  const resultsId = useId()

  // Opening moves focus into the panel, on the search field: the first thing
  // a reader who came here to look something up wants, and a control that
  // claims the editor's keys so typing never drives the transport.
  //
  // Without scrolling (#597): the field sits at the top of a panel that has
  // just opened, so focus never needs to scroll to it. Firefox applies a
  // focus's scroll-into-view lazily, at its next layout flush, which lands
  // after the arrival effect below has scrolled to a deep link's heading,
  // and put the panel back near the top (measured: scrollTop 2885 right
  // after the arrival's scroll, 68 one frame later).
  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true })
  }, [])

  // Every click on a link is an arrival, even at the place already showing
  // (#590): following the Contents link for the heading you scrolled away
  // from must take you back to it. The place itself does not change then —
  // `useGuideLocation` keeps the same location and writes no hash, so Back
  // still walks distinct places — so the scroll below keys on this count as
  // well as on the place.
  const [arrivals, setArrivals] = useState(0)

  // Arriving somewhere shows it: the heading for a deep link, the top of the
  // section otherwise. `scrollIntoView` is missing in jsdom, hence the guard.
  //
  // Starting a search shows its results from the top (#638). They replace
  // the article, but the panel keeps its scroll offset, so a search typed
  // after reading far down a page, or straight after opening a hit, began
  // with its first results scrolled out of view. This runs when `searching`
  // turns on, not on every keystroke, so a reader scrolling a long result
  // list while refining the query keeps their place.
  useEffect(() => {
    if (searching) {
      if (panelRef.current !== null) panelRef.current.scrollTop = 0
      return
    }
    if (location.anchor !== null) {
      const heading = document.getElementById(headingElementId(section.id, location.anchor))
      if (heading !== null) {
        heading.scrollIntoView?.({ block: 'start' })
        return
      }
    }
    if (panelRef.current !== null) panelRef.current.scrollTop = 0
  }, [section.id, location.anchor, searching, arrivals])

  const go = (target: GuideLinkTarget) => {
    setQuery('')
    setArrivals((count) => count + 1)
    onNavigate(target)
  }

  // Focus returns to the search field, so the next query is one keystroke
  // away, but without scrolling (#616), for the reason the opening focus
  // above gives (#597): Firefox applies a focus's scroll lazily, after the
  // arrival effect has scrolled to the hit's heading, and so scrolled the
  // panel back to the field. The field is sticky (#638), so it stays in view
  // above the heading while the panel scrolls to it.
  const openHit = (hit: SearchHit) => {
    go({ section: hit.passage.section, anchor: hit.passage.anchor })
    searchRef.current?.focus({ preventScroll: true })
  }

  const close = () => {
    onClose()
    // Focus goes back to where the panel was opened from: Help ▾'s trigger,
    // the menu-button convention (#412). F1 has no button; the trigger is
    // still the nearest sensible home for focus.
    document.querySelector<HTMLElement>(HELP_MENU_TRIGGER_SELECTOR)?.focus()
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    if (searching && event.target === searchRef.current) {
      setQuery('')
      return
    }
    close()
  }

  const context = { section: section.id, constants, onNavigate: go, onShowMe }
  const linkTo = (target: GuideLinkTarget, label: string, current = false) => (
    <a
      href={guideHash(target)}
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        event.preventDefault()
        go(target)
      }}
    >
      {label}
    </a>
  )

  return (
    <aside
      className="user-guide"
      aria-label="User Guide"
      ref={panelRef}
      onKeyDown={onKeyDown}
      data-testid="user-guide"
    >
      {/* The search band sticks as the header (#638). The guide's title and
          ✕ were in it too (#666) until the guide became a panel (#1106):
          the panel's tab names it and closes it now, so there is one close
          control, not two. */}
      <div className="user-guide-header">
        <div className="user-guide-search" role="search">
          <input
            ref={searchRef}
            type="search"
            className="user-guide-search-field"
            aria-label="Search the user guide"
            placeholder="Search the guide"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && hits.length > 0) {
                event.preventDefault()
                openHit(hits[0])
              }
            }}
            aria-controls={searching ? resultsId : undefined}
          />
        </div>
      </div>
      {searching ? (
        <div className="user-guide-results" id={resultsId}>
          <p className="user-guide-results-count" role="status">
            {hits.length === 0
              ? `Nothing in the guide matches “${query.trim()}”.`
              : `${hits.length} result${hits.length === 1 ? '' : 's'} — Enter opens the first.`}
          </p>
          {hits.length > 0 && (
            <ol className="user-guide-hit-list" aria-label="Search results">
              {hits.map((hit, hitIndex) => (
                <li key={`${hit.passage.section}/${hit.passage.anchor ?? ''}/${hitIndex}`}>
                  <button type="button" className="user-guide-hit" onClick={() => openHit(hit)}>
                    <span className="user-guide-hit-where">
                      {hit.passage.sectionTitle}
                      {hit.passage.heading !== null && hit.passage.kind !== 'title' && (
                        <>
                          {' › '}
                          {hit.passage.heading}
                        </>
                      )}
                    </span>
                    {hit.passage.kind === 'body' && (
                      <span className="user-guide-hit-snippet">
                        <Highlighted text={hit.snippet} ranges={hit.ranges} />
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : (
        <>
          <nav className="user-guide-contents" aria-label="Contents">
            <button
              type="button"
              className="user-guide-contents-toggle"
              aria-expanded={contentsOpen}
              aria-controls={contentsId}
              onClick={() => setContentsOpen((open) => !open)}
            >
              <span aria-hidden="true">{contentsOpen ? '▾' : '▸'}</span> Contents
            </button>
            {contentsOpen && (
              <ol id={contentsId} className="user-guide-toc">
                {guide.sections.map((entry) => (
                  <li key={entry.id}>
                    {linkTo({ section: entry.id, anchor: null }, entry.title, entry.id === section.id)}
                    {entry.id === section.id && entry.headings.some((heading) => heading.level === 2) && (
                      <ol className="user-guide-toc-headings">
                        {entry.headings
                          .filter((heading) => heading.level === 2)
                          .map((heading) => (
                            <li key={heading.anchor}>
                              {linkTo(
                                { section: entry.id, anchor: heading.anchor },
                                heading.text,
                                location.anchor === heading.anchor,
                              )}
                            </li>
                          ))}
                      </ol>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </nav>
          <article className="user-guide-article" aria-labelledby={titleId}>
            <h2 id={titleId}>{section.title}</h2>
            <GuideBlocks blocks={section.blocks} context={context} />
          </article>
          <nav className="user-guide-neighbours" aria-label="Neighbouring sections">
            {previous !== null && (
              <span>
                ← {linkTo({ section: previous.id, anchor: null }, previous.title)}
              </span>
            )}
            {next !== null && (
              <span className="user-guide-next">
                {linkTo({ section: next.id, anchor: null }, next.title)} →
              </span>
            )}
          </nav>
        </>
      )}
    </aside>
  )
}

/** A snippet with its matched ranges wrapped in <mark>. */
function Highlighted({ text, ranges }: { text: string; ranges: readonly [number, number][] }) {
  const parts = []
  let cursor = 0
  for (const [from, to] of ranges) {
    if (from > cursor) parts.push(text.slice(cursor, from))
    parts.push(<mark key={from}>{text.slice(from, to)}</mark>)
    cursor = to
  }
  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}
