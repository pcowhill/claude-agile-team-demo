import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RateTarget } from './changeRate'
import { changeRate } from './changeRate'

/** When the next picture of the file begins, or null if the file does not say. */
let next: number | null = 3
/** The same, where that goes by the time it is asked about. */
let nextAfter: ((time: number) => number | null) | null = null
const tenASecond = (time: number) => Math.floor(time * 10 + 1.001) / 10
/** What the file takes to be read. */
let readTakes = 0
vi.mock('./pictureTime', () => ({
  loadPictureTimes: () => readTakes === 0 ? Promise.resolve() : new Promise<void>((done) => setTimeout(done, readTakes)),
  nextPictureAfter: (_: string, time: number) => nextAfter !== null ? nextAfter(time) : next !== null && next > time ? next : null,
  PICTURE_LEAD: 0.05,
}))

/** An element that notes each rate it is set to, and each seek. */
function element({ browser = 'Firefox', hasSound = true, rate = 1, time = 2.2, ...state }: {
  browser?: 'Firefox' | 'Chromium'; hasSound?: boolean; rate?: number; time?: number; paused?: boolean; seeking?: boolean
} = {}) {
  const set: string[] = []
  const target = {
    currentSrc: 'blob:a', paused: false, seeking: false, mozHasAudio: hasSound, ...state,
    ...(browser === 'Firefox' ? { mozCaptureStream: () => {} } : {}),
    get playbackRate() { return rate },
    set playbackRate(to: number) { rate = to; set.push(`${to}x`) },
    get currentTime() { return time },
    set currentTime(to: number) { time = to; set.push(`to ${to.toFixed(3)}`) },
  }
  return { target: target as typeof target & RateTarget, set }
}

