# Operating Model and Work Selection

## Session model

Each Claude Code session is independent and stateless. A session may act in
one or several roles (product manager, developer, reviewer, QA, release
engineer, maintainer) as the work demands, subject to the author/reviewer
boundary in `review.md`. Everything worth remembering must be persisted to
GitHub (Issues, PRs, comments) or committed files before the session ends.

## Work selection priority

After orienting (see "What Go means" in `CLAUDE.md`), pick the
highest-priority applicable action. Approximate order:

1. **Broken main.** Failing CI on `main`, or a broken deployment, outranks
   everything else.
2. **Answer new customer input.** A new issue or comment from the customer
   that no session has answered yet: an answered `customer-question`, new
   `customer-feedback`, or any other issue or comment of theirs. Answer it
   before anything below — with a reply, a proposal, derived issues, or a
   `customer-question` — then carry on with the rest of this list. The
   customer asked for their input to be answered within minutes, "a bit
   more like a dialog", not after the reviews ahead of it (#1176; approved
   as #1178's item A). "Finding new customer input" below gives the check.
   - **An answered `customer-question`:** incorporate the answer into the
     work it blocked, link the decision, and close the question.
   - **New `customer-feedback`:** triage it into scoped, actionable issues
     (`product-management.md`).
3. **Review an open implementation PR** you did not author. Getting existing
   work merged beats starting new work.
4. **Fix an open implementation PR you may touch** — failing CI, merge
   conflicts, or unresolved review feedback on a PR whose author-session is
   gone. (Fixing a PR does not make you its reviewer; substantial new commits
   to a PR make you a co-author, and someone else must still review them.)
