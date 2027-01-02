import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'
// A measurement for #1647, not to be merged: which picture an element shows as it begins to play, that was cued while it was hidden.
const WAYS = {
  'as the app': { cue: 'hidden', seek: true, show: 'after' },
  'shown first': { cue: 'hidden', seek: true, show: 'before' },
  'cued in view': { cue: 'shown', seek: true, show: 'after' },
  'never cued': { cue: 'no', seek: true, show: 'after' },
  'cued, no seek at the start': { cue: 'hidden', seek: false, show: 'after' },
  'in view, no seek at the start': { cue: 'shown', seek: false, show: 'after' },
  'opacity 0, as the app': { cue: 'opacity', seek: true, show: 'after' },
  'opacity 0, no seek': { cue: 'opacity', seek: false, show: 'after' },
} as const
for (const file of ['sound', 'silent']) for (const [name, way] of Object.entries(WAYS)) for (const wait of [1000, 3000])
  test(`HID ${file} | ${name} | ${wait}`, async ({ page, browserName }) => {
    await page.goto('./')
    const rows = await page.evaluate(async ({ b64, way, wait }) => {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
      document.body.innerHTML = '<div id="card" style="position:fixed;inset:0;width:320px;height:180px"></div>'
      const card = document.querySelector<HTMLElement>('#card')!
      const hide = (on: boolean) => { if (way.cue === 'opacity') card.style.opacity = on ? '0' : '1'; else card.style.visibility = on ? 'hidden' : 'visible' }
      const el = document.createElement('video'); el.src = url; el.preload = 'auto'
      hide(way.cue !== 'shown'); card.append(el)
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
      await new Promise((r) => (el.oncanplaythrough = r))
      await sleep(500)
      if (way.cue !== 'no') { el.currentTime = 1.4; await sleep(wait) }
      if (way.cue === 'shown') hide(false)
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
      const c = canvas.getContext('2d', { willReadFrequently: true })!
      const rows: string[] = []
      const t0 = performance.now()
      const look = () => {
        c.clearRect(0, 0, 1, 1)
        c.drawImage(el, 100, 60, 32, 32, 0, 0, 1, 1)
        const [r, g, , a] = c.getImageData(0, 0, 1, 1).data
        const n = a === 0 ? -1 : 10 * Math.round(r / 25) + Math.round(g / 25)
        rows.push(`${Math.round(performance.now() - t0)}:${n}${el.seeking ? 's' : ''}@${el.currentTime.toFixed(3)}`)
      }
      look()
      const frame = () => new Promise((r) => requestAnimationFrame(r))
      await frame()
      if (way.show === 'before') hide(false)
      if (way.seek) el.currentTime = 1.413
      void el.play()
      hide(false)
      for (let n = 0; n < 45; n++) { await frame(); await sleep(0); look() }
      return rows
    }, { b64: (await readFile(`e2e/fixtures/zz-coded-${file}.webm`)).toString('base64'), way, wait })
    // The picture due at 1.4 s is number 21.
    const ahead = rows.slice(1).map((r) => { const [, n, at] = /:(-?\d+)s?@([\d.]+)/.exec(r)!; return Number(n) - Math.floor(Number(at) * 15 + 0.01) })
    console.log(`ROW ${browserName} ${test.info().title} | ahead at most ${Math.max(...ahead)} for ${ahead.filter((a) => a > 1).length} looks | ${rows.slice(0, 24).join(' ')}`)
  })
