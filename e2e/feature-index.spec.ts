import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { withFakeMedia } from './fakeMedia'
import { chooseClipAction, openClipMenu } from './clipMenu'
import { chooseFromFileMenu } from './fileMenu'
import { chooseFromFrameMenu } from './frameMenu'
import { openPicture } from './pictureDisclosure'
import { ADD_PROGRESS_BAR, ADD_SHAPES, ADD_SLATE, ADD_TEXT, openAddMenu, subtitleStyleToggle } from './timelineMenu'
import { chooseEffect, chooseRowAction, openEffectMenu, openRowMenu } from './timelineRowMenu'
import { sineWav } from './sineWav'
import { showTimelineList } from './timelineListTab'

/**
 * The guide's contract with the customer's requirement that no feature may
 * exist in the app the guide does not mention (#476, design #477 §6.1, issue
 * #485): a walk of the running editor collects every control it can see, and
 * every one must be an entry in `docs/guide/feature-index.md`.
 *
 * **The surfaces this walk opens.** It cannot find a control behind a menu it
 * never opens, so the list is written here rather than left to be inferred —
 * a session that adds a new surface adds it here too:
 *
 * - the header: File ▾ (and its Export ▸ submenu), View ▾ (#1104, and its
 *   Workspace ▸ submenu, #1143), Help ▾,
 *   Save, Export Project…
 * - the panel tabs and their ✕ (#1104), recorded from the editor's area;
 *   the Timeline's ≡ panel menu and its first Move … next to … submenu
 *   (#1105), and its Move … to an edge of the window submenu (#1165)
 * - the media library: its own controls, Record ▾, View ▾, and a row's ⋯
 * - the preview: the transport, Frame ▾, and — since #536 — a chapter
 *   marker: the preview while its name field is open, the badge under the
 *   seek bar, and the badge's own menu
 * - the timeline: the header controls and the Canvas preset, each section's
 *   heading controls, and for every row — expanded — its inline controls,
 *   its Picture disclosure, its ⋯ menu and its + Effect ▾ menu
 * - Add ▾, and the Subtitle style disclosure it reveals; with every plugin
 *   on, Add ▾ again and the Title template gallery (#860), once per template
 * - with every plugin on, the media library header again and the Sound
 *   library dialog (#861)
 * - the Settings dialog, with a saved style whose name is being edited
 *   (#1427), the Plugins dialog, and the Export project dialog
 *   on each of its formats
 * - the keyboard cheat sheet, for the shortcut combos, together with the
 *   shortcut hints the menus show
 * - the five visual editors (#507): Crop, Zoom, Overlay, Text and
 *   Redaction, each from the Adjust visually… button on the row it edits,
 *   and the shape editor (#685) from a shape group's Draw shapes… button
 * - the Save style dialog (#1426), and a row's ⋯ once a style is saved
 * - the Trim window (#707), from a video entry's Trim… button
 * - the Cut window (#827), from the same entry's Cut… button
 * - the recording dialog, in all three of its states (#514) — counting
 *   down, recording, and paused
 * - the Save mode dialog, and the Open project dialog it writes the file
 *   for, both before and after its clips are re-linked
 * - the discard guard (#520), in both its wordings: one dialog whose
 *   confirm button is named for what it is about to do, so New Project and
 *   Open Project… over an unsaved edit show different buttons over it
 *
 * Several controls exist only under a condition (`troubleshooting.md`, *A
 * control is missing*), so the walk creates the condition: it adds a
 * transition between two entries, enables both plugins, turns Duck others
 * on, sets the export marks, expands the preview, adds both end fades
 * (#1233) and a progress bar (#1293), and — since #507 — adds a
 * zoom and a redaction region, because neither a zoom's fields nor a
 * region's exist until one has been made. Since #525 it adds the other two
 * + Effect ▾ effects for the same reason: a speed segment's three fields
 * and a pause's two exist only once the effect does. Since #536 it adds a
 * chapter marker before the export dialog is opened, because a marker's
 * badge, its menu and its naming field exist only once a marker does — and
 * so does the export dialog's Each chapter option (#529), which is how the
 * gap was found.
 *
 * **What it deliberately does not open** — and so cannot check:
 *
 * - the **screen, webcam and screen + camera** recording sources. The
 *   display-capture prompt cannot be auto-answered the way the fake
 *   microphone can, and the dialog's own controls are the same three
 *   states whichever source filled it.
 * - the **user guide panel** itself, which is documentation rather than
 *   product surface (#485's own decision).
 *
 * Their controls may be indexed; the walk neither requires nor forbids an
 * entry for them, and it never fails for an entry it did not meet, so extra
 * entries are allowed by design.
 *
 * **What it does not judge**: whether a page explains a feature well. It
 * checks that an index entry exists. The explaining is the content PRs' job
 * and the reviewer's.
 */

/**
 * Chromium's fake media device, so the walk can open the recording dialog
 * (#507): `getUserMedia` delivers a generated tone and the permission is
 * auto-granted, which is the idiom `record-voice-over.spec.ts` and the other
 * recording specs use.
 * `withFakeMedia` (`fakeMedia.ts`) gives each browser its own fakes (#599).
 */
withFakeMedia(test)

/** Stands in for a clip, row or section name while a label is normalized. */
const ELEMENT = '‹element›'

/** The Sound library's sounds (#861), whose names its row buttons carry. */
const SOUND_NAMES = (
  JSON.parse(
    readFileSync(new URL('../src/plugins/soundLibrary/sounds/manifest.json', import.meta.url), 'utf8'),
  ) as { sounds: { name: string }[] }
).sounds.map((sound) => sound.name)

/** The Sample media plugin's clips and stills (#1305), whose names its row buttons carry. */
const SAMPLE_NAMES = (
  JSON.parse(
    readFileSync(new URL('../src/plugins/sampleMedia/samples/manifest.json', import.meta.url), 'utf8'),
  ) as { samples: { name: string }[] }
).samples.map((sample) => sample.name)

/**
 * How a control's accessible name is turned into the name the Feature Index
 * lists. Every rule exists because the app's name carries something that is
 * not part of the control: the element it acts on, a unit, or live state.
 * Applied in order.
 */
