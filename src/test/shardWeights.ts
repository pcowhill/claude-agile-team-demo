/**
 * How many of a browser's tests each of its CI shards runs, as proportions
 * (#1527). With equal numbers, a run waits for the shards with the slow
 * specs: Playwright deals the spec files out in alphabetical order, and
 * `export-…` and `redaction-…` stand together. Firefox's slowest of 5 took
 * 12.7 minutes on average over 19 runs, while all 5 together were 10.0 each.
 *
 * To work them out again, set CI's reporter to `list` on a branch
 * (playwright.config.ts) and dispatch the whole suite there twice: the logs
 * then have each test's time. Add the times up in the order that `--list`
 * gives, and cut where a fifth of the whole is reached, two fifths, and so
 * on. The numbers of tests between the cuts are the weights. These are from
 * runs 51737743844 and 51737752996.
 */
export const SHARD_WEIGHTS: Record<string, readonly number[]> = {
  chromium: [181, 303, 254, 274],
  firefox: [173, 239, 132, 249, 206],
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
