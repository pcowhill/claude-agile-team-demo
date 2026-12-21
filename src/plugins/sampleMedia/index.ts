import { libraryHeaderContributions } from '../../lib/libraryHeader'
import { SampleMediaContent } from './SampleMediaContent'

/**
 * The Sample media plugin (#1305, from the design the customer approved on
 * #1301): sample clips and images drawn by the team in code and released
 * as CC0, so a brand-new project has something to edit. They are the
 * **Clips** and **Images** sections of the Media Library header's **Free
 * media…** (#1304). **Add** imports one as an ordinary library clip,
 * through the Media Library header registry (`src/lib/libraryHeader.ts`).
 * An added sample belongs to the project, not to the plugin, so no project
 * ever depends on it (`projectUses` is omitted in the catalog).
 */

/** The contribution's id in the header registry. */
export const SAMPLE_MEDIA_ITEM_ID = 'sample-media:sources'

/** Registers the sections; returns the undo (#197's contract). */
export function activate(): () => void {
  libraryHeaderContributions.register({
    id: SAMPLE_MEDIA_ITEM_ID,
    name: 'Sample media',
    Content: SampleMediaContent,
  })
  return () => libraryHeaderContributions.unregister(SAMPLE_MEDIA_ITEM_ID)
}
