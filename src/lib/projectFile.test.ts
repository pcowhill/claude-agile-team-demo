import { describe, expect, it } from 'vitest'
import fixtureV1Base64 from './fixtures/project-v1.bvep.base64?raw'
import fixtureV2Base64 from './fixtures/project-v2-embedded.bvep.base64?raw'
import fixtureV1AudioBase64 from './fixtures/project-v1-audio-tracks.bvep.base64?raw'
import fixtureV1GainBase64 from './fixtures/project-v1-gain.bvep.base64?raw'
import fixtureV3ImageReferencesBase64 from './fixtures/project-v3-image-references.bvep.base64?raw'
import fixtureV3ImageEmbeddedBase64 from './fixtures/project-v3-image-embedded.bvep.base64?raw'
import fixtureV4ImageEntryReferencesBase64 from './fixtures/project-v4-image-entry-references.bvep.base64?raw'
import fixtureV4ImageEntryEmbeddedBase64 from './fixtures/project-v4-image-entry-embedded.bvep.base64?raw'
import fixtureV5SlateReferencesBase64 from './fixtures/project-v5-slate-references.bvep.base64?raw'
import fixtureV5SlateEmbeddedBase64 from './fixtures/project-v5-slate-embedded.bvep.base64?raw'
import fixtureV6PluginsReferencesBase64 from './fixtures/project-v6-plugins-references.bvep.base64?raw'
import fixtureV7ColorReferencesBase64 from './fixtures/project-v7-color-adjustments-references.bvep.base64?raw'
import fixtureV8FadesReferencesBase64 from './fixtures/project-v8-audio-fades-references.bvep.base64?raw'
import fixtureV9OrientationReferencesBase64 from './fixtures/project-v9-orientation-references.bvep.base64?raw'
import fixtureV10DuckingReferencesBase64 from './fixtures/project-v10-ducking-references.bvep.base64?raw'
import fixtureV11SubtitleReferencesBase64 from './fixtures/project-v11-subtitle-references.bvep.base64?raw'
import fixtureV12CropReferencesBase64 from './fixtures/project-v12-crop-references.bvep.base64?raw'
import fixtureV13SubtitleStyleReferencesBase64 from './fixtures/project-v13-subtitle-style-references.bvep.base64?raw'
import fixtureV14BackgroundFillReferencesBase64 from './fixtures/project-v14-background-fill-references.bvep.base64?raw'
import fixtureV15ShapeMaskReferencesBase64 from './fixtures/project-v15-shape-mask-references.bvep.base64?raw'
import fixtureV16CanvasPresetReferencesBase64 from './fixtures/project-v16-canvas-preset-references.bvep.base64?raw'
import fixtureV17ImageOverlayReferencesBase64 from './fixtures/project-v17-image-overlay-references.bvep.base64?raw'
import fixtureV18RenamedClipReferencesBase64 from './fixtures/project-v18-renamed-clip-references.bvep.base64?raw'
import fixtureV19MarkersReferencesBase64 from './fixtures/project-v19-markers-references.bvep.base64?raw'
import fixtureV20RedactionReferencesBase64 from './fixtures/project-v20-redaction-references.bvep.base64?raw'
import fixtureV21SpotlightReferencesBase64 from './fixtures/project-v21-spotlight-references.bvep.base64?raw'
import fixtureV22SoftSpotlightReferencesBase64 from './fixtures/project-v22-soft-spotlight-references.bvep.base64?raw'
import fixtureV23ShapeGroupsReferencesBase64 from './fixtures/project-v23-shape-groups-references.bvep.base64?raw'
import fixtureV24ArrowShapesReferencesBase64 from './fixtures/project-v24-arrow-shapes-references.bvep.base64?raw'
import fixtureV25LineStylesReferencesBase64 from './fixtures/project-v25-line-styles-references.bvep.base64?raw'
import fixtureV26OverlayZoomsReferencesBase64 from './fixtures/project-v26-overlay-zooms-references.bvep.base64?raw'
import fixtureV27OverlayBordersReferencesBase64 from './fixtures/project-v27-overlay-borders-references.bvep.base64?raw'
import fixtureV28OverlayRemapsReferencesBase64 from './fixtures/project-v28-overlay-remaps-references.bvep.base64?raw'
import fixtureV29OverlayShadowsReferencesBase64 from './fixtures/project-v29-overlay-shadows-references.bvep.base64?raw'
import fixtureV30BadgeShapesReferencesBase64 from './fixtures/project-v30-badge-shapes-references.bvep.base64?raw'
import fixtureV31DrawOnReferencesBase64 from './fixtures/project-v31-draw-on-references.bvep.base64?raw'
import fixtureV32BoostedVolumeReferencesBase64 from './fixtures/project-v32-boosted-volume-references.bvep.base64?raw'
import fixtureV33OverlayMovesReferencesBase64 from './fixtures/project-v33-overlay-moves-references.bvep.base64?raw'
import fixtureV34PictureEffectsReferencesBase64 from './fixtures/project-v34-picture-effects-references.bvep.base64?raw'
import fixtureV35OverlayPictureEffectsReferencesBase64 from './fixtures/project-v35-overlay-picture-effects-references.bvep.base64?raw'
import fixtureV36VolumeChangesReferencesBase64 from './fixtures/project-v36-volume-changes-references.bvep.base64?raw'
import fixtureV37EntryVolumeChangesReferencesBase64 from './fixtures/project-v37-entry-volume-changes-references.bvep.base64?raw'
import fixtureV38OverlayVolumeChangesReferencesBase64 from './fixtures/project-v38-overlay-volume-changes-references.bvep.base64?raw'
import fixtureV39SequenceFadesReferencesBase64 from './fixtures/project-v39-sequence-fades-references.bvep.base64?raw'
import fixtureV40SequenceFadeSoundReferencesBase64 from './fixtures/project-v40-sequence-fade-sound-references.bvep.base64?raw'
import fixtureV41ProgressBarReferencesBase64 from './fixtures/project-v41-progress-bar-references.bvep.base64?raw'
import fixtureV42CleanUpReferencesBase64 from './fixtures/project-v42-clean-up-references.bvep.base64?raw'
import fixtureV43TextEntranceReferencesBase64 from './fixtures/project-v43-text-entrance-references.bvep.base64?raw'
import fixtureV44TypewriterReferencesBase64 from './fixtures/project-v44-typewriter-references.bvep.base64?raw'
import fixtureV45TextExitReferencesBase64 from './fixtures/project-v45-text-exit-references.bvep.base64?raw'
import type { MediaLibraryState } from './mediaLibrary'
import { normalizedTimelineState, timelineReducer } from './timeline'
import type { TimelineState } from './timeline'
import type { Shape, ShapeGroup } from './shapes'
import type { TextOverlay } from './textOverlay'
import {
  CLEAN_UP_SCHEMA_VERSION,
  TEXT_ENTRANCE_SCHEMA_VERSION,
  TEXT_EXIT_SCHEMA_VERSION,
  TYPEWRITER_SCHEMA_VERSION,
  AUDIO_FADES_SCHEMA_VERSION,
  DUCKING_SCHEMA_VERSION,
  SUBTITLE_SCHEMA_VERSION,
  CROP_SCHEMA_VERSION,
  SUBTITLE_STYLE_SCHEMA_VERSION,
  BACKGROUND_FILL_SCHEMA_VERSION,
  CANVAS_PRESET_SCHEMA_VERSION,
  IMAGE_OVERLAYS_SCHEMA_VERSION,
  RENAMED_CLIPS_SCHEMA_VERSION,
  MARKERS_SCHEMA_VERSION,
  REDACTION_SCHEMA_VERSION,
  SPOTLIGHT_SCHEMA_VERSION,
  SOFT_SPOTLIGHT_SCHEMA_VERSION,
  SHAPE_GROUPS_SCHEMA_VERSION,
  ARROW_SHAPES_SCHEMA_VERSION,
  LINE_STYLES_SCHEMA_VERSION,
  OVERLAY_ZOOMS_SCHEMA_VERSION,
  OVERLAY_BORDERS_SCHEMA_VERSION,
  OVERLAY_REMAPS_SCHEMA_VERSION,
  OVERLAY_SHADOWS_SCHEMA_VERSION,
  OVERLAY_MOVES_SCHEMA_VERSION,
  OVERLAY_PICTURE_EFFECTS_SCHEMA_VERSION,
  VOLUME_CHANGES_SCHEMA_VERSION,
  ENTRY_VOLUME_CHANGES_SCHEMA_VERSION,
  OVERLAY_VOLUME_CHANGES_SCHEMA_VERSION,
  SEQUENCE_FADES_SCHEMA_VERSION,
  SEQUENCE_FADE_SOUND_SCHEMA_VERSION,
  PROGRESS_BAR_SCHEMA_VERSION,
  PICTURE_EFFECTS_SCHEMA_VERSION,
  BADGE_SHAPES_SCHEMA_VERSION,
  DRAW_ON_SCHEMA_VERSION,
  BOOSTED_VOLUME_SCHEMA_VERSION,
  SHAPE_MASK_SCHEMA_VERSION,
  COLOR_ADJUSTMENTS_SCHEMA_VERSION,
  ORIENTATION_SCHEMA_VERSION,
  EMBEDDED_SCHEMA_VERSION,
  IMAGE_ENTRIES_SCHEMA_VERSION,
  IMAGES_SCHEMA_VERSION,
  SLATE_ENTRIES_SCHEMA_VERSION,
  PLUGINS_SCHEMA_VERSION,
  PROJECT_FORMAT,
  PROJECT_SCHEMA_VERSION,
  REFERENCES_SCHEMA_VERSION,
  deserializeProject,
  serializeProject,
} from './projectFile'
import type { ClipMedia, Project } from './projectFile'
import type { OverlayPictureEffect, PictureEffect } from './pictureEffect'

/** Gzips a JSON document the way the serializer does, to craft bad files. */
async function gzipJson(document: unknown): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = new TextEncoder().encode(JSON.stringify(document))
  const stream = new CompressionStream('gzip')
  const writer = stream.writable.getWriter()
  void writer.write(bytes)
  void writer.close()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  const reader = stream.readable.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
  }
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

const library: MediaLibraryState = {
  clips: [
    { id: 'c1', name: 'holiday.mp4', duration: 12.375, url: 'blob:session/c1', kind: 'video' },
    { id: 'c2', name: 'city.webm', duration: 4, url: 'blob:session/c2', kind: 'video' },
  ],
  failures: [{ id: 'f1', name: 'broken.avi', reason: 'not decodable' }],
}

// A non-trivial editing state: the same clip used twice, trims, transitions
// of several types (including a #80 direction), and a zoom.
const timeline: TimelineState = {
  entries: [
    { id: 'e1', clipId: 'c1', name: 'holiday.mp4', duration: 12.375, url: 'blob:session/c1', inPoint: 0.5, outPoint: 9 },
    { id: 'e2', clipId: 'c2', name: 'city.webm', duration: 4, url: 'blob:session/c2', inPoint: 0, outPoint: 4 },
    { id: 'e3', clipId: 'c1', name: 'holiday.mp4', duration: 12.375, url: 'blob:session/c1', inPoint: 2, outPoint: 3.25 },
  ],
  transitions: [
    { beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 },
    { beforeId: 'e2', afterId: 'e3', type: 'slide-from-left', duration: 0.5 },
  ],
  zooms: [
    { id: 'z1', entryId: 'e2', start: 0.5, rampIn: 0.5, hold: 1, rampOut: 0.5, scale: 2, centerX: 0.25, centerY: 0.5 },
  ],
}

/** What deserializing a file written from `library` + `timeline` yields. */
const expectedProject: Project = {
  clips: [
    { id: 'c1', name: 'holiday.mp4', duration: 12.375, kind: 'video' },
    { id: 'c2', name: 'city.webm', duration: 4, kind: 'video' },
  ],
  timeline: {
    entries: [
      { id: 'e1', clipId: 'c1', name: 'holiday.mp4', duration: 12.375, inPoint: 0.5, outPoint: 9 },
      { id: 'e2', clipId: 'c2', name: 'city.webm', duration: 4, inPoint: 0, outPoint: 4 },
      { id: 'e3', clipId: 'c1', name: 'holiday.mp4', duration: 12.375, inPoint: 2, outPoint: 3.25 },
    ],
    transitions: timeline.transitions!,
    zooms: timeline.zooms!,
    audioTracks: [],
  },
}

/**
 * What deserializing the committed fixtures yields: they were written before
 * zooms had identity (#129), so the validator generates the deterministic
 * `zoom-1` for their single id-less zoom.
 */
const fixtureExpectedProject: Project = {
  ...expectedProject,
  timeline: {
    ...expectedProject.timeline,
    zooms: [{ ...expectedProject.timeline.zooms[0], id: 'zoom-1' }],
  },
}

/** A structurally valid references-only document to mutate one field at a time. */
const validDocument = () => ({
  format: PROJECT_FORMAT,
  schemaVersion: REFERENCES_SCHEMA_VERSION,
  clips: structuredClone(expectedProject.clips),
  timeline: structuredClone(expectedProject.timeline),
})

/**
 * Deterministic media-like bytes: high-entropy (so the size test measures
 * the honest incompressible case) yet reproducible, so the committed v2
 * fixture's expected bytes can be re-derived here forever.
 */
function pseudoRandomBytes(length: number, seed: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length)
  let state = seed >>> 0
  for (let index = 0; index < length; index++) {
    state = (state * 1664525 + 1013904223) >>> 0
    bytes[index] = state >>> 24
  }
  return bytes
}

/** The media used by embedded-serialization tests and the v2 fixture. */
const fixtureMedia = (): Map<string, ClipMedia> =>
  new Map([
    ['c1', { bytes: pseudoRandomBytes(2048, 1), mimeType: 'video/mp4' }],
    ['c2', { bytes: pseudoRandomBytes(1024, 2), mimeType: 'video/webm' }],
  ])

/** Decompresses a project file back to its JSON document, for inspection. */
async function gunzipJson(bytes: Uint8Array<ArrayBuffer>): Promise<Record<string, unknown>> {
  const stream = new DecompressionStream('gzip')
  const writer = stream.writable.getWriter()
  void writer.write(bytes)
  void writer.close()
  let json = ''
  const decoder = new TextDecoder()
  const reader = stream.readable.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    json += decoder.decode(value, { stream: true })
  }
  return JSON.parse(json) as Record<string, unknown>
}

async function expectRefusal(bytes: Uint8Array<ArrayBuffer>, ...mentions: string[]) {
  const result = await deserializeProject(bytes)
  expect(result.ok).toBe(false)
  if (!result.ok) {
    for (const mention of mentions) expect(result.error).toContain(mention)
  }
}

describe('project file round-trip', () => {
  it('reproduces clips, trims, transitions, and zooms exactly', async () => {
    const bytes = await serializeProject(library, timeline)
    const result = await deserializeProject(bytes)
    expect(result).toEqual({ ok: true, project: expectedProject })
  })

  it('pasted settings survive save → open; the clipboard itself never serializes (#315)', async () => {
    // Paste a grade, a crop, and audio onto e2 — the reducer action the
    // Paste dialog dispatches. The copied-settings clipboard is component
    // session state and never enters TimelineState, so the file cannot
    // carry it; this pins that the *pasted* fields round-trip like any
    // other settings while the bytes carry no clipboard-shaped key.
    const pasted = timelineReducer(timeline, {
      type: 'settings-pasted',
      kind: 'entry',
      id: 'e2',
      settings: {
        color: { adjustments: { saturation: 0 } },
        crop: { crop: { top: 0.2 } },
        'audio-volume': { volume: 0.5, muted: true }, 'audio-fades': { fadeIn: 1, fadeOut: 0 },
      },
    })
    const bytes = await serializeProject(library, pasted)
    expect(new TextDecoder().decode(bytes)).not.toMatch(/clipboard|copiedSettings/i)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.entries[1]).toMatchObject({
      id: 'e2',
      colorAdjustments: { saturation: 0 },
      crop: { top: 0.2 },
      volume: 0.5,
      muted: true,
      fadeIn: 1,
    })
  })

  it('a duplicated entry survives save → open with its settings and cloned zoom (#314)', async () => {
    const duplicated = timelineReducer(timeline, {
      type: 'element-duplicated',
      kind: 'entry',
      id: 'e2',
      newId: 'e2-copy',
    })
    const result = await deserializeProject(await serializeProject(library, duplicated))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.entries.map(({ id }) => id)).toEqual([
      'e1',
      'e2',
      'e2-copy',
      'e3',
    ])
    const original = result.project.timeline.entries[1]
    const copy = result.project.timeline.entries[2]
    expect({ ...copy, id: 'e2' }).toEqual(original)
    // The cloned zoom rides along under the copy's id, and the boundary the
    // copy separated (e2 → e3) carries no transition, per the reducer rule.
    expect(
      result.project.timeline.zooms.filter((zoom) => zoom.entryId === 'e2-copy'),
    ).toHaveLength(1)
    expect(
      result.project.timeline.transitions.map(
        ({ beforeId, afterId }) => `${beforeId}→${afterId}`,
      ),
    ).toEqual(['e1→e2'])
  })

  it('a renamed entry survives save → open under its new name (#405)', async () => {
    const renamed = timelineReducer(timeline, {
      type: 'element-renamed',
      id: 'e2',
      name: 'Intro take',
    })
    const result = await deserializeProject(await serializeProject(library, renamed))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.entries.map(({ name }) => name)).toEqual(
      renamed.entries.map(({ name }) => name),
    )
    expect(result.project.timeline.entries[1].name).toBe('Intro take')
    // The library clip keeps its own name: the two are independent by design.
    expect(result.project.clips.map(({ name }) => name)).toEqual(library.clips.map(({ name }) => name))
  })

  it('round-trips two zooms on one entry without collapsing them (#129)', async () => {
    const zoomSpec = { rampIn: 0.5, hold: 1, rampOut: 0.5, scale: 2, centerX: 0.5, centerY: 0.5 }
    const twoZooms: TimelineState = {
      ...timeline,
      zooms: [
        { id: 'zA', entryId: 'e1', start: 0, ...zoomSpec },
        { id: 'zB', entryId: 'e1', start: 3, ...zoomSpec },
      ],
    }
    const result = await deserializeProject(await serializeProject(library, twoZooms))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.zooms).toEqual(twoZooms.zooms)
    }
  })

  it('round-trips a state predating the optional effect lists', async () => {
    const bytes = await serializeProject(library, { entries: timeline.entries })
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries).toEqual(expectedProject.timeline.entries)
      expect(result.project.timeline.transitions).toEqual([])
      expect(result.project.timeline.zooms).toEqual([])
    }
  })

  it('round-trips an empty project', async () => {
    const bytes = await serializeProject({ clips: [], failures: [] }, { entries: [] })
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: { clips: [], timeline: { entries: [], transitions: [], zooms: [], audioTracks: [] } },
    })
  })

  it('never stores runtime object URLs or transient import failures', async () => {
    const bytes = await serializeProject(library, timeline)
    const stream = new DecompressionStream('gzip')
    const writer = stream.writable.getWriter()
    void writer.write(bytes)
    void writer.close()
    let json = ''
    const decoder = new TextDecoder()
    const reader = stream.readable.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      json += decoder.decode(value, { stream: true })
    }
    expect(json).not.toContain('blob:')
    expect(json).not.toContain('broken.avi')
  })

  it('refuses to serialize an entry whose clip is not in the library', async () => {
    const orphaned: TimelineState = {
      entries: [{ ...timeline.entries[0], clipId: 'gone' }],
    }
    await expect(serializeProject(library, orphaned)).rejects.toThrow('not in the library')
  })
})

describe('clip kinds (#101)', () => {
  const mixedLibrary: MediaLibraryState = {
    clips: [
      { id: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', kind: 'video' },
      { id: 'a1', name: 'music.mp3', duration: 185, url: 'blob:a1', kind: 'audio' },
    ],
    failures: [],
  }
  const videoOnlyTimeline: TimelineState = {
    entries: [
      { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', inPoint: 0, outPoint: 12 },
    ],
    transitions: [],
    zooms: [],
  }

  it('round-trips a library holding both video and audio clips', async () => {
    const bytes = await serializeProject(mixedLibrary, videoOnlyTimeline)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips.map(({ id, kind }) => ({ id, kind }))).toEqual([
        { id: 'v1', kind: 'video' },
        { id: 'a1', kind: 'audio' },
      ])
    }
  })

  it('round-trips audio media in an embedded (version 2) file', async () => {
    const media = new Map<string, ClipMedia>([
      ['v1', { bytes: pseudoRandomBytes(64, 3), mimeType: 'video/mp4' }],
      ['a1', { bytes: pseudoRandomBytes(48, 4), mimeType: 'audio/mpeg' }],
    ])
    const result = await deserializeProject(
      await serializeProject(mixedLibrary, videoOnlyTimeline, media),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips[1].kind).toBe('audio')
      expect(result.media).toEqual(media)
    }
  })

  it('round-trips an extracted audio clip with its provenance (#154)', async () => {
    const withExtracted: MediaLibraryState = {
      clips: [
        ...mixedLibrary.clips,
        {
          id: 'x1',
          name: 'holiday.mp4 (audio)',
          duration: 12,
          url: 'blob:x1',
          kind: 'audio',
          extractedFrom: 'holiday.mp4',
        },
      ],
      failures: [],
    }
    const result = await deserializeProject(
      await serializeProject(withExtracted, videoOnlyTimeline),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      // extractedFrom survives — it is what lets a references-only reopen
      // link this clip from the original video file (openProject.ts) —
      // and clips without it stay without it.
      expect(result.project.clips[2]).toMatchObject({
        id: 'x1',
        kind: 'audio',
        extractedFrom: 'holiday.mp4',
      })
      expect(result.project.clips[0].extractedFrom).toBeUndefined()
    }
  })

  it('refuses a non-string extractedFrom (#154)', async () => {
    const document = validDocument()
    ;(document.clips[0] as { extractedFrom?: unknown }).extractedFrom = 7
    await expectRefusal(
      await gzipJson(document),
      'clips[0].extractedFrom must be a non-empty string',
    )
  })

  it('defaults a clip without a kind key to video (pre-#101 files)', async () => {
    const document = validDocument()
    for (const clip of document.clips as { kind?: unknown }[]) delete clip.kind
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips.every((clip) => clip.kind === 'video')).toBe(true)
    }
  })

  it('refuses an unknown kind value', async () => {
    const document = validDocument()
    ;(document.clips[0] as { kind?: unknown }).kind = 'hologram'
    await expectRefusal(
      await gzipJson(document),
      'clips[0].kind must be "video", "audio", or "image"',
    )
  })

  it('refuses a sequence entry that references an audio clip', async () => {
    const document = validDocument()
    ;(document.clips[0] as { kind?: unknown }).kind = 'audio'
    await expectRefusal(
      await gzipJson(document),
      'references an audio clip',
      'the sequence carries video and stills only',
    )
  })
})

describe('still images (#137)', () => {
  const imageLibrary: MediaLibraryState = {
    clips: [
      { id: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', kind: 'video' },
      { id: 'i1', name: 'logo.png', duration: 0, url: 'blob:i1', kind: 'image', width: 640, height: 480 },
    ],
    failures: [],
  }
  const videoOnlyTimeline: TimelineState = {
    entries: [
      { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', inPoint: 0, outPoint: 12 },
    ],
  }
  const expectedImageClips = [
    { id: 'v1', name: 'holiday.mp4', duration: 12, kind: 'video' },
    { id: 'i1', name: 'logo.png', duration: 0, kind: 'image', width: 640, height: 480 },
  ]

  it('writes a references-only file with images at version 3, with no media section', async () => {
    const document = await gunzipJson(await serializeProject(imageLibrary, videoOnlyTimeline))
    expect(document.schemaVersion).toBe(IMAGES_SCHEMA_VERSION)
    expect(document).not.toHaveProperty('media')
  })

  it('stores images without a duration key — dimensions are their metadata', async () => {
    const document = await gunzipJson(await serializeProject(imageLibrary, videoOnlyTimeline))
    const clips = document.clips as Record<string, unknown>[]
    expect(clips[1]).toEqual({ id: 'i1', name: 'logo.png', kind: 'image', width: 640, height: 480 })
    expect(clips[1]).not.toHaveProperty('duration')
    // The video clip next to it keeps the exact shape files always had.
    expect(clips[0]).toEqual({ id: 'v1', name: 'holiday.mp4', duration: 12, kind: 'video' })
  })

  it('round-trips a references-only project holding an image', async () => {
    const result = await deserializeProject(await serializeProject(imageLibrary, videoOnlyTimeline))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips).toEqual(expectedImageClips)
      expect(result.media).toBeUndefined()
    }
  })

  it('round-trips an embedded project holding an image, at version 3 with media', async () => {
    const media = new Map<string, ClipMedia>([
      ['v1', { bytes: pseudoRandomBytes(64, 5), mimeType: 'video/mp4' }],
      ['i1', { bytes: pseudoRandomBytes(48, 6), mimeType: 'image/png' }],
    ])
    const bytes = await serializeProject(imageLibrary, videoOnlyTimeline, media)
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(IMAGES_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips).toEqual(expectedImageClips)
      expect(result.media).toEqual(media)
    }
  })

  it('still refuses a version-2 file without a media section', async () => {
    // Media-optional is a version-3 rule: at version 2 the version itself
    // declares embedding, so a missing section stays a refusal.
    const document = {
      ...validDocument(),
      schemaVersion: EMBEDDED_SCHEMA_VERSION,
    }
    await expectRefusal(await gzipJson(document), 'the "media" section is missing')
  })

  it('validates an embedded media section on a version-3 file', async () => {
    const media = new Map<string, ClipMedia>([
      ['v1', { bytes: pseudoRandomBytes(64, 5) }],
      ['i1', { bytes: pseudoRandomBytes(48, 6) }],
    ])
    const bytes = await serializeProject(imageLibrary, videoOnlyTimeline, media)
    // Corrupt one media entry: version 3 with media present must still be
    // integrity-checked exactly like version 2.
    const document = await gunzipJson(bytes)
    ;((document.media as Record<string, Record<string, unknown>>).i1).crc32 = '00000000'
    await expectRefusal(await gzipJson(document), 'failed its integrity check', 'logo.png')
  })

  it('refuses non-integer or non-positive image dimensions', async () => {
    const withImage = () => ({
      ...validDocument(),
      schemaVersion: IMAGES_SCHEMA_VERSION,
      clips: [
        ...structuredClone(expectedProject.clips),
        { id: 'i1', name: 'logo.png', kind: 'image', width: 640, height: 480 },
      ],
    })
    const zeroWidth = withImage()
    ;(zeroWidth.clips[2] as { width: unknown }).width = 0
    await expectRefusal(await gzipJson(zeroWidth), 'clips[2].width must be a positive integer')
    const fractionalHeight = withImage()
    ;(fractionalHeight.clips[2] as { height: unknown }).height = 1.5
    await expectRefusal(
      await gzipJson(fractionalHeight),
      'clips[2].height must be a positive integer',
    )
  })

  it('accepts an image clip with no dimensions (a foreign writer may omit them)', async () => {
    const document = {
      ...validDocument(),
      schemaVersion: IMAGES_SCHEMA_VERSION,
      clips: [
        ...structuredClone(expectedProject.clips),
        { id: 'i1', name: 'logo.png', kind: 'image' },
      ],
    }
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips[2]).toEqual({ id: 'i1', name: 'logo.png', duration: 0, kind: 'image' })
    }
  })

  it('accepts a sequence entry that references an image clip, marking it a still (#140)', async () => {
    const document = {
      ...validDocument(),
      schemaVersion: IMAGE_ENTRIES_SCHEMA_VERSION,
      clips: structuredClone(expectedProject.clips),
    }
    ;(document.clips[0] as { kind?: unknown }).kind = 'image'
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      // e1 and e3 reference c1 (now an image): stillness is derived from the
      // clip's kind, never stored in the entry itself.
      expect(result.project.timeline.entries.map((entry) => entry.kind)).toEqual([
        'image',
        undefined,
        'image',
      ])
    }
  })

  it('refuses an audio track that references an image clip', async () => {
    const document = {
      format: PROJECT_FORMAT,
      schemaVersion: IMAGES_SCHEMA_VERSION,
      clips: [{ id: 'i1', name: 'logo.png', kind: 'image', width: 8, height: 8 }],
      timeline: {
        entries: [],
        transitions: [],
        zooms: [],
        audioTracks: [
          { id: 't1', clipId: 'i1', name: 'logo.png', duration: 5, offset: 0, inPoint: 0, outPoint: 5 },
        ],
      },
    }
    await expectRefusal(
      await gzipJson(document),
      'references an image clip',
      'audio tracks carry audio only',
    )
  })
})

