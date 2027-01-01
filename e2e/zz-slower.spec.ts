import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'

/** #1605: an element slows down while the green picture is on, which the blue one follows at 3 s. When is blue seen, by way of slowing down? */
const WAYS = ['none', 'rate, then 0 for 20', '0 for 20, then rate', 'rate, then 0 for 40', 'seek'] as const
for (const [name, changes, moments] of [
  ['one-a-second-sound', [[8, 1], [1, 0.5]], [2.2, 2.5, 2.8]],
  ['one-a-second', [[8, 1], [1, 0.5]], [2.2, 2.5, 2.8]],
  ['zz-10', [[8, 1], [1, 0.5], [1, 0.1]], [2.91, 2.93, 2.95]],
  ['zz-10-silent', [[8, 1], [1, 0.5], [1, 0.1]], [2.91, 2.93, 2.95]],
] as const) for (const [from, to] of changes) test(`slower ${name} ${from} ${to}`, async ({ page, browserName }) => {
  test.setTimeout(300_000)
  const base64 = (await readFile(join('e2e', 'fixtures', `${name}.webm`))).toString('base64')
  await page.goto('./')
  await page.mouse.click(5, 5)
  const lines = await page.evaluate(async ({ base64, from, to, moments, WAYS }) => {
    const lines: string[] = []
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
    for (const way of WAYS) {
      const early: string[] = [], late: number[] = []
      let rounds = 0
      for (let round = 0; round < 9; round++) {
        const at = moments[round % moments.length]
        const video = document.createElement('video')
        video.src = url
        await new Promise((done) => video.addEventListener('loadeddata', done, { once: true }))
        video.playbackRate = from
        video.currentTime = Math.max(0, at - 0.4 * from)
        await new Promise((done) => video.addEventListener('seeked', done, { once: true }))
        await video.play()
        while (video.currentTime < at) await frame()
        const was = video.currentTime
        if (was > 2.97) { round--; if (++rounds > 30) break; video.pause(); video.src = ''; continue }
        rounds++
        const began = performance.now()
        const due = ((3 - was) / to) * 1000
        if (way === '0 for 20, then rate') { video.playbackRate = 0; void wait(20).then(() => { video.playbackRate = to }) }
        else video.playbackRate = to
        if (way.startsWith('rate, then 0')) { await Promise.resolve(); video.playbackRate = 0; void wait(Number(way.slice(-2))).then(() => { video.playbackRate = to }) }
        if (way === 'seek') video.currentTime = was
        const blue: { ms: number; clock: number }[] = []
        let steady = 0
        while (performance.now() - began < due + 1500 && steady < 12) {
          context.clearRect(0, 0, 1, 1)
          context.drawImage(video, 0, 0, 1, 1)
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data
          if (b > r + 60 && b > g + 60) { blue.push({ ms: performance.now() - began, clock: video.currentTime }); steady++ } else steady = 0
          await frame()
        }
        const flashes = blue.filter(({ ms }) => ms < due - 60)
        if (flashes.length > 0) early.push(`${was.toFixed(2)}:${flashes.length}f@${flashes[0].ms.toFixed(0)}-${flashes[flashes.length - 1].ms.toFixed(0)}/${due.toFixed(0)}(clock ${flashes[0].clock.toFixed(2)})`)
        late.push(blue.length < 12 ? -1 : Math.round(blue[blue.length - 12].ms - due))
        video.pause()
        video.src = ''
      }
      lines.push(`${way} | early in ${early.length} of ${late.length} | ${early.join(' ')} | for good, ms after due: ${late.sort((a, b) => a - b).join(' ')}`)
    }
    return lines
  }, { base64, from, to, moments: [...moments], WAYS: [...WAYS] })
  for (const line of lines) console.log(`PROBE ${browserName} ${name} ${from}->${to} | ${line}`)
})