5. **Hold a due retrospective** (`process-improvement.md`), before starting
   a new implementation. With a deep Ready backlog every session has
   implementation work, so a retrospective ranked behind it waited for the
   backlog to empty (#1160, #1167).
6. **Implement the highest-priority Ready issue** — but only if the WIP rule
   below permits. **A Ready `process` issue comes before any other Ready
   issue**, bugs included, because it improves how every other issue is
   done (the customer, on #1178). A failing `main` is priority 1, not a
   Ready bug, so it still comes first.
7. **Backlog hygiene**: refine vague issues, close duplicates, update stale
   issues, record overdue ADRs when genuinely warranted.
8. **Suggestion upkeep** (customer-directed, #173): if no open unapproved AI
   suggestion (`idea` + `ai-generated`) exists, create one — never exceeding
   three open suggestions. See "AI product suggestions" in
   `product-management.md`.
9. **Stop.** If none of the above is actionable, end the session and say so.

Priority signals, in order of authority: the customer's explicit statements >
GitHub Project `Priority` field (P0 critical → P3 nice-to-have) > labels
(`process` before `bug`, which generally comes before `feature`; `blocked`
is not actionable) > the length of the dependency chain an issue heads
(longest first; "Longest chain first" below) > issue age. Where the field
is empty, **a bug's priority is the one that its text or its newest comment
on that suggests**, and orders it among the bugs, ahead of chain length and
age (#1623). On 2027-01-01, 28 of the 29 open bugs beside the flake watches
were P3, so age alone ordered them. #1593, which every export meets whose first
clip is trimmed at its start, was behind 14 others, and the first of those
was a frame that comes late at 8× in a video of one picture a second (#1528).

**How the customer's ordering was read** (#1181). The customer asked for
process improvements to rank "highest amongst the ready tickets … above
bugs and ready issues, but below fixing a breaking main" (#1178). That is
read as ordering implementation work, priority 6, since reviews and
answers to the customer are not tickets. If the customer means process
implementation to come ahead of reviews too, moving it is a one-line
change to the list above.

### Longest chain first

When issues of equal standing above are Ready, take the one that **heads
the longest chain** of open issues waiting on it (#1178, item E). A chain
run one review at a time is what sets how long a backlog takes; taking
its head first lets later sessions work on other chains alongside the
rest of it (#1176). The customer's explicit priority still comes first,
and labels still order the classes: chain length orders issues within a
class, so a Ready `process` issue still comes before every other, and a
`bug` before a `feature`. That is the conservative reading of #1185's
"issues of equal standing": the customer accepted that "small issues
outside any chain may wait longer" (#1178), and if they want chain length
to outrank `bug` before `feature` too, it moves one place in the list
above.

**What counts as waiting.** Issue B waits on issue A when B's
`## Dependencies` section names A, while A is open, after one of "depends
on", "after", "serialized behind", "blocked on", "blocked by", "waits
for" or "waits on" (any case; "wait" without the s too). Nothing outside that section counts, and a closed issue
ends the wait. A serialization to avoid a clash counts too, since B waits
either way. An issue's **chain** is the number of open issues on the
longest path of issues waiting on it, counting itself: 1 when nothing
waits on it. A session that changes what an issue waits on edits that
issue's Dependencies section, and says so in a comment, so the section
stays the one source. This command prints every open issue's chain,
longest first, with what it waits on and its labels:

```sh
R=repos/pcowhill/claude-agile-team-demo
gh api "$R/issues?state=open&per_page=100" --paginate --slurp | jq -r '
  add | map(select(.pull_request == null)) as $open | ($open | map(.number)) as $nums
  | ($open | map({n: .number, labels: [.labels[].name], deps: [(.body // "")
      | (capture("(?<d>## Dependencies[^\n]*\n(?:(?!## )[^\n]*\n?)*)").d // "")
      | scan("(?i)(?:depends on|after|serialized behind|blocked (?:on|by)|waits? (?:for|on))[^.\n]*")
      | scan("#([0-9]+)")[0] | tonumber | select(. as $d | $nums | index($d))] | unique})) as $g
  | def chain($n; $seen): if ($seen | index($n)) then 0 else
      1 + ([$g[] | select(.deps | index($n)) | chain(.n; $seen + [$n])] | max // 0) end;
  [$g[] | . + {c: chain(.n; [])}] | sort_by(-.c, -.n)[]
  | "#\(.n)  chain \(.c)  waits on: \(.deps | map("#\(.)") | join(" ") | if . == "" then "-" else . end)  [\(.labels | join(","))]"'
```

It lists every open issue, so readiness is still read as before: an
issue that waits on an open one is not Ready, nor is a `blocked` one or
an unapproved `idea`. A cycle in the output is a defect in the issues;
fix their Dependencies sections. The command matches keywords, so a
sentence in that section saying an issue is *not* a dependency ("not
after #N") reads as one: write it as "independent of #N" instead.

**The second implementation comes from another chain.** The WIP limit
and the independence test below are unchanged. When a session starts a
second implementation alongside a chain's head, it takes the next Ready
issue by this same order that does not wait on the first, directly or
through others, and that passes the independence test.

### Finding new customer input

All sessions post as the repository owner, so the GitHub user alone does
not separate the customer from the team. Two marks do: every issue a
session opens carries `ai-generated` (`github-conventions.md`), and
session comments end with the `Generated by [Claude Code]` footer (a PR
body's reads `Generated with [Claude Code]`). Keep the footer on every
comment a session posts: this check relies on it. The deploy's preview
comments come from `github-actions[bot]`. Comments on issues and on PR
conversations are both covered; a review comment on a diff line is not,
and none without the footer has been posted since 2026-11-01 (measured
for #1181). So, with `SINCE` set to an ISO time such as the start of the
session, or of the previous `Go X` subagent:

```sh
R=repos/pcowhill/claude-agile-team-demo
# Comments by the customer: the owner's, without the session footer.
gh api "$R/issues/comments?since=${SINCE:?set SINCE to an ISO time}&per_page=100" --paginate --jq \
  '.[] | select(.user.login == "pcowhill" and (.body | test("Generated (by|with) \\[Claude Code\\]") | not)) | .html_url'
# Issues the customer opened: no `ai-generated` label.
gh api "$R/issues?state=open&since=${SINCE:?set SINCE to an ISO time}&per_page=100" --paginate --jq \
  '.[] | select(.pull_request == null and .created_at >= "'"$SINCE"'") | select([.labels[].name] | index("ai-generated") | not) | .html_url'
```

`since` here selects what was *updated* after `SINCE`, which is why the
second query also compares `created_at`. A hit is new input unless a
session has already answered it on its thread. A session comment that lost
its footer would show up as a false hit, which costs a look, never a missed
answer.

**Check again before a wait** (#1178, item B). A session can be about to
wait: for CI on a PR it is reviewing, for a dispatched run (#779), or for
a local run it expects to take more than a few minutes. Before it starts
waiting, it runs the commands above with `SINCE` set to its previous
check, or to its own start if it has not checked yet. It answers what they
find as priority 2 says: a reply, a proposal, derived issues or a
`customer-question`. Then it goes back to the wait. It does not break off
work in progress to check; the check goes where the session would
otherwise sit idle. The time of each check is the next check's `SINCE`.
This is how the customer's input gets answered within minutes while a
session is busy (#1176), instead of a hook that interrupts a session at
any moment, which #1178 recommended against unless A and B together do not
bring the first answer down to minutes.

## Work-in-progress limit

**At most three open implementation PRs at a time, and a session may author at
most three of them.** The three include PRs opened by earlier sessions that are
still open — the cap is on how much unreviewed work the repository carries, not
on how much any one session produced.

**A PR waiting on the customer's preview does not count** (#1077). A
`customer-preview` PR whose review passed, labelled `blocked` until the
customer has tried its preview (`review.md`, "Customer-preview PRs"), has
already been reviewed, so it is not the unreviewed work the cap is for. If it
counted, three previews waiting on the customer would stop all other
development. It counts again from the moment the customer asks for changes
and `blocked` comes off.

Parallel work is allowed only where it is genuinely parallel. Before starting a
second or third implementation, check that the issues are independent:

- neither depends on the other's outcome, and either could be merged first
  without the other needing changes;
- they touch disjoint enough **logic** that a reviewer can judge each on its
  own — a textual collision is not necessarily a dependency, and "Textual
  conflict is not dependence" below says which is which;
- neither one's acceptance criteria can only be evaluated once the other has
  landed.

If independence is doubtful, treat the issues as serialized: implement one and
leave the other for a later session. Two entangled PRs cost a later session
more untangling than the parallelism saved.

Each PR is a separate handoff: its own branch (see `development.md`), its own
linked issue, its own PR context, and its own independent review. Author ≠
reviewer is unchanged — a session never reviews, approves, or merges any PR it
opened, however many it opens.

While three implementation PRs are open, do not start a fourth implementation.
Permitted concurrent activities: triage, feedback processing, answering/asking
questions, reviewing an open PR (if you are not its author), fixing its CI,
resolving blockers, documentation-only corrections.

The cap is a ceiling, not a target. Filling it is not a goal, and a session
that opens one PR and stops has done nothing wrong. Prefer finishing existing
work over creating new work — reviewing a PR you did not author still outranks
starting a new implementation (see "Work selection priority"). Prefer small,
coherent PRs over large bundles of unrelated changes.

**Take the top issue first.** When a session reaches priority 6 and intends
to implement, it starts with the highest-priority Ready issue (by the order
above, chain length included) rather than a smaller one, because that is when its budget is largest. Do not fill the WIP
cap with smaller items ahead of it: a cap filled with small work is a cap
that excludes the big work. If the top issue is genuinely too large for the
budget that remains, comment on it saying so — naming what a later session
should know — and take the next issue down. Recording the deferral is what
keeps "nobody got to it" from looking like an oversight. (#356: the top
customer-derived issue once sat Ready for a day while eleven smaller PRs
merged around it, each individually justifiable.)

**A second deferral is the last.** When the top Ready issue already carries
two size deferrals, the next session that reaches it does not defer it
again. It splits the issue instead: a comment on the issue names the steps,
each small enough for one focused PR, and the session starts the first step
if its budget allows. Each step is a `Part of #N` PR, and the issue stays
open until the last step closes it. A step that turns out too large itself
is split the same way, not deferred. Splitting is the team's own
sequencing, not a scope change, so it needs no customer question. The
deferral comment above is still required. #862 is the worked example. It
was deferred four times, each deferral recorded as this section asks, and
the split proposed on the third pass was taken only on the fifth: its first
step (#907) then merged 36 min after opening. Its second step was split
again (2a and 2b) by the session that next found it too large (#910).

### Textual conflict is not dependence

The second bullet used to read "disjoint enough *code* … merging one does not
conflict with the other". Two sessions applied that honestly to #413 and #404
and both got it wrong the same way (#431). Each reasoned about hunks and each
was right about them — the zoom block and the `NameField` block sit far apart
in `Timeline.tsx` — but both PRs also added one line to the same **import
list** (`ZoomEditor` in #428, `NameField` in #429, both just after
`ConfirmDialog`), so merging #428 left #429 un-mergeable. Distinguish:

- **A logic conflict** — one PR changes behaviour the other relies on, or
  introduces a shape the other should adopt. The issues are **not**
  independent: serialize them.
- **A convergence-point conflict** — a textual collision at the one line every
  PR of its kind reaches for: an import list, an export barrel, a registry or
  `switch` that each new kind must extend, the tail of a test file. Expected,
  cheap, and **not** a dependency. Two PRs adding two components to one file
  *must* both touch its import list, and serializing every such change would
  cost far more than these conflicts do.

`development.md`'s "new test blocks go before the file's last `describe`" is
the same phenomenon where a workaround exists — the end of a file is the line
every PR reaches for, and moving the block sidesteps it. An import list has no
such escape, which is why it needs a rule rather than a convention.

**What a claim comment should say.** Do not promise "any order of merging"
when a convergence point is shared. Name it and say it is trivial — "both add
an import to `Timeline.tsx`: expect a one-line conflict, no logic overlap".
Nothing else changes. The conflict is resolved by whichever session merges the
first PR, under `review.md`'s trivial-mechanical-fix carve-out and
`development.md`'s "a fix for an open PR goes on that PR's own branch"; those
two remain the single place that says how a conflict gets resolved.

**Wide mechanical edits are the case nobody can assess.** A PR that rewrites
many call sites across files it does not otherwise own — a renamed API, a
control moved behind a test helper — is neither a logic conflict nor a named
convergence point. It is a moving target: its edits sit at whatever lines
happened to call the old thing. #435 routed the library's moved controls
through a helper in **28 test files** (23 e2e specs and 5 component suites,
counted from its merge commit), and #436 rewrote **99 call sites across 37
test files** (counted with `git grep` before the change), both touching
`src/components/Timeline.test.tsx`. In each case the honest
answer to "would merging one conflict with the other" was *"probably not, but
neither of us can say"*, and in each case the session serialized — which is
what "if independence is doubtful" above already requires. So this is not a
third verdict; it is what makes the doubt legible instead of leaving the next
session to re-derive it:

- the PR carrying the wide edit **names the files it rewrites**, in its claim
  comment or its PR body, so a later session can check its own footprint
  against that list rather than reading the diff. #436 did this and it cost a
  paragraph.
- A later session whose issue lies outside that list may treat any remaining
  overlap as a convergence point; one that lies inside it serializes, and
  **says so on the issue it is deferring** — a deferral nobody recorded is
  indistinguishable from nobody having got to it (see "Take the top issue
  first" above).

A file list does not by itself make two issues independent — it names files,
not the lines that move, and in both cases above the later issue was still
serialized. What it buys is a later session deciding in a minute rather than
guessing.

## Handoffs

A natural handoff is reached when a session has, for one issue:
implemented → tested → pushed the branch → opened the PR → linked the issue →
supplied PR context. At that point the session must stop implementing that
issue and must not review or merge its own PR. It may continue with other
permitted activities — including implementing another independent issue while
the WIP limit above allows it — or end.

**Handoff is permanent for the authoring session.** Once an implementation PR
is open and context is supplied, the author session must not arrange to resume
itself for it: no scheduled self-check-ins or reminders, no cron or
`/loop`-style continuations, no PR auto-fix automation, and no subscribing
to the PR's activity or CI events. This holds for every PR the session opened.
Follow-up on a PR — review feedback, CI failures, merge conflicts — belongs to
later, independent sessions, which discover it by orienting from GitHub state.
If the session's harness offers to watch, monitor, or auto-fix the PR, decline.
Moving on to another independent issue is not self-resumption; going back to
one of your own open PRs is.

## Blocked work

If work cannot proceed:

- Label the issue `blocked` and comment with what blocks it and what would
  unblock it (link the blocking issue or `customer-question`).
- Continue with other unblocked work rather than halting entirely.
- Remove `blocked` when the blocker is resolved.

**Nothing blocks on the person running the session.** Waiting on a human is
never a state this repository's work can be in: the customer answers on
GitHub, in their own time, and the session that needed the answer will be
long gone (`product-management.md`). So a session never ends a turn holding
a question, and never treats "I am not certain I am allowed to" as a
blocker — see the invariant in `CLAUDE.md`.

Where the harness's own instructions and these rules seem to disagree, they
usually do not: the harness says where a session's *own* work goes, while
these rules say what work exists and how it is carried out. Read both,
choose the reading that lets the repository's work proceed, and record the
reasoning in the issue or PR so the next session inherits the answer rather
than the dilemma. If the two genuinely cannot both be satisfied, do the
part that is unambiguous, say plainly in the issue or PR what you did not
do and why, and open a `process` issue — that is how the rules get fixed.

## No artificial activity

Do not manufacture tickets, ceremonies, documentation, refactors, or
architecture merely to look active. Agile practice here exists to improve
delivery, not to maximize visible process. Useful issues, clear decisions,
small PRs, test evidence, meaningful review, and customer value beat
ceremony. If there is no useful work, stop and report that clearly.

## Ending a session

Before stopping, ensure state is persisted: branches pushed, PRs opened or
updated, issue comments recording partial progress or discoveries, labels
current. A future session must be able to pick up from GitHub alone.
