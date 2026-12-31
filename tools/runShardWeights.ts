import { execFileSync } from 'node:child_process'
import { evenShards, meanTimes, testTimesIn } from './shardWeights.ts'
import type { TestTime } from './shardWeights.ts'

/**
 * Says how long CI's browser shards took in the given runs of `ci.yml`, and
 * which weights in `shardWeights.ts` would make them take the same time
 * (#1587):
 *
 *     node tools/runShardWeights.ts <run id>…
 *
 * The runs are of the whole suite and of one commit. Two or three are better
 * than one, since CI's machines differ. Needs `gh`.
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
/** By browser: how many shards it has, how long each took in each run, and each run's tests. */
const browsers = new Map<string, { shards: number; took: number[][]; tests: TestTime[][] }>()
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
    browser.tests.push(own.flatMap(({ id, name }) => {
      const times = testTimesIn(gh(`${REPO}/actions/jobs/${id}/logs`))
      if (times === undefined) throw new Error(`No test times in the log of ${name} in run ${run}.`)
      return times
    }))
  }
}

for (const [project, { shards, took, tests }] of browsers) {
  console.log(`${project}: minutes that each shard's job took`)
  took.forEach((run, index) => console.log(`  ${runs[index]}: ${run.map(minutes).join('  ')}`))
  const even = evenShards(meanTimes(tests), shards)
  console.log(`  even, by the time of the tests: [${even.map((shard) => shard.tests).join(', ')}]`)
  console.log(`  minutes of tests in each then: ${even.map(({ ms }) => minutes(ms)).join('  ')}`)
}
