import { glyph, GLYPH_HEIGHT, GLYPH_WIDTH } from './bitmapFont.ts'

/**
 * A small software rasteriser for the sample clips and images (#1305):
 * an RGBA pixel buffer and the few shapes the samples draw, antialiased by
 * coverage. Everything is arithmetic on the buffer, so a frame comes out
 * the same on every machine and the samples can be rebuilt from source.
 */

/** An sRGB colour, each channel 0–255. */
export type Rgb = readonly [number, number, number]

/** A signed distance in pixels from a point to a shape's edge: negative inside. */
export type Distance = (x: number, y: number) => number

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

export class Raster {
  readonly width: number
  readonly height: number
  readonly pixels: Uint8ClampedArray

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.pixels = new Uint8ClampedArray(width * height * 4)
  }

  /** Blends `colour` at `alpha` (0–1) over pixel (x, y), source-over with straight alpha. */
  blend(x: number, y: number, colour: Rgb, alpha: number): void {
    if (alpha <= 0 || x < 0 || y < 0 || x >= this.width || y >= this.height) return
    const index = (y * this.width + x) * 4
    const p = this.pixels
    const below = p[index + 3] / 255
    const out = alpha + below * (1 - alpha)
    if (out <= 0) return
    for (let channel = 0; channel < 3; channel++) {
      p[index + channel] = Math.round((colour[channel] * alpha + p[index + channel] * below * (1 - alpha)) / out)
    }
    p[index + 3] = Math.round(out * 255)
  }

  /** Paints every pixel from `colourAt`, opaque. */
  paint(colourAt: (x: number, y: number) => Rgb): void {
    const p = this.pixels
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const [r, g, b] = colourAt(x, y)
        const index = (y * this.width + x) * 4
        p[index] = r
        p[index + 1] = g
        p[index + 2] = b
        p[index + 3] = 255
      }
    }
  }

  /** An axis-aligned rectangle on whole pixels. */
  rect(x: number, y: number, width: number, height: number, colour: Rgb, alpha = 1): void {
    const left = Math.max(0, Math.round(x))
    const top = Math.max(0, Math.round(y))
    const right = Math.min(this.width, Math.round(x + width))
    const bottom = Math.min(this.height, Math.round(y + height))
    for (let row = top; row < bottom; row++) {
      for (let column = left; column < right; column++) this.blend(column, row, colour, alpha)
    }
  }

  /**
   * Any shape given by its signed distance, antialiased: a pixel's coverage
   * is how far its centre sits inside the edge, clamped to one pixel.
   * `bounds` is the box worth testing: [left, top, right, bottom].
   */
  shape(distance: Distance, bounds: readonly [number, number, number, number], colour: Rgb, alpha = 1): void {
    const left = Math.max(0, Math.floor(bounds[0]) - 1)
    const top = Math.max(0, Math.floor(bounds[1]) - 1)
    const right = Math.min(this.width, Math.ceil(bounds[2]) + 1)
    const bottom = Math.min(this.height, Math.ceil(bounds[3]) + 1)
    for (let row = top; row < bottom; row++) {
      for (let column = left; column < right; column++) {
        const coverage = clamp01(0.5 - distance(column + 0.5, row + 0.5))
        if (coverage > 0) this.blend(column, row, colour, alpha * coverage)
      }
    }
  }

  circle(cx: number, cy: number, radius: number, colour: Rgb, alpha = 1): void {
    this.shape(circle(cx, cy, radius), [cx - radius, cy - radius, cx + radius, cy + radius], colour, alpha)
  }

  /** A ring: the band of `thickness` centred on the circle of `radius`. */
  ring(cx: number, cy: number, radius: number, thickness: number, colour: Rgb, alpha = 1): void {
    const outer = radius + thickness / 2
    this.shape(
      (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - radius) - thickness / 2,
      [cx - outer, cy - outer, cx + outer, cy + outer],
      colour,
      alpha,
    )
  }

  /** A rectangle with rounded corners, turned by `angle` radians about its centre. */
  roundedRect(
    cx: number,
    cy: number,
    width: number,
    height: number,
    radius: number,
    colour: Rgb,
    alpha = 1,
    angle = 0,
  ): void {
    const reach = Math.hypot(width, height) / 2
    this.shape(roundedBox(cx, cy, width, height, radius, angle), [cx - reach, cy - reach, cx + reach, cy + reach], colour, alpha)
  }

  /**
   * A polygon, by its corners in order, with 4×4 supersampling for its
   * edges: the cursor arrow and the logo's play mark.
   */
  polygon(points: readonly (readonly [number, number])[], colour: Rgb, alpha = 1): void {
    const xs = points.map(([x]) => x)
    const ys = points.map(([, y]) => y)
    const left = Math.max(0, Math.floor(Math.min(...xs)))
    const top = Math.max(0, Math.floor(Math.min(...ys)))
    const right = Math.min(this.width, Math.ceil(Math.max(...xs)))
    const bottom = Math.min(this.height, Math.ceil(Math.max(...ys)))
    for (let row = top; row < bottom; row++) {
      for (let column = left; column < right; column++) {
        let inside = 0
        for (let sy = 0; sy < 4; sy++) {
          for (let sx = 0; sx < 4; sx++) {
            if (insidePolygon(points, column + (sx + 0.5) / 4, row + (sy + 0.5) / 4)) inside++
          }
        }
        if (inside > 0) this.blend(column, row, colour, (alpha * inside) / 16)
      }
    }
  }

  /** `text` in the bitmap font, each font pixel `scale` pixels square, its top-left at (x, y). */
  text(text: string, x: number, y: number, scale: number, colour: Rgb, alpha = 1): void {
    ;[...text].forEach((character, index) => {
      const left = x + index * (GLYPH_WIDTH + 1) * scale
      glyph(character).forEach((row, rowIndex) =>
        row.forEach((ink, columnIndex) => {
          if (ink) this.rect(left + columnIndex * scale, y + rowIndex * scale, scale, scale, colour, alpha)
        }),
      )
    })
  }

  /** The pixels as packed RGB, for an encoder fed `rgb24`. */
  rgb(): Uint8Array {
    const out = new Uint8Array(this.width * this.height * 3)
    for (let index = 0, o = 0; index < this.pixels.length; index += 4, o += 3) {
      out[o] = this.pixels[index]
      out[o + 1] = this.pixels[index + 1]
      out[o + 2] = this.pixels[index + 2]
    }
    return out
  }
}

/** The height in pixels of one line of bitmap text at `scale`. */
export const textHeight = (scale: number) => GLYPH_HEIGHT * scale

export const circle =
  (cx: number, cy: number, radius: number): Distance =>
  (x, y) =>
    Math.hypot(x - cx, y - cy) - radius

export function roundedBox(cx: number, cy: number, width: number, height: number, radius: number, angle = 0): Distance {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return (x, y) => {
    const dx = x - cx
    const dy = y - cy
    const lx = Math.abs(dx * cos + dy * sin) - (width / 2 - radius)
    const ly = Math.abs(-dx * sin + dy * cos) - (height / 2 - radius)
    return Math.hypot(Math.max(lx, 0), Math.max(ly, 0)) + Math.min(Math.max(lx, ly), 0) - radius
  }
}

function insidePolygon(points: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let inside = false
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
    const [xi, yi] = points[index]
    const [xj, yj] = points[previous]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Linear interpolation between two colours, `t` from 0 to 1. */
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
]

/** Smooth 0 → 1 as `t` goes from `start` to `end` (smoothstep), for eased motion. */
export function ease(t: number, start: number, end: number): number {
  const u = clamp01((t - start) / (end - start))
  return u * u * (3 - 2 * u)
}
