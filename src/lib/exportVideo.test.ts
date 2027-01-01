import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  activeTextDraws,
  drawTextLines,
  activeVideoOverlays,
  advanceRemapReplay,
  AUDIO_DRIFT_EPSILON,
  AUDIO_CLOCK_WINDOW_MS,
  AUDIO_START_TIMEOUT_MS,
  CURRENT_DATA_TIMEOUT_MS,
  type AudioCapture,
  canvasSupportsColorFilter,
  createAudioCapture,
  createFrameComposer,
  drawLayerSource,
  exportOutputFrame,
  EXPORT_AUDIO_MIME_CANDIDATES,
  EXPORT_MIME_CANDIDATES,
  EXPORT_MIME_CANDIDATES_WITH_AUDIO,
  EXPORT_MP4_MIME_CANDIDATES,
  EXPORT_MP4_MIME_CANDIDATES_WITH_AUDIO,
  exportProgressFraction,
  exportRangeCue,
  ExportCanceledError,
  exportTimeline,
  fitRect,
  initialRemapReplay,
  markedExportRange,
  OUT_POINT_EPSILON,
  lastSourceInstant,
  ExportUnsupportedError,
  resolveExportRange,
  overlayDestRect,
  overlayPictureRect,
  overlayPixelateArea,
  pickExportMimeType,
  pixelateAreaGrid,
  recorderStream,
  syncAudioTwin,
  syncIncomingReplay,
  syncOverlayReplay,
  overlayChangesRate,
  syncTrackReplay,
  timelineChangesRate,
  textDraw,
  timelineHasColorAdjustments,
  unlessAborted,
  untilCurrentData,
  withLayerColorFilter,
  withFilterFunctions,
  withLayerOrientation,
  zoomRect,
  zoomRectWithin,
} from './exportVideo'
import type { readUrlPictureTimes } from './filePictureTimes'
import { TRANSITION_TYPES } from './timeline'
import { transitionRegistry } from './transitionRender'
import { activate as activateShapedWipes } from '../plugins/shapedWipes'
import { activate as activatePatternTransitions } from '../plugins/patternTransitions'
import type { OverlayReplayElement, RemapReplayState, TrackReplayElement } from './exportVideo'
import type { AudioTrack, RemapEffect, TextOverlay, VideoOverlay } from './timeline'

/** When the pictures of a file begin; none can be read here unless a test says so. */
const readTimes = vi.fn<typeof readUrlPictureTimes>(() => Promise.resolve(null))
vi.mock('./filePictureTimes', () => ({ readUrlPictureTimes: (url: string) => readTimes(url) }))
import {
  audioTrackGainAt,
  duckFactorAt,
  duckWindows,
  trackDuckFactorAt,
  videoOverlayGainAt,
} from './gain'
import type { TimelineState } from './timeline'
import { CANVAS_PRESETS, FALLBACK_FRAME, outputFrameSize, presetFrame } from './frameSize'
import { locateInSequence } from './playback'
import { sourceTimeAtOutput } from './remap'
import { overlayRectAt } from './overlayMove'
import { pictureEffectRegistry } from './pictureEffect'
import {
  DEFAULT_TEXT,
  FontRegistry,
  registerCoreFonts,
  TEXT_LINE_HEIGHT,
  textFontStack,
} from './textOverlay'
import { BACKDROP_BUFFER_WIDTH, backdropBlurRadius } from './backgroundFill'
import { attachBoost, setMediaGain } from './mediaGain'

// The export pipeline itself (playback capture + MediaRecorder) cannot run
// in jsdom; it is covered by e2e/export.spec.ts. These tests cover the pure
// pieces the pipeline is built from.

describe('pickExportMimeType', () => {
  it('returns the first supported candidate in preference order', () => {
    expect(pickExportMimeType(() => true)).toBe(EXPORT_MIME_CANDIDATES[0])
    expect(pickExportMimeType((type) => !type.includes('vp9'))).toBe('video/webm;codecs=vp8')
    expect(pickExportMimeType((type) => type === 'video/webm')).toBe('video/webm')
  })

  it('returns null when nothing is supported', () => {
    expect(pickExportMimeType(() => false)).toBeNull()
  })
})

describe('EXPORT_MIME_CANDIDATES_WITH_AUDIO', () => {
  it('names an audio codec on every candidate that names a video codec', () => {
    // A codecs= list that mentions only video makes browsers drop the audio
    // track, which is exactly the bug this constant exists to avoid.
    for (const type of EXPORT_MIME_CANDIDATES_WITH_AUDIO) {
      if (type.includes('codecs=')) expect(type).toContain('opus')
    }
  })

  it('keeps the video-only preference order (vp9 before vp8)', () => {
    const videoCodecs = EXPORT_MIME_CANDIDATES_WITH_AUDIO.join(' ')
    expect(videoCodecs.indexOf('vp9')).toBeLessThan(videoCodecs.indexOf('vp8'))
  })
})

describe('EXPORT_AUDIO_MIME_CANDIDATES (#245)', () => {
  it('stays inside the audio WebM container, Opus first', () => {
    expect(EXPORT_AUDIO_MIME_CANDIDATES[0]).toBe('audio/webm;codecs=opus')
    for (const type of EXPORT_AUDIO_MIME_CANDIDATES) {
      expect(type.startsWith('audio/webm')).toBe(true)
    }
  })
})

describe('recorderStream (#245)', () => {
  const track = { kind: 'audio' } as unknown as MediaStreamTrack

  it('an audio-only export records the mixed audio track alone — no canvas capture', () => {
    let captured = false
    const created: MediaStreamTrack[][] = []
    const stream = {} as MediaStream
    const result = recorderStream(
      true,
      () => {
        captured = true
        return {} as MediaStream
      },
      track,
      (tracks) => {
        created.push(tracks)
        return stream
      },
    )
    expect(result).toBe(stream)
    expect(created).toEqual([[track]])
    expect(captured).toBe(false)
  })

  it('an audio-only export without captured audio is refused, never silently empty', () => {
    expect(() =>
      recorderStream(true, () => ({}) as MediaStream, null, () => ({}) as MediaStream),
    ).toThrow(ExportUnsupportedError)
  })

  it('a video export records the canvas stream, adding the audio track when captured', () => {
    const added: MediaStreamTrack[] = []
    const canvasStream = { addTrack: (added_: MediaStreamTrack) => added.push(added_) }
    const result = recorderStream(false, () => canvasStream as unknown as MediaStream, track)
    expect(result).toBe(canvasStream)
    expect(added).toEqual([track])
  })

  it('a video export without audio capture records the canvas stream alone', () => {
    const added: MediaStreamTrack[] = []
    const canvasStream = { addTrack: (added_: MediaStreamTrack) => added.push(added_) }
    const result = recorderStream(false, () => canvasStream as unknown as MediaStream, null)
    expect(result).toBe(canvasStream)
    expect(added).toEqual([])
  })
})

describe('MP4 candidates (#114)', () => {
  it('prefers H.264 and falls back to the bare container type', () => {
    expect(pickExportMimeType(() => true, EXPORT_MP4_MIME_CANDIDATES_WITH_AUDIO)).toBe(
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    )
    // A Chromium build without proprietary codecs supports only the bare
    // type — the export must still produce an MP4 there, not fail.
    expect(
      pickExportMimeType((type) => type === 'video/mp4', EXPORT_MP4_MIME_CANDIDATES_WITH_AUDIO),
    ).toBe('video/mp4')
    expect(pickExportMimeType(() => false, EXPORT_MP4_MIME_CANDIDATES)).toBeNull()
  })

  it('names an audio codec on every with-audio candidate that names a video codec', () => {
    // Same trap as the WebM list: a codecs= list naming only video makes
    // browsers drop the audio track.
    for (const type of EXPORT_MP4_MIME_CANDIDATES_WITH_AUDIO) {
      if (type.includes('codecs=')) expect(type).toMatch(/mp4a|opus/)
    }
  })

  it('every candidate stays inside the MP4 container', () => {
    // The format the user picked is a promise about the file they get.
    for (const type of [...EXPORT_MP4_MIME_CANDIDATES, ...EXPORT_MP4_MIME_CANDIDATES_WITH_AUDIO]) {
      expect(type.startsWith('video/mp4')).toBe(true)
    }
  })
})

/** Minimal stand-in for the Web Audio graph, which jsdom does not implement. */
function fakeAudioContext(state: AudioContextState = 'running') {
  const createdAt = Date.now()
  const track = { kind: 'audio', stopped: false, stop() { this.stopped = true } }
  const streamDestination = { stream: { getAudioTracks: () => [track] } }
  const connectedTo: unknown[] = []
  const sourcedElements: unknown[] = []
  const context = {
    state,
    closed: false,
    resumeCount: 0,
    /**
     * Until when (a `Date.now()` instant) the clock stands still although the
     * context runs — the stall #774 measured. 0: it runs as soon as started.
     */
    clockStalledUntil: 0,
    /**
     * Seconds rendered just after the context starts, before a stall: #618
     * measured ~0.01 s. It is not there at the very first read.
     */
    clockHeadStart: 0,
    /** Seconds; keeps pace with `Date.now()` while running, as a playing output's does. */
    get currentTime() {
      if (context.state !== 'running' || Date.now() === createdAt) return 0
      return context.clockHeadStart + Math.max(0, Date.now() - context.clockStalledUntil) / 1000
    },
    /** The speakers. Connecting here would play the export out loud. */
    destination: { name: 'speakers' },
    createMediaElementSource: (element: unknown) => {
      sourcedElements.push(element)
      return {
        connect: (target: unknown) => connectedTo.push(target),
      }
    },
    createMediaStreamDestination: () => streamDestination,
    /**
     * Every gain node: one boost per element (#692), created as each is
     * sourced, and the mix bus a PCM tap inserts (#269), created before
     * them and only with a tap.
     */
    createGain: () => {
      const gain = {
        gain: { value: 1 },
        connectedTo: [] as unknown[],
        connect: (target: unknown) => gain.connectedTo.push(target),
      }
      gains.push(gain)
      return gain
    },
    resume: async () => {
      context.resumeCount++
      context.state = 'running'
    },
    close: async () => {
      context.closed = true
    },
  }
  const gains: { gain: { value: number }; connectedTo: unknown[]; connect: (t: unknown) => void }[] = []
  /** Where each sourced element's sound goes after its own boost (#692). */
  const boostTargets = () => gains.filter((gain) => connectedTo.includes(gain)).map((gain) => gain.connectedTo)
  return { context, track, streamDestination, connectedTo, sourcedElements, gains, boostTargets }
}

const asAudioContext = (context: unknown) => context as AudioContext

