import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'
const M = process.env.MEDIA ?? 'e2e/fixtures/zz'
for (const [file, tag] of [['../tone-changes.webm'], ['../tone-changes.webm', 'video']] as [string, string?][]) {
  test(`ended ${file} ${tag ?? 'audio'}`, async ({ page }) => {
    await page.goto('./')
    const path = file.startsWith('..') ? `e2e/fixtures/${file.slice(3)}` : `${M}/${file}`
    const out = await page.evaluate(async ({ b64, tag }) => {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]))
      const ctx = new AudioContext(); await ctx.resume()
      const rows: string[] = []
      for (const before of [0.3, 0.6, 1.1, 2, 3, 0.3, 0.6, 1.1, 2, 3]) {
        const el = document.createElement(tag) as HTMLMediaElement
        el.src = url; el.preload = 'auto'
        await new Promise((r, j) => { el.oncanplaythrough = r; el.onerror = () => j(new Error('no ' + el.error?.message)) })
        const an = ctx.createAnalyser(); an.fftSize = 256
        ctx.createMediaElementSource(el).connect(an); an.connect(ctx.destination)
        el.currentTime = el.duration - before
        await new Promise((r) => (el.onseeked = r))
        const buf = new Float32Array(256)
        let atEnd = 0, ended = 0, loud = 0, ev = 0
        el.onended = () => (ev = performance.now())
        await el.play()
        const t0 = performance.now()
        await new Promise<void>((done) => {
          const ch = new MessageChannel()
          ch.port1.onmessage = () => {
            const now = performance.now()
            an.getFloatTimeDomainData(buf)
            if (Math.max(...buf) > 0.05) loud = now
            if (!atEnd && el.currentTime >= el.duration) atEnd = now
            if (!ended && el.ended) ended = now
            if ((ended && now - ended > 200) || now - t0 > before * 1000 + 2000) return done()
            ch.port2.postMessage(0)
          }
          ch.port2.postMessage(0)
        })
        const f = (v: number) => v ? ((v - t0) / 1000).toFixed(3) : '-'
        rows.push(`${before}: silent from ${f(loud)}, at its end ${f(atEnd)}, ended ${f(ended)}, event ${f(ev)}, duration ${el.duration}`)
      }
      return rows
    }, { b64: (await readFile(path)).toString('base64'), tag: tag ?? 'audio' })
    console.log(`== ${file} ${tag ?? 'audio'}\n` + out.join('\n'))
  })
}
