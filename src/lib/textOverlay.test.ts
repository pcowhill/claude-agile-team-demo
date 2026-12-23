import { describe, expect, it, vi } from 'vitest'
import {
  applySubtitleStyle,
  changedStyleFields,
  clampSubtitleStyle,
  clampTextOverlay,
  DEFAULT_SUBTITLE_STYLE,
  DEFAULT_TEXT,
  isValidSubtitleStyle,
  normalizeStyleOverrides,
  normalizeSubtitleStyle,
  SUBTITLE_STYLE_FIELDS,
  isTextFontId,
  isValidTextOverlaySpec,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  CORE_TEXT_FONTS,
  FALLBACK_TEXT_FONT_STACK,
  FontRegistry,
  fontRegistry,
  loadTextFonts,
  registerCoreFonts,
  unregisteredTextFonts,
  textActiveAt,
  textFontStack,
  textEntranceChoice,
  textExitChoice,
  textMotionAt,
  textOverlaysEqual,
  withTextEntrance,
  withTextExit,
} from './textOverlay'
import type { TextOverlay } from './textOverlay'

const text = (overrides: Partial<TextOverlay> = {}): TextOverlay => ({
  ...DEFAULT_TEXT,
  id: 't1',
  ...overrides,
})

describe('curated fonts (#139)', () => {
  it('resolves every listed id to its stack', () => {
    for (const font of fontRegistry.list()) {
      expect(isTextFontId(font.id)).toBe(true)
      expect(textFontStack(font.id)).toBe(font.stack)
    }
    expect(isTextFontId('comic-sans')).toBe(false)
  })

  it('every stack ends in a generic family, so text renders on any platform', () => {
    for (const font of fontRegistry.list()) {
      expect(font.stack).toMatch(/(sans-serif|serif|monospace)$/)
    }
  })
})

describe('isValidTextOverlaySpec (#139)', () => {
  it('accepts the default spec', () => {
    expect(isValidTextOverlaySpec(DEFAULT_TEXT)).toBe(true)
  })

  it('accepts multi-line content', () => {
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, content: 'two\nlines' })).toBe(true)
  })

  it('rejects empty content', () => {
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, content: '' })).toBe(false)
  })

  it('rejects a non-positive or non-finite duration', () => {
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, duration: 0 })).toBe(false)
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, duration: -1 })).toBe(false)
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, duration: Number.NaN })).toBe(false)
  })

  it('rejects non-finite numeric fields', () => {
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, offset: Number.POSITIVE_INFINITY })).toBe(false)
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, x: Number.NaN })).toBe(false)
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, y: Number.NaN })).toBe(false)
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, size: Number.NaN })).toBe(false)
  })

  it('rejects an empty font and a malformed color', () => {
    // An unregistered id is valid state since #859 (its plugin may be
    // disabled, and the text must stay editable); only a non-id is refused.
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, font: '' })).toBe(false)
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, font: 'papyrus' })).toBe(true)
    // Uppercase and shorthand are rejected, matching the slate rule (#143):
    // one spelling per color, everywhere.
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, color: '#FFFFFF' })).toBe(false)
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, color: '#fff' })).toBe(false)
    expect(isValidTextOverlaySpec({ ...DEFAULT_TEXT, color: 'white' })).toBe(false)
  })
})

describe('clampTextOverlay (#139)', () => {
  it('clamps offset at zero but leaves it unbounded above (allowed tail)', () => {
    expect(clampTextOverlay(text({ offset: -2 })).offset).toBe(0)
    // A window past the sequence end stays put — the #102 decision: video
    // edits (or the sequence being short) never destructively retime it.
    expect(clampTextOverlay(text({ offset: 9999 })).offset).toBe(9999)
  })

  it('clamps the centre into the frame and the size into its bounds', () => {
    const clamped = clampTextOverlay(text({ x: -0.5, y: 1.5, size: 3 }))
    expect(clamped.x).toBe(0)
    expect(clamped.y).toBe(1)
    expect(clamped.size).toBe(MAX_TEXT_SIZE)
    expect(clampTextOverlay(text({ size: 0.001 })).size).toBe(MIN_TEXT_SIZE)
  })

  it('returns the same object when nothing changes', () => {
    const unchanged = text()
    expect(clampTextOverlay(unchanged)).toBe(unchanged)
  })
})

