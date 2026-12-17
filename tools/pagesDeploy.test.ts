import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  COMMENT_MARKER,
  DEPLOY_JOB,
  DEPLOY_STEP,
  PREVIEW_LABEL,
  RELAY_WORKFLOW,
  RELAY_WORKFLOW_PATH,
  previewBase,
  previewComment,
  previewUrl,
  relayEvent,
  removalStands,
  removedPreview,
  shouldDeploy,
  supersededBy,
} from './pagesDeploy.ts'
import type { DeployRun, Pull, Trigger } from './pagesDeploy.ts'

const pull = (number: number, over: Partial<Pull> = {}): Pull => ({
  number,
  headSha: `sha-${number}`,
  sameRepo: true,
  labels: [],
  ...over,
})
const labelled = (number: number, over: Partial<Pull> = {}) => pull(number, { labels: [PREVIEW_LABEL], ...over })

const ci = (over: Partial<Extract<Trigger, { kind: 'ci' }>> = {}): Trigger => ({
  kind: 'ci',
  event: 'push',
  branch: 'main',
  conclusion: 'success',
  headSha: 'main-sha',
  ...over,
})

describe('preview paths', () => {
  it('put each PR under preview/pr-<N>/ of the Pages project', () => {
    expect(previewBase(1090)).toBe('/claude-agile-team-demo/preview/pr-1090/')
    expect(previewUrl(1090)).toBe('https://pcowhill.github.io/claude-agile-team-demo/preview/pr-1090/')
  })
})

describe('shouldDeploy', () => {
  it('deploys when CI passes on main, as before previews', () => {
    expect(shouldDeploy(ci(), []).deploy).toBe(true)
  })

  it('does not deploy a CI run that did not pass, on main or anywhere', () => {
    for (const conclusion of ['failure', 'cancelled', null]) {
      expect(shouldDeploy(ci({ conclusion }), []).deploy).toBe(false)
      expect(
        shouldDeploy(ci({ event: 'pull_request', branch: 'b', conclusion, headSha: 'sha-5' }), [labelled(5)]).deploy,
      ).toBe(false)
    }
  })

  it('deploys when CI passes on the head of an open labelled PR from this repository', () => {
    const trigger = ci({ event: 'pull_request', branch: 'claude/x', headSha: 'sha-5' })
    expect(shouldDeploy(trigger, [pull(4), labelled(5)])).toEqual({
      deploy: true,
      reason: `CI passed on the head of #5, labelled ${PREVIEW_LABEL}`,
    })
  })

  it('does not deploy for CI on an unlabelled PR, a fork, or a stale head', () => {
    const trigger = ci({ event: 'pull_request', branch: 'claude/x', headSha: 'sha-5' })
    expect(shouldDeploy(trigger, [pull(5)]).deploy).toBe(false)
    expect(shouldDeploy(trigger, [labelled(5, { sameRepo: false })]).deploy).toBe(false)
    // A newer commit has been pushed since this CI run's: its own CI decides.
    expect(shouldDeploy(trigger, [labelled(5, { headSha: 'newer' })]).deploy).toBe(false)
  })

  it('does not deploy a CI run dispatched on a branch, or a push elsewhere', () => {
    expect(shouldDeploy(ci({ event: 'workflow_dispatch', branch: 'claude/x' }), []).deploy).toBe(false)
    expect(shouldDeploy(ci({ event: 'push', branch: 'other' }), []).deploy).toBe(false)
  })

  it('deploys when a PR gains or loses the label, and not for other labels', () => {
    for (const action of ['labeled', 'unlabeled']) {
      expect(shouldDeploy({ kind: 'pull', action, label: PREVIEW_LABEL, pull: pull(7) }, []).deploy).toBe(true)
      expect(shouldDeploy({ kind: 'pull', action, label: 'bug', pull: pull(7) }, []).deploy).toBe(false)
    }
  })

  it('deploys when a labelled PR is closed, so its preview goes, and not for an unlabelled one', () => {
    expect(shouldDeploy({ kind: 'pull', action: 'closed', label: null, pull: labelled(7) }, []).deploy).toBe(true)
    expect(shouldDeploy({ kind: 'pull', action: 'closed', label: null, pull: pull(7) }, []).deploy).toBe(false)
  })

  it("never acts on a fork's PR events", () => {
    const fork = labelled(7, { sameRepo: false })
    expect(shouldDeploy({ kind: 'pull', action: 'labeled', label: PREVIEW_LABEL, pull: fork }, []).deploy).toBe(false)
    expect(shouldDeploy({ kind: 'pull', action: 'closed', label: null, pull: fork }, []).deploy).toBe(false)
  })

  it('deploys on a hand dispatch', () => {
    expect(shouldDeploy({ kind: 'dispatch' }, []).deploy).toBe(true)
  })
})

