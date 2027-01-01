/**
 * The GitHub-facing half of the Pages deploy (#1087): reads the event and
 * the repository's state, and writes the PR comments. The decisions are in
 * `pagesDeploy.ts`, which is unit-tested; this file is only I/O.
 *
 *   node tools/runPagesDeploy.ts plan     — writes the plan to $GITHUB_OUTPUT
 *   node tools/runPagesDeploy.ts check    — whether a later run has already
 *                                           published (#1092), to $GITHUB_OUTPUT
 *   node tools/runPagesDeploy.ts comment  — posts or edits each PR's comment
 *
 * Runs in `.github/workflows/deploy.yml` on `main`'s own checkout, never on
 * a PR's code. Needs GH_TOKEN, and the variables Actions sets.
 */

import { appendFileSync, readFileSync } from 'node:fs'
import {
  COMMENT_MARKER,
  DEPLOY_JOB,
  DEPLOY_STEP,
  RELAY_WORKFLOW_PATH,
  isPreviewPull,
  previewComment,
  relayEvent,
  removalStands,
  removedPreview,
  shouldDeploy,
  supersededBy,
} from './pagesDeploy.ts'
import type { DeployRun, Preview, PreviewOutcome, Pull, Trigger } from './pagesDeploy.ts'

const env = (name: string): string => {
  const value = process.env[name]
  if (value === undefined || value === '') throw new Error(`${name} is not set`)
  return value
}

const API = process.env.GITHUB_API_URL ?? 'https://api.github.com'
const REPO = env('GITHUB_REPOSITORY')

async function github<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(`${API}/repos/${REPO}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      authorization: `Bearer ${env('GH_TOKEN')}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  if (!response.ok) {
    throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${response.status} ${await response.text()}`)
  }
  return (await response.json()) as T
}

/** Every page of a list endpoint. */
async function githubList<T>(path: string): Promise<T[]> {
  const items: T[] = []
  for (let page = 1; ; page += 1) {
    const separator = path.includes('?') ? '&' : '?'
    const batch = await github<T[]>(`${path}${separator}per_page=100&page=${page}`)
    items.push(...batch)
    if (batch.length < 100) return items
  }
}

interface ApiPull {
  number: number
  state: string
  head: { sha: string; repo: { full_name: string } | null }
  labels: { name: string }[]
}

const toPull = (pull: ApiPull): Pull => ({
  number: pull.number,
  headSha: pull.head.sha,
  sameRepo: pull.head.repo?.full_name === REPO,
  labels: pull.labels.map((label) => label.name),
})

interface WorkflowRuns {
  total_count: number
  workflow_runs: { head_sha: string }[]
}

/** Whether a PR's CI passed on this commit. A dispatched run of a few tests does not say so, and builds nothing (#1621). */
async function ciPassed(sha: string): Promise<boolean> {
  const runs = await github<WorkflowRuns>(`/actions/workflows/ci.yml/runs?head_sha=${sha}&event=pull_request&status=success&per_page=1`)
  return runs.total_count > 0
}

/** The newest `main` commit whose push CI passed: the live app's root. */
async function newestPassingMain(): Promise<string> {
  const runs = await github<WorkflowRuns>(
    '/actions/workflows/ci.yml/runs?branch=main&event=push&status=success&per_page=1',
  )
  const run = runs.workflow_runs[0]
  if (run === undefined) throw new Error('no successful CI run on main to deploy')
  return run.head_sha
}

function output(values: Record<string, string>): void {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`)
  for (const line of lines) console.log(line)
  appendFileSync(env('GITHUB_OUTPUT'), `${lines.join('\n')}\n`)
}

/** The parts of the event payloads this reads (GitHub's webhook JSON). */
interface EventPayload {
  workflow_run?: {
    path: string
    display_title: string
    event: string
    head_branch: string
    conclusion: string | null
    head_sha: string
    head_repository: { full_name: string } | null
  }
  inputs?: { dry_run?: string | boolean; preview_prs?: string }
}