describe('textOverlaysEqual', () => {
  it('compares every field', () => {
    const base = text()
    expect(textOverlaysEqual(base, text())).toBe(true)
    expect(textOverlaysEqual(base, text({ content: 'other' }))).toBe(false)
    expect(textOverlaysEqual(base, text({ offset: 1 }))).toBe(false)
    expect(textOverlaysEqual(base, text({ bold: true }))).toBe(false)
    expect(textOverlaysEqual(base, text({ italic: true }))).toBe(false)
    expect(textOverlaysEqual(base, text({ color: '#000000' }))).toBe(false)
    expect(textOverlaysEqual(base, text({ font: 'serif' }))).toBe(false)
  })

  it('treats an absent subtitle marker as false, and compares it (#249)', () => {
    expect(textOverlaysEqual(text(), text({ subtitle: false }))).toBe(true)
    expect(textOverlaysEqual(text(), text({ subtitle: true }))).toBe(false)
    expect(textOverlaysEqual(text({ subtitle: true }), text({ subtitle: true }))).toBe(true)
  })
})

describe('subtitle marker validation (#249)', () => {
  it('accepts absent and boolean subtitle markers, rejects other types', () => {
    expect(isValidTextOverlaySpec(text())).toBe(true)
    expect(isValidTextOverlaySpec(text({ subtitle: true }))).toBe(true)
    expect(isValidTextOverlaySpec(text({ subtitle: false }))).toBe(true)
    expect(
      isValidTextOverlaySpec(text({ subtitle: 'yes' as unknown as boolean })),
    ).toBe(false)
  })
})

describe('textActiveAt (#139)', () => {
  it('is visible from its offset and half-open at its end, like a track window', () => {
    const overlay = text({ offset: 2, duration: 3 })
    expect(textActiveAt(overlay, 1.99)).toBe(false)
    expect(textActiveAt(overlay, 2)).toBe(true)
    expect(textActiveAt(overlay, 4.99)).toBe(true)
    expect(textActiveAt(overlay, 5)).toBe(false)
  })
})

describe('fade clamping (#177)', () => {
  it('clamps negative fades to zero', () => {
    const clamped = clampTextOverlay(text({ fadeIn: -1, fadeOut: -2 }))
    expect(clamped.fadeIn).toBe(0)
    expect(clamped.fadeOut).toBe(0)
  })

  it('keeps fadeIn first and lets fadeOut absorb the shortfall, like audio fades', () => {
    // Duration 3: a 2s fade-in leaves only 1s for the fade-out.
    const clamped = clampTextOverlay(text({ duration: 3, fadeIn: 2, fadeOut: 2 }))
    expect(clamped.fadeIn).toBe(2)
    expect(clamped.fadeOut).toBe(1)
    // A fade-in longer than the whole window consumes it entirely.
    const consumed = clampTextOverlay(text({ duration: 3, fadeIn: 5, fadeOut: 1 }))
    expect(consumed.fadeIn).toBe(3)
    expect(consumed.fadeOut).toBe(0)
  })

  it('returns the same object when fades are absent or already in range', () => {
    const absent = text()
    expect(clampTextOverlay(absent)).toBe(absent)
    const inRange = text({ duration: 3, fadeIn: 1, fadeOut: 1 })
    expect(clampTextOverlay(inRange)).toBe(inRange)
  })

  it('treats absent and zero fades as equal, and differing fades as unequal', () => {
    expect(textOverlaysEqual(text(), text({ fadeIn: 0, fadeOut: 0 }))).toBe(true)
    expect(textOverlaysEqual(text(), text({ fadeIn: 1 }))).toBe(false)
    expect(textOverlaysEqual(text(), text({ fadeOut: 1 }))).toBe(false)
  })

  it('rejects non-finite fades but accepts absent ones', () => {
    expect(isValidTextOverlaySpec(text({ fadeIn: Number.NaN }))).toBe(false)
    expect(isValidTextOverlaySpec(text({ fadeOut: Infinity }))).toBe(false)
    expect(isValidTextOverlaySpec(text({ fadeIn: 1, fadeOut: 0.5 }))).toBe(true)
  })
})

