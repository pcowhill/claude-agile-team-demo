import { afterEach, describe, expect, it, vi } from 'vitest'
import { attachBoost, boostOf, intendedCleanUp, intendedGain, setMediaGain } from './mediaGain'
import type { BoostNode } from './mediaGain'
import type { MainsHz } from './cleanUpVoice'

const boost = (): BoostNode => ({ gain: { value: 1 } })

describe('setMediaGain (#692)', () => {
  it('puts a gain at or below 1 on the element alone, routing nothing', () => {
    const element = { volume: 1 }
    let routed = 0
    const route = () => {
      routed++
      return boost()
    }
    for (const gain of [0, 0.25, 1]) {
      setMediaGain(element, gain, undefined, route)
      expect(element.volume).toBe(gain)
    }
    expect(routed).toBe(0)
    expect(boostOf(element)).toBeUndefined()
  })

  it('routes an element once, the first time its gain passes 1, and splits the gain', () => {
    const element = { volume: 1 }
    const node = boost()
    let routed = 0
    const route = () => {
      routed++
      return node
    }
    setMediaGain(element, 2, undefined, route)
    expect(element.volume).toBe(1)
    expect(node.gain.value).toBe(2)
    // Back under 1: the element carries it and the boost returns to identity.
    setMediaGain(element, 0.5, undefined, route)
    expect(element.volume).toBe(0.5)
    expect(node.gain.value).toBe(1)
    setMediaGain(element, 3.5, undefined, route)
    expect(element.volume * node.gain.value).toBe(3.5)
    expect(routed).toBe(1)
  })

  it('plays a gain above 1 at 1 when no route is given or the route refuses', () => {
    const plain = { volume: 0.2 }
    setMediaGain(plain, 2, undefined)
    expect(plain.volume).toBe(1)
    const refused = { volume: 0.2 }
    setMediaGain(refused, 2, undefined, () => null)
    expect(refused.volume).toBe(1)
    expect(boostOf(refused)).toBeUndefined()
  })

  it('uses a boost attached ahead of time — the export’s, made with the graph', () => {
    const element = { volume: 1 }
    const node = boost()
    attachBoost(element, node)
    setMediaGain(element, 4, undefined)
    expect([element.volume, node.gain.value]).toEqual([1, 4])
  })

  it('silences an element by its boost, at a volume above 0, where Chromium starts it on time (#1561)', () => {
    const element = { volume: 1 }
    const node = boost()
    attachBoost(element, node)
    for (const gain of [0, -1]) {
      setMediaGain(element, 1, undefined)
      setMediaGain(element, gain, undefined)
      expect(element.volume).toBeGreaterThan(0)
      expect(node.gain.value).toBe(0)
      expect(intendedGain(element)).toBe(0)
    }
    // As a fade goes up from there, the volume carries it again.
    setMediaGain(element, 0.01, undefined)
    expect([element.volume, node.gain.value]).toEqual([0.01, 1])
  })

  it('never sets a negative or non-finite gain', () => {
    const element = { volume: 1 }
    setMediaGain(element, -1, undefined)
    expect(element.volume).toBe(0)
    setMediaGain(element, Number.NaN, undefined)
    expect(element.volume).toBe(0)
  })

  it('remembers the whole gain asked, so an audio twin can follow it past 1', () => {
    const replay = { volume: 1 }
    setMediaGain(replay, 2.5, undefined)
    expect(replay.volume).toBe(1)
    expect(intendedGain(replay)).toBe(2.5)
    // An element never given a gain here answers with its own volume.
    expect(intendedGain({ volume: 0.3 })).toBe(0.3)
  })
})

describe('setMediaGain on a sound that is cleaned up (#1417)', () => {
  /** A boost that records each clean-up asked of it. */
  const filtered = () => {
    const asked: (MainsHz | undefined)[] = []
    return { asked, node: { gain: { value: 1 }, setCleanUp: (mains: MainsHz | undefined) => void asked.push(mains) } }
  }

  it('routes the element at any gain, and hands the route the frequency', () => {
    const element = { volume: 1 }
    const { asked, node } = filtered()
    setMediaGain(element, 0.5, 60, () => node)
    expect(boostOf(element)).toBe(node)
    expect(asked).toEqual([60])
    expect([element.volume, node.gain.value]).toEqual([0.5, 1])
  })

  it('stops the filters when the element goes on to a sound without them', () => {
    const element = { volume: 1 }
    const { asked, node } = filtered()
    const route = () => node
    setMediaGain(element, 1, 50, route)
    setMediaGain(element, 1, undefined, route)
    setMediaGain(element, 1, 60, route)
    expect(asked).toEqual([50, undefined, 60])
  })

  it('plays unfiltered, at its gain, where the route refuses', () => {
    const element = { volume: 1 }
    setMediaGain(element, 0.7, 50, () => null)
    expect(element.volume).toBe(0.7)
    expect(boostOf(element)).toBeUndefined()
  })

  it('remembers what was asked, so an audio twin can follow it', () => {
    const replay = { volume: 1 }
    setMediaGain(replay, 1, 50)
    expect(intendedCleanUp(replay)).toBe(50)
    setMediaGain(replay, 1, undefined)
    expect(intendedCleanUp(replay)).toBeUndefined()
  })
})

describe('which elements the preview routes (#692, #1428)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    delete (HTMLMediaElement.prototype as { mozCaptureStream?: unknown }).mozCaptureStream
  })

  /** The module fresh, with an audio engine that takes any element, in Gecko or not. */
  const routes = async (gecko: boolean) => {
    const node = () => ({ gain: { value: 1 }, connect: () => {}, disconnect: () => {} })
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running'
        createGain = node
        createMediaElementSource = node
      },
    )
    if (gecko) Object.assign(HTMLMediaElement.prototype, { mozCaptureStream: () => {} })
    vi.resetModules()
    const { previewBoostRoute, previewOwnFileRoute } = await import('./mediaGain')
    return (element: HTMLMediaElement) => ({
      shared: previewBoostRoute(element) !== null,
      ownFile: previewOwnFileRoute(element) !== null,
    })
  }
  const video = (mozHasAudio?: boolean) =>
    Object.assign(document.createElement('video'), mozHasAudio === undefined ? {} : { mozHasAudio })

  it('routes any element where routing never costs one its rate', async () => {
    const routed = await routes(false)
    expect(routed(video())).toEqual({ shared: true, ownFile: true })
    expect(routed(document.createElement('audio'))).toEqual({ shared: true, ownFile: true })
  })

  it('in Firefox routes only an element with one file for life, once that file is known to have sound', async () => {
    const routed = await routes(true)
    expect(routed(video(true))).toEqual({ shared: false, ownFile: true })
    // A silent file, and one whose metadata has not been read yet.
    expect(routed(video(false))).toEqual({ shared: false, ownFile: false })
    expect(routed(document.createElement('audio'))).toEqual({ shared: false, ownFile: true })
  })
})