describe('images on the timeline (#140)', () => {
  const imageEntryLibrary: MediaLibraryState = {
    clips: [
      { id: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', kind: 'video' },
      { id: 'i1', name: 'logo.png', duration: 0, url: 'blob:i1', kind: 'image', width: 640, height: 480 },
    ],
    failures: [],
  }
  // A trimmed video, a 5s still, a crossfade between them, and a zoom on the
  // still — the still-specific surface the format must carry.
  const imageEntryTimeline: TimelineState = {
    entries: [
      { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', inPoint: 0, outPoint: 4 },
      { id: 'e2', clipId: 'i1', name: 'logo.png', duration: 5, url: 'blob:i1', inPoint: 0, outPoint: 5, kind: 'image' },
    ],
    transitions: [{ beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 }],
    zooms: [
      { id: 'z1', entryId: 'e2', start: 1, rampIn: 0.5, hold: 1, rampOut: 0.5, scale: 2, centerX: 0.5, centerY: 0.5 },
    ],
  }
  const expectedImageEntryProject: Project = {
    clips: [
      { id: 'v1', name: 'holiday.mp4', duration: 12, kind: 'video' },
      { id: 'i1', name: 'logo.png', duration: 0, kind: 'image', width: 640, height: 480 },
    ],
    timeline: {
      entries: [
        { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 4 },
        // Stillness is derived from the clip's kind on open, never stored.
        { id: 'e2', clipId: 'i1', name: 'logo.png', duration: 5, inPoint: 0, outPoint: 5, kind: 'image' },
      ],
      transitions: imageEntryTimeline.transitions!,
      zooms: imageEntryTimeline.zooms!,
      audioTracks: [],
    },
  }

  it('writes version 4 exactly when an image is on the timeline, in both save modes', async () => {
    const references = await gunzipJson(
      await serializeProject(imageEntryLibrary, imageEntryTimeline),
    )
    expect(references.schemaVersion).toBe(IMAGE_ENTRIES_SCHEMA_VERSION)
    expect(references).not.toHaveProperty('media')
    const media = new Map<string, ClipMedia>([
      ['v1', { bytes: pseudoRandomBytes(64, 7), mimeType: 'video/mp4' }],
      ['i1', { bytes: pseudoRandomBytes(48, 8), mimeType: 'image/png' }],
    ])
    const embedded = await gunzipJson(
      await serializeProject(imageEntryLibrary, imageEntryTimeline, media),
    )
    expect(embedded.schemaVersion).toBe(IMAGE_ENTRIES_SCHEMA_VERSION)
    expect(embedded).toHaveProperty('media')
  })

  it('stores a still entry in the shape entries always had — no extra keys', async () => {
    const document = await gunzipJson(await serializeProject(imageEntryLibrary, imageEntryTimeline))
    const entries = (document.timeline as { entries: Record<string, unknown>[] }).entries
    expect(entries[1]).toEqual({
      id: 'e2',
      clipId: 'i1',
      name: 'logo.png',
      duration: 5,
      inPoint: 0,
      outPoint: 5,
    })
  })

  it('an image merely in the library (not on the timeline) still writes version 3', async () => {
    const videoOnlyTimeline: TimelineState = {
      entries: [imageEntryTimeline.entries[0]],
    }
    const document = await gunzipJson(await serializeProject(imageEntryLibrary, videoOnlyTimeline))
    expect(document.schemaVersion).toBe(IMAGES_SCHEMA_VERSION)
  })

  it('round-trips a references-only project with a still entry, transition, and zoom', async () => {
    const result = await deserializeProject(
      await serializeProject(imageEntryLibrary, imageEntryTimeline),
    )
    expect(result).toEqual({ ok: true, project: expectedImageEntryProject })
  })

  it('round-trips an embedded project with a still entry', async () => {
    const media = new Map<string, ClipMedia>([
      ['v1', { bytes: pseudoRandomBytes(64, 7), mimeType: 'video/mp4' }],
      ['i1', { bytes: pseudoRandomBytes(48, 8), mimeType: 'image/png' }],
    ])
    const result = await deserializeProject(
      await serializeProject(imageEntryLibrary, imageEntryTimeline, media),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).toEqual(expectedImageEntryProject)
      expect(result.media).toEqual(media)
    }
  })
})

describe('color slates (#143)', () => {
  const slateLibrary: MediaLibraryState = {
    clips: [{ id: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', kind: 'video' }],
    failures: [],
  }
  // The customer's own example: a red slate crossfading into a clip.
  const slateTimeline: TimelineState = {
    entries: [
      { id: 's1', clipId: '', name: 'Color slate', duration: 5, url: '', inPoint: 0, outPoint: 5, kind: 'slate', color: '#ff0000' },
      { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', inPoint: 0, outPoint: 4 },
    ],
    transitions: [{ beforeId: 's1', afterId: 'e1', type: 'crossfade', duration: 1 }],
    zooms: [],
  }
  const expectedSlateProject: Project = {
    clips: [{ id: 'v1', name: 'holiday.mp4', duration: 12, kind: 'video' }],
    timeline: {
      entries: [
        // Slateness is derived from the stored color on open, never stored
        // as a kind; the model's empty clipId is reconstructed.
        { id: 's1', clipId: '', name: 'Color slate', duration: 5, inPoint: 0, outPoint: 5, kind: 'slate', color: '#ff0000' },
        { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 4 },
      ],
      transitions: slateTimeline.transitions!,
      zooms: [],
      audioTracks: [],
    },
  }

  it('writes version 5 exactly when a slate is on the timeline, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(slateLibrary, slateTimeline))
    expect(references.schemaVersion).toBe(SLATE_ENTRIES_SCHEMA_VERSION)
    expect(references).not.toHaveProperty('media')
    const media = new Map<string, ClipMedia>([
      ['v1', { bytes: pseudoRandomBytes(64, 9), mimeType: 'video/mp4' }],
    ])
    const embedded = await gunzipJson(await serializeProject(slateLibrary, slateTimeline, media))
    expect(embedded.schemaVersion).toBe(SLATE_ENTRIES_SCHEMA_VERSION)
    expect(embedded).toHaveProperty('media')
  })

  it('stores a slate as color without clipId, and no kind key', async () => {
    const document = await gunzipJson(await serializeProject(slateLibrary, slateTimeline))
    const entries = (document.timeline as { entries: Record<string, unknown>[] }).entries
    expect(entries[0]).toEqual({
      id: 's1',
      name: 'Color slate',
      duration: 5,
      inPoint: 0,
      outPoint: 5,
      color: '#ff0000',
    })
  })

  it('a slate-free timeline keeps writing the version its content forces', async () => {
    const videoOnly: TimelineState = { entries: [slateTimeline.entries[1]] }
    const document = await gunzipJson(await serializeProject(slateLibrary, videoOnly))
    expect(document.schemaVersion).toBe(1)
  })

  it('round-trips a references-only project with a slate and its transition', async () => {
    const result = await deserializeProject(await serializeProject(slateLibrary, slateTimeline))
    expect(result).toEqual({ ok: true, project: expectedSlateProject })
  })

  it('round-trips an embedded project with a slate — no media entry for the slate', async () => {
    const media = new Map<string, ClipMedia>([
      ['v1', { bytes: pseudoRandomBytes(64, 9), mimeType: 'video/mp4' }],
    ])
    const result = await deserializeProject(
      await serializeProject(slateLibrary, slateTimeline, media),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).toEqual(expectedSlateProject)
      expect(result.media).toEqual(media)
    }
  })

  it('a slate-only project (no clips at all) serializes and round-trips', async () => {
    const slateOnly: TimelineState = { entries: [slateTimeline.entries[0]] }
    const empty: MediaLibraryState = { clips: [], failures: [] }
    const result = await deserializeProject(await serializeProject(empty, slateOnly))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.clips).toEqual([])
      expect(result.project.timeline.entries).toEqual([expectedSlateProject.timeline.entries[0]])
    }
  })

  it('refuses an entry carrying both a clipId and a color', async () => {
    const document = validDocument()
    ;(document.timeline as { entries: Record<string, unknown>[] }).entries[0].color = '#ff0000'
    await expectRefusal(
      await gzipJson(document),
      'carries both a clipId and a color',
    )
  })

  it('refuses a slate whose color is not lowercase #rrggbb', async () => {
    for (const bad of ['#FF0000', 'red', '#f00', 'ff0000']) {
      const document = validDocument()
      ;(document.timeline as { entries: Record<string, unknown>[] }).entries.push({
        id: 's1',
        name: 'Color slate',
        duration: 5,
        inPoint: 0,
        outPoint: 5,
        color: bad,
      })
      await expectRefusal(await gzipJson(document), 'is not a lowercase #rrggbb color')
    }
  })

  it('still refuses an entry with neither clipId nor color', async () => {
    const document = validDocument()
    delete (document.timeline as { entries: Record<string, unknown>[] }).entries[0].clipId
    await expectRefusal(await gzipJson(document), 'timeline.entries[0].clipId')
  })
})

describe('audio tracks (#102)', () => {
  const audioLibrary: MediaLibraryState = {
    clips: [
      { id: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', kind: 'video' },
      { id: 'a1', name: 'music.mp3', duration: 185, url: 'blob:a1', kind: 'audio' },
      { id: 'a2', name: 'voice.wav', duration: 30, url: 'blob:a2', kind: 'audio' },
    ],
    failures: [],
  }
  const audioTimeline: TimelineState = {
    entries: [
      { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', inPoint: 0, outPoint: 12 },
    ],
    transitions: [],
    zooms: [],
    audioTracks: [
      // Overlapping on purpose: both audible from 5s to 8.5s.
      { id: 't1', clipId: 'a1', name: 'music.mp3', duration: 185, url: 'blob:a1', offset: 0, inPoint: 10, outPoint: 40 },
      { id: 't2', clipId: 'a2', name: 'voice.wav', duration: 30, url: 'blob:a2', offset: 5, inPoint: 0, outPoint: 3.5 },
    ],
  }

  const trackDocument = () => {
    const document = validDocument()
    ;(document.clips as unknown[]).push({ id: 'a1', name: 'music.mp3', duration: 185, kind: 'audio' })
    ;(document.timeline as { audioTracks?: unknown[] }).audioTracks = [
      { id: 't1', clipId: 'a1', name: 'music.mp3', duration: 185, offset: 2, inPoint: 10, outPoint: 40 },
    ]
    return document
  }

  it('round-trips overlapping audio tracks, offsets and trims intact', async () => {
    const result = await deserializeProject(await serializeProject(audioLibrary, audioTimeline))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.audioTracks).toEqual([
        { id: 't1', clipId: 'a1', name: 'music.mp3', duration: 185, offset: 0, inPoint: 10, outPoint: 40 },
        { id: 't2', clipId: 'a2', name: 'voice.wav', duration: 30, offset: 5, inPoint: 0, outPoint: 3.5 },
      ])
    }
  })

  it('round-trips audio tracks in an embedded (version 2) file', async () => {
    const media = new Map<string, ClipMedia>([
      ['v1', { bytes: pseudoRandomBytes(64, 5), mimeType: 'video/mp4' }],
      ['a1', { bytes: pseudoRandomBytes(48, 6), mimeType: 'audio/mpeg' }],
      ['a2', { bytes: pseudoRandomBytes(32, 7), mimeType: 'audio/wav' }],
    ])
    const result = await deserializeProject(await serializeProject(audioLibrary, audioTimeline, media))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.audioTracks).toHaveLength(2)
      expect(result.media).toEqual(media)
    }
  })

  it('defaults a file without an audioTracks key to none (pre-#102 files)', async () => {
    const document = validDocument()
    delete (document.timeline as { audioTracks?: unknown }).audioTracks
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline.audioTracks).toEqual([])
  })

  it('refuses a track referencing a video clip', async () => {
    const document = trackDocument()
    ;(document.timeline as { audioTracks: { clipId: string }[] }).audioTracks[0].clipId = 'c1'
    await expectRefusal(
      await gzipJson(document),
      'timeline.audioTracks[0].clipId "c1" references a video clip',
    )
  })

  it('refuses a track referencing an unknown clip', async () => {
    const document = trackDocument()
    ;(document.timeline as { audioTracks: { clipId: string }[] }).audioTracks[0].clipId = 'ghost'
    await expectRefusal(
      await gzipJson(document),
      'timeline.audioTracks[0].clipId "ghost" does not match any clip',
    )
  })

  it('refuses a negative offset', async () => {
    const document = trackDocument()
    ;(document.timeline as { audioTracks: { offset: number }[] }).audioTracks[0].offset = -1
    await expectRefusal(await gzipJson(document), 'timeline.audioTracks[0].offset must not be negative')
  })

  it('refuses an empty trim range', async () => {
    const document = trackDocument()
    ;(document.timeline as { audioTracks: { inPoint: number; outPoint: number }[] }).audioTracks[0].inPoint = 40
    await expectRefusal(await gzipJson(document), 'timeline.audioTracks[0] trim range is empty')
  })

  it('refuses a trim past the clip duration', async () => {
    const document = trackDocument()
    ;(document.timeline as { audioTracks: { outPoint: number }[] }).audioTracks[0].outPoint = 186
    await expectRefusal(
      await gzipJson(document),
      'timeline.audioTracks[0].outPoint must not exceed the clip duration',
    )
  })

  it('refuses a duplicated track id', async () => {
    const document = trackDocument()
    const tracks = (document.timeline as { audioTracks: { id: string }[] }).audioTracks
    tracks.push({ ...tracks[0] })
    await expectRefusal(await gzipJson(document), 'timeline.audioTracks[1].id "t1" is duplicated')
  })

  it('refuses serializing a track whose clip is not in the library', async () => {
    const orphaned: TimelineState = {
      ...audioTimeline,
      audioTracks: [{ ...audioTimeline.audioTracks![0], clipId: 'gone' }],
    }
    await expect(serializeProject(audioLibrary, orphaned)).rejects.toThrow(
      'audio track "t1" references clip "gone" which is not in the library',
    )
  })
})

describe('gain fields (#104)', () => {
  const gainLibrary: MediaLibraryState = {
    clips: [
      { id: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', kind: 'video' },
      { id: 'a1', name: 'music.mp3', duration: 185, url: 'blob:a1', kind: 'audio' },
    ],
    failures: [],
  }
  const gainTimeline: TimelineState = {
    entries: [
      { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', inPoint: 0, outPoint: 12, volume: 0.75 },
      { id: 'e2', clipId: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', inPoint: 0, outPoint: 6, muted: true },
    ],
    transitions: [],
    zooms: [],
    audioTracks: [
      { id: 't1', clipId: 'a1', name: 'music.mp3', duration: 185, url: 'blob:a1', offset: 2, inPoint: 10, outPoint: 40, volume: 0.5, fadeIn: 2, fadeOut: 3 },
    ],
  }

  const entryDocument = () => {
    const document = validDocument()
    ;(document.clips as unknown[]).push({ id: 'a1', name: 'music.mp3', duration: 185, kind: 'audio' })
    ;(document.timeline as { audioTracks?: unknown[] }).audioTracks = [
      { id: 't1', clipId: 'a1', name: 'music.mp3', duration: 185, offset: 2, inPoint: 10, outPoint: 40 },
    ]
    return document as {
      timeline: {
        entries: Record<string, unknown>[]
        audioTracks: Record<string, unknown>[]
      }
    } & Record<string, unknown>
  }

  it('round-trips entry volume/mute and track volume/fades', async () => {
    const result = await deserializeProject(await serializeProject(gainLibrary, gainTimeline))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries).toEqual([
        { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 12, volume: 0.75 },
        { id: 'e2', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 6, muted: true },
      ])
      expect(result.project.timeline.audioTracks).toEqual([
        { id: 't1', clipId: 'a1', name: 'music.mp3', duration: 185, offset: 2, inPoint: 10, outPoint: 40, volume: 0.5, fadeIn: 2, fadeOut: 3 },
      ])
    }
  })

  it('omits gain keys entirely when no volume, mute, or fade was ever set', async () => {
    // Pre-#104 states keep producing byte-identical documents: the keys are
    // written only when present, not as explicit defaults.
    const document = (await gunzipJson(await serializeProject(library, timeline))) as {
      timeline: { entries: Record<string, unknown>[]; audioTracks: Record<string, unknown>[] }
    }
    for (const entry of document.timeline.entries) {
      expect(entry).not.toHaveProperty('volume')
      expect(entry).not.toHaveProperty('muted')
    }
  })

  it('refuses an out-of-range entry volume', async () => {
    const document = entryDocument()
    document.timeline.entries[0].volume = 4.5
    await expectRefusal(await gzipJson(document), 'timeline.entries[0].volume must be between 0 and 4')
    document.timeline.entries[0].volume = -0.1
    await expectRefusal(await gzipJson(document), 'timeline.entries[0].volume must be between 0 and 4')
  })

  it('reads a Volume above 1, up to 4, unchanged (#692)', async () => {
    const document = entryDocument()
    document.timeline.entries[0].volume = 2.5
    document.timeline.audioTracks[0].volume = 4
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries[0].volume).toBe(2.5)
      expect(result.project.timeline.audioTracks?.[0].volume).toBe(4)
    }
  })

  it('refuses a non-boolean mute flag', async () => {
    const document = entryDocument()
    document.timeline.entries[0].muted = 'yes'
    await expectRefusal(await gzipJson(document), 'timeline.entries[0].muted must be a boolean')
  })

  it('refuses an out-of-range track volume and negative fades', async () => {
    const document = entryDocument()
    document.timeline.audioTracks[0].volume = 5
    await expectRefusal(await gzipJson(document), 'timeline.audioTracks[0].volume must be between 0 and 4')
    delete document.timeline.audioTracks[0].volume
    document.timeline.audioTracks[0].fadeIn = -1
    await expectRefusal(await gzipJson(document), 'timeline.audioTracks[0].fadeIn must not be negative')
    delete document.timeline.audioTracks[0].fadeIn
    document.timeline.audioTracks[0].fadeOut = 'long'
    await expectRefusal(await gzipJson(document), 'timeline.audioTracks[0].fadeOut must be a finite number')
  })
})

describe('plugin dependencies (#197, schema version 6)', () => {
  it('writes version 6 with a plugins key exactly when dependencies exist, in both save modes', async () => {
    const references = await gunzipJson(
      await serializeProject(library, timeline, undefined, ['sample-webm']),
    )
    expect(references.schemaVersion).toBe(PLUGINS_SCHEMA_VERSION)
    expect(references.plugins).toEqual(['sample-webm'])
    expect(references).not.toHaveProperty('media')

    const embedded = await gunzipJson(
      await serializeProject(library, timeline, fixtureMedia(), ['sample-webm']),
    )
    expect(embedded.schemaVersion).toBe(PLUGINS_SCHEMA_VERSION)
    expect(embedded.plugins).toEqual(['sample-webm'])
    expect(embedded).toHaveProperty('media')
  })

  it('a project with no plugin dependencies stays byte-identical to earlier output', async () => {
    // The enabled set must not leak into files that use no plugin features.
    const withEmptyList = await serializeProject(library, timeline, undefined, [])
    const withoutArgument = await serializeProject(library, timeline)
    expect(withEmptyList).toEqual(withoutArgument)
    const document = await gunzipJson(withEmptyList)
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(document).not.toHaveProperty('plugins')
  })

  it('round-trips the plugin list', async () => {
    const result = await deserializeProject(
      await serializeProject(library, timeline, undefined, ['a-plugin', 'b-plugin']),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.plugins).toEqual(['a-plugin', 'b-plugin'])
      // Everything else is unchanged by the plugins key.
      expect(result.project.clips).toEqual(expectedProject.clips)
      expect(result.project.timeline).toEqual(expectedProject.timeline)
    }
  })

  it('rejects a duplicated dependency list at the source', async () => {
    await expect(
      serializeProject(library, timeline, undefined, ['p', 'p']),
    ).rejects.toThrow(/duplicates/)
  })

  it('refuses a malformed plugins key by name', async () => {
    const notArray = { ...validDocument(), schemaVersion: PLUGINS_SCHEMA_VERSION, plugins: 'gif' }
    await expectRefusal(await gzipJson(notArray), 'plugins must be an array')

    const badEntry = { ...validDocument(), schemaVersion: PLUGINS_SCHEMA_VERSION, plugins: ['ok', 7] }
    await expectRefusal(await gzipJson(badEntry), 'plugins[1] must be a non-empty string')

    const duplicated = {
      ...validDocument(),
      schemaVersion: PLUGINS_SCHEMA_VERSION,
      plugins: ['p', 'p'],
    }
    await expectRefusal(await gzipJson(duplicated), 'plugins[1] "p" is duplicated')
  })

  it('treats an empty plugins array as no dependencies', async () => {
    const empty = { ...validDocument(), plugins: [] }
    const result = await deserializeProject(await gzipJson(empty))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.plugins).toBeUndefined()
  })
})

describe('project file versioning', () => {
  it('carries the schema version', async () => {
    // Deserializing proves the marker + version were present and accepted;
    // this pins the constants so a bump is a conscious, reviewed change.
    // Version 2 added embedded media (#97); version 3 added images (#137);
    // version 4 added images on the timeline (#140); version 5 added color
    // slates (#143); version 6 added plugin dependencies (#197); version 7
    // added per-clip color adjustments (#192); version 8 added entry and
    // overlay audio fades (#220); version 9 added entry and overlay
    // orientation (#232); version 10 added audio-track ducking (#241);
    // version 11 added the subtitle-import marker on text overlays (#249);
    // version 12 added entry and overlay crop (#255); version 13 added the
    // default subtitle style and per-overlay style overrides (#250);
    // version 14 added entry background fill (#259); version 15 added
    // overlay shape masks (#266); version 16 added the project's canvas
    // preset (#273); version 17 added image overlay layers (#294); version
    // 18 added renamed library clips with their original filename (#404);
    // version 19 added chapter markers (#487); version 20 added entry and
    // overlay redaction regions (#492); version 21 added entry and overlay
    // spotlight regions (#532); version 22 added a spotlight region's soft
    // edge (#533); version 23 added shape groups (#683); version 24 added
    // arrows in shape groups (#684); version 25 added dashed and dotted
    // shape borders (#688); version 26 added overlay zooms (#699); version
    // 27 added overlay borders (#697); version 28 added overlay speed
    // segments and pauses (#700); version 29 added overlay drop shadows
    // (#698); version 30 added numbered badges in shape groups (#689);
    // version 31 added a shape group's Draw on entrance (#690); version 32
    // a Volume above 1 (#751); version 33 an overlay's Moves (#834);
    // version 34 picture effects on entries (#862); version 35 picture
    // effects on overlays (#872); version 36 an audio track's volume
    // changes (#1025); version 37 a video entry's volume changes (#1026);
    // version 38 a video overlay's volume changes (#1027); version 39 the
    // sequence's fade in from black and fade out to black (#1232); version
    // 40 an end fade's With sound (#1234); version 41 the progress bar
    // (#1292); version 42 a cleaned-up sound (#1417); version 43 a
    // text overlay's entrance (#1422); version 44 the Typewriter one (#1423);
    // version 45 a text overlay's exit (#1424).
    expect(PROJECT_SCHEMA_VERSION).toBe(45)
    expect(REFERENCES_SCHEMA_VERSION).toBe(1)
    expect(EMBEDDED_SCHEMA_VERSION).toBe(2)
    expect(IMAGES_SCHEMA_VERSION).toBe(3)
    expect(IMAGE_ENTRIES_SCHEMA_VERSION).toBe(4)
    expect(SLATE_ENTRIES_SCHEMA_VERSION).toBe(5)
    expect(PLUGINS_SCHEMA_VERSION).toBe(6)
    expect(COLOR_ADJUSTMENTS_SCHEMA_VERSION).toBe(7)
    expect(AUDIO_FADES_SCHEMA_VERSION).toBe(8)
    expect(ORIENTATION_SCHEMA_VERSION).toBe(9)
    expect(DUCKING_SCHEMA_VERSION).toBe(10)
    expect(SUBTITLE_SCHEMA_VERSION).toBe(11)
    expect(CROP_SCHEMA_VERSION).toBe(12)
    expect(SUBTITLE_STYLE_SCHEMA_VERSION).toBe(13)
    expect(BACKGROUND_FILL_SCHEMA_VERSION).toBe(14)
    expect(SHAPE_MASK_SCHEMA_VERSION).toBe(15)
    expect(CANVAS_PRESET_SCHEMA_VERSION).toBe(16)
    expect(IMAGE_OVERLAYS_SCHEMA_VERSION).toBe(17)
    expect(RENAMED_CLIPS_SCHEMA_VERSION).toBe(18)
    expect(MARKERS_SCHEMA_VERSION).toBe(19)
    expect(REDACTION_SCHEMA_VERSION).toBe(20)
    expect(SPOTLIGHT_SCHEMA_VERSION).toBe(21)
    expect(SOFT_SPOTLIGHT_SCHEMA_VERSION).toBe(22)
    expect(SHAPE_GROUPS_SCHEMA_VERSION).toBe(23)
    expect(ARROW_SHAPES_SCHEMA_VERSION).toBe(24)
    expect(LINE_STYLES_SCHEMA_VERSION).toBe(25)
    expect(OVERLAY_ZOOMS_SCHEMA_VERSION).toBe(26)
    expect(OVERLAY_BORDERS_SCHEMA_VERSION).toBe(27)
    expect(OVERLAY_REMAPS_SCHEMA_VERSION).toBe(28)
    expect(OVERLAY_SHADOWS_SCHEMA_VERSION).toBe(29)
    expect(BADGE_SHAPES_SCHEMA_VERSION).toBe(30)
    expect(DRAW_ON_SCHEMA_VERSION).toBe(31)
    expect(BOOSTED_VOLUME_SCHEMA_VERSION).toBe(32)
    expect(OVERLAY_MOVES_SCHEMA_VERSION).toBe(33)
    expect(PICTURE_EFFECTS_SCHEMA_VERSION).toBe(34)
    expect(PROJECT_FORMAT).toBe('browser-video-editor-project')
  })

  it('still writes references-only files at version 1, with no media section', async () => {
    // Older builds must keep opening files that embed nothing — the lowest
    // version that can represent the content is the one written.
    const document = await gunzipJson(await serializeProject(library, timeline))
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(document).not.toHaveProperty('media')
  })

  it('refuses a file from a newer schema version with a clear error', async () => {
    const newer = { ...validDocument(), schemaVersion: PROJECT_SCHEMA_VERSION + 1 }
    await expectRefusal(await gzipJson(newer), 'newer version', `version ${PROJECT_SCHEMA_VERSION + 1}`)
  })

  it('ignores unknown extra keys within a known version', async () => {
    const withExtras = {
      ...validDocument(),
      futureField: { anything: true },
    }
    const result = await deserializeProject(await gzipJson(withExtras))
    expect(result).toEqual({ ok: true, project: expectedProject })
  })

  it('ignores a media key on a version-1 file', async () => {
    // Only version 2 declares embedded media; on version 1 the key is an
    // unknown extra from some foreign writer, not something to validate.
    const foreign = { ...validDocument(), media: { c1: 'nonsense' } }
    const result = await deserializeProject(await gzipJson(foreign))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.media).toBeUndefined()
  })
})

describe('embedded media (schema version 2)', () => {
  const base64Of = (bytes: Uint8Array): string =>
    btoa(String.fromCharCode(...bytes))

  /** A valid embedded document to mutate — honest: taken from the serializer. */
  const embeddedDocument = async () =>
    (await gunzipJson(await serializeProject(library, timeline, fixtureMedia()))) as {
      schemaVersion: number
      media: Record<
        string,
        { byteLength: number; crc32: string; mimeType?: string; data: string }
      >
    } & Record<string, unknown>

  it('round-trips media byte-for-byte, alongside the full editing state', async () => {
    const media = fixtureMedia()
    const bytes = await serializeProject(library, timeline, media)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).toEqual(expectedProject)
      expect(result.media).toEqual(media)
    }
  })

  it('writes schema version 2 with a media entry per clip', async () => {
    const document = await embeddedDocument()
    expect(document.schemaVersion).toBe(EMBEDDED_SCHEMA_VERSION)
    expect(Object.keys(document.media).sort()).toEqual(['c1', 'c2'])
    expect(document.media.c1.byteLength).toBe(2048)
    expect(document.media.c1.mimeType).toBe('video/mp4')
    expect(document.media.c2.byteLength).toBe(1024)
  })

  it('round-trips media with no mimeType', async () => {
    const media = new Map<string, ClipMedia>([
      ['c1', { bytes: pseudoRandomBytes(64, 7) }],
      ['c2', { bytes: pseudoRandomBytes(32, 8) }],
    ])
    const result = await deserializeProject(await serializeProject(library, timeline, media))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.media).toEqual(media)
  })

  it('refuses to serialize when a clip has no media bytes', async () => {
    const partial = new Map([['c1', { bytes: pseudoRandomBytes(16, 1) }]])
    await expect(serializeProject(library, timeline, partial)).rejects.toThrow(
      'no media bytes supplied for clip "c2"',
    )
  })

  it('refuses to serialize media for a clip that is not in the library', async () => {
    const extra = fixtureMedia()
    extra.set('c3', { bytes: pseudoRandomBytes(16, 3) })
    await expect(serializeProject(library, timeline, extra)).rejects.toThrow(
      'media bytes supplied for clip "c3" which is not in the library',
    )
  })

  const embeddedMutations: [
    string,
    (document: Awaited<ReturnType<typeof embeddedDocument>>) => void,
    string,
  ][] = [
    [
      'a version-2 file without a media section',
      (d) => delete (d as Record<string, unknown>).media,
      'the "media" section is missing',
    ],
    [
      'media missing one clip',
      (d) => delete d.media.c2,
      'media is missing the bytes for clip "c2" ("city.webm")',
    ],
    [
      'media for an unknown clip',
      (d) => (d.media.zzz = { ...d.media.c1 }),
      'media["zzz"] does not match any clip',
    ],
    [
      'media that is not base64',
      (d) => (d.media.c1.data = '!!! not base64 !!!'),
      'media["c1"].data is not valid base64',
    ],
    [
      'a truncated media payload',
      (d) => (d.media.c1.data = base64Of(pseudoRandomBytes(2048, 1).subarray(0, 512))),
      'media["c1"] is truncated: it declares 2048 bytes but 512 decoded',
    ],
    [
      'a mutated media payload of the right length',
      (d) => (d.media.c1.data = base64Of(pseudoRandomBytes(2048, 99))),
      'media["c1"] failed its integrity check',
    ],
    [
      'a non-integer declared byteLength',
      (d) => (d.media.c1.byteLength = 1.5),
      'media["c1"].byteLength must be an integer',
    ],
    [
      'a malformed crc32',
      (d) => (d.media.c1.crc32 = 'not hex!'),
      'media["c1"].crc32 must be an 8-digit lowercase hex string',
    ],
    [
      'media data that is not a string',
      (d) => ((d.media.c1 as Record<string, unknown>).data = 42),
      'media["c1"].data must be a string',
    ],
  ]
  for (const [label, mutate, mention] of embeddedMutations) {
    it(`refuses ${label}`, async () => {
      const document = await embeddedDocument()
      mutate(document)
      await expectRefusal(await gzipJson(document), mention)
    })
  }

  it('costs little beyond the media itself (#97 size budget)', async () => {
    // Incompressible media is the honest worst case: gzip cannot shrink it,
    // so the budget measures pure format overhead — chiefly how much of
    // base64's 4/3 inflation the gzip stage wins back.
    const mediaBytes = 300_000
    const media = new Map<string, ClipMedia>([
      ['c1', { bytes: pseudoRandomBytes(200_000, 11), mimeType: 'video/mp4' }],
      ['c2', { bytes: pseudoRandomBytes(100_000, 12), mimeType: 'video/webm' }],
    ])
    const references = await serializeProject(library, timeline)
    const embedded = await serializeProject(library, timeline, media)
    expect(embedded.length).toBeLessThanOrEqual(1.15 * (mediaBytes + references.length))
  })
})

describe('project file corruption', () => {
  it('refuses bytes that are not gzip', async () => {
    await expectRefusal(
      Uint8Array.from('not gzip at all', (char) => char.charCodeAt(0)),
      'not valid gzip',
    )
  })

  it('refuses a truncated file', async () => {
    const bytes = await serializeProject(library, timeline)
    await expectRefusal(bytes.slice(0, Math.floor(bytes.length / 2)))
  })

  it('refuses gzip of invalid JSON', async () => {
    const stream = new CompressionStream('gzip')
    const writer = stream.writable.getWriter()
    void writer.write(new TextEncoder().encode('{"format": '))
    void writer.close()
    const chunks: Uint8Array<ArrayBuffer>[] = []
    const reader = stream.readable.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
    }
    const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
    let offset = 0
    for (const chunk of chunks) {
      out.set(chunk, offset)
      offset += chunk.length
    }
    await expectRefusal(out, 'not valid JSON')
  })

  it('refuses a gzip whose JSON lacks the format marker', async () => {
    await expectRefusal(await gzipJson({ some: 'other file' }), 'format marker')
  })

  it('refuses a non-integer schema version', async () => {
    await expectRefusal(
      await gzipJson({ ...validDocument(), schemaVersion: 1.5 }),
      'schemaVersion',
    )
  })

  const mutations: [string, (document: ReturnType<typeof validDocument>) => void, string][] = [
    ['a clip without a name', (d) => delete (d.clips[0] as Partial<(typeof d.clips)[0]>).name, 'clips[0].name'],
    ['a non-finite duration', (d) => (d.clips[0].duration = Number.NaN), 'clips[0].duration'],
    ['a duplicated clip id', (d) => (d.clips[1].id = d.clips[0].id), 'duplicated'],
    ['an entry with an empty trim range', (d) => (d.timeline.entries[0].inPoint = 9), 'inPoint must be less than outPoint'],
    ['an entry trimmed past its duration', (d) => (d.timeline.entries[0].outPoint = 100), 'must not exceed the clip duration'],
    ['an entry referencing a missing clip', (d) => (d.timeline.entries[0].clipId = 'nope'), 'does not match any clip'],
    // Whether a transition type is *known* is a registry question the open
    // flow answers after plugin dependencies settle (#199); parse enforces
    // structure only, so an empty id is still refused here (by asString).
    ['an empty transition type', (d) => ((d.timeline.transitions[0] as { type: string }).type = ''), 'transitions[0].type must be a non-empty string'],
    ['a transition referencing a missing entry', (d) => (d.timeline.transitions[0].afterId = 'nope'), 'does not match any timeline entry'],
    ['duplicate transitions on one boundary', (d) => d.timeline.transitions.push({ ...d.timeline.transitions[0] }), 'duplicates the transition'],
    ['a zoom that does not magnify', (d) => (d.timeline.zooms[0].scale = 1), 'scale must be greater than 1'],
    ['a zoom centre outside the frame', (d) => (d.timeline.zooms[0].centerX = 1.2), 'between 0 and 1'],
    ['a duplicated zoom id', (d) => d.timeline.zooms.push({ ...d.timeline.zooms[0] }), 'is duplicated'],
    ['entries that are not an array', (d) => ((d.timeline as { entries: unknown }).entries = 'zero'), 'must be an array'],
  ]
  for (const [label, mutate, mention] of mutations) {
    it(`refuses ${label}`, async () => {
      const document = validDocument()
      mutate(document)
      await expectRefusal(await gzipJson(document), mention)
    })
  }
})

