import { describe, expect, it } from 'vitest'
import { createBlockAverager } from './blockAverage'

/** Canvases that log what is drawn onto them: from which, its rectangle, and the size it is given. */
function recording() {
  const log: string[] = []
  let made = 0
  const canvasOf = (name: string) => {
    const canvas = {
      name,
      width: 0,
      height: 0,
      getContext: () => ({
        clearRect: () => log.push(`${name}: clear`),
        drawImage: (source: { name: string }, ...at: number[]) =>
          log.push(`${name}: ${source.name} ${at.slice(2, 4).join('x')} -> ${at.slice(6).join('x')}`),
      }),
    }
    return canvas as unknown as HTMLCanvasElement
  }
  return { log, canvasOf, createCanvas: () => canvasOf(`scratch ${++made}`) }
}

describe('createBlockAverager (#1476)', () => {
  const picture = { name: 'picture' } as unknown as CanvasImageSource

  it('never shrinks by more than 2 in one step, so that no pixel is skipped, and ends on the grid', () => {
    for (const perBlock of [1, 1.5, 2, 3, 4, 5, 12, 15.65, 16, 33, 100, 200]) {
      const { log, canvasOf, createCanvas } = recording()
      const target = canvasOf('grid').getContext('2d')!
      const from = { x: 3, y: 5, width: 7 * perBlock, height: 4 * perBlock * 1.3 }
      expect(createBlockAverager(createCanvas)(target, picture, from, { columns: 7, rows: 4 })).toBe(true)
      const draws = log.filter((line) => line.includes('->'))
      for (const draw of draws) {
        const [fromWidth, fromHeight, width, height] = draw.match(/[\d.]+x[\d.]+/g)!.flatMap((size) => size.split('x').map(Number))
        expect(fromWidth / width, draw).toBeLessThanOrEqual(2.00001)
        expect(fromHeight / height, draw).toBeLessThanOrEqual(2.00001)
      }
      expect(draws.at(-1)).toMatch(/^grid: .* -> 7x4$/)
    }
  })

  it('halves each way as often as that way needs, on two canvases cleared before each use', () => {
    const { log, canvasOf, createCanvas } = recording()
    const average = createBlockAverager(createCanvas)
    const target = canvasOf('grid').getContext('2d')!
    const back = () => log.push('back')
    average(target, picture, { x: 0, y: 0, width: 80, height: 10 }, { columns: 10, rows: 5 }, back)
    const once = [
      'scratch 1: clear',
      'back',
      'scratch 1: picture 80x10 -> 80x10',
      'scratch 2: clear',
      'scratch 2: scratch 1 80x10 -> 40x5',
      'scratch 1: clear',
      'scratch 1: scratch 2 40x5 -> 20x5',
      'grid: scratch 1 20x5 -> 10x5',
    ]
    expect(log).toEqual(once)
    // The next draw uses the same two.
    average(target, picture, { x: 0, y: 0, width: 80, height: 10 }, { columns: 10, rows: 5 }, back)
    expect(log).toEqual([...once, ...once])
  })

  it('draws nothing and says so when it cannot get a canvas', () => {
    const { log, canvasOf } = recording()
    const none = () => ({ getContext: () => null }) as unknown as HTMLCanvasElement
    const target = canvasOf('grid').getContext('2d')!
    expect(createBlockAverager(none)(target, picture, { x: 0, y: 0, width: 80, height: 40 }, { columns: 10, rows: 5 })).toBe(false)
    expect(log).toEqual([])
  })
})
