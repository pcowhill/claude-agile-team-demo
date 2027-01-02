# Independent Review and Merging

## The author/reviewer boundary

A session must never review, approve, or merge a PR it authored in that same
session. Because all sessions push under the same GitHub account, GitHub
cannot enforce this — the sessions must. The test is session identity, not
GitHub identity:

- A PR that **already existed before your session started** is eligible for
  you to review and merge.
- A PR you **opened during this session** is not — hand it off.
- A subagent launched by a `Go X` coordinator (`CLAUDE.md`, "What 'Go X'
  means") is a session of its own. A PR that an earlier subagent of the same
  run opened is eligible for the subagents after it. A subagent knows its own
  PRs by what it opened during its run, not by the `Claude-Session` trailer,
  since subagents of one run can share it (#899).
- If you pushed **substantial new commits** to an existing PR (beyond trivial
  mechanical fixes like a merge-conflict resolution or a lint fix), you have
  become a co-author of that work: you may no longer approve or merge it.
  Comment on the PR describing what you changed so the next session knows a
  fresh review is needed.

GitHub does not merely fail to enforce that boundary — it over-enforces it,
in **both** directions, because author and reviewer are the same account. A
formal approval is rejected with `Can not approve your own pull request`,
and a formal rejection with `Can not request changes on your own pull
request` — even on a PR you are entitled to review. Both are expected, not
permissions problems, and neither is a reason to stop: every verdict is
recorded as a `COMMENT` review, and "Review outcomes" below says what each
one must say. The negative verb is written down because a session that
reaches for it and reads the refusal as "I am not certain I am allowed to"
either stalls or merges anyway, and that one ends with a defect on `main`
(#502; measured on the changes-required review of #501). To check what the
API does rather than take this paragraph's word for it, submit the probe
against a **merged** PR: a refusal creates nothing, so it costs one call and
leaves no artifact, while the same probe against an open PR records a
verdict nobody meant if it succeeds (#508).

## Reviewing a PR

Evaluate against:

- the originating issue and its acceptance criteria
- implementation correctness
- regression risk
- **widened kinds**: when the change adds a kind to an existing collection,
  or a case to an existing discriminated union, look for code that still
  assumes the narrow shape — per-kind lists, `switch` statements missing the
  new case, predicates keyed on the collection rather than on the element.
  Grep the collection's and the type's names across `src/`, and read what
  turns up against the new kind. A change to what a shared component or
  function renders or returns in a state its callers can see (pending,
  empty, failed) is the same case: grep its name across `src/` and read
  each caller against the new output (#1019; #1016 is the worked example
  in `development.md`, "Pull Requests").
- architecture and fit with existing code
- maintainability and readability
- tests: do they exist, pass, and provide real evidence of correctness? For
  a flake fix with a tolerance, does the PR explain every measured reading
  that is not the exact value (`quality-and-ci.md`, #1365)?
  Where a PR says that a test passes without some of its code, does the test
  reach the case (`development.md`, "Pull Requests", #1654)?
- **faults the PR names and leaves in place**: does each one link an issue,
  or give a measurement that shows it does no harm? Such a measurement is a
  claim to test, like any other. Does it try the harm itself, was it
  repeated in each browser, and does it hold when you repeat it? Without
  either, the fault is filed as a `bug` (`development.md`, "Pull Requests",
  #1469, #1529)
- documentation: a user-facing change carries its `docs/guide/` update (the
  Definition of Done in `development.md`), and the update says what the
  code does — spot-check one stated fact against the code or the running
  app
- security, where relevant
- UX, where relevant
- CI / check results (all required checks must pass)
- **flaky retries in that CI run, and in `main`'s** (#1224, #1275). A
  Playwright test that fails and then passes on retry leaves its job
  green. The only trace is a `flaky` line in that shard's log summary. So
  before merging, read the browser shards' summaries of the PR head's
  `ci.yml` run, and of the push runs for the last three commits on
  `main`:

  ```sh
  R=repos/pcowhill/claude-agile-team-demo
  HEAD_SHA=$(gh api $R/pulls/<n> --jq .head.sha)
  for C in $HEAD_SHA $(gh api "$R/commits?sha=main&per_page=3" --jq '.[].sha'); do
    RUN=$(gh api "$R/actions/workflows/ci.yml/runs?head_sha=$C&status=completed&per_page=100" \
      --jq '.workflow_runs[] | select(.event != "workflow_dispatch") | .id' | head -1)
    echo "${C:0:7}: run ${RUN:-not completed yet}"
    for j in $([ -n "$RUN" ] && gh api $R/actions/runs/$RUN/jobs --jq '.jobs[] | select(.name | startswith("Browser")) | .id'); do
      gh api $R/actions/jobs/$j/logs | awk '/^[^ ]+Z +[0-9]+ (flaky|failed)$/ { p = 1; print; next }
        p && /^[^ ]+Z +\[/ { print; next } { p = 0 }'
    done
  done
  ```

  It asks `ci.yml` for its runs, not the commit for all of its own: every
  CI run on any branch adds a Deploy run to `main`'s newest commit, and
  past 30 of them that commit's CI run was off the first page and read as
  `not completed yet` (#1550). It prints one line per commit naming its
  run, and nothing under it for a clean run. For a flaky retry, it prints
  the count line and, under it, one line per test. A count above 1 lists
  that many tests, so the command prints the whole list, not only the line
  after the count: in run 50057848832's `Browser tests (Firefox)` job
  (before the shards), `3 failed` is followed by three tests. Each test it
  names is recorded under the flake-watch rule in `quality-and-ci.md`:
  - an open watch on that test: comment the recurrence, which restarts the
    count, or, if it is the third sighting, has it measured (#1685);
  - a watch that closed by count: reopen it, to be measured (#968);
  - no watch: file one.

  **Why `main`'s push runs, and why three.** Each merge starts a push run
  on `main`, and no rule had anyone read it: `export-webp.spec.ts:250`
  retried in the push run after #1264's merge and went unseen for about
  38 hours (#1274), and `overlay-remap.spec.ts:166` in the push after
  #1271's (#1281). Three is the WIP cap, so it covers a burst of merges:
  #1271, #1273 and #1270 merged within three minutes. A push run still going
  prints `not completed yet` and is read by the next merging session,
  while it is still among the last three. The overlap means a run can be
  read twice: a sighting whose run is already linked on its watch is not
  commented again. What a burst of more than three merges leaves unread,
  the retrospective's period scan catches (`process-improvement.md`).

  A flaky line on its own does not block the merge: the checks are green,
  and the flake-watch rule records the sighting. If the flaky test is one
  the PR adds or changes, that is a review finding like any other. The
  review comment says what the scan found, "no `flaky` lines" included. Over the
  24 runs of the 2026-12-19 (b) retrospective, two flaky retries went
  unseen because nobody read a green job's log. One was #1201 recurring
  after it had closed by count.

Actually read the diff and, when checks are absent or inconclusive, run the
tests. Do not rubber-stamp.

A change can be correct in its own diff and still break a caller that was
correct before it, which is why the widened-kinds check reads code the diff
does not touch. #332 is the worked example: #294 put still overlays into the
existing overlay lane, and `heldSettingsGroups` — in #315's module, untouched
by either PR — still returned a fixed per-kind list crediting every overlay
with an audio group, so copying a still's settings onto a clip silently reset
that clip's volume, mute and fades. Both PRs were correct alone and both were
independently reviewed; one grep for `'video-overlay'` across `src/lib` would
have found it. This is a review step and nothing more: #294 and #315 passed
the independence test in `operating-model.md` on its own terms — they neither
conflicted nor depended on each other — and that test is unchanged.

## Review outcomes

**Changes required:** submit the review with `COMMENT` — `REQUEST_CHANGES`
is refused (above) — stating the verdict, what must change, and plainly that
the PR stays unmerged until it does. That comment review *is* the
changes-required verdict of record, exactly as a comment review is the
approval of record below; state it rather than re-explaining GitHub's
behavior. Leave concrete, actionable feedback, and ensure the work remains
unmerged. Prefer specific comments over vague concerns. A later session (or
the same one, if it isn't the author) may then address the feedback.

**Satisfies requirements and required checks pass:** submit the review with
`COMMENT`, stating the verdict and the evidence for it, then merge. Because a
formal `APPROVE` is impossible (above), that comment review *is* the approval
of record — state your verdict rather than re-explaining GitHub's behavior,
and never wait for an approval that cannot exist. Customer approval is not
required for merging, except on a `customer-preview` PR, where a passing
review stops short of merging (below). Prefer **squash merge** unless
repository circumstances make another strategy clearly superior. Confirm the
linked issue closes (or close it with a link), and confirm the head branch
was auto-deleted (the repository deletes head branches on merge; manual
branch deletion is not expected to work from sessions — see #19).

After merging a PR authored by another session, the reviewing session may
continue with other useful work, including starting a new implementation if
the WIP rule allows.

## Customer-preview PRs

A PR labelled `customer-preview` (`github-conventions.md`) is one the
customer asked to try before it merges (#1075; design approved in #1077).
The review itself is unchanged: same checks, same author/reviewer
boundary. What changes is what a **passing** review does next.

**A passing review does not merge.** The reviewing session records its
verdict as a `COMMENT` review, as above, and then:

1. finds the preview link, which the deploy posts as a comment on the PR
   (#1087), and opens the preview to confirm it serves this PR's build;
2. opens a `customer-question` (labelled `ai-generated`, assigned to the
   customer), titled after the change. It holds the preview link, what to
   try (the issue's acceptance criteria in the customer's terms, as a short
   list of steps), and how to answer: approve, ask for changes, or turn it
   down, in any words;
3. comments the question's link on the PR and on its issue, and labels the
   PR `blocked`;
4. moves on to other work.

**No preview link.** If the PR has no preview comment, or the link does
not serve the PR's build, the reviewer still does not merge. It labels the
PR `blocked` and comments why, linking the cause: #1087 if previews do not
deploy yet, or a `bug` it files for a preview build that failed. The
session that removes the cause opens the question, as in steps 2 and 3.

**Acting on the customer's answer** is priority 2 in `operating-model.md`
(an answered `customer-question`). The session that acts must not be the
PR's author or a co-author of it, exactly as for any merge:

- **Approve.** Remove `blocked`. Confirm required checks still pass on the
  PR's head and that it merges cleanly, then merge as above. A conflict
  that needs more than a trivial mechanical fix means a fresh review, and
  the customer is asked again on the same question, as under **Changes
  asked**, since what they approved is no longer what would merge. Close the question with a link to the merge.
  The preview disappears with the next deploy.
- **Changes asked.** Remove `blocked`. Comment on the question saying the
  changes are being made on the PR. The changes go on the PR's own branch
  like any fix (`development.md`). They make whoever writes them a
  co-author, so another session reviews again. When that review passes, the
  reviewer does not open a new question. It comments on the **same**
  question with the updated preview link and what changed, and labels the
  PR `blocked` again. The question stays open throughout.
- **Turn it down.** Close the PR unmerged and the issue as `not_planned`,
  each with a comment linking the customer's answer, and close the
  question. The preview disappears with the next deploy.
- **Unclear.** Ambiguous enthusiasm is not approval (`CLAUDE.md`). Comment
  on the question saying what is unclear, and leave the PR `blocked`.

While the PR waits for the customer it is labelled `blocked`, and it does
not count toward the WIP limit (`operating-model.md`). It is not stalled
work, and no session reviews it again until the customer has answered.

## Fixing versus reviewing

Fixing a stalled PR (failing CI, merge conflict, addressing existing review
feedback) is legitimate work distinct from reviewing it. The fix belongs on
that PR's own branch — see "Branches and commits" in `development.md`, which
also holds the never-rewrite-someone-else's-history rule. Doing so makes you
a co-author under the rule above when the fix is substantive — the PR then
needs review from yet another session. Trivial mechanical fixes do not
transfer authorship, but say in a comment what you did either way.
