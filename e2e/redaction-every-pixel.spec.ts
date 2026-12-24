import { expect, test } from '@playwright/test'

type Page = import('@playwright/test').Page

/**
 * Every pixel of a redacted picture, over every way the export draws one
 * (#1468). The composer that the export and Save frame share is called
 * straight, on a canvas of the browser's own.
 *
 * **A new way to draw a picture is added here**: a look a clip or an
 * overlay can have goes into `clipLooks` or `overlayLooks` below. New
 * transitions and picture effects come in by themselves, from their
 * registries; the counts at the end only say that they did.
 *
 * One measurement: the same frame is drawn from two pictures that differ
 * only *under* the region, and the two have to come out the same. It works
 * for every style, and it sees what an effect moves out beside a region
 * (#1479). There are two tests, since each sees what the other cannot:
 * - **Whole.** A white and a black picture under a Solid region over all of
 *   them, up to the last pixel, in every transition. This finds the line
 *   left where an edge covers a share of a pixel (#1467), and a fade that
 *   lets the picture through (#1462).
 * - **Part.** A region over part of the picture, in every style (#1472),
 *   with a see-through picture too (#1475).
 *
 * The *moments* are `redaction-every-frame.spec.ts`: which regions are on
 * at a cut, in a Pause, or on the last frame.
 */

interface Measured {
  transitions: number
  effects: number
  /** What is not hidden, by the way it was drawn: how far off, 0 to 255. */
  shown: Record<string, number>
  /** The same measurements without a redaction, which have to see something. */
  bare: Record<string, number>
}