describe('textMotionAt: the fades (#177)', () => {
  it('is 0 outside the window and 1 inside it when no fades are set', () => {
    const overlay = text({ offset: 2, duration: 3 })
    expect(textMotionAt(overlay, 1.99).opacity).toBe(0)
    expect(textMotionAt(overlay, 2).opacity).toBe(1)
    expect(textMotionAt(overlay, 4.99).opacity).toBe(1)
    expect(textMotionAt(overlay, 5).opacity).toBe(0)
  })

  it('ramps linearly 0→1 over the fade-in window', () => {
    const overlay = text({ offset: 2, duration: 4, fadeIn: 2 })
    expect(textMotionAt(overlay, 2).opacity).toBe(0)
    expect(textMotionAt(overlay, 3).opacity).toBeCloseTo(0.5, 10)
    expect(textMotionAt(overlay, 4).opacity).toBe(1)
    expect(textMotionAt(overlay, 5.99).opacity).toBe(1)
  })

  it('ramps linearly 1→0 over the fade-out window, reaching 0 at the end', () => {
    const overlay = text({ offset: 2, duration: 4, fadeOut: 2 })
    expect(textMotionAt(overlay, 2).opacity).toBe(1)
    expect(textMotionAt(overlay, 4).opacity).toBe(1)
    expect(textMotionAt(overlay, 5).opacity).toBeCloseTo(0.5, 10)
    expect(textMotionAt(overlay, 5.999).opacity).toBeLessThan(0.001)
  })

  it('takes the minimum of the two ramps where they would overlap', () => {
    // Both fades span the whole 4s window; the envelope peaks at 0.5 in the
    // middle — the same graceful degradation audioTrackGainAt applies.
    const overlay = text({ offset: 0, duration: 4, fadeIn: 4, fadeOut: 4 })
    expect(textMotionAt(overlay, 1).opacity).toBeCloseTo(0.25, 10)
    expect(textMotionAt(overlay, 2).opacity).toBeCloseTo(0.5, 10)
    expect(textMotionAt(overlay, 3).opacity).toBeCloseTo(0.25, 10)
  })
})

