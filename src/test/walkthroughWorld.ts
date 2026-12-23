import type { PanelId } from '../lib/panelLayout'
import { DEFAULT_TEXT } from '../lib/textOverlay'
import type { AudioTrack, TimelineEntry, TimelineState, VideoOverlay, ZoomEffect } from '../lib/timeline'
import type { currentStep, WalkthroughTarget, WalkthroughWorld } from '../lib/walkthrough/engine'

/**
 * The worlds the walkthrough unit tests (`src/lib/walkthrough/*.test.ts`)
 * read their steps against: a project, the panels and the page, built by
 * hand.
 */

export const entry = (overrides: Partial<TimelineEntry> & { id: string }): TimelineEntry => ({
  clipId: 'clip-a',
  name: 'clip.webm',
  duration: 10,
  url: 'blob:clip-a',
  inPoint: 0,
  outPoint: 10,
  ...overrides,
})

export const zoom = (id: string, entryId: string): ZoomEffect => ({
  id,
  entryId,
  start: 0,
  rampIn: 0.5,
  hold: 1,
  rampOut: 0.5,
  scale: 2,
  centerX: 0.5,
  centerY: 0.5,
})

const ALL_PANELS: readonly PanelId[] = ['library', 'preview', 'tracks', 'timeline', 'inspector', 'guide']

/** A world with every panel showing and nothing in the page but `present`. */
export function world(overrides: Partial<WalkthroughWorld> & { page?: readonly string[] } = {}): WalkthroughWorld {
  const { page = [], ...rest } = overrides
  return {
    timeline: { entries: [] },
    library: [],
    selection: null,
    selections: rest.selection == null ? [] : [rest.selection],
    panelOpen: (id) => ALL_PANELS.includes(id),
    panelShowing: (id) => ALL_PANELS.includes(id),
    present: (target: WalkthroughTarget) => page.some((selector) => target.selector.startsWith(selector)),
    acknowledged: new Set(),
    remembered: new Set(),
    pluginOn: () => false,
    playhead: 0,
    ...rest,
  }
}

/** `present` by exact selector, for checks whose selectors share a prefix. */
export const exactly = (page: readonly string[]) => (target: WalkthroughTarget) => page.includes(target.selector)

export const EFFECTS_OPEN = 'section.inspector [role="group"][aria-label="Effects"] > .timeline-picture-summary > .timeline-disclosure[aria-expanded="true"]'
export const ZOOM_MENU = '[role="menu"][aria-label="+ Effect on clip.webm at position 1"]'

/** A clip on the timeline, selected, its Effects group open. */
export const selectedClip = (timeline: Partial<TimelineState> = {}): Partial<WalkthroughWorld> & { page: string[] } => ({
  timeline: { entries: [entry({ id: 'e1' })], ...timeline },
  library: [{ kind: 'video', name: 'clip.webm' }],
  selection: { kind: 'entry', id: 'e1' },
  page: [EFFECTS_OPEN],
})

/** A clip cut in two at 4 s, as the razor leaves it. */
export const halves = [entry({ id: 'a', outPoint: 4 }), entry({ id: 'b', inPoint: 4 })]

/** The Timeline List panel. */
export const LIST = 'section[aria-label="Timeline List"]'

/** A project with these entries and transitions, the sample clip in the library. */
export const clipProject = (
  timeline: Partial<TimelineState>,
  page: readonly string[] = [],
  acknowledged: readonly string[] = [],
): WalkthroughWorld =>
  world({
    timeline: { entries: [], ...timeline },
    library: [{ kind: 'video', name: 'clip.webm' }],
    present: exactly(page),
    acknowledged: new Set(acknowledged),
  })

const text = (id: string) => ({ ...DEFAULT_TEXT, id })
/** A project with a clip on the sequence, so the picture opening is done, and these text overlays. */
export const textProject = (texts: readonly string[], page: readonly string[] = [], acknowledged: readonly string[] = []): WalkthroughWorld =>
  world({ timeline: { entries: [entry({ id: 'e1' })], texts: texts.map(text) }, present: exactly(page), acknowledged: new Set(acknowledged) })

export const track = (id: string, duck?: boolean): AudioTrack => ({
  id,
  clipId: 'sound-a',
  name: 'Horizon.webm',
  duration: 30,
  url: 'blob:sound-a',
  offset: 0,
  inPoint: 0,
  outPoint: 30,
  ...(duck === undefined ? {} : { duck }),
})
/** An overlay of the sample clip, in the bottom right corner. */
export const overlay = (over: Partial<VideoOverlay> & { id: string }): VideoOverlay => ({
  clipId: 'clip-a',
  name: 'clip.webm',
  duration: 10,
  url: 'blob:clip-a',
  offset: 0,
  inPoint: 0,
  outPoint: 10,
  x: 0.6,
  y: 0.6,
  width: 0.35,
  height: 0.35,
  ...over,
})
export const VIDEO = { kind: 'video' as const, name: 'clip.webm' }
export const SOUND = { kind: 'audio' as const, name: 'Horizon.webm' }
/**
 * A clip on the sequence, so the Clip opening is done, with these
 * tracks and library sounds; `present` by exact selector.
 */
export const soundProject = (
  over: { tracks?: readonly AudioTrack[]; sounds?: number; page?: readonly string[]; acknowledged?: readonly string[] } & Partial<
    Pick<WalkthroughWorld, 'pluginOn'>
  > = {},
): WalkthroughWorld => {
  const { tracks = [], sounds = 0, page = [], acknowledged = [], ...rest } = over
  return world({
    timeline: { entries: [entry({ id: 'e1' })], audioTracks: [...tracks] },
    library: [VIDEO, ...Array.from({ length: sounds }, () => SOUND)],
    present: exactly(page),
    acknowledged: new Set(acknowledged),
    ...rest,
  })
}

export const shownId = (step: ReturnType<typeof currentStep>): string => (step.kind === 'finish' ? 'finish' : step.step.id)
