/**
 * The *Typewriter* entrance's letters (#1423): which part of a text has been
 * typed at a moment, and where a canvas draws it so that every letter stands
 * where it stands in the finished text.
 */

let segmenter: Intl.Segmenter | undefined

/**
 * The part of `content` typed at `progress` through the entrance (0..1): its
 * beginning, in whole letters as a reader sees them, so an emoji of several
 * code points or a letter with its accents appears at once. A space is a
 * letter here, as it is on a typewriter. A line break is none: it comes with
 * the letter after it.
 *
 * The first letter is there as the entrance starts and each one stands for
 * an equal share of it, so the last is typed before the end, and is seen
 * even when the entrance fills the text's whole window.
 */
export function typedText(content: string, progress: number): string {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  /** Where each letter ends. */
  const ends: number[] = []
  for (const { segment, index } of segmenter.segment(content)) {
    if (!/^[\r\n]/.test(segment)) ends.push(index + segment.length)
  }
  const typed = Math.floor(progress * ends.length) + 1
  return typed >= ends.length ? content : content.slice(0, ends[typed - 1])
}

const RTL_LETTER = '[\\p{Script=Hebrew}\\p{Script=Arabic}\\p{Script=Syriac}\\p{Script=Thaana}\\p{Script=Nko}]'
/** A stretch written right to left: from one such letter to another, with no other letter between them. */
const RTL_RUNS = new RegExp(`${RTL_LETTER}(?:[^\\p{L}]*${RTL_LETTER})*\\p{M}*`, 'gu')

/** A piece of a line to draw, and how far its left edge is from the whole line's. */
export interface TypedPiece {
  text: string
  left: number
}

/**
 * How to draw the beginning of `line` where it stands in the whole of it.
 * Written left to right, that is from the line's left edge. A stretch
 * written right to left starts at its own right edge instead, so its typed
 * part is a piece by itself, against that edge.
 */
export function typedPieces(line: string, typed: string, widthOf: (text: string) => number): TypedPiece[] {
  const pieces: TypedPiece[] = []
  let from = 0
  const add = (to: number, rightToLeft: boolean) => {
    const text = line.slice(from, Math.min(to, typed.length))
    if (text !== '') {
      const left = rightToLeft ? widthOf(line.slice(0, to)) - widthOf(text) : from === 0 ? 0 : widthOf(line.slice(0, from))
      pieces.push({ text, left })
    }
    from = to
  }
  for (const run of line.matchAll(RTL_RUNS)) {
    add(run.index, false)
    add(run.index + run[0].length, true)
  }
  add(line.length, false)
  return pieces
}
