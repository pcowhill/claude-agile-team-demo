# Quick Start

One path from a folder of clips to a finished file, in about ten minutes. Every control named here has its own page elsewhere in the guide; follow a link when you want the detail, then come back.

The editor opens with four panels. The **Media library** (top left) holds the clips you bring in. The **Preview** (top right) plays the result. Below them, the **Timeline** and the **Timeline List** are two tabs of one panel, two views of where the clips are arranged: the Timeline draws them as blocks on tracks, and the Timeline List as rows with their settings. This tour uses the Timeline List, so click its tab first. The **Inspector**, down the right edge, shows the settings of whatever you select. Drag the borders between them to [resize the panels](panels.md#resizing-a-panel), and a panel's tab to [move it](panels.md#moving-a-panel) or [stack it with another](panels.md#stacking-panels). [Concepts](concepts.md) explains how the library, the preview and the timeline relate.

## 1. Import your clips

Click **Import clips** in the Media library and choose one or more video files, or drag the files from your desktop anywhere onto the page. Each clip appears as a row with its name, a kind badge and its duration; a long file shows an *Importing…* row with **Cancel** until it has been read ([While a file imports](media-library.md#while-a-file-imports)). Audio files and images import the same way.

A file the browser cannot decode is listed under the library with the reason, so nothing disappears silently.

![The editor after importing two clips: the Media library at the top left lists interview.webm and b-roll.webm with their durations, and the Preview beside it is empty. Below them, the Timeline and Timeline List tabs, with the Timeline in front and nothing on it yet. The Inspector runs down the right edge and asks for a selection](images/editor-after-import.png)

## 2. Put them on the timeline

Each library row has an **Add** button — its full name is *Add … to timeline*. Click it to append the clip to the **Sequence**, the top section of the timeline. Add two clips.

Sequence entries play one after another in the order they are listed. Each sequence entry has **↑** and **↓** on its main line to move it, and every timeline row has **✕** to take it off the timeline; the clip stays in the library. A row's **⋯** menu offers the same moves and removal.

![The Timeline List panel with both clips in the Sequence section: two expanded rows, each with a thumbnail, its name and duration, ↑ ↓ ⋯ ✕, a green coverage bar and its In, Out and Volume fields; + Transition sits between them, + Fade in from black above the first and + Fade out to black below the second, and the Total in the header is the two durations added](images/timeline-two-clips.png)

## 3. Trim

Click a row's **▾** to expand it. The **In** and **Out** fields set where the clip starts and stops playing, in seconds into its source file. Type a value and press Enter, or drag the slider beside the field. The row's coverage bar and the **Total** on the timeline header follow. To set them while watching the clip, click **Trim…** beside them: see [The Trim window](editing-video.md#the-trim-window).

## 4. Add a transition

Between two adjacent sequence entries sits a **+ Transition** button. Click it: a crossfade of {{DEFAULT_TRANSITION_DURATION}} s appears, with a type menu and a duration field beside it. The type menu lists every transition the app has — slides, wipes, pushes, fades through black and white, irises and a cross-zoom. A transition overlaps the two clips, so the sequence gets shorter by its length. **Use on every boundary** beside it puts the same transition between every pair of entries.

![Between the first entry's + Effect ▾ and the second entry's row, the transition control that replaced + Transition: a type menu reading Crossfade, a duration field in seconds, Use on every boundary (greyed, as there is no other boundary), and ✕ to remove it](images/transition-added.png)

## 5. Add a title

On the timeline header, open **Add ▾** and choose **Text overlay**. A text row appears in the **Text** section, showing *Title* in the centre of the frame for the first {{DEFAULT_TEXT_DURATION}} s. Type the words you want into the row's content field; expand the row to change when it shows and for how long, its position, font, size and colour.

## 6. Preview

Press **Play** under the preview, or press **Space** anywhere outside a text field. The seek bar underneath scrubs; the **←** and **→** keys step the playhead by {{STEP_SECONDS}} s, or {{LARGE_STEP_SECONDS}} s with Shift. Press **?** for every shortcut, or open **Help ▾ → Keyboard shortcuts…**.

## 7. Export

Click **Export Project…** in the header. The dialog lists the formats this browser can record, shows the output size and frame rate it will use, and offers the whole project or a range. The **File name** above **Export** is the project's title, or *sequence-export* until you give the project one. Click **Export**: in Chrome and Edge your system's Save window opens first, starting in Downloads, so you can choose the folder; other browsers download. The file renders in real time — a thirty-second sequence takes about thirty seconds — and is saved under that name when it finishes.

![The Export project dialog: a Format group listing the formats this browser records, a Range group with Whole project selected, an Output group with the size preset, width, height, frame rate and Size limit, a File name field holding sequence-export with .webm beside it, and the Cancel and Export buttons](images/export-dialog.png)

## 8. Save the project

Open **File ▾** and choose **Save**, or press Ctrl+S. The first save asks whether the project file should **embed the media** — one file that opens anywhere — or **store references only**, a small file that asks for the original media files when it is reopened. Either way the file holds the arrangement, every trim and setting, and the names you gave things; see [what is saved where](concepts.md#what-is-saved-where).

The 💾 button beside File ▾ saves too. A dot on it means there are unsaved changes.
