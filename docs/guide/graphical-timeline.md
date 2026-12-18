# Timeline

The project on tracks, as a desktop video editor draws it: the sequence's clips end to end along one row, and the text, shapes, overlays and audio on rows above and below it. This page covers [the tracks](#the-tracks), [the blocks](#the-blocks), [the ruler](#the-ruler) and [zooming and scrolling](#zooming-and-scrolling). It shows the same timeline the [Timeline List](timeline.md) edits, so an edit there shows here at once. In this version the Timeline is a view: editing happens in the Timeline List, and selecting, dragging and the playhead come to this panel in later versions.

## The tracks

**Where to find it.** **View ▾** › **Timeline** in the page header. It opens as a tab in front of the [Timeline List](timeline.md), and its tab switches between the two.

**What it does.** Lays the project out in five tracks, top to bottom: **Text**, **Shapes**, **Overlays**, **Video** and **Audio**. Each track's name stays at the left while the tracks scroll sideways.

**Details.** The **Video** track is the sequence: video clips, stills and colour slates, each starting where the one before it ends. The other tracks are the Timeline List's other sections. When two elements of one kind play at the same time, the second goes on a row of its own under the first, so no element hides another; a track has as many rows as its busiest moment needs. A dashed line marks where the sequence ends. Anything past it plays over nothing, as in the Timeline List. The Timeline is not open in a new browser, or in a layout you had saved before it existed: open it from View ▾. With the Timeline List closed, it opens beside the other panels instead. Like every panel it can be [moved](panels.md#moving-a-panel), [stacked](panels.md#stacking-panels), resized and closed.

**Related.** [The five sections](timeline.md#the-five-sections) · [Panels](panels.md)

## The blocks

**Where to find it.** On the tracks.

**What it does.** Draws each element as a block from where it starts to where it ends, with its name, in its section's colour: green for a video clip, amber for a still, the slate's own colour for a slate, purple for an overlay, red for a shape group, pink for text and blue for audio, the same colours as the Timeline List's bars.

**Details.** A block is as long as the element plays, so a trim, a speed change or a still's duration changes its length. A transition shows as a striped box where the two clips it blends overlap: the clip after it starts that much earlier. A text overlay's block shows its first line. Pointing at a block shows its name, what it is, and when it starts and ends, in the format [Time fields](settings.md#time-fields) chooses.

**Related.** [A row](timeline.md#a-row) · [Transitions](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom)

## The ruler

**Where to find it.** Along the top of the tracks.

**What it does.** Marks the time, from the start of the video, in the format [Time fields](settings.md#time-fields) chooses: **12s** on Seconds, **0:12** on Minutes and seconds.

**Details.** The marks are spaced so their labels never run into each other: closer together as you zoom in, further apart as you zoom out. [Chapter markers](preview-and-playback.md#chapter-markers) show on the ruler as small yellow flags; pointing at one shows its name and time.

**Related.** [Zooming and scrolling](#zooming-and-scrolling)

## Zooming and scrolling

**Where to find it.** **−**, **+** and **Fit** at the top left of the panel, above the track names.

**What it does.** **+** zooms in and **−** zooms out, about the middle of the view. **Fit** shows the whole timeline across the panel, with nothing to scroll. Holding **Ctrl** (**Cmd** on a Mac) and turning the mouse wheel over the tracks zooms about the pointer.

**Details.** The Timeline starts at Fit, and stays fitted as the panel's width or the project's length changes, until you zoom; **Fit** is lit while it applies. Zoomed in, the tracks scroll sideways inside the panel: by the scroll bar, by a trackpad's sideways swipe, by **Shift** with the mouse wheel, or by the mouse wheel alone when the tracks have nothing to scroll up and down. The track names and the ruler stay in place while the tracks scroll. The zoom is not saved: the Timeline opens at Fit.

**Related.** [Resizing a panel](panels.md#resizing-a-panel)
