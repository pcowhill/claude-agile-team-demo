# 0011. Guide walkthroughs show the first step the project has not done

- Status: accepted
- Date: 2026-12-21
- Links: #1303 (this decision, the Zoom pilot), #1300 (customer feedback:
  "Show me in my project"), #1301 (the design, approved by the customer),
  #1306 and #1307 (the walkthroughs that build on it)

## Context

#1300 asks for a **Show me in my project** button on guide sections. It
starts a walkthrough on the user's own project: a bubble points at the next
control and the control glows. The customer set two requirements that a
usual product tour can't meet. The walkthrough must "accommodate for any
potential state of the project", including open panels, settings and
plugins. It must also react when the user "goes backward", for example by
closing the Inspector halfway through. On #1301 the customer also asked for
walkthroughs on nearly every guide section, sharing their common opening
steps, so that adding one costs little code and little testing.

## Decision

1. **A walkthrough is a list of steps, each with a "done when" check, and
   the bubble shows the first step that is not done** (`currentStep` in
   `src/lib/walkthrough/engine.ts`). The checks read the project (`TimelineState`,
   the library), the selection, the panel arrangement, and the page itself
   for state that only the page holds (an open menu, an expanded group).
   They run again after every change: on every render, and when a
   MutationObserver sees the page change. One rule covers every case the
   customer named. Steps already done are skipped. A step undone (closing
   the Inspector, Undo) is the first one not done again. No step has code
   for being undone.
2. **Layout is a step of its own, derived rather than written.** A step
   names the panel its control lives in. When that panel is closed, the
   step shown is "Open the X: View ▾ › X". When it is a tab behind another,
   the step is "Click the X tab". Both are read from the panel arrangement
   (`isPanelOpen`, `isPanelShowing`, ADR 0008), so every walkthrough handles
   every layout without saying so.
3. **Steps come in shared sequences.** "A clip on the timeline", "the clip
   selected with its Effects group open" and "+ Effect ▾ open" are exported
   sequences that each walkthrough reuses. A new walkthrough is its
   sequences plus the steps where it diverges. Each sequence's checks are
   unit-tested once, and a walkthrough's browser test covers its own steps.
4. **The user does every action.** The walkthrough has no dispatch. It
   reads, points and waits. What the user does is an ordinary edit, and
   starting and ending a walkthrough leaves the Undo history as it was.
5. **Settings steps finish on Next, per subject.** A field the user may
   leave as it is (a zoom's scale) is done once they press **Next**. That
   is remembered for the step's subject (the zoom's id), so a zoom undone
   and added again is walked through again.
6. **Controls are found by the app's own accessible names and data
   attributes** (`aria-label`, `data-tab`, `data-id`), not by on-screen
   positions. A bubble that cannot find its control says so
   (`data-target-found="false"`), and the browser test fails on it.
7. **No tour library, and no dimming.** The bubble and the outline are a
   small amount of the app's own code (`src/components/Walkthrough.tsx`,
   `src/lib/walkthroughPlacement.ts`). The rest of the editor stays usable,
   because some steps happen outside the outlined control. A bubble that
   has just moved lets clicks through for a moment, so that the second
   click of a double-click lands on the clip and not on the bubble that the
   first click moved under the pointer. The Chromium browser test found
   this at 360 px.

## Consequences

- Adding a walkthrough is declarative: its steps, built mostly from shared
  sequences, plus a guide heading to hang its button on. #1307 adds many
  this way.
- A check that reads the page, not only the state, has to read it after
  React commits. The component therefore re-reads the page in a layout
  effect, and records a step as shown to the user (for "Step n of m") only
  once that re-read agrees. Without the re-read, a step that a control
  completes as it mounts, such as the Inspector's Effects group opening
  with the Inspector, flashed for one frame and was counted.
- A renamed control or accessible name fails the walkthrough's browser
  test instead of silently pointing at nothing. Renaming an accessible name
  that a walkthrough uses now means updating the walkthrough too.
- **Alternatives not chosen.** A fixed tour (a next screen on each click,
  possibly from a library) can't follow an arbitrary layout or going
  backwards without special cases for each step. A walkthrough that
  performs the steps itself teaches nothing, and the customer asked for a
  guide through the concept. Both are recorded in #1301.
