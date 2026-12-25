import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { tonesWebm } from './previewSound'
import { holdSeeks } from './holdSeeks'
import { chooseClipAction } from './clipMenu'

const RATE = 48000
function stairsWav(seconds: number) {
  const n = seconds * RATE
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28)
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * i * (400 + 150 * Math.floor(i / RATE / 0.25))) / RATE)), 44 + i * 2)
  return b
}
/** A video with the same stairs as its sound. */
async function stairsWebm(page: Page, seconds: number) {
  return Buffer.from(await page.evaluate(async (seconds) => {
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const stream = canvas.captureStream(30)
    const audio = new AudioContext(); if (audio.state === 'suspended') await audio.resume()
    const dest = audio.createMediaStreamDestination(); const gain = audio.createGain(); gain.gain.value = 0.3; gain.connect(dest)
    const osc = audio.createOscillator(); osc.connect(gain); stream.addTrack(dest.stream.getAudioTracks()[0])
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' }); const chunks: Blob[] = []
    rec.ondataavailable = (e) => { chunks.push(e.data) }
    const stopped = new Promise((r) => { rec.onstop = r })
    rec.start(); const from = audio.currentTime
    for (let i = 0; i < seconds * 4; i++) osc.frequency.setValueAtTime(400 + 150 * i, from + i * 0.25)
    osc.start(from); const start = performance.now()
    await new Promise<void>((r) => { const draw = () => { ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`; ctx.fillRect(0, 0, 320, 180); if (performance.now() - start > seconds * 1000) r(); else requestAnimationFrame(draw) }; draw() })
    rec.stop(); await stopped; await audio.close()
    const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer())
    let s = ''; for (const byte of bytes) s += String.fromCharCode(byte); return btoa(s)
  }, seconds), 'base64')
}
const set = async (page: Page, name: string, value: string) => {
  const f = page.getByRole('spinbutton', { name, exact: true }); await f.fill(value); await f.blur(); await expect(f).toHaveValue(value)
}
/** What is heard, as step numbers over 10 ms hops. */
async function heard(page: Page, base64: string) {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const ctx = new AudioContext(); const buf = await ctx.decodeAudioData(bytes.buffer); await ctx.close()
    const s = buf.getChannelData(0), r = buf.sampleRate, size = Math.round(0.04 * r)
    const at: number[] = []
    for (let p = 0; p + size <= s.length; p += Math.round(0.01 * r)) {
      let best = -1, amp = 0.02
      for (let i = 0; i < 32; i++) { let re = 0, im = 0
        for (let k = 0; k < size; k += 2) { const a = 2 * Math.PI * (400 + i * 150) * k / r; re += s[p + k] * Math.cos(a); im += s[p + k] * Math.sin(a) }
        const m = 2 * Math.hypot(re, im) / size; if (m > amp) { amp = m; best = i } }
      at.push(best)
    }
    const runs: string[] = []; const each = Array(32).fill(0); let from = 0
    at.forEach((step, i) => { if (step >= 0) each[step]++
      if (i === at.length - 1 || at[i + 1] !== step) { runs.push(`${step < 0 ? 'Q' : (step / 4).toFixed(2)}x${i + 1 - from}`); from = i + 1 } })
    const last = at.reduce((m, v, i) => (v >= 0 ? i : m), 0)
    const quiet = at.slice(at.findIndex((v) => v >= 0), last).filter((v) => v < 0).length
    return { len: buf.duration, again: each.reduce((sum: number, n: number) => sum + Math.max(0, n - 27), 0) / 100, upTo: (Math.max(...at) + 1) / 4, quiet: quiet / 100, runs: runs.join(' ') }
  }, base64)
}
async function run(page: Page, label: string) {
  await page.evaluate(() => {
    const log: number[] = []; Object.assign(window, { waits: log })
    const { play, pause } = HTMLVideoElement.prototype; let stopped: number | null = null
    HTMLVideoElement.prototype.pause = function () { if (!this.isConnected && !this.paused) stopped = performance.now(); pause.call(this) }
    HTMLVideoElement.prototype.play = function () { if (!this.isConnected && stopped !== null) { log.push(Math.round(performance.now() - stopped)); stopped = null } return play.call(this) }
  })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = (await readFile(await (await d).path())).toString('base64')
  const waits = await page.evaluate(() => (window as unknown as { waits: number[] }).waits)
  const h = await heard(page, file)
  console.log(`WAIT ${test.info().project.name} ${label} len=${h.len.toFixed(2)} again=${h.again} upTo=${h.upTo} quiet=${h.quiet} waits=${waits.join(',')} | ${h.runs}`)
}
const add = (page: Page, name: string) => page.getByRole('button', { name: `Add ${name} to timeline` }).click()
for (const out of ['', '2.2']) test(`real slow file ${out}`, async ({ page }) => {
  test.setTimeout(150_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'hand.webm', mimeType: 'video/webm', buffer: await readFile('e2e/fixtures/zz-hand.webm') },
    { name: 'm.wav', mimeType: 'audio/wav', buffer: stairsWav(8) },
  ])
  for (const [i, [from, to]] of [[1, 3], [16, 18], [12, 14]].entries()) {
    await add(page, 'hand.webm')
    await set(page, `Trim out point of hand.webm at position ${i + 1} in seconds`, String(to))
    await set(page, `Trim in point of hand.webm at position ${i + 1} in seconds`, String(from))
  }
  await add(page, 'm.wav')
  if (out) {
    const o = page.getByRole('spinbutton', { name: /out point of audio track m.wav/i })
    await o.fill(out); await o.blur(); await expect(o).toHaveValue(out)
  }
  await run(page, `real${out ? '-out' : ''}`)
})
for (const name of ['sound-ends-first', 'sound', 'silent']) test(`overlay ${name}`, async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'a.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [440], 0.1, 2200) },
    { name: 'b.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [440], 0.1, 3500) },
    { name: 'over.webm', mimeType: 'video/webm', buffer: name === 'sound-ends-first' ? await readFile('e2e/fixtures/sound-ends-first.webm') : await tonesWebm(page, name === 'sound' ? [900] : [], 0.2, 3500) },
  ])
  await add(page, 'a.webm'); await add(page, 'b.webm')
  await set(page, 'Trim out point of a.webm at position 1 in seconds', '1.9')
  await set(page, 'Trim in point of b.webm at position 2 in seconds', '1')
  await chooseClipAction(page, 'over.webm', 'Add as overlay')
  await holdSeeks(page)
  await page.evaluate(() => {
    const seen: HTMLVideoElement[] = []; const log: string[] = []; const from = performance.now(); Object.assign(window, { log })
    const at = () => Math.round(performance.now() - from)
    const p = HTMLVideoElement.prototype; const { play, pause } = p
    const id = (e: HTMLVideoElement) => { if (!seen.includes(e)) seen.push(e); return seen.indexOf(e) }
    p.play = function () { if (!this.isConnected) log.push(`${at()}#${id(this)}:play@${this.currentTime.toFixed(3)}`); return play.call(this) }
    p.pause = function () { if (!this.isConnected && !this.paused) log.push(`${at()}#${id(this)}:pause@${this.currentTime.toFixed(3)}`); pause.call(this) }
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time, set(v: number) { if (this instanceof HTMLVideoElement && !this.isConnected) log.push(`${at()}#${id(this)}:set${v.toFixed(3)}`); time.set!.call(this, v) } })
    setInterval(() => log.push(`${at()}[${seen.map((e, i) => `${i}:${e.currentTime.toFixed(2)}p${+e.paused}s${+e.seeking}`).join(' ')}]`), 100)
  })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  await d
  const log = await page.evaluate(() => (window as unknown as { log: string[] }).log)
  const start = log.findIndex((l) => l.includes(':play@'))
  console.log(`OVER ${test.info().project.name} ${name} | ${log.slice(start).filter((l) => !/0:0\.00p1/.test(l)).join(' ')}`)
})
void stairsWebm
