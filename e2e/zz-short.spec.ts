import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
/** The kind and the time in ms of every block of a WebM. */
function blocks(file: Buffer) {
  const kinds: Record<number, string> = {}
  const out: [string, number][] = []
  let at = 0
  let cluster = 0
  let track = 0
  while (at < file.length) {
    const idLength = Math.clz32(file[at]) - 23
    const id = file.readUIntBE(at, idLength)
    at += idLength
    const sizeLength = Math.clz32(file[at]) - 23
    let size = file[at] & ((1 << (8 - sizeLength)) - 1)
    for (let i = 1; i < sizeLength; i++) size = size * 256 + file[at + i]
    at += sizeLength
    // Segment, Tracks, TrackEntry, Cluster and BlockGroup: into them.
    if ([0x18538067, 0x1654ae6b, 0xae, 0x1f43b675, 0xa0].includes(id)) continue
    if (id === 0xd7) track = file.readUIntBE(at, size)
    if (id === 0x83) kinds[track] = file[at] === 1 ? 'video' : 'audio'
    if (id === 0xe7) cluster = file.readUIntBE(at, size)
    if (id === 0xa3 || id === 0xa1) out.push([kinds[file[at] & 127], cluster + file.readInt16BE(at + 1)])
    at += size
  }
  return out
}
/** #1486's measurement, not for merging: how far a recorded file is short of what was asked for, and where that goes. */
for (const LONG of [0.4, 2]) for (const busy of [0, 40, 100]) for (let k = 0; k < 4; k++) test(`SHORT ${LONG} busy ${busy} ${k}`, async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const base64 = (await readFile(join('e2e', 'fixtures', 'trim-colours.webm'))).toString('base64')
  const runs = await page.evaluate(async ({ base64, busy, LONG }) => {
    const { exportTimeline } = (await import(/* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href)) as typeof import('../src/lib/exportVideo')
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
    if (busy) setInterval(() => { const t = performance.now(); while (performance.now() - t < busy); }, busy * 2)
    const Real = MediaRecorder
    let log = { start: 0, stop: 0 }
    window.MediaRecorder = class extends Real {
      start(...a: []) { log.start = performance.now(); super.start(...a) }
      stop() { log.stop = performance.now(); super.stop() }
    } as never
    const out = []
    for (let i = 0; i < 10; i++) {
      log = { start: 0, stop: 0 }
      const ticks: number[] = []
      const blob = await exportTimeline({
        entries: [{ id: 's', clipId: 'slate', name: 's', url: '', kind: 'slate', color: '#0000ff', duration: 5, inPoint: 0, outPoint: 5 }],
        videoOverlays: [{ id: 'o', clipId: 'c', name: 'o', url, duration: 6, inPoint: 0, outPoint: 5, offset: 0, x: 0, y: 0, width: 1, height: 1 }],
      } as never, { range: { start: 1, end: 1 + LONG }, onProgress: () => ticks.push(performance.now()) })
      let s = ''; for (const b of new Uint8Array(await blob.arrayBuffer())) s += String.fromCharCode(b)
      const video = document.createElement('video'); video.src = URL.createObjectURL(blob)
      const duration = await new Promise<number>((done) => { video.onloadedmetadata = () => { if (Number.isFinite(video.duration)) done(video.duration); else { video.ondurationchange = () => { if (Number.isFinite(video.duration)) done(video.duration) }; video.currentTime = Number.MAX_SAFE_INTEGER } } })
      out.push({ file: btoa(s), duration, recorded: log.stop - log.start, ticks: ticks.slice(0, -1).map((t) => t - log.start) })
    }
    return out
  }, { base64, busy, LONG })
  for (const [i, run] of runs.entries()) {
    const packets = blocks(Buffer.from(run.file, 'base64'))
    const f = (x: number) => (x * 1000).toFixed(0)
    const of = (kind: string) => packets.filter(([t]) => t === kind).map(([, ms]) => ms)
    console.log(`== ${LONG} busy ${busy}: length ${f(run.duration)}, recorder on ${run.recorded.toFixed(0)}, first/last tick ${run.ticks[0]?.toFixed(0)}/${run.ticks.at(-1)?.toFixed(0)}; pictures: ${of('video').join(' ')}; sound: ${of('audio').join(' ')}`)
  }
})
