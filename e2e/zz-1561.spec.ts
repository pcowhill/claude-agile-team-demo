import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'

// Not to be merged (#1561): what is heard of a muted clip beside loud ones, with no music over it.
for (const kind of ['all muted', 'all loud', 'fade in', 'without sound']) test(kind, async ({ page, browserName }) => {
  test.setTimeout(200_000)
  await page.goto('./')
  const video = (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64')
  const silent = (await readFile(join('e2e', 'fixtures', 'joins-silent.webm'))).toString('base64')
  const rows = await page.evaluate(async ({ video, silent, kind }) => {
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const { totalDuration } = (await import(new URL('src/lib/timeline.ts', document.baseURI).href)) as any
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const entries = Array.from({ length: 10 }, (_, k) => {
      const muted = kind === 'all muted' || kind === 'muted overlay' || (kind.startsWith('loud') && k % 2 === 1)
      const a = k % 2 ? 4.7 : 2.6
      return { id: `${k}`, clipId: 'c', name: 'c', url, kind: 'video', duration: 9.7, inPoint: a, outPoint: a + 1, ...(muted ? { muted } : {}), ...(kind === 'fade in' ? { fadeIn: 0.3 } : {}) }
    })
    const state: any = { entries }
    if (kind.endsWith('crossfade')) state.transitions = Array.from({ length: 9 }, (_, k) => ({ id: `t${k}`, beforeId: `${k}`, afterId: `${k + 1}`, type: 'crossfade', duration: 0.3 }))
    if (kind === 'muted overlay') state.videoOverlays = [{ id: 'o', clipId: 'o', name: 'o', url, duration: 10.5, offset: 0.2, inPoint: 0, outPoint: 8, x: 0.5, y: 0.5, width: 0.3, height: 0.3, muted: true }]
    let t0 = 0, t1 = 0
    const { start, stop } = MediaRecorder.prototype
    MediaRecorder.prototype.start = function (...a: any) { t0 = performance.now(); return start.apply(this, a) }
    MediaRecorder.prototype.stop = function () { t1 = performance.now(); return stop.call(this) }
    const rows: string[] = []
    for (const way of ['main', 'fix', 'fix', 'main', 'main', 'fix']) {
      ;(window as any).__way = way
      const file: Blob = await exportTimeline(state)
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(await file.arrayBuffer())
      const x = buffer.getChannelData(0), rate = buffer.sampleRate
      await context.close()
      const level = (hz: number) => {
        const size = Math.round(0.02 * rate); const out: number[] = []
        for (let from = 0; from + size <= x.length; from += size >> 1) {
          let re = 0, im = 0
          for (let i = 0; i < size; i++) { const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size), p = (2 * Math.PI * hz * i) / rate; re += h * x[from + i] * Math.cos(p); im += h * x[from + i] * Math.sin(p) }
          out.push((4 * Math.hypot(re, im)) / size)
        }
        return out
      }
      const [a, b] = [level(900), level(1300)]
      const s = b.map((v, i) => v - 0 > 0.01 && v > a[i] ? v : 0).filter((v) => v > 0)
      rows.push(`${way} late ${Math.round(t1 - t0 - totalDuration(state) * 1000)} file ${buffer.duration.toFixed(3)} peak ${x.reduce((m, v) => Math.max(m, Math.abs(v)), 0).toExponential(2)} 900: ${Math.max(...a).toExponential(2)}, windows over .01 ${a.filter((v) => v > 0.01).length}; 1300: ${Math.max(...b).toExponential(2)}, over .01 and 900's ${s.length}`)
    }
    return rows
  }, { video: kind === 'without sound' ? silent : video, silent, kind })
  for (const row of rows) console.log(`@@ ${browserName} ${kind}: ${row}`)
})
