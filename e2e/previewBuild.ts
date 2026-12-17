/**
 * The branch-preview build the e2e suite serves beside the live one (#1087).
 *
 * `playwright.config.ts` starts a second dev server, made the way the deploy
 * makes a preview: `VITE_PREVIEW_PR` set to a PR number and `base` set to
 * that PR's preview path. `e2e/preview-bar.spec.ts` loads it by this URL.
 * The number is arbitrary; nothing ties it to a real PR.
 *
 * It is a different port from the live server, so in these tests the two
 * are different origins and share no storage whatever their names. On
 * GitHub Pages they are one origin, which is why the names differ
 * (`src/lib/storageNames.ts`); the spec checks the names, not the
 * separation the port gives it for free.
 */
export const PREVIEW_PR = 123
export const PREVIEW_PORT = 4174
export const PREVIEW_BASE = `/claude-agile-team-demo/preview/pr-${PREVIEW_PR}/`
export const PREVIEW_URL = `http://localhost:${PREVIEW_PORT}${PREVIEW_BASE}`
