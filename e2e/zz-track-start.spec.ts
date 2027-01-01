import { readFile } from 'node:fs/promises'
import { test } from '@playwright/test'
// A measurement for #1640, not to be merged: how far a track is from the clip after a play, with no edit before it.
const CLIP = 'overlay-colours.webm'
const wav = (seconds: number) => {
  const n = 8000 * seconds
  const b = Buffer.alloc(44 + 2 * n)
  b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(2 * n, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), 44 + 2 * i)
  return b
}
test('track start', async ({ page }) => {
  await page.goto('./')
  const buffer = await readFile(`e2e/fixtures/${CLIP}`)
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: CLIP, mimeType: 'video/webm', buffer },
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: wav(5) },
  ])
  await page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true }).click()
  await page.getByRole('button', { name: 'Add tone.wav to timeline', exact: true }).click()
  for (const at of ['2.5', '1', '0']) {
    await page.getByRole('slider', { name: 'Seek within sequence' }).fill(at)
    await page.waitForTimeout(700)
    await page.getByRole('button', { name: 'Play preview' }).click()
    const off = await page.evaluate(async () => {
      const of = (id: string) => document.querySelector<HTMLMediaElement>(`[data-testid="${id}"]`)!
      const from = of('preview-video').currentTime
      const offs: number[] = []
      for (let n = 0; n < 400 && of('preview-video').currentTime < from + 1.5; n++) {
        if (of('preview-video').currentTime > from + 0.3) offs.push(of('preview-audio-0').currentTime - of('preview-video').currentTime)
        await new Promise(requestAnimationFrame)
      }
      offs.sort((a, b) => a - b)
      return offs[Math.floor(offs.length / 2)].toFixed(3)
    })
    console.log('PROBE START', test.info().project.name, `from ${at}: ${off}`)
    await page.getByRole('button', { name: 'Pause preview' }).click()
  }
})
