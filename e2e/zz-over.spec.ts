import { expect, test } from '@playwright/test'
import { tonesWebm } from './previewSound'
import { holdSeeks } from './holdSeeks'
import { chooseClipAction } from './clipMenu'
for (const sound of [true, false]) test(`overlay after a wait, sound=${sound}`, async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'a.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [440], 0.1, 2200) },
    { name: 'b.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [440], 0.1, 3500) },
    { name: 'over.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, sound ? [900] : [], 0.2, 6000) },
  ])
  await page.getByRole('button', { name: 'Add a.webm to timeline' }).click(); await page.getByRole('button', { name: 'Add b.webm to timeline' }).click()
  for (const [f, v] of [['Trim out point of a.webm at position 1 in seconds', '1.9'], ['Trim in point of b.webm at position 2 in seconds', '1']]) { const i = page.getByRole('spinbutton', { name: f, exact: true }); await i.fill(v); await i.blur() }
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
    setInterval(() => log.push(`${at()}[${seen.map((e, i) => `${i}:${e.currentTime.toFixed(2)}p${+e.paused}s${+e.seeking}r${e.readyState}`).join(' ')}]`), 200)
  })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  await d
  const log = await page.evaluate(() => (window as unknown as { log: string[] }).log)
  const start = log.findIndex((l) => l.includes(':play@'))
  const ends = [...log].reverse().find((l) => /\[0:/.test(l) && !/:0\.00p1s0r0/.test(l)) ?? ''
  console.log(`OVER ${test.info().project.name} sound=${sound} END ${ends} | ${log.slice(start).join(' ')}`)
  expect(1).toBe(1)
})
