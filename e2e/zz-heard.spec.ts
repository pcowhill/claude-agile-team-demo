import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'
// A measurement for #1645, not to be merged: how late a track and an overlay are against the clip, as their clocks say
// and as they are heard (parec on the null sink's monitor, in CI's Firefox jobs). Run with --workers=1.
const RATE = 48000
const wav = (seconds: number) => {
  const n = RATE * seconds
  const b = Buffer.alloc(44 + 2 * n)
  b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(2 * RATE, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(2 * n, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE((i / RATE + 0.25) % 0.5 < 0.03 ? Math.round(16000 * Math.sin((2 * Math.PI * 4000 * i) / RATE)) : 0, 44 + 2 * i)
  return b
}
/** When each burst of `hz` begins, in seconds. */
function onsets(samples: Int16Array, hz: number) {
  const size = 480 // 10 ms, whole periods of each tone
  const hop = 48 // 1 ms
  const power: number[] = []
  for (let at = 0; at + size <= samples.length; at += hop) {
    let re = 0, im = 0
    for (let n = 0; n < size; n++) { const a = (2 * Math.PI * hz * n) / RATE; re += samples[at + n] * Math.cos(a); im += samples[at + n] * Math.sin(a) }
    power.push(Math.hypot(re, im))
  }
  const peak = Math.max(...power)
  const found: number[] = []
  for (let n = 1; n < power.length; n++) if (power[n] > peak / 2 && power[n - 1] <= peak / 2 && (found.length === 0 || n / 1000 - found.at(-1)! > 0.1)) found.push(n / 1000)
  return peak < 1000 * size / 10 ? [] : found
}
const median = (of: number[]) => { const s = [...of].sort((a, b) => a - b); return s.length === 0 ? NaN : s[Math.floor(s.length / 2)] }
const late = (of: number[], than: number[]) => {
  const offs = than.flatMap((t) => of.map((o) => o - t).filter((d) => Math.abs(d) < 0.25).slice(0, 1))
  return `${(1000 * median(offs)).toFixed(0)}(${offs.length})`
}
for (const [variant, probe] of [['main', {}], ['fix', { track: 0.05, overlay: 0.05 }]] as const)
  test(`heard ${variant}`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.addInitScript((probe) => Object.assign(window, { probe }), probe)
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: 'zz-clip.webm', mimeType: 'video/webm', buffer: await readFile('e2e/fixtures/zz-clip.webm') },
      { name: 'zz-over.webm', mimeType: 'video/webm', buffer: await readFile('e2e/fixtures/zz-over.webm') },
      { name: 'tone.wav', mimeType: 'audio/wav', buffer: wav(6) },
    ])
    await page.getByRole('button', { name: 'Add zz-clip.webm to timeline', exact: true }).click()
    await page.getByRole('button', { name: 'Add tone.wav to timeline', exact: true }).click()
    await page.getByRole('button', { name: /zz-over.webm/ }).last().scrollIntoViewIfNeeded()
    await page.getByRole('button', { name: /(Actions|More|Options).*zz-over\.webm/ }).click()
    await page.getByRole('menuitem', { name: 'Add as overlay', exact: true }).click()
    const play = async (from: string) => {
      let parec: ReturnType<typeof spawn> | null = spawn('parec', ['-d', 'e2e_null.monitor', '--format=s16le', `--rate=${RATE}`, '--channels=1', '--latency-msec=20'])
      const parts: Buffer[] = []
      parec.stdout!.on('data', (part: Buffer) => parts.push(part))
      parec.on('error', () => { parec = null })
      await page.waitForTimeout(700)
      await page.getByRole('button', { name: 'Play preview' }).click()
      const clocks = await page.evaluate(async () => {
        const clip = document.querySelector<HTMLMediaElement>('[data-testid="preview-video"]')!
        const track = document.querySelector<HTMLMediaElement>('[data-testid="preview-audio-0"]')!
        const overlay = [...document.querySelectorAll('video')].find((v) => v !== clip && /overlay/.test(v.dataset.testid ?? ''))!
        const from = clip.currentTime
        const offs: number[][] = [[], []]
        for (let n = 0; n < 500 && clip.currentTime < from + 2.2; n++) {
          if (clip.currentTime > from + 0.3) [track, overlay].forEach((element, i) => offs[i].push(element.currentTime - clip.currentTime))
          await new Promise(requestAnimationFrame)
        }
        return offs.map((of) => (1000 * of.sort((a, b) => a - b)[Math.floor(of.length / 2)]).toFixed(0))
      })
      await page.getByRole('button', { name: 'Pause preview' }).click()
      await page.waitForTimeout(300)
      parec?.kill()
      const raw = Buffer.concat(parts)
      const samples = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + 2 * Math.floor(raw.length / 2)))
      const [clip, over, track] = [1000, 2500, 4000].map((hz) => onsets(samples, hz))
      console.log(`PROBE ${test.info().project.name} ${variant} | ${from} | ms after the clip: track clock ${clocks[0]} heard ${late(track, clip)} | overlay clock ${clocks[1]} heard ${late(over, clip)}`)
    }
    for (const at of ['2.5', '1', '0']) {
      await page.getByRole('slider', { name: 'Seek within sequence' }).fill(at)
      await play(`from ${at}`)
      if (at !== '2.5') await play(`on from there, after ${at}`)
    }
  })
