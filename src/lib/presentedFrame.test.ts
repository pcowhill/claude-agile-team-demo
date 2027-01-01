import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { readUrlPictureTimes } from './filePictureTimes'
import { armPresentedFrame, firstPicture, nextPicture, readDuePictures, whenShown } from './presentedFrame'

/** When each file's pictures begin, or null where that cannot be read. */
const readTimes = vi.fn<typeof readUrlPictureTimes>()
vi.mock('./filePictureTimes', () => ({ readUrlPictureTimes: (url: string) => readTimes(url) }))

describe('the waits for a picture that a load or a seek brings on (#1461, #1513)', () => {
  /** What Chromium says of the element's picture, in seconds, and whether drawing it paints anything. */
  let shows: number | null
  let paints: boolean

  /** An element that has played for `played` stretches since its load. */
  const video = (played = 0) => Object.defineProperty(document.createElement('video'), 'played', { value: { length: played } })

  /** How long `wait` takes, in ms, if `change` happens after 10. */
  const lasts = async (wait: Promise<void>, change = () => {}) => {
    const from = performance.now()
    setTimeout(change, 10)
    let until: number | null = null
    void wait.then(() => (until = performance.now()))
    await vi.advanceTimersByTimeAsync(1000)
    return until! - from
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    shows = 0
    paints = true
    vi.stubGlobal('VideoFrame', class {
      timestamp: number
      constructor() {
        if (shows === null) throw new DOMException('no picture', 'InvalidStateError')
        this.timestamp = shows * 1_000_000
      }
      close() {}
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      drawImage: () => {},
      getImageData: () => ({ data: [0, 0, 0, paints ? 255 : 0] }),
    }) as never)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('after a load, waits while drawing the element paints nothing, though it names its picture', async () => {
    expect(await lasts(firstPicture(video()))).toBe(0)
    paints = false
    expect(await lasts(firstPicture(video()), () => (paints = true))).toBe(12)
    paints = false
    // One that has played has had its first picture.
    expect(await lasts(firstPicture(video(1)))).toBe(0)
  })

  it('after a seek, waits while the element still shows the picture from before', async () => {
    expect(await lasts(nextPicture(video(), 2.4)(), () => (shows = 2))).toBe(12)
    // On from a later one, also where it has played.
    shows = 4
    expect(await lasts(nextPicture(video(1), 2.4)(), () => (shows = 2))).toBe(12)
  })

  it('does not wait once another picture is on, however long before the time sought it began', async () => {
    const next = nextPicture(video(), 2.9)
    shows = 2
    expect(await lasts(next())).toBe(0)
  })

  it('does not wait where the picture on show can be the one due', async () => {
    // As where a clip was split in two.
    shows = 1.3
    expect(await lasts(nextPicture(video(), 1.32)())).toBe(0)
    // It is not one from after the time sought, nor from a frame before.
    expect(await lasts(nextPicture(video(), 1.28)())).toBe(60)
    expect(await lasts(nextPicture(video(), 1.35)())).toBe(60)
    // One that stands long, in an element that has shown it already.
    expect(await lasts(nextPicture(video(1), 1.9)())).toBe(0)
  })

  describe('where the file says when its pictures begin (#1515, #1517)', () => {
    /** An element of a file of its own, whose pictures begin at `times`. */
    const of = async (times: number[] | null, played = 0) => {
      const element = video(played)
      element.src = `blob:${times?.join() ?? 'unread'}-${played}`
      readTimes.mockResolvedValue(times === null ? null : [{ shown: times, hidden: [] }])
      await readDuePictures([element.src])
      return element
    }

    it('waits in an element that has played too, where another picture is due', async () => {
      shows = 1
      const next = nextPicture(await of([0, 1, 2, 3], 1), 3.4)
      expect(await lasts(next(), () => (shows = 3))).toBe(12)
      // Also where it is the very next one, a moment later.
      shows = 1
      expect(await lasts(nextPicture(await of([0, 1, 1.02], 1), 1.03)(), () => (shows = 1.02))).toBe(12)
    })

    it('does not wait where the picture on show is the one due, however long ago it began', async () => {
      for (const played of [0, 1]) {
        for (const patient of [false, true]) {
          shows = 0
          expect(await lasts(nextPicture(await of([0, 1, 2], played), 0.9, patient)())).toBe(0)
        }
      }
    })

    it('goes by what it can see where the file cannot be read', async () => {
      shows = 1
      expect(await lasts(nextPicture(await of(null), 1.9)())).toBe(60)
      expect(await lasts(nextPicture(await of(null, 1), 3.4)())).toBe(0)
    })

    it('reads no file in Firefox, where nothing waits', async () => {
      readTimes.mockClear()
      Object.assign(HTMLMediaElement.prototype, { mozCaptureStream: () => {} })
      try {
        await readDuePictures(['blob:firefox'])
      } finally {
        delete (HTMLMediaElement.prototype as { mozCaptureStream?: unknown }).mozCaptureStream
      }
      expect(readTimes).not.toHaveBeenCalled()
    })
  })

  it('tells the Preview once a seek has landed, with none after it, and its picture is on the page (#1541)', async () => {
    vi.stubGlobal('requestAnimationFrame', (then: () => void) => setTimeout(then, 16))
    const element = video()
    const seeking = vi.spyOn(element, 'seeking', 'get').mockReturnValue(true)
    const shown = vi.fn()
    whenShown(element, 2.4, shown)
    // The end of a seek that another one has replaced.
    element.dispatchEvent(new Event('seeked'))
    await vi.advanceTimersByTimeAsync(200)
    expect(shown).not.toHaveBeenCalled()
    seeking.mockReturnValue(false)
    element.dispatchEvent(new Event('seeked'))
    await vi.advanceTimersByTimeAsync(20)
    shows = 2
    await vi.advanceTimersByTimeAsync(20)
    expect(shown).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(20)
    expect(shown).toHaveBeenCalledTimes(1)

    const calledOff = vi.fn()
    const callOff = whenShown(element, 1, calledOff)
    element.dispatchEvent(new Event('seeked'))
    callOff()
    element.dispatchEvent(new Event('seeked'))
    await vi.advanceTimersByTimeAsync(200)
    expect(calledOff).not.toHaveBeenCalled()
  })

  it('gives up after 60 ms, where no other picture comes', async () => {
    expect(await lasts(nextPicture(video(), 0.9)())).toBe(60)
    paints = false
    expect(await lasts(firstPicture(video()))).toBe(60)
  })

  it('never asks for a frame callback, which makes Chromium hold the picture later on', async () => {
    const element = video()
    const asked = vi.fn()
    Object.assign(element, { requestVideoFrameCallback: asked })
    paints = false
    await lasts(firstPicture(element))
    await lasts(nextPicture(element, 2.4)())
    expect(asked).not.toHaveBeenCalled()
  })

  it('never asks Firefox for a frame callback, after which it can stop drawing the page (#1568)', async () => {
    const asked = vi.fn()
    const firefox = Object.assign(video(), { requestVideoFrameCallback: asked, mozCaptureStream: () => {} })
    expect(await lasts(armPresentedFrame(firefox, 2.4)())).toBe(0)
    expect(asked).not.toHaveBeenCalled()
    // Chromium is asked, and waited for.
    const chromium = Object.assign(video(), { requestVideoFrameCallback: asked })
    expect(await lasts(armPresentedFrame(chromium, 2.4)())).toBe(300)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('waits for nothing in a hidden tab, in Firefox, or for an audio element', async () => {
    paints = false
    const firefox = Object.assign(video(), { mozCaptureStream: () => {} })
    for (const element of [firefox, document.createElement('audio')]) {
      expect(await lasts(firstPicture(element))).toBe(0)
      expect(await lasts(nextPicture(element, 2.4)())).toBe(0)
    }
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    expect(await lasts(firstPicture(video()))).toBe(0)
    expect(await lasts(nextPicture(video(), 2.4)())).toBe(0)
  })
})