describe('a text overlay\'s entrance (#1422)', () => {
  const sliding = text({ offset: 1, duration: 4, size: 0.2, entrance: { kind: 'slide-up', duration: 2 } })
  const popping = text({ offset: 1, duration: 4, entrance: { kind: 'pop', duration: 2 } })

  it('Slide up rises into its place as it fades in, and is exactly there at the end', () => {
    // It starts one type size below, at a fifth of the frame here.
    expect(textMotionAt(sliding, 1)).toEqual({ offsetY: 0.2, scale: 1, opacity: 0 })
    const halfway = textMotionAt(sliding, 2)
    expect(halfway.offsetY).toBeCloseTo(0.05, 10)
    expect(halfway.opacity).toBeCloseTo(0.5, 10)
    expect(textMotionAt(sliding, 3)).toEqual({ offsetY: 0, scale: 1, opacity: 1 })
    expect(textMotionAt(sliding, 4.9)).toEqual({ offsetY: 0, scale: 1, opacity: 1 })
  })

  it('Pop grows from small past its size and back to exactly its size, in its place', () => {
    const at = (time: number) => textMotionAt(popping, time)
    expect(at(1).scale).toBeCloseTo(0.3, 10)
    expect(at(1).opacity).toBe(0)
    expect(at(1.2).scale).toBeLessThan(0.65)
    // The overshoot's top, 58 % through: 7 % over its size.
    expect(at(2.16).scale).toBeCloseTo(1.07, 2)
    expect(at(2.16).opacity).toBe(1)
    expect(at(3)).toEqual({ offsetY: 0, scale: 1, opacity: 1 })
    for (let time = 1; time < 5; time += 0.05) {
      expect(at(time).offsetY).toBe(0)
      expect(at(time).scale).toBeLessThan(1.08)
    }
  })

  it('Typewriter shows a share of the letters in full, in their place, then the whole text (#1423)', () => {
    // Six letters, over 1 s to 4 s: half a second each, the first at once.
    const typing = text({ offset: 1, duration: 4, content: 'abc\ndef', entrance: { kind: 'typewriter', duration: 3 } })
    const still = { offsetY: 0, scale: 1, opacity: 1 }
    expect(textMotionAt(typing, 1)).toEqual({ ...still, typed: 'a' })
    expect(textMotionAt(typing, 2.25)).toEqual({ ...still, typed: 'abc' })
    expect(textMotionAt(typing, 2.75)).toEqual({ ...still, typed: 'abc\nd' })
    expect(textMotionAt(typing, 3.6)).toEqual(still)
    expect(textMotionAt(typing, 4.5)).toEqual(still)
    // Filling its window, it still ends on the whole text; and it fades out as any text does.
    expect(textMotionAt({ ...typing, entrance: { kind: 'typewriter', duration: 4 } }, 4.99)).toEqual(still)
    expect(textMotionAt({ ...typing, fadeOut: 1 }, 4.5)).toEqual({ ...still, opacity: 0.5 })
  })

  it('leaves the fade-out as it was', () => {
    const leaving = { ...sliding, fadeOut: 1 }
    expect(textMotionAt(leaving, 4.5)).toEqual({ offsetY: 0, scale: 1, opacity: 0.5 })
  })

  it('draws a text without one exactly as the fades alone do', () => {
    const plain = text({ offset: 1, duration: 4, fadeIn: 2 })
    expect(textMotionAt(plain, 2)).toEqual({ offsetY: 0, scale: 1, opacity: 0.5 })
  })

  it('takes the fade-in\'s place in the window: it keeps its length first and the fade-out the rest', () => {
    const both = clampTextOverlay(text({ duration: 3, fadeOut: 2, entrance: { kind: 'pop', duration: 2 } }))
    expect(both.entrance).toEqual({ kind: 'pop', duration: 2 })
    expect(both.fadeOut).toBe(1)
    const whole = clampTextOverlay(text({ duration: 1, fadeOut: 2, entrance: { kind: 'pop', duration: 2 } }))
    expect(whole.entrance).toEqual({ kind: 'pop', duration: 1 })
    expect(whole.fadeOut).toBe(0)
    const fits = text({ duration: 3, entrance: { kind: 'pop', duration: 2 } })
    expect(clampTextOverlay(fits)).toBe(fits)
  })

  it('accepts one of the kinds over a positive time, never beside a fade-in', () => {
    const valid = (overrides: object) => isValidTextOverlaySpec({ ...text(), ...overrides })
    expect(valid({ entrance: { kind: 'slide-up', duration: 0.5 } })).toBe(true)
    expect(valid({ fadeIn: 0, entrance: { kind: 'pop', duration: 0.5 } })).toBe(true)
    expect(valid({ fadeIn: 1, entrance: { kind: 'pop', duration: 0.5 } })).toBe(false)
    expect(valid({ entrance: { kind: 'fade', duration: 0.5 } })).toBe(false)
    expect(valid({ entrance: { kind: 'spin', duration: 0.5 } })).toBe(false)
    expect(valid({ entrance: { kind: 'pop', duration: 0 } })).toBe(false)
    expect(valid({ entrance: { kind: 'pop', duration: NaN } })).toBe(false)
  })

  it('compares its kind and its time', () => {
    expect(textOverlaysEqual(sliding, { ...sliding, entrance: { kind: 'slide-up', duration: 2 } })).toBe(true)
    expect(textOverlaysEqual(sliding, { ...sliding, entrance: { kind: 'pop', duration: 2 } })).toBe(false)
    expect(textOverlaysEqual(sliding, { ...sliding, entrance: { kind: 'slide-up', duration: 1 } })).toBe(false)
    expect(textOverlaysEqual(sliding, { ...sliding, entrance: undefined })).toBe(false)
  })

  it('switching carries the length over, and Fade in removes the field', () => {
    const faded = text({ fadeIn: 0.8 })
    const slid = withTextEntrance(faded, 'slide-up')
    expect(slid).toMatchObject({ fadeIn: 0, entrance: { kind: 'slide-up', duration: 0.8 } })
    expect(textEntranceChoice(slid)).toBe('slide-up')
    const popped = withTextEntrance(slid, 'pop')
    expect(popped.entrance).toEqual({ kind: 'pop', duration: 0.8 })
    const back = withTextEntrance(popped, 'fade')
    expect(Object.hasOwn(back, 'entrance')).toBe(false)
    expect(back).toEqual(faded)
    expect(withTextEntrance(faded, 'fade')).toBe(faded)
    // Nothing to carry: half a second, or the whole of a shorter window.
    expect(withTextEntrance(text(), 'pop', 3).entrance?.duration).toBe(0.5)
    expect(withTextEntrance(text(), 'pop', 0.2).entrance?.duration).toBe(0.2)
  })
})

