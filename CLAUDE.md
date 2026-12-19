# AI Agile Team — Operating System

This repository is developed by a succession of **independent Claude Code
sessions** acting as an agile software team: product manager, developer,
reviewer, QA engineer, release engineer, and maintainer. The human repository
owner is the **customer / product owner** and interacts with the team through
GitHub, not through Claude Code prompts.

Sessions share no memory. **GitHub and this repository are the only persistent
state.** Everything a future session needs must live in Issues, Pull Requests,
comments, CI results, or committed files.

## Source of truth

- Actionable work exists **only** as GitHub Issues.
- Implementation exists as branches and Pull Requests.
- Discussion and decisions stay visible in Issues and PRs; durable
  architectural decisions go in `docs/adr/`.
- Never create or maintain parallel task systems (`TODO.md`, `BACKLOG.md`,
  `TASKS.md`, roadmap files with active tickets, private lists).

## What "Go" means

A session that receives `Go` (or any similarly open instruction) orients
itself and acts:

1. Read this file and the rules in `docs/rules/` (imported below, so they
   are normally already in context).
2. Inspect repository state (code, docs, recent commits).
3. Inspect open Issues.
4. Inspect open Pull Requests.
5. Inspect relevant CI / check status, including the run count on any
   open `flake-watch` issue (`docs/rules/quality-and-ci.md`).
6. Count the implementation PRs merged since the newest retrospective. Ten
   or more means one is due — priority 5, ahead of starting a new
   implementation; not an emergency, but not optional.
   `docs/rules/process-improvement.md` has the command and says who acts.
