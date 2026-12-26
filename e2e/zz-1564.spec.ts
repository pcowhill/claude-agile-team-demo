import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
// Not to be merged: measured for the review of #1564.
const load = async (f: string) => (await readFile(join('e2e', 'fixtures', f))).toString('base64')

test('steps', async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const rows = await page.evaluate(async (video) => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const rows: string[] = []
    for (const graph of [false, true]) for (const rate of [0.25, 0.5, 1, 2, 4, 8]) {
      const v = document.createElement('video'); v.src = url; v.muted = !graph
      await new Promise((r) => (v.onloadeddata = r))
      const context = new AudioContext(); if (graph) context.createMediaElementSource(v)
      v.playbackRate = rate
      await v.play()
      const wall: number[] = [], source: number[] = []
      let at = performance.now(), t = v.currentTime
      const end = at + 2500, channel = new MessageChannel()
      await new Promise<void>((done) => {
        channel.port1.onmessage = () => {
          const now = performance.now(), c = v.currentTime
          if (c !== t) { wall.push(now - at); source.push((c - t) * 1000); at = now; t = c }
          if (now > end || v.currentTime > 4.8) done(); else channel.port2.postMessage(0)
        }
        channel.port2.postMessage(0)
      })
      v.pause(); await context.close()
      const mid = (x: number[]) => { const s = [...x].sort((a, b) => a - b); return s.length ? `${s[s.length >> 1].toFixed(1)} (p90 ${s[Math.floor(s.length * 0.9)].toFixed(1)}, most ${s.at(-1)!.toFixed(1)})` : '-' }
      rows.push(`graph ${graph} ${rate}x: ${wall.length} steps, wall ${mid(wall.slice(2))} source ${mid(source.slice(2))}`)
    }
    return rows
  }, await load('trim-colours.webm'))
  for (const row of rows) console.log(`@@ ${browserName} ${row}`)
})

for (const factor of [0.25, 0.5, 2, 4, 10]) test(`speed ${factor}`, async ({ page, browserName }) => {
  test.setTimeout(400_000)
  await page.goto('./')
  const rows = await page.evaluate(async ({ video, factor }) => {
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const { totalDuration } = (await import(new URL('src/lib/timeline.ts', document.baseURI).href)) as any
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const state: any = {
      entries: [{ id: 'e', clipId: 'c', name: 'c', url, kind: 'video', duration: 5, inPoint: 0.2, outPoint: 4.8 }],
      remaps: [0.4, 1.5, 2.6, 3.7].map((start, k) => ({ id: `s${k}`, entryId: 'e', kind: 'speed', start, end: start + (factor < 1 ? 0.3 : 0.6), factor })),
    }
    const total = totalDuration(state)
    const w = window as any, out: string[] = []
    for (const way of ['main', 'pr', 'fix', 'fix', 'pr', 'main', 'main', 'pr', 'fix']) {
      w.__way = way
      const log: [number, number, number, number][] = []
      w.__log = (t: number, e: number, r: number) => log.push([t, e, r, performance.now()])
      await exportTimeline(state)
      let backs: string[] = [], same = 0, rates = 0
      for (let i = 1; i < log.length; i++) {
        const d = log[i][0] - log[i - 1][0]
        if (d < -0.0005) backs.push(`${Math.round(-d * 1000)}`)
        if (d === 0) same++
        if (log[i][2] !== log[i - 1][2]) rates++
      }
      const longer = (log.at(-1)![3] - log[0][3]) / 1000 - (log.at(-1)![0] - log[0][0])
      out.push(`${way.padEnd(4)} total ${total.toFixed(2)} back [${backs.join(',')}] same ${same}/${log.length} rates ${rates} longer ${Math.round(longer * 1000)}`)
    }
    return out
  }, { video: await load('trim-colours.webm'), factor })
  for (const row of rows) console.log(`@@ ${browserName} ${factor}x ${row}`)
})
