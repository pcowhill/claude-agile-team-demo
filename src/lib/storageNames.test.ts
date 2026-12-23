import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PREVIEW_PR,
  parsePreviewPr,
  previewStoragePrefix,
  storageName,
  storageNameFor,
} from './storageNames'

/**
 * Today's persisted names, written out as literals on purpose (#1086).
 * A live build must keep exactly these: the customer's settings, enabled
 * plugins, layout choices and autosave live under them, and a renamed one is
 * data the customer silently loses. Do not derive this list from the
 * modules; that is what it checks.
 *
 * #1103 retired the preview's two layout names (`…preview-layout` and
 * `…preview-expanded`) along with View ▾'s layouts, deliberately: the panel
 * layout replaced what they stored. A browser that has them keeps them,
 * unread. The panel layout is the new name. #1146 added the graphical
 * Timeline's track heights, and #1426 the saved styles.
 */
const LIVE_NAMES = [
  'bvep-autosave',
  'browser-video-editor.settings',
  'browser-video-editor.plugins.enabled',
  'browser-video-editor.library-view',
  'browser-video-editor.panel-layout',
  'browser-video-editor.track-heights',
  'browser-video-editor.saved-styles',
] as const

/** Each module's exported names, in `LIVE_NAMES`' order. Imported fresh so a
 * stubbed `VITE_PREVIEW_PR` is what the modules see at load. */
async function namesTheModulesUse(): Promise<string[]> {
  vi.resetModules()
  const [autosave, settings, plugins, libraryView, panelLayout, trackHeights, savedStyles] = await Promise.all([
    import('./autosave'),
    import('./settings'),
    import('./plugins'),
    import('./libraryView'),
    import('./panelLayout'),
    import('./trackHeights'),
    import('./savedStyles'),
  ])
  return [
    autosave.AUTOSAVE_DB_NAME,
    settings.SETTINGS_KEY,
    plugins.ENABLED_PLUGINS_KEY,
    libraryView.LIBRARY_VIEW_KEY,
    panelLayout.PANEL_LAYOUT_KEY,
    trackHeights.TRACK_HEIGHTS_KEY,
    savedStyles.SAVED_STYLES_KEY,
  ]
}

describe('parsePreviewPr', () => {
  it('reads a positive integer written as decimal digits', () => {
    expect(parsePreviewPr('1')).toBe(1)
    expect(parsePreviewPr('1087')).toBe(1087)
  })

  it('treats anything else as a live build', () => {
    for (const raw of [undefined, null, '', ' ', '0', '-3', '12a', '1.5', '007', ' 12', '1e3', 12]) {
      expect(parsePreviewPr(raw)).toBeNull()
    }
    expect(parsePreviewPr('9'.repeat(20))).toBeNull()
  })
})

describe('storageNameFor', () => {
  it('leaves every name unchanged in a live build', () => {
    for (const name of LIVE_NAMES) expect(storageNameFor(name, null)).toBe(name)
  })

  it('prefixes every name with preview-pr-<N>. in a preview build', () => {
    const preview = LIVE_NAMES.map((name) => storageNameFor(name, 123))
    expect(preview).toEqual(LIVE_NAMES.map((name) => `preview-pr-123.${name}`))
    expect(previewStoragePrefix(123)).toBe('preview-pr-123.')
    // Option 1 (#1077): a preview never touches a live name.
    for (const name of preview) expect(LIVE_NAMES).not.toContain(name)
  })

  it('keeps two previews apart from each other', () => {
    const a = LIVE_NAMES.map((name) => storageNameFor(name, 12))
    const b = LIVE_NAMES.map((name) => storageNameFor(name, 123))
    for (const name of a) expect(b).not.toContain(name)
  })
})

