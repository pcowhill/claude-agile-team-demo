import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { readUrlPictureTimes } from './filePictureTimes'

/** When a file's pictures begin: one every 0.01 s, except in the files a test sets. */
const readTimes = vi.fn<typeof readUrlPictureTimes>()
/** As the file is read when all of its pictures are shown. */
const shown = (...lists: number[][]) => lists.map((times) => ({ shown: times, hidden: [] }))
vi.mock('./filePictureTimes', () => ({ readUrlPictureTimes: (url: string) => readTimes(url) }))
let createPictureClock: (typeof import('./pictureTime'))['createPictureClock']
let createPictureSpans: (typeof import('./pictureTime'))['createPictureSpans']
let loadPictureTimes: (typeof import('./pictureTime'))['loadPictureTimes']
let shownTime: (typeof import('./pictureTime'))['shownTime']
let isPictureDue: (typeof import('./pictureTime'))['isPictureDue']
let nextPictureAfter: (typeof import('./pictureTime'))['nextPictureAfter']
let isSoundOver: (typeof import('./pictureTime'))['isSoundOver']
let hasNoSound: (typeof import('./pictureTime'))['hasNoSound']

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
  readTimes.mockReset().mockResolvedValue(shown(Array.from({ length: 1000 }, (_, index) => index / 100)))
  // A module of its own for each test: it keeps what it learns of the browser and of files.
  vi.resetModules()
  ;({ createPictureClock, createPictureSpans, hasNoSound, isPictureDue, isSoundOver, loadPictureTimes, nextPictureAfter, shownTime } = await import('./pictureTime'))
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
    expect(read(video)).toBeCloseTo(2.44, 9)
    element.paused = true
    expect(read(video)).toBe(2.16)
    element.seeking = true
    expect(read(video)).toBe(Infinity)
  })
})

describe('createPictureClock where the rate goes down (#1605)', () => {
  /** An element that has played at 8× to 2.9 s, and is set to 1× by the next read, 0.02 s later. */
  const slowed = () => {
    const { element, video } = fake({ currentTime: 2.9, playbackRate: 8 })
    const read = createPictureClock()
    const at = (ms: number, state: Partial<HTMLVideoElement>) => {
      now += ms
      Object.assign(element, state)
      return read(video)
    }
    expect(at(0, {})).toBeCloseTo(3.14, 9)
    return at
  }

  it('reckons at the rate before up to then, and goes no lower until the clock has moved at the new one', () => {
    const at = slowed()
    expect(at(20, { playbackRate: 1 })).toBeCloseTo(3.3, 9)
    // It stands for a moment (`changeRate`), and the clock is told what it was before.
    expect(at(10, { playbackRate: 0, currentTime: 2.95 })).toBeCloseTo(3.3, 9)
    expect(at(20, { playbackRate: 1 })).toBeCloseTo(3.3, 9)
    expect(at(20, { currentTime: 3.1 })).toBeCloseTo(3.17, 9)
    expect(at(10, {})).toBeCloseTo(3.18, 9)
  })

  it('forgets it with a seek', () => {
    const at = slowed()
    at(20, { playbackRate: 1 })
    expect(at(20, { seeking: true })).toBe(Infinity)
    expect(at(20, { seeking: false, currentTime: 2.95 })).toBeCloseTo(3.02, 9)
  })
})

