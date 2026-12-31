import type { Page } from '@playwright/test'

/**
 * Holds every seek of the page's videos back for `ms`, until an export's
 * recording stops. A long recording with few key frames can take longer to
 * seek than a transition lasts, and this stands for one without its size: the
 * element stands on the picture from before, and says that it is seeking.
 * Sound elements seek as they do.
 */
export async function holdSeeks(page: Page, ms = 1300) {
  await page.evaluate((ms) => {
    const proto = HTMLMediaElement.prototype
    const property = (name: string) => Object.getOwnPropertyDescriptor(proto, name)!
    const [time, ready, seeking, paused, ended] = ['currentTime', 'readyState', 'seeking', 'paused', 'ended'].map(property)
    const { play, pause } = proto
    const held = new WeakMap<HTMLMediaElement, { to: number; plays: boolean; timer: number }>()
    const holding = { seeks: 0, over: false }
    Object.assign(window, { holding })
    // Not the seeks that read the file back.
    const { stop } = MediaRecorder.prototype
    MediaRecorder.prototype.stop = function () {
      holding.over = true
      stop.call(this)
    }
    Object.defineProperties(proto, {
      currentTime: { ...time,
        get() { return held.get(this)?.to ?? time.get!.call(this) },
        set(value: number) {
          if (holding.over || !(this instanceof HTMLVideoElement)) return time.set!.call(this, value)
          const plays = !this.paused
          clearTimeout(held.get(this)?.timer)
          pause.call(this)
          holding.seeks++
          held.set(this, { to: value, plays, timer: window.setTimeout(() => {
            const { plays: goesOn } = held.get(this)!
            held.delete(this)
            time.set!.call(this, value)
            if (goesOn) play.call(this).catch(() => {})
          }, ms) })
        },
      },
      readyState: { ...ready, get() { return held.has(this) ? Math.min(ready.get!.call(this), HTMLMediaElement.HAVE_METADATA) : ready.get!.call(this) } },
      ended: { ...ended, get() { return !held.has(this) && ended.get!.call(this) } },
      seeking: { ...seeking, get() { return held.has(this) || seeking.get!.call(this) } },
      paused: { ...paused, get() { const seek = held.get(this); return seek ? !seek.plays : paused.get!.call(this) } },
    })
    proto.play = function (this: HTMLMediaElement) {
      const seek = held.get(this)
      if (seek === undefined) return play.call(this)
      seek.plays = true
      return Promise.resolve()
    }
    proto.pause = function (this: HTMLMediaElement) {
      const seek = held.get(this)
      if (seek === undefined) pause.call(this)
      else seek.plays = false
    }
  }, ms)
}

/** How many seeks `holdSeeks` has held back. */
export const seeksHeld = (page: Page) =>
  page.evaluate(() => (window as unknown as { holding: { seeks: number } }).holding.seeks)
