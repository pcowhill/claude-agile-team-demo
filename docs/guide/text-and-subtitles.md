# Text and subtitles

Words on the picture: titles, captions, labels and imported subtitles, each a **text overlay** — a block of text at a point in the frame for a window of time, drawn above everything else. This page covers [adding a title or text overlay](#adding-a-title-or-text-overlay), [its properties](#the-properties), [how it arrives](#entrance) and [how it leaves](#exit), [fading it in and out](#fade-in-and-fade-out), [how it renders](#how-text-renders) in the preview and the export, [importing subtitles](#subtitles-from-an-srt-file) from an `.srt` file, [the default subtitle style](#the-default-subtitle-style) that restyles them all at once, and [pinned properties](#pinned-properties). Placing the block by dragging it instead of typing its centre is the [visual text editor](visual-editors.md#what-each-editor-shows). Where the Text section sits among the timeline's rows is on [Timeline List](timeline.md#the-five-sections).

## Adding a title or text overlay

**Where to find it.** Timeline List header › **Add ▾** › **Text overlay**.

**What it does.** Adds a title reading *Title* to the Text section, centred in the frame, showing from the start of the video for {{DEFAULT_TEXT_DURATION}} s.

**Details.** The new overlay is white sans-serif at {{DEFAULT_TEXT_SIZE_PERCENT}} % of the frame's height, neither bold nor italic, with no fade. It needs no import — text is typed, not placed from the library — and adding it is one undo step. Its row shows its content — collapsed, the text on one line — so the words you type are how the row is told apart; text rows have no Rename…, since the content is the name. Take it off the timeline with the row's **✕**, which asks first. For a ready-made title — a lower third with a name and a role, a chapter card, an end card, a before / after pair of labels, a call-out or a numbered step — enable the [Title templates](plugins.md#title-templates) plugin, which places one as ordinary text overlays and a shape group.

**Related.** [The properties](#the-properties) · [Add a title](quick-start.md#5-add-a-title) · [The header](timeline.md#the-header) · [Title templates](plugins.md#title-templates) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## The properties

**Where to find it.** The expanded text row in the Text section. The [Inspector](inspector.md) shows the same properties for a selected text overlay: **Content** at the top, and the rest in its groups.

**What it does.** Holds every property of the overlay; each committed change is one undo step.

**Details.**

- **Content** is a multi-line field: a line break in the field is a line break in the frame, and lines are never wrapped for you, so a long caption is broken where you break it. An overlay is never empty.
- **Shows at** is the second of the video the text appears, and **Shows for** how many seconds it stays. Anything past the end of the sequence is cut off there, like every element. [Cut out marked range](editing-video.md#cut-out-marked-range) moves text after the range earlier with the picture, and shortens or removes text the range overlaps.
- **centre** is two fractions, *x* and *y*, of the frame's width and height, 0 to 1, naming the block's centre — so the block keeps its place when the output frame changes. **Adjust visually…** beside them opens the [visual text editor](visual-editors.md#what-each-editor-shows).
- **Entrance** is how the text arrives and **Exit** how it leaves, each with the seconds it takes in **over** beside it; see [Entrance](#entrance), [Exit](#exit) and [Fade-in and fade-out](#fade-in-and-fade-out).
- **Font** offers four curated stacks — *Sans-serif*, *Serif*, *Monospace* and *Display* — chosen because every browser has a font for each, so the export draws what the preview showed. The [Font pack](plugins.md#font-pack) plugin adds ten more faces after them, served by this site, such as a rounded, a handwritten and a pixel face. The menu shows each font's name in that font, so you can see a face before you choose it: a click on the menu, or **Alt+↓**, **F4**, **Space** or **Enter** while it has focus, opens a list of the names, each drawn in its own font. In the list, **↑** and **↓** move, typing the first letters of a name jumps to it, and **Enter** or a click chooses; **Esc** or a click elsewhere closes it unchanged. With the list closed, **↑** and **↓** and typing a letter change the font directly, as in any drop-down.
- **Size** is the line height as a fraction of the frame's height, from {{MIN_TEXT_SIZE_PERCENT}} % to {{MAX_TEXT_SIZE_PERCENT}} %; a value in the field's step. Lines of a multi-line block are spaced at {{TEXT_LINE_HEIGHT}} × the size.
- **Color** is any colour, and **Bold** and **Italic** are two toggles.

The number fields commit on Enter or when you leave them; in Firefox, a click on a field's arrows commits at once. The row's ⋯ menu offers [Duplicate](timeline.md#duplicate) (the copy starts where the original ends), [Copy settings and Paste settings](timeline.md#copy-settings-and-paste-settings), which carry the *Text style* group (font, size, colour, bold, italic, entrance, exit, fades) between text rows, [Paste settings to all…](timeline.md#paste-settings-to-all), which carries it onto every text row at once, [Save style… and Apply style](timeline.md#save-style-and-apply-style), which keep it under a name for any project, and **Remove**, as the row's ✕ does.

**Related.** [Entrance](#entrance) · [Exit](#exit) · [Fade-in and fade-out](#fade-in-and-fade-out) · [Visual editors](visual-editors.md) · [The output frame](concepts.md#the-output-frame) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Entrance

**Where to find it.** The text row › **Entrance**, then **over**, the time it takes in seconds.

**What it does.** Chooses how the text arrives at the start of its window.

**Details.**

- **Fade in** is how every text arrives until you choose another. Its time starts at zero, which makes the text appear at once; see [Fade-in and fade-out](#fade-in-and-fade-out).
- **Slide up** starts the text one line height below its place, invisible. It rises into place as it fades in, quickly at first and slowing as it settles.
- **Pop** starts the text small and invisible. It grows quickly about its centre to a little over its size, then settles back to it.
- **Typewriter** shows the letters one after another, the first at once, each for an equal share of the time. The text does not move as it types: a letter appears where it stands in the finished text, its line and centring included. A space takes its turn like a letter. The letters do not fade.

When the entrance is over, the text is exactly where it would be, at exactly the size it would have, with no entrance at all. A text has one entrance, so each of the other three takes the fade-in's place. Switching carries the time over, so a fade-in of 0.8 s becomes a slide of 0.8 s and back; from a fade-in of zero, the entrance takes {{DEFAULT_TEXT_ENTRANCE}} s. The entrance and the [exit](#exit) together never exceed the time the text shows: the entrance keeps its time and the exit takes what is left. The preview and the export draw it the same way.

[Copy settings](timeline.md#copy-settings-and-paste-settings), Duplicate and a [saved style](timeline.md#save-style-and-apply-style) carry the entrance with the rest of the look. Imported subtitles arrive at once, and [the default subtitle style](#the-default-subtitle-style) does not change that; give a cue an entrance in its own row. A version of the editor from before entrances refuses a project that has one, and says it comes from a newer version. So does one from before *Typewriter*, for a project that uses it.

**Related.** [Exit](#exit) · [The properties](#the-properties) · [Fade-in and fade-out](#fade-in-and-fade-out) · [Shapes: drawing the shapes on](shapes-and-annotations.md#drawing-the-shapes-on)

## Exit

**Where to find it.** The text row › **Exit**, then **over**, the time it takes in seconds.

**What it does.** Chooses how the text leaves at the end of its window. Each exit is an [entrance](#entrance) played backwards.

**Details.**

- **Fade out** is how every text leaves until you choose another. Its time starts at zero, which makes the text disappear at once; see [Fade-in and fade-out](#fade-in-and-fade-out).
- **Slide down** lowers the text by one line height as it fades out, slowly at first and then faster.
- **Pop** swells the text a little over its size, then shrinks it quickly about its centre until it is gone.
- **Typewriter** takes the letters away one after another, the last first, each for an equal share of the time. The rest of the text does not move, and the first letter stays until the window ends.

The entrance and the exit are chosen apart, so a text can slide up and then pop away. As with an entrance, switching carries the time over: a fade-out of 0.8 s becomes a slide of 0.8 s and back, and from a fade-out of zero the exit takes {{DEFAULT_TEXT_ENTRANCE}} s. The exit takes what time the entrance leaves it. An entrance that lasts as long as the text shows leaves none, and the menu then reads **Fade out**; shorten the entrance to choose another. The preview and the export draw it the same way.

Copy settings, Duplicate and a saved style carry the exit as they carry the entrance, and imported subtitles arrive without one. A version of the editor from before exits refuses a project that has one, and says it comes from a newer version.

**Related.** [Entrance](#entrance) · [The properties](#the-properties) · [Fade-in and fade-out](#fade-in-and-fade-out)

## Fade-in and fade-out

**Where to find it.** The text row › **over** beside **Entrance** while that is **Fade in**, and **over** beside **Exit** while that is **Fade out**.

**What it does.** Ramps the text's opacity from invisible to full over the first seconds of its window, and back to invisible over the last.

**Details.** Both are in seconds and both start at zero, which is an instant appearance and disappearance. The ramps are linear. Together they never exceed the overlay's duration: the fade-in is clamped to the duration and the fade-out to what remains, so the two meet at full opacity but never overlap. The same envelope is drawn by the preview and by the export. The fade-in is one of four [entrances](#entrance) and the fade-out one of four [exits](#exit): with another chosen, its time stands in the fade's place, and the other fade works as before.

**Related.** [Entrance](#entrance) · [Exit](#exit) · [The properties](#the-properties) · [Audio: fade-in and fade-out](audio.md#fade-in-and-fade-out) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## How text renders

**Where to find it.** Nothing to operate; how the preview and the export draw an overlay.

**What it does.** Draws the block above the composed frame — above the sequence, its transitions and zooms, above the overlay layers, and above [shapes](shapes-and-annotations.md#how-shapes-render) — for its window, in the preview and identically in the exported file.

**Details.** Size and position are fractions of the output frame, so an overlay keeps its proportion and its place whatever the frame's pixel size, and the export draws it at the output resolution with the same font, size, position, entrance, exit and fade envelope the preview used. Frame snapshots and the GIF and WebP plugin formats draw through the same rule. The block is measured from its text under its font, not stored — its width is whatever the widest line comes out as — which is why the visual editor can put a handle exactly on the text you see.

**Related.** [Preview and playback](preview-and-playback.md) · [The output frame](concepts.md#the-output-frame)

## Subtitles from an .srt file

**Where to find it.** Timeline List header › **Add ▾** › **Subtitles from .srt file…**.

**What it does.** Reads a standard SubRip `.srt` file and lands every cue as an ordinary text overlay, timed to the cue.

**Details.** Each cue becomes a text overlay that starts at the cue's start, lasts until its end, and carries the cue's text with its line breaks; it is marked as a subtitle so the [default subtitle style](#the-default-subtitle-style) governs its look. New cues take that style — by default a caption at {{SUBTITLE_DEFAULT_SIZE_PERCENT}} % of the frame's height, white sans-serif, centred horizontally and {{SUBTITLE_DEFAULT_Y_PERCENT}} % of the way down the frame. The whole import is one undo step, and every imported cue is afterwards an individual overlay, editable like any other.

The reader is forgiving: a byte-order mark, any line-ending convention, extra blank lines, out-of-order or missing cue numbers, `.` instead of `,` before the milliseconds, and HTML-like tags or `{\an8}`-style positioning codes inside the text are all tolerated (the tags are stripped). A block that still cannot become a cue is skipped, and the library's failure list says so — *Imported 12 subtitles from "talk.srt" but skipped 1 cue block: …* with the block's number and the reason. A file with no usable cue at all is reported as *No subtitle cues found* and adds nothing. Importing subtitles also opens the Subtitle style disclosure so the style is one click away.

**Related.** [The default subtitle style](#the-default-subtitle-style) · [The failure list](media-library.md#the-failure-list) · [Undo and redo](undo-redo.md)

## The default subtitle style

**Where to find it.** The **Subtitle style** disclosure under the timeline header — present once the timeline holds any text overlay, opened by a click, and opened for you when subtitles are imported.

**What it does.** Restyles every imported subtitle at once: the style new cues take, and the style every subtitle's unpinned properties follow.

**Details.** The disclosure holds **Font**, **Size**, **Color**, **Bold**, **Italic** and the two **centre** fractions, *x* and *y* — the text-overlay style surface, without timing or content, which are each cue's own. Every change commits the whole style as one undo step, and rewrites the matching property on every subtitle overlay that has not [pinned](#pinned-properties) it. **Reset** returns to the built-in style, and is disabled while the project already uses it. The default subtitle style is part of the project: it saves in the file and the autosave, and a project that never changed it saves nothing for it. The entrance, the exit and the fades are not part of the subtitle look; set them per cue.

**Related.** [Subtitles from an .srt file](#subtitles-from-an-srt-file) · [Pinned properties](#pinned-properties) · [What is saved where](concepts.md#what-is-saved-where) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Pinned properties

**Where to find it.** Nothing to operate; what happens when one subtitle is edited by hand.

**What it does.** Lets one cue differ from the default style without losing the default for the rest of its properties.

**Details.** Editing a style property on one imported subtitle — its font, size, colour, bold, italic, or centre — pins that property on that cue: later changes to the default subtitle style leave it alone, while the cue's other properties keep following the default. A drag in the [visual text editor](visual-editors.md#what-each-editor-shows) pins the position exactly as typing the centre would, and pasting *Text style* onto a subtitle pins each property the paste changed. A property is pinned by an edit that actually changes it; committing the value it already had pins nothing. Which properties are pinned saves with the project. Text overlays you added yourself have no default to follow, so nothing about them is pinned or unpinned.

**Related.** [The default subtitle style](#the-default-subtitle-style) · [Copy settings and Paste settings](timeline.md#copy-settings-and-paste-settings)