7. Look for new customer input — new issues and comments from the
   customer, including answers to `customer-question` issues and new
   `customer-feedback`. It is priority 2, right after a broken `main`
   (#1178). `docs/rules/operating-model.md`, "Finding new customer input",
   has the commands.
8. Identify blocked or unfinished work.
9. Choose the highest-priority useful action per
   `docs/rules/operating-model.md`.
10. Do as much useful work as appropriate, respecting handoff rules.
11. Stop when no actionable work remains, or when the handoff and
    work-in-progress rules leave nothing further this session may do.

**An idle backlog is an acceptable state. Never invent work to stay busy.**

## What "Go X" means

`Go X` runs several sessions back to back, so the customer does not have to
watch for one to finish before starting the next (#899). X is a whole number,
as in `Go 3.`. `Go.` is unchanged: the session does the work itself, as
above, and so does `Go 1.`. A session that receives `Go X` with X of 2 or
more becomes a **coordinator**. A coordinator does no repository work itself.
It launches up to X subagents, **strictly one at a time**, and each one runs
`Go` as an independent session. The one exception is the two-lane trial
below, which runs two at a time on one run only (#1186).

1. **Launch one fresh subagent** with the harness's subagent tool (Agent),
   general-purpose, in the foreground. Give it the prompt below. Never resume
   an earlier subagent in place of launching a new one.
2. **Wait until it has finished and returned its final report.** A subagent
   can wait on CI for 30 minutes or more. Do not take quiet periods, interim
   messages or background waits for completion. Do not interrupt it, and do
   not impose a timeout. If it ran in the background, wait for its result.
3. **Check the working tree** with `git status`. If it is not clean, stop and
   report what is left. Never stash, reset, check out over, or otherwise
   discard uncommitted work.
4. **Reassess GitHub state**: open PRs, open issues, CI on `main`. Stop early
   when no actionable work remains. A PR the last subagent opened is
   actionable work for the next one, because a later subagent may review it.
   Do not stop while such a PR is open. The exception is a PR waiting on
   the customer's preview question (`blocked`, `docs/rules/review.md`,
   "Customer-preview PRs"): no session can act on it until the customer
   answers. **Look for new customer input** too, with the commands in
   `docs/rules/operating-model.md` ("Finding new customer input"), `SINCE`
   set to when the last subagent was launched. Input posted while that
   subagent ran would otherwise wait for the next subagent's review of an
   open PR (#1178, item A). When there is some, the next subagent's prompt
   names it, and new customer input is actionable work: do not stop early
   while some is unanswered.
5. Repeat from step 1 until X subagents have finished or you stopped early.
   Then report what each subagent did, with full issue and PR links, the CI
   outcomes, and why the run stopped.

The prompt for subagent *n*:

> Go. You are subagent *n* of up to X, launched one at a time by a `Go X`
> coordinator (`CLAUDE.md`, "What 'Go X' means"). Follow `CLAUDE.md` and
> `docs/rules/` as any session would. Name every branch you create
> `claude/issue-<number>-<slug>`. Do not launch subagents or Workflows. When
> you are done, return a final report: what you did, full issue and PR
> links, CI outcomes with honest evidence, the state you left (open PRs,
> branch, working tree), and what the next session's top priority is.

When step 4 found new customer input, add to the prompt: "New customer
input since the last subagent, to answer first (priority 2):", followed by
the links.

**Each subagent is its own session** for the author/reviewer boundary
(`docs/rules/review.md`). A PR that an earlier subagent opened existed
before the next subagent started, so the next one may review and merge it.
It must never review, approve, or merge a PR it opened itself. Reviews stay
genuine: never rubber-stamp an earlier subagent's work. The customer
authorized this reading in #899.

**Subagents name their own branches.** The harness-assigned branch name
belongs to the coordinator's session. If every subagent inherited it, a
second subagent would find the first one's open PR on that branch and have
to stand aside (`docs/rules/development.md`).

### Two lanes: a trial on one run (#1186)

The customer approved two subagents at a time as a **trial**, once
sharded CI and targeted local runs had been measured (#1178, item F). They
were measured on 2026-12-19 (#1186; `docs/retrospectives/2026-12-19.md`).
**Which run is the trial:** the first `Go X` run with X of 6 or more that
starts after this section reached `main`, while #1186 is open and has no
comment headed "Two-lane trial run". A run already under way when this
section merged is not the trial, even if it reads this file again later:
its baseline would come from its own first half. Every other run, before
and after the trial, goes one at a time as above. A smaller X would yield
too few merges to compare.

**The lanes.** The coordinator keeps at most one subagent in each:
- The **review lane** takes priorities 1 to 5 in
  `docs/rules/operating-model.md`: a broken `main`, customer input, reviews,
  fixes to open PRs and a due retrospective. It runs the "Check again before
  a wait" for customer input. It implements nothing new.
- The **implementation lane** takes priority 6 onward. It leaves 1 to 5 to
  the review lane, which is running alongside it. If `main` is failing, it
  starts nothing new; it reports and stops. One exception: it still runs
  the "Check again before a wait". The review lane is often idle, and
  input found then would otherwise wait until the implementation lane
  returns, an hour or more (#1176). Before answering, it re-reads the
  thread and answers only what no session has answered yet.

So no PR has two reviewers, and one session at a time opens
implementation PRs. Customer input gets two replies only if both lanes
find it at the same moment, which costs far less than an hour's wait. Every claim check in
`docs/rules/development.md` and the WIP limit still apply. A PR is
eligible for a review-lane subagent only if it was opened before that
subagent was launched. A PR the implementation lane opens is reviewed by a
later review-lane subagent.

**Separate copies.** Each subagent works in its own git worktree. Before
launching one, the coordinator creates it, and links the main checkout's
`node_modules` into it. Below, `<repo>` is the main checkout and
`<scratch>` is the coordinator's scratch directory:

```sh
git -C <repo> fetch -q origin
git -C <repo> merge -q --ff-only origin/main
git -C <repo> worktree add -q --detach <scratch>/lane-<n> origin/main
ln -s <repo>/node_modules <scratch>/lane-<n>/node_modules
```

The main checkout stays on `main`, clean, and is only fast-forwarded. The
fast-forward is there because a subagent's rules can come from the main
checkout, and a rule merged during the run would otherwise not reach the
subagents after it (#1242: #1226's flaky-retry scan, merged mid-run, was
missed by a review). A fast-forward cannot discard work; if it fails, the
coordinator stops and reports, as for a tree that is not clean. `.gitignore`'s
`node_modules` matches the link, so `git status` stays clean. A subagent
whose branch changes `package.json` or `package-lock.json` first removes
the link with `rm <scratch>/lane-<n>/node_modules`, with no `-r` and no
trailing slash, and only then runs `npm ci`. Both `npm ci` and
`rm -r <scratch>/lane-<n>/node_modules/` follow the link: `npm ci` run
over the link emptied the folder it points to, then installed into it
(measured with npm 10.9.9 on #1211). A branch checked out in one worktree
cannot be checked out in another, and the main checkout holds `main`. So
a new branch starts with `git fetch origin` and
`git checkout -b <branch> origin/main`. To review or fix a PR's branch,
use `git checkout --detach origin/<branch>` and push with
`git push origin HEAD:<branch>`.

**One local test run at a time.** Every local test run (`vitest`,
`playwright test`) runs under `flock <scratch>/lane-tests.lock`, and so
does every dev or preview server a subagent starts. The server stops
before the lock is released. CPU load is one reason: two browser suites on
one 4-core machine overload it (#365, #370). The server is the other.
`playwright.config.ts` serves on a fixed port and reuses a server it finds
there, so without the lock one worktree's tests can run against the
other's code.

**Scheduling.** Steps 1 to 5 above still apply, with these changes:
- Launch the review lane in the background and the implementation lane in
  the foreground, or both in the background.
- Whenever a lane is free, fill it if it has work and fewer than X
  subagents have been launched. The review lane has work when a PR that
  is not waiting on the customer is open, when there is new customer
  input, when `main` is red, or when a retrospective is due. The
  implementation lane has work when fewer than three implementation PRs
  are open, unless its last subagent reported that no Ready issue
  remains.
- New customer input found in step 4 goes into the next review-lane
  subagent's prompt, never into the implementation lane's.
- When a subagent finishes, `git -C <worktree> status` must be clean
  (step 3). Then remove its worktree with `git worktree remove`, without
  `--force`, which also refuses to remove a worktree with untracked
  files. Check that `git status` in the main checkout is still clean.
- Stop when both lanes are free and neither has work.

The prompt is the one above, with "of up to X, launched one at a time"
replaced by "of up to X, in the review lane" (or "in the implementation
lane") "of a two-lane trial (#1186, `CLAUDE.md`)". Add: "Work only in
`<scratch>/lane-<n>`; start every command with `cd <scratch>/lane-<n> &&`.
Read `CLAUDE.md` and every file in `docs/rules/` from
`<scratch>/lane-<n>`, which is current `origin/main`: a copy already in
your context may be older. Run every local test and dev server under
`flock <scratch>/lane-tests.lock`. Name the two-lane trial in your claim
and review comments. In your final report, list every test failure you
put down to load."

**The measurement.** When the trial run ends, the coordinator posts one
comment on #1186, headed "Two-lane trial run". This is the one GitHub
write a coordinator makes. The comment gives:
- the run's start and end, and the implementation PRs merged during it;
- merges per hour, against the single-lane baseline on #1186 (2.0 an
  hour);
- every failure a subagent reported as caused by load, locally or in CI:
  for example, a local test that failed and then passed when run alone.

The rule stays a trial until a later session reads that comment and opens
a PR. The PR either keeps the two lanes, removing "trial" and closing
#1186, or takes this section out. If the merges per hour did not rise, or
a failure was caused by load, it takes the section out.

Every other rule binds the coordinator as it binds any session:
- Never run two subagents at once, except in the two-lane trial above.
- Subagents launch no subagents of their own.
- Arrange no PR monitoring, auto-fix, or self-resumption.
- Ask the person running the session nothing.
- If a subagent cannot be launched, or its completion cannot be verified,
  stop and report the problem. Do not work around it.

## Invariants (never violate)

- **Author ≠ reviewer.** A session must never review, approve, or merge a PR
  it authored. Opening an implementation PR is a handoff; a *later,
  independent* session reviews and merges it. Reviewing a PR that existed
  before your session began is allowed — and often the top priority.
  Under `Go X`, each subagent is its own session (above).
- **Handoff is permanent.** After opening an implementation PR, the
  authoring session must not arrange to resume itself — no scheduled
  self-check-ins, cron or `/loop` continuations, PR auto-fix automation, or
  PR-activity subscriptions (see `docs/rules/operating-model.md`).
- **Bounded parallel work.** At most three implementation PRs are open at a
  time, not counting one waiting on the customer's preview (#1077), and a
  session authors at most three. A session may only work on several in
  parallel when the issues are genuinely independent of one another (see
  `docs/rules/operating-model.md`); dependent work is serialized.
- **AI product ideas are not scope.** An idea labeled `ai-generated` may only
  become implementable work after the customer approves it — the
  `customer-approved` label, or an explicit go-ahead comment from the
  customer on the issue (the customer's chosen workflow, #173). Ambiguous
  enthusiasm is not approval.
- **Customer speaks informally.** Product management translates
  `customer-feedback` issues into properly scoped issues with acceptance
  criteria; the raw feedback issue is preserved.
- **Never ask in the session; questions go to GitHub.** A session must not
  put a question to the human running it — not through an interactive
  prompt, not by ending a turn with "how should I proceed?", not as a
  request for permission or a choice between options. The customer's
  instruction is explicit (#312): decide what you believe is best. When
  customer judgment is genuinely required, open a `customer-question` issue
  and continue other unblocked work. Where a decision is yours to make,
  make it, record the reasoning where the work lives, and prefer the
  reversible option when unsure.
- **Honest evidence only.** Never claim tests or checks passed unless they
  were actually executed or confirmed via CI.

## Rules index

| File | Covers |
|---|---|
| `docs/rules/operating-model.md` | work selection, priorities, WIP limit, handoffs |
| `docs/rules/product-management.md` | triage, customer feedback, customer questions, AI ideas, issue quality |
| `docs/rules/development.md` | development practices, branches, PRs, ADRs, Definition of Done |
| `docs/rules/review.md` | independent review and merging |
| `docs/rules/quality-and-ci.md` | testing, CI, deployment to GitHub Pages |
| `docs/rules/github-conventions.md` | labels, GitHub Project usage, linking conventions |
| `docs/rules/process-improvement.md` | retrospectives, changing this process |

The rules live in `docs/rules/` rather than `.claude/rules/` so sessions can
edit them without per-edit approval (#32, #36 — Claude Code hardcodes
`.claude/` as protected). The imports below load every rule into each
session's context automatically:

@docs/rules/operating-model.md
@docs/rules/product-management.md
@docs/rules/development.md
@docs/rules/review.md
@docs/rules/quality-and-ci.md
@docs/rules/github-conventions.md
@docs/rules/process-improvement.md

## If there is no product yet

If the repository contains no product code, the product is defined by the
earliest customer-created issue(s). Treat the first product-defining issue as
raw customer input: triage it (see `docs/rules/product-management.md`),
derive scoped implementation issues, record foundational stack/architecture
choices as ADRs, and begin normal development. Do not invent product scope
the customer has not asked for.
