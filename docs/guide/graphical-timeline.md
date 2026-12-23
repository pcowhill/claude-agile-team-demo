# Timeline

The project on tracks, as a desktop video editor draws it: the sequence's clips end to end along one row, and the text, shapes, overlays and audio on rows above and below it. This page covers [the tracks](#the-tracks), [the blocks](#the-blocks), [selecting](#selecting), [removing elements](#removing-elements), [splitting at the playhead](#splitting-at-the-playhead), [dragging blocks](#dragging-blocks), [dragging edges](#dragging-edges), [dropping clips from the Media library](#dropping-clips-from-the-media-library), [snapping](#snapping), [the ruler](#the-ruler), [the playhead](#the-playhead), [zooming and scrolling](#zooming-and-scrolling) and [track heights](#track-heights). It shows the same timeline the [Timeline List](timeline.md) edits, so an edit in either shows in the other at once. It shares the Preview's playhead, and you can move it from the ruler, and it shares one selection with the Timeline List. Dragging a block reorders the video or changes when an element starts, dragging its edge changes how long any of them lasts, and a clip dragged in from the [Media library](media-library.md) lands where you drop it; the Timeline List still has every other edit.

## The tracks

**Where to find it.** Along the bottom of the editor, as a tab in front of the [Timeline List](timeline.md); its tab and the List's switch between the two. If it is closed, **View ▾** › **Timeline** in the page header opens it again in front of the Timeline List.

**What it does.** Lays the project out in five tracks, top to bottom: **Text**, **Shapes**, **Overlays**, **Video** and **Audio**. Each track's name stays at the left while the tracks scroll sideways.

**Details.** The **Video** track is the sequence: video clips, stills and colour slates, each starting where the one before it ends. The other tracks are the Timeline List's other sections. When two elements of one kind play at the same time, the second goes on a row of its own under the first, so no element hides another; a track has as many rows as its busiest moment needs. A dashed line marks where the sequence ends. Anything past it plays over nothing, as in the Timeline List. The Timeline is not open in a new browser, or in a layout you had saved before it existed: open it from View ▾. With the Timeline List closed, it opens beside the other panels instead. Like every panel it can be [moved](panels.md#moving-a-panel), [stacked](panels.md#stacking-panels), resized and closed.

