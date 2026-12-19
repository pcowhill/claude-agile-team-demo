# 0010. A gap in the sequence is a black slate marked as a gap

- Status: accepted
- Date: 2026-12-19
- Links: #1147 (this decision), #1135 (customer feedback: "support gaps
  between clips … the current behavior of having clips automatically
  connect to one another to remain the default"), #143 (colour slates),
  #379 (Freeze frame, whose placement Add ▾ → Gap reuses), ADR 0009 (the
  graphical Timeline that draws it)

## Context

The sequence has always been gapless by construction:
`TimelineState.entries` play one after another, and an entry's start is
derived from the entries and transitions before it (`entryStartTime`,
`locateInSequence` in `playback.ts`). #1135 asks for gaps between clips,
with clips still closing up by default. A gap is a stretch of the Video
track where nothing plays. It must render black and silent in the Preview
and in every export format, and audio tracks, overlays, text and shapes
must keep playing over it. It must save, and old projects must open
unchanged.

#1147 left two representations open:

1. **A start time on each entry.** Every reader of sequence timing would
   read it: 11 non-test files use `entryStartTime` or `locateInSequence`
   (measured on `a6f0a8d`). Everything that ripples the sequence would
   also have to decide whether a gap before an entry survives a move, a
   trim or a removal. That decision is the magnetic rule itself, and it
   would have to be made again at every one of those call sites.
2. **A gap as an entry** with a duration and no media. Sequence timing
   stays a sum of durations, so none of those 11 files changes. The
   question is only which kind of entry.

A new `kind: 'gap'` would be a widened kind. `isSlateEntry` and
`isStillEntry` are called 68 times in 11 non-test files on `a6f0a8d`
(`git grep -o "isSlateEntry(\|isStillEntry(" a6f0a8d -- src ':!*.test.*'`
returns 70 hits, two of them the definitions), and the preview,
the export, the frame snapshot and the project file each have a per-kind
branch. Each branch would have to learn a fourth way to draw nothing, or
send a gap to the video or image path, which reads `url` and would fail.

## Decision

A gap is a **colour slate whose colour is black (`GAP_COLOR`, `#000000`),
marked `gap: true`**, named "Gap" (`gapEntry` in `timeline.ts`). It is
`kind: 'slate'`, so `isSlateEntry` and `isStillEntry` hold for it, and
`isGapEntry` tells it apart.

Every slate path already does what a gap needs. The preview and the
export draw a slate as a flat fill, so a gap is black. A slate is
soundless. Overlays, text, shapes and audio tracks draw and play over it.
It has no trim, and its length is set with `still-duration-set`. Picture
treatments, settings copies and the reducer's per-slate refusals already
exclude it. So the representation adds no render code at all.

The flag changes only what the user is shown and offered:

- the reducer refuses `slate-color-set` on a gap;
- the graphical Timeline draws its block as an outlined empty space
  (`TrackBlock.gap`, class `tt-block-gap`), still `kind: 'slate'`, so it
  drags and resizes as a slate does;
- the Timeline List shows a "Gap" row with an outlined thumbnail and bar,
  and only its length (*Lasts*);
- the Inspector names it *Gap* and shows no Effects group.

**Making a gap** is **Add ▾ → Gap**: a 2 s gap at the playhead, placed by
Freeze frame's rule (`freezeTargetAt(…, 'split')`, `gap-inserted` sharing
`frame-frozen`'s insertion). The issue also offered a modifier-drag
gesture. It is not built, because one gesture is enough to make a gap and
the other can follow if the customer asks. **Closing a gap** is removing
it: its row's ✕, or Delete on the Timeline. Moves and trims stay
magnetic. A gap is an entry in the order, so it travels with its
neighbours, and #1141's and #1142's behaviour is unchanged.

**In the project file** a gap is a slate entry with one more key,
`"gap": true`, written only on a gap. A gap-free project saves byte for
byte as before. The schema version does not change. A project with gaps
is written at the slate version (5) or whatever its other content
forces, because an older build that ignores the unknown key opens each
gap as a black colour slate named "Gap". That is the same picture and the
same sound, which is what the version bump exists to protect against
(`projectFile.ts`, "Compatibility contract"). On open, `gap` must be
`true`, on a slate, with colour `#000000`. Anything else is refused as a
foreign writer's.

## Consequences

- No preview, export, snapshot or timing code changed. A gap is black
  because a black slate is, and every export format gets that for free.
- Every place that treats slates specially treats gaps the same way. That
  is right for rendering and for refusing picture treatments. A place
  where a gap should differ from a slate is UI, and must check
  `isGapEntry`. The grep for it is
  `git grep -n "isSlateEntry\|kind === 'slate'" -- src`.
- A transition at a gap's edge crossfades into or out of black, which is
  a fade to or from black. It is allowed, as on any slate.
- Splitting a gap (razor, Split at the playhead) gives two gaps, because
  the halves are spreads of the entry.
- An older build that re-saves a project drops the `gap` key, and the gap
  becomes a black slate. Nothing is lost from the picture or the sound.
- If gaps ever need to differ from black, a start-time model or a
  `kind: 'gap'` remains possible. This decision would then be superseded
  together with the `gap` key's reading.
