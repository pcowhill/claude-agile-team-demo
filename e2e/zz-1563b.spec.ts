import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { tonesWav } from './previewSound'

// A measurement for #1563, not to be merged: a page that is held up, and what the clocks say right after.
for (const busy of [150, 300, 450, 800]) for (const how of ['draw'] as const) test(`held up ${busy} ${how}`, async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const rows = await page.evaluate(async ({ video, wav, busy, how }) => {
    // eslint-disable-next-line
    const { exportTimeline } = (await import(new URL('src/lib/exportVideo.ts', document.baseURI).href)) as any
    const of = (b: string, type: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type }))
    const url = of(video, 'video/webm')
    const music = of(wav, 'audio/wav')
    const entries = [{ id: 'e', clipId: 'c', name: 'c', url, kind: 'video', duration: 10.5, inPoint: 0.5, outPoint: 9.5, muted: true }]
    const state = { entries, audioTracks: [{ id: 'm', clipId: 'm', name: 'm', url: music, duration: 20, offset: 0, inPoint: 0, outPoint: 20 }] }
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    let track: HTMLMediaElement | undefined
    let clip: HTMLVideoElement | undefined
    let context: AudioContext | undefined
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () { if (this.src === music) track = this; else if (this instanceof HTMLVideoElement) clip = this; return play.call(this) }
    const { createMediaElementSource } = AudioContext.prototype
    AudioContext.prototype.createMediaElementSource = function (e) { context = this; return createMediaElementSource.call(this, e) }
    const rows: string[] = []
    const sought: number[] = []
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) { if (this === track && !this.paused) sought.push(Math.round(1000 * (v - d.get!.call(this)))); d.set!.call(this, v) } })
    const read = () => [performance.now(), d.get!.call(clip!), d.get!.call(track!), context!.currentTime, clip!.readyState, track!.readyState]
    const done = exportTimeline(state)
    let over = false
    void done.then(() => (over = true))
    while (track === undefined || clip === undefined || context === undefined) await new Promise((r) => setTimeout(r, 20))
    const { drawImage } = CanvasRenderingContext2D.prototype
    let due = performance.now() + 1000
    CanvasRenderingContext2D.prototype.drawImage = function (...args: unknown[]) {
      if (performance.now() > due && args[0] === clip) {
        const before = sought.length
        const a = performance.now()
        while (performance.now() - a < busy) { /* busy */ }
        due = performance.now() + 1000
        setTimeout(() => rows.push(`sought ${sought.slice(before).join(',') || '-'}`), 500)
      }
      return (drawImage as (...a: unknown[]) => void).apply(this, args)
    } as typeof drawImage
    void read
    void over
    await done
    return rows
  }, { video: (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64'), wav: tonesWav([440], 0.2, 20).toString('base64'), busy, how })
  for (const row of rows) console.log(`@@ ${browserName} ${busy}: ${row}`)
})
