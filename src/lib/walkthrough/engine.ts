import type { GuideLinkTarget } from '../guide/document'
import type { MediaKind } from '../mediaLibrary'
import { PANEL_TITLES } from '../panelLayout'
import type { PanelId } from '../panelLayout'
import type { Selection, Selections } from '../selection'
import type { TimelineState } from '../timeline'

/**
 * Guide walkthroughs (#1303, the design approved in #1301 for the customer's
 * #1300): **Show me in my project** on a guide section starts a walkthrough
 * on the user's own project. A bubble points at the next control and says
 * what to do; the user does it; the walkthrough moves on.
 *
 * A walkthrough is not a script. It is a list of steps, each with a
 * **done when** check on the project and the editor as they stand now, and
 * the bubble always shows **the first step that is not done**
 * (`currentStep`). That one rule is what makes it follow the user: a step
 * already done is skipped, and undoing one (closing the Inspector, Undo)
 * brings it back, with no code for going backwards.
 *
 * A step may name the **panel** its control lives in. When that panel is
 * closed, or a tab behind another, a layout step is put in front of it
 * ("Open the Inspector: View ▾ › Inspector", "Click the Inspector tab"),
 * read from the panel arrangement rather than guessed.
 *
 * Steps come in **shared sequences** (the customer's point on #1301): the
 * opening "a clip on the timeline", "the clip selected", "+ Effect ▾ open"
 * run the same for every effect, so a walkthrough is its sequences plus the
 * steps where it diverges, and each sequence is tested once.
 *
 * This directory (#1345): this file is the engine; `sequences.ts` holds the
 * shared sequences and the controls they point at; and each guide page that
 * has walkthroughs has a file of its own (`editingVideo.ts` for
 * `editing-video.md`), which `index.ts` collects. A new walkthrough on a page
 * goes in that page's file and its list, and touches no other file here
 * unless it needs a new shared sequence.
 *
 * The walkthrough never edits. Nothing here dispatches: the checks read
 * state, and the user does every action, so an edit made during one is an
 * ordinary edit that Undo takes back.
 */

/**
 * What a step's control is: the first element matching `selector`, or,
 * with `text`, the first whose text is `text` (a menu item has no label of
 * its own). Selectors use the app's own accessible names and data
 * attributes, so a renamed control fails the walkthrough's browser test.
 */
export interface WalkthroughTarget {
  selector: string
  text?: string
  /**
   * The other controls the step's text names (#1375), such as a crop's
   * **right**, **top** and **bottom** after its **left**. The outline, the
   * bubble and the scroll into view take the box around all of them that
   * are in the page. The first control alone decides whether the target is
   * there, since some of the others come and go with a setting.
   */
  also?: readonly WalkthroughTarget[]
}

/** A target on the controls `first` and `others` name, which one step asks the user to set (#1375). */
export const allOf = (first: WalkthroughTarget, others: readonly WalkthroughTarget[]): WalkthroughTarget =>
  others.length === 0 ? first : { ...first, also: others }

/** The element a target names, or null: the first match, by text when it gives one. */
export function findTarget(target: WalkthroughTarget, root: ParentNode = document): HTMLElement | null {
  const matches = Array.from(root.querySelectorAll<HTMLElement>(target.selector))
  if (target.text === undefined) return matches[0] ?? null
  return (
    matches.find((element) => {
      // A menu item's name is its label; its shortcut sits beside it.
      const label = element.querySelector('.menu-item-label') ?? element
      return label.textContent?.trim() === target.text
    }) ?? null
  )
}

/**
 * What the app wraps a field in, from the outside in: its label and all that
 * goes with it, its number and slider, its number and unit (`Timeline.tsx`),
 * or a checkbox's label.
 */
const FIELD_WRAPPERS = ['.timeline-labelled', '.timeline-field', '.timeline-unit-box', 'label']

