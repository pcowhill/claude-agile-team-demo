import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
for (const [name, at] of [['one-a-second.webm', 2.9], ['ten-a-second.webm', 2.33], ['trim-colours.webm', 2.9]] as const) for (const graph of [false, true]) test(`bare ${name} ${graph}`, async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto('./')
  const base64 = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  for (const hold of [200, 500, 1000]) for (const seek of [false, true]) {
    const skips = await page.evaluate(async ({ base64, at, hold, seek, graph }) => {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      const frame = () => new Promise((r) => requestAnimationFrame(r))
      const out: number[] = []
      const audio = graph ? new AudioContext() : null
      await audio?.resume()
      await Promise.all([0, 1, 2, 3].map(async (n) => {
        await new Promise((r) => setTimeout(r, 40 * n))
        const video = document.createElement('video'); if (!graph) video.muted = true; video.src = url
        if (audio) audio.createMediaElementSource(video).connect(audio.createMediaStreamDestination())
        await new Promise((r) => video.addEventListener('loadeddata', r, { once: true }))
        video.currentTime = 1.2
        await new Promise((r) => video.addEventListener('seeked', r, { once: true }))
        await video.play()
        const began = performance.now(); while (video.currentTime < at && performance.now() - began < 5000) await frame()
        video.pause()
        const stood = video.currentTime
        if (seek) video.currentTime = stood
        await new Promise((r) => setTimeout(r, hold))
        const from = performance.now(); video.play().catch(() => {})
        let worst = 0
        while (performance.now() - from < 400) { await frame(); worst = Math.max(worst, video.currentTime - stood - (performance.now() - from) / 1000) }
        out.push(Math.round(worst * 1000)); video.removeAttribute('src'); video.load()
      }))
      URL.revokeObjectURL(url); await audio?.close()
      return out
    }, { base64, at, hold, seek, graph })
    console.log('B2', name, 'graph', graph, 'hold', hold, 'seek', seek, JSON.stringify(skips))
  }
})
