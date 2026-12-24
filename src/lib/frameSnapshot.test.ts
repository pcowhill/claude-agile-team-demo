import { describe, expect, it, vi } from 'vitest'
import { createSnapshotSession, frameFileName, snapshotTimelineFrame } from './frameSnapshot'
import { ExportUnsupportedError } from './exportVideo'
import { probeSourceDimensions } from './exportSettings'
import type { TimelineEntry, TimelineState } from './timeline'
import { fontRegistry } from './textOverlay'
import { activate as activateVisualEffects } from '../plugins/visualEffects'

// The snapshot (#237) composes through the export's factored frame composer
// (createFrameComposer — its draw behavior is pinned by exportVideo.test.ts
// and the export e2e specs). These tests cover the snapshot's own job: the
// refusal rules, and cueing the right sources to the right source times
// before drawing — with fake elements, since jsdom decodes nothing.

// The output-frame probe loads real metadata (#179); jsdom never fires it, so
// it is stubbed where a test leaves `frame` unset (the session tests, #458).
vi.mock('./exportSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./exportSettings')>()),
  probeSourceDimensions: vi.fn(),
}))
const probeMock = vi.mocked(probeSourceDimensions)

const entry = (overrides: Partial<TimelineEntry> & { id: string }): TimelineEntry => ({
  clipId: `clip-${overrides.id}`,
  name: `${overrides.id}.webm`,
  duration: 10,
  url: `blob:${overrides.id}`,
  inPoint: 0,
  outPoint: 10,
  ...overrides,
})

/** A <video> stand-in: src load and seeks settle on a microtask. */
class FakeVideo {
  listeners = new Map<string, Set<() => void>>()
  readyState = 0
  videoWidth = 320
  videoHeight = 180
  muted = false
  playsInline = false
  paused = true
  playbackRate = 1
  preload = ''
  loaded = false
  private urlValue = ''
  private timeValue = 0
  /** Every currentTime assignment, for asserting the cue target. */
  seeks: number[] = []
  /** Every src assignment — release clears `src`, so assert against these. */
  urls: string[] = []
  /** When set, a src assignment fires `error` instead of loading (#458). */
  failsToLoad = false

  addEventListener(name: string, listener: () => void) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set())
    this.listeners.get(name)!.add(listener)
  }
  removeEventListener(name: string, listener: () => void) {
    this.listeners.get(name)?.delete(listener)
  }
  dispatch(name: string) {
    for (const listener of [...(this.listeners.get(name) ?? [])]) listener()
  }
  get src() {
    return this.urlValue
  }
  set src(url: string) {
    this.urlValue = url
    this.urls.push(url)
    queueMicrotask(() => {
      if (this.failsToLoad) {
        this.dispatch('error')
        return
      }
      this.readyState = 2
      this.dispatch('loadedmetadata')
    })
  }
  get currentTime() {
    return this.timeValue
  }
  set currentTime(time: number) {
    this.timeValue = time
    this.seeks.push(time)
    queueMicrotask(() => this.dispatch('seeked'))
  }
  removeAttribute() {
    this.urlValue = ''
  }
  load() {
    this.loaded = true
  }
}

/** A 2D context stand-in recording draws; `filter` behaves like a browser's. */
/** An <img> stand-in: the load event settles on a microtask, like FakeVideo. */
class FakeImage {
  listeners = new Map<string, Set<() => void>>()
  naturalWidth = 160
  naturalHeight = 90
  urls: string[] = []
  private urlValue = ''

  addEventListener(name: string, listener: () => void) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set())
    this.listeners.get(name)!.add(listener)
  }
  removeEventListener(name: string, listener: () => void) {
    this.listeners.get(name)?.delete(listener)
  }
  get src() {
    return this.urlValue
  }
  set src(url: string) {
    this.urlValue = url
    this.urls.push(url)
    queueMicrotask(() => {
      for (const listener of [...(this.listeners.get('load') ?? [])]) listener()
    })
  }
}

