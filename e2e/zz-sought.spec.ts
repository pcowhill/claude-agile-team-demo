import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/** How often an overlay with a speed segment is sought while it plays, where it is ahead of the video as the segment ends. Not to be merged. */
for (const ms of [0, 50, 150]) for (const join_ of ['cut', 'crossfade'] as const) for (const factor of [2, 4, 8]) {
  test(`sought ${join_} ${factor}x ${ms}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    await page.goto('./')
    if (ms > 0) await holdSeeks(page, ms)
    const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const r = await page.evaluate(async ({ tone, silent, factor, join_ }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const toneUrl = urlOf(tone), silentUrl = urlOf(silent)
      const quiet = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 's', name: 's', url: silentUrl, kind: 'video', duration: 9.7, inPoint, outPoint })
      // 1x for 0.4 s, `factor` for 0.5 s of the video, and 1x for 0.8 s. The clips change at 0.7 s, within the segment.
      const over = { id: 'm', clipId: 't', name: 't', url: toneUrl, kind: 'video', duration: 5.008, offset: 0.1, inPoint: 0, outPoint: 0.7 + 0.5 * factor > 5 ? 5.008 : 0.7 + 0.5 * factor, x: 0.5, y: 0.5, width: 0.4, height: 0.4, remaps: [{ id: 'r', kind: 'speed', start: 0.3, end: 0.3 + 0.5 * factor, factor }] }
      const made = { entries: [quiet('a', 0.8, 1.5), quiet('c', 5, 7.5)], transitions: join_ === 'cut' ? [] : [{ id: 'x', beforeId: 'a', afterId: 'c', type: 'crossfade', duration: 0.3 }], videoOverlays: [over] }
      const proto = HTMLMediaElement.prototype
      const time = Object.getOwnPropertyDescriptor(proto, 'currentTime')!
      const seeks: string[] = []
      const t0 = { at: 0 }
      const start = MediaRecorder.prototype.start
      MediaRecorder.prototype.start = function (...args) { t0.at = performance.now(); return start.apply(this, args) }
      Object.defineProperty(proto, 'currentTime', { ...time, set(value: number) {
        if (t0.at > 0 && this.src === toneUrl && !this.paused) seeks.push(`${this.tagName[0]} at ${((performance.now() - t0.at) / 1000).toFixed(2)} from ${time.get!.call(this).toFixed(2)} to ${value.toFixed(2)}`)
        time.set!.call(this, value)
      } })
      const file = await exportTimeline(made as unknown as Parameters<typeof exportTimeline>[0])
      const audio = new AudioContext({ sampleRate: 48000 })
      const data = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      let quietFor = 0, most = 0, heard = false, run = 0
      for (let at = 0; at + 480 <= data.length; at += 480) {
        let sum = 0
        for (let n = at; n < at + 480; n++) sum += data[n] * data[n]
        if (Math.sqrt((2 * sum) / 480) > 0.03) { if (heard) most = Math.max(most, run); heard = true; run = 0 } else run++
        quietFor = most
      }
      return { seeks, gap: quietFor / 100 }
    }, { tone: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm'), factor, join_ })
    console.log(`Q ${info.project.name} ${join_} ${factor}x ${ms} seeks ${r.seeks.length} gap ${r.gap.toFixed(2)} | ${r.seeks.join('; ')}`)
    expect(r).toBeTruthy()
  })
}