describe('project file compression', () => {
  it('is materially smaller than the raw JSON of a representative project', async () => {
    // A representative session: dozens of clips and entries with trims,
    // transitions, and zooms. The compressed file must beat half the raw
    // JSON size — in practice gzip does far better on JSON's repetition.
    const clips = Array.from({ length: 30 }, (_, index) => ({
      id: `clip-${index}`,
      name: `recording-2026-08-${String(index + 1).padStart(2, '0')}.webm`,
      duration: 30 + index * 0.775,
      url: `blob:session/${index}`,
      kind: 'video' as const,
    }))
    const entries = clips.map((clip, index) => ({
      id: `entry-${index}`,
      clipId: clip.id,
      name: clip.name,
      duration: clip.duration,
      url: clip.url,
      inPoint: index * 0.125,
      outPoint: clip.duration - index * 0.25,
    }))
    const big: TimelineState = {
      entries,
      transitions: entries.slice(1).map((entry, index) => ({
        beforeId: entries[index].id,
        afterId: entry.id,
        type: index % 2 === 0 ? 'crossfade' : 'slide-from-right',
        duration: 0.5,
      })),
      zooms: entries
        .filter((_, index) => index % 3 === 0)
        .map((entry) => ({
          id: `zoom-of-${entry.id}`,
          entryId: entry.id,
          start: 1,
          rampIn: 0.5,
          hold: 2,
          rampOut: 0.5,
          scale: 2.5,
          centerX: 0.3,
          centerY: 0.6,
        })),
    }
    const bytes = await serializeProject({ clips, failures: [] }, big)
    const raw = JSON.stringify({
      clips: clips.map(({ id, name, duration }) => ({ id, name, duration })),
      timeline: big,
    })
    expect(bytes.length).toBeLessThan(raw.length / 2)
    // And it still round-trips.
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
  })
})

describe('backwards compatibility', () => {
  // The committed v1 fixture must deserialize forever: any future format
  // change has to keep this test passing (adding fixtures for new versions,
  // never deleting old ones) — that is what makes "older saved files still
  // open" (#71) permanently checkable. The fixture was produced by
  // serializeProject at schema version 1; regenerate ONLY by adding a new
  // fixture for a NEW version, never by rewriting this one.
  it('deserializes the committed v1 fixture', async () => {
    // The fixture is committed base64-encoded (a text file survives every
    // tool in the chain; the app tsconfig has no node:fs types for reading
    // a binary directly).
    const bytes = Uint8Array.from(atob(fixtureV1Base64.trim()), (char) => char.charCodeAt(0))
    const result = await deserializeProject(bytes)
    expect(result).toEqual({ ok: true, project: fixtureExpectedProject })
  })

  it('deserializes the committed v1 audio-tracks fixture (#102)', async () => {
    // Same never-rewrite contract as the other fixtures: this pins that
    // files saved when audio tracks landed keep opening forever.
    const bytes = Uint8Array.from(atob(fixtureV1AudioBase64.trim()), (char) => char.charCodeAt(0))
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: [
          { id: 'v1', name: 'holiday.mp4', duration: 12, kind: 'video' },
          { id: 'a1', name: 'music.mp3', duration: 185, kind: 'audio' },
          { id: 'a2', name: 'voice.wav', duration: 30, kind: 'audio' },
        ],
        timeline: {
          entries: [
            { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 12 },
          ],
          transitions: [],
          zooms: [],
          audioTracks: [
            { id: 't1', clipId: 'a1', name: 'music.mp3', duration: 185, offset: 0, inPoint: 10, outPoint: 40 },
            { id: 't2', clipId: 'a2', name: 'voice.wav', duration: 30, offset: 5, inPoint: 0, outPoint: 3.5 },
          ],
        },
      },
    })
  })

  it('deserializes the committed v1 gain fixture (#104)', async () => {
    // Same never-rewrite contract as the other fixtures: this pins that
    // files saved when volume/mute/fade fields landed keep opening forever.
    const bytes = Uint8Array.from(atob(fixtureV1GainBase64.trim()), (char) => char.charCodeAt(0))
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: [
          { id: 'v1', name: 'holiday.mp4', duration: 12, kind: 'video' },
          { id: 'a1', name: 'music.mp3', duration: 185, kind: 'audio' },
        ],
        timeline: {
          entries: [
            { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 12, volume: 0.75 },
            { id: 'e2', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 6, muted: true },
          ],
          transitions: [],
          zooms: [],
          audioTracks: [
            { id: 't1', clipId: 'a1', name: 'music.mp3', duration: 185, offset: 2, inPoint: 10, outPoint: 40, volume: 0.5, fadeIn: 2, fadeOut: 3 },
          ],
        },
      },
    })
  })

  it('deserializes the committed v2 embedded-media fixture, media byte-for-byte', async () => {
    // Same never-rewrite contract as the v1 fixture. Its media bytes are
    // pseudoRandomBytes(2048, 1) / (1024, 2) — re-derived here rather than
    // committed separately, so byte-identity stays checkable forever.
    const bytes = Uint8Array.from(atob(fixtureV2Base64.trim()), (char) => char.charCodeAt(0))
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).toEqual(fixtureExpectedProject)
      expect(result.media).toEqual(fixtureMedia())
    }
  })

  /** What both committed v3 image fixtures (#137) deserialize to. */
  const fixtureV3ExpectedProject: Project = {
    clips: [
      { id: 'v1', name: 'holiday.mp4', duration: 12, kind: 'video' },
      { id: 'i1', name: 'logo.png', duration: 0, kind: 'image', width: 640, height: 480 },
    ],
    timeline: {
      entries: [
        { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 12 },
      ],
      transitions: [],
      zooms: [],
      audioTracks: [],
    },
  }

  it('deserializes the committed v3 image references-only fixture (#137)', async () => {
    // Same never-rewrite contract as the other fixtures: this pins that
    // references-only files saved when images landed keep opening forever —
    // including that version 3 with no media section means references-only.
    const bytes = Uint8Array.from(atob(fixtureV3ImageReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({ ok: true, project: fixtureV3ExpectedProject })
  })

  it('deserializes the committed v3 image embedded fixture, media byte-for-byte (#137)', async () => {
    // Its media bytes are pseudoRandomBytes(64, 5) / (48, 6), re-derived
    // here so byte-identity stays checkable forever.
    const bytes = Uint8Array.from(atob(fixtureV3ImageEmbeddedBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).toEqual(fixtureV3ExpectedProject)
      expect(result.media).toEqual(
        new Map<string, ClipMedia>([
          ['v1', { bytes: pseudoRandomBytes(64, 5), mimeType: 'video/mp4' }],
          ['i1', { bytes: pseudoRandomBytes(48, 6), mimeType: 'image/png' }],
        ]),
      )
    }
  })

  /** What both committed v4 image-entry fixtures (#140) deserialize to. */
  const fixtureV4ExpectedProject: Project = {
    clips: [
      { id: 'v1', name: 'holiday.mp4', duration: 12, kind: 'video' },
      { id: 'i1', name: 'logo.png', duration: 0, kind: 'image', width: 640, height: 480 },
    ],
    timeline: {
      entries: [
        { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 4 },
        { id: 'e2', clipId: 'i1', name: 'logo.png', duration: 5, inPoint: 0, outPoint: 5, kind: 'image' },
      ],
      transitions: [{ beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 }],
      zooms: [
        { id: 'z1', entryId: 'e2', start: 1, rampIn: 0.5, hold: 1, rampOut: 0.5, scale: 2, centerX: 0.5, centerY: 0.5 },
      ],
      audioTracks: [],
    },
  }

  it('deserializes the committed v4 image-entry references-only fixture (#140)', async () => {
    // Pins that files placing stills on the timeline — with a transition
    // into the still and a zoom on it — keep opening forever, and that
    // version 4 with no media section means references-only.
    const bytes = Uint8Array.from(atob(fixtureV4ImageEntryReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({ ok: true, project: fixtureV4ExpectedProject })
  })

  it('deserializes the committed v4 image-entry embedded fixture, media byte-for-byte (#140)', async () => {
    // Its media bytes are pseudoRandomBytes(64, 7) / (48, 8), re-derived
    // here so byte-identity stays checkable forever.
    const bytes = Uint8Array.from(atob(fixtureV4ImageEntryEmbeddedBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).toEqual(fixtureV4ExpectedProject)
      expect(result.media).toEqual(
        new Map<string, ClipMedia>([
          ['v1', { bytes: pseudoRandomBytes(64, 7), mimeType: 'video/mp4' }],
          ['i1', { bytes: pseudoRandomBytes(48, 8), mimeType: 'image/png' }],
        ]),
      )
    }
  })

  /** What both committed v5 slate fixtures (#143) deserialize to. */
  const fixtureV5ExpectedProject: Project = {
    clips: [{ id: 'v1', name: 'holiday.mp4', duration: 12, kind: 'video' }],
    timeline: {
      entries: [
        { id: 's1', clipId: '', name: 'Color slate', duration: 5, inPoint: 0, outPoint: 5, kind: 'slate', color: '#ff0000' },
        { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, inPoint: 0, outPoint: 4 },
      ],
      transitions: [{ beforeId: 's1', afterId: 'e1', type: 'crossfade', duration: 1 }],
      zooms: [],
      audioTracks: [],
    },
  }

  it('deserializes the committed v5 slate references-only fixture (#143)', async () => {
    // Pins that files carrying a color slate — the customer's red-opener
    // example, crossfading into a clip — keep opening forever, and that
    // version 5 with no media section means references-only.
    const bytes = Uint8Array.from(atob(fixtureV5SlateReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({ ok: true, project: fixtureV5ExpectedProject })
  })

  it('deserializes the committed v6 plugin-dependencies fixture (#197)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // recording plugin dependencies keep opening forever. The fixture is the
    // standard references project plus plugins: ["sample-webm"], so its
    // expectation re-derives from expectedProject (the fixture was written
    // by the current serializer, whose zooms carry ids).
    const bytes = Uint8Array.from(atob(fixtureV6PluginsReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: { ...expectedProject, plugins: ['sample-webm'] },
    })
  })

  it('deserializes the committed v5 slate embedded fixture, media byte-for-byte (#143)', async () => {
    // Its media bytes are pseudoRandomBytes(64, 9), re-derived here so
    // byte-identity stays checkable forever; the slate itself embeds nothing.
    const bytes = Uint8Array.from(atob(fixtureV5SlateEmbeddedBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).toEqual(fixtureV5ExpectedProject)
      expect(result.media).toEqual(
        new Map<string, ClipMedia>([
          ['v1', { bytes: pseudoRandomBytes(64, 9), mimeType: 'video/mp4' }],
        ]),
      )
    }
  })
})

describe('time-remap effects in project files (#138)', () => {
  const remappedTimeline: TimelineState = {
    ...timeline,
    remaps: [
      { id: 'r1', entryId: 'e1', kind: 'speed', start: 1, end: 3, factor: 0.5 },
      { id: 'r2', entryId: 'e2', kind: 'pause', at: 2, hold: 1.5 },
    ],
  }
  const expectedRemappedProject: Project = {
    ...expectedProject,
    timeline: { ...expectedProject.timeline, remaps: remappedTimeline.remaps! },
  }

  it('round-trips remap effects in a references-only file without a version bump', async () => {
    const bytes = await serializeProject(library, remappedTimeline)
    const document = await gunzipJson(bytes)
    // Additive within the version, exactly like transitions and zooms: an
    // older build ignores the unknown key rather than refusing the file.
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(await deserializeProject(bytes)).toEqual({ ok: true, project: expectedRemappedProject })
  })

  it('round-trips remap effects in an embedded file', async () => {
    const media = fixtureMedia()
    const bytes = await serializeProject(library, remappedTimeline, media)
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(EMBEDDED_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).toEqual(expectedRemappedProject)
      expect(result.media).toBeDefined()
    }
  })

  it('writes the remaps key only while effects exist, keeping remap-free files unchanged', async () => {
    const withRemaps = await gunzipJson(await serializeProject(library, remappedTimeline))
    expect((withRemaps.timeline as Record<string, unknown>).remaps).toEqual([
      { id: 'r1', entryId: 'e1', kind: 'speed', start: 1, end: 3, factor: 0.5 },
      { id: 'r2', entryId: 'e2', kind: 'pause', at: 2, hold: 1.5 },
    ])
    const without = await gunzipJson(await serializeProject(library, timeline))
    expect(without.timeline as Record<string, unknown>).not.toHaveProperty('remaps')
  })

  it('a file without the remaps key parses without one, like every pre-#138 file', async () => {
    const result = await deserializeProject(await gzipJson(validDocument()))
    expect(result).toEqual({ ok: true, project: expectedProject })
    if (result.ok) expect(result.project.timeline).not.toHaveProperty('remaps')
  })

  it('refuses an effect for an unknown timeline entry', async () => {
    const document = validDocument()
    ;(document.timeline as { remaps?: unknown }).remaps = [
      { id: 'r1', entryId: 'ghost', kind: 'pause', at: 0, hold: 1 },
    ]
    await expectRefusal(await gzipJson(document), 'does not match any timeline entry')
  })

  it('refuses an effect on a still entry', async () => {
    const document = validDocument()
    ;(document.timeline as { entries: Record<string, unknown>[] }).entries.push({
      id: 's1',
      name: 'Color slate',
      duration: 5,
      inPoint: 0,
      outPoint: 5,
      color: '#ff0000',
    })
    ;(document.timeline as { remaps?: unknown }).remaps = [
      { id: 'r1', entryId: 's1', kind: 'pause', at: 0, hold: 1 },
    ]
    await expectRefusal(
      await gzipJson(document),
      'references a still entry, but time remapping applies to video entries only',
    )
  })

  it('refuses an unknown effect kind', async () => {
    const document = validDocument()
    ;(document.timeline as { remaps?: unknown }).remaps = [
      { id: 'r1', entryId: 'e1', kind: 'reverse', at: 0, hold: 1 },
    ]
    await expectRefusal(await gzipJson(document), 'timeline.remaps[0].kind "reverse" is unknown')
  })

  it('refuses malformed effects field by field', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ id: 'r1', entryId: 'e1', kind: 'speed', start: 1, end: 3, factor: 0 }, 'factor must be greater than 0'],
      [{ id: 'r1', entryId: 'e1', kind: 'speed', start: 1, end: 3, factor: -2 }, 'factor must be greater than 0'],
      [{ id: 'r1', entryId: 'e1', kind: 'speed', start: 3, end: 3, factor: 1 }, 'source range is empty'],
      [{ id: 'r1', entryId: 'e1', kind: 'speed', start: 4, end: 3, factor: 1 }, 'source range is empty'],
      [{ id: 'r1', entryId: 'e1', kind: 'speed', start: -1, end: 3, factor: 1 }, 'must not be negative'],
      [{ id: 'r1', entryId: 'e1', kind: 'speed', start: 1, end: 'x', factor: 1 }, 'must be a finite number'],
      [{ id: 'r1', entryId: 'e1', kind: 'pause', at: 0, hold: 0 }, 'hold must be greater than 0'],
      [{ id: 'r1', entryId: 'e1', kind: 'pause', at: -1, hold: 1 }, 'must not be negative'],
      [{ id: 'r1', entryId: 'e1', kind: 'pause', at: 0 }, 'must be a finite number'],
      [{ id: 'r1', entryId: 'e1', kind: 'pause', hold: 1 }, 'at must be a finite number'],
      [{ entryId: 'e1', kind: 'pause', at: 0, hold: 1 }, 'timeline.remaps[0].id'],
      [{ id: 'r1', kind: 'pause', at: 0, hold: 1 }, 'timeline.remaps[0].entryId'],
    ]
    for (const [remap, mention] of cases) {
      const document = validDocument()
      ;(document.timeline as { remaps?: unknown }).remaps = [remap]
      await expectRefusal(await gzipJson(document), mention)
    }
  })

  it('refuses duplicated effect ids', async () => {
    const document = validDocument()
    ;(document.timeline as { remaps?: unknown }).remaps = [
      { id: 'r1', entryId: 'e1', kind: 'pause', at: 0, hold: 1 },
      { id: 'r1', entryId: 'e2', kind: 'speed', start: 0, end: 1, factor: 2 },
    ]
    await expectRefusal(await gzipJson(document), 'timeline.remaps[1].id "r1" is duplicated')
  })

  it('does not refuse overlapping windows — open-time normalization resolves them', async () => {
    const document = validDocument()
    ;(document.timeline as { remaps?: unknown }).remaps = [
      { id: 'r1', entryId: 'e1', kind: 'speed', start: 0, end: 5, factor: 0.5 },
      { id: 'r2', entryId: 'e1', kind: 'speed', start: 3, end: 7, factor: 2 },
    ]
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
  })
})

describe('text overlays in project files (#139)', () => {
  const overlay = {
    id: 't1',
    content: 'Hello\nworld',
    offset: 1,
    duration: 3,
    x: 0.5,
    y: 0.25,
    font: 'serif',
    size: 0.1,
    color: '#00ff88',
    bold: true,
    italic: false,
  } as const
  const textTimeline: TimelineState = { ...timeline, texts: [overlay] }
  const expectedTextProject: Project = {
    ...expectedProject,
    timeline: { ...expectedProject.timeline, texts: [overlay] },
  }

  it('round-trips overlays in a references-only file without a version bump', async () => {
    const bytes = await serializeProject(library, textTimeline)
    const document = await gunzipJson(bytes)
    // Additive within the version, exactly like remaps (#138): an older
    // build ignores the unknown key rather than refusing the file.
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(await deserializeProject(bytes)).toEqual({ ok: true, project: expectedTextProject })
  })

  it('round-trips overlays in an embedded file', async () => {
    const media = fixtureMedia()
    const bytes = await serializeProject(library, textTimeline, media)
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(EMBEDDED_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project).toEqual(expectedTextProject)
      expect(result.media).toBeDefined()
    }
  })

  it('writes the texts key only while overlays exist, keeping text-free files unchanged', async () => {
    const withTexts = await gunzipJson(await serializeProject(library, textTimeline))
    expect((withTexts.timeline as Record<string, unknown>).texts).toEqual([overlay])
    const without = await gunzipJson(await serializeProject(library, timeline))
    expect(without.timeline as Record<string, unknown>).not.toHaveProperty('texts')
  })

  it('a file without the texts key parses without one, like every pre-#139 file', async () => {
    const result = await deserializeProject(await gzipJson(validDocument()))
    expect(result).toEqual({ ok: true, project: expectedProject })
    if (result.ok) expect(result.project.timeline).not.toHaveProperty('texts')
  })

  it('refuses a missing font and a malformed color by name', async () => {
    for (const [patch, mention] of [
      // Whether a font is *known* is the open flow's check once plugins are
      // settled (#859); the parse refuses only what is not a font id at all.
      [{ font: '' }, 'timeline.texts[0].font must be a non-empty string'],
      [{ font: 7 }, 'timeline.texts[0].font must be a non-empty string'],
      [{ color: '#FFFFFF' }, 'is not a lowercase #rrggbb color'],
      [{ color: 'white' }, 'is not a lowercase #rrggbb color'],
    ] as const) {
      const document = validDocument()
      ;(document.timeline as { texts?: unknown }).texts = [{ ...overlay, ...patch }]
      await expectRefusal(await gzipJson(document), mention)
    }
  })

  it('parses a font id no registered font covers, leaving it to the open flow (#859)', async () => {
    // A pack font's plugin may be one this file is about to prompt for, so
    // the parse cannot know it; ProjectControls refuses it after the gate.
    const document = validDocument()
    ;(document.timeline as { texts?: unknown }).texts = [{ ...overlay, font: 'pack-script' }]
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok && result.project.timeline.texts?.[0].font).toBe('pack-script')
  })

  it('refuses malformed overlays field by field', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ ...overlay, content: '' }, 'content must be a non-empty string'],
      [{ ...overlay, duration: 0 }, 'duration must be greater than 0'],
      [{ ...overlay, offset: -1 }, 'must not be negative'],
      [{ ...overlay, x: 1.5 }, 'x must be between 0 and 1'],
      [{ ...overlay, y: -0.5 }, 'y must be between 0 and 1'],
      [{ ...overlay, size: 0 }, 'size must be between'],
      [{ ...overlay, size: 2 }, 'size must be between'],
      [{ ...overlay, bold: 'yes' }, 'bold must be a boolean'],
      [{ ...overlay, italic: 1 }, 'italic must be a boolean'],
      [{ ...overlay, id: undefined }, 'timeline.texts[0].id'],
    ]
    for (const [text, mention] of cases) {
      const document = validDocument()
      ;(document.timeline as { texts?: unknown }).texts = [text]
      await expectRefusal(await gzipJson(document), mention)
    }
  })

  it('refuses duplicated overlay ids', async () => {
    const document = validDocument()
    ;(document.timeline as { texts?: unknown }).texts = [overlay, { ...overlay, content: 'Again' }]
    await expectRefusal(await gzipJson(document), 'timeline.texts[1].id "t1" is duplicated')
  })

  it('round-trips fades, writes them only when set, and refuses negatives (#177)', async () => {
    const fading = { ...overlay, fadeIn: 0.5, fadeOut: 1 }
    const bytes = await serializeProject(library, { ...timeline, texts: [fading] })
    expect((await gunzipJson(bytes)).timeline).toMatchObject({ texts: [fading] })
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline.texts).toEqual([fading])

    // Fade-free overlays keep the file's shape from before #177 — the keys
    // are simply absent, and parse as absent (meaning 0).
    const withoutFades = await gunzipJson(await serializeProject(library, textTimeline))
    expect((withoutFades.timeline as { texts: object[] }).texts[0]).not.toHaveProperty('fadeIn')
    expect((withoutFades.timeline as { texts: object[] }).texts[0]).not.toHaveProperty('fadeOut')

    const document = validDocument()
    ;(document.timeline as { texts?: unknown }).texts = [{ ...overlay, fadeIn: -1 }]
    await expectRefusal(await gzipJson(document), 'timeline.texts[0].fadeIn must not be negative')
  })
})

describe('overlay video layers in project files (#145)', () => {
  const stored = {
    id: 'v1',
    clipId: 'c2',
    name: 'city.webm',
    duration: 4,
    offset: 1.5,
    inPoint: 0.5,
    outPoint: 3,
    x: 0.6,
    y: 0.6,
    width: 0.35,
    height: 0.35,
    volume: 0.5,
    muted: true,
  } as const
  const overlayTimeline: TimelineState = {
    ...timeline,
    videoOverlays: [{ ...stored, url: 'blob:session/c2' }],
  }
  const expectedOverlayProject: Project = {
    ...expectedProject,
    timeline: { ...expectedProject.timeline, videoOverlays: [stored] },
  }

  it('round-trips overlays in a references-only file without a version bump or url', async () => {
    const bytes = await serializeProject(library, overlayTimeline)
    const document = await gunzipJson(bytes)
    // Additive within the version, like remaps (#138) and texts (#139).
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(await deserializeProject(bytes)).toEqual({ ok: true, project: expectedOverlayProject })
    // The session-bound object URL never reaches the file.
    const written = (document.timeline as { videoOverlays: unknown[] }).videoOverlays[0]
    expect(written).not.toHaveProperty('url')
  })

  it('round-trips overlays in an embedded file', async () => {
    const bytes = await serializeProject(library, overlayTimeline, fixtureMedia())
    expect((await gunzipJson(bytes)).schemaVersion).toBe(EMBEDDED_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project).toEqual(expectedOverlayProject)
  })

  it('omits absent gain fields, and the key itself while no overlays exist', async () => {
    const bare = { ...stored, url: 'blob:session/c2' } as Record<string, unknown>
    delete bare.volume
    delete bare.muted
    const document = await gunzipJson(
      await serializeProject(library, { ...timeline, videoOverlays: [bare as never] }),
    )
    const written = (document.timeline as { videoOverlays: Record<string, unknown>[] })
      .videoOverlays[0]
    expect(written).not.toHaveProperty('volume')
    expect(written).not.toHaveProperty('muted')
    const without = await gunzipJson(await serializeProject(library, timeline))
    expect(without.timeline as Record<string, unknown>).not.toHaveProperty('videoOverlays')
  })

  it('a file without the key parses without one, like every pre-#145 file', async () => {
    const result = await deserializeProject(await gzipJson(validDocument()))
    expect(result).toEqual({ ok: true, project: expectedProject })
    if (result.ok) expect(result.project.timeline).not.toHaveProperty('videoOverlays')
  })

  it('refuses malformed overlays field by field', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ ...stored, clipId: 'missing' }, 'does not match any clip'],
      [{ ...stored, clipId: 'c9' }, 'does not match any clip'],
      [{ ...stored, duration: 0 }, 'duration must be greater than 0'],
      [{ ...stored, offset: -1 }, 'must not be negative'],
      [{ ...stored, inPoint: 3, outPoint: 3 }, 'trim range is empty'],
      [{ ...stored, outPoint: 99 }, 'outPoint must not exceed the clip duration'],
      [{ ...stored, width: 0 }, 'width must be within (0, 1]'],
      [{ ...stored, height: 1.5 }, 'height must be within (0, 1]'],
      [{ ...stored, x: 0.8 }, 'places the rectangle beyond the frame edge'],
      [{ ...stored, y: 0.9 }, 'places the rectangle beyond the frame edge'],
      [{ ...stored, volume: 5 }, 'volume'],
      [{ ...stored, muted: 'yes' }, 'muted must be a boolean'],
      [{ ...stored, id: undefined }, 'timeline.videoOverlays[0].id'],
    ]
    for (const [overlay, mention] of cases) {
      const document = validDocument()
      ;(document.timeline as { videoOverlays?: unknown }).videoOverlays = [overlay]
      await expectRefusal(await gzipJson(document), mention)
    }
  })

  it('refuses an overlay referencing a non-video clip', async () => {
    const document = validDocument()
    ;(document.clips as unknown as Record<string, unknown>[]).push({
      id: 'a1',
      name: 'song.mp3',
      duration: 30,
      kind: 'audio',
    })
    ;(document.timeline as { videoOverlays?: unknown }).videoOverlays = [
      { ...stored, clipId: 'a1', duration: 30, outPoint: 3 },
    ]
    await expectRefusal(
      await gzipJson(document),
      'references an audio clip, but overlay layers carry video only',
    )
  })

  it('refuses duplicated overlay ids', async () => {
    const document = validDocument()
    ;(document.timeline as { videoOverlays?: unknown }).videoOverlays = [
      stored,
      { ...stored, x: 0.1 },
    ]
    await expectRefusal(await gzipJson(document), 'timeline.videoOverlays[1].id "v1" is duplicated')
  })
})

describe('color adjustments in project files (#192, schema version 7)', () => {
  const adjustedTimeline = (): TimelineState => ({
    ...timeline,
    entries: [
      { ...timeline.entries[0], colorAdjustments: { brightness: 150, look: 'sepia' } },
      ...timeline.entries.slice(1),
    ],
  })
  const overlayAdjustedTimeline = (): TimelineState => ({
    ...timeline,
    videoOverlays: [
      {
        id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4, url: 'blob:session/c2',
        offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
        colorAdjustments: { saturation: 0 },
      },
    ],
  })

  it('writes version 7 with the adjustments exactly when any exist, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(library, adjustedTimeline()))
    expect(references.schemaVersion).toBe(COLOR_ADJUSTMENTS_SCHEMA_VERSION)
    expect(references).not.toHaveProperty('media')
    const embedded = await gunzipJson(
      await serializeProject(library, adjustedTimeline(), fixtureMedia()),
    )
    expect(embedded.schemaVersion).toBe(COLOR_ADJUSTMENTS_SCHEMA_VERSION)
    expect(embedded).toHaveProperty('media')
    // An adjusted overlay alone forces version 7 too.
    const overlayOnly = await gunzipJson(await serializeProject(library, overlayAdjustedTimeline()))
    expect(overlayOnly.schemaVersion).toBe(COLOR_ADJUSTMENTS_SCHEMA_VERSION)
  })

  it('an adjustment-free project stays byte-identical to earlier output', async () => {
    const withKeylessEntries = await serializeProject(library, timeline)
    const document = await gunzipJson(withKeylessEntries)
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(JSON.stringify(document)).not.toContain('colorAdjustments')
  })

  it('round-trips adjustments on entries and overlays', async () => {
    const result = await deserializeProject(
      await serializeProject(library, {
        ...adjustedTimeline(),
        videoOverlays: overlayAdjustedTimeline().videoOverlays,
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries[0].colorAdjustments).toEqual({
        brightness: 150,
        look: 'sepia',
      })
      expect(result.project.timeline.entries[1].colorAdjustments).toBeUndefined()
      expect(result.project.timeline.videoOverlays?.[0].colorAdjustments).toEqual({ saturation: 0 })
    }
  })

  it('pre-#192 files (and adjustment-free files since) open unadjusted', async () => {
    const result = await deserializeProject(await gzipJson(validDocument()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(
        result.project.timeline.entries.every((entry) => entry.colorAdjustments === undefined),
      ).toBe(true)
    }
  })

  it('refuses malformed adjustments by name', async () => {
    const notRecord = validDocument()
    ;(notRecord.timeline.entries[0] as Record<string, unknown>).colorAdjustments = 'sepia'
    await expectRefusal(
      await gzipJson(notRecord),
      'timeline.entries[0].colorAdjustments must be an object',
    )

    const outOfRange = validDocument()
    ;(outOfRange.timeline.entries[0] as Record<string, unknown>).colorAdjustments = { brightness: 300 }
    await expectRefusal(
      await gzipJson(outOfRange),
      'timeline.entries[0].colorAdjustments.brightness must be between 0 and 200',
    )

    const unknownLook = validDocument()
    ;(unknownLook.timeline.entries[0] as Record<string, unknown>).colorAdjustments = { look: 'blur' }
    await expectRefusal(
      await gzipJson(unknownLook),
      'timeline.entries[0].colorAdjustments.look "blur" is unknown',
    )
  })

  it('refuses adjustments on a slate entry — its color is set directly (#143)', async () => {
    const document = validDocument()
    ;(document.timeline.entries as Record<string, unknown>[]).push({
      id: 's1',
      name: 'Color slate',
      duration: 5,
      inPoint: 0,
      outPoint: 5,
      color: '#ff0000',
      colorAdjustments: { brightness: 150 },
    })
    await expectRefusal(await gzipJson(document), 'slate entry', 'video and image entries only')
  })

  it("normalizes a foreign writer's identity values away instead of refusing", async () => {
    const document = validDocument()
    ;(document.timeline.entries[0] as Record<string, unknown>).colorAdjustments = {
      brightness: 100,
      contrast: 100,
      saturation: 100,
    }
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries[0].colorAdjustments).toBeUndefined()
    }
  })

  it('deserializes the committed v7 color-adjustments fixture (#192)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // carrying color adjustments keep opening forever. The fixture holds an
    // adjusted first entry (brightness + sepia), an unadjusted second, and a
    // desaturated overlay, references-only.
    const bytes = Uint8Array.from(atob(fixtureV7ColorReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          entries: [
            { ...expectedProject.timeline.entries[0], colorAdjustments: { brightness: 150, look: 'sepia' } },
            expectedProject.timeline.entries[1],
          ],
          transitions: [{ beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 }],
          zooms: [],
          audioTracks: [],
          videoOverlays: [
            {
              id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4,
              offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
              colorAdjustments: { saturation: 0 },
            },
          ],
        },
      },
    })
  })
})

