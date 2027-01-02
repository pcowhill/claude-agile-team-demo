import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'
// A measurement for #1645, not to be merged: how late a track and an overlay are against the clip, as their clocks say
// and as they are heard (parec on the null sink's monitor, in CI's Firefox jobs). Run with --workers=1.
const RATE = 48000
const wav = (seconds: number, steady: boolean, peak = 16000) => {
  const n = RATE * seconds
  const b = Buffer.alloc(44 + 2 * n)
  b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(2 * RATE, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(2 * n, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(steady || (i / RATE + 0.25) % 0.5 < 0.03 ? Math.round(peak * Math.sin((2 * Math.PI * 4000 * i) / RATE)) : 0, 44 + 2 * i)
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
const late = (of: number[], than: number[]) => than.map((t) => of.map((o) => o - t).find((d) => Math.abs(d) < 0.25)).map((d) => (d === undefined ? '-' : (1000 * d).toFixed(0))).join(' ')
/** The holes in a steady tone of `hz`, in ms, and after how many ms of it. */
function holes(samples: Int16Array, hz: number) {
  const size = 240 // 5 ms
  const loud: boolean[] = []
  for (let at = 0; at + size <= samples.length; at += 48) {
    let re = 0, im = 0
    for (let n = 0; n < size; n++) { const a = (2 * Math.PI * hz * n) / RATE; re += samples[at + n] * Math.cos(a); im += samples[at + n] * Math.sin(a) }
    loud.push(Math.hypot(re, im) > 16000 * size / 8)
  }
  const found: string[] = []
  const first = loud.indexOf(true)
  for (let n = first; n < loud.lastIndexOf(true); n++) if (!loud[n]) { const from = n; while (!loud[n]) n++; found.push(`${n - from}@${from - first}`) }
  return `${found.join(' ') || 'none'} of ${loud.lastIndexOf(true) - first}`
}
for (const CLIP of ['zz-silent.webm', 'zz-clip.webm'])
for (const [variant, probe] of [['main', { off: true }], ['eased', {}]] as const)
for (const sound of ['raised', 'cleaned'] as const)
for (const steady of [false, true])
  test(`heard ${CLIP} ${sound} ${variant} ${steady ? 'steady' : 'bursts'}`, async ({ page }) => {
    test.setTimeout(50_000)
    await page.addInitScript((probe) => Object.assign(window, { probe }), probe)
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: CLIP, mimeType: 'video/webm', buffer: await readFile(`e2e/fixtures/${CLIP}`) },
      { name: 'tone.wav', mimeType: 'audio/wav', buffer: wav(6, steady, sound === 'raised' ? 8000 : 16000) },
    ])
    await page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true }).click()
    await page.getByRole('button', { name: 'Add tone.wav to timeline', exact: true }).click()
    if (sound === 'raised') {
      const volume = page.getByRole('spinbutton', { name: 'Volume of audio track tone.wav at position 1 (0 to 4)' })
      await volume.fill('2')
      await volume.press('Enter')
    } else await page.getByRole('checkbox', { name: 'Clean up voice of audio track tone.wav at position 1' }).check()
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
        const from = clip.currentTime
        const at = [0.3, 0.6, 1, 1.5, 2, 2.4]
        const offs: number[][] = at.map(() => [])
        for (let n = 0; n < 500 && clip.currentTime < from + 2.55; n++) {
          const i = at.findIndex((t) => Math.abs(clip.currentTime - from - t) < 0.12)
          if (i >= 0) offs[i].push(track.currentTime - clip.currentTime)
          await new Promise(requestAnimationFrame)
        }
        return offs.map((of) => (1000 * of.sort((a, b) => a - b)[Math.floor(of.length / 2)]).toFixed(0)).join(' ')
      })
      await page.getByRole('button', { name: 'Pause preview' }).click()
      await page.waitForTimeout(300)
      parec?.kill()
      const raw = Buffer.concat(parts)
      const samples = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + 2 * Math.floor(raw.length / 2)))
      const [clip, track] = steady ? [[], []] : [1000, 4000].map((hz) => onsets(samples, hz))
      console.log(`PROBE ${test.info().project.name} ${CLIP} ${sound} ${variant} ${steady ? 'steady' : 'bursts'} | ${from} | ${clocks} | ${steady ? `holes ${holes(samples, 4000)}` : `heard ${late(track, clip)}`}`)
    }
    for (const at of ['2.5', '1', '0']) {
      await page.getByRole('slider', { name: 'Seek within sequence' }).fill(at)
      await play(`from ${at}`)
      if (at === '0') await play(`on from there, after ${at}`)
    }
  })

