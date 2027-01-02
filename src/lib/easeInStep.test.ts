import { describe, expect, it } from 'vitest'
import { EASE, easedRate } from './easeInStep'

/** A frame at 60 a second, in ms. */
const FRAME = 1000 / 60

/**
 * Plays a track that starts `late` seconds of the sequence after it, or before
 * it where that is less than 0, and says how far off it is on each frame.
 * `step` is how far both clocks move at a time, as Firefox's do by 0.04 s.
 */
function play({ late, rate = 1, step = 0, seconds = 4 }: { late: number; rate?: number; step?: number; seconds?: number }) {
  const shown = (time: number) => (step === 0 ? time : Math.floor(time / step) * step)
  let at = 10 - late * rate
  const offs: number[] = []
  const rates: number[] = []
  const element = { currentTime: 0 }
  for (let frame = 0; frame * FRAME < seconds * 1000; frame++) {
    const now = frame * FRAME
    const due = 10 + (now / 1000) * rate
    element.currentTime = shown(at)
    const given = easedRate(element, shown(due), rate, now)
    offs.push((at - due) / rate)
    rates.push(given)
    at += (FRAME / 1000) * given
  }
  return { off: (after: number) => offs[Math.round((after * 1000) / FRAME)], offs, rates }
}

describe('easedRate (#1645)', () => {
  it.each([
    ['late', 0.15],
    ['early', -0.1],
  ])('brings a track that starts %s into step within two seconds, and then leaves it alone', (_, late) => {
    for (const rate of [0.5, 1, 2])
      for (const step of [0, 0.04]) {
        const { off, offs, rates } = play({ late, rate, step })
        expect(Math.abs(off(0))).toBeCloseTo(Math.abs(late), 5)
        expect(Math.abs(off(2))).toBeLessThan(0.035)
        expect(Math.abs(off(3.9))).toBeLessThan(0.035)
        expect(rates.slice(130).filter((given) => given !== rate)).toEqual([])
        // Never further off than it began, and never by more than `EASE`.
        expect(Math.max(...offs.map(Math.abs))).toBeLessThanOrEqual(Math.abs(late) + 1e-9)
        expect(Math.max(...rates.map((given) => Math.abs(given / rate - 1)))).toBeCloseTo(EASE, 5)
      }
  })

  it('leaves a track alone that is within a few hundredths, also where its clock goes in steps', () => {
    for (const late of [-0.04, -0.02, 0, 0.02, 0.04])
      for (const step of [0, 0.04]) expect(new Set(play({ late, step }).rates)).toEqual(new Set([1]))
  })

  it('forgets what it read before a pause or a seek', () => {
    const element = { currentTime: 0, seeking: false }
    const read = (off: number, from: number, frames: number) => {
      let given = 1
      for (let n = 0; n < frames; n++) {
        element.currentTime = 1 + off
        given = easedRate(element, 1, 1, from + n * FRAME)
      }
      return given
    }
    expect(read(-0.1, 0, 20)).toBeCloseTo(1 + EASE, 9)
    // Half a second later it has been paused meanwhile.
    expect(read(-0.1, 1000, 5)).toBe(1)
    expect(read(-0.1, 1000 + 5 * FRAME, 15)).toBeCloseTo(1 + EASE, 9)
    element.seeking = true
    expect(read(-0.1, 1000 + 20 * FRAME, 1)).toBe(1)
    element.seeking = false
    expect(read(0, 1000 + 21 * FRAME, 20)).toBe(1)
  })
})
