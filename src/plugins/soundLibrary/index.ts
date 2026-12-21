import { libraryHeaderContributions } from '../../lib/libraryHeader'
import { SoundLibraryContent } from './SoundLibraryContent'

/**
 * The Sound library plugin (#861, from the customer's pick of idea 10 on
 * #856): a set of short sound effects and music beds, synthesised by the
 * team and released as CC0. Since #1304 they are the **Sounds** and
 * **Music** sections of the Media Library header's **Free media…**. **Add**
 * imports one as an ordinary audio clip, through the Media Library header
 * registry (`src/lib/libraryHeader.ts`). An added sound belongs to the
 * project, not to the plugin, so no project ever depends on it
 * (`projectUses` is omitted in the catalog).
 */

/** The contribution's id in the header registry. */
export const SOUND_LIBRARY_ITEM_ID = 'sound-library:sources'

/** Registers the sections; returns the undo (#197's contract). */
export function activate(): () => void {
  libraryHeaderContributions.register({
    id: SOUND_LIBRARY_ITEM_ID,
    name: 'Sound library',
    Content: SoundLibraryContent,
  })
  return () => libraryHeaderContributions.unregister(SOUND_LIBRARY_ITEM_ID)
}
