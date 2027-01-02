/**
 * How many of a browser's tests each of its CI shards runs, in proportion
 * (#1527, #1587). With equal numbers a run waits for the shards with the
 * slow specs: Playwright deals the spec files out by the alphabet, so all of
 * `export-…` came to the first one or two.
 *
 * `node tools/runShardWeights.ts <run id>…` works them out again from any
 * runs of the whole suite. Old weights cost time only: every test still runs
 * in exactly one shard. Chromium's are from five runs,
 * 53010832733 and 53015229770 the first and the last, and Firefox's from
 * three: 53234743650, 53234745640 and 53234747481.
 */
export const SHARD_WEIGHTS: Record<string, readonly number[]> = {
  chromium: [198, 290, 255, 321],
  firefox: [200, 245, 176, 264, 231],
}

/**
 * The weights for one `playwright test` command line, as the variable that
 * Playwright reads them from takes them. Undefined, for equal shards, where
 * it names no one browser or splits it into another number of shards.
 */
export function shardWeightsFor(argv: readonly string[]): string | undefined {
  const value = (flag: string) => {
    const at = argv.findIndex((arg) => arg === flag || arg.startsWith(`${flag}=`))
    if (at === -1) return undefined
    return argv[at] === flag ? argv[at + 1] : argv[at].slice(flag.length + 1)
  }
  const weights = SHARD_WEIGHTS[value('--project') ?? '']
  const total = Number(value('--shard')?.split('/')[1])
  return weights?.length === total ? weights.join(':') : undefined
}

/** What the line of `testTimesReporter.ts` begins with. */
const TEST_TIMES = 'Test times (ms): '

/** One test's file, which workers can run it, and how long it took, in milliseconds. */
export interface TestTime {
  file: string
  worker: string
  ms: number
}

/** The line that `testTimesIn` reads: the tests as [worker, file, times], for each run of tests that share the first two. */
export function testTimesLine(tests: readonly TestTime[]): string {
  const rows: [worker: string, file: string, times: number[]][] = []
  for (const { file, worker, ms } of tests) {
    const last = rows.at(-1)
    if (last?.[0] === worker && last[1] === file) last[2].push(ms)
    else rows.push([worker, file, [ms]])
  }
  return TEST_TIMES + JSON.stringify(rows)
}

/** The tests of one shard, from its log. Undefined where the line is not there. */
export function testTimesIn(log: string): TestTime[] | undefined {
  const at = log.lastIndexOf(TEST_TIMES)
  if (at === -1) return undefined
  const rows = JSON.parse(log.slice(at + TEST_TIMES.length).split('\n')[0]) as [string, string, number[]][]
  return rows.flatMap(([worker, file, times]) => times.map((ms) => ({ file, worker, ms })))
}

/**
 * All of a browser's tests, from its `shards`, in the order in which
 * Playwright deals them out: by the alphabet, but those that need a worker
 * with options of its own, such as a fake camera, after all the others.
 */
export function inDealtOrder(shards: readonly (readonly TestTime[])[]): TestTime[] {
  const byWorker = new Map<string, TestTime[]>()
  // The first test of all needs none, so those that need none come first here too.
  for (const test of shards.flat()) byWorker.set(test.worker, [...(byWorker.get(test.worker) ?? []), test])
  return [...byWorker.values()].flat()
}

/** Whether each of `runs` has its tests' times, and they are the same tests in the same order. */
export function sameTests(runs: readonly (readonly TestTime[] | undefined)[]): runs is TestTime[][] {
  const [first] = runs
  return first !== undefined && runs.every((run) =>
    run?.length === first.length && run.every(({ file }, index) => file === first[index].file))
}

/** Each test's mean time over several `runs` of the same tests. */
export function meanTimes(runs: readonly (readonly TestTime[])[]): TestTime[] {
  return runs[0].map((test, index) => ({ ...test, ms: runs.reduce((sum, run) => sum + run[index].ms, 0) / runs.length }))
}

/** How many tests each of `shards` gets for all to take about the same time, and how long each then takes. */
export function evenShards(tests: readonly TestTime[], shards: number): { tests: number; ms: number }[] {
  const total = tests.reduce((sum, { ms }) => sum + ms, 0)
  const even = Array.from({ length: shards }, () => ({ tests: 0, ms: 0 }))
  let before = 0
  for (const { ms } of tests) {
    // It goes where its middle falls.
    const shard = even[Math.min(shards - 1, Math.floor(((before + ms / 2) / total) * shards))]
    shard.tests++
    shard.ms += ms
    before += ms
  }
  return even
}