function fakeContext(filterSupported: boolean) {
  /** `time` is the source's clock at the moment it was drawn (#458). */
  const draws: { source: unknown; args: number[]; time: number | undefined }[] = []
  const fills: { style: string; args: number[] }[] = []
  let filterValue = 'none'
  let fillStyleValue = ''
  const context = {
    get fillStyle() {
      return fillStyleValue
    },
    set fillStyle(value: string) {
      fillStyleValue = value
    },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    textAlign: '',
    textBaseline: '',
    font: '',
    get filter() {
      return filterValue
    },
    set filter(value: string) {
      filterValue = filterSupported || value === 'none' ? value : 'none'
    },
    fillRect: (...args: number[]) => {
      fills.push({ style: fillStyleValue, args })
    },
    measureText: () => ({ fontBoundingBoxAscent: 0, fontBoundingBoxDescent: 0 }),
    fillText: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    beginPath: () => {},
    rect: () => {},
    ellipse: () => {},
    clip: () => {},
    drawImage: (source: unknown, ...args: number[]) => {
      draws.push({ source, args, time: (source as { currentTime?: number }).currentTime })
    },
  }
  return { context: context as unknown as CanvasRenderingContext2D, draws, fills }
}

function fakeCanvas(filterSupported = true) {
  const { context, draws, fills } = fakeContext(filterSupported)
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    // `encodePng` (#893) takes the synchronous route: a data URL, decoded.
    toDataURL: (type: string) => `data:${type};base64,${btoa('png-bytes')}`,
  }
  return { canvas: canvas as unknown as HTMLCanvasElement, draws, fills }
}

function snapshotOptions(filterSupported = true) {
  const videos: FakeVideo[] = []
  const images: FakeImage[] = []
  const { canvas, draws, fills } = fakeCanvas(filterSupported)
  return {
    videos,
    images,
    draws,
    fills,
    options: {
      frame: { width: 320, height: 180 },
      createCanvas: () => canvas,
      createVideo: () => {
        const video = new FakeVideo()
        videos.push(video)
        return video as unknown as HTMLVideoElement
      },
      createImage: () => {
        const image = new FakeImage()
        images.push(image)
        return image as unknown as HTMLImageElement
      },
    },
  }
}

describe('frameFileName (#237)', () => {
  it('derives the name from the sequence time, clamped at zero', () => {
    expect(frameFileName(7.254)).toBe('sequence-frame-7.25s.png')
    expect(frameFileName(0)).toBe('sequence-frame-0.00s.png')
    expect(frameFileName(-1)).toBe('sequence-frame-0.00s.png')
  })
})

