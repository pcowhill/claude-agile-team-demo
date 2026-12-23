import { describe, expect, it } from 'vitest'
import { MAX_SEEK_LEAD, cueInStep, keepInStep, leaveStep } from './keepInStep'

const TOLERANCE = 0.25

/**
 * An element playing on a clock of its own, whose seeks each take a set
 * time. A new seek starts that time over, as a browser's does.
 */
class Player {
  now = 0
  rate = 1
  seeks: { at: number; to: number }[] = []
  private readonly seekTakes: number
  private time = 0
  private landsAt = 0

  constructor(seekTakes: number) {
    this.seekTakes = seekTakes
  }
  get seeking() {
    return this.now < this.landsAt
  }
  get currentTime() {
    return this.time
  }
  set currentTime(to: number) {
    this.time = to
    this.landsAt = this.now + this.seekTakes
    this.seeks.push({ at: this.now, to })
  }
  /** Moves the wall clock on by a frame, and the element's own with it unless it is seeking or stalled. */
  frame(seconds: number, stalled = false) {
    if (!this.seeking && !stalled) this.time += seconds * this.rate
    this.now += seconds
  }
}

/** Plays from 0 for `seconds`, stalled from 1 s to 1.5 s, and says how much of the rest it was heard for and how far off it ended. */
function playThroughAStall(seekTakes: number, step: (player: Player, sourceTime: number) => void, seconds = 6) {
  const player = new Player(0)
  Object.assign(player, { seekTakes })
  let heard = 0
  while (player.now < seconds) {
    player.frame(1 / 60, player.now >= 1 && player.now < 1.5)
    step(player, player.now)
    if (player.now > 1.5 && !player.seeking) heard += 1 / 60
  }
  return { heard: heard / (seconds - 1.5), off: Math.abs(player.currentTime - player.now), seeks: player.seeks.length }
}

const corrected = (player: Player, sourceTime: number) =>
  keepInStep(player, sourceTime, TOLERANCE, 1, Infinity, player.now * 1000)

describe('keepInStep (#1439)', () => {
  it('brings an element back whose seeks take longer than the tolerance, where seeking on every stray never does', () => {
    const restarted = playThroughAStall(0.4, (player, sourceTime) => {
      if (Math.abs(player.currentTime - sourceTime) > TOLERANCE) player.currentTime = sourceTime
    })
    expect(restarted.heard).toBeLessThan(0.05)
    expect(restarted.seeks).toBeGreaterThan(10)

    const kept = playThroughAStall(0.4, corrected)
    expect(kept.heard).toBeGreaterThan(0.8)
    expect(kept.off).toBeLessThanOrEqual(TOLERANCE)
    // The first lands late by as long as it took; the second allows for that.
    expect(kept.seeks).toBe(2)
  })

  it('corrects a fast seek once, to the sequence itself, as before', () => {
    const player = new Player(0.02)
    player.frame(1, true)
    corrected(player, 1)
    expect(player.seeks).toEqual([{ at: 1, to: 1 }])
    for (let frame = 0; frame < 60; frame++) {
      player.frame(1 / 60)
      corrected(player, player.now)
    }
    expect(player.seeks).toHaveLength(1)
  })

  it('leaves an element within the tolerance alone', () => {
    const player = new Player(0)
    player.frame(1)
    corrected(player, 1.2)
    expect(player.seeks).toEqual([])
  })

  it('scales the way ahead with the rate', () => {
    const player = new Player(0.4)
    player.rate = 2
    cueInStep(player, 0, 0)
    // The cue is done 0.4 s later, when the sequence is 0.8 s on.
    player.frame(0.4)
    keepInStep(player, 0.8, TOLERANCE * 2, 2, Infinity, 400)
    expect(player.seeks.at(-1)?.to).toBeCloseTo(1.6, 10)
  })

  it('replaces a seek in flight when the sequence has jumped, and not when it has only moved on', () => {
    const player = new Player(1)
    cueInStep(player, 0, 0)
    player.frame(0.5)
    keepInStep(player, 0.5, TOLERANCE, 1, Infinity, 500)
    expect(player.seeks).toHaveLength(1)
    keepInStep(player, 4, TOLERANCE, 1, Infinity, 500)
    expect(player.seeks.at(-1)).toEqual({ at: 0.5, to: 4 })
  })

  it('aims no further ahead than the latest place it is given, nor behind the sequence for it (#1445)', () => {
    const seekAfterASlowOne = (sourceTime: number, latest: number) => {
      const player = new Player(0)
      cueInStep(player, 0, 0)
      player.frame(1, true)
      keepInStep(player, sourceTime, TOLERANCE, 1, latest, 1000)
      return player.seeks.at(-1)?.to
    }
    expect(seekAfterASlowOne(1, Infinity)).toBe(2)
    expect(seekAfterASlowOne(1, 1.4)).toBe(1.4)
    expect(seekAfterASlowOne(1, 0.9)).toBe(1)
  })

  it('does not take the time an element stood still, or one very slow seek, for how long the next will take', () => {
    const paused = new Player(0)
    cueInStep(paused, 0, 0)
    leaveStep(paused)
    paused.frame(30, true)
    keepInStep(paused, 5, TOLERANCE, 1, Infinity, 30_000)
    expect(paused.seeks.at(-1)?.to).toBe(5)

    const slow = new Player(0)
    cueInStep(slow, 0, 0)
    slow.frame(9, true)
    keepInStep(slow, 9, TOLERANCE, 1, Infinity, 9000)
    expect(slow.seeks.at(-1)?.to).toBe(9 + MAX_SEEK_LEAD)
  })
})