describe('a text overlay\'s exit (#1424)', () => {
  const PAIRS = [
    ['fade', 'fade'],
    ['slide-down', 'slide-up'],
    ['pop', 'pop'],
    ['typewriter', 'typewriter'],
  ] as const
  const base = { offset: 1, duration: 6, size: 0.2, content: 'abc\ndef' }

  it.each(PAIRS)('%s before the end is the picture %s shows as long after the start', (exit, entrance) => {
    const arriving = withTextEntrance(text({ ...base, fadeIn: 2 }), entrance)
    const leaving = withTextExit(text({ ...base, fadeOut: 2 }), exit)
    // Six letters over 2 s: none of these moments is on the edge of one.
    for (const seconds of [0.05, 0.3, 0.7, 1.1, 1.5, 1.95, 2, 2.5, 4]) {
      const [before, after] = [textMotionAt(leaving, 7 - seconds), textMotionAt(arriving, 1 + seconds)]
      expect(before.offsetY, `${seconds} s`).toBeCloseTo(after.offsetY, 10)
      expect(before.scale, `${seconds} s`).toBeCloseTo(after.scale, 10)
      expect(before.opacity, `${seconds} s`).toBeCloseTo(after.opacity, 10)
      expect(before.typed, `${seconds} s`).toBe(after.typed)
    }
    // Until it starts, the text is exactly in its place.
    expect(textMotionAt(leaving, 1)).toEqual({ offsetY: 0, scale: 1, opacity: 1 })
    expect(textMotionAt(leaving, 7).opacity).toBe(0)
  })

  it('goes with any entrance, each in its own time', () => {
    const both = text({ ...base, entrance: { kind: 'typewriter', duration: 3 }, exit: { kind: 'slide-down', duration: 2 } })
    expect(textMotionAt(both, 1.1)).toEqual({ offsetY: 0, scale: 1, opacity: 1, typed: 'a' })
    expect(textMotionAt(both, 4.5)).toEqual({ offsetY: 0, scale: 1, opacity: 1 })
    expect(textMotionAt(both, 6).offsetY).toBeCloseTo(0.05, 10)
    expect(textMotionAt(both, 6).opacity).toBeCloseTo(0.5, 10)
  })

  it('takes what time the entrance or the fade-in leaves, and is gone when they leave none', () => {
    const fitted = (overrides: Partial<TextOverlay>) =>
      clampTextOverlay(text({ duration: 3, exit: { kind: 'pop', duration: 2 }, ...overrides }))
    expect(fitted({ entrance: { kind: 'pop', duration: 2 } }).exit).toEqual({ kind: 'pop', duration: 1 })
    expect(fitted({ fadeIn: 2.5 }).exit).toEqual({ kind: 'pop', duration: 0.5 })
    expect(fitted({ duration: 1 }).exit).toEqual({ kind: 'pop', duration: 1 })
    expect(Object.hasOwn(fitted({ fadeIn: 3 }), 'exit')).toBe(false)
    const fits = text({ duration: 3, entrance: { kind: 'pop', duration: 1 }, exit: { kind: 'pop', duration: 2 } })
    expect(clampTextOverlay(fits)).toBe(fits)
  })

  it('accepts one of the kinds over a positive time, never beside a fade-out', () => {
    const valid = (overrides: object) => isValidTextOverlaySpec({ ...text(), ...overrides })
    expect(valid({ exit: { kind: 'slide-down', duration: 0.5 } })).toBe(true)
    expect(valid({ fadeIn: 1, fadeOut: 0, exit: { kind: 'pop', duration: 0.5 } })).toBe(true)
    expect(valid({ fadeOut: 1, exit: { kind: 'pop', duration: 0.5 } })).toBe(false)
    expect(valid({ exit: { kind: 'fade', duration: 0.5 } })).toBe(false)
    expect(valid({ exit: { kind: 'slide-up', duration: 0.5 } })).toBe(false)
    expect(valid({ exit: { kind: 'pop', duration: 0 } })).toBe(false)
    expect(valid({ exit: { kind: 'pop', duration: NaN } })).toBe(false)
  })

  it('compares its kind and its time', () => {
    const sliding = text({ exit: { kind: 'slide-down', duration: 2 } })
    expect(textOverlaysEqual(sliding, { ...sliding, exit: { kind: 'slide-down', duration: 2 } })).toBe(true)
    expect(textOverlaysEqual(sliding, { ...sliding, exit: { kind: 'pop', duration: 2 } })).toBe(false)
    expect(textOverlaysEqual(sliding, { ...sliding, exit: { kind: 'slide-down', duration: 1 } })).toBe(false)
    expect(textOverlaysEqual(sliding, { ...sliding, exit: undefined })).toBe(false)
  })

  it('switching carries the length over, and Fade out removes the field', () => {
    const faded = text({ fadeIn: 0.3, fadeOut: 0.8 })
    const slid = withTextExit(faded, 'slide-down')
    expect(slid).toEqual({ ...faded, fadeOut: 0, exit: { kind: 'slide-down', duration: 0.8 } })
    expect(textExitChoice(slid)).toBe('slide-down')
    const typed = withTextExit(slid, 'typewriter')
    expect(typed.exit).toEqual({ kind: 'typewriter', duration: 0.8 })
    expect(withTextExit(typed, 'fade')).toEqual(faded)
    expect(withTextExit(faded, 'fade')).toBe(faded)
    expect(withTextExit(text(), 'pop', 3).exit?.duration).toBe(0.5)
    expect(withTextExit(text(), 'pop', 0.2).exit?.duration).toBe(0.2)
  })
})

