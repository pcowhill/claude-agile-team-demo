import type { ComponentType } from 'react'

/**
 * Media Library header contributions (#861, ADR 0003): how a plugin adds a
 * media source to the Media Library. Built for the Sound library plugin
 * (#856, idea 10). Since #1304 the sources share **one** header button,
 * **Free media…**, shown while at least one is registered. It opens one
 * dialog (`FreeMediaDialog`) with each source's sections in it, in
 * registration order, so a second source such as Sample media (#1305) adds
 * sections to that dialog rather than another button.
 *
 * A contribution is its name and the content of its sections. The content
 * hands back **files**, which core imports through the same path a picked
 * file takes (`onImportFiles`), as voice-over recording does (#224). So
 * what a source adds is an ordinary library clip: it is probed, named,
 * saved and reopened like any import, and it stays when the plugin is
 * disabled. The plugin never sees the library or dispatches.
 */

/** What core hands a contribution's content, inside the Free media… dialog. */
export interface LibraryHeaderContentProps {
  /** Imports files exactly as Import clips does. The dialog stays open. */
  onImportFiles: (files: File[]) => void
  /**
   * Shows a message in the dialog's status line, under the list, such as
   * "Added Ding to the library." One line serves every source.
   */
  onStatus: (message: string) => void
}

/**
 * One media source a plugin adds to **Free media…** (#1304). Its content
 * renders its own sections, each a `<section className="free-media-section"
 * aria-label={title}>` with an `<h4>` of the title, so one source can give
 * several (the Sound library's **Sounds** and **Music**).
 */
export interface LibraryHeaderContribution {
  /** Unique among contributions; a plugin's are prefixed with its id by convention. */
  id: string
  /** The source's name, the label of the group its sections sit in: "Sound library". */
  name: string
  /** The source's sections. It lives in the plugin's lazy chunk. */
  Content: ComponentType<LibraryHeaderContentProps>
}

/**
 * Registry of header contributions, in registration order (which is the
 * order of their sections in Free media…). The same shape as the Add ▾, font and
 * transition registries (#860, #859, #199): `subscribe` + `version` pair
 * with `useSyncExternalStore`, so the header re-reads it when a plugin is
 * enabled or disabled at runtime.
 */
export class LibraryHeaderRegistry {
  private readonly contributions = new Map<string, LibraryHeaderContribution>()
  private readonly listeners = new Set<() => void>()
  /** Monotonic change counter: the snapshot for `useSyncExternalStore`. */
  version = 0

  /** Adds a source. A duplicate id is a programming error and throws. */
  register(contribution: LibraryHeaderContribution): void {
    if (this.contributions.has(contribution.id)) {
      throw new Error(`Media Library header item '${contribution.id}' is already registered.`)
    }
    this.contributions.set(contribution.id, contribution)
    this.notify()
  }

  /** Removes a source; an unknown id is a no-op, so teardown order never matters. */
  unregister(id: string): void {
    if (this.contributions.delete(id)) this.notify()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notify(): void {
    this.version++
    for (const listener of this.listeners) listener()
  }

  find(id: string): LibraryHeaderContribution | undefined {
    return this.contributions.get(id)
  }

  /** All registered sources, in registration order. */
  list(): LibraryHeaderContribution[] {
    return [...this.contributions.values()]
  }
}

/** The app's registry. Core registers nothing here; its own controls are fixed. */
export const libraryHeaderContributions = new LibraryHeaderRegistry()
