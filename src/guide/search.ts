import type { GuideBlock, GuideDocument, GuideInline } from '../lib/guide/document'
import type { GuideConstants } from '../lib/guide/constantNames'
import { shortcutsFor } from '../lib/shortcuts'

/**
 * The guide's search (#478, design #477 §5): an index of passages built in
 * the browser from the compiled guide the first time the panel opens, and
 * a prefix-matching query over it. No library: the corpus is a few hundred
 * kilobytes at most, and prefix matching over it is predictable — `duck`
 * finds *Duck others* and *ducking*, and a query the customer expects to
 * work but that does not is a content bug (add the word), not a ranking
 * mystery.
 *
 * Passages are what a hit points at: a section title, a heading, or one
 * body block (paragraph, list, table…) under its nearest heading. Several
 * words in a query must all match the same passage.
 *
 * **Ranking** (#1315, from the customer's note on #1310: `zoom` found
 * *Zooming and scrolling* before *Zooms*). Hits are sorted by these keys,
 * each one deciding only between hits the keys before it left equal:
 *
 * 1. **Kind**: title, then heading, then body. The answer to "duck others"
 *    is the heading named that, not a paragraph that mentions it.
 * 2. **The words in a row** (a query of two or more words): a passage
 *    where they match words next to each other, in the query's order,
 *    first. `saved where` finds *What is saved where* before *Where the
 *    file is saved*, wherever each page sits in the keys below.
 * 3. **Reference pages last**: Quick Start, Concepts, Keyboard shortcuts,
 *    Troubleshooting, Glossary and the Feature Index (tier 2 in
 *    `PAGE_TIERS`) come after every other page's hits of the same kind.
 * 4. **Names the query**: every term is a whole word of the passage, or
 *    that word with a plural `s` or `es` (`zoom` names *Zooms*), rather
 *    than only the start of a longer word (*Zooming*). So `save` finds
 *    *Save and Save As…* before *Where the file is saved*.
 * 5. **Page tier** (`PAGE_TIERS`): pages about something you add to a
 *    video (effects, transitions, text, shapes, audio, export, tier 0)
 *    before the rest of the editor (tier 1, any page not in the table).
 * 6. **Share of the passage** (titles and headings only): the matched
 *    words over all its words, leaving out a few small words such as
 *    *and* and *the* (`MINOR_WORDS`), higher first. So *Zooms* comes
 *    before *Transitions: …, irises and cross-zoom*. Body passages skip
 *    this key, since a paragraph's length says little about its topic.
 * 7. **Document order**, the order of the guide's pages and of the
 *    passages in each.
 *
 * So a new page lands where its tier puts it. A new heading that names a
 * feature in a word or two ranks near the top of its tier for that word.
 */

export type PassageKind = 'title' | 'heading' | 'body'

export interface Passage {
  section: string
  sectionTitle: string
  /** The nearest heading above the passage (the heading itself for a heading). */
  anchor: string | null
  heading: string | null
  kind: PassageKind
  text: string
}

export interface SearchHit {
  passage: Passage
  /** A window of the passage around the first match, with ellipses. */
  snippet: string
  /** Character ranges within `snippet` to highlight, in order, non-overlapping. */
  ranges: [number, number][]
}

const WORD = /[\p{L}\p{N}]+/gu

/** The plain text of inlines, with placeholders filled — what a reader sees. */
export function renderedText(inlines: readonly GuideInline[], constants: GuideConstants): string {
  return inlines
    .map((inline) => {
      switch (inline.kind) {
        case 'text':
        case 'code':
          return inline.text
        case 'strong':
        case 'em':
        case 'link':
          return renderedText(inline.inlines, constants)
        case 'image':
          return inline.alt
        case 'placeholder':
          return constants[inline.name as keyof GuideConstants] ?? inline.name
        case 'break':
          return ' '
      }
    })
    .join('')
}

function blockText(block: GuideBlock, constants: GuideConstants): string {
  switch (block.kind) {
    case 'heading':
    case 'paragraph':
      return renderedText(block.inlines, constants)
    case 'list':
      return block.items
        .map((item) => item.blocks.map((child) => blockText(child, constants)).join(' '))
        .join(' · ')
    case 'table':
      return [block.header, ...block.rows]
        .map((row) => row.map((cell) => renderedText(cell.inlines, constants)).join(' · '))
        .join(' · ')
    case 'blockquote':
      return block.blocks.map((child) => blockText(child, constants)).join(' ')
    case 'code':
      return block.text
    case 'rule':
      return ''
    case 'shortcuts':
      // The generated table (#482) is searchable as the reader sees it, so
      // `ctrl+z` finds the Keyboard shortcuts page.
      return shortcutsFor(Number(constants.STEP_SECONDS), Number(constants.LARGE_STEP_SECONDS))
        .map(({ keys, does, scope }) => `${keys.join(' or ')} · ${does}${scope === undefined ? '' : ` · ${scope}`}`)
        .join(' · ')
  }
}