const SHAPE_RULES: { pattern: RegExp; replacement: string; why: string }[] = [
  {
    pattern: / slider$/,
    replacement: '',
    why: 'a number field and its range slider share a name; the slider adds the word',
  },
  {
    // Built from the manifest rather than added to the element names: sound
    // names such as Click, Pop and Error are ordinary words that other
    // controls' names could contain.
    pattern: new RegExp(`^(?:Play|Stop) (?:${SOUND_NAMES.join('|')})$`),
    replacement: 'Play a sound',
    why: "a Sound library row's ▶ names the sound it plays, and reads Stop while it plays (#861)",
  },
  {
    pattern: new RegExp(`^Add (?:${[...SOUND_NAMES, ...SAMPLE_NAMES].join('|')}) to the library$`),
    replacement: 'Add to the library',
    why: "a Sound library or Sample media row's Add names the item it adds (#861, #1305)",
  },
  {
    pattern: / \((?:percent|0 to 1|0 to 4|(?:fraction|percent) of frame (?:width|height))\)$/,
    replacement: '',
    why: 'the unit is told to a screen reader, and is not part of the name',
  },
  {
    pattern: / in (?:seconds|pixels|frames per second)$/,
    replacement: '',
    why: 'as above — a unit, not a name',
  },
  {
    pattern: / \(currently [^)]*\)$/,
    replacement: '',
    why: 'Rotate says the angle it is at now, which changes as it is used',
  },
  {
    pattern: / \(unsaved changes\)$/,
    replacement: '',
    why: "Save says whether the project is dirty, which is state, not the control's name",
  },
  {
    pattern: / \(\d+:\d\d(?:\.\d+)? – \d+:\d\d(?:\.\d+)?\)$/,
    replacement: '',
    why: "the Marked range option names the marks' own times, which move with them",
  },
  {
    pattern: /^Chapter marker .+ at \d+:\d\d(?:\.\d+)?$/,
    replacement: 'Chapter marker',
    why: "a marker's badge names the marker and its own time (Chapter marker Intro at 0:03), neither of which is part of the control (#536)",
  },
  {
    pattern: /^Name of chapter marker at \d+:\d\d(?:\.\d+)?$/,
    replacement: 'Name of chapter marker',
    why: 'the naming field says which marker it names, by the time it sits at (#536)',
  },
  {
    pattern: /^(Rename|Remove|Name of) style .+$/,
    replacement: '$1 style',
    why: "a saved style's buttons and its name field in Settings say which style they act on, by the user's own name for it (#1427)",
  },
  {
    pattern: / \(\d+ files?\)$/,
    replacement: '',
    why: "Each chapter says how many files the run would write — the project's marker count, not the control's name (#529, #536)",
  },
  {
    pattern: /between position \d+ and \d+/,
    replacement: '',
    why: 'a transition button names the two entries it sits between',
  },
  {
    pattern: new RegExp(`\\b(?:of|for|on|from) ${ELEMENT}`, 'g'),
    replacement: '',
    why: 'the element a row control acts on, with the preposition that introduces it (Remove zoom 1 *from* ‹element›)',
  },
  {
    pattern: new RegExp(ELEMENT, 'g'),
    replacement: '',
    why: 'the element named anywhere else in the label (Move ‹element› up)',
  },
  {
    pattern: / region \d+/,
    replacement: ' region',
    why: "a redaction or spotlight control names which of an element's regions it edits, which is a position in a list rather than part of the control (#492, #532). The stem keeps the feature's own word — Spotlight region dim, not Region dim — because Spotlight is what the Picture ▸ group is called",
  },
  {
    pattern: /\b([Zz])oom \d+/g,
    replacement: '$1oom',
    why: "the same shape one effect up: a zoom control names which of an entry's zooms it edits, a position in a list rather than part of the control (#421). Both cases, because Remove says it in lower case",
  },
  {
    pattern: /\b([Ss])peed segment \d+/g,
    replacement: '$1peed segment',
    why: "the same shape again: a speed segment's fields name which of an entry's segments they edit (#525). Both cases, because Remove says it in lower case. The stem keeps the effect's whole name — the entry is Speed segment factor, not Speed factor, because Speed segment is what the + Effect ▾ item and the row both call it",
  },
  {
    pattern: /\b([Mm])ove \d+/g,
    replacement: '$1ove',
    why: "an overlay Move's fields name which of its Moves they edit (#834), a position in a list, as the zoom's do. Safe beside Move up and Move down, which carry no number: the digit is what this matches",
  },
  {
    pattern: /\b([Vv]ignette|[Bb]lur|[Ff]ilm grain|[Oo]ld film|VHS|[Cc]hromatic aberration|[Gg]litch|[Pp]ixelate) \d+/g,
    replacement: '$1',
    why: "a Visual effects row's fields name which of an entry's vignettes, blurs, film grains, old films, VHS effects, chromatic aberrations, glitches or pixelates they edit (#862, #870, #871), a position in a list, as the zoom's do. Both cases, because Remove says it in lower case, except VHS, an initialism, which keeps its capitals",
  },
  {
    pattern: /\b([Vv])olume change \d+/g,
    replacement: '$1olume change',
    why: "a track's volume change fields name which of its changes they edit (#1025), a position in a list, as the zoom's do. Both cases, because Remove says it in lower case",
  },
  {
    pattern: /\b([Pp])ause \d+/g,
    replacement: '$1ause',
    why: "as the speed segment above (#525). Safe beside Pause and Pause recording, which carry no number: the digit is what this matches",
  },
  {
    pattern: / of the selected shapes\b/,
    replacement: '',
    why: "the shape editor's style bar (#686) names what it restyles; each control is the row's own field of the same name, applied to the selection",
  },
  {
    pattern: /^(Expand|Collapse) all .*elements$/,
    replacement: '$1 all',
    why: 'the fold-all pair names the section or the whole timeline it folds',
  },
  {
    pattern: /^(Expand|Collapse) .+ section$/,
    replacement: '$1 section',
    why: "a section heading's fold names its own section",
  },
  {
    pattern: /^(?:Media library|Preview|Timeline List|Timeline) panel menu$/,
    replacement: '≡ (panel menu)',
    why: "a panel's menu trigger is the ≡ glyph; its accessible name says which panel's (#1105)",
  },
  {
    pattern: /^Move (?:Media library|Preview|Timeline List|Timeline) next to .+$/,
    replacement: 'Move … next to …',
    why: 'the panel menu names the panel it moves and the panel it moves it beside (#1105)',
  },
  {
    pattern: /^(Left of|Right of|Above|Below|Stack with) (?:Media library|Preview|Timeline List|Timeline)(?:, (?:Media library|Preview|Timeline List|Timeline))*$/,
    replacement: '$1 …',
    why: 'a place in the panel menu names the panel, or the stacked panels, it is beside (#1105)',
  },
  {
    pattern: /^Move (?:Media library|Preview|Timeline List|Timeline) to an edge of the window$/,
    replacement: 'Move … to an edge of the window',
    why: 'the panel menu names the panel it moves to an outer edge of the area (#1165)',
  },
  {
    pattern: /^Move (?:Media library|Preview|Timeline List|Timeline) tab (left|right)$/,
    replacement: 'Move … tab $1',
    why: "a stacked panel's menu names the panel whose tab it moves along the row (#1127)",
  },
  {
    pattern: /^Close (?:Media library|Preview|Timeline List|Timeline)$/,
    replacement: 'Close (panel menu)',
    why: "the panel menu's Close names the panel it closes (#1105); a tab's ✕ says \"Close … panel\" and is mapped below",
  },
]

/**
 * Names that are one control in the app but read differently in the
 * accessibility tree, mapped to the Feature Index's entry. Each says why the
 * two differ — the index lists what the reader sees on screen, and a reader
 * who saw `Duck others` must find `Duck others`.
 */
