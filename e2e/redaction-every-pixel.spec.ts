import { expect, test } from '@playwright/test'
import type { Crop } from '../src/lib/crop'

type Page = import('@playwright/test').Page

/**
 * Every pixel of a redacted picture, in every transition (#1467).
 *
 * The composer that the export and Save frame share draws white clips that
 * are covered whole by a black redaction, so every pixel of every frame has
 * to be black. It is called straight, on a canvas of the browser's own,
 * because the fault this guards against is one of the canvas's antialiasing:
 * where the edge of a wipe or an iris covers a share of a pixel, a picture
 * drawn there and then a redaction drawn there leave some of the picture.
 * One frame shows a line of it, and all of a transition's frames laid over
 * each other show everything the redaction hides.
 *
 * The frame is 333 × 187, so that edges fall between pixels. The clips have
 * a black rim 3 pixels wide along what a crop keeps of them: a picture's own
 * edge that falls between pixels shows up to a quarter of its outermost row,
 * in every frame alike and with no transition too, which is #1472's.
 */

/** The brightest pixel of each case that is not black, by "case, transition". */
async function brightest(page: Page): Promise<{ types: number; shown: Record<string, number>; bare: number }> {
  return await page.evaluate(async () => {
    const load = async <T>(path: string) =>
      (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
    const { createFrameComposer } = await load<typeof import('../src/lib/exportVideo')>('src/lib/exportVideo.ts')
    const { transitionRegistry } = await load<typeof import('../src/lib/transitionRender')>(
      'src/lib/transitionRender.ts',
    )
    const shaped = await load<typeof import('../src/plugins/shapedWipes')>('src/plugins/shapedWipes/index.ts')
    const patterns = await load<typeof import('../src/plugins/patternTransitions')>(
      'src/plugins/patternTransitions/index.ts',
    )
    const known = new Set(transitionRegistry.list().map(({ id }) => id))
    if (!known.has('box-open')) shaped.activate()
    if (!known.has('blinds-horizontal')) patterns.activate()

    type Entry = Parameters<typeof createFrameComposer>[0]['timeline']['entries'][number]
    const width = 333
    const height = 187
    const rim = 3
    /** A black picture, white inside the rim of what `crop` keeps of it. */
    const pictureOf = (crop: Crop = {}, inside = '#fff') => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const paint = canvas.getContext('2d')!
      paint.fillRect(0, 0, width, height)
      const left = Math.ceil((crop.left ?? 0) * width) + rim
      const top = Math.ceil((crop.top ?? 0) * height) + rim
      const right = Math.floor((1 - (crop.right ?? 0)) * width) - rim
      const bottom = Math.floor((1 - (crop.bottom ?? 0)) * height) - rim
      paint.fillStyle = inside
      paint.fillRect(left, top, right - left, bottom - top)
      return canvas
    }

    const covered = { id: 'r', left: 0, top: 0, width: 1, height: 1, start: 0, end: 20, style: 'solid' as const, color: '#000000' }
    const entry = (id: string, look: Partial<Entry>): Entry => ({
      id, clipId: id, name: id, duration: 20, url: `blob:${id}`, inPoint: 0, outPoint: 20, ...look,
    })
    const frame = document.createElement('canvas')
    frame.width = width
    frame.height = height
    const context = frame.getContext('2d', { willReadFrequently: true })!
    const peak = () => {
      const { data } = context.getImageData(0, 0, width, height)
      let most = 0
      for (let at = 0; at < data.length; at += 4) most = Math.max(most, data[at], data[at + 1], data[at + 2])
      return most
    }
    const composer = (timeline: Parameters<typeof createFrameComposer>[0]['timeline'], stills = new Map()) =>
      createFrameComposer({
        context, width, height, timeline, stillSources: stills, overlayReplays: [],
        createCanvas: () => document.createElement('canvas'),
      })

    const looks: Record<string, Partial<Entry>> = {
      plain: {},
      'a quarter turn': { orientation: { rotation: 90 } },
      cropped: { crop: { left: 0.13, top: 0.07, right: 0.26, bottom: 0.22 } },
      'a blurred fill': {
        crop: { left: 0.13, top: 0.07, right: 0.56, bottom: 0.22 },
        backgroundFill: { kind: 'blur' },
      },
      coloured: { colorAdjustments: { saturation: 40 } } as Partial<Entry>,
      zoomed: {},
    }
    // Fade through white lies over its clips in white: nothing to read here.
    const types = transitionRegistry.list().flatMap(({ id }) => (id === 'fade-through-white' ? [] : [id]))
    const shown: Record<string, number> = {}
    const picture = (time: number, source = pictureOf()) => ({ source, sourceWidth: width, sourceHeight: height, time })
    const steps = 15
    for (const type of types) {
      for (const [name, look] of Object.entries(looks)) {
        const zoom = { start: 4, rampIn: 3, hold: 8, rampOut: 3, scale: 1.7, centerX: 0.31, centerY: 0.43 }
        const drawn = composer({
          entries: [entry('a', { ...look, redactions: [covered] }), entry('b', { ...look, redactions: [covered] })],
          zooms: name === 'zoomed' ? [{ id: 'za', entryId: 'a', ...zoom }, { id: 'zb', entryId: 'b', ...zoom }] : [],
          transitions: [{ beforeId: 'a', afterId: 'b', type, duration: 1 }],
        })
        const source = pictureOf(look.crop)
        let most = 0
        for (let step = 0; step < steps; step++) {
          const progress = (step + 0.5) / steps
          drawn.drawFrame(picture(5 + progress, source), 0, 5 + progress, {
            layer: picture(5 + progress, source), index: 1, type, progress,
          })
          most = Math.max(most, peak())
        }
        if (most > 0) shown[`${name}, ${type}`] = most
      }
    }
    // The measurement sees a clip with no redaction.
    composer({ entries: [entry('a', {})], transitions: [] }).drawFrame(picture(5), 0, 5)
    const bare = peak()

    // A video overlay's zoom moves its picture under the edge of its box.
    const image = new Image()
    image.src = pictureOf().toDataURL()
    await image.decode()
    for (const [name, look] of Object.entries({ plain: {}, 'in a circle': { shapeMask: { kind: 'ellipse' } } })) {
      const overlay = {
        id: 'o', kind: 'image', clipId: 'o', name: 'o', url: 'blob:o', duration: 20, inPoint: 0, outPoint: 20, offset: 0,
        x: 0.1, y: 0.1, width: 0.5, height: 0.5,
        zooms: [{ id: 'z', start: 0, rampIn: 5, hold: 1, rampOut: 5, scale: 3, centerX: 0.4, centerY: 0.6 }],
        redactions: [covered],
        ...look,
      }
      const drawn = composer(
        { entries: [entry('a', {})], transitions: [], videoOverlays: [overlay] } as never,
        new Map([['blob:o', image]]),
      )
      const under = pictureOf({}, '#000')
      let most = 0
      for (let time = 0.1; time < 10; time += 0.1) {
        drawn.drawFrame(picture(time, under), 0, time)
        most = Math.max(most, peak())
      }
      if (most > 0) shown[`overlay zoom, ${name}`] = most
    }
    return { types: types.length, shown, bare }
  })
}

test('a redaction covers every pixel of every transition, and of a zoomed overlay (#1467)', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const { types, shown, bare } = await brightest(page)
  expect(types).toBe(33)
  expect(bare).toBe(255)
  expect(shown).toEqual({})
})
