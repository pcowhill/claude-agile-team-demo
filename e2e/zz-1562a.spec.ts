import { test } from '@playwright/test'
import { tonesWav } from './previewSound'

// Not to be merged (#1562): what is heard of a change of rate in a steady tone, in an audio graph as an export's.
for (const pitch of [true, false]) for (const base of [1, 0.9999]) test(`rate pitch ${pitch} base ${base}`, async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const rows = await page.evaluate(async ({ music, pitch, base }) => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(music), (c) => c.charCodeAt(0))], { type: 'audio/wav' }))
    const context = new AudioContext()
    await context.resume()
    const code = `registerProcessor('tap', class extends AudioWorkletProcessor { process(i) { const c = i[0][0]; this.port.postMessage(c ? c.slice() : new Float32Array(128)); return true } })`
    await context.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
    const tap = new AudioWorkletNode(context, 'tap')
    const got: Float32Array[] = []
    tap.port.onmessage = (e) => got.push(e.data)
    const audio = document.createElement('audio')
    audio.preservesPitch = pitch
    audio.src = url
    await new Promise((r) => audio.addEventListener('canplaythrough', r, { once: true }))
    context.createMediaElementSource(audio).connect(tap)
    tap.connect(context.createMediaStreamDestination())
    audio.playbackRate = base
    await audio.play()
    const rows: string[] = []
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const analyse = (label: string, from: number, to: number) => {
      const x = new Float32Array((to - from) * 128)
      got.slice(from, to).forEach((b, i) => x.set(b, i * 128))
      const rate = context.sampleRate, w = (2 * Math.PI * 440) / rate
      let click = 0
      for (let i = 1; i + 1 < x.length; i++) click = Math.max(click, Math.abs(x[i - 1] + x[i + 1] - 2 * Math.cos(w) * x[i]))
      const size = Math.round(rate / 440) * 2 // 2 periods
      let lo = 9, hi = 0
      for (let f = 0; f + size <= x.length; f += size >> 2) { let s = 0; for (let i = 0; i < size; i++) s += x[f + i] ** 2; const a = Math.sqrt((2 * s) / size); lo = Math.min(lo, a); hi = Math.max(hi, a) }
      let up = 0, first = -1, last = -1
      for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) { const t = i - x[i] / (x[i] - x[i - 1]); if (first < 0) first = t; last = t; up++ }
      rows.push(`${label}: amplitude ${lo.toFixed(3)}..${hi.toFixed(3)} click ${click.toFixed(4)} tone ${(((up - 1) * rate) / (last - first)).toFixed(2)}`)
    }
    await wait(1500)
    let mark = got.length
    await wait(1000)
    analyse('steady', mark, got.length)
    for (const rate of [0.99, base, 1.01, base, 0.995, 0.99, 0.985, 0.98, 0.99, base, 0.96, base]) {
      mark = got.length
      audio.playbackRate = rate
      await wait(900)
      analyse(`-> ${rate}`, mark, got.length)
    }
    return rows
  }, { music: tonesWav([440], 0.2, 25).toString('base64'), pitch, base })
  for (const row of rows) console.log(`@@ ${browserName} pitch ${pitch} base ${base}: ${row}`)
})
