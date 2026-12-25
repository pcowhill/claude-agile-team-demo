import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
for (const [name, rate] of [['trim-colours.webm', 1], ['trim-colours.webm', 4], ['one-a-second.webm', 1], ['one-a-second.webm', 8]] as const) test(`LAG ${name} ${rate}`, async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto('./')
  const base64 = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const out = await page.evaluate(async ({ base64, rate, name }) => {
    const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const long: string[] = []; const all: number[] = []
    for (let k = 0; k < 6; k++) {
      let video: HTMLVideoElement; const path: string[] = []; let worst = 0; let at = 0
      await exportTimeline({ entries: [{ id: 'a', clipId: 'c', name: 'a', url, kind: 'video', duration: 6, inPoint: 1.2, outPoint: 4.8 }], transitions: [], zooms: [], texts: [],
        remaps: rate === 1 ? [] : [{ id: 's', entryId: 'a', kind: 'speed', start: 1, end: 3.6, factor: rate }] } as never, {
        createVideo: () => (video = document.createElement('video')),
        sink: { frame: (_c, t) => { const f = new VideoFrame(video); const s = f.timestamp! / 1e6; f.close(); const step = name.startsWith('one') ? Math.floor(video.currentTime) : video.currentTime
          const lag = (step - s) / video.playbackRate; path.push(`${t.toFixed(2)}:${s.toFixed(2)}`); if (lag > worst) { worst = lag; at = t } }, finish: () => Promise.resolve(new Blob()) } })
      all.push(worst); long.push(`${(worst * 1000).toFixed(0)} ms at ${at.toFixed(2)} s`)
    }
    return long.join(', ')
  }, { base64, rate, name })
  console.log(`== ${name} at ${rate}×, most the picture was behind (output ms): ${out}`)
})
