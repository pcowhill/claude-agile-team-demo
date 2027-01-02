import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { holdSeeks, recordedFor } from './holdSeeks'
// A probe for the review of #1677: overlays without sound, in exports that wait for a clip. Not to be merged.
for (const kind of ['transition', 'split', 'stills', 'redacted', 'paused', 'late']) test(`probe ${kind}`, async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const handle = await page.evaluateHandle(() => import(new URL('src/lib/exportVideo.ts', document.baseURI).href))
  await holdSeeks(page, 2500, 'the recording')
  const out = await page.evaluate(async ({ silent, kind, module }) => {
    const { exportTimeline } = module as any
    const of = () => URL.createObjectURL(new Blob([Uint8Array.from(atob(silent), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const url = of()
    const clip = (id: string, inPoint: number, s: number) => ({ id, clipId: 'c', name: id, url, kind: 'video', duration: 9.7, inPoint, outPoint: inPoint + s, muted: true })
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; c.getContext('2d')!.fillRect(0, 0, 320, 180)
    const still = (id: string, s: number) => ({ id, clipId: id, name: id, url: c.toDataURL(), kind: 'image', duration: s, inPoint: 0, outPoint: s })
    const over = (id: string, offset: number, inPoint: number, s: number, more = {}) => ({ id, clipId: id, name: id, url: of(), duration: 9.7, offset, inPoint, outPoint: inPoint + s, x: 0, y: 0, width: 0.3, height: 0.3, ...more })
    const cut = [clip('a', 0, 1.9), clip('b', 5, 3)]
    const state: any = ({
      transition: { entries: cut, transitions: [{ id: 't', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.5 }], videoOverlays: [over('o', 0, 1, 4)] },
      split: { entries: cut, videoOverlays: [over('o', 0, 1, 1.9), over('p', 1.9, 2.9, 2.5)] },
      stills: { entries: [still('s', 1), clip('a', 4, 1), still('u', 1)], videoOverlays: [over('o', 0, 1, 2.8)] },
      redacted: { entries: cut, videoOverlays: [over('o', 0, 1, 4.5, { redactions: [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start: 2.2, end: 3, style: 'solid', color: '#000000' }] })] },
      paused: { entries: cut, videoOverlays: [over('o', 0, 1, 3.5, { remaps: [{ id: 'p', kind: 'pause', at: 1.5, hold: 1 }] })] },
      late: { entries: cut, videoOverlays: [over('o', 2.5, 1, 2)] },
    } as any)[kind]
    const t0 = performance.now()
    const at: Record<string, number[]> = {}
    const seeks: string[] = []
    const ids = new Map<string, string>(state.videoOverlays.map((o: any) => [o.url, o.id]))
    const nameOf = (e: HTMLMediaElement) => e instanceof HTMLVideoElement ? ids.get(e.src) : undefined
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () {
      const n = nameOf(this)
      if (n !== undefined && !(n in at)) { at[n] = []; const timer = setInterval(() => (this.src === '' ? clearInterval(timer) : at[n].push(this.currentTime)), 20) }
      return play.call(this)
    }
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v: number) {
      const n = nameOf(this)
      if (n !== undefined && Object.keys(at).length > 0) seeks.push(`${n}${this.paused ? '(stands)' : ''}@${((performance.now() - t0) / 1000).toFixed(1)}:${this.currentTime.toFixed(2)}>${v.toFixed(2)}`)
      d.set!.call(this, v)
    } })
    await exportTimeline(state)
    return Object.entries(at).map(([n, a]) => `${n} ${a[0]?.toFixed(2)}..${Math.max(...a).toFixed(2)} step ${Math.max(...a.slice(1).map((x, i) => x - a[i])).toFixed(2)}`).join('; ') + ` | ${seeks.join(' ') || 'no seeks'}`
  }, { silent: (await readFile(join('e2e', 'fixtures', 'joins-silent.webm'))).toString('base64'), kind, module: handle })
  console.log(`@@ ${browserName} ${kind}: recorded ${(await recordedFor(page)).toFixed(2)} ${out}`)
})