describe('entry and overlay audio fades in project files (#220, schema version 8)', () => {
  const fadingTimeline = (): TimelineState => ({
    ...timeline,
    entries: [
      { ...timeline.entries[0], fadeIn: 1.5, fadeOut: 2 },
      ...timeline.entries.slice(1),
    ],
  })
  const overlayFadingTimeline = (): TimelineState => ({
    ...timeline,
    videoOverlays: [
      {
        id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4, url: 'blob:session/c2',
        offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
        fadeIn: 0.75,
      },
    ],
  })

  it('writes version 8 with the fades exactly when any exist, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(library, fadingTimeline()))
    expect(references.schemaVersion).toBe(AUDIO_FADES_SCHEMA_VERSION)
    expect(references).not.toHaveProperty('media')
    const embedded = await gunzipJson(
      await serializeProject(library, fadingTimeline(), fixtureMedia()),
    )
    expect(embedded.schemaVersion).toBe(AUDIO_FADES_SCHEMA_VERSION)
    expect(embedded).toHaveProperty('media')
    // A fading overlay alone forces version 8 too.
    const overlayOnly = await gunzipJson(await serializeProject(library, overlayFadingTimeline()))
    expect(overlayOnly.schemaVersion).toBe(AUDIO_FADES_SCHEMA_VERSION)
  })

  it('a fade-free project stays byte-identical to earlier output', async () => {
    // Audio-track fades (#104) and text fades (#177) predate version 8 and
    // must not force it — only entry/overlay fades are new.
    const document = await gunzipJson(await serializeProject(library, timeline))
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(JSON.stringify(document.timeline)).not.toContain('fadeIn')
    expect(JSON.stringify(document.timeline)).not.toContain('fadeOut')
  })

  it('audio-track fades alone stay at their pre-#220 version', async () => {
    const withTrackFades: TimelineState = {
      ...timeline,
      audioTracks: [
        {
          id: 't1', clipId: 'c1', name: 'holiday.mp4', duration: 12.375, url: 'blob:session/c1',
          offset: 0, inPoint: 0, outPoint: 10, fadeIn: 1, fadeOut: 1,
        },
      ],
    }
    const document = await gunzipJson(await serializeProject(library, withTrackFades))
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
  })

  it('round-trips fades on entries and overlays', async () => {
    const result = await deserializeProject(
      await serializeProject(library, {
        ...fadingTimeline(),
        videoOverlays: overlayFadingTimeline().videoOverlays,
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries[0]).toMatchObject({ fadeIn: 1.5, fadeOut: 2 })
      expect(result.project.timeline.entries[1].fadeIn).toBeUndefined()
      expect(result.project.timeline.entries[1].fadeOut).toBeUndefined()
      expect(result.project.timeline.videoOverlays?.[0].fadeIn).toBe(0.75)
      expect(result.project.timeline.videoOverlays?.[0].fadeOut).toBeUndefined()
    }
  })

  it('pre-#220 files (and fade-free files since) open unfaded', async () => {
    const result = await deserializeProject(await gzipJson(validDocument()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(
        result.project.timeline.entries.every(
          (entry) => entry.fadeIn === undefined && entry.fadeOut === undefined,
        ),
      ).toBe(true)
    }
  })

  it('refuses malformed fades by name', async () => {
    const negative = validDocument()
    ;(negative.timeline.entries[0] as Record<string, unknown>).fadeIn = -1
    await expectRefusal(await gzipJson(negative), 'timeline.entries[0].fadeIn must not be negative')

    const notANumber = validDocument()
    ;(notANumber.timeline.entries[0] as Record<string, unknown>).fadeOut = 'long'
    await expectRefusal(await gzipJson(notANumber), 'timeline.entries[0].fadeOut')
  })

  it('refuses fades on slate and image entries — they are soundless', async () => {
    const slate = validDocument()
    ;(slate.timeline.entries as Record<string, unknown>[]).push({
      id: 's1',
      name: 'Color slate',
      duration: 5,
      inPoint: 0,
      outPoint: 5,
      color: '#ff0000',
      fadeIn: 1,
    })
    await expectRefusal(await gzipJson(slate), 'slate entry is soundless', 'video entries only')
  })

  it('refuses malformed overlay fades by name', async () => {
    const document = validDocument()
    ;(document.timeline as unknown as Record<string, unknown>).videoOverlays = [
      {
        id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4,
        offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
        fadeOut: Number.NaN,
      },
    ]
    await expectRefusal(await gzipJson(document), 'timeline.videoOverlays[0].fadeOut')
  })

  it('deserializes the committed v8 audio-fades fixture (#220)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // carrying entry/overlay audio fades keep opening forever. The fixture
    // holds a fading first entry (fadeIn 1.5, fadeOut 2), an unfaded second,
    // and an overlay with fadeIn 0.75, references-only.
    const bytes = Uint8Array.from(atob(fixtureV8FadesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          entries: [
            { ...expectedProject.timeline.entries[0], fadeIn: 1.5, fadeOut: 2 },
            expectedProject.timeline.entries[1],
          ],
          transitions: [{ beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 }],
          zooms: [],
          audioTracks: [],
          videoOverlays: [
            {
              id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4,
              offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
              fadeIn: 0.75,
            },
          ],
        },
      },
    })
  })
})

describe('entry and overlay orientation in project files (#232, schema version 9)', () => {
  const orientedTimeline = (): TimelineState => ({
    ...timeline,
    entries: [
      { ...timeline.entries[0], orientation: { rotation: 90, flipH: true } },
      ...timeline.entries.slice(1),
    ],
  })
  const overlayOrientedTimeline = (): TimelineState => ({
    ...timeline,
    videoOverlays: [
      {
        id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4, url: 'blob:session/c2',
        offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
        orientation: { rotation: 180 },
      },
    ],
  })

  it('writes version 9 with the orientation exactly when any exists, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(library, orientedTimeline()))
    expect(references.schemaVersion).toBe(ORIENTATION_SCHEMA_VERSION)
    expect(references).not.toHaveProperty('media')
    const embedded = await gunzipJson(
      await serializeProject(library, orientedTimeline(), fixtureMedia()),
    )
    expect(embedded.schemaVersion).toBe(ORIENTATION_SCHEMA_VERSION)
    expect(embedded).toHaveProperty('media')
    // An oriented overlay alone forces version 9 too.
    const overlayOnly = await gunzipJson(await serializeProject(library, overlayOrientedTimeline()))
    expect(overlayOnly.schemaVersion).toBe(ORIENTATION_SCHEMA_VERSION)
  })

  it('an orientation-free project stays byte-identical to earlier output', async () => {
    const document = await gunzipJson(await serializeProject(library, timeline))
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(JSON.stringify(document.timeline)).not.toContain('orientation')
  })

  it('audio fades without orientation stay at version 8 — the chain orders by newest feature', async () => {
    const faded: TimelineState = {
      ...timeline,
      entries: [{ ...timeline.entries[0], fadeIn: 1 }, ...timeline.entries.slice(1)],
    }
    const document = await gunzipJson(await serializeProject(library, faded))
    expect(document.schemaVersion).toBe(AUDIO_FADES_SCHEMA_VERSION)
  })

  it('round-trips orientation on entries and overlays', async () => {
    const result = await deserializeProject(
      await serializeProject(library, {
        ...orientedTimeline(),
        videoOverlays: overlayOrientedTimeline().videoOverlays,
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries[0].orientation).toEqual({
        rotation: 90,
        flipH: true,
      })
      expect(result.project.timeline.entries[1].orientation).toBeUndefined()
      expect(result.project.timeline.videoOverlays?.[0].orientation).toEqual({ rotation: 180 })
    }
  })

  it('pre-#232 files (and orientation-free files since) open unoriented', async () => {
    const result = await deserializeProject(await gzipJson(validDocument()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(
        result.project.timeline.entries.every((entry) => entry.orientation === undefined),
      ).toBe(true)
    }
  })

  it("normalizes a foreign writer's identity-only orientation away", async () => {
    const document = validDocument()
    ;(document.timeline.entries[0] as Record<string, unknown>).orientation = {
      flipH: false,
      flipV: false,
    }
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline.entries[0].orientation).toBeUndefined()
  })

  it('refuses malformed orientation by name', async () => {
    const angle = validDocument()
    ;(angle.timeline.entries[0] as Record<string, unknown>).orientation = { rotation: 45 }
    await expectRefusal(
      await gzipJson(angle),
      'timeline.entries[0].orientation.rotation must be one of 90, 180, 270',
    )

    const flip = validDocument()
    ;(flip.timeline.entries[0] as Record<string, unknown>).orientation = { flipH: 'yes' }
    await expectRefusal(
      await gzipJson(flip),
      'timeline.entries[0].orientation.flipH must be a boolean',
    )
  })

  it('refuses orientation on slate entries — a flat color has no sideways', async () => {
    const slate = validDocument()
    ;(slate.timeline.entries as Record<string, unknown>[]).push({
      id: 's1',
      name: 'Color slate',
      duration: 5,
      inPoint: 0,
      outPoint: 5,
      color: '#ff0000',
      orientation: { rotation: 90 },
    })
    await expectRefusal(await gzipJson(slate), 'slate entry', 'video and image entries only')
  })

  it('accepts orientation on image entries — a sideways photo is the use case', async () => {
    const document = validDocument()
    ;(document.clips as unknown as Record<string, unknown>[]).push({
      id: 'c3',
      name: 'photo.png',
      duration: 0,
      kind: 'image',
    })
    ;(document.timeline.entries as Record<string, unknown>[]).push({
      id: 'e4',
      clipId: 'c3',
      name: 'photo.png',
      duration: 5,
      inPoint: 0,
      outPoint: 5,
      kind: 'image',
      orientation: { rotation: 270, flipV: true },
    })
    ;(document as Record<string, unknown>).schemaVersion = ORIENTATION_SCHEMA_VERSION
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries[3].orientation).toEqual({
        rotation: 270,
        flipV: true,
      })
    }
  })

  it('refuses malformed overlay orientation by name', async () => {
    const document = validDocument()
    ;(document.timeline as unknown as Record<string, unknown>).videoOverlays = [
      {
        id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4,
        offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
        orientation: { rotation: 'sideways' },
      },
    ]
    await expectRefusal(await gzipJson(document), 'timeline.videoOverlays[0].orientation.rotation')
  })

  it('deserializes the committed v9 orientation fixture (#232)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // written by the build that introduced orientation keep opening
    // identically forever.
    const bytes = Uint8Array.from(atob(fixtureV9OrientationReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          entries: [
            { ...expectedProject.timeline.entries[0], orientation: { rotation: 90, flipH: true } },
            expectedProject.timeline.entries[1],
          ],
          transitions: [{ beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 }],
          zooms: [],
          audioTracks: [],
          videoOverlays: [
            {
              id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4,
              offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
              orientation: { rotation: 180 },
            },
          ],
        },
      },
    })
  })
})

describe('audio ducking in project files (#241, schema version 10)', () => {
  const duckLibrary: MediaLibraryState = {
    clips: [
      ...library.clips,
      { id: 'c3', name: 'voice.webm', duration: 6, url: 'blob:session/c3', kind: 'audio' },
    ],
    failures: [],
  }
  const duckedTimeline = (): TimelineState => ({
    ...timeline,
    audioTracks: [
      {
        id: 'a1', clipId: 'c3', name: 'voice.webm', duration: 6, url: 'blob:session/c3',
        offset: 1, inPoint: 0.5, outPoint: 5.5, volume: 0.8, duck: true, duckLevel: 0.4,
      },
    ],
  })

  it('writes version 10 exactly when a track ducks, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(duckLibrary, duckedTimeline()))
    expect(references.schemaVersion).toBe(DUCKING_SCHEMA_VERSION)
    expect(references).not.toHaveProperty('media')
    const media = new Map<string, ClipMedia>([
      ['c1', { bytes: pseudoRandomBytes(64, 7), mimeType: 'video/mp4' }],
      ['c2', { bytes: pseudoRandomBytes(64, 8), mimeType: 'video/webm' }],
      ['c3', { bytes: pseudoRandomBytes(64, 9), mimeType: 'audio/webm' }],
    ])
    const embedded = await gunzipJson(await serializeProject(duckLibrary, duckedTimeline(), media))
    expect(embedded.schemaVersion).toBe(DUCKING_SCHEMA_VERSION)
    expect(embedded).toHaveProperty('media')
  })

  it('a duck-free project keeps its earlier version and carries no duck keys', async () => {
    const document = await gunzipJson(await serializeProject(library, timeline))
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(JSON.stringify(document.timeline)).not.toContain('duck')
  })

  it('round-trips duck fields through serialize/deserialize', async () => {
    const result = await deserializeProject(await serializeProject(duckLibrary, duckedTimeline()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.audioTracks).toEqual([
        {
          id: 'a1', clipId: 'c3', name: 'voice.webm', duration: 6,
          offset: 1, inPoint: 0.5, outPoint: 5.5, volume: 0.8, duck: true, duckLevel: 0.4,
        },
      ])
    }
  })

  it('normalizes a foreign duck:false to absent and drops a level without the toggle', async () => {
    const document = validDocument()
    ;(document as Record<string, unknown>).schemaVersion = DUCKING_SCHEMA_VERSION
    ;(document.clips as unknown as Record<string, unknown>[]).push({
      id: 'c3', name: 'voice.webm', duration: 6, kind: 'audio',
    })
    ;(document.timeline as { audioTracks?: unknown[] }).audioTracks = [
      {
        id: 'a1', clipId: 'c3', name: 'voice.webm', duration: 6,
        offset: 0, inPoint: 0, outPoint: 6, duck: false, duckLevel: 0.4,
      },
    ]
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      const track = result.project.timeline.audioTracks[0]
      expect(track.duck).toBeUndefined()
      expect(track.duckLevel).toBeUndefined()
    }
  })

  it('refuses malformed duck fields by name', async () => {
    const document = validDocument()
    ;(document as Record<string, unknown>).schemaVersion = DUCKING_SCHEMA_VERSION
    ;(document.clips as unknown as Record<string, unknown>[]).push({
      id: 'c3', name: 'voice.webm', duration: 6, kind: 'audio',
    })
    const withTrack = (fields: Record<string, unknown>) => {
      const copy = structuredClone(document)
      ;(copy.timeline as { audioTracks?: unknown[] }).audioTracks = [
        {
          id: 'a1', clipId: 'c3', name: 'voice.webm', duration: 6,
          offset: 0, inPoint: 0, outPoint: 6, ...fields,
        },
      ]
      return copy
    }
    await expectRefusal(await gzipJson(withTrack({ duck: 'yes' })), 'timeline.audioTracks[0].duck')
    await expectRefusal(
      await gzipJson(withTrack({ duck: true, duckLevel: 2 })),
      'timeline.audioTracks[0].duckLevel',
    )
  })

  it('deserializes the committed v10 ducking fixture (#241)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // written by the build that introduced ducking keep opening identically
    // forever.
    const bytes = Uint8Array.from(atob(fixtureV10DuckingReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: [
          ...expectedProject.clips,
          { id: 'c3', name: 'voice.webm', duration: 6, kind: 'audio' },
        ],
        timeline: {
          entries: [expectedProject.timeline.entries[0], expectedProject.timeline.entries[1]],
          transitions: [{ beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 }],
          zooms: [],
          audioTracks: [
            {
              id: 'a1', clipId: 'c3', name: 'voice.webm', duration: 6,
              offset: 1, inPoint: 0.5, outPoint: 5.5, volume: 0.8, duck: true, duckLevel: 0.4,
            },
            {
              id: 'a2', clipId: 'c3', name: 'voice.webm', duration: 6,
              offset: 8, inPoint: 0, outPoint: 6, duck: true,
            },
          ],
        },
      },
    })
  })
})

describe('subtitle text overlays in project files (#249, schema version 11)', () => {
  const subtitleOverlay = {
    id: 't1',
    content: 'Hello there',
    offset: 1,
    duration: 2,
    x: 0.5,
    y: 0.9,
    font: 'sans',
    size: 0.05,
    color: '#ffffff',
    bold: false,
    italic: false,
    subtitle: true,
  } as const
  const plainOverlay = {
    id: 't2',
    content: 'Hand-made title',
    offset: 4,
    duration: 2,
    x: 0.5,
    y: 0.5,
    font: 'serif',
    size: 0.08,
    color: '#00ff88',
    bold: true,
    italic: false,
  } as const
  const subtitleTimeline = (): TimelineState => ({
    ...timeline,
    texts: [subtitleOverlay, plainOverlay],
  })

  it('writes version 11 exactly when a subtitle-marked overlay exists, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(library, subtitleTimeline()))
    expect(references.schemaVersion).toBe(SUBTITLE_SCHEMA_VERSION)
    expect(references).not.toHaveProperty('media')
    const media = fixtureMedia()
    const embedded = await gunzipJson(await serializeProject(library, subtitleTimeline(), media))
    expect(embedded.schemaVersion).toBe(SUBTITLE_SCHEMA_VERSION)
    expect(embedded).toHaveProperty('media')
  })

  it('a subtitle-free project keeps its earlier version and carries no subtitle keys', async () => {
    const document = await gunzipJson(
      await serializeProject(library, { ...timeline, texts: [plainOverlay] }),
    )
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(JSON.stringify(document.timeline)).not.toContain('subtitle')
  })

  it('round-trips the subtitle marker through serialize/deserialize', async () => {
    const result = await deserializeProject(await serializeProject(library, subtitleTimeline()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.texts).toEqual([subtitleOverlay, plainOverlay])
    }
  })

  it('normalizes a foreign subtitle:false to absent', async () => {
    const document = validDocument()
    ;(document as Record<string, unknown>).schemaVersion = SUBTITLE_SCHEMA_VERSION
    ;(document.timeline as { texts?: unknown[] }).texts = [
      { ...plainOverlay, subtitle: false },
    ]
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.texts?.[0].subtitle).toBeUndefined()
    }
  })

  it('refuses a malformed subtitle field by name', async () => {
    const document = validDocument()
    ;(document as Record<string, unknown>).schemaVersion = SUBTITLE_SCHEMA_VERSION
    ;(document.timeline as { texts?: unknown[] }).texts = [
      { ...plainOverlay, subtitle: 'yes' },
    ]
    await expectRefusal(await gzipJson(document), 'timeline.texts[0].subtitle')
  })

  it('deserializes the committed v11 subtitle fixture (#249)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // written by the build that introduced the subtitle marker keep opening
    // identically forever.
    const bytes = Uint8Array.from(atob(fixtureV11SubtitleReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          ...expectedProject.timeline,
          texts: [subtitleOverlay, plainOverlay],
        },
      },
    })
  })
})

describe('entry and overlay crop in project files (#255, schema version 12)', () => {
  const croppedTimeline = (): TimelineState => ({
    ...timeline,
    entries: [
      { ...timeline.entries[0], crop: { left: 0.25, top: 0.1 } },
      ...timeline.entries.slice(1),
    ],
  })
  const overlayCroppedTimeline = (): TimelineState => ({
    ...timeline,
    videoOverlays: [
      {
        id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4, url: 'blob:session/c2',
        offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
        crop: { right: 0.2 },
      },
    ],
  })

  it('writes version 12 with the crop exactly when any exists, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(library, croppedTimeline()))
    expect(references.schemaVersion).toBe(CROP_SCHEMA_VERSION)
    expect(references).not.toHaveProperty('media')
    const embedded = await gunzipJson(
      await serializeProject(library, croppedTimeline(), fixtureMedia()),
    )
    expect(embedded.schemaVersion).toBe(CROP_SCHEMA_VERSION)
    expect(embedded).toHaveProperty('media')
    // A cropped overlay alone forces version 12 too.
    const overlayOnly = await gunzipJson(await serializeProject(library, overlayCroppedTimeline()))
    expect(overlayOnly.schemaVersion).toBe(CROP_SCHEMA_VERSION)
  })

  it('a crop-free project stays byte-identical to earlier output', async () => {
    const document = await gunzipJson(await serializeProject(library, timeline))
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(JSON.stringify(document.timeline)).not.toContain('crop')
  })

  it('a subtitle without crop stays at version 11 — the chain orders by newest feature', async () => {
    const subtitled: TimelineState = {
      ...timeline,
      texts: [
        {
          id: 't1', content: 'Cue', offset: 0, duration: 1, x: 0.5, y: 0.9,
          font: 'sans', size: 0.05, color: '#ffffff', bold: false, italic: false,
          subtitle: true,
        },
      ],
    }
    const document = await gunzipJson(await serializeProject(library, subtitled))
    expect(document.schemaVersion).toBe(SUBTITLE_SCHEMA_VERSION)
  })

  it('round-trips crop on entries and overlays', async () => {
    const result = await deserializeProject(
      await serializeProject(library, {
        ...croppedTimeline(),
        videoOverlays: overlayCroppedTimeline().videoOverlays,
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries[0].crop).toEqual({ left: 0.25, top: 0.1 })
      expect(result.project.timeline.entries[1].crop).toBeUndefined()
      expect(result.project.timeline.videoOverlays?.[0].crop).toEqual({ right: 0.2 })
    }
  })

  it('pre-#255 files (and crop-free files since) open uncropped', async () => {
    const result = await deserializeProject(await gzipJson(validDocument()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries.every((entry) => entry.crop === undefined)).toBe(true)
    }
  })

  it("normalizes a foreign writer's zero-edge crop away", async () => {
    const document = validDocument()
    ;(document.timeline.entries[0] as Record<string, unknown>).crop = {
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    }
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline.entries[0].crop).toBeUndefined()
  })

  it("clamps a foreign writer's over-deep pair to the minimum kept fraction", async () => {
    const document = validDocument()
    ;(document.timeline.entries[0] as Record<string, unknown>).crop = { left: 0.6, right: 0.5 }
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      const { left = 0, right = 0 } = result.project.timeline.entries[0].crop!
      expect(1 - left - right).toBeCloseTo(0.1, 10)
    }
  })

  it('refuses malformed crop by name', async () => {
    const outOfRange = validDocument()
    ;(outOfRange.timeline.entries[0] as Record<string, unknown>).crop = { left: 1.5 }
    await expectRefusal(
      await gzipJson(outOfRange),
      'timeline.entries[0].crop.left must be a fraction at least 0 and below 1',
    )
    const negative = validDocument()
    ;(negative.timeline.entries[0] as Record<string, unknown>).crop = { top: -0.2 }
    await expectRefusal(
      await gzipJson(negative),
      'timeline.entries[0].crop.top must be a fraction at least 0 and below 1',
    )
    const wrongType = validDocument()
    ;(wrongType.timeline.entries[0] as Record<string, unknown>).crop = { bottom: 'deep' }
    await expectRefusal(await gzipJson(wrongType), 'timeline.entries[0].crop.bottom')
  })

  it('refuses crop on slate entries — a flat color has nothing to trim', async () => {
    const document = validDocument()
    ;(document.timeline.entries as unknown[]).push({
      id: 's1',
      name: 'Slate',
      duration: 2,
      inPoint: 0,
      outPoint: 2,
      color: '#112233',
      crop: { left: 0.5 },
    })
    await expectRefusal(await gzipJson(document), 'timeline.entries[3].crop is set on a slate entry')
  })

  it('refuses malformed overlay crop by name', async () => {
    const document = validDocument()
    ;(document.timeline as unknown as Record<string, unknown>).videoOverlays = [
      {
        id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4,
        offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
        crop: { right: 2 },
      },
    ]
    await expectRefusal(await gzipJson(document), 'timeline.videoOverlays[0].crop.right')
  })

  it('deserializes the committed v12 crop fixture (#255)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // written by the build that introduced crop keep opening identically
    // forever.
    const bytes = Uint8Array.from(atob(fixtureV12CropReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          entries: [
            { ...expectedProject.timeline.entries[0], crop: { left: 0.25, top: 0.1 } },
            expectedProject.timeline.entries[1],
          ],
          transitions: [{ beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 1 }],
          zooms: [],
          audioTracks: [],
          videoOverlays: [
            {
              id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4,
              offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
              crop: { right: 0.2 },
            },
          ],
        },
      },
    })
  })
})

describe('default subtitle style in project files (#250, schema version 13)', () => {
  const customStyle = {
    x: 0.5,
    y: 0.9,
    font: 'serif',
    size: 0.06,
    color: '#ffff00',
    bold: true,
    italic: false,
  } as const

  const subtitleText = (overrides: Partial<TextOverlay> = {}): TextOverlay => ({
    id: 't-sub',
    content: 'Hello there',
    offset: 1,
    duration: 2,
    x: 0.5,
    y: 0.9,
    font: 'sans',
    size: 0.05,
    color: '#ffffff',
    bold: false,
    italic: false,
    subtitle: true,
    ...overrides,
  })

  const styledTimeline = (): TimelineState => ({
    ...timeline,
    texts: [subtitleText()],
    subtitleStyle: { ...customStyle },
  })

  it('writes version 13 with the style exactly when customized, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(library, styledTimeline()))
    expect(references.schemaVersion).toBe(SUBTITLE_STYLE_SCHEMA_VERSION)
    expect((references.timeline as Record<string, unknown>).subtitleStyle).toEqual(customStyle)
    const embedded = await gunzipJson(
      await serializeProject(library, styledTimeline(), fixtureMedia()),
    )
    expect(embedded.schemaVersion).toBe(SUBTITLE_STYLE_SCHEMA_VERSION)

    // A style override alone forces version 13 too — the file must reach a
    // build that knows to honor it.
    const overridesOnly = await gunzipJson(
      await serializeProject(library, {
        ...timeline,
        texts: [subtitleText({ color: '#00ff00', styleOverrides: ['color'] })],
      }),
    )
    expect(overridesOnly.schemaVersion).toBe(SUBTITLE_STYLE_SCHEMA_VERSION)
  })

  it('a style-free project stays byte-identical to earlier output', async () => {
    const document = await gunzipJson(await serializeProject(library, timeline))
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(JSON.stringify(document.timeline)).not.toContain('subtitleStyle')
    expect(JSON.stringify(document.timeline)).not.toContain('styleOverrides')
    // An imported subtitle that never diverged from the default carries no
    // style data either — it stays at the subtitle marker's own version.
    const subtitled = await gunzipJson(
      await serializeProject(library, { ...timeline, texts: [subtitleText()] }),
    )
    expect(subtitled.schemaVersion).toBe(SUBTITLE_SCHEMA_VERSION)
  })

  it('a crop without style data stays at version 12 — the chain orders by newest feature', async () => {
    const document = await gunzipJson(
      await serializeProject(library, {
        ...timeline,
        entries: [{ ...timeline.entries[0], crop: { left: 0.25 } }, ...timeline.entries.slice(1)],
      }),
    )
    expect(document.schemaVersion).toBe(CROP_SCHEMA_VERSION)
  })

  it('round-trips the style and per-overlay overrides', async () => {
    const styled: TimelineState = {
      ...timeline,
      texts: [
        subtitleText({ color: '#00ff00', styleOverrides: ['color'] }),
        subtitleText({ id: 't-hand', subtitle: undefined, content: 'Hand-made title' }),
      ],
      subtitleStyle: { ...customStyle },
    }
    const result = await deserializeProject(await serializeProject(library, styled))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.subtitleStyle).toEqual(customStyle)
      expect(result.project.timeline.texts?.[0].styleOverrides).toEqual(['color'])
      expect(result.project.timeline.texts?.[1].styleOverrides).toBeUndefined()
      expect(result.project.timeline.texts?.[1].subtitle).toBeUndefined()
    }
  })

  it('pre-#250 files (and style-free files since) open with no stored style', async () => {
    const result = await deserializeProject(await serializeProject(library, timeline))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline.subtitleStyle).toBeUndefined()
  })

  it("normalizes a foreign writer's built-in-default style away", async () => {
    const document = validDocument()
    ;(document.timeline as unknown as Record<string, unknown>).subtitleStyle = {
      x: 0.5,
      y: 0.9,
      font: 'sans',
      size: 0.05,
      color: '#ffffff',
      bold: false,
      italic: false,
    }
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline.subtitleStyle).toBeUndefined()
  })

  it('normalizes foreign override lists to canonical order and drops empty ones', async () => {
    const document = validDocument()
    ;(document.timeline as unknown as Record<string, unknown>).texts = [
      { ...subtitleText({ styleOverrides: ['italic', 'x'] as never }) },
      { ...subtitleText({ id: 't2', styleOverrides: [] as never }) },
    ]
    const result = await deserializeProject(await gzipJson(document))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.texts?.[0].styleOverrides).toEqual(['x', 'italic'])
      expect(result.project.timeline.texts?.[1].styleOverrides).toBeUndefined()
    }
  })

  it('refuses a malformed style by name', async () => {
    const badFont = validDocument()
    ;(badFont.timeline as unknown as Record<string, unknown>).subtitleStyle = { ...customStyle, font: '' }
    await expectRefusal(await gzipJson(badFont), 'timeline.subtitleStyle.font must be a non-empty string')

    // An unregistered id parses (#859): the open flow, after the plugin
    // gate, is where an unknown font is refused.
    const packFont = validDocument()
    ;(packFont.timeline as unknown as Record<string, unknown>).subtitleStyle = { ...customStyle, font: 'pack-serif' }
    const parsed = await deserializeProject(await gzipJson(packFont))
    expect(parsed.ok && parsed.project.timeline.subtitleStyle?.font).toBe('pack-serif')

    const badColor = validDocument()
    ;(badColor.timeline as unknown as Record<string, unknown>).subtitleStyle = { ...customStyle, color: 'yellow' }
    await expectRefusal(
      await gzipJson(badColor),
      'timeline.subtitleStyle.color "yellow" is not a lowercase #rrggbb color',
    )

    const outOfRange = validDocument()
    ;(outOfRange.timeline as unknown as Record<string, unknown>).subtitleStyle = { ...customStyle, y: 1.5 }
    await expectRefusal(await gzipJson(outOfRange), 'timeline.subtitleStyle.y must be between 0 and 1')

    const badSize = validDocument()
    ;(badSize.timeline as unknown as Record<string, unknown>).subtitleStyle = { ...customStyle, size: 2 }
    await expectRefusal(await gzipJson(badSize), 'timeline.subtitleStyle.size must be between')
  })

  it('refuses malformed or misplaced style overrides by name', async () => {
    const unknownField = validDocument()
    ;(unknownField.timeline as unknown as Record<string, unknown>).texts = [
      subtitleText({ styleOverrides: ['shadow'] as never }),
    ]
    await expectRefusal(
      await gzipJson(unknownField),
      'timeline.texts[0].styleOverrides[0] "shadow" is not a subtitle style field',
    )

    const onHandMade = validDocument()
    ;(onHandMade.timeline as unknown as Record<string, unknown>).texts = [
      subtitleText({ id: 't-hand', subtitle: undefined, styleOverrides: ['color'] }),
    ]
    await expectRefusal(
      await gzipJson(onHandMade),
      'timeline.texts[0].styleOverrides is set on a non-subtitle text overlay',
    )
  })

  it('deserializes the committed v13 subtitle-style fixture (#250)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // written by the build that introduced the default subtitle style keep
    // opening identically forever.
    const bytes = Uint8Array.from(atob(fixtureV13SubtitleStyleReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          entries: expectedProject.timeline.entries,
          transitions: expectedProject.timeline.transitions,
          zooms: expectedProject.timeline.zooms,
          texts: [subtitleText({ color: '#00ff00', styleOverrides: ['color'] })],
          subtitleStyle: customStyle,
          audioTracks: [],
        },
      },
    })
  })
})

