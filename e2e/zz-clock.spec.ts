import { test } from '@playwright/test'
import { tonesWebm } from './previewSound'
test('clock', async ({ page }) => {
  test.setTimeout(240_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  const files = { silent: (await tonesWebm(page, [], 0, 3500)).toString('base64'), sound: (await tonesWebm(page, [440], 0.2, 3500)).toString('base64') }
  const out = await page.evaluate(async (files) => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const lines: string[] = []
    for (const kind of ['silent'] as const) for (const graph of [true]) for (const before of ['never']) for (const rate of ['4']) for (const start of [0.2, 0.6, 1, 1.5, 2, 2.6]) for (let n = 0; n < 2; n++) {
      if (kind === 'sound' && (before === 'seekplay' || rate === '2')) continue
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
      for (let i = 0; i < 9; i++) { await wait(200); at.push(e.currentTime.toFixed(2)); if (rate === '4to1' && i === 1) e.playbackRate = 1 }
      lines.push(`CLOCK start=${start} dur=${e.duration.toFixed(2)} predicted=${(start + (e.duration - start) / 4).toFixed(2)} ${kind} graph=${graph} ${before} rate=${rate} ${e.ended ? 'ended' : e.paused ? 'paused' : Number(at[8]) < 2.5 && at[8] === at[6] ? 'STUCK' : 'runs'} ${at.join(' ')} (${Math.round(performance.now() - t0)} ms)`)
      e.pause(); e.removeAttribute('src'); e.load(); await ctx?.close()
    }
    return lines
  }, files)
  for (const l of out) console.log(l)
})
