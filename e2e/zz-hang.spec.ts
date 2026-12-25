import { expect, test } from '@playwright/test'
import { tonesWav, tonesWebm } from './previewSound'
import { holdSeeks } from './holdSeeks'

for (const sound of [false, true]) for (const music of [false, true]) for (const held of [true, false])
  test(`hang sound=${sound} music=${music} held=${held}`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.goto('./')
    await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
    const tones = sound ? [440] : []
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: 'a.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, tones, 0.2, 2000) },
      { name: 'b.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, tones, 0.2, 3500) },
      { name: 'm.wav', mimeType: 'audio/wav', buffer: tonesWav([1000], 0.2, 8) },
    ])
    for (const name of ['a.webm', 'b.webm', ...(music ? ['m.wav'] : [])]) await page.getByRole('button', { name: `Add ${name} to timeline` }).click()
    const f = page.getByRole('spinbutton', { name: 'Trim in point of b.webm at position 2 in seconds', exact: true })
    await f.fill('1'); await f.blur()
    await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
    if (held) await holdSeeks(page)
    await page.evaluate(() => {
      const seen: HTMLVideoElement[] = []; const log: string[] = []; const from = performance.now()
      Object.assign(window, { log })
      const at = () => Math.round(performance.now() - from)
      const { play, pause } = HTMLVideoElement.prototype
      const id = (e: HTMLVideoElement) => { if (!seen.includes(e)) seen.push(e); return seen.indexOf(e) }
      HTMLVideoElement.prototype.play = function () { if (!this.isConnected) log.push(`${at()}#${id(this)}:play@${this.currentTime.toFixed(3)}`); return play.call(this) }
      HTMLVideoElement.prototype.pause = function () { if (!this.isConnected && !this.paused) log.push(`${at()}#${id(this)}:pause@${this.currentTime.toFixed(3)}`); pause.call(this) }
      let last = ''
      setInterval(() => { const now = seen.map((e, i) => `#${i}:${e.currentTime.toFixed(2)}/${e.duration.toFixed(2)} p${+e.paused} s${+e.seeking} r${e.readyState} x${e.playbackRate} e${+e.ended}`).join(' '); if (now !== last) log.push(`${at()} [${now}]`); last = now }, 400)
    })
    const d = page.waitForEvent('download', { timeout: 30_000 }).then(() => 'done', () => 'HUNG')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const end = await d; await page.waitForTimeout(0)
    const log = await page.evaluate(() => (window as unknown as { log: string[] }).log)
    console.log(`HANG ${test.info().project.name} sound=${sound} music=${music} held=${held} ${end} | ${log.slice(-40).join(' ; ')}`)
    expect(end).toBe('done')
  })