describe('createPictureClock on a page that is held up (#1505)', () => {
  /** Reads an element at each of `reads`, [wall clock in ms, its `currentTime`], and gives the last answer. */
  const lastOf = (reads: readonly (readonly [number, number])[]) => {
    const { element, video } = fake()
    const read = createPictureClock()
    return reads.map(([at, time]) => {
      now = at
      element.currentTime = time
      return read(video)
    }).at(-1)!
  }

  it('counts from before the last read where the new time was already old then', () => {
    // Measured in Firefox (run 51755878619): the picture from 2.000 s was on
    // at the last of these, and the clock read as 1.998 at most.
    const reads = [
      [12056, 1.741], [12058, 1.741], [12102, 1.741], [12104, 1.741], [12110, 1.821], [12112, 1.821], [12125, 1.821],
      [12127, 1.821], [12143, 1.821], [12146, 1.821], [12210, 1.821], [12211, 1.821], [12293, 1.864], [12295, 1.864],
    ] as const
    expect(lastOf(reads)).toBeGreaterThan(2.03)
    expect(lastOf(reads)).toBeLessThan(2.1)
  })

  it('does so where the page was held up for less than that, two frames before', () => {
    // As above (run 51762134690): 1.996 s at most, and the picture from 2.000 s.
    expect(lastOf([
      [8165, 1.72], [8178, 1.72], [8209, 1.812], [8224, 1.812], [8255, 1.852], [8263, 1.852], [8304, 1.852],
      [8322, 1.852], [8354, 1.893], [8375, 1.893],
    ])).toBeCloseTo(2.059, 9)
  })

  it('does not run ahead of a clock that stood still or went back, once the page keeps up', () => {
    // It stood for 0.3 s while the page went on.
    const stood = Array.from({ length: 20 }, (_, index) => [1000 + index * 16, 2] as const)
    expect(lastOf([...stood, [1320, 2.01]])).toBeCloseTo(2.076, 9)
    // Not read for 10 s, and then sought back.
    expect(lastOf([[1000, 2], [11000, 12], [11016, 3]])).toBeCloseTo(3.066, 9)
    expect(lastOf([[1000, 2], [11000, 12], [11016, 3], [11032, 3.016]])).toBeCloseTo(3.082, 9)
  })
})

describe('isPictureDue (#1515, #1517)', () => {
  it('says whether a picture is the one that the file has on at a time', async () => {
    readTimes.mockResolvedValue(shown([0, 1, 1.0333333333, 4]))
    expect(isPictureDue('blob:a', 1, 1.02)).toBeNull()
    await loadPictureTimes(['blob:a'])
    expect(isPictureDue('blob:a', 1, 1.02)).toBe(true)
    expect(isPictureDue('blob:a', 1, 0.99)).toBe(false)
    expect(isPictureDue('blob:a', 1, 1.04)).toBe(false)
    // Chromium's own number for it, in whole microseconds.
    expect(isPictureDue('blob:a', 1.033333, 3.9)).toBe(true)
    expect(isPictureDue('blob:a', 4, 90)).toBe(true)
    // It is due from its first microsecond, and one that is only begun does not count.
    expect(isPictureDue('blob:a', 1.033333, 1.033333)).toBe(true)
    expect(isPictureDue('blob:a', 4, 3.9999999999)).toBe(false)
    expect(isPictureDue('blob:a', 1.033333, 3.9999999999)).toBe(true)
  })

  it('leaves out the pictures that are never shown (#1509)', async () => {
    readTimes.mockResolvedValue([{ shown: [0, 1, 4], hidden: [2] }])
    await loadPictureTimes(['blob:a'])
    expect(isPictureDue('blob:a', 1, 3)).toBe(true)
    expect(isPictureDue('blob:a', 1, 4)).toBe(false)
  })

  it('takes the reading of an MP4 that has the picture, and says nothing if none has', async () => {
    readTimes.mockResolvedValue(shown([0, 0.0233, 0.0566], [0, 0.0333, 0.0667]))
    await loadPictureTimes(['blob:a'])
    expect(isPictureDue('blob:a', 0.0333, 0.06)).toBe(true)
    expect(isPictureDue('blob:a', 0.0233, 0.06)).toBe(false)
    expect(isPictureDue('blob:a', 0.045, 0.06)).toBeNull()
  })

  it('has its files read in a browser that says which picture is on, too', async () => {
    showing(2.9)
    shownTime(fake().video)
    await loadPictureTimes(['blob:a'])
    expect(isPictureDue('blob:a', 2, 2.005)).toBeNull()
    await loadPictureTimes(['blob:a'], true)
    expect(isPictureDue('blob:a', 2, 2.005)).toBe(true)
  })
})

