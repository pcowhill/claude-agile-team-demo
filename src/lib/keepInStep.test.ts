import { describe, expect, it } from 'vitest'
import { MAX_SEEK_LEAD, cueInStep, keepInStep, leaveStep, waitsInStep } from './keepInStep'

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

describe('waitsInStep (#1566)', () => {
  /** A `Player` that can be stopped, and whose file ends at `duration`. */
  class Stoppable extends Player {
    paused = false
    duration = Infinity
    get ended() {
      return this.currentTime >= this.duration
    }
    pause() {
      this.paused = true
    }
    async play() {
      this.paused = false
    }
    /** A frame of the sequence, which is at `sourceTime` after it, and what the preview does on it. */
    on(sourceTime: number, hasJumped = false, seconds = 1 / 60): boolean {
      this.frame(seconds, this.paused || this.ended)
      // As a browser does.
      if (this.ended) this.paused = true
      const waits = waitsInStep(this, sourceTime, TOLERANCE, 1, hasJumped, this.now * 1000)
      if (!waits) {
        if (this.paused) {
          cueInStep(this, sourceTime, this.now * 1000)
          void this.play()
        } else corrected(this, sourceTime)
      }
      return waits
    }
  }
  /** One that has played to 1 s with the sequence, which then stands there for `seconds`. */
  function afterAWait(seconds: number, duration = Infinity): Stoppable {
    const player = new Stoppable(0)
    player.duration = duration
    for (let frame = 1; frame <= 60; frame++) player.on(frame / 60)
    for (let frame = 0; frame < seconds * 60; frame++) player.on(1)
    return player
  }

  it('has an element stand where it is once it is ahead by the tolerance, and go on from there without a seek', () => {
    const player = afterAWait(1.3)
    expect(player.paused).toBe(true)
    const stands = player.currentTime
    expect(stands).toBeGreaterThan(1 + TOLERANCE)
    expect(stands).toBeLessThan(1 + TOLERANCE + 0.03)
    let sequence = 1
    for (; sequence < stands - 0.001; sequence += 1 / 60) {
      player.on(sequence)
      expect(player.currentTime).toBe(stands)
    }
    for (let frame = 0; frame < 60; frame++) player.on((sequence += 1 / 60))
    expect(player.paused).toBe(false)
    expect(Math.abs(player.currentTime - sequence)).toBeLessThan(0.05)
    expect(player.seeks).toEqual([])
  })

  it('leaves one alone that is ahead by less, as at a cut to a clip that is there at once', () => {
    const player = afterAWait(0.2)
    expect(player.paused).toBe(false)
    expect(player.on(1.01)).toBe(false)
    expect(player.seeks).toEqual([])
  })

  it('has one that has come to the end of its file wait there, and not begin again', () => {
    const player = afterAWait(1.3, 1.1)
    expect(player.currentTime).toBeCloseTo(1.1, 1)
    expect(player.seeks).toEqual([])
  })

  it('has one sought where the sequence jumps, be it near by or with the element standing', () => {
    const player = new Stoppable(0)
    for (let frame = 1; frame <= 60; frame++) player.on(frame / 60)
    player.on(0.7, true)
    expect(player.seeks.map(({ to }) => to)).toEqual([0.7])

    const standing = afterAWait(1.3)
    standing.on(1, true)
    expect(standing.paused).toBe(false)
    expect(standing.seeks.map(({ to }) => to)).toEqual([1])
  })

  it('has one stand whose clock moves on by more than the frame took, as Firefox has it', () => {
    const player = afterAWait(0.2)
    player.currentTime += 0.15
    player.seeks.length = 0
    player.on(1)
    expect(player.paused).toBe(true)
    expect(player.seeks).toEqual([])
  })

  it('has one stand however long the frame was in which it got ahead, but for one of minutes, as in a hidden tab', () => {
    for (const [seconds, sought] of [[0.45, []], [60, [1]]] as const) {
      const player = afterAWait(0.2)
      player.on(1, false, seconds)
      expect(player.paused).toBe(sought.length === 0)
      expect(player.seeks.map(({ to }) => to)).toEqual(sought)
    }
  })

  it('has one sought that is somewhere else, as after an edit, and one that is behind', () => {
    for (const sourceTime of [0.4, 1.5]) {
      const player = new Stoppable(0)
      for (let frame = 1; frame <= 60; frame++) player.on(frame / 60)
      player.on(sourceTime)
      expect(player.seeks.map(({ to }) => to)).toEqual([sourceTime])
      expect(player.paused).toBe(false)
    }
  })
})