/** A control with its label, unit and slider, as far as the app wraps them together. */
function wholeField(control: HTMLElement): HTMLElement {
  for (const wrapper of FIELD_WRAPPERS) {
    const found = control.closest<HTMLElement>(wrapper)
    if (found !== null) return found
  }
  return control
}

/**
 * Every element a target names: its own first, then those `also` finds.
 * None without its own. When there are several, each is the whole field, so
 * the box around them all does not cut through their labels (#1375).
 */
export function findTargets(target: WalkthroughTarget, root: ParentNode = document): HTMLElement[] {
  const first = findTarget(target, root)
  if (first === null) return []
  const others = (target.also ?? []).flatMap((other) => findTarget(other, root) ?? [])
  return others.length === 0 ? [first] : [first, ...others].map(wholeField)
}

/** What the steps read: the project, the panels, and the page. */
export interface WalkthroughWorld {
  timeline: TimelineState
  /**
   * `fileName` is there once the clip was renamed in the library, and
   * `extractedFrom` when Extract audio made it (`LibraryClip`). Every clip
   * has an `id` in the app; a test's world may leave it out.
   */
  library: readonly { kind: MediaKind; name: string; id?: string; fileName?: string; extractedFrom?: string }[]
  /** The selection's anchor, or null. */
  selection: Selection | null
  /** Every selected element, the anchor last (#1307, batch 21). */
  selections: Selections
  panelOpen: (id: PanelId) => boolean
  panelShowing: (id: PanelId) => boolean
  /** Whether a target is in the page now: an open menu, an expanded group. */
  present: (target: WalkthroughTarget) => boolean
  /** The settings steps the user moved past with **Next**, by `acknowledgedKey`. */
  acknowledged: ReadonlySet<string>
  /** What the steps shown so far in this run asked to have remembered (`WalkthroughStep.remember`). */
  remembered: ReadonlySet<string>
  /** Whether the plugin with this catalog id is on (#1306: the opening offers Sample media's clips). */
  pluginOn: (id: string) => boolean
  /** The playhead, in seconds of the sequence (#1307: the Playhead sequence reads it). */
  playhead: number
}

export interface WalkthroughStep {
  /** Unique within its walkthrough. */
  id: string
  /** What to do, with `**bold**` for the names of controls. */
  text: string
  /** The panel the control lives in, when it lives in one. */
  panel?: PanelId
  /** The control to point at, or null when there is nothing to point at. */
  target: (world: WalkthroughWorld) => WalkthroughTarget | null
  /** Whether the step is done, read afresh after every change. */
  done: (world: WalkthroughWorld) => boolean
  /**
   * A settings step: the user may change the field or leave it, so it is
   * done once they press **Next** (`acknowledged`) and `done` holds.
   */
  next?: boolean
  /**
   * What a settings step is about, such as the zoom's id: **Next** is
   * remembered for that subject only, so a zoom undone and added again is
   * walked through afresh, while closing and reopening a group is not.
   */
  subject?: (world: WalkthroughWorld) => string | null
  /**
   * What to remember while the step shows, such as the ids of what it asks
   * the user to remove (#1307, batch 20): once removed, nothing in the
   * project says that it was there. They join `remembered` until the
   * walkthrough ends.
   */
  remember?: (world: WalkthroughWorld) => readonly string[]
}

/** The key **Next** records a settings step under: the step and its subject. */
export function acknowledgedKey(step: WalkthroughStep, world: WalkthroughWorld): string {
  return `${step.id}@${step.subject?.(world) ?? ''}`
}

/** Whether a step is done: its check, and for a settings step, **Next** on its subject. */
export function isStepDone(step: WalkthroughStep, world: WalkthroughWorld): boolean {
  if (!step.done(world)) return false
  return step.next !== true || world.acknowledged.has(acknowledgedKey(step, world))
}

export interface Walkthrough {
  id: string
  /** Its name in the bubble's heading: "Show me: Zoom". */
  title: string
  /** The guide section whose **Show me in my project** starts it. */
  guide: GuideLinkTarget
  steps: readonly WalkthroughStep[]
  /** The last bubble's sentence, once every step is done. */
  finish: string
}

