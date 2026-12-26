import { test } from '@playwright/test'
test('RANGE', async ({ page, browserName }) => {
  test.setTimeout(300_000)
  await page.goto('./')
  console.log(`== ${browserName} ${await page.evaluate(async () => {
    // A WebM of 300 MB: 6000 blocks of 50 kB.
    const be = (value: number, width: number) => Array.from({ length: width }, (_, i) => Math.floor(value / 256 ** (width - 1 - i)) % 256)
    const el = (id: number[], payload: number[]) => [...id, 0x01, ...be(payload.length, 7), ...payload]
    const head = [...el([0x1a, 0x45, 0xdf, 0xa3], [...el([0x42, 0x82], [119, 101, 98, 109])]), 0x18, 0x53, 0x80, 0x67, 0x01, ...Array(7).fill(255),
      ...el([0x16, 0x54, 0xae, 0x6b], el([0xae], [...el([0xd7], [1]), ...el([0x83], [1])]))]
    const parts: BlobPart[] = [Uint8Array.from(head)]
    const body = new Uint8Array(50_000).fill(7)
    for (let c = 0; c < 60; c++) {
      parts.push(Uint8Array.from([0x1f, 0x43, 0xb6, 0x75, 0x01, ...Array(7).fill(255), ...el([0xe7], be(c * 3000, 4))]))
      for (let b = 0; b < 100; b++) parts.push(Uint8Array.from([0xa3, 0x01, ...be(50_004, 7), 0x81, ...be(b * 30, 2), 0x80]), body)
    }
    const url = URL.createObjectURL(new Blob(parts))
    const r = await fetch(url, { headers: { Range: 'bytes=0-0' } })
    const said = `${r.status} ${r.headers.get('content-range')} ${(await r.arrayBuffer()).byteLength} bytes`
    const { readUrlPictureTimes, readPictureTimes } = await import(/* @vite-ignore */ new URL('src/lib/filePictureTimes.ts', document.baseURI).href)
    const out: string[] = []
    for (let i = 0; i < 3; i++) { const a = performance.now(); const l = await readUrlPictureTimes(url); out.push(`${l?.[0].length} pictures, last ${l?.[0].at(-1)} in ${Math.round(performance.now() - a)} ms`) }
    const { blobSource } = await import(/* @vite-ignore */ new URL('src/lib/containerInfo.ts', document.baseURI).href)
    for (let i = 0; i < 3; i++) { const a = performance.now(); try { const l = await readPictureTimes(blobSource(await (await fetch(url)).blob())); out.push(`WHOLE ${l?.[0].length} in ${Math.round(performance.now() - a)} ms`) } catch (e) { out.push(`WHOLE ${e}`) } }
    return `${said}; ${out.join('; ')}`
  })}`)
})