describe('snapshotTimelineFrame (#237)', () => {
  it('refuses an empty timeline', async () => {
    await expect(snapshotTimelineFrame({ entries: [] }, 0)).rejects.toThrow(
      'The timeline is empty',
    )
  })

  it('refuses a color-adjusted timeline when canvas filters are unsupported', async () => {
    const { options } = snapshotOptions(false)
    const timeline: TimelineState = {
      entries: [entry({ id: 'a', colorAdjustments: { brightness: 1.5 } })],
    }
    await expect(snapshotTimelineFrame(timeline, 1, options)).rejects.toThrow(
      ExportUnsupportedError,
    )
    await expect(snapshotTimelineFrame(timeline, 1, options)).rejects.toThrow(
      /color adjustments/,
    )
  })

  it('refuses a picture effect with a filter when canvas filters are unsupported, and only then (#943)', async () => {
    const blur: TimelineState = {
      entries: [entry({ id: 'a' })],
      pictureEffects: [{ id: 'p1', entryId: 'a', type: 'blur', start: 0, end: 5, params: { amount: 1 } }],
    }
    const deactivate = activateVisualEffects()
    try {
      // Blur is a filter: refused without filter support, with the export's reason.
      await expect(snapshotTimelineFrame(blur, 1, snapshotOptions(false).options)).rejects.toThrow(
        ExportUnsupportedError,
      )
      await expect(snapshotTimelineFrame(blur, 1, snapshotOptions(false).options)).rejects.toThrow(
        /picture effect such as Blur or Old film when saving a frame \(canvas filters are unsupported\)/,
      )
      // With filter support, it saves.
      await expect(snapshotTimelineFrame(blur, 1, snapshotOptions(true).options)).resolves.toBeInstanceOf(Blob)
    } finally {
      deactivate()
    }
    // With the plugin off the effect draws nothing, as in the preview, so
    // there is nothing to refuse.
    await expect(snapshotTimelineFrame(blur, 1, snapshotOptions(false).options)).resolves.toBeInstanceOf(Blob)
  })

  it('cues the entry to the located source time and draws it as a PNG', async () => {
    const { options, videos, draws } = snapshotOptions()
    // Trimmed entry: sequence 1.5s into it falls at source 2 + 1.5 = 3.5s.
    const timeline: TimelineState = { entries: [entry({ id: 'a', inPoint: 2, outPoint: 6 })] }
    const blob = await snapshotTimelineFrame(timeline, 1.5, options)

    expect(blob.type).toBe('image/png')
    expect(videos).toHaveLength(1)
    expect(videos[0].urls).toEqual(['blob:a'])
    expect(videos[0].seeks).toEqual([3.5])
    expect(draws).toHaveLength(1)
    expect(draws[0].source).toBe(videos[0])
    // Released after the draw — the elements are the snapshot's own.
    expect(videos[0].loaded).toBe(true)
  })

  it('inside a transition overlap cues and draws both layers', async () => {
    const { options, videos, draws } = snapshotOptions()
    const timeline: TimelineState = {
      entries: [entry({ id: 'a', outPoint: 4 }), entry({ id: 'b', inPoint: 1, outPoint: 5 })],
      transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 2 }],
    }
    // Entry a spans output [0, 4); the overlap opens at 2. Sequence 3 is 1s
    // into the overlap: a at source 3, b at source 1 + 1 = 2.
    await snapshotTimelineFrame(timeline, 3, options)

    expect(videos).toHaveLength(2)
    expect(videos[0].seeks).toEqual([3])
    expect(videos[1].urls).toEqual(['blob:b'])
    expect(videos[1].seeks).toEqual([2])
    expect(draws).toHaveLength(2)
    expect(draws[0].source).toBe(videos[0])
    expect(draws[1].source).toBe(videos[1])
  })

  it('cues active video overlays to their sequence-anchored source times', async () => {
    const { options, videos, draws } = snapshotOptions()
    const timeline: TimelineState = {
      entries: [entry({ id: 'a', outPoint: 10 })],
      videoOverlays: [
        {
          id: 'ov',
          clipId: 'clip-ov',
          name: 'ov.webm',
          duration: 8,
          url: 'blob:ov',
          offset: 2,
          inPoint: 1,
          outPoint: 5,
          x: 0.1,
          y: 0.1,
          width: 0.4,
          height: 0.4,
        },
      ],
    }
    // Sequence 3 is 1s into the overlay's window: source 1 + 1 = 2.
    await snapshotTimelineFrame(timeline, 3, options)

    const overlayElement = videos.find((video) => video.urls.includes('blob:ov'))
    expect(overlayElement?.seeks).toEqual([2])
    // Base layer, then the overlay — drawn twice, because the composer also
    // copies each overlay's picture into its last-frame stand-in (#319) and
    // this fake hands every canvas the same recording context.
    expect(draws).toHaveLength(3)
    expect(draws[0].source).not.toBe(overlayElement)
    expect(draws[1].source).toBe(overlayElement)
    expect(draws[2].source).toBe(overlayElement)
  })

  it('draws a cropped entry through the kept source rectangle (#256)', async () => {
    const { options, draws } = snapshotOptions()
    const timeline: TimelineState = { entries: [entry({ id: 'a', crop: { left: 0.5 } })] }
    await snapshotTimelineFrame(timeline, 1, options)

    // The composer consumes the shared crop rule (#255): the 320×180 fake
    // source presents its kept 160×180 region to the fit (pillarboxed in the
    // 320×180 frame) and the drawImage call carries the kept rect as its
    // source rectangle — the snapshot renders crop exactly as an export
    // frame does.
    expect(draws).toHaveLength(1)
    expect(draws[0].args).toEqual([160, 0, 160, 180, 80, 0, 160, 180])
  })

  it('renders an entry background fill under the fitted media (#260)', async () => {
    const { options, draws, fills } = snapshotOptions()
    // The cropped 160×180 region pillarboxes in the forced 320×180 frame —
    // bars for the fill to paint.
    const timeline: TimelineState = {
      entries: [
        entry({ id: 'a', crop: { left: 0.5 }, backgroundFill: { kind: 'color', color: '#cc0000' } }),
      ],
    }
    await snapshotTimelineFrame(timeline, 1, options)

    // The snapshot composes through the shared composer (#260): the stage's
    // black, then the backdrop over the full frame, then the media above it.
    expect(fills.map((fill) => fill.style)).toEqual(['#000', '#cc0000'])
    expect(fills[1].args).toEqual([0, 0, 320, 180])
    expect(draws).toHaveLength(1)
  })

  it('waits for the sought frame to be PRESENTED before drawing (#276)', async () => {
    // A <video> exposing requestVideoFrameCallback: `seeked` alone no longer
    // releases the draw — presentation does. Callbacks are collected and
    // fired manually so the ordering is pinned, not assumed.
    class PresentingFakeVideo extends FakeVideo {
      frameCallbacks: (() => void)[] = []
      requestVideoFrameCallback(callback: () => void) {
        this.frameCallbacks.push(callback)
      }
      presentFrame() {
        const callbacks = [...this.frameCallbacks]
        this.frameCallbacks = []
        for (const callback of callbacks) callback()
      }
    }
    const videos: PresentingFakeVideo[] = []
    const { canvas, draws } = fakeCanvas()
    const options = {
      frame: { width: 320, height: 180 },
      createCanvas: () => canvas,
      createVideo: () => {
        const video = new PresentingFakeVideo()
        videos.push(video)
        return video as unknown as HTMLVideoElement
      },
    }
    const timeline: TimelineState = { entries: [entry({ id: 'a', inPoint: 2, outPoint: 6 })] }
    let settled = false
    const pending = snapshotTimelineFrame(timeline, 1.5, options).then((blob) => {
      settled = true
      return blob
    })
    // Load and seek settle on microtasks; drain them. The snapshot must
    // still be waiting — `seeked` has fired but no frame was presented.
    for (let i = 0; i < 20; i++) await Promise.resolve()
    expect(videos[0].seeks).toEqual([3.5])
    expect(draws).toHaveLength(0)
    expect(settled).toBe(false)
    videos[0].presentFrame()
    const blob = await pending
    expect(blob.type).toBe('image/png')
    expect(draws).toHaveLength(1)
  })

  it('a browser that never presents a detached frame falls back after the bounded wait (#276)', async () => {
    // requestVideoFrameCallback exists but never fires: the snapshot must
    // degrade to the pre-#276 behavior after the bound, never hang.
    vi.useFakeTimers()
    try {
      class SilentRvfcFakeVideo extends FakeVideo {
        requestVideoFrameCallback() {}
      }
      const { canvas, draws } = fakeCanvas()
      const options = {
        frame: { width: 320, height: 180 },
        createCanvas: () => canvas,
        createVideo: () => new SilentRvfcFakeVideo() as unknown as HTMLVideoElement,
      }
      const timeline: TimelineState = { entries: [entry({ id: 'a', inPoint: 2, outPoint: 6 })] }
      const pending = snapshotTimelineFrame(timeline, 1.5, options)
      await vi.advanceTimersByTimeAsync(300)
      const blob = await pending
      expect(blob.type).toBe('image/png')
      expect(draws).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('skips the seek when the entry starts at the element position and waits for data', async () => {
    const { options, videos } = snapshotOptions()
    const timeline: TimelineState = { entries: [entry({ id: 'a' })] }
    await snapshotTimelineFrame(timeline, 0, options)
    // Source time 0 equals the fresh element's clock: cued without a seek.
    expect(videos[0].seeks).toEqual([])
  })

  it("encodes the PNG at once, so it never waits on Chromium's idle-time toBlob (#893)", async () => {
    const { options } = snapshotOptions()
    const canvas = options.createCanvas()
    // A toBlob whose encode never starts, as Chromium's does for up to 1 s
    // when the main thread has no idle time: a snapshot that used it would
    // hang here rather than resolve.
    let toBlobCalls = 0
    Object.assign(canvas, { toBlob: () => void toBlobCalls++ })
    const blob = await snapshotTimelineFrame({ entries: [entry({ id: 'a' })] }, 0, options)
    expect(blob.type).toBe('image/png')
    // The bytes are the data URL's, decoded.
    const text = await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.readAsText(blob)
    })
    expect(text).toBe('png-bytes')
    expect(toBlobCalls).toBe(0)
  })

  it('refuses a canvas that cannot encode a PNG, and still releases what it loaded', async () => {
    const { options, videos } = snapshotOptions()
    // Chromium answers "data:," for a canvas it cannot encode; a browser
    // without PNG would answer with another type.
    for (const answer of ['data:,', `data:image/webp;base64,${btoa('webp')}`]) {
      Object.assign(options.createCanvas(), { toDataURL: () => answer })
      await expect(snapshotTimelineFrame({ entries: [entry({ id: 'a' })] }, 0, options)).rejects.toThrow(
        ExportUnsupportedError,
      )
    }
    // Released all the same: `load()` after the src is cleared, as after a draw.
    expect(videos).toHaveLength(2)
    expect(videos.every((video) => video.loaded)).toBe(true)
  })
})

