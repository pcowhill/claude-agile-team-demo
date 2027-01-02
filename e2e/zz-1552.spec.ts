import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { holdSeeks, recordedFor } from './holdSeeks'
import { tonesWebm } from './previewSound'

// Measurement for #1552, not to be merged.
const FILES = ['sound-ends-first.webm', 'joins-sound-ends-first.webm', 'joins-silent.webm'] as const
/** Bare elements in an audio graph: what the clock does while paused, and after. */
test('bare', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  for (const name of FILES.slice(0, 2)) {
    const base64 = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    for (const routed of [true]) for (const from of name === 'sound-ends-first.webm' ? [0.5, 0.7, 0.8, 0.9, 0.95, 1, 1.05, 1.1] : [4.5, 4.8, 5, 5.1, 5.2, 5.25, 5.3, 5.35, 5.4]) for (const seeks of ['no']) for (const pauses of [12]) {
      const out = await page.evaluate(async ({ base64, routed, from, seeks, pauses }) => {
        const video = document.createElement('video')
        video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
        const context = new AudioContext()
        await context.resume()
        if (routed) context.createMediaElementSource(video).connect(context.destination)
        const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
        const sought = () => new Promise<number>((done) => { const t = performance.now(); video.addEventListener('seeked', () => done(Math.round(performance.now() - t)), { once: true }) })
        while (video.readyState < 4) await wait(20)
        const s0 = sought(); video.currentTime = from - 0.4; await s0
        await video.play()
        while (video.currentTime < from) await wait(5)
        video.pause()
        const stands = video.currentTime
        let seek = -1
        if (seeks === 'at pause') { const s = sought(); video.currentTime = stands; seek = await s }
        const paused: string[] = []
        for (let n = 0; n < pauses; n++) { paused.push((video.currentTime - stands).toFixed(3)); await wait(100) }
        if (seeks === 'at play') { const s = sought(); video.currentTime = stands; seek = await s }
        const t = performance.now()
        await video.play()
        const played: string[] = []
        for (let n = 0; n < 8; n++) { played.push(`${Math.round(performance.now() - t)}:${(video.currentTime - stands).toFixed(3)}`); await wait(n < 4 ? 10 : 50) }
        video.pause(); await context.close(); video.removeAttribute('src'); video.load()
        return `stands ${stands.toFixed(3)} seek ${seek} ms; paused ${paused.join(' ')}; played ${played.join(' ')}`
      }, { base64, routed, from, seeks, pauses })
      console.log(`BARE ${name} ${routed ? 'routed' : 'alone'} from ${from} seek ${seeks} ${pauses}: ${out}`)
    }
  }
})

const set = async (page: Page, name: string, value: string) => {
  const f = page.getByRole('spinbutton', { name, exact: true }); await f.fill(value); await f.blur(); await expect(f).toHaveValue(value)
}
const add = (page: Page, name: string) => page.getByRole('button', { name: `Add ${name} to timeline` }).click()
for (const name of [] as string[]) for (const held of [3000, 2200]) test(`overlay ${name} ${held}`, async ({ page }) => {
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
  const total = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
  await holdSeeks(page, held)
  await page.evaluate(() => {
    const seen: HTMLVideoElement[] = []; const log: string[] = []; const from = performance.now(); Object.assign(window, { log })
    const at = () => Math.round(performance.now() - from)
    const p = HTMLMediaElement.prototype; const { play, pause } = p
    const id = (e: HTMLMediaElement) => { const v = e as HTMLVideoElement; if (!seen.includes(v)) seen.push(v); return `${seen.indexOf(v)}${Math.abs(v.duration - 3.5) < 0.35 ? 'L' : ''}` }
    const mine = (e: HTMLMediaElement) => e instanceof HTMLVideoElement && !e.isConnected
    p.play = function () { if (mine(this)) log.push(`${at()}#${id(this)}:play@${this.currentTime.toFixed(3)}`); return play.call(this) }
    p.pause = function () { if (mine(this) && !this.paused) log.push(`${at()}#${id(this)}:pause@${this.currentTime.toFixed(3)}`); pause.call(this) }
    const time = Object.getOwnPropertyDescriptor(p, 'currentTime')!
    Object.defineProperty(p, 'currentTime', { ...time, set(v: number) { if (mine(this)) log.push(`${at()}#${id(this)}:set${v.toFixed(3)}from${this.currentTime.toFixed(3)}`); time.set!.call(this, v) } })
    setInterval(() => log.push(`${at()}[${seen.map((e, i) => `${i}:${e.currentTime.toFixed(2)}p${+e.paused}s${+e.seeking}`).join(' ')}]`), 100)
  })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  await d
  const log = await page.evaluate(() => (window as unknown as { log: string[] }).log)
  const start = log.findIndex((l) => l.includes(':play@'))
  console.log(`OVER ${test.info().project.name} ${name} held ${held} waited ${((await recordedFor(page)) - total).toFixed(2)} | ${log.slice(start).join(' ')}`)
})
