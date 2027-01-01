import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { scanExportedFrames } from './decodedFrame'
import { holdSeeks } from './holdSeeks'
import { tonesWav } from './previewSound'

const KINDS = ['plain', 'music', 'pause', 'fast', 'slate', 'inTransition', 'audioOnly', 'covered', 'overlay'] as const

for (const ms of [0, 200, 1000]) for (const kind of KINDS) {
  test(`opening ${kind}, seeks ${ms}`, async ({ page, context }) => {
    test.setTimeout(90_000)
    await page.goto('./')
    if (ms > 0) await holdSeeks(page, ms)
    const result = await page.evaluate(async ({ video, music, kind }) => {
      const { exportTimeline, AUDIO_WEBM_CONTAINER } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
      const { totalDuration } = (await import(/* @vite-ignore */ new URL('src/lib/timeline.ts', document.baseURI).href)) as typeof import('../src/lib/timeline')
      const urlOf = (base64: string, type: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type }))
      const url = urlOf(video, 'video/webm')
      const clip = (id: string, inPoint: number, outPoint: number, more = {}) => ({ id, clipId: 'c', name: 'clip', url, kind: 'video', duration: 10.5, inPoint, outPoint, ...more })
      const region = { id: 'r', left: 0, top: 0, width: 1, height: 1, start: 2.6, end: 3, style: 'solid', color: '#0000ff' }
      const made = {
        plain: { entries: [clip('a', 2.6, 3.8)] },
        music: { entries: [clip('a', 2.6, 3.8, { muted: true })], audioTracks: [{ id: 'm', clipId: 'm', name: 'music', url: urlOf(music, 'audio/wav'), duration: 20, offset: 0, inPoint: 0.5, outPoint: 20 }] },
        pause: { entries: [clip('a', 2.6, 3.8)], remaps: [{ id: 'p', entryId: 'a', kind: 'pause', at: 0, hold: 0.5 }] },
        fast: { entries: [clip('a', 4.6, 6.3)], remaps: [{ id: 's', entryId: 'a', kind: 'speed', start: 0, end: 1.2, factor: 2 }] },
        slate: { entries: [{ id: 's', kind: 'slate', name: 'slate', clipId: 's', url: '', color: '#000000', duration: 0.5, inPoint: 0, outPoint: 0.5 }, clip('a', 2.6, 3.8)] },
        inTransition: { entries: [clip('a', 2.6, 3.8), clip('b', 4.6, 6.3)], transitions: [{ id: 't', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.6 }] },
        audioOnly: { entries: [clip('a', 2.6, 3.8)] },
        covered: { entries: [clip('a', 2.6, 3.8, { redactions: [region] })] },
        overlay: { entries: [clip('a', 2.6, 3.8)], videoOverlays: [{ ...clip('o', 7.1, 8.3, { muted: true }), offset: 0, x: 0.5, y: 0, width: 0.5, height: 1 }] },
      }[kind]
      const timeline = made as unknown as Parameters<typeof exportTimeline>[0]
      const range = kind === 'inTransition' ? { start: 0.8, end: 2 } : undefined
      const total = range === undefined ? totalDuration(timeline) : range.end - range.start
      let started = 0, recorded = 0
      const { start, stop } = MediaRecorder.prototype
      MediaRecorder.prototype.start = function (...slice) { started = performance.now(); start.apply(this, slice) }
      MediaRecorder.prototype.stop = function () { recorded = (performance.now() - started) / 1000; stop.call(this) }
      const from = performance.now()
      const file = await exportTimeline(timeline, { range, ...(kind === 'audioOnly' && { audioOnly: true, container: AUDIO_WEBM_CONTAINER }) })
      const took = (performance.now() - from) / 1000
      const audio = new AudioContext()
      const buffer = await audio.decodeAudioData(await file.arrayBuffer())
      await audio.close()
      const begins = buffer.getChannelData(0).findIndex((sample) => Math.abs(sample) > 0.05) / buffer.sampleRate
      let binary = ''
      for (const byte of new Uint8Array(await file.arrayBuffer())) binary += String.fromCharCode(byte)
      return { over: recorded - total, begins, took, file: btoa(binary) }
    }, { video: (await readFile(join('e2e', 'fixtures', 'joins.webm'))).toString('base64'), music: tonesWav([440], 0.2, 20).toString('base64'), kind })
    let red = 0, first = '', bare = 0
    if (kind !== 'audioOnly') {
      const scan = await scanExportedFrames(await context.newPage(), Buffer.from(result.file, 'base64'), { left: { x: 0.1, y: 0.2, width: 0.3, height: 0.5 }, right: { x: 0.6, y: 0.2, width: 0.3, height: 0.5 } }, 1 / 60)
      red = scan.frames.filter(({ bands }) => bands.left.r > 40 || bands.right.r > 40).length
      bare = kind === 'covered' ? scan.frames.filter(({ time, bands }) => time < 0.3 && bands.left.b < 200).length : 0
      const { left, right } = scan.frames[0].bands
      first = [left, right].map(({ r, g, b }) => [r, g, b].map(Math.round).join()).join(' ')
    }
    console.log(`O ${kind} ${ms}: over ${result.over.toFixed(3)} begins ${result.begins.toFixed(3)} took ${result.took.toFixed(2)} red ${red} bare ${bare} first ${first}`)
    expect.soft(red).toBe(0)
    expect.soft(bare).toBe(0)
    expect.soft(result.begins - (kind === 'pause' || kind === 'slate' ? 0.5 : 0)).toBeLessThan(0.12)
    if (kind !== 'inTransition') expect.soft(result.over).toBeLessThan(0.15)
  })
}
