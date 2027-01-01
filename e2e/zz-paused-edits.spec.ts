import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { ADD_TEXT, chooseFromAddMenu } from './timelineMenu'
import { chooseEffect } from './timelineRowMenu'

// A measurement for #1640, not to be merged: what the Preview stands on after an edit while paused, and after a seek away and back.
type Page = import('@playwright/test').Page
const CLIP = 'overlay-colours.webm'
const OVER = `overlay ${CLIP} at position 1`
const TRACK = 'audio track tone.wav at position 1'
const ENTRY = `${CLIP} at position 1`

const wav = (seconds: number) => {
  const n = 8000 * seconds
  const b = Buffer.alloc(44 + 2 * n)
  b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(2 * n, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), 44 + 2 * i)
  return b
}
async function setField(page: Page, name: string, value: string) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
}
const seek = (page: Page, to: number) => page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(to))

const read = (page: Page) =>
  page.evaluate(() => {
    const of = (id: string) => {
      const el = document.querySelector<HTMLVideoElement>(`[data-testid="${id}"]`)
      if (!el) return 'none'
      let colour = ''
      if (el instanceof HTMLVideoElement) {
        const c = document.createElement('canvas')
        c.width = c.height = 1
        const x = c.getContext('2d')!
        if (el.videoWidth) x.drawImage(el, 0, 0, 1, 1)
        const [r, g, b] = [...x.getImageData(0, 0, 1, 1).data].map((v) => v > 120)
        colour = r && g ? 'yellow' : r && b ? 'magenta' : r ? 'red' : g ? 'green' : b ? 'blue' : 'dark'
      }
      return `${el.currentTime.toFixed(2)}${colour}`
    }
    return { overlay: of('preview-overlay-0'), track: of('preview-audio-0'), clip: of('preview-video'), incoming: of('preview-video-incoming'), at: document.querySelector<HTMLInputElement>('input[type=range][aria-label="Seek within sequence"]')?.value }
  })

const CASES: [string, 'overlay' | 'track' | 'entry' | 'transition', (page: Page) => Promise<void>][] = [
  ['speed segment', 'overlay', (p) => chooseEffect(p, OVER, 'Speed segment')],
  ['pause', 'overlay', async (p) => { await chooseEffect(p, OVER, 'Pause'); await setField(p, `Pause 1 position of ${OVER} in seconds`, '1') }],
  ['start', 'overlay', (p) => setField(p, `Start time of ${OVER} in seconds`, '1')],
  ['trim in', 'overlay', (p) => setField(p, `Trim in point of ${OVER} in seconds`, '1')],
  ['trim out', 'overlay', (p) => setField(p, `Trim out point of ${OVER} in seconds`, '2')],
  ['undo and redo', 'overlay', async (p) => {
    const undo = p.getByRole('button', { name: 'Undo last timeline edit' })
    while (await p.getByTestId('preview-overlay-0').count()) await undo.click()
    await p.getByRole('button', { name: /^Redo/ }).first().click()
    await expect(p.getByTestId('preview-overlay-0')).toHaveCount(1)
  }],
  ['start', 'track', (p) => setField(p, `Start time of ${TRACK} in seconds`, '1')],
  ['trim in', 'track', (p) => setField(p, `Trim in point of ${TRACK} in seconds`, '1')],
  ['speed segment', 'entry', (p) => chooseEffect(p, ENTRY, 'Speed segment')],
  ['trim in', 'entry', (p) => setField(p, `Trim in point of ${ENTRY} in seconds`, '1')],
  ['text added', 'transition', (p) => chooseFromAddMenu(p, ADD_TEXT)],
  ['overlap longer', 'transition', (p) => setField(p, 'Transition duration between position 1 and 2 in seconds', '2')],
]

for (const [name, kind, edit] of CASES)
  test(`${kind}: ${name}`, async ({ page }) => {
    page.on('console', (m) => m.text().startsWith('DBG') && console.log(Date.now() % 100000, m.text().replace(/http[^ |)]*src/g, '')))
    await page.goto('./')
    const buffer = await readFile(`e2e/fixtures/${CLIP}`)
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: CLIP, mimeType: 'video/webm', buffer },
      { name: 'tone.wav', mimeType: 'audio/wav', buffer: wav(5) },
    ])
    const add = page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true })
    await add.click()
    if (kind === 'transition') {
      await add.click()
      await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
    }
    if (kind === 'track') await page.getByRole('button', { name: 'Add tone.wav to timeline', exact: true }).click()
    if (kind === 'overlay') await chooseClipAction(page, CLIP, 'Add as overlay')
    const at = kind === 'transition' ? 4.5 : 2.5
    await seek(page, at)
    await page.waitForTimeout(700)
    const before = await read(page)
    await edit(page)
    await page.waitForTimeout(1200)
    const after = await read(page)
    if (kind === 'track') {
      await page.getByRole('button', { name: 'Play preview' }).click()
      const off = await page.evaluate(async () => {
        const of = (id: string) => document.querySelector<HTMLMediaElement>(`[data-testid="${id}"]`)!
        const from = of('preview-video').currentTime
        const offs: string[] = []
        for (let n = 0; n < 400 && of('preview-video').currentTime < from + 1; n++) {
          const [clip, track] = [of('preview-video'), of('preview-audio-0')]
          if (n % 8 === 0) offs.push(`${clip.currentTime.toFixed(2)}:${track.seeking ? 's' : ''}${(track.currentTime - clip.currentTime).toFixed(2)}`)
          await new Promise(requestAnimationFrame)
        }
        return offs.join(' ')
      })
      console.log('PROBE PLAY', test.info().project.name, name, off)
      await page.getByRole('button', { name: 'Pause preview' }).click()
    }
    await seek(page, 0.2)
    await page.waitForTimeout(500)
    await seek(page, Number(after.at))
    await page.waitForTimeout(700)
    const sought = await read(page)
    const what = { overlay: 'overlay', track: 'track', entry: 'clip', transition: 'incoming' }[kind] as 'overlay'
    console.log(`PROBE ${test.info().project.name} ${kind}: ${name} | ${before[what]} -> ${after[what]} | sought ${sought[what]} | ${after[what] === sought[what] ? 'same' : 'DIFFERS'} | ${JSON.stringify(after)}`)
  })
