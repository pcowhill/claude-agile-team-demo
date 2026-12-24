import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { readUrlPictureTimes } from './filePictureTimes'

/** When a file's pictures begin: one every 0.01 s, except in the files a test sets. */
const readTimes = vi.fn<typeof readUrlPictureTimes>()
vi.mock('./filePictureTimes', () => ({ readUrlPictureTimes: (url: string) => readTimes(url) }))
let createPictureClock: (typeof import('./pictureTime'))['createPictureClock']
let createPictureSpans: (typeof import('./pictureTime'))['createPictureSpans']
let loadPictureTimes: (typeof import('./pictureTime'))['loadPictureTimes']

/** A <video>'s clock as these read it, set by hand, and the wall clock. */
let now = 0
const fake = (state: Partial<HTMLVideoElement> = {}) => {
  const element = { currentTime: 2, paused: false, seeking: false, playbackRate: 1, currentSrc: 'blob:a', ...state }
  return { element, video: element as unknown as HTMLVideoElement }
}

/** Chromium's answer to which picture an element shows: `times`, one per question, the last for good. */
function showing(...times: number[]) {
  vi.stubGlobal('VideoFrame', class {
    timestamp = (times.length > 1 ? times.shift()! : times[0]) * 1_000_000
    close() {}
  })
}

/** Firefox's answer, whatever the picture: its time in whole seconds, as if they were microseconds (#1496). */
const FIREFOX = 2 / 1_000_000

