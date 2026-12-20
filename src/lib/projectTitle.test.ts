import { describe, expect, it } from 'vitest'
import {
  MAX_PROJECT_TITLE_LENGTH,
  normalizeProjectTitle,
  projectFileStem,
  projectTitleFromFileName,
  tabTitle,
} from './projectTitle'

describe('normalizeProjectTitle (#1256)', () => {
  it('keeps a title as typed, without the spaces at its ends', () => {
    expect(normalizeProjectTitle('  Hawaii Vacation 2025 ')).toBe('Hawaii Vacation 2025')
  })

  it('makes an empty or blank title untitled', () => {
    expect(normalizeProjectTitle('')).toBeUndefined()
    expect(normalizeProjectTitle('   \t ')).toBeUndefined()
  })

  it('turns a pasted line break or other control character into a space', () => {
    expect(normalizeProjectTitle('Day one\nbeach')).toBe('Day one beach')
    expect(normalizeProjectTitle('a\u0000b\u007fc\u009fd')).toBe('a b c d')
  })

  it('cuts a long title to the limit, and trims what the cut leaves at its end', () => {
    const long = 'x'.repeat(MAX_PROJECT_TITLE_LENGTH + 50)
    expect(normalizeProjectTitle(long)).toBe('x'.repeat(MAX_PROJECT_TITLE_LENGTH))
    const spaceAtCut = `${'y'.repeat(MAX_PROJECT_TITLE_LENGTH - 1)} tail`
    expect(normalizeProjectTitle(spaceAtCut)).toBe('y'.repeat(MAX_PROJECT_TITLE_LENGTH - 1))
  })
})

describe('tabTitle (#1260)', () => {
  it("puts the title in front of the page's own title, after a dash", () => {
    expect(tabTitle('Hawaii Vacation 2025', 'Browser Video Editor')).toBe(
      'Hawaii Vacation 2025 — Browser Video Editor',
    )
  })

  it("is the page's own title while the project is untitled", () => {
    expect(tabTitle(undefined, 'Browser Video Editor')).toBe('Browser Video Editor')
  })
})

describe('projectTitleFromFileName (#1256)', () => {
  it('is the file name without its extension', () => {
    expect(projectTitleFromFileName('Trip.bvep')).toBe('Trip')
    expect(projectTitleFromFileName('Hawaii Vacation 2025.bvep')).toBe('Hawaii Vacation 2025')
  })

  it('drops only the last extension', () => {
    expect(projectTitleFromFileName('cut.v2.bvep')).toBe('cut.v2')
  })

  it('keeps a name with no extension whole, and does not take a leading dot for one', () => {
    expect(projectTitleFromFileName('Trip')).toBe('Trip')
    expect(projectTitleFromFileName('.bvep')).toBe('.bvep')
  })

  it('gives no title for a name with nothing before its extension but spaces', () => {
    expect(projectTitleFromFileName('  .bvep')).toBeUndefined()
  })
})

describe('projectFileStem (#1256)', () => {
  it('is the title itself when every character is allowed', () => {
    expect(projectFileStem('Hawaii Vacation 2025')).toBe('Hawaii Vacation 2025')
  })

  it('leaves out the characters no file system accepts', () => {
    expect(projectFileStem('a/b\\c:d*e?f"g<h>i|j')).toBe('abcdefghij')
  })

  it('leaves out control characters and closes up runs of spaces', () => {
    expect(projectFileStem('Day\u0007 one :  beach')).toBe('Day one beach')
  })

  it('trims spaces and dots from the ends', () => {
    expect(projectFileStem(' ...Trip... ')).toBe('Trip')
    expect(projectFileStem('v1.2 final')).toBe('v1.2 final')
  })

  it('gives nothing for an untitled project or a title with nothing left', () => {
    expect(projectFileStem(undefined)).toBeUndefined()
    expect(projectFileStem('???')).toBeUndefined()
    expect(projectFileStem(' . ')).toBeUndefined()
  })
})
