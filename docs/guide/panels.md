# Panels

The editor is made of **panels** side by side and one above the other, like a desktop video editor's. In a new browser they start like this: the [Media library](media-library.md) at the top left and the [Preview](preview-and-playback.md) at the top right; along the bottom, the graphical [Timeline](graphical-timeline.md) and the [Timeline List](timeline.md) [stacked](#stacking-panels) as two tabs, with the Timeline in front; and the [Inspector](inspector.md), the selected element's settings, down the right edge of the window at its full height. Click a tab to bring that panel to the front. You can move the panels anywhere in the window and stack them in one area. This guide is a panel too, [the User Guide panel](#the-user-guide-panel), which opens when you ask for it. This page covers [the panels and their tabs](#the-panels-and-their-tabs), [the User Guide panel](#the-user-guide-panel), [walkthroughs: Show me in my project](#walkthroughs-show-me-in-my-project), [resizing a panel](#resizing-a-panel), [moving a panel](#moving-a-panel), [moving a panel to an edge of the window](#moving-a-panel-to-an-edge-of-the-window), [stacking panels](#stacking-panels), [closing and reopening a panel](#closing-and-reopening-a-panel), [workspaces](#workspaces), [Reset panel layout](#reset-panel-layout) and [scrolling inside a panel](#scrolling-inside-a-panel).

## The panels and their tabs

**Where to find it.** The whole area under the page header.

**What it does.** Divides the window between the panels, with nothing between them but the thin dividers that resize them. Each panel has a **tab** at its top that names it, with a **✕** that [closes the panel](#closing-and-reopening-a-panel). Drag the tab to [move the panel](#moving-a-panel) or [stack it with another](#stacking-panels). At the right end of the row of tabs, **≡** opens the panel menu, which moves, stacks and closes the panel without a pointer.

**Details.** The editor always fits the browser window: the page itself never scrolls, at any window size. The panels share out the room under the header, and when the window changes size they keep their proportions. Below the header, a panel is never made bigger or smaller by what it holds — importing clips, adding rows to the timeline or previewing a library clip leaves every panel exactly where it was. On a narrow window, {{NARROW_WINDOW_PX}} px wide or less (a phone's, for example), the panels start one above the other instead, full width — the Media library, then the Preview, then the Timeline, the Timeline List and the Inspector as three tabs of one panel — and their contents scroll inside them. The editor follows the window across that width while you have not resized or moved anything; once you move a divider or a panel, your arrangement is kept at every window width. Clicking a tab to bring it to the front does not count as a change: the editor still follows the window, with the tab you chose in front at either width.

**Related.** [Resizing a panel](#resizing-a-panel) · [Moving a panel](#moving-a-panel) · [Stacking panels](#stacking-panels) · [Closing and reopening a panel](#closing-and-reopening-a-panel) · [Scrolling inside a panel](#scrolling-inside-a-panel)

## The User Guide panel

**Where to find it.** **Help ▾** › **User Guide…**, or press **F1** anywhere outside a text field. **View ▾** lists it too, as **User Guide**, and a link to a page of the guide opens it there.

**What it does.** Opens this guide as a panel of its own, beside the others, so you can read about a control while you use it. The first time, it opens on the right of the window, about {{GUIDE_PANEL_WIDTH_PX}} px wide (never less than a fifth of the window or more than half), and the other panels make room for it. On a narrow window, {{NARROW_WINDOW_PX}} px wide or less, it opens along the bottom instead, at the full width and half the height. It has a tab like any other panel. Drag the tab to move the guide or [stack it with another panel](#stacking-panels), drag a divider beside it to resize it, and press its tab's **✕** to close it. Its search field stays at the top of the panel however far you scroll.

**Details.** Opening the guide while it is stacked behind another panel brings its tab to the front. Closed and opened again, it shows the page you were last reading, or the Quick Start the first time, and it goes back where it was, at the size it had. **Escape** with the focus inside the guide closes it, or first clears a search you have typed. The search field at its top finds every word that starts with what you type. It lists page titles first, then headings, then passages. Within each, the likeliest answer comes first: your words side by side in the order you typed them, then a heading that names your word, as **Zooms** does for *zoom*, before one that only starts with it. Pages about something you add to your video come before the rest of the editor, and reference pages such as the Glossary come last. The page you are reading is in the address bar, so a link to it, or reloading the page, opens the guide there, and the browser's **Back** button goes back through the pages you read. Closing the guide takes its page out of the address bar. Opening or closing the guide does not count as arranging the panels: until you move a divider or a panel, the editor still follows the window across {{NARROW_WINDOW_PX}} px, and the guide opens on the right or along the bottom to match.

**Related.** [Closing and reopening a panel](#closing-and-reopening-a-panel) · [Quick Start](quick-start.md) · [Feature Index](feature-index.md)

**Shortcuts.** F1 (opens the guide) · Esc inside it (closes it, or clears the search first).

## Walkthroughs: Show me in my project

**Where to find it.** **Show me in my project**, right under the heading of a guide section that has a walkthrough, above its first paragraph. A section without the button has none. The walkthroughs so far are on the [Media library](media-library.md), [Editing video](editing-video.md), [Timeline](graphical-timeline.md), [Timeline List](timeline.md), [Inspector](inspector.md), [Text and subtitles](text-and-subtitles.md), [Shapes and annotations](shapes-and-annotations.md), [Audio](audio.md), [Preview and playback](preview-and-playback.md), [Visual editors](visual-editors.md), [Undo and redo](undo-redo.md), [Projects](projects.md), [Export](export.md) and [Plugins](plugins.md) pages: for example [Trimming](editing-video.md#trimming), [Zooms](editing-video.md#zooms), [Adding a title or text overlay](text-and-subtitles.md#adding-a-title-or-text-overlay) and [Duck others](audio.md#duck-others).

**What it does.** Walks you through the section's task on your own project. A bubble points at the control to use next, the control glows, and the bubble says what to do. You do each step yourself: the walkthrough never clicks or changes anything for you. When you have done a step, the bubble moves on to the next one. The last bubble says you are done and points back to the guide, and its only button is **Close**.

**Details.** The bubble always shows the first step your project has not done yet, checked again after every change you make.

- **Steps you have already done are skipped.** With a clip already on the timeline and selected, the Zoom walkthrough starts at **+ Effect ▾**.
- **Going backwards brings a step back.** Close the Inspector halfway through and the bubble asks you to open it again. Press Undo after adding the zoom and it goes back to **+ Effect ▾**.
- **The count.** "Step 3 of 9" counts the steps left in your project, so it goes down as steps are skipped.
- **A panel you cannot see.** When a step's control is in one, or a clip is to be dropped on one, the bubble first shows you how to see it: **View ▾** for a closed panel, the panel's tab for one stacked behind another. That is a step of its own while you need it, so the total goes up by one: close the Inspector at "Step 1 of 6" and "Open the Inspector" reads "Step 1 of 7", then back to "Step 1 of 6" once it is open.
- **A settings step**, such as a zoom's **scale** or a clip's **In**, waits for you to press **Next**: change the field first, or leave it as it is. A drag on the Timeline does too, so you can drag as often as you like. When a step asks about several fields together, such as a crop's four edges, the glow goes round them all.

A walkthrough can start from an empty project too. Its first steps then add what the task needs:

- **A video clip**, for most of them. With none in the library, the first step is to add one: a sample clip from the [Sample media](plugins.md#sample-media) plugin, through [**Free media…**](media-library.md#free-media), or one of your own with **Import clips**. While Sample media is off, the bubble first shows you how to turn it on, from **File ▾** › **Plugins…**, and it asks you to close **Plugins** and **Free media** once you are done with them, since they cover the editor. Importing a clip of your own skips all of that. The Export, Preview and playback, text and shape walkthroughs take whatever is on the timeline, a photo included: text and shapes need a picture to show on. The overlay walkthroughs lay a clip of your library over it, and the clip that is already on the timeline will do.
- **An element of any kind**, for the Inspector page's and for [Removing elements](graphical-timeline.md#removing-elements): a sound or a text will do as well as a clip. [Several elements at once](inspector.md#several-elements-at-once) needs two that have settings in common.
- **A clip of any kind**, for the Media library page's and for [Previewing a library clip](preview-and-playback.md#previewing-a-library-clip): a sound or an image will do as well as a video. [Selecting several clips](media-library.md#selecting-several-clips) needs two, and [Free media](media-library.md#free-media) needs none, only one of the plugins that provide it.
- **A sound** as well, for the Duck others walkthroughs. With none in the library, they offer a music track from the [Sound library](plugins.md#sound-library) plugin the same way, or one of your own with **Import clips**.
- **A chapter marker**, for [Exporting each chapter as its own file](export.md#exporting-each-chapter-as-its-own-file) and [Copying a chapter list](export.md#copying-a-chapter-list). With none in the project, their first steps add one at the playhead.
- **A plugin**, for the sections on an effect or an export format that comes with one, such as [Vignette and blur](editing-video.md#vignette-and-blur) and [Animated GIF](export.md#animated-gif-plugin). While the plugin is off, the first step shows you how to turn it on, from **File ▾** › **Plugins…**. If Sample media is needed too, you turn both on in the same visit. The [Plugins](plugins.md) page's own turn on one plugin each and use the first thing it adds, except [The plugin manager](plugins.md#the-plugin-manager), which leaves the choice to you.
- **The visual editors turned on**, for the four that work in one: [Dragging](visual-editors.md#dragging), [Reset](visual-editors.md#reset), [Drawing shapes on the picture](shapes-and-annotations.md#drawing-shapes-on-the-picture) and [Styling and ordering shapes in the editor](shapes-and-annotations.md#styling-and-ordering-shapes-in-the-editor). They are on unless you turned them off in [Settings](visual-editors.md#turning-the-editors-on-and-off), and then the bubble first shows you where to turn them on again.
- **No clip at all**, for most of the Audio page's and [Dragging blocks](graphical-timeline.md#dragging-blocks), which need only the sound. [End with video](audio.md#end-with-video) and [Repeat to end of video](audio.md#repeat-to-end-of-video) need something in the video as well, [Fit photos to this track](audio.md#fit-photos-to-this-track) needs a photo there, and [Extract audio](audio.md#extract-audio) needs a video in the library and no sound.
- **Nothing at all**, for the Projects page's and for [Undo and Redo](undo-redo.md#undo-and-redo). When there is no edit to take back yet, Undo and Redo asks for one first: naming the project.

The bubble sits on whichever side of the control has room, so it never covers it, or any of them when a step has several, and the rest of the editor stays usable. The guide stays open beside it, so you can read and do at once.

- **Moving the bubble.** To see what is under it, drag it by the **⠿** at the start of its heading, on every bubble but the last, to anywhere in the window, or press the arrow keys while the **⠿** has the focus (Shift for bigger steps). It stays where you put it, without its arrow, and the glow stays on the control. Nothing under the place you drop it is clicked. At the next step, the bubble goes back beside that step's control.
- **Open menus.** The bubble keeps off an open menu too: when a step says **View ▾** › **Timeline** and you open **View ▾**, the bubble moves aside so the whole menu shows and **Timeline** can be clicked, and it comes back when the menu closes. Only when no side has room for that does it go back beside the control, over the menu.
- **A control scrolled out of sight.** When the control scrolls out of sight inside its panel, for example when a zoom's **Adjust visually…** opens its editor below it, the glow stays inside the panel, around the part you can still see. Once none of the control is in sight, the glow goes and the bubble waits at the bottom of the window until you scroll back to the control. In a dialog, it waits beside the dialog's buttons rather than over them. So does the last bubble, and so does any bubble in a window too small to have room beside its control.

Every bubble but the last has **End walkthrough**, and **Escape** ends the walkthrough while the focus is in the bubble. Escape anywhere else keeps its usual meaning. Starting another walkthrough ends the one that is running. Whatever you did during a walkthrough is an ordinary edit: it stays when the walkthrough ends, and [Undo](undo-redo.md) takes it back.

**Related.** [The User Guide panel](#the-user-guide-panel) · [Zooms](editing-video.md#zooms), one of the sections with a walkthrough · [Sample media](plugins.md#sample-media) · [Sound library](plugins.md#sound-library) · [Undo and redo](undo-redo.md)

**Shortcuts.** Esc in the bubble (ends the walkthrough) · ← → ↑ ↓ on the focused **⠿** (moves the bubble), Shift for bigger steps.

## Resizing a panel

**Where to find it.** The dividers between the panels: one between the Media library and the Preview, one between those two and the Timeline tabs below them, and one down the left of the Inspector. When the panels are stacked on a narrow window, the dividers run across it, one under the Media library and one under the Preview.

**What it does.** Drag a divider to move it: the panels either side of it grow and shrink by the distance you drag, and no other panel changes. This is also how the preview's picture gets bigger. Widen or heighten the Preview panel, and the picture grows to the largest frame of the output frame's shape that fits.

**Details.** The divider highlights when the pointer is over it. A divider stops when a panel either side of it would become smaller than {{MIN_PANEL_PX}} px, so a panel can never be dragged away to nothing. The sizes are remembered in this browser across page loads, as a view preference: they are never part of a project file or the autosave, and resizing is not an edit that [Undo](undo-redo.md) takes back. A divider can be moved without a pointer too. Tab to it, then press the arrow keys along its direction: **←** / **→** for a divider between panels side by side, like the one between the Media library and the Preview, and **↑** / **↓** for one between panels one above the other, like the one above the Timeline List. Each press moves it {{PANEL_STEP_PX}} px, and {{PANEL_LARGE_STEP_PX}} px with **Shift**. While a divider has the focus, the arrow keys move only the divider and do not move the playhead.

**Related.** [The stage and the View ▾ menu](preview-and-playback.md#the-stage-and-the-view-menu) · [What is saved where](concepts.md#what-is-saved-where)

**Shortcuts.** ← / → or ↑ / ↓ on a focused divider ({{PANEL_STEP_PX}} px) · Shift with them ({{PANEL_LARGE_STEP_PX}} px).

## Moving a panel

**Where to find it.** A panel's tab: press on its name and drag. Or **≡** at the right end of the panel's row of tabs, then **Move … next to …**. To put a panel beside everything rather than beside one panel, see [Moving a panel to an edge of the window](#moving-a-panel-to-an-edge-of-the-window).

**What it does.** Moves the panel to another place in the window. While you drag the tab, the panel under the pointer lights up the place the dragged panel would go: its left, right, top or bottom half, when the pointer is near that edge, or the whole panel, when the pointer is near its middle, which [stacks the two](#stacking-panels). Let go to drop it there. Dropped on an edge, the panel shares that panel's room with it, half each, on the side you chose; the panel it came from closes up, and its neighbours take the room it leaves. Over another panel's row of tabs, a thin blue bar shows the place among its tabs where the dragged tab would go instead, and letting go there [stacks the two](#stacking-panels) with the tab at that place. The panels always fill the window edge to edge, however you arrange them.

**Details.** To cancel a drag, press **Escape** before you let go, or let go where nothing is lit: over the page header, or over the panel you are dragging, its row of tabs included, away from the edges of the window, which [move it beside everything](#moving-a-panel-to-an-edge-of-the-window). The panels then stay exactly where they were. A short press without a drag is a click on the tab, not a move. Without a pointer, use the panel menu. Tab to **≡**, press **Enter**, choose **Move Timeline List next to Media library** (named for the panel showing and the panel to move it beside), and then **Left of**, **Right of**, **Above**, **Below** or **Stack with** it. The menu moves the panel whose tab is showing in that area. The arrangement is remembered in this browser across page loads, with the sizes; like resizing, moving a panel changes nothing in the project, and [Undo](undo-redo.md) does not take it back. [Reset panel layout](#reset-panel-layout) puts every panel back where it starts.

**Related.** [Stacking panels](#stacking-panels) · [Reset panel layout](#reset-panel-layout)

## Moving a panel to an edge of the window

**Where to find it.** A panel's tab: drag it to the very edge of the panels, the last few pixels before the window's edge or the page header. Or **≡** at the right end of the panel's row of tabs, then **Move … to an edge of the window**.

**What it does.** Puts the panel along one whole edge of the window: to the left or the right of every other panel, at full height, or above or below them all, at full width. While you drag a tab, a strip {{WINDOW_EDGE_BAND_PX}} px wide along each edge of the panels is that edge: over it, the whole length of that edge lights up, as deep as the panel will be there, over every panel it will push aside. Let go to put the panel there. From the menu, choose **Left edge of the window**, **Right edge of the window**, **Top edge of the window** or **Bottom edge of the window**. Docking a panel beside one other panel only gives it part of that panel's room. Say two panels are stacked one above the other on the right. Moving a third panel *next to* either of them gives it half of that one's height. Moving it to the right edge of the window gives it the whole height, to the right of both. Where it was, its neighbours close up and take the room it leaves, as with any move.

**Details.** Moved to the left or right edge, the panel is about {{GUIDE_PANEL_WIDTH_PX}} px wide, as wide as the [User Guide panel](#the-user-guide-panel) opens. Moved to the top or bottom edge, it takes half the window's height. Drag the divider beside it to change either. A panel that already runs along a whole edge on its own has that edge greyed out in the menu, and dragging its tab to that edge lights the panel under the pointer as usual instead, because there is nothing to change. With only one panel open, the menu does not offer the move, and no edge lights up. The menu moves the panel whose tab is showing in that area. A panel in a [stack](#stacking-panels) leaves it, and the other tabs stay where they were. The arrangement is remembered in this browser, like any move, and [Undo](undo-redo.md) does not take it back. **Escape** while you drag cancels, as for any drag. The edge strips are narrow so that the panels and rows of tabs under them keep their own drops: the strip along the top takes only the upper part of the top panels' rows of tabs, and the middle of each tab is still a place among the tabs.

**Related.** [Moving a panel](#moving-a-panel) · [Resizing a panel](#resizing-a-panel) · [Reset panel layout](#reset-panel-layout)

## Stacking panels

**Where to find it.** Drag a panel's tab to the middle of another panel, or onto its row of tabs, or choose **Stack with …** in the panel menu (**≡**).

**What it does.** Puts the two panels in one area, one behind the other, with a tab each in the area's row of tabs. The panel you dropped shows, and the other is behind it. Click a tab to show its panel. Only one panel of a stack shows at a time, and the area keeps its size whichever one is showing. More panels can join the same stack.

**Details.** To reorder a stack's tabs, drag a tab left or right along its row. A thin blue bar shows the gap the tab would go to; let go and it moves there, showing, and the area keeps its place and size. A panel dragged onto another area's row of tabs goes in at the gap the bar shows, rather than at the end. Moving the pointer down from the row into the area below lights up the [moving](#moving-a-panel) halves and middle again. Without a pointer, the panel menu (**≡**) of a stack has **Move … tab left** and **Move … tab right**, for the panel showing; each is greyed out at its end of the row. The order is remembered with the rest of the arrangement. With a tab focused, **←** and **→** show the panel before or after it in the row, and **Home** and **End** the first and last; the arrows switch tabs and do not move the playhead. A panel behind another keeps everything as you left it — the Timeline List its collapsed rows, the Preview its place — and is still open: its ✓ stays in **View ▾**, and choosing it there brings its tab to the front instead of closing it. The Preview's keys, **Space** and the arrows among them, still work while the Preview is behind another panel. Previewing a clip from the library brings the Preview's tab to the front. To take a panel out of a stack, drag its tab to an edge of any panel, its own stack's included, or use **Move … next to …** in the panel menu. Closing a stack's showing panel with its ✕ shows the next tab; a stack left with one panel is an ordinary panel again.

**Related.** [Moving a panel](#moving-a-panel) · [Closing and reopening a panel](#closing-and-reopening-a-panel)

**Shortcuts.** ← / → on a focused panel tab (previous / next panel in the stack) · Home / End (first / last). Reordering has no key of its own: use the panel menu.

## Closing and reopening a panel

**Where to find it.** The **✕** on a panel's tab closes it. **View ▾** in the page header, between File ▾ and Help ▾, lists every panel — Media library, Preview, Timeline, Timeline List, Inspector and User Guide — with a ✓ beside each one that is open.

**What it does.** Closing a panel takes it out of the window, and the panels beside it grow to fill its room, so the panels left still fill the window edge to edge. In View ▾, choose a panel without a ✓ to open it again, or one with a ✓ to close it, as its ✕ does — unless it is [stacked](#stacking-panels) behind another panel, when choosing it brings its tab to the front instead. A reopened panel goes back where it was closed, beside the same neighbour and at the same size, or as a tab in the stack it was closed from. If that neighbour has been closed or moved since, it goes where the panels start out instead. You can close every panel: the window then says so, and View ▾ opens one again. The panel menu (**≡**) also closes the panel showing in its area.

**Details.** Closing a panel changes only the layout. The project, the timeline and the [undo history](undo-redo.md) are untouched, and closing or opening a panel is not something Undo takes back. Which panels are open is remembered in this browser across page loads, with their sizes. A closed panel keeps nothing of how you left it: a reopened Timeline List shows every row expanded again, including any you had collapsed, and its sections unfolded. The [Inspector](inspector.md#the-inspector-s-groups) is the exception: it keeps which of its groups you opened or closed until you reload the page.

Closing the **Preview** stops playback, and with it the preview's keys: **Space**, the arrow keys, **Home** / **End**, **I** / **O**, **M**, **Q** / **W**, **X**, **R** and **F** do nothing while it is closed, because there is no preview for them to act on. **?** and **F1** still open the cheat sheet and this guide. The playhead stays where it was, and the [Timeline](graphical-timeline.md#the-playhead)'s ruler still moves it while the Preview is closed. Reopened, the Preview shows the sequence at the playhead; your [export marks](preview-and-playback.md#export-marks) are kept. Previewing a clip from the library — its **▶**, or **Preview** in its ⋯ menu — opens a closed Preview panel again to show it, and brings a stacked one to the front.

**Related.** [Reset panel layout](#reset-panel-layout) · [Keyboard shortcuts](keyboard-shortcuts.md#when-the-shortcuts-pause)

## Workspaces

**Where to find it.** **View ▾** › **Workspace ▸**.

**What it does.** Arranges the panels for one way of working, in one step. Each workspace is a starting point: move, resize, stack and close panels from there as usual.

- **Recording**: the Media library, where [recording](recording.md) starts, beside a large Preview, and the Timeline List along the bottom, a quarter of the height. No Inspector or Timeline.
- **Basic Editing**: the Media library and the Preview on top, and the Timeline List and the Timeline stacked at the bottom, with the Timeline List in front. No Inspector.
- **Advanced Editing**: the layout a new browser starts with, with the Timeline and the Timeline List taller: three fifths of the height, where they start with under half. The Inspector stays down the right edge.

**Details.** On a narrow window, {{NARROW_WINDOW_PX}} px wide or less, each workspace puts its panels one above the other at full width; in Advanced Editing the Inspector is a third tab beside the Timeline and the Timeline List. A panel a workspace leaves out is closed, and **View ▾** opens it again where it starts. The [User Guide panel](#the-user-guide-panel) stays open if it was open. The editor remembers the workspace and any changes you make to it in this browser, as it remembers any arrangement, and [Reset panel layout](#reset-panel-layout) goes back to the starting layout. Choosing a workspace changes nothing in the project, and [Undo](undo-redo.md) does not take it back.

**Related.** [Reset panel layout](#reset-panel-layout) · [Stacking panels](#stacking-panels) · [Closing and reopening a panel](#closing-and-reopening-a-panel)

## Reset panel layout

**Where to find it.** **View ▾** › **Reset panel layout**.

**What it does.** Puts every panel back where it starts, at its starting size, opens any that are closed, and takes any stacked panels out of their stacks. It is how to get back to the usual layout from any arrangement. The [User Guide panel](#the-user-guide-panel) stays open if it was open, and goes back to where it first opens; if it was closed, it stays closed.

**Details.** After a reset the editor is as it is on a browser that has never opened it, with the Timeline in front of the Timeline List: on a narrow window the panels sit one above the other, and the layout follows the window across {{NARROW_WINDOW_PX}} px again until you move a divider or a panel. A reset changes nothing in the project.

**Related.** [Closing and reopening a panel](#closing-and-reopening-a-panel) · [Resizing a panel](#resizing-a-panel)

## Scrolling inside a panel

**Where to find it.** Any panel whose contents are taller or wider than the panel.

**What it does.** The panel gets its own scroll bar, and scrolling it moves only that panel's contents. A long timeline scrolls inside the Timeline List panel, and the header and the other panels stay where they are.

**Details.** The Media library's list of clips has its own scrolling as well, inside the library panel, so its buttons and View ▾ stay at the top while the clips scroll; see [When the list grows](media-library.md#when-the-list-grows). A menu opened inside a panel closes if that panel scrolls under it.

**Related.** [The panels and their tabs](#the-panels-and-their-tabs)