async function measure(page: Page, how: 'whole' | 'part'): Promise<Measured> {
  await page.goto('./')
  return await page.evaluate(async (how) => {
    const load = async <T>(path: string) =>
      (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
    const { createFrameComposer } = await load<typeof import('../src/lib/exportVideo')>('src/lib/exportVideo.ts')
    const { transitionRegistry } = await load<typeof import('../src/lib/transitionRender')>('src/lib/transitionRender.ts')
    const { pictureEffectRegistry } = await load<typeof import('../src/lib/pictureEffect')>('src/lib/pictureEffect.ts')
    const known = new Set([...transitionRegistry.list(), ...pictureEffectRegistry.list()].map(({ id }) => id))
    for (const [first, path] of Object.entries({
      'box-open': 'src/plugins/shapedWipes/index.ts',
      'blinds-horizontal': 'src/plugins/patternTransitions/index.ts',
      glitch: 'src/plugins/visualEffects/index.ts',
    })) {
      if (!known.has(first)) (await load<{ activate(): void }>(path)).activate()
    }
    const transitions = transitionRegistry.list().map(({ id }) => id)
    const effects = pictureEffectRegistry.list()

    type Timeline = Parameters<typeof createFrameComposer>[0]['timeline']
    interface Look {
      /** What the clip or the overlay carries. */
      has?: object
      zoomed?: boolean
      effect?: { type: string; params: object }
    }

    // Edges fall between pixels at both sizes. The larger one is for the
    // comparison: every effect's shift is wider there than its 3 px below.
    const [width, height] = how === 'whole' ? [333, 187] : [641, 361]
    const crop = { left: 0.13, top: 0.07, right: 0.26, bottom: 0.22 }
    // Tall, so that there is room for a background fill beside it.
    const fillCrop = { ...crop, right: 0.56 }
    const spotlights = [{ id: 's', left: 0.2, top: 0.21, width: 0.33, height: 0.4, start: 0, end: 20, shape: 'ellipse', dim: 0.6 }]
    const strongest = (type: string) => ({
      type,
      params: Object.fromEntries(effects.find(({ id }) => id === type)!.params.map(({ key, max }) => [key, max])),
    })
    const shared: Record<string, Look> = {
      plain: {},
      'a quarter turn': { has: { orientation: { rotation: 90 } } },
      flipped: { has: { orientation: { rotation: 180, flipH: true } } },
      cropped: { has: { crop } },
      coloured: { has: { colorAdjustments: { brightness: 130, saturation: 40 } } },
      zoomed: { zoomed: true },
      'with a spotlight': { has: { spotlights } },
      ...Object.fromEntries(effects.map(({ id }) => [`with ${id}`, { effect: strongest(id) }])),
      'cropped, turned and zoomed, with glitch': {
        has: { crop, orientation: { rotation: 270 } },
        zoomed: true,
        effect: strongest('glitch'),
      },
    }
    const clipLooks: Record<string, Look> = {
      ...shared,
      'a blurred fill': { has: { crop: fillCrop, backgroundFill: { kind: 'blur' } } },
      'a coloured fill': { has: { crop: fillCrop, backgroundFill: { kind: 'color', color: '#000000' } } },
    }
    const moves = [{ id: 'm', start: 1, glide: 8, x: 0.351, y: 0.237, width: 0.571, height: 0.533 }]
    const overlayLooks: Record<string, Look> = {
      ...shared,
      ...Object.fromEntries(effects.map(({ id }) => [`zoomed, with ${id}`, { zoomed: true, effect: strongest(id) }])),
      'in a circle': { has: { shapeMask: { kind: 'ellipse' } } },
      'with round corners, zoomed': { has: { shapeMask: { kind: 'rounded', radius: 0.3 } }, zoomed: true },
      'with a border and a shadow': {
        has: {
          border: { color: '#000000', thickness: 0.02 },
          shadow: { color: '#000000', opacity: 0.7, blur: 0.02, offsetX: 0.02, offsetY: 0.02 },
        },
      },
      moving: { has: { moves } },
      'moving in a circle, zoomed, with glitch': { ...shared['with glitch'], has: { moves, shapeMask: { kind: 'ellipse' } }, zoomed: true },
    }

    const canvasOf = (fill?: string) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const paint = canvas.getContext('2d', { willReadFrequently: true })!
      if (fill !== undefined) {
        paint.fillStyle = fill
        paint.fillRect(0, 0, width, height)
      }
      return { canvas, paint }
    }
    const imageOf = async (canvas: HTMLCanvasElement) => {
      const image = new Image()
      image.src = canvas.toDataURL()
      await image.decode()
      return image
    }
    const { paint: context } = canvasOf()
    const stage = { black: canvasOf('#000').canvas, white: canvasOf('#fff').canvas }
    const layerOf = (source: CanvasImageSource, time: number) => ({ source, sourceWidth: width, sourceHeight: height, time })
    const entry = (id: string, more: object = {}) => ({
      id, clipId: id, name: id, duration: 20, url: `blob:${id}`, inPoint: 0, outPoint: 20, ...more,
    })
    const zoom = { start: 4, rampIn: 3, hold: 8, rampOut: 3, scale: 1.7, centerX: 0.31, centerY: 0.43 }
    const composer = (timeline: object, image: HTMLImageElement) =>
      createFrameComposer({
        context, width, height, timeline: timeline as Timeline, stillSources: new Map([['blob:o', image]]),
        overlayReplays: [], createCanvas: () => document.createElement('canvas'),
      })
    const pixels = () => context.getImageData(0, 0, width, height).data

    /** Draws a clip with `look`, alone or on both sides of a transition, and reads each frame. */
    const drawClip = (image: HTMLImageElement, redactions: unknown, look: Look, times: readonly number[], transition?: string) => {
      const drawn = composer(
        {
          entries: ['a', 'b'].map((id) => entry(id, { ...look.has, redactions })),
          transitions: transition === undefined ? [] : [{ beforeId: 'a', afterId: 'b', type: transition, duration: 1 }],
          zooms: look.zoomed ? ['a', 'b'].map((entryId) => ({ id: `z${entryId}`, entryId, ...zoom })) : [],
          pictureEffects: look.effect === undefined ? []
            : ['a', 'b'].map((entryId) => ({ id: `f${entryId}`, entryId, start: 0, end: 20, ...look.effect })),
        },
        image,
      )
      return times.map((time) => {
        if (transition === undefined) drawn.drawFrame(layerOf(image, time), 0, time)
        else {
          // From 5 s on, for a second.
          const layer = layerOf(image, time)
          drawn.drawFrame(layer, 0, time, { layer, index: 1, type: transition, progress: time - 5 })
        }
        return pixels()
      })
    }
    /** Draws an overlay with `look` over a plain base, and reads each frame. */
    const drawOverlay = (image: HTMLImageElement, redactions: unknown, look: Look, times: readonly number[], base: HTMLCanvasElement) => {
      const overlay = {
        id: 'o', kind: 'image', clipId: 'o', name: 'o', url: 'blob:o', duration: 20, inPoint: 0, outPoint: 20, offset: 0,
        x: 0.103, y: 0.107, width: 0.713, height: 0.719, redactions, ...look.has,
        ...(look.zoomed ? { zooms: [{ id: 'z', ...zoom, start: 1, scale: 3 }] } : {}),
        ...(look.effect === undefined ? {} : { pictureEffects: [{ id: 'f', start: 0, end: 20, ...look.effect }] }),
      }
      const drawn = composer({ entries: [entry('a')], transitions: [], videoOverlays: [overlay] }, image)
      return times.map((time) => {
        drawn.drawFrame(layerOf(base, time), 0, time)
        return pixels()
      })
    }

    const shown: Record<string, number> = {}
    const bare: Record<string, number> = {}

    /** The greatest difference between two draws, over all their frames. */
    const apart = (one: Uint8ClampedArray[], other: Uint8ClampedArray[]) => {
      let most = 0
      one.forEach((data, frame) => {
        for (let at = 0; at < data.length; at++) most = Math.max(most, Math.abs(data[at] - other[frame][at]))
      })
      return most
    }

    if (how === 'whole') {
      const white = await imageOf(stage.white)
      const black = await imageOf(stage.black)
      const covered = { id: 'r', left: 0, top: 0, width: 1, height: 1, start: 0, end: 20, style: 'solid', color: '#000000' }
      const during = Array.from({ length: 15 }, (_, step) => 5 + (step + 0.5) / 15)
      const moments = Array.from({ length: 50 }, (_, step) => 0.1 + step * 0.2)
      const compare = (name: string, draw: (image: HTMLImageElement, redactions: unknown) => Uint8ClampedArray[]) => {
        const most = apart(draw(white, [covered]), draw(black, [covered]))
        if (most > 0) shown[name] = most
      }
      for (const [name, look] of Object.entries(clipLooks)) {
        compare(`clip ${name}`, (image, redactions) => drawClip(image, redactions, look, [2, 5.3, 6.1, 9]))
        for (const type of transitions) {
          // One effect in all of them, the others where a clip is summed, moved and cut.
          const few = ['crossfade', 'push-from-left', 'iris-open'].includes(type)
          if (look.effect !== undefined && look.effect.type !== 'glitch' && !few) continue
          compare(`clip ${name}, ${type}`, (image, redactions) => drawClip(image, redactions, look, during, type))
        }
      }
      for (const [name, look] of Object.entries(overlayLooks)) {
        compare(`overlay ${name}`, (image, redactions) => drawOverlay(image, redactions, look, moments, stage.black))
      }
      bare.clip = apart(drawClip(white, undefined, {}, [2]), drawClip(black, undefined, {}, [2]))
      bare.overlay = apart(...([white, black].map((image) => drawOverlay(image, undefined, {}, [2], stage.black)) as [never, never]))
    } else {
      const regions = {
        inside: { left: 0.313, top: 0.327 },
        // Up to the picture's own edges, where a blur has nothing further out to mix in (#1472).
        'in the corner': { left: 0, top: 0 },
      }
      const size = { width: 0.31, height: 0.29 }
      const styles = {
        solid: { style: 'solid', color: '#20a020' },
        // Wide enough that the checks below read as plain grey under it.
        blur: { style: 'blur', strength: 24 },
        // One block, whose colour is taken from grey among the checks.
        pixelate: { style: 'pixelate', blockSize: 500 },
      }
      /**
       * A grey or a see-through picture. With `under`, checks or letters lie
       * under that region, 3 px inside it: a region's own edge may fall
       * between two pixels, and then shows a share of the outermost one. The
       * checks are 64 either side of the grey: a browser that shrinks an
       * image by halves rounds down each time, so a block over black and
       * white ones came out 2 darker than one over the grey.
       */
      const pictureOf = async (clear: boolean, under?: { left: number; top: number }) => {
        const { canvas, paint } = canvasOf(clear ? undefined : '#808080')
        if (under !== undefined) {
          const left = under.left === 0 ? 0 : Math.ceil(under.left * width) + 3
          const top = under.top === 0 ? 0 : Math.ceil(under.top * height) + 3
          // Whole pairs of checks, so that they average to the grey.
          const right = left + Math.floor(((under.left + size.width) * width - 3 - left) / 16) * 16
          const bottom = top + Math.floor(((under.top + size.height) * height - 3 - top) / 16) * 16
          paint.beginPath()
          paint.rect(left, top, right - left, bottom - top)
          paint.clip()
          if (clear) {
            paint.font = 'bold 20px sans-serif'
            for (let y = top; y < bottom + 20; y += 20) paint.fillText('Jane Example, 12 Sample Street', left - 7, y)
          } else {
            for (let y = top; y < bottom; y += 8) {
              for (let x = left; x < right; x += 8) {
                paint.fillStyle = (x - left + y - top) % 16 === 0 ? '#c0c0c0' : '#404040'
                paint.fillRect(x, y, 8, 8)
              }
            }
            // Grey where a block takes its colour: the middle of what is
            // left of the region, uncropped and under each crop. Firefox
            // reads the pixel there and not the block's average (#1476).
            // Whole pairs of checks give way, so the rest still average to it.
            paint.fillStyle = '#808080'
            for (const cut of [{ left: 0, top: 0, right: 0, bottom: 0 }, crop, fillCrop]) {
              const x = Math.max(under.left, cut.left) + Math.min(under.left + size.width, 1 - cut.right)
              const y = Math.max(under.top, cut.top) + Math.min(under.top + size.height, 1 - cut.bottom)
              const column = left + Math.floor(((x * width) / 2 - 16 - left) / 16) * 16
              const row = top + Math.floor(((y * height) / 2 - 16 - top) / 16) * 16
              paint.fillRect(column, row, 48, 48)
            }
          }
        }
        return await imageOf(canvas)
      }
      for (const [clear, where] of [false, true].flatMap((clear) => Object.keys(regions).map((where) => [clear, where] as const))) {
        const place = regions[where as keyof typeof regions]
        const kind = `${clear ? 'see-through' : 'opaque'}, ${where}`
        const pictures = [await pictureOf(clear, place), await pictureOf(clear)]
        const compare = (name: string, draw: (image: HTMLImageElement, redactions: unknown) => Uint8ClampedArray[]) => {
          const drawn = (redactions: unknown) => {
            const [one, other] = pictures.map((image) => draw(image, redactions))
            return apart(one, other)
          }
          for (const [style, look] of Object.entries(styles)) {
            const most = drawn([{ id: 'r', start: 0, end: 20, ...place, ...size, ...look }])
            // Nothing under a colour. A blur and a block show the average of
            // what they cover, and that of the checks, as the browser takes
            // it, came out up to 2 from the grey.
            if (most > (style === 'solid' ? 0 : 2)) shown[`${name}, ${kind}, ${style}`] = most
          }
          bare[`${name}, ${kind}`] = drawn(undefined)
        }
        for (const [name, look] of Object.entries(overlayLooks)) {
          compare(`overlay ${name}`, (image, redactions) => drawOverlay(image, redactions, look, [5.2, 8.7], stage.white))
        }
        // Black letters on nothing, over the black stage, are no picture.
        if (clear) continue
        for (const [name, look] of Object.entries(clipLooks)) {
          compare(`clip ${name}`, (image, redactions) => drawClip(image, redactions, look, [5.2, 8.7]))
          compare(`clip ${name}, crossfade`, (image, redactions) => drawClip(image, redactions, look, [5.7], 'crossfade'))
        }
        for (const type of transitions) {
          compare(`clip plain, ${type}`, (image, redactions) => drawClip(image, redactions, {}, [5.21, 5.74], type))
        }
      }
    }
    return { transitions: transitions.length, effects: effects.length, shown, bare }
  }, how)
}

test('a redaction over a whole picture leaves nothing of it, to the last pixel, in every transition and look (#1467, #1468)', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const { transitions, effects, shown, bare } = await measure(page, 'whole')
  expect(transitions).toBe(34)
  expect(effects).toBe(8)
  expect(bare).toEqual({ clip: 255, overlay: 255 })
  expect(shown).toEqual({})
})

test('nothing of what a redaction hides is anywhere in the frame, in every style, transition and look (#1479, #1468)', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const { shown, bare } = await measure(page, 'part')
  // Each way shows the two pictures apart where nothing is redacted. The
  // widest blur leaves nothing of the checks; the see-through letters, on an
  // overlay, it does not hide.
  const seen = new Map<string, number>()
  for (const [name, most] of Object.entries(bare)) {
    const way = name.replace(/, (opaque|see-through), .*$/, '')
    seen.set(way, Math.max(seen.get(way) ?? 0, most))
  }
  expect([...seen].filter(([, most]) => most < 20).map(([way]) => way)).toEqual(['clip with blur', 'clip with blur, crossfade'])
  expect(shown).toEqual({})
})
