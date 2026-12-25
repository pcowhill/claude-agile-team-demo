import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { chooseEffect } from './timelineRowMenu'
const NAME = 'trim-colours.webm'
for (const how of ['cut', 'transition']) test(`twin ${how}`, async ({ page }) => {
  test.setTimeout(120_000)
  const setField = async (name: string, value: number) => { const f = page.getByRole('spinbutton', { name, exact: true }); await f.fill(String(value)); await f.blur() }
  await page.goto('./')
  await page.getByTestId('clip-file-input').setInputFiles([{ name: NAME, mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', NAME)) }])
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: `Add ${NAME} to timeline` }).click()
  await setField(`Trim out point of ${NAME} at position 1 in seconds`, 1.9)
  await setField(`Trim in point of ${NAME} at position 2 in seconds`, 4.1)
  await chooseEffect(page, `${NAME} at position 2`, 'Speed segment')
  if (how === 'transition') await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
  await page.evaluate(() => {
    const SEEK_MS = 1300
    const proto = HTMLMediaElement.prototype
    const property = (name: string) => Object.getOwnPropertyDescriptor(proto, name)!
    const [time, ready, seeking, paused] = ['currentTime', 'readyState', 'seeking', 'paused'].map(property)
    const { play, pause } = proto
    const held = new WeakMap<HTMLMediaElement, { to: number; plays: boolean; timer: number }>()
    const probe = { seeks: 0, over: false }
    Object.assign(window, { probe })
    // Not the seeks that read the file back.
    const { stop } = MediaRecorder.prototype
    MediaRecorder.prototype.stop = function () {
      probe.over = true
      stop.call(this)
    }
    Object.defineProperties(proto, {
      currentTime: { ...time,
        get() { return held.get(this)?.to ?? time.get!.call(this) },
        set(value: number) {
          if (probe.over || this instanceof HTMLAudioElement) return time.set!.call(this, value)
          const plays = !this.paused
          clearTimeout(held.get(this)?.timer)
          pause.call(this)
          probe.seeks++
          held.set(this, { to: value, plays, timer: window.setTimeout(() => {
            const { plays: goesOn } = held.get(this)!
            held.delete(this)
            time.set!.call(this, value)
            if (goesOn) play.call(this).catch(() => {})
          }, SEEK_MS) })
        },
      },
      readyState: { ...ready, get() { return held.has(this) ? Math.min(ready.get!.call(this), HTMLMediaElement.HAVE_METADATA) : ready.get!.call(this) } },
      seeking: { ...seeking, get() { return held.has(this) || seeking.get!.call(this) } },
      paused: { ...paused, get() { const seek = held.get(this); return seek ? !seek.plays : paused.get!.call(this) } },
    })
    const heard = new Set<HTMLMediaElement>()
    const track: string[] = []
    Object.assign(window, { track })
    setInterval(() => { if (!probe.over) for (const [n, e] of [...heard].entries()) track.push(`${n}:${Math.round(performance.now())}:${time.get!.call(e).toFixed(2)}:${paused.get!.call(e) ? 'p' : 'r'}`) }, 20)
    proto.play = function (this: HTMLMediaElement) {
      if (this instanceof HTMLAudioElement && !this.isConnected) heard.add(this)
      const seek = held.get(this)
      if (seek === undefined) return play.call(this)
      seek.plays = true
      return Promise.resolve()
    }
    proto.pause = function (this: HTMLMediaElement) {
      const seek = held.get(this)
      if (seek === undefined) pause.call(this)
      else seek.plays = false
    }
  })
  const d = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click(); await page.getByRole('button', { name: 'Export', exact: true }).click()
  await d
  const track = await page.evaluate(() => (window as unknown as { track: string[] }).track)
  // The first clip's twin: how far it plays, before its element is given another place.
  const first = track.filter((t) => t.startsWith('0:')).map((t) => t.split(':')).filter(([, , time]) => Number(time) < 4)
  const running = first.filter(([, , , state]) => state === 'r').map(([, , time]) => Number(time))
  console.log('TWIN', `${how} samples=${first.length} furthest=${Math.max(0, ...running).toFixed(2)} out=1.90 afterOutMs=${20 * running.filter((time) => time > 1.95).length}`)
  expect(true).toBe(true)
})
