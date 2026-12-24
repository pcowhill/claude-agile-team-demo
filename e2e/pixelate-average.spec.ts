import { expect, test } from '@playwright/test'

/**
 * Every block of a Pixelate is the average of what it covers (#1476), for a
 * redaction (`drawRedactions`) and for the effect (`pixelatedCard`). A block
 * used to show the pixel at its middle: from text that drifts under a
 * region, 200 frames gave every word back.
 *
 * The app's own functions are called straight, in the page. A block's true
 * average is added up here from the picture's pixels, each weighed by how
 * much of it lies in the block.
 */

const WIDTH = 640
const HEIGHT = 360

/** 8-bit rounding, up to half a level lost at each of up to six halvings. */
const ROUNDING = 3
/**
 * Where a block is not a power of two in pixels, the first step, by less than
 * 2, does not weigh every pixel alike: with letters up to 11 was measured, at
 * 12 px blocks, and 6 with lines in blocks of 15.65 px. The pixel at a block's
 * middle is up to 218 off.
 */
const UNEVEN = 14

/** The largest distance of any block from its average, per picture and block size. */
interface Worst {
  /** Blocks 16 px wide, and 360 / 23 = 15.65 px high, over lines lying down. */
  uneven: Record<string, number>
  redaction: Record<string, number>
  effect: Record<string, number>
  /** The same for a redaction over letters, over 200 frames in which they drift. */
  drifting: Record<string, number>
}

