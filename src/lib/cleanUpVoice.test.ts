import { describe, expect, it } from 'vitest'
import { MAINS_FREQUENCIES, cleanUpFilters, connectSound } from './cleanUpVoice'
import type { CleanUpFilter, MainsHz } from './cleanUpVoice'

/**
 * How much a filter turns `hz` down, in dB at 48 kHz: the Web Audio
 * specification's `BiquadFilterNode` formulas, written out here because
 * jsdom has no Web Audio. `e2e/clean-up-voice.spec.ts` measures the real
 * nodes, in an exported file.
 */
function responseDb({ type, frequency, Q }: CleanUpFilter, hz: number): number {
  const w0 = (2 * Math.PI * frequency) / 48000
  const cos = Math.cos(w0)
  // A highpass takes its Q in dB, a notch as it is.
  const alpha = Math.sin(w0) / (2 * (type === 'highpass' ? 10 ** (Q / 20) : Q))
  const b = type === 'highpass' ? [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2] : [1, -2 * cos, 1]
  const a = [1 + alpha, -2 * cos, 1 - alpha]
  const w = (2 * Math.PI * hz) / 48000
  const size = (c: number[]) =>
    Math.hypot(c[0] + c[1] * Math.cos(w) + c[2] * Math.cos(2 * w), c[1] * Math.sin(w) + c[2] * Math.sin(2 * w))
  return 20 * Math.log10(size(b) / size(a))
}

const chainDb = (mains: MainsHz, hz: number) =>
  cleanUpFilters(mains).reduce((sum, filter) => sum + responseDb(filter, hz), 0)

describe('the clean-up filters (#1417)', () => {
  it.each(MAINS_FREQUENCIES)('take out %i Hz and its first harmonics, even from a mains that has drifted', (mains) => {
    for (let harmonic = 1; harmonic <= 5; harmonic++) {
      expect(chainDb(mains, mains * harmonic)).toBeLessThan(-60)
      // 0.2 % off, a tenth of a hertz at 50 Hz: a mains supply's ordinary wander.
      expect(chainDb(mains, mains * harmonic * 1.002)).toBeLessThan(-20)
    }
  })

  it.each(MAINS_FREQUENCIES)('take out rumble and leave a voice alone, at %i Hz', (mains) => {
    // An octave below the low cut, and two.
    expect(chainDb(mains, 40)).toBeLessThan(-23)
    expect(chainDb(mains, 20)).toBeLessThan(-45)
    // Between the notches from the deepest voices up, and well above them.
    for (const hz of [110, 135, 165, 220, 270, 400, 1000, 3000, 8000]) {
      expect(Math.abs(chainDb(mains, hz)), `${hz} Hz`).toBeLessThan(1)
    }
  })
})

/** A graph that records its connections, by the names given to its nodes. */
function fakeGraph() {
  const edges = new Set<string>()
  let made = 0
  const node = (name: string) => ({
    name,
    gain: { value: 1 },
    type: '',
    frequency: { value: 0 },
    Q: { value: 0 },
    connect(target: { name: string }) {
      edges.add(`${name}>${target.name}`)
    },
    disconnect() {
      for (const edge of [...edges]) if (edge.startsWith(`${name}>`)) edges.delete(edge)
    },
  })
  const filters: ReturnType<typeof node>[] = []
  const context = {
    createGain: () => node('boost'),
    createMediaElementSource: () => node('source'),
    createBiquadFilter: () => {
      const filter = node(`f${made++}`)
      filters.push(filter)
      return filter
    },
  }
  const out = node('out')
  const route = connectSound(context as never, {} as HTMLMediaElement, out as never)
  /** The path the sound takes, node by node, and whether anything else is connected. */
  const path = () => {
    const names = ['source']
    for (;;) {
      const next = [...edges].filter((edge) => edge.startsWith(`${names[names.length - 1]}>`))
      if (next.length === 0) break
      expect(next).toHaveLength(1)
      names.push(next[0].split('>')[1])
    }
    expect(edges.size).toBe(names.length - 1)
    return names
  }
  return { route, filters, path }
}

describe('connectSound (#1417)', () => {
  it('makes no filter for a sound that is not cleaned up', () => {
    const { route, filters, path } = fakeGraph()
    route.setCleanUp(undefined)
    expect(path()).toEqual(['source', 'boost', 'out'])
    expect(filters).toHaveLength(0)
  })

  it('puts the filters between the element and its boost, and takes them out again', () => {
    const { route, filters, path } = fakeGraph()
    route.setCleanUp(50)
    expect(filters.map(({ type, frequency, Q }) => ({ type, frequency: frequency.value, Q: Q.value }))).toEqual(
      cleanUpFilters(50),
    )
    expect(path()).toEqual(['source', ...filters.map(({ name }) => name), 'boost', 'out'])
    // Asked again every frame: the same setting changes nothing.
    const made = filters.length
    route.setCleanUp(50)
    expect(filters).toHaveLength(made)
    route.setCleanUp(60)
    expect(path()).toEqual(['source', ...filters.slice(made).map(({ name }) => name), 'boost', 'out'])
    expect(filters.slice(made).map(({ frequency }) => frequency.value)).toEqual([80, 80, 60, 120, 180, 240, 300])
    route.setCleanUp(undefined)
    expect(path()).toEqual(['source', 'boost', 'out'])
  })
})
