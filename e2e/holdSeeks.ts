import type { Page } from '@playwright/test'

/**
 * Holds every seek of the page's videos back for `ms`, until an export's
 * recording stops. A long recording with few key frames can take longer to
 * seek than a transition lasts, and this stands for one without its size: the
 * element stands on the picture from before, and says that it is seeking.
 * Sound elements seek as they do.
 *
 * `from` the recording on, it lets an export make its clips, tracks and
 * overlays ready first, which it does one after another (#1659). A second
 * export in the same page is held like that whatever `from` is, and so not as
 * the first one was. So a test that makes two opens the page anew for each
 * (#1652).
 *
 * That a seek was held does not say that anything was late for it: it can be
 * over before its clip is on, as the export cues the next clip ahead (#1575).
 * So a test that needs that reads it from `waitsForSeeks` or `recordedFor` (#1654).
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
 * | 1920×1080, recorded in the browser as this app does | 0.04 to 0.06, 0.10 | 0.10 to 0.16, 0.24 |
 * | 3840×2160, the same | 0.12 to 0.15, 0.35 | 0.20 to 0.28, 0.54 |
 *
 * So this app's own 1920×1080 recordings take 0.05 s in Chromium and 0.1 to
 * 0.15 s in Firefox, and 1.3 s takes a large file from elsewhere, or a long
 * one. The app's recordings are VP9 in Chromium and VP8 in Firefox, which
 * makes a key frame only every 7 to 9 s, though the app asks for one each
 * second. `e2e/zz-seek-times.spec.ts` made this: the last two rows on
 * `claude/issue-1588-measure-vp9`, in CI's run 53024730765, and the others on
 * `claude/issue-1588-measure`, in 53011846374.
 */
export async function holdSeeks(page: Page, ms = 1300, from: 'now' | 'the recording' = 'now') {
  await page.evaluate(({ ms, from }) => {
    const proto = HTMLMediaElement.prototype
    const property = (name: string) => Object.getOwnPropertyDescriptor(proto, name)!
    const [time, ready, seeking, paused] = ['currentTime', 'readyState', 'seeking', 'paused'].map(property)
    const { play, pause } = proto
    // `due` is when it was first to play and could not.
    const held = new WeakMap<HTMLMediaElement, { to: number; plays: boolean; due?: number; timer: number }>()
    const holding = { seeks: 0, over: from === 'the recording', waits: [] as number[], started: 0, recorded: 0 }
    Object.assign(window, { holding })
    // Not the seeks that read the file back.
    const { start, stop } = MediaRecorder.prototype
    MediaRecorder.prototype.start = function (...slice) {
      holding.over = false
      holding.started = performance.now()
      start.apply(this, slice)
    }
    MediaRecorder.prototype.stop = function () {
      holding.over = true
      holding.recorded = (performance.now() - holding.started) / 1000
      stop.call(this)
    }
    Object.defineProperties(proto, {
      currentTime: { ...time,
        get() { return held.get(this)?.to ?? time.get!.call(this) },
        set(value: number) {
          const own = (window as unknown as { ownHold?: (e: HTMLMediaElement) => number | null }).ownHold?.(this) ?? null
          if (own === 0 || holding.over || !(this instanceof HTMLVideoElement)) return time.set!.call(this, value)
          const plays = !this.paused
          const before = held.get(this)
          const due = before?.due ?? (plays ? performance.now() : undefined)
          clearTimeout(before?.timer)
          pause.call(this)
          holding.seeks++
          held.set(this, { to: value, plays, due, timer: window.setTimeout(() => {
            const { plays: goesOn, due } = held.get(this)!
            held.delete(this)
            if (due !== undefined) holding.waits.push((performance.now() - due) / 1000)
            time.set!.call(this, value)
            if (goesOn) play.call(this).catch(() => {})
          }, own ?? ms) })
        },
      },
      readyState: { ...ready, get() { return held.has(this) ? Math.min(ready.get!.call(this), HTMLMediaElement.HAVE_METADATA) : ready.get!.call(this) } },
      seeking: { ...seeking, get() { return held.has(this) || seeking.get!.call(this) } },
      paused: { ...paused, get() { const seek = held.get(this); return seek ? !seek.plays : paused.get!.call(this) } },
    })
    proto.play = function (this: HTMLMediaElement) {
      const seek = held.get(this)
      if (seek === undefined) return play.call(this)
      seek.due ??= performance.now()
      seek.plays = true
      return Promise.resolve()
    }
    proto.pause = function (this: HTMLMediaElement) {
      const seek = held.get(this)
      if (seek === undefined) pause.call(this)
      else seek.plays = false
    }
  }, { ms, from })
}

interface Holding {
  seeks: number
  waits: number[]
  recorded: number
}
const read = <K extends keyof Holding>(page: Page, what: K) =>
  page.evaluate((what) => (window as unknown as { holding: Holding }).holding[what], what)

/** How many seeks `holdSeeks` has held back. */
export const seeksHeld = (page: Page) => read(page, 'seeks')

/** For how many seconds each video that was to play had still to seek, in the order in which they landed. */
export const waitsForSeeks = (page: Page) => read(page, 'waits')

/** For how many seconds the last export was recorded: as long as its video, and what that stood for. */
export const recordedFor = (page: Page) => read(page, 'recorded')
