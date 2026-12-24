/**
 * Draws a picture as one pixel per block, each the average colour of what
 * the block covers (#1476). A Pixelate redaction and the Pixelate effect
 * both shrink through here.
 *
 * One `drawImage` does not average. With the browser's default smoothing it
 * reads the few pixels nearest to each block's middle and skips the rest, so
 * a block showed a true pixel of what it hides. Over 200 frames of text
 * drifting 3 px down and 1 px sideways a frame, those pixels put together
 * gave the text back.
 *
 * So the picture is shrunk by halves. A step of exactly 2 reads every pixel,
 * at the same weight, at any smoothing setting. The first step takes up what
 * is left over, a factor below 2, which reads every pixel as well, if not
 * all at one weight: a block may then be a few levels off its true average.
 */

/** Slack for a block that arithmetic put a hair under a power of two. */
const HALVING_EPSILON = 1e-6

/** How many times `perBlock` source pixels can be halved with one or more left. */
function halvings(perBlock: number): number {
  return Math.max(0, Math.floor(Math.log2(perBlock) + HALVING_EPSILON))
}

/**
 * A drawer of block averages with two canvases of its own, made when first
 * needed and only ever grown, for a caller to keep between draws.
 *
 * It fills `grid.columns` × `grid.rows` at `target`'s origin from the `from`
 * rectangle of `source`. `back` prepares the first canvas the picture lands
 * on: a redaction fills it, so that a see-through picture is averaged with
 * the mask's colour (#1475). Without it, a see-through picture's blocks are
 * see-through.
 *
 * Returns false, with nothing drawn, when it cannot get a canvas. A
 * redaction then has to hide its region another way.
 */
export function createBlockAverager(
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): (
  target: CanvasRenderingContext2D,
  source: CanvasImageSource,
  from: { x: number; y: number; width: number; height: number },
  grid: { columns: number; rows: number },
  back?: (context: CanvasRenderingContext2D, width: number, height: number) => void,
) => boolean {
  const kept: HTMLCanvasElement[] = []
  const scratch = (slot: 0 | 1, width: number, height: number): CanvasRenderingContext2D | null => {
    const canvas = (kept[slot] ??= createCanvas())
    if (canvas.width < width) canvas.width = width
    if (canvas.height < height) canvas.height = height
    const context = canvas.getContext('2d')
    context?.clearRect(0, 0, width, height)
    return context
  }
  return (target, source, from, { columns, rows }, back) => {
    let across = halvings(from.width / columns)
    let down = halvings(from.height / rows)
    let slot: 0 | 1 = 0
    let picture = source
    let { x, y, width, height } = from
    for (let first = true; ; first = false) {
      const last = across === 0 && down === 0
      const toWidth = columns * 2 ** across
      const toHeight = rows * 2 ** down
      const onto = last ? target : scratch(slot, toWidth, toHeight)
      if (onto === null) return false
      if (first) back?.(onto, toWidth, toHeight)
      onto.imageSmoothingEnabled = true
      onto.drawImage(picture, x, y, width, height, 0, 0, toWidth, toHeight)
      if (last) return true
      picture = kept[slot]
      x = 0
      y = 0
      width = toWidth
      height = toHeight
      slot = slot === 0 ? 1 : 0
      across = Math.max(0, across - 1)
      down = Math.max(0, down - 1)
    }
  }
}
