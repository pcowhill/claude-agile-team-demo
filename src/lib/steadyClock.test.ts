import { afterEach, describe, expect, it } from 'vitest'
import { createSteadyClock } from './steadyClock'

describe('createSteadyClock (#1533)', () => {
  /** An element that plays, and whose clock says so only every 40 ms, as Firefox's does. */
  const video = { currentTime: 0, paused: false, seeking: false, ended: false, playbackRate: 1 }
  const play = (state: Partial<typeof video> = {}) => ({ ...video, ...state })

  it('says where the element stands between the steps of its clock', () => {
    const clock = createSteadyClock(true)
    const element = play({ currentTime: 3 })
    const said: number[] = []
    for (let ms = 0; ms <= 400; ms += 16) {
      element.currentTime = 3 + Math.floor(ms / 40) * 0.04
      said.push(clock(element, ms) - 3)
    }
    // The start, which was read at once, is where the steps are counted from.
    said.forEach((time, index) => expect(time).toBeCloseTo(index * 0.016, 6))
  })

  it('finds the steps where it was first read between two of them', () => {
    const clock = createSteadyClock(true)
    const element = play()
    let said = 0
    // The first read is 30 ms into a step, which nothing tells.
    for (let ms = 30; ms <= 2000; ms += 7) {
      element.currentTime = Math.floor(ms / 40) * 0.04
      const next = clock(element, ms)
      expect(next).toBeGreaterThanOrEqual(said)
      expect(next).toBeLessThanOrEqual(ms / 1000 + 0.007 + 1e-9)
      said = next
    }
    expect(said).toBeGreaterThan(1.98)
  })

  it('goes at the rate that the element plays at', () => {
    const clock = createSteadyClock(true)
    const element = play({ playbackRate: 2 })
    clock(element, 0)
    expect(clock(element, 15)).toBeCloseTo(0.03, 6)
  })

  it('fills in a step of the clip, which takes longer where it is slow', () => {
    const clock = createSteadyClock(true)
    const element = play({ playbackRate: 0.25 })
    for (let ms = 0; ms <= 1600; ms += 16) {
      element.currentTime = Math.floor(ms / 160) * 0.04
      expect(clock(element, ms)).toBeCloseTo(ms / 4000, 6)
    }
  })

  it('does not go back where the rate changes, wherever in a step that is', () => {
    for (const [before, after] of [[10, 1], [1, 10], [1, 0.25], [0.25, 1], [4, 0.5]]) {
      for (let phase = 0; phase < 40; phase++) {
        const clock = createSteadyClock(true)
        const element = play({ playbackRate: before })
        // Where it plays into the export, a fast one's steps are 20 ms apart at least.
        const every = () => Math.max(20, 40 / element.playbackRate)
        let stands = 0
        let steps = phase / 2
        let said = 0
        for (let ms = 0; ms <= 700; ms++) {
          stands += element.playbackRate / 1000
          if (ms >= steps) {
            element.currentTime = stands
            steps += every()
          }
          if (ms % 17 !== 0) continue
          const next = clock(element, ms)
          expect(next, `${before}x to ${after}x, ${ms} ms, ${phase}`).toBeGreaterThanOrEqual(said)
          expect(next - stands).toBeLessThan(0.05)
          said = next
          // As the export does: in the tick in which it has read the clock.
          if (ms === 340) element.playbackRate = after
        }
        expect(stands - said).toBeLessThan(0.05 + 0.02 * after)
      }
    }
  })

  it('is one step ahead at most, and does not go back, where the element is held up', () => {
    const clock = createSteadyClock(true)
    const element = play({ currentTime: 1 })
    clock(element, 0)
    expect(clock(element, 500)).toBeCloseTo(1.04, 6)
    element.currentTime = 1.02
    expect(clock(element, 516)).toBeCloseTo(1.04, 6)
  })

  it('goes back where the element was sought back, and starts anew', () => {
    const clock = createSteadyClock(true)
    const element = play({ currentTime: 5 })
    clock(element, 0)
    element.currentTime = 4.99
    expect(clock(element, 30)).toBe(4.99)
    element.currentTime = 8
    expect(clock(element, 60)).toBe(8)
  })

  it('takes the clock as it is while the element does not play', () => {
    for (const state of [{ paused: true }, { seeking: true }, { ended: true }]) {
      const clock = createSteadyClock(true)
      const element = play({ currentTime: 2 })
      clock(element, 0)
      Object.assign(element, state)
      expect(clock(element, 20)).toBe(2)
      Object.assign(element, { paused: false, seeking: false, ended: false })
      expect(clock(element, 40)).toBe(2)
    }
  })

  describe('by browser', () => {
    afterEach(() => void delete (HTMLMediaElement.prototype as { mozCaptureStream?: unknown }).mozCaptureStream)

    it('takes the clock as it is in Chromium, and fills its steps in Firefox', () => {
      const element = play({ currentTime: 1 })
      const inChromium = createSteadyClock()
      inChromium(element, 0)
      expect(inChromium(element, 20)).toBe(1)
      Object.assign(HTMLMediaElement.prototype, { mozCaptureStream: () => {} })
      const inFirefox = createSteadyClock()
      inFirefox(element, 0)
      expect(inFirefox(element, 20)).toBeCloseTo(1.02, 6)
    })
  })
})
