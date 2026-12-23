import { describe, expect, it } from 'vitest'
import guide from 'virtual:user-guide'
import type { GuideDocument } from '../lib/guide/document'
import type { GuideConstants } from '../lib/guide/constantNames'
import { guideConstants } from '../lib/guide/constants'
import { buildIndex, PAGE_TIERS, queryTerms, renderedText, searchGuide } from './search'
import type { Passage } from './search'

const constants: GuideConstants = {
  HISTORY_LIMIT: '100',
  DEFAULT_STILL_DURATION: '5',
  DEFAULT_DUCK_LEVEL_PERCENT: '25',
  DEFAULT_TRANSITION_DURATION: '1',
  DEFAULT_TEXT_DURATION: '3',
  DEFAULT_TEXT_ENTRANCE: '0.5',
  DEFAULT_SHAPE_GROUP_DURATION: '3',
  DEFAULT_GAP_DURATION: '2',
  DEFAULT_SEQUENCE_FADE_DURATION: '1',
  PROGRESS_BAR_THICKNESS: '1',
  PROGRESS_BAR_MIN_THICKNESS: '0.5',
  PROGRESS_BAR_MAX_THICKNESS: '10',
  PROGRESS_BAR_TRACK_OPACITY: '40',
  PROGRESS_BAR_TICK_GAP: '0.5',
  DEFAULT_DRAW_ON: '1',
  MAX_BADGE_NUMBER: '999',
  DEFAULT_BADGE_FILL: '#E53935',
  DEFAULT_BADGE_SIZE_1080: '86',
  MIN_BADGE_SIZE_1080: '22',
  MAX_BADGE_SIZE_1080: '540',
  SHAPE_DASH_LENGTH: '3',
  SHAPE_DASH_GAP: '2',
  STEP_SECONDS: '0.1',
  LARGE_STEP_SECONDS: '1',
  CROP_MIN_KEPT_PERCENT: '10',
  DEFAULT_PIXELATE_BLOCK: '16',
  DEFAULT_BLUR_STRENGTH: '12',
  DEFAULT_SPOTLIGHT_DIM_PERCENT: '55',
  MAX_SPOTLIGHT_SOFTEN_PERCENT: '50',
  COLOR_ADJUSTMENT_MIN: '0',
  COLOR_ADJUSTMENT_MAX: '200',
  DEFAULT_SPEED_FACTOR: '0.5',
  DEFAULT_SPEED_LENGTH: '2',
  DEFAULT_PAUSE_HOLD: '1',
  FREEZE_STILL_DURATION: '2',
  DEFAULT_ZOOM_SCALE: '2',
  DEFAULT_ZOOM_RAMP: '0.5',
  DEFAULT_ZOOM_HOLD: '1',
  DEFAULT_OVERLAY_SHADOW_OPACITY_PERCENT: '50',
  DEFAULT_OVERLAY_SHADOW_BLUR_PX: '8',
  DEFAULT_OVERLAY_SHADOW_OFFSET_PX: '6',
  EDITOR_ZOOM_MIN_SCALE: '1.05',
  EDITOR_ZOOM_MAX_SCALE: '10',
  EDITOR_NUDGE_PERCENT: '1',
  EDITOR_NUDGE_LARGE_PERCENT: '5',
  ZOOM_SCALE_STEP: '0.1',
  RECT_SIZE_STEP_PERCENT: '2',
  TEXT_SIZE_STEP: '0.01',
  LOOP_REST_SECONDS: '1',
  TRIM_FRAME_COUNT: '20',
  PLAY_CUT_LEAD: '2',
  REDACTION_MIN_REGION_PERCENT: '1',
  MAX_ROUNDED_RADIUS_PERCENT: '50',
  MAX_STYLE_NAME_LENGTH: '60',
  DEFAULT_ROUNDED_RADIUS_PERCENT: '15',
  AUTOSAVE_DEBOUNCE_SECONDS: '1.5',
  RECORDING_KEYFRAME_INTERVAL_SECONDS: '1',
  RECORDING_COUNTDOWN_SECONDS: '3',
  MAX_VOLUME: '4',
  MAX_VOLUME_DB: '12',
  CLEAN_UP_LOW_CUT_HZ: '80',
  CLEAN_UP_HUM_HARMONICS: '5',
  MIN_PANEL_PX: '80',
  PANEL_STEP_PX: '10',
  PANEL_LARGE_STEP_PX: '50',
  NARROW_WINDOW_PX: '700',
  GUIDE_PANEL_WIDTH_PX: '384',
  WINDOW_EDGE_BAND_PX: '12',
  MATCH_TARGET_DEFAULT: '\u221220 dB',
  MATCH_TARGET_CHOICES: '\u221230 dB, \u221226 dB, \u221223 dB, \u221220 dB, \u221216 dB',
  MATCH_RELATIVE_GATE_DB: '20',
  RELINK_DURATION_TOLERANCE_PERCENT: '1',
  RELINK_DURATION_TOLERANCE_MIN_SECONDS: '0.1',
  PROJECT_FILE_EXTENSION: '.bvep',
  DEFAULT_OVERLAY_SIZE_PERCENT: '35',
  DEFAULT_TEXT_SIZE_PERCENT: '8',
  MIN_TEXT_SIZE_PERCENT: '1',
  MAX_TEXT_SIZE_PERCENT: '100',
  TEXT_LINE_HEIGHT: '1.2',
  SUBTITLE_DEFAULT_SIZE_PERCENT: '5',
  SUBTITLE_DEFAULT_Y_PERCENT: '90',
  DUCK_RAMP_SECONDS: '0.25',
  VOLUME_CHANGE_RAMP_SECONDS: '0.25',
  DEFAULT_VOLUME_CHANGE_LENGTH: '2',
  DEFAULT_VOLUME_CHANGE_LEVEL: '0.5',
  END_WITH_VIDEO_FADE_OUT: '3',
  FIT_PHOTOS_MIN_SHARE: '0.5',
  REPEAT_TO_END_MAX_COPIES: '50',
  SNAP_PIXELS: '8',
  DEFAULT_LANE_PX: '22',
  MAX_LANE_PX: '88',
  EXPORT_FRAME_RATE: '30',
  MIN_EXPORT_DIMENSION: '16',
  MAX_EXPORT_DIMENSION: '7680',
  MAX_EXPORT_FRAME_RATE: '120',
  EXPORT_SIZE_PRESETS: 'Web 854×480, HD 1280×720',
  GIF_FPS: '10',
  GIF_MAX_PX: '480',
  PATTERN_BLIND_SLATS: '10',
  PATTERN_CHECKER_COLUMNS: '8',
  PATTERN_CHECKER_ROWS: '6',
  PATTERN_SPIRAL_COLUMNS: '6',
  PATTERN_SPIRAL_ROWS: '4',
  PICTURE_EFFECT_EASE: '0.3',
  DEFAULT_PICTURE_EFFECT: '2',
  WEBP_FPS: '10',
  WEBP_MAX_PX: '480',
  APNG_FPS: '10',
  APNG_MAX_PX: '480',
  MP3_KBPS: '192',
  SIZE_LIMIT_MARGIN_PERCENT: '10',
  RESERVED_AUDIO_KBPS: '128',
  BLUR_BITS_PER_PIXEL: '0.03',
  AUDIO_START_TIMEOUT_SECONDS: '5',
  DEFAULT_STEP_SECONDS: '0.1',
  DEFAULT_LARGE_STEP_SECONDS: '1',
  STEP_CHOICES: '0.05 s, 0.1 s',
  LARGE_STEP_CHOICES: '0.5 s, 1 s',
  STILL_DURATION_CHOICES: '2 s, 5 s',
  DEFAULT_EXPORT_FORMAT: 'WebM',
}