// Over cuts: the Preview waits at each, and the track does not.
for (const [variant, probe] of [['main', { off: true }], ['eased', {}]] as const)
  test(`cuts ${variant}`, async ({ page }) => {
    test.setTimeout(50_000)
    await page.addInitScript((probe) => Object.assign(window, { probe }), probe)
    await page.goto('./')
    const CLIP = 'joins-silent.webm'
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: CLIP, mimeType: 'video/webm', buffer: await readFile(`e2e/fixtures/${CLIP}`) },
      { name: 'tone.wav', mimeType: 'audio/wav', buffer: wav(9, true) },
    ])
    for (const position of [1, 2, 3, 4, 5]) {
      await page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true }).click()
      for (const [side, at] of [['out', 1.7 * position], ['in', 1.7 * position - 1.1]] as const) {
        const field = page.getByRole('spinbutton', { name: `Trim ${side} point of ${CLIP} at position ${position} in seconds`, exact: true })
        await field.fill(at.toFixed(1))
        await field.press('Enter')
      }
    }
    await page.getByRole('button', { name: 'Add tone.wav to timeline', exact: true }).click()
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill('0')
    let parec: ReturnType<typeof spawn> | null = spawn('parec', ['-d', 'e2e_null.monitor', '--format=s16le', `--rate=${RATE}`, '--channels=1', '--latency-msec=20'])
    const parts: Buffer[] = []
    parec.stdout!.on('data', (part: Buffer) => parts.push(part))
    parec.on('error', () => { parec = null })
    await page.waitForTimeout(700)
    await page.getByRole('button', { name: 'Play preview' }).click()
    const read = await page.evaluate(async () => {
      const slider = document.querySelector<HTMLInputElement>('input[aria-label="Seek within sequence"]')!
      const track = document.querySelector<HTMLMediaElement>('[data-testid="preview-audio-0"]')!
      let seeks = 0
      const since = performance.now()
      const sought: string[] = []
      track.addEventListener('seeking', () => { seeks++; sought.push(Number(slider.value).toFixed(2)) })
      let frames = 0, off = 0, changes = 0, last = 1
      const offs: number[][] = Array.from({ length: 6 }, () => [])
      while (Number(slider.value) < 5.4 && performance.now() - since < 20000) {
        await new Promise(requestAnimationFrame)
        frames++
        if (track.playbackRate !== 1) off++
        if (track.playbackRate !== last) { changes++; last = track.playbackRate }
        offs[Math.floor(Number(slider.value))]?.push(track.currentTime - Number(slider.value))
      }
      return `seeks ${seeks} (${sought.join(' ')}), not at 1x for ${((100 * off) / frames).toFixed(0)} %, ${changes} changes, off by second ${offs.map((of) => (1000 * of.sort((a, b) => a - b)[Math.floor(of.length / 2)]).toFixed(0)).join(' ')}`
    })
    await page.getByRole('button', { name: 'Pause preview' }).click().catch(() => {})
    await page.waitForTimeout(300)
    parec?.kill()
    const raw = Buffer.concat(parts)
    const samples = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + 2 * Math.floor(raw.length / 2)))
    console.log(`PROBE ${test.info().project.name} cuts ${variant} | ${read} | ${raw.length > 0 ? `holes ${holes(samples, 4000)}` : 'not recorded'}`)
  })
