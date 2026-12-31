import { basename } from 'node:path'
import type { FullConfig, Reporter, Suite } from '@playwright/test/reporter'
import { TEST_TIMES } from './shardWeights.ts'

/**
 * Ends a CI shard's log with one line that has the time of each of its
 * tests, in the order in which Playwright deals them out to the shards. From
 * it `tools/runShardWeights.ts` works out how many tests each shard should
 * get (#1587), so any run of the suite will do for that.
 */
export default class TestTimesReporter implements Reporter {
  private suite: Suite | undefined

  onBegin(_config: FullConfig, suite: Suite) {
    this.suite = suite
  }

  onEnd() {
    const times: Record<string, number[]> = {}
    for (const test of this.suite?.allTests() ?? []) {
      (times[basename(test.location.file)] ??= []).push(test.results.reduce((sum, { duration }) => sum + duration, 0))
    }
    console.log(TEST_TIMES + JSON.stringify(times))
  }

  /** Or Playwright would leave its dots out. */
  printsToStdio() {
    return false
  }
}