beforeEach(async () => {
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  readTimes.mockReset().mockResolvedValue([Array.from({ length: 1000 }, (_, index) => index / 100)])
  // A module of its own for each test: it keeps what it learns of the browser and of files.
  vi.resetModules()
  ;({ createPictureClock, createPictureSpans, loadPictureTimes } = await import('./pictureTime'))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('createPictureClock (#1457, #1460)', () => {
  it('reads a clock that stands still as one that may be behind the picture', () => {
    const { element, video } = fake()
    const read = createPictureClock()
    expect(read(video)).toBeCloseTo(2.05, 9)
    now += 150
    expect(read(video)).toBeCloseTo(2.2, 9)
    // The new value can be as old as the last read that did not see it.
    now += 100
    element.currentTime = 2.16
    expect(read(video)).toBeCloseTo(2.31, 9)
    now += 10
    expect(read(video)).toBeCloseTo(2.32, 9)
    element.playbackRate = 2
    expect(read(video)).toBeCloseTo(2.43, 9)
    element.paused = true
    expect(read(video)).toBe(2.16)
    element.seeking = true
    expect(read(video)).toBe(Infinity)
  })
})

describe('createPictureSpans (#1460)', () => {
  it('gives the browser’s answer from before and after the picture is drawn (Chromium)', () => {
    const { video } = fake()
    showing(2.033, 2.067)
    const asked: string[] = []
    expect(createPictureSpans()(video, 9, () => asked.push('drawn'))).toEqual([{ from: 2.033, to: expect.closeTo(2.097, 9) }])
    expect(asked).toEqual(['drawn'])
  })

  it('gives both pictures when a seek went back between the two answers', () => {
    const { video } = fake({ seeking: true })
    showing(2.4, 1.967)
    expect(createPictureSpans()(video, Infinity)).toEqual([
      { from: 2.4, to: expect.closeTo(2.43, 9) },
      { from: 1.967, to: expect.closeTo(1.997, 9) },
    ])
  })

  it('gives the time around the clock where the browser does not say (Firefox)', async () => {
    const { video } = fake()
    showing(FIREFOX)
    await loadPictureTimes(['blob:a'])
    expect(createPictureSpans()(video, 2.12)).toEqual([{ from: 1.95, to: 2.12 }])
  })

  it('keeps the picture from before a seek while the seek is under way, and forgets it after', async () => {
    const { element, video } = fake()
    showing(FIREFOX)
    await loadPictureTimes(['blob:a', 'blob:b'])
    const read = createPictureSpans()
    read(video, 2.05)
    now += 20
    Object.assign(element, { currentTime: 5, seeking: true })
    const during = [{ from: 1.95, to: expect.closeTo(2.07, 9) }, { from: 4.95, to: 5.05 }]
    expect(read(video, Infinity)).toEqual(during)
    // The picture stands while the seek lasts, and the one sought can come on
    // before it ends, from up to as far before 5 s as after the seek (#1500).
    now += 300
    expect(read(video, Infinity)).toEqual(during)
    element.seeking = false
    expect(read(video, 5.06)).toEqual([{ from: 4.95, to: 5.06 }])
    // Another source has none of the first one's pictures.
    Object.assign(element, { currentTime: 1, seeking: true, currentSrc: 'blob:b' })
    expect(read(video, Infinity)).toEqual([{ from: 0.95, to: 1.05 }])
  })

  it('gives the picture an element stands on, however long it has stood there (#1488)', () => {
    const { video } = fake({ paused: true })
    // It can be the one before the moment the clock is at.
    showing(1.967)
    const read = createPictureSpans()
    const standing = [{ from: 1.967, to: expect.closeTo(1.997, 9) }]
    expect(read(video, 2)).toEqual(standing)
    now += 5000
    let drawn = 0
    expect(read(video, 2, () => drawn++)).toEqual(standing)
    expect(drawn).toBe(1)
  })

  it('counts a picture back from a clock that stands still, where the browser does not say (Firefox, #1488)', async () => {
    const { video } = fake({ paused: true })
    showing(FIREFOX)
    await loadPictureTimes(['blob:a'])
    const read = createPictureSpans()
    for (const wait of [0, 5000]) {
      now += wait
      expect(read(video, 2)).toEqual([{ from: 1.95, to: 2.03 }])
    }
  })

  describe('from where the picture begins in the file, where the browser does not say (Firefox, #1496)', () => {
    /** The earliest moment that a paused element's picture can be from, with its clock at `time`. */
    const earliest = (time: number, state: Partial<HTMLVideoElement> = {}) => {
      const { video } = fake({ paused: true, currentTime: time, ...state })
      return createPictureSpans()(video, time)[0].from
    }
    const ten = Array.from({ length: 50 }, (_, index) => index / 10)

    it('goes back to the picture due 0.05 s before the clock', async () => {
      showing(FIREFOX)
      readTimes.mockResolvedValue([ten])
      await loadPictureTimes(['blob:a'])
      expect(earliest(2.98)).toBe(2.9)
      expect(earliest(3.04)).toBe(2.9)
      expect(earliest(3.06)).toBe(3)
      expect(earliest(3, { seeking: true })).toBe(2.9)
      // Past the last picture, and before the first.
      expect(earliest(5.2)).toBe(4.9)
      showing(0)
      expect(earliest(0)).toBeCloseTo(-0.05, 9)
    })

    it('takes the earlier of two readings of a file', async () => {
      showing(FIREFOX)
      readTimes.mockResolvedValue([ten, ten.map((time) => time + 0.04)])
      await loadPictureTimes(['blob:a'])
      expect(earliest(2.98)).toBe(2.84)
      expect(earliest(3)).toBe(2.9)
    })

    it('goes back no further than Chromium’s answer is believed', async () => {
      showing(FIREFOX)
      readTimes.mockResolvedValue([[0, 1, 4]])
      await loadPictureTimes(['blob:a'])
      expect(earliest(1.4)).toBe(1)
      expect(earliest(3)).toBe(2.5)
      expect(earliest(3, { playbackRate: 2 })).toBe(2)
    })

    it('goes back that far while the file is read, and where it cannot be', async () => {
      showing(FIREFOX)
      expect(earliest(2.98)).toBeCloseTo(2.48, 9)
      await vi.waitFor(() => expect(earliest(2.98)).toBeCloseTo(2.93, 9))
      expect(readTimes).toHaveBeenCalledTimes(1)
      readTimes.mockResolvedValue(null)
      await loadPictureTimes(['blob:b'])
      expect(earliest(2.98, { currentSrc: 'blob:b' })).toBeCloseTo(2.48, 9)
    })

    it('does not believe Firefox’s number while a seek goes back to the start', async () => {
      showing(FIREFOX)
      const { element, video } = fake({ paused: true })
      const read = createPictureSpans()
      await loadPictureTimes(['blob:a'])
      read(video, 2)
      Object.assign(element, { currentTime: 0.2, seeking: true })
      // The picture from before the seek, and the one that is sought.
      expect(read(video, Infinity)).toEqual([
        { from: 1.95, to: 2.03 },
        { from: 0.15, to: 0.25 },
      ])
    })

    it('reads no file where the browser says', async () => {
      showing(2.9)
      expect(earliest(2.98)).toBe(2.9)
      await loadPictureTimes(['blob:a'])
      // It does not say so for a picture this far from the clock.
      expect(earliest(4)).toBe(3.95)
      expect(readTimes).not.toHaveBeenCalled()
    })
  })
})
