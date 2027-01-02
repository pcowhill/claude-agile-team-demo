# Development Practices

## Starting implementation

Implement only issues that are actually ready: clear scope, acceptance
criteria, no unresolved blocking questions, not labeled `blocked`, and
permitted by the WIP rule in `operating-model.md`.

Concurrent sessions can race on the same issue, and a claim comment alone
does not prevent it — the claim must be checked at the moments the race is
detectable:

1. **Immediately before claiming**, re-fetch the issue's comments and the
   repository's open PRs. If another session has already claimed the issue
   (a claim comment, or an open PR referencing it), do not start — pick
   other work. Count the open implementation PRs in the same check: they are
   what the WIP limit caps, and other sessions may have opened one since you
   last looked.
2. **In that same check, look for your branch on `origin`.** Harness-assigned
   branch names are not unique across sessions, so the branch you are about
   to push may already carry another session's in-flight work.
   - If the branch exists on `origin` and an **open PR is built on it**, do
     not push: your commits would land on that PR silently, invalidating any
     review evidence already recorded against it. Say so in a comment on the
     issue you were about to claim (and on that PR), treat it as `blocked`,
     and pick other work.
   - If the branch exists on `origin` with **no open PR** (a leftover from
     merged or abandoned work), proceed normally.
3. Comment on the issue that implementation is starting, naming the branch
   (and set Project Status to In Progress when the API allows).
4. **Immediately before opening the PR**, check again for a competing open
   PR implementing the same issue. If one exists, do not open a second:
   resolve on the issue — by default the earlier claim wins and the later
   session abandons its duplicate.
5. If a duplicate PR pair nonetheless exists, the earlier-claimed PR is the
   default candidate for review and merge; close the later one as a
   duplicate unless an independent session (author of neither PR) judges it
   clearly superior.

## Branches and commits

- Branch from up-to-date `main`. Never commit directly to `main`.
- Branch naming: `claude/issue-<number>-<short-slug>` (e.g.
  `claude/issue-42-clip-trim`). Sessions given a pre-assigned branch name by
  their harness use that name instead — after the origin check in "Starting
  implementation" above, because assigned names repeat across sessions.
- **One branch per PR.** A session implementing more than one issue (see the
  WIP limit in `operating-model.md`) uses its harness-assigned name for at
  most one of them and `claude/issue-<number>-<short-slug>` for the rest.
  Never stack two issues on one branch: the second issue's commits would land
  on the first issue's open PR, invalidating review evidence already recorded
  against it. Branch each one from `main`, not from the previous branch, so
  the PRs stay independently reviewable and mergeable in any order.
- **A fix for an open PR goes on that PR's own branch.** The
  harness-assigned name governs the work a session *authors*; it does not
  follow work that belongs somewhere else. Fixing a stalled PR
  (`operating-model.md`, priority 4) means pushing to its head branch,
  because that is the only place the fix reaches the PR — an ordinary
  collaborative push, not a branch violation, and it needs nobody's
  permission. The prohibitions below still hold, and `review.md` still
  decides what the push does to authorship.
- Never force-push, rebase, amend, or otherwise rewrite history on a branch
  this session did not create.
- Small, coherent commits with clear messages describing why, not just what.
- **New test blocks go before the file's last `describe`, not at EOF.** A
  convention that removes friction, not a correctness rule: an EOF append is
  never a defect, and a reviewer should not treat one as something to send
  back. Concurrent PRs append to the same test files, and the end of the file
  is the one line they all reach for, so appending there turns an otherwise
  clean merge into a textual conflict at every file tail. Placing the block
  ahead of the final `describe` leaves the file's end untouched and lets those
  merges resolve themselves. #328 worked this out and moved its own `describe`
  mid-file for exactly this reason, in a commit message; two PRs later #330
  and #331 conflicted at the tail of both `src/lib/timeline.test.ts` and
  `src/components/Timeline.test.tsx` and paid it again. The reason is stated
  so a session can tell when it does not apply — a file with one `describe`,
  or none, has no earlier block to sit before. When relocating an existing
  block, move it verbatim, so a reviewer can see at a glance that no test
  changed. This is one instance of a general shape — the line every PR of a
  kind reaches for — which "Textual conflict is not dependence" in
  `operating-model.md` covers for the cases where no such workaround exists.

## Scope discipline

