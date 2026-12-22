import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportRange } from '../../lib/exportVideo'
import { createGifFrameSink, GIF_FRAME_RATE, GIF_MAX_DIMENSION, gifOutputSize } from './gifSink'

describe('gifOutputSize (#198)', () => {
  it('never scales up: frames within the cap keep their exact size', () => {
    expect(gifOutputSize(320, 180)).toEqual({ width: 320, height: 180 })
    expect(gifOutputSize(GIF_MAX_DIMENSION, 270)).toEqual({
      width: GIF_MAX_DIMENSION,
      height: 270,
    })
  })

  it('caps the longer side and scales the other proportionally, rounded', () => {
    // 1920×1080 → longer side 1920 capped to 480 → 480×270 exactly.
    expect(gifOutputSize(1920, 1080)).toEqual({ width: 480, height: 270 })
    // Portrait: the height is the longer side.
    expect(gifOutputSize(1080, 1920)).toEqual({ width: 270, height: 480 })
    // Non-integer scaling rounds: 1280×720 → 480×270.
    expect(gifOutputSize(1280, 720)).toEqual({ width: 480, height: 270 })
  })

  it('honors a custom cap and never collapses a dimension below 1 px', () => {
    expect(gifOutputSize(1920, 1080, 960)).toEqual({ width: 960, height: 540 })
    // An extreme aspect ratio keeps a visible sliver rather than 0 px.
    expect(gifOutputSize(10000, 10, 480).height).toBe(1)
  })
})

/** A GIF's frames, from its bytes: each one's delay in ms, and its first palette colour's red. */
function gifFrames(bytes: Uint8Array): { delayMs: number; red: number }[] {
  const frames: { delayMs: number; red: number }[] = []
  let at = 13
  const table = (packed: number) => (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0)
  const skipSubBlocks = () => {
    while (bytes[at] !== 0) at += bytes[at] + 1
    at += 1
  }
  // gifenc writes the first frame's palette as the file's own.
  let palette = at
  at += table(bytes[10])
  let delayMs = 0
  while (bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) {
      if (bytes[at + 1] === 0xf9) delayMs = 10 * (bytes[at + 4] | (bytes[at + 5] << 8))
      at += 2
      skipSubBlocks()
    } else {
      expect(bytes[at]).toBe(0x2c)
      const size = table(bytes[at + 9])
      if (size > 0) palette = at + 10
      at += 10 + size + 1
      skipSubBlocks()
      frames.push({ delayMs, red: bytes[palette] })
    }
  }
  return frames
}

/**
 * The sink over frames composed at `times`, read back from its GIF. jsdom
 * has no 2D context, so the canvas is a stand-in that hands the sink the
 * pixels of the frame it last copied: the `n`th, counted from 0, is a grey
 * of level 17 × n, which the sink's 4-bit palette keeps exactly.
 */
async function encode(times: number[], window?: ExportRange) {
  let level = 0
  const real = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) =>
    tag === 'canvas'
      ? {
          width: 0,
          height: 0,
          getContext: () => ({
            drawImage: (source: { level: number }) => (level = source.level),
            getImageData: (_x: number, _y: number, width: number, height: number) => ({
              data: new Uint8ClampedArray(width * height * 4).map((_, index) => (index % 4 === 3 ? 255 : level)),
            }),
          }),
        }
      : real(tag)) as typeof document.createElement)
  const sink = createGifFrameSink({ window })
  times.forEach((time, index) => sink.frame({ width: 4, height: 2, level: 17 * index } as unknown as HTMLCanvasElement, time))
  return gifFrames(new Uint8Array(await (await sink.finish()).arrayBuffer())).map(({ delayMs, red }) => [red / 17, delayMs])
}

describe('createGifFrameSink (#198, #1358)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const window = { start: 0, end: 0.5 }

  it('keeps the first frame on or after each tick, one tick long', async () => {
    // Jitter within a tick neither adds a frame nor drifts the clock.
    expect(await encode([0, 0.05, 0.1004, 0.1996, 0.2, 0.31, 0.4], window)).toEqual([
      [0, 100],
      [2, 100],
      [4, 100],
      [5, 100],
      [6, 100],
    ])
  })

  it('a skipped tick holds the frame before it', async () => {
    // The page was busy from 0.1 s to 0.4 s.
    expect(await encode([0, 0.1, 0.4], window)).toEqual([
      [0, 100],
      [1, 300],
      [2, 100],
    ])
  })

  it('lasts exactly as long as the exported window, however late the last frame, or without one', async () => {
    const late = await encode([0, 0.1, 0.2, 0.67], window)
    expect(late).toEqual([
      [0, 100],
      [1, 100],
      [2, 300],
    ])
    expect(await encode([0, 0.1, 0.2], window)).toEqual(late)
  })

  it('ends a range at the range\'s end, and shows a late first frame from its start', async () => {
    expect(await encode([1.5, 1.6, 1.8], { start: 1.5, end: 1.8 })).toEqual([
      [0, 100],
      [1, 200],
    ])
    expect(await encode([1.73, 1.85], { start: 1.5, end: 1.8 })).toEqual([[0, 300]])
  })

  it('lasts as long as a range that starts between ticks (#1360)', async () => {
    expect(await encode([2.25, 2.35, 2.45, 2.55, 2.65, 2.77], { start: 2.25, end: 2.75 })).toEqual([
      [0, 100],
      [1, 100],
      [2, 100],
      [3, 100],
      [4, 100],
    ])
  })

  it('rejects when the pipeline composed no frame', async () => {
    await expect(encode([], window)).rejects.toThrow('The export produced no frames.')
  })
})

describe('GIF timing (#198)', () => {
  it('a tick is exact centiseconds — GIF stores delays in cs, so 10 fps loses nothing', () => {
    expect((100 / GIF_FRAME_RATE) % 1).toBe(0)
  })
})
