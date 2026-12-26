const STEP = 0.04
export interface ClockTarget { readonly currentTime: number; readonly paused?: boolean; readonly seeking?: boolean; readonly ended?: boolean; readonly playbackRate?: number }
export function createSteadyClock(): (element: ClockTarget, now?: number) => number {
  const seen = new WeakMap<ClockTarget, { time: number; since: number; read: number; said: number }>()
  return (element, now = performance.now()) => {
    const time = element.currentTime
    if (element.paused || element.seeking || element.ended) {
      seen.delete(element)
      return time
    }
    const rate = element.playbackRate || 1
    const last = seen.get(element)
    let since = now
    let floor = -Infinity
    if (last !== undefined && time >= last.time) {
      floor = last.said
      since = time === last.time ? last.since : Math.min(now, Math.max(last.read, last.since + ((time - last.time) / rate) * 1000))
    }
    const on = time + Math.min((now - since) / 1000, STEP) * rate
    const said = floor > on && floor - on < STEP * 2 * rate ? floor : on
    seen.set(element, { time, since, read: now, said })
    return said
  }
}
