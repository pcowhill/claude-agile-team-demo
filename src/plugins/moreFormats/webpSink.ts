import type { ExportFrameSink, ExportRange } from '../../lib/exportVideo'
import { tickDurations, tickToKeep } from '../exportTicks'
import { WEBP_FRAME_RATE, WEBP_MAX_DIMENSION, WEBP_QUALITY } from '../moreFormatsLimits'
import { muxAnimatedWebp, webpFrameData } from './webpMux'
import type { WebpAnimationFrame } from './webpMux'

/**
 * The Animated WebP frame sink (#858): receives every frame the shared
 * export pipeline composes (`ExportFrameSink`, exportVideo.ts), keeps one
 * per tick of a fixed frame-rate grid, encodes each kept frame as a still
 * WebP with the browser's own encoder, and muxes the stills into an
 * animated WebP (`webpMux.ts`). The numbers, and why, are in
 * `moreFormatsLimits.ts`.
 */

/** The sink's parameters; the defaults are the plugin's stated limits. */
export interface WebpSinkOptions {
  frameRate?: number
  maxDimension?: number
  quality?: number
  /**
   * The exported window, in sequence seconds (#1357). The animation covers
   * exactly its ticks, however late the pipeline composed a frame: the
   * first one kept is shown from the window's start, one on a tick at or
   * after its end is not kept, and the last one kept holds until the end.
   * Absent, the animation runs from the first frame's tick to one tick
   * after the last's.
   */
  window?: ExportRange
}

/**
 * The encoded size for a composed frame: scaled down so the longer side is
 * at most `cap`, never up, never below 1 px — the GIF plugin's rule.
 */
export function webpOutputSize(
  width: number,
  height: number,
  cap: number = WEBP_MAX_DIMENSION,
): { width: number; height: number } {
  const scale = Math.min(1, cap / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/** The still WebP of a canvas, or a rejection when the browser cannot make one. */
function encodeStill(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob === null || blob.type !== 'image/webp') {
          reject(new Error('This browser did not encode the frame as WebP.'))
          return
        }
        blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject)
      },
      'image/webp',
      quality,
    )
  })
}

/**
 * A sink that keeps the first frame on or after each grid tick, draws it
 * scaled into a canvas of its own and starts that canvas's WebP encode at
 * once. The pipeline's canvas is reused for the next frame as soon as
 * `frame` returns, so the frame is copied before the asynchronous encode
 * begins, and each kept frame gets its own canvas until its encode is done.
 * `finish` waits for every encode and muxes the stills in order.
 */
export function createWebpFrameSink(options: WebpSinkOptions = {}): ExportFrameSink {
  const frameRate = options.frameRate ?? WEBP_FRAME_RATE
  const cap = options.maxDimension ?? WEBP_MAX_DIMENSION
  const quality = options.quality ?? WEBP_QUALITY
  const ticks: number[] = []
  const stills: Promise<Uint8Array>[] = []
  let size: { width: number; height: number } | null = null

  return {
    frame(canvas, sequenceTime) {
      const tick = tickToKeep(sequenceTime, ticks.at(-1), frameRate, options.window)
      if (tick === null) return
      size ??= webpOutputSize(canvas.width, canvas.height, cap)
      const copy = document.createElement('canvas')
      copy.width = size.width
      copy.height = size.height
      const context = copy.getContext('2d')
      if (context === null) return
      context.drawImage(canvas, 0, 0, size.width, size.height)
      ticks.push(tick)
      const still = encodeStill(copy, quality)
      // Settled later by `finish`; marked handled now so a failed encode is
      // reported there, once, rather than as an unhandled rejection too.
      still.catch(() => {})
      stills.push(still)
    },
    async finish() {
      if (size === null) throw new Error('The export produced no frames.')
      const durations = tickDurations(ticks, frameRate, options.window?.end)
      const encoded = await Promise.all(stills)
      const frames: WebpAnimationFrame[] = encoded.map((bytes, index) => ({
        data: webpFrameData(bytes),
        durationMs: durations[index],
      }))
      const file = muxAnimatedWebp(size.width, size.height, frames)
      return new Blob([file], { type: 'image/webp' })
    },
  }
}
