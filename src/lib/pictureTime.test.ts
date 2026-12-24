import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPictureClock, createPictureSpans } from './pictureTime'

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

beforeEach(() => {
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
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

  it('gives the time around the clock where the browser does not say (Firefox)', () => {
    const { video } = fake()
    showing(0)
    expect(createPictureSpans()(video, 2.12)).toEqual([{ from: 1.95, to: 2.12 }])
  })

  it('keeps the picture from before a seek while the seek is under way, and forgets it after', () => {
    const { element, video } = fake()
    showing(0)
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

  it('counts a picture back from a clock that stands still, where the browser does not say (Firefox, #1488)', () => {
    const { video } = fake({ paused: true })
    showing(0)
    const read = createPictureSpans()
    for (const wait of [0, 5000]) {
      now += wait
      expect(read(video, 2)).toEqual([{ from: 1.95, to: 2.03 }])
    }
  })
})
