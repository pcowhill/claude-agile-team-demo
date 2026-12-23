import { expect, test } from '@playwright/test'

/**
 * Measurement for #1417, never to merge: does an element routed into Web
 * Audio play at its rate (#611)? A video with sound, one without, each
 * plain and routed, and each routed after it has already played plain.
 */
test('probe', async ({ page, browser, browserName }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  const measured = await page.evaluate(async () => {
    const record = async (withSound: boolean) => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const ctx = canvas.getContext('2d')!
      const stream = canvas.captureStream(30)
      const audio = new AudioContext()
      await audio.resume()
      if (withSound) {
        const destination = audio.createMediaStreamDestination()
        const oscillator = audio.createOscillator()
        oscillator.connect(destination)
        oscillator.start()
        stream.addTrack(destination.stream.getAudioTracks()[0])
      }
      const recorder = new MediaRecorder(stream, {
        mimeType: withSound ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8',
      })
      const chunks: Blob[] = []
      recorder.ondataavailable = (event) => chunks.push(event.data)
      const stopped = new Promise((resolve) => (recorder.onstop = resolve))
      recorder.start()
      const start = performance.now()
      while (performance.now() - start < 9000) {
        ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
        ctx.fillRect(0, 0, 320, 180)
        await new Promise((resolve) => setTimeout(resolve, 33))
      }
      recorder.stop()
      await stopped
      await audio.close()
      return URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))
    }
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
    const run = async (url: string, how: 'plain' | 'routed' | 'late', rate: number) => {
      const video = document.createElement('video')
      video.src = url
      document.body.append(video)
      let context: AudioContext | null = null
      const route = async () => {
        context = new AudioContext()
        context.createMediaElementSource(video).connect(context.destination)
        await context.resume()
      }
      if (how === 'routed') await route()
      video.playbackRate = rate
      await video.play()
      await wait(500)
      if (how === 'late') {
        await route()
        await wait(300)
      }
      const from = video.currentTime
      const at = performance.now()
      await wait(2000)
      const played = (video.currentTime - from) / ((performance.now() - at) / 1000)
      video.pause()
      video.remove()
      await (context as AudioContext | null)?.close()
      return Number(played.toFixed(3))
    }
    const out: Record<string, number> = {}
    for (const withSound of [true, false]) {
      const url = await record(withSound)
      for (const rate of [0.5, 2]) {
        for (const how of ['plain', 'routed', 'late'] as const) {
          out[`${withSound ? 'sound' : 'silent'} ${how} ${rate}`] = await run(url, how, rate)
        }
      }
    }
    return out
  })
  console.log(`PROBE ${browserName} ${browser.version()} ${JSON.stringify(measured)}`)
  expect(Object.keys(measured)).toHaveLength(12)
})