describe('a frame at an end is the last moment before it (#1458)', () => {
  const RED = '#ff0000'
  const covering = (start: number, end: number) => [
    { id: `r${start}`, left: 0, top: 0, width: 1, height: 1, start, end, style: 'solid' as const, color: RED },
  ]
  const covered = (fills: { style: string }[]) => fills.some(({ style }) => style === RED)

  it.each([
    ['at the end of the video', {}, 4],
    ['in a Pause at the end of the clip', { remaps: [{ id: 'p', entryId: 'a', kind: 'pause', at: 4, hold: 2 }] }, 5],
  ] as const)('%s', async (_where, more, time) => {
    const { options, videos, fills } = snapshotOptions()
    const timeline = {
      entries: [entry({ id: 'a', inPoint: 2, outPoint: 6, redactions: covering(2, 6) })],
      ...more,
    } as unknown as TimelineState
    await snapshotTimelineFrame(timeline, time, options)
    expect(videos[0].seeks).toHaveLength(1)
    expect(videos[0].seeks[0]).toBeCloseTo(5.999, 9)
    expect(covered(fills)).toBe(true)
  })

  it('a redaction that ends before the clip has still ended there', async () => {
    const { options, fills } = snapshotOptions()
    await snapshotTimelineFrame({ entries: [entry({ id: 'a', outPoint: 4, redactions: covering(0, 3.9) })] }, 4, options)
    expect(covered(fills)).toBe(false)
  })

  it('a redaction covers a picture from inside its window, saved a moment past it (#1488)', async () => {
    // Chromium: the picture at 3.99 s is the one from 3.967 s.
    vi.stubGlobal('VideoFrame', class {
      timestamp: number
      constructor(element: HTMLVideoElement) {
        this.timestamp = Math.floor(element.currentTime * 30) / 30 * 1_000_000
      }
      close() {}
    })
    const saved = async (time: number) => {
      const { options, fills } = snapshotOptions()
      await snapshotTimelineFrame({ entries: [entry({ id: 'a', redactions: covering(2, 3.98) })] }, time, options)
      return covered(fills)
    }
    expect([await saved(3.99), await saved(4.01)]).toEqual([true, false])
    vi.unstubAllGlobals()
  })

  it.each([['at the end of the video', 4, 1], ['in a Pause at its own end', 2.5, 0]])(
    'an overlay is there with its redaction, %s',
    async (_where, time, offset) => {
      const { options, videos, fills } = snapshotOptions()
      const overlay = {
        id: 'ov', clipId: 'clip-ov', name: 'ov.webm', duration: 8, url: 'blob:ov', offset, inPoint: 1, outPoint: 3,
        x: 0, y: 0, width: 1, height: 1, redactions: covering(1, 3),
        remaps: [{ id: 'p', kind: 'pause' as const, at: 2, hold: 1 }],
      }
      await snapshotTimelineFrame({ entries: [entry({ id: 'a', outPoint: 4 })], videoOverlays: [overlay] }, time, options)
      const seeks = videos.find(({ urls }) => urls.includes('blob:ov'))?.seeks ?? []
      expect(seeks).toHaveLength(1)
      expect(seeks[0]).toBeCloseTo(2.999, 9)
      expect(covered(fills)).toBe(true)
    },
  )
})

