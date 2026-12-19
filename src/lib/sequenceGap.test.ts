import { afterEach, describe, expect, it, vi } from 'vitest'
import fixtureV5SlateReferencesBase64 from './fixtures/project-v5-slate-references.bvep.base64?raw'
import { createFrameComposer } from './exportVideo'
import { freezeTargetAt } from './freezeFrame'
import type { MediaLibraryState } from './mediaLibrary'
import { restoreProject } from './openProject'
import { locateInSequence } from './playback'
import { deserializeProject, serializeProject, SLATE_ENTRIES_SCHEMA_VERSION } from './projectFile'
import { blockKindLabel, trackModel } from './trackLayout'
import type { TimelineAction, TimelineEntry, TimelineState } from './timeline'
import {
  DEFAULT_GAP_DURATION,
  GAP_COLOR,
  gapEntry,
  isGapEntry,
  isSlateEntry,
  isStillEntry,
  slateEntry,
  timelineReducer,
  totalDuration,
  transitionsOf,
} from './timeline'

/**
 * Gaps in the sequence (#1147, ADR 0010): a gap is a black slate marked
 * `gap: true`. These tests cover the model, the Add ▾ → Gap placement, the
 * composition at a gap, and saving and opening.
 */

const video = (id: string, duration = 10, inPoint = 0, outPoint = duration): TimelineEntry => ({
  id,
  clipId: `clip-${id}`,
  name: `${id}.mp4`,
  duration,
  url: `blob:${id}`,
  inPoint,
  outPoint,
})

const order = (state: TimelineState) => state.entries.map((entry) => entry.id)

const insertGap = (
  state: TimelineState,
  placement: Extract<TimelineAction, { type: 'gap-inserted' }>['placement'],
  gap: TimelineEntry = gapEntry('g'),
) => timelineReducer(state, { type: 'gap-inserted', gap, placement })

describe('a gap entry (#1147)', () => {
  it('is a black slate named Gap, 2 s by default, and a still', () => {
    const gap = gapEntry('g')
    expect(gap).toEqual({
      id: 'g',
      clipId: '',
      name: 'Gap',
      duration: DEFAULT_GAP_DURATION,
      url: '',
      inPoint: 0,
      outPoint: DEFAULT_GAP_DURATION,
      kind: 'slate',
      color: GAP_COLOR,
      gap: true,
    })
    expect(DEFAULT_GAP_DURATION).toBe(2)
    expect(GAP_COLOR).toBe('#000000')
    expect(isGapEntry(gap)).toBe(true)
    expect(isSlateEntry(gap)).toBe(true)
    expect(isStillEntry(gap)).toBe(true)
  })

  it('a black colour slate is not a gap, and neither is a video', () => {
    expect(isGapEntry(slateEntry('s', '#000000'))).toBe(false)
    expect(isGapEntry(video('e'))).toBe(false)
  })

  it('refuses a colour: slate-color-set leaves a gap black', () => {
    const state: TimelineState = { entries: [video('e1'), gapEntry('g')] }
    expect(timelineReducer(state, { type: 'slate-color-set', id: 'g', color: '#ff0000' })).toBe(state)
  })

  it('its length is set like any still, and the entries after it move', () => {
    const state: TimelineState = { entries: [video('e1', 4), gapEntry('g'), video('e2', 3)] }
    const next = timelineReducer(state, { type: 'still-duration-set', id: 'g', duration: 3.5 })
    expect(next.entries[1]).toMatchObject({ gap: true, duration: 3.5, inPoint: 0, outPoint: 3.5 })
    expect(totalDuration(next)).toBe(4 + 3.5 + 3)
  })

  it('removing it closes up the sequence', () => {
    const state: TimelineState = { entries: [video('e1', 4), gapEntry('g'), video('e2', 3)] }
    const next = timelineReducer(state, { type: 'elements-removed', elements: [{ kind: 'entry', id: 'g' }] })
    expect(order(next)).toEqual(['e1', 'e2'])
    expect(totalDuration(next)).toBe(7)
  })
})