/** What started this run, or why it can have changed nothing. */
async function triggerOf(eventName: string, payload: EventPayload): Promise<Trigger | { ignored: string }> {
  switch (eventName) {
    case 'workflow_dispatch':
      return { kind: 'dispatch' }
    case 'workflow_run': {
      const run = payload.workflow_run!
      if (run.path === RELAY_WORKFLOW_PATH) {
        // A PR's label or close event, relayed (#1094). The PR is read
        // afresh: its labels now, not as the relay's title said.
        const event = relayEvent(
          { displayTitle: run.display_title, headRepo: run.head_repository?.full_name ?? null },
          REPO,
        )
        if ('ignored' in event) return event
        const pull = toPull(await github<ApiPull>(`/pulls/${event.pr}`))
        return { kind: 'pull', action: event.action, label: event.label, pull }
      }
      return {
        kind: 'ci',
        event: run.event,
        branch: run.head_branch,
        conclusion: run.conclusion,
        headSha: run.head_sha,
      }
    }
    default:
      throw new Error(`unexpected event ${eventName}`)
  }
}

async function plan(): Promise<void> {
  const eventName = env('GITHUB_EVENT_NAME')
  const payload = JSON.parse(readFileSync(env('GITHUB_EVENT_PATH'), 'utf8')) as EventPayload
  const trigger = await triggerOf(eventName, payload)
  if ('ignored' in trigger) {
    console.log(`deploy: false (${trigger.ignored})`)
    output({ deploy: 'false' })
    return
  }
  const openPulls = (await githubList<ApiPull>('/pulls?state=open')).map(toPull)
  const { deploy, reason } = shouldDeploy(trigger, openPulls)
  // The payload may carry a boolean input as true or as 'true'.
  const dryRun = eventName === 'workflow_dispatch' && String(payload.inputs?.dry_run) === 'true'
  console.log(`deploy: ${deploy} (${reason})${dryRun ? ', dry run' : ''}`)
  if (!deploy) {
    output({ deploy: 'false' })
    return
  }

  // A hand dispatch deploys the commit it was dispatched on, ungated, as
  // before previews existed; anything else deploys main's newest passing commit.
  const root = trigger.kind === 'dispatch' ? env('GITHUB_SHA') : await newestPassingMain()

  const candidates = openPulls.filter(isPreviewPull)
  // A dry run may name PRs to build as if they were labelled, open or not,
  // so a session can exercise preview builds without labelling a PR or
  // deploying anything (#1087).
  const forced = dryRun ? String(payload.inputs?.preview_prs ?? '').split(/[\s,]+/).filter(Boolean) : []
  for (const raw of forced) {
    const pull = toPull(await github<ApiPull>(`/pulls/${Number(raw)}`))
    if (!pull.sameRepo) console.log(`#${pull.number} is from a fork: not built`)
    else if (!candidates.some((c) => c.number === pull.number)) candidates.push(pull)
  }

  const previews: Preview[] = []
  for (const pull of candidates) {
    if (await ciPassed(pull.headSha)) previews.push({ number: pull.number, sha: pull.headSha })
    else console.log(`#${pull.number}: CI has not passed on ${pull.headSha}, so no preview this time`)
  }
  output({
    deploy: 'true',
    dry_run: String(dryRun),
    root,
    previews: JSON.stringify(previews),
    removed: String(removedPreview(trigger) ?? ''),
  })
}

interface ApiRun {
  id: number
  run_started_at: string
}

/** How many of `deploy.yml`'s newest runs `check` reads. A run takes a few
 * minutes from its start to its deploy step, and far fewer than 30 runs
 * start in that time, so a later publisher is always among them. */
const RECENT_RUNS = 30

/**
 * Whether this run may still publish: no `deploy.yml` run started after it
 * has already done so (#1092). Runs in the `deploy` job, inside the `pages`
 * concurrency group, so no other run can publish between this check and
 * this run's own deploy step.
 */
