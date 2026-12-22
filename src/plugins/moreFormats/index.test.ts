import { afterEach, describe, expect, it } from 'vitest'
import { exportFormats } from '../../lib/exportFormats'
import type { TimelineState } from '../../lib/timeline'
import { builtInPlugins } from '../catalog'
import { tickAt, tickDurations, tickToKeep } from '../exportTicks'
import { APNG_FRAME_RATE, APNG_MAX_DIMENSION, WEBP_FRAME_RATE, WEBP_MAX_DIMENSION } from '../moreFormatsLimits'
import { activate, APNG_FORMAT_ID, PNG_SEQUENCE_FORMAT_ID, WAV_FORMAT_ID, WEBP_FORMAT_ID } from './index'
import { webpOutputSize } from './webpSink'

/**
 * The More export formats plugin (#858). Like the GIF plugin's tests, these
 * exercise the module the plugin runtime lazy-loads, against the app's real
 * registry singleton; the deactivate returned by `activate` is the cleanup.
 */

let deactivate: (() => void) | null = null

afterEach(() => {
  deactivate?.()
  deactivate = null
})

describe('More export formats activate/deactivate (#858)', () => {
  it('registers Animated WebP and the deactivate unregisters it', () => {
    expect(exportFormats.has(WEBP_FORMAT_ID)).toBe(false)
    deactivate = activate()
    const spec = exportFormats.get(WEBP_FORMAT_ID)
    expect(spec.label).toBe('Animated WebP')
    expect(spec.extension).toBe('webp')
    deactivate()
    deactivate = null
    expect(exportFormats.has(WEBP_FORMAT_ID)).toBe(false)
  })

  it('probes the canvas encoder rather than MediaRecorder, and offers no Size limit', () => {
    deactivate = activate()
    const spec = exportFormats.get(WEBP_FORMAT_ID)
    expect(spec.candidates).toEqual([])
    expect(spec.candidatesWithAudio).toEqual([])
    expect(spec.sizeLimit).toBeUndefined()
    // jsdom grants no 2D context, so the honest answer here is no, whatever
    // MediaRecorder says; the e2e suite proves the yes in Chromium.
    expect(spec.isSupported?.(() => true)).toBe(false)
  })

  it('states its limits in the format note: the numbers the sink uses', () => {
    deactivate = activate()
    const note = exportFormats.get(WEBP_FORMAT_ID).note
    expect(note).toContain(`${WEBP_FRAME_RATE} fps`)
    expect(note).toContain(`${WEBP_MAX_DIMENSION} px`)
    expect(note).toContain('soundless')
  })

  it('is in the catalog with no projectUses: an export format is not project state', () => {
    const plugin = builtInPlugins.find((spec) => spec.id === 'more-export-formats')
    expect(plugin?.name).toBe('More export formats')
    expect(plugin?.projectUses).toBeUndefined()
  })
})

describe('Animated PNG in the More export formats plugin (#864)', () => {
  it('registers Animated PNG beside Animated WebP, and the deactivate unregisters both', () => {
    expect(exportFormats.has(APNG_FORMAT_ID)).toBe(false)
    deactivate = activate()
    const spec = exportFormats.get(APNG_FORMAT_ID)
    expect(spec.label).toBe('Animated PNG (APNG)')
    expect(spec.extension).toBe('png')
    expect(exportFormats.has(WEBP_FORMAT_ID)).toBe(true)
    deactivate()
    deactivate = null
    expect(exportFormats.has(APNG_FORMAT_ID)).toBe(false)
    expect(exportFormats.has(WEBP_FORMAT_ID)).toBe(false)
  })

  it('probes the canvas, offers no Size limit, and states its limits in its note', () => {
    deactivate = activate()
    const spec = exportFormats.get(APNG_FORMAT_ID)
    expect(spec.candidates).toEqual([])
    expect(spec.candidatesWithAudio).toEqual([])
    expect(spec.sizeLimit).toBeUndefined()
    // jsdom grants no 2D context; the e2e suite proves the yes in a browser.
    expect(spec.isSupported?.(() => true)).toBe(false)
    expect(spec.note).toContain(`${APNG_FRAME_RATE} fps`)
    expect(spec.note).toContain(`${APNG_MAX_DIMENSION} px`)
    expect(spec.note).toContain('soundless')
    expect(spec.note).toContain('lossless')
  })
})

