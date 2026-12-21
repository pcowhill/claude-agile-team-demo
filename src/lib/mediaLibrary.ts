/**
 * What a library clip's media fundamentally is (#101). Deliberately generic
 * "audio", not "music": the same import path serves music, voice-overs and
 * sound effects (#100). Still images (#137) are the third kind — they carry
 * pixel dimensions instead of a duration.
 */
export type MediaKind = 'video' | 'audio' | 'image'

export interface LibraryClip {
  id: string
  /**
   * Display name — the original filename until the clip is renamed (#404),
   * e.g. "holiday.mp4". Shown everywhere the clip is named; sorted on.
   */
  name: string
  /**
   * The original filename, kept when a rename (#404) made `name` differ
   * from it, because references-only re-linking matches picked files by
   * filename (openProject.ts). Absent while the two are equal — the state
   * every clip starts in — so unrenamed clips are unchanged, in memory and
   * in project files. Read it through `clipFileName`.
   */
  fileName?: string
  /**
   * Duration in seconds. Finite and > 0 for video and audio; exactly 0 for
   * still images (#137), which have no intrinsic duration — how long an
   * image shows is decided when it is placed on the timeline, not here.
   */
  duration: number
  /** Object URL pointing at the imported file, usable as a media src. */
  url: string
  /** Whether this is a video, audio, or still-image clip (#101, #137). */
  kind: MediaKind
  /** Intrinsic pixel width, probed at import. Present for images (#137). */
  width?: number
  /** Intrinsic pixel height, probed at import. Present for images (#137). */
  height?: number
  /**
   * The filename of the video clip this audio clip was extracted from
   * (#154). Present only on extracted audio clips; project re-linking uses
   * it to let the original video file satisfy this clip (openProject.ts),
   * since an extracted clip has no file of its own on disk.
   */
  extractedFrom?: string
}

/**
 * The filename a clip's media came from: `fileName` when a rename set one,
 * else the display name, which is the filename until then (#404).
 */
export function clipFileName(clip: Pick<LibraryClip, 'name' | 'fileName'>): string {
  return clip.fileName ?? clip.name
}

export interface ImportFailure {
  id: string
  /** Filename of the file that could not be imported. */
  name: string
  reason: string
}

/**
 * A file still being read for import (#798): the library shows a
 * placeholder row for it until its probe settles. Transient UI state, held
 * by the app outside `MediaLibraryState`, so it never reaches a project file.
 */
export interface PendingImport {
  id: string
  /** The picked file's name, shown as "Importing <name>…". */
  name: string
}

export interface MediaLibraryState {
  clips: LibraryClip[]
  failures: ImportFailure[]
}

export const emptyLibrary: MediaLibraryState = { clips: [], failures: [] }

/** Keys the library can sort by (#123). */
export type ClipSortKey = 'name' | 'kind' | 'duration'
export type ClipSortDirection = 'asc' | 'desc'

/**
 * Per-key ascending comparators (#123). Name comparison is case-insensitive
 * and locale-aware with numeric collation ("clip2" before "clip10"). Kind
 * ascending puts videos first — the primary medium here; the sequence is
 * built from them — with audio following and images (#137) last. Duration
 * ascending puts images first: their stored duration is 0, so "shortest
 * first" deterministically groups the media that has no length at all ahead
 * of everything that does. Every comparator returns 0 for ties so the
 * stable sort below preserves their existing relative order.
 */
const KIND_SORT_RANK: Record<MediaKind, number> = { video: 0, audio: 1, image: 2 }

const CLIP_COMPARATORS: Record<ClipSortKey, (a: LibraryClip, b: LibraryClip) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }),
  kind: (a, b) => KIND_SORT_RANK[a.kind] - KIND_SORT_RANK[b.kind],
  duration: (a, b) => a.duration - b.duration,
}

/**
 * Stably reorders clips by one key (#123). The customer's carry-over
 * semantics ("sort by name, then by type — each type group stays
 * alphabetical") are exactly a stable sort applied to the current order:
 * ties keep their existing relative positions, so the list itself carries
 * the history of previous sorts. Descending flips the comparator — never
 * the array — so ties keep their order in both directions.
 */
export function sortClips(
  clips: LibraryClip[],
  key: ClipSortKey,
  direction: ClipSortDirection,
): LibraryClip[] {
  const compare = CLIP_COMPARATORS[key]
  const sign = direction === 'desc' ? -1 : 1
  return [...clips].sort((a, b) => sign * compare(a, b))
}

