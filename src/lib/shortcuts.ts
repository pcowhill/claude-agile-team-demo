import { PANEL_LARGE_STEP_PX, PANEL_STEP_PX } from './panelLayout'

/**
 * Every keyboard shortcut the app answers to, in one place (#203, #482):
 * the transport keys the cheat sheet is opened by, the #189 undo/redo
 * chords the App-level handler owns, and the help keys (#478). Both the
 * `?` cheat sheet (`ShortcutHelpDialog`) and the user guide's Keyboard
 * shortcuts page render this table, so the two can never disagree — the
 * design's §6 "generated from the same table" guarantee (#477). Update it
 * when a shortcut is added or changed.
 *
 * A function of the step sizes rather than a constant, because those are
 * settings (#286) and a sheet that still said "0.1 s" after the user chose
 * 0.25 s would be documentation that lies. `keys` lists alternative combos:
 * each renders as its own <kbd> on its own line, so a combo never wraps
 * mid-combo (#287).
 */
export interface Shortcut {
  /** Alternative key combos, each shown on its own line. */
  keys: readonly string[]
  /** What the keys do, as a short sentence without a full stop. */
  does: string
  /**
   * Where the keys work, when not everywhere: "In the shape editor" (#686)
   * for keys that act only while that editor's picture has the focus.
   * Absent for the app-wide keys. The sheet and the guide's table both
   * show each scope as its own heading after the app-wide rows.
   */
  scope?: string
}

/** The shape editor's own keys (#686): they act on its selection. */
export const SHAPE_EDITOR_SCOPE = 'In the shape editor'

/**
 * The Trim window's own keys (#707). The window is a modal dialog, so the
 * app-wide rows above are inert while it is open, and the same keys do
 * these instead.
 */
export const TRIM_WINDOW_SCOPE = 'In the Trim window'

/**
 * The Split window's own keys (#825): a modal dialog too, so the app-wide
 * rows are inert while it is open. The arrows move the split point wherever
 * the focus is in the window, but a field being typed in.
 */
export const SPLIT_WINDOW_SCOPE = 'In the Split window'

/**
 * The Cut window's own keys (#827): a modal dialog as well. Its clamps take
 * the arrows only while focused, as the Trim window's do.
 */
export const CUT_WINDOW_SCOPE = 'In the Cut window'

/**
 * A focused panel divider's keys (#1103): the arrows move it, so a panel
 * can be resized without a pointer. They are the arrows along the divider's
 * axis — ← / → for one between side-by-side panels, ↑ / ↓ for one between
 * stacked panels — and they do not reach the transport while the divider
 * has the focus.
 */
export const PANEL_DIVIDER_SCOPE = 'On a focused panel divider'

/**
 * A focused panel tab's keys (#1105): the WAI-ARIA tabs pattern, so the
 * panels stacked in one area switch without a pointer. Like a divider's,
 * the arrows do not reach the transport while a tab has the focus. Escape
 * during a tab drag cancels the drag; it is not listed, being a pointer
 * gesture's key rather than a shortcut.
 */
export const PANEL_TAB_SCOPE = 'On a focused panel tab'

/**
 * The two timeline views' own key (#1139): Escape, with the focus in the
 * graphical Timeline or the Timeline List, clears the selection they share.
 * A field, a menu or a dialog inside them keeps its own Escape.
 */
export const TIMELINE_SELECTION_SCOPE = 'In the Timeline or the Timeline List'

/**
 * The graphical Timeline panel's own keys (#1145, step 3): Delete or
 * Backspace, with the focus anywhere in the panel, removes every selected
 * element as one edit. Not in the Timeline List, whose panel the Inspector
 * shares, so a Backspace there can never remove what is being edited.
 */
export const TIMELINE_PANEL_SCOPE = 'In the Timeline'

/**
 * A focused Timeline block's keys (#1140): the keyboard route to a block,
 * and to its Properties. Each lane of the graphical Timeline is one Tab
 * stop; the arrows move along it. Like a panel tab's, these keys do not
 * reach the transport while a block has the focus. Focus alone does not
 * select: Space does, as a click does, and Enter opens the Inspector, as a
 * double-click does.
 */
