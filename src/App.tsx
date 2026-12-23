import { Suspense, cloneElement, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import type { DragEvent } from 'react'
import wordmark from './assets/header-wordmark.svg'
import { MediaLibrary } from './components/MediaLibrary'
import { PreviewPlayer } from './components/PreviewPlayer'
import { ProjectControls } from './components/ProjectControls'
import { ProjectTitle } from './components/ProjectTitle'
import { ShortcutHelpDialog } from './components/ShortcutHelpDialog'
import { Timeline } from './components/Timeline'
import { TrackTimeline } from './components/TrackTimeline'
import { openAutosaveStore } from './lib/autosave'
import { blockDropAction } from './lib/blockDrag'
import { mediaDropAction } from './lib/libraryDrop'
import type { MediaDrop } from './lib/libraryDrop'
import { clampToSequence, createPlayheadStore } from './lib/playheadStore'
import { anchorOf, selectionExists } from './lib/selection'
import { playheadSplitAt } from './lib/playheadSplit'
import type { PlayheadSplit } from './lib/playheadSplit'
import type { Selection, Selections } from './lib/selection'
import type { AutosaveStore } from './lib/autosave'
import { extractAudioClip } from './lib/extractAudio'
import { FREEZE_STILL_DURATION, freezeFrameClip, freezeTargetAt } from './lib/freezeFrame'
import { markedExportRange } from './lib/exportVideo'
import type { FreezeTarget } from './lib/freezeFrame'
import type { SourceDimensions } from './lib/frameSize'
import { emptyLibrary, mediaLibraryReducer } from './lib/mediaLibrary'
import type { LibraryClip, PendingImport } from './lib/mediaLibrary'
import type { AudioTrack, TimelineEntry } from './lib/timeline'
import { placeElementsAt } from './lib/addMenu'
import {
  audioTrackFromClip,
  emptyTimeline,
  entryFromClip,
  gapEntry,
  slateEntry,
  imageOverlayFromClip,
  REPEAT_TO_END_MAX_COPIES,
  totalDuration,
  videoOverlayFromClip,
} from './lib/timeline'
import { defaultShapeGroup } from './lib/shapes'
import { emptyTimelineHistory, targetEditsText, timelineHistoryReducer } from './lib/history'
import { modalDialogOpen, targetClaimsKeys, transportActionForKey } from './lib/transport'
import { DEFAULT_TEXT } from './lib/textOverlay'
import { parseSrt, subtitleOverlaySpec } from './lib/srt'
import {
  closePanel,
  defaultArrangement,
  isPanelOpen,
  isPanelShowing,
  layoutChangeToStore,
  loadPanelLayout,
  loadPanelTabs,
  NARROW_WINDOW_PX,
  PANEL_IDS,
  PANEL_TITLES,
  savePanelLayout,
  savePanelTabs,
  showPanel,
  WORKSPACES,
  workspaceArrangement,
} from './lib/panelLayout'
import type { PanelArrangement, PanelId, PanelLayoutStorage, PanelNode } from './lib/panelLayout'
import { PanelLayout } from './components/PanelLayout'
import type { MenuItem } from './components/Menu'
import { loadLibraryView, saveLibraryView } from './lib/libraryView'
import type { LibraryView } from './lib/libraryView'
import { loadSettings, saveSettings } from './lib/settings'
import { loadSavedStyles, removeStyle, renameStyle, saveStyle } from './lib/savedStyles'
import type { ChangeStyleResult, SavedStyle } from './lib/savedStyles'
import { levelsForClip } from './lib/audioPeaks'
import type { ClipLevels } from './lib/audioLevels'
import { levelElements, matchReport, planMatchLevels } from './lib/matchLevels'
import type { AppSettings } from './lib/settings'
import { TimeFormatContext } from './components/timeFormatContext'
import { guideConstants } from './lib/guide/constants'
import { useGuideLocation } from './lib/guide/useGuideLocation'
import { probeMediaFile } from './lib/probeMedia'
import { tabTitle } from './lib/projectTitle'
import type { SavePort } from './lib/saveProject'
import { Walkthrough } from './components/Walkthrough'
import { walkthroughById } from './lib/walkthrough'
import './App.css'

/**
 * The user guide panel (#478) is a lazy chunk — the compiled guide, its
 * search and its renderer download the first time it opens, so the editor's
 * entry bundle does not grow (the plugins' discipline, ADR 0003; checked by
 * `npm run check:bundle`).
 */
const UserGuide = lazy(() => import('./guide/UserGuide'))

interface AppProps {
  /** Injectable for tests (jsdom can probe no real media and show no picker). */
  probeMedia?: typeof probeMediaFile
  savePort?: SavePort
  /**
   * The per-browser preference store; defaults to localStorage (#128).
   * Shared by every preference that is not project content — the panel
   * layout (#1103), the media library's view (#311) and the settings
   * dialog's values (#286) — each under its own key. One prop because the
   * three want the same `Storage` slice, and injecting once isolates the lot
   * in a test.
   */
  layoutStorage?: PanelLayoutStorage
}

const NARROW_QUERY = `(max-width: ${NARROW_WINDOW_PX}px)`

/**
 * Whether the window is at or under `NARROW_WINDOW_PX` wide (#1103), kept
 * current as it is resized. False where the browser cannot say (jsdom has
 * no `matchMedia`).
 */
function useNarrowWindow(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => {}
      const query = window.matchMedia(NARROW_QUERY)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches,
  )
}