describe('the names the app persists under', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('are exactly today’s names in a live build', async () => {
    expect(PREVIEW_PR).toBeNull()
    expect(storageName('browser-video-editor.settings')).toBe('browser-video-editor.settings')
    expect(await namesTheModulesUse()).toEqual([...LIVE_NAMES])
  })

  it('are all prefixed in a preview build, none of them a live name', async () => {
    vi.stubEnv('VITE_PREVIEW_PR', '123')
    const names = await namesTheModulesUse()
    expect(names).toEqual(LIVE_NAMES.map((name) => `preview-pr-123.${name}`))
    for (const name of names) expect(LIVE_NAMES).not.toContain(name)
  })
})

/**
 * The guard (#1086): a module that persists something without going through
 * `storageName` would write the same name from a preview and from the live
 * app, which is the one thing branch previews must never do. Two checks,
 * over every module under `src/` except tests and test setup:
 *
 * 1. a module that touches `localStorage`, `sessionStorage` or `indexedDB`
 *    imports `storageName`;
 * 2. no storage call (`getItem`, `setItem`, `removeItem`, IndexedDB's
 *    `open` or `deleteDatabase`) is given a string or template literal as
 *    its name — names are constants made by `storageName`.
 *
 * Comments are stripped first, so a module that only *mentions*
 * localStorage in prose is not flagged. This is a textual check, so it can
 * be fooled on purpose; it is here to catch the ordinary mistake.
 */
const SOURCES = import.meta.glob<string>(
  ['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/test/**'],
  { query: '?raw', import: 'default', eager: true },
)

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

const TOUCHES_STORAGE = /\b(localStorage|sessionStorage|indexedDB)\b/
const IMPORTS_STORAGE_NAME = /import\s*\{[^}]*\bstorageName\b[^}]*\}\s*from\s*'\.{1,2}\/(lib\/)?storageNames'/
const LITERAL_NAME = /\b(getItem|setItem|removeItem|open|deleteDatabase)\(\s*['"`]/

/** What the guard reports for one module's source; empty when it passes. */
function storageGuardProblems(source: string): string[] {
  const code = withoutComments(source)
  const problems: string[] = []
  if (TOUCHES_STORAGE.test(code) && !IMPORTS_STORAGE_NAME.test(code)) {
    problems.push('touches browser storage without importing storageName')
  }
  const literal = code.match(LITERAL_NAME)
  if (literal) problems.push(`passes a literal name to ${literal[1]}()`)
  return problems
}

describe('the storage-name guard', () => {
  it('finds every module under src/ and the seven that persist something', () => {
    // A broken glob would make the guard pass vacuously.
    expect(Object.keys(SOURCES).length).toBeGreaterThan(100)
    const persisting = Object.keys(SOURCES)
      .filter((path) => TOUCHES_STORAGE.test(withoutComments(SOURCES[path])))
      .sort()
    expect(persisting).toEqual([
      '/src/lib/autosave.ts',
      '/src/lib/libraryView.ts',
      '/src/lib/panelLayout.ts',
      '/src/lib/plugins.ts',
      '/src/lib/savedStyles.ts',
      '/src/lib/settings.ts',
      '/src/lib/trackHeights.ts',
    ])
  })

  it('passes every module under src/', () => {
    const failures = Object.entries(SOURCES).flatMap(([path, source]) =>
      storageGuardProblems(source).map((problem) => `${path}: ${problem}`),
    )
    expect(failures).toEqual([])
  })

  it('flags a module that persists outside storageName', () => {
    expect(storageGuardProblems("const x = localStorage.getItem('x')")).toEqual([
      'touches browser storage without importing storageName',
      'passes a literal name to getItem()',
    ])
    expect(
      storageGuardProblems(
        "import { storageName } from './storageNames'\nstorage.setItem(`k-${id}`, v)",
      ),
    ).toEqual(['passes a literal name to setItem()'])
    expect(storageGuardProblems("indexedDB.open('db', 1)")).toHaveLength(2)
  })

  it('ignores storage mentioned only in comments', () => {
    expect(storageGuardProblems('// persisting to the browser’s localStorage\n/* indexedDB */')).toEqual([])
  })
})