// The default subtitle style (#250): the pure rules the reducer and the
// serializer consume — validation, clamping, absent-as-default
// normalization, override bookkeeping, and the mass-restyle application.

const subtitleOverlay = (overrides: Partial<TextOverlay> = {}): TextOverlay => ({
  id: 't1',
  content: 'Hello',
  offset: 0,
  duration: 2,
  x: 0.5,
  y: 0.9,
  font: 'sans',
  size: 0.05,
  color: '#ffffff',
  bold: false,
  italic: false,
  subtitle: true,
  ...overrides,
})

describe('DEFAULT_SUBTITLE_STYLE (#250)', () => {
  it('is the #249 import style: bottom-center, readable, white sans', () => {
    expect(DEFAULT_SUBTITLE_STYLE.x).toBe(0.5)
    expect(DEFAULT_SUBTITLE_STYLE.y).toBeGreaterThan(0.75)
    expect(DEFAULT_SUBTITLE_STYLE.y).toBeLessThanOrEqual(1)
    expect(DEFAULT_SUBTITLE_STYLE.font).toBe('sans')
    expect(DEFAULT_SUBTITLE_STYLE.color).toBe('#ffffff')
    expect(isValidSubtitleStyle(DEFAULT_SUBTITLE_STYLE)).toBe(true)
  })
})

describe('isValidSubtitleStyle / clampSubtitleStyle (#250)', () => {
  it('accepts the text-overlay style surface and refuses malformed fields', () => {
    expect(isValidSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, color: '#123abc' })).toBe(true)
    expect(isValidSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, x: Number.NaN })).toBe(false)
    // An unregistered font id is valid state since #859; an empty one is not.
    expect(isValidSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, font: '' })).toBe(false)
    expect(isValidSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, color: 'red' })).toBe(false)
    expect(isValidSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, bold: 1 as never })).toBe(false)
  })

  it('clamps centre and size exactly as an overlay clamps, same-object when clean', () => {
    const clean = { ...DEFAULT_SUBTITLE_STYLE, y: 0.8 }
    expect(clampSubtitleStyle(clean)).toBe(clean)
    expect(clampSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, x: -1, y: 2, size: 5 })).toEqual({
      ...DEFAULT_SUBTITLE_STYLE,
      x: 0,
      y: 1,
      size: MAX_TEXT_SIZE,
    })
  })
})

