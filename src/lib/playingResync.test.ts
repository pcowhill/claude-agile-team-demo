import { describe, expect, it } from 'vitest'
import { newResyncMemory, resyncPlaying, RESUME_WAIT_MAX, seekWatched } from './playingResync'

// Each call to `resyncPlaying` is one frame at a wall time (seconds), with
// the element's clock wherever the test has put it.
const TOLERANCE = 0.25

describe('resyncPlaying (#1247)', () => {
  it('leaves a clock within the tolerance alone, and seeks one that has strayed', () => {
    const element = { currentTime: 2.1 }
    const memory = newResyncMemory()
    expect(resyncPlaying(element, memory, 2, 1, 10, TOLERANCE)).toBe(false)
    expect(element.currentTime).toBe(2.1)
    element.currentTime = 1.5
    expect(resyncPlaying(element, memory, 2, 1, 10.1, TOLERANCE)).toBe(true)
    // No delay measured yet, so the seek aims at the position itself.
    expect(element.currentTime).toBe(2)
  })

  it('scales nothing itself: the caller passes the tolerance for the rate', () => {
    const element = { currentTime: 2.4 }
    const memory = newResyncMemory()
    // 0.4 s of source is within 2×'s 0.5 s.
    expect(resyncPlaying(element, memory, 2, 2, 10, TOLERANCE * 2)).toBe(false)
  })

  it('does not stack a seek on a clock still frozen after the last one, while the sequence plays on', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    // The loop #1121 measured: a seek at 10 s, and the clock stays on it.
    expect(resyncPlaying(element, memory, 5, 1, 10, TOLERANCE)).toBe(true)
    expect(element.currentTime).toBe(5)
    // Every frame for ~0.6 s the sequence plays on while the clock does not
    // move: well past the tolerance, and still no second seek.
    for (let t = 0.016; t < 0.6; t += 0.016) {
      expect(resyncPlaying(element, memory, 5 + t, 1, 10 + t, TOLERANCE)).toBe(false)
      expect(element.currentTime).toBe(5)
    }
  })

  it('aims the next seek ahead by how long the clock stayed frozen, and is then left alone', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    resyncPlaying(element, memory, 5, 2, 10, TOLERANCE * 2)
    // Frozen for 0.4 s at 2×, then running: 20 ms later it has played 40 ms.
    resyncPlaying(element, memory, 5.8, 2, 10.4, TOLERANCE * 2)
    element.currentTime = 5.04
    // It resumed 0.8 s of source behind, beyond 2×'s 0.5 s, so it is seeked,
    // aimed 0.4 s × 2 ahead of the position.
    expect(resyncPlaying(element, memory, 5.84, 2, 10.42, TOLERANCE * 2)).toBe(true)
    expect(memory.delay).toBeCloseTo(0.4, 6)
    expect(element.currentTime).toBeCloseTo(5.84 + 0.8, 6)
    // It freezes as long again, and resumes where the sequence has got to.
    expect(resyncPlaying(element, memory, 5.84 + 0.8, 2, 10.82, TOLERANCE * 2)).toBe(false)
    for (const [source, wall] of [
      [6.68, 10.84],
      [7.08, 11.04],
      [7.48, 11.24],
    ]) {
      element.currentTime = source + 0.01
      expect(resyncPlaying(element, memory, source, 2, wall, TOLERANCE * 2)).toBe(false)
    }
  })

  it('learns no delay from a clock that resumes at once, so a seek aims at the position', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    resyncPlaying(element, memory, 5, 1, 10, TOLERANCE)
    // One frame later it has played the frame: it never froze.
    element.currentTime = 5.016
    expect(resyncPlaying(element, memory, 5.016, 1, 10.016, TOLERANCE)).toBe(false)
    expect(memory.delay).toBe(0)
    element.currentTime = 4
    resyncPlaying(element, memory, 6, 1, 11, TOLERANCE)
    expect(element.currentTime).toBe(6)
  })

  it('re-cues a frozen clock at once when the sequence itself is seeked', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    resyncPlaying(element, memory, 5, 1, 10, TOLERANCE)
    // 0.1 s later the user jumps to 20 s: not where playing on would be.
    expect(resyncPlaying(element, memory, 20, 1, 10.1, TOLERANCE)).toBe(true)
    expect(element.currentTime).toBe(20)
  })

  it('re-cues a frozen clock when the rate changes under it', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    resyncPlaying(element, memory, 5, 1, 10, TOLERANCE)
    // The review rate goes to 2× 0.4 s after the seek.
    expect(resyncPlaying(element, memory, 5.8, 2, 10.4, TOLERANCE * 2)).toBe(true)
    expect(element.currentTime).toBe(5.8)
  })

  it('seeks a clock that never resumes again once the wait runs out', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    resyncPlaying(element, memory, 5, 1, 10, TOLERANCE)
    expect(resyncPlaying(element, memory, 5 + RESUME_WAIT_MAX - 0.02, 1, 10 + RESUME_WAIT_MAX - 0.02, TOLERANCE)).toBe(false)
    expect(resyncPlaying(element, memory, 5 + RESUME_WAIT_MAX, 1, 10 + RESUME_WAIT_MAX, TOLERANCE)).toBe(true)
    expect(element.currentTime).toBe(5 + RESUME_WAIT_MAX)
  })

  it('counts a clock moved backwards as moved, so it is corrected rather than waited on', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    resyncPlaying(element, memory, 5, 1, 10, TOLERANCE)
    element.currentTime = 3
    expect(resyncPlaying(element, memory, 5.05, 1, 10.05, TOLERANCE)).toBe(true)
    expect(element.currentTime).toBe(5.05)
    // And it learnt no delay from a move that was not playing.
    expect(memory.delay).toBe(0)
  })

  it('caps the delay it aims ahead by at the wait', () => {
    const element = { currentTime: 0 }
    const memory = newResyncMemory()
    seekWatched(element, memory, 5, 5, 1, 10)
    // The clock first moves 3 s after the seek: a freeze of 3 s, kept as
    // the wait's 1 s.
    element.currentTime = 5.01
    resyncPlaying(element, memory, 5.01, 1, 13, TOLERANCE)
    expect(memory.delay).toBe(RESUME_WAIT_MAX)
  })
})
