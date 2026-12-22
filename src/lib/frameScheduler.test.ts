import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFrameScheduler, createWorkerTimer } from './frameScheduler'
import type { FrameSchedulerEnvironment, FrameTimer } from './frameScheduler'

/**
 * A hand-driven environment: animation frames and the timer fire only when
 * the test says so, the way a hidden tab withholds the frames (#1073).
 */
function fakeEnvironment(initiallyHidden = true) {
  const frames = new Map<number, () => void>()
  let hidden = initiallyHidden
  const visibilityListeners = new Set<() => void>()
  let nextHandle = 1
  const timer = {
    armed: null as { delayMs: number; onFire: () => void } | null,
    cancels: 0,
    disposed: false,
  }
  const frameTimer: FrameTimer = {
    arm(delayMs, onFire) {
      timer.armed = { delayMs, onFire }
    },
    cancel() {
      timer.cancels += 1
      timer.armed = null
    },
    dispose() {
      timer.disposed = true
      timer.armed = null
    },
  }
  const environment: FrameSchedulerEnvironment = {
    requestAnimationFrame(callback) {
      const handle = nextHandle++
      frames.set(handle, callback)
      return handle
    },
    cancelAnimationFrame(handle) {
      frames.delete(handle)
    },
    createTimer: () => frameTimer,
    isHidden: () => hidden,
    onVisibilityChange(listener) {
      visibilityListeners.add(listener)
      return () => visibilityListeners.delete(listener)
    },
  }
  return {
    environment,
    timer,
    visibilityListeners,
    /** Changes visibility and tells the listeners, as `visibilitychange` does. */
    setHidden(next: boolean) {
      hidden = next
      for (const listener of [...visibilityListeners]) listener()
    },
    /** Runs every pending animation frame, as a visible tab's next frame would. */
    animationFrame() {
      const pending = [...frames.values()]
      frames.clear()
      for (const callback of pending) callback()
    },
    pendingFrames: () => frames.size,
    /** Fires the timer, as a hidden tab's worker would. */
    timerFires() {
      const armed = timer.armed
      timer.armed = null
      armed?.onFire()
    },
  }
}

