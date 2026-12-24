# Preview and playback

The preview panel shows the video as it will export, at the instant the **playhead** stands on, and plays it. This page covers [the stage and its View ▾ menu](#the-stage-and-the-view-menu), [full screen](#full-screen), [the transport](#the-transport), [keyboard control](#keyboard-control), [jumping to cuts](#jumping-to-cuts), [snapping on release](#snapping-on-release), the export [marks](#export-marks) and [Loop](#loop), [chapter markers](#chapter-markers), the [Frame ▾](#the-frame-menu) menu, [previewing a library clip](#previewing-a-library-clip) on its own, and [when the shortcuts pause](#when-the-shortcuts-pause). What the preview shows is what the export contains — see [The output frame](concepts.md#the-output-frame).

## The stage and the View ▾ menu

**Where to find it.** The **Preview** panel beside the media library; **View ▾** in its header holds [Full screen](#full-screen).

**What it does.** Shows the composed frame — the sequence with its transitions, zooms and picture treatments, the overlays and the text — letterboxed into the output frame's shape.

**Details.** The stage keeps the output frame's aspect, so a portrait or square canvas shows as such. The picture is the largest frame of that shape that fits inside the panel: a wide frame in a tall panel, or the reverse, leaves bands either side. To make the picture bigger, make the panel bigger by dragging its dividers; see [Resizing a panel](panels.md#resizing-a-panel). If the panel is made very short, the picture keeps a usable height and the panel scrolls instead. An empty timeline shows a placeholder instead of a stage.

**Related.** [Full screen](#full-screen) · [Resizing a panel](panels.md#resizing-a-panel) · [The output frame](concepts.md#the-output-frame)

## Full screen

**Where to find it.** The Preview panel's **View ▾** › **Full screen**; or **F**.

**What it does.** Shows the composed picture alone, filling the screen, as a video player's full screen does: the browser's tabs and address bar go, and so do the editor's panels, the transport and the seek bar.

**Details.** The picture is the same one the stage shows — the sequence with its transitions, zooms and picture effects, the overlays and the text — scaled up to the largest frame of the output frame's shape the screen holds, with black bands either side or above and below where the shapes differ. The keys keep working: **Space** plays and pauses, the arrows step, and the other [transport keys](#keyboard-control) do what they do on the page. **?**, **F1** and **X** open something beside the picture — the cheat sheet, this guide, the cut's confirmation — so they leave full screen first. **Esc** or **F** leaves full screen, back to the panels as you left them, with the playhead where it was.

Full screen is never remembered, and entering or leaving it leaves the panels' sizes as they were. It is greyed out, with the reason in its tooltip, when there is nothing to show — an empty timeline, or while a [library clip is previewed](#previewing-a-library-clip) in place of the sequence — and in a browser that does not allow full screen on this page, as when the editor is embedded in another page that has not allowed it.

**Related.** [The stage and the View ▾ menu](#the-stage-and-the-view-menu) · [Keyboard control](#keyboard-control)

**Shortcuts.** F (enter and leave) · Esc (leave).

## The transport

**Where to find it.** The row under the stage.

**What it does.** Plays, pauses and positions the playhead, and holds the marks, Loop, Review speed and the Frame ▾ menu.

**Details.** From left to right: **Play** / **Pause**; **⏮** and **⏭**, which [jump to the previous or next cut](#jumping-to-cuts); **⇥** and **⇤**, which set the export [marks](#export-marks); **↻ Loop**; **Review speed**, which sets [how fast the preview plays](#review-speed); and, while marks are set, **✕ Marks** to clear them. Below runs the **seek bar**: dragging it scrubs the picture live, and releasing commits the position and may [snap it to a cut](#snapping-on-release). With the slider focused, its own arrow keys step it by its own small step, never snapping, so a position just beside a cut can still be reached. The **readout** shows the position and the total as minutes and seconds — hours appear past an hour — and names the chapter marker under the playhead, if any, and the [review speed](#review-speed) while it is not 1×. The **now-playing line** says which entry is playing — *Clip 2 of 5: interview.mp4* — and, inside a transition, the entry it is blending into and the transition's name. The **Frame ▾** menu is in the same row.

**Related.** [Keyboard control](#keyboard-control) · [The Frame ▾ menu](#the-frame-menu)

## Keyboard control

**Where to find it.** Anywhere on the page while no field, slider or dialog has the keys.

**What it does.** Drives the transport without the mouse.

**Details.**

- **Space** plays and pauses.
- **←** and **→** step the playhead {{STEP_SECONDS}} s; with **Shift**, {{LARGE_STEP_SECONDS}} s. Both sizes are yours to change in [Settings](settings.md#step-sizes-playhead-nudge-and-jump), and this page shows the values in force.
- **Home** and **End** jump to the sequence's start and end. At the end the preview shows the video's last frame, as it does when playing stops there: a text, an overlay or a [redaction](editing-video.md#redact-a-region) that lasts to the end is still on it.
- **↑** and **↓** [jump to the previous and next cut](#jumping-to-cuts).
- **I** and **O** set the export [marks](#export-marks) in and out at the playhead.
- **M** adds a [chapter marker](#chapter-markers) at the playhead.
- **Q** and **W** [trim the clip under the playhead](editing-video.md#trimming) to start or end there.
- **X** [cuts the marked range out](editing-video.md#cut-out-marked-range) of the sequence.
- **R** steps the [review speed](#review-speed) through 0.5× · 1× · 1.5× · 2×, wrapping round.
- **F** shows the preview [full screen](#full-screen), and leaves it again.
- **?** opens the keyboard cheat sheet, **F1** the user guide; **Esc** leaves a [previewed library clip](#previewing-a-library-clip).

Undo and redo have their own keys on [Undo and redo](undo-redo.md#undo-and-redo). The same list, with the step sizes in force, is **Help ▾** › **Keyboard shortcuts…**.

**Related.** [When the shortcuts pause](#when-the-shortcuts-pause)

**Shortcuts.** Space · ← / → · Shift + ← / → · Home / End · ↑ / ↓ · I / O · M · Q / W · X · R · F · ? · F1 · Esc.

## Jumping to cuts

**Where to find it.** The transport's **⏮** and **⏭**, or **↑** and **↓**.

**What it does.** Puts the playhead exactly on the previous or next edit point.

**Details.** The edit points are the sequence's start and end, every cut between two entries, both edges of a transition's blend, and every chapter marker inside the sequence. From exactly on one, a jump moves to the adjacent one rather than staying put; at either end the jump stays there. These are the same instants Split at playhead, Freeze frame and the marks act on, so a mark set after a jump lands exactly on the cut.

**Related.** [Snapping on release](#snapping-on-release) · [Split at playhead](editing-video.md#split-at-playhead) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Snapping on release

**Where to find it.** The seek bar, when you let go.

**What it does.** Lands a seek that ends near an edit point exactly on it, so a cut can be found by hand.

**Details.** The reach is {{SNAP_PIXELS}} px of the slider's travel, whatever the sequence's length, so it feels the same on a ten-second and a ten-minute video. A snap shows a brief tick on the bar at the point it landed on. Scrubbing is never snapped while you drag, and a position already on an edit point is left alone. Hold **Alt** as you release to place the playhead freely, the same bypass the visual editors' guides use.

**Related.** [Jumping to cuts](#jumping-to-cuts) · [Snapping and guides](visual-editors.md#snapping-and-guides)

## Export marks

**Where to find it.** The transport's **⇥** (mark in) and **⇤** (mark out), or **I** and **O**; **✕ Marks** clears both.

**What it does.** Bounds a range of the sequence, so the export dialog can export just that range, or [Cut out marked range](editing-video.md#cut-out-marked-range) can remove it.

**Details.** Each mark is set at the playhead and shows at once as a bracket on the seek bar — opening right for in, left for out — so a lone mark is visible too. While the in mark lies before the out mark, the span between them is highlighted in amber and is the **marked range**: the [export dialog's Range line](export.md#the-range-line) offers it in every format, GIF and MP3 included. An inverted pair, or a single mark, is no range. A mark inside a transition or an effect exports exactly what the preview shows at that instant — mid-blend if that is where it sits, with no snapping. Marks are session-only: they are never saved into the project file and are gone after a reload.

**Related.** [Loop](#loop) · [What is saved where](concepts.md#what-is-saved-where) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Loop

**Where to find it.** The transport's **↻ Loop** toggle.

**What it does.** Plays the marked range on repeat — or the whole sequence when no range is marked.

**Details.** With a valid marked range, reaching the out mark jumps back to the in mark and keeps playing until you pause; the out mark's own frame is never played twice. **Play** from outside the range starts at the in mark; from inside it, where the playhead is. With no valid range, the whole sequence loops instead of stopping at its end. Loop is session-only like the marks, and turning it on or off is not an edit.

**Related.** [Export marks](#export-marks) · [Visual editors: Loop](visual-editors.md#loop) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Review speed

**Where to find it.** The transport's **Review speed** drop-down, beside **↻ Loop**.

**What it does.** Plays the preview at **0.5×**, **1×**, **1.5×** or **2×**, for finding a moment in a long take without watching it at length.

**Details.** It changes the *watching*, never the video: nothing about it reaches an export, a saved frame or the project file, and it returns to 1× when the page is reloaded — Loop and the export marks are session-only in exactly the same way. While the rate is not 1× it is shown beside the playhead's time, so a preview running fast reads as a choice rather than a fault. **R** steps through the four rates and wraps round.

It **multiplies** with a clip's own [speed segment](editing-video.md#speed-segments-and-pauses): a clip already slowed to 0.5× reviewed at 2× plays at 1×, and one sped up to 2× reviewed at 2× plays at 4×. Everything the preview plays takes the rate together — the sequence, audio tracks, video overlays, and the time a [still](timeline.md#the-header) or a [pause](editing-video.md#speed-segments-and-pauses) holds for — so the picture and the sound stay in step. Voices keep their pitch, as the browser's own fast playback does.

**Related.** [Loop](#loop) · [The transport](#the-transport) · [Speed segments and pauses](editing-video.md#speed-segments-and-pauses) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Chapter markers

**Where to find it.** **Frame ▾** › **Add chapter marker at playhead**, or **M**; the numbered ticks under the seek bar.

**What it does.** Names points of the sequence — chapters a viewer can be told about — and makes them edit points the keys jump to.

**Details.** Adding a marker places it at the playhead, rounded to the millisecond, named *Chapter N* where N counts the markers so far, and opens its name for editing: Enter commits, Escape or an empty name keeps the default. Adding on an instant that already has a marker reopens that marker's name instead of doubling it. Each marker inside the sequence is a small numbered tick under the seek bar's track; its name is the tick's hover title and accessible name, and the readout appends the name while the playhead stands on it. The tick is a menu: **Rename…**, **Move to playhead** and **Remove**. Markers are edit points — ↑ / ↓ land on them and a released seek snaps to them. A marker is at a time of the sequence, not attached to a clip, so it stays where it is when clips around it are edited — except by [Cut out marked range](editing-video.md#cut-out-marked-range), which moves the markers after the range earlier with the picture and removes those inside it; one that ends up past the sequence's end is kept but not drawn, and the readout says how many are. Markers are part of the project — saved in the file and the autosave, restored on open — and adding, renaming, moving and removing one are each one undo step.

**Related.** [Jumping to cuts](#jumping-to-cuts) · [What is saved where](concepts.md#what-is-saved-where) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

**Shortcuts.** M adds a marker at the playhead.

## The Frame ▾ menu

**Where to find it.** The end of the transport row.

**What it does.** Holds the actions that act on the frame under the playhead.

**Details.**

- **Split at playhead** cuts the entry under the playhead in two; disabled at a boundary and inside a transition's blend. See [Split at playhead](editing-video.md#split-at-playhead).
- **Cut out marked range** (X) removes the time between the marks; disabled without a marked range, with a mark inside a transition's blend, or over the whole video. See [Cut out marked range](editing-video.md#cut-out-marked-range).
- **Save frame as PNG…** downloads the exact frame under the playhead as a PNG at the output resolution, composed through the export's own draw path — transitions mid-blend, zooms, colour, orientation, overlays, shapes and text as an export of that instant would have them. Disabled while the timeline is empty, and while a snapshot is already being taken. A browser whose canvas cannot apply filters refuses to save a frame from a timeline with colour adjustments, or with a picture effect that filters the picture such as a [Blur](editing-video.md#vignette-and-blur) or [Old film](editing-video.md#old-film), as it refuses to export one; see [Colour adjustments](editing-video.md#colour-adjustments).
- **Freeze frame — split & hold** and **Freeze frame — append after clip** capture the frame as a still on the timeline; disabled where a split would be. See [Freeze frame](editing-video.md#freeze-frame).
- **Add chapter marker at playhead** (M); disabled while the timeline is empty. See [Chapter markers](#chapter-markers).

**Related.** [Editing video](editing-video.md)

## Previewing a library clip

**Where to find it.** Media library › a row's **▶**, or a double-click on the clip's name or thumbnail.

**What it does.** Shows one clip alone in the preview panel, without placing it on the timeline.

**Details.** The panel switches to the clip with its own transport, and **Back to sequence** or **Esc** returns to the sequence exactly where it was. While a clip is previewed, **Space**, **←** / **→** and **Home** / **End** drive the previewed clip, not the sequence; **↑** / **↓**, **I**, **O**, **M**, **Q**, **W** and **X** do nothing, since there is no sequence to jump in, mark, trim or cut; **?** and **F1** still open the cheat sheet and the guide. The full account is on [Media library](media-library.md#preview-a-clip).

**Related.** [Preview a clip](media-library.md#preview-a-clip) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

**Shortcuts.** Esc returns to the sequence.

## When the shortcuts pause

**Where to find it.** Nothing to operate; the rule every transport key follows.

**What it does.** Keeps a key from doing two things at once.

**Details.** The transport keys do nothing while you are typing in a text field — a space belongs to the sentence — and while a button, slider, drop-down or link has focus and would answer the key itself: Space presses a focused button, the arrows move a focused slider. They also do nothing while any dialog is open — the export dialog, a removal confirmation, the project dialogs, the cheat sheet. Move focus off the control, or close the dialog, and the keys are back. Ctrl+Z and Ctrl+Shift+Z wait behind a dialog like every other key; inside text fields they are the browser's own text undo.

**Related.** [Keyboard control](#keyboard-control) · [Undo and Redo](undo-redo.md#undo-and-redo)