const text = (value: string) => ({ kind: 'text' as const, text: value })

const fixture: GuideDocument = {
  sections: [
    {
      id: 'audio',
      title: 'Audio',
      headings: [
        { level: 2, anchor: 'duck-others', text: 'Duck others' },
        { level: 2, anchor: 'volume', text: 'Volume' },
      ],
      blocks: [
        { kind: 'paragraph', inlines: [text('Everything about sound: volume, fades and ducking.')] },
        { kind: 'heading', level: 2, anchor: 'duck-others', inlines: [text('Duck others')], text: 'Duck others' },
        {
          kind: 'paragraph',
          inlines: [text('With Duck others on, every other source drops to '), { kind: 'placeholder', name: 'DEFAULT_DUCK_LEVEL_PERCENT' }, text('% while the track plays.')],
        },
        { kind: 'heading', level: 2, anchor: 'volume', inlines: [text('Volume')], text: 'Volume' },
        {
          kind: 'list',
          ordered: false,
          start: 1,
          items: [{ blocks: [{ kind: 'paragraph', inlines: [text('Drag the slider')] }] }],
        },
        { kind: 'rule' },
      ],
    },
    {
      id: 'ducks',
      title: 'Ducks and drakes',
      headings: [],
      blocks: [{ kind: 'paragraph', inlines: [text('A section about waterfowl, for ranking.')] }],
    },
  ],
}

