import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
const N = Number(process.env.FF_N ?? 80)
const CUTS = [
  { what: 'other file, from 0', b: 1, at: 0 }, { what: 'other file, from 2.5', b: 1, at: 2.5 },
  { what: 'same file, elsewhere', b: 0, at: 4.5 }, { what: 'same file, split in two', b: 0, at: 1.3 },
]
for (const { what, b, at } of CUTS) test(`GAP ${what}`, async ({ page }) => {
  test.setTimeout(600_000)
  await page.goto('./')
  const base64 = (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64')
  const out = await page.evaluate(async ({ base64, b, at, N }) => {
    const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
    const url = () => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const urls = [url(), url()]
    const gaps: number[] = []
    for (let k = 0; k < N; k++) {
      let last = 0; let done = false
      await exportTimeline({ entries: [
        { id: 'a', clipId: 'c', name: 'a', url: urls[0], kind: 'video', duration: 6, inPoint: 1, outPoint: 1.3 },
        { id: 'b', clipId: 'd', name: 'b', url: urls[b], kind: 'video', duration: 6, inPoint: at, outPoint: at + 0.2 },
      ] } as never, { sink: { frame: (_c, t) => { const now = performance.now(); if (!done && t >= 0.3 - 1e-6) { /* A's last, or B's first */ if (Math.abs(t - 0.3) < 1e-9) { gaps.push(now - last); done = true } } last = now }, finish: () => Promise.resolve(new Blob()) } })
    }
    gaps.sort((x, y) => x - y)
    return `${gaps.length} cuts, ms p50/p90/p95/max ${[0.5, 0.9, 0.95].map((q) => gaps[Math.floor(gaps.length * q)].toFixed(1)).join('/')}/${gaps.at(-1)!.toFixed(1)}`
  }, { base64, b, at, N })
  console.log(`== ${what}: ${out}`)
})
for (const name of ['trim-colours.webm', 'one-a-second.webm']) test(`INCOMING ${name}`, async ({ page }) => {
  test.setTimeout(600_000)
  await page.goto('./')
  const base64 = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const out = await page.evaluate(async ({ base64, N }) => {
    const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const tally: Record<string, number> = {}
    for (let k = 0; k < N; k++) {
      let worst = 0; let at = 0
      await exportTimeline({ entries: [
        { id: 'a', clipId: 'c', name: 'a', url: '', kind: 'slate', color: '#0000ff', duration: 0.6, inPoint: 0, outPoint: 0.6 },
        { id: 'b', clipId: 'd', name: 'b', url, kind: 'video', duration: 5, inPoint: 2.4, outPoint: 2.95 },
      ], transitions: [{ beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.2 }] } as never, { sink: { frame: (c, t) => {
        const r = c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data[0]; if (r > worst) { worst = r; at = t } }, finish: () => Promise.resolve(new Blob()) } })
      const key = worst > 12 ? `red ${worst} at ${(at - 0.4).toFixed(2)} s in` : 'none'
      tally[key] = (tally[key] ?? 0) + 1
    }
    return tally
  }, { base64, N: N * 2 })
  console.log(`== incoming ${name}, frames with a trimmed-away picture: ${JSON.stringify(out)}`)
})
