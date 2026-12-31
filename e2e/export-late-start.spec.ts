import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { tonesWav } from './previewSound'

/**
 * What stands for long in an export and then plays (#1597). In Firefox an
 * element that has been paused for some 4.5 s takes as long to start as to
 * seek. So an overlay or a track that began later than that started late, was
 * sought, and could stay frozen or silent for seconds, and a clip stood on
 * after a Pause of that length. Each is cued again 3 s before it plays.
 *
 * One video has all of them, for some 6 s each: a clip and an overlay with a
 * Pause, and an overlay and a track that begin late. The speed segments have
 * the sound of the clip and of the late overlay come through elements of their
 * own in Firefox (#611). Chromium has no need of any of it, and is told here
 * that it does.
 *
 * The clip shows a green of 240 throughout, and the overlay with the Pause one
 * of 180 (`export-every-join.spec.ts` says what is in the file).
 */
test('what has stood for long in an export is cued again shortly before it plays, unseen (#1597)', async ({ page, browserName }) => {
  test.setTimeout(90_000)
  await page.goto('./')
  const { played, seen } = await page.evaluate(async ({ video, music, isChromium }) => {
    const { exportTimeline } = (await import(
      /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
    )) as typeof import('../src/lib/exportVideo')
    const urlOf = (base64: string, type: string) =>
      URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type }))
    const url = urlOf(video, 'video/webm')
    const timeline = {
      entries: [{ id: 'e', clipId: 'c', name: 'clip', url, kind: 'video', duration: 10.5, inPoint: 7.1, outPoint: 9.7 }],
      remaps: [
        { id: 'p', entryId: 'e', kind: 'pause', at: 1, hold: 6 },
        { id: 's', entryId: 'e', kind: 'speed', start: 2, end: 2.4, factor: 2 },
      ],
      videoOverlays: [
        {
          id: 'held', clipId: 'c', name: 'held', url, duration: 10.5, offset: 0, inPoint: 4.6, outPoint: 6.2,
          x: 0, y: 0, width: 0.25, height: 0.25, remaps: [{ id: 'q', kind: 'pause', at: 0.5, hold: 6 }],
        },
        {
          id: 'late', clipId: 'c', name: 'late', url, duration: 10.5, offset: 6.5, inPoint: 2.6, outPoint: 3.8,
          x: 0.75, y: 0.75, width: 0.25, height: 0.25, remaps: [{ id: 'r', kind: 'speed', start: 0.8, end: 1, factor: 2 }],
        },
      ],
      audioTracks: [{ id: 'm', clipId: 'm', name: 'music', url: urlOf(music, 'audio/wav'), duration: 5, offset: 6.5, inPoint: 1, outPoint: 3 }],
    } as unknown as Parameters<typeof exportTimeline>[0]

    // Each time that an element is played, how long it has stood there, in seconds.
    const cued = new WeakMap<HTMLMediaElement, number>()
    const played: { from: string; stood: number }[] = []
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () {
      const since = cued.get(this)
      if (this.paused && since !== undefined) {
        played.push({ from: `<${this.localName}> at ${this.currentTime.toFixed(1)}`, stood: (performance.now() - since) / 1000 })
      }
      return play.call(this)
    }
    const watched = <Kind extends HTMLMediaElement>(element: Kind) => {
      for (const event of ['seeked', 'pause']) element.addEventListener(event, () => cued.set(element, performance.now()))
      return element
    }

    // The middle of the frame and of the overlay with the Pause, as often as a frame is drawn.
    const seen: { clip: number; held: number }[] = []
    const { captureStream } = HTMLCanvasElement.prototype
    let over = false
    HTMLCanvasElement.prototype.captureStream = function (frameRate) {
      const copy = document.createElement('canvas')
      copy.width = 2
      copy.height = 1
      const context = copy.getContext('2d', { willReadFrequently: true })!
      const look = () => {
        if (over) return
        context.drawImage(this, this.width / 2, this.height / 2, 1, 1, 0, 0, 1, 1)
        context.drawImage(this, this.width / 8, this.height / 8, 1, 1, 1, 0, 1, 1)
        const { data } = context.getImageData(0, 0, 2, 1)
        seen.push({ clip: data[1], held: data[5] })
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
      return captureStream.call(this, frameRate)
    }
    await exportTimeline(timeline, {
      createVideo: () => watched(document.createElement('video')),
      createAudio: () => watched(document.createElement('audio')),
      ...(isChromium ? { capturedRateHonoured: false, readyFor: 4 } : {}),
    })
    over = true
    return { played, seen }
  }, {
    video: (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64'),
    music: tonesWav([440], 0.2, 5).toString('base64'),
    isChromium: browserName === 'chromium',
  })

  const report = played.map(({ from, stood }) => `${from} after ${stood.toFixed(2)} s`).join(', ')
  console.log(`[${browserName}] what has stood: ${report}`)
  // Where each goes on or begins: the clip and its sound, the overlay that is
  // held, the late one and its sound, and the track.
  for (const place of ['<video> at 8.1', '<audio> at 8.1', '<video> at 5.1', '<video> at 2.6', '<audio> at 2.6', '<audio> at 1.0']) {
    const last = played.findLast(({ from }) => from === place)
    expect.soft(last, `${place}, in ${report}`).toBeDefined()
    expect.soft(last?.stood, `seconds that ${place} has stood`).toBeLessThan(4.4)
  }
  // The pictures that are held stay on while they are cued again. The first
  // frames are of a canvas that nothing was drawn on.
  const drawn = seen.slice(seen.findIndex(({ clip }) => clip > 0) + 5, -5)
  expect(drawn.length).toBeGreaterThan(100)
  expect(Math.min(...drawn.map(({ clip }) => clip)), 'the least green of the clip, which has 240').toBeGreaterThan(225)
  expect(Math.min(...drawn.map(({ held }) => held)), 'the least green of the overlay, which has 180').toBeGreaterThan(165)
})