describe('background fill in project files (#259, schema version 14)', () => {
  const filledTimeline = (): TimelineState => ({
    ...timeline,
    entries: [
      { ...timeline.entries[0], backgroundFill: { kind: 'blur' } },
      { ...timeline.entries[1], backgroundFill: { kind: 'color', color: '#112233' } },
      ...timeline.entries.slice(2),
    ],
  })

  it('writes version 14 with the fill exactly when set, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(library, filledTimeline()))
    expect(references.schemaVersion).toBe(BACKGROUND_FILL_SCHEMA_VERSION)
    const entries = (references.timeline as { entries: Record<string, unknown>[] }).entries
    expect(entries[0].backgroundFill).toEqual({ kind: 'blur' })
    expect(entries[1].backgroundFill).toEqual({ kind: 'color', color: '#112233' })
    expect('backgroundFill' in entries[2]).toBe(false)
    const embedded = await gunzipJson(
      await serializeProject(library, filledTimeline(), fixtureMedia()),
    )
    expect(embedded.schemaVersion).toBe(BACKGROUND_FILL_SCHEMA_VERSION)
  })

  it('a fill-free project stays byte-identical to earlier output', async () => {
    const document = await gunzipJson(await serializeProject(library, timeline))
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(JSON.stringify(document.timeline)).not.toContain('backgroundFill')
  })

  it('subtitle-style data without a fill stays at version 13 — the chain orders by newest feature', async () => {
    const document = await gunzipJson(
      await serializeProject(library, {
        ...timeline,
        subtitleStyle: { x: 0.5, y: 0.9, font: 'serif', size: 0.05, color: '#ffffff', bold: false, italic: false },
      }),
    )
    expect(document.schemaVersion).toBe(SUBTITLE_STYLE_SCHEMA_VERSION)
  })

  it('round-trips both fill kinds and leaves fill-free entries bare', async () => {
    const result = await deserializeProject(await serializeProject(library, filledTimeline()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries[0].backgroundFill).toEqual({ kind: 'blur' })
      expect(result.project.timeline.entries[1].backgroundFill).toEqual({
        kind: 'color',
        color: '#112233',
      })
      expect(result.project.timeline.entries[2].backgroundFill).toBeUndefined()
    }
  })

  it('pre-#259 files (and fill-free files since) open with no fill', async () => {
    const result = await deserializeProject(await serializeProject(library, timeline))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.entries.every((entry) => entry.backgroundFill === undefined)).toBe(true)
    }
  })

  it('refuses unknown kinds, malformed colors, and fills on slates by name', async () => {
    const unknownKind = validDocument()
    ;(unknownKind.timeline.entries[0] as unknown as Record<string, unknown>).backgroundFill = {
      kind: 'gradient',
    }
    await expectRefusal(
      await gzipJson(unknownKind),
      'timeline.entries[0].backgroundFill.kind "gradient" is not a background fill kind',
    )

    const badColor = validDocument()
    ;(badColor.timeline.entries[0] as unknown as Record<string, unknown>).backgroundFill = {
      kind: 'color',
      color: '#ABCDEF',
    }
    await expectRefusal(
      await gzipJson(badColor),
      'timeline.entries[0].backgroundFill.color "#ABCDEF" is not a lowercase #rrggbb color',
    )

    const onSlate = validDocument()
    ;(onSlate.timeline as unknown as { entries: unknown[] }).entries = [
      {
        id: 's1',
        name: 'Color slate',
        duration: 2,
        inPoint: 0,
        outPoint: 2,
        kind: 'slate',
        color: '#ff0000',
        backgroundFill: { kind: 'blur' },
      },
    ]
    await expectRefusal(
      await gzipJson(onSlate),
      'timeline.entries[0].backgroundFill is set on a slate entry',
    )
  })

  it('deserializes the committed v14 background-fill fixture (#259)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // written by the build that introduced background fill keep opening
    // identically forever.
    const bytes = Uint8Array.from(atob(fixtureV14BackgroundFillReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          entries: [
            { ...expectedProject.timeline.entries[0], backgroundFill: { kind: 'blur' } },
            {
              ...expectedProject.timeline.entries[1],
              backgroundFill: { kind: 'color', color: '#112233' },
            },
            expectedProject.timeline.entries[2],
          ],
          transitions: expectedProject.timeline.transitions,
          zooms: expectedProject.timeline.zooms,
          audioTracks: [],
        },
      },
    })
  })
})

describe('overlay shape mask in project files (#266, schema version 15)', () => {
  const overlayBase = {
    clipId: 'c2',
    name: 'city.webm',
    duration: 4,
    url: 'blob:session/c2',
    offset: 1,
    inPoint: 0,
    outPoint: 4,
    y: 0.55,
    width: 0.35,
    height: 0.4,
  }
  const maskedTimeline = (): TimelineState => ({
    ...timeline,
    videoOverlays: [
      { id: 'v1', x: 0.6, ...overlayBase, shapeMask: { kind: 'ellipse' } },
      { id: 'v2', x: 0.05, ...overlayBase, shapeMask: { kind: 'rounded', radius: 0.2 } },
      { id: 'v3', x: 0.3, ...overlayBase },
    ],
  })
  // The stored form omits `url` (an object URL never survives a session).
  const { url: overlayUrl, ...storedFixtureOverlay } = overlayBase
  void overlayUrl

  it('writes version 15 with the mask exactly when set, in both save modes', async () => {
    const references = await gunzipJson(await serializeProject(library, maskedTimeline()))
    expect(references.schemaVersion).toBe(SHAPE_MASK_SCHEMA_VERSION)
    const overlays = (references.timeline as { videoOverlays: Record<string, unknown>[] })
      .videoOverlays
    expect(overlays[0].shapeMask).toEqual({ kind: 'ellipse' })
    expect(overlays[1].shapeMask).toEqual({ kind: 'rounded', radius: 0.2 })
    expect('shapeMask' in overlays[2]).toBe(false)
    const embedded = await gunzipJson(
      await serializeProject(library, maskedTimeline(), fixtureMedia()),
    )
    expect(embedded.schemaVersion).toBe(SHAPE_MASK_SCHEMA_VERSION)
  })

  it('a mask-free project stays byte-identical to earlier output', async () => {
    const overlaysNoMask: TimelineState = {
      ...timeline,
      videoOverlays: [{ id: 'v1', x: 0.6, ...overlayBase }],
    }
    const document = await gunzipJson(await serializeProject(library, overlaysNoMask))
    // Overlays alone are additive within version 1 (#145); no mask, no bump.
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(JSON.stringify(document.timeline)).not.toContain('shapeMask')
  })

  it('background-fill data without a mask stays at version 14 — the chain orders by newest feature', async () => {
    const document = await gunzipJson(
      await serializeProject(library, {
        ...timeline,
        entries: [
          { ...timeline.entries[0], backgroundFill: { kind: 'blur' } },
          ...timeline.entries.slice(1),
        ],
      }),
    )
    expect(document.schemaVersion).toBe(BACKGROUND_FILL_SCHEMA_VERSION)
  })

  it('round-trips both mask kinds and leaves mask-free overlays bare', async () => {
    const result = await deserializeProject(await serializeProject(library, maskedTimeline()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      const overlays = result.project.timeline.videoOverlays!
      expect(overlays[0].shapeMask).toEqual({ kind: 'ellipse' })
      expect(overlays[1].shapeMask).toEqual({ kind: 'rounded', radius: 0.2 })
      expect(overlays[2].shapeMask).toBeUndefined()
    }
  })

  it('pre-#266 files (and mask-free files since) open with no mask', async () => {
    const result = await deserializeProject(
      await serializeProject(library, {
        ...timeline,
        videoOverlays: [{ id: 'v1', x: 0.6, ...overlayBase }],
      }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.timeline.videoOverlays![0].shapeMask).toBeUndefined()
    }
  })

  it('refuses unknown kinds, bad radii, and masks on sequence entries by name', async () => {
    const storedOverlay = () => ({
      id: 'v1',
      clipId: 'c2',
      name: 'city.webm',
      duration: 4,
      offset: 1,
      inPoint: 0,
      outPoint: 4,
      x: 0.6,
      y: 0.55,
      width: 0.35,
      height: 0.4,
    })
    const withMask = (shapeMask: unknown) => {
      const document = validDocument()
      ;(document.timeline as unknown as { videoOverlays: unknown[] }).videoOverlays = [
        { ...storedOverlay(), shapeMask },
      ]
      return document
    }
    await expectRefusal(
      await gzipJson(withMask({ kind: 'star' })),
      'timeline.videoOverlays[0].shapeMask.kind "star" is not a shape mask kind',
    )
    for (const radius of [0, -0.2, 0.75]) {
      await expectRefusal(
        await gzipJson(withMask({ kind: 'rounded', radius })),
        "timeline.videoOverlays[0].shapeMask.radius must be within (0, 0.5] of the rectangle's shorter side",
      )
    }
    const onEntry = validDocument()
    ;(onEntry.timeline.entries[0] as unknown as Record<string, unknown>).shapeMask = {
      kind: 'ellipse',
    }
    await expectRefusal(
      await gzipJson(onEntry),
      'timeline.entries[0].shapeMask is set on a sequence entry, but shape masks apply to video overlays only',
    )
  })

  it('deserializes the committed v15 shape-mask fixture (#266)', async () => {
    // Same never-rewrite contract as the other fixtures: pins that files
    // written by the build that introduced shape masks keep opening
    // identically forever.
    const bytes = Uint8Array.from(atob(fixtureV15ShapeMaskReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          entries: expectedProject.timeline.entries,
          transitions: expectedProject.timeline.transitions,
          zooms: expectedProject.timeline.zooms,
          audioTracks: [],
          videoOverlays: [
            { id: 'v1', x: 0.6, ...storedFixtureOverlay, shapeMask: { kind: 'ellipse' } },
            { id: 'v2', x: 0.05, ...storedFixtureOverlay, shapeMask: { kind: 'rounded', radius: 0.2 } },
            { id: 'v3', x: 0.3, ...storedFixtureOverlay },
          ],
        },
      },
    })
  })
})

// The project's canvas preset (#273, schema version 16). The persistence
// rules it must obey are the ones every optional field before it obeys: the
// key is written only when set, an Auto project stays byte-identical at its
// lower version, and an unknown identifier is refused by name rather than
// quietly becoming Auto — which would reshape the frame the file was built
// against without saying so.
describe('canvas preset persistence (#273)', () => {
  const preset = (value: string) => ({ ...timeline, canvasPreset: value as never })

  it('round-trips a set preset at the new version', async () => {
    for (const value of ['16:9', '9:16', '1:1', '4:5'] as const) {
      const bytes = await serializeProject(library, { ...timeline, canvasPreset: value })
      const document = await gunzipJson(bytes)
      expect(document.schemaVersion).toBe(CANVAS_PRESET_SCHEMA_VERSION)
      expect((document.timeline as Record<string, unknown>).canvasPreset).toBe(value)
      const result = await deserializeProject(bytes)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.project.timeline.canvasPreset).toBe(value)
    }
  })

  it('writes no key and no version bump for an Auto project', async () => {
    // Byte-identity, not merely an absent key: an Auto project must produce
    // exactly the file it produced before presets existed, so older builds
    // keep opening it.
    const withoutPreset = await serializeProject(library, timeline)
    const explicitlyAuto = await serializeProject(library, { ...timeline, canvasPreset: undefined })
    expect(new Uint8Array(explicitlyAuto)).toEqual(new Uint8Array(withoutPreset))
    const document = await gunzipJson(withoutPreset)
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(document.timeline as Record<string, unknown>).not.toHaveProperty('canvasPreset')
  })

  it('opens a pre-preset file as Auto', async () => {
    // No key at all is what every file written before version 16 has.
    const result = await deserializeProject(await serializeProject(library, timeline))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline).not.toHaveProperty('canvasPreset')
  })

  it('refuses an unknown preset by name', async () => {
    // 'auto' in particular: Auto is the absent key, never an identifier, so
    // a file naming it is malformed rather than meaning the default.
    for (const value of ['auto', '3:2', '16:10', 'AUTO', '9-16']) {
      await expectRefusal(
        await gzipJson({
          ...validDocument(),
          schemaVersion: CANVAS_PRESET_SCHEMA_VERSION,
          timeline: { ...validDocument().timeline, canvasPreset: value },
        }),
        `timeline.canvasPreset "${value}" is unknown`,
      )
    }
  })

  it('refuses a preset that is not a non-empty string', async () => {
    // The shared string validator catches these before the name check, so
    // both a wrong type and an empty value are refused by path.
    for (const value of [169, true, {}, [], null, '']) {
      await expectRefusal(
        await gzipJson({
          ...validDocument(),
          schemaVersion: CANVAS_PRESET_SCHEMA_VERSION,
          timeline: { ...validDocument().timeline, canvasPreset: value },
        }),
        'timeline.canvasPreset must be a non-empty string',
      )
    }
  })

  it('deserializes the committed v16 canvas-preset fixture', async () => {
    // The never-rewrite contract, as for every fixture before it: a file
    // written by the build that introduced presets keeps opening
    // identically forever.
    const bytes = Uint8Array.from(atob(fixtureV16CanvasPresetReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          entries: expectedProject.timeline.entries,
          transitions: expectedProject.timeline.transitions,
          zooms: expectedProject.timeline.zooms,
          audioTracks: [],
          canvasPreset: '9:16',
        },
      },
    })
  })

  it('lets a lower-version feature keep its version when the preset is Auto', async () => {
    // The version chain puts the preset first, so this pins that it only
    // wins when a preset is actually set — a shape-mask project with no
    // preset must still write version 15.
    void preset
    const masked: TimelineState = {
      ...timeline,
      videoOverlays: [
        {
          id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4, url: 'blob:session/c2',
          offset: 0, inPoint: 0, outPoint: 4, x: 0.6, y: 0.6, width: 0.3, height: 0.3,
          shapeMask: { kind: 'ellipse' },
        },
      ],
    }
    expect((await gunzipJson(await serializeProject(library, masked))).schemaVersion).toBe(
      SHAPE_MASK_SCHEMA_VERSION,
    )
    expect(
      (await gunzipJson(await serializeProject(library, { ...masked, canvasPreset: '1:1' })))
        .schemaVersion,
    ).toBe(CANVAS_PRESET_SCHEMA_VERSION)
  })
})

describe('renamed library clips in project files (#404, schema version 18)', () => {
  // c2 renamed to "City walk"; its file on disk is still city.webm.
  const renamedLibrary: MediaLibraryState = {
    ...library,
    clips: [
      library.clips[0],
      { ...library.clips[1], name: 'City walk', fileName: 'city.webm' },
    ],
  }
  const expectedRenamedClips = [
    expectedProject.clips[0],
    { id: 'c2', name: 'City walk', fileName: 'city.webm', duration: 4, kind: 'video' as const },
  ]

  it('round-trips the display name and the filename, writing version 18', async () => {
    const bytes = await serializeProject(renamedLibrary, timeline)
    const document = await gunzipJson(bytes)
    // Not additive within a version: an older build would re-link on the
    // display name and never find the file, so the version has to move.
    expect(document.schemaVersion).toBe(RENAMED_CLIPS_SCHEMA_VERSION)
    const written = (document.clips as Record<string, unknown>[])[1]
    expect(written).toMatchObject({ name: 'City walk', fileName: 'city.webm' })
    // The unrenamed clip carries no fileName key.
    expect((document.clips as Record<string, unknown>[])[0]).not.toHaveProperty('fileName')
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: { clips: expectedRenamedClips, timeline: expectedProject.timeline },
    })
  })

  it('leaves a project with no renamed clip byte-identical: no key, no version bump', async () => {
    const plain = await gunzipJson(await serializeProject(library, timeline))
    expect(plain.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    for (const clip of plain.clips as Record<string, unknown>[]) {
      expect(clip).not.toHaveProperty('fileName')
    }
    // A fileName equal to the name (a model that did not normalize) is not
    // written either — equal names carry no information.
    const equal: MediaLibraryState = {
      ...library,
      clips: [{ ...library.clips[0], fileName: 'holiday.mp4' }, library.clips[1]],
    }
    const document = await gunzipJson(await serializeProject(equal, timeline))
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect((document.clips as Record<string, unknown>[])[0]).not.toHaveProperty('fileName')
  })

  it('a renamed clip in an embedded-media file also moves the version', async () => {
    const document = await gunzipJson(
      await serializeProject(renamedLibrary, timeline, fixtureMedia()),
    )
    expect(document.schemaVersion).toBe(RENAMED_CLIPS_SCHEMA_VERSION)
    expect(document).toHaveProperty('media')
  })

  it('opening a pre-rename file yields clips whose name is their filename', async () => {
    // Version 1 has no fileName key: the display name is the filename, and
    // the model shape is the absent-as-equal one.
    const result = await deserializeProject(await gzipJson(validDocument()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      for (const clip of result.project.clips) expect(clip).not.toHaveProperty('fileName')
    }
    // A foreign writer that wrote the key equal to the name is normalized.
    const equal = validDocument()
    ;(equal.clips as unknown as Record<string, unknown>[])[0].fileName = 'holiday.mp4'
    const normalized = await deserializeProject(await gzipJson(equal))
    expect(normalized.ok).toBe(true)
    if (normalized.ok) expect(normalized.project.clips[0]).not.toHaveProperty('fileName')
  })

  it('refuses a non-string fileName', async () => {
    const bad = { ...validDocument(), schemaVersion: RENAMED_CLIPS_SCHEMA_VERSION }
    ;(bad.clips as unknown as Record<string, unknown>[])[1].fileName = 7
    await expectRefusal(await gzipJson(bad), 'clips[1].fileName')
  })

  it('deserializes the committed v18 renamed-clip fixture', async () => {
    // The never-rewrite contract, as for every fixture before it.
    const bytes = Uint8Array.from(atob(fixtureV18RenamedClipReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: { clips: expectedRenamedClips, timeline: expectedProject.timeline },
    })
  })
})

// Chapter markers (#487, schema version 19). The rules every optional
// timeline field obeys: the key is written only while any exist, a
// marker-free project stays byte-identical at its lower version, a
// malformed marker is refused by name.
describe('chapter markers in project files (#487, schema version 19)', () => {
  const markers = [
    { id: 'm1', time: 0, name: 'Intro' },
    { id: 'm2', time: 4.5, name: 'The walk' },
  ]

  it('round-trips markers at the new version, sorted by time', async () => {
    const bytes = await serializeProject(library, { ...timeline, markers: [markers[1], markers[0]] })
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(MARKERS_SCHEMA_VERSION)
    expect((document.timeline as Record<string, unknown>).markers).toEqual([markers[1], markers[0]])
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    // The file keeps what it was given; the state sorts on restore
    // (normalizedTimelineState), so a hand-edited file is not refused.
    expect(result.project.timeline.markers).toEqual([markers[1], markers[0]])
  })

  it('writes no key and no version bump for a project without markers', async () => {
    const without = await serializeProject(library, timeline)
    const explicitlyEmpty = await serializeProject(library, { ...timeline, markers: [] })
    expect(new Uint8Array(explicitlyEmpty)).toEqual(new Uint8Array(without))
    const document = await gunzipJson(without)
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(document.timeline as Record<string, unknown>).not.toHaveProperty('markers')
    const result = await deserializeProject(without)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline).not.toHaveProperty('markers')
  })

  it('refuses a malformed marker by name', async () => {
    const withMarkers = (list: unknown[]) => ({
      ...validDocument(),
      schemaVersion: MARKERS_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, markers: list },
    })
    await expectRefusal(await gzipJson(withMarkers([{ id: 'm', time: -1, name: 'X' }])), 'timeline.markers[0].time')
    await expectRefusal(await gzipJson(withMarkers([{ id: 'm', time: 1, name: '' }])), 'timeline.markers[0].name')
    await expectRefusal(await gzipJson(withMarkers([{ id: 'm', time: 'soon', name: 'X' }])), 'timeline.markers[0].time')
    await expectRefusal(await gzipJson(withMarkers([{ time: 1, name: 'X' }])), 'timeline.markers[0].id')
    await expectRefusal(
      await gzipJson(withMarkers([{ id: 'm', time: 1, name: 'X' }, { id: 'm', time: 2, name: 'Y' }])),
      'timeline.markers[1].id "m" is duplicated',
    )
  })

  it('deserializes the committed v19 markers fixture', async () => {
    // The never-rewrite contract, as for every fixture before it. Generated
    // from the current build (#544) — the #487 build that wrote version 19
    // is gone — so it pins the reader against bytes that cannot drift with
    // the writer from here on, which is the property worth having.
    const bytes = Uint8Array.from(atob(fixtureV19MarkersReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: { clips: expectedProject.clips, timeline: { ...expectedProject.timeline, markers } },
    })
  })
})

// Redaction regions (#492, schema version 20). The rules every optional
// element field obeys: the key is written only while any exist, a
// redaction-free project stays byte-identical at its lower version, a
// malformed region is refused by name. What is different here is that
// nothing clamps on open — a region that silently moved would no longer
// cover what it was drawn over.
describe('redaction regions in project files (#492, schema version 20)', () => {
  const solid = {
    id: 'rd1',
    left: 0.1,
    top: 0.2,
    width: 0.3,
    height: 0.25,
    start: 1,
    end: 4,
    style: 'solid' as const,
    color: '#000000',
  }
  const pixelated = {
    id: 'rd2',
    left: 0.5,
    top: 0.5,
    width: 0.2,
    height: 0.2,
    start: 0,
    end: 2,
    style: 'pixelate' as const,
    blockSize: 16,
  }
  const blurred = {
    id: 'rd3',
    left: 0,
    top: 0,
    width: 0.4,
    height: 0.1,
    start: 2,
    end: 3,
    style: 'blur' as const,
    strength: 12,
  }
  const redacted: TimelineState = {
    ...timeline,
    entries: [
      { ...timeline.entries[0], redactions: [solid, pixelated] },
      ...timeline.entries.slice(1),
    ],
  }

  it('round-trips every style at the new version, in paint order', async () => {
    const bytes = await serializeProject(library, redacted)
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(REDACTION_SCHEMA_VERSION)
    const entries = (document.timeline as Record<string, unknown>).entries as Record<
      string,
      unknown
    >[]
    expect(entries[0].redactions).toEqual([solid, pixelated])
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.entries[0].redactions).toEqual([solid, pixelated])
    // Order is paint order, so it survives exactly.
    expect(result.project.timeline.entries[0].redactions?.map((each) => each.id)).toEqual([
      'rd1',
      'rd2',
    ])
  })

  it('round-trips a blur region on a video overlay too, embedded and references-only', async () => {
    const withOverlay: TimelineState = {
      ...timeline,
      videoOverlays: [
        {
          id: 'ov1',
          clipId: 'c2',
          name: 'city.webm',
          duration: 4,
          url: 'blob:session/c2',
          offset: 0,
          inPoint: 0,
          outPoint: 4,
          x: 0.6,
          y: 0.6,
          width: 0.3,
          height: 0.3,
          redactions: [blurred],
        },
      ],
    }
    // Both save modes: the regions live on the element, so neither the
    // references-only nor the embedded path may treat them differently.
    for (const media of [undefined, fixtureMedia()]) {
      const bytes = await serializeProject(library, withOverlay, media)
      const result = await deserializeProject(bytes)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.project.timeline.videoOverlays?.[0].redactions).toEqual([blurred])
    }
  })

  it('writes no key and no version bump for a project with no regions', async () => {
    const without = await serializeProject(library, timeline)
    const explicitlyEmpty = await serializeProject(library, {
      ...timeline,
      entries: [{ ...timeline.entries[0], redactions: [] }, ...timeline.entries.slice(1)],
    })
    // The reducer never stores `[]`, but a foreign state must still write
    // the same bytes as one that never had a region.
    expect(new Uint8Array(explicitlyEmpty)).toEqual(new Uint8Array(without))
    const document = await gunzipJson(without)
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    const entries = (document.timeline as Record<string, unknown>).entries as Record<
      string,
      unknown
    >[]
    expect(entries[0]).not.toHaveProperty('redactions')
  })

  it('opens a file without the key as an entry with no regions', async () => {
    const result = await deserializeProject(await serializeProject(library, timeline))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline.entries[0]).not.toHaveProperty('redactions')
  })

  it('refuses a malformed region by path', async () => {
    const withRegions = (list: unknown[]) => {
      const document = validDocument()
      document.schemaVersion = REDACTION_SCHEMA_VERSION
      ;(document.timeline.entries as unknown as Record<string, unknown>[])[0].redactions = list
      return document
    }
    // A fraction outside the source frame.
    await expectRefusal(
      await gzipJson(withRegions([{ ...solid, left: 1.2 }])),
      'timeline.entries[0].redactions[0].left',
    )
    // A rectangle that runs off the edge, each fraction legal on its own.
    await expectRefusal(
      await gzipJson(withRegions([{ ...solid, left: 0.9, width: 0.5 }])),
      'timeline.entries[0].redactions[0]',
    )
    // An empty window.
    await expectRefusal(
      await gzipJson(withRegions([{ ...solid, start: 3, end: 3 }])),
      'timeline.entries[0].redactions[0].end',
    )
    // An unknown style.
    await expectRefusal(
      await gzipJson(withRegions([{ ...solid, style: 'smudge' }])),
      'timeline.entries[0].redactions[0].style',
    )
    // A negative strength.
    await expectRefusal(
      await gzipJson(withRegions([{ ...blurred, strength: -4 }])),
      'timeline.entries[0].redactions[0].strength',
    )
    // A non-hex colour.
    await expectRefusal(
      await gzipJson(withRegions([{ ...solid, color: 'black' }])),
      'timeline.entries[0].redactions[0].color',
    )
    // A missing id, and a duplicated one.
    await expectRefusal(
      await gzipJson(withRegions([{ ...solid, id: undefined }])),
      'timeline.entries[0].redactions[0].id',
    )
    await expectRefusal(
      await gzipJson(withRegions([solid, { ...pixelated, id: solid.id }])),
      'timeline.entries[0].redactions[1].id "rd1" is duplicated',
    )
  })

  it("refuses a style parameter belonging to another style, rather than dropping it", async () => {
    const withRegions = (list: unknown[]) => {
      const document = validDocument()
      document.schemaVersion = REDACTION_SCHEMA_VERSION
      ;(document.timeline.entries as unknown as Record<string, unknown>[])[0].redactions = list
      return document
    }
    await expectRefusal(
      await gzipJson(withRegions([{ ...solid, strength: 4 }])),
      'timeline.entries[0].redactions[0].strength',
    )
    await expectRefusal(
      await gzipJson(withRegions([{ ...blurred, color: '#ffffff' }])),
      'timeline.entries[0].redactions[0].color',
    )
  })

  it('refuses a region on a slate — a flat colour has nothing to hide', async () => {
    const document = validDocument()
    document.schemaVersion = REDACTION_SCHEMA_VERSION
    const entries = document.timeline.entries as unknown as Record<string, unknown>[]
    entries[0] = {
      id: 'sl1',
      name: 'Slate',
      duration: 5,
      inPoint: 0,
      outPoint: 5,
      kind: 'slate',
      color: '#ff0000',
      redactions: [solid],
    }
    await expectRefusal(await gzipJson(document), 'timeline.entries[0].redactions')
  })

  it('refuses an empty stored list — absence already means no redaction', async () => {
    const document = validDocument()
    document.schemaVersion = REDACTION_SCHEMA_VERSION
    ;(document.timeline.entries as unknown as Record<string, unknown>[])[0].redactions = []
    await expectRefusal(await gzipJson(document), 'timeline.entries[0].redactions')
  })

  it('deserializes the committed v20 redaction fixture, one region of each style', async () => {
    // The never-rewrite contract, as for every fixture before it. Generated
    // from the current build (#544), like the v19 one: the #492 build is
    // gone. All three styles with their parameters — the colour, the block
    // size, the strength — since each is the field the reader checks by name.
    const bytes = Uint8Array.from(atob(fixtureV20RedactionReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          ...expectedProject.timeline,
          entries: [
            { ...expectedProject.timeline.entries[0], redactions: [solid, pixelated, blurred] },
            ...expectedProject.timeline.entries.slice(1),
          ],
        },
      },
    })
  })
})

