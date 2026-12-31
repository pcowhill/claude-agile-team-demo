import { basename } from 'node:path'
import type { FullConfig, Reporter, Suite } from '@playwright/test/reporter'
import { testTimesLine } from './shardWeights.ts'

/**
 * Ends a CI shard's log with one line that has the time of each of its
 * tests. From it `tools/runShardWeights.ts` works out how many tests each
 * shard should get (#1587), so any run of the suite will do for that.
 */
export default class TestTimesReporter implements Reporter {
  private suite: Suite | undefined

  onBegin(_config: FullConfig, suite: Suite) {
    this.suite = suite
  }

  onEnd() {
    const times = (this.suite?.allTests() ?? []).map((test) => ({
      file: basename(test.location.file),
      // Not in Playwright's documentation: which tests can share a worker.
      // Without it the weights come out a little less even.
      worker: (test as { _workerHash?: string })._workerHash ?? '',
      ms: test.results.reduce((sum, { duration }) => sum + duration, 0),
    }))
    console.log(testTimesLine(times))
  }

  /** Or Playwright would leave its dots out. */
  printsToStdio() {
    return false
  }
}
