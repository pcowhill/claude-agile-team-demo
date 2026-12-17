/**
 * The decisions behind the GitHub Pages deploy (`.github/workflows/
 * deploy.yml`) once it carries branch previews (#1087, step 2 of the
 * previews the customer asked for in #1075 and approved in #1077).
 *
 * Each deploy uploads one site: the newest `main` commit whose CI passed at
 * the root, and under `preview/pr-<N>/` the head of every open
 * `customer-preview` PR from this repository whose CI passed. Every deploy
 * rebuilds the whole set from GitHub's current state, so an event only has
 * to say *whether* the site may have changed; what goes into it is read
 * afresh each time. That is also what makes a preview disappear: a PR that
 * is closed or unlabelled is simply not in the next set.
 *
 * Everything here is pure; `runPagesDeploy.ts` does the reading and writing.
 */

/** The label the customer puts on an issue, carried onto its PR (#1088). */
export const PREVIEW_LABEL = 'customer-preview'

/** The Pages project path, as `vite.config.ts`'s `base`. */
export const SITE_BASE = '/claude-agile-team-demo/'
export const SITE_ORIGIN = 'https://pcowhill.github.io'

/** A preview's base path, which its build is made with. */
export function previewBase(pr: number): string {
  return `${SITE_BASE}preview/pr-${pr}/`
}

export function previewUrl(pr: number): string {
  return `${SITE_ORIGIN}${previewBase(pr)}`
}

/** An open pull request, as far as the deploy cares. */
export interface Pull {
  number: number
  headSha: string
  /** From this repository, not a fork. A fork's code is never built here. */
  sameRepo: boolean
  labels: readonly string[]
}

/** What started this run, reduced to what decides whether to deploy. */
export type Trigger =
  | { kind: 'dispatch' }
  | {
      kind: 'ci'
      /** The CI run's own event: `push`, `pull_request`, `workflow_dispatch`. */
      event: string
      branch: string
      conclusion: string | null
      headSha: string
    }
  | {
      kind: 'pull'
      action: string
      /** The label added or removed, for `labeled` / `unlabeled`. */
      label: string | null
      pull: Pull
    }

export function isPreviewPull(pull: Pull): boolean {
  return pull.sameRepo && pull.labels.includes(PREVIEW_LABEL)
}

/**
 * Whether this event can have changed the site, and why. A run that answers
 * no ends after the plan: CI finishing on an ordinary PR is by far the most
 * common event, and it changes nothing.
 */
export function shouldDeploy(trigger: Trigger, openPulls: readonly Pull[]): { deploy: boolean; reason: string } {
  switch (trigger.kind) {
    case 'dispatch':
      return { deploy: true, reason: 'dispatched by hand' }
    case 'ci': {
      if (trigger.conclusion !== 'success') {
        return { deploy: false, reason: `CI concluded ${trigger.conclusion ?? 'without a conclusion'}` }
      }
      if (trigger.event === 'push' && trigger.branch === 'main') {
        return { deploy: true, reason: 'CI passed on main' }
      }
      if (trigger.event === 'pull_request') {
        const pull = openPulls.find((p) => p.headSha === trigger.headSha && isPreviewPull(p))
        return pull
          ? { deploy: true, reason: `CI passed on the head of #${pull.number}, labelled ${PREVIEW_LABEL}` }
          : { deploy: false, reason: `CI passed on a PR without ${PREVIEW_LABEL}` }
      }
      return { deploy: false, reason: `CI ran for a ${trigger.event} on ${trigger.branch}` }
    }
    case 'pull': {
      const { action, label, pull } = trigger
      if (!pull.sameRepo) return { deploy: false, reason: `#${pull.number} is from a fork` }
      if ((action === 'labeled' || action === 'unlabeled') && label === PREVIEW_LABEL) {
        return { deploy: true, reason: `#${pull.number} was ${action} ${PREVIEW_LABEL}` }
      }
      if (action === 'closed' && pull.labels.includes(PREVIEW_LABEL)) {
        return { deploy: true, reason: `#${pull.number}, labelled ${PREVIEW_LABEL}, was closed` }
      }
      return { deploy: false, reason: `#${pull.number} was ${action}${label ? ` ${label}` : ''}` }
    }
  }
}

