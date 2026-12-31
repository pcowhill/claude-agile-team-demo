import { execFileSync } from 'node:child_process'
import { evenShards, inDealtOrder, meanTimes, sameTests, testTimesIn } from './shardWeights.ts'
import type { TestTime } from './shardWeights.ts'

/**
 * Says how long CI's browser shards took in the given runs of `ci.yml`, and
 * which weights in `shardWeights.ts` would make them take the same time
 * (#1587):
 *
 *     node tools/runShardWeights.ts <run id>…
 *
 * The runs are of the whole suite. For the weights they are of one commit,
 * and two or three are better than one, since CI's machines differ. Needs
 * `gh`.
 */
const REPO = 'repos/pcowhill/claude-agile-team-demo'
const gh = (path: string) => execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 2 ** 28 })
const minutes = (ms: number) => (ms / 60_000).toFixed(1)

interface Job {
  id: number
  name: string
  started_at: string
  completed_at: string
}
const SHARD_JOB = /^Browser tests \((\w+) (\d+)\/(\d+)\)$/

const runs = process.argv.slice(2)
if (runs.length === 0) {
  console.error('Usage: node tools/runShardWeights.ts <run id>…')
  process.exit(1)
}
/** By browser: how many shards it has, how long each took in each run, and each run's tests where its logs have them. */
const browsers = new Map<string, { shards: number; took: number[][]; tests: (TestTime[] | undefined)[] }>()
for (const run of runs) {
  const { jobs } = JSON.parse(gh(`${REPO}/actions/runs/${run}/jobs?per_page=100`)) as { jobs: Job[] }
  const shardJobs = jobs
    .flatMap((job) => {
      const [, name, shard, shards] = SHARD_JOB.exec(job.name) ?? []
      return name === undefined ? [] : [{ ...job, project: name.toLowerCase(), shard: Number(shard), shards: Number(shards) }]
    })
    .sort((a, b) => a.shard - b.shard)
  for (const project of new Set(shardJobs.map((job) => job.project))) {
    const own = shardJobs.filter((job) => job.project === project)
    const browser = browsers.get(project) ?? { shards: own[0].shards, took: [], tests: [] }
    browsers.set(project, browser)
    browser.took.push(own.map(({ started_at, completed_at }) => Date.parse(completed_at) - Date.parse(started_at)))
    const tests = own.map(({ id }) => testTimesIn(gh(`${REPO}/actions/jobs/${id}/logs`)))
    browser.tests.push(tests.every((times) => times !== undefined) ? inDealtOrder(tests) : undefined)
  }
}

for (const [project, { shards, took, tests }] of browsers) {
  console.log(`${project}: minutes that each shard's job took`)
  took.forEach((run, index) => console.log(`  ${runs[index]}: ${run.map(minutes).join('  ')}`))
  if (!sameTests(tests)) {
    console.log('  no weights: for those, take runs of one commit whose logs have the times of the tests')
    continue
  }
  const even = evenShards(meanTimes(tests), shards)
  console.log(`  weights for an equal time: [${even.map((shard) => shard.tests).join(', ')}]`)
  console.log(`  minutes of tests in each then: ${even.map(({ ms }) => minutes(ms)).join('  ')}`)
}
