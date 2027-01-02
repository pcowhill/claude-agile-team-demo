import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'
// A measurement for #1644, not to be merged: for how long the end of the file is heard, alone and with its next pass after it.
for (const kind of ['crossfade', 'cut', 'within'] as const) for (const followed of [false, true]) for (const as of ['tracks', 'overlays'] as const)
  test(`tail ${as} ${kind} ${followed ? 'followed' : 'alone'}`, async ({ page, browserName }) => {
    await page.goto('./')
    await holdSeeks(page, kind === 'crossfade' ? 150 : 650)
    const r = await page.evaluate(async ({ tone, silent, kind, followed, as }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const urlOf = (b: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      const clip = { clipId: 's', name: 's', url: urlOf(silent), kind: 'video', duration: 9.7 }
      const track = { clipId: 't', name: 't', url: urlOf(tone), duration: 5.008, ...(as === 'overlays' ? { kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 } : {}) }
      const pass = kind === 'within' ? 0.45 : 1.108
      const entries = [{ ...clip, id: 'a', inPoint: 0.8, outPoint: kind === 'crossfade' ? 1.7 : 1.3 }, { ...clip, id: 'b', inPoint: 5, outPoint: 7 }]
      const layers = [{ ...track, id: 't0', offset: 0.1, inPoint: 5.008 - pass, outPoint: 5.008 }, ...(followed ? [{ ...track, id: 't1', offset: 0.1 + pass, inPoint: 0.5, outPoint: 1.2 }] : [])]
      const file = await exportTimeline({
        entries, transitions: kind === 'crossfade' ? [{ id: 'x', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.3 }] : [],
        ...(as === 'tracks' ? { audioTracks: layers } : { videoOverlays: layers }),
      } as unknown as Parameters<typeof exportTimeline>[0])
      const ctx = new AudioContext({ sampleRate: 48000 })
      const s = (await ctx.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      const of = (hz: number) => { const out: number[] = []; for (let at = 0; at + 480 <= s.length; at += 240) { let a = 0, b = 0; for (let n = 0; n < 480; n++) { const p = (2 * Math.PI * hz * n) / 48000; a += s[at + n] * Math.cos(p); b += s[at + n] * Math.sin(p) } out.push((2 * Math.hypot(a, b)) / 480 / 0.3) } return out }
      return { end: of(2600), next: of(500) }
    }, { tone: (await readFile('e2e/fixtures/tone-changes.webm')).toString('base64'), silent: (await readFile('e2e/fixtures/joins-silent.webm')).toString('base64'), kind, followed, as })
    const secs = (l: number[]) => l.filter((x) => x > 0.4).length * 0.005
    const last = r.end.findLastIndex((x) => x > 0.4), first = r.next.findIndex((x) => x > 0.4)
    console.log(`TAIL ${browserName} ${test.info().title} | end heard ${secs(r.end).toFixed(3)} | gap ${first < 0 ? '-' : ((first - last) * 0.005).toFixed(3)}`)
  })
