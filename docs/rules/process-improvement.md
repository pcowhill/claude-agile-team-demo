# Retrospectives and Process Improvement

The AI team may improve its own development process — deliberately and
visibly, never silently.

## When to hold a retrospective

The trigger is **ten merged implementation PRs since the last
retrospective**, or sooner when a recurring failure pattern is evident:
repeated CI failures, poor issue decomposition, oversized PRs, repeated
regressions, ineffective tests, customer questions that should have been
avoidable, review problems, missing repository instructions, or inefficient
practices.

Count it rather than estimating it — orientation step 6 in `CLAUDE.md`:

```sh
RETRO=$(ls -1 docs/retrospectives/2*.md | tail -1)
ANCHOR=$(git log --diff-filter=A -1 --format=%H -- "$RETRO")
git log --oneline "$ANCHOR..HEAD" | grep -cE '\(#[0-9]+\)$'
```

Three details in there are load-bearing, each because the obvious version is
wrong (#302 has the measurements):

- **A commit range, not a date.** A bare `--since=YYYY-MM-DD` naming *today*
  resolves to now rather than to midnight and returns zero — exactly on the
  day a session is most likely to run the check, and silently.
- **`--diff-filter=A`, the commit that *added* the file**, not the one that
  last touched it. Retrospectives get edited later; anchoring on the last
  touch would move the range's start forward and undercount.
- **The `$` anchor** counts squash-merge subjects, which is what a merged PR
  looks like in this history. The newest retrospective's own PR falls
  outside the range rather than counting as work done since itself.

**Who acts on the count.** The session that finds it at ten or more holds
the retrospective, if it has no higher-priority work: this is priority 5 in
`operating-model.md`, so broken main, new customer input, an open PR to
review and a stalled PR to fix come first, and nothing else does. In
particular it comes **before starting a new implementation**. With a deep
Ready backlog every session has implementation work, and a retrospective
that waits for an idle backlog waits indefinitely: #1160 was filed with the
count at 10, and the next session found it at 12 and, reading the old
"priority 7" as behind implementation, implemented instead (#1167). A session that *does* have
higher-priority work opens a `process` issue titled "Retrospective due"
instead — or comments on the open one — so the next session inherits the
finding from the backlog rather than re-deriving it. Neither route is an
emergency; neither is optional.

The count is there because a feel for the cadence was not enough. The
2026-09-03 retrospective covered **31 merged PRs** (#214 → #291) against
this ten-PR trigger — the fourth consecutive period over cadence and the
widest margin yet, by its own reckoning; the 2026-08-31 one had already
recorded the third, at double the five-PR trigger the rule carried then, and
raising the number to ten was its own recommendation. Changing the number
did not fix it. The trigger was stated all along; nothing in the orientation
routine made a session notice it (#302).

A retrospective is itself work — do not hold one when there is nothing to
learn, and keep it lightweight. This section sets the trigger only; how deep
one goes is unchanged.

## How

1. Review recent merged PRs, closed issues, review threads, and CI history.
   The CI history includes a scan of every completed `ci.yml` run of the
   period for flaky retries (#1275). It is the backstop for runs that no
   merging session read (`review.md`, "flaky retries"). With `ANCHOR`
   from the count above:

   ```sh
   R=repos/pcowhill/claude-agile-team-demo
   SINCE=$(TZ=UTC git log -1 --format=%cd --date=format-local:%Y-%m-%dT%H:%M:%SZ "$ANCHOR")
   for RUN in $(gh api "$R/actions/workflows/ci.yml/runs?status=completed&created=>=$SINCE&per_page=100" --paginate \
       --jq '.workflow_runs[] | select(.event != "workflow_dispatch") | .id'); do
     for j in $(gh api $R/actions/runs/$RUN/jobs --jq '.jobs[] | select(.name | startswith("Browser")) | .id'); do
       gh api $R/actions/jobs/$j/logs | awk -v run=$RUN '/^[^ ]+Z +[0-9]+ (flaky|failed)$/ { p = 1; print "run " run ":" $0; next }
         p && /^[^ ]+Z +\[/ { print; next } { p = 0 }'
     done
   done
   ```

   Dispatched runs are left out: they are measurements, some failing by
   design. A `flaky` line is a sighting, recorded as `review.md` says. A
   `failed` line is from a run whose job failed, which its PR's checks
   already showed: check that PR's thread rather than filing it. Over the
   2026-12-21 retrospective's period (anchor `6ffe019`, 28 runs) it took
   1 min 51 s. It found all three of the period's flaky retries, including
   the one in a push run on `main` that went unread for about 38 hours
   (#1274), and #1262's two real failures at 360 px.

   The shards of a browser get unequal numbers of tests, so that they take
   the same time (`tools/shardWeights.ts`, #1587), and each spec that is
   added shifts that. So look at how long they took, in a few of the same
   runs:

   ```sh
   node tools/runShardWeights.ts <run id>…
   ```

   When one shard is the slowest of its browser in most of them, by two
   minutes or more over the browser's mean, dispatch `ci.yml` on `main`
   three times without input, give the command those three runs, and put
   the weights that it prints into `tools/shardWeights.ts` in a PR.
2. Write a short summary in `docs/retrospectives/` (see its README):
   what went well, what went poorly, and specific proposed changes.
3. For each change worth making, open a `process` issue describing the
   problem, evidence, and the proposed change.

A retrospective or `process` issue that proposes an executable check — a
command, a script, a grep — must have **run** it and say what it returned.
Proposing an unexecuted command is how a broken check reaches every session
at once: #302 proposed a `git log --since=<date>` count that silently
returns zero on the day a retrospective is written, and only the
implementing session's measurement caught it (#357). The same applies to
citations in an issue, a retrospective or a PR body: a PR number, file path
or commit that a later session will rely on gets looked up, not recalled.

## Changing the process

Meaningful changes to `CLAUDE.md`, `docs/rules/`, CI configuration,
testing strategy, or the development workflow must not be silently edited in.
They originate from a `process` issue and go through a normal PR with
independent review, like any other change. The repository history should show
how the team's working process evolved and why.

Exceptions — may be fixed directly in an otherwise-related PR, with a note:
typos, broken links, and factual corrections that change no rule's meaning.

Process changes must never weaken the invariants in `CLAUDE.md` (author ≠
reviewer, customer approval of AI ideas, honest test evidence) without
explicit customer direction via a `customer-question` or customer-initiated
issue.
