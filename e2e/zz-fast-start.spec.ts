import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
/** Does an element that is set to a high rate and then played start at all? */
for (const name of ['zz-30-silent', 'zz-720-silent', 'zz-30', 'zz-10-silent', 'trim-colours']) test(`fast start ${name}`, async ({ page, browserName }) => {
  test.setTimeout(300_000)
  await page.goto('./')
  await page.mouse.click(5, 5)
  const base64 = (await readFile(join('e2e', 'fixtures', `${name}.webm`))).toString('base64')
  const lines = await page.evaluate(async (base64) => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
    const lines: string[] = []
    for (const from of [0, 1.2]) for (const rate of [2, 3, 4, 6, 8, 16]) {
      const went: string[] = []
      for (let round = 0; round < 5; round++) {
        const video = document.createElement('video')
        video.src = url
        await new Promise((done) => video.addEventListener('loadeddata', done, { once: true }))
        if (from > 0) { video.currentTime = from; await new Promise((done) => video.addEventListener('seeked', done, { once: true })) }
        video.playbackRate = rate
        void video.play()
        const began = performance.now()
        while (video.currentTime < from + 0.1 && performance.now() - began < 2500) await wait(10)
        const started = performance.now() - began
        if (started < 2500) { went.push(started.toFixed(0)) } else {
          // What brings it on?
          video.playbackRate = 1
          const again = performance.now()
          while (video.currentTime < from + 0.1 && performance.now() - again < 1500) await wait(10)
          went.push(`STANDS(at ${video.readyState}, 1x ${performance.now() - again < 1500 ? 'goes' : 'stands'})`)
        }
        video.pause()
        video.src = ''
      }
      lines.push(`from ${from} at ${rate}x: ${went.join(' ')}`)
    }
    return lines
  }, base64)
  for (const line of lines) console.log(`PROBE ${browserName} ${name} ${line}`)
})
