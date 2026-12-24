import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'

/** #1496's measurement: is requestVideoFrameCallback's mediaTime the time of the picture on show? Not for merging. */
const FILES = ['zz-ten.webm', 'zz-thirty.webm', 'zz-sparse.webm']
const PLACES = ['visible', 'visibility:hidden', 'opacity:0', 'display:none', 'detached']

for (const file of FILES) for (const place of PLACES) {
  test(`measure ${file} ${place}`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.goto('./')
    const pts = JSON.parse(await readFile(join('e2e', 'zz-pts.json'), 'utf8'))[file] as number[]
    const base64 = (await readFile(join('e2e', 'fixtures', file))).toString('base64')
    const result = await page.evaluate(async ({ base64, pts, place }) => {
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      const canvas = document.createElement('canvas')
      canvas.width = 320; canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      const picture = (video: HTMLVideoElement) => {
        context.clearRect(0, 0, 320, 1)
        context.drawImage(video, 0, 80, 320, 1, 0, 0, 320, 1)
        const { data } = context.getImageData(0, 0, 320, 1)
        if (data[3] === 0) return null
        let index = 0
        for (let bit = 0; bit < 10; bit++) if (data[(bit * 32 + 16) * 4] > 128) index |= 1 << bit
        return pts[index] ?? null
      }
      const make = async (arm: boolean) => {
        const video = document.createElement('video')
        video.muted = true; video.playsInline = true; video.preload = 'auto'
        const state = { video, reported: null as number | null, fired: 0, at: 0 }
        const onFrame = (_: number, { mediaTime }: { mediaTime: number }) => {
          state.reported = mediaTime; state.fired++; state.at = performance.now()
          video.requestVideoFrameCallback(onFrame)
        }
        const begin = () => video.requestVideoFrameCallback(onFrame)
        if (arm) begin()
        video.src = url
        if (place !== 'detached') {
          if (place !== 'visible') { const [k, v] = place.split(':'); video.style.setProperty(k, v) }
          video.style.position = 'fixed'; video.style.left = '0'; video.style.top = '0'; video.style.zIndex = '9999'
          document.body.append(video)
        }
        await new Promise((resolve) => video.addEventListener('loadeddata', resolve, { once: true }))
        await wait(300)
        return { ...state, state, begin }
      }
      const seek = async (video: HTMLVideoElement, to: number) => {
        const seeked = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }))
        video.currentTime = to
        await Promise.race([seeked, wait(3000)])
      }
      const out: Record<string, unknown> = {}
      const { video, state } = await make(true)
      const ms = (n: number) => Math.round(n * 1000)

      // 1. Paused, after each seek has settled. And how the first 200 ms go.
      const settled = { seeks: 0, exact: 0, none: 0, wrong: [] as unknown[], maxBehindClock: 0 }
      const early = { samples: 0, exact: 0, stale: 0, staleAfterSeeked: 0, ahead: 0, longestStaleMs: 0 }
      for (let n = 0; n < 40; n++) {
        const to = n % 4 === 3 ? video.currentTime + 0.01 : ((n * 0.377) % (pts.at(-1)! - 0.1)) + 0.05
        let watching = true
        const began = performance.now()
        const loop = () => {
          if (!watching) return
          const shown = picture(video)
          if (shown !== null && state.reported !== null) {
            early.samples++
            if (Math.abs(shown - state.reported) < 0.002) early.exact++
            else {
              // The picture is another than the one reported.
              early.stale++
              if (!video.seeking) early.staleAfterSeeked++
              early.longestStaleMs = Math.max(early.longestStaleMs, performance.now() - began)
            }
          }
          requestAnimationFrame(loop)
        }
        requestAnimationFrame(loop)
        await seek(video, to)
        await wait(250)
        watching = false
        settled.seeks++
        const shown = picture(video)
        if (state.reported === null) settled.none++
        else if (shown !== null && Math.abs(shown - state.reported) < 0.002) settled.exact++
        else settled.wrong.push({ to: ms(to), shown: shown === null ? null : ms(shown), reported: ms(state.reported) })
        if (shown !== null) settled.maxBehindClock = Math.max(settled.maxBehindClock, ms(video.currentTime - shown))
      }
      out.settled = settled
      out.early = early

      // 2. Playing. Read in rAF, as the Preview does, and in a timer, as the export does.
      for (const [name, rate, block] of [['play 1x', 1, 0], ['play 0.5x', 0.5, 0], ['play 2x', 2, 0], ['play 1x busy 40', 1, 40], ['play 1x busy 100', 1, 100]] as const) {
        for (const by of ['raf', 'timer'] as const) {
          await seek(video, 0.05)
          await wait(150)
          video.playbackRate = rate
          const stats = { samples: 0, exact: 0, pictureNewer: 0, pictureNewerMs: 0, pictureNewerByMedia: 0, pictureOlder: 0, pictureOlderByMedia: 0, pictureAheadOfClock: 0, pictureBehindClock: 0, reportedAheadOfClock: 0, oldRuleMisses: 0, newRuleMisses: 0, fired: state.fired }
          let going = true
          let newerSince: number | null = null
          const read = () => {
            const before = state.reported
            const clock = video.currentTime
            const shown = picture(video)
            if (shown === null || before === null) return
            stats.samples++
            const now = performance.now()
            if (Math.abs(shown - before) < 0.002) { stats.exact++; newerSince = null }
            else if (shown > before) {
              stats.pictureNewer++
              newerSince ??= now
              stats.pictureNewerMs = Math.max(stats.pictureNewerMs, Math.round(now - newerSince))
              stats.pictureNewerByMedia = Math.max(stats.pictureNewerByMedia, ms(shown - before))
            } else {
              stats.pictureOlder++
              stats.pictureOlderByMedia = Math.max(stats.pictureOlderByMedia, ms(before - shown))
            }
            stats.pictureAheadOfClock = Math.max(stats.pictureAheadOfClock, ms(shown - clock))
            stats.pictureBehindClock = Math.max(stats.pictureBehindClock, ms(clock - shown))
            stats.reportedAheadOfClock = Math.max(stats.reportedAheadOfClock, ms(before - clock))
            if (shown < clock - 0.05) stats.oldRuleMisses++
            if (shown < Math.min(clock - 0.05, before) - 0.001) stats.newRuleMisses++
          }
          const raf = () => { if (!going) return; if (by === 'raf') read(); requestAnimationFrame(raf) }
          requestAnimationFrame(raf)
          const timer = by === 'timer' ? setInterval(read, 33) : 0
          const blocker = block === 0 ? 0 : setInterval(() => { const until = performance.now() + block; while (performance.now() < until); }, block * 2)
          await video.play()
          await wait(2200)
          going = false
          clearInterval(timer); clearInterval(blocker)
          video.pause()
          stats.fired = state.fired - stats.fired
          await wait(300)
          const shown = picture(video)
          out[`${name} ${by}`] = { ...stats, thenPaused: shown === null || state.reported === null ? null : ms(shown - state.reported) }
        }
      }
      video.playbackRate = 1

      // 3. Asked late, of an element that already stands: does it answer, and does a seek to where it stands make it?
      const late = await make(false)
      await seek(late.video, 1.23)
      await wait(300)
      late.begin()
      await wait(500)
      const afterAsking = late.state.fired
      const nowhere = late.state.reported
      await seek(late.video, late.video.currentTime)
      await wait(500)
      const afterSame = late.state.fired
      await seek(late.video, late.video.currentTime + 0.001)
      await wait(500)
      out.late = { afterAsking, nowhere, afterSame, afterOneMs: late.state.fired, reported: late.state.reported, shown: picture(late.video) }
      return out
    }, { base64, pts, place })
    for (const [name, value] of Object.entries(result)) console.log(`M|${file}|${place}|${name}|${JSON.stringify(value)}`)
  })
}
