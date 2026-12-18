# 0009. The graphical Timeline is DOM blocks positioned from one px-per-second scale

- Status: accepted
- Date: 2026-12-18
- Links: #1135 (customer feedback: "Create new Timeline and Inspector
  Panels"), #1137 (this step), #1138 to #1147 (the later steps, which
  build on it), ADR 0008 (the panel layout it is one panel of)

## Context

#1135 asks for a second, graphical view of the timeline beside the
existing one, which #1136 renamed the Timeline List. Sequence clips sit end
to end on one row, other elements on tracks above and below, with zoom,
horizontal scroll and later direct manipulation: dragging blocks and their
edges, snapping, selection, a playhead, splitting and track heights. The
customer left the graphics technology to the team and asked that
performance, maintainability and the existing automated tests be weighed.

The project model already says when everything plays. `entryStartTime`,
`entryOutputDuration`, `overlayOutputDuration` and `effectiveDuration` are
what the preview, the export and the Timeline List read, with speed
changes and transitions accounted for.

## Decision

**Plain DOM, not canvas.** Each block is an absolutely positioned element
in its lane, with an accessible name (its element's name, kind, start and
end). Each lane is a list and each block a list item. The reasons:

- Every e2e spec in the repository finds what it tests by role and
  accessible name, and every geometry assertion measures element boxes
  (`development.md`, "rendered evidence"). Blocks as elements keep both
  working, for this step's criteria and for later steps' drags. A canvas
  would need a parallel accessibility tree and a hit-testing layer, and
  each spec would need coordinates computed from the model instead of
  reading a box.
- Later steps add pointer and keyboard interaction to blocks: drag, trim
  handles, selection, a Properties route. DOM elements get focus, pointer
  capture and screen-reader output for free.
- The counts are small. A project has tens of elements, rarely hundreds.
  The ruler's ticks are spaced at least 64 px apart (`rulerStep`), so their
  number is the panel's width over 64 at Fit. Zoomed in on a long project
  it grows with the scrolled width, which is the case to watch.

If a later step does find the DOM too slow (very long projects at high
zoom, or waveforms on every block), the reversible step is to keep the
model and draw the ruler, or the blocks' insides, on a canvas behind the
same elements.

**One scale.** Time maps to pixels by a single number, `pxPerSecond`:
`x = seconds × pxPerSecond`, measured from the tracks' left edge. Zoom
changes only that number. **Fit** is a mode, not a value: while it holds,
`pxPerSecond` is recomputed from the panel's measured width and the
project's length, so resizing the panel or adding a clip keeps everything
in view (`fitZoom` floors to 0.01 px/s, so rounding never brings back a
scroll bar). Zoom in and out, and Ctrl/Cmd + wheel, leave Fit and keep the
time under the pointer, or the view's middle, in place.

**The model is pure** (`src/lib/trackLayout.ts`): tracks, lanes, blocks
with start and end in seconds, transitions, markers, and the ruler's step
and labels. The component only multiplies by the scale. So the time
arithmetic is unit-tested in Vitest like the rest of `src/lib`, and the
component holds no timing logic of its own.

**Tracks and lanes.** Five fixed tracks, top to bottom: Text, Shapes,
Overlays, Video, Audio, with the video in the middle as Premiere and
Resolve put it. The Video track is always one lane: entries play one after
another by construction, and a transition is drawn as a hatched box over
the overlap it blends rather than moving either entry. Every other track
assigns lanes greedily: blocks in order of start (ties in project order),
each on the first lane whose last block has ended by its start, a new lane
when none has. That uses as few lanes as the busiest moment needs, and
never hides one element behind another. A shared edge (within a
millisecond) shares a lane. There is no "add a track" command: lanes
cover the stacking #1135 describes, and a command can follow if wanted.

**Compact.** Lanes are 22 px with a 20 px block, and the ruler is 22 px.
The zoom buttons sit in the corner above the track names, so there is no
toolbar row. The busiest project #1137 names (seven lanes) needs 176 px,
which fits a 250 px panel with its tab and a scroll bar.

**One scroll container.** The panel's own section scrolls (ADR 0008).
The track names stick to its left edge and the ruler to its top
(`position: sticky`), so both stay put while the tracks scroll, and the
scroll bars are the panel's own.

**Where it opens.** The panel's id is `tracks`, because `timeline` is
the Timeline List's id in every stored layout (#1136). It is not in the
default arrangement yet. View ▾ opens it as a tab in front of the
Timeline List (`HOME_STACKS` in `panelLayout.ts`), or beside everything
when the Timeline List is closed. #1137 had asked for it in the default
arrangement, behind the Timeline List. That would change every
default-layout test now, and #1143, which gives the default its new
shape (the Timeline in front, the Inspector on the right), would change
them all again. Changing the default once, in #1143, is the cheaper path,
and for the customer, whose browser already holds a saved layout, the
panel starts closed either way.

## Consequences

- Specs find blocks with `getByRole('list', { name: 'Video track' })` and
  `getByRole('listitem', { name: … })`, and measure them like any element.
- Later steps attach behaviour to existing elements: drag on a block,
  handles at its edges, `aria-selected` for selection. The playhead
  (#1138) is one more element positioned by the same scale.
- Thumbnails and waveforms on blocks are not drawn yet. `ClipThumbnail`
  and `AudioWaveform` fit inside a block when a step wants them.
- The zoom is not saved. The panel opens at Fit.