function App({ probeMedia = probeMediaFile, savePort, layoutStorage }: AppProps) {
  const [library, dispatch] = useReducer(mediaLibraryReducer, emptyLibrary)
  // Timeline edits run through the undo/redo history (#189); the rendered
  // timeline is the history's present, and existing dispatch call sites are
  // unchanged because timeline actions pass straight through the wrapper.
  const [history, dispatchTimeline] = useReducer(timelineHistoryReducer, emptyTimelineHistory)
  const timeline = history.present
  // The browser tab shows the project's title (#1260, from the customer's
  // #1249, approved as the design's Question 2a on #1252): *Hawaii Vacation
  // 2025 — Browser Video Editor*, or the page's own title while untitled.
  // The page's title is read once, at the first run, rather than written
  // here, so a host page that embeds the editor (#651) keeps its own name
  // after the dash. The title follows every change to `timeline.title`:
  // a rename, Undo and Redo, Open Project…, Restore and New Project all
  // replace the timeline.
  const pageTitleRef = useRef<string | null>(null)
  useEffect(() => {
    pageTitleRef.current ??= document.title
    document.title = tabTitle(timeline.title, pageTitleRef.current)
  }, [timeline.title])
  useEffect(
    () => () => {
      if (pageTitleRef.current !== null) document.title = pageTitleRef.current
    },
    [],
  )
  const [isDragTarget, setIsDragTarget] = useState(false)
  // The editor's panels and their sizes (#1103, from the customer's #1102).
  // They replace the preview's View ▾ layouts (#128, #667): dragging a
  // divider is how the preview gets bigger now. Remembered per browser
  // across page loads once a divider has moved; until then — and with a
  // malformed or blocked store — the default arrangement for the window's
  // width shows, stacked on a narrow window and following the window as it
  // crosses that width. Closing a panel, reopening it and resetting the
  // layout come from the tabs' ✕ and View ▾ (#1104); the open panels are
  // remembered with the sizes. Dragging a tab docks or stacks its panel,
  // and the arrangement — stacks and which tab shows — is remembered too
  // (#1105).
  const [storedPanelLayout, setStoredPanelLayout] = useState<PanelArrangement | null>(() =>
    loadPanelLayout(layoutStorage),
  )
  // While nothing is stored, the tabs brought to the front of the default's
  // stacks (#1143): kept apart from the layout, so choosing a tab does not
  // pin the default of the moment at every width (`layoutChangeToStore`).
  const [panelTabs, setPanelTabs] = useState<PanelId[] | null>(() => loadPanelTabs(layoutStorage))
  const narrowWindow = useNarrowWindow()
  // Help (#478): the user guide's place is the URL hash (useGuideLocation),
  // opened from Help ▾, F1 or a `#guide/…` link. Since #1106 the guide is
  // one of the panels, and the hash still says whether it is open: the
  // arrangement shown is the stored one with the guide opened or closed to
  // match. Where it goes and how big it is are the arrangement's, so they
  // persist with the layout once anything is stored; until then it opens
  // where `openPanel` puts a panel the default does not hold.
  const guide = useGuideLocation()
  const guideOpen = guide.location !== null
  const panelArrangement = useMemo(() => {
    const base = storedPanelLayout ?? defaultArrangement(narrowWindow, panelTabs ?? [])
    if (guideOpen === isPanelOpen(base, 'guide')) return base
    return guideOpen ? showPanel(base, 'guide', narrowWindow, window.innerWidth) : closePanel(base, 'guide')
  }, [storedPanelLayout, panelTabs, narrowWindow, guideOpen])
  const storePanelArrangement = useCallback(
    (next: PanelArrangement | null) => {
      setStoredPanelLayout(next)
      setPanelTabs(null)
      savePanelLayout(next, layoutStorage)
    },
    [layoutStorage],
  )
  // Opening or closing the guide while nothing is stored stores nothing
  // either: the arrangement shown is derived from the default and the hash
  // (above), so it already opens and closes the guide, and the layout keeps
  // following the window across NARROW_WINDOW_PX until a divider or a panel
  // moves (#1103). Storing here would pin a fresh profile's desktop
  // arrangement, the guide's column included, at every width from the first
  // F1 on.
  // Choosing a tab then stores only the tab choice, for the same reason (#1143).
  const guideIsDerived = storedPanelLayout === null
  // A change to the arrangement shown, from a divider, a tab or View ▾:
  // stored whole, or, while nothing is stored and only a tab came to the
  // front, as the tab choice.
  const changePanelArrangement = useCallback(
    (next: PanelArrangement) => {
      const change = layoutChangeToStore(guideIsDerived, panelArrangement, next)
      if (change.kind === 'arrangement') return storePanelArrangement(change.arrangement)
      setPanelTabs(change.front)
      savePanelTabs(change.front, layoutStorage)
    },
    [guideIsDerived, panelArrangement, storePanelArrangement, layoutStorage],
  )
  const handleSetPanelLayout = (root: PanelNode) => changePanelArrangement({ ...panelArrangement, root })
  // Closing the guide's panel, from its tab's ✕, its ≡ menu or View ▾, is
  // closing the guide: the hash loses its `#guide/…` (#1106).
  const closeGuide = guide.close
  const handleClosePanel = useCallback(
    (id: PanelId) => {
      if (id !== 'guide' || !guideIsDerived) storePanelArrangement(closePanel(panelArrangement, id))
      if (id === 'guide') closeGuide()
    },
    [panelArrangement, storePanelArrangement, closeGuide, guideIsDerived],
  )
  // Opens a closed panel, or brings a stacked one's tab to the front
  // (#1105). For the guide it also opens the guide where it was last read.
  const openGuideAtLastPlace = guide.open
  const handleOpenPanel = useCallback(
    (id: PanelId) => {
      if (id !== 'guide' || !guideIsDerived) {
        const next = showPanel(panelArrangement, id, narrowWindow, window.innerWidth)
        if (next !== panelArrangement) changePanelArrangement(next)
      }
      if (id === 'guide') openGuideAtLastPlace()
    },
    [panelArrangement, narrowWindow, changePanelArrangement, openGuideAtLastPlace, guideIsDerived],
  )
  const openGuide = useCallback(() => handleOpenPanel('guide'), [handleOpenPanel])
  // A `#guide/…` link, or Back or Forward, landing while the guide is
  // stacked behind another panel brings its tab to the front, as Help ▾
  // and F1 do (#1106). Only when the place changes: choosing another tab
  // afterwards is left alone.
  const guideLocation = guide.location
  const panelArrangementRef = useRef(panelArrangement)
  panelArrangementRef.current = panelArrangement
  useEffect(() => {
    if (guideLocation === null) return
    const current = panelArrangementRef.current
    if (isPanelShowing(current, 'guide')) return
    storePanelArrangement(showPanel(current, 'guide'))
  }, [guideLocation, storePanelArrangement])
  const previewOpen = isPanelOpen(panelArrangement, 'preview')
  // View ▾ (#1104): one item per panel, checked while it is open, and Reset
  // panel layout, which forgets the stored layout so the next render is a
  // fresh profile's — the default for the window's width, following it
  // across 700px again until a divider moves. A stacked panel whose tab is
  // behind another is open, so checked; choosing it brings its tab to the
  // front rather than closing it (#1105).
  const viewItems: MenuItem[] = [
    ...PANEL_IDS.map(
      (id): MenuItem => ({
        kind: 'checkbox',
        label: PANEL_TITLES[id],
        checked: isPanelOpen(panelArrangement, id),
        onChange: (checked) =>
          checked || !isPanelShowing(panelArrangement, id) ? handleOpenPanel(id) : handleClosePanel(id),
      }),
    ),
    { kind: 'separator' },
    // Workspaces (#1143): a preset replaces the arrangement and is stored
    // like any other, so the user changes it from there as usual. Not a
    // project edit, so nothing goes on the undo history.
    {
      kind: 'submenu',
      label: 'Workspace',
      items: WORKSPACES.map(
        (workspace): MenuItem => ({
          kind: 'action',
          label: workspace.label,
          onSelect: () =>
            storePanelArrangement(workspaceArrangement(workspace, panelArrangement, narrowWindow, window.innerWidth)),
        }),
      ),
    },
    { kind: 'action', label: 'Reset panel layout', onSelect: () => storePanelArrangement(null) },
  ]
  // Which layout the media library's clip list is in (#311). A view
  // preference, not project content: it lives here beside the panel
  // layout, persists in the same per-browser store under its own
  // key, and never reaches a project file or the autosave snapshot.
  const [libraryView, setLibraryView] = useState<LibraryView>(() =>
    loadLibraryView(layoutStorage),
  )
  const handleSetLibraryView = useCallback(
    (next: LibraryView) => {
      setLibraryView(next)
      saveLibraryView(next, layoutStorage)
    },
    [layoutStorage],
  )
  // Per-device preferences (#286, from customer feedback #281): read once at
  // mount, written through on every change so a reload finds them, and
  // applied from this state so a change takes effect immediately — the four
  // consumers below read these values, not the constants they default to.
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings(layoutStorage))
  const handleSetSettings = useCallback(
    (next: AppSettings) => {
      setSettings(next)
      saveSettings(next, layoutStorage)
    },
    [layoutStorage],
  )

  // Saved styles (#1426), per browser like the settings. Storing one reads
  // back what the browser then holds, another tab's included.
  const [savedStyles, setSavedStyles] = useState(() => loadSavedStyles(layoutStorage))
  const storeStyle = useCallback(
    (style: SavedStyle, replace: boolean) => {
      const result = saveStyle(style, replace, layoutStorage)
      setSavedStyles(loadSavedStyles(layoutStorage))
      return result
    },
    [layoutStorage],
  )
  // Settings › Saved styles (#1427) changes the same list.
  const changeStyles = useMemo(() => {
    const andReload = (result: ChangeStyleResult) => {
      setSavedStyles(loadSavedStyles(layoutStorage))
      return result
    }
    return {
      rename: (name: string, to: string) => andReload(renameStyle(name, to, layoutStorage)),
      remove: (name: string) => andReload(removeStyle(name, layoutStorage)),
    }
  }, [layoutStorage])
  // dragenter/dragleave fire for every child element crossed; only the
  // outermost balance matters.
  const dragDepth = useRef(0)

  // Crash-safe autosave (#194): the IndexedDB snapshot store, opened once.
  // An environment without usable IndexedDB leaves it null — autosave is
  // simply off, never an editing failure.
  const [autosaveStore, setAutosaveStore] = useState<AutosaveStore | null>(null)
  useEffect(() => {
    let canceled = false
    openAutosaveStore().then(
      (store) => {
        if (!canceled) setAutosaveStore(store)
      },
      () => {},
    )
    return () => {
      canceled = true
    }
  }, [])

  // What the last save wrote (or the startup state). The project is dirty
  // exactly when the saveable state has moved past it — reference equality
  // suffices because both reducers return the same reference for no-op
  // actions, and `failures` (transient, never saved) lives outside `clips`.
  const [savedState, setSavedState] = useState<{
    clips: LibraryClip[]
    timeline: typeof timeline
  }>({ clips: emptyLibrary.clips, timeline: emptyTimeline })
  const dirty = library.clips !== savedState.clips || timeline !== savedState.timeline

  // Files still being read (#798): one placeholder row each in the
  // library, from the moment they are picked until their probe settles.
  // Held here rather than in the library model, so a placeholder can never
  // mark the project dirty or reach a project file or the autosave.
  const [importing, setImporting] = useState<PendingImport[]>([])
  // Ids whose Cancel was pressed. A cancelled file that has not started is
  // skipped; one whose probe is in flight has its late result discarded
  // and its object URL revoked, since the probe takes no abort signal.
  const cancelledImports = useRef(new Set<string>())

  const cancelImport = useCallback((id: string) => {
    cancelledImports.current.add(id)
    setImporting((pending) => pending.filter((entry) => entry.id !== id))
  }, [])

  const importFiles = useCallback(async (files: File[]) => {
    const entries = files.map((file) => ({ id: crypto.randomUUID(), name: file.name, file }))
    // Every picked file shows at once, so a long batch is visible from the
    // first moment, not one row at a time.
    setImporting((pending) => [...pending, ...entries.map(({ id, name }) => ({ id, name }))])
    const settle = (id: string) => {
      cancelledImports.current.delete(id)
      setImporting((pending) => pending.filter((entry) => entry.id !== id))
    }
    // Sequential so clips appear in the order the user picked them.
    for (const { id, file } of entries) {
      if (cancelledImports.current.has(id)) {
        settle(id)
        continue
      }
      try {
        const { duration, url, kind, width, height } = await probeMedia(file)
        if (cancelledImports.current.has(id)) {
          // Cancelled while reading: nothing reaches the project, and the
          // object URL the probe handed over is released here.
          URL.revokeObjectURL(url)
          continue
        }
        dispatch({
          type: 'clip-added',
          // Dimensions are probed for images (#137); the spreads keep other
          // kinds' clip objects shaped exactly as they always were.
          clip: {
            id: crypto.randomUUID(),
            name: file.name,
            duration,
            url,
            kind,
            ...(width === undefined ? {} : { width }),
            ...(height === undefined ? {} : { height }),
          },
        })
      } catch (error) {
        // A cancelled file's failure is not reported: the user already
        // chose not to import it.
        if (cancelledImports.current.has(id)) continue
        dispatch({
          type: 'import-failed',
          failure: {
            id: crypto.randomUUID(),
            name: file.name,
            reason: error instanceof Error ? error.message : `Could not import "${file.name}".`,
          },
        })
      } finally {
        settle(id)
      }
    }
  }, [probeMedia])

  const handleImportFiles = useCallback(
    (files: File[]) => {
      void importFiles(files)
    },
    [importFiles],
  )

  // A screen + camera take (#388): both captures land as ordinary library
  // clips, and when both probe as video they arrive placed — the screen
  // appended to the sequence, the camera as an overlay starting with it —
  // through one timeline action, so the arrival is one undo step. A capture
  // whose probe fails costs only itself: the other clip still lands (a
  // recorded take is never discarded over its partner's import), the
  // failure lists like any failed import, and the placement is skipped.
  const importRecordedPair = useCallback(
    async ({ screen, camera }: { screen: File; camera: File }) => {
      const probed = await Promise.allSettled([probeMedia(screen), probeMedia(camera)])
      const clips = probed.map((result, index) => {
        const file = index === 0 ? screen : camera
        if (result.status === 'rejected') {
          dispatch({
            type: 'import-failed',
            failure: {
              id: crypto.randomUUID(),
              name: file.name,
              reason:
                result.reason instanceof Error
                  ? result.reason.message
                  : `Could not import "${file.name}".`,
            },
          })
          return null
        }
        const { duration, url, kind } = result.value
        const clip: LibraryClip = { id: crypto.randomUUID(), name: file.name, duration, url, kind }
        dispatch({ type: 'clip-added', clip })
        return clip
      })
      const [screenClip, cameraClip] = clips
      if (
        screenClip === null ||
        cameraClip === null ||
        screenClip.kind !== 'video' ||
        cameraClip.kind !== 'video'
      ) {
        return
      }
      dispatchTimeline({
        type: 'recording-pair-placed',
        entry: entryFromClip(screenClip, crypto.randomUUID()),
        // The reducer pins the overlay's offset to the appended entry's
        // start; the constructor's default rect is the corner bubble.
        overlay: videoOverlayFromClip(cameraClip, crypto.randomUUID()),
      })
    },
    [probeMedia],
  )

  const handleRecordedPair = useCallback(
    (files: { screen: File; camera: File }) => {
      void importRecordedPair(files)
    },
    [importRecordedPair],
  )

  // Subtitle import (#249): parse the .srt, land every cue as one batched
  // timeline action (a single undo step), and report skipped blocks — or a
  // file with no usable cues at all — in the library's dismissible failure
  // list, exactly like a failed media import.
  // New cues take the project's default subtitle style (#250) — read via a
  // ref so the stable callback always sees the current default.
  const subtitleStyleRef = useRef(timeline.subtitleStyle)
  subtitleStyleRef.current = timeline.subtitleStyle
  const importSubtitles = useCallback(async (file: File) => {
    const reportFailure = (reason: string) =>
      dispatch({
        type: 'import-failed',
        failure: { id: crypto.randomUUID(), name: file.name, reason },
      })
    let parsed: ReturnType<typeof parseSrt>
    try {
      parsed = parseSrt(await file.text())
    } catch {
      reportFailure(`Could not read "${file.name}".`)
      return
    }
    const { cues, skipped } = parsed
    if (cues.length === 0) {
      reportFailure(`No subtitle cues found in "${file.name}".`)
      return
    }
    dispatchTimeline({
      type: 'texts-added',
      texts: cues.map((cue) => ({
        ...subtitleOverlaySpec(cue, subtitleStyleRef.current),
        id: crypto.randomUUID(),
      })),
    })
    if (skipped.length > 0) {
      // The cues that did parse are in; the diagnostic names what was not.
      const details = skipped
        .slice(0, 3)
        .map(({ block, reason }) => `block ${block} ${reason}`)
        .join('; ')
      const more = skipped.length > 3 ? `; and ${skipped.length - 3} more` : ''
      reportFailure(
        `Imported ${cues.length} subtitle${cues.length === 1 ? '' : 's'} from "${file.name}" but skipped ${skipped.length} cue block${skipped.length === 1 ? '' : 's'}: ${details}${more}.`,
      )
    }
  }, [])

  const handleImportSubtitles = useCallback(
    (file: File) => {
      void importSubtitles(file)
    },
    [importSubtitles],
  )

  // Match levels (#691): measure every element with sound — each clip
  // decoded once, shared with its waveform and with every later run — and
  // set the Volumes in one action, so one Undo restores them all. The
  // elements and the target are read when the button is pressed; an
  // element removed while its clip was decoding is skipped by the reducer.
  const matchTargetDb = settings.matchTargetDb
  const handleMatchLevels = useCallback(async () => {
    const elements = levelElements(timeline)
    const urls = [...new Set(elements.map((element) => element.url))]
    const decoded = await Promise.all(urls.map((url) => levelsForClip(url)))
    const levels = new Map<string, ClipLevels | null>(urls.map((url, index) => [url, decoded[index]]))
    const results = planMatchLevels(elements, (element) => levels.get(element.url) ?? null, matchTargetDb)
    dispatchTimeline({
      type: 'volumes-matched',
      volumes: results
        .filter((result) => result.outcome !== 'undecodable' && result.outcome !== 'silent')
        .map(({ element, volume }) => ({ kind: element.kind, id: element.id, volume })),
    })
    return matchReport(results)
  }, [timeline, matchTargetDb])

  const stillDuration = settings.stillDurationSeconds
  const handleAddToTimeline = useCallback(
    (clip: LibraryClip) => {
      // Video joins the sequence; audio becomes a track on the audio lane (#102).
      if (clip.kind === 'audio') {
        dispatchTimeline({
          type: 'audio-track-added',
          track: audioTrackFromClip(clip, crypto.randomUUID()),
        })
        return
      }
      // Video and stills (#140) join the sequence alike; a still shows for
      // the configured duration (#286).
      dispatchTimeline({
        type: 'entry-added',
        entry: entryFromClip(clip, crypto.randomUUID(), stillDuration),
      })
    },
    [stillDuration],
  )

  // A library selection added in one step (#292): the same per-kind rule as
  // a single Add, in library order, as one action so one undo reverts all.
  const handleAddClipsToTimeline = useCallback(
    (clips: LibraryClip[]) => {
      const entries: TimelineEntry[] = []
      const audioTracks: AudioTrack[] = []
      for (const clip of clips) {
        if (clip.kind === 'audio') audioTracks.push(audioTrackFromClip(clip, crypto.randomUUID()))
        else entries.push(entryFromClip(clip, crypto.randomUUID(), stillDuration))
      }
      dispatchTimeline({ type: 'clips-added', entries, audioTracks })
    },
    [stillDuration],
  )

  // A clip composited above the sequence — picture-in-picture for video
  // (#145), a logo/watermark/sticker layer for an image (#294). The kind
  // decides which constructor builds it; the library offers the control for
  // those two kinds only.
  const handleAddOverlay = useCallback(
    (clip: LibraryClip) => {
      dispatchTimeline({
        type: 'video-overlay-added',
        overlay:
          clip.kind === 'image'
            ? // From the sequence start (offset 0), for the configured still
              // duration — a still layer is a still (#294/#286).
              imageOverlayFromClip(clip, crypto.randomUUID(), 0, stillDuration)
            : videoOverlayFromClip(clip, crypto.randomUUID()),
      })
    },
    [stillDuration],
  )

  // The selection bar's ⋯ › Add as overlay (#1279): the selected videos and
  // images exactly as a drop of them on the Overlays track at 0:00 places
  // them (#1144), back to back from the sequence's start, as one
  // `clips-added` and so one Undo step. The library passes only clips that
  // have a picture, which is what the drop accepts.
  const handleAddOverlays = useCallback(
    (clips: LibraryClip[]) => {
      const action = mediaDropAction(
        clips,
        { track: 'overlays', start: 0 },
        { stillDuration, newId: () => crypto.randomUUID() },
      )
      if (action !== null) dispatchTimeline(action)
    },
    [stillDuration],
  )

  // Media dragged from the library onto the Timeline (#1144): the clips
  // being dragged, which the Timeline reads to say which tracks take them,
  // and the one edit a drop makes there.
  const [mediaDrag, setMediaDrag] = useState<readonly LibraryClip[] | null>(null)
  const handleDropMedia = useCallback(
    (drop: MediaDrop) => {
      if (mediaDrag === null) return
      const action = mediaDropAction(mediaDrag, drop, { stillDuration, newId: () => crypto.randomUUID() })
      if (action !== null) dispatchTimeline(action)
      setMediaDrag(null)
    },
    [mediaDrag, stillDuration],
  )

  // Open Project / New Project (#77): the whole editing state is replaced.
  // The outgoing clips' object URLs can never be cued again, so their memory
  // is released here; the incoming state becomes the new clean baseline —
  // unless it is a restored snapshot of never-saved work (#288), which must
  // keep the unsaved indicator: the startup baseline stands in, guaranteed
  // unequal to any restorable state (empty sessions are never snapshotted),
  // and the next save re-anchors the baseline as usual.
  const handleProjectReplaced = useCallback(
    (project: { clips: LibraryClip[]; timeline: typeof timeline }, options?: { unsaved: boolean }) => {
      for (const clip of library.clips) URL.revokeObjectURL(clip.url)
      dispatch({ type: 'library-replaced', clips: project.clips })
      dispatchTimeline({ type: 'timeline-replaced', timeline: project.timeline })
      setSavedState(
        options?.unsaved ? { clips: emptyLibrary.clips, timeline: emptyTimeline } : project,
      )
    },
    [library.clips],
  )

  // Extract a video clip's audio into a new library clip (#154). Async (it
  // re-blobs the clip's bytes under a fresh URL); a failure lands in the
  // library's dismissible failure list, exactly like a failed import.
  const extractAudioOf = useCallback(async (clip: LibraryClip) => {
    try {
      dispatch({ type: 'clip-added', clip: await extractAudioClip(clip, crypto.randomUUID()) })
    } catch {
      dispatch({
        type: 'import-failed',
        failure: {
          id: crypto.randomUUID(),
          name: clip.name,
          reason: `Could not extract the audio from "${clip.name}".`,
        },
      })
    }
  }, [])
  const handleExtractAudio = useCallback(
    (clip: LibraryClip) => {
      void extractAudioOf(clip)
    },
    [extractAudioOf],
  )
  // The selection bar's ⋯ › Extract audio (#1279): each selected video's
  // extraction in turn, so the new clips arrive in library order, and a
  // failure is reported as the row's is while the others still go ahead.
  const handleExtractClipsAudio = useCallback(
    (clips: LibraryClip[]) => {
      void (async () => {
        for (const clip of clips) await extractAudioOf(clip)
      })()
    },
    [extractAudioOf],
  )

  // Freeze frame (#379): the captured PNG becomes an ordinary library image
  // clip (the #154 derive-a-clip pattern), and ONE timeline action places
  // its still — split-and-hold or append — so a single undo removes the
  // whole freeze from the timeline. The clip stays in the library across
  // that undo, like a recording or an extracted track: the library is not
  // under timeline history, and the capture is a deliverable of its own.
  const handleFreezeFrame = useCallback(
    (blob: Blob, frame: SourceDimensions, sequenceTime: number, target: FreezeTarget) => {
      const clip = freezeFrameClip(blob, sequenceTime, crypto.randomUUID(), frame)
      dispatch({ type: 'clip-added', clip })
      dispatchTimeline({
        type: 'frame-frozen',
        still: entryFromClip(clip, crypto.randomUUID(), FREEZE_STILL_DURATION),
        placement:
          target.kind === 'split' ? { ...target, newEntryId: crypto.randomUUID() } : target,
      })
    },
    [],
  )

  // Export-range marks (#385): session-only state, deliberately not project
  // content — never serialized, gone on reload (the approved recommendation
  // in #381). The transport sets them at the playhead; the export modal
  // offers the validated range they currently form (markedExportRange, the
  // one shared rule).
  const [markIn, setMarkIn] = useState<number | null>(null)
  // The sequence's playhead (#683), read on demand by Add ▾ › Shape group,
  // and subscribed to by the graphical Timeline, which draws it (#1138).
  // The Preview writes it while it is open; App never re-renders for it.
  // It outlives the Preview panel (#1268): a closed Preview leaves it where
  // it was, and a reopened one starts from it.
  const [playheadRef] = useState(createPlayheadStore)
  // Seeks the preview's sequence (#1138), filled in by the preview: the
  // Timeline's ruler scrubs through it, and the Preview stays the one owner
  // of playback. Null while the Preview panel is closed, when the ruler
  // moves the playhead itself (`seekSequence` below).
  const seekPreviewRef = useRef<((time: number) => void) | null>(null)
  // The one selection (#1139), shared by the graphical Timeline, the
  // Timeline List and the visual editors. Session state: not in the
  // project, not in the autosave, not an undo step, so Undo after a
  // selection still undoes the last edit. An element that leaves the
  // timeline (removed, undone away, another project opened) takes the
  // selection with it: it drops out of `selected` at once, and the state
  // follows. Several can be selected (#1145): a list, its anchor last
  // (`Selections` in lib/selection.ts).
  const [selections, setSelections] = useState<Selections>([])
  const selected = useMemo(
    () => selections.filter((each) => selectionExists(timeline, each)),
    [selections, timeline],
  )
  useEffect(() => {
    if (selected.length !== selections.length) setSelections(selected)
  }, [selections, selected])
  const setSelection = useCallback((element: Selection | null) => setSelections(element === null ? [] : [element]), [])
  // Opens the Inspector on an element (#1140): a double-click on a Timeline
  // block, or Properties in a Timeline List row's ⋯ menu. It selects the
  // element, then opens the Inspector, or brings its tab to the front.
  // Selecting alone never opens it, as #1135 asks.
  const openProperties = (element: Selection) => {
    setSelection(element)
    handleOpenPanel('inspector')
  }
  // The guide walkthrough running (#1303), by id, or null. One at a time:
  // starting one from the guide replaces any other (#1301).
  const [walkthroughId, setWalkthroughId] = useState<string | null>(null)
  const runningWalkthrough = walkthroughId === null ? undefined : walkthroughById(walkthroughId)
  // Which of the Inspector's groups the user opened or closed, per element
  // kind (#1140). Session state like the selection: kept here rather than
  // in the panel, so closing and reopening the Inspector keeps it.
  const [inspectorGroups, setInspectorGroups] = useState<Readonly<Record<string, boolean>>>({})
  const setInspectorGroup = useCallback(
    (key: string, open: boolean) => setInspectorGroups((groups) => ({ ...groups, [key]: open })),
    [],
  )
  // Pauses whatever the preview is playing (#722), filled in by the preview.
  // The Trim window calls it on opening, so the sequence's sound does not
  // play on behind the modal, under its own Play trim.
  const pausePreviewRef = useRef<(() => void) | null>(null)
  // The output frame the preview composes (#683), for the px the Shapes
  // fields show. The 16:9 fallback until the preview reports one.
  const [outputFrame, setOutputFrame] = useState<SourceDimensions>({ width: 1920, height: 1080 })
  const [markOut, setMarkOut] = useState<number | null>(null)
  const exportRange = markedExportRange(markIn, markOut, totalDuration(timeline))
  const handleClearMarks = useCallback(() => {
    setMarkIn(null)
    setMarkOut(null)
  }, [])

  // Source preview (#403): which library clip is being auditioned alone in
  // the preview panel, or null for the sequence. Resolved against the
  // library on every render, so removing the previewed clip — or replacing
  // the project — leaves the mode nothing to show, and the effect below
  // then drops the stale id. Session-only UI state like the marks: never
  // project content, never autosaved.
  const [sourcePreviewId, setSourcePreviewId] = useState<string | null>(null)
  const sourceClip =
    sourcePreviewId === null
      ? null
      : (library.clips.find((clip) => clip.id === sourcePreviewId) ?? null)
  useEffect(() => {
    if (sourcePreviewId !== null && sourceClip === null) setSourcePreviewId(null)
  }, [sourcePreviewId, sourceClip])
  // Previewing a clip shows it in the Preview panel, so a closed one opens
  // again for it (#1104), and a stacked one comes to the front (#1105): the
  // library's Preview item would otherwise do nothing visible.
  const reopenPreviewRef = useRef<() => void>(() => {})
  reopenPreviewRef.current = () => handleOpenPanel('preview')
  const handlePreviewClip = useCallback((clip: LibraryClip) => {
    setSourcePreviewId(clip.id)
    reopenPreviewRef.current()
  }, [])
  const handleExitSourcePreview = useCallback(() => setSourcePreviewId(null), [])

  const handleRemoveClip = useCallback((clip: LibraryClip) => {
    dispatch({ type: 'clip-removed', id: clip.id })
    dispatchTimeline({ type: 'entries-removed-for-clip', clipId: clip.id })
    // The clip and every timeline entry created from it are gone from state,
    // so nothing can cue this URL again — release the imported file's memory.
    URL.revokeObjectURL(clip.url)
  }, [])

  // A whole library selection removed in one step (#293). One action pair
  // for the batch, not N: the history-clearing rule (history.ts) is then
  // evaluated once over one removal instead of N times across N
  // intermediate states, and one confirmation covers the lot.
  const handleRemoveClips = useCallback((clips: LibraryClip[]) => {
    if (clips.length === 0) return
    const ids = clips.map((clip) => clip.id)
    dispatch({ type: 'clips-removed', ids })
    dispatchTimeline({ type: 'entries-removed-for-clips', clipIds: ids })
    // Same release as the single removal: the clips and everything created
    // from them are gone from state, so no URL here can be cued again.
    for (const clip of clips) URL.revokeObjectURL(clip.url)
  }, [])

  const timelineUseCount = useCallback(
    (clipId: string) =>
      timeline.entries.filter((entry) => entry.clipId === clipId).length +
      (timeline.audioTracks ?? []).filter((track) => track.clipId === clipId).length +
      (timeline.videoOverlays ?? []).filter((overlay) => overlay.clipId === clipId).length,
    [timeline],
  )

  // Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redoes (#189) —
  // except inside text-editing fields, where the browser's own text undo
  // must keep working (see targetEditsText), and while a modal dialog is
  // open (#559): the transport keys already wait behind a dialog (#203,
  // modalDialogOpen), and undo reaching the reducer underneath one let a
  // dialog describe a project that was no longer there — an export range
  // pre-filled from a total that had shrunk, a confirmation for a row undo
  // had already removed. A dialog now sees the project it opened on for as
  // long as it stays open.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()
      const undo = key === 'z' && !event.shiftKey
      const redo = (key === 'z' && event.shiftKey) || key === 'y'
      if (!undo && !redo) return
      if (targetEditsText(event.target) || modalDialogOpen(document)) return
      event.preventDefault()
      dispatchTimeline({ type: undo ? 'edit-undone' : 'edit-redone' })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // The shortcut cheat sheet (#203) is owned here, beside the guide (above),
  // since Help ▾ opens it as well as `?`, so the menu item and the key show
  // one and the same dialog.
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false)
  const openShortcutHelp = useCallback(() => setShortcutHelpOpen(true), [])
  const closeShortcutHelp = useCallback(() => setShortcutHelpOpen(false), [])
  // The values behind the guide's {{PLACEHOLDER}}s, live where they are
  // settings; memoised so the search index is built once per change.
  const constants = useMemo(() => guideConstants(settings), [settings])

  // `?` and F1 are the preview's keys (#203, #478), handled in its
  // transport listener; with the Preview panel closed (#1104) that listener
  // is gone, so they are answered here instead, under the same guards. The
  // preview's other keys have nothing to act on then and do nothing.
  useEffect(() => {
    if (previewOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      const action = transportActionForKey(event)
      if (action?.kind !== 'shortcut-help' && action?.kind !== 'user-guide') return
      if (targetClaimsKeys(event.target) || modalDialogOpen(document)) return
      event.preventDefault()
      if (action.kind === 'shortcut-help') openShortcutHelp()
      else openGuide()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewOpen, openShortcutHelp, openGuide])

  // Split at the playhead (#1146, step 1): the Timeline's Split button and
  // the S key, through the actions the Split… window dispatches, so one
  // Undo restores the element whole.
  const handleSplitAtPlayhead = useCallback((split: PlayheadSplit) => {
    if (split.kind === 'entry') {
      dispatchTimeline({
        type: 'entry-split',
        id: split.id,
        atSourceTime: split.atSourceTime,
        newEntryId: crypto.randomUUID(),
      })
    } else {
      dispatchTimeline({
        type: 'element-split',
        kind: split.kind,
        id: split.id,
        atSourceTime: split.atSourceTime,
        newId: crypto.randomUUID(),
      })
    }
  }, [])

  // S splits the selected element, or with nothing selected the clip under
  // the playhead, at the playhead (#1146): app-wide, either case, as I / O
  // are. It waits behind the transport's guards (a field, a focused
  // control, a dialog), and it acts on the sequence's playhead, so it does
  // nothing while the Preview shows a library clip (#403). With the Preview
  // closed it still splits, as the Split button does: the playhead moves
  // without the Preview since #1268, which is what had kept S off (#1104).
  // Where there is nothing to split it does nothing.
  const sourcing = sourceClip !== null
  useEffect(() => {
    if (sourcing) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key !== 's' && event.key !== 'S') return
      if (targetClaimsKeys(event.target) || modalDialogOpen(document)) return
      event.preventDefault()
      const result = playheadSplitAt(timeline, selected, Math.min(playheadRef.current, totalDuration(timeline)))
      if ('split' in result) handleSplitAtPlayhead(result.split)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sourcing, timeline, selected, playheadRef, handleSplitAtPlayhead])

  // The playhead with the Preview closed (#1268). The Preview keeps its own
  // position inside the sequence after an edit; while it is closed nothing
  // does, so an edit that shortens the sequence past the playhead (a clip
  // removed, another project opened) brings it back to the new end here,
  // by the same rule. A layout effect, so the Timeline's line moves before
  // the edit is painted.
  useLayoutEffect(() => {
    if (previewOpen) return
    playheadRef.current = clampToSequence(playheadRef.current, totalDuration(timeline))
  }, [previewOpen, timeline, playheadRef])
  // The Timeline's ruler asks the Preview to seek, so the frame follows;
  // with the Preview closed there is nothing to cue, and the ruler moves
  // the playhead itself (#1268). Either way the Preview stays the one owner
  // of playback while it is open.
  const seekSequence = useCallback(
    (time: number) => {
      const seekPreview = seekPreviewRef.current
      if (seekPreview !== null) seekPreview(time)
      else playheadRef.current = clampToSequence(time, totalDuration(timeline))
    },
    [playheadRef, timeline],
  )

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files')

  const handleDragEnter = (event: DragEvent) => {
    if (!hasFiles(event)) return
    event.preventDefault()
    dragDepth.current += 1
    setIsDragTarget(true)
  }

  const handleDragOver = (event: DragEvent) => {
    if (!hasFiles(event)) return
    event.preventDefault()
  }

  const handleDragLeave = (event: DragEvent) => {
    if (!hasFiles(event)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragTarget(false)
  }

  const handleDrop = (event: DragEvent) => {
    if (!hasFiles(event)) return
    event.preventDefault()
    dragDepth.current = 0
    setIsDragTarget(false)
    const files = Array.from(event.dataTransfer.files)
    if (files.length > 0) handleImportFiles(files)
  }

  // One edit history, two pairs of buttons: the header's (#1378) and the
  // Timeline List's (#189).
  const undoRedo = {
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    onUndo: () => dispatchTimeline({ type: 'edit-undone' }),
    onRedo: () => dispatchTimeline({ type: 'edit-redone' }),
  }

  // The Timeline List (#1136). A constant rather than inline in the
  // panels below because the Inspector (#1140) is the same element in its
  // `inspector` variant.
  const timelineList = (
          <Timeline
            timeline={timeline}
            {...undoRedo}
            onMatchLevels={handleMatchLevels}
            onMoveEntry={(id, direction) => dispatchTimeline({ type: 'entry-moved', id, direction })}
            onDuplicate={(kind, id) =>
              dispatchTimeline({ type: 'element-duplicated', kind, id, newId: crypto.randomUUID() })
            }
            onRenameElement={(id, name) => dispatchTimeline({ type: 'element-renamed', id, name })}
            selection={anchorOf(selected)}
            selections={selected}
            onSelect={setSelection}
            onSelectMany={setSelections}
            onOpenProperties={openProperties}
            visualEditors={settings.visualEditors}
            onSetCanvasPreset={(preset) => dispatchTimeline({ type: 'canvas-preset-set', preset })}
            onPasteSettings={(kind, id, settings) =>
              dispatchTimeline({ type: 'settings-pasted', kind, id, settings })
            }
            onPasteSettingsToMany={(targets, settings) =>
              dispatchTimeline({ type: 'settings-pasted-to-many', targets, settings })
            }
            onPasteSettingsToEach={(targets) => dispatchTimeline({ type: 'settings-pasted-to-each', targets })}
            savedStyles={savedStyles}
            onSaveStyle={storeStyle}
            onRemoveEntry={(id) => dispatchTimeline({ type: 'entry-removed', id })}
            onTrimEntry={(id, inPoint, outPoint) =>
              dispatchTimeline({ type: 'entry-trimmed', id, inPoint, outPoint })
            }
            onSplitEntry={(id, atSourceTime) =>
              dispatchTimeline({
                type: 'entry-split',
                id,
                atSourceTime,
                newEntryId: crypto.randomUUID(),
              })
            }
            onCutRange={(from, to) =>
              dispatchTimeline({
                type: 'range-cut',
                from,
                to,
                newEntryIds: [crypto.randomUUID(), crypto.randomUUID()],
              })
            }
            onCutElement={(kind, id, from, to) =>
              dispatchTimeline({ type: 'element-cut', kind, id, from, to, newId: crypto.randomUUID() })
            }
            onSplitElement={(kind, id, atSourceTime) =>
              dispatchTimeline({
                type: 'element-split',
                kind,
                id,
                atSourceTime,
                newId: crypto.randomUUID(),
              })
            }
            stepSeconds={settings.stepSeconds}
            largeStepSeconds={settings.largeStepSeconds}
            onPausePreview={() => pausePreviewRef.current?.()}
            onSetStillDuration={(id, duration) =>
              dispatchTimeline({ type: 'still-duration-set', id, duration })
            }
            onAddSlate={() =>
              dispatchTimeline({
                type: 'entry-added',
                // The default color (#143) with the configured duration (#286).
                entry: slateEntry(crypto.randomUUID(), undefined, stillDuration),
              })
            }
            onSetSlateColor={(id, color) => dispatchTimeline({ type: 'slate-color-set', id, color })}
            onAddGap={() => {
              // Add ▾ → Gap (#1147): a gap at the playhead, placed as a
              // freeze frame's still is — between the halves of the clip
              // under it, or at the nearest boundary where the razor
              // cannot cut — in one action, so one Undo step.
              const target = freezeTargetAt(
                timeline,
                Math.min(playheadRef.current, totalDuration(timeline)),
                'split',
              )
              dispatchTimeline({
                type: 'gap-inserted',
                gap: gapEntry(crypto.randomUUID()),
                placement:
                  target === null
                    ? null
                    : target.kind === 'split'
                      ? { ...target, newEntryId: crypto.randomUUID() }
                      : target,
              })
            }}
            onSetTransition={(beforeId, afterId, transition) =>
              dispatchTimeline({ type: 'transition-set', beforeId, afterId, transition })
            }
            onRemoveTransition={(beforeId, afterId) =>
              dispatchTimeline({ type: 'transition-removed', beforeId, afterId })
            }
            onSetTransitionEverywhere={(transition) =>
              dispatchTimeline({ type: 'transition-set-everywhere', transition })
            }
            onSetSequenceFade={(end, duration) =>
              dispatchTimeline({ type: 'sequence-fade-set', end, duration })
            }
            onRemoveSequenceFade={(end) => dispatchTimeline({ type: 'sequence-fade-removed', end })}
            onSetSequenceFadeSound={(end, withSound) =>
              dispatchTimeline({ type: 'sequence-fade-sound-set', end, withSound })
            }
            onAddZoom={(entryId, zoom) =>
              dispatchTimeline({
                type: 'zoom-added',
                zoom: { ...zoom, id: crypto.randomUUID(), entryId },
              })
            }
            onUpdateZoom={(id, zoom) => dispatchTimeline({ type: 'zoom-updated', id, zoom })}
            onRemoveZoom={(id) => dispatchTimeline({ type: 'zoom-removed', id })}
            onAddRemap={(entryId, remap) =>
              dispatchTimeline({
                type: 'remap-added',
                remap: { ...remap, id: crypto.randomUUID(), entryId },
              })
            }
            onUpdateRemap={(id, remap) => dispatchTimeline({ type: 'remap-updated', id, remap })}
            onRemoveRemap={(id) => dispatchTimeline({ type: 'remap-removed', id })}
            onAddPictureEffect={(entryId, type, spec) =>
              dispatchTimeline({
                type: 'picture-effect-added',
                effect: { ...spec, id: crypto.randomUUID(), entryId, type },
              })
            }
            onUpdatePictureEffect={(id, effect) =>
              dispatchTimeline({ type: 'picture-effect-updated', id, effect })
            }
            onRemovePictureEffect={(id) => dispatchTimeline({ type: 'picture-effect-removed', id })}
            onAddEntryVolumeChange={(entryId, change) =>
              dispatchTimeline({
                type: 'entry-volume-change-added',
                entryId,
                change: { ...change, id: crypto.randomUUID() },
              })
            }
            onUpdateEntryVolumeChange={(entryId, id, change) =>
              dispatchTimeline({ type: 'entry-volume-change-updated', entryId, id, change })
            }
            onRemoveEntryVolumeChange={(entryId, id) =>
              dispatchTimeline({ type: 'entry-volume-change-removed', entryId, id })
            }
            onAddText={() =>
              dispatchTimeline({
                type: 'text-added',
                text: { ...DEFAULT_TEXT, id: crypto.randomUUID() },
              })
            }
            onImportSubtitles={handleImportSubtitles}
            subtitleStyle={timeline.subtitleStyle}
            onSetSubtitleStyle={(style) => dispatchTimeline({ type: 'subtitle-style-set', style })}
            onUpdateText={(id, text) => dispatchTimeline({ type: 'text-updated', id, text })}
            frameSize={outputFrame}
            onAddShapeGroup={() =>
              dispatchTimeline({
                type: 'shape-group-added',
                group: defaultShapeGroup(
                  crypto.randomUUID(),
                  crypto.randomUUID(),
                  Math.min(playheadRef.current, totalDuration(timeline)),
                ),
              })
            }
            onUpdateShapeGroup={(id, group) =>
              dispatchTimeline({ type: 'shape-group-updated', id, group })
            }
            onRemoveShapeGroup={(id) => dispatchTimeline({ type: 'shape-group-removed', id })}
            onAddProgressBar={() => dispatchTimeline({ type: 'progress-bar-added' })}
            onChangeProgressBar={(changes) => dispatchTimeline({ type: 'progress-bar-changed', changes })}
            onRemoveProgressBar={() => dispatchTimeline({ type: 'progress-bar-removed' })}
            onPlaceElements={(elements) =>
              dispatchTimeline({
                type: 'elements-placed',
                // At the Preview time (#860), as Add ▾ › Shape group places
                // its group, with ids minted here as every other add does.
                ...placeElementsAt(
                  elements,
                  Math.min(playheadRef.current, totalDuration(timeline)),
                  () => crypto.randomUUID(),
                ),
              })
            }
            onRemoveText={(id) => dispatchTimeline({ type: 'text-removed', id })}
            onUpdateVideoOverlay={(id, placement) =>
              dispatchTimeline({ type: 'video-overlay-updated', id, placement })
            }
            onRemoveVideoOverlay={(id) => dispatchTimeline({ type: 'video-overlay-removed', id })}
            onRemoveAudioTrack={(id) => dispatchTimeline({ type: 'audio-track-removed', id })}
            onRetimeAudioTrack={(id, offset) =>
              dispatchTimeline({ type: 'audio-track-retimed', id, offset })
            }
            onTrimAudioTrack={(id, inPoint, outPoint) =>
              dispatchTimeline({ type: 'audio-track-trimmed', id, inPoint, outPoint })
            }
            onEndAudioTrackWithVideo={(id) => dispatchTimeline({ type: 'audio-track-ended-with-video', id })}
            onFitPhotosToAudioTrack={(trackId) => dispatchTimeline({ type: 'photos-fitted-to-track', trackId })}
            onRepeatAudioTrackToEnd={(id) =>
              // Enough ids for the most copies it makes; the reducer uses as
              // many as the plan needs (#1079).
              dispatchTimeline({
                type: 'audio-track-repeated-to-end',
                id,
                newIds: Array.from({ length: REPEAT_TO_END_MAX_COPIES }, () => crypto.randomUUID()),
              })
            }
            onSetEntryVolume={(id, volume) =>
              dispatchTimeline({ type: 'entry-volume-set', id, volume })
            }
            onSetEntryMuted={(id, muted) => dispatchTimeline({ type: 'entry-mute-set', id, muted })}
            onSetCleanUp={(kind, id, cleanUpHz) => dispatchTimeline({ type: 'clean-up-set', kind, id, cleanUpHz })}
            onSetEntryFades={(id, fadeIn, fadeOut) =>
              dispatchTimeline({ type: 'entry-fades-set', id, fadeIn, fadeOut })
            }
            onSetEntryColor={(id, adjustments) =>
              dispatchTimeline({ type: 'entry-color-set', id, adjustments })
            }
            onSetVideoOverlayColor={(id, adjustments) =>
              dispatchTimeline({ type: 'video-overlay-color-set', id, adjustments })
            }
            onSetEntryOrientation={(id, orientation) =>
              dispatchTimeline({ type: 'entry-orient-set', id, orientation })
            }
            onSetVideoOverlayOrientation={(id, orientation) =>
              dispatchTimeline({ type: 'video-overlay-orient-set', id, orientation })
            }
            onSetEntryCrop={(id, crop) => dispatchTimeline({ type: 'entry-crop-set', id, crop })}
            onSetEntryRedactions={(id, redactions) =>
              dispatchTimeline({ type: 'entry-redactions-set', id, redactions })
            }
            onSetEntrySpotlights={(id, spotlights) =>
              dispatchTimeline({ type: 'entry-spotlights-set', id, spotlights })
            }
            onSetEntryBackgroundFill={(id, fill) =>
              dispatchTimeline({ type: 'entry-background-fill-set', id, fill })
            }
            onSetVideoOverlayCrop={(id, crop) =>
              dispatchTimeline({ type: 'video-overlay-crop-set', id, crop })
            }
            onSetVideoOverlayRedactions={(id, redactions) =>
              dispatchTimeline({ type: 'video-overlay-redactions-set', id, redactions })
            }
            onSetVideoOverlaySpotlights={(id, spotlights) =>
              dispatchTimeline({ type: 'video-overlay-spotlights-set', id, spotlights })
            }
            onSetVideoOverlayMask={(id, mask) =>
              dispatchTimeline({ type: 'video-overlay-mask-set', id, mask })
            }
            onSetVideoOverlayBorder={(id, border) =>
              dispatchTimeline({ type: 'video-overlay-border-set', id, border })
            }
            onSetVideoOverlayShadow={(id, shadow) =>
              dispatchTimeline({ type: 'video-overlay-shadow-set', id, shadow })
            }
            onAddVideoOverlayZoom={(overlayId, zoom) =>
              dispatchTimeline({
                type: 'video-overlay-zoom-added',
                overlayId,
                zoom: { ...zoom, id: crypto.randomUUID() },
              })
            }
            onUpdateVideoOverlayZoom={(overlayId, id, zoom) =>
              dispatchTimeline({ type: 'video-overlay-zoom-updated', overlayId, id, zoom })
            }
            onRemoveVideoOverlayZoom={(overlayId, id) =>
              dispatchTimeline({ type: 'video-overlay-zoom-removed', overlayId, id })
            }
            onAddVideoOverlayRemap={(overlayId, remap) =>
              dispatchTimeline({
                type: 'video-overlay-remap-added',
                overlayId,
                remap: { ...remap, id: crypto.randomUUID() },
              })
            }
            onUpdateVideoOverlayRemap={(overlayId, id, remap) =>
              dispatchTimeline({ type: 'video-overlay-remap-updated', overlayId, id, remap })
            }
            onRemoveVideoOverlayRemap={(overlayId, id) =>
              dispatchTimeline({ type: 'video-overlay-remap-removed', overlayId, id })
            }
            onAddVideoOverlayMove={(overlayId, move) =>
              dispatchTimeline({
                type: 'video-overlay-move-added',
                overlayId,
                move: { ...move, id: crypto.randomUUID() },
              })
            }
            onUpdateVideoOverlayMove={(overlayId, id, move) =>
              dispatchTimeline({ type: 'video-overlay-move-updated', overlayId, id, move })
            }
            onRemoveVideoOverlayMove={(overlayId, id) =>
              dispatchTimeline({ type: 'video-overlay-move-removed', overlayId, id })
            }
            onAddVideoOverlayPictureEffect={(overlayId, type, spec) =>
              dispatchTimeline({
                type: 'video-overlay-picture-effect-added',
                overlayId,
                effect: { ...spec, id: crypto.randomUUID(), type },
              })
            }
            onUpdateVideoOverlayPictureEffect={(overlayId, id, effect) =>
              dispatchTimeline({ type: 'video-overlay-picture-effect-updated', overlayId, id, effect })
            }
            onRemoveVideoOverlayPictureEffect={(overlayId, id) =>
              dispatchTimeline({ type: 'video-overlay-picture-effect-removed', overlayId, id })
            }
            onAddVideoOverlayVolumeChange={(overlayId, change) =>
              dispatchTimeline({
                type: 'video-overlay-volume-change-added',
                overlayId,
                change: { ...change, id: crypto.randomUUID() },
              })
            }
            onUpdateVideoOverlayVolumeChange={(overlayId, id, change) =>
              dispatchTimeline({ type: 'video-overlay-volume-change-updated', overlayId, id, change })
            }
            onRemoveVideoOverlayVolumeChange={(overlayId, id) =>
              dispatchTimeline({ type: 'video-overlay-volume-change-removed', overlayId, id })
            }
            onSetAudioTrackVolume={(id, volume) =>
              dispatchTimeline({ type: 'audio-track-volume-set', id, volume })
            }
            onSetAudioTrackFades={(id, fadeIn, fadeOut) =>
              dispatchTimeline({ type: 'audio-track-fades-set', id, fadeIn, fadeOut })
            }
            onSetAudioTrackDuck={(id, duck, duckLevel) =>
              dispatchTimeline({ type: 'audio-track-duck-set', id, duck, duckLevel })
            }
            onAddAudioTrackVolumeChange={(trackId, change) =>
              dispatchTimeline({
                type: 'audio-track-volume-change-added',
                trackId,
                change: { ...change, id: crypto.randomUUID() },
              })
            }
            onUpdateAudioTrackVolumeChange={(trackId, id, change) =>
              dispatchTimeline({ type: 'audio-track-volume-change-updated', trackId, id, change })
            }
            onRemoveAudioTrackVolumeChange={(trackId, id) =>
              dispatchTimeline({ type: 'audio-track-volume-change-removed', trackId, id })
            }
          />
  )

  return (
    // The Time fields setting (#848) reaches every time box through context.
    <TimeFormatContext value={settings.timeFormat}>
      <div
        className={isDragTarget ? 'app app-drag-target' : 'app'}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* One compact row, like a desktop editor's title bar (#1114, from
            the customer's #1110): the logo and the name at the left, the
            header's menus and buttons at the right, and only as tall as
            those buttons need. The project's title sits between them
            (#1256). The logo and the name are one drawing (#1380, the
            customer's pick on #1379): the favicon as it is, and the name in
            Outfit Light and Bold as outlines, so no font is loaded. Its alt
            text is the heading. */}
        <header className="app-header">
          <h1>
            <img className="app-wordmark" src={wordmark} alt="Browser Video Editor" width={203} height={22} />
          </h1>
          {/* The project's title (#1256, from the customer's #1249). */}
          <ProjectTitle
            title={timeline.title}
            onRename={(title) => dispatchTimeline({ type: 'title-set', title })}
          />
          <ProjectControls
            history={undoRedo}
            library={library}
            timeline={timeline}
            dirty={dirty}
            onSaved={setSavedState}
            onProjectReplaced={handleProjectReplaced}
            port={savePort}
            probeMedia={probeMedia}
            autosave={autosaveStore}
            settings={settings}
            onSetSettings={handleSetSettings}
            savedStyles={savedStyles}
            changeStyles={changeStyles}
            exportRange={exportRange}
            onOpenGuide={openGuide}
            onOpenShortcutHelp={openShortcutHelp}
            viewItems={viewItems}
          />
        </header>
        {/* The editor's panels, the user guide among them since #1106. */}
        <div className="app-body">
          <main className="app-main">
          <PanelLayout
            layout={panelArrangement.root}
            onChange={handleSetPanelLayout}
            onClosePanel={handleClosePanel}
            panels={{
              library: (
          <MediaLibrary
            library={library}
            onImportFiles={handleImportFiles}
            importing={importing}
            onCancelImport={cancelImport}
            onRecordedPair={handleRecordedPair}
            countdownSeconds={settings.countdownSeconds}
            screenRecordingQuality={settings.screenRecordingQuality}
            onRecordingFailed={(reason) =>
              dispatch({
                type: 'import-failed',
                failure: { id: crypto.randomUUID(), name: 'Voice-over', reason },
              })
            }
            onDismissFailures={() => dispatch({ type: 'failures-dismissed' })}
            onAddToTimeline={handleAddToTimeline}
            onAddClipsToTimeline={handleAddClipsToTimeline}
            onAddOverlay={handleAddOverlay}
            onAddOverlays={handleAddOverlays}
            onDragClips={setMediaDrag}
            onExtractAudio={handleExtractAudio}
            onExtractClipsAudio={handleExtractClipsAudio}
            onPreviewClip={handlePreviewClip}
            onRenameClip={(clip, name) => dispatch({ type: 'clip-renamed', id: clip.id, name })}
            onRemoveClip={handleRemoveClip}
            onRemoveClips={handleRemoveClips}
            onSortClips={(key, direction) => dispatch({ type: 'clips-sorted', key, direction })}
            timelineUseCount={timelineUseCount}
            view={libraryView}
            onSetView={handleSetLibraryView}
          />
              ),
              preview: (
          <PreviewPlayer
            timeline={timeline}
            playheadRef={playheadRef}
            seekPreviewRef={seekPreviewRef}
            pauseRef={pausePreviewRef}
            onFrameSize={setOutputFrame}
            stepSeconds={settings.stepSeconds}
            largeStepSeconds={settings.largeStepSeconds}
            onSplit={(id, atSourceTime) =>
              dispatchTimeline({
                type: 'entry-split',
                id,
                atSourceTime,
                newEntryId: crypto.randomUUID(),
              })
            }
            onTrimEntry={(id, inPoint, outPoint) =>
              dispatchTimeline({ type: 'entry-trimmed', id, inPoint, outPoint })
            }
            onCutRange={(from, to) => {
              dispatchTimeline({
                type: 'range-cut',
                from,
                to,
                newEntryIds: [crypto.randomUUID(), crypto.randomUUID()],
              })
              // The range the marks bounded no longer exists (#823).
              handleClearMarks()
            }}
            onFreezeFrame={handleFreezeFrame}
            markIn={markIn}
            markOut={markOut}
            onMarkIn={setMarkIn}
            onMarkOut={setMarkOut}
            onClearMarks={handleClearMarks}
            sourceClip={sourceClip}
            onExitSourcePreview={handleExitSourcePreview}
            onAddSourceToTimeline={handleAddToTimeline}
            onAddSourceAsOverlay={handleAddOverlay}
            onAddMarker={(marker) => dispatchTimeline({ type: 'marker-added', marker })}
            onRenameMarker={(id, name) => dispatchTimeline({ type: 'marker-renamed', id, name })}
            onMoveMarker={(id, time) => dispatchTimeline({ type: 'marker-moved', id, time })}
            onRemoveMarker={(id) => dispatchTimeline({ type: 'marker-removed', id })}
            onShortcutHelp={openShortcutHelp}
            onOpenGuide={openGuide}
          />
              ),
              // The graphical Timeline (#1137): a view of the same timeline
              // the Timeline List edits.
              tracks: (
          <TrackTimeline
            timeline={timeline}
            playhead={playheadRef}
            onSeek={(time) => {
              // Scrubbing the sequence's ruler is asking to see the
              // sequence, so a library clip's source preview (#403) gives
              // way to it, as Back would.
              handleExitSourcePreview()
              seekSequence(time)
            }}
            stepSeconds={settings.stepSeconds}
            largeStepSeconds={settings.largeStepSeconds}
            selection={anchorOf(selected)}
            selections={selected}
            onSelect={setSelection}
            onSelectMany={setSelections}
            onOpenProperties={openProperties}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            mediaDrag={mediaDrag}
            onDropMedia={handleDropMedia}
            onMoveBlock={(drop) => {
              // A dropped drag (#1141) or edge (#1142): one action, so one Undo step.
              const action = blockDropAction(timeline, drop)
              if (action !== null) dispatchTimeline(action)
            }}
            // Delete / Backspace on the selection (#1145, step 3): one
            // action, so one Undo restores every removed element.
            onRemoveSelected={(elements) => dispatchTimeline({ type: 'elements-removed', elements })}
          />
              ),
              timeline: timelineList,
              // The Inspector (#1140): the same component, so the same
              // controls and reducer actions, in its `inspector` variant.
              inspector: cloneElement(timelineList, {
                variant: 'inspector',
                inspectorGroups,
                onSetInspectorGroup: setInspectorGroup,
              }),
              // The guide's panel (#1106). Still a lazy chunk: the
              // placeholder holds the panel until it arrives.
              guide:
                guide.location === null ? null : (
                  <Suspense
                    fallback={
                      <aside className="user-guide user-guide-loading" aria-label="User Guide" aria-busy="true">
                        Loading the user guide…
                      </aside>
                    }
                  >
                    <UserGuide
                      location={guide.location}
                      constants={constants}
                      onNavigate={guide.navigate}
                      onClose={() => handleClosePanel('guide')}
                      onShowMe={setWalkthroughId}
                    />
                  </Suspense>
                ),
            }}
          />
          </main>
        </div>
        {/* A guide walkthrough (#1303): it reads what the app holds and
            edits nothing, so it needs no dispatch. */}
        {runningWalkthrough !== undefined && (
          <Walkthrough
            key={runningWalkthrough.id}
            walkthrough={runningWalkthrough}
            timeline={timeline}
            library={library.clips}
            selections={selected}
            panels={panelArrangement}
            playhead={playheadRef}
            onEnd={() => setWalkthroughId(null)}
          />
        )}
        {/* The cheat sheet (#203), owned here since #478 so Help ▾ and `?`
            open the same one; rendered at the app level so it answers while
            the timeline is empty, as it always did. */}
        {shortcutHelpOpen && (
          <ShortcutHelpDialog
            onClose={closeShortcutHelp}
            stepSeconds={settings.stepSeconds}
            largeStepSeconds={settings.largeStepSeconds}
          />
        )}
      </div>
    </TimeFormatContext>
  )
}

export default App