/**
 * The workflow that relays a PR's label and close events to the deploy
 * (#1094). Its runs reach the deploy through `workflow_run`, as CI's do.
 * `deploy.yml` lists it by its `name:`. The plan tells its runs apart by
 * path, because a run's `name` in the payload is its title (`run-name`),
 * not the workflow's name — measured on the relay's first run, 49979219101.
 */
export const RELAY_WORKFLOW = 'Preview events'
export const RELAY_WORKFLOW_PATH = '.github/workflows/preview-events.yml'

/** A PR event, as the relay workflow's run title carries it. */
export interface RelayEvent {
  pr: number
  action: string
  /** The label added or removed, for `labeled` / `unlabeled`. */
  label: string | null
}

/**
 * The PR event a relay run carries, from the run's title (its `run-name`,
 * which `workflow_run` delivers as `display_title`), or why it is ignored.
 * A relay run from a fork is ignored: a fork's `pull_request` runs the
 * fork's own copy of the relay, which could put anything in its title. The
 * PR's labels and state are not taken from the title at all; the plan
 * reads them from the API.
 */
export function relayEvent(
  run: { displayTitle: string; headRepo: string | null },
  repo: string,
): RelayEvent | { ignored: string } {
  if (run.headRepo !== repo) return { ignored: `the relay run came from ${run.headRepo ?? 'an unknown repository'}` }
  const match = /^Preview events: #(\d+) (labeled|unlabeled|closed)(?: (.+?))?\s*$/.exec(run.displayTitle)
  if (!match) return { ignored: `the relay run's title is not a PR event: ${JSON.stringify(run.displayTitle)}` }
  return { pr: Number(match[1]), action: match[2], label: match[3] ?? null }
}

/** A PR whose head the deploy builds as a preview. */
export interface Preview {
  number: number
  sha: string
}

/**
 * The PR the event names, when its preview went away with this event:
 * closed, or unlabelled. Its link comment is then edited to say so.
 */
export function removedPreview(trigger: Trigger): number | null {
  if (trigger.kind !== 'pull' || !trigger.pull.sameRepo) return null
  if (trigger.action === 'unlabeled' && trigger.label === PREVIEW_LABEL) return trigger.pull.number
  if (trigger.action === 'closed' && trigger.pull.labels.includes(PREVIEW_LABEL)) return trigger.pull.number
  return null
}

/** Marks the one comment per PR that the deploy keeps up to date. */
export const COMMENT_MARKER = '<!-- customer-preview-deploy (#1087) -->'

export type PreviewOutcome =
  | { kind: 'deployed'; sha: string }
  | { kind: 'failed'; sha: string }
  | { kind: 'removed' }

/** The body of the deploy's comment on PR `pr`. */
export function previewComment(pr: number, outcome: PreviewOutcome, runUrl: string): string {
  const lines = [COMMENT_MARKER]
  switch (outcome.kind) {
    case 'deployed':
      lines.push(
        `**Preview:** ${previewUrl(pr)}`,
        '',
        `Built from ${outcome.sha.slice(0, 7)} by [this deploy](${runUrl}). ` +
          'It is rebuilt each time CI passes on a new commit of this PR, and it disappears ' +
          `when the PR is closed or loses the \`${PREVIEW_LABEL}\` label. ` +
          "A preview keeps its own saved data, so trying it does not touch the live app's (#1086).",
      )
      break
    case 'failed':
      lines.push(
        `**No preview right now.** Building ${outcome.sha.slice(0, 7)} as a preview failed in ` +
          `[this deploy](${runUrl}), so it was left out; the live app deployed as usual. ` +
          'The next commit whose CI passes is tried again.',
      )
      break
    case 'removed':
      lines.push(
        `**Preview removed** by [this deploy](${runUrl}): the PR was closed or lost the ` +
          `\`${PREVIEW_LABEL}\` label.`,
      )
      break
  }
  return lines.join('\n')
}
