import { GIFEncoder, applyPalette, quantize } from 'gifenc'
import type { GifPalette } from 'gifenc'
import type { ExportFrameSink, ExportRange } from '../../lib/exportVideo'
import { tickDurations, tickToKeep } from '../exportTicks'
import { GIF_FRAME_RATE, GIF_MAX_DIMENSION } from '../gifLimits'

/**
 * The GIF plugin's frame sink (#198): receives every frame the shared export
 * pipeline composes (`ExportFrameSink`, exportVideo.ts) and encodes an
 * animated GIF with `gifenc`. Lives in the plugin's lazy chunk — gifenc must
 * never be reachable from the entry bundle (`npm run check:bundle` enforces
 * it, ADR 0003).
 *
 * The defaults below are the plugin's stated limits (shown in the export
 * modal via the format `note`):
 *
 * - **10 fps.** GIF frame delays are stored in centiseconds, so 10 fps is
 *   exactly 10 cs per tick — timing stays exact, files stay a third of a
 *   30 fps recording, and 10 fps is the conventional screen-capture GIF
 *   rate. The pipeline plays in real time; the sink samples down to this
 *   rate by sequence time, whatever the modal's frame-rate setting says.
 * - **480 px dimension cap.** GIF is palette-mapped and LZW-compressed —
 *   costs grow with area, and a 4K GIF would be enormous and slow to
 *   encode in-tab. The composed frame (whatever resolution the modal
 *   requested — composition coordinates stay exact) is scaled down
 *   proportionally so its longer side is at most 480 px.
 * - **256-color palette per frame** (GIF's maximum), quantized from that
 *   frame's own pixels, so a scene change re-quantizes rather than smearing
 *   one global palette across unrelated shots.
 */
export { GIF_FRAME_RATE, GIF_MAX_DIMENSION }
/** GIF's palette-size ceiling. */
export const GIF_MAX_COLORS = 256

/**
 * The encoded GIF's dimensions for a composed frame (#198): scaled down
 * proportionally so the longer side is at most `cap`, never scaled up, and
 * never below 1 px. Exported for the plugin's unit tests — this is the
 * parameter mapping between the modal's resolution settings and the GIF.
 */
export function gifOutputSize(
  width: number,
  height: number,
  cap: number = GIF_MAX_DIMENSION,
): { width: number; height: number } {
  const scale = Math.min(1, cap / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/** The sink's parameters. */
export interface GifSinkOptions {
  /**
   * The exported window, in sequence seconds, as the Animated WebP sink's
   * (#1357, #1358): the GIF covers exactly its ticks. Absent, it runs from
   * the first frame's tick to one tick after the last's.
   */
  window?: ExportRange
}

/** A frame encoded but not written yet, on the tick it was kept on. */
interface PendingFrame {
  tick: number
  indexed: Uint8Array
  palette: GifPalette
}

/**
 * A sink that samples the pipeline's real-time frames down to
 * `GIF_FRAME_RATE` by sequence time and encodes each kept frame: scale into
 * an offscreen canvas at the capped size, quantize that frame's pixels to a
 * palette, and map. `finish` returns the assembled bytes as an `image/gif`
 * Blob.
 *
 * GIF writes a frame's delay in front of its pixels, and how long a frame
 * lasts is known only once the next one is kept: a busy page composes no
 * frame for some ticks, and the frame before them holds through them
 * (#1358; a fixed delay made a 2 s GIF last 1.1 s). So each frame waits for
 * the next, and the last one for `finish`. One frame is held at a time.
 */
export function createGifFrameSink(options: GifSinkOptions = {}): ExportFrameSink {
  const encoder = GIFEncoder()
  let scaled: HTMLCanvasElement | null = null
  let scaledContext: CanvasRenderingContext2D | null = null
  let size = { width: 0, height: 0 }
  let pending: PendingFrame | null = null

  const write = (frame: PendingFrame, delay: number) =>
    encoder.writeFrame(frame.indexed, size.width, size.height, { palette: frame.palette, delay })

  return {
    frame(canvas, sequenceTime) {
      const tick = tickToKeep(sequenceTime, pending?.tick, GIF_FRAME_RATE, options.window)
      if (tick === null) return
      if (scaled === null) {
        size = gifOutputSize(canvas.width, canvas.height)
        scaled = document.createElement('canvas')
        scaled.width = size.width
        scaled.height = size.height
        scaledContext = scaled.getContext('2d', { willReadFrequently: true })
      }
      if (scaledContext === null) return
      scaledContext.drawImage(canvas, 0, 0, size.width, size.height)
      const { data } = scaledContext.getImageData(0, 0, size.width, size.height)
      // The composition draws on an opaque black stage — no transparency to
      // preserve — so quantize in the palette format without alpha.
      const palette = quantize(data, GIF_MAX_COLORS, { format: 'rgb444' })
      const indexed = applyPalette(data, palette, 'rgb444')
      if (pending !== null) write(pending, tickDurations([pending.tick, tick], GIF_FRAME_RATE)[0])
      pending = { tick, indexed, palette }
    },
    async finish() {
      if (pending === null) throw new Error('The export produced no frames.')
      write(pending, tickDurations([pending.tick], GIF_FRAME_RATE, options.window?.end)[0])
      encoder.finish()
      // Copy the encoder's view into a fresh buffer: BlobPart wants a plain
      // ArrayBuffer-backed array, and the copy detaches the Blob from the
      // encoder's growing internal buffer.
      const bytes = Uint8Array.from(encoder.bytesView())
      return new Blob([bytes], { type: 'image/gif' })
    },
  }
}
