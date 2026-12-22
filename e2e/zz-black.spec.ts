import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Measurement only (#1387), never to merge: the shipped captureVideoThumbnail,
// served from src/ by Vite, at the in-point 0, on the guide's b-roll clip.
const PORT = 5199
const b64 = readFileSync('e2e/guide-fixtures/b-roll.webm').toString('base64')
let server: ReturnType<typeof spawn>
test.beforeAll(async () => {
  server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--base', '/'], { detached: true, stdio: 'ignore' })
  await expect.poll(async () => fetch(`http://localhost:${PORT}/`).then((r) => r.status, () => 0), { timeout: 60_000 }).toBe(200)
})
test.afterAll(() => {
  if (server.pid !== undefined) process.kill(-server.pid)
})
for (const file of ['thumbnailsBefore', 'thumbnails']) for (const parallel of [1, 2, 8]) {
  test(`${file} parallel=${parallel}`, async ({ page }, info) => {
    test.setTimeout(600_000)
    await page.goto(`http://localhost:${PORT}/README-none`)
    const out = await page.evaluate(
      async ({ b64, parallel, total, file }) => {
        const { captureVideoThumbnail } = await import(/* @vite-ignore */ `/src/lib/${file}.ts`)
        const one = async () => {
          const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'video/webm' }))
          const start = performance.now()
          const src: string | null = await captureVideoThumbnail(url, 0)
          const ms = performance.now() - start
          URL.revokeObjectURL(url)
          if (src === null) return { kind: 'null', ms }
          const image = new Image()
          image.src = src
          await image.decode()
          const small = document.createElement('canvas')
          small.width = small.height = 1
          const s = small.getContext('2d')!
          s.drawImage(image, 100, 50, 100, 50, 0, 0, 1, 1)
          const [r, g, b] = s.getImageData(0, 0, 1, 1).data
          return { kind: r + g + b < 12 ? 'black' : 'ok', ms }
        }
        const all: { kind: string; ms: number }[] = []
        while (all.length < total) all.push(...(await Promise.all(Array.from({ length: parallel }, one))))
        const sorted = all.map((x) => x.ms).sort((a, b) => a - b)
        const at = (q: number) => Math.round(sorted[Math.floor(q * (sorted.length - 1))])
        const count = (kind: string) => all.filter((x) => x.kind === kind).length
        return { n: all.length, black: count('black'), none: count('null'), p50: at(0.5), p95: at(0.95), max: at(1) }
      },
      { b64, parallel, total: 960, file },
    )
    console.log(`MEASURED ${file} ${info.project.name} parallel=${parallel} ${JSON.stringify(out)}`)
  })
}
