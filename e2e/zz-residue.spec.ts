import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
test('RESIDUE same file, forward', async ({ page }) => {
  test.setTimeout(900_000)
  await page.goto('./')
  const base64 = (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64')
  const one = (await readFile(join('e2e', 'fixtures', 'one-a-second.webm'))).toString('base64')
  const out = await page.evaluate(async ({ base64, one }) => {
    const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
    const url = (data: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const a = url(base64); const o = url(one)
    const run = async (second: string, at: number, n: number) => {
      const tally: Record<string, number> = {}; const gaps: number[] = []
      let left = n
      await Promise.all([0, 1, 2].map(async () => { while (left-- > 0) {
        let last = 0
        // Red to 1.98 s; green, trimmed away, from 2 s.
        await exportTimeline({ entries: [
          { id: 'a', clipId: 'c', name: 'a', url: a, kind: 'video', duration: 6, inPoint: 1.68, outPoint: 1.98 },
          { id: 'b', clipId: 'd', name: 'b', url: second, kind: 'video', duration: 6, inPoint: at, outPoint: at + 0.1 },
        ], transitions: [], zooms: [], texts: [] } as never, { sink: { frame: (c, t) => { const now = performance.now(); if (Math.abs(t - 0.3) < 1e-9) {
          const [r, g, b] = c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data
          const colour = r + g + b < 30 ? 'black' : r > 100 ? 'red' : g > 60 ? 'green' : 'blue'
          tally[colour] = (tally[colour] ?? 0) + 1; gaps.push(now - last) } last = now }, finish: () => Promise.resolve(new Blob()) } })
      } }))
      gaps.sort((x, y) => x - y)
      return `${JSON.stringify(tally)} gap p50/max ${gaps[gaps.length >> 1].toFixed(1)}/${gaps.at(-1)!.toFixed(1)} ms`
    }
    return [`same file to 4.5 s (blue): ${await run(a, 4.5, 900)}`, `other file, 0.5 s into a first picture of 1 s (red): ${await run(o, 0.5, 150)}`]
  }, { base64, one })
  console.log(out.map((l) => `== ${l}`).join('\n'))
})
