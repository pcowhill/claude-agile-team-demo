import './PreviewBar.css'

/**
 * The bar across the top of a branch preview (#1087, step 2 of the branch
 * previews the customer asked for in #1075 and approved in #1077): "Preview
 * of PR #N, not the live app", so a preview can never be mistaken for the
 * editor the customer works in.
 *
 * Rendered only in a preview build, which is a build made with
 * `VITE_PREVIEW_PR=<N>` (`src/lib/storageNames.ts`; `main.tsx` decides). It
 * sits above the app in `#root`'s column rather than over it, so it pushes
 * the app down by its own height and covers none of it, and the app still
 * fits the window because `.app` takes whatever `#root` has left
 * (index.css, App.css).
 */
export function PreviewBar({ pr }: { pr: number }) {
  return (
    <div className="preview-bar" role="note" aria-label="Preview build">
      Preview of PR #{pr}, not the live app
    </div>
  )
}