describe('nextPictureAfter (#1511)', () => {
  it('says when the next picture that is shown begins, once the file is read', async () => {
    readTimes.mockResolvedValue([{ shown: [0, 1, 4], hidden: [2] }])
    expect(nextPictureAfter('blob:a', 0.5)).toBeNull()
    await loadPictureTimes(['blob:a'])
    expect([0.5, 1, 3.9, 4].map((time) => nextPictureAfter('blob:a', time))).toEqual([1, 4, 4, null])
  })

  it('takes the first one of the readings of an MP4', async () => {
    readTimes.mockResolvedValue(shown([0, 1.1], [0, 1, 2]))
    await loadPictureTimes(['blob:a'])
    expect([0.5, 1.5].map((time) => nextPictureAfter('blob:a', time))).toEqual([1, 2])
  })
})

describe('isSoundOver (#1552)', () => {
  const times = { shown: [0, 1, 2], hidden: [] }

  it('says it of a file that is read, from a little before the sound ends on', async () => {
    readTimes.mockResolvedValue([{ ...times, lastSound: 1 }])
    expect(isSoundOver('blob:a', 2)).toBe(false)
    await loadPictureTimes(['blob:a'])
    expect([0.5, 0.89, 0.91, 2].map((time) => isSoundOver('blob:a', time))).toEqual([false, false, true, true])
  })

  it('goes by the later end where a file can be read in two ways, and says it of one without sound', async () => {
    readTimes.mockResolvedValueOnce([{ ...times, lastSound: 1 }, { ...times, lastSound: 1.5 }]).mockResolvedValueOnce([times])
    await loadPictureTimes(['blob:a', 'blob:b'])
    expect([1.3, 1.5].map((time) => isSoundOver('blob:a', time))).toEqual([false, true])
    expect(isSoundOver('blob:b', 0)).toBe(true)
  })

  it('does not know it of a file that cannot be read', async () => {
    readTimes.mockResolvedValue(null)
    await loadPictureTimes(['blob:a'])
    expect(isSoundOver('blob:a', 2)).toBe(false)
  })
})

