import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'
test('clock', async ({ page }) => {
  test.setTimeout(240_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  const files = { short: (await readFile('e2e/fixtures/zz-short-sound.webm')).toString('base64') }
  const out = await page.evaluate(async (files) => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const lines: string[] = []
    for (const kind of ['short'] as const) for (const graph of [true]) for (const before of ['never']) for (const rate of ['4', '4to1', '1']) for (const start of [0.2, 0.7, 1.2, 1.5, 2]) for (let n = 0; n < 2; n++) {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(files[kind]), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      const e = document.createElement('video'); e.preload = 'auto'; e.playsInline = true
      let ctx: AudioContext | null = null
      if (graph) { ctx = new AudioContext(); await ctx.resume(); ctx.createMediaElementSource(e).connect(ctx.createMediaStreamDestination()) } else e.muted = true
      e.src = url; await new Promise((r) => e.addEventListener('loadeddata', r, { once: true }))
      if (before === 'played') { await e.play(); await wait(150); e.pause() }
      const s = new Promise((r) => e.addEventListener('seeked', r, { once: true })); e.currentTime = start
      if (before === 'seekplay') { e.play().catch(() => {}); e.pause() }
      await s; await wait(100)
      e.playbackRate = rate.startsWith('4') ? 4 : Number(rate)
      const t0 = performance.now(); await e.play()
      const at: string[] = []
      for (let i = 0; i < 14; i++) { await wait(200); at.push(e.currentTime.toFixed(2)); if (rate === '4to1' && i === 1) e.playbackRate = 1 }
      lines.push(`CLOCK start=${start} dur=${e.duration.toFixed(2)} predicted=${(start + (e.duration - start) / 4).toFixed(2)} ${kind} moz=${(e as { mozHasAudio?: boolean }).mozHasAudio} graph=${graph} ${before} rate=${rate} ${e.ended ? 'ended' : e.paused ? 'paused' : at[13] === at[11] ? 'STUCK' : 'runs'} ${at.join(' ')} (${Math.round(performance.now() - t0)} ms)`)
      e.pause(); e.removeAttribute('src'); e.load(); await ctx?.close()
    }
    return lines
  }, files)
  for (const l of out) console.log(l)
})