export function buildIndex(document: GuideDocument, constants: GuideConstants): Passage[] {
  const passages: Passage[] = []
  for (const section of document.sections) {
    passages.push({
      section: section.id,
      sectionTitle: section.title,
      anchor: null,
      heading: null,
      kind: 'title',
      text: section.title,
    })
    let anchor: string | null = null
    let heading: string | null = null
    for (const block of section.blocks) {
      if (block.kind === 'heading') {
        anchor = block.anchor
        heading = renderedText(block.inlines, constants)
        passages.push({ section: section.id, sectionTitle: section.title, anchor, heading, kind: 'heading', text: heading })
        continue
      }
      const text = blockText(block, constants).replace(/\s+/g, ' ').trim()
      if (text.length === 0) continue
      passages.push({ section: section.id, sectionTitle: section.title, anchor, heading, kind: 'body', text })
    }
  }
  return passages
}

/** The query's words, lowercased; punctuation and spacing are not searched. */
export function queryTerms(query: string): string[] {
  return Array.from(query.toLowerCase().matchAll(WORD), (match) => match[0])
}

/** Every word in `text` a term is a prefix of, as [start, end) ranges. */
function matchRanges(text: string, terms: readonly string[]): [number, number][] {
  const lower = text.toLowerCase()
  const ranges: [number, number][] = []
  for (const match of lower.matchAll(WORD)) {
    const word = match[0]
    const term = terms.find((candidate) => word.startsWith(candidate))
    if (term !== undefined) ranges.push([match.index, match.index + term.length])
  }
  return ranges
}

const RANK: Record<PassageKind, number> = { title: 0, heading: 1, body: 2 }

/**
 * Each guide page's tier for ranking (keys 3 and 5 above), by section id: 0 for
 * pages about what you add to a video, 2 for supplementary and reference
 * pages. Any page not listed is tier 1: the editor's panels, the timeline,
 * playback, projects, plugins, settings.
 */
export const PAGE_TIERS: Readonly<Record<string, number>> = {
  'editing-video': 0,
  'visual-editors': 0,
  'text-and-subtitles': 0,
  'shapes-and-annotations': 0,
  audio: 0,
  export: 0,
  'quick-start': 2,
  concepts: 2,
  'keyboard-shortcuts': 2,
  troubleshooting: 2,
  glossary: 2,
  'feature-index': 2,
}

/** Words left out of a heading's length for key 6: they name nothing. */
const MINOR_WORDS: ReadonlySet<string> = new Set(['a', 'an', 'and', 'the', 'of', 'to', 'in', 'on', 'at', 'for', 'from', 'with', 'or', 'by', 'as', 'your'])

/** Whether `word` is `term` itself, or its plural. */
const names = (word: string, term: string): boolean => word === term || word === `${term}s` || word === `${term}es`
const SNIPPET_BEFORE = 40
const SNIPPET_LENGTH = 140

/** The sort keys of a hit, in the order the doc comment above gives them. */
type HitKeys = [kind: number, inRow: number, reference: number, named: number, tier: number, share: number, order: number]

/** Whether the terms match consecutive words, in order (key 2). */
const inARow = (words: readonly string[], terms: readonly string[]): boolean =>
  words.some((_, start) => terms.every((term, offset) => words[start + offset]?.startsWith(term) === true))

/**
 * The passages every term matches, best first, by the ranking in the
 * comment at the top of this file. Each hit carries a snippet around its
 * first match and the ranges to highlight within it. An empty query
 * matches nothing.
 */
export function searchGuide(passages: readonly Passage[], query: string, limit = 20): SearchHit[] {
  const terms = queryTerms(query)
  if (terms.length === 0) return []
  const hits: { keys: HitKeys; hit: SearchHit }[] = []
  passages.forEach((passage, order) => {
    const lower = passage.text.toLowerCase()
    const words = Array.from(lower.matchAll(WORD), (match) => match[0])
    if (!terms.every((term) => words.some((word) => word.startsWith(term)))) return
    const ranges = matchRanges(passage.text, terms)
    const first = ranges[0]?.[0] ?? 0
    const start = passage.text.length <= SNIPPET_LENGTH ? 0 : Math.max(0, first - SNIPPET_BEFORE)
    const end = Math.min(passage.text.length, start + SNIPPET_LENGTH)
    const leading = start > 0 ? '…' : ''
    const trailing = end < passage.text.length ? '…' : ''
    const snippet = leading + passage.text.slice(start, end) + trailing
    const shifted = ranges
      .filter(([from, to]) => from >= start && to <= end)
      .map(([from, to]): [number, number] => [from - start + leading.length, to - start + leading.length])
    const named = terms.every((term) => words.some((word) => names(word, term)))
    const counted = words.filter((word) => !MINOR_WORDS.has(word))
    const matched = counted.filter((word) => terms.some((term) => word.startsWith(term))).length
    const share = passage.kind === 'body' || counted.length === 0 ? 0 : -matched / counted.length
    const tier = PAGE_TIERS[passage.section] ?? 1
    const inRow = terms.length > 1 && inARow(words, terms)
    const keys: HitKeys = [RANK[passage.kind], inRow ? 0 : 1, tier === 2 ? 1 : 0, named ? 0 : 1, tier, share, order]
    hits.push({ keys, hit: { passage, snippet, ranges: shifted } })
  })
  hits.sort((a, b) => {
    for (let index = 0; index < a.keys.length; index++) {
      if (a.keys[index] !== b.keys[index]) return a.keys[index] - b.keys[index]
    }
    return 0
  })
  return hits.slice(0, limit).map((entry) => entry.hit)
}