const ALIASES: { from: string; to: string; why: string }[] = [
  {
    from: 'Duck other audio while plays',
    to: 'Duck others',
    why: 'the checkbox reads "Duck others"; the accessible name spells out what it ducks',
  },
  {
    from: 'Mains frequency',
    to: 'Mains',
    why: 'the choice after Clean up voice is labelled "Mains"; the name says it is a frequency',
  },
  { from: 'Add to timeline', to: 'Add', why: 'the button reads "Add"; the name says where' },
  {
    from: 'More actions',
    to: '⋯ menu',
    why: 'the trigger is the ⋯ glyph; "More actions" is its accessible name',
  },
  {
    from: 'Trim in point',
    to: 'In',
    why: 'the field is labelled "In"; the accessible name says what it trims',
  },
  { from: 'Trim out point', to: 'Out', why: 'as above, the field is labelled "Out"' },
  {
    from: 'Undo last timeline edit',
    to: 'Undo',
    why: 'the button reads "↺ Undo"; the name says which undo',
  },
  { from: 'Redo timeline edit', to: 'Redo', why: 'as above, the button reads "↻ Redo"' },
  {
    from: 'Use transition on every boundary',
    to: 'Use on every boundary',
    why: 'the button reads "Use on every boundary"; the name says which transition it spreads (#1059)',
  },
  {
    from: 'Rotate 90 degrees clockwise',
    to: 'Rotate',
    why: 'the button reads "Rotate <angle>°"; each press turns it by 90°',
  },
  {
    from: 'Flip horizontally',
    to: 'Flip H',
    why: 'the checkbox reads "Flip H"; the accessible name spells the axis out',
  },
  { from: 'Flip vertically', to: 'Flip V', why: 'as above, the checkbox reads "Flip V"' },
  {
    from: 'Adjust the crop visually',
    to: 'Adjust visually…',
    why: 'both visual-editor buttons read "Adjust visually…"; the name says which editor opens',
  },
  {
    from: 'Adjust the placement visually',
    to: 'Adjust visually…',
    why: 'as above — the placement editor, same button text',
  },
  {
    from: 'Adjust Redaction region visually',
    to: 'Adjust visually…',
    why: 'as above — the redaction editor (#493), same button text; the shape rule above lifted the region number out',
  },
  {
    from: 'Adjust Spotlight region visually',
    to: 'Adjust visually…',
    why: 'as above — the spotlight editor (#533), same button text; the shape rule above lifted the region number out',
  },
  {
    from: 'Adjust Zoom visually',
    to: 'Adjust visually…',
    why: 'as above — the zoom editor (#413), same button text; the shape rule above lifted the zoom number out',
  },
  // The five visual editors' own controls (#507). Each is drawn once, in
  // five editors, and a reader looking one up has seen the word on screen —
  // so five accessible names collapse onto the one entry the reader would
  // search for, exactly as the row controls above do.
  {
    from: 'Close the crop editor',
    to: '✕ (close a visual editor)',
    why: "an editor's close is the ✕ glyph with no words; its accessible name says which editor's it is",
  },
  {
    from: 'Close the placement editor',
    to: '✕ (close a visual editor)',
    why: 'as above — the overlay and text editors share this one, both placing something',
  },
  {
    from: 'Close the redaction editor',
    to: '✕ (close a visual editor)',
    why: 'as above — the redaction editor (#493)',
  },
  {
    from: 'Close the spotlight editor',
    to: '✕ (close a visual editor)',
    why: 'as above — the spotlight editor (#533)',
  },
  {
    from: 'Close the shape editor',
    to: '✕ (close a visual editor)',
    why: 'as above — the shape editor (#685)',
  },
  {
    from: 'Draw the shapes visually',
    to: 'Draw shapes…',
    why: 'the button reads "Draw shapes…"; the name says which group\'s shapes it opens (#685)',
  },
  {
    from: 'Rectangle tool',
    to: 'Rectangle',
    why: 'the shape editor\'s tool reads "Rectangle"; "tool" tells it apart from + Add shape\'s item (#685)',
  },
  {
    from: 'Ellipse tool',
    to: 'Ellipse',
    why: 'as above — the shape editor\'s Ellipse tool (#685)',
  },
  {
    from: 'Arrow tool',
    to: 'Arrow',
    why: 'as above — the shape editor\'s Arrow tool (#685)',
  },
  {
    from: 'Badge tool',
    to: 'Badge',
    why: 'as above — the shape editor\'s Badge tool (#689)',
  },
  // The Trim window (#707): its controls read as glyphs or short words on
  // screen, and their accessible names say what each does.
  {
    from: 'Trim in the Trim window',
    to: 'Trim…',
    why: 'the button reads "Trim…"; the name says which entry it trims (#707)',
  },
  {
    from: 'Close the Trim window without applying',
    to: '✕ (close the Trim window)',
    why: "the window's close is the ✕ glyph with no words; its accessible name says what closing does (#707)",
  },
  // The Split window (#825): the Trim window's frame, its controls named
  // the same way.
  {
    from: 'Split in the Split window',
    to: 'Split…',
    why: 'the button reads "Split…"; the name says which entry it splits (#825)',
  },
  {
    from: 'Close the Split window without splitting',
    to: '✕ (close the Split window)',
    why: "as the Trim window's ✕: a glyph, its name saying what closing does (#825)",
  },
  {
    from: 'Play from the split point',
    to: '▶ Play (the Split window)',
    why: 'the button reads "▶ Play"; the name says where it plays from (#825)',
  },
  // The Cut window (#827): the Trim window's frame again, named the same way.
  {
    from: 'Cut a part out in the Cut window',
    to: 'Cut…',
    why: 'the button reads "Cut…"; the name says which entry it cuts a part out of (#827)',
  },
  {
    from: 'Close the Cut window without cutting',
    to: '✕ (close the Cut window)',
    why: "as the Trim window's ✕: a glyph, its name saying what closing does (#827)",
  },
  {
    from: 'Play cut',
    to: '▶ Play cut',
    why: 'the button reads "▶ Play cut"; the name drops the glyph (#827)',
  },
  {
    from: 'Split point in seconds',
    to: 'Split at',
    why: 'the field is labelled "Split at"; the name says what it holds (#825)',
  },
  {
    from: 'Back one frame',
    to: '◀ frame',
    why: 'the button reads "◀ frame"; the name spells the glyph out (#707)',
  },
  {
    from: 'Forward one frame',
    to: 'frame ▶',
    why: 'as above, the button reads "frame ▶" (#707)',
  },
  {
    from: 'In point to apply',
    to: 'In',
    why: 'the Trim window\'s field is labelled "In"; the name tells it apart from the row\'s own In, which it is applied to (#707)',
  },
  {
    from: 'Out point to apply',
    to: 'Out',
    why: 'as above, the field is labelled "Out" (#707)',
  },
  {
    from: 'Close the Zoom editor',
    to: '✕ (close a visual editor)',
    why: 'as above — the zoom editor, whose name is capitalised because the zoom it edits is "Zoom 1"',
  },
  {
    from: 'Preview time of Zoom',
    to: 'Preview',
    why: 'the scrub slider is labelled "Preview"; the accessible name says whose time it scrubs',
  },
  {
    from: 'Preview time of Redaction region',
    to: 'Preview',
    why: 'as above — the same slider in the redaction editor (#493)',
  },
  {
    from: 'Preview time of Spotlight region',
    to: 'Preview',
    why: 'as above — the same slider in the spotlight editor (#533)',
  },
  {
    from: 'Preview time',
    to: 'Preview',
    why: 'as above — the same slider in the shape editor (#686), whose group the element rule took out of the name',
  },
  {
    from: 'Loop the hold of Zoom',
    to: '↻ Loop',
    why: 'the toggle reads "↻ Loop"; the accessible name says what it plays',
  },
  {
    from: 'Loop the window of Redaction region',
    to: '↻ Loop',
    why: 'as above — the same toggle in the redaction editor, over a region\'s window',
  },
  {
    from: 'Loop the window of Spotlight region',
    to: '↻ Loop',
    why: 'as above — the same toggle in the spotlight editor (#533)',
  },
  {
    from: 'Loop the window',
    to: '↻ Loop',
    why: 'as above — the same toggle in the shape editor (#686), over the group\'s window',
  },
  {
    from: 'Reset crop in the editor',
    to: 'Reset crop',
    why: 'the editor\'s button reads "Reset" and clears the same crop the row\'s own Reset does; one control name, two places',
  },
  {
    from: 'Remove from timeline',
    to: '✕ (remove from timeline)',
    why: 'the button is the ✕ glyph and has no words',
  },
  {
    from: 'Expand',
    to: '▾ (expand a row)',
    why: 'the row disclosure is the ▾ glyph; the name says what it does',
  },
  { from: 'Collapse', to: '▾ (expand a row)', why: 'the same button, named for its open state' },
  {
    from: 'Expand section',
    to: '▾ (fold a section)',
    why: "a section heading's own ▾, which folds the whole section",
  },
  { from: 'Collapse section', to: '▾ (fold a section)', why: 'the same button, once open' },
  { from: 'Collapse all', to: '▲ ▼ (fold all)', why: 'the pair is drawn as ▲ and ▼, without words' },
  { from: 'Expand all', to: '▲ ▼ (fold all)', why: 'as above — the other half of the pair' },
  { from: 'Move up', to: '↑ (move up)', why: 'the button is the ↑ glyph' },
  { from: 'Move down', to: '↓ (move down)', why: 'the button is the ↓ glyph' },
  { from: 'Jump to previous cut', to: '⏮ (previous cut)', why: 'the button is the ⏮ glyph' },
  { from: 'Jump to next cut', to: '⏭ (next cut)', why: 'the button is the ⏭ glyph' },
  { from: 'Mark in', to: '⇥ Mark in', why: 'the button carries the ⇥ glyph before its words' },
  { from: 'Mark out', to: '⇤ Mark out', why: 'as above, with ⇤' },
  { from: 'Loop playback', to: '↻ Loop', why: 'the toggle is the ↻ glyph' },
  { from: 'Play preview', to: '▶ Play', why: 'the button is the ▶ glyph' },
  {
    from: 'Preview',
    to: '▶ (preview a clip)',
    why: "a library row's ▶, which plays the source in place",
  },
  {
    from: 'Select',
    to: 'Select a clip',
    why: "a library row's checkbox has no visible label of its own",
  },
  {
    from: 'Seek bar',
    to: 'Seek bar',
    why: 'the bar has no visible label; "Seek within sequence" is its accessible name',
  },
  {
    from: 'Preview view',
    to: 'View (preview)',
    why: 'the preview header\'s View ▾ (#667); its accessible name says which panel, as the media library has a View ▾ too',
  },
  {
    from: 'Library view',
    to: 'View (media library)',
    why: "the media library header's View ▾; its accessible name says which panel's, since the header's own View ▾ (#1104) is the plain View",
  },
  {
    from: 'Close Media library panel',
    to: '✕ (close a panel)',
    why: "a panel tab's close is the ✕ glyph with no words; its accessible name says which panel (#1104)",
  },
  { from: 'Close Preview panel', to: '✕ (close a panel)', why: "as above, the Preview panel's tab" },
  { from: 'Close Timeline List panel', to: '✕ (close a panel)', why: "as above, the Timeline List panel's tab" },
  { from: 'Close Timeline panel', to: '✕ (close a panel)', why: "as above, the graphical Timeline panel's tab (#1137)" },
  {
    from: 'Add a shape to',
    to: '+ Add shape',
    why: "a shape group's + Add shape ▾ (#683); its accessible name says which group it adds to",
  },
  {
    from: 'Seek within sequence',
    to: 'Seek bar',
    why: 'as above — the accessible name says what it seeks',
  },
]

