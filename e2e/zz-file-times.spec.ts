import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from '@playwright/test'

/** #1496's second measurement: do the times read from the file say which picture is on show? Not for merging. */
const TOTAL: Record<string, number> = { 'zz-thirty.webm': 150, 'zz-sparse.webm': 22 }
const files = [...readdirSync(join('e2e', 'fixtures')).filter((name) => name.startsWith('zz-')), 'recorded', 'recorded, trimmed start']

for (const file of files) {
  test(`times of ${file}`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.goto('./')
    const base64 = file.startsWith('recorded') ? '' : readFileSync(join('e2e', 'fixtures', file)).toString('base64')
    const result = await page.evaluate(async ({ base64, file, total }) => {
      const { readPictureTimes } = await import(/* @vite-ignore */ new URL('src/lib/filePictureTimes.ts', document.baseURI).href)
      const { blobSource } = await import(/* @vite-ignore */ new URL('src/lib/containerInfo.ts', document.baseURI).href)
      const { withWebmCues } = await import(/* @vite-ignore */ new URL('src/lib/webmCues.ts', document.baseURI).href)
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
      const recorded = file.startsWith('recorded')
      let blob: Blob
      if (recorded) {
        const canvas = document.createElement('canvas')
        canvas.width = 320; canvas.height = 180
        const context = canvas.getContext('2d')!
        let index = 0
        const paint = () => { for (let bit = 0; bit < 10; bit++) { context.fillStyle = (index >> bit) & 1 ? '#fff' : '#000'; context.fillRect(bit * 32, 0, 32, 180) } }
        paint()
        const stream = canvas.captureStream()
        const audio = new AudioContext()
        const to = audio.createMediaStreamDestination()
        const tone = audio.createOscillator(); tone.connect(to); tone.start()
        stream.addTrack(to.stream.getAudioTracks()[0])
        const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
        const parts: Blob[] = []
        recorder.ondataavailable = ({ data }) => parts.push(data)
        recorder.start(1000)
        // Pictures 0.05 to 0.4 s apart.
        for (index = 1; index < 24; index++) { paint(); await wait([100, 50, 250, 400][index % 4]) }
        await new Promise((resolve) => { recorder.onstop = resolve; recorder.stop() })
        await audio.close()
        blob = await withWebmCues(new File(parts, 'a.webm', { type: 'video/webm' }))
      } else blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))])
      const lists = (await readPictureTimes(blobSource(blob))) as number[][] | null
      if (lists === null) return { file, times: null }
      const times = lists.at(-1)!
      // zz-vp9-late-picture.mp4 has its first picture twice.
      const first = recorded ? 0 : total - times.length
      const canvas = document.createElement('canvas')
      canvas.width = 320; canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      const video = document.createElement('video')
      video.muted = true; video.preload = 'auto'
      video.src = URL.createObjectURL(blob)
      const ready = await Promise.race([new Promise((resolve) => { video.onloadeddata = () => resolve('ok'); video.onerror = () => resolve(`error ${video.error?.message}`) }), wait(8000).then(() => 'timeout')])
      if (ready !== 'ok') return { file, ready }
      const picture = () => {
        context.clearRect(0, 0, 320, 1)
        context.drawImage(video, 0, 80, 320, 1, 0, 0, 320, 1)
        const { data } = context.getImageData(0, 0, 320, 1)
        if (data[3] === 0) return null
        let index = 0
        for (let bit = 0; bit < 10; bit++) if (data[(bit * 32 + 16) * 4] > 128) index |= 1 << bit
        return index
      }
      const due = (clock: number) => { let at = 0; while (at + 1 < times.length && times[at + 1] <= clock + 0.0005) at++; return at }
      const start = Math.max(times[0], 0)
      const last = times.at(-1)!
      const seeks = { n: 0, right: 0, wrong: [] as unknown[] }
      const seen = new Map<number, Set<number>>()
      const note = (at: number, shown: number) => seen.set(at, (seen.get(at) ?? new Set()).add(shown))
      for (let n = 0; n < 40; n++) {
        const to = start + 0.013 + ((n * 0.377) % (last - start))
        const seeked = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }))
        video.currentTime = to
        await Promise.race([seeked, wait(3000)])
        await wait(120)
        const shown = picture()
        const at = due(video.currentTime)
        if (shown === null) continue
        seeks.n++
        note(at, shown)
        if (recorded || shown === at + first) seeks.right++
        else seeks.wrong.push([Math.round(video.currentTime * 1000), shown, at + first])
      }
      const perTime = Object.fromEntries([...seen].map(([at, shown]) => [times[at].toFixed(3), [...shown].join('/')]))
      const union = { n: 0, missed: 0 }
      const play = { n: 0, right: 0, older: 0, olderThanLead: 0, newer: 0, aheadMs: 0 }
      if (!recorded) {
        video.currentTime = start
        await wait(400)
        await video.play()
        for (const from = performance.now(); performance.now() - from < 5000;) {
          await new Promise(requestAnimationFrame)
          const clock = video.currentTime
          const shown = picture()
          if (shown === null) continue
          play.n++
          // The rule: no picture on show begins before the earliest of the readings' at 0.05 s before the clock.
          const earliest = Math.min(clock - 0.05, ...lists.map((list) => list.findLast((time) => time <= clock - 0.05) ?? clock))
          union.n++
          if (times[shown - first] < earliest - 0.0005) union.missed++
          const by = shown - first - due(clock)
          if (by === 0) play.right++
          else if (by < 0) { play.older++; if (shown - first < due(clock - 0.05)) play.olderThanLead++ }
          else { play.newer++; play.aheadMs = Math.max(play.aheadMs, Math.round((times[shown - first] - clock) * 1000)) }
        }
      }
      return { file, readings: lists.length, union, pictures: times.length, zero: times[0], duration: video.duration, seeks, play, ...(recorded ? { times: times.map((t) => Number(t.toFixed(3))), perTime } : {}) }
    }, { base64, file, total: TOTAL[file] ?? 60 })
    console.log(`T|${JSON.stringify(result)}`)
  })
}
