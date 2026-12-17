# Panels

The editor is three **panels** side by side and one above the other, like a desktop video editor's: the [Media library](media-library.md) at the top left, the [Preview](preview-and-playback.md) at the top right, and the [Timeline](timeline.md) along the bottom. This page covers [the panels and their tabs](#the-panels-and-their-tabs), [resizing a panel](#resizing-a-panel), [closing and reopening a panel](#closing-and-reopening-a-panel), [Reset panel layout](#reset-panel-layout) and [scrolling inside a panel](#scrolling-inside-a-panel).

## The panels and their tabs

**Where to find it.** The whole area under the page header.

**What it does.** Divides the window between the panels, with nothing between them but the thin dividers that resize them. Each panel has a **tab** at its top that names it, with a **✕** that [closes the panel](#closing-and-reopening-a-panel).

**Details.** The editor always fits the browser window: the page itself never scrolls, at any window size. The panels share out the room under the header, and when the window changes size they keep their proportions. Below the header, a panel is never made bigger or smaller by what it holds — importing clips, adding rows to the timeline or previewing a library clip leaves every panel exactly where it was. On a narrow window, {{NARROW_WINDOW_PX}} px wide or less (a phone's, for example), the three panels stack one above the other instead, full width — the Media library, then the Preview, then the Timeline — and their contents scroll inside them. The editor follows the window across that width while you have not resized anything; once you move a divider, your sizes are kept at every window width.

**Related.** [Resizing a panel](#resizing-a-panel) · [Closing and reopening a panel](#closing-and-reopening-a-panel) · [Scrolling inside a panel](#scrolling-inside-a-panel)

## Resizing a panel

**Where to find it.** The dividers between the panels: one between the Media library and the Preview, and one between those two and the Timeline. When the panels are stacked on a narrow window, the dividers run across it, one under the Media library and one under the Preview.

**What it does.** Drag a divider to move it: the panels either side of it grow and shrink by the distance you drag, and no other panel changes. This is also how the preview's picture gets bigger. Widen or heighten the Preview panel, and the picture grows to the largest frame of the output frame's shape that fits.

**Details.** The divider highlights when the pointer is over it. A divider stops when a panel either side of it would become smaller than {{MIN_PANEL_PX}} px, so a panel can never be dragged away to nothing. The sizes are remembered in this browser across page loads, as a view preference: they are never part of a project file or the autosave, and resizing is not an edit that [Undo](undo-redo.md) takes back. A divider can be moved without a pointer too. Tab to it, then press the arrow keys along its direction: **←** / **→** for a divider between panels side by side, like the one between the Media library and the Preview, and **↑** / **↓** for one between panels one above the other, like the one above the Timeline. Each press moves it {{PANEL_STEP_PX}} px, and {{PANEL_LARGE_STEP_PX}} px with **Shift**. While a divider has the focus, the arrow keys move only the divider and do not move the playhead.

**Related.** [The stage and the View ▾ menu](preview-and-playback.md#the-stage-and-the-view-menu) · [What is saved where](concepts.md#what-is-saved-where)

**Shortcuts.** ← / → or ↑ / ↓ on a focused divider ({{PANEL_STEP_PX}} px) · Shift with them ({{PANEL_LARGE_STEP_PX}} px).

## Closing and reopening a panel

**Where to find it.** The **✕** on a panel's tab closes it. **View ▾** in the page header, between File ▾ and Help ▾, lists every panel — Media library, Preview and Timeline — with a ✓ beside each one that is open.

**What it does.** Closing a panel takes it out of the window, and the panels beside it grow to fill its room, so the panels left still fill the window edge to edge. In View ▾, choose a panel without a ✓ to open it again, or one with a ✓ to close it, as its ✕ does. A reopened panel goes back where it was closed, beside the same neighbour and at the same size. If that neighbour has been closed since, it goes where the panels start out instead. You can close every panel: the window then says so, and View ▾ opens one again.

**Details.** Closing a panel changes only the layout. The project, the timeline and the [undo history](undo-redo.md) are untouched, and closing or opening a panel is not something Undo takes back. Which panels are open is remembered in this browser across page loads, with their sizes. A closed panel keeps nothing of how you left it: a reopened Timeline shows every row expanded again, including any you had collapsed, and its sections unfolded.

Closing the **Preview** stops playback, and with it the preview's keys: **Space**, the arrow keys, **Home** / **End**, **I** / **O**, **M**, **Q** / **W**, **X**, **R** and **F** do nothing while it is closed, because there is no preview for them to act on. **?** and **F1** still open the cheat sheet and this guide. Reopened, the Preview shows the sequence from its start; your [export marks](preview-and-playback.md#export-marks) are kept. Previewing a clip from the library — its **▶**, or **Preview** in its ⋯ menu — opens a closed Preview panel again to show it.

**Related.** [Reset panel layout](#reset-panel-layout) · [Keyboard shortcuts](keyboard-shortcuts.md#when-the-shortcuts-pause)

## Reset panel layout

**Where to find it.** **View ▾** › **Reset panel layout**.

**What it does.** Puts every panel back where it starts, at its starting size, and opens any that are closed. It is how to get back to the usual layout from any arrangement.

**Details.** After a reset the editor is as it is on a browser that has never opened it: on a narrow window the panels stack, and the layout follows the window across {{NARROW_WINDOW_PX}} px again until you move a divider. A reset changes nothing in the project.

**Related.** [Closing and reopening a panel](#closing-and-reopening-a-panel) · [Resizing a panel](#resizing-a-panel)

## Scrolling inside a panel

**Where to find it.** Any panel whose contents are taller or wider than the panel.

**What it does.** The panel gets its own scroll bar, and scrolling it moves only that panel's contents. A long timeline scrolls inside the Timeline panel, and the header and the other panels stay where they are.

**Details.** The Media library's list of clips has its own scrolling as well, inside the library panel, so its buttons and View ▾ stay at the top while the clips scroll; see [When the list grows](media-library.md#when-the-list-grows). A menu opened inside a panel closes if that panel scrolls under it.

**Related.** [The panels and their tabs](#the-panels-and-their-tabs)