describe('gap-inserted: Add ▾ → Gap at the playhead (#1147)', () => {
  it('in the middle of a clip, splits it and puts the gap between the halves', () => {
    const state: TimelineState = { entries: [video('e1', 10, 2, 8)] }
    const target = freezeTargetAt(state, 3, 'split')
    expect(target).toEqual({ kind: 'split', entryId: 'e1', atSourceTime: 5 })
    const next = insertGap(state, { ...(target as { kind: 'split'; entryId: string; atSourceTime: number }), newEntryId: 'e1b' })
    expect(order(next)).toEqual(['e1', 'g', 'e1b'])
    expect(next.entries[0]).toMatchObject({ inPoint: 2, outPoint: 5 })
    expect(next.entries[2]).toMatchObject({ inPoint: 5, outPoint: 8 })
    expect(totalDuration(next)).toBe(totalDuration(state) + DEFAULT_GAP_DURATION)
  })

  it('on a boundary, goes before the later entry without cutting anything', () => {
    const state: TimelineState = { entries: [video('e1', 4), slateEntry('s', '#ff0000', 2)] }
    const target = freezeTargetAt(state, 4, 'split')
    expect(target).toEqual({ kind: 'before', entryId: 's' })
    const next = insertGap(state, target as { kind: 'before'; entryId: string })
    expect(order(next)).toEqual(['e1', 'g', 's'])
    expect(next.entries[0]).toBe(state.entries[0])
    expect(next.entries[2]).toBe(state.entries[1])
  })

  it('at the end of the sequence, goes after the last entry', () => {
    const state: TimelineState = { entries: [video('e1', 4)] }
    expect(freezeTargetAt(state, 4, 'split')).toEqual({ kind: 'after', entryId: 'e1' })
    expect(order(insertGap(state, { kind: 'after', entryId: 'e1' }))).toEqual(['e1', 'g'])
  })

  it('in an empty sequence, is the whole sequence; with no placement elsewhere, does nothing', () => {
    expect(insertGap({ entries: [] }, null).entries).toEqual([gapEntry('g')])
    const state: TimelineState = { entries: [video('e1')] }
    expect(insertGap(state, null)).toBe(state)
  })

  it('separating two entries drops the transition between them, the insert-path rule', () => {
    let state: TimelineState = { entries: [video('e1', 4), video('e2', 4)] }
    state = timelineReducer(state, {
      type: 'transition-set',
      beforeId: 'e1',
      afterId: 'e2',
      transition: { type: 'crossfade', duration: 1 },
    })
    const next = insertGap(state, { kind: 'before', entryId: 'e2' })
    expect(order(next)).toEqual(['e1', 'g', 'e2'])
    expect(transitionsOf(next)).toEqual([])
  })

  it('refuses anything but a gap, and an id already in use', () => {
    const state: TimelineState = { entries: [video('e1', 4)] }
    const placement = { kind: 'after', entryId: 'e1' } as const
    expect(insertGap(state, placement, slateEntry('s', '#000000', 2))).toBe(state)
    expect(insertGap(state, placement, { ...gapEntry('g'), color: '#ff0000' })).toBe(state)
    expect(insertGap(state, placement, { ...gapEntry('g'), duration: 0, outPoint: 0 })).toBe(state)
    expect(insertGap(state, placement, gapEntry('e1'))).toBe(state)
  })
})

describe('the composition at a gap (#1147)', () => {
  // A blue clip, a 2 s gap, a red slate: the gap's middle is at 5 s.
  const timeline: TimelineState = {
    entries: [video('e1', 4), gapEntry('g'), slateEntry('s', '#ff0000', 2)],
  }

  afterEach(() => vi.restoreAllMocks())

  it('the gap is what plays at its middle, alone', () => {
    const location = locateInSequence(timeline, 5)
    expect(location?.entry.id).toBe('g')
    expect(location?.transition).toBeUndefined()
  })

  it('draws a black frame: the slate source is filled with the gap colour over the whole frame', () => {
    // jsdom has no canvas: a fake records the slate source's fill, and the
    // main context records what is drawn.
    const fills: string[] = []
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag !== 'canvas') return realCreate(tag)
      let fillStyle = ''
      const context = {
        set fillStyle(value: string) {
          fillStyle = value
        },
        get fillStyle() {
          return fillStyle
        },
        fillRect: (x: number, y: number, w: number, h: number) => fills.push(`${fillStyle} ${x},${y},${w},${h}`),
      }
      return { tag: 'slate', width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement
    }) as typeof document.createElement)
    const draws: string[] = []
    let mainFill = ''
    const main = new Proxy(
      {},
      {
        get: (_target, property) => {
          if (property === 'fillStyle') return mainFill
          if (property === 'filter') return 'none'
          if (property === 'fillRect') {
            return (x: number, y: number, w: number, h: number) => draws.push(`fill ${mainFill} ${x},${y},${w},${h}`)
          }
          if (property === 'drawImage') {
            return (source: { tag?: string }, ...args: number[]) => draws.push(`draw ${source.tag} ${args.join(',')}`)
          }
          return () => {}
        },
        set: (_target, property, value) => {
          if (property === 'fillStyle') mainFill = value as string
          return true
        },
      },
    ) as unknown as CanvasRenderingContext2D
    const composer = createFrameComposer({
      context: main,
      width: 320,
      height: 180,
      timeline,
      stillSources: new Map(),
      overlayReplays: [],
    })
    const location = locateInSequence(timeline, 5)!
    composer.drawFrame(composer.stillFrame(location.entry, location.sourceTime), location.index, 5)
    expect(fills).toEqual(['#000000 0,0,320,180'])
    expect(draws).toEqual(['fill #000 0,0,320,180', 'draw slate 0,0,320,180'])
  })

  it('the Timeline draws it as a gap, with the space it takes between its neighbours', () => {
    const video = trackModel(timeline).tracks.find((track) => track.kind === 'video')!.lanes[0]
    expect(video.map(({ id, start, end }) => ({ id, start, end }))).toEqual([
      { id: 'e1', start: 0, end: 4 },
      { id: 'g', start: 4, end: 6 },
      { id: 's', start: 6, end: 8 },
    ])
    expect(video[1]).toMatchObject({ kind: 'slate', gap: true })
    expect(video[1]).not.toHaveProperty('color')
    expect(blockKindLabel(video[1])).toBe('gap')
    expect(blockKindLabel(video[2])).toBe('color slate')
  })
})

