import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { armNewPicture } from './presentedFrame'

describe('armNewPicture waits for the picture a load or a seek brings on (#1461, #1513)', () => {
  /** What Chromium says of the element's picture, in seconds, and whether drawing it paints anything. */
  let shows: number | null
  let paints: boolean
  let callbacks: ((now: number, metadata: { presentationTime: number }) => void)[]

  const video = (own: Record<string, unknown> = {}) =>
    ({ requestVideoFrameCallback: (callback: (typeof callbacks)[number]) => callbacks.push(callback), ...own }) as unknown as HTMLVideoElement

  /** The browser runs the callbacks of a picture that it presented at `presentationTime`. */
  const present = (presentationTime: number) => {
    for (const callback of callbacks.splice(0)) callback(0, { presentationTime })
  }

  /** Whether `wait` is over by now. */
  const isOver = async (wait: Promise<void>) => {
    let over = false
    void wait.then(() => (over = true))
    await vi.advanceTimersByTimeAsync(0)
    return over
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: 0, toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    vi.advanceTimersByTime(1000)
    shows = 0
    paints = true
    callbacks = []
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

  it('waits while the element still shows the picture from before the seek', async () => {
    const wait = armNewPicture(video(), 2.4)()
    expect(await isOver(wait)).toBe(false)
    // The callback of the old picture can come late.
    present(990)
    expect(await isOver(wait)).toBe(false)
    present(1005)
    expect(await isOver(wait)).toBe(true)
  })

  it('does not wait once another picture is on, however long before the time sought it began', async () => {
    const sought = armNewPicture(video(), 2.9)
    shows = 2
    expect(await isOver(sought())).toBe(true)
  })

  it('does not wait for a picture that was presented before `seeked`, where that is the same one again', async () => {
    shows = 2
    const sought = armNewPicture(video(), 2.9)
    present(1005)
    expect(await isOver(sought())).toBe(true)
  })

  it('does not wait where the picture on show is the one due, as where a clip was split in two', async () => {
    shows = 1.3
    expect(await isOver(armNewPicture(video(), 1.32)())).toBe(true)
    // It is not one from after the time sought, nor one from a frame before.
    expect(await isOver(armNewPicture(video(), 1.28)())).toBe(false)
    expect(await isOver(armNewPicture(video(), 1.35)())).toBe(false)
  })

  it('does not take the first picture of a load for the sought one', async () => {
    shows = null
    const wait = armNewPicture(video(), 2.4)()
    shows = 0
    expect(await isOver(wait)).toBe(false)
    present(1005)
    expect(await isOver(wait)).toBe(true)
  })

  it('waits after a load while drawing the element paints nothing, though it names its picture', async () => {
    paints = false
    const wait = armNewPicture(video())()
    expect(await isOver(wait)).toBe(false)
    present(1005)
    expect(await isOver(wait)).toBe(true)
    paints = true
    expect(await isOver(armNewPicture(video())())).toBe(true)
  })

  it('gives up after 300 ms', async () => {
    const wait = armNewPicture(video(), 2.4)()
    await vi.advanceTimersByTimeAsync(299)
    expect(await isOver(wait)).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await isOver(wait)).toBe(true)
  })

  it('waits for nothing in a hidden tab, in Firefox, or where the browser gives no callback', async () => {
    expect(await isOver(armNewPicture(video({ mozCaptureStream: () => {} }), 2.4)())).toBe(true)
    expect(await isOver(armNewPicture(video({ requestVideoFrameCallback: undefined }), 2.4)())).toBe(true)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    expect(await isOver(armNewPicture(video(), 2.4)())).toBe(true)
  })
})
