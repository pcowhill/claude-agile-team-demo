/**
 * Schedules the export's frame loop so it keeps running in a hidden tab
 * (#1073).
 *
 * The export draws every frame from a `tick` while the recorder runs in real
 * time. Browsers stop calling `requestAnimationFrame` while the tab is
 * hidden. They throttle the page's own timers to about once a second, too.
 * Measured on #1073 in Chrome 158: 32 → 33 animation-frame callbacks and
 * 50 → 54 calls of a 10 ms `setInterval` over 3 s hidden. With no ticks, the
 * recorder kept recording the last frame drawn, and an entry boundary waited
 * for the tab to return, so the file grew by however long it stayed hidden.
 *
 * So a frame is requested from two sources, and whichever fires first runs
 * it:
 * - **`requestAnimationFrame`**, always. In a visible tab it is the only
 *   source, so a foreground export ticks at the display's rate exactly as
 *   it always did, at any export frame rate;
 * - **a timer in a dedicated worker**, armed for one frame period while the
 *   page is hidden, including for a request already waiting when the page
 *   becomes hidden. A hidden tab does not stop or throttle a worker's
 *   timers the way it does the page's, and the worker's message runs the
 *   tick on the page. Measured on #1073: a 30 s export hidden for 26 s came
 *   out 29.91 s long, with 873 frames and every sampled frame different.
 *
 * Where no worker can be made (jsdom, or a browser that refuses a `blob:`
 * worker), the page's own `setTimeout` stands in. That is throttled while
 * hidden, but still advances the loop about once a second rather than never.
 */

/** A one-shot timer the scheduler arms for each frame. */
export interface FrameTimer {
  /** Arms the timer; a call while armed replaces the earlier one. */
  arm(delayMs: number, onFire: () => void): void
  /** Disarms the timer, if armed. */
  cancel(): void
  /** Releases whatever the timer holds (the worker). */
  dispose(): void
}

/** What the scheduler needs from its surroundings; injectable for tests. */
export interface FrameSchedulerEnvironment {
  requestAnimationFrame: (callback: () => void) => number
  cancelAnimationFrame: (handle: number) => void
  createTimer: () => FrameTimer
  /** Whether the page is hidden now (`document.visibilityState`). */
  isHidden: () => boolean
  /** Subscribes to visibility changes; returns the unsubscribe. */
  onVisibilityChange: (listener: () => void) => () => void
}

export interface FrameScheduler {
  /**
   * Calls `callback` once: at the next animation frame, or, while the page
   * is hidden, after one frame period, whichever comes first. One request is
   * pending at a time, and a new request replaces a pending one.
   */
  request(callback: () => void): void
  /** Cancels any pending request and releases the timer. */
  dispose(): void
}

/** The message that ends the worker. */
const WORKER_CLOSE = 'close'

/**
 * The worker's whole program: arm one `setTimeout` per message (a negative
 * delay only disarms), and post back the message's sequence number when it
 * fires, so a late message from a replaced arm can be told apart.
 * `WORKER_CLOSE` in place of an arm ends the worker.
 *
 * The page never calls `terminate()` on it. Firefox 153 crashes the whole
 * tab when a worker is terminated within about 20 ms of being made, which an
 * export of one frame did now and then. Measured on #1390, making and ending
 * 200 workers in a row, 24 times over: `terminate()` after 5 ms crashed 13
 * times, and a worker that closed itself never did.
 */
const WORKER_SOURCE = `let t = null
onmessage = (e) => {
  clearTimeout(t)
  t = null
  if (e.data === '${WORKER_CLOSE}') return close()
  const [seq, delay] = e.data
  if (delay >= 0) t = setTimeout(() => postMessage(seq), delay)
}`

/** The page's own `setTimeout`, where no worker can be made. */
function pageTimer(): FrameTimer {
  let handle: ReturnType<typeof setTimeout> | null = null
  const cancel = () => {
    if (handle !== null) clearTimeout(handle)
    handle = null
  }
  return {
    arm(delayMs, onFire) {
      cancel()
      handle = setTimeout(() => {
        handle = null
        onFire()
      }, delayMs)
    },
    cancel,
    dispose: cancel,
  }
}

/**
 * A timer that runs in a dedicated worker made from a `blob:` URL, or the
 * page's own timer where that is not possible.
 */
export function createWorkerTimer(): FrameTimer {
  if (typeof Worker === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return pageTimer()
  }
  let worker: Worker
  let url: string
  try {
    url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }))
    worker = new Worker(url)
  } catch {
    return pageTimer()
  }
  let seq = 0
  let pending: (() => void) | null = null
  worker.onmessage = (event: MessageEvent<number>) => {
    // Only the newest arm fires; one replaced or cancelled since is ignored.
    if (event.data !== seq || pending === null) return
    const onFire = pending
    pending = null
    onFire()
  }
  return {
    arm(delayMs, onFire) {
      seq += 1
      pending = onFire
      worker.postMessage([seq, delayMs])
    },
    cancel() {
      if (pending === null) return
      seq += 1
      pending = null
      worker.postMessage([seq, -1])
    },
    dispose() {
      pending = null
      // Not `terminate()`: see WORKER_SOURCE.
      worker.postMessage(WORKER_CLOSE)
      URL.revokeObjectURL(url)
    },
  }
}

function browserEnvironment(): FrameSchedulerEnvironment {
  return {
    requestAnimationFrame: (callback) => requestAnimationFrame(callback),
    cancelAnimationFrame: (handle) => cancelAnimationFrame(handle),
    createTimer: createWorkerTimer,
    isHidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
    onVisibilityChange: (listener) => {
      if (typeof document === 'undefined') return () => {}
      document.addEventListener('visibilitychange', listener)
      return () => document.removeEventListener('visibilitychange', listener)
    },
  }
}

/**
 * A scheduler whose worker timer is armed for `intervalMs` — one frame
 * period at the export's frame rate, so a hidden tab still gets a tick per
 * output frame.
 */
export function createFrameScheduler(
  intervalMs: number,
  environment: FrameSchedulerEnvironment = browserEnvironment(),
): FrameScheduler {
  const timer = environment.createTimer()
  let frameHandle: number | null = null
  let callback: (() => void) | null = null

  const fire = () => {
    if (callback === null) return
    const run = callback
    callback = null
    if (frameHandle !== null) environment.cancelAnimationFrame(frameHandle)
    frameHandle = null
    timer.cancel()
    run()
  }

  // A request made while visible waits on an animation frame that a hidden
  // page never delivers: hiding arms the timer for it.
  const unsubscribe = environment.onVisibilityChange(() => {
    if (callback !== null && environment.isHidden()) timer.arm(intervalMs, fire)
  })

  return {
    request(next) {
      if (frameHandle !== null) environment.cancelAnimationFrame(frameHandle)
      callback = next
      frameHandle = environment.requestAnimationFrame(fire)
      if (environment.isHidden()) timer.arm(intervalMs, fire)
    },
    dispose() {
      callback = null
      if (frameHandle !== null) environment.cancelAnimationFrame(frameHandle)
      frameHandle = null
      unsubscribe()
      timer.dispose()
    },
  }
}
