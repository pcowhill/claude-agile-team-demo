# Testing, CI, and Deployment

## No stack, no fake CI

Until a technology stack exists there is deliberately no CI. Do not install
frameworks or invent checks for an empty repository. The session that
introduces the initial stack **must** introduce stack-appropriate CI in the
same or an immediately following PR, and record the stack choice as an ADR.

## Required quality gates (once a stack exists)

PRs should be protected by checks appropriate to the stack, typically:

- build
- lint / static analysis
- type checking, where the language supports it
- unit tests
- integration tests, where appropriate
- browser / end-to-end tests for web functionality, where valuable
- accessibility or other quality checks, where appropriate

Grow the gates with the product; add a check when its absence has bitten or
clearly will. **Lint warnings fail the build** (`npm run lint` is
`oxlint --deny-warnings`, #550): a warning here is a decision — the one
rule set to `warn` in `.oxlintrc.json` and the deliberate hook-dependency
omissions each carry a disable comment — so a tree meant to be silent
fails when it is not, and a session that meets a warning writes the
disable comment or fixes the cause rather than re-running. It has bitten:
#517's branch carried the repository's only warning under a green "Lint"
step and an honest "`oxlint` exit 0", and only a reviewer reading the
output found it. Tests must provide independent evidence of correctness — a test
that merely mirrors the implementation or exists to satisfy a checklist is
worse than no test, because it manufactures false confidence.

## CI discipline

- Failing CI on `main` outranks all feature work (see `operating-model.md`).
- A PR with failing required checks is never merged.
- Flaky tests are bugs: file an issue, and fix or quarantine them
  deliberately — never by deleting coverage to get green.
- **A flake nobody can reproduce expires after five clean CI runs**
  (customer-directed, #588), and no sooner than 24 hours after it was
  last seen (#1316). A sighting can be a flaky retry in a green
  job, which the reviewer finds by reading the shard summaries of the PR
  run and of `main`'s latest push runs before merging (`review.md`,
  "Reviewing a PR", #1224, #1275). A failure seen
  once that will not fail again on demand is filed as a `bug` labeled
  `flake-watch`, naming the test and the CI **job** that runs it —
  `Build, lint, typecheck, test` for a unit test, and for an e2e spec the
  browser it failed in, Chromium or Firefox. The two browsers run as
  separate jobs (#1047), so a watched spec counts only its own browser's
  runs; an issue filed before that
  split under `Browser tests (Playwright)` counts the browser its failure
  output names. Each browser's suite runs as shards: jobs
  `Browser tests (Chromium 1/4)` to `(Chromium 4/4)`, and
  `Browser tests (Firefox 1/5)` to `(Firefox 5/5)` (#1182, #1499).
  Which shard runs a given test moves as tests are added, so
  the watch is on all of the browser's shard jobs together, and an issue
  filed before the shards under `Browser tests (Chromium)` or
  `Browser tests (Firefox)` means them too. A session that
  orients and finds an open `flake-watch` issue counts its runs (backlog
  hygiene, priority 7 in `operating-model.md`):
  - **What counts:** runs of the watched job in `ci.yml`, on any branch
    and event, created after the last sighting — the issue's creation, or
    its newest recurrence comment — in which the job reached its test
    step. A job that failed or was cancelled before running its tests says
    nothing about the flake and is skipped. For a browser's shards, the
    run counts only when all of them reached their test step, since any one
    of them may be the one that ran the watched test.
  - **What recurs:** the watched test failing in such a run on any
    attempt, including a Playwright test the summary reports `flaky`
    because a retry passed. Comment the run's link and the failure output;
    the count restarts from that run. A recurrence after the issue closed
    by count, or a third sighting, does not restart it; it is measured
    (below).
  - **How to read it:** `actions_list` with `list_workflow_runs` on
    `ci.yml` for the runs, `list_workflow_jobs` for each run's jobs, and
    the tail of `get_job_logs` for a Playwright job or any failed job,
    where the reporter's summary names the failed and flaky tests. For a
    browser's shards, that is every one of their logs. A successful unit
    job needs no log: vitest does not retry.
  - **At five clean runs, and no sooner than 24 hours after the last
    sighting**, close the issue as `not_planned`, listing the five runs.
    Short of five, comment the count and its runs, but only when it has
    moved since the last such comment. When the fifth run comes before
    the 24 hours are up, the comment says so ("5 of 5; closes after
    <time>"). The first session to orient after that time closes the
    issue, unless the test has failed again in the meantime.
  - **A measured cause ends the watch, and the count does not.** Once the
    failure has been explained by a measurement and a fix can be named, it
    is no longer a flake nobody can reproduce, so this rule stops applying.
    The session that sees this:
    - removes `flake-watch` and keeps `bug`;
    - comments the measurement (run link and numbers) and the named fix;
    - stops counting.

    The issue is then an ordinary bug, fixed like any other, and closed by
    the PR that fixes it. #788 is the worked example. At 17:29 its thread
    measured the cause, a recorder starting about 0.4 s behind the readout,
    and named the fix (stop the take at `0:02`). At 19:15 it closed by
    count. It failed again at 19:59 and 20:05, and the fix shipped as #813
    under a new issue, #812.
  - **A failure reproduced on demand ends the watch too** (#1003). The
    count is for a failure that "will not fail again on demand". When a
    session makes the watched test fail with a command it states, that
    premise is gone, even before anyone has explained the failure. The
    command may be a local repeat, a loaded multi-spec run, or #779's
    dispatched run. The session that reproduces it:
    - comments the command and how many of how many runs failed;
    - removes `flake-watch` and keeps `bug`;
    - names the measurement that would find the cause.

    From there the issue is measured as the next bullet describes, and it
    is never closed by count. #989 is the worked example. It was filed at
    07:10 on 2026-11-26. At 09:37 a session reproduced it in 2 of 4 runs
    of a stated multi-spec command and named the measurement for its load
    hypothesis. The count kept advancing anyway and closed the issue at
    13:53, with nobody having taken that measurement. At 15:49 the test
    failed all three attempts on #1000's head, which held that PR's merge
    for a re-run.
  - **A watch that recurs after closing by count is measured, not counted
    out again** (#968). The five-run count is how a *first* sighting
    expires. A recurrence after that close is direct evidence the count was
    wrong, and a second count is weak evidence about the same question.
    The session that sees the recurrence:
    - reopens the original issue, or links it from the new one, so the
      sighting history stays in one thread;
    - comments the recurrence as above, and names the measurement that
      would test the thread's hypothesis, or proposes one;
    - removes `flake-watch` and keeps `bug`. The issue is not closed by
      count again.

    The measurement may be a local repeat, or #779's dispatched run with
    `--repeat-each` on the one spec, for a browser the container lacks.
    Either it finds a cause, and the issue is fixed as any bug, or it shows
    the test not failing at a stated number of repeats, written on the
    issue with the run, which may then close as `not_planned` citing it.
    Those repeats are of the whole shard, not of the spec alone (#1447,
    in the dispatch bullet below).
    #741 and #967 are the worked example, the same Firefox failure in
    `trim-window.spec.ts:65` each time, `"1.5"` where `"0"` was expected.
    #741 closed by count at 14:43 on 2026-11-25. The failure was seen again
    at 18:29 and filed as #967, which was counted out at 21:37, seen again
    at 02:34 and counted out a second time at 04:41 on 2026-11-26. That
    made six sightings, and nobody measured the hypothesis #741's closing
    comment had named.
  - **A watch that is seen a third time is measured too** (#1685), whether
    or not it was closed in between. A sighting is a run in which the test
    failed, the one that the issue was filed for included. Three of them are
    no longer a failure seen once, and the count, which each one starts anew,
    only puts the measurement off. The session that sees the third does what
    the bullet above says: it comments the sighting, names the measurement,
    takes `flake-watch` off and keeps `bug`, and the issue is not closed by
    count. A second sighting still starts the count again. #1585 is the
    worked example. Seen three times within 11 hours, it was counted to five
    and closed on 2027-01-02 at 03:30, and failed again that morning. The
    session that then measured it had the fix merged in 36 minutes (#1671).

  Five is the customer's number. A local sighting starts the count, but
  only CI runs advance it, because a local run leaves nothing a later
  session can re-read. The watch existed before this rule as "close it
  after a few weeks of green suites", and #442 carried that for more than
  two months: a date judged by feel never arrived, and a count does.
  **The 24-hour floor** (#1316) exists because under `Go X` a run starts
  every 10 to 15 minutes, so five clean runs had come to take about an
  hour. #1281, #1274, #1294 and #1192 each closed by count 51 to 74
  minutes after filing. An hour of green runs says little about a flake
  that fails one run in ten: such a flake passes five runs in a row more
  than half the time (0.9⁵ ≈ 0.59). Of the six recurrences after a close
  by count that this file and #1316 record, five came within 24 hours
  of the close:
  - #788, 44 min after;
  - #1294, 1 h 23 min after;
  - #989, about 2 h after;
  - #741, about 4 h after;
  - #967, about 5 h after.

  The sixth, #1223, came about 58 h after. The floor keeps the
  customer's five and only ever holds a watch open longer.
- **A flake fix that changes the test's shape greps for that shape**
  (#1068). Sometimes a flaky test is fixed by changing how the test
  samples, waits or reads, not by changing the app. Then the fix's author
  greps `e2e/` for the old shape: the sampler's call, the matcher or the
  wait. The PR body gives the command and the hit count. For each other
  hit, it applies the same fix or says why the fix does not apply. A shape
  copied between specs carries its race with it. This is the widened-kinds
  grep (`development.md`, "Pull Requests") pointed at test code. #1016
  added two tests with one frame-only sampler. #1054 fixed the copy in
  `library-thumbnails.spec.ts`, and the twin in `thumbnails.spec.ts`
  recurred four days later and needed #1063. On #1054's base, one grep
  finds both:
  `git grep -n "requestAnimationFrame(record)" 6343b86 -- e2e` returns 2
  hits.
- **A flake fix that sets or relies on a tolerance says what the exact
  value is** (#1365). The PR body names the value a correct product gives.
  It then explains each measured reading that differs from it, in one of
  two ways: a limit of the measurement, with its size, or a defect in the
  product. A reading nobody can explain is filed as a `bug` before the PR
  opens. This is one case of "A fault a PR leaves in place is measured or
  filed" (`development.md`, "Pull Requests", #1469). That a
  reading falls inside the bound explains nothing: the bound may be hiding
  the defect. #1341 is the worked example. Two export specs
  failed because a busy machine skipped frames, so it relied on the
  frames' total time instead, 1900 to 2100 ms for a 2 s video. In the
  lightest-loaded round of the measurement on #1274, 7 of 16 exports read
  2100 ms, and the thread concluded "This is not a product bug". It was
  one: the file kept a frame composed after the video's end. The test
  failed again some ten hours later, at 2200 ms (#1357), and fixing the
  export let both specs assert exactly 2000. #1333 went the other way. It
  widened a bound for #1108 and reported that some tones also came out
  short, which latency did not explain. Its review filed that as #1334,
  and measuring it found #1335, a replayed fragment in 32 of 300 Chromium
  exports.
- **Never read a value once, straight after a synthetic input.** A browser
  driver's `keyboard.press` or `mouse.up` resolves when the event has been
  *dispatched*, not when the framework has committed the render it causes,
  so a bare `inputValue()` on the next line can read the previous render.
  Assert with an auto-retrying matcher instead — `expect(locator)
  .toHaveValue(…)`, or `expect.poll` where the comparison is numeric or
  derived — and when two values must agree with each other, read both
  **in one page read** — one `evaluate` (or one matcher) inside the poll —
  so they come from the same render. A poll callback that awaits two reads
  can see a render between them (#733). A read that can find its subject
  mid-replacement (an image with no `naturalWidth` yet, an element just
  remounted) returns a value the poll's condition rejects, rather than
  throwing; a throw ends the poll instead of retrying it. Once a retrying
  assertion has observed the commit, one-shot reads of that same render are
  fine. The race hides under low load, which is why it is a rule and not a
  fix in one file: #444's spec passed alone and in three full-suite runs,
  then failed the first run that carried one more test (#446's spec, which
  had independently written the same shape). Measured on that spec with
  `npx playwright test e2e/crop-editor.spec.ts --workers=2 --repeat-each=5`:
  **2 failed** before the reads were polled, **0 of 20** after (#449).
- **A Firefox measurement the container cannot take is taken in CI, before
  the fix** (#779). Some session containers have no Playwright Firefox, and
  the harness may forbid installing one. A fix written blind and judged by
  its PR's CI is the guess #598's criteria rule out. Instead:
  1. Dispatch `ci.yml` with the tests to run as its `playwright` input and
     `firefox` as its `browser` (#1391, #1621):

     ```sh
     gh api -X POST repos/pcowhill/claude-agile-team-demo/actions/workflows/ci.yml/dispatches \
       -f ref=<branch> -f 'inputs[browser]=firefox' \
       -f 'inputs[playwright]=e2e/export-gif.spec.ts --retries=0 --repeat-each=10'
     ```

     `playwright` takes any arguments of `npx playwright test`, `-g` and
     `--workers` included, and the jobs are named
     `Chosen tests (Firefox 1/5)` and so on. Without `browser`, Chromium's
     four jobs run too. Leave it out only when Chromium's answer is wanted
     as well: GitHub runs about twenty of our jobs at a time, and the
     others, a PR's own CI included, wait. No dispatched run of chosen
     tests builds, lints or runs the unit tests. When
     the measurement needs code of its own, such as a spec that logs the
     geometry or timing in question, push that to the session's own branch
     and dispatch there. Otherwise dispatch on `main`, with no branch; a
     failure there is a measurement, not a broken `main`.
  2. Read the logs of the Firefox jobs. Each one runs all the chosen tests.
  3. Write the fix on the measured numbers. Keep the logging only if a
     later reader needs it.

  **Repeats of one spec are not the suite** (#1447). A failure can need
  the load of the tests around it. When a flake's spec passes its repeats
  alone, that says nothing yet: the next measurement is the whole shard it
  was seen in, dispatched on the branch with the logging:

  ```sh
  gh api -X POST repos/pcowhill/claude-agile-team-demo/actions/workflows/ci.yml/dispatches \
    -f ref=<branch> -f 'inputs[browser]=firefox' -f 'inputs[playwright]=--shard=1/5'
  ```

  The shard is the one in the failed job's name, here `(Firefox 1/5)`.
  Each test added can move a shard's edges, and a green log does not name
  the tests that passed. So first check, on the branch to dispatch, that
  the shard still holds the test; if not, take the one beside it. This
  lists it without needing the browser (`--project=chromium` for a
  Chromium shard):

  ```sh
  E2E_FIREFOX=1 npx playwright test --project=firefox --shard=1/5 --list | grep clean-up-voice.spec.ts:213
  ```

  Each of the 5 Firefox jobs then runs that part of the suite, so one
  run is five tries; a Chromium shard, such as `2/4`, dispatched with
  `chromium` as the `browser`, gets four. It takes
  as long as the suite, about 11 minutes, and a test that passes on retry
  leaves its job green, so read the logs. Leave `--project` out, in
  this and any dispatch: each job adds its own, and one in the arguments
  makes the Chromium jobs run Firefox too, with no audio output. #1439 is
  the worked example. Its test passed 160 Firefox repeats alone, 120 of
  them after it had failed, and was called a one-in-150 flake while it
  was failing in 3 of 6 runs of the suite. Two dispatches of its shard
  failed in 5 of 8 Firefox jobs, and their log named the cause: a preview
  that could seek an overlay for ever, frozen and silent, which users can
  meet too.

  A dispatched run is not a PR and does not count against the WIP limit. It
  never deploys.
- Never claim checks passed without CI evidence or an actual local run — and
  a local run is evidence only for the tree it ran on, which must be the
  tree that was pushed (see "Pull Requests" in `development.md`).

## Deployment (GitHub Pages)

The product is expected to be usable via GitHub Pages. Do not create a
deployment while there is no application. Once the architecture/stack is
known, establish a GitHub Actions deployment workflow appropriate to it.

Principles:

- Deploy from merged `main` only; never deploy feature branches as
  production.
- CI protects production: deployment happens after checks pass.
- Deployment success is not proof the application works — perform an
  appropriate smoke verification of the deployed app when practical, and
  file a `bug` issue immediately if production is broken.
- Changes reaching `main` should become available to the customer with
  minimal manual intervention.