describe('normalizeSubtitleStyle (#250)', () => {
  it('normalizes the built-in default to undefined — the stored form is no key at all', () => {
    expect(normalizeSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE })).toBeUndefined()
  })

  it('keeps a customized style, clamped', () => {
    expect(normalizeSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, color: '#ffff00', y: 2 })).toEqual({
      ...DEFAULT_SUBTITLE_STYLE,
      color: '#ffff00',
      y: 1,
    })
  })

  it('a style that clamps back to the default normalizes away too', () => {
    expect(normalizeSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, x: -0.5, y: 0.9 })).toEqual({
      ...DEFAULT_SUBTITLE_STYLE,
      x: 0,
    })
    // x clamps to 0 (≠ default 0.5) so it survives; but a no-op clamp equal
    // to the default vanishes:
    expect(normalizeSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, size: 0.05 })).toBeUndefined()
  })
})

describe('normalizeStyleOverrides (#250)', () => {
  it('orders fields canonically, deduplicates, and drops empty lists', () => {
    expect(normalizeStyleOverrides([])).toBeUndefined()
    expect(normalizeStyleOverrides(['italic', 'x', 'italic'])).toEqual(['x', 'italic'])
    expect(normalizeStyleOverrides([...SUBTITLE_STYLE_FIELDS].reverse())).toEqual([
      ...SUBTITLE_STYLE_FIELDS,
    ])
  })
})

describe('changedStyleFields (#250)', () => {
  it('names exactly the style fields that differ', () => {
    const before = subtitleOverlay()
    expect(changedStyleFields(before, before)).toEqual([])
    expect(changedStyleFields(before, { ...before, color: '#000000', y: 0.1 })).toEqual([
      'y',
      'color',
    ])
    // Non-style fields never register.
    expect(changedStyleFields(before, { ...before, content: 'Edited' } as never)).toEqual([])
  })
})

describe('applySubtitleStyle (#250)', () => {
  const newStyle = { ...DEFAULT_SUBTITLE_STYLE, font: 'serif' as const, color: '#ffff00', y: 0.8 }

  it('rewrites every non-overridden style field and nothing else', () => {
    const text = subtitleOverlay({ content: 'Keep me', offset: 3, fadeIn: 0.5 })
    expect(applySubtitleStyle(text, newStyle)).toEqual({
      ...text,
      font: 'serif',
      color: '#ffff00',
      y: 0.8,
    })
  })

  it('leaves individually overridden fields alone while the rest follow', () => {
    const text = subtitleOverlay({ color: '#ff0000', styleOverrides: ['color'] })
    expect(applySubtitleStyle(text, newStyle)).toEqual({
      ...text,
      font: 'serif',
      y: 0.8,
      // color stays the overlay's own #ff0000.
    })
  })

  it('returns the same object when nothing changes', () => {
    const styled = subtitleOverlay({ font: 'serif', color: '#ffff00', y: 0.8 })
    expect(applySubtitleStyle(styled, newStyle)).toBe(styled)
    const fullyOverridden = subtitleOverlay({ styleOverrides: [...SUBTITLE_STYLE_FIELDS] })
    expect(applySubtitleStyle(fullyOverridden, newStyle)).toBe(fullyOverridden)
  })
})

