import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/** #1636: what is heard where one track of music goes on in the next, as after a split or in Repeat, and the first is ahead of the video. Not to be merged. */
for (const kind of ['overlays', 'fast', 'slow', 'both'] as const) for (const [ms, join_] of [[0, 'cut'], [150, 'crossfade'], [650, 'cut']] as const) for (const split of kind === 'overlays' ? ['whole', '0.45', '0.6', '0.8', '1.1', 'short'] : ['0.45', '0.8', '1.1']) {
  test(`split ${kind} ${join_} ${ms} ${split}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    const said: string[] = []
    page.on('console', (m) => { if (m.text().startsWith('T1642')) said.push(m.text()) })
    await page.addInitScript(() => {
      const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time, set(this: HTMLMediaElement, value: number) {
        console.log(`T1642 SEEK ${this.tagName} ${time.get!.call(this).toFixed(3)}->${value.toFixed(3)} t=${performance.now().toFixed(0)} ${this.src.slice(-4)}`)
        time.set!.call(this, value)
      } })
    })
    await page.goto('./')
    if (ms > 0) await holdSeeks(page, ms)
    const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const r = await page.evaluate(async ({ tone, silent, join_, split, kind }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const urlOf = (base64: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const toneUrl = urlOf(tone), silentUrl = urlOf(silent)
      const quiet = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 's', name: 's', url: silentUrl, kind: 'video', duration: 9.7, inPoint, outPoint })
      // One steady tone of 2600 Hz for 1.9 s, whole, or split 1.1 s into it.
      const music = { id: 'm', clipId: 't', name: 't', url: toneUrl, duration: 5.008, offset: 0.1, inPoint: 2.5, outPoint: 4.4 }
      // Split once, or in pieces of 0.19 s.
      const at = split === 'whole' ? [] : split === 'short' ? Array.from({ length: 9 }, (_, n) => 0.19 * (n + 1)) : [Number(split)]
      const ends = [0, ...at, 1.9]
      const parts = ends.slice(1).map((end, n) => ({ ...music, id: `m${n}`, offset: 0.1 + ends[n], inPoint: 2.5 + ends[n], outPoint: 2.5 + end }))
      // Speed segments: on the second, or on both.
      const factor = kind === 'slow' ? 0.5 : 2
      const timed = kind === 'overlays' ? parts : parts.map((part, n) => n === 0 && kind !== 'both' ? part : {
        ...part, ...(n === 0 ? { outPoint: part.inPoint + (part.outPoint - part.inPoint) * 1 } : {}),
      })
      const long = (part: { inPoint: number; outPoint: number }) => part.outPoint - part.inPoint
      const sped = timed.map((part, n) => {
        if (kind === 'overlays' || (n === 0 && kind !== 'both')) return part
        // As long in the video as in the file before, so from as much more or less of it. The tone is from 2 s to 5.
        const source = long(part) * factor
        const inPoint = n === 0 ? 2.1 : kind === 'slow' ? part.inPoint : Math.min(part.inPoint, 4.95 - source)
        return { ...part, inPoint, outPoint: inPoint + source, remaps: [{ id: 'r', kind: 'speed', start: 0, end: source, factor }] }
      })
      const made = {
        entries: [quiet('a', 0.8, join_ === 'cut' ? 1.3 : 1.7), quiet('c', 5, 7)],
        transitions: join_ === 'cut' ? [] : [{ id: 'x', beforeId: 'a', afterId: 'c', type: 'crossfade', duration: 0.3 }],
        audioTracks: [],
        videoOverlays: sped.map((part) => ({ ...part, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 })),
      }
      const file = await exportTimeline(made as unknown as Parameters<typeof exportTimeline>[0])
      const audio = new AudioContext({ sampleRate: 48000 })
      const data = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      const levels: number[] = []
      for (let at = 0; at + 480 <= data.length; at += 480) {
        let sum = 0
        for (let n = at; n < at + 480; n++) sum += data[n] * data[n]
        levels.push(Math.sqrt((2 * sum) / 480) / 0.3)
      }
      return levels
    }, { tone: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm'), join_, split, kind })
    // Each hole in the sound: where it is and how long, in seconds.
    const first = r.findIndex((level) => level > 0.5), last = r.findLastIndex((level) => level > 0.5)
    const holes: string[] = []
    for (let n = first; n < last; n++) if (r[n] < 0.3) { const from = n; while (r[n] < 0.3) n++; holes.push(`${(from / 100).toFixed(2)}+${((n - from) / 100).toFixed(2)}`) }
    console.log(`S ${info.project.name} ${kind} ${join_} ${ms} ${split} heard ${(r.filter((level) => level > 0.5).length / 100).toFixed(2)} holes ${holes.join(' ') || '-'}`)
    if (holes.some((hole) => Number(hole.split('+')[1]) > 0.05) || (split !== 'short' && r.filter((level) => level > 0.5).length < 175)) console.log(`LEVELS ${r.map((level) => (level > 0.5 ? '#' : '.')).join('')}`), console.log(`TR ${info.title} ${holes.join(' ')}\n${said.join('\n')}`)
    expect(r.length).toBeGreaterThan(0)
  })
}
