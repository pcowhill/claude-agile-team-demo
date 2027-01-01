import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'

const WAYS = ['none', 'zero-task', 'zero-seek', 'seek', 'seek-before', 'pause-seek'] as const

for (const [name, muted] of [['zz-num.webm', true], ['zz-num-sound.webm', true]] as const) {
  test(`probe ${name} ${muted}`, async ({ page, browserName }) => {
    test.setTimeout(240_000)
    const base64 = (await readFile(new URL(`./fixtures/${name}`, import.meta.url))).toString('base64')
    await page.goto('./')
    await page.mouse.click(5, 5)
    const lines = await page.evaluate(async ({ base64, WAYS, muted }) => {
      const video = document.createElement('video')
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      video.muted = muted
      video.style.cssText = 'position:fixed;left:0;top:0;width:320px;z-index:9999'
      document.body.append(video)
      await new Promise((done) => video.addEventListener('loadeddata', done, { once: true }))
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const seek = async (to: number) => {
        video.currentTime = to
        await new Promise((done) => video.addEventListener('seeked', done, { once: true }))
      }
      const lines: string[] = []
      for (const rate of [8, 2]) for (const way of WAYS) for (let round = 0; round < 2; round++) {
        video.pause()
        video.playbackRate = 1
        await seek(0)
        await seek(1.2)
        await video.play()
        while (video.currentTime < 2.2) await frame()
        const began = performance.now()
        const from = video.currentTime
        const trace: string[] = []
        const came: string[] = []
        let shown = 2, ended = -1, slow = 0, before = 0, last = began
        const change = async () => {
          const wait = way.includes('task') ? () => new Promise((done) => setTimeout(done, 0)) : way.includes('frame') ? frame : null
          if (way.startsWith('pause')) {
            video.pause()
            if (wait) await wait()
            video.playbackRate = rate
            if (way.includes('seek')) video.currentTime = video.currentTime
            void video.play()
          } else if (way.startsWith('zero')) {
            video.playbackRate = 0
            if (wait) await wait()
            video.playbackRate = rate
            if (way.includes('seek')) video.currentTime = video.currentTime
          } else {
            if (way === 'seek-before') video.currentTime = video.currentTime
            video.playbackRate = rate
            if (way === 'seek') video.currentTime = video.currentTime
          }
        }
        void change()
        while (performance.now() - began < 4500 && ended < 0) {
          const now = performance.now()
          const clock = video.currentTime
          context.drawImage(video, 0, 0, 1, 1)
          const gray = context.getImageData(0, 0, 1, 1).data[0]
          const picture = Math.round(((gray * 219) / 255 + 16 - 20) / 25)
          if (picture !== shown) came.push(`${picture}@${(now - began).toFixed(0)}(due ${(((picture - from) / rate) * 1000).toFixed(0)}, clock ${clock.toFixed(2)})`)
          shown = picture
          if (clock !== before) { slow = Math.max(slow, now - last); last = now }
          before = clock
          if (trace.length < 10) trace.push(`${(now - began).toFixed(0)}:${clock.toFixed(2)}`)
          if (video.ended) ended = now - began
          await frame()
        }
        lines.push(`${rate}x ${way}: from ${from.toFixed(3)} ${came.join(' ')} ended ${ended.toFixed(0)} (due ${((9 - from) / rate * 1000).toFixed(0)}), clock stood ${slow.toFixed(0)} ms ${round === 0 ? trace.join(' ') : ''}`)
      }
      return lines
    }, { base64, WAYS: [...WAYS], muted })
    for (const line of lines) console.log(`PROBE ${browserName} ${name}${muted ? ' muted' : ''} ${line}`)
  })
}
