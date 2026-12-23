import { describe, expect, it } from 'vitest'
import { hasRightToLeft, typedText } from './typewriter'

/** Every state a text goes through as it is typed. */
const states = (content: string) => {
  const seen: string[] = []
  for (let step = 0; step < 1000; step++) {
    const typed = typedText(content, step / 1000)
    if (typed !== seen.at(-1)) seen.push(typed)
  }
  return seen
}

describe('typedText (#1423)', () => {
  it('types the letters one after another, the first at once and each for an equal share', () => {
    expect(states('abcd')).toEqual(['a', 'ab', 'abc', 'abcd'])
    expect(typedText('abcd', 0.24)).toBe('a')
    expect(typedText('abcd', 0.26)).toBe('ab')
    expect(typedText('abcd', 0.74)).toBe('abc')
    expect(typedText('abcd', 1)).toBe('abcd')
  })

  it('shows an emoji of several code points, and a letter with combining accents, whole', () => {
    const family = '👩‍👩‍👧'
    const flag = '🇫🇷'
    const accented = 'e\u0301\u0323'
    expect(states(`a${family}${accented}${flag}b`)).toEqual([
      'a',
      `a${family}`,
      `a${family}${accented}`,
      `a${family}${accented}${flag}`,
      `a${family}${accented}${flag}b`,
    ])
  })

  it('counts a space as a letter, and a line break with the letter after it', () => {
    expect(states('a b')).toEqual(['a', 'a ', 'a b'])
    expect(states('a\n\nb')).toEqual(['a', 'a\n\nb'])
    expect(typedText('\n', 0)).toBe('\n')
  })

  it('shows an Arabic lam and alef together, marks and all, since they are drawn as one shape (#1443)', () => {
    const [seen, lam, alef, meem, fatha] = ['\u0633', '\u0644', '\u0627', '\u0645', '\u064e']
    expect(states(seen + lam + alef + meem)).toEqual([seen, seen + lam + alef, seen + lam + alef + meem])
    expect(states(lam + fatha + alef + meem)).toEqual([lam + fatha + alef, lam + fatha + alef + meem])
    // Not across a line break, nor a lam before another letter, nor an alef after one.
    expect(states(`${lam}\n${alef}`)).toEqual([lam, `${lam}\n${alef}`])
    expect(states(lam + meem + alef)).toHaveLength(3)
  })
})

describe('hasRightToLeft (#1443)', () => {
  it('finds a letter written right to left anywhere in a line, and no digit, mark or other letter', () => {
    expect(hasRightToLeft('ab \u05d0 cd')).toBe(true)
    expect(hasRightToLeft('25 \u0645')).toBe(true)
    expect(hasRightToLeft('Tête-à-tête (25) 👩‍👩‍👧 \u4e2d')).toBe(false)
  })
})
