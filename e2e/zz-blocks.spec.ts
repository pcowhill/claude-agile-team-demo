import { test } from '@playwright/test'
test('blocks', async ({ page, browserName }) => {
  await page.goto('./')
  const out = await page.evaluate(async () => {
    const { drawRedactions } = (await import(/* @vite-ignore */ new URL('src/lib/redaction.ts', document.baseURI).href)) as typeof import('../src/lib/redaction')
    const W = 640, H = 360
    const res: Record<string, unknown> = {}
    const make = (kind: string) => {
      const s = document.createElement('canvas'); s.width = W; s.height = H; const k = s.getContext('2d')!
      k.fillStyle = '#000'; k.fillRect(0, 0, W, H); k.fillStyle = '#fff'
      if (kind === 'columns 2px') for (let x = 0; x < W; x += 4) k.fillRect(x, 0, 2, H)
      if (kind === 'left quarter of each 16') for (let x = 0; x < W; x += 16) k.fillRect(x, 0, 4, H)
      if (kind === 'middle 2 of each 16') for (let x = 7; x < W; x += 16) k.fillRect(x, 0, 2, H)
      if (kind === 'letters') { k.font = '28px sans-serif'; for (let y = 1; y < 9; y++) k.fillText('Jane Example, 12 Sample Street', 40, y * 42) }
      return s
    }
    for (const kind of ['columns 2px', 'left quarter of each 16', 'middle 2 of each 16', 'letters']) for (const blockSize of [16, 32]) {
      const source = make(kind)
      const c = document.createElement('canvas'); c.width = W; c.height = H; const context = c.getContext('2d', { willReadFrequently: true })!
      const data = source.getContext('2d')!.getImageData(0, 0, W, H).data
      context.drawImage(source, 0, 0)
      drawRedactions({ context, source, regions: [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start: 0, end: 9, style: 'pixelate', blockSize }], sourceTime: 1, crop: undefined, sourceWidth: W, sourceHeight: H, drawRect: { x: 0, y: 0, width: W, height: H } })
      const got = context.getImageData(0, 0, W, H).data
      let off = 0, flat = 0, lo = 255, hi = 0, sum = 0, n = 0
      for (let by = 0; by + blockSize <= H - blockSize; by += blockSize) for (let bx = 0; bx + blockSize <= W; bx += blockSize) {
        let mean = 0, a = 255, b = 0
        for (let y = by; y < by + blockSize; y++) for (let x = bx; x < bx + blockSize; x++) { const i = 4 * (y * W + x); mean += data[i]; a = Math.min(a, got[i]); b = Math.max(b, got[i]) }
        mean /= blockSize * blockSize; flat = Math.max(flat, b - a); lo = Math.min(lo, a); hi = Math.max(hi, b)
        const d = Math.abs((a + b) / 2 - mean); off = Math.max(off, d); sum += d; n++
      }
      res[`${kind}, ${blockSize}`] = { inside: flat, lo, hi, worstFromMean: Math.round(off), meanFromMean: Math.round(sum / n) }
    }
    return res
  })
  console.log(`BLOCKS ${browserName} ${JSON.stringify(out)}`)
})