describe('snapshot sessions (#458)', () => {
  const trimmed: TimelineState = { entries: [entry({ id: 'a', inPoint: 2, outPoint: 6 })] }

  it('keeps the loaded element across renders, seeking it in place, until release()', async () => {
    const { options, videos, draws } = snapshotOptions()
    const session = createSnapshotSession()
    await snapshotTimelineFrame(trimmed, 1.5, { ...options, session })
    await snapshotTimelineFrame(trimmed, 2.5, { ...options, session })

    // One element, loaded once, seeked twice — never released in between.
    expect(videos).toHaveLength(1)
    expect(videos[0].urls).toEqual(['blob:a'])
    expect(videos[0].seeks).toEqual([3.5, 4.5])
    expect(videos[0].loaded).toBe(false)
    expect(draws.map((draw) => draw.time)).toEqual([3.5, 4.5])

    // The instant it is already on costs no seek at all.
    await snapshotTimelineFrame(trimmed, 2.5, { ...options, session })
    expect(videos[0].seeks).toEqual([3.5, 4.5])
    expect(draws).toHaveLength(3)

    session.release()
    expect(videos[0].loaded).toBe(true)
    expect(videos[0].src).toBe('')
  })

  it('a frame drawing one source twice takes two elements, and keeps both', async () => {
    const { options, videos } = snapshotOptions()
    const session = createSnapshotSession()
    // Two entries cut from the same clip, dissolving into each other: at
    // sequence 3 the frame needs blob:a at source 3 and at source 2 at once.
    const timeline: TimelineState = {
      entries: [entry({ id: 'a', outPoint: 4 }), entry({ id: 'b', url: 'blob:a', inPoint: 1, outPoint: 5 })],
      transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 2 }],
    }
    await snapshotTimelineFrame(timeline, 3, { ...options, session })
    expect(videos).toHaveLength(2)
    expect(videos.map((video) => video.urls)).toEqual([['blob:a'], ['blob:a']])
    expect(videos[0].seeks).toEqual([3])
    expect(videos[1].seeks).toEqual([2])

    // A second look at the same overlap re-uses both, and loads nothing.
    await snapshotTimelineFrame(timeline, 3.5, { ...options, session })
    expect(videos).toHaveLength(2)
    expect(videos[0].seeks).toEqual([3, 3.5])
    expect(videos[1].seeks).toEqual([2, 2.5])
    session.release()
    expect(videos.every((video) => video.loaded)).toBe(true)
  })

  it('renders sharing a session run one at a time, so each draws its own instant', async () => {
    const { options, videos, draws } = snapshotOptions()
    const session = createSnapshotSession()
    // Issued together, not awaited in turn — the shape a scrub produces.
    const first = snapshotTimelineFrame(trimmed, 1.5, { ...options, session })
    const second = snapshotTimelineFrame(trimmed, 2.5, { ...options, session })
    await Promise.all([first, second])

    expect(videos).toHaveLength(1)
    expect(videos[0].seeks).toEqual([3.5, 4.5])
    // Had the second seek landed while the first still waited on its own,
    // the first would have drawn the second's frame.
    expect(draws.map((draw) => draw.time)).toEqual([3.5, 4.5])
  })

  it('a failed render does not fail the ones queued behind it', async () => {
    const { options, videos } = snapshotOptions()
    const session = createSnapshotSession()
    const empty: TimelineState = { entries: [] }
    const failed = snapshotTimelineFrame(empty, 0, { ...options, session })
    const next = snapshotTimelineFrame(trimmed, 1.5, { ...options, session })
    await expect(failed).rejects.toThrow('The timeline is empty')
    await expect(next).resolves.toBeInstanceOf(Blob)
    expect(videos[0].seeks).toEqual([3.5])
  })

  it('a source that fails to load leaves the session, so the next render loads afresh', async () => {
    const { options, videos } = snapshotOptions()
    const session = createSnapshotSession()
    const createVideo = options.createVideo
    let failNext = true
    const failing = {
      ...options,
      session,
      createVideo: () => {
        const video = createVideo()
        ;(video as unknown as FakeVideo).failsToLoad = failNext
        failNext = false
        return video
      },
    }
    await expect(snapshotTimelineFrame(trimmed, 1.5, failing)).rejects.toThrow(
      'A source clip failed to load',
    )
    // Evicted and released — not left in the pool to be re-used broken.
    expect(videos).toHaveLength(1)
    expect(videos[0].loaded).toBe(true)

    await snapshotTimelineFrame(trimmed, 1.5, failing)
    expect(videos).toHaveLength(2)
    expect(videos[1].urls).toEqual(['blob:a'])
    expect(videos[1].seeks).toEqual([3.5])
  })

  it("probes each source's dimensions once per session, not once per render", async () => {
    probeMock.mockReset()
    probeMock.mockResolvedValue({ width: 320, height: 180 })
    const { frame: _frame, ...unframed } = snapshotOptions().options
    // Without a session every render probes again — Save frame's one-shot.
    await snapshotTimelineFrame(trimmed, 1.5, unframed)
    await snapshotTimelineFrame(trimmed, 2.5, unframed)
    expect(probeMock).toHaveBeenCalledTimes(2)

    probeMock.mockClear()
    const session = createSnapshotSession()
    await snapshotTimelineFrame(trimmed, 1.5, { ...unframed, session })
    await snapshotTimelineFrame(trimmed, 2.5, { ...unframed, session })
    expect(probeMock).toHaveBeenCalledTimes(1)
    expect(probeMock).toHaveBeenCalledWith('blob:a', false)
  })

  it('a released session renders as a one-shot: load, draw, release', async () => {
    const { options, videos } = snapshotOptions()
    const session = createSnapshotSession()
    await snapshotTimelineFrame(trimmed, 1.5, { ...options, session })
    session.release()
    await snapshotTimelineFrame(trimmed, 2.5, { ...options, session })
    expect(videos).toHaveLength(2)
    // The second element is the render's own, and released with its draw.
    expect(videos[1].seeks).toEqual([4.5])
    expect(videos[1].loaded).toBe(true)
  })
})

