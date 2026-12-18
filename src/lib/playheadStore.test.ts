import { describe, expect, it, vi } from 'vitest'
import { createPlayheadStore } from './playheadStore'

describe('the shared playhead (#1138)', () => {
  it('reads like a ref, and tells each subscriber when the time changes, once per change', () => {
    const store = createPlayheadStore()
    expect(store.current).toBe(0)
    const first = vi.fn()
    const second = vi.fn()
    store.subscribe(first)
    const unsubscribe = store.subscribe(second)
    store.current = 1.25
    expect(store.current).toBe(1.25)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
    // The same time again is not a change: the Preview re-renders for many
    // reasons while paused, and the Timeline should not.
    store.current = 1.25
    expect(first).toHaveBeenCalledTimes(1)
    unsubscribe()
    store.current = 2
    expect(first).toHaveBeenCalledTimes(2)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('lets a listener unsubscribe itself while being told, without skipping the others', () => {
    const store = createPlayheadStore(3)
    const calls: string[] = []
    const unsubscribeA = store.subscribe(() => {
      calls.push('a')
      unsubscribeA()
    })
    store.subscribe(() => calls.push('b'))
    store.current = 4
    store.current = 5
    expect(calls).toEqual(['a', 'b', 'b'])
  })
})