describe('hasNoSound (#1672)', () => {
  it('says it only of a file that is read and has none', async () => {
    const times = { shown: [0, 1, 2], hidden: [] }
    readTimes.mockResolvedValueOnce([times]).mockResolvedValueOnce([{ ...times, lastSound: 0 }]).mockResolvedValueOnce(null)
    expect(hasNoSound('blob:silent')).toBe(false)
    await loadPictureTimes(['blob:silent', 'blob:sound', 'blob:unknown'])
    expect(['blob:silent', 'blob:sound', 'blob:unknown'].map((src) => hasNoSound(src))).toEqual([true, false, false])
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
    const during = (since: number) => [{ from: 1.95, to: expect.closeTo(2.07, 9) }, { from: 4.95, to: expect.closeTo(5.05 + since, 9) }]
    expect(read(video, Infinity)).toEqual(during(0.02))
    // The picture stands while the seek lasts. The one sought can come on
    // before the page is told that it is over, from up to 0.05 s before 5 s
    // (#1500) to as far after it as it can have played since (#1505).
    now += 300
    expect(read(video, Infinity)).toEqual(during(0.32))
    element.paused = true
    expect(read(video, Infinity)).toEqual(during(0))
    // Another seek before that one is over: its picture may be on by now.
    Object.assign(element, { currentTime: 7, paused: false })
    expect(read(video, Infinity)).toEqual([...during(0), { from: 6.95, to: expect.closeTo(7.37, 9) }])
    element.seeking = false
    expect(read(video, 7.06)).toEqual([{ from: 6.95, to: 7.06 }])
    // Another source has none of the first one's pictures.
    Object.assign(element, { currentTime: 1, seeking: true, currentSrc: 'blob:b' })
    expect(read(video, Infinity)).toEqual([{ from: 0.95, to: 1.05 }])
  })

  it('lets that picture have played on at the rate from before, where both are set at once (Firefox, #1605)', () => {
    showing(FIREFOX)
    const { element, video } = fake({ currentTime: 2.8, playbackRate: 8 })
    const read = createPictureSpans()
    read(video, 3.04)
    now += 20
    Object.assign(element, { playbackRate: 1, currentTime: 2.3, seeking: true })
    expect(Math.max(...read(video, Infinity).map(({ to }) => to))).toBeCloseTo(3.2, 9)
  })

  it('counts the picture from before a seek for three more frames of a page that shows the element itself (Firefox, #1490)', async () => {
    const { element, video } = fake()
    showing(FIREFOX)
    await loadPictureTimes(['blob:a', 'blob:b'])
    const read = createPictureSpans({ onPage: true })
    const before = { from: 1.95, to: expect.closeTo(2.07, 9) }
    const after = { from: 4.95, to: 5.06 }
    read(video, 2.05)
    now += 20
    Object.assign(element, { currentTime: 5, seeking: true })
    read(video, Infinity)
    element.seeking = false
    // Each layer reads it in each frame.
    for (const spans of [[after, before], [after, before], [after, before], [after]]) {
      now += 16
      const [first] = read(video, 5.06)
      expect(first).toEqual(after)
      expect(read(video, 5.06).filter(({ to }) => to < 3)).toEqual(spans.slice(1))
    }
    // A seek that was over before the page read it, and one step of the playing clock, which is none.
    element.currentTime = 7
    expect(read(video, 7.05).slice(1)).toEqual([{ from: 4.95, to: expect.closeTo(5.06, 9) }])
    now += 100
    read(video, 7.05)
    now += 100
    read(video, 7.05)
    now += 40
    element.currentTime = 7.04
    expect(read(video, 7.09)).toHaveLength(1)
    // Another source has none of the first one's pictures.
    Object.assign(element, { currentTime: 1, currentSrc: 'blob:b' })
    expect(read(video, 1.05)).toHaveLength(1)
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

  it('gives a picture that stands long as well as the time around the clock (Chromium, #1506)', () => {
    const { element, video } = fake({ paused: true, currentTime: 2.9 })
    showing(2)
    const read = createPictureSpans()
    const long = { from: 2, to: 2.03 }
    expect(read(video, 2.9)).toEqual([long, { from: 2.85, to: expect.closeTo(2.93, 9) }])
    element.paused = false
    expect(read(video, 2.97)).toEqual([long, { from: 2.85, to: 2.97 }])
    // The very first picture is one like any other, now that the browser says.
    element.currentTime = 0.9
    showing(0)
    expect(read(video, 0.95)).toEqual([{ from: 0, to: 0.03 }, { from: 0.85, to: 0.95 }])
  })

  it('keeps the picture from before a seek as well as what the browser says during it (Chromium, #1506)', () => {
    const { element, video } = fake({ paused: true, currentTime: 4 })
    showing(4)
    const read = createPictureSpans()
    read(video, 4)
    Object.assign(element, { currentTime: 1.9, seeking: true })
    const around = { from: expect.closeTo(1.85, 9), to: expect.closeTo(1.95, 9) }
    const from4 = { from: 4, to: expect.closeTo(4.03, 9) }
    expect(read(video, Infinity)).toEqual([from4, from4, around])
    // The one that is sought has come on, and it is one that stands long.
    showing(1)
    expect(read(video, Infinity)).toEqual([{ from: 1, to: 1.03 }, from4, around])
    // The seek is said to be over before its picture is on (#276).
    element.seeking = false
    showing(4)
    expect(read(video, 1.9)).toEqual([from4, { from: expect.closeTo(1.85, 9), to: expect.closeTo(1.93, 9) }])
  })

  it('gives no time of a picture far from the clock to a caller that asks for one (`shownTime`)', () => {
    const { element, video } = fake({ paused: true })
    showing(1.9)
    expect(shownTime(video)).toBe(1.9)
    element.currentTime = 5
    expect(shownTime(video)).toBeNull()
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
      readTimes.mockResolvedValue(shown(ten))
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
      readTimes.mockResolvedValue(shown(ten, ten.map((time) => time + 0.04)))
      await loadPictureTimes(['blob:a'])
      expect(earliest(2.98)).toBe(2.84)
      expect(earliest(3)).toBe(2.9)
    })

    it('goes back to a picture that stands long, however long that is (#1506)', async () => {
      showing(FIREFOX)
      readTimes.mockResolvedValue(shown([0, 1, 40]))
      await loadPictureTimes(['blob:a'])
      expect(earliest(1.4)).toBe(1)
      expect(earliest(39)).toBe(1)
      expect(earliest(39, { paused: false, playbackRate: 2 })).toBe(1)
      expect(earliest(40.06)).toBe(40)
    })

    it('goes on to the picture after one that is never shown, from that one’s time on (#1509)', async () => {
      showing(FIREFOX)
      // Shown at 2.0, 2.4 and 2.7 s, and hidden ones at 2.1 and 2.7 s.
      readTimes.mockResolvedValue([{ shown: [0, 2, 2.4, 2.7], hidden: [2.1, 2.7] }])
      await loadPictureTimes(['blob:a'])
      const firefox = { mozCaptureStream: () => {} } as Partial<HTMLVideoElement>
      const span = (time: number, state: Partial<HTMLVideoElement> = {}) => {
        const { video } = fake({ paused: true, currentTime: time, ...firefox, ...state })
        const { from, to } = createPictureSpans()(video, time + 0.05)[0]
        return { from, to: Number(to.toFixed(9)) }
      }
      expect(span(2.06)).toEqual({ from: 2, to: 2.09 })
      expect(span(2.12)).toEqual({ from: 2, to: 2.4 })
      // A seek brings the next one on there, and played on to, the one before it can still be on.
      expect(span(2.3)).toEqual({ from: 2, to: 2.4 })
      expect(span(2.42)).toEqual({ from: 2, to: 2.45 })
      expect(span(2.5)).toEqual({ from: 2.4, to: 2.53 })
      // One at the same time as the next picture changes nothing.
      expect(span(2.8)).toEqual({ from: 2.7, to: 2.83 })
      // Playing, the picture can be ahead of the clock, and a seek can be over already.
      expect(span(2.06, { paused: false }).to).toBe(2.4)
      expect(span(2.12, { seeking: true }).to).toBe(2.4)
      // Other browsers put it on at its own time.
      const { video } = fake({ paused: true, currentTime: 2.12 })
      expect(createPictureSpans()(video, 2.12)[0].to).toBeCloseTo(2.15, 9)
    })

    it('counts the picture that plays on to such a place while a seek begins (#1509)', async () => {
      showing(FIREFOX)
      readTimes.mockResolvedValue([{ shown: [0, 2, 2.4, 4], hidden: [2.1] }])
      await loadPictureTimes(['blob:a'])
      const { element, video } = fake({ currentTime: 2, ...{ mozCaptureStream: () => {} } })
      const read = createPictureSpans()
      expect(read(video, 2.05)).toEqual([{ from: 0, to: 2.05 }])
      now += 60
      Object.assign(element, { currentTime: 4.5, seeking: true })
      expect(read(video, Infinity)[0]).toEqual({ from: 0, to: 2.4 })
    })

    it('goes back to the start while the file is read, and where it cannot be (#1514)', async () => {
      showing(FIREFOX)
      expect(earliest(2.98)).toBe(-Infinity)
      await vi.waitFor(() => expect(earliest(2.98)).toBeCloseTo(2.93, 9))
      expect(readTimes).toHaveBeenCalledTimes(1)
      readTimes.mockResolvedValue(null)
      await loadPictureTimes(['blob:b'])
      expect(earliest(2.98, { currentSrc: 'blob:b' })).toBe(-Infinity)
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

    it('does not believe Firefox’s number at any speed (#1508)', async () => {
      readTimes.mockResolvedValue(shown(ten))
      await loadPictureTimes(['blob:a'])
      for (const playbackRate of [1, 2, 2.5, 4, 8, 16]) {
        for (const [time, from] of [[1.18, 1.1], [1.98, 1.9], [2.98, 2.9]]) {
          showing(Math.floor(time) / 1_000_000)
          expect(earliest(time, { playbackRate }), `${time} at ${playbackRate}`).toBe(from)
        }
      }
    })

    it('reads no file where the browser says', async () => {
      showing(2.9)
      expect(earliest(2.98)).toBe(2.9)
      await loadPictureTimes(['blob:a'])
      expect(earliest(4)).toBe(2.9)
      expect(readTimes).not.toHaveBeenCalled()
    })
  })
})