describe('spotlight regions in project files (#532, schema version 21)', () => {
  const rectangle = {
    id: 'sp1',
    left: 0.1,
    top: 0.2,
    width: 0.3,
    height: 0.25,
    start: 1,
    end: 4,
    shape: 'rectangle' as const,
    dim: 0.55,
  }
  const oval = {
    id: 'sp2',
    left: 0.5,
    top: 0.5,
    width: 0.2,
    height: 0.2,
    start: 0,
    end: 2,
    shape: 'oval' as const,
    dim: 0.8,
  }
  const spotlit: TimelineState = {
    ...timeline,
    entries: [
      { ...timeline.entries[0], spotlights: [rectangle, oval] },
      ...timeline.entries.slice(1),
    ],
  }

  it('round-trips both shapes at the new version, in list order', async () => {
    const bytes = await serializeProject(library, spotlit)
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(SPOTLIGHT_SCHEMA_VERSION)
    const entries = (document.timeline as Record<string, unknown>).entries as Record<
      string,
      unknown
    >[]
    expect(entries[0].spotlights).toEqual([rectangle, oval])
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.entries[0].spotlights).toEqual([rectangle, oval])
    expect(result.project.timeline.entries[0].spotlights?.map((each) => each.id)).toEqual([
      'sp1',
      'sp2',
    ])
  })

  it('writes a soft edge only when it is set, and only then moves to version 22 (#533)', async () => {
    // Hard edges — absent and an explicit 0 alike — write no key and stay at
    // 21: the same bytes #532 wrote, which a #532 build opens.
    const hard: TimelineState = {
      ...timeline,
      entries: [
        { ...timeline.entries[0], spotlights: [rectangle, { ...oval, soften: 0 }] },
        ...timeline.entries.slice(1),
      ],
    }
    const hardBytes = await serializeProject(library, hard)
    const plainBytes = await serializeProject(library, spotlit)
    expect(hardBytes.length).toBe(plainBytes.length)
    expect(hardBytes.every((byte, index) => byte === plainBytes[index])).toBe(true)
    expect((await gunzipJson(hardBytes)).schemaVersion).toBe(SPOTLIGHT_SCHEMA_VERSION)

    // A soft edge writes its key and forces 22, on an entry or an overlay.
    const soft: TimelineState = {
      ...timeline,
      entries: [
        { ...timeline.entries[0], spotlights: [{ ...rectangle, soften: 0.2 }, oval] },
        ...timeline.entries.slice(1),
      ],
    }
    const bytes = await serializeProject(library, soft)
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(SOFT_SPOTLIGHT_SCHEMA_VERSION)
    const entries = (document.timeline as Record<string, unknown>).entries as Record<
      string,
      unknown
    >[]
    expect(entries[0].spotlights).toEqual([{ ...rectangle, soften: 0.2 }, oval])
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.entries[0].spotlights).toEqual([
      { ...rectangle, soften: 0.2 },
      oval,
    ])
  })

  it('refuses a soft edge outside its range by path, and reads an absent one as hard (#533)', async () => {
    const withRegions = (list: unknown[]) => {
      const document = validDocument()
      document.schemaVersion = SOFT_SPOTLIGHT_SCHEMA_VERSION
      ;(document.timeline.entries as unknown as Record<string, unknown>[])[0].spotlights = list
      return document
    }
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, soften: 0.6 }])),
      'timeline.entries[0].spotlights[0].soften',
    )
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, soften: -0.1 }])),
      'timeline.entries[0].spotlights[0].soften',
    )
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, soften: 'wide' }])),
      'timeline.entries[0].spotlights[0].soften',
    )
    const opened = await deserializeProject(await gzipJson(withRegions([rectangle])))
    expect(opened.ok).toBe(true)
    if (!opened.ok) return
    expect(opened.project.timeline.entries[0].spotlights?.[0]).not.toHaveProperty('soften')
  })

  it('round-trips a region on a video overlay too, embedded and references-only', async () => {
    const withOverlay: TimelineState = {
      ...timeline,
      videoOverlays: [
        {
          id: 'ov1',
          clipId: 'c2',
          name: 'city.webm',
          duration: 4,
          url: 'blob:session/c2',
          offset: 0,
          inPoint: 0,
          outPoint: 4,
          x: 0.6,
          y: 0.6,
          width: 0.3,
          height: 0.3,
          spotlights: [oval],
        },
      ],
    }
    for (const media of [undefined, fixtureMedia()]) {
      const bytes = await serializeProject(library, withOverlay, media)
      const result = await deserializeProject(bytes)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.project.timeline.videoOverlays?.[0].spotlights).toEqual([oval])
    }
  })

  it('carries a redaction and a spotlight on one element without either disturbing the other', async () => {
    const both: TimelineState = {
      ...timeline,
      entries: [
        {
          ...timeline.entries[0],
          spotlights: [rectangle],
          redactions: [
            {
              id: 'rd1',
              left: 0.6,
              top: 0.1,
              width: 0.2,
              height: 0.2,
              start: 0,
              end: 3,
              style: 'solid' as const,
              color: '#000000',
            },
          ],
        },
        ...timeline.entries.slice(1),
      ],
    }
    const result = await deserializeProject(await serializeProject(library, both))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.entries[0].spotlights).toEqual([rectangle])
    expect(result.project.timeline.entries[0].redactions).toHaveLength(1)
  })

  it('writes no key and no version bump for a project with no regions', async () => {
    const without = await serializeProject(library, timeline)
    const explicitlyEmpty = await serializeProject(library, {
      ...timeline,
      entries: [{ ...timeline.entries[0], spotlights: [] }, ...timeline.entries.slice(1)],
    })
    // The reducer never stores `[]`, but a foreign state must still write
    // the same bytes as one that never had a region.
    expect(new Uint8Array(explicitlyEmpty)).toEqual(new Uint8Array(without))
    const document = await gunzipJson(without)
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    const entries = (document.timeline as Record<string, unknown>).entries as Record<
      string,
      unknown
    >[]
    expect(entries[0]).not.toHaveProperty('spotlights')
  })

  it('opens a file without the key as an entry with no regions', async () => {
    const result = await deserializeProject(await serializeProject(library, timeline))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline.entries[0]).not.toHaveProperty('spotlights')
  })

  it('refuses a malformed region by path', async () => {
    const withRegions = (list: unknown[]) => {
      const document = validDocument()
      document.schemaVersion = SPOTLIGHT_SCHEMA_VERSION
      ;(document.timeline.entries as unknown as Record<string, unknown>[])[0].spotlights = list
      return document
    }
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, left: 1.2 }])),
      'timeline.entries[0].spotlights[0].left',
    )
    // A rectangle that runs off the edge, each fraction legal on its own.
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, left: 0.9, width: 0.5 }])),
      'timeline.entries[0].spotlights[0]',
    )
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, start: 3, end: 3 }])),
      'timeline.entries[0].spotlights[0].end',
    )
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, shape: 'diamond' }])),
      'timeline.entries[0].spotlights[0].shape',
    )
    // The dim is a fraction, not a percent: a file saying 55 is a file a
    // different build wrote, and opening it would black the frame out.
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, dim: 55 }])),
      'timeline.entries[0].spotlights[0].dim',
    )
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, dim: -0.1 }])),
      'timeline.entries[0].spotlights[0].dim',
    )
    await expectRefusal(
      await gzipJson(withRegions([{ ...rectangle, id: undefined }])),
      'timeline.entries[0].spotlights[0].id',
    )
    await expectRefusal(
      await gzipJson(withRegions([rectangle, { ...oval, id: rectangle.id }])),
      'timeline.entries[0].spotlights[1].id "sp1" is duplicated',
    )
  })

  it('refuses a region on a slate — a flat colour has no part worth pointing at', async () => {
    const document = validDocument()
    document.schemaVersion = SPOTLIGHT_SCHEMA_VERSION
    const entries = document.timeline.entries as unknown as Record<string, unknown>[]
    entries[0] = {
      id: 'sl1',
      name: 'Slate',
      duration: 5,
      inPoint: 0,
      outPoint: 5,
      kind: 'slate',
      color: '#ff0000',
      spotlights: [rectangle],
    }
    await expectRefusal(await gzipJson(document), 'timeline.entries[0].spotlights')
  })

  it('refuses an empty stored list — absence already means no spotlight', async () => {
    const document = validDocument()
    document.schemaVersion = SPOTLIGHT_SCHEMA_VERSION
    ;(document.timeline.entries as unknown as Record<string, unknown>[])[0].spotlights = []
    await expectRefusal(await gzipJson(document), 'timeline.entries[0].spotlights')
  })

  it('deserializes the committed v21 spotlight fixture, a rectangle and an oval', async () => {
    // The never-rewrite contract, as for every fixture before it. Generated
    // from the current build (#544), like the v19 and v20 ones: the #532
    // build is gone. Both shapes with their dims, hard-edged, so the file
    // is one a #532 build wrote — no `soften` key anywhere in it.
    const bytes = Uint8Array.from(atob(fixtureV21SpotlightReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          ...expectedProject.timeline,
          entries: [
            { ...expectedProject.timeline.entries[0], spotlights: [rectangle, oval] },
            ...expectedProject.timeline.entries.slice(1),
          ],
        },
      },
    })
  })

  it('deserializes the committed v22 soft-spotlight fixture (#533)', async () => {
    // The never-rewrite contract. Generated from the build that introduced
    // the version, for once (#544 was fixed in the same period as #533).
    // The one thing version 22 records is a `soften` above 0, so that is
    // what the fixture holds: the rectangle softened, the oval hard.
    const bytes = Uint8Array.from(atob(fixtureV22SoftSpotlightReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: {
          ...expectedProject.timeline,
          entries: [
            {
              ...expectedProject.timeline.entries[0],
              spotlights: [{ ...rectangle, soften: 0.2 }, oval],
            },
            ...expectedProject.timeline.entries.slice(1),
          ],
        },
      },
    })
  })
})

// Every shipped schema version keeps a fixture (#544). `projectFile.ts` has
// promised this in its module comment since #71, and versions 19, 20 and 21
// each shipped without one — every PR noticed, said so, and the fixture still
// did not get written, because a sentence nothing checks is not a gate. So
// the promise is a test: the fixture directory is enumerated, every version
// from 1 to `PROJECT_SCHEMA_VERSION` must have a file, every file must open,
// and each must hold the version its name claims. The version that ships
// without its fixture now fails here, by number, rather than being noticed
// by a later reader of the comment. Sits before the file's last `describe`
// so a later block appended there does not collide with it (development.md).
describe('every shipped schema version keeps a fixture (#544)', () => {
  // Vite's glob import, so a new fixture is picked up by being committed —
  // there is no list here to forget to extend.
  const fixtures = import.meta.glob('./fixtures/project-v*.bvep.base64', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>
  const versionOf = (path: string): number => Number(/project-v(\d+)/.exec(path)![1])
  const bytesOf = (base64: string): Uint8Array<ArrayBuffer> =>
    Uint8Array.from(atob(base64.trim()), (char) => char.charCodeAt(0))

  it('has a fixture for every version from 1 to PROJECT_SCHEMA_VERSION', () => {
    const present = new Set(Object.keys(fixtures).map(versionOf))
    const missing = Array.from({ length: PROJECT_SCHEMA_VERSION }, (_, index) => index + 1).filter(
      (version) => !present.has(version),
    )
    expect(
      missing,
      `schema version${missing.length === 1 ? '' : 's'} ${missing.join(', ')} ` +
        `ship${missing.length === 1 ? 's' : ''} without a fixture under src/lib/fixtures/ — every shipped version keeps one ` +
        '(projectFile.ts, #71, #544): serialize a project that forces the version and commit ' +
        'its base64 as project-v<N>-<what>.bvep.base64',
    ).toEqual([])
  })

  it('opens every committed fixture, and each holds the version its name claims', async () => {
    expect(Object.keys(fixtures).length).toBeGreaterThan(0)
    for (const [path, base64] of Object.entries(fixtures)) {
      const bytes = bytesOf(base64)
      const result = await deserializeProject(bytes)
      expect(result.ok, `${path}: ${result.ok ? 'opens' : result.error}`).toBe(true)
      // A fixture misnamed for its version would satisfy the count above
      // while pinning nothing about the version it is named for.
      expect((await gunzipJson(bytes)).schemaVersion, `${path} holds the version its name says`).toBe(
        versionOf(path),
      )
    }
  })
})

// Shape groups (#683, schema version 23): the optional-collection rules —
// the key is written only while any exist, a shape-free project stays
// byte-identical at its lower version, and a malformed shape is refused by
// name rather than silently dropped.
describe('shape groups in project files (#683, schema version 23)', () => {
  const shapeGroups: ShapeGroup[] = [
    {
      id: 'g1',
      offset: 1,
      duration: 3,
      fadeIn: 0.5,
      shapes: [
        {
          id: 's1',
          kind: 'ellipse',
          x: 0.4,
          y: 0.35,
          width: 0.2,
          height: 0.3,
          stroke: '#e53935',
          strokeOpacity: 1,
          thickness: 6 / 1080,
          fill: '#e53935',
          fillOpacity: 0,
        },
        {
          id: 's2',
          kind: 'rectangle',
          x: 0.1,
          y: 0.1,
          width: 0.3,
          height: 0.2,
          stroke: '#000000',
          strokeOpacity: 0.5,
          thickness: 0,
          fill: '#ffeb3b',
          fillOpacity: 0.35,
          cornerRadius: 0.02,
        },
      ],
    },
  ]

  it('round-trips shape groups at version 23', async () => {
    const bytes = await serializeProject(library, { ...timeline, shapeGroups })
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(SHAPE_GROUPS_SCHEMA_VERSION)
    expect((document.timeline as Record<string, unknown>).shapeGroups).toEqual(shapeGroups)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.shapeGroups).toEqual(shapeGroups)
  })

  it('round-trips a renamed group\'s name, as an additive key with no version bump (#687)', async () => {
    const named: ShapeGroup[] = [{ ...shapeGroups[0], name: 'Callouts' }]
    const bytes = await serializeProject(library, { ...timeline, shapeGroups: named })
    const document = await gunzipJson(bytes)
    // A build without names ignores the key and shows the derived name, so
    // the file stays at the version the shapes themselves need.
    expect(document.schemaVersion).toBe(SHAPE_GROUPS_SCHEMA_VERSION)
    const written = (document.timeline as { shapeGroups: Record<string, unknown>[] }).shapeGroups[0]
    expect(written.name).toBe('Callouts')
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.shapeGroups).toEqual(named)
    // An unnamed group writes no key at all, so its file is unchanged.
    const unnamed = await gunzipJson(await serializeProject(library, { ...timeline, shapeGroups }))
    const unnamedGroup = (unnamed.timeline as { shapeGroups: Record<string, unknown>[] }).shapeGroups[0]
    expect(unnamedGroup).not.toHaveProperty('name')
  })

  it('writes no key and no version bump for a project without shape groups', async () => {
    const without = await serializeProject(library, timeline)
    const explicitlyEmpty = await serializeProject(library, { ...timeline, shapeGroups: [] })
    expect(new Uint8Array(explicitlyEmpty)).toEqual(new Uint8Array(without))
    const document = await gunzipJson(without)
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect(document.timeline as Record<string, unknown>).not.toHaveProperty('shapeGroups')
    const result = await deserializeProject(without)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.timeline).not.toHaveProperty('shapeGroups')
  })

  it('refuses a malformed group or shape by name', async () => {
    const withGroups = (list: unknown[]) => ({
      ...validDocument(),
      schemaVersion: SHAPE_GROUPS_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, shapeGroups: list },
    })
    const group = shapeGroups[0]
    const shape = group.shapes[0]
    await expectRefusal(
      await gzipJson(withGroups([{ ...group, duration: 0 }])),
      'timeline.shapeGroups[0].duration',
    )
    await expectRefusal(
      await gzipJson(withGroups([{ ...group, shapes: [] }])),
      'timeline.shapeGroups[0].shapes must not be empty',
    )
    await expectRefusal(
      await gzipJson(withGroups([{ ...group, shapes: [{ ...shape, kind: 'star' }] }])),
      'timeline.shapeGroups[0].shapes[0].kind "star" is unknown',
    )
    await expectRefusal(
      await gzipJson(withGroups([{ ...group, shapes: [{ ...shape, stroke: 'red' }] }])),
      'timeline.shapeGroups[0].shapes[0] is not a valid shape',
    )
    await expectRefusal(
      await gzipJson(withGroups([{ ...group, shapes: [{ ...shape, fillOpacity: 2 }] }])),
      'timeline.shapeGroups[0].shapes[0] is not a valid shape',
    )
    // A corner radius belongs to rectangles; an ellipse carrying one is refused.
    await expectRefusal(
      await gzipJson(withGroups([{ ...group, shapes: [{ ...shape, cornerRadius: 0.1 }] }])),
      'timeline.shapeGroups[0].shapes[0] is not a valid shape',
    )
    await expectRefusal(
      await gzipJson(withGroups([{ ...group, shapes: [shape, shape] }])),
      'timeline.shapeGroups[0].shapes[1].id "s1" is duplicated',
    )
    await expectRefusal(
      await gzipJson(withGroups([group, group])),
      'timeline.shapeGroups[1].id "g1" is duplicated',
    )
  })

  it('a version-22 build refuses the file by version rather than dropping the shapes', async () => {
    // What makes the bump worth having: an older build reads the version
    // first and says the file is newer, instead of opening it shape-less.
    const document = await gunzipJson(await serializeProject(library, { ...timeline, shapeGroups }))
    expect(document.schemaVersion).toBeGreaterThan(SOFT_SPOTLIGHT_SCHEMA_VERSION)
  })

  it('deserializes the committed v23 shape-groups fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV23ShapeGroupsReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: { clips: expectedProject.clips, timeline: { ...expectedProject.timeline, shapeGroups } },
    })
  })
})

// Arrows in shape groups (#684, schema version 24): a group holding an
// arrow forces 24, a group of boxes alone stays at 23 (so a #683 build
// still opens it), and an arrow's own fields are refused by name.
describe('arrows in shape groups in project files (#684, schema version 24)', () => {
  const arrowGroups: ShapeGroup[] = [
    {
      id: 'g1',
      offset: 1,
      duration: 3,
      shapes: [
        {
          id: 'a1',
          kind: 'arrow',
          tailX: 0.2,
          tailY: 0.7,
          tipX: 0.45,
          tipY: 0.4,
          heads: 'tip',
          headSize: 'medium',
          stroke: '#e53935',
          strokeOpacity: 1,
          thickness: 6 / 1080,
          fill: '#e53935',
          fillOpacity: 0,
        },
        {
          id: 'a2',
          kind: 'arrow',
          tailX: 0.6,
          tailY: 0.2,
          tipX: 0.9,
          tipY: 0.2,
          heads: 'none',
          headSize: 'large',
          stroke: '#ffeb3b',
          strokeOpacity: 0.5,
          thickness: 0.01,
          fill: '#000000',
          fillOpacity: 0.35,
        },
        {
          id: 's1',
          kind: 'rectangle',
          x: 0.1,
          y: 0.1,
          width: 0.3,
          height: 0.2,
          stroke: '#000000',
          strokeOpacity: 1,
          thickness: 0.004,
          fill: '#ffffff',
          fillOpacity: 0,
          cornerRadius: 0.01,
        },
      ],
    },
  ]
  const arrow = arrowGroups[0].shapes[0]

  it('round-trips arrows, lines and box shapes together at version 24', async () => {
    const bytes = await serializeProject(library, { ...timeline, shapeGroups: arrowGroups })
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(ARROW_SHAPES_SCHEMA_VERSION)
    expect((document.timeline as Record<string, unknown>).shapeGroups).toEqual(arrowGroups)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.shapeGroups).toEqual(arrowGroups)
  })

  it('keeps a group without arrows at version 23, which a #683 build opens', async () => {
    const boxesOnly = [{ ...arrowGroups[0], shapes: [arrowGroups[0].shapes[2]] }]
    const document = await gunzipJson(
      await serializeProject(library, { ...timeline, shapeGroups: boxesOnly }),
    )
    expect(document.schemaVersion).toBe(SHAPE_GROUPS_SCHEMA_VERSION)
  })

  it('refuses a malformed arrow by name', async () => {
    const withShapes = (shapes: unknown[]) => ({
      ...validDocument(),
      schemaVersion: ARROW_SHAPES_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, shapeGroups: [{ ...arrowGroups[0], shapes }] },
    })
    await expectRefusal(
      await gzipJson(withShapes([{ ...arrow, heads: 'tail' }])),
      'timeline.shapeGroups[0].shapes[0].heads "tail" is not one of tip, both, none',
    )
    await expectRefusal(
      await gzipJson(withShapes([{ ...arrow, headSize: 'huge' }])),
      'timeline.shapeGroups[0].shapes[0].headSize "huge" is not one of small, medium, large',
    )
    await expectRefusal(
      await gzipJson(withShapes([{ ...arrow, tipX: undefined }])),
      'timeline.shapeGroups[0].shapes[0].tipX',
    )
    // Off the frame, and with no length to point along.
    await expectRefusal(
      await gzipJson(withShapes([{ ...arrow, tipY: 1.2 }])),
      'timeline.shapeGroups[0].shapes[0] is not a valid shape',
    )
    await expectRefusal(
      await gzipJson(withShapes([{ ...arrow, tipX: arrow.kind === 'arrow' ? arrow.tailX : 0, tipY: 0.7 }])),
      'timeline.shapeGroups[0].shapes[0] is not a valid shape',
    )
  })

  it('a version-23 build refuses the file by version rather than meeting an unknown kind', async () => {
    const document = await gunzipJson(
      await serializeProject(library, { ...timeline, shapeGroups: arrowGroups }),
    )
    expect(document.schemaVersion).toBeGreaterThan(SHAPE_GROUPS_SCHEMA_VERSION)
  })

  it('deserializes the committed v24 arrow-shapes fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV24ArrowShapesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: { ...expectedProject.timeline, shapeGroups: arrowGroups },
      },
    })
  })
})

// Line styles (#688, schema version 25): a dashed or dotted shape forces 25;
// solid is written as no key, so an all-solid file keeps its version and its
// bytes, and a #684 build still opens it.
describe('line styles of shapes in project files (#688, schema version 25)', () => {
  const lineGroups: ShapeGroup[] = [
    {
      id: 'g1',
      offset: 1,
      duration: 3,
      shapes: [
        {
          id: 's1',
          kind: 'rectangle',
          x: 0.1,
          y: 0.1,
          width: 0.3,
          height: 0.2,
          stroke: '#e53935',
          strokeOpacity: 1,
          thickness: 0.01,
          fill: '#e53935',
          fillOpacity: 0,
          lineStyle: 'dashed',
        },
        {
          id: 's2',
          kind: 'ellipse',
          x: 0.5,
          y: 0.5,
          width: 0.2,
          height: 0.3,
          stroke: '#000000',
          strokeOpacity: 0.5,
          thickness: 0.004,
          fill: '#ffffff',
          fillOpacity: 0,
          lineStyle: 'dotted',
        },
        {
          id: 'a1',
          kind: 'arrow',
          tailX: 0.2,
          tailY: 0.7,
          tipX: 0.45,
          tipY: 0.4,
          heads: 'both',
          headSize: 'small',
          stroke: '#ffeb3b',
          strokeOpacity: 1,
          thickness: 6 / 1080,
          fill: '#ffeb3b',
          fillOpacity: 0,
          lineStyle: 'dashed',
        },
        {
          id: 's3',
          kind: 'rectangle',
          x: 0.6,
          y: 0.1,
          width: 0.2,
          height: 0.2,
          stroke: '#000000',
          strokeOpacity: 1,
          thickness: 0.004,
          fill: '#ffffff',
          fillOpacity: 0,
        },
      ],
    },
  ]
  const solidOnly: ShapeGroup[] = [
    {
      ...lineGroups[0],
      shapes: lineGroups[0].shapes.map((shape) => {
        const { lineStyle: _solid, ...rest } = shape
        return rest
      }),
    },
  ]

  it('round-trips dashed, dotted and solid shapes together at version 25', async () => {
    const bytes = await serializeProject(library, { ...timeline, shapeGroups: lineGroups })
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(LINE_STYLES_SCHEMA_VERSION)
    expect((document.timeline as Record<string, unknown>).shapeGroups).toEqual(lineGroups)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.shapeGroups).toEqual(lineGroups)
  })

  it('writes solid as no key, so an all-solid file keeps the version a #684 build opens', async () => {
    const document = await gunzipJson(
      await serializeProject(library, { ...timeline, shapeGroups: solidOnly }),
    )
    expect(document.schemaVersion).toBe(ARROW_SHAPES_SCHEMA_VERSION)
    const shapes = ((document.timeline as Record<string, unknown>).shapeGroups as ShapeGroup[])[0].shapes
    expect(shapes.some((shape) => 'lineStyle' in shape)).toBe(false)
    // A shape explicitly set solid writes the same bytes as one never dashed.
    const explicit = [{ ...solidOnly[0], shapes: solidOnly[0].shapes.map((shape) => ({ ...shape, lineStyle: 'solid' as const })) }]
    expect(await serializeProject(library, { ...timeline, shapeGroups: explicit })).toEqual(
      await serializeProject(library, { ...timeline, shapeGroups: solidOnly }),
    )
  })

  it('opens a file without the field with every shape solid, and reads a written "solid" as no key', async () => {
    const withShapes = (shapes: unknown[]) => ({
      ...validDocument(),
      schemaVersion: LINE_STYLES_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, shapeGroups: [{ ...lineGroups[0], shapes }] },
    })
    const result = await deserializeProject(
      await gzipJson(withShapes(solidOnly[0].shapes.map((shape) => ({ ...shape, lineStyle: 'solid' })))),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.shapeGroups).toEqual(solidOnly)
  })

  it('refuses an unknown line style by name', async () => {
    await expectRefusal(
      await gzipJson({
        ...validDocument(),
        schemaVersion: LINE_STYLES_SCHEMA_VERSION,
        timeline: {
          ...validDocument().timeline,
          shapeGroups: [{ ...lineGroups[0], shapes: [{ ...lineGroups[0].shapes[0], lineStyle: 'wavy' }] }],
        },
      }),
      'timeline.shapeGroups[0].shapes[0].lineStyle "wavy" is not one of solid, dashed, dotted',
    )
  })

  it('deserializes the committed v25 line-styles fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV25LineStylesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: { ...expectedProject.timeline, shapeGroups: lineGroups },
      },
    })
  })
})

describe('overlay zooms in project files (#699, schema version 26)', () => {
  const stored = {
    id: 'v1',
    clipId: 'c2',
    name: 'city.webm',
    duration: 4,
    offset: 1.5,
    inPoint: 0.5,
    outPoint: 3,
    x: 0.6,
    y: 0.6,
    width: 0.35,
    height: 0.35,
  }
  const overlayZooms = [
    { id: 'oz1', start: 0.25, rampIn: 0.25, hold: 1, rampOut: 0.25, scale: 2, centerX: 0.75, centerY: 0.5 },
  ]
  const zoomedTimeline = (zooms: typeof overlayZooms | []): TimelineState => ({
    ...timeline,
    videoOverlays: [{ ...stored, url: 'blob:session/c2', zooms }],
  })

  it('round-trips an overlay zoom at version 26, without an entryId', async () => {
    const bytes = await serializeProject(library, zoomedTimeline(overlayZooms))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(OVERLAY_ZOOMS_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect(written.zooms).toEqual(overlayZooms)
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: { ...expectedProject.timeline, videoOverlays: [{ ...stored, zooms: overlayZooms }] },
      },
    })
  })

  it('writes an overlay without zooms byte-identically, at the version it had before', async () => {
    const zoomFree: TimelineState = { ...timeline, videoOverlays: [{ ...stored, url: 'blob:session/c2' }] }
    const bytes = await serializeProject(library, zoomFree)
    expect((await gunzipJson(bytes)).schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    // An empty list is no zoom at all, the redactions' rule.
    expect(await serializeProject(library, zoomedTimeline([]))).toEqual(bytes)
  })

  it('refuses a zoom that is not a magnification, or a duplicated id, by path', async () => {
    const withZooms = (zooms: unknown[]) => ({
      ...validDocument(),
      schemaVersion: OVERLAY_ZOOMS_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, videoOverlays: [{ ...stored, zooms }] },
    })
    await expectRefusal(
      await gzipJson(withZooms([{ ...overlayZooms[0], scale: 1 }])),
      'timeline.videoOverlays[0].zooms[0].scale must be greater than 1',
    )
    await expectRefusal(
      await gzipJson(withZooms([overlayZooms[0], { ...overlayZooms[0], start: 2 }])),
      'timeline.videoOverlays[0].zooms[1].id "oz1" is duplicated',
    )
  })

  it('deserializes the committed v26 overlay-zooms fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV26OverlayZoomsReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.videoOverlays).toEqual([{ ...stored, zooms: overlayZooms }])
  })
})

describe('overlay borders in project files (#697, schema version 27)', () => {
  const stored = {
    id: 'v1',
    clipId: 'c2',
    name: 'city.webm',
    duration: 4,
    offset: 1.5,
    inPoint: 0.5,
    outPoint: 3,
    x: 0.6,
    y: 0.6,
    width: 0.35,
    height: 0.35,
    shapeMask: { kind: 'ellipse' as const },
  }
  const border = { color: '#ff0000', thickness: 10 / 1080 }
  const borderedTimeline = (withBorder: boolean): TimelineState => ({
    ...timeline,
    videoOverlays: [{ ...stored, url: 'blob:session/c2', ...(withBorder ? { border } : {}) }],
  })

  it('round-trips an overlay border at version 27', async () => {
    const bytes = await serializeProject(library, borderedTimeline(true))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(OVERLAY_BORDERS_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect(written.border).toEqual(border)
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: { ...expectedProject.timeline, videoOverlays: [{ ...stored, border }] },
      },
    })
  })

  it('writes a border-free overlay with no key, at the version it had before', async () => {
    const bytes = await serializeProject(library, borderedTimeline(false))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(SHAPE_MASK_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect('border' in written).toBe(false)
  })

  it('refuses a border with no thickness, too thick, or not a stored colour, by path', async () => {
    const withBorder = (value: unknown) => ({
      ...validDocument(),
      schemaVersion: OVERLAY_BORDERS_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, videoOverlays: [{ ...stored, border: value }] },
    })
    await expectRefusal(
      await gzipJson(withBorder({ ...border, thickness: 0 })),
      'timeline.videoOverlays[0].border.thickness must be above 0 and at most 0.1',
    )
    await expectRefusal(
      await gzipJson(withBorder({ ...border, thickness: 0.2 })),
      'timeline.videoOverlays[0].border.thickness must be above 0 and at most 0.1',
    )
    await expectRefusal(
      await gzipJson(withBorder({ ...border, color: 'red' })),
      'timeline.videoOverlays[0].border.color must be a lower-case #rrggbb colour',
    )
  })

  it('deserializes the committed v27 overlay-borders fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV27OverlayBordersReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.videoOverlays).toEqual([{ ...stored, border }])
  })
})

describe('overlay speed segments and pauses in project files (#700, schema version 28)', () => {
  const stored = {
    id: 'v1',
    clipId: 'c2',
    name: 'city.webm',
    duration: 4,
    offset: 1.5,
    inPoint: 0.5,
    outPoint: 3,
    x: 0.6,
    y: 0.6,
    width: 0.35,
    height: 0.35,
  }
  const overlayRemaps = [
    { id: 'or1', kind: 'speed' as const, start: 0.25, end: 1.25, factor: 2 },
    { id: 'or2', kind: 'pause' as const, at: 1.5, hold: 0.75 },
  ]
  const remappedTimeline = (remaps: typeof overlayRemaps | []): TimelineState => ({
    ...timeline,
    videoOverlays: [{ ...stored, url: 'blob:session/c2', remaps }],
  })

  it('round-trips overlay remaps at version 28, without an entryId', async () => {
    const bytes = await serializeProject(library, remappedTimeline(overlayRemaps))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(OVERLAY_REMAPS_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect(written.remaps).toEqual(overlayRemaps)
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: { ...expectedProject.timeline, videoOverlays: [{ ...stored, remaps: overlayRemaps }] },
      },
    })
  })

  it('writes an overlay without remaps byte-identically, at the version it had before', async () => {
    const remapFree: TimelineState = { ...timeline, videoOverlays: [{ ...stored, url: 'blob:session/c2' }] }
    const bytes = await serializeProject(library, remapFree)
    expect((await gunzipJson(bytes)).schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    // An empty list is no remap at all, the zooms' rule.
    expect(await serializeProject(library, remappedTimeline([]))).toEqual(bytes)
  })

  it('refuses a zero factor, an empty segment, a duplicated id, and remaps on an image overlay, by path', async () => {
    const withRemaps = (remaps: unknown[], overlay: Record<string, unknown> = stored) => ({
      ...validDocument(),
      schemaVersion: OVERLAY_REMAPS_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, videoOverlays: [{ ...overlay, remaps }] },
    })
    await expectRefusal(
      await gzipJson(withRemaps([{ ...overlayRemaps[0], factor: 0 }])),
      'timeline.videoOverlays[0].remaps[0].factor must be greater than 0',
    )
    await expectRefusal(
      await gzipJson(withRemaps([{ ...overlayRemaps[0], end: 0.25 }])),
      'timeline.videoOverlays[0].remaps[0] source range is empty (start must be less than end)',
    )
    await expectRefusal(
      await gzipJson(withRemaps([overlayRemaps[0], { ...overlayRemaps[1], id: 'or1' }])),
      'timeline.videoOverlays[0].remaps[1].id "or1" is duplicated',
    )
  })

  it('deserializes the committed v28 overlay-remaps fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV28OverlayRemapsReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.videoOverlays).toEqual([{ ...stored, remaps: overlayRemaps }])
  })
})

describe('overlay drop shadows in project files (#698, schema version 29)', () => {
  const stored = {
    id: 'v1',
    clipId: 'c2',
    name: 'city.webm',
    duration: 4,
    offset: 1.5,
    inPoint: 0.5,
    outPoint: 3,
    x: 0.6,
    y: 0.6,
    width: 0.35,
    height: 0.35,
    shapeMask: { kind: 'ellipse' as const },
    border: { color: '#ff0000', thickness: 10 / 1080 },
  }
  const shadow = {
    color: '#000000',
    opacity: 0.5,
    blur: 8 / 1080,
    offsetX: 6 / 1080,
    offsetY: -6 / 1080,
  }
  const shadowedTimeline = (withShadow: boolean): TimelineState => ({
    ...timeline,
    videoOverlays: [{ ...stored, url: 'blob:session/c2', ...(withShadow ? { shadow } : {}) }],
  })

  it('round-trips an overlay shadow at version 29', async () => {
    const bytes = await serializeProject(library, shadowedTimeline(true))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(OVERLAY_SHADOWS_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect(written.shadow).toEqual(shadow)
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: { ...expectedProject.timeline, videoOverlays: [{ ...stored, shadow }] },
      },
    })
  })

  it('writes a shadow-free overlay with no key, at the version it had before', async () => {
    const bytes = await serializeProject(library, shadowedTimeline(false))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(OVERLAY_BORDERS_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect('shadow' in written).toBe(false)
  })

  it('refuses an out-of-range opacity, blur or offset, or an unstored colour, by path', async () => {
    const withShadow = (value: unknown) => ({
      ...validDocument(),
      schemaVersion: OVERLAY_SHADOWS_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, videoOverlays: [{ ...stored, shadow: value }] },
    })
    await expectRefusal(
      await gzipJson(withShadow({ ...shadow, opacity: 1.5 })),
      'timeline.videoOverlays[0].shadow.opacity must be within [0, 1]',
    )
    await expectRefusal(
      await gzipJson(withShadow({ ...shadow, blur: -0.01 })),
      'timeline.videoOverlays[0].shadow.blur must be within [0, 0.1]',
    )
    await expectRefusal(
      await gzipJson(withShadow({ ...shadow, offsetY: -0.2 })),
      'timeline.videoOverlays[0].shadow.offsetY must be within ±0.1',
    )
    await expectRefusal(
      await gzipJson(withShadow({ ...shadow, color: '#FF0000' })),
      'timeline.videoOverlays[0].shadow.color must be a lower-case #rrggbb colour',
    )
  })

  it('deserializes the committed v29 overlay-shadows fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV29OverlayShadowsReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.videoOverlays).toEqual([{ ...stored, shadow }])
  })
})