**Related.** [The five sections](timeline.md#the-five-sections) · [Panels](panels.md)

## The blocks

**Where to find it.** On the tracks.

**What it does.** Draws each element as a block from where it starts to where it ends, with its name, in its section's colour: green for a video clip, amber for a still, the slate's own colour for a slate, an empty outline for a [gap](timeline.md#gaps), purple for an overlay, red for a shape group, pink for text and blue for audio, the same colours as the Timeline List's bars.

**Details.** A block is as long as the element plays, so a trim, a speed change or a still's duration changes its length. A transition shows as a striped box where the two clips it blends overlap: the clip after it starts that much earlier. A text overlay's block shows its first line. Pointing at a block shows its name, what it is, and when it starts and ends, in the format [Time fields](settings.md#time-fields) chooses.

**Related.** [Selecting](#selecting) · [A row](timeline.md#a-row) · [Transitions](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom)

## Selecting

**Where to find it.** Click a block, or drag a box across empty track space to select every block it touches. Double-click a block to open its settings in the [Inspector](inspector.md#opening-the-inspector). From the keyboard, **Tab** to a block and press **Space** to select it, or **Enter** to select it and open the Inspector.

**What it does.** Selects that element: its block gets a white ring, and its row in the [Timeline List](timeline.md#selecting-an-element) is highlighted too, since the two panels share one selection. Selecting a row in the Timeline List rings its block here in the same way. An open [Inspector](inspector.md) shows the selected element's settings. A double-click on a block also opens the Inspector, or brings its tab to the front, while a single click leaves a closed Inspector closed.

**Details.** A click on another block moves the selection to it. To select several elements, hold **Ctrl** (**Cmd** on a Mac) and click each block: the click adds a block to the selection, or takes it out if it was already selected. **Shift**-click selects every block on the same track from the block you last clicked without Shift to this one, in place of what was selected; a Shift-click on another track selects that block alone. To select a group of blocks at once, press on empty space on a track and drag: a white box follows the pointer, across as many tracks and rows as you like, and every block it touches is selected as the box grows, in place of what was selected. Hold **Ctrl** (**Cmd** on a Mac) or **Shift** as you press to add the blocks it touches to the selection instead. Let go to keep the selection, or press **Esc** before you let go to put back what was selected before. A press that moves only a few pixels is a click, not a box. Every selected block is ringed, and every selected row in the Timeline List is highlighted. With several selected, the Inspector says how many, and shows the [settings they have in common](inspector.md#several-elements-at-once). Clicking empty space on a track clears the selection, and so does **Esc** while the focus is in this panel. Clicking the ruler, a track's name or a transition leaves the selection alone, except at a transition's two ends: they are the edges of the blocks beside it, and a click there selects that block. Removing a selected element takes it out of the selection. Selecting is not an edit: it is not saved with the project, and **Undo** skips it, undoing your last edit instead. To move an element, [drag its block](#dragging-blocks).

From the keyboard, each lane of a track is one stop for **Tab**. Tabbing into a lane lands on the block you last moved to or clicked there, or else on the selected block, or else on the lane's first block. A blue ring shows the block that has the focus. **← / →** move to the block before or after it in the same lane, and **Home / End** to the lane's first or last block. Moving the focus does not select anything. **Space** selects the focused block, as a click does, and **Enter** also opens the Inspector on it, as a double-click does. Opening the Inspector this way leaves the focus on the block, even when the Inspector was closed and its panel has just appeared, so **← / →** go on moving along the lane; after a double-click the focus stays on the panel, so **Esc** still clears the selection. While a block has the focus, these keys act on the blocks instead of stepping the playhead or playing. **↑ / ↓**, the other shortcuts and any key held with Shift, Ctrl or Cmd still do what they do everywhere, and **Esc** still clears the selection. Clicking a block does not give it the focus, so after a click **← / →** and **Space** still step the playhead and play.

**Related.** [Selecting an element](timeline.md#selecting-an-element) · [The blocks](#the-blocks) · [Inspector](inspector.md) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

**Shortcuts.** On a focused block: ← / → (previous / next block in the lane) · Home / End (first / last) · Space (select) · Enter (select and open the Inspector) · Esc in the panel (clear the selection).

## Removing elements

**Where to find it.** [Select](#selecting) the blocks, then press **Delete** or **Backspace** while the focus is in this panel. A click on a block or on empty track space puts it there.

**What it does.** Removes every selected element from the timeline at once: clips, stills, slates, gaps, overlays, texts, shape groups and audio tracks alike. Their blocks go, and so do their rows in the [Timeline List](timeline.md). A sequence clip takes the transitions at its edges, and any zooms or time remapping on it, with it, and the clips after it close up, exactly as when you remove it from its row.

**Details.** The removal is one edit, so one **Undo** puts back everything it removed, each element where it was. Nothing is asked first. With nothing selected, the keys do nothing. They also do nothing while you are dragging a block or drawing a selection box, or while **Ctrl**, **Cmd**, **Alt** or **Shift** is held. Removing an element from the timeline leaves its clip in the [Media library](media-library.md). The keys work in this panel only. In the Timeline List, remove an element with its row's **✕** or its [⋯ menu](timeline.md#the-menu).

**Related.** [Selecting](#selecting) · [Undo and redo](undo-redo.md) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

**Shortcuts.** Delete or Backspace in the panel (remove the selected elements).

## Splitting at the playhead

**Where to find it.** **Split**, at the top left of the panel beside **Snap**, or **S** anywhere in the editor.

**What it does.** Cuts the [selected](#selecting) element in two at the playhead: a video clip, a still or a slate on the Video track, a video overlay, or an audio track. With nothing selected, it cuts the clip on the Video track under the playhead instead, as Preview › **Frame ▾** › [Split at playhead](editing-video.md#split-at-playhead) does. The two parts touch, so the video plays on exactly as before, and each part is a block and a row of its own, to trim, move or remove by itself.

**Details.** It is the same cut as the element's [Split…](editing-video.md#split) window makes at that moment, so effects, fades and volume changes follow the same rules. The split is one edit, which one **[Undo](undo-redo.md)** takes back. The element stays selected: its first part keeps the selection. **Split** is greyed out, and **S** does nothing, where there is nothing to split; pointing at the greyed button says why. That is when the playhead is not over the selected element, or is on its start or end, or is inside a [transition](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom)'s overlap; when several elements are selected; and for a text, a shape group or an image overlay, which cannot be split. **S** waits while you type in a field, while a button or another control has the focus, and while a dialog is open, as the [other shortcuts](keyboard-shortcuts.md#when-the-shortcuts-pause) do. A click on a block or on empty track space puts the focus in this panel, where S works. It acts on the video's playhead, so it does nothing while the Preview [shows a library clip](media-library.md#preview-a-clip). With the Preview closed it still splits, at the playhead the ruler shows, as the **Split** button does.

**Related.** [Split at playhead](editing-video.md#split-at-playhead) · [Split…](editing-video.md#split) · [Selecting](#selecting) · [The playhead](#the-playhead) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

**Shortcuts.** S (split at the playhead).

## Dragging blocks

**Where to find it.** Press on a block, away from its edges, and move it left or right.

**What it does.** A block on the **Video** track changes the order of the video. Drag it along the track, and a yellow bar shows where it will go. Let go and it moves there: the other clips close up around it, so no space opens in the video, as moving a row with **↑** and **↓** in the [Timeline List](timeline.md#a-row) keeps it. A block on any other track changes when its element starts. Drag it to the right to start later and to the left to start earlier, and let go where you want it. It keeps its length, and goes no earlier than the start of the video.

**Details.** Dragging a block that is not selected selects it, alone, and moves only it. **Several at once:** when the block is one of several [selected](#selecting), and it is a text, a shape group, an overlay or an audio track, every selected text, shape group, overlay and audio track moves with it, by the same amount, so their spacing stays as it was. They are drawn moving together while you hold them, they stay selected, and the whole drag is one edit. The group stops when its earliest block reaches the start of the video. Selected clips on the Video track stay where they are, and stay selected. **Dragging a selected clip** takes every selected block with it. The selected blocks on the Video track close up into one run, in the order they had, and land where the clip you drag lands: its middle is judged against the clips that are not moving, and the yellow bar stands between the two the run will go between. Every selected text, shape group, overlay and audio track moves by as much as the clip you drag does, so it keeps its place against that clip, but goes no earlier than the start of the video. They are all drawn following the pointer while you hold them, they stay selected, and the whole drag is one edit. Dragging the edge of any block still moves only that one, and makes it the only one selected. The [Timeline List](timeline.md), an open [Inspector](inspector.md) and the [Preview](preview-and-playback.md) show the result as soon as you let go. A Video block changes places with a neighbour once its middle is past that neighbour's middle. Let go before then and the order stays as it was. A press that moves only a few pixels is a click, not a drag, so clicking and double-clicking work as before. **Esc** while you are still holding the block cancels the drag: the block goes back, and nothing changes. Each drag is one edit, which one **[Undo](undo-redo.md)** takes back. An element moved on its own track may move to another row of the track, since an element goes on the first row that is free at its new start. A block on any track but the Video track [snaps](#snapping) to what is near it. A block cannot be dragged onto a different row of its track yet. Without a pointer, a clip's **↑** and **↓** in the Timeline List move it, and an element's *Starts at* or *Shows at* field sets when it starts, in the List or in the [Inspector](inspector.md).

**Related.** [A row](timeline.md#a-row) · [Undo and redo](undo-redo.md) · [Selecting](#selecting) · [Snapping](#snapping) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

**Shortcuts.** Esc while dragging (cancel the drag) · Alt held while dragging (place without snapping).

## Dragging edges

**Where to find it.** The left or right edge of any block: a video clip, a still, a slate, a video or image overlay, a text overlay, a shape group or an audio track. Over an edge, the pointer becomes a two-way arrow. Press there and drag left or right.

**What it does.** Changes how long the element lasts. On the Text, Shapes, Overlays and Audio tracks, the right edge moves where the element ends, and its start stays put. The left edge moves where it starts, and its end stays put. On the Video track, a block keeps its place in the video, and either edge changes its length. Drag the right edge to the right, or the left edge to the left, to make it longer. While you drag, the clips after it move along with it. Let go, and they stay there, so no space opens in the video. Only a [gap](timeline.md#gaps) you add leaves one. On a video clip, the right edge moves its Out, where it stops playing, and the left edge moves its In, where it starts playing, so the left edge trims the start of the clip away without leaving a gap. On a video overlay or an audio track, the right edge moves its Out, and the left edge moves its start and its In together, so what plays at its end stays where it was in the video. While you drag, a dark label inside the block gives its new length, and also its new start when you are moving the start, or for a clip its new In or Out.

**Details.** This is the same edit as the element's *Shows for* field in the [Timeline List](timeline.md) or the [Inspector](inspector.md), with *Starts at* or *Shows at* as well when the start moves, and for a video clip, a video overlay or an audio track its *In* and *Out* fields. Those fields show the result as soon as you let go. No element can be dragged shorter than 0.1 s, the shortest the *Shows for* fields take, and no start goes before the start of the video. A clip's edge stops at its source: Out goes no later than the end of the recording, and In no earlier than its start, so the left edge of an overlay or a track goes back only as far as its In allows. An overlay's [Moves](editing-video.md#overlay-move), zooms and effects, and a track's [volume changes](audio.md#volume-change), count from when it starts, so they move with its left edge, as they do when you change its *In* and *Starts at* fields. A video clip or a video overlay with [speed segments or pauses](editing-video.md#speed-segments-and-pauses) is dragged in the time it plays for, so the block ends where you let go; the segments keep their places from the clip's In, and what you add plays at normal speed. A pause keeps its hold however much of the clip you trim away, so a clip with pauses stops 0.1 s longer than its pauses' holds. The dragged edge [snaps](#snapping) as a dragged block does. **Esc** while you are still holding the edge cancels the drag, and nothing changes. Each drag is one edit, which one **[Undo](undo-redo.md)** takes back. The drag selects the element. The Timeline List, the Inspector and the [Trim window](editing-video.md#the-trim-window) still set In and Out by the number. An edge is about 6 px wide, or a third of a very narrow block, so there is always a middle left to drag the whole block by. Beside a [transition](#the-blocks), the two blocks overlap and the striped box covers the end of one and the start of the next: both edges still work there, at the box's two ends.

**Related.** [Dragging blocks](#dragging-blocks) · [Snapping](#snapping) · [Undo and redo](undo-redo.md) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

**Shortcuts.** Esc while dragging (cancel the drag) · Alt held while dragging (place without snapping).

## Dropping clips from the Media library

**Where to find it.** Press on a clip's name in the [Media library](media-library.md) and drag it onto a track of the Timeline.

**What it does.** Puts the clip on the timeline where you drop it. A video or an image dropped on the **Video** track joins the video between the two clips nearest the pointer, and a yellow bar across the track shows that boundary as you drag. Dropped on the **Overlays** track, it becomes an [overlay](glossary.md#overlay-layer), as **Add as overlay** in the [⋯ menu](media-library.md#the-menu) makes one, that starts where you let go. An audio clip dropped on the **Audio** track becomes an audio track that starts where you let go. On those two tracks the yellow bar stands at that time.

**Details.** A clip goes in at the boundary nearest the pointer, judged against each clip's middle as when [dragging a block](#dragging-blocks): drop it over the first half of a clip to put it before that clip, and over the second half to put it after. **Several at once:** dragging a clip that is [selected](media-library.md#selecting-several-clips) in the library brings every selected clip, in the library's order. On the Video track they go in together at one boundary. On the Overlays or Audio track the first starts where you let go and each of the others where the one before it ends. Dragging a clip that is not selected brings only that clip, and leaves the selection as it was. A track that cannot take everything you drag shows no bar, and dropping there adds nothing: an audio clip on the Video or Overlays track, a video or an image on the Audio track, or anything on the Text and Shapes tracks. A still image gets the duration from [Settings](settings.md#new-still-or-slate-duration). Each drop is one edit, which one **[Undo](undo-redo.md)** takes back, however many clips it adds. A clip dropped on the Video track between two clips joined by a [transition](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom) takes the transition's place: the two clips no longer meet, so their transition goes. Without a pointer, [Add](media-library.md#add) and the selection bar's **Add to timeline** still put clips at the end of the video.

**Related.** [Add](media-library.md#add) · [Selecting several clips](media-library.md#selecting-several-clips) · [Dragging blocks](#dragging-blocks) · [Undo and redo](undo-redo.md) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Snapping

**Where to find it.** While you drag a block on any track but the Video track, or [drag an edge](#dragging-edges) on any track. **Snap**, at the top left of the panel beside **Fit**, turns it on and off.

**What it does.** Lines the block up as you drag it. When its start or its end comes near the edge of another block on any track, the playhead, a chapter marker, or the start or end of the video, the block jumps there. A thin yellow line across the tracks shows the time it has snapped to. Let go, and it starts exactly there: a block snapped to the playhead starts at the playhead's time. A dragged edge snaps the same way, by itself: the edge lands on the time, and the other edge stays put. On the Video track, the end that moves is what snaps. It does not snap to the clips after it, since those move with it. When [several selected blocks](#dragging-blocks) move together, the one you drag is what snaps, and it does not snap to the others, which move with it.

**Details.** Near means within {{SNAP_PIXELS}} px on screen, the same reach as the [seek bar's snapping](preview-and-playback.md#snapping-on-release), so it feels the same at every zoom. When two times are in reach, the block goes to the nearer one. Hold **Alt** while dragging to place the block freely, the same bypass the seek bar and the [visual editors' guides](visual-editors.md#snapping-and-guides) use; pressing or letting go of Alt mid-drag takes effect at once. **Snap** is on when the Timeline opens and is lit while it is on. Like the zoom, it is not saved. A block on the Video track does not snap when you drag the whole block: it lands between two others, [by its middle](#dragging-blocks).

**Related.** [Dragging blocks](#dragging-blocks) · [Snapping on release](preview-and-playback.md#snapping-on-release) · [Chapter markers](preview-and-playback.md#chapter-markers) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

**Shortcuts.** Alt held while dragging (place without snapping).

## The ruler

**Where to find it.** Along the top of the tracks.

**What it does.** Marks the time, from the start of the video, in the format [Time fields](settings.md#time-fields) chooses: **12s** on Seconds, **0:12** on Minutes and seconds.

**Details.** The marks are spaced so their labels never run into each other: closer together as you zoom in, further apart as you zoom out. [Chapter markers](preview-and-playback.md#chapter-markers) show on the ruler as small yellow flags; pointing at one shows its name and time. Clicking or dragging along the ruler moves [the playhead](#the-playhead).

**Related.** [The playhead](#the-playhead) · [Zooming and scrolling](#zooming-and-scrolling)

## The playhead

**Where to find it.** The red line across the tracks, with its marker on the ruler.

**What it does.** Shows where the [Preview](preview-and-playback.md) is in the video. It is the Preview's own playhead: it moves as the Preview plays, steps or jumps, by its buttons, its seek bar or the keyboard. Clicking the ruler moves the Preview to that time, and dragging along the ruler scrubs through the video, with the Preview showing each frame as you pass it.

**Details.** While the Preview plays and the line reaches the right edge of a zoomed-in view, the tracks scroll on a page, so the line is in sight again at the left; the same happens when the playhead jumps to a time out of view, as **Home** does. Scrolling the tracks yourself while the video is paused leaves them where you put them. The ruler can also be reached with **Tab**: once it has focus, **←** and **→** step the playhead by the [nudge](settings.md#step-sizes-playhead-nudge-and-jump) and **Shift** + **←** / **→** by the jump, **Home** goes to the start and **End** to the end, as they do in the Preview. While a [library clip is previewed](media-library.md#preview-a-clip), clicking the ruler goes back to the video, as **Back to sequence** would, and moves it there. With the Preview panel [closed](panels.md#closing-and-reopening-a-panel), the ruler still moves the playhead, by click, drag and keys, and the reopened Preview shows the video there. An edit that makes the video end before the playhead, such as removing the clip it stands in, moves it to the new end, as it does with the Preview open.

**Related.** [Preview and playback](preview-and-playback.md) · [Step sizes](settings.md#step-sizes-playhead-nudge-and-jump)

## Zooming and scrolling

**Where to find it.** **−**, **+** and **Fit** at the top left of the panel, above the track names.

**What it does.** **+** zooms in and **−** zooms out, about the middle of the view. **Fit** shows the whole timeline across the panel, with nothing to scroll. Holding **Ctrl** (**Cmd** on a Mac) and turning the mouse wheel over the tracks zooms about the pointer.

**Details.** The Timeline starts at Fit, and stays fitted as the panel's width or the project's length changes, until you zoom; **Fit** is lit while it applies. Zoomed in, the tracks scroll sideways inside the panel: by the scroll bar, by a trackpad's sideways swipe, by **Shift** with the mouse wheel, or by the mouse wheel alone when the tracks have nothing to scroll up and down. The track names and the ruler stay in place while the tracks scroll. The zoom is not saved: the Timeline opens at Fit.

**Related.** [Resizing a panel](panels.md#resizing-a-panel)

## Track heights

**Where to find it.** The lower edge of a track's name, at the left of the panel. Over the edge, the pointer becomes an up-and-down arrow.

**What it does.** Drag the edge down to make that track taller, and up to make it shorter. The track's rows and their blocks grow with it. The other tracks keep their heights and move down or up to make room. A track with two rows or more gives each row an equal share, so the edge follows the pointer.

**Details.** A row is {{DEFAULT_LANE_PX}} px tall to start with, and that is also the shortest it goes; the tallest is {{MAX_LANE_PX}} px. A track you have resized shows **↺** beside its name: click it, or double-click the edge, to put that track back to the starting height. Heights are remembered in this browser, as the [panel layout](panels.md) is, so the Timeline opens with them next time, whatever project is open. [Reset panel layout](panels.md#reset-panel-layout) leaves them as they are. They are not saved with the project, and **Undo** does not change them. Dragging an edge does not select anything. Taller tracks can make the tracks taller than the panel: they then scroll up and down inside it, under the ruler.

**Related.** [The tracks](#the-tracks) · [Resizing a panel](panels.md#resizing-a-panel)
