// MEASUREMENT ONLY (#1247): never merged.
import { test } from '@playwright/test'
import { sineWav } from './sineWav'

type Page = import('@playwright/test').Page

async function recordWebm(page: Page, ms: number): Promise<Buffer> {
  const base64 = await page.evaluate(async (ms) => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
    const chunks: Blob[] = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve()
    })
    recorder.start()
    const start = performance.now()
    await new Promise<void>((resolve) => {
      const draw = () => {
        ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (performance.now() - start > ms) resolve()
        else requestAnimationFrame(draw)
      }
      draw()
    })
    recorder.stop()
    await stopped
    const buffer = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()
    let binary = ''
    for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
    return btoa(binary)
  }, ms)
  return Buffer.from(base64, 'base64')
}

test('PROBE1247', async ({ page }) => {
  const rate = Number(process.env.PROBE_RATE ?? '2')
  await page.goto('./')
  const webm = await recordWebm(page, 4000)
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'clip.webm', mimeType: 'video/webm', buffer: webm }])
  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(5) }])
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
  const track = page.getByTestId('preview-audio-0')
  await page.getByRole('combobox', { name: 'Review speed' }).selectOption(String(rate))

  // The app's element, from the Play click on.
  await track.evaluate((el: HTMLAudioElement) => {
    const w = window as unknown as { __app: number[][]; __appSeeks: number[]; __t0: number }
    w.__app = []
    w.__appSeeks = []
    w.__t0 = performance.now()
    el.addEventListener('seeking', () => w.__appSeeks.push(Math.round(performance.now() - w.__t0)))
    const id = setInterval(() => w.__app.push([Math.round(performance.now() - w.__t0), Math.round(el.currentTime * 1000)]), 20)
    setTimeout(() => clearInterval(id), 1800)
  })
  // A bare element in the DOM, played alongside the app from the Play click,
  // seeked while playing at 600 and 1200 ms: does it freeze too?
  await track.evaluate(async (el: HTMLAudioElement, rate: number) => {
    const w = window as unknown as { __bare: HTMLAudioElement; __b: number[][]; __bSeeks: number[]; __st: string[] }
    const b = document.createElement('audio')
    b.src = el.currentSrc
    b.preload = 'auto'
    document.body.appendChild(b)
    await new Promise((r) => b.addEventListener('canplaythrough', r, { once: true }))
    b.playbackRate = rate
    w.__bare = b
    w.__b = []
    w.__bSeeks = []
    w.__st = []
  }, rate)
  await page.evaluate(() => {
    const w = window as unknown as { __bare: HTMLAudioElement; __b: number[][]; __bSeeks: number[]; __t0: number; __st: string[] }
    const b = w.__bare
    const el = document.querySelector<HTMLAudioElement>('[data-testid="preview-audio-0"]')!
    const id = setInterval(() => {
      const t = Math.round(performance.now() - w.__t0)
      w.__b.push([t, Math.round(b.currentTime * 1000)])
      w.__st.push(`${el.paused ? 'P' : 'p'}${el.volume.toFixed(2)}${el.muted ? 'M' : ''}`)
    }, 20)
    setTimeout(() => clearInterval(id), 1800)
    setTimeout(() => {
      w.__bSeeks.push(Math.round(performance.now() - w.__t0))
      b.currentTime = Math.max(0, b.currentTime - 0.3)
    }, 600)
    setTimeout(() => {
      w.__bSeeks.push(Math.round(performance.now() - w.__t0))
      b.currentTime = Math.max(0, b.currentTime - 0.3)
    }, 1200)
  })
  await Promise.all([
    page.getByRole('button', { name: 'Play preview' }).click(),
    page.evaluate(() => (window as unknown as { __bare: HTMLAudioElement }).__bare.play().catch(() => {})),
  ])
  await page.waitForTimeout(1900)
  const app = await page.evaluate(() => {
    const w = window as unknown as { __app: number[][]; __appSeeks: number[]; __b: number[][]; __bSeeks: number[]; __st: string[]; __bare: HTMLAudioElement }
    w.__bare.pause()
    return { samples: w.__app, seeks: w.__appSeeks, bare: w.__b, bareSeeks: w.__bSeeks, st: [...new Set(w.__st)] }
  })
  await page.getByRole('button', { name: 'Pause preview' }).click().catch(() => {})

  // Bare elements the app does not manage, on the same source.
  const controls = await track.evaluate(async (el: HTMLAudioElement, rate: number) => {
    const src = el.currentSrc
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const fresh = async () => {
      const a = new Audio(src)
      a.playbackRate = rate
      await new Promise((r) => a.addEventListener('canplaythrough', r, { once: true }))
      return a
    }
    // Wall ms from `start` until the clock moves off `from`, or -1; and the rate after.
    const watch = async (a: HTMLAudioElement, ms: number) => {
      const start = performance.now()
      const from = a.currentTime
      let resumed = -1
      let at = 0
      let pos = 0
      while (performance.now() - start < ms) {
        await sleep(20)
        if (resumed < 0 && Math.abs(a.currentTime - from) > 0.001) {
          resumed = Math.round(performance.now() - start)
          at = performance.now()
          pos = a.currentTime
        }
      }
      const after = resumed < 0 ? 0 : (a.currentTime - pos) / ((performance.now() - at) / 1000)
      return { resumed, after: Number(after.toFixed(2)) }
    }
    const out: Record<string, unknown> = {}
    let a = await fresh()
    a.play().catch(() => {})
    out.playFresh = await watch(a, 1000)
    a.pause()
    a = await fresh()
    a.currentTime = 0.5
    await new Promise((r) => a.addEventListener('seeked', r, { once: true }))
    a.play().catch(() => {})
    out.seekThenPlay = await watch(a, 600)
    // Still playing: seek while playing, three times (back, back, ahead),
    // each with 600 ms to resume.
    const whilePlaying = []
    for (const target of [1, 2, 3.5]) {
      a.currentTime = target
      whilePlaying.push(await watch(a, 600))
    }
    out.seekWhilePlaying = whilePlaying
    a.pause()
    return out
  }, rate)

  const s = app.samples
  const steps = s.slice(1).map((x, i) => `${x[0] - s[i][0]}:${x[1] - s[i][1]}`)
  const b = app.bare
  const bareSteps = b.slice(1).map((x, i) => `${x[0] - b[i][0]}:${x[1] - b[i][1]}`)
  console.log('PROBE1247', JSON.stringify({ rate, appSeeks: app.seeks.join(' '), appStart: s[0], appSteps: steps.join(' '), bareStart: b[0], bareSteps: bareSteps.join(' '), bareSeeks: app.bareSeeks.join(' '), appStates: app.st.join(' '), ...controls }))
})
