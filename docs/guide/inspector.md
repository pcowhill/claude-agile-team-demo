# Inspector

The selected element's settings, in a panel of their own. Select an element in the [Timeline](graphical-timeline.md#selecting) or the [Timeline List](timeline.md#selecting-an-element), and the Inspector shows its settings in collapsible groups. These are the same controls its row in the Timeline List shows when it is expanded, so a change in either place is the same edit, and it shows in both at once. This page covers [opening the Inspector](#opening-the-inspector), [what it shows](#what-the-inspector-shows) and [its groups](#the-inspector-s-groups).

## Opening the Inspector

**Where to find it.** **View ▾** › **Inspector**. Double-click a block in the [Timeline](graphical-timeline.md#selecting). Or open a sequence row's **⋯** menu in the Timeline List and choose **Properties**.

**What it does.** Opens the Inspector panel, or brings its tab to the front if it is stacked behind another panel. Double-clicking a block or choosing **Properties** also selects that element, so the Inspector opens on it.

**Details.** Selecting an element does not open the Inspector. A single click on a block or a row only changes what an open Inspector shows, so a closed Inspector stays closed until you ask for it. The first time, the Inspector opens on the right of the window at full height, about {{GUIDE_PANEL_WIDTH_PX}} px wide, as the [User Guide panel](panels.md#the-user-guide-panel) does. On a narrow window, {{NARROW_WINDOW_PX}} px wide or less, it opens along the bottom at full width. Like any panel, it can be [moved](panels.md#moving-a-panel), [stacked](panels.md#stacking-panels), [resized](panels.md#resizing-a-panel) and [closed](panels.md#closing-and-reopening-a-panel).

**Related.** [Selecting an element](timeline.md#selecting-an-element) · [The ⋯ menu](timeline.md#the-menu) · [Closing and reopening a panel](panels.md#closing-and-reopening-a-panel)

## What the Inspector shows

**Where to find it.** The Inspector panel.

**What it does.** Shows the selected element's name and what kind of element it is, such as *Video clip*, *Still* or *Color slate*, followed by its settings. With nothing selected, it says **Select an element in the Timeline or the Timeline List to see its settings.**

**Details.** In this version the Inspector shows sequence elements: video clips, stills and color slates. For an audio track, an overlay, a text overlay or a shape group, it says that element's settings are in its row in the [Timeline List](timeline.md#a-row). Those come to the Inspector in a later version. An edit in the Inspector is an ordinary edit: [Undo](undo-redo.md) takes it back, and the Preview shows it at once. Controls that a [plugin](plugins.md) adds appear or disappear in the Inspector exactly as they do in the Timeline List row. With the Visual effects plugin turned off, for example, a picture effect's row reads *(unavailable)* in both places.

**Related.** [A row](timeline.md#a-row) · [Undo and redo](undo-redo.md)

## The Inspector's groups

**Where to find it.** The Inspector, under the element's name.

**What it does.** Arranges the element's settings in groups, each with a **▾** / **▸** to open or close it. A sequence element has these groups:

- **Timing**: In and Out, with **Trim…**, **Cut…** and **Split…**, on a video clip; *Shows for* on a still or slate, and a slate's color.
- **Audio**: Volume, Mute and the fades, on a video clip.
- **Picture**: the [Picture ▸](timeline.md#picture) treatments (color, orientation, crop, background, spotlight and redaction), on a video clip or a still.
- **Effects**: the element's zooms, speed segments, pauses, picture effects and volume changes, and the [+ Effect ▾](timeline.md#effect) menu to add one.
- **Transition**: the transition into the next element, on every element but the last.

**Details.** Every group starts open except **Picture**, which starts closed, as it does in a row. The Inspector remembers which groups you opened or closed for each kind of element until you reload the page. If you close **Audio** for one video clip, it is closed for the next one you select, and it is still closed if you close the Inspector and open it again. Opening or closing a group is not an edit, and the project does not save it.

**Related.** [Picture ▸](timeline.md#picture) · [+ Effect ▾](timeline.md#effect) · [Transitions](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom)
