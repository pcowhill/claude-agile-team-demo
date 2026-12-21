/**
 * The preview's playhead, as the rest of the app reads it (#1138).
 *
 * The Preview owns the time: it writes `current` as its playhead moves, and
 * nothing else does. Until #1138 this was a plain ref that Add ▾ › Shape
 * group read on demand (#683). The graphical Timeline draws the playhead
 * live, so the ref is now also subscribable. A subscriber re-renders on its
 * own; `App` does not, so playback does not re-render the whole editor on
 * every frame. `current` keeps the shape of a ref (`{ current: number }`),
 * so code that only reads it is unchanged.
 */
export interface PlayheadStore {
  /** The preview's time, in seconds of the sequence. Setting it to a new value tells every subscriber. */
  current: number
  /** Calls `listener` after each change of `current`. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void
}

export function createPlayheadStore(initial = 0): PlayheadStore {
  let time = initial
  const listeners = new Set<() => void>()
  return {
    get current() {
      return time
    },
    set current(next: number) {
      if (Object.is(next, time)) return
      time = next
      for (const listener of [...listeners]) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

/**
 * `time` held inside a sequence `total` seconds long: the rule the Preview
 * applies to its own position after an edit, and the one the app applies
 * while the Preview is closed (#1268), when the playhead still moves and
 * edits still shorten the sequence under it.
 */
export function clampToSequence(time: number, total: number): number {
  return Math.min(Math.max(time, 0), Math.max(total, 0))
}
