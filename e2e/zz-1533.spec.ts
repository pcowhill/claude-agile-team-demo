import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@playwright/test'
// Not to be merged. Where the time goes as a clip starts (#1533).
test('start', async ({ page, browserName }) => {
  test.setTimeout(900_000)
  await page.goto('./')
  for (const name of ['trim-colours.webm', 'one-a-second.webm']) {
    const base64 = (await readFile(join('e2e', 'fixtures', name))).toString('base64')
    for (const graph of [true, false]) {
      for (const how of ['pause', 'playing', 'other', 'other-again', 'other-warm']) {
        const out = await page.evaluate(async ({ base64, graph, how }) => {
          const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
          const context = new AudioContext()
          await context.resume()
          const dest = context.createMediaStreamDestination()
          const once = (el: EventTarget, type: string) => new Promise((r) => el.addEventListener(type, r, { once: true }))
          const make = async () => {
            const el = document.createElement('video')
            el.preload = 'auto'; el.playsInline = true
            if (graph) context.createMediaElementSource(el).connect(dest)
            el.src = url
            await once(el, 'loadeddata')
            return el
          }
          const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180
          const c2d = canvas.getContext('2d')!
          const rec = new MediaRecorder(new MediaStream([...canvas.captureStream(30).getTracks(), ...dest.stream.getTracks()]))
          rec.start()
          let [a, b] = [await make(), await make()]
          const raf = () => new Promise((r) => requestAnimationFrame(r))
          const seek = async (el: HTMLVideoElement, t: number) => { const s = once(el, 'seeked'); el.currentTime = t; await s }
          await seek(a, 0.5); await a.play()
          const rows: Record<string, number>[] = []
          let trace: number[][] = []
          for (let k = 0; k < 14; k++) {
            const into = k % 2 ? 0.6 : 3.2
            // Let the one that plays run for 0.7 s; the other gets ready.
            if (how.startsWith('other')) {
              await seek(b, into)
              // Again: it has played there for a moment, so that it has all it needs.
              if (how === 'other-again') { await b.play(); await new Promise((r) => setTimeout(r, 150)); b.pause(); await seek(b, into) }
              if (how === 'other-warm') { b.playbackRate = 1; await seek(b, into - 0.3) }
            }
            for (const end = performance.now() + 700; performance.now() < end;) { await raf(); c2d.drawImage(a, 0, 0, 320, 180) }
            if (how === 'other-warm') { void b.play(); for (const end = performance.now() + 300; performance.now() < end;) { await raf(); c2d.drawImage(a, 0, 0, 320, 180) } }
            const cut = performance.now(), at = () => performance.now() - cut
            const row: Record<string, number> = {}
            let el = a
            if (how === 'pause') { a.pause(); await seek(a, into); row.seeked = at(); void a.play().then(() => (row.play = at())) }
            else if (how === 'playing') { await seek(a, into); row.seeked = at() }
            else { a.pause(); el = b; void b.play().then(() => (row.play = at())); [a, b] = [b, a] }
            const t: number[][] = []
            while (at() < 600) {
              const clock = (el.currentTime - into) * 1000
              if (row.move === undefined && Math.abs(clock) > 1) { row.move = at(); row.to = clock }
              t.push([Math.round(at()), Math.round(clock)])
              if (at() > 400) (row.late ??= at() - clock)
              c2d.drawImage(el, 0, 0, 320, 180)
              await raf()
            }
            rows.push(row); trace = t
          }
          rec.stop(); await context.close()
          for (const el of [a, b]) { el.pause(); el.removeAttribute('src'); el.load() }
          const stat = (key: string) => { const v = rows.slice(2).map((r) => r[key]).filter((x) => x !== undefined).sort((x, y) => x - y); return v.length ? `${key} ${v[0].toFixed(0)}/${v[v.length >> 1].toFixed(0)}/${v[v.length - 1].toFixed(0)}` : '' }
          return ['seeked', 'play', 'move', 'to', 'late'].map(stat).join('  ') + '   ' + trace.slice(0, 16).map((x) => x.join(':')).join(' ')
        }, { base64, graph, how })
        console.log(`== ${browserName} ${name} ${graph ? 'graph' : 'plain'} ${how}: ${out}`)
      }
    }
  }
})
