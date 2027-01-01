import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'

const WAYS = ['none', 'pause-play', 'pause-task-play', 'pause-frame-play', 'zero', 'zero-task', 'zero-frame', 'seek'] as const

for (const name of ['one-a-second.webm', 'zz-one-sound.webm']) {
  test(`probe ${name}`, async ({ page, browserName }) => {
    test.setTimeout(240_000)
    const base64 = (await readFile(new URL(`./fixtures/${name}`, import.meta.url))).toString('base64')
    await page.goto('./')
    await page.mouse.click(5, 5)
    const lines = await page.evaluate(async ({ base64, WAYS }) => {
      const video = document.createElement('video')
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      video.style.cssText = 'position:fixed;left:0;top:0;width:320px;z-index:9999'
      document.body.append(video)
      await new Promise((done) => video.addEventListener('loadeddata', done, { once: true }))
      const audio = new AudioContext()
      await audio.resume()
      const analyser = audio.createAnalyser()
      analyser.fftSize = 512
      audio.createMediaElementSource(video).connect(analyser)
      analyser.connect(audio.destination)
      const wave = new Float32Array(256)
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const seek = async (to: number) => {
        video.currentTime = to
        await new Promise((done) => video.addEventListener('seeked', done, { once: true }))
      }
      const lines: string[] = []
      for (const rate of [8, 2]) for (const way of WAYS) for (let round = 0; round < 3; round++) {
        video.pause()
        video.playbackRate = 1
        await seek(0)
        await seek(1.2)
        await video.play()
        while (video.currentTime < 2.2) await frame()
        const began = performance.now()
        const from = video.currentTime
        const trace: string[] = []
        let blue = -1, quiet = 0, ended = -1, before = began, stuck = 0, lastTime = from
        const change = async () => {
          const wait = way.includes('task') ? () => new Promise((done) => setTimeout(done, 0)) : way.includes('frame') ? frame : null
          if (way.startsWith('pause')) {
            video.pause()
            if (wait) await wait()
            video.playbackRate = rate
            void video.play()
          } else if (way.startsWith('zero')) {
            video.playbackRate = 0
            if (wait) await wait()
            video.playbackRate = rate
          } else {
            video.playbackRate = rate
            if (way === 'seek') video.currentTime = video.currentTime
          }
        }
        void change()
        while (performance.now() - began < 3500 && ended < 0) {
          const now = performance.now()
          context.drawImage(video, 0, 0, 1, 1)
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data
          const colour = b > 120 ? 'B' : g > 120 ? 'G' : r > 120 ? 'R' : '?'
          if (colour === 'B' && blue < 0) blue = now - began
          analyser.getFloatTimeDomainData(wave)
          if (wave.every((v) => Math.abs(v) < 0.005)) quiet += now - before
          if (video.currentTime === lastTime) stuck = Math.max(stuck, now - before)
          lastTime = video.currentTime
          before = now
          if (trace.length < 14) trace.push(`${(now - began).toFixed(0)}:${video.currentTime.toFixed(2)}${colour}`)
          if (video.ended) ended = now - began
          await frame()
        }
        lines.push(`${rate}x ${way}: from ${from.toFixed(3)} blue after ${blue.toFixed(0)} ms (due ${((3 - from) / rate * 1000).toFixed(0)}), quiet ${quiet.toFixed(0)}, ended ${ended.toFixed(0)} (due ${((5 - from) / rate * 1000).toFixed(0)}) ${round === 0 ? trace.join(' ') : ''}`)
      }
      return lines
    }, { base64, WAYS: [...WAYS] })
    for (const line of lines) console.log(`PROBE ${browserName} ${name} ${line}`)
  })
}
