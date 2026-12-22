import { describe, expect, it, vi } from 'vitest'
import {
  THUMBNAIL_HEIGHT,
  THUMBNAIL_JPEG_QUALITY,
  THUMBNAIL_WIDTH,
  captureVideoThumbnail,
  coverCrop,
  thumbnailForTrim,
} from './thumbnails'

describe('coverCrop (#193)', () => {
  it('crops the sides of a wider-than-target source, centered', () => {
    // 1920×1080 into the capture size is the same 16:9 shape: no crop.
    expect(coverCrop(1920, 1080, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)).toEqual({
      sx: 0,
      sy: 0,
      sw: 1920,
      sh: 1080,
    })
    // A 4:3 source into 16:9 crops top and bottom, centered.
    const tall = coverCrop(640, 480, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)
    expect(tall.sw).toBe(640)
    expect(tall.sh).toBe(360)
    expect(tall.sx).toBe(0)
    expect(tall.sy).toBe(60)
    // An ultra-wide source into 16:9 crops left and right, centered.
    const wide = coverCrop(1000, 250, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)
    expect(wide.sh).toBeCloseTo(250)
    expect(wide.sw).toBeCloseTo((250 * 16) / 9)
    expect(wide.sy).toBeCloseTo(0)
    expect(wide.sx).toBeCloseTo((1000 - (250 * 16) / 9) / 2)
  })
})

describe('capture size (#359)', () => {
  it('captures at the timeline row\'s own aspect ratio, so the row still crops nothing', () => {
    // The row shows the capture in a 64×36 box with `object-fit: cover`
    // (Timeline.css). Matching that aspect exactly is what makes the bigger
    // capture a pixel-count change and not a framing change — a square
    // capture sized for the card's box would have cropped the source's
    // sides before the row cropped it again.
    expect(THUMBNAIL_WIDTH / THUMBNAIL_HEIGHT).toBeCloseTo(64 / 36, 5)
    // Whether it is *big enough* is a fact about the rendered card, so it is
    // asserted where a card can be measured: e2e/library-thumbnails.spec.ts.
    expect(THUMBNAIL_HEIGHT).toBeGreaterThan(36)
  })

  it('encodes at a quality the card can survive, not just the row', () => {
    expect(THUMBNAIL_JPEG_QUALITY).toBeGreaterThan(0.7)
    expect(THUMBNAIL_JPEG_QUALITY).toBeLessThan(1)
  })
})