describe('removedPreview', () => {
  it('names the PR whose preview this event removes', () => {
    expect(removedPreview({ kind: 'pull', action: 'unlabeled', label: PREVIEW_LABEL, pull: pull(7) })).toBe(7)
    expect(removedPreview({ kind: 'pull', action: 'closed', label: null, pull: labelled(7) })).toBe(7)
  })

  it('names none for an event that removes no preview', () => {
    expect(removedPreview({ kind: 'pull', action: 'labeled', label: PREVIEW_LABEL, pull: labelled(7) })).toBeNull()
    expect(removedPreview({ kind: 'pull', action: 'closed', label: null, pull: pull(7) })).toBeNull()
    expect(removedPreview(ci())).toBeNull()
  })
})

describe('relayEvent', () => {
  // The titles `preview-events.yml`'s run-name renders (#1094): its format
  // is 'Preview events: #{0} {1} {2}', with the label empty on a close.
  const repo = 'pcowhill/claude-agile-team-demo'
  const relay = (displayTitle: string, headRepo: string | null = repo) => relayEvent({ displayTitle, headRepo }, repo)

  it('names the relay workflow as its file does, and deploy.yml listens for it', () => {
    const relayFile = readFileSync(RELAY_WORKFLOW_PATH, 'utf8')
    expect(relayFile).toMatch(new RegExp(`^name: ${RELAY_WORKFLOW}$`, 'm'))
    expect(relayFile).toContain("format('Preview events: #{0} {1} {2}'")
    const deployFile = readFileSync('.github/workflows/deploy.yml', 'utf8')
    expect(deployFile).toMatch(new RegExp(`workflows: \\[CI, ${RELAY_WORKFLOW}\\]`))
  })

  it('reads the PR, the action and the label from the relay run title', () => {
    expect(relay(`Preview events: #1093 labeled ${PREVIEW_LABEL}`)).toEqual({
      pr: 1093,
      action: 'labeled',
      label: PREVIEW_LABEL,
    })
    expect(relay(`Preview events: #7 unlabeled ${PREVIEW_LABEL}`)).toEqual({
      pr: 7,
      action: 'unlabeled',
      label: PREVIEW_LABEL,
    })
    expect(relay('Preview events: #7 labeled good first issue')).toEqual({
      pr: 7,
      action: 'labeled',
      label: 'good first issue',
    })
  })

  it('reads a close, whose title ends in the empty label', () => {
    expect(relay('Preview events: #7 closed ')).toEqual({ pr: 7, action: 'closed', label: null })
    expect(relay('Preview events: #7 closed')).toEqual({ pr: 7, action: 'closed', label: null })
  })

  it("ignores a relay run from a fork, whatever its title says: a fork's PR runs the fork's own relay", () => {
    expect(relay(`Preview events: #7 unlabeled ${PREVIEW_LABEL}`, 'someone/fork')).toHaveProperty('ignored')
    expect(relay(`Preview events: #7 unlabeled ${PREVIEW_LABEL}`, null)).toHaveProperty('ignored')
  })

  it('ignores a title that is not a relayed PR event', () => {
    for (const title of ['Fix the thing', 'Preview events: #7 opened ', 'Preview events: #x closed ', '']) {
      expect(relay(title)).toHaveProperty('ignored')
    }
  })

  it('feeds shouldDeploy the same decision the PR event itself would have', () => {
    const event = relay(`Preview events: #7 unlabeled ${PREVIEW_LABEL}`)
    if ('ignored' in event) throw new Error(event.ignored)
    const trigger: Trigger = { kind: 'pull', action: event.action, label: event.label, pull: pull(7) }
    expect(shouldDeploy(trigger, []).deploy).toBe(true)
    expect(removedPreview(trigger)).toBe(7)
  })
})

