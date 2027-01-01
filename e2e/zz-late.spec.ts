import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

/**
 * #1528: for every frame that an export composes, which picture of the clip it
 * has and where the sequence stands. Each picture has its number in ten columns
 * of black and white, and the progress bar says the time.
 */
const OUT = 3
for (const rate of [1, 2, 4, 8]) for (const fps of [1, 10, 30]) for (const sound of ['', '-sound']) {
  test(`late ${rate}x ${fps}fps${sound}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    await page.goto('./')
    const seen = await page.evaluate(async ({ video, rate, out }) => {
      const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(video), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
      const timeline = {
        entries: [{ id: 'e', clipId: 'c', name: 'clip', url, kind: 'video', duration: 27, inPoint: 0.5, outPoint: 0.5 + out * rate }],
        remaps: rate === 1 ? [] : [{ id: 's', entryId: 'e', kind: 'speed', start: 0, end: out * rate, factor: rate }],
        progressBar: { position: 'bottom', thickness: 0.05, color: '#ffffff', trackColor: '#000000', trackOpacity: 1, chapterTicks: false },
      } as unknown as Parameters<typeof exportTimeline>[0]
      const seen: { at: number; now: number; picture: number }[] = []
      let canvas: HTMLCanvasElement | null = null
      const { captureStream } = HTMLCanvasElement.prototype
      HTMLCanvasElement.prototype.captureStream = function (...rate) { canvas = this; return captureStream.apply(this, rate) }
      const { drawImage } = CanvasRenderingContext2D.prototype
      let due = false
      const read = () => {
        due = false
        const context = canvas!.getContext('2d')!
        const { width, height } = canvas!
        const row = context.getImageData(0, Math.round(height * 0.4), width, 1).data
        let picture = 0
        for (let bit = 0; bit < 10; bit++) if (row[4 * Math.round(((bit + 0.5) * width) / 10)] > 128) picture += 2 ** bit
        const bar = context.getImageData(0, height - 4, width, 1).data
        let filled = 0
        for (let x = 0; x < width; x++) filled += bar[4 * x] / 255
        seen.push({ at: (filled / width) * out, now: performance.now(), picture })
      }
      CanvasRenderingContext2D.prototype.drawImage = function (...args: unknown[]) {
        if (this.canvas === canvas && !due) { due = true; queueMicrotask(read) }
        return (drawImage as (...args: unknown[]) => void).apply(this, args)
      }
      await exportTimeline(timeline, { frame: { width: 640, height: 360 } })
      return seen
    }, { video: (await readFile(join('e2e', 'fixtures', `zz-n${fps}${sound}.webm`))).toString('base64'), rate, out: OUT })
    const begins = (picture: number) => 0.007 + picture / fps
    // How long ago, in the file's time, the picture on a frame gave way to the next; and how long before its time one is on.
    const late = seen.map(({ at, picture }) => (0.5 + at * rate - begins(picture + 1)) / rate)
    const early = seen.map(({ at, picture }) => (begins(picture) - 0.5 - at * rate) / rate)
    // The longest that a late picture stays on, by the clock on the wall.
    let longest = 0
    let since: number | null = null
    for (const [index, { now }] of seen.entries()) {
      if (late[index] > 0.001) { since ??= now; longest = Math.max(longest, now - since) } else since = null
    }
    console.log(`N ${info.project.name} ${rate} ${fps}${sound} frames ${seen.length} late ${late.filter((by) => by > 0.001).length} over33 ${late.filter((by) => by > 1 / 30).length} most ${Math.round(1000 * Math.max(...late))} stays ${Math.round(longest)} early ${Math.round(1000 * Math.max(...early))} mid ${late.filter((by, index) => by > 1 / 30 && seen[index].at < OUT - 0.07).length} midmost ${Math.round(1000 * Math.max(...late.filter((_, index) => seen[index].at < OUT - 0.07)))}`)
    if (late.some((by) => by > 1 / 30)) console.log(`W ${info.project.name} ${rate} ${fps}${sound} ` + late.flatMap((by, index) => (by > 1 / 30 ? [[...[-2, -1, 0, 1, 2].map((near) => seen[index + near]).map((one) => (one === undefined ? '-' : `${Math.round(one.now - seen[0].now)}:${one.at.toFixed(3)}:${one.picture}`))].join(' ') + ` by ${Math.round(1000 * by)}`] : [])).slice(0, 4).join(' | '))
    expect(seen.length).toBeGreaterThan(30)
  })
}