describe('the font registry (#859)', () => {
  const pack = { id: 'pack-script', label: 'Script', stack: '"Pack Script", cursive' }

  it('holds the core fonts first, in their menu order', () => {
    expect(fontRegistry.list().map((font) => font.id)).toEqual(['sans', 'serif', 'mono', 'display'])
    expect(fontRegistry.list()).toEqual(CORE_TEXT_FONTS.map((font) => ({ ...font })))
  })

  it('registers and unregisters a font, notifying subscribers and bumping the version', () => {
    const registry = new FontRegistry()
    registerCoreFonts(registry)
    const heard: number[] = []
    const unsubscribe = registry.subscribe(() => heard.push(registry.version))
    const before = registry.version

    registry.register(pack)
    expect(registry.has('pack-script')).toBe(true)
    expect(registry.list().at(-1)).toBe(pack)
    expect(textFontStack('pack-script', registry)).toBe('"Pack Script", cursive')

    registry.unregister('pack-script')
    expect(registry.has('pack-script')).toBe(false)
    expect(heard).toEqual([before + 1, before + 2])

    // Unregistering an unknown id is a silent no-op, so teardown order never matters.
    registry.unregister('pack-script')
    expect(registry.version).toBe(before + 2)
    unsubscribe()
    registry.register(pack)
    expect(heard).toHaveLength(2)
  })

  it('refuses a duplicate id', () => {
    const registry = new FontRegistry()
    registerCoreFonts(registry)
    expect(() => registry.register({ id: 'sans', label: 'Again', stack: 'serif' })).toThrow(
      "Font 'sans' is already registered.",
    )
  })

  it('a font id that outlives its plugin renders in the core sans-serif', () => {
    const registry = new FontRegistry()
    registerCoreFonts(registry)
    registry.register(pack)
    registry.unregister('pack-script')
    expect(textFontStack('pack-script', registry)).toBe(FALLBACK_TEXT_FONT_STACK)
    expect(FALLBACK_TEXT_FONT_STACK).toBe(textFontStack('sans', registry))
  })

  it('a stored id keeps text valid state without being registered', () => {
    const style = { ...DEFAULT_SUBTITLE_STYLE, font: 'pack-script' }
    expect(isValidSubtitleStyle(style)).toBe(true)
    expect(isValidSubtitleStyle({ ...style, font: '' })).toBe(false)
  })

  it('names the ids no registered font covers, once each', () => {
    const registry = new FontRegistry()
    registerCoreFonts(registry)
    expect(unregisteredTextFonts(['sans', 'papyrus', 'mono', 'papyrus'], registry)).toEqual(['papyrus'])
    registry.register(pack)
    expect(unregisteredTextFonts(['pack-script', 'serif'], registry)).toEqual([])
  })

  it('loadTextFonts waits for each used loader, and for nothing with only core fonts', async () => {
    const registry = new FontRegistry()
    registerCoreFonts(registry)
    let settle = () => {}
    const load = vi.fn(() => new Promise<void>((resolve) => (settle = resolve)))
    const unused = vi.fn(async () => {})
    registry.register({ ...pack, load })
    registry.register({ id: 'pack-unused', label: 'Unused', stack: 'serif', load: unused })

    let coreLoaded = false
    void loadTextFonts(['sans', 'serif', 'gone'], registry).then(() => (coreLoaded = true))
    await Promise.resolve()
    await Promise.resolve()
    expect(coreLoaded).toBe(true)

    let packLoaded = false
    void loadTextFonts(['sans', 'pack-script', 'pack-script'], registry).then(() => (packLoaded = true))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(packLoaded).toBe(false)
    expect(load).toHaveBeenCalledTimes(1)
    expect(unused).not.toHaveBeenCalled()
    settle()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(packLoaded).toBe(true)
  })
})

describe('styleOverrides validation and equality (#250)', () => {
  it('accepts overrides only on subtitle overlays, naming known fields once', () => {
    expect(isValidTextOverlaySpec(subtitleOverlay({ styleOverrides: ['color', 'y'] }))).toBe(true)
    expect(
      isValidTextOverlaySpec(subtitleOverlay({ subtitle: undefined, styleOverrides: ['color'] })),
    ).toBe(false)
    expect(isValidTextOverlaySpec(subtitleOverlay({ styleOverrides: ['shadow'] as never }))).toBe(
      false,
    )
    expect(
      isValidTextOverlaySpec(subtitleOverlay({ styleOverrides: ['color', 'color'] })),
    ).toBe(false)
  })

  it('textOverlaysEqual distinguishes override records', () => {
    const a = subtitleOverlay({ styleOverrides: ['color'] })
    expect(textOverlaysEqual(a, subtitleOverlay({ styleOverrides: ['color'] }))).toBe(true)
    expect(textOverlaysEqual(a, subtitleOverlay())).toBe(false)
    expect(textOverlaysEqual(a, subtitleOverlay({ styleOverrides: ['y'] }))).toBe(false)
  })
})
