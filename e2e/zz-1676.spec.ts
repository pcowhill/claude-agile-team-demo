import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { tonesWav } from './previewSound'

// A probe for the review of #1676: the page is held up at a given draw of a
// video within a tick, in a transition. Not to be merged.
for (const busy of [300, 500]) for (const which of ['first', 'last', 'arrival'] as const) test(`held ${busy} at the ${which} draw in a transition`, async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const rows = await page.evaluate(async ({ video, wav, busy, which }) => {
    // eslint-disable-next-line
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const of = (b: string, type: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type }))
    const url = of(video, 'video/webm')
    const music = of(wav, 'audio/wav')
    const entries = [0, 1, 2, 3, 4].map((i) => ({ id: `${i}`, clipId: 'c', name: 'c', url, kind: 'video', duration: 10.5, inPoint: 0.5 + i, outPoint: 4.5 + i, muted: true }))
    const transitions = [0, 1, 2, 3].map((i) => ({ id: `t${i}`, beforeId: `${i}`, afterId: `${i + 1}`, type: 'crossfade', duration: 1.5 }))
    const state = { entries, transitions, audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: music, duration: 20, offset: 0, inPoint: 0, outPoint: 20 }] }
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    const sought: string[] = []
    const rows: string[] = []
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) { if (this.src === music && !this.paused) sought.push((v - d.get!.call(this)).toFixed(2)); d.set!.call(this, v) } })
    const { drawImage } = CanvasRenderingContext2D.prototype
    let due = 0
    let inTask: unknown[] = []
    let before: unknown[] = []
    CanvasRenderingContext2D.prototype.drawImage = function (...args: unknown[]) {
      if (args[0] instanceof HTMLVideoElement) {
        if (inTask.length === 0) setTimeout(() => { before = inTask; inTask = [] }, 0)
        const isIt = which === 'arrival' ? inTask.length === 0 && before.length > 0 && !before.includes(args[0]) : new Set(before).size === 2 && which === 'first' ? inTask.length === 0 : (new Set(before).size === 2 && inTask.length === before.length - 1)
        inTask.push(args[0])
        if (isIt && performance.now() > due) {
          const n = sought.length
          const a = performance.now()
          while (performance.now() - a < busy);
          due = performance.now() + 2000
          setTimeout(() => rows.push(`draw ${inTask.length + 0}/${before.length} sought ${sought.slice(n).join(',') || '-'}`), 700)
        }
      }
      return (drawImage as (...a: unknown[]) => void).apply(this, args)
    } as typeof drawImage
    await exportTimeline(state)
    await new Promise((r) => setTimeout(r, 800))
    return rows
  }, { video: (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64'), wav: tonesWav([440], 0.2, 20).toString('base64'), busy, which })
  for (const row of rows) console.log(`@@ ${browserName} ${busy} ${which}: ${row}`)
})