// Numbered badges (#689, schema version 30): a badge in any shape group
// forces 30; a badge-free file keeps its version and its bytes.
describe('numbered badges in project files (#689, schema version 30)', () => {
  const badge: Shape = {
    id: 'b1',
    kind: 'badge',
    centerX: 0.25,
    centerY: 0.4,
    size: 0.08,
    number: 1,
    numberColor: '#ffffff',
    stroke: '#ffffff',
    strokeOpacity: 1,
    thickness: 0,
    fill: '#e53935',
    fillOpacity: 1,
  }
  const badgeGroups: ShapeGroup[] = [
    {
      id: 'g1',
      offset: 1,
      duration: 3,
      shapes: [
        badge,
        {
          ...badge,
          id: 'b2',
          centerX: 0.5,
          number: 12,
          numberColor: '#000000',
          fill: '#ffeb3b',
          thickness: 0.004,
          lineStyle: 'dashed',
        },
        {
          id: 'e1',
          kind: 'ellipse',
          x: 0.6,
          y: 0.3,
          width: 0.2,
          height: 0.3,
          stroke: '#e53935',
          strokeOpacity: 1,
          thickness: 0.005,
          fill: '#e53935',
          fillOpacity: 0,
        },
      ],
    },
  ]

  it('round-trips badges beside a box shape at version 30', async () => {
    const bytes = await serializeProject(library, { ...timeline, shapeGroups: badgeGroups })
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(BADGE_SHAPES_SCHEMA_VERSION)
    expect((document.timeline as Record<string, unknown>).shapeGroups).toEqual(badgeGroups)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.shapeGroups).toEqual(badgeGroups)
  })

  it('keeps a group without badges at the version it had before', async () => {
    const withoutBadges = [{ ...badgeGroups[0], shapes: [badgeGroups[0].shapes[2]] }]
    const document = await gunzipJson(
      await serializeProject(library, { ...timeline, shapeGroups: withoutBadges }),
    )
    expect(document.schemaVersion).toBe(SHAPE_GROUPS_SCHEMA_VERSION)
  })

  it('refuses a malformed badge by name', async () => {
    const withShapes = (shapes: unknown[]) => ({
      ...validDocument(),
      schemaVersion: BADGE_SHAPES_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, shapeGroups: [{ ...badgeGroups[0], shapes }] },
    })
    await expectRefusal(
      await gzipJson(withShapes([{ ...badge, centerY: undefined }])),
      'timeline.shapeGroups[0].shapes[0].centerY',
    )
    await expectRefusal(
      await gzipJson(withShapes([{ ...badge, numberColor: 7 }])),
      'timeline.shapeGroups[0].shapes[0].numberColor',
    )
    // A fractional number, a number past 999, a disc too small to read and
    // a centre off the frame are each refused as an invalid shape.
    for (const change of [{ number: 2.5 }, { number: 1000 }, { size: 0.01 }, { centerX: 1.2 }]) {
      await expectRefusal(
        await gzipJson(withShapes([{ ...badge, ...change }])),
        'timeline.shapeGroups[0].shapes[0] is not a valid shape',
      )
    }
  })

  it('deserializes the committed v30 badge-shapes fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV30BadgeShapesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: { ...expectedProject.timeline, shapeGroups: badgeGroups },
      },
    })
  })
})

// The Draw on entrance (#690, schema version 31): a group that draws on
// forces 31; a group with the Fade entrance writes no key and keeps its
// version and its bytes.
describe('the Draw on entrance in project files (#690, schema version 31)', () => {
  const ellipse: Shape = {
    id: 's1',
    kind: 'ellipse',
    x: 0.3,
    y: 0.3,
    width: 0.4,
    height: 0.4,
    stroke: '#e53935',
    strokeOpacity: 1,
    thickness: 0.01,
    fill: '#e53935',
    fillOpacity: 0,
  }
  const drawOnGroups: ShapeGroup[] = [
    { id: 'g1', offset: 1, duration: 3, drawOn: 1, fadeOut: 0.5, shapes: [ellipse] },
    { id: 'g2', offset: 5, duration: 2, fadeIn: 0.5, shapes: [{ ...ellipse, id: 's2' }] },
  ]

  it('round-trips a drawing group beside a fading one at version 31', async () => {
    const bytes = await serializeProject(library, { ...timeline, shapeGroups: drawOnGroups })
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(DRAW_ON_SCHEMA_VERSION)
    expect((document.timeline as Record<string, unknown>).shapeGroups).toEqual(drawOnGroups)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.shapeGroups).toEqual(drawOnGroups)
  })

  it('keeps a project whose groups all fade at the version and bytes it had before', async () => {
    const fading = [drawOnGroups[1]]
    const bytes = await serializeProject(library, { ...timeline, shapeGroups: fading })
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(SHAPE_GROUPS_SCHEMA_VERSION)
    expect(JSON.stringify((document.timeline as Record<string, unknown>).shapeGroups)).not.toContain('drawOn')
  })

  it('opens a group without the key with the Fade entrance', async () => {
    const result = await deserializeProject(
      await serializeProject(library, { ...timeline, shapeGroups: [drawOnGroups[1]] }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.shapeGroups?.[0]).not.toHaveProperty('drawOn')
  })

  it('refuses a draw-on of no length, or one beside a fade-in, by name', async () => {
    const withGroup = (group: Record<string, unknown>) => ({
      ...validDocument(),
      schemaVersion: DRAW_ON_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, shapeGroups: [group] },
    })
    await expectRefusal(
      await gzipJson(withGroup({ ...drawOnGroups[0], drawOn: 0 })),
      'timeline.shapeGroups[0].drawOn must be greater than 0',
    )
    await expectRefusal(
      await gzipJson(withGroup({ ...drawOnGroups[0], drawOn: 'soon' })),
      'timeline.shapeGroups[0].drawOn',
    )
    await expectRefusal(
      await gzipJson(withGroup({ ...drawOnGroups[0], fadeIn: 0.5 })),
      'timeline.shapeGroups[0] has both fadeIn and drawOn',
    )
  })

  it('deserializes the committed v31 draw-on fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV31DrawOnReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedProject.clips,
        timeline: { ...expectedProject.timeline, shapeGroups: drawOnGroups },
      },
    })
  })
})

// A Volume above 1 (#751, schema version 32): since #692 Volume runs to 4,
// and a build from before it refuses a boosted Volume as out of range, so a
// file holding one is written at 32 and an older build refuses it by
// version instead. A file with no Volume above 1 keeps its version.
describe('a Volume above 1 in project files (#751, schema version 32)', () => {
  const boostLibrary: MediaLibraryState = {
    ...library,
    clips: [...library.clips, { id: 'a1', name: 'music.mp3', duration: 185, url: 'blob:session/a1', kind: 'audio' }],
  }
  const track = {
    id: 't1', clipId: 'a1', name: 'music.mp3', duration: 185, url: 'blob:session/a1',
    offset: 2, inPoint: 10, outPoint: 40,
  }
  const overlay = {
    id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4, url: 'blob:session/c2',
    offset: 1.5, inPoint: 0.5, outPoint: 3, x: 0.6, y: 0.6, width: 0.35, height: 0.35,
  }
  /** The project with one element of `kind` at `volume`, and the rest unset. */
  const withVolume = (kind: 'entry' | 'audio-track' | 'video-overlay', volume: number): TimelineState => ({
    ...timeline,
    entries: timeline.entries.map((entry, index) => (kind === 'entry' && index === 0 ? { ...entry, volume } : entry)),
    audioTracks: [kind === 'audio-track' ? { ...track, volume } : track],
    videoOverlays: [kind === 'video-overlay' ? { ...overlay, volume } : overlay],
  })
  const versionOf = async (state: TimelineState) =>
    (await gunzipJson(await serializeProject(boostLibrary, state))).schemaVersion

  it('writes version 32 when any one entry, track or overlay is above 1, and reads it back', async () => {
    for (const kind of ['entry', 'audio-track', 'video-overlay'] as const) {
      const bytes = await serializeProject(boostLibrary, withVolume(kind, 2))
      expect((await gunzipJson(bytes)).schemaVersion, kind).toBe(BOOSTED_VOLUME_SCHEMA_VERSION)
      const result = await deserializeProject(bytes)
      expect(result.ok, kind).toBe(true)
      if (!result.ok) continue
      const read = result.project.timeline
      const volume =
        kind === 'entry' ? read.entries[0].volume : kind === 'audio-track' ? read.audioTracks?.[0].volume : read.videoOverlays?.[0].volume
      expect(volume, kind).toBe(2)
    }
  })

  it('keeps the version a project had before when no Volume is above 1, 1 itself included', async () => {
    // The same project with no Volume set at all.
    const unset = await versionOf({ ...timeline, audioTracks: [track], videoOverlays: [overlay] })
    expect(unset).not.toBe(BOOSTED_VOLUME_SCHEMA_VERSION)
    for (const kind of ['entry', 'audio-track', 'video-overlay'] as const) {
      for (const volume of [0, 0.5, 1]) {
        expect(await versionOf(withVolume(kind, volume)), `${kind} at ${volume}`).toBe(unset)
      }
    }
    // The bound is strict: the smallest boost forces it.
    expect(await versionOf(withVolume('audio-track', 1.01))).toBe(BOOSTED_VOLUME_SCHEMA_VERSION)
  })

  it('outranks every other version-forcing content: a boost beside a draw-on is still 32', async () => {
    const drawing: ShapeGroup = {
      id: 'g1', offset: 1, duration: 3, drawOn: 1,
      shapes: [{
        id: 's1', kind: 'ellipse', x: 0.3, y: 0.3, width: 0.4, height: 0.4,
        stroke: '#e53935', strokeOpacity: 1, thickness: 0.01, fill: '#e53935', fillOpacity: 0,
      }],
    }
    expect(await versionOf({ ...withVolume('entry', 3), shapeGroups: [drawing] })).toBe(BOOSTED_VOLUME_SCHEMA_VERSION)
    expect(await versionOf({ ...withVolume('entry', 1), shapeGroups: [drawing] })).toBe(DRAW_ON_SCHEMA_VERSION)
  })

  it('deserializes the committed v32 boosted-volume fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV32BoostedVolumeReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: {
          ...expectedProject.timeline,
          entries: expectedProject.timeline.entries.map((entry, index) => (index === 0 ? { ...entry, volume: 2 } : entry)),
        },
      },
    })
  })
})

// Overlay Moves (#834, schema version 33): a Move on any overlay forces 33;
// a Move-free file keeps its version and its bytes.
describe('overlay Moves in project files (#834, schema version 33)', () => {
  const stored = {
    id: 'v1',
    clipId: 'c2',
    name: 'city.webm',
    duration: 4,
    offset: 1.5,
    inPoint: 0.5,
    outPoint: 3,
    x: 0.6,
    y: 0.6,
    width: 0.35,
    height: 0.35,
  }
  const moves = [
    { id: 'm1', start: 0.5, glide: 1, x: 0.05, y: 0.6, width: 0.35, height: 0.35 },
    { id: 'm2', start: 2, glide: 0.25, x: 0.05, y: 0.05, width: 0.2, height: 0.2 },
  ]
  const movingTimeline = (withMoves: boolean): TimelineState => ({
    ...timeline,
    videoOverlays: [{ ...stored, url: 'blob:session/c2', ...(withMoves ? { moves } : {}) }],
  })

  it('round-trips an overlay\'s Moves at version 33', async () => {
    expect(OVERLAY_MOVES_SCHEMA_VERSION).toBe(33)
    const bytes = await serializeProject(library, movingTimeline(true))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(OVERLAY_MOVES_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect(written.moves).toEqual(moves)
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: { ...expectedProject.timeline, videoOverlays: [{ ...stored, moves }] },
      },
    })
  })

  it('writes a Move-free overlay with no key, byte-identical to a file written without the field', async () => {
    const bytes = await serializeProject(library, movingTimeline(false))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBeLessThan(OVERLAY_MOVES_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect('moves' in written).toBe(false)
    const emptied = await serializeProject(library, {
      ...timeline,
      videoOverlays: [{ ...stored, url: 'blob:session/c2', moves: [] }],
    })
    expect(Array.from(emptied)).toEqual(Array.from(bytes))
  })

  it('refuses a malformed Move by path', async () => {
    const withMoves = (value: unknown) => ({
      ...validDocument(),
      schemaVersion: OVERLAY_MOVES_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, videoOverlays: [{ ...stored, moves: value }] },
    })
    await expectRefusal(
      await gzipJson(withMoves([{ ...moves[0], glide: -1 }])),
      'timeline.videoOverlays[0].moves[0].glide must not be negative',
    )
    await expectRefusal(
      await gzipJson(withMoves([{ ...moves[0], width: 1.5 }])),
      'timeline.videoOverlays[0].moves[0].width must be within (0, 1]',
    )
    await expectRefusal(
      await gzipJson(withMoves([moves[0], { ...moves[1], x: 0.9 }])),
      'timeline.videoOverlays[0].moves[1].x places the rectangle beyond the frame edge',
    )
    await expectRefusal(
      await gzipJson(withMoves([moves[0], { ...moves[1], id: 'm1' }])),
      'timeline.videoOverlays[0].moves[1].id "m1" is duplicated',
    )
  })

  it('deserializes the committed v33 overlay-moves fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV33OverlayMovesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.videoOverlays).toEqual([{ ...stored, moves }])
  })
})

// Picture effects (#862, schema version 34): an effect on any entry forces
// 34; an effect-free file keeps its version and its bytes. The parser checks
// structure only; whether a type is known is the open flow's question.
describe('picture effects in project files (#862, schema version 34)', () => {
  const effects: PictureEffect[] = [
    { id: 'p1', entryId: 'e1', type: 'vignette', start: 1, end: 4, params: { strength: 0.6 } },
    { id: 'p2', entryId: 'e1', type: 'blur', start: 2, end: 3.5, params: { amount: 8 } },
  ]
  const effectTimeline = (pictureEffects: TimelineState['pictureEffects']): TimelineState => ({
    ...timeline,
    ...(pictureEffects === undefined ? {} : { pictureEffects }),
  })
  const withEffects = (value: unknown) => ({
    ...validDocument(),
    schemaVersion: PICTURE_EFFECTS_SCHEMA_VERSION,
    timeline: { ...validDocument().timeline, pictureEffects: value },
  })

  it('round-trips picture effects at version 34, types it does not know included', async () => {
    const bytes = await serializeProject(library, effectTimeline(effects))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(PICTURE_EFFECTS_SCHEMA_VERSION)
    expect((document.timeline as Record<string, unknown>).pictureEffects).toEqual(effects)
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: { ...expectedProject, timeline: { ...expectedProject.timeline, pictureEffects: effects } },
    })
  })

  it('writes an effect-free timeline with no key, byte-identical to one that never had the field', async () => {
    const bytes = await serializeProject(library, effectTimeline(undefined))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBeLessThan(PICTURE_EFFECTS_SCHEMA_VERSION)
    expect('pictureEffects' in (document.timeline as Record<string, unknown>)).toBe(false)
    const emptied = await serializeProject(library, effectTimeline([]))
    expect(Array.from(emptied)).toEqual(Array.from(bytes))
  })

  it('refuses a malformed picture effect by path', async () => {
    await expectRefusal(
      await gzipJson(withEffects([{ ...effects[0], entryId: 'nowhere' }])),
      'timeline.pictureEffects[0].entryId "nowhere" does not match any timeline entry',
    )
    await expectRefusal(
      await gzipJson(withEffects([{ ...effects[0], type: '' }])),
      'timeline.pictureEffects[0].type must be a non-empty string',
    )
    await expectRefusal(
      await gzipJson(withEffects([{ ...effects[0], start: -1 }])),
      'timeline.pictureEffects[0].start must not be negative',
    )
    await expectRefusal(
      await gzipJson(withEffects([{ ...effects[0], start: 4, end: 4 }])),
      'timeline.pictureEffects[0] window is empty',
    )
    await expectRefusal(
      await gzipJson(withEffects([{ ...effects[0], params: [0.6] }])),
      'timeline.pictureEffects[0].params must be an object',
    )
    await expectRefusal(
      await gzipJson(withEffects([{ ...effects[0], params: { strength: 'high' } }])),
      'timeline.pictureEffects[0].params.strength must be a finite number',
    )
    await expectRefusal(
      await gzipJson(withEffects([{ ...effects[0], params: { '': 0.6 } }])),
      'timeline.pictureEffects[0].params has an empty key',
    )
    await expectRefusal(
      await gzipJson(withEffects([effects[0], { ...effects[1], id: 'p1' }])),
      'timeline.pictureEffects[1].id "p1" is duplicated',
    )
    await expectRefusal(await gzipJson(withEffects({ p1: effects[0] })), 'timeline.pictureEffects must be an array')
  })

  it('opens a window past its entry and leaves the clamp to normalization', async () => {
    // Fitting the window into the entry is the reducer's rule, re-applied on
    // open (restoreProject → normalizedTimelineState), as zoom windows are.
    const long = { ...effects[0], end: 99 }
    const result = await deserializeProject(await gzipJson(withEffects([long])))
    expect(result.ok && result.project.timeline.pictureEffects).toEqual([long])
  })

  it('deserializes the committed v34 picture-effects fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV34PictureEffectsReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.pictureEffects).toEqual(effects)
  })
})

// Picture effects on overlays (#872, schema version 35): an effect on any
// overlay forces 35; a file whose overlays carry none keeps its version and
// its bytes. The parser checks structure only, as for an entry's effects.
describe('overlay picture effects in project files (#872, schema version 35)', () => {
  const stored = {
    id: 'v1',
    clipId: 'c2',
    name: 'city.webm',
    duration: 4,
    offset: 1.5,
    inPoint: 0.5,
    outPoint: 3,
    x: 0.6,
    y: 0.6,
    width: 0.35,
    height: 0.35,
  }
  const overlayEffects: OverlayPictureEffect[] = [
    { id: 'p1', type: 'blur', start: 0.25, end: 2, params: { amount: 40 } },
    { id: 'p2', type: 'vignette', start: 1, end: 2.5, params: { strength: 60 } },
  ]
  const effectTimeline = (pictureEffects: OverlayPictureEffect[] | undefined): TimelineState => ({
    ...timeline,
    videoOverlays: [{ ...stored, url: 'blob:session/c2', ...(pictureEffects === undefined ? {} : { pictureEffects }) }],
  })
  const withOverlayEffects = (value: unknown) => ({
    ...validDocument(),
    schemaVersion: OVERLAY_PICTURE_EFFECTS_SCHEMA_VERSION,
    timeline: { ...validDocument().timeline, videoOverlays: [{ ...stored, pictureEffects: value }] },
  })

  it('round-trips an overlay\'s picture effects at version 35, types it does not know included', async () => {
    expect(OVERLAY_PICTURE_EFFECTS_SCHEMA_VERSION).toBe(35)
    const unknown: OverlayPictureEffect[] = [...overlayEffects, { id: 'p3', type: 'from-a-newer-plugin', start: 0, end: 1, params: {} }]
    const bytes = await serializeProject(library, effectTimeline(unknown))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(OVERLAY_PICTURE_EFFECTS_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect(written.pictureEffects).toEqual(unknown)
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: { ...expectedProject.timeline, videoOverlays: [{ ...stored, pictureEffects: unknown }] },
      },
    })
  })

  it('forces 35 over an entry effect\'s 34', async () => {
    const both: TimelineState = {
      ...effectTimeline(overlayEffects),
      pictureEffects: [{ id: 'q', entryId: 'e1', type: 'blur', start: 0, end: 1, params: { amount: 20 } }],
    }
    expect((await gunzipJson(await serializeProject(library, both))).schemaVersion).toBe(35)
  })

  it('writes an effect-free overlay with no key, byte-identical to a file written without the field', async () => {
    const bytes = await serializeProject(library, effectTimeline(undefined))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBeLessThan(OVERLAY_PICTURE_EFFECTS_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect('pictureEffects' in written).toBe(false)
    const emptied = await serializeProject(library, effectTimeline([]))
    expect(Array.from(emptied)).toEqual(Array.from(bytes))
  })

  it('refuses a malformed overlay picture effect by path', async () => {
    const path = 'timeline.videoOverlays[0].pictureEffects'
    await expectRefusal(await gzipJson(withOverlayEffects([{ ...overlayEffects[0], id: '' }])), `${path}[0].id must be a non-empty string`)
    await expectRefusal(await gzipJson(withOverlayEffects([{ ...overlayEffects[0], type: '' }])), `${path}[0].type must be a non-empty string`)
    await expectRefusal(await gzipJson(withOverlayEffects([{ ...overlayEffects[0], start: -1 }])), `${path}[0].start must not be negative`)
    await expectRefusal(await gzipJson(withOverlayEffects([{ ...overlayEffects[0], start: 2, end: 2 }])), `${path}[0] window is empty`)
    await expectRefusal(
      await gzipJson(withOverlayEffects([{ ...overlayEffects[0], params: { amount: 'lots' } }])),
      `${path}[0].params.amount must be a finite number`,
    )
    await expectRefusal(await gzipJson(withOverlayEffects([{ ...overlayEffects[0], params: { '': 1 } }])), `${path}[0].params has an empty key`)
    await expectRefusal(
      await gzipJson(withOverlayEffects([overlayEffects[0], { ...overlayEffects[1], id: 'p1' }])),
      `${path}[1].id "p1" is duplicated`,
    )
    await expectRefusal(await gzipJson(withOverlayEffects({ p1: overlayEffects[0] })), `${path} must be an array`)
  })

  it('opens a window past the overlay and leaves the clamp to normalization', async () => {
    const long = { ...overlayEffects[0], end: 99 }
    const result = await deserializeProject(await gzipJson(withOverlayEffects([long])))
    expect(result.ok && result.project.timeline.videoOverlays?.[0].pictureEffects).toEqual([long])
  })

  it('deserializes the committed v35 overlay-picture-effects fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV35OverlayPictureEffectsReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.videoOverlays).toEqual([{ ...stored, pictureEffects: overlayEffects }])
  })
})

describe('volume changes in project files (#1025, schema version 36)', () => {
  const musicLibrary: MediaLibraryState = {
    clips: [...library.clips, { id: 'c3', name: 'music.webm', duration: 30, url: 'blob:session/c3', kind: 'audio' }],
    failures: [],
  }
  const changes = [
    { id: 'v1', start: 2, length: 4, level: 0.2 },
    { id: 'v2', start: 10, length: 1.5, level: 1.6 },
  ]
  const stored = {
    id: 'a1', clipId: 'c3', name: 'music.webm', duration: 30, offset: 0, inPoint: 1, outPoint: 21, volume: 0.8,
  }
  const withChanges = (list?: typeof changes): TimelineState => ({
    ...timeline,
    audioTracks: [{ ...stored, url: 'blob:session/c3', ...(list === undefined ? {} : { volumeChanges: list }) }],
  })

  it('writes version 36 exactly when a track carries a change, and round-trips them', async () => {
    const bytes = await serializeProject(musicLibrary, withChanges(changes))
    expect((await gunzipJson(bytes)).schemaVersion).toBe(VOLUME_CHANGES_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok && result.project.timeline.audioTracks).toEqual([{ ...stored, volumeChanges: changes }])
  })

  it('a change-free project keeps its version and its bytes, with no volumeChanges key', async () => {
    const without = await serializeProject(musicLibrary, withChanges())
    expect((await gunzipJson(without)).schemaVersion).toBeLessThan(VOLUME_CHANGES_SCHEMA_VERSION)
    expect(JSON.stringify(await gunzipJson(without))).not.toContain('volumeChanges')
    // An empty list a foreign state carries writes the same bytes as none.
    expect(await serializeProject(musicLibrary, withChanges([]))).toEqual(without)
  })

  it('refuses a malformed change by its path', async () => {
    const document = validDocument()
    ;(document as Record<string, unknown>).schemaVersion = VOLUME_CHANGES_SCHEMA_VERSION
    ;(document.clips as unknown as Record<string, unknown>[]).push({ id: 'c3', name: 'music.webm', duration: 30, kind: 'audio' })
    const withTrackChanges = (volumeChanges: unknown) => {
      const copy = structuredClone(document)
      ;(copy.timeline as { audioTracks?: unknown[] }).audioTracks = [{ ...stored, volumeChanges }]
      return copy
    }
    const path = 'timeline.audioTracks[0].volumeChanges'
    await expectRefusal(await gzipJson(withTrackChanges([{ ...changes[0], level: 5 }])), `${path}[0].level`)
    await expectRefusal(await gzipJson(withTrackChanges([{ ...changes[0], start: -1 }])), `${path}[0].start`)
    await expectRefusal(await gzipJson(withTrackChanges([{ ...changes[0], length: 'long' }])), `${path}[0].length`)
    await expectRefusal(
      await gzipJson(withTrackChanges([changes[0], { ...changes[1], id: 'v1' }])),
      `${path}[1].id "v1" is duplicated`,
    )
    await expectRefusal(await gzipJson(withTrackChanges({ v1: changes[0] })), `${path} must be an array`)
  })

  it('deserializes the committed v36 volume-changes fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV36VolumeChangesReferencesBase64.trim()), (char) => char.charCodeAt(0))
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.audioTracks).toEqual([
      {
        id: 'a1', clipId: 'c3', name: 'music.webm', duration: 30, offset: 0, inPoint: 1, outPoint: 21, volume: 0.8,
        volumeChanges: changes,
      },
    ])
  })
})

describe('volume changes on entries in project files (#1026, schema version 37)', () => {
  const changes = [
    { id: 'v1', start: 1, length: 2, level: 0.25 },
    { id: 'v2', start: 5, length: 1.5, level: 1.6 },
  ]
  const withChanges = (list?: typeof changes): TimelineState => ({
    ...timeline,
    entries: timeline.entries.map((entry, index) =>
      index === 0 && list !== undefined ? { ...entry, volumeChanges: list } : entry,
    ),
  })

  it('writes version 37 exactly when an entry carries a change, and round-trips them', async () => {
    const bytes = await serializeProject(library, withChanges(changes))
    expect((await gunzipJson(bytes)).schemaVersion).toBe(ENTRY_VOLUME_CHANGES_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok && result.project.timeline.entries[0]).toEqual({
      ...expectedProject.timeline.entries[0],
      volumeChanges: changes,
    })
    expect(result.ok && result.project.timeline.entries[1]).toEqual(expectedProject.timeline.entries[1])
  })

  it('a change-free project keeps its version and its bytes, with no volumeChanges key', async () => {
    const without = await serializeProject(library, withChanges())
    expect((await gunzipJson(without)).schemaVersion).toBeLessThan(VOLUME_CHANGES_SCHEMA_VERSION)
    expect(JSON.stringify(await gunzipJson(without))).not.toContain('volumeChanges')
    expect(without).toEqual(await serializeProject(library, timeline))
    // An empty list a foreign state carries writes the same bytes as none.
    expect(await serializeProject(library, withChanges([]))).toEqual(without)
  })

  it('refuses a malformed change by its path, and a change on a slate', async () => {
    const document = validDocument()
    ;(document as Record<string, unknown>).schemaVersion = ENTRY_VOLUME_CHANGES_SCHEMA_VERSION
    const withEntryChanges = (volumeChanges: unknown) => {
      const copy = structuredClone(document)
      ;(copy.timeline.entries[0] as Record<string, unknown>).volumeChanges = volumeChanges
      return copy
    }
    const path = 'timeline.entries[0].volumeChanges'
    await expectRefusal(await gzipJson(withEntryChanges([{ ...changes[0], level: 5 }])), `${path}[0].level`)
    await expectRefusal(await gzipJson(withEntryChanges([{ ...changes[0], start: -1 }])), `${path}[0].start`)
    await expectRefusal(
      await gzipJson(withEntryChanges([changes[0], { ...changes[1], id: 'v1' }])),
      `${path}[1].id "v1" is duplicated`,
    )
    await expectRefusal(await gzipJson(withEntryChanges({ v1: changes[0] })), `${path} must be an array`)
    const slate = structuredClone(document)
    slate.timeline.entries = [
      { id: 's1', name: 'Slate', duration: 3, inPoint: 0, outPoint: 3, color: '#112233', volumeChanges: changes },
    ] as unknown as typeof slate.timeline.entries
    slate.timeline.transitions = []
    slate.timeline.zooms = []
    await expectRefusal(await gzipJson(slate), 'timeline.entries[0].volumeChanges is set on a slate entry')
  })

  it('deserializes the committed v37 entry-volume-changes fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV37EntryVolumeChangesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.entries).toEqual([
      { ...expectedProject.timeline.entries[0], volumeChanges: changes },
    ])
  })
})

describe('volume changes on overlays in project files (#1027, schema version 38)', () => {
  const stored = {
    id: 'v1',
    clipId: 'c2',
    name: 'city.webm',
    duration: 4,
    offset: 1.5,
    inPoint: 0.5,
    outPoint: 3,
    x: 0.6,
    y: 0.6,
    width: 0.35,
    height: 0.35,
  }
  const changes = [
    { id: 'vc1', start: 0.25, length: 1, level: 0.25 },
    { id: 'vc2', start: 1.5, length: 0.75, level: 1.6 },
  ]
  const withChanges = (list?: typeof changes): TimelineState => ({
    ...timeline,
    videoOverlays: [{ ...stored, url: 'blob:session/c2', ...(list === undefined ? {} : { volumeChanges: list }) }],
  })

  it('writes version 38 exactly when an overlay carries a change, over an entry\'s 37, and round-trips them', async () => {
    const bytes = await serializeProject(library, withChanges(changes))
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(OVERLAY_VOLUME_CHANGES_SCHEMA_VERSION)
    const written = ((document.timeline as Record<string, unknown>).videoOverlays as Record<string, unknown>[])[0]
    expect(written.volumeChanges).toEqual(changes)
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: { ...expectedProject.timeline, videoOverlays: [{ ...stored, volumeChanges: changes }] },
      },
    })
    const both: TimelineState = {
      ...withChanges(changes),
      entries: timeline.entries.map((entry, index) =>
        index === 0 ? { ...entry, volumeChanges: [{ id: 'e', start: 0, length: 1, level: 0.5 }] } : entry,
      ),
    }
    expect((await gunzipJson(await serializeProject(library, both))).schemaVersion).toBe(38)
  })

  it('a change-free overlay keeps its version and its bytes, with no volumeChanges key', async () => {
    const without = await serializeProject(library, withChanges())
    expect((await gunzipJson(without)).schemaVersion).toBeLessThan(VOLUME_CHANGES_SCHEMA_VERSION)
    expect(JSON.stringify(await gunzipJson(without))).not.toContain('volumeChanges')
    // An empty list a foreign state carries writes the same bytes as none.
    expect(await serializeProject(library, withChanges([]))).toEqual(without)
  })

  it('refuses a malformed change by its path', async () => {
    const withOverlayChanges = (volumeChanges: unknown) => ({
      ...validDocument(),
      schemaVersion: OVERLAY_VOLUME_CHANGES_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, videoOverlays: [{ ...stored, volumeChanges }] },
    })
    const path = 'timeline.videoOverlays[0].volumeChanges'
    await expectRefusal(await gzipJson(withOverlayChanges([{ ...changes[0], level: 5 }])), `${path}[0].level`)
    await expectRefusal(await gzipJson(withOverlayChanges([{ ...changes[0], start: -1 }])), `${path}[0].start`)
    await expectRefusal(
      await gzipJson(withOverlayChanges([changes[0], { ...changes[1], id: 'vc1' }])),
      `${path}[1].id "vc1" is duplicated`,
    )
    await expectRefusal(await gzipJson(withOverlayChanges({ vc1: changes[0] })), `${path} must be an array`)
  })

  it('deserializes the committed v38 overlay-volume-changes fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV38OverlayVolumeChangesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.videoOverlays).toEqual([{ ...stored, volumeChanges: changes }])
  })
})

