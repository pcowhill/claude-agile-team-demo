import { describe, expect, it } from 'vitest'
import { typedPieces, typedText } from './typewriter'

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
})

describe('typedPieces (#1423)', () => {
  /** Every character 10 wide. */
  const widthOf = (text: string) => text.length * 10
  const [alef, bet, gimel] = ['\u05d0', '\u05d1', '\u05d2']

  it('starts a line written left to right at its left edge', () => {
    expect(typedPieces('abc', 'ab', widthOf)).toEqual([{ text: 'ab', left: 0 }])
    expect(typedPieces('abc', '', widthOf)).toEqual([])
  })

  it('types a stretch written right to left from its right edge', () => {
    const word = `${alef}${bet} ${gimel}`
    expect(typedPieces(word, word.slice(0, 1), widthOf)).toEqual([{ text: alef, left: 30 }])
    expect(typedPieces(word, word.slice(0, 2), widthOf)).toEqual([{ text: `${alef}${bet}`, left: 20 }])
    // Between left-to-right words, in its own place, and what follows in its own.
    const mixed = `ab ${alef}${bet}${gimel} cd`
    expect(typedPieces(mixed, mixed.slice(0, 4), widthOf)).toEqual([
      { text: 'ab ', left: 0 },
      { text: alef, left: 50 },
    ])
    expect(typedPieces(mixed, mixed.slice(0, 8), widthOf)).toEqual([
      { text: 'ab ', left: 0 },
      { text: `${alef}${bet}${gimel}`, left: 30 },
      { text: ' c', left: 60 },
    ])
  })
})
