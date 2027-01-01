import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
for (const file of ['zz-30', 'one-a-second']) for (const before of [1, 0.5, 0.25]) for (const long of [0.16, 0.8]) for (const factor of [4, 8]) {
  test(`short ${file} ${before} then ${factor}x for ${long}`, async ({ page, browserName }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    const video = (await readFile(join('e2e', 'fixtures', `${file}.webm`))).toString('base64')
    const out = await page.evaluate(async ({ video, before, long, factor }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const made: HTMLVideoElement[] = []
      const create = document.createElement.bind(document)
      document.createElement = ((tag: string, o?: ElementCreationOptions) => { const e = create(tag, o); if (tag === 'video') made.push(e as HTMLVideoElement); return e }) as typeof document.createElement
      const log: string[] = []
      let on = true
      const look = () => { if (!on) return; requestAnimationFrame(look); const v = made.find((e) => !e.paused); if (v) log.push(`${(performance.now() / 1000).toFixed(3)}:${v.currentTime.toFixed(3)}@${v.playbackRate}`) }
      look()
      const remaps = [
        ...(before === 1 ? [] : [{ id: 'b', entryId: 'g', kind: 'speed', start: 0.5, end: 0.7, factor: before }]),
        { id: 'f', entryId: 'g', kind: 'speed', start: 0.7, end: 0.7 + long, factor },
      ]
      const entries = [{ id: 'g', clipId: 'c', name: 'clip', url, kind: 'video', duration: 5, inPoint: 1, outPoint: 1 + 0.7 + long + 1 }]
      await exportTimeline({ entries, remaps } as unknown as Parameters<typeof exportTimeline>[0])
      on = false
      const t = (s: string) => Number(s.split(':')[0]); const c = (s: string) => Number(s.split(':')[1].split('@')[0]); const r = (s: string) => Number(s.split('@')[1])
      const up = log.findIndex((s) => r(s) === factor); const down = log.findIndex((s, i) => i > up && r(s) === 1)
      const after = log.slice(down)
      return { upFor: t(log[down]) - t(log[up]), left: c(log[down]), rest: t(after[after.length - 1]) - t(after[0]), near: log.slice(down - 2, down + 12) }
    }, { video, before, long, factor })
    console.log(`MEASURED ${browserName} ${file} ${before}x then ${factor}x for ${long} s: fast for ${out.upFor.toFixed(3)} (due ${(long / factor).toFixed(3)}), leaves it at ${out.left.toFixed(3)} (due ${(1.7 + long).toFixed(3)}), the last second takes ${out.rest.toFixed(3)} ${process.env.ZZ_LONG ? out.near.join(' ') : ''}`)
  })
}