describe('PNG image sequence in the More export formats plugin (#865)', () => {
  it('registers the PNG image sequence beside the animations, and the deactivate unregisters it', () => {
    expect(exportFormats.has(PNG_SEQUENCE_FORMAT_ID)).toBe(false)
    deactivate = activate()
    const spec = exportFormats.get(PNG_SEQUENCE_FORMAT_ID)
    expect(spec.label).toBe('PNG image sequence (ZIP)')
    expect(spec.extension).toBe('zip')
    // After the animations; WAV (#866) follows it.
    expect(exportFormats.list().map((format) => format.id).slice(-4, -1)).toEqual([
      WEBP_FORMAT_ID,
      APNG_FORMAT_ID,
      PNG_SEQUENCE_FORMAT_ID,
    ])
    deactivate()
    deactivate = null
    expect(exportFormats.has(PNG_SEQUENCE_FORMAT_ID)).toBe(false)
  })

  it('is a video format with no Size limit, and its note says it follows the Frame rate and size', () => {
    deactivate = activate()
    const spec = exportFormats.get(PNG_SEQUENCE_FORMAT_ID)
    // Not audio-only: the dialog keeps Frame size and Frame rate, which this
    // format exists to honour.
    expect(spec.audioOnly).toBeUndefined()
    expect(spec.sizeLimit).toBeUndefined()
    expect(spec.candidates).toEqual([])
    expect(spec.isSupported?.(() => true)).toBe(false)
    expect(spec.note).toContain('Frame rate')
    expect(spec.note).toContain('Frame size')
    expect(spec.note).toContain('frame-00001.png')
    expect(spec.note).toContain('soundless')
  })
})

describe('WAV audio in the More export formats plugin (#866)', () => {
  it('registers WAV after the image formats, and the deactivate unregisters it', () => {
    expect(exportFormats.has(WAV_FORMAT_ID)).toBe(false)
    deactivate = activate()
    const spec = exportFormats.get(WAV_FORMAT_ID)
    expect(spec.label).toBe('WAV audio (uncompressed)')
    expect(spec.extension).toBe('wav')
    expect(exportFormats.list().map((format) => format.id).slice(-4)).toEqual([
      WEBP_FORMAT_ID,
      APNG_FORMAT_ID,
      PNG_SEQUENCE_FORMAT_ID,
      WAV_FORMAT_ID,
    ])
    deactivate()
    deactivate = null
    expect(exportFormats.has(WAV_FORMAT_ID)).toBe(false)
  })

  it('is audio-only with no Size limit, and its note states the rate and the size per minute', () => {
    deactivate = activate()
    const spec = exportFormats.get(WAV_FORMAT_ID)
    // Audio-only: the dialog hides Frame size and Frame rate, as for MP3.
    expect(spec.audioOnly).toBe(true)
    // Uncompressed audio has no bitrate to aim at.
    expect(spec.sizeLimit).toBeUndefined()
    expect(spec.candidates).toEqual([])
    expect(spec.note).toContain('16-bit stereo')
    expect(spec.note).toContain('44.1 or 48 kHz')
    expect(spec.note).toContain('MB per minute')
    expect(spec.note).toContain('no video track')
  })

  it('refuses, before exporting anything, a timeline too long for one WAV', async () => {
    deactivate = activate()
    const spec = exportFormats.get(WAV_FORMAT_ID)
    const hours = 7 * 3600
    const timeline: TimelineState = {
      entries: [
        {
          id: 'long',
          clipId: '',
          name: 'Color slate',
          duration: hours,
          url: '',
          inPoint: 0,
          outPoint: hours,
          kind: 'slate',
          color: '#000000',
        },
      ],
      transitions: [],
      zooms: [],
      audioTracks: [],
    }
    await expect(spec.encode(timeline)).rejects.toThrow(
      'A WAV file holds at most 4 GB, about 6 h 12 min at 48,000 Hz. Export a shorter range.',
    )
    // A range inside it is short enough, so it gets past the check (and
    // then fails here only for want of a browser to export in).
    await expect(spec.encode(timeline, { range: { start: 0, end: 60 } })).rejects.not.toThrow(/WAV file holds/)
  })
})

