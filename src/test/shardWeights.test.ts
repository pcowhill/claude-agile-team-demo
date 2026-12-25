import { describe, expect, it } from 'vitest'
import workflow from '../../.github/workflows/ci.yml?raw'
import { SHARD_WEIGHTS, shardWeightsFor } from './shardWeights'

describe('the tests of a CI shard (#1527)', () => {
  it('has a weight for each of the shards that CI splits a browser into', () => {
    // With another number of them the shards would be equal again, silently.
    const shards = [...workflow.matchAll(/- project: (\w+)\n\s+name: \w+\n\s+shards: (\d+)/g)]
    expect(Object.fromEntries(shards.map(([, project, count]) => [project, Number(count)]))).toEqual(
      Object.fromEntries(Object.entries(SHARD_WEIGHTS).map(([project, weights]) => [project, weights.length])),
    )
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
