import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

const N = Number(process.env.FF_N ?? 100)
const AT_ONCE = Number(process.env.FF_AT_ONCE ?? 1)
const SOURCES = [
  { what: 'green at 30 a second, from 2.5 s', name: 'trim-colours.webm', from: 2.5, region: null },
  { what: 'green at 30 a second, from 0 s (red)', name: 'trim-colours.webm', from: 0, region: null },
  { what: 'one a second, from 2.4 s', name: 'one-a-second.webm', from: 2.4, region: null },
  { what: 'one a second, from 2.4 s, covered in blue', name: 'one-a-second.webm', from: 2.4, region: [2, 2.2] },
] as const
for (const { what, name, from, region } of SOURCES) for (const busy of [false, true]) {
  test(`FIRST ${what}${busy ? ', busy' : ''}`, async ({ page }) => {
    test.setTimeout(600_000)
    await page.goto('./')
    const base64 = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const out = await page.evaluate(async ({ base64, name, from, region, busy, N, AT_ONCE }) => {
      const load = async <T>(path: string) => (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
      const { exportTimeline } = await load<typeof import('../src/lib/exportVideo')>('src/lib/exportVideo.ts')
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      if (busy) setInterval(() => { const t = performance.now(); while (performance.now() - t < 40); }, 80)
      const tally: Record<string, number> = {}
      const odd: string[] = []
      const cues: number[] = []
      const one = async () => {
        let first: string | null = null
        let log: string[] = []
        const t0 = performance.now()
        const at = () => (performance.now() - t0).toFixed(1)
        let video: HTMLVideoElement
        let seekAt = 0
        const said = () => { try { const f = new VideoFrame(video); const t = f.timestamp; f.close(); return String((t ?? -1) / 1e6) } catch { return 'none' } }
        const canvases: string[] = []
        await exportTimeline({
          entries: [{ id: 'a', clipId: 'c', name, url, kind: 'video', duration: 5, inPoint: from, outPoint: from + 0.5,
            ...(region === null ? {} : { redactions: [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start: region[0], end: region[1], style: 'solid' as const, color: '#0000ff' }] }) }],
        } as never, {
          range: { start: 0, end: 0.1 },
          createVideo: () => {
            video = document.createElement('video')
            for (const e of ['loadeddata', 'seeking', 'seeked']) video.addEventListener(e, () => { if (e === 'seeking') seekAt = performance.now(); log.push(`${at()} ${e} said ${said()}`) })
            const on = (_: number, m: { mediaTime: number }) => { log.push(`${at()} rvfc ${m.mediaTime.toFixed(3)}`); video.requestVideoFrameCallback(on) }
            video.requestVideoFrameCallback(on)
            return video
          },
          sink: {
            frame: (canvas) => {
              const [r, g, b] = canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data
              const colour = r + g + b < 30 ? 'black' : r > 100 ? 'red' : g > 60 ? 'green' : b > 100 ? 'blue' : `${r},${g},${b}`
              canvases.push(colour)
              if (first === null) { first = colour; cues.push(performance.now() - seekAt); log.push(`${at()} DRAW ${colour} said ${said()} paused ${video.paused} seeking ${video.seeking} rs ${video.readyState}`) }
            },
            finish: () => Promise.resolve(new Blob()),
          },
        })
        tally[first!] = (tally[first!] ?? 0) + 1
        ;(window as never as { odd: unknown }).odd = odd
        const key = `${first}`
        if (tally[key] <= 2) odd.push(`${key} [${canvases.join(' ')}]: ${log.slice(0, 9).join(' | ')}`)
      }
      let left = N
      await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (left-- > 0) await one() }))
      cues.sort((a, b) => a - b)
      return { tally, odd, cue: [cues[N >> 1], cues[Math.floor(N * 0.95)], cues[N - 1]].map((x) => x.toFixed(1)) }
    }, { base64, name, from, region: region as [number, number] | null, busy, N, AT_ONCE })
    console.log(`== ${what}${busy ? ', busy' : ''}: ${JSON.stringify(out.tally)} seek-to-draw ms p50/p95/max ${out.cue.join('/')}\n   ${out.odd.join('\n   ')}`)
    expect(1).toBe(1)
  })
}