describe('buildIndex (#478 §5)', () => {
  it('makes a passage of each title, heading and body block, under its nearest heading', () => {
    const passages = buildIndex(fixture, constants)
    expect(passages.map((p) => [p.kind, p.anchor, p.text])).toEqual([
      ['title', null, 'Audio'],
      ['body', null, 'Everything about sound: volume, fades and ducking.'],
      ['heading', 'duck-others', 'Duck others'],
      ['body', 'duck-others', 'With Duck others on, every other source drops to 25% while the track plays.'],
      ['heading', 'volume', 'Volume'],
      ['body', 'volume', 'Drag the slider'],
      ['title', null, 'Ducks and drakes'],
      ['body', null, 'A section about waterfowl, for ranking.'],
    ])
  })

  it('renders placeholders through the constants, so a number is searchable as the reader sees it', () => {
    expect(renderedText([text('drops to '), { kind: 'placeholder', name: 'HISTORY_LIMIT' }], constants)).toBe(
      'drops to 100',
    )
  })
})

/**
 * Ranking within a kind (#1315, from the customer's note on #1310): `zoom`
 * found *Timeline › Zooming and scrolling* before *Editing video › Zooms*.
 * The keys are in `search.ts`'s doc comment. The fixtures here take one key
 * at a time. The real guide's tests pin the first hit of queries a user
 * might type.
 */
describe('ranking within a kind (#1315)', () => {
  const heading = (section: string, text: string, order = ''): Passage => ({
    section,
    sectionTitle: section,
    anchor: `${text}${order}`,
    heading: text,
    kind: 'heading',
    text,
  })
  const first = (passages: Passage[], query: string) => searchGuide(passages, query).map((hit) => hit.passage.text)

  it('a heading that names the query beats one that only starts with it, wherever it comes', () => {
    expect(first([heading('timeline', 'Zooming and scrolling'), heading('timeline', 'Zooms')], 'zoom')).toEqual([
      'Zooms',
      'Zooming and scrolling',
    ])
    // A plural names it; "es" too. Every term must be named.
    expect(first([heading('timeline', 'Boxed in'), heading('timeline', 'Boxes')], 'box')).toEqual(['Boxes', 'Boxed in'])
    expect(
      first([heading('timeline', 'Duck others'), heading('timeline', 'Ducking others'), heading('timeline', 'Duck otherwise')], 'duck other'),
    ).toEqual(['Duck others', 'Ducking others', 'Duck otherwise'])
  })

  it("a page about what you add to a video before the editor's other pages, and reference pages last", () => {
    expect(PAGE_TIERS['editing-video']).toBe(0)
    expect(PAGE_TIERS.glossary).toBe(2)
    expect(PAGE_TIERS.timeline).toBeUndefined()
    const order = searchGuide([heading('glossary', 'Crop'), heading('timeline', 'Crop'), heading('editing-video', 'Crop')], 'crop').map(
      (hit) => hit.passage.section,
    )
    expect(order).toEqual(['editing-video', 'timeline', 'glossary'])
    // A reference page's named heading still comes after another page's
    // heading that only starts with the word.
    expect(
      searchGuide([heading('glossary', 'Trim'), heading('editing-video', 'Trimming')], 'trim').map((hit) => hit.passage.section),
    ).toEqual(['editing-video', 'glossary'])
  })

  it('words in a row, in the query\'s order, come first, even on a reference page', () => {
    expect(first([heading('export', 'Where the file is saved'), heading('concepts', 'What is saved where')], 'saved where')).toEqual([
      'What is saved where',
      'Where the file is saved',
    ])
    // One word is always "in a row": the key leaves single words to the others.
    expect(searchGuide([heading('concepts', 'Saved'), heading('export', 'Saved')], 'saved')[0].passage.section).toBe('export')
  })

  it('then the larger share of the heading, small words left out, then document order', () => {
    expect(
      first([heading('editing-video', 'Transitions: crossfade, wipes and cross-zoom'), heading('editing-video', 'Zooms')], 'zoom'),
    ).toEqual(['Zooms', 'Transitions: crossfade, wipes and cross-zoom'])
    // "and" does not count, so these are both one word in two: document order.
    expect(first([heading('audio', 'Volume and mute'), heading('audio', 'Volume change')], 'volume')).toEqual([
      'Volume and mute',
      'Volume change',
    ])
  })

  describe('on the real guide', () => {
    const passages = buildIndex(guide, guideConstants({ stepSeconds: 0.1, largeStepSeconds: 1 }))
    const top = (query: string) => {
      const [hit] = searchGuide(passages, query)
      return `${hit.passage.section} › ${hit.passage.heading ?? hit.passage.sectionTitle}`
    }

    it('`zoom` finds Editing video › Zooms first', () => {
      expect(top('zoom')).toBe('editing-video › Zooms')
    })

    it.each([
      ['fade', 'text-and-subtitles › Fade-in and fade-out'],
      ['speed', 'editing-video › Speed segments and pauses'],
      ['crop', 'editing-video › Crop'],
      ['text', 'text-and-subtitles › Text and subtitles'],
      ['export', 'export › Export'],
      ['split', 'editing-video › Split…'],
      ['undo', 'undo-redo › Undo and redo'],
      ['transition', 'editing-video › Transitions: crossfade, slides, wipes, pushes, fades, irises and cross-zoom'],
      ['trim', 'editing-video › The Trim window'],
      ['volume', 'audio › Volume and mute'],
      ['save', 'projects › Save and Save As…'],
      ['duck', 'audio › Duck others'],
      ['saved where', 'concepts › What is saved where'],
      // Adding a title to the video, not renaming the project (#1329).
      ['title', 'text-and-subtitles › Adding a title or text overlay'],
    ])('`%s` finds %s first', (query, expected) => {
      expect(top(query)).toBe(expected)
    })
  })
})