/** Normalizes one accessible name to the Feature Index entry it belongs to. */
export function featureKey(accessibleName: string, elementNames: readonly string[]): string {
  let key = accessibleName
  // Longest first, so "clip.webm at position 1" goes before "clip.webm".
  for (const name of [...elementNames].sort((a, b) => b.length - a.length)) {
    key = key.split(name).join(ELEMENT)
  }
  for (const { pattern, replacement } of SHAPE_RULES) key = key.replace(pattern, replacement)
  key = key.replace(/\s+/g, ' ').trim()
  return ALIASES.find((alias) => alias.from === key)?.to ?? key
}

const CONTROL_ROLES = [
  'button',
  'checkbox',
  'combobox',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'radio',
  'slider',
  'spinbutton',
  'switch',
  'textbox',
] as const

/** Records a short solid-colour WebM so rows have a decodable source. */
async function recordWebm(page: Page, ms: number): Promise<Buffer> {
  const base64 = await page.evaluate(async (ms) => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
    const chunks: Blob[] = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve()
    })
    recorder.start()
    const start = performance.now()
    await new Promise<void>((resolve) => {
      const draw = () => {
        ctx.fillStyle = 'rgb(0, 0, 205)'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (performance.now() - start > ms) resolve()
        else requestAnimationFrame(draw)
      }
      draw()
    })
    recorder.stop()
    await stopped
    const buffer = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()
    let binary = ''
    for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
    return btoa(binary)
  }, ms)
  return Buffer.from(base64, 'base64')
}

/** A solid PNG, so the still and the image overlay have a real source. */
async function makePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgb(205, 120, 0)'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'))
    const buffer = await blob.arrayBuffer()
    let binary = ''
    for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
    return btoa(binary)
  })
  return Buffer.from(base64, 'base64')
}

/**
 * Every control inside `scope`, as `role<TAB>accessible name`, plus every
 * shortcut hint (`<kbd>`) as `kbd<TAB>combo`.
 *
 * The accessible name is what identifies a control: a `<select>`'s own text
 * is every option run together, and an icon button (↑, ✕, ⋯, ▾) has no words
 * at all. The `<kbd>` hints are marked `aria-hidden` so an item is found by
 * its label alone, which is why they are collected separately rather than
 * falling out of the names.
 */
async function controlsIn(scope: Locator): Promise<string[]> {
  return scope.evaluate((root, roles) => {
    const selector = roles.map((role) => `[role="${role}"]`).join(',')
    const implicit = 'button,input:not([type="hidden"]),select,textarea,a[href],summary'
    const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()
    /** A node's words, without the ▾ carets and hints it marks `aria-hidden`. */
    const wordsOf = (node: Element, withoutControls: boolean): string => {
      const copy = node.cloneNode(true) as HTMLElement
      for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove()
      if (withoutControls) {
        for (const control of copy.querySelectorAll('input,select,textarea,button')) control.remove()
      }
      return clean(copy.textContent)
    }
    const found: string[] = []
    for (const node of root.querySelectorAll(`${selector},${implicit}`)) {
      const element = node as HTMLElement
      if (element.closest('[aria-hidden="true"]') !== null) continue
      const labelledBy = element.getAttribute('aria-labelledby')
      const labels = (element as HTMLInputElement).labels
      const label = labels !== undefined && labels !== null && labels.length > 0 ? labels[0] : null
      // A form control's own text is not a name: a `select` reads as every
      // option run together. Only a `<label>` beside it, or `aria-label`.
      const isFormControl = /^(input|select|textarea)$/.test(element.tagName.toLowerCase())
      const accessible = clean(
        element.getAttribute('aria-label') ??
          (labelledBy === null
            ? null
            : root.ownerDocument.getElementById(labelledBy)?.textContent) ??
          (label === null ? (isFormControl ? '' : wordsOf(element, false)) : wordsOf(label, true)),
      )
      const role = element.getAttribute('role') ?? element.tagName.toLowerCase()
      if (accessible.length > 0) found.push(`${role}\t${accessible}`)
    }
    for (const key of root.querySelectorAll('kbd')) {
      const combo = clean(key.textContent)
      if (combo.length > 0) found.push(`kbd\t${combo}`)
    }
    return found
  }, CONTROL_ROLES as unknown as string[])
}

/**
 * The Feature Index's entries: the bolded name opening each bullet of
 * `docs/guide/feature-index.md`. Read from the source rather than the
 * rendered panel, so a failure names the file a session must edit; the
 * compile test (`tools/guide/guideContent.test.ts`) is what checks every
 * entry's link resolves.
 */
function indexEntries(): Set<string> {
  const source = readFileSync(join('docs', 'guide', 'feature-index.md'), 'utf8')
  const entries = new Set<string>()
  for (const line of source.split('\n')) {
    const match = /^-\s+\*\*(.+?)\*\*/.exec(line)
    if (match !== null) entries.add(match[1].trim())
  }
  return entries
}

