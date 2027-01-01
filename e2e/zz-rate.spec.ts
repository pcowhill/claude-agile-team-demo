import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'

for (const name of ['zz-num-sound.webm', 'zz-num.webm']) test(`slower ${name}`, async ({ page, browserName }) => {
  test.setTimeout(200_000)
  const base64 = (await readFile(new URL(`./fixtures/${name}`, import.meta.url))).toString('base64')
  await page.goto('./')
  await page.mouse.click(5, 5)
  const lines = await page.evaluate(async (base64) => {
    const lines: string[] = []
    for (const muted of [true, false]) for (const [from, to] of [[8, 1], [2, 1], [1, 0.5], [2, 0.5]]) {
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
      const came: string[] = []
      for (let round = 0; round < 5; round++) {
        video.pause()
        video.playbackRate = from
        video.currentTime = 1.2
        await new Promise((done) => video.addEventListener('seeked', done, { once: true }))
        await video.play()
        while (video.currentTime < 2.1) await frame()
        const at = video.currentTime
        const began = performance.now()
        video.playbackRate = to
        let pictureAt = -1, clock = -1
        while (performance.now() - began < 2500 && pictureAt < 0) {
          context.drawImage(video, 0, 0, 1, 1)
          const picture = Math.round(((context.getImageData(0, 0, 1, 1).data[0] * 219) / 255 - 4) / 25)
          if (picture >= 3) { pictureAt = performance.now() - began; clock = video.currentTime }
          else await frame()
        }
        came.push(`${pictureAt.toFixed(0)}(due ${((3 - at) / to * 1000).toFixed(0)},clock ${clock.toFixed(2)})`)
      }
      video.remove()
      lines.push(`slower ${muted ? 'muted' : 'heard'} ${from}->${to}: ${came.join(' ')}`)
    }
    return lines
  }, base64)
  for (const line of lines) console.log(`PROBE ${browserName} ${name} ${line}`)
})

test('gap in the sound', async ({ page, browserName }) => {
  test.setTimeout(200_000)
  const base64 = (await readFile(new URL('./fixtures/zz-num-sound.webm', import.meta.url))).toString('base64')
  await page.goto('./')
  await page.mouse.click(5, 5)
  const lines = await page.evaluate(async (base64) => {
    const lines: string[] = []
    const audio = new AudioContext()
    for (const to of [2, 8]) for (const way of ['steady', 'none', 'zero 20']) {
      const came: string[] = []
      for (let round = 0; round < 10; round++) {
        const video = document.createElement('video')
        video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
        document.body.append(video)
        await new Promise((done) => video.addEventListener('loadeddata', done, { once: true }))
        const source = audio.createMediaElementSource(video)
        const taken: number[] = []
        const taker = audio.createScriptProcessor(1024, 1, 1)
        taker.onaudioprocess = (event) => { for (const x of event.inputBuffer.getChannelData(0)) taken.push(x) }
        source.connect(taker)
        taker.connect(audio.destination)
        video.currentTime = 1.2
        await new Promise((done) => video.addEventListener('seeked', done, { once: true }))
        await video.play()
        while (video.currentTime < 2.2) await new Promise((done) => requestAnimationFrame(done))
        const start = taken.length
        if (way !== 'steady') video.playbackRate = to
        if (way.startsWith('zero')) queueMicrotask(() => {
          video.playbackRate = 0
          setTimeout(() => { video.playbackRate = to }, 20)
        })
        await new Promise((done) => setTimeout(done, to === 8 ? 300 : 700))
        // The longest stretch in which the 5 ms around stay under a tenth of the tone.
        const heard = taken.slice(Math.max(0, start - 4800))
        const peak = heard.slice(0, 4800).reduce((most, x) => Math.max(most, Math.abs(x)), 0)
        let run = 0, longest = 0
        for (const x of heard) { run = Math.abs(x) < peak / 10 ? run + 1 : 0; longest = Math.max(longest, run) }
        came.push(((longest / audio.sampleRate) * 1000).toFixed(0))
        video.pause(); source.disconnect(); taker.disconnect(); video.remove()
      }
      lines.push(`gap ms to ${to}x ${way}: ${came.join(' ')}`)
    }
    return lines
  }, base64)
  for (const line of lines) console.log(`PROBE ${browserName} ${line}`)
})
