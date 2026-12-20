/**
 * The Chromium flag that takes away the File System Access pickers
 * (`showSaveFilePicker`, `showOpenFilePicker`, `showDirectoryPicker`) for
 * every spec (#1259).
 *
 * Headless Chromium has the pickers, but cannot show one: a call rejects at
 * once with the AbortError a user's Cancel gives ("The user aborted a
 * request", measured in about 12 ms on a session's Chromium for #1259). Since
 * #1259, **Export** in a browser with `showSaveFilePicker` opens the Save
 * window first, so every spec that exports would read that rejection as the
 * user closing the window and never export. Without the pickers, specs run
 * the download path, which is what they assert, as they did before #1259.
 *
 * A spec that tests a picker path stubs the function on `window` in an init
 * script (`e2e/export-save-window.spec.ts`, `e2e/save.spec.ts`), which works
 * with the flag on. The specs that already deleted `showSaveFilePicker` for
 * the project save's download path keep doing so harmlessly.
 *
 * `playwright.config.ts` passes it to the `chromium` project, and
 * `e2e/export-hidden-tab.spec.ts`, which launches its own Chromium, passes it
 * there too.
 */
export const NO_FILE_PICKERS_FLAG = '--disable-blink-features=FileSystemAccessLocal'
