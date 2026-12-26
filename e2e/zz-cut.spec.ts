import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
test('CUT', async ({ page }) => {
  test.setTimeout(1_800_000)
  await page.goto('./')
  const b64 = async (f: string) => (await readFile(join('e2e', 'fixtures', f))).toString('base64')
  const out = await page.evaluate(async ({ colours, one, N }) => {
    const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
    const url = (data: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const a = url(colours); const o = url(one)
    const run = async (first: string, from: number, to: number, second: string, at: number, n: number) => {
      const tally: Record<string, number> = {}; const gaps: number[] = []
      let left = n; const odd: string[] = []
      await Promise.all([0, 1, 2].map(async () => { while (left-- > 0) {
        let last = 0
        const cut = to - from
        let seen = false
        const frames: string[] = []
        await exportTimeline({ entries: [
          { id: 'a', clipId: 'c', name: 'a', url: first, kind: 'video', duration: 6, inPoint: from, outPoint: to },
          { id: 'b', clipId: 'd', name: 'b', url: second, kind: 'video', duration: 6, inPoint: at, outPoint: at + 0.1, redactions: [{ id: 'r', left: 0, top: 0, width: 0.2, height: 0.2, start: 0, end: 6, style: 'solid', color: '#ffffff' }] },
        ], transitions: [], zooms: [], texts: [] } as never, { sink: { frame: (c, t) => { const now = performance.now()
          const [R, G, B] = c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data
          frames.push(`${t.toFixed(4)}${R + G + B < 30 ? 'K' : R > 100 ? 'r' : G > 60 ? 'g' : 'b'}+${Math.round(now - last)}`)
          if (!seen && c.getContext('2d')!.getImageData(c.width * 0.1, c.height * 0.1, 1, 1).data[1] > 200) {
          seen = true
          const [r, g, b] = c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data
          const colour = r + g + b < 30 ? 'black' : r > 100 ? 'red' : g > 60 ? 'green' : 'blue'
          tally[colour] = (tally[colour] ?? 0) + 1; gaps.push(now - last) } last = now }, finish: () => Promise.resolve(new Blob()) } })
        const ix = frames.findIndex((f) => parseFloat(f) >= cut - 1e-9)
        const around = frames.slice(Math.max(0, ix - 1), ix + 3)
        if (new Set(around.slice(1).map((f) => f[6])).size > 1) odd.push(around.join(' '))
      } }))
      gaps.sort((x, y) => x - y)
      return `${JSON.stringify(tally)} gap p50/p95/max ${gaps[gaps.length >> 1].toFixed(1)}/${gaps[Math.floor(gaps.length * 0.95)].toFixed(1)}/${gaps.at(-1)!.toFixed(1)} ms ${odd.join(' ; ')}`
    }
    const res = [
      `A same file on to 4.5 s, 30/s (blue): ${await run(a, 1.68, 1.98, a, 4.5, N)}`,
      `B other file, 0.5 s into first picture of 1 s (red): ${await run(a, 4.5, 4.8, o, 0.5, N)}`,
      `B2 other file, 2.5 s: ${await run(a, 4.5, 4.8, o, 2.5, N)}`,
      `C same file, same standing picture 1.2-1.5 -> 1.7: ${await run(o, 1.2, 1.5, o, 1.7, N)}`,
      `D same file, standing pictures 1.2-1.5 -> 3.4: ${await run(o, 1.2, 1.5, o, 3.4, N)}`,
      `E split 1.0-1.3 -> 1.3, 30/s (red): ${await run(a, 1, 1.3, a, 1.3, N)}`,
      `F back 4.5-4.8 -> 1, 30/s (red): ${await run(a, 4.5, 4.8, a, 1, N)}`,
    ]
    const pics = (window as unknown as { PICS?: string[] }).PICS ?? []
    const count: Record<string, number> = {}
    for (const p of pics) { const q = p.replace(/n=\d+/, (m) => (m === 'n=1' ? m : m === 'n=15' ? m : 'n=few')).replace(/^\S+ /, ''); count[q] = (count[q] ?? 0) + 1 }
    return [...res, ...Object.entries(count).sort((x, y) => y[1] - x[1]).map(([k, v]) => `PIC ${v} ${k}`)]
  }, { colours: await b64('trim-colours.webm'), one: await b64('one-a-second.webm'), N: Number(process.env.N ?? 150) })
  console.log(out.map((l) => `== ${l}`).join('\n'))
})
