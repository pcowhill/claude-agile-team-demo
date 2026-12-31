import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

for (const ms of [0, 200, 1200]) for (const speed of [false, true]) {
  test(`probe ${ms} ${speed}`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    if (ms > 0) await holdSeeks(page, ms)
    const out = await page.evaluate(async ({ video, speed }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const { totalDuration } = (await import(/* @vite-ignore */ new URL('src/lib/timeline.ts', document.baseURI).href)) as typeof import('../src/lib/timeline')
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      const clip = (id: string, inPoint: number, outPoint: number, redacted = false) => ({
        id, clipId: 'c', name: 'clip', url, kind: 'video', duration: 10.5, inPoint, outPoint,
        ...(redacted ? { redactions: [{ id: `r${id}`, left: 0, top: 0, width: 1, height: 1, start: inPoint, end: outPoint, style: 'solid', color: '#0000ff' }] } : {}),
      })
      const slate = (id: string) => ({ id, clipId: id, name: 's', url: '', kind: 'slate', color: '#808080', duration: 1, inPoint: 0, outPoint: 1 })
      const timeline = {
        entries: [clip('0', 0.8, 1.8, true), slate('1'), clip('2', 7.1, 9.1), clip('3', 2.6, 3.8, true), clip('4', 4.6, 6.2), clip('5', 0.8, 1.8), clip('6', 7.1, 8.1, true), slate('7'), clip('8', 4.6, 5.6)],
        remaps: [
          { id: 'p', entryId: '2', kind: 'pause', at: 0, hold: 0.5 },
          ...(speed ? [{ id: 's', entryId: '4', kind: 'speed', start: 0, end: 0.8, factor: 2 }] : []),
        ],
        transitions: [{ id: 't', beforeId: '4', afterId: '5', type: 'crossfade', duration: 0.4 }],
      } as unknown as Parameters<typeof exportTimeline>[0]
      const total = totalDuration(timeline)
      let canvas: HTMLCanvasElement | null = null
      const { captureStream } = HTMLCanvasElement.prototype
      HTMLCanvasElement.prototype.captureStream = function (rate) { canvas = this; return captureStream.call(this, rate) }
      const probe = document.createElement('canvas'); probe.width = probe.height = 1
      const context = probe.getContext('2d', { willReadFrequently: true })!
      const seen: number[][] = []
      const began: number[] = []
      const { play } = HTMLMediaElement.prototype
      HTMLMediaElement.prototype.play = function () { if (this instanceof HTMLVideoElement && this.paused) began.push(+this.currentTime.toFixed(2)); return play.call(this) }
      let on = true
      const look = () => {
        if (!on) return
        if (canvas) { context.drawImage(canvas, canvas.width / 2, canvas.height / 2, 1, 1, 0, 0, 1, 1); const d = context.getImageData(0, 0, 1, 1).data; seen.push([performance.now(), d[0], d[1], d[2]]) }
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
      const file = await exportTimeline(timeline)
      on = false
      return { total, seen, began, size: file.size }
    }, { video: (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64'), speed })
    // Runs of colours, in the order shown.
    const name = ([, r, g, b]: number[]) => b > 200 && g < 60 ? 'BLUE' : r > 100 && b > 100 ? 'grey' : r > 12 ? `RED${r}` : b > 12 ? `b${b}` : `g${Math.round(g / 60) * 60}`
    const runs: { name: string; from: number; to: number }[] = []
    for (const s of out.seen) { const n = name(s); const last = runs.at(-1); if (last?.name === n) last.to = s[0]; else runs.push({ name: n, from: s[0], to: s[0] }) }
    const said = runs.map((r) => `${r.name}:${((r.to - r.from) / 1000).toFixed(2)}`).join(' ')
    console.log(`PROBE ${ms} ${speed} total ${out.total.toFixed(2)} ${said} | plays ${out.began.join(' ')}`)
    expect(runs.map((r) => r.name).filter((n) => n !== 'g0' || false).join(' ')).toMatch(/^BLUE grey g240 BLUE g180 (g120 )?g60 BLUE grey g180$/)
  })
}
