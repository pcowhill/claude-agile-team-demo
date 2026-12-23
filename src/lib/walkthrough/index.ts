import { AUDIO_WALKTHROUGHS } from './audio'
import { EDITING_VIDEO_WALKTHROUGHS } from './editingVideo'
import type { Walkthrough } from './engine'
import { EXPORT_WALKTHROUGHS } from './export'
import { GRAPHICAL_TIMELINE_WALKTHROUGHS } from './graphicalTimeline'
import { INSPECTOR_WALKTHROUGHS } from './inspector'
import { MEDIA_LIBRARY_WALKTHROUGHS } from './mediaLibrary'
import { PLUGINS_WALKTHROUGHS } from './plugins'
import { PREVIEW_AND_PLAYBACK_WALKTHROUGHS } from './previewAndPlayback'
import { PROJECTS_WALKTHROUGHS } from './projects'
import { SHAPES_AND_ANNOTATIONS_WALKTHROUGHS } from './shapesAndAnnotations'
import { TEXT_AND_SUBTITLES_WALKTHROUGHS } from './textAndSubtitles'
import { TIMELINE_LIST_WALKTHROUGHS } from './timelineList'
import { UNDO_REDO_WALKTHROUGHS } from './undoRedo'
import { VISUAL_EDITORS_WALKTHROUGHS } from './visualEditors'

/** Every walkthrough, a list per guide page (#1345). */
export const WALKTHROUGHS: readonly Walkthrough[] = [
  ...MEDIA_LIBRARY_WALKTHROUGHS,
  ...EDITING_VIDEO_WALKTHROUGHS,
  ...GRAPHICAL_TIMELINE_WALKTHROUGHS,
  ...TIMELINE_LIST_WALKTHROUGHS,
  ...INSPECTOR_WALKTHROUGHS,
  ...TEXT_AND_SUBTITLES_WALKTHROUGHS,
  ...SHAPES_AND_ANNOTATIONS_WALKTHROUGHS,
  ...AUDIO_WALKTHROUGHS,
  ...PREVIEW_AND_PLAYBACK_WALKTHROUGHS,
  ...VISUAL_EDITORS_WALKTHROUGHS,
  ...UNDO_REDO_WALKTHROUGHS,
  ...PROJECTS_WALKTHROUGHS,
  ...EXPORT_WALKTHROUGHS,
  ...PLUGINS_WALKTHROUGHS,
]

/** The walkthrough a guide heading starts, or undefined when it has none. */
export function walkthroughForHeading(section: string, anchor: string): Walkthrough | undefined {
  return WALKTHROUGHS.find((each) => each.guide.section === section && each.guide.anchor === anchor)
}

export function walkthroughById(id: string): Walkthrough | undefined {
  return WALKTHROUGHS.find((each) => each.id === id)
}