export type MediaLibraryAction =
  | {
      /**
       * Wholesale replacement, for opening a project or starting a new one
       * (#77). Stores the action's `clips` array by reference (what the
       * unsaved-changes tracking compares, #76) and clears transient
       * failures, which belong to the session being left behind.
       */
      type: 'library-replaced'
      clips: LibraryClip[]
    }
  | { type: 'clip-added'; clip: LibraryClip }
  | { type: 'clip-removed'; id: string }
  | {
      /**
       * A whole library selection removed in one step (#293) — the batch
       * counterpart of `clip-removed`, dispatched alongside the timeline's
       * `entries-removed-for-clips` so the pair is one event.
       */
      type: 'clips-removed'
      ids: readonly string[]
    }
  | {
      /**
       * Reorders the stored clip list (#123) — the same order every consumer
       * sees: the rendered library, the timeline Add buttons, and saved
       * project files.
       */
      type: 'clips-sorted'
      key: ClipSortKey
      direction: ClipSortDirection
    }
  | {
      /**
       * Renames one clip (#404, from feedback #398): the whitespace-trimmed
       * display name replaces `name`, and the original filename moves into
       * `fileName` so re-linking still finds the file. Renaming back to the
       * filename drops `fileName` again, so the clip returns to its
       * unrenamed shape byte for byte. An empty result, an unknown id or
       * the name already held is a same-reference no-op (#76 compares
       * references to decide "unsaved changes"). Placed timeline elements
       * keep their own names — each copied at placement — by design.
       */
      type: 'clip-renamed'
      id: string
      name: string
    }
  | { type: 'import-failed'; failure: ImportFailure }
  | { type: 'failures-dismissed' }

export function mediaLibraryReducer(
  state: MediaLibraryState,
  action: MediaLibraryAction,
): MediaLibraryState {
  switch (action.type) {
    case 'library-replaced':
      return { clips: action.clips, failures: [] }
    case 'clip-added':
      return { ...state, clips: [...state.clips, action.clip] }
    case 'clip-removed':
      return { ...state, clips: state.clips.filter((clip) => clip.id !== action.id) }
    case 'clips-removed': {
      if (action.ids.length === 0) return state
      const removed = new Set(action.ids)
      const clips = state.clips.filter((clip) => !removed.has(clip.id))
      // Same reference when nothing matched, so a removal of ids the library
      // no longer holds cannot mark the project dirty (#76 compares
      // references) — the same discipline `clips-sorted` follows.
      return clips.length === state.clips.length ? state : { ...state, clips }
    }
    case 'clips-sorted': {
      const sorted = sortClips(state.clips, action.key, action.direction)
      // An order-preserving sort returns the same state reference so it
      // cannot mark the project dirty (#76 compares references).
      return sorted.every((clip, index) => clip === state.clips[index])
        ? state
        : { ...state, clips: sorted }
    }
    case 'clip-renamed': {
      const name = action.name.trim()
      if (name === '') return state
      const index = state.clips.findIndex((clip) => clip.id === action.id)
      if (index === -1 || state.clips[index].name === name) return state
      const clip = state.clips[index]
      const fileName = clipFileName(clip)
      const { fileName: _previous, ...rest } = clip
      const renamed: LibraryClip = name === fileName ? { ...rest, name } : { ...rest, name, fileName }
      const clips = [...state.clips]
      clips[index] = renamed
      return { ...state, clips }
    }
    case 'import-failed':
      return { ...state, failures: [...state.failures, action.failure] }
    case 'failures-dismissed':
      return { ...state, failures: [] }
  }
}

/**
 * A clip's length as the media library's list and cards show it (#885):
 * `formatDuration`, except that a clip shorter than a second shows tenths
 * of a second, `0.1s` to `0.9s`. Whole seconds read a 0.128 s sound effect
 * as `0:00`, an empty or broken clip, and a 0.6 s one as `0:01`. The tenths
 * are rounded and held between 1 and 9, so a clip never reads as zero or as
 * a second it does not reach.
 *
 * The form is chosen for the row's width. A library row keeps its actions
 * on its one line only while everything fits, and at the default 1280px a
 * row whose name has shrunk to its floor has no width to spare: `0:00.9`
 * (50px at the row's font in Chromium) moved such rows' buttons onto a
 * second line, where `0.9s` (33.5px) is narrower than the `0:01` (35.4px)
 * it replaces. The Sound library's rows in Free media… show `0.1 s`, a space the row
 * cannot afford.
 *
 * Only the library's length column uses this. `formatDuration` also draws
 * the preview's `0:12 / 1:05`, timeline lengths and marked ranges, which
 * #885 did not ask to change, and #848 keeps those minute readouts apart
 * from the Time fields setting.
 */
export function formatClipLength(seconds: number): string {
  if (Number.isFinite(seconds) && seconds > 0 && seconds < 1) {
    return `0.${Math.min(9, Math.max(1, Math.round(seconds * 10)))}s`
  }
  return formatDuration(seconds)
}

/** Formats a duration in seconds as m:ss or h:mm:ss, e.g. 7.4 → "0:07". */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '–:––'
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mmss = `${m}:${String(s).padStart(2, '0')}`
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : mmss
}
