import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { evenShards, inDealtOrder, meanTimes, sameTests, SHARD_WEIGHTS, shardWeightsFor, testTimesIn, testTimesLine } from './shardWeights.ts'

describe('the tests of a CI shard (#1587)', () => {
  it('has a weight for each of the shards that CI splits a browser into', () => {
    // With another number of them the shards would be equal again, silently.
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf8')
    const { firefox, chromium } = SHARD_WEIGHTS
    const shards = [...workflow.matchAll(/matrix\.shard \}\}\/\$\{\{ (.*?) \}\}/g)].map(([, count]) => count)
    // In the job's name and in the step that runs them.
    expect(shards).toEqual(Array(2).fill(`matrix.project == 'firefox' && ${firefox.length} || ${chromium.length}`))
    const numbers = Array.from({ length: firefox.length }, (_, index) => index + 1)
    expect(workflow).toContain(`shard: [${numbers.join(', ')}]`)
    const without = [...workflow.matchAll(/- project: chromium\n\s+shard: (\d+)/g)].map(([, shard]) => Number(shard))
    expect(without).toEqual(numbers.slice(chromium.length))
  })

  it('goes by the browser and the number of shards on the command line', () => {
    const firefox = SHARD_WEIGHTS.firefox.join(':')
    expect(shardWeightsFor(['test', '--project=firefox', '--shard=1/5', '--list'])).toBe(firefox)
    expect(shardWeightsFor(['test', '--shard', '3/5', '--project', 'firefox'])).toBe(firefox)
  })

  it('leaves the shards equal where it has no weights for them', () => {
    // A dispatched `--shard=1/5` runs in Chromium's jobs too.
    expect(shardWeightsFor(['test', '--project=chromium', '--shard=1/5'])).toBeUndefined()
    expect(shardWeightsFor(['test', '--shard=1/5'])).toBeUndefined()
    expect(shardWeightsFor(['test', '--project=firefox'])).toBeUndefined()
  })
})

describe('working the weights out again', () => {
  const tests = (...times: number[]) => times.map((ms) => ({ file: 'a.spec.ts', worker: 'w', ms }))

  it('reads the times from the end of a shard’s log', () => {
    const shard = [...tests(12, 3), { file: 'b.spec.ts', worker: 'w', ms: 40 }, { file: 'b.spec.ts', worker: 'camera', ms: 5 }]
    const line = `2026-12-31T18:00:00.0000000Z ${testTimesLine(shard)}`
    expect(testTimesIn(`···\n${line}\n2026-12-31T18:00:01.0000000Z Post job cleanup.`)).toEqual(shard)
    expect(testTimesIn('···')).toBeUndefined()
  })

  it('puts the tests that need a worker of their own last, as Playwright does', () => {
    // A shard lists its own tests by the alphabet, whichever worker they need.
    const [camera, first, last] = [['camera.spec.ts', 'camera'], ['a.spec.ts', 'w'], ['z.spec.ts', 'w']]
      .map(([file, worker]) => ({ file, worker, ms: 1 }))
    expect(inDealtOrder([[first], [camera, last]])).toEqual([first, last, camera])
  })

  it('takes each test’s mean over the runs', () => {
    expect(meanTimes([tests(10, 20), tests(30, 20)])).toEqual(tests(20, 20))
  })

  it('knows runs of different tests, and those whose logs have no times', () => {
    expect(sameTests([tests(10, 20), tests(30, 20)])).toBe(true)
    expect(sameTests([tests(10, 20), tests(30)])).toBe(false)
    expect(sameTests([tests(10), [{ file: 'b.spec.ts', worker: 'w', ms: 10 }]])).toBe(false)
    expect(sameTests([undefined, undefined])).toBe(false)
  })

  it('cuts the tests, in their order, where each shard has its share of the time', () => {
    expect(evenShards(tests(30, 30, 10, 10, 10, 10, 10, 10), 2)).toEqual([{ tests: 2, ms: 60 }, { tests: 6, ms: 60 }])
    // Every test is in one of them, however uneven they are.
    expect(evenShards(tests(100, 1, 1), 3).reduce((sum, shard) => sum + shard.tests, 0)).toBe(3)
  })
})