describe('the sequence fades in project files (#1232, schema version 39)', () => {
  const faded: TimelineState = { ...timeline, fadeFromBlack: { duration: 1 }, fadeToBlack: { duration: 0.75 } }

  it('writes version 39 exactly when a fade is set, and round-trips both', async () => {
    const bytes = await serializeProject(library, faded)
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(SEQUENCE_FADES_SCHEMA_VERSION)
    expect(SEQUENCE_FADES_SCHEMA_VERSION).toBe(39)
    const written = document.timeline as Record<string, unknown>
    expect(written.fadeFromBlack).toEqual({ duration: 1 })
    expect(written.fadeToBlack).toEqual({ duration: 0.75 })
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: { ...expectedProject.timeline, fadeFromBlack: { duration: 1 }, fadeToBlack: { duration: 0.75 } },
      },
    })
    // Either fade alone forces the version too.
    const fadeOutOnly: TimelineState = { ...timeline, fadeToBlack: { duration: 2 } }
    expect((await gunzipJson(await serializeProject(library, fadeOutOnly))).schemaVersion).toBe(39)
  })

  it('a fade-free project keeps its version and its bytes, with no fade keys', async () => {
    const without = await gunzipJson(await serializeProject(library, timeline))
    expect(without.schemaVersion).toBeLessThan(SEQUENCE_FADES_SCHEMA_VERSION)
    expect(JSON.stringify(without)).not.toContain('fadeFromBlack')
    expect(JSON.stringify(without)).not.toContain('fadeToBlack')
  })

  it('opens the reopened state with both fades, as the reducer stores them', async () => {
    const result = await deserializeProject(await serializeProject(library, faded))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const { timeline: stored } = result.project
    const reopened = normalizedTimelineState(
      stored.entries.map((entry) => ({ ...entry, url: `blob:${entry.clipId}` })),
      stored.transitions,
      stored.zooms,
      [],
      [],
      [],
      [],
      undefined,
      undefined,
      [],
      [],
      [],
      stored.fadeFromBlack,
      stored.fadeToBlack,
    )
    expect(reopened.fadeFromBlack).toEqual({ duration: 1 })
    expect(reopened.fadeToBlack).toEqual({ duration: 0.75 })
  })

  it('clamps a fade longer than its end entry when the file is opened', () => {
    // The last entry, e3, plays 1.25 s; a hand-edited 5 s fade-out opens at that.
    const reopened = normalizedTimelineState(
      timeline.entries,
      timeline.transitions!,
      timeline.zooms!,
      [],
      [],
      [],
      [],
      undefined,
      undefined,
      [],
      [],
      [],
      undefined,
      { duration: 5 },
    )
    expect(reopened.fadeToBlack).toEqual({ duration: 1.25 })
    expect('fadeFromBlack' in reopened).toBe(false)
  })

  it('refuses a malformed fade by its path', async () => {
    const withFade = (fadeFromBlack: unknown) => ({
      ...validDocument(),
      schemaVersion: SEQUENCE_FADES_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, fadeFromBlack },
    })
    await expectRefusal(await gzipJson(withFade({ duration: 0 })), 'timeline.fadeFromBlack.duration must be above zero')
    await expectRefusal(await gzipJson(withFade({ duration: -1 })), 'timeline.fadeFromBlack.duration')
    await expectRefusal(await gzipJson(withFade({})), 'timeline.fadeFromBlack.duration must be a finite number')
    await expectRefusal(await gzipJson(withFade(1)), 'timeline.fadeFromBlack must be an object')
  })

  it('a file at the previous version, 38, opens with no fades', async () => {
    const bytes = Uint8Array.from(atob(fixtureV38OverlayVolumeChangesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect('fadeFromBlack' in result.project.timeline).toBe(false)
    expect('fadeToBlack' in result.project.timeline).toBe(false)
  })

  it('deserializes the committed v39 sequence-fades fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV39SequenceFadesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.fadeFromBlack).toEqual({ duration: 1 })
    expect(result.project.timeline.fadeToBlack).toEqual({ duration: 0.75 })
    expect(result.project.timeline.entries).toEqual(expectedProject.timeline.entries)
  })
})

describe('an end fade\'s With sound in project files (#1234, schema version 40)', () => {
  const withSound: TimelineState = {
    ...timeline,
    fadeFromBlack: { duration: 1, withSound: true },
    fadeToBlack: { duration: 0.75 },
  }

  it('writes version 40 exactly when a fade has sound, and round-trips the tick', async () => {
    const bytes = await serializeProject(library, withSound)
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(SEQUENCE_FADE_SOUND_SCHEMA_VERSION)
    expect(SEQUENCE_FADE_SOUND_SCHEMA_VERSION).toBe(40)
    const written = document.timeline as Record<string, unknown>
    expect(written.fadeFromBlack).toEqual({ duration: 1, withSound: true })
    expect(written.fadeToBlack).toEqual({ duration: 0.75 })
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: {
        ...expectedProject,
        timeline: {
          ...expectedProject.timeline,
          fadeFromBlack: { duration: 1, withSound: true },
          fadeToBlack: { duration: 0.75 },
        },
      },
    })
    // The fade-out's sound alone forces it too.
    const outOnly: TimelineState = { ...timeline, fadeToBlack: { duration: 2, withSound: true } }
    expect((await gunzipJson(await serializeProject(library, outOnly))).schemaVersion).toBe(40)
  })

  it('reopens into the state with the tick kept, as the reducer stores it', async () => {
    const result = await deserializeProject(await serializeProject(library, withSound))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const { timeline: stored } = result.project
    const reopened = normalizedTimelineState(
      stored.entries.map((entry) => ({ ...entry, url: `blob:${entry.clipId}` })),
      stored.transitions,
      stored.zooms,
      [],
      [],
      [],
      [],
      undefined,
      undefined,
      [],
      [],
      [],
      stored.fadeFromBlack,
      stored.fadeToBlack,
    )
    expect(reopened.fadeFromBlack).toEqual({ duration: 1, withSound: true })
    expect(reopened.fadeToBlack).toEqual({ duration: 0.75 })
  })

  it('picture-only fades keep version 39 and write no withSound key', async () => {
    const pictureOnly: TimelineState = { ...timeline, fadeFromBlack: { duration: 1 }, fadeToBlack: { duration: 0.75 } }
    const document = await gunzipJson(await serializeProject(library, pictureOnly))
    expect(document.schemaVersion).toBe(SEQUENCE_FADES_SCHEMA_VERSION)
    expect(JSON.stringify(document)).not.toContain('withSound')
  })

  it('refuses a withSound that is not a boolean, and opens false as unticked', async () => {
    const withFade = (fadeToBlack: unknown) => ({
      ...validDocument(),
      schemaVersion: SEQUENCE_FADE_SOUND_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, fadeToBlack },
    })
    await expectRefusal(
      await gzipJson(withFade({ duration: 1, withSound: 'yes' })),
      'timeline.fadeToBlack.withSound must be a boolean',
    )
    const result = await deserializeProject(await gzipJson(withFade({ duration: 1, withSound: false })))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.fadeToBlack).toEqual({ duration: 1 })
  })

  it('a file at the previous version, 39, opens with its fades unticked', async () => {
    const bytes = Uint8Array.from(atob(fixtureV39SequenceFadesReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.fadeFromBlack).toEqual({ duration: 1 })
    expect(result.project.timeline.fadeToBlack).toEqual({ duration: 0.75 })
  })

  it('deserializes the committed v40 fade-sound fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV40SequenceFadeSoundReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.fadeFromBlack).toEqual({ duration: 1, withSound: true })
    expect(result.project.timeline.fadeToBlack).toEqual({ duration: 0.75 })
    expect(result.project.timeline.entries).toEqual(expectedProject.timeline.entries)
  })
})

describe('the progress bar in project files (#1292, schema version 41)', () => {
  const progressBar = {
    position: 'top' as const,
    thickness: 0.02,
    color: '#ff0000',
    trackColor: '#000000',
    trackOpacity: 0.5,
    chapterTicks: false,
  }
  const withBar: TimelineState = { ...timeline, progressBar }

  it('writes version 41 exactly when the project has a bar, and round-trips every field', async () => {
    const bytes = await serializeProject(library, withBar)
    const document = await gunzipJson(bytes)
    expect(document.schemaVersion).toBe(PROGRESS_BAR_SCHEMA_VERSION)
    expect(PROGRESS_BAR_SCHEMA_VERSION).toBe(41)
    expect((document.timeline as Record<string, unknown>).progressBar).toEqual(progressBar)
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: { ...expectedProject, timeline: { ...expectedProject.timeline, progressBar } },
    })
  })

  it('a project without a bar keeps its version and its bytes, with no progressBar key', async () => {
    const without = await gunzipJson(await serializeProject(library, timeline))
    expect(without.schemaVersion).toBeLessThan(PROGRESS_BAR_SCHEMA_VERSION)
    expect(JSON.stringify(without)).not.toContain('progressBar')
  })

  it('writes only the bar\'s fields, so a stray state key never reaches the file', async () => {
    const stray = { ...withBar, progressBar: { ...progressBar, hovered: true } as typeof progressBar }
    const document = await gunzipJson(await serializeProject(library, stray))
    expect((document.timeline as Record<string, unknown>).progressBar).toEqual(progressBar)
  })

  it('carries the bar into the reopened state', async () => {
    const result = await deserializeProject(await serializeProject(library, withBar))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const { timeline: stored } = result.project
    const reopened = normalizedTimelineState(
      stored.entries.map((entry) => ({ ...entry, url: `blob:${entry.clipId}` })),
      stored.transitions,
      stored.zooms,
      [],
      [],
      [],
      [],
      undefined,
      undefined,
      [],
      [],
      [],
      undefined,
      undefined,
      undefined,
      stored.progressBar,
    )
    expect(reopened.progressBar).toEqual(progressBar)
  })

  it('opens a thickness out of range clamped and colours lowercased, as the reducer keeps them', async () => {
    const withStored = (stored: unknown) => ({
      ...validDocument(),
      schemaVersion: PROGRESS_BAR_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, progressBar: stored },
    })
    const result = await deserializeProject(
      await gzipJson(withStored({ ...progressBar, thickness: 0.9, color: '#FF00AA' })),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.progressBar).toEqual({ ...progressBar, thickness: 0.1, color: '#ff00aa' })
  })

  it('refuses a malformed bar by its path', async () => {
    const withStored = (stored: unknown) => ({
      ...validDocument(),
      schemaVersion: PROGRESS_BAR_SCHEMA_VERSION,
      timeline: { ...validDocument().timeline, progressBar: stored },
    })
    await expectRefusal(await gzipJson(withStored(1)), 'timeline.progressBar must be an object')
    await expectRefusal(
      await gzipJson(withStored({ ...progressBar, position: 'left' })),
      'timeline.progressBar.position "left" is unknown',
    )
    await expectRefusal(await gzipJson(withStored({ ...progressBar, thickness: 'thin' })), 'timeline.progressBar.thickness')
    await expectRefusal(
      await gzipJson(withStored({ ...progressBar, color: 'red' })),
      'timeline.progressBar.color must be a #rrggbb colour',
    )
    await expectRefusal(
      await gzipJson(withStored({ ...progressBar, trackColor: '#00000' })),
      'timeline.progressBar.trackColor must be a #rrggbb colour',
    )
    await expectRefusal(
      await gzipJson(withStored({ ...progressBar, trackOpacity: 2 })),
      'timeline.progressBar.trackOpacity must be between 0 and 1',
    )
    await expectRefusal(
      await gzipJson(withStored({ ...progressBar, chapterTicks: 'yes' })),
      'timeline.progressBar.chapterTicks',
    )
  })

  it('a file at the previous version, 40, opens with no bar', async () => {
    const bytes = Uint8Array.from(atob(fixtureV40SequenceFadeSoundReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect('progressBar' in result.project.timeline).toBe(false)
  })

  it('deserializes the committed v41 progress-bar fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV41ProgressBarReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.timeline.progressBar).toEqual(progressBar)
    expect(result.project.timeline.entries).toEqual(expectedProject.timeline.entries)
  })
})

describe('Clean up voice in project files (#1417, schema version 42)', () => {
  const withMusic: MediaLibraryState = {
    ...library,
    clips: [
      ...library.clips,
      { id: 'c3', name: 'voice.wav', duration: 30, url: 'blob:session/c3', kind: 'audio' },
      { id: 'c4', name: 'photo.png', duration: 0, url: 'blob:session/c4', kind: 'image' },
    ],
  }
  const track = { id: 'a1', clipId: 'c3', name: 'voice.wav', duration: 30, offset: 0, inPoint: 1, outPoint: 21 }
  const overlay = {
    id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4, offset: 1.5, inPoint: 0.5, outPoint: 3,
    x: 0.6, y: 0.6, width: 0.35, height: 0.35,
  }
  type On = { entry?: 50 | 60; track?: 50 | 60; overlay?: 50 | 60 }
  const key = (cleanUpHz: 50 | 60 | undefined) => (cleanUpHz === undefined ? {} : { cleanUpHz })
  const withCleanUp = (on: On): TimelineState => ({
    ...timeline,
    entries: timeline.entries.map((entry, index) => (index === 0 ? { ...entry, ...key(on.entry) } : entry)),
    audioTracks: [{ ...track, url: 'blob:session/c3', ...key(on.track) }],
    videoOverlays: [{ ...overlay, url: 'blob:session/c2', ...key(on.overlay) }],
  })
  const all: On = { entry: 50, track: 60, overlay: 50 }

  it.each<[string, On]>([
    ['an entry', { entry: 50 }],
    ['a track', { track: 60 }],
    ['an overlay', { overlay: 50 }],
    ['all three', all],
  ])('writes version 42 when %s is cleaned up, and round-trips it', async (_what, on) => {
    const bytes = await serializeProject(withMusic, withCleanUp(on))
    expect((await gunzipJson(bytes)).schemaVersion).toBe(CLEAN_UP_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const { entries, audioTracks, videoOverlays } = result.project.timeline
    expect(entries.map((entry) => entry.cleanUpHz)).toEqual([on.entry, undefined, undefined])
    expect(audioTracks).toEqual([{ ...track, ...key(on.track) }])
    expect(videoOverlays).toEqual([{ ...overlay, ...key(on.overlay) }])
  })

  it('a project with nothing cleaned up keeps its version, with no cleanUpHz key', async () => {
    const document = await gunzipJson(await serializeProject(withMusic, withCleanUp({})))
    // 3 is what the photo in this library asks for by itself.
    expect(document.schemaVersion).toBe(IMAGES_SCHEMA_VERSION)
    expect(JSON.stringify(document)).not.toContain('cleanUpHz')
  })

  it('refuses any other frequency, and the field on what has no sound, by its path', async () => {
    const saved = () => serializeProject(withMusic, withCleanUp({})).then(gunzipJson)
    type Elements = Record<'entries' | 'audioTracks' | 'videoOverlays', Record<string, unknown>[]>
    const refused = async (change: (elements: Elements) => void, message: string) => {
      const document = await saved()
      change(document.timeline as Elements)
      await expectRefusal(await gzipJson({ ...document, schemaVersion: CLEAN_UP_SCHEMA_VERSION }), message)
    }
    await refused(({ entries }) => void (entries[0].cleanUpHz = 55), 'timeline.entries[0].cleanUpHz must be 50 or 60')
    await refused(
      ({ audioTracks }) => void (audioTracks[0].cleanUpHz = '50'),
      'timeline.audioTracks[0].cleanUpHz must be 50 or 60',
    )
    await refused(
      ({ videoOverlays }) => void (videoOverlays[0].cleanUpHz = true),
      'timeline.videoOverlays[0].cleanUpHz must be 50 or 60',
    )
    const still = { duration: 2, inPoint: 0, outPoint: 2, cleanUpHz: 50 }
    await refused(
      ({ entries }) => void entries.push({ id: 's1', name: 'Slate', kind: 'slate', color: '#000000', ...still }),
      'timeline.entries[3].cleanUpHz is set on a slate entry',
    )
    await refused(
      ({ entries }) => void entries.push({ id: 'p1', clipId: 'c4', name: 'photo.png', ...still }),
      'timeline.entries[3].cleanUpHz is set on an image entry',
    )
    await refused(
      ({ videoOverlays }) =>
        void videoOverlays.push({ ...overlay, ...still, id: 'i1', kind: 'image', clipId: 'c4', name: 'photo.png' }),
      'timeline.videoOverlays[1].cleanUpHz is not allowed on an image overlay',
    )
  })

  it('deserializes the committed v42 clean-up fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV42CleanUpReferencesBase64.trim()), (char) => char.charCodeAt(0))
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const { entries, audioTracks, videoOverlays } = result.project.timeline
    expect(entries.map((entry) => entry.cleanUpHz)).toEqual([50, undefined, undefined])
    expect(audioTracks).toEqual([{ ...track, cleanUpHz: 60 }])
    expect(videoOverlays).toEqual([{ ...overlay, cleanUpHz: 50 }])
  })
})

describe("a text overlay's entrance in project files (#1422, schema version 43)", () => {
  const base = {
    content: 'Title', offset: 1, duration: 3, x: 0.5, y: 0.5, font: 'sans', size: 0.08, color: '#ffffff', bold: false, italic: false,
  }
  const texts = [
    { ...base, id: 't1', entrance: { kind: 'slide-up' as const, duration: 0.5 } },
    { ...base, id: 't2', fadeOut: 0.5, entrance: { kind: 'pop' as const, duration: 0.75 } },
    { ...base, id: 't3', fadeIn: 0.5 },
  ]

  it('writes version 43 when a text has one, and round-trips it', async () => {
    const bytes = await serializeProject(library, { ...timeline, texts })
    expect((await gunzipJson(bytes)).schemaVersion).toBe(TEXT_ENTRANCE_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok && result.project.timeline.texts).toEqual(texts)
  })

  it('a text that only fades keeps its version and its bytes', async () => {
    const document = await gunzipJson(await serializeProject(library, { ...timeline, texts: [texts[2]] }))
    expect(document.schemaVersion).toBeLessThan(TEXT_ENTRANCE_SCHEMA_VERSION)
    expect(JSON.stringify(document)).not.toContain('entrance')
  })

  it('refuses an entrance it does not know, a time that is not one, and one beside a fade-in, by path', async () => {
    const refused = async (change: object, message: string) => {
      const document = await gunzipJson(await serializeProject(library, { ...timeline, texts: [texts[0]] }))
      const stored = (document.timeline as { texts: Record<string, unknown>[] }).texts[0]
      Object.assign(stored, change)
      await expectRefusal(await gzipJson(document), message)
    }
    await refused({ entrance: { kind: 'spin', duration: 1 } }, 'timeline.texts[0].entrance.kind is not a text entrance')
    await refused({ entrance: { kind: 'pop', duration: 0 } }, 'timeline.texts[0].entrance.duration must be greater than 0')
    await refused({ fadeIn: 1 }, 'timeline.texts[0] has both fadeIn and entrance')
  })

  it('deserializes the committed v43 text entrance fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV43TextEntranceReferencesBase64.trim()), (char) => char.charCodeAt(0))
    const result = await deserializeProject(bytes)
    expect(result.ok && result.project.timeline.texts).toEqual(texts)
  })
})

describe('a Typewriter entrance in project files (#1423, schema version 44)', () => {
  const texts = [
    {
      id: 't1', content: 'Typed\nout', offset: 1, duration: 3, x: 0.5, y: 0.5, font: 'sans', size: 0.08, color: '#ffffff',
      bold: false, italic: false, fadeOut: 0.5, entrance: { kind: 'typewriter' as const, duration: 1.5 },
    },
  ]

  it('writes version 44, which a build that does not know it refuses, and round-trips it', async () => {
    const bytes = await serializeProject(library, { ...timeline, texts })
    expect((await gunzipJson(bytes)).schemaVersion).toBe(TYPEWRITER_SCHEMA_VERSION)
    expect(TYPEWRITER_SCHEMA_VERSION).toBeGreaterThan(TEXT_ENTRANCE_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok && result.project.timeline.texts).toEqual(texts)
  })

  it('deserializes the committed v44 typewriter fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV44TypewriterReferencesBase64.trim()), (char) => char.charCodeAt(0))
    const result = await deserializeProject(bytes)
    expect(result.ok && result.project.timeline.texts).toEqual(texts)
  })
})

describe("a text overlay's exit in project files (#1424, schema version 45)", () => {
  const base = {
    content: 'Title', offset: 1, duration: 3, x: 0.5, y: 0.5, font: 'sans', size: 0.08, color: '#ffffff', bold: false, italic: false,
  }
  const texts = [
    { ...base, id: 't1', exit: { kind: 'slide-down' as const, duration: 0.5 } },
    { ...base, id: 't2', fadeIn: 0.5, exit: { kind: 'pop' as const, duration: 0.75 } },
    { ...base, id: 't3', entrance: { kind: 'typewriter' as const, duration: 1 }, exit: { kind: 'typewriter' as const, duration: 1.5 } },
    { ...base, id: 't4', fadeOut: 0.5 },
  ]

  it('writes version 45 when a text has one, and round-trips it', async () => {
    const bytes = await serializeProject(library, { ...timeline, texts })
    expect((await gunzipJson(bytes)).schemaVersion).toBe(TEXT_EXIT_SCHEMA_VERSION)
    expect(TEXT_EXIT_SCHEMA_VERSION).toBeGreaterThan(TYPEWRITER_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result.ok && result.project.timeline.texts).toEqual(texts)
  })

  it('a text that only fades keeps its version and its bytes', async () => {
    const document = await gunzipJson(await serializeProject(library, { ...timeline, texts: [texts[3]] }))
    expect(document.schemaVersion).toBeLessThan(TEXT_ENTRANCE_SCHEMA_VERSION)
    expect(JSON.stringify(document)).not.toContain('exit')
  })

  it('refuses an exit it does not know, a time that is not one, and one beside a fade-out, by path', async () => {
    const refused = async (change: object, message: string) => {
      const document = await gunzipJson(await serializeProject(library, { ...timeline, texts: [texts[0]] }))
      const stored = (document.timeline as { texts: Record<string, unknown>[] }).texts[0]
      Object.assign(stored, change)
      await expectRefusal(await gzipJson(document), message)
    }
    await refused({ exit: { kind: 'slide-up', duration: 1 } }, 'timeline.texts[0].exit.kind is not a text exit')
    await refused({ exit: { kind: 'pop', duration: 0 } }, 'timeline.texts[0].exit.duration must be greater than 0')
    await refused({ fadeOut: 1 }, 'timeline.texts[0] has both fadeOut and exit')
  })

  it('deserializes the committed v45 text exit fixture', async () => {
    const bytes = Uint8Array.from(atob(fixtureV45TextExitReferencesBase64.trim()), (char) => char.charCodeAt(0))
    const result = await deserializeProject(bytes)
    expect(result.ok && result.project.timeline.texts).toEqual(texts)
  })
})

describe('the project title in project files (#1256)', () => {
  const titled: TimelineState = { ...timeline, title: 'Hawaii Vacation 2025' }

  it('writes the title in the timeline and opens it again', async () => {
    const bytes = await serializeProject(library, titled)
    const document = await gunzipJson(bytes)
    expect((document.timeline as Record<string, unknown>).title).toBe('Hawaii Vacation 2025')
    expect(await deserializeProject(bytes)).toEqual({
      ok: true,
      project: { ...expectedProject, timeline: { ...expectedProject.timeline, title: 'Hawaii Vacation 2025' } },
    })
  })

  it('forces no schema version: a titled file is at the untitled one\'s version', async () => {
    const untitled = await gunzipJson(await serializeProject(library, timeline))
    const withTitle = await gunzipJson(await serializeProject(library, titled))
    expect(withTitle.schemaVersion).toBe(untitled.schemaVersion)
  })

  it('an untitled project keeps its bytes, with no title key', async () => {
    const without = await gunzipJson(await serializeProject(library, timeline))
    expect('title' in (without.timeline as Record<string, unknown>)).toBe(false)
  })

  it('opens a stored title in its kept form, and a blank one as untitled', async () => {
    const withTitle = (title: unknown) => ({
      ...validDocument(),
      timeline: { ...validDocument().timeline, title },
    })
    const spaced = await deserializeProject(await gzipJson(withTitle('  Trip \n')))
    expect(spaced.ok && spaced.project.timeline.title).toBe('Trip')
    const blank = await deserializeProject(await gzipJson(withTitle('   ')))
    expect(blank.ok).toBe(true)
    if (!blank.ok) return
    expect('title' in blank.project.timeline).toBe(false)
  })

  it('refuses a title that is not text, by its path', async () => {
    await expectRefusal(
      await gzipJson({ ...validDocument(), timeline: { ...validDocument().timeline, title: 7 } }),
      'timeline.title',
    )
  })

  it('carries the title into the reopened state', async () => {
    const result = await deserializeProject(await serializeProject(library, titled))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const { timeline: stored } = result.project
    const reopened = normalizedTimelineState(
      stored.entries.map((entry) => ({ ...entry, url: `blob:${entry.clipId}` })),
      stored.transitions,
      stored.zooms,
      [],
      [],
      [],
      [],
      undefined,
      undefined,
      [],
      [],
      [],
      undefined,
      undefined,
      stored.title,
    )
    expect(reopened.title).toBe('Hawaii Vacation 2025')
  })
})

describe('image overlay layers in project files (#294, schema version 17)', () => {
  // The library needs an image to overlay; the base one carries video only.
  const overlayLibrary: MediaLibraryState = {
    ...library,
    clips: [
      ...library.clips,
      { id: 'i1', name: 'logo.png', duration: 0, url: 'blob:session/i1', kind: 'image', width: 64, height: 48 },
    ],
  }
  const stored = {
    id: 'io1',
    kind: 'image' as const,
    clipId: 'i1',
    name: 'logo.png',
    duration: 6,
    offset: 2,
    inPoint: 0,
    outPoint: 6,
    x: 0.6,
    y: 0.6,
    width: 0.35,
    height: 0.35,
    crop: { top: 0.1 },
    colorAdjustments: { saturation: 140 },
  }
  const stillTimeline = (): TimelineState => ({
    ...timeline,
    videoOverlays: [{ ...stored, url: 'blob:session/i1' }],
  })
  const expectedClips = [
    ...expectedProject.clips,
    { id: 'i1', name: 'logo.png', duration: 0, kind: 'image' as const, width: 64, height: 48 },
  ]

  /** A valid document whose library carries the image clip. */
  const documentWithImage = () => {
    const document = validDocument()
    ;(document.clips as unknown as Record<string, unknown>[]).push({
      id: 'i1', name: 'logo.png', kind: 'image', width: 64, height: 48,
    })
    return document
  }

  it('round-trips a still overlay, writing version 17 and no url', async () => {
    const bytes = await serializeProject(overlayLibrary, stillTimeline())
    const document = await gunzipJson(bytes)
    // Unlike remaps and texts this is NOT additive within a version: an
    // older build would read the kind key as an unknown extra and load a
    // still as a video overlay, so the version has to move.
    expect(document.schemaVersion).toBe(IMAGE_OVERLAYS_SCHEMA_VERSION)
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedClips,
        timeline: { ...expectedProject.timeline, videoOverlays: [stored] },
      },
    })
    const written = (document.timeline as { videoOverlays: Record<string, unknown>[] }).videoOverlays[0]
    expect(written.kind).toBe('image')
    expect(written).not.toHaveProperty('url')
  })

  it('leaves a video overlay byte-identical: no kind key, no version bump', async () => {
    // The whole point of absent-as-default: adding image overlays must not
    // change one byte of a project that has none.
    const videoOverlay = {
      id: 'v1', clipId: 'c2', name: 'city.webm', duration: 4, url: 'blob:session/c2',
      offset: 1.5, inPoint: 0.5, outPoint: 3, x: 0.6, y: 0.6, width: 0.35, height: 0.35,
    }
    const document = await gunzipJson(
      await serializeProject(library, { ...timeline, videoOverlays: [videoOverlay] }),
    )
    expect(document.schemaVersion).toBe(REFERENCES_SCHEMA_VERSION)
    expect((document.timeline as { videoOverlays: Record<string, unknown>[] }).videoOverlays[0])
      .not.toHaveProperty('kind')
  })

  it('refuses audio on a still overlay by field name', async () => {
    // A still is soundless (#220). Naming the field is the point: a file
    // that disagrees with the model is a writer's bug, and silently loading
    // the half of it we like is how corruption hides.
    for (const [field, value] of [
      ['volume', 0.5], ['muted', true], ['fadeIn', 1], ['fadeOut', 1], ['duck', true], ['duckLevel', 0.2],
      // Volume changes (#1027) shape a sound, which a still lacks.
      ['volumeChanges', [{ id: 'v1', start: 0, length: 1, level: 0.5 }]],
    ] as const) {
      const document = documentWithImage()
      ;(document.timeline as { videoOverlays?: unknown }).videoOverlays = [{ ...stored, [field]: value }]
      await expectRefusal(
        await gzipJson(document),
        `timeline.videoOverlays[0].${field} is not allowed on an image overlay: a still has no audio`,
      )
    }
  })

  it('refuses a mismatched clip kind, either way round', async () => {
    const wrongWay = documentWithImage()
    ;(wrongWay.timeline as { videoOverlays?: unknown }).videoOverlays = [{ ...stored, clipId: 'c2' }]
    await expectRefusal(
      await gzipJson(wrongWay),
      'references a video clip, but image overlay layers carry images only',
    )
    const otherWay = documentWithImage()
    ;(otherWay.timeline as { videoOverlays?: unknown }).videoOverlays = [
      { ...stored, kind: undefined, clipId: 'i1', duration: 6, inPoint: 0, outPoint: 6 },
    ]
    await expectRefusal(
      await gzipJson(otherWay),
      'references an image clip, but overlay layers carry video only',
    )
  })

  it('refuses an unknown overlay kind and a window that is not the whole still', async () => {
    const unknown = documentWithImage()
    ;(unknown.timeline as { videoOverlays?: unknown }).videoOverlays = [{ ...stored, kind: 'slate' }]
    await expectRefusal(await gzipJson(unknown), 'timeline.videoOverlays[0].kind must be "image" when present')
    for (const window of [{ inPoint: 1 }, { outPoint: 5 }]) {
      const document = documentWithImage()
      ;(document.timeline as { videoOverlays?: unknown }).videoOverlays = [{ ...stored, ...window }]
      await expectRefusal(await gzipJson(document), 'window must be the whole still')
    }
  })

  it('deserializes the committed v17 image-overlay fixture', async () => {
    // The never-rewrite contract, as for every fixture before it: a file
    // written by the build that introduced image overlays keeps opening
    // identically forever.
    const bytes = Uint8Array.from(atob(fixtureV17ImageOverlayReferencesBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await deserializeProject(bytes)
    expect(result).toEqual({
      ok: true,
      project: {
        clips: expectedClips,
        timeline: { ...expectedProject.timeline, videoOverlays: [stored] },
      },
    })
  })

  it('lets a lower-version feature keep its version when no still overlay exists', async () => {
    // The version chain puts image overlays first, so this pins that they
    // only win when one is actually present.
    expect(
      (await gunzipJson(await serializeProject(overlayLibrary, timeline))).schemaVersion,
    ).toBe(IMAGES_SCHEMA_VERSION)
  })
})
