import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { TimelineState } from '../src/lib/timeline'
import { holdSeeks } from './holdSeeks'
import { heardIn } from './previewSound'

type Page = import('@playwright/test').Page

/** Opens a project of `timeline`, with the media it can use, as a saved file of it would open. */
async function open(page: Page, timeline: TimelineState) {
  await page.goto('./')
  const file = await page.evaluate(async ({ timeline, videos }) => {
    const load = async <T>(path: string) => (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
    const { serializeProject } = await load<typeof import('../src/lib/projectFile')>('src/lib/projectFile.ts')
    const { pictureEffectRegistry } = await load<typeof import('../src/lib/pictureEffect')>('src/lib/pictureEffect.ts')
    if (!pictureEffectRegistry.list().some(({ id }) => id === 'glitch')) {
      (await load<{ activate(): void }>('src/plugins/visualEffects/index.ts')).activate()
    }
    const strongest = <T extends { type: string }>(effect: T) => ({
      ...effect,
      params: Object.fromEntries(pictureEffectRegistry.list().find(({ id }) => id === effect.type)!.params.map(({ key, max }) => [key, max])),
    })
    const filled = {
      ...timeline,
      pictureEffects: (timeline.pictureEffects ?? []).map(strongest),
      videoOverlays: (timeline.videoOverlays ?? []).map((overlay) => (
        overlay.pictureEffects === undefined ? overlay : { ...overlay, pictureEffects: overlay.pictureEffects.map(strongest) })),
    }
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const paint = canvas.getContext('2d')!
    paint.fillStyle = '#ff0000'
    paint.fillRect(0, 0, 320, 180)
    const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const media = new Map([
      ['still', { bytes: bytes(canvas.toDataURL().split(',')[1]), mimeType: 'image/png' }],
      ...Object.entries(videos).map(([name, { base64 }]) => [name, { bytes: bytes(base64), mimeType: 'video/webm' }] as const),
    ])
    const clips = [
      { id: 'still', name: 'red.png', duration: 0, url: '', kind: 'image' as const, width: 320, height: 180 },
      ...Object.entries(videos).map(([name, { duration }]) => ({ id: name, name, duration, url: '', kind: 'video' as const })),
    ]
    const saved = await serializeProject({ clips, failures: [] }, filled, media)
    return btoa(Array.from(saved, (byte) => String.fromCharCode(byte)).join(''))
  }, {
    timeline,
    videos: Object.fromEntries(await Promise.all([['joins.webm', 10.5], ['joins-silent.webm', 9.7]].map(async ([name, duration]) =>
      [name, { base64: (await readFile(join('e2e', 'fixtures', String(name)))).toString('base64'), duration: Number(duration) }] as const))),
  })
  await page.getByTestId('project-file-input').setInputFiles([
    { name: 'layers.bvep', mimeType: 'application/gzip', buffer: Buffer.from(file, 'base64') },
  ])
  await expect(page.getByRole('slider', { name: 'Seek within sequence' })).toBeVisible()
}


// Not to be merged, for the review of #1570: an overlay with sound and a speed segment over clips that are slow to seek.
const CLIPS = [[0.8, 1.8], [2.6, 3.8], [4.6, 6.3], [7.1, 9.7]]
const timeline = {
  entries: CLIPS.map(([inPoint, outPoint], index) => ({
    id: `e${index}`, clipId: 'joins-silent.webm', name: 'silent', url: '', kind: 'video', duration: 9.7, inPoint, outPoint,
  })),
  transitions: [[1, 0.6], [2, 1]].map(([at, duration]) => ({ beforeId: `e${at}`, afterId: `e${at + 1}`, type: 'crossfade', duration })),
  videoOverlays: [
    { id: 'o', clipId: 'joins.webm', name: 'over', url: '', duration: 10.5, inPoint: 7.1, outPoint: 9.7,
      offset: 0.4, x: 0.6, y: 0.6, width: 0.3, height: 0.3, remaps: [{ id: 's', kind: 'speed', start: 1, end: 1.8, factor: 2 }] },
  ],
} as unknown as TimelineState

for (const ms of [0, 200, 1200]) test(`overlay ${ms}`, async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await open(page, timeline)
  if (ms > 0) await holdSeeks(page, ms)
  const download = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await readFile(await (await download).path())
  const heard = (await heardIn(page, file, [[2600], [1700]]))
  const [trimmed, tone] = heard.map((loud) => loud.filter((at) => at === 0).length * 0.01)
  const at = heard[1].map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0)
  const gaps = at.slice(1).flatMap((v, i) => (v - at[i] > 3 ? [`${(at[i] / 100).toFixed(2)}+${((v - at[i]) / 100).toFixed(2)}`] : []))
  console.log(`@@ ${browserName} ${ms} trimmed ${trimmed.toFixed(2)} tone ${tone.toFixed(2)} from ${at[0] / 100} to ${at.at(-1)! / 100} gaps ${gaps.join(' ')}`)
})