describe('createFrameScheduler (#1073)', () => {
  it('runs a request at the next animation frame, once, and disarms the timer', () => {
    const fake = fakeEnvironment()
    const scheduler = createFrameScheduler(1000 / 30, fake.environment)
    const tick = vi.fn()
    scheduler.request(tick)
    expect(fake.timer.armed?.delayMs).toBeCloseTo(33.33, 1)
    fake.animationFrame()
    expect(tick).toHaveBeenCalledTimes(1)
    expect(fake.timer.armed).toBeNull()
    // The timer cannot run it a second time.
    fake.timerFires()
    expect(tick).toHaveBeenCalledTimes(1)
  })

  it('runs a request from the timer when no animation frame comes, as in a hidden tab, and cancels the frame', () => {
    const fake = fakeEnvironment()
    const scheduler = createFrameScheduler(1000 / 30, fake.environment)
    const tick = vi.fn()
    scheduler.request(tick)
    fake.timerFires()
    expect(tick).toHaveBeenCalledTimes(1)
    expect(fake.pendingFrames()).toBe(0)
    // A frame arriving late (the tab is visible again) does not run it twice.
    fake.animationFrame()
    expect(tick).toHaveBeenCalledTimes(1)
  })

  it('keeps a loop going on the timer alone, a request per tick', () => {
    const fake = fakeEnvironment()
    const scheduler = createFrameScheduler(1000 / 30, fake.environment)
    let ticks = 0
    const tick = () => {
      ticks += 1
      if (ticks < 5) scheduler.request(tick)
    }
    scheduler.request(tick)
    for (let i = 0; i < 10; i++) fake.timerFires()
    expect(ticks).toBe(5)
  })

  it('replaces a pending request with a newer one', () => {
    const fake = fakeEnvironment()
    const scheduler = createFrameScheduler(1000 / 30, fake.environment)
    const first = vi.fn()
    const second = vi.fn()
    scheduler.request(first)
    scheduler.request(second)
    expect(fake.pendingFrames()).toBe(1)
    fake.animationFrame()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('arms no timer while the page is visible, so a foreground export ticks on animation frames alone', () => {
    const fake = fakeEnvironment(false)
    const scheduler = createFrameScheduler(1000 / 120, fake.environment)
    const tick = vi.fn()
    scheduler.request(tick)
    expect(fake.timer.armed).toBeNull()
    fake.animationFrame()
    expect(tick).toHaveBeenCalledTimes(1)
  })

  it('arms the timer for a request already waiting when the page becomes hidden', () => {
    const fake = fakeEnvironment(false)
    const scheduler = createFrameScheduler(1000 / 30, fake.environment)
    const tick = vi.fn()
    scheduler.request(tick)
    expect(fake.timer.armed).toBeNull()
    fake.setHidden(true)
    expect(fake.timer.armed?.delayMs).toBeCloseTo(33.33, 1)
    fake.timerFires()
    expect(tick).toHaveBeenCalledTimes(1)
    // Becoming visible with nothing pending arms nothing.
    fake.setHidden(false)
    expect(fake.timer.armed).toBeNull()
  })

  it('runs nothing after dispose, and releases the timer and the visibility listener', () => {
    const fake = fakeEnvironment()
    const scheduler = createFrameScheduler(1000 / 30, fake.environment)
    const tick = vi.fn()
    scheduler.request(tick)
    const armed = fake.timer.armed
    scheduler.dispose()
    expect(fake.timer.disposed).toBe(true)
    expect(fake.visibilityListeners.size).toBe(0)
    expect(fake.pendingFrames()).toBe(0)
    // Even a timer message already on its way runs nothing.
    armed?.onFire()
    expect(tick).not.toHaveBeenCalled()
  })
})

describe('createWorkerTimer (#1073)', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("falls back to the page's own setTimeout where there is no Worker", () => {
    vi.useFakeTimers()
    vi.stubGlobal('Worker', undefined)
    const timer = createWorkerTimer()
    const fired = vi.fn()
    timer.arm(33, fired)
    vi.advanceTimersByTime(32)
    expect(fired).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fired).toHaveBeenCalledTimes(1)
    timer.arm(33, fired)
    timer.cancel()
    vi.advanceTimersByTime(100)
    expect(fired).toHaveBeenCalledTimes(1)
  })

  it('posts each arm to the worker and fires only on the newest one', () => {
    const posted: unknown[] = []
    const workers: { onmessage: ((event: MessageEvent<number>) => void) | null; terminated: boolean }[] = []
    class FakeWorker {
      onmessage: ((event: MessageEvent<number>) => void) | null = null
      terminated = false
      constructor() {
        workers.push(this)
      }
      postMessage(message: unknown) {
        posted.push(message)
      }
      terminate() {
        this.terminated = true
      }
    }
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:timer', revokeObjectURL: vi.fn() })
    const timer = createWorkerTimer()
    const first = vi.fn()
    const second = vi.fn()
    timer.arm(33, first)
    timer.arm(33, second)
    expect(posted).toEqual([
      [1, 33],
      [2, 33],
    ])
    const worker = workers[0]
    // The first arm's message arrives late: it was replaced, so it is ignored.
    worker.onmessage?.({ data: 1 } as MessageEvent<number>)
    expect(first).not.toHaveBeenCalled()
    worker.onmessage?.({ data: 2 } as MessageEvent<number>)
    expect(second).toHaveBeenCalledTimes(1)
    // A repeat of the same message runs nothing more.
    worker.onmessage?.({ data: 2 } as MessageEvent<number>)
    expect(second).toHaveBeenCalledTimes(1)
    // Cancel tells the worker to disarm; dispose asks it to close itself and
    // never terminates it, which can crash the tab in Firefox (#1390).
    timer.arm(33, first)
    timer.cancel()
    expect(posted.at(-1)).toEqual([4, -1])
    worker.onmessage?.({ data: 3 } as MessageEvent<number>)
    expect(first).not.toHaveBeenCalled()
    timer.arm(33, first)
    timer.dispose()
    expect(posted.at(-1)).toBe('close')
    expect(worker.terminated).toBe(false)
    // A message the worker posted before it closed runs nothing.
    worker.onmessage?.({ data: 5 } as MessageEvent<number>)
    expect(first).not.toHaveBeenCalled()
  })

  it("the worker's program fires an arm, and once told to close it disarms and closes (#1390)", async () => {
    vi.useFakeTimers()
    let blob: Blob | null = null
    const toWorker: unknown[] = []
    class FakeWorker {
      onmessage = null
      postMessage(message: unknown) {
        toWorker.push(message)
      }
    }
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: (made: Blob) => {
        blob = made
        return 'blob:timer'
      },
      revokeObjectURL: vi.fn(),
    })
    const timer = createWorkerTimer()
    // Runs the program the way a worker would, on its own globals.
    const source = await blob!.text()
    const postMessage = vi.fn()
    const close = vi.fn()
    const receive = new Function('postMessage', 'close', `let onmessage\n${source}\nreturn onmessage`)(
      postMessage,
      close,
    ) as (event: { data: unknown }) => void
    const deliver = () => {
      for (const data of toWorker.splice(0)) receive({ data })
    }

    timer.arm(33, () => {})
    deliver()
    vi.advanceTimersByTime(33)
    expect(postMessage.mock.calls).toEqual([[1]])
    expect(close).not.toHaveBeenCalled()

    timer.arm(33, () => {})
    timer.dispose()
    deliver()
    expect(close).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    expect(postMessage).toHaveBeenCalledTimes(1)
  })
})
