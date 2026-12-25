import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { TimelineState } from '../src/lib/timeline'

type Page = import('@playwright/test').Page

/**
 * An effect moves only what a crop keeps, in the Preview as in the export
 * (#1482). The Preview cropped the picture after the effect, so a Glitch and
 * a Blur brought back what the crop had cut away, at the crop's edge.
 *
 * Two pictures are used, white pages that differ only in a black bar from
 * 47.5 % to 55 % of their width. The crop cuts off the left 55 %, so whatever
 * is on the screen has to be the same with either. A redaction covers the bar
 * in half of the cases.
 *
 * `bar.webm` and `no-bar.webm` were made with `ffmpeg -f lavfi -i
 * "color=white:s=320x180:r=10:d=2" -vf drawbox=x=152:y=0:w=24:h=180:color=black:t=fill
 * -c:v libvpx -pix_fmt yuv420p bar.webm`, and the same without the box.
 */

const LENGTH = 1
const OVERLAP = 0.3

interface Look {
  kind: 'still' | 'video'
  effect: string
  redacted: boolean
}
const PARAMS: Record<string, Record<string, number>> = { glitch: { intensity: 100, frequency: 100 }, blur: { amount: 1 } }
/** A cropped picture under each effect, with and without a redaction over what is cropped away. */
const LOOKS: Look[] = Object.keys(PARAMS).flatMap((effect) =>
  [false, true].flatMap((redacted) => (['still', 'video'] as const).map((kind) => ({ kind, effect, redacted }))))
const nameOf = ({ kind, effect, redacted }: Look) =>
  `a ${kind} with ${effect}${redacted ? ' and a redaction' : ''}`

/** What a clip and an overlay with the look have in common. */
const picture = ({ kind, redacted }: Look) => ({
  clipId: kind, name: kind, url: '', inPoint: 0, outPoint: LENGTH, duration: kind === 'still' ? LENGTH : 2,
  ...(kind === 'still' ? { kind: 'image' as const } : {}),
  crop: { left: 0.55 },
  ...(redacted
    ? { redactions: [{ id: 'r', left: 0.46, top: 0, width: 0.1, height: 1, start: 0, end: 2, style: 'solid' as const, color: '#ffffff' }] }
    : {}),
})
const effectOf = ({ effect }: Look) => ({ start: 0, end: LENGTH, type: effect, params: PARAMS[effect] })

/** The looks one after the other as clips, each fading into the next, behind an uncropped one that sets the frame. */
const asClips: TimelineState = {
  entries: [
    { id: 'first', clipId: 'white', name: 'white', url: '', kind: 'image', inPoint: 0, outPoint: LENGTH, duration: LENGTH },
    ...LOOKS.map((look, index) => ({ id: `e${index}`, ...picture(look) })),
  ],
  transitions: LOOKS.map((_, index) => (
    { beforeId: index === 0 ? 'first' : `e${index - 1}`, afterId: `e${index}`, type: 'crossfade' as const, duration: OVERLAP })),
  pictureEffects: LOOKS.map((look, index) => ({ id: `f${index}`, entryId: `e${index}`, ...effectOf(look) })),
}
/** The looks one after the other as overlays, on a grey slate. */
const asOverlays: TimelineState = {
  entries: [{
    id: 'base', clipId: 'slate', name: 'Color slate', url: '', kind: 'slate', color: '#808080',
    duration: LOOKS.length * LENGTH, inPoint: 0, outPoint: LOOKS.length * LENGTH,
  }],
  videoOverlays: LOOKS.map((look, index) => ({
    id: `o${index}`, offset: index * LENGTH, x: 0.1, y: 0.1, width: 0.8, height: 0.8, ...picture(look),
    pictureEffects: [{ id: 'f', ...effectOf(look) }],
  })),
}

/** `timeline` with every picture whole and uncovered. */
const whole = (timeline: TimelineState): TimelineState => {
  const bare = <T extends object>(layer: T): T => ({ ...layer, crop: undefined, redactions: undefined })
  return {
    ...timeline,
    entries: timeline.entries.map(bare),
    ...(timeline.videoOverlays === undefined ? {} : { videoOverlays: timeline.videoOverlays.map(bare) }),
  }
}