describe('the Animated WebP sink\'s sampling (#858)', () => {
  it('caps the longer side, never upscales, keeps the aspect', () => {
    expect(webpOutputSize(1920, 1080, 480)).toEqual({ width: 480, height: 270 })
    expect(webpOutputSize(1080, 1920, 480)).toEqual({ width: 270, height: 480 })
    expect(webpOutputSize(320, 240, 480)).toEqual({ width: 320, height: 240 })
  })

  it('puts a time that lands on a tick on that tick, despite floating point', () => {
    // 0.7 × 20 is 13.999… in floating point; 0.3 × 10 is 3.0000…4.
    expect(tickAt(0.7, 20)).toBe(14)
    expect(tickAt(0.3, 10)).toBe(3)
    expect(tickAt(0.299, 10)).toBe(2)
    expect(tickAt(0, 10)).toBe(0)
  })

  it('a frame lasts until the next kept tick, so a skipped tick holds the frame before it', () => {
    expect(tickDurations([0, 1, 2, 3], 10)).toEqual([100, 100, 100, 100])
    // Tick 2 was never delivered: frame 1 shows for two ticks, and the
    // animation still lasts as long as the export did.
    expect(tickDurations([0, 1, 3], 10)).toEqual([100, 200, 100])
  })

  /** The durations of an export whose frames were composed at `times`. */
  const durations = (times: number[], window?: { start: number; end: number }) => {
    const ticks: number[] = []
    for (const time of times) {
      const tick = tickToKeep(time, ticks.at(-1), 10, window)
      if (tick !== null) ticks.push(tick)
    }
    return tickDurations(ticks, 10, window)
  }

  it('lasts exactly the exported window, however late the last frame is composed (#1357)', () => {
    const window = { start: 0, end: 0.5 }
    const onTime = [0, 0.1, 0.2, 0.3, 0.4]
    expect(durations([...onTime, 0.5], window)).toEqual([100, 100, 100, 100, 100])
    expect(durations([...onTime, 0.67], window)).toEqual([100, 100, 100, 100, 100])
    // The page was busy from 0.25 s until after the end.
    expect(durations([0, 0.1, 0.2, 0.67], window)).toEqual([100, 100, 300])
    // Without a window, the late frame counts, as it always did.
    expect(durations([...onTime, 0.67])).toEqual([100, 100, 100, 100, 200, 100])
  })

  it('shows a late first frame from the start, even one past the end, and starts a range at its own start (#1357)', () => {
    expect(durations([0.23, 0.3, 0.4], { start: 0, end: 0.5 })).toEqual([300, 100, 100])
    expect(durations([0.23], { start: 0, end: 0.1 })).toEqual([100])
    expect(durations([1.5, 1.6, 1.8], { start: 1.5, end: 1.8 })).toEqual([100, 200])
  })

  it('counts a range\'s ticks from its own start, so one starting between ticks is not longer (#1360)', () => {
    const composed = (start: number, end: number) => {
      const times: number[] = []
      for (let index = 0; start + index / 60 < end + 1 / 60; index += 1) times.push(start + index / 60)
      return durations(times, { start, end })
    }
    // Whole numbers of ticks, starting between two: 2 s and 0.5 s.
    expect(composed(2.05, 4.05)).toEqual(Array(20).fill(100))
    expect(composed(2.25, 2.75)).toEqual(Array(5).fill(100))
    // Not a whole number of ticks: rounded up to the next, never down.
    expect(composed(2.09, 2.11)).toEqual([100])
    expect(composed(1.27, 2.32)).toEqual(Array(11).fill(100))
    // A skipped tick and a late last frame, as in the whole project.
    expect(durations([2.25, 2.35, 2.56, 2.93], { start: 2.25, end: 2.75 })).toEqual([100, 200, 200])
  })

  it('rounds on the running clock, so a rate that does not divide 1000 keeps exact time', () => {
    const durations = tickDurations([0, 1, 2, 3, 4, 5], 15)
    expect(durations).toEqual([67, 66, 67, 67, 66, 67])
    expect(durations.reduce((sum, value) => sum + value, 0)).toBe(400)
  })
})