describe('the sought frame settles the presented-frame wait while `seeking` still reads true (#465)', () => {
  /**
   * A <video> whose seek the test drives by hand: `currentTime =` records
   * the target and marks the element seeking, `finishSeek()` clears the
   * flag and fires `seeked`, and `presentFrame(mediaTime)` runs the
   * collected requestVideoFrameCallback callbacks with that timestamp — so
   * the test, not the fake, decides whether presentation lands before or
   * after the seek completes. Chromium does the former on about half of
   * seeks, which is the case #465 fixes.
   */
  class SeekingFakeVideo extends FakeVideo {
    seeking = false
    private target = 0
    frameCallbacks: ((now: number, metadata: { mediaTime: number }) => void)[] = []
    get currentTime() {
      return this.target
    }
    set currentTime(time: number) {
      this.target = time
      this.seeks.push(time)
      this.seeking = true
    }
    finishSeek() {
      this.seeking = false
      this.dispatch('seeked')
    }
    requestVideoFrameCallback(callback: (now: number, metadata: { mediaTime: number }) => void) {
      this.frameCallbacks.push(callback)
    }
    presentFrame(mediaTime: number) {
      const callbacks = [...this.frameCallbacks]
      this.frameCallbacks = []
      for (const callback of callbacks) callback(0, { mediaTime })
    }
  }
  const timeline: TimelineState = { entries: [entry({ id: 'a', inPoint: 2, outPoint: 6 })] }
  const seekingOptions = () => {
    const videos: SeekingFakeVideo[] = []
    const { canvas, draws } = fakeCanvas()
    return {
      videos,
      draws,
      options: {
        frame: { width: 320, height: 180 },
        createCanvas: () => canvas,
        createVideo: () => {
          const video = new SeekingFakeVideo()
          videos.push(video)
          return video as unknown as HTMLVideoElement
        },
      },
    }
  }
  const drain = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  }

  it('a callback for the sought frame that runs before the seek completes settles the wait, with no timer', async () => {
    vi.useFakeTimers()
    try {
      const { videos, draws, options } = seekingOptions()
      let settled = false
      const pending = snapshotTimelineFrame(timeline, 1.5, options).then((blob) => {
        settled = true
        return blob
      })
      await drain()
      expect(videos[0].seeks).toEqual([3.5])
      expect(videos[0].seeking).toBe(true)

      // The losing order: the frame at 3.5 (timestamped a frame's worth
      // behind it, as a presented frame is) is presented while `seeking`
      // still reads true; only then does the seek complete.
      videos[0].presentFrame(3.48)
      videos[0].finishSeek()
      await drain()
      expect(settled).toBe(true)
      expect(draws).toHaveLength(1)
      // Settled by the frame, not by the 300 ms bound: no timer was ever armed.
      expect(vi.getTimerCount()).toBe(0)
      expect((await pending).type).toBe('image/png')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a frame from elsewhere during the seek still re-arms, and the sought frame settles it afterwards (#276 kept)', async () => {
    vi.useFakeTimers()
    try {
      const { videos, draws, options } = seekingOptions()
      let settled = false
      const pending = snapshotTimelineFrame(timeline, 1.5, options).then((blob) => {
        settled = true
        return blob
      })
      await drain()
      expect(videos[0].seeking).toBe(true)

      // A fresh element's first frame, presented while the seek to 3.5 is
      // under way: far from the target, so it is not the sought frame.
      videos[0].presentFrame(0)
      expect(videos[0].frameCallbacks.length).toBeGreaterThan(0)
      videos[0].finishSeek()
      await drain()
      expect(settled).toBe(false)
      expect(draws).toHaveLength(0)

      videos[0].presentFrame(3.5)
      await drain()
      expect(settled).toBe(true)
      expect(draws).toHaveLength(1)
      expect((await pending).type).toBe('image/png')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a frame just past the sought time counts too, but one a frame or more behind does not', async () => {
    vi.useFakeTimers()
    try {
      // Ahead by rounding slack: settles.
      const ahead = seekingOptions()
      let aheadSettled = false
      const aheadPending = snapshotTimelineFrame(timeline, 1.5, ahead.options).then(() => {
        aheadSettled = true
      })
      await drain()
      ahead.videos[0].presentFrame(3.503)
      ahead.videos[0].finishSeek()
      await drain()
      expect(aheadSettled).toBe(true)
      await aheadPending

      // Behind by more than the tolerance: re-arms, so the bound resolves it.
      const behind = seekingOptions()
      let behindSettled = false
      const behindPending = snapshotTimelineFrame(timeline, 1.5, behind.options).then(() => {
        behindSettled = true
      })
      await drain()
      behind.videos[0].presentFrame(3.3)
      behind.videos[0].finishSeek()
      await drain()
      expect(behindSettled).toBe(false)
      await vi.advanceTimersByTimeAsync(300)
      expect(behindSettled).toBe(true)
      await behindPending
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('snapshotTimelineFrame waits for a plugin font (#867)', () => {
  it('loads the fonts the text uses before it creates or draws anything', async () => {
    let finish: () => void = () => {}
    const load = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    fontRegistry.register({ id: 'pack-test', label: 'Pack test', stack: '"Pack Test", sans-serif', load })
    try {
      const { options, videos, draws } = snapshotOptions()
      const timeline: TimelineState = {
        entries: [entry({ id: 'a' })],
        texts: [
          {
            id: 't1',
            content: 'Title',
            offset: 0,
            duration: 5,
            x: 0.5,
            y: 0.5,
            font: 'pack-test',
            size: 0.1,
            color: '#ffffff',
            bold: false,
            italic: false,
          },
        ],
      }
      const snapshot = snapshotTimelineFrame(timeline, 1, options)
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(load).toHaveBeenCalledTimes(1)
      // Nothing is loaded or drawn while the face is on its way.
      expect(videos).toHaveLength(0)
      expect(draws).toHaveLength(0)
      finish()
      await snapshot
      expect(draws).toHaveLength(1)
    } finally {
      fontRegistry.unregister('pack-test')
    }
  })
})

describe('snapshotTimelineFrame with still overlay layers (#295)', () => {
  const stillOverlay = {
    id: 'logo',
    kind: 'image' as const,
    clipId: 'clip-logo',
    name: 'logo.png',
    duration: 5,
    url: 'blob:logo',
    offset: 2,
    inPoint: 0,
    outPoint: 5,
    x: 0.6,
    y: 0.6,
    width: 0.3,
    height: 0.3,
  }

  it('decodes the still and draws it above the base, creating no <video> for it', async () => {
    const { options, videos, images, draws } = snapshotOptions()
    const timeline: TimelineState = {
      entries: [entry({ id: 'a', outPoint: 10 })],
      videoOverlays: [stillOverlay],
    }
    // Sequence 4 is inside the overlay's window [2, 7).
    await snapshotTimelineFrame(timeline, 4, options)

    // The still loaded through an <img>...
    const logoImage = images.find((image) => image.urls.includes('blob:logo'))
    expect(logoImage).toBeDefined()
    // ...and never through a <video>: handing an image URL to a <video>
    // would hang the snapshot on a source that can never load.
    expect(videos.some((video) => video.urls.includes('blob:logo'))).toBe(false)

    // Base layer first, then the still above it. Unlike a video overlay
    // (#319) a still needs no stand-in copy, so it is drawn exactly once.
    expect(draws).toHaveLength(2)
    expect(draws[0].source).not.toBe(logoImage)
    expect(draws[1].source).toBe(logoImage)
  })

  it('omits the still outside its window', async () => {
    const { options, images, draws } = snapshotOptions()
    const timeline: TimelineState = {
      entries: [entry({ id: 'a', outPoint: 10 })],
      videoOverlays: [stillOverlay],
    }
    // Sequence 1 is before the window opens at 2.
    await snapshotTimelineFrame(timeline, 1, options)
    expect(draws).toHaveLength(1)
    // Not even decoded: an inactive layer is not a source this frame needs.
    expect(images.some((image) => image.urls.includes('blob:logo'))).toBe(false)
  })
})
