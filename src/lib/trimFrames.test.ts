import { describe, expect, it, vi } from 'vitest'
import { TRIM_FRAME_COUNT, captureTrimFrames, trimFrameTimes, trimFramesFor } from './trimFrames'

describe('trimFrameTimes (#708)', () => {
  it('takes about twenty frames, each at the centre of its slice of the whole clip', () => {
    const times = trimFrameTimes(6)
    expect(TRIM_FRAME_COUNT).toBe(20)
    expect(times).toHaveLength(20)
    expect(times[0]).toBeCloseTo(0.15)
    expect(times[19]).toBeCloseTo(5.85)
    // Evenly spaced, so each frame stands over its own twentieth of the strip.
    for (let index = 1; index < times.length; index++) {
      expect(times[index] - times[index - 1]).toBeCloseTo(0.3)
    }
    // Never at either end: the last is inside the clip, where a seek lands.
    expect(Math.min(...times)).toBeGreaterThan(0)
    expect(Math.max(...times)).toBeLessThan(6)
  })

  it('takes none from a clip whose length is not known', () => {
    expect(trimFrameTimes(0)).toEqual([])
    expect(trimFrameTimes(Number.NaN)).toEqual([])
    expect(trimFrameTimes(5, 0)).toEqual([])
  })
})

describe('captureTrimFrames waits for each sought frame to be presented (#1131)', () => {
  /**
   * A detached <video> whose events are fired by hand, so the order of
   * `seeked` and presentation is pinned rather than assumed. `frame` is the
   * picture a draw would get: the last presented one, as when Chromium
   * fires `seeked` before presenting the sought frame (#1131, #1015).
   */
  class FakeVideo {
    muted = false
    preload = ''
    videoWidth = 320
    videoHeight = 180
    seeking = false
    frame = 0
    seeks: number[] = []
    private time = 0
    private listeners = new Map<string, Set<() => void>>()
    private frameCallbacks: ((now: number, metadata: { mediaTime: number }) => void)[] = []
    addEventListener(name: string, listener: () => void) {
      const set = this.listeners.get(name) ?? new Set()
      set.add(listener)
      this.listeners.set(name, set)
    }
    removeEventListener(name: string, listener: () => void) {
      this.listeners.get(name)?.delete(listener)
    }
    fire(name: string) {
      const listeners = [...(this.listeners.get(name) ?? [])]
      this.listeners.delete(name)
      for (const listener of listeners) listener()
    }
    set src(_url: string) {
      queueMicrotask(() => this.fire('loadeddata'))
    }
    get currentTime() {
      return this.time
    }
    set currentTime(time: number) {
      this.time = time
      this.seeks.push(time)
      this.seeking = true
      queueMicrotask(() => {
        this.seeking = false
        this.fire('seeked')
      })
    }
    requestVideoFrameCallback(callback: (now: number, metadata: { mediaTime: number }) => void) {
      this.frameCallbacks.push(callback)
    }
    present(mediaTime: number) {
      this.frame = mediaTime
      const callbacks = this.frameCallbacks
      this.frameCallbacks = []
      for (const callback of callbacks) callback(0, { mediaTime })
    }
    removeAttribute() {}
    load() {}
  }

  function stubElements(video: FakeVideo) {
    const draws: number[] = []
    const realCreate = document.createElement.bind(document)
    const spy = vi.spyOn(document, 'createElement').mockImplementation(((name: string) => {
      if (name === 'video') return video as unknown as HTMLVideoElement
      if (name === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage: () => draws.push(video.frame) }),
          toDataURL: () => `data:image/jpeg;frame=${draws[draws.length - 1]}`,
        } as unknown as HTMLCanvasElement
      }
      return realCreate(name)
    }) as typeof document.createElement)
    return { draws, restore: () => spy.mockRestore() }
  }

  const flush = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  }

  it('does not draw on seeked alone: each frame is drawn once its own time is presented', async () => {
    const video = new FakeVideo()
    const { draws, restore } = stubElements(video)
    try {
      const pending = captureTrimFrames('blob:clip', [1, 2])
      await flush()
      // The first seek's `seeked` has fired, but nothing was presented:
      // drawing now would get the 0 s frame.
      expect(draws).toEqual([])
      expect(video.seeks).toEqual([1])
      expect(video.seeking).toBe(false)
      video.present(1)
      await flush()
      // The second seek's `seeked` has fired too. Drawing now would repeat
      // the 1 s frame, the left neighbour #1131 measured.
      expect(draws).toEqual([1])
      expect(video.seeks).toEqual([1, 2])
      expect(video.seeking).toBe(false)
      video.present(2)
      expect(await pending).toEqual(['data:image/jpeg;frame=1', 'data:image/jpeg;frame=2'])
      expect(draws).toEqual([1, 2])
    } finally {
      restore()
    }
  })
})

describe('trimFramesFor (#708)', () => {
  it('captures a clip’s frames once, however often it is asked, and again only for another clip', async () => {
    const capture = vi.fn((_url: string, times: number[]) => Promise.resolve(times.map((time) => `frame@${time}`)))
    const first = await trimFramesFor('blob:cache-a', 4, capture)
    const again = await trimFramesFor('blob:cache-a', 4, capture)
    expect(capture).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledWith('blob:cache-a', trimFrameTimes(4))
    expect(again).toBe(first)
    await trimFramesFor('blob:cache-b', 4, capture)
    expect(capture).toHaveBeenCalledTimes(2)
  })

  it('remembers a failed capture rather than retrying it on every opening', async () => {
    const capture = vi.fn((_url: string, times: number[]) => Promise.resolve(times.map(() => null)))
    expect(await trimFramesFor('blob:cache-broken', 3, capture)).toEqual(Array(20).fill(null))
    await trimFramesFor('blob:cache-broken', 3, capture)
    expect(capture).toHaveBeenCalledTimes(1)
  })
})
