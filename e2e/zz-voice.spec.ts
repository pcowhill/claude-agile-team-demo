import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { holdSeeks } from './holdSeeks'

/** #1634's second review: why music can read as up before a voice's end in the file. When each is told to, and when it is heard. Not to be merged. */
test('voice and overlay', async ({ page }, info) => {
  test.setTimeout(90_000)
  await page.goto('./')
  await holdSeeks(page, 650)
  const fixture = async (name: string) => (await readFile(join('e2e', 'fixtures', name))).toString('base64')
  const r = await page.evaluate(async ({ tone, silent }) => {
    const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
    const urlOf = (base64: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
    const toneUrl = urlOf(tone), silentUrl = urlOf(silent)
    const quiet = (id: string, inPoint: number, outPoint: number) => ({ id, clipId: 's', name: 's', url: silentUrl, kind: 'video', duration: 9.7, inPoint, outPoint })
    const music = { id: 'm', clipId: 't', name: 't', url: toneUrl, duration: 5.008, offset: 0.1, inPoint: 0.3, outPoint: 2 }
    const told = { play: 0, playing: 0, pause: 0, pausedAt: 0, up: 0 }
    const proto = HTMLMediaElement.prototype
    const { play, pause } = proto
    const isVoice = (element: HTMLMediaElement) => element instanceof HTMLAudioElement && element.currentTime > 2.4
    proto.play = function (this: HTMLMediaElement) {
      if (isVoice(this) && told.play === 0) { told.play = performance.now(); this.addEventListener('playing', () => (told.playing = performance.now()), { once: true }) }
      return play.call(this)
    }
    proto.pause = function (this: HTMLMediaElement) {
      if (isVoice(this) && !this.paused && told.play > 0 && told.pause === 0) { told.pause = performance.now(); told.pausedAt = this.currentTime }
      pause.call(this)
    }
    const volume = Object.getOwnPropertyDescriptor(proto, 'volume')!
    Object.defineProperty(proto, 'volume', { ...volume, set(value: number) {
      if (this instanceof HTMLVideoElement && told.play > 0 && told.up === 0 && value > 0.26 && !this.paused && this.currentTime < 2.4) told.up = performance.now()
      volume.set!.call(this, value)
    } })
    const made = {
      entries: [quiet('a', 0.8, 1.3), quiet('c', 5, 7)], transitions: [],
      audioTracks: [{ ...music, id: 'v', offset: 1, inPoint: 2.5, outPoint: 3, duck: true }],
      videoOverlays: [{ ...music, kind: 'video', x: 0.5, y: 0.5, width: 0.4, height: 0.4 }],
    }
    const file = await exportTimeline(made as unknown as Parameters<typeof exportTimeline>[0])
    const audio = new AudioContext({ sampleRate: 48000 })
    const data = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
    await audio.close()
    const levelsOf = (hz: number) => {
      const turn = 2 * Math.cos((2 * Math.PI * hz) / 48000)
      const levels: number[] = []
      for (let from = 0; from + 480 <= data.length; from += 96) {
        let one = 0, two = 0
        for (let n = from; n < from + 480; n++) [one, two] = [data[n] + turn * one - two, one]
        levels.push((2 * Math.sqrt(Math.max(0, one * one + two * two - turn * one * two))) / 480 / 0.3)
      }
      return levels
    }
    return { music: levelsOf(500), voice: levelsOf(2600), told }
  }, { tone: await fixture('tone-changes.webm'), silent: await fixture('joins-silent.webm') })
  const first = r.voice.findIndex((level) => level > 0.5)
  const last = r.voice.slice(0, first + 300).findLastIndex((level) => level > 0.5)
  const low = r.music.findIndex((level, n) => n > first + 20 && level > 0.28)
  const t = r.told
  console.log(`V ${info.project.name} worst ${Math.max(...r.music.slice(first + 20, last - 20)).toFixed(2)} voice ${((last - first) * 0.002).toFixed(3)} upBeforeVoiceEnds ${((last - low) * 0.002).toFixed(3)} told: start ${((t.playing - t.play) / 1000).toFixed(3)} length ${((t.pause - t.play) / 1000).toFixed(3)} pausedAt ${t.pausedAt.toFixed(3)} upAfterPause ${((t.up - t.pause) / 1000).toFixed(3)}`)
  expect(first).toBeGreaterThan(0)
})
