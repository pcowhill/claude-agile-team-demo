import type { Page } from '@playwright/test'

/**
 * Holds every seek of the page's videos back for `ms`, until an export's
 * recording stops. A long recording with few key frames can take longer to
 * seek than a transition lasts, and this stands for one without its size: the
 * element stands on the picture from before, and says that it is seeking.
 * Sound elements seek as they do.
 *
 * **Which real files take that long** (#1588). Seconds from setting
 * `currentTime` to `seeked`, to random places in VP8 files of 30 pictures a
 * second, on 4 of CI's machines in Chromium and 5 in Firefox, without a GPU.
 * The machines' medians, and the longest of all seeks:
 *
 * | File | Chromium | Firefox |
 * |---|---|---|
 * | 1920×1080, a key frame each second | 0.06 to 0.08, 0.14 | 0.04 to 0.06, 0.09 |
 * | 1920×1080, one every 8.3 s | 0.40 to 0.58, 0.97 | 0.23 to 0.37, 0.55 |
 * | 1920×1080, 30 s with only the first | 1.3 to 1.8, 3.0 | 0.7 to 1.0, 1.7 |
 * | 3840×2160, a key frame each second | 0.16 to 0.23, 0.38 | 0.08 to 0.11, 0.21 |
 * | 3840×2160, one every 8.3 s | 0.8 to 1.2, 2.7 | 0.37 to 0.55, 1.0 |
 * | 1920×1080, recorded in the browser as this app does | 0.07 to 0.11, 0.21 | 0.11 to 0.15, 0.24 |
 * | 3840×2160, the same | 0.21 to 0.50, 1.2 | 0.20 to 0.32, 0.58 |
 *
 * So 0.1 s is this app's own recordings, and 1.3 s a large file from
 * elsewhere, or a long one. Firefox records a key frame only every 7 to 9 s,
 * though the app asks for one each second. `e2e/zz-seek-times.spec.ts` on
 * `claude/issue-1588-measure` made this, in CI's run 53011846374.
 */
export async function holdSeeks(page: Page, ms = 1300) {
  await page.evaluate((ms) => {
    const proto = HTMLMediaElement.prototype
    const property = (name: string) => Object.getOwnPropertyDescriptor(proto, name)!
    const [time, ready, seeking, paused] = ['currentTime', 'readyState', 'seeking', 'paused'].map(property)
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
