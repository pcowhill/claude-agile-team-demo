import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
for (const rate of [1, 2, 0.5]) for (const busy of [0, 40, 100])
test(`lead ${rate} ${busy}`, async ({ page }, info) => {
  await page.goto('./')
  const b64 = (await readFile('e2e/fixtures/zz-count.webm')).toString('base64')
  const out = await page.evaluate(async ({ b64, rate, busy }) => {
    const video = document.createElement('video')
    video.src = URL.createObjectURL(await (await fetch(`data:video/webm;base64,${b64}`)).blob())
    video.muted = true
    await new Promise((r) => { video.onloadeddata = r })
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 8
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const own = () => { ctx.drawImage(video, 0, 80, 320, 8, 0, 0, 320, 8); const d = ctx.getImageData(0, 4, 320, 1).data; let n = 0; for (let b = 0; b < 8; b++) if (d[4 * (b * 40 + 20)] > 127) n += 2 ** b; return n / 30 }
    const stamp = () => { const f = new VideoFrame(video); const t = (f.timestamp ?? 0) / 1e6; f.close(); return t }
    const at = async (t: number) => { video.currentTime = t; await new Promise((r) => { video.onseeked = r }); await new Promise((r) => setTimeout(r, 200)) }
    await at(0.2)
    let timer = 0
    if (busy) timer = window.setInterval(() => { const f = performance.now(); while (performance.now() - f < busy); }, busy * 2)
    video.playbackRate = rate
    await video.play()
    const rows: number[][] = []
    let media = -1
    const onFrame = (_: number, m: { mediaTime: number }) => { media = m.mediaTime; video.requestVideoFrameCallback(onFrame) }
    video.requestVideoFrameCallback?.(onFrame)
    let last = -1, moved = performance.now(), readAt = performance.now(), prev = readAt
    const begin = performance.now()
    while (performance.now() - begin < (3.4 / rate) * 1000) {
      await new Promise((r) => requestAnimationFrame(r))
      const c = video.currentTime, now = performance.now()
      if (c !== last) { last = c; moved = now; prev = readAt }
      readAt = now
      let s0 = 0, s1 = 0
      try { s0 = stamp() } catch {}
      const p = own()
      try { s1 = stamp() } catch {}
      rows.push([c, p, (now - moved) / 1000, s0, s1, video.currentTime, media, (now - prev) / 1000])
    }
    clearInterval(timer)
    const lead = rows.map(([c, p]) => p - c), over = rows.map(([c, p, s]) => p - (c + (s + 0.05) * rate))
    const says = rows.filter(([, , , s]) => s > 0)
    // pause and seek back, then see what is painted
    video.pause(); await at(1); await video.play(); while (video.currentTime < 1.5) await new Promise((r) => requestAnimationFrame(r))
    video.pause(); const paused = [video.currentTime, own()]
    video.currentTime = 1.45
    const after: string[] = []
    for (let n = 0; n < 8; n++) { after.push(`${video.seeking ? 's' : '-'}${video.readyState} c${video.currentTime.toFixed(3)} p${own().toFixed(3)}`); await new Promise((r) => requestAnimationFrame(r)) }
    const f = (n: number) => +n.toFixed(3)
    return { n: rows.length, leadMin: f(Math.min(...lead)), leadMax: f(Math.max(...lead)), overPrev: f(Math.max(...rows.map(([c, p, , , , , , q]) => p - (c + q * rate)))), earlyMax: f(Math.max(...rows.map(([c, p, , , , , , q]) => c + q * rate - p))), overReadClock: f(Math.max(...over)), says: says.length, wrongBefore: says.filter((r) => r[3] > r[1] + 0.002).length, wrongAfter: says.filter((r) => r[4] < r[1] - 0.002).length, changed: says.filter((r) => r[3] !== r[4]).length, stampErr: f(Math.max(0, ...says.map((r) => Math.abs(r[3] - r[1])))), media: [f(Math.min(...rows.map((r) => r[1] - r[6]))), f(Math.max(...rows.map((r) => r[1] - r[6])))], late: f(Math.max(...rows.map((r) => r[1] - r[5]))), sinceMax: f(Math.max(...rows.map((r) => r[2]))), paused: paused.map(f), after }
  }, { b64, rate, busy })
  console.log(`LEAD ${info.project.name} rate ${rate} busy ${busy} ${JSON.stringify(out)}`)
  expect(out.n).toBeGreaterThan(5)
})
