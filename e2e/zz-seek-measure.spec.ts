import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
// [file, from, to, colour before, colour after]; the same colour where it is the same picture
const CASES = [
  ['trim-colours.webm', 2.5, 4.5, 'green', 'blue'], ['trim-colours.webm', 2.5, 1.2, 'green', 'red'], ['trim-colours.webm', 2.5, 2.505, 'green', 'green'],
  ['one-a-second.webm', 2.4, 3.6, 'green', 'blue'], ['one-a-second.webm', 2.4, 1.3, 'green', 'red'], ['one-a-second.webm', 2.4, 2.7, 'green', 'green'],
] as const
for (const mode of ['fresh', 'paused', 'played'] as const) for (const busy of [false, true]) test(`SEEK ${mode}${busy ? ' busy' : ''}`, async ({ page }) => {
  test.setTimeout(500_000)
  await page.goto('./')
  if (busy) await page.evaluate(() => { setInterval(() => { const t = performance.now(); while (performance.now() - t < 40); }, 80) })
  const lines: string[] = []
  for (const [name, a, b, old, now] of CASES) {
    const base64 = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    const out = await page.evaluate(async ({ base64, a, b, mode }) => {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      const tally: Record<string, number> = {}
      const waits: number[] = []
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
      const event = (v: HTMLVideoElement, e: string) => new Promise((r) => v.addEventListener(e, r, { once: true }))
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 4
      const c = canvas.getContext('2d', { willReadFrequently: true })!
      for (let k = 0; k < 40; k++) {
        const video = document.createElement('video'); video.muted = true; video.preload = 'auto'
        const colour = () => { c.clearRect(0, 0, 4, 4); c.drawImage(video, 0, 0, 4, 4); const [r, g, b, al] = c.getImageData(1, 1, 1, 1).data; return al === 0 ? 'nothing' : r > 100 ? 'red' : g > 60 ? 'green' : b > 100 ? 'blue' : 'black' }
        const log: string[] = []
        let t0 = Infinity; let tSeeked = 0; let settled = false
        const on = (_: number, m: { mediaTime: number; presentationTime: number }) => {
          if (t0 !== Infinity) {
            const late = m.presentationTime >= t0
            log.push(`cb ${late ? 'since' : 'BEFORE'} ${Math.abs(m.mediaTime - b) < 0.05 || (m.mediaTime <= b && b - m.mediaTime < 1 && (m.mediaTime > a || b < a)) ? 'sought' : 'other'} ${colour()}`)
            if (late && !settled) { settled = true; if (tSeeked) waits.push(performance.now() - tSeeked); else waits.push(0) }
          }
          video.requestVideoFrameCallback(on)
        }
        video.requestVideoFrameCallback(on)
        const loaded = event(video, 'loadeddata'); video.src = url; await loaded
        if (mode !== 'fresh') { const s = event(video, 'seeked'); video.currentTime = a; await s; await sleep(60) }
        if (mode === 'played') { await video.play(); await sleep(60); video.pause() }
        const s = event(video, 'seeked')
        t0 = performance.now(); video.currentTime = b
        await s; tSeeked = performance.now()
        log.push(`SEEKED ${colour()}`)
        await sleep(200)
        const key = log.join(', ')
        tally[key] = (tally[key] ?? 0) + 1
        if (!settled) tally['NEVER SETTLED'] = (tally['NEVER SETTLED'] ?? 0) + 1
        video.removeAttribute('src'); video.load()
      }
      waits.sort((x, y) => x - y)
      return { tally, waits: [waits[waits.length >> 1], waits.at(-1)].map((x) => x?.toFixed(1)).join('/') }
    }, { base64, a, b, mode })
    lines.push(`== ${mode}${busy ? ' busy' : ''} ${name} ${mode === 'fresh' ? 0 : a} to ${b} (${mode === 'fresh' ? 'red' : old} to ${now}); callback after seeked p50/max ${out.waits} ms`)
    for (const [k, n] of Object.entries(out.tally).sort((x, y) => y[1] - x[1])) lines.push(`   ${n}x ${k}`)
  }
  console.log(lines.join('\n'))
})