/** All of a stream's bytes, read through a writer: jsdom's Blob has no `stream()`. */
async function through(stream: CompressionStream | DecompressionStream, bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const writer = stream.writable.getWriter()
  void writer.write(bytes as Uint8Array<ArrayBuffer>)
  void writer.close()
  const chunks: Uint8Array[] = []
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

const gunzipText = async (bytes: Uint8Array): Promise<string> =>
  new TextDecoder().decode(await through(new DecompressionStream('gzip'), bytes))

const base64Bytes = (base64: string) =>
  Uint8Array.from(atob(base64.trim()), (char) => char.charCodeAt(0)) as Uint8Array<ArrayBuffer>

describe('saving and opening gaps (#1147)', () => {
  const library: MediaLibraryState = {
    clips: [{ id: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', kind: 'video' }],
    failures: [],
  }
  const withGap: TimelineState = {
    entries: [
      { id: 'e1', clipId: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', inPoint: 0, outPoint: 4 },
      gapEntry('g', 2.5),
      { id: 'e2', clipId: 'v1', name: 'holiday.mp4', duration: 12, url: 'blob:v1', inPoint: 4, outPoint: 8 },
    ],
  }

  it('a project saved before gaps opens with none', async () => {
    const result = await deserializeProject(base64Bytes(fixtureV5SlateReferencesBase64))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    for (const entry of result.project.timeline.entries) expect(entry).not.toHaveProperty('gap')
  })

  it('a gap-free project saves byte-identically to the file an earlier build wrote', async () => {
    // The committed v5 fixture was written before gaps existed; opened and
    // saved again it must come out as the same JSON text, character for
    // character.
    const bytes = base64Bytes(fixtureV5SlateReferencesBase64)
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const restored = restoreProject(result.project, new Map([['v1', 'blob:v1']]))
    const resaved = await serializeProject({ clips: restored.clips, failures: [] }, restored.timeline)
    expect(await gunzipText(resaved)).toBe(await gunzipText(bytes))
  })

  it('writes a gap as a black slate with gap: true, at the slate version', async () => {
    const document = JSON.parse(await gunzipText(await serializeProject(library, withGap)))
    expect(document.schemaVersion).toBe(SLATE_ENTRIES_SCHEMA_VERSION)
    expect(document.timeline.entries[1]).toEqual({
      id: 'g',
      name: 'Gap',
      duration: 2.5,
      inPoint: 0,
      outPoint: 2.5,
      color: '#000000',
      gap: true,
    })
    expect(document.timeline.entries[0]).not.toHaveProperty('gap')
  })

  it('round-trips a project with a gap, which reopens as a gap', async () => {
    const result = await deserializeProject(await serializeProject(library, withGap))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const restored = restoreProject(result.project, new Map([['v1', 'blob:v1']]))
    expect(restored.timeline.entries).toEqual(withGap.entries)
    expect(isGapEntry(restored.timeline.entries[1])).toBe(true)
  })

  const refusalFor = async (entry: Record<string, unknown>): Promise<string> => {
    const document = JSON.parse(await gunzipText(await serializeProject(library, withGap)))
    document.timeline.entries[1] = entry
    const bytes = await through(new CompressionStream('gzip'), new TextEncoder().encode(JSON.stringify(document)))
    const result = await deserializeProject(bytes)
    expect(result.ok).toBe(false)
    return result.ok ? '' : result.error
  }

  it('refuses a malformed gap: a value other than true, a colour, or a clip reference', async () => {
    const gap = { id: 'g', name: 'Gap', duration: 2, inPoint: 0, outPoint: 2, color: '#000000', gap: true }
    expect(await refusalFor({ ...gap, gap: 'yes' })).toContain('timeline.entries[1].gap must be true')
    expect(await refusalFor({ ...gap, color: '#ff0000' })).toContain('a gap is always #000000')
    const { color: _color, ...clipGap } = gap
    expect(await refusalFor({ ...clipGap, clipId: 'v1' })).toContain('only a slate entry can be a gap')
  })
})
