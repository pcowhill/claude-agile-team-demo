import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EXPORT_STEM,
  chapterExportFileName,
  chapterFilePrefix,
  defaultExportStem,
  exportStem,
} from './exportName'
import { exportFileName } from './exportFormats'

const span = (index: number, name: string) => ({ index, name, range: { start: 0, end: 1 } })

describe('defaultExportStem (#1258)', () => {
  it('is sequence-export for an untitled project, as every export was named before', () => {
    expect(DEFAULT_EXPORT_STEM).toBe('sequence-export')
    expect(defaultExportStem(undefined)).toBe('sequence-export')
  })

  it("is the project's title through the title's file-name helper", () => {
    expect(defaultExportStem('Hawaii Vacation 2025')).toBe('Hawaii Vacation 2025')
    expect(defaultExportStem('Trip: Maui / Oahu?')).toBe('Trip Maui Oahu')
  })

  it('falls back to sequence-export for a title with nothing usable in it', () => {
    expect(defaultExportStem('???')).toBe('sequence-export')
    expect(defaultExportStem('...')).toBe('sequence-export')
  })
})

describe('exportStem (#1258)', () => {
  it('keeps a plain name as typed, trimmed', () => {
    expect(exportStem('  My cut  ', 'webm')).toBe('My cut')
  })

  it('leaves out the characters no file system accepts, and control characters', () => {
    expect(exportStem('Maui: day 1 / beach', 'mp4')).toBe('Maui day 1 beach')
    expect(exportStem('a\u0007b', 'mp4')).toBe('ab')
  })

  it('falls back to the default for a name empty or stripped to nothing', () => {
    expect(exportStem('', 'webm')).toBe('sequence-export')
    expect(exportStem('   ', 'webm')).toBe('sequence-export')
    expect(exportStem(' /:*?"<>| ', 'webm')).toBe('sequence-export')
  })

  it("drops a trailing copy of the format's own extension, in any case, and nothing else", () => {
    expect(exportStem('Trip.webm', 'webm')).toBe('Trip')
    expect(exportStem('Trip.WEBM ', 'webm')).toBe('Trip')
    expect(exportStem('Trip.mp4', 'webm')).toBe('Trip.mp4')
    expect(exportStem('Trip.v2', 'webm')).toBe('Trip.v2')
    // Only the extension: nothing left, so the default.
    expect(exportStem('.webm', 'webm')).toBe('sequence-export')
  })
})

describe('exportFileName with a stem (#1258)', () => {
  it('puts the stem in front of the extension the format names', () => {
    expect(exportFileName('webm', 'Hawaii Vacation 2025')).toBe('Hawaii Vacation 2025.webm')
    expect(exportFileName('audio-mp3', 'Hawaii Vacation 2025')).toBe('Hawaii Vacation 2025.mp3')
    expect(exportFileName('mp4')).toBe('sequence-export.mp4')
  })
})

describe('chapter file names (#1258)', () => {
  it('put the name and a dash in front of each chapter file', () => {
    expect(chapterFilePrefix('Hawaii Vacation 2025')).toBe('Hawaii Vacation 2025 - ')
    expect(chapterExportFileName('Hawaii Vacation 2025', span(1, 'Intro'), 3, 'webm')).toBe(
      'Hawaii Vacation 2025 - 01 Intro.webm',
    )
    expect(chapterExportFileName('Trip', span(12, ''), 12, 'mp4')).toBe('Trip - 12.mp4')
  })

  it('are named as before at the default name', () => {
    expect(chapterFilePrefix('sequence-export')).toBe('')
    expect(chapterExportFileName('sequence-export', span(1, 'Intro'), 3, 'webm')).toBe('01 Intro.webm')
  })
})
