import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { holdSeeks, recordedFor } from './holdSeeks'
import { heardIn, tonesWebm } from './previewSound'
import { bytesSource } from '../src/lib/containerInfo'
import { readPictureTimes } from '../src/lib/filePictureTimes'

// A probe for the review of #1673. Not to be merged.
const setField = async (page: Page, name: string, value: string) => {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
  await expect(field).toHaveValue(value)
}
const add = (page: Page, name: string) => page.getByRole('button', { name: `Add ${name} to timeline` }).click()

for (const clips of [3000, 2200]) for (const own of [0, 200, 400, 1000, 3000]) {
  test(`probe: clips ${clips}, overlay ${own}`, async ({ page }, info) => {
    test.setTimeout(120_000)
    await page.goto('./')
    await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: 'first.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [], 0.1, 2200) },
      { name: 'second.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [], 0.1, 6500) },
      { name: 'over.webm', mimeType: 'video/webm', buffer: await readFile(join('e2e', 'fixtures', 'joins-sound-ends-first.webm')) },
    ])
    await add(page, 'first.webm')
    await add(page, 'second.webm')
    await setField(page, 'Trim out point of first.webm at position 1 in seconds', '1.9')
    await setField(page, 'Trim in point of second.webm at position 2 in seconds', '1')
    await chooseClipAction(page, 'over.webm', 'Add as overlay')
    const total = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
    await page.evaluate((own) => {
      Object.assign(window, { ownHold: (e: HTMLMediaElement) => (!e.isConnected && Math.abs(e.duration - 9.7) < 0.2 ? own : null) })
    }, own)
    await holdSeeks(page, clips)
    await page.evaluate(() => {
      const log: string[] = []
      Object.assign(window, { log })
      const proto = HTMLMediaElement.prototype
      const time = Object.getOwnPropertyDescriptor(proto, 'currentTime')!
      const { pause } = proto
      const is = (e: HTMLMediaElement) => !e.isConnected && Math.abs(e.duration - 9.7) < 0.2
      Object.defineProperty(proto, 'currentTime', { ...time, set(value: number) {
        if (is(this)) log.push(`${this.paused ? 'paused' : 'PLAYING'} ${this.currentTime.toFixed(2)}>${value.toFixed(2)}`)
        time.set!.call(this, value)
      } })
      proto.pause = function () {
        if (is(this) && !this.paused) log.push(`stop ${this.currentTime.toFixed(2)}`)
        pause.call(this)
      }
    })
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Project…' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const file = await readFile(await (await downloadPromise).path())
    const [tone] = await heardIn(page, file, [[500, 900, 1300, 2600]])
    const runs: [number, number][] = []
    for (const at of tone) {
      const on = at < 0 ? 0 : 1
      if (runs.at(-1)?.[0] === on) runs.at(-1)![1]++
      else runs.push([on, 1])
    }
    const log = await page.evaluate(() => (window as unknown as { log: string[] }).log)
    console.log(`PROBE ${info.project.name} clips=${clips} own=${own} wait=${((await recordedFor(page)) - total).toFixed(2)} heard=${(tone.filter((at) => at >= 0).length / 100).toFixed(2)} runs=${runs.map(([on, n]) => (on ? '+' : '-') + (n / 100).toFixed(2)).join(' ')} | ${log.join('; ')}`)
  })
}

test('probe: recordings', async ({ page }, info) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const ends: string[] = []
  for (let i = 0; i < 6; i++) {
    const [times] = (await readPictureTimes(bytesSource(new Uint8Array(await tonesWebm(page, [440], 0.1, 2000 + i * 130)))))!
    ends.push(`${times.shown.at(-1)!.toFixed(2)}/${(times as { lastSound?: number }).lastSound?.toFixed(2)}`)
  }
  console.log(`PROBE-REC ${info.project.name} picture/sound ${ends.join(' ')}`)
})