/** Opens a project of `timeline`, with or without the bar in its pictures. */
async function open(page: Page, timeline: TimelineState, bar: boolean) {
  await page.goto('./')
  const video = (await readFile(join('e2e', 'fixtures', bar ? 'bar.webm' : 'no-bar.webm'))).toString('base64')
  const file = await page.evaluate(async ({ timeline, video, bar }) => {
    const load = async <T>(path: string) => (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
    const { serializeProject } = await load<typeof import('../src/lib/projectFile')>('src/lib/projectFile.ts')
    const { pictureEffectRegistry } = await load<typeof import('../src/lib/pictureEffect')>('src/lib/pictureEffect.ts')
    if (!pictureEffectRegistry.list().some(({ id }) => id === 'glitch')) {
      (await load<{ activate(): void }>('src/plugins/visualEffects/index.ts')).activate()
    }
    const still = (bar: boolean) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1280
      canvas.height = 720
      const paint = canvas.getContext('2d')!
      paint.fillStyle = '#fff'
      paint.fillRect(0, 0, 1280, 720)
      paint.fillStyle = '#000'
      if (bar) paint.fillRect(608, 0, 96, 720)
      return canvas.toDataURL().split(',')[1]
    }
    const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const saved = await serializeProject({
      clips: [
        ...['still', 'white'].map((id) => ({ id, name: `${id}.png`, duration: 0, url: '', kind: 'image' as const, width: 1280, height: 720 })),
        { id: 'video', name: 'video.webm', duration: 2, url: '', kind: 'video' as const },
      ],
      failures: [],
    }, timeline, new Map([
      ['still', { bytes: bytes(still(bar)), mimeType: 'image/png' }],
      ['white', { bytes: bytes(still(false)), mimeType: 'image/png' }],
      ['video', { bytes: bytes(video), mimeType: 'video/webm' }],
    ]))
    return btoa(Array.from(saved, (byte) => String.fromCharCode(byte)).join(''))
  }, { timeline, video, bar })
  await page.getByTestId('project-file-input').setInputFiles([
    { name: 'crops.bvep', mimeType: 'application/gzip', buffer: Buffer.from(file, 'base64') },
  ])
  await expect(page.getByRole('slider', { name: 'Seek within sequence' })).toBeVisible()
}

/** The Preview at `time`, paused, as a picture of the screen. */
async function shotAt(page: Page, time: number): Promise<string> {
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill(String(Number(time.toFixed(2))))
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll<HTMLVideoElement>('.preview-frame video')].every((video) => !video.seeking && (video.src === '' || video.readyState >= 2)),
  )).toBe(true)
  // A `seeked` can come before its picture (#276).
  await page.waitForTimeout(100)
  return (await page.getByTestId('preview-frame').screenshot()).toString('base64')
}

/** The greatest difference in any channel between two pictures. */
const difference = (page: Page, pictures: [string, string]) =>
  page.evaluate(async (pictures) => {
    const [a, b] = await Promise.all(pictures.map(async (base64) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, canvas.width, canvas.height).data
    }))
    return a.reduce((most, value, at) => Math.max(most, Math.abs(value - b[at])), Math.abs(a.length - b.length))
  }, pictures)

for (const { what, timeline, moments } of [
  {
    what: 'a clip, also as a transition brings it in',
    timeline: asClips,
    // While it comes in, and on its own.
    moments: (index: number) => [0.15, 0.4, 0.6].map((at) => (index + 1) * (LENGTH - OVERLAP) + at),
  },
  { what: 'an overlay', timeline: asOverlays, moments: (index: number) => [0.15, 0.4, 0.6].map((at) => index * LENGTH + at) },
]) {
  test(`an effect brings back nothing of what is cropped off ${what} (#1482)`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 1600, height: 1000 })
    const times = LOOKS.flatMap((look, index) => moments(index).map((time) => ({ time, what: `${nameOf(look)}, at ${time.toFixed(2)} s` })))
    const shots = async (timeline: TimelineState, bar: boolean) => {
      await open(page, timeline, bar)
      const pngs: string[] = []
      for (const { time } of times) pngs.push(await shotAt(page, time))
      return pngs
    }
    const differences = async (timeline: TimelineState) => {
      const [bar, none] = [await shots(timeline, true), await shots(timeline, false)]
      const all: [string, number][] = []
      for (const [index, { what }] of times.entries()) all.push([what, await difference(page, [bar[index], none[index]])])
      return all
    }
    // The measurement sees the bar where nothing cuts it off or covers it.
    expect((await differences(whole(timeline))).filter(([, most]) => most < 100)).toEqual([])
    expect((await differences(timeline)).filter(([, most]) => most > 10)).toEqual([])
  })
}