describe('captureVideoThumbnail waits for the frame to be presented (#1015, #1387)', () => {
  /**
   * A detached <video> whose events are fired by hand, so the order of
   * the events and presentation is pinned rather than assumed. `frame` is
   * the picture a draw would get: black until a frame is presented, as when
   * Chromium fires `loadeddata` before the first one (#1387), then the last
   * one presented, as when it fires `seeked` before the sought one (#1015).
   */
  class FakeVideo {
    muted = false
    preload = ''
    videoWidth = 320
    videoHeight = 180
    seeking = false
    frame: number | 'black' = 'black'
    seeks: number[] = []
    private listeners = new Map<string, (() => void)[]>()
    private frameCallbacks: ((now: number, metadata: { mediaTime: number }) => void)[] = []
    addEventListener(name: string, listener: () => void) {
      this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener])
    }
    fired: string[] = []
    fire(name: string) {
      this.fired.push(name)
      const listeners = this.listeners.get(name) ?? []
      this.listeners.delete(name)
      for (const listener of listeners) listener()
    }
    set src(_url: string) {
      queueMicrotask(() => this.fire('loadeddata'))
    }
    set currentTime(time: number) {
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
    const draws: (number | 'black')[] = []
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

  it('does not draw on seeked alone, and draws the frame presented at the in-point', async () => {
    const video = new FakeVideo()
    const { draws, restore } = stubElements(video)
    try {
      let settled = false
      const pending = captureVideoThumbnail('blob:clip', 1).then((url) => {
        settled = true
        return url
      })
      for (let i = 0; i < 20; i++) await Promise.resolve()
      // `seeked` has fired, but nothing was presented: drawing now would
      // get the 0 s frame, the stale capture #1015 measured.
      expect(video.seeks).toEqual([1])
      expect(video.seeking).toBe(false)
      expect(draws).toEqual([])
      expect(settled).toBe(false)
      video.present(1)
      expect(await pending).toBe('data:image/jpeg;frame=1')
      expect(draws).toEqual([1])
    } finally {
      restore()
    }
  })

  it('at the in-point 0, does not draw on loadeddata alone, and draws the first frame once it is presented', async () => {
    const video = new FakeVideo()
    const { draws, restore } = stubElements(video)
    try {
      const pending = captureVideoThumbnail('blob:clip', 0)
      for (let i = 0; i < 20; i++) await Promise.resolve()
      // `loadeddata` has fired, but nothing was presented: drawing now would
      // get the black picture #1387 measured.
      expect(video.fired).toEqual(['loadeddata'])
      expect(draws).toEqual([])
      video.present(0)
      expect(await pending).toBe('data:image/jpeg;frame=0')
      expect(video.seeks).toEqual([])
      expect(draws).toEqual([0])
    } finally {
      restore()
    }
  })

  it('at the in-point 0, a first frame presented before loadeddata is not waited for again', async () => {
    const video = new FakeVideo()
    const { draws, restore } = stubElements(video)
    try {
      const pending = captureVideoThumbnail('blob:clip', 0)
      video.present(0)
      expect(await pending).toBe('data:image/jpeg;frame=0')
      expect(draws).toEqual([0])
    } finally {
      restore()
    }
  })

  it('without requestVideoFrameCallback, draws at once', async () => {
    const video = new FakeVideo()
    Object.defineProperty(video, 'requestVideoFrameCallback', { value: undefined })
    video.frame = 0
    const { draws, restore } = stubElements(video)
    try {
      expect(await captureVideoThumbnail('blob:clip', 0)).toBe('data:image/jpeg;frame=0')
      expect(draws).toEqual([0])
    } finally {
      restore()
    }
  })
})

describe('thumbnailForTrim cache (#193)', () => {
  it('captures a trim once and shares the result across rows', async () => {
    const capture = vi.fn(() => Promise.resolve<string | null>('data:image/jpeg;base64,x'))
    const first = await thumbnailForTrim('blob:cache-hit', 1.5, capture)
    const second = await thumbnailForTrim('blob:cache-hit', 1.5, capture)
    expect(first).toBe('data:image/jpeg;base64,x')
    expect(second).toBe(first)
    expect(capture).toHaveBeenCalledExactlyOnceWith('blob:cache-hit', 1.5)
  })

  it('re-captures when the in-point changes — a new key, per the issue', async () => {
    const capture = vi.fn((url: string, atTime: number) =>
      Promise.resolve<string | null>(`data:${url}@${atTime}`),
    )
    expect(await thumbnailForTrim('blob:retrim', 0, capture)).toBe('data:blob:retrim@0')
    expect(await thumbnailForTrim('blob:retrim', 2, capture)).toBe('data:blob:retrim@2')
    expect(capture).toHaveBeenCalledTimes(2)
  })

  it('caches a failed capture as null instead of retrying every render', async () => {
    const capture = vi.fn(() => Promise.resolve<string | null>(null))
    expect(await thumbnailForTrim('blob:uncapturable', 0, capture)).toBeNull()
    expect(await thumbnailForTrim('blob:uncapturable', 0, capture)).toBeNull()
    expect(capture).toHaveBeenCalledTimes(1)
  })

  it('keys strictly by url — different clips never share a thumbnail', async () => {
    const capture = vi.fn((url: string) => Promise.resolve<string | null>(`data:${url}`))
    const a = await thumbnailForTrim('blob:clip-a', 0, capture)
    const b = await thumbnailForTrim('blob:clip-b', 0, capture)
    expect(a).not.toBe(b)
    expect(capture).toHaveBeenCalledTimes(2)
  })
})