describe('changeRate (#1511)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    next = 3
    nextAfter = null
    readTakes = 0
  })
  afterEach(() => vi.useRealTimers())

  /** What is set of an element that goes from its rate to `to`, until nothing more is. */
  const change = async (state: Parameters<typeof element>[0], to = 8) => {
    const { target, set } = element(state)
    changeRate(target, to)
    await vi.runAllTimersAsync()
    return set
  }

  it('sets a rate of 0 for a moment in Firefox where a clip with sound speeds up, after the caller is through', async () => {
    const { target, set } = element()
    changeRate(target, 8)
    expect(set).toEqual(['8x'])
    await vi.advanceTimersByTimeAsync(0)
    expect(set).toEqual(['8x', '0x'])
    // The caller's next frames, while it stands.
    changeRate(target, 8)
    expect(set).toEqual(['8x', '0x'])
    await vi.advanceTimersByTimeAsync(20)
    expect(set).toEqual(['8x', '0x', '8x'])
    changeRate(target, 8)
    await vi.runAllTimersAsync()
    expect(set).toHaveLength(3)
  })

  it('seeks a clip without sound to where it is', async () => {
    expect(await change({ hasSound: false })).toEqual(['8x', 'to 2.200'])
  })

  it('only sets the rate in another browser, where it stays, and of one that does not play', async () => {
    expect(await change({ browser: 'Chromium' })).toEqual(['8x'])
    expect(await change({ browser: 'Chromium' }, 0.5)).toEqual(['0.5x'])
    expect(await change({ paused: true })).toEqual(['8x'])
    expect(await change({ seeking: true })).toEqual(['8x'])
    expect(await change({ paused: true }, 0.5)).toEqual(['0.5x'])
    expect(await change({ rate: 8 })).toEqual([])
  })

  it('sets a rate of 0 for a moment where a clip slows down, with or without sound (#1605)', async () => {
    for (const hasSound of [true, false]) {
      expect(await change({ hasSound }, 0.5)).toEqual(['0.5x', '0x', '0.5x'])
      expect(await change({ hasSound, rate: 8 }, 1)).toEqual(['1x', '0x', '1x'])
    }
    // The clock would be 0.4 s of the file short of that picture, and here 0.018 s, which a redaction covers, and 0.027.
    next = 2.236
    expect(await change({}, 0.5)).toEqual(['0.5x'])
    next = 2.23
    expect(await change({}, 0.1)).toEqual(['0.1x', '0x', '0.1x'])
    // It may be on already, and the one after it is then the one that would come early.
    nextAfter = tenASecond
    expect(await change({ time: 2.89 }, 0.5)).toEqual(['0.5x', '0x', '0.5x'])
  })

  it('does not wait for the file where a clip slows down, and has it stand where the file does not say (#1605)', async () => {
    readTakes = 700
    next = null
    const { target, set } = element()
    changeRate(target, 0.5)
    expect(set).toEqual(['0.5x'])
    await vi.advanceTimersByTimeAsync(0)
    expect(set).toEqual(['0.5x', '0x'])
    await vi.advanceTimersByTimeAsync(20)
    expect(set).toEqual(['0.5x', '0x', '0.5x'])
  })

  it('only sets the rate where the next picture comes too soon for that to be worth it, or is not known', async () => {
    // At 1x it would have come in 0.03 s, and at 8x it does in 0.004 s.
    next = 2.23
    expect(await change({})).toEqual(['8x'])
    expect(await change({ hasSound: false })).toEqual(['8x'])
    // 0.029 s late, as at 30 pictures a second, and 0.044.
    next = 2.233
    expect(await change({})).toEqual(['8x'])
    next = 2.25
    expect(await change({})).toEqual(['8x', '0x', '8x'])
    // 0.175 s late: a moment at 0 is worth that, and a seek is not.
    next = 2.4
    expect(await change({})).toEqual(['8x', '0x', '8x'])
    expect(await change({ hasSound: false })).toEqual(['8x'])
    next = null
    expect(await change({})).toEqual(['8x'])
    expect(await change({ hasSound: false })).toEqual(['8x'])
  })

  it('goes by where the element is between the steps of Firefox’s clock', async () => {
    vi.resetModules()
    vi.stubGlobal('HTMLMediaElement', class { mozCaptureStream() {} })
    const { changeRate: inFirefox } = await import('./changeRate')
    // The clock says 2.25 s still, and the element is at 2.28.
    next = 2.3
    const { target, set } = element({ time: 2.25 })
    for (let frame = 0; frame < 3; frame++) {
      inFirefox(target, 1)
      vi.advanceTimersByTime(10)
    }
    inFirefox(target, 8)
    await vi.runAllTimersAsync()
    vi.unstubAllGlobals()
    // So the next picture is 0.018 s late, and not 0.044, which would be worth it.
    expect(set).toEqual(['8x'])
    expect(await change({ time: 2.25 })).toEqual(['8x', '0x', '8x'])
  })

  it('reckons with a picture that is on a little before its time', async () => {
    nextAfter = tenASecond
    // The one from 2.9 s would be 0.009 s late. If it is on already, the one from 3 s would be 0.088 s late.
    expect(await change({ time: 2.89 })).toEqual(['8x', '0x', '8x'])
    // 30 a second: 0.029 s at most, whichever it is.
    nextAfter = (time) => Math.floor(time * 30 + 1.001) / 30
    for (const time of [2, 2.01, 2.02, 2.03]) expect(await change({ time })).toEqual(['8x'])
    // The last picture of a file is not late.
    nextAfter = (time) => time < 2.9 ? 2.9 : null
    expect(await change({ time: 2.89 })).toEqual(['8x'])
    // A clip without sound goes on from that picture, and not back to the one before.
    nextAfter = (time) => Math.floor(time + 1)
    expect(await change({ time: 2.98, hasSound: false })).toEqual(['8x', 'to 3.000'])
  })

  it('goes on from where a clip without sound should be when its file took a while to read', async () => {
    readTakes = 50
    expect(await change({ hasSound: false })).toEqual(['8x', 'to 2.600'])
    // By then it should show the next picture, and no later one.
    readTakes = 200
    expect(await change({ hasSound: false })).toEqual(['8x', 'to 3.000'])
    // The picture is about to come on in any case.
    readTakes = 700
    expect(await change({ hasSound: false })).toEqual(['8x'])
  })

  it('leaves an element alone that was stopped, or set to something else, before its file was read', async () => {
    readTakes = 50
    for (const alter of [
      (target: RateTarget) => void Object.assign(target, { paused: true }),
      (target: RateTarget) => void Object.assign(target, { currentSrc: 'blob:b' }),
      (target: RateTarget) => { target.playbackRate = 2 },
    ]) {
      const { target, set } = element()
      changeRate(target, 8)
      alter(target)
      const before = [...set]
      await vi.runAllTimersAsync()
      expect(set).toEqual(before)
    }
  })

  it('does not undo a rate that was set while the element stood', async () => {
    const { target, set } = element()
    changeRate(target, 8)
    await vi.advanceTimersByTimeAsync(0)
    target.playbackRate = 1
    await vi.runAllTimersAsync()
    expect(set).toEqual(['8x', '0x', '1x'])
  })
})