export const TIMELINE_BLOCK_SCOPE = 'On a focused Timeline block'

/**
 * Keys while a Timeline block is being dragged (#1141): Escape ends the drag
 * with nothing changed, and does nothing else; Alt held suspends snapping
 * (part 2), the bypass the seek bar's and the visual editors' snapping use.
 */
export const TIMELINE_DRAG_SCOPE = 'While dragging a Timeline block'
/**
 * A guide walkthrough's bubble (#1303): Escape ends the walkthrough only
 * while the focus is in the bubble, so every other Escape above keeps its
 * meaning while one runs (#1301).
 */
export const WALKTHROUGH_SCOPE = 'In a walkthrough bubble'

/** How far an arrow on a walkthrough bubble's ⠿ handle moves the bubble (#1314), and with Shift. */
export const WALKTHROUGH_NUDGE_PX = 20
export const WALKTHROUGH_LARGE_NUDGE_PX = 100

export const shortcutsFor = (stepSeconds: number, largeStepSeconds: number): readonly Shortcut[] => [
  { keys: ['Space'], does: 'Play / pause the preview' },
  { keys: ['← / →'], does: `Step the playhead ${stepSeconds} s back / forward` },
  { keys: ['Shift + ← / →'], does: `Step the playhead ${largeStepSeconds} s back / forward` },
  { keys: ['Home / End'], does: 'Jump to the sequence start / end' },
  { keys: ['↑ / ↓'], does: 'Jump to the previous / next cut or transition edge' },
  { keys: ['I / O'], does: 'Mark the export range in / out at the playhead' },
  { keys: ['M'], does: 'Add a chapter marker at the playhead' },
  { keys: ['Q / W'], does: 'Trim the clip under the playhead to start / end there' },
  { keys: ['S'], does: 'Split the selected element, or the clip under the playhead, at the playhead' },
  { keys: ['X'], does: 'Cut the marked range out of the sequence' },
  { keys: ['F'], does: 'Show the preview full screen / leave full screen' },
  { keys: ['R'], does: 'Step the review speed: 0.5× · 1× · 1.5× · 2×' },
  { keys: ['Esc'], does: 'Leave the source preview, back to the sequence' },
  { keys: ['Ctrl/Cmd + Z'], does: 'Undo the last timeline edit' },
  { keys: ['Ctrl/Cmd + Shift + Z', 'Ctrl/Cmd + Y'], does: 'Redo' },
  { keys: ['F1'], does: 'Open the user guide' },
  { keys: ['?'], does: 'Show the keyboard shortcuts cheat sheet' },
  { keys: ['Delete', 'Backspace'], does: 'Remove the selected shapes', scope: SHAPE_EDITOR_SCOPE },
  {
    keys: ['Ctrl/Cmd + D'],
    does: 'Duplicate the selected shapes, slightly offset',
    scope: SHAPE_EDITOR_SCOPE,
  },
  { keys: ['Space'], does: 'Play / pause Play trim', scope: TRIM_WINDOW_SCOPE },
  { keys: ['I / O'], does: 'Set the In / Out clamp at the playhead', scope: TRIM_WINDOW_SCOPE },
  {
    keys: ['← / →'],
    does: `Move the focused clamp ${stepSeconds} s back / forward`,
    scope: TRIM_WINDOW_SCOPE,
  },
  {
    keys: ['Shift + ← / →'],
    does: `Move the focused clamp ${largeStepSeconds} s back / forward`,
    scope: TRIM_WINDOW_SCOPE,
  },
  { keys: ['Esc'], does: 'Close the window without applying', scope: TRIM_WINDOW_SCOPE },
  { keys: ['Space'], does: 'Play on from the split point / pause', scope: SPLIT_WINDOW_SCOPE },
  {
    keys: ['← / →'],
    does: `Move the split point ${stepSeconds} s back / forward`,
    scope: SPLIT_WINDOW_SCOPE,
  },
  {
    keys: ['Shift + ← / →'],
    does: `Move the split point ${largeStepSeconds} s back / forward`,
    scope: SPLIT_WINDOW_SCOPE,
  },
  { keys: ['Esc'], does: 'Close the window without splitting', scope: SPLIT_WINDOW_SCOPE },
  { keys: ['Space'], does: 'Play / pause Play cut', scope: CUT_WINDOW_SCOPE },
  {
    keys: ['← / →'],
    does: `Move the focused clamp ${stepSeconds} s back / forward`,
    scope: CUT_WINDOW_SCOPE,
  },
  {
    keys: ['Shift + ← / →'],
    does: `Move the focused clamp ${largeStepSeconds} s back / forward`,
    scope: CUT_WINDOW_SCOPE,
  },
  { keys: ['Home / End'], does: 'Move the focused clamp to In / Out', scope: CUT_WINDOW_SCOPE },
  { keys: ['Esc'], does: 'Close the window without cutting', scope: CUT_WINDOW_SCOPE },
  {
    keys: ['← / →', '↑ / ↓'],
    does: `Move the divider ${PANEL_STEP_PX} px, resizing the panels either side`,
    scope: PANEL_DIVIDER_SCOPE,
  },
  {
    keys: ['Shift + ← / →', 'Shift + ↑ / ↓'],
    does: `Move the divider ${PANEL_LARGE_STEP_PX} px`,
    scope: PANEL_DIVIDER_SCOPE,
  },
  { keys: ['← / →'], does: 'Show the previous / next panel stacked in the same area', scope: PANEL_TAB_SCOPE },
  { keys: ['Home / End'], does: 'Show the first / last panel stacked in the same area', scope: PANEL_TAB_SCOPE },
  { keys: ['Esc'], does: 'Clear the selection', scope: TIMELINE_SELECTION_SCOPE },
  { keys: ['Delete', 'Backspace'], does: 'Remove the selected elements', scope: TIMELINE_PANEL_SCOPE },
  { keys: ['← / →'], does: 'Move to the previous / next block in the lane', scope: TIMELINE_BLOCK_SCOPE },
  { keys: ['Home / End'], does: 'Move to the first / last block in the lane', scope: TIMELINE_BLOCK_SCOPE },
  { keys: ['Space'], does: 'Select the block', scope: TIMELINE_BLOCK_SCOPE },
  { keys: ['Enter'], does: 'Select the block and open the Inspector on it', scope: TIMELINE_BLOCK_SCOPE },
  { keys: ['Esc'], does: 'Cancel the drag, leaving the block where it was', scope: TIMELINE_DRAG_SCOPE },
  { keys: ['Esc'], does: 'End the walkthrough', scope: WALKTHROUGH_SCOPE },
  {
    keys: ['← / →', '↑ / ↓'],
    does: `Move the bubble ${WALKTHROUGH_NUDGE_PX} px, while its ⠿ handle has the focus`,
    scope: WALKTHROUGH_SCOPE,
  },
  { keys: ['Shift + ← / →', 'Shift + ↑ / ↓'], does: `Move the bubble ${WALKTHROUGH_LARGE_NUDGE_PX} px`, scope: WALKTHROUGH_SCOPE },
  { keys: ['Alt'], does: 'Hold to place the block freely, without snapping', scope: TIMELINE_DRAG_SCOPE },
]

/**
 * The table cut into its sections (#686): the app-wide keys first, under
 * no heading, then each scope's keys under its own, in the order the
 * scopes first appear.
 */
export function shortcutSections(
  shortcuts: readonly Shortcut[],
): { scope: string | undefined; rows: Shortcut[] }[] {
  const sections: { scope: string | undefined; rows: Shortcut[] }[] = []
  for (const shortcut of shortcuts) {
    let section = sections.find((each) => each.scope === shortcut.scope)
    if (section === undefined) {
      section = { scope: shortcut.scope, rows: [] }
      if (shortcut.scope === undefined) sections.unshift(section)
      else sections.push(section)
    }
    section.rows.push(shortcut)
  }
  return sections
}
