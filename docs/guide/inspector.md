# Inspector

The selected element's settings, in a panel of their own. Select an element in the [Timeline](graphical-timeline.md#selecting) or the [Timeline List](timeline.md#selecting-an-element), and the Inspector shows its name, or a text overlay's words, in a field you can edit, and its settings in collapsible groups. These are the same controls its row in the Timeline List shows when it is expanded, so a change in either place is the same edit, and it shows in both at once. This page covers [opening the Inspector](#opening-the-inspector), [what it shows](#what-the-inspector-shows), [the Name and Content fields](#the-name-and-content-fields), [its groups](#the-inspector-s-groups) and [several elements at once](#several-elements-at-once).

## Opening the Inspector

**Where to find it.** **View ▾** › **Inspector**. Double-click a block in the [Timeline](graphical-timeline.md#selecting), or press **Enter** on a focused block. Or open a row's **⋯** menu in the Timeline List and choose **Properties**.

**What it does.** Opens the Inspector panel, or brings its tab to the front if it is stacked behind another panel. Double-clicking a block, pressing **Enter** on it or choosing **Properties** also selects that element, so the Inspector opens on it.

**Details.** Selecting an element does not open the Inspector. A single click on a block or a row only changes what an open Inspector shows, so a closed Inspector stays closed until you ask for it. In a new browser the Inspector is already open, down the right edge of the window at full height, a quarter of its width. On a narrow window, {{NARROW_WINDOW_PX}} px wide or less, it is a tab behind the Timeline at the bottom. Closed and opened again, it goes back where it was. In a layout saved before it was part of the starting layout, it opens where the starting layout puts it: on the right at a quarter of the width, or on a narrow window as a tab beside the Timeline List. Like any panel, it can be [moved](panels.md#moving-a-panel), [stacked](panels.md#stacking-panels), [resized](panels.md#resizing-a-panel) and [closed](panels.md#closing-and-reopening-a-panel).

**Related.** [Selecting an element](timeline.md#selecting-an-element) · [The ⋯ menu](timeline.md#the-menu) · [Closing and reopening a panel](panels.md#closing-and-reopening-a-panel) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## What the Inspector shows

**Where to find it.** The Inspector panel.

**What it does.** Shows the selected element's name and what kind of element it is (*Video clip*, *Still*, *Color slate*, *Gap*, *Audio track*, *Video overlay*, *Image overlay*, *Text overlay* or *Shape group*), then a [**Name** or **Content** field](#the-name-and-content-fields), followed by its settings. With nothing selected, it says **Select an element in the Timeline or the Timeline List to see its settings.** With several selected, it shows how many, as *2 elements*, and the settings they have in common: see [Several elements at once](#several-elements-at-once).

**Details.** Every kind of element on the timeline shows in the Inspector. A text overlay's name is the first line of its text, as its block in the Timeline shows it. An edit in the Inspector is an ordinary edit: [Undo](undo-redo.md) takes it back, and the Preview shows it at once. Controls that a [plugin](plugins.md) adds appear or disappear in the Inspector exactly as they do in the Timeline List row. With the Visual effects plugin turned off, for example, a picture effect's row reads *(unavailable)* in both places.

**Related.** [A row](timeline.md#a-row) · [Undo and redo](undo-redo.md)

## The Name and Content fields

**Where to find it.** The Inspector, under the element's name and kind, above its groups.

**What it does.** Edits what the main line of the element's Timeline List row edits. A text overlay shows **Content**: the words it shows. Every other kind shows **Name**: its name on the timeline.

**Details.** **Content** is the text row's own multi-line field: **Enter** starts a new line, and leaving the field commits, as described in [The properties](text-and-subtitles.md#the-properties). An emptied field keeps the words it had, since an overlay is never empty. The Inspector's heading names a text overlay by the first line of its words, as its block does, so the heading follows the change. **Name** follows the rules of the row's [Rename…](timeline.md#rename): **Enter** or leaving the field commits, **Esc** puts the name back, spaces at either end are dropped, and an empty name keeps the old one. A shape group is the exception: empty its name and leave the field, and it goes back to the name taken from its shapes. A text overlay has no Name field, because its words are its name, as in its row. Either change is one edit, which one [Undo](undo-redo.md) takes back, and the new name or words show at once in the heading, the Timeline List row, the Timeline's block and the Preview. A long name or a long paragraph scrolls or wraps inside the field rather than widening the panel. With several elements selected there is no Name or Content field.

**Related.** [Rename…](timeline.md#rename) · [The properties of a text overlay](text-and-subtitles.md#the-properties) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## The Inspector's groups

**Where to find it.** The Inspector, under the Name or Content field.

**What it does.** Arranges the element's settings in groups, each with a **▾** / **▸** to open or close it. Which groups an element has depends on its kind.

A **sequence element** (a video clip, still, color slate or gap):

- **Timing**: In and Out, with **Trim…**, **Cut…** and **Split…**, on a video clip; *Shows for* on a still or slate, and a slate's color; *Lasts* on a [gap](timeline.md#gaps), which has no other group but **Transition**.
- **Audio**: Volume, Mute, [Clean up voice](audio.md#clean-up-voice) and the fades, on a video clip.
- **Picture**: the [Picture ▸](timeline.md#picture) treatments (color, orientation, crop, background, spotlight and redaction), on a video clip or a still.
- **Effects**: the element's zooms, speed segments, pauses, picture effects and volume changes, and the [+ Effect ▾](timeline.md#effect) menu to add one.
- **Transition**: the transition into the next element, on every element but the last.

An **audio track**:

- **Timing**: *Starts at*, In and Out, with **Trim…**, **Cut…** and **Split…**.
- **Audio**: Volume, [Clean up voice](audio.md#clean-up-voice), the fades and [Duck others](audio.md#duck-others).
- **Effects**: its [volume changes](audio.md#volume-change), and **+ Effect ▾** to add one.

A **video or image overlay**:

- **Timing**: when it starts, and its In and Out on a video overlay or how long it shows on an image overlay.
- **Placement**: its **Rect** fields, and **Adjust visually…**.
- **Audio**: Volume, Mute, [Clean up voice](audio.md#clean-up-voice) and the fades, on a video overlay.
- **Picture**: the overlay's Picture ▸ treatments, which add its [shape mask](editing-video.md#shape-mask), [border](editing-video.md#overlay-border) and [shadow](editing-video.md#overlay-shadow).
- **Effects**: its zooms, [Moves](editing-video.md#overlay-move), speed segments, pauses, picture effects and volume changes, and **+ Effect ▾**.

A **text overlay**:

- **Timing**: *Shows at*, *Shows for* and the fades.
- **Placement**: its centre, and **Adjust visually…**.
- **Style**: the font, size, colour, bold and italic, as [The properties](text-and-subtitles.md#the-properties) describes them.

A **shape group**:

- **Timing**: *Shows at*, *Shows for*, its entrance and its fade-out, as [A group's timing and fades](shapes-and-annotations.md#a-group-s-timing-and-fades) describes them.
- **Shapes**: [the shapes in the group](shapes-and-annotations.md#the-shapes-in-a-group), **+ Add shape ▾** and **Draw shapes…**.

**Details.** Every group starts open except **Picture**, which starts closed, as it does in a row. In a Timeline List row, an overlay's Rect fields and its audio share one line, and so do a text overlay's timing and centre. The Inspector gives each its own group, but the fields are the same. The Inspector remembers which groups you opened or closed for each kind of element until you reload the page. Video clips, stills and slates count as one kind here, and so do video and image overlays. If you close **Audio** for one video clip, it is closed for the next one you select, and it is still closed if you close the Inspector and open it again. Opening or closing a group is not an edit, and the project does not save it.

**Related.** [Picture ▸](timeline.md#picture) · [+ Effect ▾](timeline.md#effect) · [Transitions](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom) · [Audio tracks](audio.md#audio-tracks) · [Text and subtitles](text-and-subtitles.md) · [Shapes and annotations](shapes-and-annotations.md)

## Several elements at once

**Where to find it.** The Inspector, with several elements [selected](graphical-timeline.md#selecting) in the Timeline or the Timeline List.

**What it does.** Shows how many are selected, as *2 elements*, and the settings they all have. Setting one gives every selected element that value, as one edit.

- **Volume and mute**: Volume, and Mute when every one of them has a mute. An audio track has none, so with a track selected there is no Mute. [Clean up voice](audio.md#clean-up-voice) is here too. Its box shows a dash when only some of them have it on, and ticking it leaves the **Mains** of those that had it alone.
- **Fades**: the sound's *Fade in* and *out*.

These two show when every selected element has sound: video clips, audio tracks and video overlays, in any mix. A still, a slate, an image overlay, a text overlay or a shape group has no sound, so with one of those selected neither group shows.

With only video clips, stills, video overlays and image overlays selected, in any mix, the Inspector shows their **Picture** group:

- **Color**: *brightness*, *contrast*, *saturation*, the look (*No look*, *Grayscale* or *Sepia*) and **Reset**.
- **Orientation**: *rotation* (0°, 90°, 180° or 270°), **Flip H**, **Flip V** and **Reset**.
- **Crop**, **Background fill**, **Spotlight** and **Redact**: what each of them has, and **Clear on all**. Background fill shows only with video clips and stills, since an overlay has none.

**Picture** starts closed, as one element's does. Beside its name it names each of these that any one of them has set, such as *Color* or *Crop*. A slate has no picture settings, so with one selected the group does not show.

With only [text overlays](text-and-subtitles.md) selected, the Inspector shows their style:

- **Placement**: the *centre*'s *x* and *y*.
- **Style**: Font, Size, Color, **Bold** and **Italic**.
- **Fades**: the text's [*Entrance*](text-and-subtitles.md#entrance) and [*Exit*](text-and-subtitles.md#exit), each with the time it takes.

With only [shape groups](shapes-and-annotations.md) selected, it shows their **Timing**: *Shows at*, *Shows for*, *Entrance*, the fade-in or draw-on length, and the fade-out.

**Details.** A field shows the value when every selected element has the same one. When they differ, the field is empty and reads *Mixed*. Font, Entrance, Exit, the look and *rotation* read *Mixed* too, and a check box such as Mute, **Bold**, **Italic** or **Flip H** shows a dash. A colour box cannot be empty, so a text Color that is mixed shows black with *Mixed* beside it. Typing a value and pressing **Enter**, or leaving the field, sets it on every one of them, and so does choosing a font, a colour, an entrance, an exit, a look or a rotation, even the one some of them already have. Each keeps its other settings: setting Volume leaves each element's Mute as it was, setting *Fade in* leaves each one's *out*, setting Size leaves each text's font, and setting *brightness* leaves each clip's look. The *rotation* is a menu here, not the **Rotate** button of one element: choosing 90° turns every one of them to 90°, rather than each a quarter turn further from where it was. **Reset** under Color or Orientation clears it on all of them. A fade longer than an element's sound or window is shortened to fit that element, as in its own row. On an imported subtitle, a style set this way [pins](text-and-subtitles.md#pinned-properties) that one property, as setting it in the subtitle's own row does. Switching the Entrance switches each text or shape group as its own row would: a fade-in becomes a slide or a draw-on of the same length and back. While the entrances differ, the length field is hidden, since it is a fade-in for some and another entrance's time for others. A text's Exit works the same way. The number fields have no slider here. The whole change is one edit, which one [Undo](undo-redo.md) takes back on every element. Crop, Background fill, Spotlight and Redact are each one whole setting, set over one element's picture, so they are shown whole: *None* when none of them has it, the setting when every one has the same, such as *keeps 90% × 100% on all*, *Blurred on all* or *2 regions on all*, and *Mixed* otherwise. Regions drawn alike on two elements count as the same. **Clear on all** removes the crop, the fill or the regions from every one of them, as one edit. To change the setting itself, select one element at a time, or use [Paste settings to all…](timeline.md#copy-settings-and-paste-settings). When they share no settings at all, as a text overlay and an audio track do, the Inspector says **These elements have no settings in common.**

**Related.** [Selecting in the Timeline](graphical-timeline.md#selecting) · [Selecting an element](timeline.md#selecting-an-element) · [Copy settings and Paste settings](timeline.md#copy-settings-and-paste-settings) · [Undo and redo](undo-redo.md) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section
