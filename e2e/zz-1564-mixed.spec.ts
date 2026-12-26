import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
// Not to be merged: measured for the second review of #1564. Does an export's time go back anywhere, with everything mixed, and on a page kept busy?
for (const kind of ['pause-in-speed', 'pauses-close', 'joins-remapped', 'cuts-speed', 'reverse-order']) for (const busy of [0, 70]) test(`${kind} ${busy}`, async ({ page, browserName }) => {
  test.setTimeout(500_000)
  await page.goto('./')
  const video = (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64')
  const rows = await page.evaluate(async ({ video, kind, busy }) => {
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const { totalDuration } = (await import(new URL('src/lib/timeline.ts', document.baseURI).href)) as any
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const e = (k: number, a: number, b: number) => ({ id: `e${k}`, clipId: 'c', name: 'c', url, kind: 'video', duration: 5, inPoint: a, outPoint: b })
    const speed = (entry: number, start: number, end: number, factor: number) => ({ id: `s${entry}-${start}`, entryId: `e${entry}`, kind: 'speed', start, end, factor })
    const pause = (entry: number, at: number, hold: number) => ({ id: `p${entry}-${at}`, entryId: `e${entry}`, kind: 'pause', at, hold })
    const state: any = { entries: [e(0, 0.2, 4.8)], remaps: [] }
    if (kind === 'pause-in-speed') state.remaps = [speed(0, 0.4, 1.4, 4), pause(0, 0.9, 0.3), pause(0, 1.4, 0.3), speed(0, 1.8, 2.2, 0.5), pause(0, 2, 0.2), speed(0, 2.6, 3.6, 8), pause(0, 3.6, 0.2), pause(0, 4.6, 0.3)]
    if (kind === 'pauses-close') state.remaps = [0.5, 0.51, 0.53, 0.56, 1.5, 1.52, 1.55, 2.5, 2.53, 2.55].map((at) => pause(0, at, 0.1))
    if (kind === 'joins-remapped') {
      state.entries = [e(0, 0.2, 1.8), e(1, 2.1, 3.9), e(2, 0.3, 2.2), e(3, 3, 4.8)]
      state.transitions = [0, 1, 2].map((k) => ({ id: `t${k}`, beforeId: `e${k}`, afterId: `e${k + 1}`, type: 'crossfade', duration: 0.4 }))
      state.remaps = [speed(1, 0, 0.8, 2), pause(2, 0.2, 0.4), speed(3, 0.2, 0.7, 4), speed(0, 1.2, 1.6, 0.5)]
    }
    if (kind === 'cuts-speed') {
      state.entries = [e(0, 0.2, 1.4), e(1, 2.1, 3.3), e(2, 3.3, 4.5), e(3, 0.4, 1.5)]
      state.remaps = [speed(0, 0.8, 1.2, 8), speed(1, 0, 0.6, 8), speed(2, 0.6, 1.2, 0.25), speed(3, 0, 1.1, 10)]
    }
    if (kind === 'reverse-order') state.remaps = [speed(0, 0.3, 0.9, 10), speed(0, 0.9, 1.1, 0.25), speed(0, 1.1, 2, 6), speed(0, 2, 2.3, 0.5), speed(0, 2.3, 3.5, 3)]
    const total = totalDuration(state), w = window as any, out: string[] = []
    if (busy > 0) setInterval(() => { const until = performance.now() + busy * (0.3 + 0.7 * Math.random()); while (performance.now() < until); }, 130)
    for (const way of ['main', 'pr', 'pr', 'main', 'pr', 'pr']) {
      w.__way = way
      const log: [number, number][] = []
      w.__log = (t: number) => log.push([t, performance.now()])
      await exportTimeline(state)
      const backs: string[] = []; let same = 0, leap = 0
      for (let i = 1; i < log.length; i++) {
        const d = log[i][0] - log[i - 1][0]
        if (d < -0.0005) backs.push(`${Math.round(-d * 1000)}@${log[i][0].toFixed(2)}`)
        if (d === 0) same++
        leap = Math.max(leap, d - (log[i][1] - log[i - 1][1]) / 1000)
      }
      out.push(`${way.padEnd(4)} total ${total.toFixed(2)} back [${backs.join(',')}] same ${same}/${log.length} leap ${Math.round(leap * 1000)} last ${log.at(-1)![0].toFixed(3)} longer ${Math.round(log.at(-1)![1] - log[0][1] - total * 1000)}`)
    }
    return out
  }, { video, kind, busy })
  for (const row of rows) console.log(`@@ ${browserName} ${kind} ${busy} ${row}`)
})