A PR implements its linked issue — nothing more. Unrelated problems
discovered along the way become linked follow-up issues (see
`product-management.md`). Refactor only what the change requires, plus
genuinely necessary cleanup in touched code.

## Technology choices

There is no predetermined stack. Foundational choices (language, framework,
build tooling) are driven by the customer's product needs, must be recorded
as ADRs (see below), and — because they are expensive to reverse — usually
deserve a `customer-question` if the customer's intent leaves real ambiguity.
Whatever stack is chosen must support automated testing and CI, and must be
deployable via GitHub Pages (see `quality-and-ci.md`).

## Architectural Decision Records

Significant decisions whose reasoning will matter to later independent
sessions are recorded in `docs/adr/` — see `docs/adr/README.md` for the
format. ADRs capture **why** a choice was made, not merely what the code
does. Do not write ADRs for trivial or easily reversed choices.

## Pull Requests

- Open a PR when implementation + tests are complete and pushed; use the
  template at `.github/pull_request_template.md`.
- Link the issue with closing syntax (`Closes #123`) when merge should close
  it. The syntax works **wherever it appears**. GitHub closes the issue on
  merge whenever a closing keyword is followed by an issue reference
  anywhere in the PR body, even inside a sentence saying not to. The same
  happens when such a commit message reaches `main`. The keywords are
  close, closes, closed, fix, fixes, fixed, resolve, resolves and resolved.
  To name an issue that must stay open, write `Part of #123` or
  `Refs #123`. Phrase any follow-up so no keyword sits right before the
  number, for example "#123 can be closed once …". #766 is the worked
  example. It said it would leave #760 open until five Firefox runs had
  been counted, then wrote the follow-up as a keyword-first sentence, and
  the merge closed #760 before any run was counted (#778).
  **An edit does not undo it.** When a PR is already open with a keyword
  before an issue that must stay open, editing the body is not enough. The
  link GitHub recorded when the PR was opened survived an edit to "Refs"
  and closed the issue on merge (#817, by #818's merge; #820). So the merging
  session checks the issue's state after merging, and if it closed,
  reopens it with a comment saying why.
- Explain what changed, why, key implementation decisions, how it was
  tested, and remaining risks or follow-up work.
- **A PR that widens a kind runs the widened-kinds grep itself.** When it
  adds a kind to a collection or a case to a discriminated union, the
  author greps the collection's and the type's names across `src/` — the
  same grep as `review.md`'s "widened kinds" step — and the PR body gives
  the command, the hit count, and, for each call site whose behaviour the
  new kind could change, what that call site now does with it. A comment
  or assumption written for the old kinds is either still true for the
  new one or corrected in the PR. The reviewer's step is unchanged: it
  re-runs the grep rather than trusting the list, because two readings are
  the point. #933 is the worked example. It widened `PictureLayer` from
  `vignette` to `vignette | grain`, the first layer kind that lightens.
  The export's outgoing-card call to `drawPictureLayers` still carried a
  comment true only of darkening layers. During a crossfade, Save frame
  read 42.3 where the preview read 20.9 on a black still. The PR's tests
  never ran that path, and the review found it with one grep (22 hits in
  5 files). That cost a changes-required round, a fix commit and one more
  reviewing session (#934).
  **A changed state is the same case as a new kind** (#1019). A PR can
  leave every kind alone and change what a shared component or function
  renders or returns in a state its callers can see: pending, empty or
  failed. That PR greps the component's or function's name across `src/`,
  and the PR body gives the command, the hit count and what each caller
  now gets. A grep for test ids or class names finds the elements, not
  the callers, so it is not this grep. #1016 is the worked example. It
  made `ClipThumbnail` render a 64×36 box while a capture runs, where it
  had rendered nothing, so a timeline row keeps its height. Its author
  grepped test ids and found only the timeline.
  `git grep -n "ClipThumbnail" -- src` on its base, `cc08881`, returns 8
  hits outside the component in 3 files, including the media library's
  video card. The card's comments said ClipThumbnail renders nothing
  until it resolves, and the card's glyph placeholder (#311) relied on
  that. During a capture the card showed a black square. The
  review found it with that grep, and the fix made the reviewer a
  co-author, which cost one more reviewing session.
- **A PR that changes how or when a picture is drawn runs the three redaction
  tests** (#1468, #1500). That is any change to what the export, Save frame or the
  Preview draws of a clip or an overlay, or to which moment of it they draw:

  ```sh
  npx playwright test e2e/redaction-every-pixel.spec.ts e2e/redaction-every-frame.spec.ts e2e/redaction-every-layer.spec.ts --project=chromium
  ```

  The first draws a redacted picture in every way the export can, and the
  second reads every frame of a file over the moments where a redaction can
  come loose. The third goes through every layer of the Preview, which draws
  with elements of its own, paused and on every frame while it plays.
  **A PR that adds a way to draw a picture adds it to them**: a look goes
  into the first one's `clipLooks` or `overlayLooks` and into the third's
  `CLIP_LOOKS` or `OVERLAY_LOOKS`, and a moment into the second and the
  third. Transitions and picture effects come into the first by themselves.
  Where the product still fails one of them, the test names the failure with
  its issue, and the PR that fixes that issue takes it out. A redaction hides
  names and keys, so one frame or one line of pixels is a leak. Ten ways it
  failed were found on 2026-12-24, most of them months old, each by a
  session looking at something else (#1457 to #1480). The first test found
  an eleventh the day it was written: on a cropped clip, Glitch showed a
  line of the hidden picture, up to 102 of 255.
- **A PR that changes how an export goes from one clip to the next runs the
  test of every join** (#1555). That is any change to a cut, to a
  transition's start or end, to the wait for a clip that is not ready, or to
  how an element is cued, sought, started, stopped or given its rate or its
  sound on the way. Most of what goes wrong there does so in Firefox, so the
  author dispatches it on the branch before opening the PR:

  ```sh
  gh api -X POST repos/pcowhill/claude-agile-team-demo/actions/workflows/ci.yml/dispatches \
    -f ref=<branch> -f 'inputs[playwright]=e2e/export-every-join.spec.ts --retries=0'
  ```

  It exports four clips of one file, over a cut and two transitions, for
  every combination of a file (with sound, without, with sound that ends
  first), a speed segment or none, and seeks that are quick or slow. It
  checks what holds for all of them: the export ends, its time never goes
  back, no earlier clip comes back, and nothing trimmed away is seen or
  heard. **A fault found with a kind of clip that it does not have adds that
  kind to it.** Where the product still fails it, the test names the issue,
  and the PR that fixes that issue takes the allowance out. On 2026-12-25,
  four of six PRs in a row that changed this were right for the clips they
  were tested with and wrong for another kind. One of them was merged, and
  for 4 h 41 min a Firefox export into a clip without sound could hang
  (#1544).
- **A PR that changes the sound beside the clips in an export runs the test
  of every sound** (#1655). That is any change to when a track or an overlay
  starts, stops, goes on in the next one or is sought, or to what its volume
  goes by. Its author dispatches it on the branch before opening the PR:

  ```sh
  gh api -X POST repos/pcowhill/claude-agile-team-demo/actions/workflows/ci.yml/dispatches \
    -f ref=<branch> -f 'inputs[playwright]=e2e/export-every-sound.spec.ts --retries=0'
  ```

  It has every kind of track and overlay end, go on, fade and be lowered by a
  voice, in step with the video and ahead of it, and checks that each is
  heard once and to its end. **A fault found with a kind that it does not have
  adds that kind to it.** Where the product still fails it, `stillWrong` names
  the issue, and the PR that fixes that issue takes the line out. On
  2027-01-01, three PRs in a row that changed this were right for the kinds
  they were tested with, and wrong or not enough for another (#1634, #1643,
  #1650).
- Never state that tests passed unless they were actually run (locally or in
  CI). Report failures honestly.
- **The author runs the browser specs the change touches; CI runs the
  whole suite** (customer-approved as #1178's item D). Before opening the
  PR, the author runs `npm run lint`, `npm run typecheck` and `npm test`,
  and in Chromium:
  - the specs the PR adds or edits;
  - the specs that exercise the changed code, found with `git grep -l`
    across `e2e/` for what the change touches: the component's or
    module's name, and the test ids, class names and accessible names of
    the elements it renders. For #1191's change to `.tt-edge` in
    `TrackTimeline.css`, `git grep -l -e "tt-block" -e "tt-transition"
    -e "tt-edge" -- e2e` names 4 specs on `02945b3`;
  - `e2e/user-guide.spec.ts` when `docs/guide/` changes, and the layout
    sweeps (`e2e/app-fit.spec.ts`, `e2e/layout-width.spec.ts`,
    `e2e/dialog-fit.spec.ts`) when visible UI changes, since an overflow
    shows up there and not in the feature's own spec (#534, #545).

  CI then runs every spec in both browsers, and that run is the suite
  evidence the reviewer checks, as it already was. The whole Chromium
  suite took about 19 minutes on a session's 4-core machine (#1178, from
  #1177's two runs), and CI takes about 13 with the suite split into
  shards (#1189; 12.5, 13.6 and 14.2 minutes for the slowest job of #1587's
  three measured runs). **A change that touches many specs at once, or the shared test
  infrastructure** (`playwright.config.ts`, an `e2e/` helper or fixture
  that many specs import, `src/test/`), still runs the whole suite
  locally: no grep can say which specs it reaches. The author decides which case applies and
  says so in the PR. The trade-off is a failure CI finds in a spec the
  author did not run. The author has handed off by then ("Handoffs" in
  `operating-model.md`), so the fix falls to a later session. That costs
  one fix and a ~10-minute re-run, against about 19 minutes saved on
  every PR.
  **The PR body names exactly what ran locally**: the command, the spec
  files, the counts, and the tree they ran on. A targeted run is never
  called "the suite" or "all browser tests". Only CI's run is the full
  suite, and the reviewer reads it there.
- **A change that acts in Firefox only has its specs run in Firefox before
  the PR opens** (#1622). That is code that only Firefox runs, or runs
  differently: behind `mozCaptureStream`, its marker in `src/`, or behind a
  function that asks for it, such as `capturedElementsHonourPlaybackRate`.
  A session has only Chromium, where such a change cannot fail whatever it
  does. So the author pushes the branch and dispatches there the specs that
  the list above names, by the same grep. Where the changed code sets
  something on a media element, the grep is for that property too:

  ```sh
  SPECS=$(git grep -l playbackRate -- e2e | tr '\n' ' ')
  gh api -X POST repos/pcowhill/claude-agile-team-demo/actions/workflows/ci.yml/dispatches \
    -f ref=<branch> -f 'inputs[browser]=firefox' -f "inputs[playwright]=$SPECS --retries=0"
  ```

  The dispatch takes every spec that the grep names, not a choice among
  them: six on `ee9e0f0`, which took 8 to 11 minutes
  ([run 53140197127](https://github.com/pcowhill/claude-agile-team-demo/actions/runs/53140197127)).
  The PR body gives the grep, the run's link and the counts. The
  run in Chromium stays as above, and shows that Chromium is unchanged. Six
  of the ten PRs before 2027-01-01 were of this kind. #1608 is the worked
  example. It changed how `playbackRate` is set, in Firefox. Its author
  dispatched five specs chosen by hand there, and ran fourteen in Chromium.
  Its CI then failed in Firefox in `e2e/export-clock.spec.ts:23`, in all
  three attempts, which was one of the two reasons for a round of changes.
  The grep above names that spec, among five on that PR's head, `4a0b37e`.
- **A new test that depends on real time is repeated in CI first** (#1391).
  This applies when a PR adds a browser test that waits on a real-time
  export, a recording, playback or a page kept busy, or changes what such
  a test asserts. Its author pushes the branch and, before opening the PR,
  dispatches that spec 10 times over in both browsers:

  ```sh
  gh api -X POST repos/pcowhill/claude-agile-team-demo/actions/workflows/ci.yml/dispatches \
    -f ref=<branch> -f 'inputs[playwright]=e2e/export-gif.spec.ts --retries=0 --repeat-each=10'
  ```

  Each of the 9 browser jobs runs all 10, so Firefox runs it 50 times and
  Chromium 40. The PR body gives the run's link and the counts. A failure
  is measured and fixed before the PR opens, not left for a flake watch.
  A PR's own CI runs a new test once in each browser, and a session has
  only Chromium. #1361's stall test is the worked example: 15 local
  repeats passed, it failed in Firefox on two other PRs the same day, and
  a dispatched run then read 6 failures in 48 in Firefox and 0 in 36 in
  Chromium (#1385).
- **A test of what happens in a certain state checks that it was in that
  state** (#1654). That is a test that needs something to be ahead, late,
  seeking, held up, covered or not loaded yet. It asserts that too, in each
  page and for each case, from what the product did and not from what the test
  asked for. For slow seeks, `waitsForSeeks` and `recordedFor` in
  `e2e/holdSeeks.ts` say it. With the state taken away, the test is seen to
  fail once. **If a test still passes with the code taken out that it is for,
  it is first shown to reach the case**, and only then is the code called a
  precaution, or taken out. #1652 is the worked example: nothing was ahead in
  the half of a test that was to show that a redaction holds there. On
  2027-01-02, 34 of the 41 tests that need a slow seek passed with none of
  them slow, and three no longer came to their case at all since #1575.
- Reported evidence describes the **pushed** branch, not the working tree.
  Once the branch is pushed and before writing the evidence section, confirm
  the two are the same tree — `git status` clean, and
  `git diff <branch> origin/<branch>` empty. Checks run before the final
  commit stay reportable: name the state they were measured on rather than
  leaving the pushed one to be assumed. A working tree is invisible to
  reviewers and to CI, so one unstaged file makes a sincere claim false —
  #330 reported a passing suite its branch could not have run, and CI
  failed on the file that was never committed (#335).
- **A failure written off as "fails on `main` too" names its issue.** When
  the evidence puts a failure down to `main` rather than to the change,
  it links the issue that tracks it. If none exists, the session files
  one before opening the PR, with the command it ran on `main` and the
  output. Running the test on `main` is already what sessions do; the
  issue is what makes the result outlast the PR. #886 is the worked
  example: `e2e/visual-editor-load-failure.spec.ts:221` fails in every
  session container's local Chromium run and passes CI, and #880's and
  #883's PRs each explained it away in a paragraph before the session
  implementing #861 (#889) filed it. Until then every full-suite report
  carried a "1 failed" that each reader had to take on trust or
  re-derive, which wears down the honest-evidence invariant and would
  hide a new failure in the same spec (#887).
- **A fault a PR leaves in place is measured or filed** (#1469, #1529).
  This covers **every** remaining fault that the PR body names, whether or
  not it says anything about the harm: "it was not looked into", "the guide
  says so" and "that was so before" are no exceptions. Each one either
  links the issue that tracks it, or gives the measurement that shows it
  does no harm (nobody can see it, read it or reach it). Without either,
  the fault is filed as a `bug` before the PR opens. The measurement:
  - tries the harm itself: whether the text can be read, not how small the
    fault is;
  - is repeated at least 10 times, in each browser the fault can occur in.
    Once in each is enough where nothing varies between runs, as in a
    paused picture.

  A limit of the evidence ("not measured on a machine with a GPU") and
  work that somebody could do later are not faults, and need no issue.
  #1465 is the worked example for the harm. It left a line one pixel wide
  at the edge of a shaped transition, which showed up to a quarter of what
  a redaction hides there, and said that "nothing can be read from it". Its
  review laid the frames of an ordinary 1 s Blinds export over each other
  and could read all of the hidden text (#1467, P0). The sentence was
  reasoned, not measured, and nothing in it said so. #1522 is the one for
  the repeats. It named a step back in time at the end of a transition, on
  one reading of 20 ms in Firefox, and filed nothing. Its review repeated
  it: 27 of 30 exports stepped back, by up to 108 ms, and by up to 171 ms
  on a busy page (#1525).
- **Evidence for a criterion is measured at the parameters the criterion
  names.** A criterion that says 30 s, 1280×720, a screen recording, or ten
  repeats is asking for that measurement because the number depends on it.
  A different duration, resolution, content, clip or load is a
  *substitution*, and a substitution is stated beside the criterion it
  answers — each parameter that changed and why — never left to be inferred
  from a table whose columns happen to differ. `product-management.md`'s
  proxy criteria are the same rule from the other side: a proxy changes
  what it must and keeps every parameter it does not have to. Every number
  can be true and the evidence still answer a different question, which is
  why the honest-evidence invariant alone did not cover this. #469 is the
  worked example: #468 asked for the file-size change of a 30 s screen
  recording, the PR reported +1.7% on a 3.5 s clip with a box moving every
  frame, and the review's measurement at the criterion's own parameters
  read +164% — a trade-off that shipped described as negligible when it is
  material (#471).
- **A UI-affecting change carries rendered evidence, not only jsdom.** jsdom
  has no layout, so a component test cannot see what is mis-sized,
  mis-placed, or showing through something else. A PR that adds or changes
  visible UI — controls, dialogs, layout, CSS — reports evidence from a
  real browser. A **new** visible surface needs both: a screenshot the author
  states they inspected, *and* a geometry assertion in the e2e spec for
  anything a later change could regress. A change to an **existing** surface
  needs the geometry assertion; whether to also look is the author's call.
  The two are not substitutes, and #311 is the worked example — it produced
  both, and each caught what the other could not. With every geometry
  assertion green, a placeholder glyph still showed *through* a translucent
  waveform and an audio card read as a grey slab: nothing was mis-sized or
  mis-placed, so no bounding-box, overflow or alignment check could have
  failed, and only looking found them. Conversely, a screenshot nobody
  re-takes cannot catch what a later change breaks. Geometry assertions are
  claims a browser can measure — a bounding box lying inside its dialog, a
  label on one line (the lines its text's client rects occupy, counted as
  `expectNoWrap` in `e2e/layout.ts` does), rows still aligned, the
  page not scrolling sideways. `scrollWidth <= clientWidth` is **not** a
  wrap check: it compares boxes, and wrapped text still fits its box. On
  the guide's 27 Contents links, squeezed to 70px so that 22 wrapped, it
  failed none in Chromium, and in Firefox it failed all 27 on an unsqueezed
  layout where none wrapped (#605). **A geometry assertion is shown failing
  once before it is relied on**: mutate the CSS it guards, report that it
  fails, and restore the CSS. The comparison above guarded the guide's
  Contents and the shortcut table's combos from #478 to #601, and passed
  Chromium CI throughout on both, because nobody had seen it fail. Give a
  containment or coverage check an
  explicit tolerance and say why: an absolutely positioned `inset: 0` child
  fills the padding box, so it falls a pixel short of a bordered parent's
  border box, and the honest fix is a ratio rather than an exact match. This
  is not a call for pixel-diff snapshots, and a PR touching no visible UI is
  unaffected. Two layout defects reached the customer under green CI for
  want of this — the export modal's overflowing format note (#268, fixed in
  #270) and the cheat sheet's mid-combo wrap (#287, fixed in #289) — both
  reported by the customer with screenshots (#264, #282). **A layout
  measurement is taken on a populated project** — clips in the library, rows
  on the timeline, whatever the panel under test holds — because an empty
  panel cannot overflow. A panel's overflow is a function of its content,
  and the natural measurement (load the app, sweep the viewports) is taken
  on the one state in which no panel can. #534 and #545 are both overflows
  an empty sweep reported as zero: #526's review swept 1440 → 360 on an
  empty project and found nothing, and the next review, with three slates
  on the timeline, read every panel 109px past the column at 360px; the
  library's list at 1280×720 ends 302px inside its panel with 3 clips and
  24px past it with 14, and that one reached the customer under green CI
  (#545, five hours after the merge). `e2e/layout-width.spec.ts`'s 360px
  case (#554) and `e2e/app-fit.spec.ts` (#549) are the populated shape.
- **The user guide is user-facing documentation and is updated with the
  change, not after it.** A PR that adds, changes or removes something the
  user can see or do carries its `docs/guide/` update (see "Definition of
  Done" below); the PR template's checkbox records which applied. When the
  change alters a behaviour the guide already **states**, grep
  `docs/guide/` for the old wording — the phrase a reader would have read,
  not the feature's name — and account for every hit in the PR: changed,
  or left and why. The guide describes one behaviour from several pages by
  design (the feature's own page, the shortcuts page, the page for the
  surface it sits on), so a behaviour change always has more than one
  passage to find, and reading for them is how one gets missed. #561 is
  the worked example: it changed the undo chords to wait behind a modal
  dialog, its author found and corrected three passages saying the chords
  pause *only* inside text fields, and a fourth — `timeline.md:30`, the
  same rule in different words — was left contradicting them. The
  reviewing session ran one grep, got four hits against the PR's three,
  and aligned the fourth in a one-line commit before merging. This is the
  `git grep` the review rule asks for on widened kinds, pointed at the
  guide instead of at `src/`.
- **A PR that changes visible UI retakes Quick Start's screenshots**
  (#1243). It runs `npm run guide:screenshots` (`docs/guide/README.md`,
  "Images") on its own tree, commits each image the run reports
  `rewritten` because of this change, and checks that the image's alt
  text in `docs/guide/quick-start.md` still says what the picture shows.
  The PR body quotes the run's status line for every image: `unchanged`,
  `kept` (rasterizer noise) or `rewritten`. An image rewritten by
  something the PR did not change is left as it was and filed as a `bug`,
  unless an issue already covers it. The command took 5.5 s on #1240's
  head, and it writes nothing when the pictures are current. Without it,
  two retakes in one day each cost an issue, a PR and a review. #1217
  changed the default layout and left the pictures to #1220, done in
  #1221. #1229 added the Timeline's Split button and widened its track
  headers without running the command, so the stale
  `editor-after-import.png` surfaced only when #1238's author ran it for
  that PR's own images. It became #1239, done in #1240.
  **Before an image is called stale, rule out the machine** (#1276). The
  app's text uses `system-ui`, so containers with different fonts draw
  the same tree a few pixels apart, and the command reports that as
  `rewritten` too. So before a session files an image as stale, retakes
  one its own change does not alter, or names a commit as the cause, it
  runs the command at the commit that last wrote the image, in a
  worktree:

  ```sh
  IMG=docs/guide/images/editor-after-import.png
  C=$(git log -1 --format=%h -- "$IMG") W=$(mktemp -d)
  git worktree add -q --detach "$W" "$C" && ln -s "$PWD/node_modules" "$W/node_modules"
  (cd "$W" && npm run -s guide:screenshots | grep png)
  git worktree remove --force "$W"
  ```

  If the image reads `rewritten` at its own commit too, the difference is
  this machine's fonts, not the code. The image is neither filed nor
  retaken for it, and the PR body or the issue quotes that run. An image
  the PR's own change alters is still retaken. The check took 6.4 s, and
  the worktree leaves the checkout clean. Both of the 2026-12-21
  retrospective's stale-screenshot bugs were fonts. #1261 measured it
  before anything was retaken. #1269 did not, and #1271 merged a retake
  credited to #1262's second commit, when the image already read
  `rewritten — 2687` at the commit that wrote it.
- **A PR for a `customer-preview` issue carries the label too.** The
  label on the PR is what makes the deploy build its preview (#1087) and
  what tells the reviewer not to merge on a passing review (`review.md`,
  "Customer-preview PRs"). If the customer adds the label to an issue
  whose PR is already open, the next session that sees it adds the label
  to the PR.
- Opening the PR is the handoff: the authoring session must not review,
  approve, or merge it (`review.md`), and must not arrange to resume itself
  afterwards — no self-check-ins, PR-activity subscriptions, or other
  self-resumption (see "Handoffs" in `operating-model.md`).
- Draft PRs are permitted only to hand off genuinely unfinished work with a
  comment describing exact remaining steps.

## Definition of Done

An implementation issue is Done only when **all** of the following hold:

- acceptance criteria are satisfied — for a criterion marked
  **customer-verifiable** (see "Verifiable acceptance criteria" in
  `product-management.md`), the PR must name it as such, supply whatever
  proxy evidence is feasible, and leave verification explicitly to the
  customer; it must never be silently claimed as verified or silently
  dropped
- appropriate tests exist and pass
- for a UI-affecting change, the rendered evidence required under "Pull
  Requests" above is present and matches the change
- required CI passes
- the implementation received independent review (different session)
- blocking review feedback is resolved
- the PR is merged
- associated documentation is updated where appropriate — `docs/guide/` is
  the user-facing documentation (the bullet below says when it is not
  optional), ADRs carry decisions, and the README is the project overview:
  the experiment, the stack, how to build and test, and a link to the
  guide. The README stopped describing features in #486; a feature
  paragraph added back to it is a second description of the app that
  nothing checks, which is the drift that change removed
- for a **user-facing change** — a control, a menu item, a setting, a
  dialog, a shortcut, or a behaviour the user can observe — `docs/guide/`
  is updated **in the same PR**: the feature's page or passage for a
  change; a new page in the feature-page shape (`docs/guide/README.md`),
  plus its Feature Index entry once the index exists (#485), for an
  addition; the removal of the page or passage for a removal. The guide
  is how the customer learns what the app does (#476), and a feature PR
  that changes the UI without touching `docs/guide/` is how the guide
  drifts (#484)

"Done" never means merely "code was written."
