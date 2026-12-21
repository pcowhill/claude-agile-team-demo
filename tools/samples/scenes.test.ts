import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FONT_CHARACTERS, glyph, GLYPH_HEIGHT, GLYPH_WIDTH, textWidth } from './bitmapFont.ts'
import { Raster } from './raster.ts'
import { bounce, CLIP_HEIGHT, CLIP_WIDTH, CLIPS, IMAGES, pointerAt, typedAt } from './scenes.ts'

/**
 * The Sample media generator's drawing (#1305). The encoded files are
 * checked where they are used (`src/plugins/sampleMedia/index.test.tsx`,
 * `e2e/sample-media.spec.ts`); these check the parts that decide what is
 * drawn, cheaply, without FFmpeg.
 */

describe('the samples\' bitmap font', () => {
  it('has a 5×7 glyph for every character it lists', () => {
    for (const character of FONT_CHARACTERS) {
      const rows = glyph(character)
      expect(rows, character).toHaveLength(GLYPH_HEIGHT)
      for (const row of rows) expect(row, character).toHaveLength(GLYPH_WIDTH)
    }
    expect(glyph(' ').flat().some(Boolean)).toBe(false)
    expect(glyph('A').flat().some(Boolean)).toBe(true)
  })

  it('throws on a character it cannot draw, rather than drawing a blank', () => {
    expect(() => glyph('@')).toThrow(/no glyph for "@"/)
  })

  it('covers every character the scenes write', () => {
    // Every string literal in scenes.ts passed to text() or measured with
    // textWidth(), read from the source so a new label cannot slip past.
    const source = readFileSync(join(process.cwd(), 'tools/samples/scenes.ts'), 'utf8')
    const written = [...source.matchAll(/'([A-Z0-9 .,:!?-]*[A-Z][A-Z0-9 .,:!?-]*)'/g)].map((match) => match[1])
    expect(written).toContain('THIS CLIP IS MADE FOR ZOOMS.')
    for (const text of written) for (const character of text) expect(FONT_CHARACTERS, text).toContain(character)
  })

  it('measures text as five columns a glyph and one between', () => {
    expect(textWidth('', 3)).toBe(0)
    expect(textWidth('A', 1)).toBe(5)
    expect(textWidth('AB', 2)).toBe(22)
  })
})

describe('the rasteriser', () => {
  it('blends source-over with straight alpha, on a transparent and on an opaque pixel', () => {
    const raster = new Raster(2, 1)
    raster.blend(0, 0, [255, 0, 0], 0.5)
    expect([...raster.pixels.slice(0, 4)]).toEqual([255, 0, 0, 128])
    raster.paint(() => [0, 0, 255])
    raster.blend(1, 0, [255, 0, 0], 0.5)
    expect([...raster.pixels.slice(4, 8)]).toEqual([128, 0, 128, 255])
  })

  it('antialiases a circle\'s edge and fills its middle', () => {
    const raster = new Raster(20, 20)
    raster.circle(10, 10, 6, [255, 255, 255])
    const alpha = (x: number, y: number) => raster.pixels[(y * 20 + x) * 4 + 3]
    expect(alpha(10, 10)).toBe(255)
    expect(alpha(0, 0)).toBe(0)
    // A pixel straddling the edge is partly covered.
    expect(alpha(15, 10)).toBeGreaterThan(0)
    expect(alpha(15, 10)).toBeLessThan(255)
  })
})

describe('the scenes', () => {
  it('folds a drifting shape back and forth between the frame\'s edges', () => {
    expect(bounce(50, 0, 100)).toBe(50)
    expect(bounce(130, 0, 100)).toBe(70)
    expect(bounce(230, 0, 100)).toBe(30)
    expect(bounce(-20, 0, 100)).toBe(20)
  })

  it('moves the screen demo\'s pointer smoothly, and types the sentence one key at a time', () => {
    expect(pointerAt(0)).toEqual([980, 520])
    expect(pointerAt(20)).toEqual(pointerAt(25))
    // No jump bigger than 40 px between two frames at 30 fps.
    for (let frame = 1; frame < 600; frame++) {
      const [x0, y0] = pointerAt((frame - 1) / 30)
      const [x1, y1] = pointerAt(frame / 30)
      expect(Math.hypot(x1 - x0, y1 - y0), `frame ${frame}`).toBeLessThan(40)
    }
    expect(typedAt(5)).toBe('')
    expect(typedAt(5.3)).toBe('T')
    expect(typedAt(30)).toBe('THIS CLIP IS MADE FOR ZOOMS.')
  })

  it('lists three clips of the approved lengths and two stills, every one drawing without a missing glyph', () => {
    expect(CLIPS.map((clip) => [clip.name, clip.seconds, clip.audio !== undefined])).toEqual([
      ['Screen demo', 20, false],
      ['Moving shapes', 15, false],
      ['Countdown', 10, true],
    ])
    expect(IMAGES.map((image) => image.name)).toEqual(['Logo', 'Backdrop'])
    const frame = new Raster(CLIP_WIDTH, CLIP_HEIGHT)
    for (const clip of CLIPS) for (const t of [0, clip.seconds / 2, clip.seconds - 1 / 30]) clip.draw(frame, t)
    const backdrop = IMAGES.find((image) => image.id === 'backdrop')!.render()
    expect([backdrop.width, backdrop.height]).toEqual([1920, 1080])
  })

  it('gives the countdown a tone on each whole second, and silence between', () => {
    const audio = CLIPS.find((clip) => clip.id === 'countdown')!.audio!()
    expect(audio).toHaveLength(10 * 48000)
    const peak = (from: number, to: number) => Math.max(...audio.slice(from * 48000, to * 48000).map(Math.abs))
    for (let second = 0; second < 10; second++) {
      expect(peak(second, second + 0.1), `second ${second}`).toBeGreaterThan(0.2)
      expect(peak(second + 0.8, second + 0.99), `second ${second}`).toBeLessThan(0.01)
    }
  })
})