describe('createAudioCapture', () => {
  it('feeds the element into a stream destination and returns its track', async () => {
    const fake = fakeAudioContext()
    const capture = await createAudioCapture(
      [document.createElement('video')],
      () => asAudioContext(fake.context),
    )
    expect(capture?.track).toBe(fake.track)
    // Through its own boost (#692), at the identity until a gain passes 1.
    expect(fake.connectedTo).toEqual([fake.gains[0]])
    expect(fake.gains[0].gain.value).toBe(1)
    expect(fake.boostTargets()).toEqual([[fake.streamDestination]])
  })

  it('mixes every element into the one destination (transition overlaps record both)', async () => {
    const fake = fakeAudioContext()
    const videos = [document.createElement('video'), document.createElement('video')]
    const capture = await createAudioCapture(videos, () => asAudioContext(fake.context))
    expect(capture?.track).toBe(fake.track)
    expect(fake.sourcedElements).toEqual(videos)
    // Both sources reach the same destination — one mixed recorded track —
    // each through a boost of its own (#692).
    expect(fake.connectedTo).toEqual(fake.gains)
    expect(fake.boostTargets()).toEqual([[fake.streamDestination], [fake.streamDestination]])
  })

  it('mixes audio track elements alongside the video replays (#105)', async () => {
    const fake = fakeAudioContext()
    const elements = [document.createElement('video'), document.createElement('audio')]
    const capture = await createAudioCapture(elements, () => asAudioContext(fake.context))
    expect(capture?.track).toBe(fake.track)
    expect(fake.sourcedElements).toEqual(elements)
    expect(fake.boostTargets()).toEqual([[fake.streamDestination], [fake.streamDestination]])
  })

  it('never connects the graph to the speakers', async () => {
    // Otherwise exporting a 30 s sequence plays all 30 s out loud.
    const fake = fakeAudioContext()
    await createAudioCapture([document.createElement('video')], () => asAudioContext(fake.context))
    expect(fake.connectedTo).not.toContain(fake.context.destination)
    expect(fake.boostTargets().flat()).not.toContain(fake.context.destination)
  })

  it('resumes a suspended context, which would otherwise record silence', async () => {
    const fake = fakeAudioContext('suspended')
    const capture = await createAudioCapture(
      [document.createElement('video')],
      () => asAudioContext(fake.context),
    )
    expect(fake.context.resumeCount).toBe(1)
    expect(fake.context.state).toBe('running')
    expect(capture).not.toBeNull()
  })

  it('disposing stops the track and closes the context', async () => {
    const fake = fakeAudioContext()
    const capture = await createAudioCapture(
      [document.createElement('video')],
      () => asAudioContext(fake.context),
    )
    await capture?.dispose()
    expect(fake.track.stopped).toBe(true)
    expect(fake.context.closed).toBe(true)
  })

  it('falls back to null when Web Audio is unavailable', async () => {
    // The caller reads null as "export video only" rather than as a failure.
    await expect(
      createAudioCapture([document.createElement('video')], () => null),
    ).resolves.toBeNull()
  })

  it('falls back to null and closes the context when an element is refused', async () => {
    // An element can be attached to only one MediaElementAudioSourceNode.
    const fake = fakeAudioContext()
    fake.context.createMediaElementSource = () => {
      throw new Error('already connected')
    }
    await expect(
      createAudioCapture([document.createElement('video')], () => asAudioContext(fake.context)),
    ).resolves.toBeNull()
    expect(fake.context.closed).toBe(true)
  })

  it('falls back to null when the destination yields no audio track', async () => {
    const fake = fakeAudioContext()
    fake.context.createMediaStreamDestination = () => ({ stream: { getAudioTracks: () => [] } })
    await expect(
      createAudioCapture([document.createElement('video')], () => asAudioContext(fake.context)),
    ).resolves.toBeNull()
    expect(fake.context.closed).toBe(true)
  })

  describe('a context that cannot start (#596)', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('stops waiting at the bound and falls back to null, even if close never settles either', async () => {
      // A browser with no usable audio output leaves resume() pending
      // forever; unbounded, the export sat at 0% with no message.
      vi.useFakeTimers()
      const fake = fakeAudioContext('suspended')
      fake.context.resume = () => {
        fake.context.resumeCount++
        return new Promise<void>(() => {})
      }
      fake.context.close = () => {
        fake.context.closed = true
        return new Promise<void>(() => {})
      }
      let result: AudioCapture | null | undefined
      void createAudioCapture([document.createElement('video')], () => asAudioContext(fake.context)).then(
        (capture) => {
          result = capture
        },
      )
      await vi.advanceTimersByTimeAsync(AUDIO_START_TIMEOUT_MS - 1)
      expect(result, 'still waiting just short of the bound').toBeUndefined()
      await vi.advanceTimersByTimeAsync(1)
      expect(result).toBeNull()
      expect(fake.context.resumeCount).toBe(1)
      expect(fake.context.closed).toBe(true)
    })

    it('still captures from a context that starts slowly but within the bound, leaving no timer behind', async () => {
      vi.useFakeTimers()
      const fake = fakeAudioContext('suspended')
      fake.context.resume = () =>
        new Promise<void>((resolve) => {
          setTimeout(() => {
            fake.context.state = 'running'
            resolve()
          }, 1000)
        })
      let result: AudioCapture | null | undefined
      void createAudioCapture([document.createElement('video')], () => asAudioContext(fake.context)).then(
        (capture) => {
          result = capture
        },
      )
      // Started at 1 s; the clock is then watched for one window, to see it run (#774).
      await vi.advanceTimersByTimeAsync(1000 + AUDIO_CLOCK_WINDOW_MS)
      expect(result?.track).toBe(fake.track)
      expect(fake.context.closed).toBe(false)
      expect(vi.getTimerCount(), 'the bound is cleared once the context starts').toBe(0)
    })

    it('waits for a running context whose clock stands still, and captures once it moves (#774)', async () => {
      // Chromium playing to a sound server: running at once, its clock still
      // for ~1.5–2 s (#618). Recording through that gave an empty file.
      vi.useFakeTimers()
      const fake = fakeAudioContext('running')
      // As measured: a few render quanta at once, then the clock stands still.
      // A check for "the clock moved" passes on that head start, too early.
      fake.context.clockHeadStart = 0.01
      fake.context.clockStalledUntil = Date.now() + 2000
      let result: AudioCapture | null | undefined
      void createAudioCapture([document.createElement('video')], () => asAudioContext(fake.context)).then(
        (capture) => {
          result = capture
        },
      )
      await vi.advanceTimersByTimeAsync(2000)
      expect(result, 'not captured while the clock stands still').toBeUndefined()
      await vi.advanceTimersByTimeAsync(AUDIO_CLOCK_WINDOW_MS)
      expect(result?.track).toBe(fake.track)
      expect(fake.context.closed).toBe(false)
      expect(vi.getTimerCount(), 'nothing is left polling').toBe(0)
    })

    it('falls back to video only when the clock has not moved by the bound (#774)', async () => {
      vi.useFakeTimers()
      const fake = fakeAudioContext('suspended')
      // resume() settles at 1 s; the clock never moves. The bound counts from
      // the start, not from resume(): one AUDIO_START_TIMEOUT_MS covers both.
      fake.context.resume = () =>
        new Promise<void>((resolve) => {
          setTimeout(() => {
            fake.context.state = 'running'
            resolve()
          }, 1000)
        })
      fake.context.clockStalledUntil = Number.POSITIVE_INFINITY
      let result: AudioCapture | null | undefined
      void createAudioCapture([document.createElement('video')], () => asAudioContext(fake.context)).then(
        (capture) => {
          result = capture
        },
      )
      await vi.advanceTimersByTimeAsync(AUDIO_START_TIMEOUT_MS - 1)
      expect(result, 'still waiting just short of the bound').toBeUndefined()
      await vi.advanceTimersByTimeAsync(AUDIO_CLOCK_WINDOW_MS)
      expect(result).toBeNull()
      expect(fake.context.closed).toBe(true)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('still falls back when resume() rejects inside the bound', async () => {
      const fake = fakeAudioContext('suspended')
      fake.context.resume = () => Promise.reject(new Error('NotAllowedError'))
      await expect(
        createAudioCapture([document.createElement('video')], () => asAudioContext(fake.context)),
      ).resolves.toBeNull()
      expect(fake.context.closed).toBe(true)
    })
  })
})

describe('createAudioCapture with a PCM tap (#269)', () => {
  it('routes the elements through a mix bus that fans out to the destination and the tap', async () => {
    const fake = fakeAudioContext()
    const tapCalls: { context: unknown; mix: unknown }[] = []
    const tap = (context: unknown, mix: unknown) => tapCalls.push({ context, mix })
    const elements = [document.createElement('video'), document.createElement('audio')]
    const capture = await createAudioCapture(
      elements,
      () => asAudioContext(fake.context),
      tap as (context: AudioContext, mix: AudioNode) => void,
    )
    // The recorded track is unchanged — the recorder path never notices the tap.
    expect(capture?.track).toBe(fake.track)
    // One bus: every element feeds it, through its own boost (#692), and
    // it feeds the destination, so the tap hears exactly the mix the
    // recorder would.
    expect(fake.gains).toHaveLength(3)
    const bus = fake.gains[0]
    expect(fake.boostTargets()).toEqual([[bus], [bus]])
    expect(bus.connectedTo).toEqual([fake.streamDestination])
    expect(tapCalls).toEqual([{ context: fake.context, mix: bus }])
  })

  it('awaits a tap that loads first (#926), and takes the video-only fallback when it fails', async () => {
    const order: string[] = []
    const fake = fakeAudioContext()
    const capture = await createAudioCapture([document.createElement('audio')], () => asAudioContext(fake.context), async () => {
      await Promise.resolve()
      order.push('tap ready')
    })
    order.push('capture returned')
    expect(capture?.track).toBe(fake.track)
    expect(order).toEqual(['tap ready', 'capture returned'])

    const failing = fakeAudioContext()
    await expect(
      createAudioCapture([document.createElement('audio')], () => asAudioContext(failing.context), async () => {
        throw new Error('The worklet module failed to load.')
      }),
    ).resolves.toBeNull()
    expect(failing.context.closed).toBe(true)
  })

  it('without a tap there is no bus — only the element\'s own boost (#692)', async () => {
    const fake = fakeAudioContext()
    await createAudioCapture([document.createElement('video')], () => asAudioContext(fake.context))
    expect(fake.gains).toHaveLength(1)
    expect(fake.boostTargets()).toEqual([[fake.streamDestination]])
  })
})

/** A track replay element the sync can drive, recording what happened to it. */
function fakeTrackElement(overrides: Partial<TrackReplayElement> = {}) {
  const element = {
    volume: 1,
    currentTime: 0,
    paused: true,
    playCalls: 0,
    pauseCalls: 0,
    play() {
      element.playCalls++
      element.paused = false
      return Promise.resolve()
    },
    pause() {
      element.pauseCalls++
      element.paused = true
    },
    ...overrides,
  }
  return element
}

// Window [5, 17): offset 5, source [10, 22), trimmed length 12.
const exportTrack = (overrides: Partial<AudioTrack> = {}): AudioTrack => ({
  id: 't1',
  clipId: 'music-1',
  name: 'music.mp3',
  duration: 30,
  url: 'blob:music',
  offset: 5,
  inPoint: 10,
  outPoint: 22,
  ...overrides,
})

describe('syncTrackReplay (#105)', () => {
  it('sets the element volume to the shared gain function at the position', () => {
    // The same numbers gain.test.ts pins for audioTrackGainAt — the export
    // element must carry exactly what that single source of truth computes.
    const track = exportTrack({ volume: 0.5, fadeIn: 2 })
    for (const sequenceTime of [5, 6, 7, 11, 16.5]) {
      const element = fakeTrackElement({ paused: false, currentTime: sequenceTime + 5 })
      syncTrackReplay(track, element, sequenceTime)
      expect(element.volume).toBe(audioTrackGainAt(track, sequenceTime))
    }
  })

  it('carries a Volume above 1 on the element\'s boost, the element itself at 1 (#692)', () => {
    // Volume 2 with a 2 s fade-in: 0.5 into the fade is gain 0.5, the
    // element's alone; past it the gain is 2, split 1 × 2.
    const track = exportTrack({ volume: 2, fadeIn: 2 })
    const element = fakeTrackElement({ paused: false, currentTime: 10.5 })
    const boost = { gain: { value: 1 } }
    attachBoost(element, boost)
    syncTrackReplay(track, element, 5.5)
    expect([element.volume, boost.gain.value]).toEqual([0.5, 1])
    syncTrackReplay(track, element, 11)
    expect([element.volume, boost.gain.value]).toEqual([1, 2])
    // Ducked to a quarter: 0.5 overall, back on the element alone.
    syncTrackReplay(track, element, 11, 0.25)
    expect([element.volume, boost.gain.value]).toEqual([0.5, 1])
  })

  it('starts a paused element at the mapped source time when the window opens', () => {
    const element = fakeTrackElement()
    syncTrackReplay(exportTrack(), element, 6)
    expect(element.playCalls).toBe(1)
    expect(element.paused).toBe(false)
    // Sequence 6 is 1 s into the window; the source starts at inPoint 10.
    expect(element.currentTime).toBe(11)
  })

  it('leaves a playing element on its own clock within the drift tolerance', () => {
    const element = fakeTrackElement({ paused: false, currentTime: 11 + AUDIO_DRIFT_EPSILON / 2 })
    syncTrackReplay(exportTrack(), element, 6)
    expect(element.playCalls).toBe(0)
    expect(element.currentTime).toBe(11 + AUDIO_DRIFT_EPSILON / 2)
  })

  it('snaps a drifted playing element back to the export clock', () => {
    const element = fakeTrackElement({ paused: false, currentTime: 13 })
    syncTrackReplay(exportTrack(), element, 6)
    expect(element.currentTime).toBe(11)
  })

  it('pauses the element when the clock leaves the window, silenced', () => {
    const element = fakeTrackElement({ paused: false, currentTime: 21.9 })
    syncTrackReplay(exportTrack(), element, 17)
    expect(element.pauseCalls).toBe(1)
    expect(element.paused).toBe(true)
    expect(element.volume).toBe(0)
  })

  it('leaves an element that ended a moment before its window does, not restarting it (#1335)', () => {
    // The source [10, 22) played to its end with the clock still 10 ms
    // inside the window. play() on an ended element restarts it from 0, so
    // the export would carry the source's opening after its end.
    const element = fakeTrackElement({ currentTime: 22, ended: true })
    syncTrackReplay(exportTrack(), element, 16.99)
    expect(element.playCalls).toBe(0)
    expect(element.currentTime).toBe(22)
    expect(element.paused).toBe(true)
  })

  it('still seeks and plays an ended element due somewhere else in its window (#1335)', () => {
    const element = fakeTrackElement({ currentTime: 22, ended: true })
    syncTrackReplay(exportTrack(), element, 6)
    expect(element.playCalls).toBe(1)
    expect(element.currentTime).toBe(11)
  })

  it('holds a not-yet-started track paused and cued at its in-point', () => {
    const element = fakeTrackElement({ currentTime: 3 })
    syncTrackReplay(exportTrack(), element, 1)
    expect(element.playCalls).toBe(0)
    expect(element.paused).toBe(true)
    expect(element.currentTime).toBe(10)
    expect(element.volume).toBe(0)
  })

  it('renders a fade as a ramp across successive clock positions', () => {
    const track = exportTrack({ fadeIn: 2, fadeOut: 2 })
    const element = fakeTrackElement()
    const volumes: number[] = []
    for (const sequenceTime of [5, 6, 7, 15, 16]) {
      syncTrackReplay(track, element, sequenceTime)
      volumes.push(element.volume)
    }
    expect(volumes).toEqual([0, 0.5, 1, 1, 0.5])
    expect(element.playCalls).toBe(1)
  })

  it('multiplies the passed duck factor into the recorded volume (#241)', () => {
    // The export loop passes trackDuckFactorAt per frame; the recorded
    // element must carry gain × duck — the same product the preview sets —
    // so the two mixes duck identically.
    const music = exportTrack({ volume: 0.5 })
    const element = fakeTrackElement({ paused: false, currentTime: 11 })
    syncTrackReplay(music, element, 6, 0.25)
    expect(element.volume).toBe(0.5 * 0.25)
    // The default factor is 1 — no ducking, the pre-#241 behavior exactly.
    syncTrackReplay(music, element, 6)
    expect(element.volume).toBe(0.5)
  })

  it('the export duck curve is the shared rule, duck-enabled tracks exempt (#241)', () => {
    // Pin the exact per-frame product the export loop computes against the
    // shared rule the preview multiplies with — identical by construction,
    // sampled here across the window edges and inside it.
    const voice = exportTrack({ id: 'voice', duck: true, duckLevel: 0.4, offset: 6, inPoint: 0, outPoint: 6 })
    const music = exportTrack({ id: 'music' })
    const state: TimelineState = { entries: [], transitions: [], zooms: [], audioTracks: [voice, music] }
    const windows = duckWindows(state)
    for (const sequenceTime of [5.5, 5.875, 6, 9, 12, 12.125, 12.25, 13]) {
      const element = fakeTrackElement({ paused: false, currentTime: sequenceTime + 5 })
      syncTrackReplay(music, element, sequenceTime, trackDuckFactorAt(music, windows, sequenceTime))
      expect(element.volume).toBe(
        audioTrackGainAt(music, sequenceTime) * trackDuckFactorAt(music, windows, sequenceTime),
      )
      const voiceElement = fakeTrackElement({ paused: false, currentTime: sequenceTime })
      syncTrackReplay(voice, voiceElement, sequenceTime, trackDuckFactorAt(voice, windows, sequenceTime))
      // The ducking voice itself is never ducked.
      expect(voiceElement.volume).toBe(audioTrackGainAt(voice, sequenceTime))
    }
  })
})

// Time-remap replay schedule (#144): the pure driver the export loop feeds
// its element clock into every frame. The mapping maths itself is pinned in
// remap.test.ts; these pin the schedule — what the element is told to do,
// and which output time each frame represents, across segment boundaries
// and pause plateaus.
const speedEffect = (start: number, end: number, factor: number): RemapEffect => ({
  id: `s${start}`,
  entryId: 'e1',
  kind: 'speed',
  start,
  end,
  factor,
})
const pauseEffect = (at: number, hold: number, id = `p${at}`): RemapEffect => ({
  id,
  entryId: 'e1',
  kind: 'pause',
  at,
  hold,
})
const DT = 1 / 30

describe('initialRemapReplay (#144)', () => {
  it('starts an effect-free entry playing from the top at rate 1', () => {
    expect(initialRemapReplay(10, [], 0)).toEqual({
      state: { hold: null, lastRelSource: 0 },
      relSource: 0,
      rate: 1,
    })
  })

  it('starts inside a segment at its factor (a transition handover landing)', () => {
    const start = initialRemapReplay(10, [speedEffect(0, 4, 0.5)], 3)
    expect(start.relSource).toBeCloseTo(1.5, 10)
    expect(start.rate).toBe(0.5)
    expect(start.state.hold).toBeNull()
  })

  it('starts inside a pause plateau frozen, with the remaining hold pending', () => {
    // Plateau [1, 3] (pause at source 1 holding 2): landing 1.5 output
    // seconds in leaves 1.5 s of hold.
    const start = initialRemapReplay(10, [pauseEffect(1, 2)], 1.5)
    expect(start.relSource).toBe(1)
    expect(start.rate).toBe(0)
    expect(start.state).toEqual({
      hold: { at: 1, outputEnd: 3, outputNow: 1.5 },
      lastRelSource: 1,
    })
  })

  it('starts an entry that opens on a pause frozen on its first frame', () => {
    const start = initialRemapReplay(10, [pauseEffect(0, 2)], 0)
    expect(start.state.hold).toEqual({ at: 0, outputEnd: 2, outputNow: 0 })
    expect(start.relSource).toBe(0)
  })
})

describe('advanceRemapReplay (#144)', () => {
  it('is the identity for an entry without effects', () => {
    const frame = advanceRemapReplay(10, [], { hold: null, lastRelSource: 0 }, 3.2, false, DT)
    expect(frame.outputInto).toBe(3.2)
    expect(frame.action).toEqual({ kind: 'play', rate: 1 })
    const done = advanceRemapReplay(10, [], frame.state, 10 - OUT_POINT_EPSILON / 2, false, DT)
    expect(done.action).toEqual({ kind: 'finished' })
  })

  it('ends an entry earlier when asked to, with the Pause at its very end held first (#1562)', () => {
    const start = { hold: null, lastRelSource: 0 }
    expect(advanceRemapReplay(10, [], start, 9.95, false, DT).action.kind).toBe('play')
    expect(advanceRemapReplay(10, [], start, 9.95, false, DT, 0.06).action.kind).toBe('finished')
    expect(advanceRemapReplay(10, [pauseEffect(10, 1)], start, 9.95, false, DT, 0.06).action).toEqual({ kind: 'freeze', relSource: 10 })
  })

  it('drives the segment factor as the rate and stretches the output', () => {
    const effects = [speedEffect(2, 4, 0.5)]
    // Source 3 is mid-segment: output 2 + (3−2)/0.5 = 4, at half speed.
    let frame = advanceRemapReplay(10, effects, { hold: null, lastRelSource: 0 }, 3, false, DT)
    expect(frame.action).toEqual({ kind: 'play', rate: 0.5 })
    expect(frame.outputInto).toBeCloseTo(4, 10)
    // Source 5 has left the segment: back to rate 1, output 6 + 1 = 7.
    frame = advanceRemapReplay(10, effects, frame.state, 5, false, DT)
    expect(frame.action).toEqual({ kind: 'play', rate: 1 })
    expect(frame.outputInto).toBeCloseTo(7, 10)
  })

  it('freezes on a crossed pause instant and advances the hold on wall time', () => {
    const effects = [pauseEffect(6, 3)]
    // The element clock crossed source 6 between frames: freeze on 6 exactly,
    // snapping the output position to the plateau's start.
    let frame = advanceRemapReplay(10, effects, { hold: null, lastRelSource: 5.9 }, 6.01, false, DT)
    expect(frame.action).toEqual({ kind: 'freeze', relSource: 6 })
    expect(frame.outputInto).toBe(6)
    // Wall time advances the output position while the element stays frozen.
    frame = advanceRemapReplay(10, effects, frame.state, 6, false, 1)
    expect(frame.action).toEqual({ kind: 'freeze', relSource: 6 })
    expect(frame.outputInto).toBe(7)
    frame = advanceRemapReplay(10, effects, frame.state, 6, false, 1)
    expect(frame.outputInto).toBe(8)
    // The plateau ends: resume playing from the instant at the ambient rate,
    // with the output position landing exactly on the plateau's end.
    frame = advanceRemapReplay(10, effects, frame.state, 6, false, 1.5)
    expect(frame.action).toEqual({ kind: 'resume', rate: 1 })
    expect(frame.outputInto).toBe(9)
    // Play continues, mapped past the plateau; the pause does not re-trigger.
    frame = advanceRemapReplay(10, effects, frame.state, 6.2, false, DT)
    expect(frame.action).toEqual({ kind: 'play', rate: 1 })
    expect(frame.outputInto).toBeCloseTo(9.2, 10)
  })

  it('holds a pause once, wherever the clip starts, while its element has yet to move on (#1489)', () => {
    // `(1.2 + 0.2) - 1.2` is under 0.2: such a pause was held for ever.
    const wrong: string[] = []
    for (let tenths = 1; tenths <= 50; tenths++) {
      for (let pauseTenths = 1; pauseTenths <= 25; pauseTenths++) {
        const inPoint = tenths / 10
        const at = pauseTenths / 10
        const effects = [pauseEffect(at, 0.5)]
        let state: RemapReplayState = { hold: null, lastRelSource: 0 }
        let clock = inPoint
        let standing = 0
        let holds = 0
        let output = 0
        for (let tick = 0; tick < 400; tick++) {
          const frame = advanceRemapReplay(3, effects, state, clock - inPoint, false, DT)
          if (frame.action.kind === 'freeze') {
            if (state.hold === null) holds++
            clock = inPoint + frame.action.relSource
          }
          // Two frames pass before the element's clock moves.
          else if (frame.action.kind === 'resume') standing = 2
          else if (standing > 0) standing--
          else clock += DT
          state = frame.state
          if (frame.outputInto < output - 1e-9) wrong.push(`${inPoint}+${at}: back from ${output} to ${frame.outputInto}`)
          output = frame.outputInto
          if (frame.action.kind === 'finished') break
        }
        if (holds !== 1 || output < 3.4) wrong.push(`${inPoint}+${at}: held ${holds} times, ended at ${output}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('stands at the end of a pause that was held, until the clock moves (#1489)', () => {
    const effects = [pauseEffect(2, 1, 'p1'), pauseEffect(2, 0.5, 'p2')]
    const held: RemapReplayState = { hold: null, lastRelSource: 2 }
    expect(advanceRemapReplay(10, effects, held, 2, false, DT).outputInto).toBe(3.5)
    expect(advanceRemapReplay(10, effects, held, 2.1, false, DT).outputInto).toBeCloseTo(3.6, 9)
    // A clock that went back by more than rounding is somewhere else.
    expect(advanceRemapReplay(10, effects, held, 1.5, false, DT).outputInto).toBeCloseTo(1.5, 9)
  })

  it('resumes at the factor in force at the frozen instant', () => {
    // A pause at the start of a 2× segment: the hold ends into the segment.
    const effects = [pauseEffect(2, 1), speedEffect(2, 4, 2)]
    let frame = advanceRemapReplay(10, effects, { hold: null, lastRelSource: 1.9 }, 2.01, false, DT)
    expect(frame.action).toEqual({ kind: 'freeze', relSource: 2 })
    frame = advanceRemapReplay(10, effects, frame.state, 2, false, 1.2)
    expect(frame.action).toEqual({ kind: 'resume', rate: 2 })
  })

  it('holds an end-of-entry pause after the source is consumed, then finishes', () => {
    const effects = [pauseEffect(10, 2)]
    // The element clock stops just short of the out-point: the pause is
    // reached through the source being consumed.
    let frame = advanceRemapReplay(
      10,
      effects,
      { hold: null, lastRelSource: 9.9 },
      10 - OUT_POINT_EPSILON / 2,
      false,
      DT,
    )
    expect(frame.action).toEqual({ kind: 'freeze', relSource: 10 })
    expect(frame.outputInto).toBe(10)
    frame = advanceRemapReplay(10, effects, frame.state, 10, false, 1)
    expect(frame.action).toEqual({ kind: 'freeze', relSource: 10 })
    // The hold ends with nothing left to play: the entry is finished.
    frame = advanceRemapReplay(10, effects, frame.state, 10, false, 1.2)
    expect(frame.action).toEqual({ kind: 'finished' })
    expect(frame.outputInto).toBe(12)
  })

  it('chains two pauses at one instant into their combined hold', () => {
    // The model counts both holds (#153); the export must render them
    // back-to-back rather than skipping the second.
    const effects = [pauseEffect(0, 1, 'p1'), pauseEffect(0, 1, 'p2')]
    let state: RemapReplayState = initialRemapReplay(4, effects, 0).state
    expect(state.hold).toEqual({ at: 0, outputEnd: 1, outputNow: 0 })
    // The first plateau ends — and the second begins immediately, still
    // frozen on the same instant, output continuing without a jump.
    let frame = advanceRemapReplay(4, effects, state, 0, false, 1.2)
    expect(frame.action).toEqual({ kind: 'freeze', relSource: 0 })
    expect(frame.outputInto).toBe(1)
    expect(frame.state.hold).toEqual({ at: 0, outputEnd: 2, outputNow: 1 })
    // The second plateau ends into normal playback.
    frame = advanceRemapReplay(4, effects, frame.state, 0, false, 1.1)
    expect(frame.action).toEqual({ kind: 'resume', rate: 1 })
    expect(frame.outputInto).toBe(2)
  })

  it('finishes without resuming when the element has ended', () => {
    const frame = advanceRemapReplay(10, [], { hold: null, lastRelSource: 7 }, 7.5, true, DT)
    expect(frame.action).toEqual({ kind: 'finished' })
  })

  it('replays a whole schedule with every frame on the mapped source time', () => {
    // Trimmed 4 s: [0,2]@0.5 → output [0,4]; 1:1 [2,3] → [4,5]; pause at 3
    // for 1 → plateau [5,6]; 1:1 [3,4] → [6,7]. Simulate a perfect element
    // (clock advances at exactly the driven rate) and check every frame's
    // (output, source) pair against the mapping — the output-frame →
    // source-time schedule across segment boundaries and plateaus.
    const effects = [speedEffect(0, 2, 0.5), pauseEffect(3, 1)]
    const trimmed = 4
    const start = initialRemapReplay(trimmed, effects, 0)
    let state = start.state
    let rel = start.relSource
    let rate = start.rate
    let playing = state.hold === null
    let finished = false
    const samples: { output: number; source: number }[] = []
    for (let i = 0; i < 1000 && !finished; i++) {
      if (playing) rel += rate * DT
      const frame = advanceRemapReplay(trimmed, effects, state, rel, false, DT)
      state = frame.state
      if (frame.action.kind === 'finished') {
        finished = true
        break
      }
      if (frame.action.kind === 'freeze') {
        playing = false
        rel = frame.action.relSource
      } else {
        playing = true
        rate = frame.action.rate
      }
      samples.push({ output: frame.outputInto, source: rel })
    }
    expect(finished).toBe(true)
    // ~7 s of remapped output at 30 fps.
    expect(samples.length).toBeGreaterThan(6.5 * 30)
    for (const sample of samples) {
      expect(sample.source).toBeCloseTo(sourceTimeAtOutput(trimmed, effects, sample.output), 8)
    }
    // The published output advances monotonically — the sequence clock (and
    // with it the audio-track sync) never jumps backwards.
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i].output).toBeGreaterThanOrEqual(samples[i - 1].output)
    }
  })
})

// The per-layer transition alphas live in transitionRender.ts (shared with
// the preview) and are tested in transitionRender.test.ts.

describe('fitRect', () => {
  it('fills the target when aspect ratios match', () => {
    expect(fitRect(320, 180, 640, 360)).toEqual({ x: 0, y: 0, width: 640, height: 360 })
  })

  it('letterboxes a wider source (bars above and below)', () => {
    expect(fitRect(200, 50, 100, 100)).toEqual({ x: 0, y: 37.5, width: 100, height: 25 })
  })

  it('pillarboxes a taller source (bars at the sides)', () => {
    expect(fitRect(50, 200, 100, 100)).toEqual({ x: 37.5, y: 0, width: 25, height: 100 })
  })

  it('never upscales asymmetrically: output keeps the source aspect ratio', () => {
    const rect = fitRect(320, 180, 1000, 1000)
    expect(rect.width / rect.height).toBeCloseTo(320 / 180, 10)
  })

  it('falls back to the full target for degenerate source dimensions', () => {
    expect(fitRect(0, 0, 640, 360)).toEqual({ x: 0, y: 0, width: 640, height: 360 })
  })
})

describe('withFilterFunctions (#871)', () => {
  // The filter string a draw onto the card carries: the context's own
  // (colour adjustments, or none), then the look's functions sized by the
  // card. The preview's pixelate canvas (#871, step 3b(ii)) builds its
  // scratch's filter with it, as the export's pixelate scratch does.
  const card = { y: 0, width: 1920, height: 1080 }

  it('leaves the previous filter alone when the look writes no function', () => {
    expect(withFilterFunctions('none', [], card)).toBe('none')
    expect(withFilterFunctions('brightness(1.2)', [], card)).toBe('brightness(1.2)')
    // Pixelate is drawn by downscaling, so it writes nothing either.
    expect(withFilterFunctions('none', [{ kind: 'pixelate', block: 15 / 1920 }], card)).toBe('none')
  })

  it("replaces none, and appends after a colour adjustment, sizing a blur by the card's width", () => {
    const blur = [{ kind: 'blur', radius: 0.01 }] as const
    expect(withFilterFunctions('none', blur, card)).toBe('blur(19.2px)')
    expect(withFilterFunctions('', blur, card)).toBe('blur(19.2px)')
    expect(withFilterFunctions('brightness(1.2)', blur, card)).toBe('brightness(1.2) blur(19.2px)')
    expect(withFilterFunctions('none', blur, { ...card, width: 128 })).toBe('blur(1.28px)')
  })

  it("keeps the look's other functions beside a pixelate, in order", () => {
    expect(
      withFilterFunctions(
        'none',
        [
          { kind: 'sepia', amount: 0.5 },
          { kind: 'pixelate', block: 0.01 },
          { kind: 'brightness', amount: 0.5 },
        ],
        card,
      ),
    ).toBe('sepia(0.5) brightness(0.5)')
  })
})

describe('zoomRect', () => {
  // The visible region — the frame divided by scale, centred on the zoom's
  // centre — must land exactly on the frame edges (#65): here a 2× zoom into
  // (0.25, 0.5) of a 640×360 frame has visible region (0, 90, 320, 180).
  it('maps the visible region onto the full frame', () => {
    const zoom = { scale: 2, centerX: 0.25, centerY: 0.5 }
    expect(zoomRect({ x: 0, y: 90, width: 320, height: 180 }, zoom, 640, 360)).toEqual({
      x: 0,
      y: 0,
      width: 640,
      height: 360,
    })
  })

  it('is the identity at scale 1 centred mid-frame', () => {
    const rect = { x: 80, y: 45, width: 480, height: 270 }
    expect(zoomRect(rect, { scale: 1, centerX: 0.5, centerY: 0.5 }, 640, 360)).toEqual(rect)
  })

  it('scales both axes by the same factor, preserving the aspect ratio', () => {
    for (const scale of [1.5, 2, 3.25]) {
      const rect = zoomRect(
        { x: 40, y: 30, width: 320, height: 180 },
        { scale, centerX: 0.4, centerY: 0.6 },
        640,
        360,
      )
      expect(rect.width).toBeCloseTo(320 * scale, 10)
      expect(rect.height).toBeCloseTo(180 * scale, 10)
      expect(rect.width / rect.height).toBeCloseTo(320 / 180, 10)
    }
  })

  // The reducer clamps the centre so the visible region stays inside the
  // frame; under any such centre the mapped frame covers the whole frame, so
  // no area beyond a frame edge is ever pulled into view.
  it('maps the full frame to a superset of the frame for any clamped centre', () => {
    for (const scale of [1.5, 2, 4]) {
      const half = 1 / (2 * scale)
      for (const centerX of [half, 0.5, 1 - half]) {
        for (const centerY of [half, 0.5, 1 - half]) {
          const frame = zoomRect(
            { x: 0, y: 0, width: 640, height: 360 },
            { scale, centerX, centerY },
            640,
            360,
          )
          // Sub-picopixel float noise at the exact clamp bound is invisible
          // on a canvas; assert coverage within a billionth of a pixel.
          expect(frame.x).toBeLessThanOrEqual(1e-9)
          expect(frame.y).toBeLessThanOrEqual(1e-9)
          expect(frame.x + frame.width).toBeGreaterThanOrEqual(640 - 1e-9)
          expect(frame.y + frame.height).toBeGreaterThanOrEqual(360 - 1e-9)
        }
      }
    }
  })
})

// The export-side rendering of text overlays (#142). The canvas draw itself
// runs only in a real browser (e2e/export-text.spec.ts); these tests pin the
// per-frame draw decisions — which overlays are active at a sequence time,
// and the position, font string, and size each resolves to for a given
// canvas resolution.
describe('textDraw (#142)', () => {
  const overlay: TextOverlay = {
    id: 't1',
    content: 'Title',
    offset: 2,
    duration: 3,
    x: 0.25,
    y: 0.75,
    font: 'sans',
    size: 0.1,
    color: '#00ff88',
    bold: false,
    italic: false,
  }

  it('resolves size against the frame height only, matching the preview', () => {
    // 0.1 of a 360-high frame is 36px — the width must play no part, exactly
    // as the preview's cqh sizing ignores the stage width.
    expect(textDraw(overlay, 640, 360, 3).font).toBe('400 36px Arial, Helvetica, sans-serif')
    expect(textDraw(overlay, 9999, 360, 3).font).toBe('400 36px Arial, Helvetica, sans-serif')
  })

  it('spells style and weight into the font string', () => {
    const stack = textFontStack('sans')
    expect(textDraw({ ...overlay, bold: true }, 640, 360, 3).font).toBe(`700 36px ${stack}`)
    expect(textDraw({ ...overlay, italic: true }, 640, 360, 3).font).toBe(`italic 400 36px ${stack}`)
    expect(textDraw({ ...overlay, bold: true, italic: true }, 640, 360, 3).font).toBe(
      `italic 700 36px ${stack}`,
    )
  })

  it('uses the curated stack for every font id — the same stacks the preview uses', () => {
    for (const font of ['sans', 'serif', 'mono', 'display'] as const) {
      expect(textDraw({ ...overlay, font }, 640, 360, 3).font).toContain(textFontStack(font))
    }
  })

  it('centres a single line on the fractional position in pixels', () => {
    const draw = textDraw(overlay, 640, 360, 3)
    expect(draw.x).toBe(0.25 * 640)
    expect(draw.firstLineY).toBe(0.75 * 360)
    expect(draw.lines).toEqual(['Title'])
    expect(draw.color).toBe('#00ff88')
  })

  it('draws an entrance from textMotionAt: lower for Slide up, about the same centre for Pop (#1422)', () => {
    const two = { ...overlay, content: 'a\nb', y: 0.5 }
    const sliding = textDraw({ ...two, entrance: { kind: 'slide-up', duration: 2 } }, 640, 360, 3)
    const still = textDraw(two, 640, 360, 3)
    // Halfway, a quarter of the 36 px type size is left to rise.
    expect(sliding.firstLineY - still.firstLineY).toBeCloseTo(9, 10)
    expect(sliding.font).toBe(still.font)
    expect(sliding.opacity).toBeCloseTo(0.5, 10)

    const popping = textDraw({ ...two, entrance: { kind: 'pop', duration: 2 } }, 640, 360, 2.2)
    const scale = popping.lineHeight / still.lineHeight
    expect(scale).toBeLessThan(0.65)
    expect(popping.firstLineY + popping.lineHeight / 2).toBeCloseTo(180, 10)
    expect(Number(/([\d.]+)px/.exec(popping.font)![1])).toBeCloseTo(36 * scale, 6)
    // Typed: the lines as far as they go, each keeping its place in `lines` (#1423).
    const typing = textDraw({ ...two, entrance: { kind: 'typewriter', duration: 2 } }, 640, 360, 2.5)
    expect(typing).toEqual({ ...still, typedLines: ['a'] })
    // An exit is drawn from the same function (#1424), here half a second from the end.
    const leaving = textDraw({ ...two, exit: { kind: 'typewriter', duration: 2 } }, 640, 360, two.offset + two.duration - 0.5)
    expect(leaving).toEqual({ ...still, typedLines: ['a'] })
    // Once it is over, the draw is the plain text's.
    expect(textDraw({ ...two, entrance: { kind: 'pop', duration: 2 } }, 640, 360, 4)).toEqual(still)
  })

  it('splits multi-line content on newlines and centres the block vertically', () => {
    const draw = textDraw({ ...overlay, content: 'a\nb\nc', y: 0.5 }, 640, 360, 3)
    expect(draw.lines).toEqual(['a', 'b', 'c'])
    // 36px type, line step 1.2 × 36 = 43.2px; three lines centre the middle
    // line on y, so the first line sits one full step above it.
    expect(draw.lineHeight).toBeCloseTo(36 * TEXT_LINE_HEIGHT, 10)
    expect(draw.firstLineY).toBeCloseTo(180 - 43.2, 10)
    // The last line's centre mirrors the first about the block centre.
    expect(draw.firstLineY + 2 * draw.lineHeight).toBeCloseTo(180 + 43.2, 10)
  })

  it('is resolution-independent: doubling the frame doubles every pixel value', () => {
    const base = textDraw({ ...overlay, content: 'a\nb' }, 640, 360, 3)
    const doubled = textDraw({ ...overlay, content: 'a\nb' }, 1280, 720, 3)
    expect(doubled.x).toBeCloseTo(base.x * 2, 10)
    expect(doubled.firstLineY).toBeCloseTo(base.firstLineY * 2, 10)
    expect(doubled.lineHeight).toBeCloseTo(base.lineHeight * 2, 10)
    expect(doubled.font).toBe(base.font.replace('36px', '72px'))
  })

  it('carries the fade envelope at the instant as the draw opacity (#177)', () => {
    // The overlay covers [2, 5); a 2s fade-in puts opacity at 0.5 one second
    // in — the very value the preview would set as CSS opacity there.
    const fading = { ...overlay, fadeIn: 2 }
    expect(textDraw(fading, 640, 360, 3).opacity).toBeCloseTo(0.5, 10)
    expect(textDraw(fading, 640, 360, 4.5).opacity).toBe(1)
    expect(textDraw(overlay, 640, 360, 3).opacity).toBe(1)
  })
})

describe('drawTextLines, while the text is typed (#1423)', () => {
  /** A canvas whose letters are 10 wide, and what is asked of it, in order. */
  const recorded = () => {
    const calls: unknown[][] = []
    const context = {
      font: '',
      fillStyle: '',
      textAlign: '' as CanvasTextAlign,
      textBaseline: '' as CanvasTextBaseline,
      measureText: (part: string) =>
        ({ width: part.length * 10, fontBoundingBoxAscent: 0, fontBoundingBoxDescent: 0 }) as TextMetrics,
      fillText: (part: string, x: number, y: number) => calls.push([part, x, y, context.textAlign]),
      save: () => calls.push(['save']),
      restore: () => calls.push(['restore']),
      beginPath: () => calls.push(['beginPath']),
      rect: (...box: number[]) => calls.push(['rect', ...box]),
      clip: () => calls.push(['clip']),
    }
    return { context, calls }
  }
  const text = { lines: ['ab', 'cdef', 'gh'], font: '', color: '#ffffff', x: 100, firstLineY: 50, lineHeight: 40, opacity: 1 }

  it('draws the whole lines as ever, the one being typed from where it starts, and none after it', () => {
    const { context, calls } = recorded()
    drawTextLines(context, { ...text, typedLines: ['ab', 'cd'] })
    // "cdef" is 40 wide, so centred on 100 it starts at 80.
    expect(calls).toEqual([
      ['ab', 100, 50, 'center'],
      ['cd', 80, 90, 'left'],
    ])
  })

  it('draws a line with letters written right to left whole, cut to where its typed part stands (#1443)', () => {
    const { context, calls } = recorded()
    const line = '\u05d0\u05d1 2'
    drawTextLines(context, { ...text, lines: [line, 'gh'], typedLines: [line.slice(0, 2)] }, (whole, typed) => {
      expect([whole, typed]).toEqual([line, line.slice(0, 2)])
      return [[0.5, 1]]
    })
    // 40 wide, centred on 100: its right half is 100 to 120.
    expect(calls).toEqual([
      ['save'],
      ['beginPath'],
      ['rect', 100, -30, 20, 160],
      ['clip'],
      [line, 100, 50, 'center'],
      ['restore'],
    ])
  })
})

describe('drawTextLines (#1437)', () => {
  /** A canvas that records each line's height and the baseline it was drawn on. */
  const drawn = (box: Partial<TextMetrics>) => {
    const calls: [line: string, y: number, baseline: string][] = []
    const context = {
      font: '',
      fillStyle: '',
      textAlign: '' as CanvasTextAlign,
      textBaseline: '' as CanvasTextBaseline,
      // As a browser does, from the baseline in force: another one gives another box.
      measureText: () => (context.textBaseline === 'alphabetic' ? box : {}) as TextMetrics,
      fillText: (line: string, _x: number, y: number) => calls.push([line, y, context.textBaseline]),
      // Only a line part-way through being typed is cut (#1443).
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      rect: () => {},
      clip: () => {},
    }
    drawTextLines(context, {
      lines: ['a', 'b'],
      font: '400 40px Arial',
      color: '#ffffff',
      x: 100,
      firstLineY: 156,
      lineHeight: 48,
      opacity: 1,
    })
    return calls
  }

  it("puts the baseline where a line box centred on the line does: half the ascent's lead over the descent below", () => {
    expect(drawn({ fontBoundingBoxAscent: 36, fontBoundingBoxDescent: 8 })).toEqual([
      ['a', 170, 'alphabetic'],
      ['b', 218, 'alphabetic'],
    ])
  })

  it("draws on the em square's middle where the canvas does not report the font's box", () => {
    expect(drawn({})).toEqual([
      ['a', 156, 'middle'],
      ['b', 204, 'middle'],
    ])
  })
})

describe('activeTextDraws (#142)', () => {
  const overlay = (id: string, offset: number, duration: number): TextOverlay => ({
    id,
    content: id,
    offset,
    duration,
    x: 0.5,
    y: 0.5,
    font: 'sans',
    size: 0.1,
    color: '#ffffff',
    bold: false,
    italic: false,
  })
  const entries = [
    {
      id: 'e1',
      clipId: 'c1',
      name: 'clip.webm',
      duration: 10,
      url: 'blob:clip',
      inPoint: 0,
      outPoint: 10,
    },
  ]

  it('selects exactly the overlays whose half-open window covers the time', () => {
    const timeline = { entries, texts: [overlay('early', 0, 2), overlay('late', 5, 3)] }
    expect(activeTextDraws(timeline, 1, 640, 360).map((draw) => draw.lines)).toEqual([['early']])
    // At an overlay's end instant it has just disappeared (half-open, #139).
    expect(activeTextDraws(timeline, 2, 640, 360)).toEqual([])
    expect(activeTextDraws(timeline, 5, 640, 360).map((draw) => draw.lines)).toEqual([['late']])
    expect(activeTextDraws(timeline, 9, 640, 360)).toEqual([])
  })

  it('keeps add order for simultaneous overlays — the stacking order', () => {
    const timeline = { entries, texts: [overlay('under', 0, 10), overlay('over', 0, 10)] }
    expect(activeTextDraws(timeline, 5, 640, 360).map((draw) => draw.lines)).toEqual([
      ['under'],
      ['over'],
    ])
  })

  it('is empty for a text-free timeline, pre-#139 states included', () => {
    expect(activeTextDraws({ entries }, 1, 640, 360)).toEqual([])
  })
})

// The export-side compositing of overlay video layers (#146). The canvas
// drawImage itself runs only in a real browser (e2e/export-overlay.spec.ts);
// these tests pin the per-frame decisions — which overlays cover a sequence
// time, the destination rectangle each resolves to for a given canvas size,
// and how each replay element is driven along the export clock.

// Window [2, 8): offset 2, trim [1, 7) of a 10 s clip.
const exportOverlay = (overrides: Partial<VideoOverlay> = {}): VideoOverlay => ({
  id: 'v1',
  clipId: 'cam-1',
  name: 'cam.webm',
  duration: 10,
  url: 'blob:cam',
  offset: 2,
  inPoint: 1,
  outPoint: 7,
  x: 0.62,
  y: 0.62,
  width: 0.35,
  height: 0.35,
  ...overrides,
})

describe('overlayDestRect (#146)', () => {
  it('fills the placement rectangle when the clip aspect matches it', () => {
    // A 0.35 × 0.35 rect of a 16:9 frame is itself 16:9, so a 16:9 clip
    // fills it exactly — the same fractions the preview's stage resolves.
    const dest = overlayDestRect(exportOverlay(), 320, 180, 640, 360)
    expect(dest).toEqual({ x: 0.62 * 640, y: 0.62 * 360, width: 0.35 * 640, height: 0.35 * 360 })
  })

  it('letterboxes a wider clip within the rectangle, gutters split evenly', () => {
    const overlay = exportOverlay({ x: 0, y: 0, width: 0.5, height: 0.5 })
    // Rect 320×180; a 32:9 source scales to 320×90, centred vertically.
    const dest = overlayDestRect(overlay, 320, 90, 640, 360)
    expect(dest).toEqual({ x: 0, y: 45, width: 320, height: 90 })
  })

  it('pillarboxes a taller clip within the rectangle', () => {
    const overlay = exportOverlay({ x: 0.5, y: 0, width: 0.5, height: 0.5 })
    // Rect 320×180 at left edge 320; a 9:16 source scales to 101.25×180.
    const dest = overlayDestRect(overlay, 90, 160, 640, 360)
    expect(dest.height).toBe(180)
    expect(dest.width).toBeCloseTo(101.25, 10)
    expect(dest.x).toBeCloseTo(320 + (320 - 101.25) / 2, 10)
    expect(dest.y).toBe(0)
  })

  it('is resolution-independent: doubling the frame doubles every pixel value', () => {
    const base = overlayDestRect(exportOverlay(), 320, 90, 640, 360)
    const doubled = overlayDestRect(exportOverlay(), 320, 90, 1280, 720)
    expect(doubled.x).toBeCloseTo(base.x * 2, 10)
    expect(doubled.y).toBeCloseTo(base.y * 2, 10)
    expect(doubled.width).toBeCloseTo(base.width * 2, 10)
    expect(doubled.height).toBeCloseTo(base.height * 2, 10)
  })

  it('fills the whole rectangle for a source with no dimensions yet', () => {
    // fitRect's degenerate rule: no intrinsic size, no letterboxing to do.
    const overlay = exportOverlay({ x: 0.1, y: 0.2, width: 0.5, height: 0.25 })
    const dest = overlayDestRect(overlay, 0, 0, 640, 360)
    expect(dest).toEqual({ x: 64, y: 72, width: 320, height: 90 })
  })
})

describe('overlayPictureRect (#791)', () => {
  const placed = { x: 0.5, y: 0.5, width: 0.25, height: 0.25 }

  it('is the placed rectangle when the picture fills it', () => {
    // A 16:9 source in a 16:9-shaped box on a 640×360 frame.
    expect(overlayPictureRect(placed, 320, 180, 640, 360)).toEqual({
      x: 320,
      y: 180,
      width: 160,
      height: 90,
    })
  })

  it('narrows with a crop: the kept region letterboxes inside the box', () => {
    // Half the width cropped away: 160×180 kept, fitted as 80×90 in 160×90.
    const crop = { left: 0.25, right: 0.25, top: 0, bottom: 0 }
    expect(overlayPictureRect({ ...placed, crop }, 320, 180, 640, 360)).toEqual({
      x: 360,
      y: 180,
      width: 80,
      height: 90,
    })
  })

  it('crops before it orients, as the picture draw does', () => {
    // 320×90 kept (bottom half cropped), turned a quarter: 90×320 in 160×90.
    const rect = overlayPictureRect(
      { ...placed, crop: { left: 0, right: 0, top: 0, bottom: 0.5 }, orientation: { rotation: 90 } },
      320,
      180,
      640,
      360,
    )
    expect(rect.height).toBeCloseTo(90)
    expect(rect.width).toBeCloseTo((90 * 90) / 320)
    expect(rect.x + rect.width / 2).toBeCloseTo(400)
  })
})

describe('activeVideoOverlays (#146)', () => {
  const entries = [
    {
      id: 'e1',
      clipId: 'c1',
      name: 'clip.webm',
      duration: 10,
      url: 'blob:clip',
      inPoint: 0,
      outPoint: 10,
    },
  ]

  it('selects exactly the overlays whose half-open window covers the time', () => {
    const timeline = { entries, videoOverlays: [exportOverlay()] }
    expect(activeVideoOverlays(timeline, 1.9)).toEqual([])
    expect(activeVideoOverlays(timeline, 2).map((overlay) => overlay.id)).toEqual(['v1'])
    expect(activeVideoOverlays(timeline, 7.9).map((overlay) => overlay.id)).toEqual(['v1'])
    // At the window's end instant the overlay has just disappeared —
    // half-open, the audio-track rule (#102) applied structurally.
    expect(activeVideoOverlays(timeline, 8)).toEqual([])
  })

  it('keeps add order for simultaneous overlays — the stacking order', () => {
    const under = exportOverlay({ id: 'under' })
    const over = exportOverlay({ id: 'over' })
    const timeline = { entries, videoOverlays: [under, over] }
    expect(activeVideoOverlays(timeline, 4)).toEqual([under, over])
  })

  it('is empty for an overlay-free timeline, pre-#145 states included', () => {
    expect(activeVideoOverlays({ entries }, 4)).toEqual([])
  })

  it('judges an image overlay by the same window test, in add order (#295)', () => {
    // Still overlays now render (#295), and they need no window logic of
    // their own: #294 stores the window as inPoint 0 / outPoint duration, so
    // the shared test reads it directly. This replaces the deliberate skip
    // #294 pinned here — the export drew no stills until this issue.
    const still = exportOverlay({
      id: 'logo',
      kind: 'image',
      duration: 4,
      offset: 2,
      inPoint: 0,
      outPoint: 4,
    })
    const video = exportOverlay({ id: 'v1' })
    // Inside its window [2, 6): active. Its offset is respected like any
    // other layer's, so a still is not simply "always on".
    expect(activeVideoOverlays({ entries, videoOverlays: [still] }, 4)).toEqual([still])
    // Before it opens and at the half-open end: absent.
    expect(activeVideoOverlays({ entries, videoOverlays: [still] }, 1.5)).toEqual([])
    expect(activeVideoOverlays({ entries, videoOverlays: [still] }, 6)).toEqual([])
    // Both kinds come back together, in add order — the preview's stacking,
    // which the composer relies on for interleaving them.
    expect(activeVideoOverlays({ entries, videoOverlays: [still, video] }, 4)).toEqual([
      still,
      video,
    ])
    expect(activeVideoOverlays({ entries, videoOverlays: [video, still] }, 4)).toEqual([
      video,
      still,
    ])
  })
})

describe('an element whose seeks are slow, during an export (#1445)', () => {
  afterEach(() => vi.useRealTimers())

  /** What `sync` sets the element's time to, as it falls behind and seeks take 0.6 s. */
  const seeksOf = (sync: (element: OverlayReplayElement & { seeking: boolean }, seconds: number) => void) => {
    vi.useFakeTimers({ toFake: ['performance'] })
    const from = performance.now()
    const seeks: number[] = []
    let time = 0
    const element = Object.defineProperty({ ...fakeTrackElement({ paused: false }), playbackRate: 1, seeking: false }, 'currentTime', {
      get: () => time,
      set: (to: number) => {
        time = to
        seeks.push(Number(to.toFixed(3)))
      },
    })
    const at = (seconds: number, seeking: boolean) => {
      vi.advanceTimersByTime(from + seconds * 1000 - performance.now())
      element.seeking = seeking
      sync(element, seconds)
    }
    // It has stood at the start for half a second: late, so it is seeked.
    at(0.5, false)
    // Late again before that is done: seeking again would throw it away.
    at(0.9, true)
    // It took 0.6 s, so the next one aims as far ahead.
    at(1.1, false)
    return seeks
  }

  it('is left to finish one, then brought back in step: an overlay, a track, an audio twin and an incoming clip', () => {
    const overlay = exportOverlay({ offset: 0, inPoint: 0 })
    const track = exportTrack({ offset: 0, inPoint: 0 })
    const replay = { currentSrc: 'blob:a', paused: false, playbackRate: 1, volume: 1 }
    const state = (sourceTime: number) => ({ sourceTime, rate: 1, hold: null })
    expect(seeksOf((element, seconds) => syncOverlayReplay(overlay, element, seconds))).toEqual([0.5, 1.7])
    expect(seeksOf((element, seconds) => syncTrackReplay(track, element, seconds))).toEqual([0.5, 1.7])
    expect(
      seeksOf((element, seconds) => syncAudioTwin({ ...replay, currentTime: seconds }, Object.assign(element, { src: 'blob:a', playbackRate: 1 }))),
    ).toEqual([0.5, 1.7])
    expect(seeksOf((element, seconds) => syncIncomingReplay(element, 0, state(seconds), 4))).toEqual([0.5, 1.7])
    // The overlap ends at 1.3 s of the clip, which is its own clock after that.
    expect(seeksOf((element, seconds) => syncIncomingReplay(element, 0, state(seconds), 1.3))).toEqual([0.5, 1.3])
  })
})

describe('syncIncomingReplay (#144)', () => {
  it('freezes the clip on a pause, and plays it from where it should be afterwards', () => {
    const element = Object.assign(fakeTrackElement({ paused: false, currentTime: 3 }), { playbackRate: 1 })
    syncIncomingReplay(element, 2, { sourceTime: 1.5, rate: 1, hold: { outputStart: 1.5, outputEnd: 4 } }, 5)
    expect([element.paused, element.currentTime]).toEqual([true, 3.5])
    syncIncomingReplay(element, 2, { sourceTime: 1.6, rate: 2, hold: null }, 5)
    expect([element.paused, element.currentTime, element.playbackRate]).toEqual([false, 3.6, 2])
  })

  it('seeks a clip that stops on a pause once, to where it stands if that is close enough (#1510)', () => {
    let stands = 3.4
    const seeks: number[] = []
    const element = Object.defineProperty(
      Object.assign(fakeTrackElement({ paused: false }), { playbackRate: 1 }),
      'currentTime',
      { get: () => stands, set: (value: number) => { seeks.push(value); stands = value } },
    )
    const held = { sourceTime: 1.5, rate: 1, hold: { outputStart: 1.5, outputEnd: 4 } }
    for (let frame = 0; frame < 3; frame++) syncIncomingReplay(element, 2, held, 5)
    expect(seeks).toEqual([3.4])
  })
})

describe('syncOverlayReplay (#146)', () => {
  it('sets the element volume to the overlay gain — volume × mute × fades', () => {
    const element = fakeTrackElement({ paused: false, currentTime: 3 })
    syncOverlayReplay(exportOverlay({ volume: 0.4 }), element, 4)
    expect(element.volume).toBe(0.4)
    // Mute wins over everything (#104), exactly as the preview mixes it.
    syncOverlayReplay(exportOverlay({ volume: 0.4, muted: true }), element, 4)
    expect(element.volume).toBe(0)
    // The fade envelope (#220) rides the same call: window [2, 8), fadeIn 4
    // puts sequence 4 halfway up the ramp.
    syncOverlayReplay(exportOverlay({ volume: 0.4, fadeIn: 4 }), element, 4)
    expect(element.volume).toBe(0.2)
  })

  it('multiplies the passed duck factor into the overlay volume (#241)', () => {
    const element = fakeTrackElement({ paused: false, currentTime: 3 })
    const overlay = exportOverlay({ volume: 0.4 })
    syncOverlayReplay(overlay, element, 4, 0.25)
    expect(element.volume).toBeCloseTo(0.4 * 0.25, 10)
    // The factor the loop passes is the shared rule's — same as the preview.
    expect(element.volume).toBeCloseTo(
      videoOverlayGainAt(overlay, 4) * duckFactorAt([{ start: 0, end: 10, level: 0.25 }], 4),
      10,
    )
  })

  it('starts a paused element at the mapped source time when the window opens', () => {
    const element = fakeTrackElement()
    syncOverlayReplay(exportOverlay(), element, 3)
    expect(element.playCalls).toBe(1)
    expect(element.paused).toBe(false)
    // Sequence 3 is 1 s into the window; the source starts at inPoint 1.
    expect(element.currentTime).toBe(2)
  })

  it('leaves a playing element on its own clock within the drift tolerance', () => {
    const element = fakeTrackElement({ paused: false, currentTime: 2 + AUDIO_DRIFT_EPSILON / 2 })
    syncOverlayReplay(exportOverlay(), element, 3)
    expect(element.playCalls).toBe(0)
    expect(element.currentTime).toBe(2 + AUDIO_DRIFT_EPSILON / 2)
  })

  it('snaps a drifted playing element back to the export clock', () => {
    const element = fakeTrackElement({ paused: false, currentTime: 4 })
    syncOverlayReplay(exportOverlay(), element, 3)
    expect(element.currentTime).toBe(2)
  })

  it('holds a not-yet-started overlay paused and cued at its in-point', () => {
    const element = fakeTrackElement({ currentTime: 5 })
    syncOverlayReplay(exportOverlay(), element, 1)
    expect(element.playCalls).toBe(0)
    expect(element.paused).toBe(true)
    expect(element.currentTime).toBe(1)
  })

  it('pauses the element at its out-point when the clock leaves the window', () => {
    const element = fakeTrackElement({ paused: false, currentTime: 5 })
    syncOverlayReplay(exportOverlay(), element, 9)
    expect(element.pauseCalls).toBe(1)
    expect(element.paused).toBe(true)
    // Re-cued to the out-point: 5 is beyond the drift tolerance of 7. (An
    // element that stopped within the tolerance keeps its own clock, as a
    // playing one does.)
    expect(element.currentTime).toBe(7)
  })
})

// Firefox plays a captured element whose file has no sound at 1× whatever
// its playbackRate (#611), so there the base replays stay out of the audio
// graph and audio twins carry their sound. What that sounds like can only be
// measured in a real browser (e2e/export-speed-sound.spec.ts under the
// firefox project); these pin the twin's decisions.

describe('an overlay\'s speed segments and pauses in the export (#700)', () => {
  // Window from 2, trim 1 → 7: a 2× segment over the first 2 s of trim
  // (1 s on screen), then a 1 s pause on trim 2 s (source 3).
  const remapped = exportOverlay({
    remaps: [
      { id: 's', kind: 'speed', start: 0, end: 2, factor: 2 },
      { id: 'p', kind: 'pause', at: 2, hold: 1 },
    ],
  })

  it('plays the element at the segment factor, from the remapped source instant', () => {
    const element = Object.assign(fakeTrackElement(), { playbackRate: 1 })
    syncOverlayReplay(remapped, element, 2.5)
    expect(element.playbackRate).toBe(2)
    expect(element.paused).toBe(false)
    // 0.5 s into the window at 2× is 1 s into the trim: source 2.
    expect(element.currentTime).toBe(2)
  })

  it('holds the element paused on the frozen instant through a pause', () => {
    const element = Object.assign(fakeTrackElement({ paused: false, currentTime: 2.9 }), { playbackRate: 2 })
    syncOverlayReplay(remapped, element, 3.5)
    expect(element.pauseCalls).toBe(1)
    expect(element.paused).toBe(true)
    expect(element.currentTime).toBe(3)
  })

  it('seeks once as the pause begins, on its very instant too: Firefox would skip the pause without (#1510)', () => {
    let stands = 3
    const seeks: number[] = []
    const element = Object.defineProperty(
      Object.assign(fakeTrackElement({ paused: false }), { playbackRate: 2 }),
      'currentTime',
      { get: () => stands, set: (value: number) => { seeks.push(value); stands = value } },
    )
    for (const time of [3, 3.3, 3.6]) syncOverlayReplay(remapped, element, time)
    expect(seeks).toEqual([3])
  })

  it('returns to 1× after the pause, and scales its drift tolerance with the rate', () => {
    const element = Object.assign(fakeTrackElement({ paused: false, currentTime: 3.5 }), { playbackRate: 2 })
    syncOverlayReplay(remapped, element, 4.5)
    expect(element.playbackRate).toBe(1)
    // Inside the 2× segment a drift of 1.5 × epsilon is within 2 × epsilon.
    const sped = Object.assign(fakeTrackElement({ paused: false, currentTime: 2 + 1.5 * AUDIO_DRIFT_EPSILON }), { playbackRate: 2 })
    syncOverlayReplay(remapped, sped, 2.5)
    expect(sped.currentTime).toBe(2 + 1.5 * AUDIO_DRIFT_EPSILON)
  })

  it('is on screen for its remapped length', () => {
    // A 2× segment alone shortens the 6 s window to 5 s: [2, 7).
    const sped = exportOverlay({ remaps: [{ id: 's', kind: 'speed', start: 0, end: 2, factor: 2 }] })
    expect(activeVideoOverlays({ entries: [], videoOverlays: [sped] }, 6.9)).toEqual([sped])
    expect(activeVideoOverlays({ entries: [], videoOverlays: [sped] }, 7.5)).toEqual([])
    expect(activeVideoOverlays({ entries: [], videoOverlays: [exportOverlay()] }, 7.5)).toHaveLength(1)
  })

  it('asks for an audio twin only for an overlay whose own segments change rate', () => {
    expect(overlayChangesRate(remapped)).toBe(true)
    expect(overlayChangesRate(exportOverlay())).toBe(false)
    expect(
      overlayChangesRate(exportOverlay({ remaps: [{ id: 'p', kind: 'pause', at: 1, hold: 1 }] })),
    ).toBe(false)
    expect(
      overlayChangesRate(exportOverlay({ remaps: [{ id: 's', kind: 'speed', start: 0, end: 1, factor: 1 }] })),
    ).toBe(false)
  })
})

describe('syncAudioTwin (#611)', () => {
  const replay = (overrides: Partial<{ currentSrc: string; currentTime: number; paused: boolean; seeking: boolean; playbackRate: number; volume: number }> = {}) => ({
    currentSrc: 'blob:clip',
    currentTime: 4,
    paused: false,
    playbackRate: 1,
    volume: 0.6,
    ...overrides,
  })
  // Object.assign, not a spread: the fake's play()/pause() update the object
  // they close over, so a copy would never see its own state change.
  const twin = ({ src = '', ...overrides }: Parameters<typeof fakeTrackElement>[0] & { src?: string } = {}) =>
    Object.assign(fakeTrackElement(overrides), { src, playbackRate: 1 })

  it('follows a replay\'s gain past 1, which the replay\'s own volume cannot show (#692)', () => {
    const source = replay()
    setMediaGain(source, 3, undefined)
    expect(source.volume).toBe(1)
    const element = twin()
    const boost = { gain: { value: 1 } }
    attachBoost(element, boost)
    syncAudioTwin(source, element)
    expect([element.volume, boost.gain.value]).toEqual([1, 3])
  })

  it('is filtered as its replay is, and stops when its replay does (#1417)', () => {
    const source = replay()
    const element = twin()
    const asked: unknown[] = []
    attachBoost(element, { gain: { value: 1 }, setCleanUp: (mains) => void asked.push(mains) })
    setMediaGain(source, 1, 60)
    syncAudioTwin(source, element)
    setMediaGain(source, 1, undefined)
    syncAudioTwin(source, element)
    expect(asked).toEqual([60, undefined])
  })

  it('takes the replay source, gain and position, and plays with it at 1×', () => {
    const element = twin()
    syncAudioTwin(replay(), element)
    expect(element.src).toBe('blob:clip')
    expect(element.volume).toBe(0.6)
    expect(element.currentTime).toBe(4)
    expect(element.paused).toBe(false)
  })

  it("plays at the replay's rate, into a speed segment and out of it (#1434)", () => {
    const element = twin({ src: 'blob:clip', paused: false, currentTime: 4 })
    syncAudioTwin(replay({ playbackRate: 0.5 }), element)
    expect([element.paused, element.playbackRate]).toEqual([false, 0.5])
    syncAudioTwin(replay(), element)
    expect([element.paused, element.playbackRate]).toEqual([false, 1])
  })

  it("plays on at its own rate while the replay's is 0 for a moment (#1511)", () => {
    const element = twin({ src: 'blob:clip', paused: false, currentTime: 4 })
    syncAudioTwin(replay({ playbackRate: 8 }), element)
    syncAudioTwin(replay({ playbackRate: 0 }), element)
    expect([element.paused, element.playbackRate, element.currentTime]).toEqual([false, 8, 4])
  })

  it('may be as many seconds of the export out at any rate, so more of the source at a higher one (#1434)', () => {
    const after = (playbackRate: number, ahead: number) => {
      const element = twin({ src: 'blob:clip', paused: false, currentTime: 4 + ahead })
      syncAudioTwin(replay({ playbackRate }), element)
      return element.currentTime
    }
    const ahead = AUDIO_DRIFT_EPSILON * 1.5
    expect([after(2, ahead), after(1, ahead)]).toEqual([4 + ahead, 4])
    expect(after(0.5, AUDIO_DRIFT_EPSILON * 0.75)).toBe(4)
  })

  it('is silent while the replay is paused, as on a pause plateau', () => {
    const element = twin({ src: 'blob:clip', paused: false, currentTime: 4 })
    syncAudioTwin(replay({ paused: true }), element)
    expect(element.paused).toBe(true)
  })

  it('picks up again at the replay position when it stood still while the replay went on', () => {
    const element = twin({ src: 'blob:clip', paused: true, currentTime: 4 })
    syncAudioTwin(replay({ currentTime: 5 }), element)
    expect(element.currentTime).toBe(5)
    expect(element.paused).toBe(false)
  })

  it('runs free within the drift tolerance rather than seeking every frame', () => {
    const element = twin({ src: 'blob:clip', paused: false, currentTime: 4 + AUDIO_DRIFT_EPSILON / 2 })
    syncAudioTwin(replay(), element)
    expect(element.currentTime).toBe(4 + AUDIO_DRIFT_EPSILON / 2)
  })

  it('stands where a seek of the replay goes until that is over, and starts with it (#1558)', () => {
    const element = twin({ src: 'blob:clip', paused: false, currentTime: 4.1 })
    // It says where it will land from the start, and is not paused.
    for (let frame = 0; frame < 3; frame++) {
      syncAudioTwin(replay({ seeking: true }), element)
      expect([element.paused, element.currentTime]).toEqual([true, 4])
    }
    expect(element.playCalls).toBe(0)
    syncAudioTwin(replay({ currentTime: 4.02 }), element)
    // No seek of its own then, which would hold it up.
    expect([element.paused, element.currentTime]).toEqual([false, 4])
  })

  it('follows the replay onto the next clip', () => {
    const element = twin({ src: 'blob:clip', paused: false, currentTime: 4 })
    syncAudioTwin(replay({ currentSrc: 'blob:next', currentTime: 0 }), element)
    expect(element.src).toBe('blob:next')
    expect(element.currentTime).toBe(0)
  })

  it('leaves the twin alone while the replay has no source yet', () => {
    const element = twin()
    syncAudioTwin(replay({ currentSrc: '' }), element)
    expect(element.src).toBe('')
    expect(element.playCalls).toBe(0)
  })
})

describe('timelineChangesRate (#611)', () => {
  const speed = (factor: number): RemapEffect => ({ id: 's', entryId: 'e1', kind: 'speed', start: 0, end: 1, factor })
  const pause = (): RemapEffect => ({ id: 'p', entryId: 'e1', kind: 'pause', at: 0.5, hold: 1 })
  const state = (remaps?: RemapEffect[]) => ({ entries: [], remaps }) as unknown as TimelineState

  it('is true for a speed segment at other than 1×', () => {
    expect(timelineChangesRate(state([speed(0.5)]))).toBe(true)
    expect(timelineChangesRate(state([speed(2)]))).toBe(true)
  })

  it('is false without one: no remaps, pauses only, or a segment at 1×', () => {
    expect(timelineChangesRate(state())).toBe(false)
    expect(timelineChangesRate(state([pause()]))).toBe(false)
    expect(timelineChangesRate(state([speed(1)]))).toBe(false)
  })
})

// Per-clip color adjustments in the export (#195). The actual filtered
// pixels can only render in a real browser (e2e/export-color.spec.ts);
// these tests pin the pure decisions — when adjustments require canvas
// filter support, how support is probed, and that the draw path sets the
// shared canonical string around exactly the adjusted layer's draw.

describe('timelineHasColorAdjustments (#195)', () => {
  const entry = (colorAdjustments?: { brightness?: number; look?: 'grayscale' | 'sepia' }) => ({
    id: 'e1',
    clipId: 'c1',
    name: 'clip.webm',
    duration: 10,
    url: 'blob:clip',
    inPoint: 0,
    outPoint: 10,
    ...(colorAdjustments === undefined ? {} : { colorAdjustments }),
  })

  it('is false for an adjustment-free timeline, pre-#192 states included', () => {
    expect(timelineHasColorAdjustments({ entries: [entry()] })).toBe(false)
    expect(
      timelineHasColorAdjustments({ entries: [entry()], videoOverlays: [exportOverlay()] }),
    ).toBe(false)
  })

  it('is true when a sequence entry carries adjustments', () => {
    expect(timelineHasColorAdjustments({ entries: [entry(), entry({ brightness: 150 })] })).toBe(
      true,
    )
  })

  it('is true when only a video overlay carries adjustments', () => {
    expect(
      timelineHasColorAdjustments({
        entries: [entry()],
        videoOverlays: [exportOverlay({ colorAdjustments: { look: 'sepia' } })],
      }),
    ).toBe(true)
  })
})

/** A fake 2D context whose `filter` records every assignment. */
function fakeFilterContext(initial = 'none') {
  let value = initial
  const sets: string[] = []
  const context = {} as CanvasRenderingContext2D
  Object.defineProperty(context, 'filter', {
    get: () => value,
    set: (next: string) => {
      sets.push(next)
      value = next
    },
  })
  return { context, sets }
}

describe('canvasSupportsColorFilter (#195)', () => {
  it('is true when a set filter sticks, and restores the prior value', () => {
    const { context } = fakeFilterContext('sepia(100%)')
    expect(canvasSupportsColorFilter(context)).toBe(true)
    expect(context.filter).toBe('sepia(100%)')
  })

  it('is false when the context has no filter property (unsupported browser)', () => {
    expect(canvasSupportsColorFilter({} as CanvasRenderingContext2D)).toBe(false)
  })

  it('is false when assignments do not stick', () => {
    const context = {} as CanvasRenderingContext2D
    Object.defineProperty(context, 'filter', { get: () => 'none', set: () => {} })
    expect(canvasSupportsColorFilter(context)).toBe(false)
  })
})

describe('withLayerColorFilter (#195)', () => {
  it('sets the canonical shared string during the draw and resets after', () => {
    const { context, sets } = fakeFilterContext()
    let during = ''
    withLayerColorFilter(context, { brightness: 150, look: 'grayscale' }, () => {
      during = context.filter
    })
    // The same string the preview sets as CSS filter (#192): one rule.
    expect(during).toBe('brightness(150%) grayscale(100%)')
    expect(context.filter).toBe('none')
    expect(sets).toEqual(['brightness(150%) grayscale(100%)', 'none'])
  })

  it('leaves the context completely untouched for an unadjusted layer', () => {
    const { context, sets } = fakeFilterContext()
    let ran = false
    withLayerColorFilter(context, undefined, () => {
      ran = true
    })
    expect(ran).toBe(true)
    // Never assigned, not even 'none' — an unadjusted layer draws exactly
    // as before #195, filter-capable browser or not.
    expect(sets).toEqual([])
  })

  it('resets the filter even when the draw throws', () => {
    const { context } = fakeFilterContext()
    expect(() =>
      withLayerColorFilter(context, { look: 'sepia' }, () => {
        throw new Error('draw failed')
      }),
    ).toThrow('draw failed')
    expect(context.filter).toBe('none')
  })
})

// Per-clip orientation in the export (#233). The rotated pixels can only
// render in a real browser (e2e/export-orientation.spec.ts); these tests
// pin the pure decision — how the shared rule (#232) maps to the canvas
// transform around exactly the oriented layer's draw, in the fixed
// flip-then-rotate order, with the identity path byte-identical.

/** A fake 2D context recording every transform call, in order. */
function fakeTransformContext() {
  const calls: string[] = []
  const context = {
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    translate: (x: number, y: number) => calls.push(`translate(${x}, ${y})`),
    rotate: (angle: number) => calls.push(`rotate(${(angle * 180) / Math.PI})`),
    scale: (x: number, y: number) => calls.push(`scale(${x}, ${y})`),
  } as unknown as CanvasRenderingContext2D
  return { context, calls }
}

describe('withLayerOrientation (#233)', () => {
  const dest = { x: 40, y: 20, width: 160, height: 90 }

  it('passes the destination through untouched for an unoriented layer', () => {
    const { context, calls } = fakeTransformContext()
    let received: unknown = null
    withLayerOrientation(context, undefined, dest, (rect) => {
      received = rect
    })
    // The exact object, and not a single context call — an unoriented
    // layer's draw is byte-for-byte the pre-#233 one.
    expect(received).toBe(dest)
    expect(calls).toEqual([])
  })

  it('mirrors a flip about the destination centre, no rotation', () => {
    const { context, calls } = fakeTransformContext()
    let received: unknown = null
    withLayerOrientation(context, { flipH: true }, dest, (rect) => {
      received = rect
      calls.push('draw')
    })
    expect(calls).toEqual(['save', 'translate(120, 65)', 'scale(-1, 1)', 'draw', 'restore'])
    expect(received).toEqual({ x: -80, y: -45, width: 160, height: 90 })
  })

  it('maps flipV to the vertical axis', () => {
    const { context, calls } = fakeTransformContext()
    withLayerOrientation(context, { flipV: true }, dest, () => {})
    expect(calls).toEqual(['save', 'translate(120, 65)', 'scale(1, -1)', 'restore'])
  })

  it('rotates 180° in place: same box, no scale call', () => {
    const { context, calls } = fakeTransformContext()
    let received: unknown = null
    withLayerOrientation(context, { rotation: 180 }, dest, (rect) => {
      received = rect
    })
    expect(calls).toEqual(['save', 'translate(120, 65)', 'rotate(180)', 'restore'])
    expect(received).toEqual({ x: -80, y: -45, width: 160, height: 90 })
  })

  it('draws a quarter turn into the transposed box (the preview swapped media box)', () => {
    const { context, calls } = fakeTransformContext()
    let received: unknown = null
    withLayerOrientation(context, { rotation: 90 }, dest, (rect) => {
      received = rect
    })
    expect(calls).toEqual(['save', 'translate(120, 65)', 'rotate(90)', 'restore'])
    // The unrotated source paints into height × width, centred; the
    // rotation carries it onto dest exactly (the two letterbox ratios are
    // the same two numbers — orientation.ts).
    expect(received).toEqual({ x: -45, y: -80, width: 90, height: 160 })
  })

  it('composes rotation after flips — the shared rule fixed order', () => {
    const { context, calls } = fakeTransformContext()
    let received: unknown = null
    withLayerOrientation(context, { rotation: 270, flipH: true, flipV: true }, dest, (rect) => {
      received = rect
    })
    // Canvas transforms map drawn content through the calls right-to-left:
    // scale (the source own axes) first, then rotate — exactly the CSS
    // `rotate() scale()` order the preview sets (#232).
    expect(calls).toEqual([
      'save',
      'translate(120, 65)',
      'rotate(270)',
      'scale(-1, -1)',
      'restore',
    ])
    expect(received).toEqual({ x: -45, y: -80, width: 90, height: 160 })
  })

  it('restores the context even when the draw throws', () => {
    const { context, calls } = fakeTransformContext()
    expect(() =>
      withLayerOrientation(context, { rotation: 90 }, dest, () => {
        throw new Error('draw failed')
      }),
    ).toThrow('draw failed')
    expect(calls[calls.length - 1]).toBe('restore')
  })
})

// Per-clip crop in the export (#256). The cropped pixels can only render in
// a real browser (e2e/export-crop.spec.ts); these tests pin the pure
// decision — the kept source rectangle (`cropSourceRect`, the shared #255
// rule) becoming the drawImage source rect, with the crop-free path
// byte-identical to the pre-#256 draw.

/** A fake 2D context recording drawImage calls (and transforms, composed). */
function fakeDrawContext() {
  const draws: number[][] = []
  const calls: string[] = []
  const context = {
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    translate: (x: number, y: number) => calls.push(`translate(${x}, ${y})`),
    rotate: (angle: number) => calls.push(`rotate(${(angle * 180) / Math.PI})`),
    scale: (x: number, y: number) => calls.push(`scale(${x}, ${y})`),
    drawImage: (_source: unknown, ...args: number[]) => {
      draws.push(args)
      calls.push('draw')
    },
  } as unknown as CanvasRenderingContext2D
  return { context, draws, calls }
}

describe('drawLayerSource (#256)', () => {
  const source = {} as CanvasImageSource
  const drawRect = { x: 40, y: 20, width: 160, height: 90 }

  it('a crop-free layer keeps the 5-argument draw — byte-for-byte the pre-#256 call', () => {
    const { context, draws } = fakeDrawContext()
    drawLayerSource(context, source, undefined, 320, 180, drawRect)
    expect(draws).toEqual([[40, 20, 160, 90]])
  })

  it('a single cropped edge maps to the kept source rectangle', () => {
    const { context, draws } = fakeDrawContext()
    drawLayerSource(context, source, { left: 0.25 }, 320, 180, drawRect)
    // Left quarter trimmed from a 320×180 source: the draw starts 80px in
    // and spans the remaining 240px, into the whole destination box.
    expect(draws).toEqual([[80, 0, 240, 180, 40, 20, 160, 90]])
  })

  it('a vertical edge maps to the vertical axis', () => {
    const { context, draws } = fakeDrawContext()
    drawLayerSource(context, source, { top: 0.5 }, 320, 180, drawRect)
    expect(draws).toEqual([[0, 90, 320, 90, 40, 20, 160, 90]])
  })

  it('combined edges intersect into one kept rectangle', () => {
    const { context, draws } = fakeDrawContext()
    drawLayerSource(
      context,
      source,
      { left: 0.1, right: 0.2, top: 0.25, bottom: 0.25 },
      320,
      180,
      drawRect,
    )
    expect(draws).toEqual([[32, 45, 224, 90, 40, 20, 160, 90]])
  })

  it('composes with orientation: the kept rect draws into the transposed box (#255 order)', () => {
    const { context, draws, calls } = fakeDrawContext()
    withLayerOrientation(context, { rotation: 90 }, drawRect, (rect) => {
      drawLayerSource(context, source, { left: 0.5 }, 320, 180, rect)
    })
    // Crop selects the source content (the right half, in source pixels);
    // the quarter turn then rotates that kept region — the draw box is the
    // transposed one withLayerOrientation supplies, the source rect the
    // crop's, independent of the rotation.
    expect(calls).toEqual(['save', 'translate(120, 65)', 'rotate(90)', 'draw', 'restore'])
    expect(draws).toEqual([[160, 0, 160, 180, -45, -80, 90, 160]])
  })
})

// Background fill in the export composition (#260). The blurred pixels can
// only render in a real browser (e2e/export-background-fill.spec.ts); these
// tests pin the draw geometry and call order — the backdrop under the fitted
// media, composed from the shared #259 rules — through the real composer
// with a fake context and an injected buffer canvas.

/** A 2D context stand-in recording ordered ops (fills, transforms, draws). */
function fakeComposerContext(filterSupported = true) {
  const ops: string[] = []
  let filterValue = 'none'
  let fillStyleValue = ''
  const num = (value: number) => {
    const rounded = Math.round(value * 100) / 100
    // Never format negative zero: -0.001 rounds to -0, which prints "0".
    return Object.is(rounded, -0) ? 0 : rounded
  }
  let compositeValue = 'source-over'
  // The canvas shadow (#698), saved and restored with the state as a real
  // context's is; a draw records it only while one is set.
  let shadowState = { color: '', blur: 0, x: 0, y: 0 }
  const saved: (typeof shadowState)[] = []
  const context = {
    globalAlpha: 1,
    get shadowColor() {
      return shadowState.color
    },
    set shadowColor(value: string) {
      shadowState = { ...shadowState, color: value }
    },
    get shadowBlur() {
      return shadowState.blur
    },
    set shadowBlur(value: number) {
      shadowState = { ...shadowState, blur: value }
    },
    get shadowOffsetX() {
      return shadowState.x
    },
    set shadowOffsetX(value: number) {
      shadowState = { ...shadowState, x: value }
    },
    get shadowOffsetY() {
      return shadowState.y
    },
    set shadowOffsetY(value: number) {
      shadowState = { ...shadowState, y: value }
    },
    get globalCompositeOperation() {
      return compositeValue
    },
    set globalCompositeOperation(value: string) {
      compositeValue = value
    },
    textAlign: '',
    textBaseline: '',
    font: '',
    get filter() {
      return filterValue
    },
    set filter(value: string) {
      filterValue = filterSupported || value === 'none' ? value : 'none'
    },
    get fillStyle() {
      return fillStyleValue
    },
    set fillStyle(value: string) {
      fillStyleValue = value
    },
    fillRect: (x: number, y: number, w: number, h: number) =>
      ops.push(`fill(${fillStyleValue}, ${num(x)}, ${num(y)}, ${num(w)}, ${num(h)})`),
    clearRect: (x: number, y: number, w: number, h: number) =>
      ops.push(`clear(${num(x)}, ${num(y)}, ${num(w)}, ${num(h)})`),
    measureText: () => ({ fontBoundingBoxAscent: 0, fontBoundingBoxDescent: 0 }),
    fillText: () => {},
    save: () => {
      saved.push(shadowState)
      ops.push('save')
    },
    restore: () => {
      shadowState = saved.pop() ?? shadowState
      ops.push('restore')
    },
    translate: (x: number, y: number) => ops.push(`translate(${num(x)}, ${num(y)})`),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    rotate: (angle: number) => ops.push(`rotate(${num((angle * 180) / Math.PI)})`),
    scale: (x: number, y: number) => ops.push(`scale(${x}, ${y})`),
    beginPath: () => {},
    rect: () => {},
    ellipse: (cx: number, cy: number, rx: number, ry: number) =>
      ops.push(`ellipse(${num(cx)}, ${num(cy)}, ${num(rx)}, ${num(ry)})`),
    roundRect: (x: number, y: number, w: number, h: number, r: number) =>
      ops.push(`roundRect(${num(x)}, ${num(y)}, ${num(w)}, ${num(h)}, ${num(r)})`),
    fill: () => ops.push(`fillPath(${fillStyleValue}, ${compositeValue})`),
    lineWidth: 1,
    lineJoin: 'miter',
    strokeStyle: '',
    stroke: () =>
      ops.push(`strokePath(${context.strokeStyle}, ${num(context.lineWidth)}, ${context.lineJoin})`),
    clip: () => {},
    // A vignette layer's gradient (#872's overlay tests): its fill reads "radial".
    createRadialGradient: () => ({ addColorStop: () => {}, toString: () => 'radial' }),
    drawImage: (source: unknown, ...args: number[]) =>
      ops.push(
        `draw(${(source as { tag?: string }).tag ?? 'source'}, [${args
          .map(num)
          .join(', ')}], ${filterValue})` +
          (shadowState.color === ''
            ? ''
            : ` shadow(${shadowState.color}, ${num(shadowState.blur)}, ${num(shadowState.x)}, ${num(shadowState.y)})`) +
          // A draw that cuts (#698's silhouette removal) says so; the
          // blending composites earlier tests read stay unrecorded.
          (compositeValue.startsWith('destination-') ? ` ${compositeValue}` : ''),
      ),
  }
  return { context: context as unknown as CanvasRenderingContext2D, ops }
}

describe('frame composition of background fill (#260)', () => {
  const fillEntry = (
    id: string,
    backgroundFill?: TimelineState['entries'][number]['backgroundFill'],
    overrides: Partial<TimelineState['entries'][number]> = {},
  ) => ({
    id,
    clipId: `c-${id}`,
    name: `${id}.webm`,
    duration: 10,
    url: `blob:${id}`,
    inPoint: 0,
    outPoint: 10,
    ...(backgroundFill === undefined ? {} : { backgroundFill }),
    ...overrides,
  })

  /** The real composer over a 320×180 frame, everything else faked. */
  const composerFor = (timeline: TimelineState, filterSupported = true, canvasNames: string[] = []) => {
    const main = fakeComposerContext(filterSupported)
    const buffer = fakeComposerContext()
    let bufferCreations = 0
    const bufferCanvas = {
      tag: 'backdrop-buffer',
      width: 0,
      height: 0,
      getContext: () => buffer.context,
    } as unknown as HTMLCanvasElement
    /** What is drawn on each named canvas. */
    const named: Record<string, string[]> = {}
    const composer = createFrameComposer({
      context: main.context,
      width: 320,
      height: 180,
      timeline,
      stillSources: new Map(),
      overlayReplays: [],
      // `canvasNames` names the canvases in the order they are asked for;
      // without it there is the one backdrop buffer.
      createCanvas: () => {
        const tag = canvasNames[bufferCreations]
        bufferCreations += 1
        if (tag === undefined) return bufferCanvas
        const { context, ops } = fakeComposerContext(filterSupported)
        const canvas = { tag, width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement
        Object.assign(context, { canvas })
        named[tag] = ops
        return canvas
      },
    })
    return { composer, main, buffer, named, bufferCanvas, bufferCreations: () => bufferCreations }
  }

  /** A portrait 90×180 source: pillarboxes in the 320×180 frame. */
  const portraitLayer = (tag = 'clip') => ({
    source: { tag } as unknown as CanvasImageSource,
    sourceWidth: 90,
    sourceHeight: 180,
    time: 0,
  })

  it('a color fill paints the full frame under the fitted media', () => {
    const { composer, main, bufferCreations } = composerFor({
      entries: [fillEntry('e1', { kind: 'color', color: '#cc0000' })],
    })
    composer.drawFrame(portraitLayer(), 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'fill(#cc0000, 0, 0, 320, 180)',
      'draw(clip, [115, 0, 90, 180], none)',
    ])
    expect(bufferCreations()).toBe(0)
  })

  it('a fill-free entry draws byte-for-byte the pre-#260 frame', () => {
    const { composer, main, bufferCreations } = composerFor({ entries: [fillEntry('e1')] })
    composer.drawFrame(portraitLayer(), 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(clip, [115, 0, 90, 180], none)',
    ])
    expect(bufferCreations()).toBe(0)
  })

  it('a matching-aspect source leaves no bars — no backdrop is drawn at all', () => {
    const { composer, main, bufferCreations } = composerFor({
      entries: [fillEntry('e1', { kind: 'blur' })],
    })
    composer.drawFrame(
      { source: { tag: 'clip' } as unknown as CanvasImageSource, sourceWidth: 640, sourceHeight: 360, time: 0 },
      0,
      0,
    )
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(clip, [0, 0, 320, 180], none)',
    ])
    expect(bufferCreations()).toBe(0)
  })

  it('a blur fill composes the shared overscan cover fit into the buffer and blurs it over the frame', () => {
    const { composer, main, buffer, bufferCanvas, bufferCreations } = composerFor({
      entries: [fillEntry('e1', { kind: 'blur' })],
    })
    composer.drawFrame(portraitLayer(), 0, 0)
    // The buffer mirrors the frame's aspect at the shared fixed width.
    expect(bufferCreations()).toBe(1)
    expect(bufferCanvas.width).toBe(BACKDROP_BUFFER_WIDTH)
    expect(bufferCanvas.height).toBe(108)
    // The 90×180 shape cover-fits the 192×108 buffer (scale 192/90), inflated
    // by the shared overscan — backdropRect (#259), crop-free 5-argument draw.
    expect(buffer.ops).toEqual(['draw(clip, [-3.84, -145.68, 199.68, 399.36], none)'])
    // The blurred buffer stretches over the full frame, under the media; the
    // blur strength is the shared fraction of the frame's shorter side.
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      `draw(backdrop-buffer, [0, 0, 320, 180], blur(${backdropBlurRadius({ width: 320, height: 180 })}px))`,
      'draw(clip, [115, 0, 90, 180], none)',
    ])
  })

  it('a blur backdrop composes crop then orientation — the shared #255/#232 order', () => {
    const { composer, main, buffer } = composerFor({
      entries: [
        fillEntry('e1', { kind: 'blur' }, { crop: { left: 0.5 }, orientation: { rotation: 90 } }),
      ],
    })
    composer.drawFrame(
      { source: { tag: 'clip' } as unknown as CanvasImageSource, sourceWidth: 320, sourceHeight: 180, time: 0 },
      0,
      0,
    )
    // Buffer: the kept right half (crop source rect [160, 0, 160, 180]) turns
    // a quarter into the transposed box centred on the overscanned cover fit
    // of the composed 180×160 shape.
    expect(buffer.ops).toEqual([
      'save',
      'translate(96, 54)',
      'rotate(90)',
      'draw(clip, [160, 0, 160, 180, -88.75, -99.84, 177.49, 199.68], none)',
      'restore',
    ])
    // Main canvas: blurred backdrop over the frame, then the fitted media
    // through the same crop + orientation path as ever.
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      `draw(backdrop-buffer, [0, 0, 320, 180], blur(${backdropBlurRadius({ width: 320, height: 180 })}px))`,
      'save',
      'translate(160, 90)',
      'rotate(90)',
      'draw(clip, [160, 0, 160, 180, -90, -101.25, 180, 202.5], none)',
      'restore',
    ])
  })

  it('the backdrop rides the entry zoom like the preview card it mirrors', () => {
    const { composer, main } = composerFor({
      entries: [fillEntry('e1', { kind: 'color', color: '#cc0000' })],
      zooms: [
        { id: 'z1', entryId: 'e1', start: 0, rampIn: 0, hold: 10, rampOut: 0, scale: 2, centerX: 0.5, centerY: 0.5 },
      ],
    })
    composer.drawFrame({ ...portraitLayer(), time: 5 }, 0, 5)
    // The full-frame backdrop maps through the same zoom the fitted media
    // does: scale 2 about the frame centre.
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'fill(#cc0000, -160, -90, 640, 360)',
      'draw(clip, [70, -90, 180, 360], none)',
    ])
  })

  it('without canvas filter support the blur degrades to the unblurred downscale, never nothing', () => {
    const { composer, main } = composerFor(
      { entries: [fillEntry('e1', { kind: 'blur' })] },
      false,
    )
    composer.drawFrame(portraitLayer(), 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(backdrop-buffer, [0, 0, 320, 180], none)',
      'draw(clip, [115, 0, 90, 180], none)',
    ])
  })

  it('an incoming blur fill composes inside the entry color filter without wiping it', () => {
    const { composer, main, named } = composerFor({
      entries: [
        fillEntry('e1'),
        fillEntry('e2', { kind: 'blur' }, { colorAdjustments: { saturation: 50 } }),
      ],
    }, true, ['card', 'backdrop-buffer'])
    composer.drawFrame(
      { source: { tag: 'clip-a' } as unknown as CanvasImageSource, sourceWidth: 640, sourceHeight: 360, time: 0 },
      0,
      0.5,
      {
        layer: portraitLayer('clip-b'),
        index: 1,
        type: 'crossfade',
        progress: 0.5,
      },
    )
    // The incoming card's color filter (#218) covers the backdrop child too:
    // the buffer draws blurred THEN color-filtered (canvas filter lists
    // apply left to right — the preview's card filter wraps the blurred
    // child), and the media drawn after it still carries the color filter —
    // the backdrop draw must restore it, never reset the context to none.
    // The card is composed on a canvas of its own, then blended in (#1462).
    const blur = `blur(${backdropBlurRadius({ width: 320, height: 180 })}px)`
    expect(named.card).toEqual([
      'clear(0, 0, 320, 180)',
      `draw(backdrop-buffer, [0, 0, 320, 180], ${blur} saturate(50%))`,
      'draw(clip-b, [115, 0, 90, 180], saturate(50%))',
    ])
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(clip-a, [0, 0, 320, 180], none)',
      'draw(card, [0, 0], none)',
    ])
  })

  it('an incoming transition layer draws its own fill between the layers', () => {
    const { composer, main, named } = composerFor({
      entries: [fillEntry('e1'), fillEntry('e2', { kind: 'color', color: '#00cc00' })],
    }, true, ['card'])
    composer.drawFrame(
      { source: { tag: 'clip-a' } as unknown as CanvasImageSource, sourceWidth: 640, sourceHeight: 360, time: 0 },
      0,
      0.5,
      {
        layer: portraitLayer('clip-b'),
        index: 1,
        type: 'crossfade',
        progress: 0.5,
      },
    )
    // Outgoing (matching aspect, fill-free) draws bare; the incoming card
    // paints its backdrop under its own fitted media — the preview's card
    // stacking (#259) — and is blended in whole (#1462).
    expect(named.card).toEqual([
      'clear(0, 0, 320, 180)',
      'fill(#00cc00, 0, 0, 320, 180)',
      'draw(clip-b, [115, 0, 90, 180], none)',
    ])
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(clip-a, [0, 0, 320, 180], none)',
      'draw(card, [0, 0], none)',
    ])
  })
})

// An overlay layer whose replay element momentarily cannot supply a frame
// (#319 — a seek after a drift snap, a re-buffer, a decode stall at a busy
// instant). Before this, `drawFrame` skipped the layer for that frame, so it
// vanished from the exported picture and the base showed through; the
// preview never could, because a DOM <video> keeps displaying its last
// decoded frame. These pin the composition through the real composer with a
// fake context, which is where the decision lives.
describe('frame composition of overlay shape masks (#267)', () => {
  const baseEntry = {
    id: 'e1',
    clipId: 'c-base',
    name: 'base.webm',
    duration: 10,
    url: 'blob:base',
    inPoint: 0,
    outPoint: 10,
  }
  // Round-number placement on the 320×180 frame: placed rect (160, 90, 80, 45).
  const overlayFor = (overrides: Partial<VideoOverlay> = {}): VideoOverlay => ({
    id: 'o1',
    clipId: 'c-over',
    name: 'over.webm',
    duration: 10,
    url: 'blob:over',
    offset: 0,
    inPoint: 0,
    outPoint: 10,
    x: 0.5,
    y: 0.5,
    width: 0.25,
    height: 0.25,
    ...overrides,
  })
  const overlayElement = () =>
    ({
      tag: 'over-element',
      readyState: HTMLMediaElement.HAVE_ENOUGH_DATA,
      videoWidth: 160,
      videoHeight: 90,
      currentTime: 0,
    }) as unknown as HTMLVideoElement

  /** The real composer over a 320×180 frame; every buffer a tagged fake. */
  const composerFor = (layer: VideoOverlay) => {
    const main = fakeComposerContext()
    const buffers: { tag: string; ops: string[] }[] = []
    const composer = createFrameComposer({
      context: main.context,
      width: 320,
      height: 180,
      timeline: { entries: [baseEntry], videoOverlays: [layer] },
      stillSources: new Map(),
      overlayReplays: [{ overlay: layer, element: overlayElement() }],
      createCanvas: () => {
        const buffer = fakeComposerContext()
        const record = { tag: `buffer-${buffers.length}`, ops: buffer.ops, width: 0, height: 0 }
        buffers.push(record)
        return {
          get tag() {
            return record.tag
          },
          width: 0,
          height: 0,
          getContext: () => buffer.context,
        } as unknown as HTMLCanvasElement
      },
    })
    return { composer, main, buffers }
  }

  const baseLayer = {
    source: { tag: 'base' } as unknown as CanvasImageSource,
    sourceWidth: 320,
    sourceHeight: 180,
    time: 0,
  }

  it('a mask-free overlay draws straight to the frame — no scratch, byte-identical calls', () => {
    const { composer, main, buffers } = composerFor(overlayFor())
    composer.drawFrame(baseLayer, 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      // The 160×90 picture fills its 16:9-shaped 80×45 card exactly.
      'draw(over-element, [160, 90, 80, 45], none)',
    ])
    // The only buffer is #319's stand-in refresh — no mask scratch exists.
    expect(buffers).toHaveLength(1)
    expect(buffers[0].ops.some((op) => op.startsWith('fillPath('))).toBe(false)
  })

  it('an ellipse mask cuts the painted layer to the inscribed ellipse of the placed rect', () => {
    const { composer, main, buffers } = composerFor(overlayFor({ shapeMask: { kind: 'ellipse' } }))
    composer.drawFrame(baseLayer, 0, 0)

    // The frame receives the scratch buffer, already cut, in place.
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      'draw(buffer-1, [0, 0], none)',
    ])
    // The scratch (buffer-1; buffer-0 is the #319 stand-in): clear, the same
    // overlay paint the unmasked path makes, then the shared rule's inscribed
    // ellipse of the PLACED rectangle (160, 90, 80, 45) filled destination-in
    // — the antialias-safe cut.
    expect(buffers).toHaveLength(2)
    expect(buffers[1].ops).toEqual([
      'clear(0, 0, 320, 180)',
      'draw(over-element, [160, 90, 80, 45], none)',
      'ellipse(200, 112.5, 40, 22.5)',
      'fillPath(#fff, destination-in)',
    ])
  })

  it('a rounded mask fills a rounded rect with the radius fraction of the shorter side', () => {
    const { composer, buffers } = composerFor(
      overlayFor({ shapeMask: { kind: 'rounded', radius: 0.2 } }),
    )
    composer.drawFrame(baseLayer, 0, 0)
    // Placed rect (160, 90, 80, 45); shorter side 45 × 0.2 = 9 — the same
    // roundedCornerRadius the preview's clip-path evaluates (#266).
    expect(buffers[1].ops.slice(-2)).toEqual([
      'roundRect(160, 90, 80, 45, 9)',
      'fillPath(#fff, destination-in)',
    ])
  })

  it('the masked paint composes crop and orientation exactly as the unmasked draw', () => {
    const treatments: Partial<VideoOverlay> = {
      crop: { left: 0.25, right: 0, top: 0, bottom: 0.5 },
      orientation: { rotation: 90 },
      colorAdjustments: { brightness: 1.5 },
    }
    const unmasked = composerFor(overlayFor(treatments))
    unmasked.composer.drawFrame(baseLayer, 0, 0)
    const masked = composerFor(overlayFor({ ...treatments, shapeMask: { kind: 'ellipse' } }))
    masked.composer.drawFrame(baseLayer, 0, 0)

    // Everything after the base draw on the unmasked frame — transforms,
    // filter, kept source rect — reappears verbatim as the scratch paint,
    // between its clear and the mask fill. The mask changes where the layer
    // is cut, never how it is drawn.
    const unmaskedPaint = unmasked.main.ops.slice(2)
    expect(unmaskedPaint.length).toBeGreaterThan(1)
    // The ellipse is inscribed in the picture (#791): the 120×45 kept region
    // turned a quarter is 45×120, letterboxed in the 80×45 box as a
    // 16.875×45 picture centred on (200, 112.5).
    expect(masked.buffers[1].ops).toEqual([
      'clear(0, 0, 320, 180)',
      ...unmaskedPaint,
      'ellipse(200, 112.5, 8.44, 22.5)',
      'fillPath(#fff, destination-in)',
    ])
  })

  it('a border (#697) is a stroke at twice the thickness with the inside removed, under the picture', () => {
    // 0.05 of the 180 px shorter side is 9 px, so the centred stroke is 18.
    const border = { color: '#ff0000', thickness: 0.05 }
    const { composer, main, buffers } = composerFor(overlayFor({ border }))
    composer.drawFrame(baseLayer, 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      'draw(buffer-1, [0, 0], none)',
      // The picture still draws straight to the frame, exactly as unbordered.
      'draw(over-element, [160, 90, 80, 45], none)',
    ])
    expect(buffers[1].ops).toEqual([
      'clear(0, 0, 320, 180)',
      'strokePath(#ff0000, 18, miter)',
      'fillPath(#fff, destination-out)',
    ])
  })

  it('a drop shadow (#698) is cast once from the silhouette off the canvas, cut out where the overlay stands, under the picture', () => {
    // 0.05 of the 180 px shorter side is 9 px: the blur and both offsets.
    const shadow = { color: '#000000', opacity: 0.5, blur: 0.05, offsetX: 0.05, offsetY: -0.05 }
    const { composer, main, buffers } = composerFor(overlayFor({ shadow }))
    composer.drawFrame(baseLayer, 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      // The shadow buffer, composited before the picture draws over it.
      'draw(buffer-2, [0, 0], none)',
      // The picture still draws straight to the frame, exactly as unshadowed.
      'draw(over-element, [160, 90, 80, 45], none)',
    ])
    // The silhouette: the placed rectangle, filled opaque; no border, no stroke.
    expect(buffers[1].ops).toEqual(['clear(0, 0, 320, 180)', 'fillPath(#000, source-over)'])
    // One shadow-casting draw of the silhouette's box (1 px of margin), from
    // 641 px to the left (twice the width, plus one) — its shadow brought
    // back by the offset, 641 + 9 — and then the silhouette cut out.
    expect(buffers[2].ops).toEqual([
      'clear(0, 0, 320, 180)',
      'save',
      'draw(buffer-1, [159, 89, 82, 47, -482, 89, 82, 47], none) shadow(rgba(0, 0, 0, 0.5), 9, 650, -9)',
      'restore',
      'draw(buffer-1, [0, 0], none) destination-out',
    ])
  })

  it('a drop shadow on a bordered ellipse is cast by the ellipse grown by its border, before the border draws', () => {
    const shadow = { color: '#ff0000', opacity: 1, blur: 0, offsetX: 0.05, offsetY: 0.05 }
    const border = { color: '#00ff00', thickness: 0.05 }
    const { composer, main, buffers } = composerFor(
      overlayFor({ shadow, border, shapeMask: { kind: 'ellipse' } }),
    )
    composer.drawFrame(baseLayer, 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      // Shadow, then border, then the masked picture: bottom to top.
      'draw(buffer-2, [0, 0], none)',
      'draw(buffer-1, [0, 0], none)',
      'draw(buffer-1, [0, 0], none)',
    ])
    // The silhouette is the ellipse filled and stroked at twice the border's
    // 9 px, which is the outline the border band itself reaches.
    expect(buffers[1].ops.slice(0, 4)).toEqual([
      'clear(0, 0, 320, 180)',
      'ellipse(200, 112.5, 40, 22.5)',
      'fillPath(#000, source-over)',
      'strokePath(#000, 18, miter)',
    ])
    // The box grows by the border's 9 px too.
    expect(buffers[2].ops).toEqual([
      'clear(0, 0, 320, 180)',
      'save',
      'draw(buffer-1, [150, 80, 100, 65, -491, 80, 100, 65], none) shadow(rgba(255, 0, 0, 1), 0, 650, 9)',
      'restore',
      'draw(buffer-1, [0, 0], none) destination-out',
    ])
  })

  it('a shadow-free overlay allocates no shadow buffer and makes no shadow draw', () => {
    const { composer, main, buffers } = composerFor(overlayFor())
    composer.drawFrame(baseLayer, 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      'draw(over-element, [160, 90, 80, 45], none)',
    ])
    expect(buffers.length).toBeLessThanOrEqual(1)
  })

  it('a border follows an ellipse mask: the same inscribed ellipse stroked, then cleared inside', () => {
    const border = { color: '#00ff00', thickness: 0.05 }
    const { composer, main, buffers } = composerFor(
      overlayFor({ border, shapeMask: { kind: 'ellipse' } }),
    )
    composer.drawFrame(baseLayer, 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      'draw(buffer-1, [0, 0], none)',
      'draw(buffer-1, [0, 0], none)',
    ])
    // The border first, then the masked picture in the same scratch, each
    // composited before the next begins.
    expect(buffers[1].ops).toEqual([
      'clear(0, 0, 320, 180)',
      'ellipse(200, 112.5, 40, 22.5)',
      'strokePath(#00ff00, 18, miter)',
      'ellipse(200, 112.5, 40, 22.5)',
      'fillPath(#fff, destination-out)',
      'clear(0, 0, 320, 180)',
      'draw(over-element, [160, 90, 80, 45], none)',
      'ellipse(200, 112.5, 40, 22.5)',
      'fillPath(#fff, destination-in)',
    ])
  })

  describe('a cropped picture is the outline its mask, border and shadow follow (#791)', () => {
    // Crop 25% off each side of the 160×90 source: an 80×90 kept region,
    // letterboxed in the 80×45 box as a 40×45 picture at (180, 90) — the
    // 20 px either side of it are the transparent gutters.
    const crop = { left: 0.25, right: 0.25, top: 0, bottom: 0 }

    it('the picture draws into the 40×45 rect between the gutters', () => {
      const { composer, main } = composerFor(overlayFor({ crop }))
      composer.drawFrame(baseLayer, 0, 0)
      expect(main.ops.at(-1)).toMatch(/180, 90, 40, 45\], none\)$/)
    })

    it('an ellipse is inscribed in the picture, not the box', () => {
      const { composer, buffers } = composerFor(overlayFor({ crop, shapeMask: { kind: 'ellipse' } }))
      composer.drawFrame(baseLayer, 0, 0)
      expect(buffers[1].ops.slice(-2)).toEqual([
        'ellipse(200, 112.5, 20, 22.5)',
        'fillPath(#fff, destination-in)',
      ])
    })

    it('a rounded mask rounds the picture by its own shorter side', () => {
      const { composer, buffers } = composerFor(
        overlayFor({ crop, shapeMask: { kind: 'rounded', radius: 0.2 } }),
      )
      composer.drawFrame(baseLayer, 0, 0)
      // The picture's shorter side is 40, so 0.2 of it is 8 (the box's would be 9).
      expect(buffers[1].ops.slice(-2)).toEqual([
        'roundRect(180, 90, 40, 45, 8)',
        'fillPath(#fff, destination-in)',
      ])
    })

    it('a border follows the masked picture', () => {
      const border = { color: '#00ff00', thickness: 0.05 }
      const { composer, buffers } = composerFor(
        overlayFor({ crop, border, shapeMask: { kind: 'ellipse' } }),
      )
      composer.drawFrame(baseLayer, 0, 0)
      expect(buffers[1].ops.slice(0, 5)).toEqual([
        'clear(0, 0, 320, 180)',
        'ellipse(200, 112.5, 20, 22.5)',
        'strokePath(#00ff00, 18, miter)',
        'ellipse(200, 112.5, 20, 22.5)',
        'fillPath(#fff, destination-out)',
      ])
    })

    it('a shadow is cast from the picture, so its box is the picture grown by the border', () => {
      const shadow = { color: '#ff0000', opacity: 1, blur: 0, offsetX: 0.05, offsetY: 0.05 }
      const border = { color: '#00ff00', thickness: 0.05 }
      const { composer, buffers } = composerFor(overlayFor({ crop, shadow, border }))
      composer.drawFrame(baseLayer, 0, 0)
      // (180, 90, 40, 45) grown by the border's 9 px and 1 px of margin:
      // 170 to 230 across, 80 to 145 down — not the box's 150 to 250.
      expect(buffers[2].ops).toContain(
        'draw(buffer-1, [170, 80, 60, 65, -471, 80, 60, 65], none) shadow(rgba(255, 0, 0, 1), 0, 650, 9)',
      )
    })
  })

  describe('an overlay\'s picture effects (#872) draw on its own picture', () => {
    // Test definitions in the app's registry, removed after each test: a
    // blur of 0.05 of the card's width, and a vignette.
    const soften = {
      id: 'test-overlay-soften',
      name: 'Test soften',
      params: [],
      look: (_params: Record<string, number>, weight: number) => ({
        filters: [{ kind: 'blur' as const, radius: 0.05 * weight }],
        layers: [],
      }),
    }
    const dim = {
      id: 'test-overlay-dim',
      name: 'Test dim',
      params: [],
      look: (_params: Record<string, number>, weight: number) => ({
        filters: [],
        layers: [{ kind: 'vignette' as const, strength: 0.8 * weight, inner: 0.5 }],
      }),
    }
    afterEach(() => {
      pictureEffectRegistry.unregister(soften.id)
      pictureEffectRegistry.unregister(dim.id)
    })
    /** The composer, with the main context's clip rectangles and gradients recorded too. */
    const recorded = (layer: VideoOverlay) => {
      const result = composerFor(layer)
      const record = (context: CanvasRenderingContext2D, ops: string[]) => {
        Object.assign(context, {
          rect: (x: number, y: number, w: number, h: number) => ops.push(`rect(${x}, ${y}, ${w}, ${h})`),
          clip: () => ops.push('clip'),
        })
      }
      record(result.main.context, result.main.ops)
      return result
    }
    const effect = (type: string, start = 0, end = 10) => ({ id: type, type, start, end, params: {} })

    it('a blur filters the picture draw, sized from the outline and clipped to it', () => {
      pictureEffectRegistry.register(soften)
      const { composer, main } = recorded(overlayFor({ pictureEffects: [effect(soften.id)] }))
      composer.drawFrame(baseLayer, 0, 0)
      // 0.05 of the 80 px outline is 4 px — not of the 320 px frame, which
      // would be 16. The clip is the outline (160, 90, 80, 45), so the
      // blur's spread never reaches the frame around the overlay.
      expect(main.ops.slice(2)).toEqual([
        'save',
        'rect(160, 90, 80, 45)',
        'clip',
        'draw(over-element, [160, 90, 80, 45], blur(4px))',
        'restore',
      ])
    })

    it('outside its on-screen window an effect draws nothing, byte-identical to none', () => {
      pictureEffectRegistry.register(soften)
      // On screen 0..10: a window of 6..9 is not live at sequence time 0.
      const { composer, main } = recorded(overlayFor({ pictureEffects: [effect(soften.id, 6, 9)] }))
      composer.drawFrame(baseLayer, 0, 0)
      expect(main.ops.slice(2)).toEqual(['draw(over-element, [160, 90, 80, 45], none)'])
    })

    it('an unregistered type draws nothing', () => {
      const { composer, main } = recorded(overlayFor({ pictureEffects: [effect('from-a-disabled-plugin')] }))
      composer.drawFrame(baseLayer, 0, 0)
      expect(main.ops.slice(2)).toEqual(['draw(over-element, [160, 90, 80, 45], none)'])
    })

    it('a vignette covers the outline after the picture, not the frame', () => {
      pictureEffectRegistry.register(dim)
      const { composer, main } = recorded(overlayFor({ pictureEffects: [effect(dim.id)] }))
      composer.drawFrame(baseLayer, 0, 0)
      // The gradient's ellipse is centred on the outline (200, 112.5) in a
      // space squashed to its 80×45 aspect, and fills just its box.
      expect(main.ops.slice(2)).toEqual([
        'draw(over-element, [160, 90, 80, 45], none)',
        'save',
        'translate(200, 112.5)',
        'scale(1, 0.5625)',
        'fill(radial, -40, -40, 80, 80)',
        'restore',
      ])
    })

    it('with a shape mask, the vignette is drawn in the scratch before the mask cuts both', () => {
      pictureEffectRegistry.register(dim)
      const { composer, main, buffers } = recorded(
        overlayFor({ shapeMask: { kind: 'ellipse' }, pictureEffects: [effect(dim.id)] }),
      )
      composer.drawFrame(baseLayer, 0, 0)
      expect(main.ops.slice(2)).toEqual(['draw(buffer-1, [0, 0], none)'])
      // The picture, then the vignette over its outline, then the ellipse
      // cut: the darkening stays inside the circle.
      expect(buffers[1].ops).toEqual([
        'clear(0, 0, 320, 180)',
        'draw(over-element, [160, 90, 80, 45], none)',
        'save',
        'translate(200, 112.5)',
        'scale(1, 0.5625)',
        'fill(radial, -40, -40, 80, 80)',
        'restore',
        'ellipse(200, 112.5, 40, 22.5)',
        'fillPath(#fff, destination-in)',
      ])
    })

    it('a cropped overlay\'s effects size from and cover the cropped picture', () => {
      pictureEffectRegistry.register(soften)
      pictureEffectRegistry.register(dim)
      const crop = { left: 0.25, right: 0.25, top: 0, bottom: 0 }
      const { composer, main } = recorded(
        overlayFor({ crop, pictureEffects: [effect(soften.id), effect(dim.id)] }),
      )
      composer.drawFrame(baseLayer, 0, 0)
      // The picture is 40×45 at (180, 90) between the gutters: 0.05 of 40 is 2 px.
      expect(main.ops).toContain('rect(180, 90, 40, 45)')
      expect(main.ops.some((op) => op.endsWith('blur(2px))'))).toBe(true)
      expect(main.ops).toContain('translate(200, 112.5)')
      expect(main.ops).toContain('fill(radial, -20, -20, 40, 40)')
    })

    describe('a pixelate draws its blocks over what of the picture shows (#999)', () => {
      const blocky = {
        id: 'test-overlay-blocky',
        name: 'Test blocky',
        params: [],
        look: () => ({ filters: [{ kind: 'pixelate' as const, block: 0.05 }], layers: [] }),
      }
      afterEach(() => {
        pictureEffectRegistry.unregister(blocky.id)
        vi.restoreAllMocks()
      })
      /**
       * The composer with the pixelate's scratch canvases recorded: each
       * scratch context logs its size when fetched, its transform and its
       * draws, and the main context gains the transform and smoothing the
       * pixelate draw reads from it.
       */
      const pixelated = (layer: VideoOverlay) => {
        pictureEffectRegistry.register(blocky)
        const scratch: string[] = []
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
          const canvas = this as HTMLCanvasElement & { tag?: string }
          canvas.tag = `scratch ${canvas.width}x${canvas.height}`
          const fake = fakeComposerContext()
          fake.ops.length = 0
          Object.assign(fake.context, {
            canvas,
            setTransform: (...args: number[]) => scratch.push(`${canvas.tag}: setTransform(${args.join(', ')})`),
            imageSmoothingEnabled: true,
            imageSmoothingQuality: 'low',
          })
          // Every op the scratch context records goes to the shared log,
          // prefixed with the scratch it was drawn on.
          const push = fake.ops.push.bind(fake.ops)
          fake.ops.push = (...items: string[]) => {
            scratch.push(...items.map((item) => `${canvas.tag}: ${item}`))
            return push(...items)
          }
          return fake.context as unknown as RenderingContext
        } as unknown as HTMLCanvasElement['getContext'])
        const result = recorded(layer)
        Object.assign(result.main.context, {
          getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
          setTransform: () => {},
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'low',
        })
        return { ...result, scratch }
      }

      it('unzoomed: the blocks cover the outline, in a grid of its size', () => {
        const { composer, main, scratch } = pixelated(overlayFor({ pictureEffects: [effect(blocky.id)] }))
        composer.drawFrame(baseLayer, 0, 0)
        // Clipped to the outline (160, 90, 80, 45), the 20×11 grid is drawn
        // back over the outline: 0.05 of its 80 px is a 4 px block.
        expect(main.ops.slice(2)).toEqual([
          'save',
          'rect(160, 90, 80, 45)',
          'clip',
          'save',
          'draw(scratch 20x11, [160, 90, 80, 45], none)',
          'restore',
          'restore',
        ])
        // The picture went into an outline-sized scratch, its corner the
        // scratch's origin, and that was halved twice into the grid, so that
        // every pixel counts in its block (#1476), on canvases of the default
        // 300×150, which these sizes fit.
        expect(scratch).toEqual([
          'scratch 80x45: setTransform(1, 0, 0, 1, 0, 0)',
          'scratch 80x45: clear(0, 0, 80, 45)',
          'scratch 20x11: setTransform(1, 0, 0, 1, 0, 0)',
          'scratch 20x11: clear(0, 0, 20, 11)',
          'scratch 80x45: setTransform(1, 0, 0, 1, -160, -90)',
          'scratch 80x45: draw(over-element, [160, 90, 80, 45], none)',
          'scratch 300x150: clear(0, 0, 80, 44)',
          'scratch 300x150: draw(scratch 80x45, [0, 0, 80, 45, 0, 0, 80, 44], none)',
          'scratch 300x150: clear(0, 0, 40, 22)',
          'scratch 300x150: draw(scratch 300x150, [0, 0, 80, 44, 0, 0, 40, 22], none)',
          'scratch 20x11: draw(scratch 300x150, [0, 0, 40, 22, 0, 0, 20, 11], none)',
        ])
      })

      it('zoomed and letterboxed: the blocks cover the zoomed picture in the rectangle, at the same size', () => {
        // Placed (160, 90, 80, 90): the 80×45 picture is letterboxed at
        // y 112.5. Zoomed 2× about the centre it is 160×90 at (120, 90),
        // which fills the whole rectangle, gutters included.
        const zoomed = overlayFor({
          height: 0.5,
          zooms: [{ id: 'z', start: 0, rampIn: 0, hold: 10, rampOut: 0, scale: 2, centerX: 0.5, centerY: 0.5 }],
          pictureEffects: [effect(blocky.id)],
        })
        const { composer, main, scratch } = pixelated(zoomed)
        composer.drawFrame(baseLayer, 0, 0)
        // The blocks go back over the visible picture (160, 90, 80, 90), not
        // the 80×45 outline, so the gutters keep the zoomed picture. The
        // grid is 20×23: still 4 px blocks, 0.05 of the outline's width.
        expect(main.ops.slice(2)).toEqual([
          'save',
          'rect(160, 90, 80, 90)',
          'clip',
          'save',
          'draw(scratch 20x23, [160, 90, 80, 90], none)',
          'restore',
          'restore',
        ])
        expect(scratch).toEqual([
          'scratch 80x90: setTransform(1, 0, 0, 1, 0, 0)',
          'scratch 80x90: clear(0, 0, 80, 90)',
          'scratch 20x23: setTransform(1, 0, 0, 1, 0, 0)',
          'scratch 20x23: clear(0, 0, 20, 23)',
          'scratch 80x90: setTransform(1, 0, 0, 1, -160, -90)',
          'scratch 80x90: draw(over-element, [120, 90, 160, 90], none)',
          'scratch 300x150: clear(0, 0, 80, 46)',
          'scratch 300x150: draw(scratch 80x90, [0, 0, 80, 90, 0, 0, 80, 46], none)',
          'scratch 300x150: clear(0, 0, 40, 23)',
          'scratch 300x150: draw(scratch 300x150, [0, 0, 80, 46, 0, 0, 40, 23], none)',
          'scratch 20x23: draw(scratch 300x150, [0, 0, 40, 23, 0, 0, 20, 23], none)',
        ])
      })
    })
  })
})


describe('an unready overlay element draws its last frame (#319)', () => {
  const overlay: VideoOverlay = {
    id: 'o1',
    clipId: 'c-over',
    name: 'over.webm',
    duration: 10,
    url: 'blob:over',
    offset: 0,
    inPoint: 0,
    outPoint: 10,
    x: 0.62,
    y: 0.62,
    width: 0.35,
    height: 0.35,
  }

  const baseEntry = {
    id: 'e1',
    clipId: 'c-base',
    name: 'base.webm',
    duration: 10,
    url: 'blob:base',
    inPoint: 0,
    outPoint: 10,
  }

  /** A replay element stand-in whose readiness the test drives frame by frame. */
  interface FakeOverlayElement {
    tag: string
    readyState: number
    videoWidth: number
    videoHeight: number
    currentTime: number
  }
  const fakeOverlayElement = (tag = 'over-element'): FakeOverlayElement => ({
    tag,
    readyState: HTMLMediaElement.HAVE_ENOUGH_DATA,
    videoWidth: 160,
    videoHeight: 90,
    currentTime: 0,
  })

  /**
   * The real composer over a 320×180 frame with one overlay layer. Every
   * off-screen buffer it asks for is a tagged fake recording its own ops, so
   * the copy into the stand-in is observable separately from the frame draw.
   */
  const composerFor = (
    element: FakeOverlayElement,
    layer: VideoOverlay = overlay,
    timeline: TimelineState = { entries: [baseEntry], videoOverlays: [layer] },
  ) => {
    const main = fakeComposerContext()
    const buffers: { tag: string; ops: string[]; width: number; height: number }[] = []
    const composer = createFrameComposer({
      context: main.context,
      width: 320,
      height: 180,
      timeline,
      stillSources: new Map(),
      overlayReplays: [{ overlay: layer, element: element as unknown as HTMLVideoElement }],
      createCanvas: () => {
        const buffer = fakeComposerContext()
        const record = { tag: `stand-in-${buffers.length}`, ops: buffer.ops, width: 0, height: 0 }
        buffers.push(record)
        return {
          get tag() {
            return record.tag
          },
          get width() {
            return record.width
          },
          set width(value: number) {
            record.width = value
          },
          get height() {
            return record.height
          },
          set height(value: number) {
            record.height = value
          },
          getContext: () => buffer.context,
        } as unknown as HTMLCanvasElement
      },
    })
    return { composer, main, buffers }
  }

  /** The base layer: a 320×180 source filling the frame, so overlay ops stand out. */
  const baseLayer = {
    source: { tag: 'base' } as unknown as CanvasImageSource,
    sourceWidth: 320,
    sourceHeight: 180,
    time: 0,
  }

  const overlayOps = (ops: string[]) => ops.filter((op) => op.startsWith('draw(') && !op.includes('(base,'))

  it('repeats the last frame instead of dropping the layer', () => {
    const element = fakeOverlayElement()
    const { composer, main } = composerFor(element)

    // A frame the element can supply: the live element is drawn.
    composer.drawFrame(baseLayer, 0, 0)
    const ready = overlayOps(main.ops)
    expect(ready).toHaveLength(1)
    expect(ready[0]).toContain('over-element')

    // The next frame it cannot — a seeking element reports HAVE_METADATA.
    element.readyState = HTMLMediaElement.HAVE_METADATA
    composer.drawFrame(baseLayer, 0, 0.033)

    // The layer is still in the picture, from the frame it last supplied,
    // in exactly the place and size the live element occupied.
    const stalled = overlayOps(main.ops)
    expect(stalled).toHaveLength(2)
    expect(stalled[1]).toBe(ready[0].replace('over-element', 'stand-in-0'))
  })

  it('keeps the stand-in current rather than freezing the first frame', () => {
    const element = fakeOverlayElement()
    const { composer, buffers } = composerFor(element)

    composer.drawFrame(baseLayer, 0, 0)
    composer.drawFrame(baseLayer, 0, 0.033)
    composer.drawFrame(baseLayer, 0, 0.066)

    // One stand-in, refreshed from the element on every frame it could
    // supply — so the fallback is the previous picture, not an old one.
    expect(buffers).toHaveLength(1)
    expect(buffers[0].ops.filter((op) => op.startsWith('draw('))).toEqual([
      'draw(over-element, [0, 0, 160, 90], none)',
      'draw(over-element, [0, 0, 160, 90], none)',
      'draw(over-element, [0, 0, 160, 90], none)',
    ])
    expect(buffers[0].width).toBe(160)
    expect(buffers[0].height).toBe(90)
  })

  it('draws the element again once it can supply a frame', () => {
    const element = fakeOverlayElement()
    const { composer, main } = composerFor(element)

    composer.drawFrame(baseLayer, 0, 0)
    element.readyState = HTMLMediaElement.HAVE_METADATA
    composer.drawFrame(baseLayer, 0, 0.033)
    element.readyState = HTMLMediaElement.HAVE_ENOUGH_DATA
    composer.drawFrame(baseLayer, 0, 0.066)

    const ops = overlayOps(main.ops)
    expect(ops).toHaveLength(3)
    expect(ops[2]).toContain('over-element')
  })

  it('skips a layer whose element has never supplied a frame', () => {
    const element = fakeOverlayElement()
    element.readyState = HTMLMediaElement.HAVE_NOTHING
    element.videoWidth = 0
    element.videoHeight = 0
    const { composer, main, buffers } = composerFor(element)

    composer.drawFrame(baseLayer, 0, 0)

    // Nothing truthful to draw, so the layer is skipped exactly as before —
    // and no stand-in is allocated for a layer that never had a picture.
    expect(overlayOps(main.ops)).toEqual([])
    expect(buffers).toEqual([])
  })

  it('holds the cued frame, so a first frame that finds the element seeking still draws it (#898)', () => {
    const element = fakeOverlayElement()
    const { composer, main, buffers } = composerFor(element)

    // Cued, before the first frame: the copy is taken from the element.
    composer.holdOverlayFrames(0)
    expect(buffers).toHaveLength(1)
    expect(buffers[0].ops.filter((op) => op.startsWith('draw('))).toEqual([
      'draw(over-element, [0, 0, 160, 90], none)',
    ])
    expect(main.ops).toEqual([])

    // The first tick's sync starts a seek: the element reports HAVE_METADATA
    // on the very first frame drawn.
    element.readyState = HTMLMediaElement.HAVE_METADATA
    composer.drawFrame(baseLayer, 0, 0)
    const first = overlayOps(main.ops)
    expect(first).toHaveLength(1)
    expect(first[0]).toContain('stand-in-0')
  })

  it('without the held frame, that first frame loses the layer (#898)', () => {
    // The defect, pinned so the test above is seen to matter: the same
    // first frame with nothing held skips the overlay.
    const element = fakeOverlayElement()
    const { composer, main } = composerFor(element)
    element.readyState = HTMLMediaElement.HAVE_METADATA
    composer.drawFrame(baseLayer, 0, 0)
    expect(overlayOps(main.ops)).toEqual([])
  })

  it('holds nothing for an element cued away from the frame due (#898)', () => {
    // A range starting 5 s into the overlay is due source 5 on its first
    // frame. An element left at the in-point, 0, is not that picture, so
    // nothing is held and the first frame skips it. (`exportTimeline` cues
    // to the frame due, #901; this pins the composer's own guard.)
    const element = fakeOverlayElement()
    const { composer, main, buffers } = composerFor(element)
    composer.holdOverlayFrames(5)
    expect(buffers).toEqual([])
    element.readyState = HTMLMediaElement.HAVE_METADATA
    composer.drawFrame(baseLayer, 0, 5)
    expect(overlayOps(main.ops)).toEqual([])
  })

  it('holds the in-point for an overlay that starts after the first frame (#898)', () => {
    // Before its window the overlay is due its in-point, which is what it
    // is cued to and what it shows when it appears.
    const element = fakeOverlayElement()
    const { composer, buffers } = composerFor(element, { ...overlay, offset: 2 })
    composer.holdOverlayFrames(0)
    expect(buffers).toHaveLength(1)
  })

  it('holds nothing for an element whose cue never decoded a frame (#898)', () => {
    const element = fakeOverlayElement()
    element.readyState = HTMLMediaElement.HAVE_METADATA
    element.videoWidth = 0
    element.videoHeight = 0
    const { composer, main, buffers } = composerFor(element)
    composer.holdOverlayFrames(0)
    composer.drawFrame(baseLayer, 0, 0)
    expect(buffers).toEqual([])
    expect(overlayOps(main.ops)).toEqual([])
  })

  it('the repeated frame carries the layer’s crop and orientation, not the raw source', () => {
    const element = fakeOverlayElement()
    const layer: VideoOverlay = {
      ...overlay,
      crop: { left: 0.25, right: 0, top: 0, bottom: 0.5 },
      orientation: { rotation: 90 },
    }
    const { composer, main } = composerFor(element, layer)

    composer.drawFrame(baseLayer, 0, 0)
    const ready = main.ops.slice()
    element.readyState = HTMLMediaElement.HAVE_METADATA
    composer.drawFrame(baseLayer, 0, 0.033)
    const stalled = main.ops.slice(ready.length)

    // Every op of the stalled frame matches the ready frame's — the same
    // transforms, the same source rectangle, the same destination — with the
    // stand-in standing in for the element. A fallback drawn from different
    // geometry would be a visible jump, which is the defect in another form.
    expect(stalled).toEqual(ready.map((op) => op.replace('over-element', 'stand-in-0')))
    expect(stalled.some((op) => op.startsWith('rotate('))).toBe(true)
  })
})

describe('exportOutputFrame (#274)', () => {
  // The export's frame derivation: the one line the pipeline sizes its
  // canvas by. The geometry itself (containment, minimality, exact aspect)
  // is pinned in frameSize.test.ts; these pin what the *export* does with
  // it — the preset flows in, Auto stays the source rule, and the modal's
  // manual override wins over both.
  const dims = [
    { width: 640, height: 360 },
    { width: 320, height: 240 },
  ]

  it('Auto derives the source rule unchanged', () => {
    expect(exportOutputFrame({ entries: [] }, dims)).toEqual(outputFrameSize(dims))
  })

  it('a fixed preset reshapes through the shared rule, for every preset', () => {
    for (const { id } of CANVAS_PRESETS) {
      expect(exportOutputFrame({ entries: [], canvasPreset: id }, dims)).toEqual(
        presetFrame(outputFrameSize(dims), id),
      )
    }
  })

  it('a manual override wins over the preset — one export, whatever the canvas says (#179)', () => {
    const override = { width: 854, height: 480 }
    expect(exportOutputFrame({ entries: [], canvasPreset: '9:16' }, dims, override)).toEqual(
      override,
    )
  })

  it('no usable source falls back to the fallback frame, reshaped by the preset', () => {
    expect(exportOutputFrame({ entries: [], canvasPreset: '1:1' }, [])).toEqual(
      presetFrame(FALLBACK_FRAME, '1:1'),
    )
    expect(exportOutputFrame({ entries: [] }, [])).toEqual(FALLBACK_FRAME)
  })
})

describe('export range (#385)', () => {
  const entry = (id: string, duration: number, inPoint = 0, outPoint = duration) => ({
    id,
    clipId: `clip-${id}`,
    name: `${id}.webm`,
    duration,
    url: `blob:${id}`,
    inPoint,
    outPoint,
  })

  describe('markedExportRange', () => {
    it('offers no range until both marks are set the right way round', () => {
      expect(markedExportRange(null, null, 10)).toBeNull()
      expect(markedExportRange(2, null, 10)).toBeNull()
      expect(markedExportRange(null, 8, 10)).toBeNull()
      // Inverted and empty pairs offer nothing — the stated UI rule: the
      // marks stay set, but no range exists until they are corrected.
      expect(markedExportRange(8, 2, 10)).toBeNull()
      expect(markedExportRange(5, 5, 10)).toBeNull()
      expect(markedExportRange(2, 8, 0)).toBeNull()
    })

    it('clamps the out mark to the current total, and drops a range that starts past it', () => {
      // An edit shortened the sequence after the marks were set: what
      // remains of the range still exports.
      expect(markedExportRange(2, 8, 6)).toEqual({ start: 2, end: 6 })
      // The whole range fell off the end: nothing to offer.
      expect(markedExportRange(7, 9, 6)).toBeNull()
      expect(markedExportRange(6, 9, 6)).toBeNull()
    })

    it('passes a range inside the sequence through unchanged', () => {
      expect(markedExportRange(1.5, 4.25, 10)).toEqual({ start: 1.5, end: 4.25 })
    })
  })

  describe('resolveExportRange', () => {
    it('is null when no range was requested — the whole sequence exports', () => {
      expect(resolveExportRange(10, undefined)).toBeNull()
    })

    it('clamps both ends into the sequence', () => {
      expect(resolveExportRange(10, { start: -1, end: 12 })).toEqual({ start: 0, end: 10 })
      expect(resolveExportRange(10, { start: 2, end: 8 })).toEqual({ start: 2, end: 8 })
    })

    it('refuses a range that collapses under the clamp instead of exporting an empty file', () => {
      expect(() => resolveExportRange(5, { start: 6, end: 9 })).toThrow(/marked range/)
      expect(() => resolveExportRange(5, { start: 3, end: 3 })).toThrow(/marked range/)
    })
  })

  describe('exportProgressFraction', () => {
    it('measures against the exported window, not the whole sequence', () => {
      // Whole sequence: the old sequenceTime/total fraction.
      expect(exportProgressFraction(5, 0, 10)).toBeCloseTo(0.5, 6)
      // A 2 s range starting at 6: halfway through the range is 50%, however
      // early or late in the sequence the range sits.
      expect(exportProgressFraction(7, 6, 8)).toBeCloseTo(0.5, 6)
      expect(exportProgressFraction(6, 6, 8)).toBe(0)
      expect(exportProgressFraction(8, 6, 8)).toBe(1)
    })
  })

  describe('exportRangeCue', () => {
    it('starts mid-entry with the output seconds into that entry', () => {
      const timeline = { entries: [entry('e1', 10), entry('e2', 10)] }
      expect(exportRangeCue(timeline, 3.5)).toEqual({ index: 0, outputInto: 3.5 })
      expect(exportRangeCue(timeline, 13.5)).toEqual({ index: 1, outputInto: 3.5 })
    })

    it('lands a hard-cut boundary at the later entry, like playback', () => {
      const timeline = { entries: [entry('e1', 10), entry('e2', 10)] }
      expect(exportRangeCue(timeline, 10)).toEqual({ index: 1, outputInto: 0 })
    })

    it('lands mid-transition in the outgoing entry, so the loop renders the blend', () => {
      const timeline: TimelineState = {
        entries: [entry('e1', 10), entry('e2', 10)],
        transitions: [{ beforeId: 'e1', afterId: 'e2', type: 'crossfade', duration: 2 }],
      }
      // The overlap covers sequence [8, 10): e2 starts at 8, e1 plays to 10.
      const cue = exportRangeCue(timeline, 9)
      expect(cue).toEqual({ index: 0, outputInto: 9 })
      // Right after the overlap the incoming entry is 2s in: 11 − 8 = 3.
      expect(exportRangeCue(timeline, 11)).toEqual({ index: 1, outputInto: 3 })
    })

    it('maps a remapped entry through the same output currency playback uses', () => {
      // e1's second half plays at half speed: output duration 5 + 10 = 15.
      const timeline: TimelineState = {
        entries: [entry('e1', 10)],
        remaps: [{ id: 'r1', entryId: 'e1', kind: 'speed', start: 5, end: 10, factor: 0.5 }],
      }
      const cue = exportRangeCue(timeline, 9)
      expect(cue).toEqual({ index: 0, outputInto: 9 })
      // The loop cues via initialRemapReplay(trimmed, effects, outputInto):
      // the source instant it lands on must be exactly where playback's own
      // locateInSequence puts the same sequence time — 9 output seconds is
      // 5 + 4·0.5 = 7 source seconds into the entry.
      const initial = initialRemapReplay(10, timeline.remaps ?? [], cue.outputInto)
      expect(initial.relSource).toBeCloseTo(7, 6)
      const location = locateInSequence(timeline, 9)
      expect(location).not.toBeNull()
      expect(location!.sourceTime).toBeCloseTo(initial.relSource, 6)
    })
  })
})

describe('untilCurrentData: a cue waits for a decoded frame (#612)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  /** A detached <video> whose readyState the test sets. */
  const videoAt = (readyState: number) => {
    const element = document.createElement('video')
    let state = readyState
    Object.defineProperty(element, 'readyState', { get: () => state })
    return {
      element,
      set: (next: number) => {
        state = next
      },
    }
  }

  /** Whether `promise` has settled after pending microtasks run. */
  const settledYet = async (promise: Promise<unknown>) => {
    let settled = false
    promise.then(
      () => (settled = true),
      () => (settled = true),
    )
    await Promise.resolve()
    await Promise.resolve()
    return settled
  }

  it('resolves at once for an element that already holds a frame', async () => {
    const { element } = videoAt(HTMLMediaElement.HAVE_CURRENT_DATA)
    await expect(settledYet(untilCurrentData(element))).resolves.toBe(true)
  })

  it('waits at HAVE_METADATA, and resolves on loadeddata once a frame is decoded', async () => {
    // Firefox's state at the export's first draw before #612: metadata only.
    const video = videoAt(HTMLMediaElement.HAVE_METADATA)
    const waiting = untilCurrentData(video.element)
    expect(await settledYet(waiting)).toBe(false)
    video.set(HTMLMediaElement.HAVE_ENOUGH_DATA)
    video.element.dispatchEvent(new Event('loadeddata'))
    await expect(waiting).resolves.toBeUndefined()
  })

  it('ignores an event that leaves the element still without a frame', async () => {
    const video = videoAt(HTMLMediaElement.HAVE_METADATA)
    const waiting = untilCurrentData(video.element)
    video.element.dispatchEvent(new Event('seeked'))
    expect(await settledYet(waiting)).toBe(false)
    // A seek returning to a decoded frame is announced by seeked alone:
    // loadeddata fires only once per load.
    video.set(HTMLMediaElement.HAVE_CURRENT_DATA)
    video.element.dispatchEvent(new Event('seeked'))
    await expect(waiting).resolves.toBeUndefined()
  })

  it('rejects when the element errors, and with the abort error when the signal aborts', async () => {
    const errored = videoAt(HTMLMediaElement.HAVE_METADATA)
    const failing = untilCurrentData(errored.element)
    errored.element.dispatchEvent(new Event('error'))
    await expect(failing).rejects.toThrow('failed to load')

    const controller = new AbortController()
    const aborted = untilCurrentData(
      videoAt(HTMLMediaElement.HAVE_METADATA).element,
      controller.signal,
      () => new Error('canceled'),
    )
    controller.abort()
    await expect(aborted).rejects.toThrow('canceled')
  })

  it('goes on without a frame after the bound, so a source that never decodes cannot hang the export', async () => {
    vi.useFakeTimers()
    const waiting = untilCurrentData(videoAt(HTMLMediaElement.HAVE_METADATA).element)
    await vi.advanceTimersByTimeAsync(CURRENT_DATA_TIMEOUT_MS - 1)
    expect(await settledYet(waiting)).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(waiting).resolves.toBeUndefined()
  })
})

describe('the export holds a base element\'s last frame across a stall (#635)', () => {
  // Firefox paints nothing for an element at readyState 1 mid-seek, where
  // Chromium paints its retained frame, so the base layer recorded black
  // frames there. The export loop draws the base (and a transition's
  // incoming layer) through `heldVideoFrame`, which falls back to a copy of
  // the last frame the element supplied, as overlays have since #319.

  interface FakeBaseElement {
    tag: string
    readyState: number
    videoWidth: number
    videoHeight: number
    currentTime: number
    currentSrc: string
  }
  const fakeBaseElement = (): FakeBaseElement => ({
    tag: 'base-element',
    readyState: HTMLMediaElement.HAVE_ENOUGH_DATA,
    videoWidth: 320,
    videoHeight: 180,
    currentTime: 1.5,
    currentSrc: 'blob:first',
  })

  const composerWith = () => {
    const buffers: { tag: string; ops: string[]; width: number; height: number }[] = []
    const composer = createFrameComposer({
      context: fakeComposerContext().context,
      width: 320,
      height: 180,
      timeline: { entries: [] },
      stillSources: new Map(),
      overlayReplays: [],
      createCanvas: () => {
        const buffer = fakeComposerContext()
        const record = { tag: `held-${buffers.length}`, ops: buffer.ops, width: 0, height: 0 }
        buffers.push(record)
        return {
          get tag() {
            return record.tag
          },
          get width() {
            return record.width
          },
          set width(value: number) {
            record.width = value
          },
          get height() {
            return record.height
          },
          set height(value: number) {
            record.height = value
          },
          getContext: () => buffer.context,
        } as unknown as HTMLCanvasElement
      },
    })
    return { composer, buffers }
  }
  const tagOf = (source: CanvasImageSource) => (source as unknown as { tag: string }).tag

  it('draws the live element while it can supply a frame, copying it as it goes', () => {
    const element = fakeBaseElement()
    const { composer, buffers } = composerWith()

    const layer = composer.heldVideoFrame(element as unknown as HTMLVideoElement)

    expect(tagOf(layer.source)).toBe('base-element')
    expect(layer).toMatchObject({ sourceWidth: 320, sourceHeight: 180, time: 1.5 })
    expect(buffers).toHaveLength(1)
    expect(buffers[0].ops.filter((op) => op.startsWith('draw('))).toEqual([
      'draw(base-element, [0, 0, 320, 180], none)',
    ])
  })

  it('draws the held copy while the element is below HAVE_CURRENT_DATA, then the element again', () => {
    const element = fakeBaseElement()
    const { composer } = composerWith()
    composer.heldVideoFrame(element as unknown as HTMLVideoElement)

    // A seek in Firefox: readyState 1, and the element would paint nothing.
    element.readyState = HTMLMediaElement.HAVE_METADATA
    element.currentTime = 1.505
    const stalled = composer.heldVideoFrame(element as unknown as HTMLVideoElement)
    expect(tagOf(stalled.source)).toBe('held-0')
    // Same intrinsic size, so the held frame lands exactly where the live
    // one did; the layer time is still the element's, for its zoom.
    expect(stalled).toMatchObject({ sourceWidth: 320, sourceHeight: 180, time: 1.505 })

    element.readyState = HTMLMediaElement.HAVE_ENOUGH_DATA
    expect(tagOf(composer.heldVideoFrame(element as unknown as HTMLVideoElement).source)).toBe(
      'base-element',
    )
  })

  it('does not hold a frame of the previous source once the element is re-pointed', () => {
    const element = fakeBaseElement()
    const { composer } = composerWith()
    composer.heldVideoFrame(element as unknown as HTMLVideoElement)

    // The next sequence entry: same replay element, new source, not decoded
    // yet. A frame of the first clip is not this clip's frame.
    element.currentSrc = 'blob:second'
    element.readyState = HTMLMediaElement.HAVE_METADATA
    expect(tagOf(composer.heldVideoFrame(element as unknown as HTMLVideoElement).source)).toBe(
      'base-element',
    )
  })

  it('draws an element that has never decoded a frame as before, allocating nothing', () => {
    const element = fakeBaseElement()
    element.readyState = HTMLMediaElement.HAVE_NOTHING
    element.videoWidth = 0
    element.videoHeight = 0
    const { composer, buffers } = composerWith()

    expect(tagOf(composer.heldVideoFrame(element as unknown as HTMLVideoElement).source)).toBe(
      'base-element',
    )
    expect(buffers).toEqual([])
  })

  it('leaves videoFrame, the snapshot\'s path, drawing the element whatever its readiness', () => {
    const element = fakeBaseElement()
    const { composer, buffers } = composerWith()
    composer.videoFrame(element as unknown as HTMLVideoElement)
    element.readyState = HTMLMediaElement.HAVE_METADATA

    expect(tagOf(composer.videoFrame(element as unknown as HTMLVideoElement).source)).toBe(
      'base-element',
    )
    expect(buffers).toEqual([])
  })
})

describe('the export loads the fonts its text uses before it draws (#859)', () => {
  const textTimeline = (font: string): TimelineState => ({
    entries: [{ id: 'e1', clipId: 'c1', name: 'a.webm', duration: 2, url: 'blob:a', inPoint: 0, outPoint: 2 }],
    transitions: [],
    zooms: [],
    texts: [{ ...DEFAULT_TEXT, id: 't1', font }],
  })
  // The first thing the export creates is a replay element, long before any
  // frame is drawn; the stub records when that happens and stops the export
  // there, so the test observes the order without a media pipeline.
  const stoppingAtFirstElement = () => {
    const created = vi.fn((): HTMLVideoElement => {
      throw new Error('stopped at the first element')
    })
    return created
  }

  it('waits for a registered font\'s loader before creating or drawing anything', async () => {
    const registry = new FontRegistry()
    registerCoreFonts(registry)
    let settle = () => {}
    const load = vi.fn(() => new Promise<void>((resolve) => (settle = resolve)))
    registry.register({ id: 'pack-script', label: 'Script', stack: 'cursive', load })
    const createVideo = stoppingAtFirstElement()

    const exported = exportTimeline(textTimeline('pack-script'), {
      sink: {} as never,
      createVideo,
      fonts: registry,
    })
    const outcome = exported.catch((error: Error) => error.message)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(load).toHaveBeenCalledTimes(1)
    expect(createVideo).not.toHaveBeenCalled()

    settle()
    expect(await outcome).toBe('stopped at the first element')
    expect(createVideo).toHaveBeenCalled()
  })

  it('waits for nothing with only the core fonts', async () => {
    const createVideo = stoppingAtFirstElement()
    const exported = exportTimeline(textTimeline('serif'), { sink: {} as never, createVideo })
    await expect(exported).rejects.toThrow('stopped at the first element')
    expect(createVideo).toHaveBeenCalled()
  })

  it('an audio-only file loads no font: it draws no text', async () => {
    const registry = new FontRegistry()
    const load = vi.fn(() => new Promise<void>(() => {}))
    registry.register({ id: 'pack-script', label: 'Script', stack: 'cursive', load })
    const createVideo = stoppingAtFirstElement()
    const exported = exportTimeline(textTimeline('pack-script'), {
      sink: {} as never,
      audioOnly: true,
      createVideo,
      fonts: registry,
    })
    await expect(exported).rejects.toThrow('stopped at the first element')
    expect(load).not.toHaveBeenCalled()
  })
})

describe('an overlay pixelate area and its grid (#999, #872)', () => {
  // #999's placement in a 640 × 360 frame: a 224 × 216 rectangle with the
  // 224 × 126 picture letterboxed in it.
  const placed = { x: 396.8, y: 126, width: 224, height: 216 }
  const outline = { x: 396.8, y: 171, width: 224, height: 126 }
  const pixelate = [{ kind: 'pixelate' as const, block: 0.05 }]

  it('is the outline itself unzoomed, and the zoomed picture inside the rectangle zoomed', () => {
    const unzoomed = { scale: 1, centerX: 0.5, centerY: 0.5 }
    expect(overlayPixelateArea(outline, outline, placed, unzoomed)).toBe(outline)
    const zoom = { scale: 2, centerX: 0.5, centerY: 0.5 }
    const dest = zoomRectWithin(outline, zoom, placed)
    const area = overlayPixelateArea(outline, dest, placed, zoom)
    for (const key of ['x', 'y', 'width', 'height'] as const) expect(area[key]).toBeCloseTo(placed[key], 9)
  })

  it("keeps the outline's block over a larger area: 20 columns over 224 px either way, and rows from the area's height", () => {
    expect(pixelateAreaGrid(pixelate, outline, outline)).toEqual({ columns: 20, rows: 11 })
    expect(pixelateAreaGrid(pixelate, outline, placed)).toEqual({ columns: 20, rows: 19 })
    // A narrower area than the outline: the block is a larger share of it.
    expect(pixelateAreaGrid(pixelate, outline, { width: 112, height: 216 })).toEqual({ columns: 10, rows: 19 })
  })

  it('is null for a look that does not pixelate', () => {
    expect(pixelateAreaGrid([{ kind: 'blur', radius: 0.01 }], outline, placed)).toBeNull()
  })
})

// What a transition leaves of a card, worked out on one pixel that every draw
// covers, and that lies on the edge of every clip, which covers half of it: the canvas's own source-over, source-atop and lighter, at the alpha
// each draw is made at. The lists of draws above cannot tell a redaction that
// hides from one that is blended away (#1462).
describe('a transition blends a clip with everything on it, as one picture (#1462)', () => {
  type Pixel = [number, number, number, number]

  const parse = (style: string): Pixel => {
    const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(style)?.[1]
    if (hex === undefined) throw new Error(`a fill this test cannot read: ${style}`)
    const six = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex
    return [0, 2, 4].map((at) => parseInt(six.slice(at, at + 2), 16)).concat(1) as Pixel
  }

  /** A canvas of one pixel, premultiplied. */
  const pixelCanvas = () => {
    let pixel: Pixel = [0, 0, 0, 0]
    let cover = 1
    const paint = ([r, g, b, a]: Pixel) => {
      const strength = context.globalAlpha * cover
      const alpha = a * strength
      const over = context.globalCompositeOperation === 'lighter' ? 1 : 1 - alpha
      if (!['lighter', 'source-over'].includes(context.globalCompositeOperation)) {
        throw new Error(`a blend this test cannot do: ${context.globalCompositeOperation}`)
      }
      const source = [r * strength, g * strength, b * strength, alpha]
      pixel = pixel.map((value, index) => Math.min(value * over + source[index], index === 3 ? 1 : 255)) as Pixel
    }
    const saved: { alpha: number; blend: string; fill: string; cover: number }[] = []
    const context = {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      filter: 'none',
      canvas: undefined as unknown,
      save: () => saved.push({ alpha: context.globalAlpha, blend: context.globalCompositeOperation, fill: context.fillStyle, cover }),
      restore: () => {
        const state = saved.pop()!
        cover = state.cover
        Object.assign(context, { globalAlpha: state.alpha, globalCompositeOperation: state.blend, fillStyle: state.fill })
      },
      clip: () => { cover /= 2 },
      clearRect: () => { pixel = [0, 0, 0, 0] },
      fillRect: () => paint(parse(context.fillStyle)),
      drawImage: (source: { pixel: Pixel }) => paint(source.pixel),
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      ...Object.fromEntries(
        ['translate', 'rotate', 'scale', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'rect', 'ellipse'].map(
          (name) => [name, () => {}],
        ),
      ),
    }
    const canvas = { width: 0, height: 0, getContext: () => context, get pixel() { return pixel } }
    context.canvas = canvas
    return canvas
  }

  const BLUE: Pixel = [0, 0, 200, 1]
  const GREEN: Pixel = [0, 200, 0, 1]
  const hidden = [
    { id: 'r', left: 0, top: 0, width: 1, height: 1, start: 0, end: 4, style: 'solid' as const, color: '#000000' },
  ]
  type Entry = TimelineState['entries'][number]
  const entry = (id: string, overrides: Partial<Entry>): Entry => ({
    id, clipId: id, name: `${id}.webm`, duration: 4, url: `blob:${id}`, inPoint: 0, outPoint: 4, ...overrides,
  })

  /** The pixel at `progress` of a transition from a blue clip to a green one. */
  const pixelAt = (type: string, progress: number, outgoing: Partial<Entry>, incoming: Partial<Entry>) => {
    const frame = pixelCanvas()
    const picture = (pixel: Pixel, time: number) => ({
      source: { pixel } as unknown as CanvasImageSource, sourceWidth: 90, sourceHeight: 180, time,
    })
    createFrameComposer({
      context: frame.getContext() as unknown as CanvasRenderingContext2D,
      width: 320,
      height: 180,
      timeline: {
        entries: [entry('a', outgoing), entry('b', incoming)],
        transitions: [{ beforeId: 'a', afterId: 'b', type, duration: 1 }],
      },
      stillSources: new Map(),
      overlayReplays: [],
      createCanvas: () => pixelCanvas() as unknown as HTMLCanvasElement,
    }).drawFrame(picture(BLUE, 3 + progress), 0, 3 + progress, {
      layer: picture(GREEN, progress), index: 1, type, progress,
    })
    return frame.pixel.slice(0, 3).map((value) => Math.round(value))
  }
  const steps = [0.05, 0.25, 0.45, 0.5, 0.55, 0.75, 0.95]

  it('a redaction hides on both sides of every registered transition, at the edge of a reveal too (#1467)', () => {
    const leaveWipes = activateShapedWipes()
    const leavePatterns = activatePatternTransitions()
    try {
      const types = transitionRegistry.list().map(({ id }) => id)
      expect(types.length).toBeGreaterThan(TRANSITION_TYPES.length)
      for (const type of types) {
        for (const progress of steps) {
          // Black, or a grey where a white veil lies over it: no blue, no green.
          const [r, g, b] = pixelAt(type, progress, { redactions: hidden }, { redactions: hidden })
          expect([g, b], `${type} at ${progress}`).toEqual([r, r])
          if (type !== 'fade-through-white') expect(r, `${type} at ${progress}`).toBe(0)
        }
      }
    } finally {
      leaveWipes()
      leavePatterns()
    }
  })

  it('a crossfade is the two finished cards in proportion, whatever is on them', () => {
    const fill = { backgroundFill: { kind: 'color' as const, color: '#c80000' } }
    for (const progress of steps) {
      const blue = Math.round(200 * (1 - progress))
      const green = Math.round(200 * progress)
      expect(pixelAt('crossfade', progress, {}, {})).toEqual([0, green, blue])
      expect(pixelAt('crossfade', progress, { redactions: hidden }, {})).toEqual([0, green, 0])
      expect(pixelAt('crossfade', progress, {}, { redactions: hidden })).toEqual([0, 0, blue])
      // The clip covers its fill: none of the red shows through it.
      expect(pixelAt('crossfade', progress, fill, fill)).toEqual([0, green, blue])
    }
  })
})

describe('frame composition of the sequence fades (#1232)', () => {
  const videoEntry = (id: string, length: number) => ({
    id,
    clipId: `c-${id}`,
    name: `${id}.webm`,
    duration: 10,
    url: `blob:${id}`,
    inPoint: 0,
    outPoint: length,
  })
  /** Two 1 s entries with a 0.5 s crossfade on the first boundary: overlap [0.5, 1). */
  const crossfaded: TimelineState = {
    entries: [videoEntry('a', 1), videoEntry('b', 1)],
    transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.5 }],
  }
  const layer = (tag: string) => ({
    source: { tag } as unknown as CanvasImageSource,
    sourceWidth: 640,
    sourceHeight: 360,
    time: 0,
  })

  /** The real composer over a 320×180 frame; each fill records the alpha it was drawn at. */
  const composerFor = (timeline: TimelineState) => {
    const main = fakeComposerContext()
    const fillRect = main.context.fillRect.bind(main.context)
    main.context.fillRect = (x: number, y: number, w: number, h: number) => {
      fillRect(x, y, w, h)
      main.ops[main.ops.length - 1] += ` at ${main.context.globalAlpha}`
    }
    const composer = createFrameComposer({
      context: main.context,
      width: 320,
      height: 180,
      timeline,
      stillSources: new Map(),
      overlayReplays: [],
    })
    return { composer, ops: main.ops }
  }

  const drawCrossfadeMiddle = (timeline: TimelineState) => {
    const { composer, ops } = composerFor(timeline)
    composer.drawFrame(layer('outgoing'), 0, 0.75, {
      layer: layer('incoming'),
      index: 1,
      type: 'crossfade',
      progress: 0.5,
    })
    return ops
  }

  it('a crossfade on the first boundary still draws both clips, with the fade-in on top of them', () => {
    const plain = drawCrossfadeMiddle(crossfaded)
    const faded = drawCrossfadeMiddle({ ...crossfaded, fadeFromBlack: { duration: 1 } })
    // The crossfade is drawn exactly as without the fade, then the fade:
    // 0.75 s into a 1 s fade-in leaves the frame at 0.75, so black at 0.25.
    expect(plain.some((op) => op.startsWith('draw(outgoing'))).toBe(true)
    expect(plain.some((op) => op.startsWith('draw(incoming'))).toBe(true)
    expect(faded.slice(0, plain.length)).toEqual(plain)
    expect(faded.slice(plain.length)).toEqual(['save', 'fill(#000, 0, 0, 320, 180) at 0.25', 'restore'])
  })

  it('the fade-out darkens the last frames and leaves the middle untouched', () => {
    const timeline: TimelineState = { ...crossfaded, fadeToBlack: { duration: 0.5 } }
    // The sequence is 1.5 s long; 1.25 s is half-way through the fade-out.
    const late = composerFor(timeline)
    late.composer.drawFrame(layer('incoming'), 1, 1.25)
    expect(late.ops.slice(-2)).toEqual(['fill(#000, 0, 0, 320, 180) at 0.5', 'restore'])
    // Before the fade-out begins nothing more is drawn than without it.
    const before = composerFor(timeline)
    before.composer.drawFrame(layer('incoming'), 1, 0.9)
    const plain = composerFor(crossfaded)
    plain.composer.drawFrame(layer('incoming'), 1, 0.9)
    expect(before.ops).toEqual(plain.ops)
  })
})

describe('frame composition of the progress bar (#1292)', () => {
  const entry = {
    id: 'a',
    clipId: 'c-a',
    name: 'a.webm',
    duration: 10,
    url: 'blob:a',
    inPoint: 0,
    outPoint: 4,
  }
  /** A subtitle along the bottom, over the bar's area. */
  const subtitle: TextOverlay = {
    id: 'sub',
    content: 'Subtitle',
    offset: 0,
    duration: 4,
    x: 0.5,
    y: 0.97,
    font: 'sans',
    size: 0.05,
    color: '#ffff00',
    bold: false,
    italic: false,
    subtitle: true,
  }
  const bar = {
    position: 'bottom' as const,
    thickness: 0.05,
    color: '#ff0000',
    trackColor: '#000000',
    trackOpacity: 0.5,
    chapterTicks: true,
  }
  const layer = {
    source: { tag: 'picture' } as unknown as CanvasImageSource,
    sourceWidth: 320,
    sourceHeight: 180,
    time: 0,
  }

  /** The real composer over a 320×180 frame; text draws are recorded in order too. */
  const drawAt = (timeline: TimelineState, sequenceTime: number) => {
    const main = fakeComposerContext()
    main.context.fillText = ((text: string) => {
      main.ops.push(`text(${text})`)
    }) as typeof main.context.fillText
    const composer = createFrameComposer({
      context: main.context,
      width: 320,
      height: 180,
      timeline,
      stillSources: new Map(),
      overlayReplays: [],
    })
    composer.drawFrame(layer, 0, sequenceTime)
    return main.ops
  }

  it('draws the bar above the picture and below a subtitle placed over it', () => {
    const ops = drawAt({ entries: [entry], texts: [subtitle], progressBar: bar }, 1)
    const picture = ops.findIndex((op) => op.startsWith('draw(picture'))
    const filled = ops.indexOf('fill(#ff0000, 0, 171, 80, 9)')
    const track = ops.indexOf('fill(#000000, 80, 171, 240, 9)')
    const text = ops.indexOf('text(Subtitle)')
    expect(picture).toBeGreaterThanOrEqual(0)
    expect(filled).toBeGreaterThan(picture)
    expect(track).toBeGreaterThan(filled)
    expect(text).toBeGreaterThan(track)
  })

  it('cuts a tick at each chapter marker, against the whole sequence', () => {
    const ops = drawAt({ entries: [entry], progressBar: bar, markers: [{ id: 'm', time: 2, name: 'Middle' }] }, 3)
    // 3 s of 4: 240 px filled, with a 2 px gap at 160 (0.5% of 320 is 1.6, under the 2 px floor).
    expect(ops).toContain('fill(#ff0000, 0, 171, 159, 9)')
    expect(ops).toContain('fill(#ff0000, 161, 171, 79, 9)')
    expect(ops).toContain('fill(#000000, 240, 171, 80, 9)')
  })

  it('a project without a bar is drawn with exactly the calls it always was', () => {
    const plain = drawAt({ entries: [entry], texts: [subtitle] }, 1)
    expect(plain.some((op) => op.includes('#ff0000'))).toBe(false)
    const withBar = drawAt({ entries: [entry], texts: [subtitle], progressBar: bar }, 1)
    expect(withBar.filter((op) => !/^(save|restore|fill\(#(ff0000|000000), [0-9.]+, 171,)/.test(op))).toEqual(
      plain.filter((op) => !/^(save|restore)$/.test(op)),
    )
  })
})

/**
 * A Cancel during the export's setup (#1223). The setup waits on the audio
 * output starting, which Firefox can take about 2 s over (bounded at
 * AUDIO_START_TIMEOUT_MS), and on fonts loading; neither watches the
 * signal, so a Cancel landing there used to wait the whole start out — in
 * a per-chapter run, past the 5 s the e2e test gives the stopped line.
 */
describe('a Cancel during the export\'s setup takes effect at once (#1223)', () => {
  describe('unlessAborted', () => {
    it('is the promise itself without a signal', async () => {
      const promise = Promise.resolve(7)
      expect(unlessAborted(promise, undefined)).toBe(promise)
    })

    it('resolves as the promise does when the signal never aborts', async () => {
      const controller = new AbortController()
      await expect(unlessAborted(Promise.resolve('done'), controller.signal)).resolves.toBe('done')
      // An abort after it settled changes nothing, and nothing is released.
      controller.abort()
    })

    it('passes the promise\'s own rejection through', async () => {
      const controller = new AbortController()
      await expect(unlessAborted(Promise.reject(new Error('no audio')), controller.signal)).rejects.toThrow('no audio')
    })

    it('rejects with ExportCanceledError as soon as the signal aborts, and releases what the promise resolves to later', async () => {
      const controller = new AbortController()
      let finish: (value: string) => void = () => {}
      const release = vi.fn()
      const waited = unlessAborted(new Promise<string>((resolve) => (finish = resolve)), controller.signal, release)
      controller.abort()
      await expect(waited).rejects.toBeInstanceOf(ExportCanceledError)
      expect(release).not.toHaveBeenCalled()
      finish('graph')
      await Promise.resolve()
      await Promise.resolve()
      expect(release).toHaveBeenCalledWith('graph')
    })

    it('rejects at once on a signal that has already aborted', async () => {
      const controller = new AbortController()
      controller.abort()
      const release = vi.fn()
      await expect(unlessAborted(Promise.resolve(1), controller.signal, release)).rejects.toBeInstanceOf(
        ExportCanceledError,
      )
      await Promise.resolve()
      expect(release).toHaveBeenCalledWith(1)
    })
  })

  describe('exportTimeline', () => {
    const videoTimeline: TimelineState = {
      entries: [{ id: 'e1', clipId: 'c1', name: 'a.webm', duration: 2, url: 'blob:a', inPoint: 0, outPoint: 2 }],
      transitions: [],
      zooms: [],
      texts: [],
    }

    afterEach(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })

    /** Starts an export whose audio output has not started yet, and records how it ends. */
    const exportDuringAudioStart = (fake: ReturnType<typeof fakeAudioContext>, signal: AbortSignal) => {
      vi.stubGlobal('MediaRecorder', { isTypeSupported: () => true })
      let outcome: unknown = 'pending'
      exportTimeline(videoTimeline, { signal, createAudioContext: () => asAudioContext(fake.context) }).then(
        () => (outcome = 'resolved'),
        (error: unknown) => (outcome = error),
      )
      return () => outcome
    }

    it('rejects with ExportCanceledError within a tick of the Cancel, not after the audio start\'s bound', async () => {
      vi.useFakeTimers()
      const fake = fakeAudioContext('running')
      // The clock never keeps pace: the start waits out its whole bound.
      fake.context.clockStalledUntil = Number.POSITIVE_INFINITY
      const controller = new AbortController()
      const outcome = exportDuringAudioStart(fake, controller.signal)
      await vi.advanceTimersByTimeAsync(200)
      expect(outcome(), 'still starting the audio').toBe('pending')

      controller.abort()
      await vi.advanceTimersByTimeAsync(0)
      expect(outcome()).toBeInstanceOf(ExportCanceledError)

      // The start carries on to its bound and falls back, closing its own
      // context; nothing is left running after it.
      await vi.advanceTimersByTimeAsync(AUDIO_START_TIMEOUT_MS + AUDIO_CLOCK_WINDOW_MS)
      expect(fake.context.closed).toBe(true)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('disposes of an audio graph that finishes starting after the Cancel', async () => {
      vi.useFakeTimers()
      const fake = fakeAudioContext('running')
      // The clock stalls for 1 s, then keeps pace: the start succeeds, late.
      fake.context.clockStalledUntil = Date.now() + 1000
      const controller = new AbortController()
      const outcome = exportDuringAudioStart(fake, controller.signal)
      await vi.advanceTimersByTimeAsync(200)
      controller.abort()
      await vi.advanceTimersByTimeAsync(0)
      expect(outcome()).toBeInstanceOf(ExportCanceledError)
      expect(fake.context.closed, 'still starting').toBe(false)

      await vi.advanceTimersByTimeAsync(1000 + 2 * AUDIO_CLOCK_WINDOW_MS)
      expect(fake.track.stopped).toBe(true)
      expect(fake.context.closed).toBe(true)
    })
  })
})

// The whole frame loop, on a clock the test holds: what it draws on a tick
// that lands past a clip's end or the video's, as a busy page's does.
describe('a tick past the end draws the last moment before it (#1457)', () => {
  /** A colour nothing else in these frames is drawn in. */
  const REDACTION = '#ff0000'

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const redactedFor = (seconds: number) => [
    { id: 'r', left: 0, top: 0, width: 100, height: 100, start: 0, end: seconds, style: 'solid', color: REDACTION },
  ] as unknown as NonNullable<TimelineState['entries'][number]['redactions']>

  const still = (id: string, seconds: number): TimelineState['entries'][number] => ({
    id, clipId: 'photo', name: 'photo.png', kind: 'image', url: 'blob:photo',
    duration: seconds, inPoint: 0, outPoint: seconds, redactions: redactedFor(seconds),
  })
  const clip = (id: string, seconds: number): TimelineState['entries'][number] => ({
    id, clipId: 'take', name: 'take.webm', url: 'blob:take',
    duration: 6, inPoint: 0, outPoint: seconds, redactions: redactedFor(seconds),
  })

  /** Every place a replay element was stood, in source seconds. */
  const stoodAt: number[] = []
  beforeEach(() => {
    stoodAt.length = 0
    // A browser that says which picture an element shows: the clock's own.
    // The tests below that need another answer stub their own.
    vi.stubGlobal('VideoFrame', class {
      timestamp: number
      constructor(element: HTMLVideoElement) {
        this.timestamp = element.currentTime * 1_000_000
      }
      close() {}
    })
  })

  /**
   * A replay element that plays on the test's clock, named by the second it
   * shows. It stands for `slow` seconds before it starts or lands after a seek.
   */
  const fakeClip = (now: () => number, slow = 0) => {
    const element = document.createElement('video')
    let from = 0
    let since: number | null = null
    let src = ''
    let played = 0
    const time = () => from + (since === null ? 0 : Math.max(0, (now() - since) / 1000 - slow))
    const later = (name: string) => queueMicrotask(() => element.dispatchEvent(new Event(name)))
    Object.defineProperties(element, {
      readyState: { configurable: true, get: () => HTMLMediaElement.HAVE_ENOUGH_DATA },
      duration: { get: () => 6 },
      videoWidth: { get: () => 320 },
      videoHeight: { get: () => 180 },
      paused: { get: () => since === null },
      src: { get: () => src, set: (value: string) => { src = value; from = 0; since = null; played = 0; later('loadedmetadata') } },
      currentSrc: { get: () => src },
      currentTime: {
        configurable: true,
        get: time,
        set: (value: number) => {
          stoodAt.push(value)
          from = value
          if (since !== null) since = now()
          later('seeked')
        },
      },
      play: { value: () => { since ??= now(); played = 1; return Promise.resolve() } },
      played: { get: () => ({ length: played }) },
      pause: { value: () => { from = time(); since = null } },
      load: { value: () => {} },
      tag: { configurable: true, get: () => `live at ${time().toFixed(2)}` },
    })
    return element
  }

  /**
   * Exports `timeline`, the page answering at each of `ticks` (ms from the
   * first one asked for in its entry), and returns what each frame drew.
   * `idle` ms go by at each look that finds the export asking for no tick.
   */
  const framesAt = async (timeline: TimelineState, ticks: number[], range?: { start: number; end: number }, make = fakeClip, idle = 0) => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const waiting: (() => void)[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => waiting.push(callback))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const contexts = new Map<unknown, ReturnType<typeof fakeComposerContext>>()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      if (!contexts.has(this)) {
        const made = fakeComposerContext()
        made.context.fillText = (text: string) => made.ops.push(`text(${text})`)
        // Whether drawing an element paints anything (`firstPicture`): it does.
        Object.assign(made.context, { getImageData: () => ({ data: [0, 0, 0, 255] }) })
        // A canvas is named by what was last drawn on it, so a copy of a
        // clip's picture still says which second it is of.
        const draw = made.context.drawImage as (...args: unknown[]) => void
        Object.assign(made.context, { canvas: this })
        made.context.drawImage = (source: unknown, ...args: unknown[]) => {
          // A card composed on a canvas of its own says whether it is covered.
          const card = contexts.get(source)?.ops.splice(0) ?? []
          if (card.some((op) => op.startsWith(`fill(${REDACTION}`))) Object.assign(source as object, { tag: `${(source as { tag?: string }).tag}, covered` })
          Object.assign(this, { tag: (source as { tag?: string }).tag })
          return draw(source, ...args)
        }
        contexts.set(this, made)
      }
      return contexts.get(this)!.context as never
    })
    const frames: { time: number; ops: string[] }[] = []
    const image = () => {
      const photo = { naturalWidth: 320, naturalHeight: 180, tag: 'photo', onload: null as null | (() => void) }
      Object.defineProperty(photo, 'src', { set: () => queueMicrotask(() => photo.onload?.()) })
      return photo as unknown as HTMLImageElement
    }
    const exported = exportTimeline(timeline, {
      range,
      createVideo: () => make(() => now),
      createImage: image,
      sink: {
        frame: (canvas: HTMLCanvasElement, time: number) => {
          const { ops } = contexts.get(canvas)!
          frames.push({ time, ops: ops.splice(0) })
        },
        finish: () => Promise.resolve(new Blob()),
      } as never,
    })
    let started = now
    let left = [...ticks]
    let done = false
    void exported.finally(() => (done = true))
    while (!done) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      const tick = waiting.shift()
      if (tick === undefined) {
        now += idle
        started += idle
        continue
      }
      if (left.length === 0) {
        // The next entry: its own ticks, on from here.
        left = [...ticks]
        started = now
      }
      now = started + left.shift()!
      tick()
    }
    await exported
    return frames
  }
  const covered = (frame: { ops: string[] }) => frame.ops.some((op) => op.startsWith(`fill(${REDACTION}`))
  /** The second of the clip a frame shows, from the element or a copy of its picture. */
  const live = (frame: { ops: string[] }) => frame.ops.find((op) => op.startsWith('draw(live at'))?.slice(13, 17)

  const sequence = (entries: TimelineState['entries']): TimelineState => ({ entries, transitions: [], zooms: [], texts: [] })

  it('a still keeps its redaction, at a cut and at the end of the video', async () => {
    const frames = await framesAt(sequence([still('a', 1), still('b', 1)]), [500, 1150])
    expect(frames.map(({ time }) => time)).toEqual([0.5, 1.15, 1.5, 2.15])
    expect(frames.map(covered)).toEqual([true, true, true, true])
  })

  it('a clip keeps its redaction, and shows no picture from after its Out point', async () => {
    const frames = await framesAt(sequence([clip('a', 1), clip('b', 1)]), [500, 900, 1150])
    // Each entry is drawn once as it is cued, then on its three ticks.
    expect(frames.map(covered)).toEqual(Array(8).fill(true))
    expect(frames.map(live)).toEqual(['0.00', '0.50', '0.90', '0.90', '0.00', '0.50', '0.90', '0.90'])
  })

  it('a clip whose picture runs ahead of its clock shows none from its Out point (Chromium)', async () => {
    // Chromium's VideoFrame says which picture an element shows; here, always
    // the one 40 ms on from its clock.
    vi.stubGlobal('VideoFrame', class {
      timestamp: number
      constructor(element: HTMLVideoElement) {
        this.timestamp = (element.currentTime + (element.paused ? 0 : 0.04)) * 1_000_000
      }
      close() {}
    })
    const frames = await framesAt(sequence([clip('a', 1), clip('b', 1)]), [500, 950, 970, 990])
    // At 0.95 s it shows 0.99 s, inside; at 0.97 s it shows 1.01 s, trimmed away.
    const each = ['0.00', '0.50', '0.95', '0.95', '0.95']
    expect(frames.map(live)).toEqual([...each, ...each])
    expect(frames.map(covered)).toEqual(Array(10).fill(true))
  })

  /** The ticks (ms) of a page that is never held up, to 0.86 s. */
  const keepsUp = Array.from({ length: 43 }, (_, index) => 20 + index * 20)

  it('a browser that does not say what it shows is held to the latest it could be (Firefox)', async () => {
    vi.stubGlobal('VideoFrame', class {
      timestamp = 0
      close() {}
    })
    const frames = await framesAt(sequence([clip('a', 1)]), [...keepsUp, 880, 900, 920, 940, 960, 980])
    // It may be up to 50 ms past the clock and the time since the read before
    // (20 ms here), so the one at 0.94 s may show 1.01 s.
    expect(frames.map(live).slice(-7)).toEqual(['0.86', '0.88', '0.90', '0.92', '0.92', '0.92', '0.92'])
  })

  describe('a redaction goes by the picture, not by the clock (#1460)', () => {
    const during = (start: number, end: number) => [{ ...redactedFor(end)[0], start }]
    /** The element shows the picture `ahead` seconds from its clock while it plays. */
    const shows = (ahead: number) =>
      vi.stubGlobal('VideoFrame', class {
        timestamp: number
        constructor(element: HTMLVideoElement) {
          this.timestamp = (element.currentTime + (element.paused ? 0 : ahead)) * 1_000_000
        }
        close() {}
      })
    /** Which of `ticks` (ms) are covered, on a 3 s clip or on an overlay over a photo. */
    const coveredAt = async (kind: 'clip' | 'overlay', start: number, end: number, ticks: number[]) => {
      const take = { ...clip('a', 3), redactions: during(start, end) }
      const timeline = kind === 'clip'
        ? sequence([take])
        : { ...sequence([{ ...still('b', 3), redactions: undefined }]), videoOverlays: [
            { ...take, offset: 0, x: 0, y: 0, width: 0.5, height: 0.5, volume: 1, muted: true },
          ] } as unknown as TimelineState
      const frames = await framesAt(timeline, [...ticks, 3100])
      // The clip is drawn once more, as it is cued.
      const drawn = frames.slice(kind === 'clip' ? 1 : 0)
      return ticks.filter((_, index) => covered(drawn[index]))
    }

    for (const kind of ['clip', 'overlay'] as const) {
      it(`starts with the first picture inside its window, on ${kind === 'clip' ? 'a clip' : 'an overlay'} ahead of its clock`, async () => {
        shows(0.04)
        // At 0.92 s the picture is from 0.96 s, at 0.97 s from 1.01 s.
        expect(await coveredAt(kind, 1, 2, [900, 920, 970, 990, 1010, 1500, 1970, 1990, 2010])).toEqual([970, 990, 1010, 1500, 1970, 1990])
      })

      it(`stays with the last picture inside its window, on ${kind === 'clip' ? 'a clip' : 'an overlay'} behind its clock`, async () => {
        shows(-0.1)
        // At 2.09 s the picture is from 1.99 s, at 2.11 s from 2.01 s.
        expect(await coveredAt(kind, 1, 2, [900, 990, 1010, 1500, 2010, 2090, 2110])).toEqual([1010, 1500, 2010, 2090])
      })
    }

    it('starts early and ends late by what the picture can be off, where the browser does not say (Firefox)', async () => {
      vi.stubGlobal('VideoFrame', class {
        timestamp = 0
        close() {}
      })
      // 50 ms either way, and ahead also the time since the read before it:
      // the picture at 0.93 s, 20 ms after the last, can be from 1.00 s.
      const before = [...keepsUp, 880, 900, 910]
      const inside = [930, 960, 1500, 1990, 2010, 2040]
      expect(await coveredAt('clip', 1, 2, [...before, ...inside, 2060])).toEqual(inside)
    })

    it('covers a picture from inside its window for a whole Pause past it (#1488)', async () => {
      // The clock stands at 2.00 s and the picture is the one before it.
      vi.stubGlobal('VideoFrame', class {
        timestamp: number
        constructor(element: HTMLVideoElement) {
          this.timestamp = (element.currentTime - (element.paused ? 0.033 : 0)) * 1_000_000
        }
        close() {}
      })
      const held = {
        ...sequence([{ ...clip('a', 3), redactions: during(1, 2) }]),
        remaps: [{ id: 'p', entryId: 'a', kind: 'pause', at: 2, hold: 1 }],
      } as unknown as TimelineState
      const frames = await framesAt(held, [500, 1500, 2010, 2200, 2500, 2900, 3100, 3300, 4100])
      const at = (from: number, to: number) => frames.filter(({ time }) => time > from && time < to).map(covered)
      expect(at(1.9, 2.95)).toEqual([true, true, true, true])
      // Playing on from there, it is off.
      expect(at(3.05, 4)).not.toContain(true)
      expect(at(3.05, 4).length).toBeGreaterThan(0)
    })

    it('starts on the picture that stands at its start, not on the one after it', async () => {
      shows(0)
      // Set at 0.99 s, where the picture on show is the one from 0.967 s.
      expect(await coveredAt('clip', 0.99, 2, [900, 933, 967, 1000])).toEqual([967, 1000])
    })
  })

  describe('the first picture of a clip, in a browser where it comes on after `seeked` (Chromium, #1513)', () => {
    /** The picture on show, in source seconds: the one from before a seek until it is presented. */
    let shows = 0
    /** Runs right after the browser has been asked `asks.left` more times which picture that is. */
    let asks = { left: Infinity, then: () => {} }
    beforeEach(() => {
      shows = 0
      asks = { left: Infinity, then: () => {} }
      vi.stubGlobal('VideoFrame', class {
        timestamp = shows * 1_000_000
        constructor() {
          if (--asks.left === 0) asks.then()
        }
        close() {}
      })
    })
    /** `fakeClip`, with a picture of its own that a seek brings on `late` ms after it. */
    const lateClip = (late: number) => (now: () => number) => {
      const element = fakeClip(now)
      const clock = Object.getOwnPropertyDescriptor(element, 'currentTime')!
      Object.defineProperties(element, {
        currentTime: {
          get: () => clock.get!.call(element),
          set: (value: number) => {
            clock.set!.call(element, value)
            setTimeout(() => (shows = value), late)
          },
        },
        tag: { get: () => `live at ${shows.toFixed(2)}` },
      })
      return element
    }
    const from = (inPoint: number) => ({ ...clip('a', inPoint + 1), inPoint, redactions: undefined })

    it('is not drawn before it is on', async () => {
      const frames = await framesAt(sequence([from(2)]), [1150], undefined, lateClip(20))
      expect(live(frames[0])).toBe('2.00')
    })

    // Close to its end a clip is drawn in another way (`pictureNearEnd`).
    it.each([[3], [5]])('is drawn with the redactions of that very picture, in a clip that ends at %i s', async (outPoint) => {
      // A hidden tab does not wait, so the export draws what is on, the picture
      // from 0 s. The sought one, from inside the region, comes on just after
      // the browser was asked for that draw: before and after it is copied.
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      asks.then = () => { shows = 2 }
      const redacted = { ...from(2.4), outPoint, redactions: [{ ...redactedFor(2.2)[0], start: 2 }] }
      const frames = await framesAt(sequence([redacted]), [(outPoint - 2.4) * 1000 + 50], undefined, (now) => {
        const element = lateClip(1e6)(now)
        element.addEventListener('seeked', () => { asks.left = 2 }, { once: true })
        return element
      })
      expect(shows).toBe(2)
      // Uncovered, so it has to be the one from 0 s, not the one from 2 s.
      expect([live(frames[0]), covered(frames[0])]).toEqual(['0.00', false])
    })
  })

  it('a clip that is not trimmed at its end plays to its last picture', async () => {
    const whole = { ...clip('a', 6), duration: 6 }
    const frames = await framesAt(sequence([whole]), [5000, 5960, 5990])
    expect(frames.map(live)).toEqual(['0.00', '5.00', '5.96', '5.99'])
  })

  it('a clip held on its own end keeps its redaction for the whole pause', async () => {
    const paused = { ...sequence([clip('a', 1)]), remaps: [{ id: 'p', entryId: 'a', kind: 'pause', at: 1, hold: 1 }] }
    const frames = await framesAt(paused as unknown as TimelineState, [500, 1000, 1300, 1700, 2300])
    expect(frames.length).toBeGreaterThan(4)
    expect(frames.map(covered)).toEqual(frames.map(() => true))
    // It stands just inside the end: the picture at 1.00 s is trimmed away.
    expect(Number(live(frames[frames.length - 1]))).toBeLessThanOrEqual(1)
    expect(stoodAt[stoodAt.length - 1]).toBeCloseTo(0.999, 6)
  })

  it('a clip that stops right where it is to stand is seeked there all the same (#1510)', async () => {
    const paused = { ...sequence([clip('a', 2)]), remaps: [{ id: 'p', entryId: 'a', kind: 'pause', at: 0.5, hold: 1 }] }
    await framesAt(paused as unknown as TimelineState, [500, 800, 1200, 1600, 2500, 3100])
    expect(stoodAt).toEqual([0.5])
    stoodAt.length = 0
    // The two halves of a clip with a photo between them: one element, paused while the photo shows.
    await framesAt(sequence([clip('a', 1), still('b', 1), { ...clip('c', 2), inPoint: 1 }]), [500, 1000, 1150])
    expect(stoodAt).toEqual([1])
  })

  it('a range that starts inside that pause opens covered, on the last picture before the end', async () => {
    const paused = { ...sequence([clip('a', 1)]), remaps: [{ id: 'p', entryId: 'a', kind: 'pause', at: 1, hold: 1 }] }
    const frames = await framesAt(paused as unknown as TimelineState, [100, 300, 500], { start: 1.4, end: 1.8 })
    expect(frames[0].time).toBeCloseTo(1.4, 6)
    expect(frames.map(covered)).toEqual(frames.map(() => true))
    expect(stoodAt[stoodAt.length - 1]).toBeCloseTo(0.999, 6)
  })

  it('a range that ends inside a clip shows nothing from after it', async () => {
    const frames = await framesAt(sequence([clip('a', 4)]), [500, 900, 1150], { start: 0, end: 1 })
    expect(frames.map(live)).toEqual(['0.00', '0.50', '0.90', '0.90'])
  })

  it('a clip that a transition brings in stays once it is there, while its element seeks too (#1535)', async () => {
    // As in Firefox: for 20 ms after a seek an element still shows the picture
    // from before it, and then for 40 ms it has none.
    const seeker = (now: () => number) => {
      const element = fakeClip(now)
      const { get, set } = Object.getOwnPropertyDescriptor(element, 'currentTime')!
      let sought = -Infinity
      let before = 0
      Object.defineProperties(element, {
        currentTime: { get, set: (value: number) => { before = get!.call(element); sought = now(); set!.call(element, value) } },
        seeking: { get: () => now() - sought < 60 },
        readyState: { get: () => (now() - sought >= 20 && now() - sought < 60 ? HTMLMediaElement.HAVE_METADATA : HTMLMediaElement.HAVE_ENOUGH_DATA) },
        tag: { get: () => `live at ${(now() - sought < 20 ? before : element.currentTime).toFixed(2)}` },
      })
      return element
    }
    const timeline = {
      ...sequence([{ ...clip('a', 2), redactions: undefined }, { ...clip('b', 5), inPoint: 3, redactions: redactedFor(6) }]),
      transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 1 }],
      remaps: [{ id: 'p', entryId: 'b', kind: 'pause', at: 0.4, hold: 0.3 }],
    } as unknown as TimelineState
    const ticks = Array.from({ length: 300 }, (_, index) => index * 10 + 5)
    const frames = (await framesAt(timeline, ticks, undefined, seeker)).filter(({ time }) => time > 1 && time < 1.95)
    /** What each frame shows of the second clip: from 3 s on, or its file's first picture. */
    const incoming = frames.map(({ ops }) => ops.filter((op) => /^draw\(live at [03-9]/.test(op)))
    const first = incoming.findIndex((shown) => shown.length > 0)
    // Its element is sought there, for 60 ms, as the transition begins.
    expect(frames[first].time).toBeCloseTo(1.065, 2)
    // It is sought again as its Pause begins and as it ends.
    expect(incoming.slice(first).filter((shown) => shown.length === 0)).toEqual([])
    expect(incoming.flat().filter((op) => op.startsWith('draw(live at 0'))).toEqual([])
    expect(incoming.flat().filter((op) => !op.includes('covered'))).toEqual([])
  })

  it('a clip that a transition brings in never shows an earlier clip of its file (#1535)', async () => {
    // As in Chromium: an element that seeks says at once, for 60 ms, that it has no picture.
    const seeker = (now: () => number) => {
      const element = fakeClip(now)
      const { get, set } = Object.getOwnPropertyDescriptor(element, 'currentTime')!
      let sought = -Infinity
      const seeking = () => now() - sought < 60
      Object.defineProperties(element, {
        currentTime: { get, set: (value: number) => { sought = now(); set!.call(element, value) } },
        seeking: { get: seeking },
        readyState: { get: () => (seeking() ? HTMLMediaElement.HAVE_METADATA : HTMLMediaElement.HAVE_ENOUGH_DATA) },
      })
      return element
    }
    // Two elements take turns, so the third clip is on the first one's. Its
    // Pause has begun by the time it is there, which seeks it again at once.
    const cut = (id: string, inPoint: number, seconds: number) =>
      ({ ...clip(id, inPoint + seconds), inPoint, url: 'blob:one-file', redactions: undefined })
    const timeline = {
      ...sequence([cut('a', 0, 1), cut('b', 2, 2), cut('c', 5, 1)]),
      transitions: ['a', 'b'].map((beforeId, index) => ({ beforeId, afterId: 'bc'[index], type: 'crossfade', duration: 0.5 })),
      remaps: [{ id: 'p', entryId: 'c', kind: 'pause', at: 0.03, hold: 0.3 }],
    } as unknown as TimelineState
    const frames = await framesAt(timeline, Array.from({ length: 300 }, (_, index) => index * 10 + 5), undefined, seeker)
    // The second transition is from 2 to 2.5 s.
    const drawn = frames.filter(({ time }) => time > 1.9).flatMap(({ ops }) => ops.filter((op) => op.startsWith('draw(live at')))
    expect(drawn.filter((op) => op.startsWith('draw(live at 5')).length).toBeGreaterThan(20)
    expect(drawn.filter((op) => /^draw\(live at [01]/.test(op))).toEqual([])

    // Nor where the export ends just after it is there, in a browser that does
    // not say which picture it shows: that one may be from past the end.
    vi.stubGlobal('VideoFrame', undefined)
    const ending = await framesAt(timeline, Array.from({ length: 300 }, (_, index) => index * 10 + 5), { start: 0, end: 2.1 }, seeker)
    const last = ending.filter(({ time }) => time > 1.9).flatMap(({ ops }) => ops.filter((op) => op.startsWith('draw(live at')))
    expect(last.some((op) => op.startsWith('draw(live at 5'))).toBe(true)
    expect(last.filter((op) => /^draw\(live at [01]/.test(op))).toEqual([])
  })

  it('a clip that a transition brings in keeps its redaction when it is sought at once (#1535)', async () => {
    // As in Firefox, which does not say which picture an element shows: for
    // 20 ms after a seek that is still the one from before it, and then there
    // is none until the seek is over. A recording with few key frames seeks
    // this slowly, 0.4 s.
    vi.stubGlobal('VideoFrame', undefined)
    readTimes.mockResolvedValue([{ shown: Array.from({ length: 180 }, (_, index) => index / 30), hidden: [] }])
    const seeker = (now: () => number) => {
      const element = fakeClip(now, 0.4)
      const { get, set } = Object.getOwnPropertyDescriptor(element, 'currentTime')!
      let sought = -Infinity
      let before = 0
      const since = () => now() - sought
      Object.defineProperties(element, {
        currentTime: { get, set: (value: number) => { before = get!.call(element); sought = now(); set!.call(element, value) } },
        seeking: { get: () => since() < 400 },
        readyState: { get: () => (since() >= 20 && since() < 400 ? HTMLMediaElement.HAVE_METADATA : HTMLMediaElement.HAVE_ENOUGH_DATA) },
        tag: { get: () => `live at ${(since() < 20 ? before : element.currentTime).toFixed(2)}` },
      })
      return element
    }
    // By the time the clip is there it is 0.4 s late, so it is sought again.
    // Its region is over by where that goes, and not on the picture it was cued to.
    const timeline = {
      ...sequence([
        { ...clip('a', 3), url: 'blob:first', redactions: undefined },
        { ...clip('b', 6), url: 'blob:thirty-a-second', inPoint: 3, redactions: [{ ...redactedFor(3.1)[0], start: 3 }] },
      ]),
      transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 2 }],
    } as unknown as TimelineState
    const frames = await framesAt(timeline, Array.from({ length: 300 }, (_, index) => index * 20 + 5), undefined, seeker)
    const cued = frames.filter(({ time }) => time > 1.3 && time < 1.78).flatMap(({ ops }) => ops.filter((op) => op.startsWith('draw(live at 3.0')))
    expect(cued.length).toBeGreaterThan(15)
    expect(cued.filter((op) => !op.includes('covered'))).toEqual([])
  })

  it('a clip that a transition brings in waits for its own picture when its seek is over sooner (#1535)', async () => {
    // As now and then in Chromium: for 100 ms after a seek is over an element
    // shows the picture from before it, and names that one.
    vi.stubGlobal('VideoFrame', class {
      timestamp: number
      constructor(element: HTMLVideoElement & { shows: number }) {
        this.timestamp = element.shows * 1_000_000
      }
      close() {}
    })
    const seeker = (now: () => number) => {
      const element = fakeClip(now)
      const { get, set } = Object.getOwnPropertyDescriptor(element, 'currentTime')!
      let sought = -Infinity
      let before = 0
      const shows = () => (now() - sought < 100 ? before : get!.call(element))
      Object.defineProperties(element, {
        currentTime: { get, set: (value: number) => { before = shows(); sought = now(); set!.call(element, value) } },
        shows: { get: shows },
        tag: { get: () => `live at ${shows().toFixed(2)}` },
      })
      return element
    }
    // The first and the third are on one element, which has played by then.
    const cut = (id: string, inPoint: number, seconds: number) =>
      ({ ...clip(id, inPoint + seconds), inPoint, url: 'blob:one-file', redactions: undefined })
    const timeline = {
      ...sequence([cut('a', 1, 1), cut('b', 3, 1.5), cut('c', 5, 1)]),
      transitions: ['a', 'b'].map((beforeId, index) => ({ beforeId, afterId: 'bc'[index], type: 'crossfade', duration: 0.5 })),
    } as unknown as TimelineState
    const frames = await framesAt(timeline, Array.from({ length: 200 }, (_, index) => index * 10 + 5), undefined, seeker)
    /** What each frame shows, but for the cue of the first clip. */
    const drawn = frames.filter(({ time }) => time > 0.3).map(({ time, ops }) => ({ time, ops: ops.filter((op) => op.startsWith('draw(live at')) }))
    const early = drawn.filter(({ time, ops }) => ops.some((op) => op.startsWith('draw(live at 0')) || (time > 1 && ops.some((op) => op.startsWith('draw(live at 1'))))
    expect(early).toEqual([])
    // Both transitions still show two clips at once.
    for (const [from, to] of [[0.5, 1], [1.5, 2]]) {
      expect(drawn.some(({ time, ops }) => time > from && time < to && ops.length === 2), `from ${from} s`).toBe(true)
    }
  })

  describe('a clip that is not there when its transition ends is waited for (#1539)', () => {
    /** How many seeks the third clip took, which plays on the first one's element. */
    let seeks = 0
    /**
     * A file that is slow to seek, 0.8 s each time, in which its clock stands.
     * Firefox goes on saying for 20 ms that it has a picture, the one from
     * before. In Chromium the new one can be on 100 ms after the seek is over.
     * It takes `load` ms to load. Where it `stops`, its clock stands for good
     * 0.1 s after its first seek, until it is sought again (#1544).
     */
    const slowIn = (browser: 'Chromium' | 'Firefox', load: number, stops: boolean) => (now: () => number) => {
      let sought = -Infinity
      let stood = 0
      let before = 0
      const since = () => now() - sought
      const element = fakeClip(() => (since() < 800 ? sought : now()) - stood - (since() < 800 || sought < 0 ? 0 : 800))
      // `fakeClip` says at once that a seek is over.
      element.addEventListener('seeked', (event) => since() < 800 && event.stopImmediatePropagation())
      // And at once that a file is loaded.
      let file = { src: '', at: 0 }
      const isLoaded = () => file.src === element.src && now() >= file.at
      element.addEventListener('loadedmetadata', (event) => {
        if (isLoaded()) return
        event.stopImmediatePropagation()
        if (file.src === element.src) return
        file = { src: element.src, at: now() + load }
        const done = () => (isLoaded() ? element.dispatchEvent(new Event('loadedmetadata')) : setTimeout(done, 1))
        done()
      })
      const { get: runs, set } = Object.getOwnPropertyDescriptor(element, 'currentTime')!
      let stopsAt = Infinity
      const get = () => Math.min(runs!.call(element), stopsAt)
      const shows = () => (since() < (browser === 'Chromium' ? 900 : 800) ? before : get())
      const over = () => (since() < 800 ? setTimeout(over, 1) : element.dispatchEvent(new Event('seeked')))
      Object.defineProperties(element, {
        currentTime: { get, set: (value: number) => {
          before = shows()
          if (sought >= 0) stood += Math.min(since(), 800)
          sought = now()
          if (value > 3.9) seeks++
          stopsAt = stops && value > 3.9 && seeks === 1 ? value + 0.1 : Infinity
          set!.call(element, value)
          setTimeout(over, 1)
        } },
        seeking: { get: () => since() < 800 },
        readyState: { get: () => {
          if (!isLoaded()) return HTMLMediaElement.HAVE_NOTHING
          return since() < 800 && (browser === 'Chromium' || since() >= 20) ? HTMLMediaElement.HAVE_METADATA : HTMLMediaElement.HAVE_ENOUGH_DATA
        } },
        shows: { get: shows },
        tag: { get: () => `live at ${shows().toFixed(2)}` },
      })
      return element
    }
    /** The time of each frame and the seconds of the file, or files, that it shows, where the third clip is of `file`. */
    const shown = async (browser: 'Chromium' | 'Firefox', file: string, range?: { start: number; end: number }, { remaps = [], load = 0, stops = false }: { remaps?: RemapEffect[]; load?: number; stops?: boolean } = {}) => {
      seeks = 0
      vi.stubGlobal('VideoFrame', browser === 'Firefox' ? undefined : class {
        timestamp: number
        constructor(element: HTMLVideoElement & { shows: number }) {
          this.timestamp = element.shows * 1_000_000
        }
        close() {}
      })
      const cut = (id: string, inPoint: number, seconds: number, url = 'blob:one-file') =>
        ({ ...clip(id, inPoint + seconds), inPoint, url, redactions: undefined })
      const timeline = {
        ...sequence([cut('a', 0, 1), cut('b', 2, 2), cut('c', 4, 1.5, file)]),
        transitions: ['a', 'b'].map((beforeId, index) => ({ beforeId, afterId: 'bc'[index], type: 'crossfade', duration: 0.5 })),
        remaps,
      } as unknown as TimelineState
      const ticks = Array.from({ length: 300 }, (_, index) => index * 10 + 5)
      return (await framesAt(timeline, ticks, range, slowIn(browser, load, stops), 5)).map(({ time, ops }) => ({
        time,
        seconds: ops.filter((op) => op.startsWith('draw(live at')).map((op) => Number(op.slice(13, 17))),
      }))
    }

    for (const browser of ['Chromium', 'Firefox'] as const) {
      for (const file of ['blob:one-file', 'blob:another-file']) {
        it(`in ${browser}, where it is cut from ${file === 'blob:one-file' ? 'the same file as' : 'another file than'} the clips before it`, async () => {
          const frames = await shown(browser, file)
          // The transitions end at 1 and 2.5 s, 0.5 s into the second clip and
          // the third. Each goes on from right there, and shows nothing else.
          for (const [from, to, second] of [[1.01, 1.4, 2.5], [2.51, 3.4, 4.5]]) {
            const after = frames.filter(({ time }) => time > from && time < to)
            expect(after.length).toBeGreaterThan(20)
            expect(after.filter(({ seconds }) => seconds.length !== 1 || seconds[0] < second - 0.01)).toEqual([])
            expect(after[0].seconds[0]).toBeLessThan(second + 0.06)
          }
          expect(frames.filter(({ time }, index) => index > 0 && time < frames[index - 1].time - 0.02)).toEqual([])
          // Another seek would take as long again, and the video would stand still for it.
          expect(seeks).toBe(1)
        })
      }
    }

    for (const browser of ['Chromium', 'Firefox'] as const) {
      // Its file is given to the element as the first transition ends, at 1 s.
      for (const [when, load] of [['just before', 1450], ['after', 1700]] as const) {
        it(`in ${browser}, where its file has loaded ${when} its transition ends`, async () => {
          const frames = (await shown(browser, 'blob:another-file', undefined, { load })).filter(({ time }) => time > 2.501 && time < 3.4)
          expect(frames.length).toBeGreaterThan(20)
          expect(frames.filter(({ seconds }) => seconds.length !== 1 || seconds[0] < 4.49)).toEqual([])
          expect(seeks).toBe(1)
          // It can play on while its picture is waited for.
          expect(frames[0].seconds[0]).toBeLessThan(4.7)
        })
      }

      it(`in ${browser}, where its transition ends inside a Pause of it`, async () => {
        const pause = { id: 'p', entryId: 'c', kind: 'pause', at: 0.45, hold: 0.3 } as const
        const frames = (await shown(browser, 'blob:one-file', undefined, { remaps: [pause] })).filter(({ time }) => time > 2.51 && time < 2.7)
        expect(frames.length).toBeGreaterThan(10)
        expect(frames.filter(({ seconds }) => seconds.length !== 1 || Math.abs(seconds[0] - 4.45) > 0.011)).toEqual([])
      })
    }

    it('and is sought again where its clock stops on the way (#1544)', async () => {
      const frames = (await shown('Firefox', 'blob:one-file', undefined, { stops: true })).filter(({ time }) => time > 2.51 && time < 3.4)
      expect(frames.length).toBeGreaterThan(20)
      expect(frames.filter(({ seconds }) => seconds.length !== 1 || seconds[0] < 4.49)).toEqual([])
      expect(frames[0].seconds[0]).toBeLessThan(4.56)
      expect(seeks).toBe(2)
    })

    it('and shows itself where the export ends just after', async () => {
      const last = (await shown('Firefox', 'blob:one-file', { start: 0, end: 2.53 })).filter(({ time }) => time > 2.501)
      expect(last.length).toBeGreaterThan(0)
      expect(last.filter(({ seconds }) => seconds.length !== 1 || seconds[0] < 4.49)).toEqual([])
    })
  })

  describe('a Pause on a clip that a 1 s transition brings in (#1494)', () => {
    /** The times of the frames of an export whose incoming clip has this Pause, and is 0.2 s slow to start. */
    const times = async (pause: { at: number; hold: number }, ticks: number[]) => {
      const timeline = {
        ...sequence(['a', 'b'].map((id) => ({ ...clip(id, 2), redactions: undefined }))),
        transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 1 }],
        remaps: [{ id: 'p', entryId: 'b', kind: 'pause', ...pause }],
      } as unknown as TimelineState
      const frames = await framesAt(timeline, ticks, undefined, (now) => fakeClip(now, 0.2))
      return frames.map(({ time }) => time)
    }
    /** Every 50 ms, for longer than either clip. The first one ends on the tick at 1.985 s. */
    const ticks = Array.from({ length: 100 }, (_, index) => index * 50 + 35)
    const wentBack = (all: number[]) => all.some((time, index) => index > 0 && time < all[index - 1] - 1e-9)

    it('is not held again after it', async () => {
      // Held from 1.5 to 2 s, while the clip stands 0.2 s before it.
      const all = await times({ at: 0.5, hold: 0.5 }, ticks)
      expect(wentBack(all)).toBe(false)
      expect(all.at(-1)).toBeCloseTo(3.5, 1)
    })

    it('is not held after it when no frame fell in it', async () => {
      // It is over between two ticks, and the clip has not reached it.
      const all = await times({ at: 0.9, hold: 0.1 }, [...ticks.filter((at) => at < 1900), 2010, ...ticks.filter((at) => at > 2010)])
      expect(wentBack(all)).toBe(false)
      expect(all.at(-1)).toBeCloseTo(3.1, 1)
    })

    it('is held once after it when the transition ends before it', async () => {
      const all = await times({ at: 1.1, hold: 0.5 }, ticks)
      expect(all.at(-1)).toBeCloseTo(3.5, 1)
      // Ten or eleven frames, 50 ms apart.
      expect(Math.abs(all.filter((time) => time >= 2.1 - 1e-9 && time < 2.6).length - 10)).toBeLessThanOrEqual(1)
    })
  })

  describe('a clip that a 1 s transition brings in and that is 0.2 s slow to start (#1525)', () => {
    /** The time of each frame, and the second of its source that the clip on show stands at. */
    const shown = async (remaps: RemapEffect[] = [], range?: { start: number; end: number }) => {
      const timeline = {
        ...sequence(['a', 'b'].map((id) => ({ ...clip(id, 2), redactions: undefined }))),
        transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 1 }],
        remaps,
      } as unknown as TimelineState
      const ticks = Array.from({ length: 100 }, (_, index) => index * 50 + 35)
      return (await framesAt(timeline, ticks, range, (now) => fakeClip(now, 0.2))).map(({ time, ops }) => ({
        time,
        clip: Number(ops.findLast((op) => op.startsWith('draw(live at'))!.slice(13, 17)),
      }))
    }

    it('takes over without the video going back, and is not halted for it', async () => {
      const seen = stoodAt.length
      const frames = await shown()
      const steps = frames.slice(1).map(({ time }, index) => time - frames[index].time)
      expect(Math.min(...steps)).toBeGreaterThanOrEqual(0)
      // The transition ends at 2 s, and the clip is 0.2 s behind there: four
      // frames, 50 ms apart, in which it plays on and the video stands.
      const after = frames.filter(({ time }) => time > 1.95)
      const stands = after.filter(({ time }) => time === after[0].time)
      expect(Math.abs(stands.length - 5)).toBeLessThanOrEqual(1)
      const plays = after.slice(1).map(({ clip: at }, index) => at - after[index].clip)
      expect(Math.min(...plays.slice(1, -1))).toBeGreaterThan(0.03)
      // From there on the video is where the clip is.
      for (const { time, clip: at } of after.slice(6)) expect(time - 1 - at).toBeCloseTo(0, 1)
      expect(frames.at(-1)!.time).toBeCloseTo(3, 1)
      // Each clip is sought once, to its start.
      expect(stoodAt.slice(seen).filter((at) => at > 0.05)).toEqual([])
    })

    it('ends a range that ends while the video stands, or just after', async () => {
      for (const end of [2.01, 2.1]) {
        const times = (await shown([], { start: 0, end })).map(({ time }) => time)
        expect(times).toEqual([...times].sort((a, b) => a - b))
        expect(times.at(-1)).toBeGreaterThanOrEqual(end)
        expect(times.at(-1)).toBeLessThan(end + 0.06)
      }
    })

    it('holds a Pause that comes after it for as long as it should', async () => {
      const times = (await shown([{ id: 'p', entryId: 'b', kind: 'pause', at: 1.1, hold: 0.5 } as RemapEffect])).map(({ time }) => time)
      expect(times).toEqual([...times].sort((a, b) => a - b))
      expect(times.at(-1)).toBeCloseTo(3.5, 1)
    })
  })

  it('an overlay held on its own end keeps its redaction for the whole pause (#1463)', async () => {
    const overlay = (seconds: number) => ({
      id: 'o', clipId: 'take', name: 'take.webm', url: 'blob:take', duration: 6, inPoint: 0, outPoint: 1,
      offset: 0, x: 0, y: 0, width: 0.5, height: 0.5, volume: 1, muted: true, redactions: redactedFor(seconds),
      remaps: [{ id: 'p', kind: 'pause', at: 1, hold: 1 }],
    })
    const timeline = (seconds: number) => ({
      ...sequence([{ ...still('a', 3), redactions: undefined }]),
      videoOverlays: [overlay(seconds)],
    }) as unknown as TimelineState
    const ticks = [500, 990, 1000, 1300, 1700, 1990, 2010, 3100]
    // Gone from 2 s on, with the overlay itself.
    const shown = [true, true, true, true, true, true, false, false]
    expect((await framesAt(timeline(1), ticks)).map(covered)).toEqual(shown)
    // One that ends before the overlay does still ends there.
    expect((await framesAt(timeline(0.95), ticks)).map(covered)).toEqual([true, ...Array(7).fill(false)])
  })

  it('an overlay and a text that last to the end are on the last frame', async () => {
    const timeline = {
      ...sequence([{ ...still('a', 1), redactions: undefined }]),
      texts: [{ ...DEFAULT_TEXT, id: 't', content: 'Bye', offset: 0, duration: 1 }],
      videoOverlays: [
        {
          id: 'o', clipId: 'take', name: 'take.webm', url: 'blob:take', duration: 6, inPoint: 0, outPoint: 1,
          offset: 0, x: 0, y: 0, width: 0.5, height: 0.5, volume: 1, muted: true,
        },
      ],
    } as unknown as TimelineState
    const frames = await framesAt(timeline, [500, 900, 1150])
    // The photo, then the overlay, which keeps its last picture past its trim.
    const draws = frames.map(({ ops }) => ops.filter((op) => op.startsWith('draw(')).map((op) => op.split(',')[0]))
    expect(draws).toEqual([
      ['draw(photo', 'draw(live at 0.50'],
      ['draw(photo', 'draw(live at 0.90'],
      ['draw(photo', 'draw(live at 0.90'],
    ])
    expect(frames.map(({ ops }) => ops.some((op) => op === 'text(Bye)'))).toEqual([true, true, true])
  })
})

describe('where a picture stops (#1457)', () => {
  const pause = (at: number, hold: number) => ({ kind: 'pause' as const, at, hold })

  it('is the last instant inside what is shown of the clip', () => {
    expect(lastSourceInstant(4, [], 4)).toBeCloseTo(3.999, 9)
    expect(lastSourceInstant(4, [], 1.5)).toBeCloseTo(1.499, 9)
    // At 2x, a millisecond of the video is two of the clip.
    expect(lastSourceInstant(4, [{ kind: 'speed', start: 0, end: 4, factor: 2 }], 2)).toBeCloseTo(3.998, 9)
  })

  it('lets a Pause show the instant it stands on, unless that is the end', () => {
    expect(lastSourceInstant(4, [pause(2, 1)], 2.5)).toBeCloseTo(2.001, 9)
    expect(lastSourceInstant(4, [pause(4, 1)], 5)).toBeCloseTo(3.999, 9)
  })
})

describe('frame composition of still overlay layers (#295)', () => {
  const baseEntry = {
    id: 'e1',
    clipId: 'c-base',
    name: 'base.webm',
    duration: 10,
    url: 'blob:base',
    inPoint: 0,
    outPoint: 10,
  }

  /** A still overlay on the round-number rect (160, 90, 80, 45) of 320x180. */
  const stillOverlay = (overrides: Partial<VideoOverlay> = {}): VideoOverlay => ({
    id: 'logo',
    kind: 'image',
    clipId: 'c-logo',
    name: 'logo.png',
    duration: 10,
    url: 'blob:logo',
    offset: 0,
    inPoint: 0,
    outPoint: 10,
    x: 0.5,
    y: 0.5,
    width: 0.25,
    height: 0.25,
    ...overrides,
  })

  const videoOverlay = (overrides: Partial<VideoOverlay> = {}): VideoOverlay => ({
    id: 'cam',
    clipId: 'c-cam',
    name: 'cam.webm',
    duration: 10,
    url: 'blob:cam',
    offset: 0,
    inPoint: 0,
    outPoint: 10,
    x: 0,
    y: 0,
    width: 0.25,
    height: 0.25,
    ...overrides,
  })

  /** A decoded <img> stand-in: tagged, so draw ops name it. */
  const decodedImage = (tag: string, width = 160, height = 90) =>
    ({ tag, naturalWidth: width, naturalHeight: height }) as unknown as HTMLImageElement

  const videoElement = (tag: string) =>
    ({
      tag,
      readyState: HTMLMediaElement.HAVE_ENOUGH_DATA,
      videoWidth: 160,
      videoHeight: 90,
      currentTime: 0,
    }) as unknown as HTMLVideoElement

  const composerFor = (
    overlays: VideoOverlay[],
    stills: Record<string, HTMLImageElement> = { 'blob:logo': decodedImage('logo-img') },
    replays: { overlay: VideoOverlay; element: HTMLVideoElement }[] = [],
  ) => {
    const main = fakeComposerContext()
    const composer = createFrameComposer({
      context: main.context,
      width: 320,
      height: 180,
      timeline: { entries: [baseEntry], videoOverlays: overlays },
      stillSources: new Map(Object.entries(stills)),
      overlayReplays: replays,
      createCanvas: () => {
        const buffer = fakeComposerContext()
        return {
          tag: 'buffer',
          width: 0,
          height: 0,
          getContext: () => buffer.context,
          ops: buffer.ops,
        } as unknown as HTMLCanvasElement
      },
    })
    return { composer, main }
  }

  const baseLayer = {
    source: { tag: 'base' } as unknown as CanvasImageSource,
    sourceWidth: 320,
    sourceHeight: 180,
    time: 0,
  }

  it('an overlay zoom (#699) magnifies the picture inside its rectangle, clipped to it', () => {
    // 2x on the right half's centre, holding from 1.5 s to 2.5 s.
    const zoom = { id: 'z1', start: 1, rampIn: 0.5, hold: 1, rampOut: 0.5, scale: 2, centerX: 0.75, centerY: 0.5 }
    const { composer, main } = composerFor([stillOverlay({ zooms: [zoom] })])
    composer.drawFrame(baseLayer, 0, 2)
    // The 80x45 picture doubles to 160x90 and shifts left by its own width,
    // so its right half covers the rectangle (160..240) exactly; the clip
    // around it keeps the rest off the frame.
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      'save',
      'draw(logo-img, [80, 67.5, 160, 90], none)',
      'restore',
    ])
    // Outside the zoom's window it draws exactly as an unzoomed overlay.
    const before = composerFor([stillOverlay({ zooms: [zoom] })])
    before.composer.drawFrame(baseLayer, 0, 0.5)
    expect(before.main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      'draw(logo-img, [160, 90, 80, 45], none)',
    ])
  })

  it('zoomRectWithin maps through the box as zoomRect maps through the frame (#699)', () => {
    const zoom = { scale: 2, centerX: 0.25, centerY: 0.5 }
    // A box that is the whole frame gives zoomRect's answer.
    expect(zoomRectWithin({ x: 0, y: 0, width: 320, height: 180 }, zoom, { x: 0, y: 0, width: 320, height: 180 })).toEqual(
      zoomRect({ x: 0, y: 0, width: 320, height: 180 }, zoom, 320, 180),
    )
    const identity = { x: 1, y: 2, width: 3, height: 4 }
    expect(zoomRectWithin(identity, { scale: 1, centerX: 0.5, centerY: 0.5 }, identity)).toBe(identity)
  })

  it('draws the decoded image letterboxed inside its placement rectangle', () => {
    const { composer, main } = composerFor([stillOverlay()])
    composer.drawFrame(baseLayer, 0, 0)
    // The 160x90 picture is 16:9, exactly the shape of its 80x45 card, so it
    // fills it — the same geometry a video overlay of the same size gets.
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      'draw(logo-img, [160, 90, 80, 45], none)',
    ])
  })

  it('letterboxes a mismatched picture within the card, leaving the base visible', () => {
    // A 4:3 picture in a 16:9 card: it keeps its aspect and spans the card's
    // middle, and the gutters are simply not drawn — the transparent-gutter
    // rule every overlay follows, which is what lets a logo sit on footage.
    const { composer, main } = composerFor([stillOverlay()], {
      'blob:logo': decodedImage('logo-img', 640, 480),
    })
    composer.drawFrame(baseLayer, 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      // 45 tall at 4:3 is 60 wide, centred in the 80-wide card: x 160+10.
      'draw(logo-img, [170, 90, 60, 45], none)',
    ])
  })

  it('is absent outside its window and present inside it', () => {
    const { composer, main } = composerFor([stillOverlay({ offset: 2, duration: 4, outPoint: 4 })])
    composer.drawFrame(baseLayer, 0, 1)
    expect(main.ops.some((op) => op.includes('logo-img'))).toBe(false)
    main.ops.length = 0
    composer.drawFrame(baseLayer, 0, 3)
    expect(main.ops).toContain('draw(logo-img, [160, 90, 80, 45], none)')
    main.ops.length = 0
    // Half-open at the end, like every other window in the model.
    composer.drawFrame(baseLayer, 0, 6)
    expect(main.ops.some((op) => op.includes('logo-img'))).toBe(false)
  })

  it('carries crop, orientation and colour adjustments exactly as a video layer does', () => {
    const { composer, main } = composerFor([
      stillOverlay({
        crop: { left: 0.5 },
        orientation: { rotation: 90 },
        colorAdjustments: { saturation: 0 },
      }),
    ])
    composer.drawFrame(baseLayer, 0, 0)
    const drawOps = main.ops.filter((op) => op.startsWith('draw(logo-img'))
    expect(drawOps).toHaveLength(1)
    // The overlay's own colour filter rides the draw (#195), independent of
    // the base layer's — the same string the preview sets as a CSS filter.
    expect(drawOps[0]).toContain('saturate(0%)')
    expect(main.ops).toContain('rotate(90)')
    // Crop keeps the right half of the source, so the draw's source rect
    // starts at x 80 and is 80 wide — the same drawLayerSource path.
    expect(drawOps[0]).toMatch(/^draw\(logo-img, \[80, 0, 80, 90,/)
  })

  it('cuts a masked still to the same silhouette as a masked video layer', () => {
    const { composer, main } = composerFor([stillOverlay({ shapeMask: { kind: 'ellipse' } })])
    composer.drawFrame(baseLayer, 0, 0)
    // The frame receives the cut scratch buffer, not the image directly.
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      'draw(buffer, [0, 0], none)',
    ])
  })

  // Overlay Moves (#834): the export draws a moving overlay's picture at
  // `overlayPictureRect` of `overlayRectAt` at each frame's time. A square
  // picture letterboxes inside the 16:9-ish rectangles, so the drawn rect is
  // the picture, not the placed box, and the check covers the letterbox too.
  const drawnRect = (ops: string[], tag: string): number[] => {
    const op = ops.find((each) => each.startsWith(`draw(${tag}, [`))
    expect(op, `a draw of ${tag}`).toBeDefined()
    return /\[([^\]]+)\]/.exec(op!)![1].split(', ').map(Number)
  }
  const expectDrawnAt = (ops: string[], tag: string, overlay: VideoOverlay, sequenceTime: number, size: [number, number]) => {
    const rect = overlayRectAt(overlay, sequenceTime - overlay.offset)
    const expected = overlayPictureRect({ ...overlay, ...rect }, size[0], size[1], 320, 180)
    const [x, y, width, height] = drawnRect(ops, tag)
    // Within 1 px, the issue's stated tolerance; the draw is exact here.
    expect(Math.abs(x - expected.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(y - expected.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(width - expected.width)).toBeLessThanOrEqual(1)
    expect(Math.abs(height - expected.height)).toBeLessThanOrEqual(1)
    return [x, y, width, height]
  }

  it('draws a moving still overlay at overlayRectAt a quarter of the way through a glide and at its midpoint (#834)', () => {
    // On screen from 1 s; the Move glides on-screen 1 → 3 (sequence 2 → 4)
    // from the top-left quarter to the bottom-right half.
    const moving = stillOverlay({
      offset: 1,
      x: 0,
      y: 0,
      width: 0.25,
      height: 0.25,
      moves: [{ id: 'm', start: 1, glide: 2, x: 0.5, y: 0.5, width: 0.5, height: 0.5 }],
    })
    const stills = { 'blob:logo': decodedImage('logo-img', 90, 90) }
    const drawn: number[][] = []
    for (const sequenceTime of [2.5, 3]) {
      const { composer, main } = composerFor([moving], stills)
      composer.drawFrame(baseLayer, 0, sequenceTime)
      drawn.push(expectDrawnAt(main.ops, 'logo-img', moving, sequenceTime, [90, 90]))
    }
    // The two frames differ, and the midpoint is the halfway box: a 0.375
    // frame-wide rectangle at 0.25, 0.25, letterboxing a square picture.
    expect(drawn[0]).not.toEqual(drawn[1])
    expect(drawn[1]).toEqual([80 + (120 - 67.5) / 2, 45, 67.5, 67.5])
  })

  it('draws a moving video overlay at overlayRectAt at the glide\'s midpoint, before it and after it (#834)', () => {
    const moving = videoOverlay({
      moves: [{ id: 'm', start: 1, glide: 1, x: 0.75, y: 0.75, width: 0.25, height: 0.25 }],
    })
    const replays = [{ overlay: moving, element: videoElement('cam-element') }]
    for (const [sequenceTime, expected] of [
      [0.5, [0, 0, 80, 45]],
      [1.5, [120, 67.5, 80, 45]],
      [3, [240, 135, 80, 45]],
    ] as const) {
      const { composer, main } = composerFor([moving], undefined, replays)
      composer.drawFrame(baseLayer, 0, sequenceTime)
      expect(drawnRect(main.ops, 'cam-element')).toEqual(expected)
      expectDrawnAt(main.ops, 'cam-element', moving, sequenceTime, [160, 90])
    }
  })

  it('interleaves both overlay kinds in add order', () => {
    const still = stillOverlay()
    const video = videoOverlay()
    const replays = [{ overlay: video, element: videoElement('cam-element') }]
    // Still added first: it draws first, so the video layer sits above it.
    const first = composerFor([still, video], undefined, replays)
    first.composer.drawFrame(baseLayer, 0, 0)
    expect(first.main.ops.filter((op) => op.startsWith('draw(logo-img') || op.startsWith('draw(cam-element'))).toEqual([
      'draw(logo-img, [160, 90, 80, 45], none)',
      'draw(cam-element, [0, 0, 80, 45], none)',
    ])
    // Video added first: the reverse, from the same collection.
    const second = composerFor([video, still], undefined, replays)
    second.composer.drawFrame(baseLayer, 0, 0)
    expect(second.main.ops.filter((op) => op.startsWith('draw(logo-img') || op.startsWith('draw(cam-element'))).toEqual([
      'draw(cam-element, [0, 0, 80, 45], none)',
      'draw(logo-img, [160, 90, 80, 45], none)',
    ])
  })

  it('skips a still whose image is missing or has not decoded', () => {
    // Nothing truthful to draw, so it is skipped rather than drawn as a
    // zero-sized or empty rectangle — the video path's rule for an element
    // that never decoded a frame.
    const missing = composerFor([stillOverlay()], {})
    missing.composer.drawFrame(baseLayer, 0, 0)
    expect(missing.main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
    ])
    const undecoded = composerFor([stillOverlay()], {
      'blob:logo': decodedImage('logo-img', 0, 0),
    })
    undecoded.composer.drawFrame(baseLayer, 0, 0)
    expect(undecoded.main.ops.some((op) => op.includes('logo-img'))).toBe(false)
  })

  it('leaves a video-only timeline byte-identical', () => {
    // The loop now iterates overlays rather than replays; for a timeline
    // with no stills that must be the same calls in the same order.
    const video = videoOverlay()
    const { composer, main } = composerFor([video], {}, [
      { overlay: video, element: videoElement('cam-element') },
    ])
    composer.drawFrame(baseLayer, 0, 0)
    expect(main.ops).toEqual([
      'fill(#000, 0, 0, 320, 180)',
      'draw(base, [0, 0, 320, 180], none)',
      'draw(cam-element, [0, 0, 80, 45], none)',
    ])
  })
})