test('every control in the app has a Feature Index entry (#485)', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1280, height: 900 })
  // Force the download path for Save (the `save.spec.ts` idiom): with the
  // File System Access picker present, Save As… opens a native dialog no
  // driver can answer, and this walk needs the file it writes to reach the
  // Open project dialog. It changes where the bytes go, not which controls
  // the Save mode dialog offers.
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await page.goto('./')

  const collected = new Map<string, string>()
  const record = async (surface: string, scope: Locator) => {
    for (const row of await controlsIn(scope)) {
      if (!collected.has(row)) collected.set(row, surface)
    }
  }

  // A project with one of every row kind, so every row's controls exist.
  const webm = await recordWebm(page, 1200)
  const png = await makePng(page)
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'clip.webm', mimeType: 'video/webm', buffer: webm },
    { name: 'picture.png', mimeType: 'image/png', buffer: png },
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(2) },
  ])

  const library = page.getByRole('region', { name: 'Media library' })
  const timeline = page.getByRole('region', { name: 'Timeline List' })
  const preview = page.getByRole('region', { name: 'Preview' })
  for (const name of ['clip.webm', 'picture.png', 'tone.wav']) {
    await expect(library.getByRole('listitem').filter({ hasText: name })).toBeVisible()
  }

  await page.getByRole('button', { name: 'Add clip.webm to timeline' }).click()
  await page.getByRole('button', { name: 'Add picture.png to timeline' }).click()
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
  await chooseClipAction(page, 'clip.webm', 'Add as overlay')
  await chooseClipAction(page, 'picture.png', 'Add as overlay')

  const addMenu = await openAddMenu(page)
  await record('Add ▾', addMenu)
  await addMenu.getByRole('menuitem', { name: ADD_SLATE, exact: true }).click()
  await expect(addMenu).toHaveCount(0)
  const addMenuAgain = await openAddMenu(page)
  await addMenuAgain.getByRole('menuitem', { name: ADD_TEXT, exact: true }).click()
  await expect(addMenuAgain).toHaveCount(0)
  await expect(timeline.getByRole('button', { name: /^More actions for text overlay/ })).toBeVisible()
  // A shape group (#683) holding every kind, so a rectangle's Corners field
  // and an arrow's fields exist as well as an ellipse's fields.
  const addMenuShapes = await openAddMenu(page)
  await addMenuShapes.getByRole('menuitem', { name: ADD_SHAPES, exact: true }).click()
  await expect(addMenuShapes).toHaveCount(0)
  // The progress bar (#1293): its row exists only once the project has a
  // bar, and its Chapter ticks only once a marker does, which the walk
  // adds below, before the timeline is recorded.
  const addMenuBar = await openAddMenu(page)
  await addMenuBar.getByRole('menuitem', { name: ADD_PROGRESS_BAR, exact: true }).click()
  await expect(addMenuBar).toHaveCount(0)
  await timeline.getByRole('button', { name: 'Add a shape to shape group at position 1' }).click()
  const addShapeMenu = page.getByRole('menu', { name: 'Add a shape to shape group at position 1' })
  await record('+ Add shape ▾', addShapeMenu)
  await addShapeMenu.getByRole('menuitem', { name: 'Rectangle', exact: true }).click()
  await expect(addShapeMenu).toHaveCount(0)
  // And an arrow (#684), for its tail, tip, heads and head-size fields.
  await timeline.getByRole('button', { name: 'Add a shape to shape group at position 1' }).click()
  await page
    .getByRole('menu', { name: 'Add a shape to shape group at position 1' })
    .getByRole('menuitem', { name: 'Arrow', exact: true })
    .click()
  await expect(timeline.getByRole('listitem', { name: 'Arrow 3 of shape group at position 1' })).toBeVisible()
  // And a numbered badge (#689), for its centre, size, number and colour fields.
  await timeline.getByRole('button', { name: 'Add a shape to shape group at position 1' }).click()
  await page
    .getByRole('menu', { name: 'Add a shape to shape group at position 1' })
    .getByRole('menuitem', { name: 'Badge', exact: true })
    .click()
  await expect(timeline.getByRole('listitem', { name: 'Badge 4 of shape group at position 1' })).toBeVisible()
  // And the Draw on entrance (#690), whose draw-on time exists only once
  // it is chosen; the Fade in field it replaces is still met on the audio
  // track. A text's Slide up (#1422) and Slide down (#1424) have times of
  // their own the same way.
  await timeline.getByRole('combobox', { name: 'Entrance of shape group at position 1' }).selectOption('draw-on')
  await expect(
    timeline.getByRole('spinbutton', { name: 'Draw-on time of shape group at position 1 in seconds' }),
  ).toBeVisible()
  await timeline.getByRole('combobox', { name: 'Entrance of text overlay at position 1' }).selectOption('slide-up')
  await expect(
    timeline.getByRole('spinbutton', { name: 'Entrance time of text overlay at position 1 in seconds' }),
  ).toBeVisible()
  await timeline.getByRole('combobox', { name: 'Exit of text overlay at position 1' }).selectOption('slide-down')
  await expect(
    timeline.getByRole('spinbutton', { name: 'Exit time of text overlay at position 1 in seconds' }),
  ).toBeVisible()

  await record('the header', page.locator('header'))
  // The panels' tabs sit outside the regions they name (#1104).
  await record('the panel tabs', page.getByRole('main'))
  await record('the media library', library)
  await record('the preview', preview)
  await record('the timeline', timeline)

  // The header menus. The panel is taken as "the menu that is open" rather
  // than by name: not every panel is named for its trigger's word (Record ▾
  // opens a menu named "Recording sources").
  for (const trigger of ['File', 'View', 'Help', 'Record', 'Library view', 'Preview view', 'Frame']) {
    await page.getByRole('button', { name: trigger, exact: true }).click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await record(`${trigger} ▾`, menu)
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
  }
  // A panel's ≡ menu (#1105), and the places one of its Move … next to …
  // submenus offers. Every panel's menu has the same items, named for it.
  await page.getByRole('button', { name: 'Timeline List panel menu', exact: true }).click()
  const panelMenu = page.getByRole('menu', { name: 'Timeline List panel menu' })
  await expect(panelMenu).toBeVisible()
  await record('a panel menu (≡)', panelMenu)
  await panelMenu.getByRole('menuitem', { name: 'Move Timeline List next to Preview' }).click()
  const placeMenu = page.getByRole('menu', { name: 'Move Timeline List next to Preview' })
  await expect(placeMenu).toBeVisible()
  await record("a panel menu's Move … next to …", placeMenu)
  await page.keyboard.press('Escape')
  await expect(panelMenu).toHaveCount(0)
  // Its Move … to an edge of the window submenu (#1165).
  await page.getByRole('button', { name: 'Timeline List panel menu', exact: true }).click()
  await panelMenu.getByRole('menuitem', { name: 'Move Timeline List to an edge of the window' }).click()
  const edgeMenu = page.getByRole('menu', { name: 'Move Timeline List to an edge of the window' })
  await expect(edgeMenu).toBeVisible()
  await record("a panel menu's Move … to an edge of the window", edgeMenu)
  await page.keyboard.press('Escape')
  await expect(panelMenu).toHaveCount(0)
  // A stacked panel's menu adds Move … tab left / right (#1127): stack the
  // Timeline with the Preview from the menu, record, then Reset panel layout.
  await page.getByRole('button', { name: 'Timeline List panel menu', exact: true }).click()
  await panelMenu.getByRole('menuitem', { name: 'Move Timeline List next to Preview' }).click()
  await page.getByRole('menuitem', { name: 'Stack with Preview', exact: true }).click()
  await page.getByRole('button', { name: 'Timeline List panel menu', exact: true }).click()
  await expect(panelMenu.getByRole('menuitem', { name: 'Move Timeline List tab left' })).toBeVisible()
  await record('a stacked panel menu (≡)', panelMenu)
  await page.keyboard.press('Escape')
  await expect(panelMenu).toHaveCount(0)
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Reset panel layout', exact: true }).click()
  // Since #1143 the default holds the Timeline in front of the List, and
  // the Inspector, which repeats the selected row's controls. The walk
  // brings the List to the front and closes the Inspector, so it goes on
  // from the layout it had.
  await expect(page.locator('.panel-frame[data-panels~="timeline"]')).toHaveCount(1)
  await showTimelineList(page)
  await page.getByRole('button', { name: 'Close Inspector panel', exact: true }).click()
  // The graphical Timeline (#1137), which View ▾ brings to the front of the
  // Timeline List's stack: its zoom controls, its tab and its ≡ menu.
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Timeline', exact: true }).click()
  const tracks = page.getByRole('region', { name: 'Timeline', exact: true })
  await expect(tracks).toBeVisible()
  await record('the Timeline panel', tracks)
  await record('the panel tabs, with the Timeline open', page.getByRole('main'))
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Reset panel layout', exact: true }).click()
  await expect(page.locator('.panel-frame[data-panels~="timeline"]')).toHaveCount(1)
  await showTimelineList(page)
  await page.getByRole('button', { name: 'Close Inspector panel', exact: true }).click()

  // ── A chapter marker (#536) ─────────────────────────────────────────
  //
  // Frame ▾ › Add chapter marker at playhead, which the rows above enable
  // (the item is disabled on an empty timeline). A new marker opens its
  // name field focused, so the preview is recorded while the field is
  // there, then Enter commits the default name and the walk moves on. The
  // badge under the seek bar is a menu of its own — Rename…, Move to
  // playhead, Remove — and the export dialog below offers Each chapter only
  // once a marker exists, which is how #529 found this gap. Before the
  // marks are set, so the marker sits at 0:00 and inside whatever range the
  // export dialog is later asked about.
  await chooseFromFrameMenu(page, 'preview-add-marker')
  const markerName = preview.getByRole('textbox', { name: /^Name of chapter marker at / })
  await expect(markerName).toBeFocused()
  await record('the preview, naming a new chapter marker', preview)
  await page.keyboard.press('Enter')
  await expect(markerName).toHaveCount(0)
  const markerBadge = preview.getByRole('button', { name: /^Chapter marker Chapter 1 at / })
  await expect(markerBadge).toBeVisible()
  await record('the preview with a chapter marker', preview)
  await markerBadge.click()
  const markerMenu = page.getByRole('menu', { name: 'Chapter marker Chapter 1' })
  await expect(markerMenu).toBeVisible()
  await record("a chapter marker's menu", markerMenu)
  await page.keyboard.press('Escape')
  await expect(markerMenu).toHaveCount(0)

  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Export', exact: true }).click()
  const exportSubmenu = page.getByRole('menu', { name: 'Export' })
  await expect(exportSubmenu).toBeVisible()
  await record('File ▾ › Export ▸', exportSubmenu)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  // View ▾ › Workspace ▸ (#1143): the presets.
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Workspace', exact: true }).click()
  const workspaceSubmenu = page.getByRole('menu', { name: 'Workspace' })
  await expect(workspaceSubmenu).toBeVisible()
  await record('View ▾ › Workspace ▸', workspaceSubmenu)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  const clipMenu = await openClipMenu(page, 'clip.webm')
  await record("a library row's ⋯", clipMenu)
  await page.keyboard.press('Escape')
  await expect(clipMenu).toHaveCount(0)

  // Rows are taken from the ⋯ triggers, which exist once per row — the
  // Expand/Collapse buttons include the section headings' fold-all pairs.
  const positions = await timeline
    .getByRole('button', { name: /^More actions for / })
    .evaluateAll((nodes) =>
      nodes.map((node) => (node.getAttribute('aria-label') ?? '').replace(/^More actions for /, '')),
    )
  expect(positions.length, 'one row of each kind is on the timeline').toBe(8)

  for (const position of positions) {
    const expand = timeline.getByRole('button', { name: `Expand ${position}`, exact: true })
    if ((await expand.count()) > 0) await expand.click()
  }
  await record('an expanded timeline row', timeline)

  for (const position of positions) {
    if ((await page.getByRole('button', { name: `Picture of ${position}`, exact: true }).count()) > 0) {
      await openPicture(page, position)
      await record(`the Picture disclosure of ${position}`, timeline)
    }
    const rowMenu = await openRowMenu(page, position)
    await record("a row's ⋯", rowMenu)
    await page.keyboard.press('Escape')
    await expect(rowMenu).toHaveCount(0)
    if ((await page.getByRole('button', { name: `+ Effect on ${position}`, exact: true }).count()) > 0) {
      const menu = await openEffectMenu(page, position)
      await record('+ Effect ▾', menu)
      await page.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
    }
  }
  await record('the timeline with every row open', timeline)

  // Save style… (#1426) and, once a style is saved, Apply style. The list
  // Apply style opens holds the user's own names, so it is not collected.
  const styled = positions.find((position) => position.startsWith('text overlay'))!
  await chooseRowAction(page, styled, 'Save style…')
  const saveStyle = page.getByRole('dialog', { name: `Save the style of ${styled}` })
  await record('the Save style dialog', saveStyle)
  await saveStyle.getByRole('textbox', { name: 'Name' }).fill('Walk')
  await saveStyle.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(saveStyle).toHaveCount(0)
  const styledMenu = await openRowMenu(page, styled)
  await record("a row's ⋯ with a style saved", styledMenu)
  await page.keyboard.press('Escape')
  await expect(styledMenu).toHaveCount(0)

  const subtitle = subtitleStyleToggle(page)
  await expect(subtitle).toBeVisible()
  if ((await subtitle.getAttribute('aria-expanded')) !== 'true') await subtitle.click()
  await expect(subtitle).toHaveAttribute('aria-expanded', 'true')
  await record('the Subtitle style disclosure', timeline)

  for (const item of ['Settings…', 'Plugins…'] as const) {
    await chooseFromFileMenu(page, item)
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await record(`the ${item.replace('…', '')} dialog`, dialog)
    if (item === 'Settings…') {
      await dialog.getByRole('button', { name: 'Rename style Walk' }).click()
      await expect(dialog.getByRole('textbox', { name: 'Name of style Walk' })).toBeFocused()
      await record('the Settings dialog, a style being renamed', dialog)
      await page.keyboard.press('Escape')
    }
    // Every plugin on, so the formats and transitions they add exist below.
    if (item === 'Plugins…') {
      for (const plugin of [
        'GIF export',
        'Shaped wipes',
        'Pattern transitions',
        'More export formats',
        'Title templates',
        'Sound library',
        'Sample media',
        'Visual effects',
        'Font pack',
      ] as const) {
        const enable = dialog.getByRole('button', { name: `Enable ${plugin}`, exact: true })
        if ((await enable.count()) > 0) await enable.click()
        await expect(dialog.getByRole('button', { name: `Disable ${plugin}`, exact: true })).toBeVisible()
      }
      await record('the Plugins dialog, all enabled', dialog)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }

  // Add ▾ again with every plugin on: Title templates adds an item, and its
  // gallery is a surface of its own (#860). One template at a time shows
  // its fields, so each is chosen in turn.
  const addMenuPlugins = await openAddMenu(page)
  await record('Add ▾ with every plugin on', addMenuPlugins)
  await addMenuPlugins.getByRole('menuitem', { name: 'Title template…', exact: true }).click()
  const gallery = page.getByRole('dialog', { name: 'Title template' })
  await expect(gallery).toBeVisible()
  for (const template of await gallery.getByRole('radio').all()) {
    await template.check()
    await record('the Title template dialog', gallery)
  }
  await page.keyboard.press('Escape')
  await expect(gallery).toHaveCount(0)

  // The media library header with every plugin on: the media plugins add
  // Free media…, and its dialog is a surface of its own (#861, #1304).
  await record('the media library with every plugin on', library)
  await library.getByRole('button', { name: 'Free media…', exact: true }).click()
  const sounds = page.getByRole('dialog', { name: 'Free media' })
  await expect(sounds).toBeVisible()
  await record('the Free media dialog', sounds)
  await page.keyboard.press('Escape')
  await expect(sounds).toHaveCount(0)

  // The controls that exist only once something is set up.
  await timeline.getByRole('button', { name: /^Add transition/ }).first().click()
  await expect(page.getByRole('combobox', { name: /^Transition type/ })).toBeVisible()
  await record('a transition between two entries', timeline)

  // The sequence's end fades (#1233): a fade's length field and its ✕
  // exist only once the fade does, as a transition's do.
  await timeline.getByRole('button', { name: '+ Fade in from black' }).click()
  await timeline.getByRole('button', { name: '+ Fade out to black' }).click()
  await expect(timeline.getByRole('spinbutton', { name: /^Fade in from black duration/ })).toBeVisible()
  await expect(timeline.getByRole('spinbutton', { name: /^Fade out to black duration/ })).toBeVisible()
  await record('the fades at the sequence ends', timeline)

  // Each of these reads what an input just revealed, so it waits for the
  // control to be there with a retrying matcher first: a bare read on the
  // next line can see the render before it (`quality-and-ci.md`), and here
  // that would quietly collect less rather than fail.
  const duck = timeline.getByRole('checkbox', { name: /^Duck other audio/ })
  await duck.check()
  await expect(timeline.getByRole('spinbutton', { name: /^Duck level/ })).toBeVisible()
  await record('an audio track with Duck others on', timeline)

  // The mains frequency exists only while the sound is cleaned up (#1418).
  await timeline.getByRole('checkbox', { name: /^Clean up voice/ }).first().check()
  await expect(timeline.getByRole('combobox', { name: /^Mains frequency/ })).toBeVisible()
  await record('a sound with Clean up voice on', timeline)

  await preview.getByRole('button', { name: 'Mark in', exact: true }).click()
  await page.getByRole('slider', { name: 'Seek within sequence' }).fill('1')
  await preview.getByRole('button', { name: 'Mark out', exact: true }).click()
  await expect(preview.getByRole('button', { name: /Marks/ })).toBeVisible()
  await record('the preview with both marks set', preview)


  await page.getByRole('button', { name: 'Export Project…' }).click()
  const exportDialog = page.getByRole('dialog', { name: 'Export project' })
  await expect(exportDialog).toBeVisible()
  // Each format in turn: the Output group changes with the format chosen.
  // The Range group's radios are in the same list, Each chapter among them
  // now that the project has a marker (#536).
  for (const format of await exportDialog.getByRole('radio').all()) {
    await format.check()
    await record('the Export project dialog', exportDialog)
  }
  await page.keyboard.press('Escape')
  await expect(exportDialog).toHaveCount(0)

  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Keyboard shortcuts…', exact: true }).click()
  const cheatSheet = page.getByRole('dialog')
  await expect(cheatSheet).toBeVisible()
  await record('the keyboard cheat sheet', cheatSheet)
  await page.keyboard.press('Escape')
  await expect(cheatSheet).toHaveCount(0)

  // ── The five visual editors (#507) ──────────────────────────────────
  //
  // Each draws under the row it edits, behind an Adjust visually… button
  // that is a toggle, so the same button closes what it opened; the
  // Settings switch that gates them all is on by default. Two have to have
  // their subject made first — a zoom before it can be adjusted, and a
  // redaction region before it can be dragged — and making the region is
  // what brings the Redact fields themselves into the walk, which is a
  // sixth surface of exactly this kind for one button click (#507).
  const openEditors = timeline.getByRole('dialog')
  const walkEditor = async (trigger: Locator, surface: string) => {
    await trigger.click()
    const editor = openEditors.first()
    await expect(editor).toBeVisible()
    await record(surface, editor)
    await trigger.click()
    await expect(openEditors).toHaveCount(0)
  }

  // A zoom on the first sequence entry, which is also the first entry's own
  // zoom fields — neither exists until an effect is added.
  const [firstEntry] = positions
  await chooseEffect(page, firstEntry, 'Zoom')
  await expect(timeline.getByRole('spinbutton', { name: `Zoom 1 scale of ${firstEntry}` })).toBeVisible()
  await record('an entry with a zoom', timeline)
  await walkEditor(
    timeline.getByRole('button', { name: `Adjust Zoom 1 of ${firstEntry} visually`, exact: true }),
    'the zoom editor',
  )

  // A vignette, a blur, film grain, old film, VHS, chromatic aberration, a glitch and a pixelate on the same entry (#862, #870, #871): with every plugin on,
  // + Effect ▾ offers them, and each one's fields exist only once it does.
  const effectsWithPlugins = await openEffectMenu(page, firstEntry)
  await record('+ Effect ▾ with every plugin on', effectsWithPlugins)
  await page.keyboard.press('Escape')
  await expect(effectsWithPlugins).toHaveCount(0)
  await chooseEffect(page, firstEntry, 'Vignette')
  await chooseEffect(page, firstEntry, 'Blur')
  await chooseEffect(page, firstEntry, 'Film grain')
  await chooseEffect(page, firstEntry, 'Old film')
  await chooseEffect(page, firstEntry, 'VHS')
  await chooseEffect(page, firstEntry, 'Chromatic aberration')
  await chooseEffect(page, firstEntry, 'Glitch')
  await chooseEffect(page, firstEntry, 'Pixelate')
  await expect(timeline.getByRole('spinbutton', { name: `Blur 1 amount of ${firstEntry} (percent)` })).toBeVisible()
  await expect(timeline.getByRole('spinbutton', { name: `Film grain 1 size of ${firstEntry}` })).toBeVisible()
  await expect(timeline.getByRole('spinbutton', { name: `Old film 1 amount of ${firstEntry} (percent)` })).toBeVisible()
  await expect(timeline.getByRole('spinbutton', { name: `VHS 1 amount of ${firstEntry} (percent)` })).toBeVisible()
  await expect(
    timeline.getByRole('spinbutton', { name: `Chromatic aberration 1 amount of ${firstEntry} (percent)` }),
  ).toBeVisible()
  await expect(timeline.getByRole('spinbutton', { name: `Glitch 1 frequency of ${firstEntry} (percent)` })).toBeVisible()
  await expect(
    timeline.getByRole('spinbutton', { name: `Pixelate 1 block size of ${firstEntry} in pixels` }),
  ).toBeVisible()
  await record('an entry with a vignette, a blur, film grain, old film, VHS, chromatic aberration, a glitch and a pixelate', timeline)

  // A redaction region on the same entry: the region's own fields, then the
  // editor that drags it.
  await timeline.getByRole('button', { name: `Add a redaction region on ${firstEntry}`, exact: true }).click()
  await expect(timeline.getByRole('combobox', { name: `Redaction region 1 style of ${firstEntry}` })).toBeVisible()
  await record('an element with a redaction region', timeline)
  await walkEditor(
    timeline.getByRole('button', {
      name: `Adjust Redaction region 1 of ${firstEntry} visually`,
      exact: true,
    }),
    'the redaction editor',
  )

  // A spotlight region on the same entry (#532): its own fields, added
  // here rather than trusted, because a region's controls exist only once
  // the region does — the same gap #536 closed for the chapter-marker
  // surface above.
  // Its visual editor is walked just below (#533).
  await timeline
    .getByRole('button', { name: `Add a spotlight region on ${firstEntry}`, exact: true })
    .click()
  await expect(
    timeline.getByRole('combobox', { name: `Spotlight region 1 shape of ${firstEntry}` }),
  ).toBeVisible()
  await record('an element with a spotlight region', timeline)
  // …and the editor that drags it (#533), the redaction editor's twin.
  await walkEditor(
    timeline.getByRole('button', {
      name: `Adjust Spotlight region 1 of ${firstEntry} visually`,
      exact: true,
    }),
    'the spotlight editor',
  )

  // The crop editor, on the same entry's Picture group.
  await walkEditor(
    timeline.getByRole('button', { name: `Adjust the crop of ${firstEntry} visually`, exact: true }),
    'the crop editor',
  )

  // The placement editor, on every row that offers one — an overlay's
  // rectangle and a text overlay's centre share the button's name but not
  // their editors' contents, so both are walked rather than the first only.
  for (const position of positions) {
    const adjust = timeline.getByRole('button', {
      name: `Adjust the placement of ${position} visually`,
      exact: true,
    })
    if ((await adjust.count()) === 0) continue
    await walkEditor(adjust, `the placement editor of ${position}`)
  }

  // The shape editor (#685), from the shape group's Draw shapes… button:
  // its tool strip and its own close.
  await walkEditor(
    timeline.getByRole('button', {
      name: 'Draw the shapes of shape group at position 1 visually',
      exact: true,
    }),
    'the shape editor',
  )

  // The Trim window (#707), from the first entry's Trim… button: a modal
  // dialog over the editor rather than a visual editor under the row, so it
  // is recorded on its own and closed with Escape.
  await timeline
    .getByRole('button', { name: `Trim ${firstEntry} in the Trim window`, exact: true })
    .click()
  const trimWindow = page.getByRole('dialog', { name: `Trim ${firstEntry}` })
  await expect(trimWindow).toBeVisible()
  await record('the Trim window', trimWindow)
  await page.keyboard.press('Escape')
  await expect(trimWindow).toHaveCount(0)

  // The Split window (#825), from the same entry's Split… button: modal, as
  // the Trim window is, and closed the same way.
  await timeline
    .getByRole('button', { name: `Split ${firstEntry} in the Split window`, exact: true })
    .click()
  const splitWindow = page.getByRole('dialog', { name: `Split ${firstEntry}` })
  await expect(splitWindow).toBeVisible()
  await record('the Split window', splitWindow)
  await page.keyboard.press('Escape')
  await expect(splitWindow).toHaveCount(0)

  // The Cut window (#827), from the same entry's Cut… button: modal, as the
  // Trim and Split windows are, and closed the same way.
  await timeline
    .getByRole('button', { name: `Cut a part out of ${firstEntry} in the Cut window`, exact: true })
    .click()
  const cutWindow = page.getByRole('dialog', { name: `Cut ${firstEntry}` })
  await expect(cutWindow).toBeVisible()
  await record('the Cut window', cutWindow)
  await page.keyboard.press('Escape')
  await expect(cutWindow).toHaveCount(0)

  // ── A speed segment and a pause (#525) ──────────────────────────────
  //
  // The other two + Effect ▾ effects. Neither has a visual editor, so the
  // block above never met them, and like the zoom their fields exist only
  // once the effect does — the menu items were always collected, the seven
  // controls they draw never were. Both go on the same video entry, which
  // is the kind that takes a remap at all.
  await chooseEffect(page, firstEntry, 'Speed segment')
  await expect(
    timeline.getByRole('spinbutton', { name: `Speed segment 1 factor of ${firstEntry}` }),
  ).toBeVisible()
  await chooseEffect(page, firstEntry, 'Pause')
  await expect(
    timeline.getByRole('spinbutton', { name: `Pause 1 hold of ${firstEntry} in seconds` }),
  ).toBeVisible()
  await record('an entry with a speed segment and a pause', timeline)

  // ── An overlay Move (#834) ──────────────────────────────────────────
  //
  // + Effect ▾ › Move's fields exist only once a Move does, as the zoom's
  // and the remaps' do. It goes on the video overlay; an image overlay's
  // row draws the same fields.
  await chooseEffect(page, 'overlay clip.webm at position 1', 'Move')
  await expect(
    timeline.getByRole('spinbutton', { name: 'Move 1 glide of overlay clip.webm at position 1 in seconds' }),
  ).toBeVisible()
  await record('an overlay with a Move', timeline)
  // Its placement editor (#835): with a Move it gains the Preview slider
  // and the line naming which place a drag edits.
  await walkEditor(
    timeline.getByRole('button', {
      name: 'Adjust the placement of overlay clip.webm at position 1 visually',
      exact: true,
    }),
    'the placement editor of an overlay with a Move',
  )

  // ── A volume change on the audio track (#1025) ──────────────────────
  //
  // + Effect ▾ › Volume change's fields exist only once a change does, as
  // a Move's do.
  await chooseEffect(page, 'audio track tone.wav at position 1', 'Volume change')
  await expect(
    timeline.getByRole('spinbutton', {
      name: 'Volume change 1 level of audio track tone.wav at position 1 (0 to 4)',
    }),
  ).toBeVisible()
  await record('an audio track with a volume change', timeline)

  // ── The recording dialog (#507) ─────────────────────────────────────
  //
  // Three states since #514, each with controls of its own: counting down
  // (Start now), recording (Pause, Stop) and paused (Resume). Chromium's
  // fake device — the launch flags at the top of this file, the idiom every
  // recording spec uses — grants the microphone with no prompt, so the
  // dialog really opens. Microphone rather than a screen source: the
  // display-capture prompt cannot be auto-answered the same way, and the
  // dialog's controls are the same three states whatever the source.
  await page.getByRole('button', { name: 'Record', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Microphone', exact: true }).click()
  const recordDialog = page.getByRole('dialog', { name: 'Recording voice-over' })
  await expect(recordDialog).toBeVisible()
  await record('the recording dialog, counting down', recordDialog)

  await recordDialog.getByRole('button', { name: 'Start now', exact: true }).click()
  await expect(recordDialog.getByTestId('record-phase')).toContainText('Recording')
  await record('the recording dialog, recording', recordDialog)

  await recordDialog.getByRole('button', { name: 'Pause recording', exact: true }).click()
  await expect(recordDialog.getByTestId('record-phase')).toContainText('Paused')
  await record('the recording dialog, paused', recordDialog)

  // Cancel, not Stop: a delivered clip would land in the library and change
  // the project this walk is about to save.
  await recordDialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(recordDialog).toHaveCount(0)

  // ── The Save mode and Open project dialogs (#507) ───────────────────
  //
  // Last of all, because opening a project replaces the timeline every
  // surface above was collected from. Saving references-only is also what
  // produces the file the Open project dialog needs: its re-link step
  // exists precisely because a references-only file carries no media (#77),
  // so the two surfaces are walked with one save between them.
  await chooseFromFileMenu(page, 'Save As…')
  const saveMode = page.getByRole('dialog', { name: 'Save project' })
  await expect(saveMode).toBeVisible()
  await record('the Save mode dialog', saveMode)

  await saveMode.getByRole('radio', { name: 'Store references only', exact: true }).check()
  const downloading = page.waitForEvent('download')
  await saveMode.getByRole('button', { name: 'Save…', exact: true }).click()
  const projectBytes = await readFile((await (await downloading).path())!)
  await expect(saveMode).toHaveCount(0)

  // ── The discard guard (#520) ────────────────────────────────────────
  //
  // One dialog with two wordings: its confirm button is named for what it
  // is about to do, so File ▾ › New Project and File ▾ › Open Project…
  // raise the same guard with different buttons. It needs an unsaved edit
  // standing, which is why it sits here and not earlier — the save above
  // has just made the project clean, so the walk dirties it again with one
  // field that touches no row: the canvas preset is project state and is
  // always on screen, where a row's own field needs its row still open.
  //
  // Cancelled both times, never confirmed: Discard and start new would
  // empty the timeline the rest of this section still needs, and Discard
  // and open chains straight into the browser's own file picker — which is
  // why the Open project dialog below is still reached through the file
  // input, exactly as it was before this guard was walked.
  await timeline.getByRole('combobox', { name: 'Canvas aspect' }).selectOption({ index: 1 })
  const discardGuard = page.getByRole('dialog', { name: 'Discard unsaved changes?' })
  for (const [item, surface] of [
    ['New Project', 'the discard guard, starting a new project'],
    ['Open Project…', 'the discard guard, opening a project'],
  ] as const) {
    await chooseFromFileMenu(page, item)
    await expect(discardGuard).toBeVisible()
    await record(surface, discardGuard)
    await discardGuard.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(discardGuard).toHaveCount(0)
  }

  await page
    .getByTestId('project-file-input')
    .setInputFiles([
      { name: 'walk.bvep', mimeType: 'application/gzip', buffer: projectBytes },
    ])
  const openDialog = page.getByRole('dialog', { name: 'Open walk.bvep' })
  await expect(openDialog).toBeVisible()
  await record('the Open project dialog', openDialog)

  // Re-linked as well as missing: the dialog's own list gains a per-clip
  // state, and Open project only becomes usable once every clip is linked.
  await page.getByTestId('relink-file-input').setInputFiles([
    { name: 'clip.webm', mimeType: 'video/webm', buffer: webm },
    { name: 'picture.png', mimeType: 'image/png', buffer: png },
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: sineWav(2) },
  ])
  await expect(openDialog.getByRole('button', { name: 'Open project', exact: true })).toBeEnabled()
  await record('the Open project dialog, every clip re-linked', openDialog)
  await openDialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(openDialog).toHaveCount(0)

  // A shape's fields name the shape within its group (#683), e.g.
  // "Border colour of Ellipse 1 of shape group at position 1"; the walk adds
  // an arrow third (#684) and a badge fourth (#689).
  const shapeNames = positions
    .filter((position) => position.startsWith('shape group'))
    .flatMap((position) => [
      `Ellipse 1 of ${position}`,
      `Rectangle 2 of ${position}`,
      `Arrow 3 of ${position}`,
      `Badge 4 of ${position}`,
    ])
  const elementNames = [...shapeNames, ...positions, 'clip.webm', 'picture.png', 'tone.wav']
  const wanted = new Map<string, string>()
  for (const [row, surface] of collected) {
    const [role, name] = row.split('\t')
    const key = role === 'kbd' ? name : featureKey(name, elementNames)
    if (key.length > 0 && !wanted.has(key)) wanted.set(key, surface)
  }

  const entries = indexEntries()
  const missing = [...wanted]
    .filter(([key]) => !entries.has(key))
    .sort(([a], [b]) => a.localeCompare(b))

  if (process.env.FEATURE_INDEX_DUMP) {
    testInfo.attach('collected', {
      body: [...wanted]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, surface]) => `${key}\t${surface}`)
        .join('\n'),
      contentType: 'text/plain',
    })
    console.log(`\nCOLLECTED ${wanted.size}, MISSING ${missing.length}`)
    console.log(missing.map(([key, surface]) => `${key}\t\t(${surface})`).join('\n'))
  }

  expect(
    missing.map(([key, surface]) => `${key}  —  seen in ${surface}`),
    'every control the walk met is an entry in docs/guide/feature-index.md',
  ).toEqual([])
  // A guard on the walk itself: a collection that silently stopped finding
  // controls would otherwise pass with an empty missing list. Raised with
  // each widening — 162 originally, 194 with #507's four surfaces, 205 with
  // #520's discard guard and #525's speed segment and pause (the other two
  // came from #527's transport control and its key), 215 with #532's
  // spotlight region's ten, 220 with #536's chapter marker (its badge, menu
  // item and naming field, and the Each chapter option the marker reveals)
  // — keeping roughly the slack the original 150-against-162 left, so a
  // surface that stops opening is caught while an ordinary control being
  // retired is not.
  expect(wanted.size, 'the walk collected the whole app').toBeGreaterThan(210)
})