describe('searchGuide (#478 §5)', () => {
  const passages = buildIndex(fixture, constants)

  it('matches by word prefix', () => {
    const hits = searchGuide(passages, 'duck')
    expect(hits.map((hit) => hit.passage.text)).toEqual([
      'Ducks and drakes',
      'Duck others',
      // The paragraph that names "Duck" before the one that only has
      // "ducking", though it comes later (#1315).
      'With Duck others on, every other source drops to 25% while the track plays.',
      'Everything about sound: volume, fades and ducking.',
    ])
  })

  it('ranks a title above a heading above a body match', () => {
    const kinds = searchGuide(passages, 'duck').map((hit) => hit.passage.kind)
    expect(kinds).toEqual(['title', 'heading', 'body', 'body'])
  })

  it('requires every word to match within one passage', () => {
    const hits = searchGuide(passages, 'duck others')
    expect(hits.map((hit) => [hit.passage.kind, hit.passage.anchor])).toEqual([
      ['heading', 'duck-others'],
      ['body', 'duck-others'],
    ])
    expect(searchGuide(passages, 'duck slider')).toEqual([])
  })

  it('ignores case and punctuation, and matches nothing on an empty query', () => {
    expect(searchGuide(passages, 'DUCK, others!')).toHaveLength(2)
    expect(searchGuide(passages, '   ')).toEqual([])
    expect(queryTerms('Save / Save As…')).toEqual(['save', 'save', 'as'])
  })

  it('gives each hit a snippet with the matched prefixes as highlight ranges', () => {
    const [heading, body] = searchGuide(passages, 'duck oth')
    expect(heading.snippet).toBe('Duck others')
    expect(heading.ranges).toEqual([
      [0, 4],
      [5, 8],
    ])
    expect(body.snippet).toBe('With Duck others on, every other source drops to 25% while the track plays.')
    expect(body.ranges.map(([from, to]) => body.snippet.slice(from, to))).toEqual(['Duck', 'oth', 'oth'])
  })

  it('windows a long passage around the first match with ellipses, shifting the ranges', () => {
    const long = 'x '.repeat(100) + 'the waterfowl ' + 'y '.repeat(100)
    const hits = searchGuide([{ section: 's', sectionTitle: 'S', anchor: null, heading: null, kind: 'body', text: long }], 'water')
    expect(hits).toHaveLength(1)
    const [hit] = hits
    expect(hit.snippet.startsWith('…')).toBe(true)
    expect(hit.snippet.endsWith('…')).toBe(true)
    expect(hit.snippet.length).toBeLessThanOrEqual(142)
    const [[from, to]] = hit.ranges
    expect(hit.snippet.slice(from, to)).toBe('water')
  })

  it('caps the number of hits', () => {
    expect(searchGuide(passages, 'a', 1)).toHaveLength(1)
  })
})
