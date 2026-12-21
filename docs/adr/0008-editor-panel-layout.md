# 0008. The editor is a tree of resizable panels, built in-house

- Status: accepted
- Date: 2026-12-17
- Links: #1102 (customer feedback: "GUI Overhaul: Panels"), #1103 (this
  step), #1104, #1105, #1106 (the later parts, which extend this design),
  ADR 0006 (the shell that fills the window, which this keeps and whose
  scrolling column it replaces), #128 / #667 (the preview's View ▾
  layouts, which this removes)

## Context

The customer asked for the Media library, Preview and Timeline to become
panels "similar to Premiere Pro's" (#1102). Each panel is a rectangle
that takes up the available space, with no blank space between
neighbours. The site always fits the window, with no page scroll bar. A
panel scrolls inside itself and never changes its own size. Panels
resize by dragging their borders. Each panel has a tab with a close
button. A tab can be dragged to move its panel or stack it on another,
and stacked panels switch by tab. Closed panels reopen from a View menu
in the top menu. The user guide becomes a panel. The customer also said
they will add panels and change the header later.

Until #1103 the editor was a CSS grid of bordered boxes with gaps between
them. Its rows were sized from their content (`max-content`, #576), with
a `minmax(40dvh, 1fr)` floor under the top row (#128), and the column
scrolled as a whole when a busy timeline outgrew the window (ADR 0006).
The preview's View ▾ rearranged that grid with Default, Expanded and Fit
to width (#128, #667). Every one of those mechanisms makes a panel's size
depend on its content, which is the opposite of what #1102 asks.

The work is split across four PRs (#1103 to #1106). So the model chosen
here has to carry tabs, closing, docking and stacking, and an open-ended
set of panels, without each part having to redesign it.

## Decision

**The layout is a tree.** `src/lib/panelLayout.ts` holds it as plain
data. A **split** lays its children side by side (`row`) or one above
another (`column`), and each child has a share of the split's room (the
shares sum to 1). A **panel** leaf names one panel by id. The default tree
keeps the grid's arrangement: library and preview on top (a third and
two thirds), the timeline below.

**Sizes come only from the tree.** `components/PanelLayout.tsx` renders
each split as a flex box whose children grow by their share from a zero
basis, so content never feeds back into a size. The shares are scaled by
1000 in `flex-grow`, because shares that sum to a hair under 1 would hand
out only that fraction of the free space. Each panel's own `<section>`,
the element the component already rendered, becomes the panel's scroll
container (`overflow: auto`, PanelLayout.css). The components keep their
inner flex columns: the preview stage still takes the room left under its
transport, and the library list still scrolls under its header. The page,
the shell and `main` never scroll. ADR 0006's definite-height shell and
#652's host header and footer are unchanged: the tree divides whatever
`main` is given.

**Dividers are the only resize.** A divider is `role="separator"` with
`aria-valuenow`. Dragging it moves only its two neighbours, measured from
where the drag started so rounding does not accumulate, and it stops at
`MIN_PANEL_PX` on either side. The arrow keys along its axis move it by
`PANEL_STEP_PX`, or `PANEL_LARGE_STEP_PX` with Shift. They stop
propagation, so a focused divider's arrows never reach the transport. The
tree persists per browser under one `storageName` key (#1086), validated
on load. A malformed tree, an unknown panel, or a panel twice or missing
falls back to the default.

**The preview's View ▾ layouts are removed.** Resizing the panel replaces
them, and the stage's existing "largest frame that fits" rule does the
rest. Full screen (#958) stays in View ▾. The two retired storage keys
are left unread.

**Built in-house, not with a docking library.** Libraries such as
dockview, FlexLayout and react-mosaic would bring docking and stacking
for free. They were not chosen, for these reasons:

- The model #1102 needs is small: a tree of splits and tab groups, plus
  four operations (resize, close, move, stack). Parts 2 to 4 add the
  last three as pure functions over the same tree, tested in Vitest like
  the rest of `src/lib`.
- The app has kept its runtime dependencies to a minimum. There are two
  besides React and React DOM: the MP3 encoder (ADR 0004) and the GIF
  encoder, which loads only in its plugin's chunk (ADR 0003). A docking
  library would be the largest of them and would sit in the entry bundle.
- The library would own the DOM. The repository's e2e specs locate panels
  by role and accessible name (`region` "Timeline", and so on), and
  geometry assertions measure the boxes. Keeping each component's own
  `<section>` as the panel's content keeps every one of those queries
  working.
- The look is meant to tend toward Premiere's, not toward a library's
  theme.

If parts 3 or 4 find the hand-built drag-and-dock too costly, the
reversible step is to swap the renderer for a library and keep
`panelLayout.ts`'s tree as the persisted format.

**A panel's content never remounts when the tree changes shape.** Each
panel's content is portalled into a host element made once per panel and
moved into whichever frame shows that panel. The portals sit at a fixed
place in `PanelLayout`'s React tree, so a tree of another shape moves the
panel's DOM rather than mounting a new component. Rendered straight into
the frames, a panel whose frame moved in the tree lost its state: the
timeline's expanded rows, an open menu, the preview's media. The narrow
default below is the first shape change, and closing (#1104) and docking
(#1105) will change the shape all the time.

**Adding a panel** is an id in `PANEL_IDS`, a title in `PANEL_TITLES`, a
place in the default tree, and its content in `App`'s `panels` map.
`parsePanelLayout` requires every known id to appear exactly once. So when
a later build adds a panel, an older stored tree falls back to the default
rather than losing the new panel. #1104 relaxes this once panels can be
closed.

## Consequences

- No panel can size itself, so content-driven overflow, the class of
  defect #524, #534, #545 and #576 each fixed in the grid, now scrolls
  inside the panel instead. Specs that asserted "the panel grows to
  enclose its rows" now assert "the rows are clipped to and scroll inside
  the frame" (`app-fit.spec.ts`).
- A narrow window (`NARROW_WINDOW_PX`, 700 px, the grid's old
  breakpoint) gets a stacked default instead: library, preview and
  timeline in one column, full width. At 360 px the desktop arrangement
  left the library a third of the width, and its buttons could not fit.
  The narrow default applies only while nothing is stored, and it follows
  the window across that width. Once the user moves a divider, their tree
  is kept at every width. This is the team's call. The #1102 triage
  comment had said there would be no narrow layout, and #1103 corrects
  that.
- The library list's #308 cap (`max-height: 50vh`) is gone. The panel
  bounds the list now, and the cap left the list short of a library
  panel dragged taller than half the window.
- Each panel's heading is kept for screen readers and the document
  outline, but visually hidden, because the tab names the panel.
- Supersedes ADR 0006 in one respect only: the editor column no longer
  scrolls; each panel does. The shell still fills the window.

## Addendum: closing and reopening panels (#1104)

Part 2 closes a panel from its tab's ✕ or from the header's View ▾, and
reopens it from View ▾. Three choices were made there, and later parts
build on them.

- **A closed panel is removed from the tree, and its place is recorded
  beside it.** The stored layout becomes an arrangement:
  `{ kind: 'arrangement', root, restore }`. `root` is the tree of the open
  panels, or null when every panel is closed. `restore` maps a closed
  panel to the neighbour it was closed from, named by the panels that
  neighbour holds, plus the side, the axis and its share of the split.
  The neighbour is named by its panels because a node has no identity
  that survives a reload. Reopening puts the panel back beside that
  neighbour while one holds exactly those panels. Otherwise it goes where
  the default arrangement puts it among the panels open now. The
  alternative was to keep closed leaves in the tree with zero size. That
  would leave dividers with nothing to divide, and every consumer of the
  tree would need to skip hidden leaves. #1103's bare tree is still read,
  as nothing closed.
- **A closed panel unmounts.** Its content is not portalled anywhere, so
  a closed Preview stops playing and its window-level keys stop
  listening, and a reopened panel starts afresh. Keeping it mounted in a
  detached host would have kept its state. It would also have kept a
  hidden preview playing sound and answering Space. `?` and F1, which the
  preview's key handler owned, are answered by the app while the Preview
  is closed. Previewing a library clip reopens the Preview, since that is
  where the clip shows. The playhead is the exception to starting
  afresh (#1268): it lives in the app's playhead store, which outlives
  the Preview, so the Timeline's ruler moves it while the Preview is
  closed and a reopened Preview starts at it.
- **Reset panel layout forgets the stored layout** rather than storing
  the default. The editor then behaves as a fresh profile does, and on a
  narrow window it follows the window across 700 px again. The storage
  slice every preference shares has no `removeItem`, so a reset writes
  JSON `null`, which reads back as nothing stored.

## Addendum: docking and stacking panels (#1105)

Part 3 drags a panel's tab to dock the panel beside another or stack it
with another, and stacked panels switch by tab. The choices made there:

- **A stack is a third kind of node, not a property of a leaf.**
  `{ kind: 'stack', ids, active }` holds two or more panels in tab order
  and the one showing. A stack left with one panel becomes a plain
  `panel` leaf again, so a frame with one tab is always a leaf, and the
  rest of the tree code only meets a stack where it means one. A frame,
  in the view, is a leaf or a stack. (The narrow-window default this ADR
  calls "stacked" is a column split, not a stack. The guide now says
  "one above the other" for it, so "stack" means only the tab group.)
- **Docking is one pure function, `dockPanel`.** The dragged panel leaves
  its place exactly as closing it would, then joins the target frame:
  the centre makes or extends a stack, showing the dropped panel; an edge
  splits the target in half. When the target's own split already runs
  along that axis, the panel joins that split beside it, taking half the
  target's share, rather than nesting a second split along the same axis.
  So the default's shape comes back from a stack by one drop, and
  deep chains of one-way splits do not build up.
- **The drop zone is read from the frame under the pointer**, by its box,
  not by the event's target: an edge within a quarter of the frame's
  width or height (`DOCK_EDGE_SHARE`), the nearest in a corner, and
  otherwise the centre. The highlight is the half the panel would take,
  or the whole frame for a stack. A drop that would change nothing (on
  its own lone frame, or the centre of its own stack) shows no zone.
  Escape, or a release with no zone lit, ends the drag with the layout
  unchanged. Premiere draws separate target shapes; one rule over the
  whole frame is smaller and needs no extra hit areas.
- **A stacked panel behind another stays mounted, hidden.** Its host
  element stays in the stack's body with `hidden`, so switching tabs
  keeps the timeline's rows and the preview's place, as Premiere does.
  A closed panel still unmounts (#1104). The consequence is that a
  Preview behind another panel keeps answering its keys (Space, the
  arrows), which the guide states; `isPanelOpen` stays true for it, and
  `isPanelShowing` is the test for "visible". View ▾ keeps its ✓ for
  such a panel, and choosing it brings its tab to the front rather than
  closing it, because a ✓ that closed a panel the user cannot see would
  look like nothing happened.
- **The keyboard route is a ≡ panel menu** at the right of each frame's
  tab row, built on the shared `Menu` (#412). It offers, for the panel
  showing, one "Move … next to …" submenu per other frame, each with
  Left of, Right of, Above, Below and Stack with, plus Close. Premiere
  has the same ≡ menu on its panels. A context menu on the tab was the
  alternative; it would need a second way to open it (Shift+F10) and
  would sit inside the tab list. The tab row itself is a WAI-ARIA
  `tablist`: ← / → and Home / End move between tabs, with automatic
  activation, and stop at the tab so the transport never sees them. Each
  tab's ✕ stays a separate button beside its tab, as in #1104.
- **A closed stacked panel's place is the stack.** `PanelRestore.side`
  gains `'stack'`: reopening puts the panel back as a tab, showing,
  while a frame holds exactly the panels it was stacked with; otherwise
  it goes where the default puts it, as before.

## Addendum: the default arrangement holds the two timelines and the Inspector (#1143)

The customer asked for a new default in #1135: "the Timeline and Timeline
List stacked as tabs at the bottom (with the new Timeline selected by
default), and the Inspector docked on the right".

- **The desktop default** is a row of two. On the left, the old column:
  the library and the preview side by side (a third and two thirds) over
  the bottom area (0.55 : 0.45). The bottom area is now a stack of the
  graphical Timeline (`tracks`) and the Timeline List (`timeline`), with
  the Timeline in front. On the right is the Inspector, at the full height
  of the area and a quarter of its width (about 320px in a 1280px window,
  near the 384px a panel the default does not hold opens at). The library
  is therefore narrower than before, 316px at 1280 instead of 424, and a
  library row may wrap to two lines there, as it already could on
  narrower windows.
- **The narrow default stays three rows**: the library, the preview, and
  the bottom stack, which holds the Inspector as a third tab. The
  alternative was #1143's probe, with the Inspector as a fourth row at
  `[0.2, 0.3, 0.3, 0.2]`. That left the library 114px tall at 360×640,
  which is less than one clip's row with its buttons, and narrow geometry
  tests in `button-clusters` and `import-progress` failed on it (the
  probe's table on #1143). A tab keeps the rows their pre-#1143 sizes. The cost is that
  on a phone the Inspector and the Timeline take turns, so selecting a
  block and reading its settings means switching tabs. Opening the
  Inspector on an element (a double-click on a block, or **Properties** in
  a row's ⋯ menu, #1140) does that switch.
- **A tab brought to the front does not pin the default.** Before this
  change, any change to the shown arrangement stored it, and from then on
  the stored tree was used at every width. With the List a hidden tab,
  choosing it is likely one of a new user's first actions. It would have
  fixed the desktop arrangement on a phone-width window and stopped the
  default following the window across 700px. So while nothing is stored,
  a change that only moves which tab is in front (`onlyFrontTabsDiffer`)
  stores a *tab choice*, `{ kind: 'tabs', front: [...] }`, under the
  layout's key (`layoutChangeToStore`, #1215). It is applied to whichever
  default shows (`withFrontTabs`): each stack shows the first chosen tab
  it holds. It shares the key so that a stored arrangement replaces it and
  Reset panel layout's `null` forgets it, with nothing else to clear. This
  is the same reasoning as the guide's derived opening (#1106).
- **`openPanel` tries each place in turn**: the default's place, the home
  stack, the default's side anchored on everything, then beside
  everything (#1215). With a tab in the default, its place can name a
  neighbour the user has stacked elsewhere, and a tab cannot go into a
  split. The old fall-through to the bare panel replaced the whole layout
  with the one panel (#1143's probe).
- **#1103's bare tree is checked against a fixed list**
  (`BARE_TREE_PANELS`: library, preview, Timeline List). Before, it was
  read from `defaultPanelLayout()`, which this change made a different
  set.
- **Stored layouts are kept.** A browser that stored a layout before this
  change keeps it. A Timeline or Inspector opened there goes where the new
  default puts it: the Timeline in front of the List, and the Inspector on
  the right at a quarter of the width, or beside the List on a narrow
  window.

## Addendum: workspaces (#1143)

The customer asked for workspaces in #1135: "some workspace presets that
organize the available panels based on how someone intends to use the
application", with Recording, Basic Editing and Advanced Editing as
examples, and "The presets should just be convenient starting points, and
users should still be able to customize their layout however they want."

- **Presets are data** (`WORKSPACES` in `panelLayout.ts`, beside
  `defaultPanelLayout`). Each is an id, a label, and two trees: one for a
  desktop-width window and one for a narrow window. Adding a workspace is
  one entry. They hold neither the guide, which the URL hash opens, nor
  any panel twice. A unit test checks both, and that each tree parses back
  from storage as `parsePanelArrangement` reads it.
- **The three presets**, the team's proposal from the issue:
  - **Recording**: the library beside a large preview (0.3 : 0.7) over a
    short Timeline List (0.75 : 0.25). There is no Inspector or graphical
    Timeline. Recording starts in the library, and the List shows the take
    land.
  - **Basic Editing**: the default's top row over the Timeline List in
    front of the graphical Timeline. There is no Inspector, since a List
    row holds its own settings.
  - **Advanced Editing**: the default with the bottom stack at 0.6 of the
    editor column's height, against 0.45.

  Narrow windows get one full-width column for each. In Advanced Editing
  the Inspector is a third tab of the bottom stack there, as in the narrow
  default.
- **Choosing one stores it** (`workspaceArrangement`, then
  `storePanelArrangement`) as an arrangement with nothing to restore. So
  from then on it is like any arrangement the user made: used at every
  width, changed by dragging, remembered per browser. A panel it leaves
  out reopens where the default puts it. An open guide stays open.
  Choosing one is not a project edit, so it is not on the undo history.
  Reset panel layout returns to the default as before.
- **No "current workspace" is remembered.** The stored arrangement is the
  only state. A workspace is a way to reach an arrangement, not a mode the
  editor is in, so View ▾ shows no checkmark against one. That matches
  "convenient starting points": after the first divider moves, the layout
  is no longer the preset, and a checkmark would be wrong.
