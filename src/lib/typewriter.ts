/**
 * The *Typewriter* entrance's letters (#1423): which part of a text has been
 * typed at a moment, and where that part stands in the finished text. Its
 * exit (#1424) is the same read backwards, so its last letter goes first.
 */

let segmenter: Intl.Segmenter | undefined

/** An Arabic lam, and the alefs that follow it: every font draws the two as one shape. */
const LAM = /^\u0644/
const ALEF = /^[\u0622\u0623\u0625\u0627]/

/**
 * The part of `content` typed at `progress` through the entrance (0..1): its
 * beginning, in whole letters as a reader sees them, so an emoji of several
 * code points or a letter with its accents appears at once. A space is a
 * letter here, as it is on a typewriter. A line break is none: it comes with
 * the letter after it. An Arabic lam and alef are one, because they are
 * drawn as one: half of that shape is no letter (#1443).
 *
 * The first letter is there as the entrance starts and each one stands for
 * an equal share of it, so the last is typed before the end, and is seen
 * even when the entrance fills the text's whole window.
 */
export function typedText(content: string, progress: number): string {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  /** Where each letter ends. */
  const ends: number[] = []
  let afterLam = false
  for (const { segment, index } of segmenter.segment(content)) {
    if (afterLam && ALEF.test(segment)) ends.pop()
    afterLam = LAM.test(segment)
    if (!/^[\r\n]/.test(segment)) ends.push(index + segment.length)
  }
  const typed = Math.floor(progress * ends.length) + 1
  return typed >= ends.length ? content : content.slice(0, ends[typed - 1])
}

const RTL_LETTER = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u

/** Whether a line has letters written right to left, so that its beginning need not stand at its left. */
export function hasRightToLeft(line: string): boolean {
  return RTL_LETTER.test(line)
}

/** A stretch of a line, from its left edge to its right one, as fractions of the whole line's width. */
export type LineStretch = readonly [left: number, right: number]

/**
 * Where the typed beginning of `line` stands in the whole of it, from the
 * browser's own layout of it in `font` (a CSS font, as a canvas takes it).
 *
 * Written right to left, where a letter stands depends on what follows it: a
 * number or a bracket after a Hebrew word stands to the word's left, and the
 * number's own digits still read left to right (#1443). A canvas cannot say
 * where a letter is, and the page can: the line is laid out unseen for as
 * long as it takes to ask, as the Preview has it.
 *
 * A stretch is as wide as its letters' advance. The tip of a letter that
 * reaches under the next one, as an Arabic reh's does, is outside it: 3.6 px
 * of a 640 px frame at a quarter of its height, until the next is typed.
 */
export function typedStretches(line: string, typed: string, font: string): LineStretch[] {
  const probe = document.createElement('div')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText = 'all: initial; position: fixed; left: 0; top: 0; white-space: pre; visibility: hidden; pointer-events: none'
  probe.style.font = font
  const content = document.createTextNode(line)
  probe.append(content)
  document.body.append(probe)
  try {
    const whole = probe.getBoundingClientRect()
    if (whole.width === 0) return []
    const range = document.createRange()
    range.setStart(content, 0)
    range.setEnd(content, typed.length)
    return Array.from(range.getClientRects(), ({ left, right }): LineStretch => [
      (left - whole.left) / whole.width,
      (right - whole.left) / whole.width,
    ])
  } finally {
    probe.remove()
  }
}
