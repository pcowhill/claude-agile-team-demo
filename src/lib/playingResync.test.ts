import { describe, expect, it } from 'vitest'
import { DELAY_MAX, newResyncMemory, resyncPlaying, RESUME_WAIT_MAX, seekWatched } from './playingResync'

// Each call to `resyncPlaying` is one frame at a wall time (seconds), with
// the element's clock wherever the test has put it.
const TOLERANCE = 0.25
const FRAME = 0.02

/** Frames from `wall` for `seconds` while the sequence plays on at `rate` from `source`. */
function playOn(
  element: { currentTime: number },
  memory: ReturnType<typeof newResyncMemory>,
  source: number,
  wall: number,
  seconds: number,
  rate = 1,
): number {
  let seeks = 0
  for (let t = FRAME; t <= seconds + 1e-9; t += FRAME) {
    if (resyncPlaying(element, memory, source + t * rate, rate, wall + t, TOLERANCE * rate)) seeks++
  }
  return seeks
}

describe('resyncPlaying (#1247)', () => {
  it('leaves a clock within the tolerance alone, and seeks one that has strayed', () => {
    const element = { currentTime: 2.1 }
    const memory = newResyncMemory()
    expect(resyncPlaying(element, memory, 2, 1, 10, TOLERANCE)).toBe(false)
    expect(element.currentTime).toBe(2.1)
    element.currentTime = 1.5
    expect(resyncPlaying(element, memory, 2.02, 1, 10.02, TOLERANCE)).toBe(true)
    // No delay measured yet, so the seek aims at the position itself.
    expect(element.currentTime).toBe(2.02)
  })

  it('does not re-seek a started clock that has not moved yet, however far the sequence plays on', () => {
    // The loop #1121 measured: a track started at 5 s whose clock takes
    // 1.5 s to move. Re-seeking it every ¼ s kept it from starting.
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    seekWatched(element, memory, 5, 5, 1, 10)
    expect(playOn(element, memory, 5, 10, 1.5)).toBe(0)
    expect(element.currentTime).toBe(5)
  })

  it('does not stack a drift seek on a clock still frozen after the last one', () => {
    const element = { currentTime: 4 }
    const memory = newResyncMemory()
    expect(resyncPlaying(element, memory, 5, 2, 10, TOLERANCE * 2)).toBe(true)
    expect(playOn(element, memory, 5, 10, 0.6, 2)).toBe(0)
    expect(element.currentTime).toBe(5)
  })

  it('waits through a published position that stalls too, as it does while the picture starts', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    seekWatched(element, memory, 5, 5, 1, 10)
    for (let t = FRAME; t < 0.5; t += FRAME) {
      expect(resyncPlaying(element, memory, 5, 1, 10 + t, TOLERANCE)).toBe(false)
    }
  })

  it('corrects a slow start once it moves, behind by the time it took, and then leaves it alone', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    seekWatched(element, memory, 5, 5, 1, 10)
    playOn(element, memory, 5, 10, 1)
    // It moves at last, a second behind: one seek, aimed at the position —
    // a start's delay is not one later seeks should aim ahead by.
    element.currentTime = 5.02
    expect(resyncPlaying(element, memory, 6.04, 1, 11.04, TOLERANCE)).toBe(true)
    expect(memory.delay).toBe(0)
    expect(element.currentTime).toBe(6.04)
    // It resumes 60 ms later and keeps time: no more seeks.
    for (let t = FRAME; t <= 1; t += FRAME) {
      element.currentTime = t < 0.06 ? 6.04 : 6.04 + (t - 0.06)
      expect(resyncPlaying(element, memory, 6.04 + t, 1, 11.04 + t, TOLERANCE)).toBe(false)
    }
  })

  it('aims the next drift seek ahead by how long the last one stayed frozen', () => {
    const element = { currentTime: 4 }
    const memory = newResyncMemory()
    resyncPlaying(element, memory, 5, 2, 10, TOLERANCE * 2)
    // Frozen for 0.4 s at 2×, then running: 20 ms later it has played 40 ms.
    playOn(element, memory, 5, 10, 0.4, 2)
    element.currentTime = 5.04
    // It moved 0.8 s of source behind, beyond 2×'s 0.5 s, so it is seeked,
    // aimed 0.4 s × 2 ahead of the position.
    expect(resyncPlaying(element, memory, 5.84, 2, 10.42, TOLERANCE * 2)).toBe(true)
    expect(memory.delay).toBeCloseTo(0.4, 6)
    expect(element.currentTime).toBeCloseTo(5.84 + 0.8, 6)
    // It freezes as long again, and so resumes where the sequence has got to.
    expect(playOn(element, memory, 5.84, 10.42, 0.4, 2)).toBe(0)
    for (let t = FRAME; t <= 0.5; t += FRAME) {
      element.currentTime = 6.64 + t * 2
      expect(resyncPlaying(element, memory, 6.64 + t * 2, 2, 10.82 + t, TOLERANCE * 2)).toBe(false)
    }
  })

  it('caps the delay it aims ahead by', () => {
    const element = { currentTime: 4 }
    const memory = newResyncMemory()
    resyncPlaying(element, memory, 5, 1, 10, TOLERANCE)
    playOn(element, memory, 5, 10, 1.5)
    element.currentTime = 5.01
    resyncPlaying(element, memory, 6.52, 1, 11.52, TOLERANCE)
    expect(memory.delay).toBe(DELAY_MAX)
  })

  it('re-cues a frozen clock at once when the sequence itself is seeked, either way', () => {
    for (const to of [20, 1]) {
      const element = { currentTime: 0 }
      const memory = newResyncMemory()
      seekWatched(element, memory, 5, 5, 1, 10)
      playOn(element, memory, 5, 10, 0.1)
      expect(resyncPlaying(element, memory, to, 1, 10.12, TOLERANCE)).toBe(true)
      expect(element.currentTime).toBe(to)
    }
  })

  it('re-cues a frozen clock when the rate changes under it', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    seekWatched(element, memory, 5, 5, 1, 10)
    playOn(element, memory, 5, 10, 0.4)
    expect(resyncPlaying(element, memory, 5.8, 2, 10.42, TOLERANCE * 2)).toBe(true)
    expect(element.currentTime).toBe(5.8)
  })

  it('seeks a clock that never moves again once the wait runs out', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    seekWatched(element, memory, 5, 5, 1, 10)
    expect(playOn(element, memory, 5, 10, RESUME_WAIT_MAX - FRAME)).toBe(0)
    expect(resyncPlaying(element, memory, 5 + RESUME_WAIT_MAX, 1, 10 + RESUME_WAIT_MAX, TOLERANCE)).toBe(true)
    expect(element.currentTime).toBe(5 + RESUME_WAIT_MAX)
  })

  it('counts a clock moved backwards as moved, so it is corrected rather than waited on', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    seekWatched(element, memory, 5, 5, 1, 10)
    element.currentTime = 3
    expect(resyncPlaying(element, memory, 5.02, 1, 10.02, TOLERANCE)).toBe(true)
    expect(element.currentTime).toBe(5.02)
    // And it learnt no delay from a move that was not playing.
    expect(memory.delay).toBe(0)
  })
})
