# Audio

Everything the video sounds like: the sequence's own sound, [audio tracks](#audio-tracks) placed beside it, a track that runs past the video trimmed to [end with it](#end-with-video), each source's [volume and mute](#volume-and-mute) and [fades](#fade-in-and-fade-out), taking the rumble and hum out of a recording with [Clean up voice](#clean-up-voice), [matching every source's level](#match-levels) in one step, one track [ducking the rest](#duck-others) to [its duck level](#the-duck-level), a [volume change](#volume-change) turning a track, or a video's own sound, down or up for a stretch, [extracting a video's sound](#extract-audio) into a clip of its own, and the [one mix](#one-mix-for-preview-and-export) the preview plays and the export records. The [waveforms](#waveforms) on the timeline's bars show where the sound is. Recording a voice-over is on [Recording](recording.md#microphone); the export's two audio-only formats are on the [Export page](export.md#audio-only-webm-opus-and-mp3).

## Audio tracks

**Where to find it.** The **Audio** section of the timeline. A track is made by adding an audio clip from the library — its **Add** button, or the selection bar's *Add to timeline*.

**What it does.** Plays a sound clip at a start time of your choosing, mixed with the sequence's own sound.

**Details.** A track's row has **Starts at** — the second of the video it begins — and **In** and **Out**, its trim in seconds into the clip — **Trim…** beside them sets the two while you listen, in [the Trim window](editing-video.md#the-trim-window) with the track's waveform as its strip; **Cut…** after it removes a part from the middle of the track, marked on that waveform, and the later part closes up behind the earlier while everything else stays put ([Cut…](editing-video.md#cut)); and **Split…** splits the track into two that play on as one, at a moment picked on that waveform ([Split…](editing-video.md#split)) — then its [audio fields](#volume-and-mute). Tracks overlap freely and are independent of the sequence's cuts: moving an entry never moves a track. [Cut out marked range](editing-video.md#cut-out-marked-range) is the exception: it moves a track after the range earlier with the picture, and trims or removes one the range overlaps. Anything past the end of the sequence is cut off there, like every element. A track's ⋯ menu offers [End with video](#end-with-video), [Fit photos to this track](#fit-photos-to-this-track), [Repeat to end of video](#repeat-to-end-of-video), [Duplicate](timeline.md#duplicate) (the copy starts where the original ends), [Copy settings and Paste settings](timeline.md#copy-settings-and-paste-settings) (the *Volume and mute*, *Clean up voice* and *Fades* groups) and [Paste settings to all…](timeline.md#paste-settings-to-all), [Rename…](timeline.md#rename), and **Remove**, as the row's ✕ does.

**Related.** [The five sections](timeline.md#the-five-sections) · [Trimming](editing-video.md#trimming) · [Time on the timeline](concepts.md#time-on-the-timeline) · [End with video](#end-with-video) · [Fit photos to this track](#fit-photos-to-this-track) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## End with video

**Where to find it.** An audio track's **⋯** menu › **End with video**, first in the menu.

**What it does.** Trims a song that runs past the end of the video so that it ends where the video ends, and fades it out, instead of being cut off at full volume on the last frame.

**Details.**

- **What it sets.** **Out** becomes the moment of the clip that plays as the video ends, so **Starts at** plus the trimmed length is the video's length. **Fade out** becomes {{END_WITH_VIDEO_FADE_OUT}} s, or stays as it is if it was already longer. **Fade in** and **Starts at** are left alone, and so is **In**.
- **The video's length** is what the preview and the export stop at: [transitions](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom) overlap and shorten it, and [speed segments](editing-video.md#speed-segments-and-pauses) lengthen or shorten it.
- **A short track.** When **Fade in** and {{END_WITH_VIDEO_FADE_OUT}} s together are longer than what is left, **Fade in** keeps its value and **Fade out** takes the rest, as when you type the two yourself.
- **It acts once.** The track is not pinned to the end of the video. If the video gets longer or shorter afterwards, choose **End with video** again.
- **Greyed** when there is nothing to trim: the track already ends at or before the end of the video (an empty sequence included), or it starts at or after that end. A song shorter than the video is left as it is; [Repeat to end of video](#repeat-to-end-of-video) plays it again until the video ends.
- **Other settings follow the trim.** It is a trim, so the track's [volume changes](#volume-change) are fitted to the new length as [Trimming](editing-video.md#trimming) fits them: one past the new end shrinks to nothing, without being removed. [Duck others](#duck-others) stays as it was and ducks for the track's new, shorter time.
- **Undo.** One undo step restores both the old **Out** and the old **Fade out**.

**Related.** [Audio tracks](#audio-tracks) · [Fade-in and fade-out](#fade-in-and-fade-out) · [Trimming](editing-video.md#trimming) · [The ⋯ menu](timeline.md#the-menu) · [Fit photos to this track](#fit-photos-to-this-track) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Fit photos to this track

**Where to find it.** An audio track's **⋯** menu › **Fit photos to this track**, after **End with video**.

**What it does.** Gives every photo in the sequence the same **Shows for**, chosen so that the video ends where the track ends. The whole song plays under the slideshow, and the last photo leaves with the last note. It is the other half of [End with video](#end-with-video), which trims the song to the video instead.

**Details.**

- **What changes.** Only photos: the still images in the sequence. Video entries and colour slates keep their lengths, because a title card's timing is usually deliberate. [Transitions](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom) stay on their boundaries. Image overlays are not in the sequence and are left alone.
- **The track's end** is **Starts at** plus the trimmed length, Out − In.
- **The share.** The time left for the photos is the track's end, less what the videos and slates take, plus the time the transitions overlap. It is shared equally, so the photos may get longer or shorter. A transition can be no longer than the entries it joins, so a short share can shorten a transition between two photos. The share then allows for that, and the video still ends where the track ends.
- **It acts once.** The photos are not pinned to the track. If you add a photo or change the song afterwards, choose **Fit photos to this track** again. Each photo's **Shows for** stays yours to change.
- **Greyed** when there is nothing to fit: the sequence has no photos; the share would be {{FIT_PHOTOS_MIN_SHARE}} s or less, because the videos and slates already reach, or nearly reach, the track's end; or the photos already have the share.
- **Which track.** The item is on the track's own menu, so with a song and a voice-over you choose which one the photos fit.
- **Undo.** One undo step restores every photo's old **Shows for**.

**Related.** [Audio tracks](#audio-tracks) · [End with video](#end-with-video) · [New still or slate duration](settings.md#new-still-or-slate-duration) · [The ⋯ menu](timeline.md#the-menu) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Repeat to end of video

**Where to find it.** An audio track's **⋯** menu › **Repeat to end of video**, after **Fit photos to this track**.

**What it does.** Plays a song that is shorter than the video again, back to back, until the video ends. It adds copies of the track, each starting where the one before it ends, and trims the last copy to end with the video, with a fade-out. It is the opposite case to [End with video](#end-with-video), which trims a song that runs too long.

**Details.**

- **The copies are ordinary tracks.** Each one is what [Duplicate](timeline.md#duplicate) would make: it has the track's **In** and **Out**, volume, fades, [Duck others](#duck-others) and [volume changes](#volume-change), and it gets a row of its own. You can move, trim or remove any copy afterwards.
- **The last copy** ends where the video ends, as **End with video** trims a track. Its **Fade out** becomes {{END_WITH_VIDEO_FADE_OUT}} s, or stays as it is if it was already longer. Its volume changes are fitted to the shorter length, as a trim fits them. When the repeats fit the video exactly, the last copy is a whole one and is not trimmed.
- **The video's length** is what the preview and the export stop at, so [transitions](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom) and [speed segments](editing-video.md#speed-segments-and-pauses) count.
- **Each join is a hard cut** from the end of one copy to the start of the next. A song that does not loop cleanly restarts audibly there. A track with fades dips at every join.
- **It acts once.** The copies are not pinned to the video. If the video gets longer afterwards, choose **Repeat to end of video** on the last copy.
- **Greyed** when there is nothing to fill:
  - the track already reaches the end of the video, or runs past it;
  - it starts at or after the end of the video, which includes an empty sequence;
  - a track of the same clip already starts where this one ends, so its next repeat is there. After a repeat or a [Duplicate](timeline.md#duplicate), the last copy is the one to repeat from;
  - more than {{REPEAT_TO_END_MAX_COPIES}} copies would be needed, as with a very short sound under a long video.
- **Undo.** One undo step removes every copy.

**Related.** [Audio tracks](#audio-tracks) · [End with video](#end-with-video) · [Fit photos to this track](#fit-photos-to-this-track) · [Duplicate](timeline.md#duplicate) · [The ⋯ menu](timeline.md#the-menu) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Volume and mute

**Where to find it.** The expanded row › **Volume**, and **Mute** beside it on video entries and video overlays.

**What it does.** Sets how loud each sound source plays, from silent, through the source as recorded, to {{MAX_VOLUME}} times as loud.

**Details.** **Volume** is a number from 0 to {{MAX_VOLUME}} on audio tracks, video entries and video overlays: 0 is silent, **1 is the source as recorded**, 0.5 is half as loud and 2 twice as loud, up to {{MAX_VOLUME}} (+{{MAX_VOLUME_DB}} dB) for a recording made too quietly. The slider beside the field has a small mark at 1. Raising a source raises its hiss and room tone with it, and a Volume above 1 can push loud moments past full scale, where they clip — [Match levels](#match-levels) never does that. Above 1, the preview plays the sound through the browser's audio engine; in **Firefox** it does so for an audio track and a video overlay, and plays a **video entry's** Volume above 1 at 1 (the export is still raised). One player there plays the sequence's clips in turn, and once it is in Firefox's audio engine it could no longer play a clip without sound at any speed but its own. Video entries and video overlays also have **Mute**, which silences them whatever the volume says — mute wins over everything. An audio track has no Mute; set its volume to 0 or take it off the timeline. A still image, a slate and an image overlay have no sound and no audio fields. Each commit is one undo step, and the slider beside the field commits once on release. [Match levels](#match-levels) sets every Volume at once, as one undo step for all of them. Through a transition, the outgoing entry's sound fades out as the incoming entry's fades in, whatever the transition's picture does.

**Related.** [The slider beside each number](editing-video.md#the-slider-beside-each-number) · [Copy settings and Paste settings](timeline.md#copy-settings-and-paste-settings) · [Clean up voice](#clean-up-voice) · [Match levels](#match-levels) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Clean up voice

**Where to find it.** The expanded row › **Clean up voice**, beside **Volume**, on audio tracks, video entries and video overlays. **Mains** appears after it while it is ticked.

**What it does.** Takes the low rumble and the mains hum out of a recording, as you hear it in the preview and in the export. The voice stays as it is.

**Details.**

- **What it removes.** Rumble below about {{CLEAN_UP_LOW_CUT_HZ}} Hz: a bumped desk, a fan, traffic. And the steady hum of a cheap microphone, a USB hub or a badly shielded cable, at the mains frequency and its first multiples, {{CLEAN_UP_HUM_HARMONICS}} notes in all.
- **What it does not remove.** Hiss, echo and other voices. They sit where your voice does, so a filter that took them out would take some of the voice too.
- **Mains** is the frequency of the electricity where the recording was made, **50 Hz** or **60 Hz**. Ticking the box picks the one used where your browser's time zone is: 60 Hz in most of the Americas and a few other places, 50 Hz in the rest of the world. Change it for a recording made somewhere else, or if the hum is still there.
- **Music.** The low cut takes the deepest notes of a bass or an organ too, so leave it off for a song.
- **In Firefox**, the preview cleans up an audio track and a video overlay, and plays a **video entry** as recorded. The export cleans up all three. It is the same limit, for the same reason, as a Volume above 1 has in [Volume and mute](#volume-and-mute).
- **Match levels** measures a sound as it was recorded, not as cleaned up, so ticking this does not change what [Match levels](#match-levels) sets.
- **Copying it.** It is a group of its own in [Paste settings](timeline.md#copy-settings-and-paste-settings) and in a [style](timeline.md#save-style-and-apply-style), so you can clean up every take from one microphone at once without touching their volumes.
- A still image, a slate and an image overlay have no sound, so they do not have it. The original clip is not changed, and unticking the box brings its sound back. Each change is one undo step.

**Related.** [Volume and mute](#volume-and-mute) · [Match levels](#match-levels) · [Paste settings to all…](timeline.md#paste-settings-to-all) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Match levels

**Where to find it.** **Match levels** in the [timeline's header](timeline.md#the-header); the level it aims for is Settings › [**Match levels target**](settings.md#match-levels-target).

**What it does.** Measures how loud every sound source on the timeline is, and sets each one's **Volume** so they all play at about the same level — for recordings made on different days, at different distances from the microphone.

**Details.**

- **What it covers.** Every video entry, video overlay and audio track, in every section, whether or not the Audio section is showing. A muted entry or overlay is left alone: you silenced it on purpose. A still image, a slate and an image overlay have no sound and are skipped.
- **What it measures** is the average level of the sound, **ignoring silences**: the pauses between sentences do not count as the speaker being quiet. Precisely, it is a level in dB of the sound's average power, taken in tenth-of-a-second blocks; blocks of near-silence are left out, and so are blocks more than {{MATCH_RELATIVE_GATE_DB}} dB below the rest, which is where room tone between sentences sits. Each element is measured on its **trim** — the part that plays — not on the whole clip, so a take trimmed to its quiet half is measured on that half. It measures the sound as recorded, whether or not [Clean up voice](#clean-up-voice) is on.
- **What it sets.** Each element's Volume becomes the one that brings it to the target, worked out from the source itself, so what its Volume was before makes no difference. The new values are ordinary Volume fields: you can see them, change them, and **one Undo** puts every one of them back.
- **Down and up.** A louder element is turned down to the target; a quieter one is raised to it, by up to Volume {{MAX_VOLUME}} (+{{MAX_VOLUME_DB}} dB). One that would need more than that is set to {{MAX_VOLUME}} and named in the report as *below the target even at Volume {{MAX_VOLUME}}*.
- **Never into clipping.** An element is never set to a Volume at which its loudest moment would pass full scale, which matters most when raising; one that would is stopped short and named as *stopped short so its peaks do not clip*.
- **The report** appears under the timeline's header: how many elements were set to the target, and each one held back, by name, with the reason. An element whose sound could not be read — a video recorded with no sound, or a file this browser cannot decode — is named and left as it was, never guessed at. **✕** dismisses the report; the next Match levels replaces it.
- **Decoded once.** Each clip is read once, together with its [waveform](#waveforms); pressing Match levels again, after a trim or a change of target, measures from what was already read.

**Related.** [Volume and mute](#volume-and-mute) · [Settings › Match levels target](settings.md#match-levels-target) · [The header](timeline.md#the-header) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Fade-in and fade-out

**Where to find it.** The expanded row › **Fade in** and **out**, on audio tracks, video entries and video overlays.

**What it does.** Ramps the source's sound from silence up to its volume over the first seconds it plays, and back down over the last.

**Details.** Both are in seconds, both start at zero, and the ramps are linear. They are measured in the video's own time within the element's window — the seconds you hear — so a speed segment never stretches or squeezes an audible ramp. Together they never exceed the window: the two ramps meet at full volume but never overlap. A fade that falls inside a transition rides the transition's own crossfade — the two multiply, so a fade-out over a crossfade ends earlier and softer, never later or louder. Preview and export draw the identical envelope. To fade the whole mix at the very start or end of the video, with the picture, tick **With sound** on a [fade in from black or fade out to black](editing-video.md#fade-in-from-black-and-fade-out-to-black); it multiplies with these fades.

**Related.** [Volume and mute](#volume-and-mute) · [Text: fade-in and fade-out](text-and-subtitles.md#fade-in-and-fade-out) · [Fade in from black and fade out to black](editing-video.md#fade-in-from-black-and-fade-out-to-black) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Duck others

**Where to find it.** An expanded audio track's row › **Duck others**.

**What it does.** Lowers every other sound while this track plays — a voice-over over music, without riding the music's volume by hand.

**Details.** While a duck-enabled track audibly plays, every other sound source — the other audio tracks, the video entries' own sound, the overlays' sound — drops to the track's [duck level](#the-duck-level). The drop ramps down over {{DUCK_RAMP_SECONDS}} s just *before* the track's window and back up over the same time just *after* it, so the track's first audible instant is already clear of the others and the return is smooth. Brief gaps in the track — a pause in a voice-over shorter than the ramp — are merged, so the music does not pump back up between sentences. The ducking track is never itself ducked, and neither is any other duck-enabled track: two voices can duck the music without ducking each other. Where two ducking windows overlap and disagree, the deeper duck wins. A duck-enabled track that is silent — volume 0 — ducks nothing. The setting saves with the project, and the preview and the export apply the identical rule.

**Related.** [The duck level](#the-duck-level) · [Recording: Microphone](recording.md#microphone) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## The duck level

**Where to find it.** The field marked **to**, shown beside Duck others while it is on.

**What it does.** Sets how far the other sound drops while this track plays.

**Details.** A fraction of the others' own volume, from 0 (silence) to 1 (no drop); a new track ducks to {{DEFAULT_DUCK_LEVEL_PERCENT}} %. The level is per track — a narrator and a sound effect can each duck by a different amount — and each commit is one undo step. Turning Duck others off keeps the level for when it is turned on again.

**Related.** [Duck others](#duck-others) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Volume change

**Where to find it.** An expanded audio track's row, an expanded video entry's in the sequence, or an expanded video overlay's › **+ Effect ▾** › **Volume change**. Each change then has a row of its own: on a track under its audio fields, on a video entry after its zoom, speed and picture-effect rows, and on a video overlay last, after its zoom, Move, speed and picture-effect rows. A still, a slate or an image overlay has no sound, so its menu does not offer it.

**What it does.** Turns a track, or a video's or a video overlay's own sound, down or up for a stretch of its time, with a smooth ramp either side. For example, background music drops while you talk over it and comes back afterwards, a mumbled line in a recording is lifted, or a loud notification chime is pulled down for a second, without splitting anything into pieces whose volumes jump.

**Details.**

- **The fields.** A change's row reads **Volume change 1 at**, **length** and **level**, then **✕**, which removes it.
  - **at** is when the change begins, in seconds into the track, the video entry or the video overlay. 0 is the first moment it plays, its **In**.
  - **length** is how long it lasts, in seconds.
  - **level** is the volume for that stretch, as a multiple of the track's, entry's or overlay's own [Volume](#volume-and-mute), in the same units. 0 is silent, 1 is unchanged, 0.2 is a fifth as loud, and the most is {{MAX_VOLUME}}. The slider beside it is the Volume field's, with its mark at 1.
- **The ramps.** The level holds from **at** to **at** + **length**. The sound slides to it over {{VOLUME_CHANGE_RAMP_SECONDS}} s just *before* the change and back over {{VOLUME_CHANGE_RAMP_SECONDS}} s just *after* it, as [Duck others](#duck-others) does. A change starting at 0 is at its level from the first moment, and one reaching the end stays there to the end. Two changes closer together than two ramps slide straight from one level to the next.
- **Adding one.** **Volume change** adds a {{DEFAULT_VOLUME_CHANGE_LENGTH}} s change at level {{DEFAULT_VOLUME_CHANGE_LEVEL}}, starting where the last change ends. It is greyed once there is no time left after the last change.
- **Several on one track, entry or overlay.** Changes are numbered in time order and never overlap. A change set to start inside an earlier one starts where that one ends. Lengthening a change into the next one pushes that one, and any after it, later instead, and a change pushed past the end shrinks to nothing without being removed. Undo brings it back. A start or a length past the end is pulled back to it, and the fields show where each change landed.
- **With the other settings.** The level multiplies with the Volume, the [fades](#fade-in-and-fade-out) and any [ducking](#duck-others), and on a video entry with a [transition](editing-video.md#transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom)'s sound crossfade. Level 0.5 under a duck to 0.3 plays at 0.15. A stretch is never louder than Volume {{MAX_VOLUME}} could make it, and a muted track, entry or overlay stays silent inside a change.
- **On a video entry or a video overlay, the time is the clip's own.** A change's seconds count the clip's sound from the entry's or overlay's **In**, as its zooms do. On an overlay this differs from its [Moves](editing-video.md#overlay-move) and [visual effects](editing-video.md#visual-effects-on-an-overlay), which count from when the overlay appears. A [speed segment](editing-video.md#speed-segments-and-pauses) before a change leaves it on the same sound, so it plays later or sooner in the video along with that sound. A speed segment over a change plays the change, ramps included, at that speed, as it plays the sound.
- **Undo.** Adding, editing a field and removing are one undo step each.
- **When the track, entry or overlay is edited.**
  - A change's time counts from the **In**. Moving a track or an overlay with **Starts at**, or an entry along the sequence, moves its changes with it. Changing **In** keeps each change the same time after the new In, as a zoom on a sequence entry does, so it lands on a different moment of the sound.
  - [Trimming](editing-video.md#trimming) shorter shrinks a change that no longer fits to nothing, without removing it. Undo brings it back. The [Trim window](editing-video.md#the-trim-window), on a track, a video entry or a video overlay, marks each change on its strip and says before you apply which ones the trim would shorten or remove.
  - [Split…](editing-video.md#split), and on a video entry [Split at playhead](editing-video.md#split-at-playhead), divide the changes between the two parts, and a change across the split point becomes one in each at the same level. A split less than {{VOLUME_CHANGE_RAMP_SECONDS}} s from a change's start or end cuts that change's ramp. The part on that side of the split plays at full volume up to the split point, rather than partway down the ramp.
  - [Cut…](editing-video.md#cut) and [Cut out marked range](editing-video.md#cut-out-marked-range) take a change, or the part of one, out with the sound they remove.
  - [Duplicate](timeline.md#duplicate) copies the changes.
  - [Copy settings](timeline.md#copy-settings-and-paste-settings) leaves them out, because they belong to that track's, entry's or overlay's timing.
- **Saving.** Volume changes save with the project. A project holding one opens only in a version of the editor that has them.

**Related.** [Volume and mute](#volume-and-mute) · [Duck others](#duck-others) · [Fade-in and fade-out](#fade-in-and-fade-out) · [+ Effect ▾](timeline.md#effect) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## Extract audio

**Where to find it.** Media library › a video clip's **⋯** › **Extract audio**, or, for several videos at once, the selection bar's **⋯** › **Extract audio** ([Selecting several clips](media-library.md#selecting-several-clips)).

**What it does.** Makes a new audio clip from the video's sound, so the sound can be placed as an audio track on its own — trimmed, faded and ducked independently of the picture.

**Details.** The new clip is named after the video with *(audio)* appended, and it is the same imported bytes played as sound — no re-encoding, no loss, and no wait. Its lifetime is its own: removing the video from the library leaves the extracted clip working. In a project saved with references only, the extracted clip re-links from the original video file, since it has no file of its own on disk. A failure is reported in the library's failure list. [Download](media-library.md#downloading-a-clip) saves the extracted clip as a WAV of its sound.

**Related.** [The ⋯ menu](media-library.md#the-menu) · [Open Project… and re-linking media](projects.md#open-project-and-re-linking-media) · [Show me in my project](panels.md#walkthroughs-show-me-in-my-project), the walkthrough at the top of this section

## One mix for preview and export

**Where to find it.** Nothing to operate; a property of every export.

**What it does.** Guarantees that what the preview plays is what the exported file contains.

**Details.** One rule composes every source's volume, mute, fades, transition crossfade and ducking, and a track's, video entry's or video overlay's [volume changes](#volume-change), into the gain it plays at, and both the preview and the export read that rule — so the two cannot drift. Every export carries the mix: the video formats record it with the picture, and the two [*Audio only* formats](export.md#audio-only-webm-opus-and-mp3) — WebM/Opus and MP3 — record the mix alone. A soundless element — a still, a slate, an image overlay, or a clip whose sound the browser cannot decode — adds nothing to the mix. One exception, in Firefox only: the preview plays a video entry's [Volume above 1](#volume-and-mute) at 1, while the export raises it as asked. A browser can take up to about 0.2 s to start a sound, and a moment to start the next clip at a cut. So after you press Play, and now and then after a cut, the preview may play an audio track up to a tenth faster or slower, at the same pitch, until it is in step with the picture: a second or two. The export does not do that. Where a clip takes longer to start, as one from a large or long recording can, the picture stands still for that long. The preview then stops an audio track or a video overlay once it is a quarter of a second ahead, and plays it on from the same place when the picture has caught up with it.

**Related.** [Volume and mute](#volume-and-mute) · [The output frame](concepts.md#the-output-frame)

## Waveforms

**Where to find it.** The coverage bar under each sound-bearing row.

**What it does.** Draws the clip's loudness along the bar, so a beat, a pause or a sentence can be found by eye.

**Details.** Audio tracks, video entries and video overlays draw their clip's amplitude across the bar's span; a still, a slate, an image overlay and a clip whose sound cannot be decoded keep the plain bar. The waveform follows the trim, is drawn from the media in this session, and is never stored in a project file.

**Related.** [A row](timeline.md#a-row) · [Extract audio](#extract-audio)