async function check(): Promise<void> {
  const self = await github<ApiRun>(`/actions/runs/${env('GITHUB_RUN_ID')}`)
  const { workflow_runs: recent } = await github<{ workflow_runs: ApiRun[] }>(
    `/actions/workflows/deploy.yml/runs?per_page=${RECENT_RUNS}`,
  )
  const runs: DeployRun[] = []
  // Only a run that started later can supersede this one, so only those
  // need their jobs read.
  for (const run of recent.filter((r) => r.id !== self.id && r.run_started_at >= self.run_started_at)) {
    const { jobs } = await github<{ jobs: { name: string; steps?: { name: string; conclusion: string | null }[] }[] }>(
      `/actions/runs/${run.id}/jobs?per_page=100`,
    )
    const step = jobs.find((job) => job.name === DEPLOY_JOB)?.steps?.find((s) => s.name === DEPLOY_STEP)
    runs.push({ id: run.id, startedAt: run.run_started_at, deployStep: step?.conclusion ?? null })
    console.log(`run ${run.id}, started ${run.run_started_at}: ${DEPLOY_STEP} ${step?.conclusion ?? 'did not run'}`)
  }
  const later = supersededBy({ id: self.id, startedAt: self.run_started_at }, runs)
  if (later === null) console.log(`No run started after this one (${self.run_started_at}) has published.`)
  else {
    console.log(
      `::notice::Not deploying: run ${later}, started after this one, has already published a newer plan of the site.`,
    )
  }
  output({ current: String(later === null) })
}

/**
 * Posts the PR's deploy comment, or edits the one already there, so a PR
 * carries one such comment however many deploys it sees. `editOnly`: a PR
 * that never had a preview gets no comment saying it was removed.
 */
async function upsertComment(pr: number, body: string, editOnly = false): Promise<void> {
  const comments = await githubList<{ id: number; body: string }>(`/issues/${pr}/comments`)
  const mine = comments.find((comment) => comment.body.startsWith(COMMENT_MARKER))
  if (mine) await github(`/issues/comments/${mine.id}`, { method: 'PATCH', body: { body } })
  else if (!editOnly) await github(`/issues/${pr}/comments`, { method: 'POST', body: { body } })
  console.log(`#${pr}: comment ${mine ? 'edited' : editOnly ? 'not needed' : 'posted'}`)
}

async function comment(): Promise<void> {
  const previews = JSON.parse(env('PREVIEWS')) as Preview[]
  const built = new Set((JSON.parse(process.env.BUILT || '[]') as number[]).map(Number))
  const runUrl = env('RUN_URL')
  // A run whose deploy stood down published nothing, so it has no preview
  // links to give. Its removal still stands, and no other run records it:
  // the run that published, or will, was started by another event (#1092).
  const deployed = process.env.DEPLOYED === 'true'
  if (deployed) {
    for (const { number, sha } of previews) {
      const outcome: PreviewOutcome = built.has(number) ? { kind: 'deployed', sha } : { kind: 'failed', sha }
      await upsertComment(number, previewComment(number, outcome, runUrl))
    }
  } else console.log('This run did not deploy: no preview links to post.')
  const removed = Number(process.env.REMOVED || '')
  if (removed > 0 && !previews.some((p) => p.number === removed)) {
    const pull = await github<ApiPull>(`/pulls/${removed}`)
    if (removalStands(toPull(pull), pull.state === 'open')) {
      await upsertComment(removed, previewComment(removed, { kind: 'removed' }, runUrl), true)
    } else console.log(`#${removed} is a preview again: its comment is left to the run that builds it`)
  }
}

const command = process.argv[2]
if (command === 'plan') await plan()
else if (command === 'check') await check()
else if (command === 'comment') await comment()
else {
  console.error('usage: node tools/runPagesDeploy.ts plan|check|comment')
  process.exit(2)
}
