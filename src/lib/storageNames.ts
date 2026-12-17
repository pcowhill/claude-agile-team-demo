/**
 * The one place a persisted browser-storage name is made (#1086, step 1 of
 * the branch previews the customer asked for in #1075 and approved in
 * #1077).
 *
 * Why it exists: every page under `pcowhill.github.io` shares one storage
 * origin. A preview of a PR, served at `/claude-agile-team-demo/preview/
 * pr-<N>/`, sees the same `localStorage` and IndexedDB as the live app at
 * `/claude-agile-team-demo/`, because paths do not separate origins. So the
 * isolation the customer asked for ("any test on a feature branch's preview
 * page does not impact my experience using the live deployed main page")
 * has to come from the names themselves:
 *
 * - a **live build** uses exactly the names it always has, so the
 *   customer's settings and autosave carry on untouched;
 * - a **preview build** for PR N prefixes every name with `preview-pr-N.`,
 *   so it cannot read or write the live app's data, and two previews
 *   cannot see each other's. The customer chose **Option 1, previews start
 *   fresh** (#1077): a preview never reads a live name, not even once to
 *   copy preferences.
 *
 * Which build this is comes from one build-time value, **`VITE_PREVIEW_PR`**,
 * the PR number as decimal digits. Vite inlines `import.meta.env.VITE_*`
 * at build time, so the deploy workflow that builds a preview (#1087) sets
 * it in the build step's environment, and nothing else needs to change.
 * Unset, empty, or anything but a positive integer means a live build: a
 * mistyped value fails toward today's names rather than toward a prefix
 * nobody chose.
 *
 * Every module that persists something names it through `storageName`, and
 * `storageNames.test.ts` holds a guard that fails when a module under
 * `src/` touches `localStorage`, `sessionStorage` or `indexedDB` without
 * importing this module, or passes a literal name to a storage call.
 */

/** The prefix a preview build puts before every live name. */
export function previewStoragePrefix(pr: number): string {
  return `preview-pr-${pr}.`
}

/**
 * The PR number a build-time value names, or `null` for a live build.
 * Only decimal digits naming a positive integer count; leading zeros are
 * refused too, so one PR has exactly one spelling and therefore one prefix.
 */
export function parsePreviewPr(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^[1-9][0-9]*$/.test(raw)) return null
  const pr = Number(raw)
  return Number.isSafeInteger(pr) ? pr : null
}

/** `liveName` as the build for `previewPr` stores it (`null`: live build). */
export function storageNameFor(liveName: string, previewPr: number | null): string {
  return previewPr === null ? liveName : previewStoragePrefix(previewPr) + liveName
}

/**
 * This build's PR number, or `null` in a live build. Read once, at module
 * load: the value is inlined at build time and cannot change while the page
 * runs.
 */
export const PREVIEW_PR: number | null = parsePreviewPr(import.meta.env.VITE_PREVIEW_PR)

/** The name this build stores `liveName` under. */
export function storageName(liveName: string): string {
  return storageNameFor(liveName, PREVIEW_PR)
}
