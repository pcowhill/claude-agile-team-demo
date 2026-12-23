# Timeline List

The arrangement: what plays, when, and how. This page is the map of the panel — its [five sections](#the-five-sections), the [header controls](#the-header), the [anatomy of a row](#a-row), [selecting an element](#selecting-an-element), the [⋯ menu](#the-menu) with [Duplicate](#duplicate), [Copy settings and Paste settings](#copy-settings-and-paste-settings), [Paste settings to all…](#paste-settings-to-all), [saved styles](#save-style-and-apply-style) and [Rename…](#rename), the [Picture ▸](#picture) group, the [+ Effect ▾](#effect) menu, [gaps](#gaps) in the sequence, and [collapsing and folding](#collapsing-rows-and-folding-sections). What the controls inside a row do to the picture is on [Editing video](editing-video.md); dragging instead of typing is on [Visual editors](visual-editors.md). The words — element, entry, track, overlay — are defined in [Concepts](concepts.md#the-five-sections-of-the-timeline).

## The five sections

**Where to find it.** The Timeline List panel, below the library and the preview; each section has a titled heading.

**What it does.** Groups every element by what it is.

**Details.**

- **Sequence** — the video's spine: video clips, still images and colour slates, playing one after another in the order listed, with no space between them unless you add a [gap](#gaps). Transitions sit on the boundary between two entries; a [fade in from black](editing-video.md#fade-in-from-black-and-fade-out-to-black) can sit above the first entry, and a fade out to black below the last. The sequence's length, less the transitions that overlap it, is the video's length — the **Total** in the header.
- **Audio** — audio tracks: sound clips placed at a start time, trimmed, overlapping freely.
- **Overlays** — overlay layers: a video or an image inside a rectangle of the frame, with a start time and its own trim or duration.
- **Shapes** — [shape groups](shapes-and-annotations.md): rectangles, ellipses, arrows and numbered badges drawn on the picture, appearing and disappearing together for a window of time.
- **Text** — text overlays: titles, captions and imported subtitles, each a block of text at a point in the frame for a window of time.

A section with nothing in it shows a short hint instead of rows. Anything that would play past the end of the sequence is cut off there.

**Related.** [Concepts](concepts.md#the-five-sections-of-the-timeline) · [Put them on the timeline](quick-start.md#2-put-them-on-the-timeline) · [Add](media-library.md#add)

## The header

**Where to find it.** The top line of the Timeline List panel.

**What it does.** Holds the controls that act on the whole timeline rather than on one row.

**Details.** From left to right: **Undo** and **Redo**; the **▲** and **▼** pair that collapses or expands every row; **Add ▾**; **Match levels**; the **Total**; and **Canvas**. Beneath the header, the **Match levels** report shows after a run, the **Subtitle style** disclosure appears once the timeline holds any text overlay, and the [**Progress bar**](shapes-and-annotations.md#progress-bar) row once the project has a progress bar.

- **Undo** and **Redo** walk the history of edits back and forward — the last {{HISTORY_LIMIT}} edits are kept. The same two buttons, **↺** and **↻**, are always at the top of the window, beside **💾**. Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) do the same — Cmd on a Mac — except while typing in a text field, where the shortcut stays the browser's own text undo, and while a dialog is open, where the keys wait like every other shortcut. What counts as an edit is in [Concepts](concepts.md#edits-and-everything-else).
- **Add ▾** adds an element that needs no import: **Color slate**, a solid colour of any shade with an adjustable duration; [**Gap**](#gaps), {{DEFAULT_GAP_DURATION}} s where nothing plays, at the playhead; **Text overlay**, a title reading *Title* in the centre of the frame for {{DEFAULT_TEXT_DURATION}} s; [**Shape group**](shapes-and-annotations.md#adding-a-shape-group), one red ellipse in the middle of the frame for {{DEFAULT_SHAPE_GROUP_DURATION}} s from the playhead; [**Progress bar**](shapes-and-annotations.md#progress-bar), a bar along the bottom of the video that fills as it plays, greyed out once the project has one; and **Subtitles from .srt file…**, which lands every cue of a subtitle file as a text overlay timed to it. With the [Title templates](plugins.md#title-templates) plugin enabled, **Title template…** follows them: a lower third, a chapter card, an end card, a before / after pair of labels, a call-out or a step badge, placed at the playhead as ordinary text overlays and a shape group.
- [**Match levels**](audio.md#match-levels) measures the sound of every video entry, video overlay and audio track, and sets each one's Volume toward the target in Settings, as one undo step. A line under the header reports how many it set and names any it held back.
- **Total** is the video's length: the sequence's entries end to end, less the transitions that overlap them.
- **Canvas** fixes the output frame's aspect — **Landscape 16:9**, **Portrait 9:16**, **Square 1:1** or **Portrait 4:5** — or leaves it at **Auto (match sources)**, where the frame follows the largest source. A fixed preset yields the smallest frame of that aspect that still contains every source, so nothing is downscaled; clips that do not fit letterbox into it. The preset saves with the project. [The output frame](concepts.md#the-output-frame) has the rule in full.
- **Subtitle style** restyles every imported subtitle at once — font, size, colour, bold, italic and position — and opens itself when subtitles are imported. A property edited on one cue is pinned and keeps its value through later changes to the default.

**Related.** [Edits and everything else](concepts.md#edits-and-everything-else) · [The output frame](concepts.md#the-output-frame)

**Shortcuts.** Ctrl+Z / Cmd+Z undoes; Ctrl+Shift+Z, Ctrl+Y / Cmd+Shift+Z, Cmd+Y redoes.

## A row

**Where to find it.** Every element in every section is one row.

**What it does.** Shows where the element plays and holds every control that adjusts it.

**Details.** The **main line** carries the row's **▾** (expand or collapse), its name — double-click it to rename where renaming is offered — a thumbnail, on a sequence entry **↑** and **↓** to move it up or down the sequence, **✕** to take it off the timeline, and the **⋯** menu. Tracks and overlays have no ↑ and ↓: their start field places them in time instead. Removing asks for confirmation first; the clip stays in the library. In a window too narrow for all of that on one line, the **↑ ↓ ⋯ ✕** cluster moves to a second line together, so the row never widens the editor past the window.

Under the main line runs the **coverage bar**: where the element plays within the video, drawn against the sequence's whole length, each section in its own colour, with anything past the video's end clamped since it never plays. A sound-bearing bar — an audio track, a video entry, a video overlay — draws its clip's waveform; stills, slates and clips whose sound cannot be decoded keep a plain bar.

The **thumbnail** on a video entry or video overlay is the first frame of its trimmed range, recaptured when the in point changes; an image shows itself, a slate its colour. While a frame is being captured, a dark box of the same size holds its place, so the row keeps its height and nothing around it moves. Thumbnails are recomputed from the media and never stored in a project file.

**Expanded**, a row shows its groups: the timing fields (In and Out for a clip, with **Trim…**, **Cut…** and **Split…** beside them on a video sequence entry, video overlay or audio track; *Shows at* and *Shows for* on an image overlay, a text overlay or a shape group; *Shows for* on a still or slate, *Lasts* on a gap; *Starts at* on an audio track or video overlay), the audio fields where the element has sound (Volume, Mute, Clean up voice, Fade in and out), the [Picture ▸](#picture) disclosure on a video or image, on a sequence entry the transitions, and on a sequence entry or overlay the [+ Effect ▾](#effect) menu. The number fields commit on Enter or when you leave them, and each carries a slider — see [The slider beside each number](editing-video.md#the-slider-beside-each-number). Each number field shows its unit inside the box, right after the number — **s** for seconds, **%** for percent, **px** for pixels, **×** for a speed or a zoom's scale — and a field that holds a plain number, such as a volume (0 to {{MAX_VOLUME}}) or a centre (fractions from 0 to 1), shows none. An overlay's placement, its **Rect** and a Move's destination, is in percent of the frame. With [Time fields](settings.md#time-fields) set to minutes and seconds, a seconds field shows `1:23.500` instead, with no **s**.

**Related.** [Trimming](editing-video.md#trimming) · [Selecting an element](#selecting-an-element) · [Collapsing rows and folding sections](#collapsing-rows-and-folding-sections)

## Selecting an element

**Where to find it.** Click a row's main line, or its coverage bar, anywhere but on a control.

**What it does.** Selects that element. Its row is outlined and tinted, and its block in the graphical [Timeline](graphical-timeline.md#selecting) is ringed, since the two panels share one selection. Selecting a block there highlights the row here, and scrolls the list to it when the list is showing.

**Details.** The controls on the main line do what they always did and select nothing: **▾**, **↑**, **↓**, **✕** and **⋯**, and double-clicking the name still renames it. Opening a row's [visual editor](visual-editors.md) with **Adjust visually…** or **Draw shapes…** selects the row too. A click on another row moves the selection to it. To select several elements, hold **Ctrl** (**Cmd** on a Mac) and click each row: the click adds a row to the selection, or takes it out if it was already selected. **Shift**-click selects every row of the same section, such as *Sequence* or *Text overlays*, from the row you last clicked without Shift to this one, in place of what was selected; a Shift-click in another section selects that row alone. The Timeline rings the blocks of every selected row. **Esc** while the focus is in the list clears the selection, except in a field, a menu or a dialog, which keep their own Escape. Removing a selected element takes it out of the selection. Selecting is not an edit: it is not saved with the project, and **Undo** skips it, undoing your last edit instead. An open [Inspector](inspector.md) shows the selected element's settings. Selecting does not open a closed Inspector: **Properties** in the row's **⋯** menu does.

**Related.** [Selecting in the Timeline](graphical-timeline.md#selecting) · [A row](#a-row) · [Inspector](inspector.md) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## The ⋯ menu

**Where to find it.** The **⋯** button on a row's main line, named *More actions for* the row.

**What it does.** Holds a row's actions in one place, including its main line's own move and remove.

**Details.** The items, in order, each present only where it applies:

- **Move up** and **Move down** (sequence entries) do what the row's **↑** and **↓** do, and are greyed out where they are: the first entry cannot move up, the last cannot move down.
- **End with video** (audio tracks) trims a track that runs past the end of the video to end with it, with a fade-out ([End with video](audio.md#end-with-video)). It is greyed when there is nothing to trim.
- **Fit photos to this track** (audio tracks) gives every photo in the sequence the same length, so the video ends where the track ends ([Fit photos to this track](audio.md#fit-photos-to-this-track)). It is greyed when there is nothing to fit.
- **Repeat to end of video** (audio tracks) plays a track shorter than the video again, back to back, until the video ends ([Repeat to end of video](audio.md#repeat-to-end-of-video)). It is greyed when there is nothing to fill.
- **Duplicate**, **Copy settings**, **Paste settings** and **Paste settings to all…** (the two pastes are shown while something is copied). Copy and the pastes appear only on rows that hold a group the clipboard can carry.
- **Save style…** and **Apply style** keep a row's look under a name and use it again, in any project ([Save style… and Apply style](#save-style-and-apply-style)). Apply style is shown once a saved style suits the row.
- **Rename…** on sequence entries, slates, audio tracks, overlays and shape groups.
- **Properties** on every row selects the element and opens the [Inspector](inspector.md#opening-the-inspector) on it, or brings the Inspector's tab to the front.
- **Remove** on every row: it asks the same confirmation as the row's **✕**, and removes the element the same way.

A move or a removal from the menu is one undo step, as it is from the button.

**Related.** [A row](#a-row) · [Duplicate](#duplicate) · [Copy settings and Paste settings](#copy-settings-and-paste-settings) · [Rename…](#rename) · [Opening the Inspector](inspector.md#opening-the-inspector)

## Duplicate

**Where to find it.** A row's **⋯** › **Duplicate**.

**What it does.** Makes an exact copy of the element carrying every adjustable setting, as one undo step.

**Details.** The copy takes the trim, volume and fades, colour, orientation, crop, background fill, speed segments and pauses, zooms, overlay placement, shape mask, border and shadow, text content and style, or a shape group's shapes, fades, entrance and name — whatever the row has. A duplicated sequence entry lands right after the original; its transitions are never copied, since a transition belongs to a boundary, and the transition on the original's next boundary is dropped because the copy now sits there. A duplicated audio track, overlay, text or shape group starts where the original ends, so the two never stack; a shape group's copy is also listed right after the original.

**Related.** [Copy settings and Paste settings](#copy-settings-and-paste-settings) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Copy settings and Paste settings

**Where to find it.** A row's **⋯** › **Copy settings**, then another row's **⋯** › **Paste settings**.

**What it does.** Carries one row's adjustable settings onto another without touching its media, trim or position — except on a shape group, whose only settings are its timing (below).

**Details.** Copy remembers the row's settings by group — **Color**, **Orientation**, **Crop**, **Background fill**, **Spotlight**, **Redact**, **Volume and mute**, **Clean up voice**, **Fades**, **Text style**, **Timing and fades**. Paste opens a checklist of the groups both rows can hold, everything checked, so a paste is never a surprise overwrite; a row that shares no group with the copied settings says so. Each value pastes as the source's effective one, identity included — pasting an ungraded clip's Color resets the target's grade. One paste is one undo step.

A row's sound is three groups. **Volume and mute** carries the volume, and the mute where the source has one: an audio track has no mute, so pasting from a track leaves the target's mute as it is. **Clean up voice** carries whether the sound is [cleaned up](audio.md#clean-up-voice), and at which mains frequency. **Fades** carries the sound's fade-in and fade-out. Uncheck **Volume and mute** to give a clip the source's fades and keep its own level, or uncheck **Fades** for the reverse. Every row with sound — a video entry, a video overlay, an audio track — holds all three, and a photo holds none. A pasted fade still fits the target's own length: on a short clip the fade-out shortens first.

A shape group's one group is **Timing and fades**: when it shows (*Shows at*), for how long (*Shows for*), its *Entrance* (*Fade* or *Draw on*), and its *Fade in* or draw-on time and *out*, so one annotation can be matched to another's moment. Its shapes are never carried. This is the one paste that moves a row: a shape group has nothing else to carry. No other kind of row holds this group, and a shape group holds no other, so a paste between a shape group and any other row says that nothing applies. The copied settings live only in this session: they are never saved with the project, and a reload starts with nothing copied. To keep a row's look for later, [save it as a style](#save-style-and-apply-style).

**Related.** [Duplicate](#duplicate) · [Paste settings to all…](#paste-settings-to-all) · [Save style… and Apply style](#save-style-and-apply-style) · [What is saved where](concepts.md#what-is-saved-where) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Paste settings to all…

**Where to find it.** A row's **⋯** › **Paste settings to all…**, after **Paste settings**. It shows once something is copied, on the same rows as Paste settings.

**What it does.** Pastes the copied settings onto many rows at once: blur the background of every clip, or give every clip the same grade or the same fades. Copy one row you have set up the way you like, then paste it to all.

**Details.**

- **The settings.** The dialog lists the groups the copied settings hold, as Paste settings does, with all of them checked. Uncheck a group to leave it out.
- **The rows.** Below the groups is every row on the timeline that can take at least one copied group. The rows are listed section by section (**Sequence**, **Audio**, **Overlays**, **Shapes**, **Text**), each numbered as it sits in its section, and all of them are checked. **Select all** and **Select none** check or clear the whole list. A row that can take none of the *checked* groups is greyed. For example, an audio track is greyed when **Volume and mute**, **Clean up voice** and **Fades** are all unchecked, and a photo can never take any of them. A slate takes no group and is not listed.
- **Each row is pasted as Paste settings would paste it.** A row takes only the checked groups it can hold. Each value pastes as the source's effective one, so a group the source never changed resets the row.
- **Afterwards every row is its own.** Change any one of them to make it differ. Nothing links the rows to the source, or to each other.
- **Undo.** The whole paste is one undo step. A paste that changes nothing adds no step.

**Related.** [Copy settings and Paste settings](#copy-settings-and-paste-settings) · [The five sections](#the-five-sections) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Save style… and Apply style

**Where to find it.** A row's **⋯** › **Save style…**, then any row's **⋯** › **Apply style** and the style's name. Apply style shows once a saved style shares a group of settings with the row.

**What it does.** Keeps a row's look under a name, so you can give another row the same look later, in this project or any other. *My captions* could hold your font, size, colour and position, and *Webcam* the colour correction and crop your camera always needs.

**Details.**

- **Saving.** Type a name of up to {{MAX_STYLE_NAME_LENGTH}} characters and press **Enter** or **Save**. The dialog lists the row's groups of settings, as [Paste settings](#copy-settings-and-paste-settings) does, with all of them checked. Uncheck a group to leave it out.
- **What a style can hold.** **Color**, **Orientation**, **Crop**, **Background fill**, **Volume and mute**, **Clean up voice**, **Fades** and **Text style**. **Spotlight** and **Redact** are left out because their regions belong to one clip's picture, so applying a style never removes a redaction. A shape group and a slate have nothing a style can hold, so their menus have neither item.
- **Applying.** The row takes every group of the style that it can hold, in one undo step. Each value is the one the style's row had, so a group that row never changed resets the row. A video's style can be applied to an audio track, which takes its sound only.
- **A style is a copy.** Changing the row it came from, or saving a new style under its name, changes nothing it was used on. Saving under a name already in use asks first, then replaces that style. Capital letters make no difference to a name.
- **Renaming and removing.** In **File ▾** › **Settings…** › [**Saved styles**](settings.md#saved-styles).
- **Where styles are kept.** In this browser, for every project. They are not part of a project file, another computer does not have them, and clearing the site's data removes them. If the browser will not store a style, the dialog says so and stays open.

**Related.** [Copy settings and Paste settings](#copy-settings-and-paste-settings) · [Settings: saved styles](settings.md#saved-styles) · [The default subtitle style](text-and-subtitles.md#the-default-subtitle-style) · [What is saved where](concepts.md#what-is-saved-where)

## Rename…

**Where to find it.** A row's **⋯** › **Rename…**, or a double-click on the row's name. Or, with the element selected, the **Name** field at the top of the [Inspector](inspector.md#the-name-and-content-fields), which follows the same rules.

**What it does.** Gives a sequence entry, slate, audio track, overlay or shape group the name you want on the timeline.

**Details.** The name becomes a field with the current name selected; Enter or clicking away commits, Escape cancels, an empty name reverts. The new name shows everywhere the row is named — its header, its controls' labels, the preview's now-playing line — is one undo step, and saves with the project. A name too long for its row is shortened with … at the end rather than widening the timeline; hover over it to read it whole. It never touches the library clip the row came from: the clip and each element made from it keep their own names. Text overlays are named by their content and are not renamed here: change their words in the row's field or in the Inspector's **Content** field.

A **shape group** is named after its shapes until you rename it (*Ellipse*, *2 ellipses + Arrow*). Its new name shows on its row, while its controls stay labelled by position (*shape group at position 1*). To go back to the name taken from its shapes, empty the field and press Enter.

**Related.** [The ⋯ menu](#the-menu) · [Renaming a clip](media-library.md#renaming-a-clip) · [The Inspector's Name and Content fields](inspector.md#the-name-and-content-fields) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Picture ▸

**Where to find it.** An expanded video or image row — a sequence entry or an overlay.

**What it does.** Gathers every treatment of the picture behind one disclosure, closed by default.

**Details.** Open, it holds **Color**, **Orientation** and **Crop**, then more by the row's kind — **Background** on a sequence entry, **Shape**, **Border** and **Shadow** on an overlay — and last **Spotlight** and **Redact**. Closed, its summary still says what is applied — *▸ Picture · Color, Crop* — so nothing hides silently. Whether the group is open is remembered per row for this session only. Slates and audio tracks have no such group. Each treatment is explained on [Editing video](editing-video.md).

**Related.** [Colour adjustments](editing-video.md#colour-adjustments) · [Orientation](editing-video.md#orientation) · [Crop](editing-video.md#crop) · [Background fill](editing-video.md#background-fill) · [Shape mask](editing-video.md#shape-mask) · [Overlay border](editing-video.md#overlay-border) · [Overlay shadow](editing-video.md#overlay-shadow)

## + Effect ▾

**Where to find it.** An expanded sequence entry, overlay or audio track, below its fields.

**What it does.** On an audio track it holds one item, **Volume change**, which turns the track down or up for a stretch ([Volume change](audio.md#volume-change)). On a sequence entry or an overlay it adds a **Zoom**, a **Speed segment** or a **Pause** to the entry or video overlay, or a **Zoom** to an image overlay. On a video entry or a video overlay it also offers **Volume change**, after **Pause** ([Volume change](audio.md#volume-change)). On an overlay of either kind it also offers **Move**, which glides the overlay to a new place ([Overlay move](editing-video.md#overlay-move)). With the [Visual effects](plugins.md#visual-effects) plugin enabled, the menu of a sequence entry or of either kind of overlay also offers **Vignette**, **Blur**, **Film grain**, **Old film**, **VHS**, **Chromatic aberration**, **Glitch** and **Pixelate**, after the others ([Vignette and blur](editing-video.md#vignette-and-blur), [Film grain](editing-video.md#film-grain), [Old film](editing-video.md#old-film), [VHS](editing-video.md#vhs), [Chromatic aberration](editing-video.md#chromatic-aberration), [Glitch](editing-video.md#glitch), [Pixelate](editing-video.md#pixelate)). On an overlay they cover the overlay's own picture ([Visual effects on an overlay](editing-video.md#visual-effects-on-an-overlay)).

**Details.** Each item is offered exactly where it can go: it is greyed once the effects already on the row leave no room for another, and a still, a slate or an image overlay offers no Speed segment or Pause, since its one duration is already its timing; a still, a slate or an image overlay offers no Volume change either, since it has no sound; Vignette, Blur, Film grain, Old film, VHS, Chromatic aberration, Glitch and Pixelate, when the plugin is on, are offered on every sequence entry and every video or image overlay. A new effect lands with its default values and fields to adjust it; each field is one undo step. The effects themselves are on [Editing video](editing-video.md).

**Related.** [Volume change](audio.md#volume-change) · [Zooms](editing-video.md#zooms) · [Speed segments and pauses](editing-video.md#speed-segments-and-pauses) · [Overlay move](editing-video.md#overlay-move) · [Vignette and blur](editing-video.md#vignette-and-blur) · [Film grain](editing-video.md#film-grain) · [Old film](editing-video.md#old-film) · [VHS](editing-video.md#vhs) · [Chromatic aberration](editing-video.md#chromatic-aberration) · [Glitch](editing-video.md#glitch) · [Pixelate](editing-video.md#pixelate) · [Visual effects on an overlay](editing-video.md#visual-effects-on-an-overlay)

## Gaps

**Where to find it.** **Add ▾ → Gap** in the Timeline List's [header](#the-header). A gap is a row of the **Sequence** named *Gap*, and on the [Timeline](graphical-timeline.md) an outlined empty block on the Video track.

**What it does.** Leaves a stretch of the video where no clip plays. The [Preview](preview-and-playback.md) and every export show black there, and the sequence is silent. Audio tracks, overlays, text and shapes play on over it as they would over a clip.

**Details.** **Add ▾ → Gap** puts a {{DEFAULT_GAP_DURATION}} s gap at the playhead, where [Freeze frame](editing-video.md#freeze-frame) would put its still. In the middle of a clip, still or slate, it splits the entry there and the gap goes between the two parts. On the boundary between two entries, the gap goes between them. Inside a transition, it goes after the entry that is ending, and the transition is removed. At the very end of the video, it goes after the last entry, and in an empty sequence the gap is the whole sequence. The whole insertion is one edit, which one **[Undo](undo-redo.md)** takes back.

A gap's row has a dashed, empty thumbnail and its length, which **Lasts** changes when the row is expanded, as *Shows for* changes a slate's. Its ↑ and ↓ move it like any entry, and a transition into or out of it fades to or from black. It has no colour, picture settings or effects.

Clips still close up to one another: moving or trimming a clip, here or on the Timeline, leaves no space behind it. A gap is an entry like the others, so it keeps its place in the order and moves along with the clips around it.

To close a gap, remove it with its **✕** or its ⋯ menu's **Remove**, or select it on the Timeline and press **Delete**. The entries after it move up. A gap saves with the project. A project saved before gaps existed opens without any.

**Related.** [The five sections](#the-five-sections) · [The graphical Timeline](graphical-timeline.md) · [Concepts](concepts.md#the-five-sections-of-the-timeline) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Collapsing rows and folding sections

**Where to find it.** A row's **▾**, the header's **▲** and **▼**, and the controls on each section's heading.

**What it does.** Shrinks what you are not working on to a thin line, without changing the video.

**Details.** A collapsed row is a thin wedge of its coverage bar and main line. The header's **▲** collapses every row and folds every section; **▼** unfolds and expands everything. Each section's heading has its own **▸ / ▾** that folds the whole section down to its heading — unfolding brings every row back exactly as it was — and a pair that collapses or expands just that section's rows. Collapsing and folding are view choices, never edits: they are not undoable and not saved with the project.

**Related.** [Edits and everything else](concepts.md#edits-and-everything-else)
