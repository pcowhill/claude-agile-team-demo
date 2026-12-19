/**
 * The panel arrangement every test starts from unless it asks for a fresh
 * profile (#1143, step 1): the Media library top-left, the Preview
 * top-right, and the Timeline List along the bottom at full width. It is
 * written out as a literal, not read from `defaultPanelLayout()`, because
 * #1143 changes the default: the graphical Timeline goes in front of the
 * Timeline List, which then becomes a hidden tab, and the Inspector docks on
 * the right. Most unit tests and e2e specs drive the Timeline List, so they
 * start from a stored arrangement that shows it, as a user whose browser
 * remembers that arrangement would see the app.
 *
 * The seed is read by the unit setup (`src/test/setup.ts`) and by the
 * Playwright config (`playwright.config.ts`), so this module imports nothing
 * from the app: the config runs in Node, without Vite's `import.meta.env`.
 *
 * A test that measures the fresh-profile default itself (the default
 * arrangement, the narrow-window default, Reset panel layout) opts out: a
 * unit test with `freshProfile()`, an e2e spec with
 * `test.use({ storageState: FRESH_PROFILE })`.
 */

/** The live build's layout key, `PANEL_LAYOUT_KEY` in `src/lib/panelLayout.ts`. */
export const LIST_LAYOUT_KEY = 'browser-video-editor.panel-layout'

/** The arrangement, as `savePanelLayout` writes it. */
export const LIST_LAYOUT = {
  kind: 'arrangement',
  root: {
    kind: 'split',
    direction: 'column',
    sizes: [0.55, 0.45],
    children: [
      {
        kind: 'split',
        direction: 'row',
        sizes: [1 / 3, 2 / 3],
        children: [
          { kind: 'panel', id: 'library' },
          { kind: 'panel', id: 'preview' },
        ],
      },
      { kind: 'panel', id: 'timeline' },
    ],
  },
  restore: {},
} as const

/**
 * `LIST_LAYOUT`'s narrow-window twin: the library, the preview and the
 * Timeline List stacked in one column, as the narrow default stacked them
 * before #1143. Unit tests of layout operations on a narrow window run on
 * it (`listLayout` in `listLayoutTree.ts`).
 */
export const LIST_NARROW_LAYOUT = {
  kind: 'arrangement',
  root: {
    kind: 'split',
    direction: 'column',
    sizes: [0.3, 0.35, 0.35],
    children: [
      { kind: 'panel', id: 'library' },
      { kind: 'panel', id: 'preview' },
      { kind: 'panel', id: 'timeline' },
    ],
  },
  restore: {},
} as const

/** `LIST_LAYOUT` as the string the store holds. */
export const LIST_LAYOUT_JSON = JSON.stringify(LIST_LAYOUT)

/** `LIST_NARROW_LAYOUT` as the string the store holds. */
export const LIST_NARROW_LAYOUT_JSON = JSON.stringify(LIST_NARROW_LAYOUT)

/** Writes the seed into `storage`: what every unit test starts from. */
export function seedListLayout(storage: Pick<Storage, 'setItem'> = localStorage): void {
  storage.setItem(LIST_LAYOUT_KEY, LIST_LAYOUT_JSON)
}

/**
 * Removes the seed, for a unit test that measures the fresh-profile
 * default. Call it before rendering.
 */
export function freshProfile(storage: Pick<Storage, 'removeItem'> = localStorage): void {
  storage.removeItem(LIST_LAYOUT_KEY)
}

/** Playwright's `storageState` for a spec that measures the fresh-profile default: nothing stored. */
export const FRESH_PROFILE = { cookies: [], origins: [] }

/** Playwright's `storageState` with the seed, for the origin `baseURL` names. */
export function listLayoutStorageState(baseURL: string) {
  return {
    cookies: [],
    origins: [{ origin: new URL(baseURL).origin, localStorage: [{ name: LIST_LAYOUT_KEY, value: LIST_LAYOUT_JSON }] }],
  }
}