/** The step the bubble shows: one of the walkthrough's, a layout step, or the finish. */
export type CurrentStep =
  | { kind: 'step'; step: WalkthroughStep }
  | { kind: 'layout'; step: WalkthroughStep; panel: PanelId }
  | { kind: 'finish' }

/** The header's View ▾, where every panel is opened. */
export const VIEW_MENU_TARGET: WalkthroughTarget = { selector: '.project-view-menu > .menu-trigger' }

/** A panel's tab (#1105): the button that brings it to the front of its stack. */
export const panelTabTarget = (panel: PanelId): WalkthroughTarget => ({
  selector: `.panel-tab-label[data-tab="${panel}"]`,
})

/**
 * The step to put in front of `step` when its panel cannot be seen: open
 * it from View ▾ when it is closed, or click its tab when it is stacked
 * behind another. Null when the panel shows, or the step names none.
 */
export function layoutStepFor(step: WalkthroughStep, world: WalkthroughWorld): WalkthroughStep | null {
  const panel = step.panel
  if (panel === undefined || world.panelShowing(panel)) return null
  const title = PANEL_TITLES[panel]
  if (!world.panelOpen(panel)) {
    return {
      id: `open-panel:${panel}`,
      text: `Open the **${title}**: **View ▾** › **${title}**.`,
      target: () => VIEW_MENU_TARGET,
      done: (next) => next.panelOpen(panel),
    }
  }
  return {
    id: `show-panel:${panel}`,
    text: `Click the **${title}** tab to bring it to the front.`,
    target: () => panelTabTarget(panel),
    done: (next) => next.panelShowing(panel),
  }
}

/**
 * The step the bubble shows (#1301's rule): the first step that is not
 * done, behind its layout step when its panel cannot be seen, or the
 * finish when every step is done.
 */
export function currentStep(walkthrough: Walkthrough, world: WalkthroughWorld): CurrentStep {
  for (const step of walkthrough.steps) {
    if (isStepDone(step, world)) continue
    const layout = layoutStepFor(step, world)
    if (layout !== null) return { kind: 'layout', step: layout, panel: step.panel as PanelId }
    return { kind: 'step', step }
  }
  return { kind: 'finish' }
}

/**
 * The bubble's "Step n of m" (#1301): the steps still to do, plus those
 * the user has already been shown in this run. A step found done before
 * it was ever shown is skipped and not counted, so the count goes down as
 * steps are skipped. Each step is counted once, however often it is
 * undone and done again, since the count is a filter over the
 * walkthrough's own steps.
 *
 * A layout step on screen counts as a step of its own (#1312, the
 * customer's note on #1310): it takes the number of the step it stands in
 * front of, which moves up by one, and the total grows by one. Closing the
 * Inspector at "Step 1 of 6" reads "Step 1 of 7" for "Open the Inspector".
 * Only the layout step on screen is counted, so once the panel shows again
 * it drops out of the total, back to "Step 1 of 6": a panel opened and
 * closed again and again never makes the total grow beyond one.
 */
export function stepCount(
  walkthrough: Walkthrough,
  world: WalkthroughWorld,
  current: CurrentStep,
  shown: ReadonlySet<string>,
): { index: number; total: number } {
  const counted = walkthrough.steps.filter((step) => shown.has(step.id) || !isStepDone(step, world))
  if (current.kind === 'finish') return { index: counted.length, total: counted.length }
  if (current.kind === 'layout') {
    // It stands in front of the first step not done.
    const at = counted.findIndex((step) => !isStepDone(step, world))
    return { index: at < 0 ? 1 : at + 1, total: counted.length + 1 }
  }
  const at = counted.findIndex((step) => step.id === current.step.id)
  return { index: at < 0 ? 1 : at + 1, total: counted.length }
}