test('each block of a Pixelate redaction and of the Pixelate effect is the average of what it covers, over lines and over letters that drift (#1476)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const worst = await page.evaluate(
    async ({ WIDTH, HEIGHT }): Promise<Worst> => {
      const load = async <T>(path: string) =>
        (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
      const { drawRedactions } = await load<typeof import('../src/lib/redaction')>('src/lib/redaction.ts')
      const { pixelatedCard } = await load<typeof import('../src/lib/exportVideo')>('src/lib/exportVideo.ts')

      const canvasOf = (width: number, height: number) => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        return { canvas, context: canvas.getContext('2d', { willReadFrequently: true })! }
      }
      const { canvas: picture, context: paint } = canvasOf(WIDTH, HEIGHT)
      const black = () => {
        paint.fillStyle = '#000'
        paint.fillRect(0, 0, WIDTH, HEIGHT)
        paint.fillStyle = '#fff'
      }
      const lines = (every: number, from: number, wide: number, across = true) => () => {
        black()
        for (let at = from; at < (across ? WIDTH : HEIGHT); at += every) {
          if (across) paint.fillRect(at, 0, wide, HEIGHT)
          else paint.fillRect(0, at, WIDTH, wide)
        }
      }
      const pictures = {
        '2 px in the middle of every 16': lines(16, 7, 2),
        '4 px at the left of every 16': lines(16, 0, 4),
        '2 px on, 2 px off': lines(4, 0, 2),
      }

      /** `value`, as one line per block of the grid: the furthest from the average under it. */
      const furthest = (columns: number, rows: number, value: (column: number, row: number) => number) => {
        const { data } = paint.getImageData(0, 0, WIDTH, HEIGHT)
        // Sums over everything above and left of a point, so that a block's is four reads.
        const sums = new Float64Array((WIDTH + 1) * (HEIGHT + 1))
        for (let y = 0; y < HEIGHT; y++) {
          for (let x = 0; x < WIDTH; x++) {
            sums[(y + 1) * (WIDTH + 1) + x + 1] =
              data[4 * (y * WIDTH + x)] + sums[y * (WIDTH + 1) + x + 1] + sums[(y + 1) * (WIDTH + 1) + x] - sums[y * (WIDTH + 1) + x]
          }
        }
        /** The sum up to a point between pixels: in proportion. */
        const upTo = (x: number, y: number) => {
          const [left, top] = [Math.min(WIDTH - 1, Math.floor(x)), Math.min(HEIGHT - 1, Math.floor(y))]
          const [dx, dy] = [x - left, y - top]
          const at = (column: number, row: number) => sums[row * (WIDTH + 1) + column]
          return (
            (1 - dx) * (1 - dy) * at(left, top) + dx * (1 - dy) * at(left + 1, top) +
            (1 - dx) * dy * at(left, top + 1) + dx * dy * at(left + 1, top + 1)
          )
        }
        const [wide, high] = [WIDTH / columns, HEIGHT / rows]
        let most = 0
        for (let row = 0; row < rows; row++) {
          for (let column = 0; column < columns; column++) {
            const [x0, y0, x1, y1] = [column * wide, row * high, (column + 1) * wide, (row + 1) * high]
            const average = (upTo(x1, y1) - upTo(x0, y1) - upTo(x1, y0) + upTo(x0, y0)) / (wide * high)
            most = Math.max(most, Math.abs(value(column, row) - average))
          }
        }
        return most
      }

      const { context: frame } = canvasOf(WIDTH, HEIGHT)
      const redacted = (blockSize: number) => {
        frame.drawImage(picture, 0, 0)
        drawRedactions({
          context: frame,
          source: picture,
          regions: [{ id: 'r', left: 0, top: 0, width: 1, height: 1, start: 0, end: 9, style: 'pixelate', blockSize }],
          sourceTime: 1,
          crop: undefined,
          sourceWidth: WIDTH,
          sourceHeight: HEIGHT,
          drawRect: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
        })
        const { data } = frame.getImageData(0, 0, WIDTH, HEIGHT)
        const [columns, rows] = [Math.ceil(WIDTH / blockSize), Math.ceil(HEIGHT / blockSize)]
        return furthest(columns, rows, (column, row) => {
          const x = Math.floor(((column + 0.5) * WIDTH) / columns)
          return data[4 * (Math.floor(((row + 0.5) * HEIGHT) / rows) * WIDTH + x)]
        })
      }
      const effect = (blockSize: number) => {
        const [columns, rows] = [Math.ceil(WIDTH / blockSize), Math.ceil(HEIGHT / blockSize)]
        const small = pixelatedCard(
          { width: WIDTH, height: HEIGHT },
          { columns, rows },
          { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
          'none',
          { enabled: true, quality: 'low' },
          (target) => target.drawImage(picture, 0, 0),
        )!
        const { context } = canvasOf(columns, rows)
        context.drawImage(small, 0, 0)
        const { data } = context.getImageData(0, 0, columns, rows)
        return furthest(columns, rows, (column, row) => data[4 * (row * columns + column)])
      }

      const worst: Worst = { uneven: {}, redaction: {}, effect: {}, drifting: {} }
      for (const [name, draw] of Object.entries(pictures)) {
        draw()
        for (const blockSize of [4, 16, 33, 100]) {
          worst.redaction[`${name}, ${blockSize} px blocks`] = redacted(blockSize)
          worst.effect[`${name}, ${blockSize} px blocks`] = effect(blockSize)
        }
      }
      lines(16, 7, 2, false)()
      worst.uneven = { redaction: redacted(16), effect: effect(16) }
      for (const blockSize of [12, 16, 33]) {
        let most = 0
        for (let n = 0; n < 200; n++) {
          black()
          paint.font = '28px sans-serif'
          for (let line = 1; line < 24; line++) paint.fillText(`${line} Jane Example, 12 Sample Street`, 200 - n, line * 42 - 3 * n)
          most = Math.max(most, redacted(blockSize))
        }
        worst.drifting[`${blockSize} px blocks`] = most
      }
      return worst
    },
    { WIDTH, HEIGHT },
  )
  console.log(`furthest from the average: ${JSON.stringify(worst)}`)
  for (const how of ['redaction', 'effect'] as const) {
    expect(Object.keys(worst[how])).toHaveLength(12)
    for (const [what, off] of Object.entries(worst[how])) expect.soft(off, `${how}: ${what}`).toBeLessThanOrEqual(ROUNDING)
  }
  expect(Object.keys(worst.drifting)).toHaveLength(3)
  for (const [what, off] of Object.entries(worst.uneven)) expect.soft(off, `lines lying down, ${what}`).toBeLessThanOrEqual(UNEVEN)
  for (const [what, off] of Object.entries(worst.drifting)) expect.soft(off, `letters, ${what}`).toBeLessThanOrEqual(UNEVEN)
})