describe('supersededBy', () => {
  // Runs of deploy.yml, as the `deploy` job's check reads them (#1092).
  const self = { id: 100, startedAt: '2026-12-17T05:49:00Z' }
  const run = (id: number, startedAt: string, deployStep: string | null): DeployRun => ({ id, startedAt, deployStep })

  it('is nothing when no run started after this one', () => {
    expect(supersededBy(self, [])).toBeNull()
    // Earlier runs, however they ended, are what this one's plan already saw.
    expect(supersededBy(self, [run(90, '2026-12-17T05:40:00Z', 'success')])).toBeNull()
  })

  it("is the later run that has published, whose plan of the site is newer than this one's", () => {
    // #1092's step 3: B planned while PR X was labelled; A planned after
    // X was unlabelled and published first. B, reaching deploy, finds A.
    expect(supersededBy(self, [run(101, '2026-12-17T05:51:00Z', 'success')])).toBe(101)
  })

  it('ignores a later run that has not published: it may never, and if it does it corrects the site itself', () => {
    for (const step of [null, 'skipped', 'cancelled', 'failure']) {
      expect(supersededBy(self, [run(101, '2026-12-17T05:51:00Z', step)])).toBeNull()
    }
  })

  it('orders runs that started in the same second by id, and never counts this run itself', () => {
    expect(supersededBy(self, [run(100, self.startedAt, 'success')])).toBeNull()
    expect(supersededBy(self, [run(99, self.startedAt, 'success')])).toBeNull()
    expect(supersededBy(self, [run(102, self.startedAt, 'success')])).toBe(102)
  })

  it('names the job and step deploy.yml publishes with', () => {
    // The check finds another run's publish by these names, so a rename in
    // the workflow alone would make every run look unpublished.
    const deployFile = readFileSync('.github/workflows/deploy.yml', 'utf8')
    expect(deployFile).toMatch(new RegExp(`^  ${DEPLOY_JOB}:$`, 'm'))
    expect(deployFile).toMatch(new RegExp(`- name: ${DEPLOY_STEP}\\n\\s+id: deployment\\n[^\\n]*\\n\\s+uses: actions/deploy-pages@`))
  })
})

describe('removalStands', () => {
  it('records the removal unless the PR is an open, labelled preview again', () => {
    expect(removalStands(pull(7), true)).toBe(true)
    expect(removalStands(labelled(7), false)).toBe(true)
    expect(removalStands(labelled(7, { sameRepo: false }), true)).toBe(true)
    // Relabelled (or reopened) after the removing run planned: a later run
    // builds it and posts its link, which this must not contradict.
    expect(removalStands(labelled(7), true)).toBe(false)
  })
})

describe('previewComment', () => {
  const run = 'https://github.com/o/r/actions/runs/1'

  it('starts with the marker the deploy finds its own comment by, whatever it says', () => {
    for (const outcome of [
      { kind: 'deployed', sha: 'abcdef123' },
      { kind: 'failed', sha: 'abcdef123' },
      { kind: 'removed' },
    ] as const) {
      expect(previewComment(5, outcome, run).startsWith(COMMENT_MARKER)).toBe(true)
    }
  })

  it('gives the preview URL and the commit it was built from', () => {
    const body = previewComment(5, { kind: 'deployed', sha: 'abcdef123' }, run)
    expect(body).toContain('https://pcowhill.github.io/claude-agile-team-demo/preview/pr-5/')
    expect(body).toContain('abcdef1')
    expect(body).toContain(run)
  })

  it('records a removal without claiming this run published it: a run that stood down records one too', () => {
    const body = previewComment(5, { kind: 'removed' }, run)
    expect(body).toContain('Preview removed')
    expect(body).not.toContain('pcowhill.github.io')
    expect(body).not.toMatch(/removed\*\* by/)
    expect(body).toContain(run)
  })

  it('says plainly when there is no preview, and gives no URL', () => {
    const body = previewComment(5, { kind: 'failed', sha: 'abcdef123' }, run)
    expect(body).toContain('No preview right now')
    expect(body).not.toContain('pcowhill.github.io')
  })
})
