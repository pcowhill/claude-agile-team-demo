import { describe, expect, it } from 'vitest'
import { normalizeCrop } from './crop'
import { copyElementSettings } from './settingsClipboard'
import type { CopiedSettings, SettingsElement, SettingsElementKind } from './settingsClipboard'
import {
  MAX_STYLE_NAME_LENGTH,
  SAVED_STYLES_KEY,
  loadSavedStyles,
  removeStyle,
  renameStyle,
  saveStyle,
  styleGroupsOf,
  styleSettingsFor,
  stylesFor,
} from './savedStyles'
import { timelineReducer } from './timeline'
import type { AudioTrack, TextOverlay, TimelineEntry } from './timeline'

/** A store holding what it is given, read as a new page would read it. */
function memory(initial?: unknown) {
  const items = new Map<string, string>()
  if (initial !== undefined) {
    items.set(SAVED_STYLES_KEY, typeof initial === 'string' ? initial : JSON.stringify(initial))
  }
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    stored: () => JSON.parse(items.get(SAVED_STYLES_KEY) ?? 'null') as unknown,
  }
}

const clip = {
  id: 'e1',
  clipId: 'c1',
  kind: 'video',
  name: 'clip.mp4',
  objectUrl: 'blob:clip',
  duration: 10,
  inPoint: 0,
  outPoint: 10,
  colorAdjustments: { brightness: 120, contrast: 90, saturation: 0, look: 'sepia' },
  orientation: { rotation: 90, flipH: true },
  crop: { left: 0.1, top: 0.2 },
  backgroundFill: { kind: 'color', color: '#102030' },
  redactions: [
    { id: 'r1', left: 0, top: 0, width: 0.5, height: 0.5, start: 0, end: 2, style: 'blur', strength: 0.02 },
  ],
  volume: 2.5,
  muted: true,
  fadeIn: 0.5,
  fadeOut: 1,
} as unknown as TimelineEntry

const text: TextOverlay = {
  id: 't1',
  content: 'Hello',
  offset: 3,
  duration: 2,
  x: 0.2,
  y: 0.8,
  font: 'serif',
  size: 0.08,
  color: '#ffcc00',
  bold: true,
  italic: false,
  fadeIn: 0.3,
  fadeOut: 0.4,
}

const track = {
  id: 'a1',
  clipId: 'c2',
  name: 'tone.wav',
  objectUrl: 'blob:tone',
  duration: 5,
  inPoint: 0,
  outPoint: 5,
  offset: 0,
  volume: 0.4,
} as unknown as AudioTrack

/** Its two sides asked for more than a crop may take, as a typed 1 and 95 % do. */
const croppedTooFar = {
  ...clip,
  crop: normalizeCrop({ left: 0.01, right: 0.95 }),
} as unknown as TimelineEntry

const slate = { ...clip, id: 's1', kind: 'slate', color: '#000000' } as unknown as TimelineEntry

const copied = (kind: SettingsElementKind, element: SettingsElement): CopiedSettings =>
  copyElementSettings(kind, element)!

const captions = { name: 'My captions', settings: { 'text-style': copied('text', text)['text-style'] } }

describe('what a style can keep (#1426)', () => {
  it('is how a row looks and sounds, not regions or times of its own', () => {
    expect(styleGroupsOf('entry', clip)).toEqual([
      'color',
      'orientation',
      'crop',
      'background-fill',
      'audio-volume',
      'clean-up',
      'audio-fades',
    ])
    expect(styleGroupsOf('text', text)).toEqual(['text-style'])
    expect(styleGroupsOf('audio-track', track)).toEqual(['audio-volume', 'clean-up', 'audio-fades'])
    expect(styleGroupsOf('entry', slate)).toEqual([])
  })

  it('never stores a region or a shape group’s timing, even when handed one', () => {
    const storage = memory()
    expect(saveStyle({ name: 'Look', settings: copied('entry', clip) }, false, storage)).toBe('saved')
    const [style] = loadSavedStyles(storage)
    expect(style.settings.redaction).toBeUndefined()
    expect(style.settings.spotlight).toBeUndefined()
    expect(JSON.stringify(storage.stored())).not.toContain('redaction')
  })
})

describe('saving and loading styles (#1426)', () => {
  it.each([
    ['a clip with every setting', 'entry', clip],
    ['a clip with none', 'entry', { ...slate, kind: 'video' } as unknown as TimelineEntry],
    ['a clip cropped past the limit, so scaled back', 'entry', croppedTooFar],
    ['an audio track, which has no mute', 'audio-track', track],
    ['a text', 'text', text],
  ] as const)('gives back what was saved from %s', (_what, kind, element) => {
    const { redaction: _r, spotlight: _s, ...settings } = copied(kind, element)
    const storage = memory()
    expect(saveStyle({ name: 'Look', settings }, false, storage)).toBe('saved')
    // Compared as a paste reads it: an absent value is the group's identity.
    expect(loadSavedStyles(storage)).toEqual([{ name: 'Look', settings }])
  })

  it('pastes a loaded text style onto another text, its words and time left alone', () => {
    const storage = memory()
    saveStyle(captions, false, storage)
    const target: TextOverlay = { ...text, id: 't2', content: 'Other', offset: 0, x: 0.5, y: 0.5, font: 'sans', size: 0.05, color: '#ffffff', bold: false }
    delete target.fadeIn
    const state = { entries: [], texts: [target] } as unknown as Parameters<typeof timelineReducer>[0]
    const [style] = loadSavedStyles(storage)
    const next = timelineReducer(state, {
      type: 'settings-pasted',
      kind: 'text',
      id: 't2',
      settings: styleSettingsFor(style, 'text', target),
    })
    expect(next.texts).toEqual([{ ...text, id: 't2', content: 'Other', offset: 0 }])
  })

  it('lists styles by name, and offers a row those that share a group with it', () => {
    const storage = memory()
    const { 'audio-volume': volume, color } = copied('entry', clip)
    saveStyle({ name: 'Look 10', settings: { color } }, false, storage)
    saveStyle({ name: 'Look 9', settings: { color, 'audio-volume': volume } }, false, storage)
    saveStyle(captions, false, storage)
    const styles = loadSavedStyles(storage)
    const names = (list: { name: string }[]) => list.map(({ name }) => name)
    expect(names(styles)).toEqual(['Look 9', 'Look 10', 'My captions'])
    expect(names(stylesFor(styles, 'entry', clip))).toEqual(['Look 9', 'Look 10'])
    expect(names(stylesFor(styles, 'audio-track', track))).toEqual(['Look 9'])
    expect(names(stylesFor(styles, 'entry', slate))).toEqual([])
    // Only the shared group is pasted: a track has no colour to set.
    expect(styleSettingsFor(styles[0], 'audio-track', track)).toEqual({ 'audio-volume': volume })
  })

  it('asks before replacing a name in use, whatever its case, and then keeps one', () => {
    const storage = memory()
    saveStyle(captions, false, storage)
    const newer = { name: ' my CAPTIONS ', settings: { 'text-style': { ...captions.settings['text-style']!, size: 0.1 } } }
    expect(saveStyle(newer, false, storage)).toBe('exists')
    expect(loadSavedStyles(storage)).toEqual([captions])
    expect(saveStyle(newer, true, storage)).toBe('saved')
    expect(loadSavedStyles(storage)).toEqual([{ ...newer, name: 'my CAPTIONS' }])
  })

  it('says when the browser will not store it', () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    }
    expect(saveStyle(captions, false, full)).toBe('refused')
    expect(saveStyle(captions, false, null)).toBe('refused')
    expect(loadSavedStyles(null)).toEqual([])
  })
})

describe('renaming and removing a style (#1427)', () => {
  const titles = { ...captions, name: 'Titles' }
  /** One this build cannot read, as a newer one may store. */
  const newer = { name: 'From tomorrow', settings: { glow: { size: 3 } } }
  const names = (storage: ReturnType<typeof memory>) => loadSavedStyles(storage).map(({ name }) => name)

  it('renames one style and leaves the rest as they are stored, the unreadable ones too', () => {
    const storage = memory([captions, newer, titles])
    expect(renameStyle('My captions', '  Subtitles ', storage)).toBe('changed')
    expect(storage.stored()).toEqual([{ ...captions, name: 'Subtitles' }, newer, titles])
  })

  it('refuses a name another style has, in any capitals, and changes nothing', () => {
    const storage = memory([captions, titles])
    expect(renameStyle('My captions', 'TITLES', storage)).toBe('exists')
    expect(storage.stored()).toEqual([captions, titles])
    // Its own name in other capitals is no other style's.
    expect(renameStyle('My captions', 'My Captions', storage)).toBe('changed')
    expect(names(storage)).toEqual(['My Captions', 'Titles'])
  })

  it('cuts a name to the length one can be, so it is still read back', () => {
    const storage = memory([captions])
    expect(renameStyle('My captions', 'x'.repeat(MAX_STYLE_NAME_LENGTH + 5), storage)).toBe('changed')
    expect(names(storage)).toEqual(['x'.repeat(MAX_STYLE_NAME_LENGTH)])
  })

  it('removes one style and leaves the rest as they are stored', () => {
    const storage = memory([captions, newer, titles])
    expect(removeStyle('My captions', storage)).toBe('changed')
    expect(storage.stored()).toEqual([newer, titles])
  })

  it('says when the style is gone, and when the browser refuses', () => {
    const storage = memory([titles])
    expect(renameStyle('My captions', 'Subtitles', storage)).toBe('gone')
    expect(removeStyle('My captions', storage)).toBe('gone')
    expect(storage.stored()).toEqual([titles])
    const full = {
      ...storage,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(renameStyle('Titles', 'Subtitles', full)).toBe('refused')
    expect(removeStyle('Titles', full)).toBe('refused')
    expect(renameStyle('Titles', 'Subtitles', null)).toBe('gone')
  })
})

describe('a stored style this build cannot read (#1426)', () => {
  const good = JSON.parse(JSON.stringify(captions)) as typeof captions
  const style = good.settings['text-style']!
  const bad: [string, unknown][] = [
    ['not an object', 'My style'],
    ['no name', { settings: good.settings }],
    ['a name too long', { ...good, name: 'x'.repeat(MAX_STYLE_NAME_LENGTH + 1) }],
    ['no settings', { name: 'Empty', settings: {} }],
    ['a group from a newer build', { name: 'New', settings: { ...good.settings, glow: { size: 2 } } }],
    ['only a group a style never keeps', { name: 'Regions', settings: { redaction: {} } }],
    ['a field from a newer build', { name: 'New', settings: { 'text-style': { ...style, outline: 2 } } }],
    ['a nested field from a newer build', { name: 'New', settings: { color: { adjustments: { brightness: 120, hue: 20 } } } }],
    ['a missing field', { name: 'Old', settings: { 'audio-fades': { fadeIn: 1 } } }],
    ['a value out of range', { name: 'Loud', settings: { 'audio-volume': { volume: 9 } } }],
    ['a colour that is not one', { name: 'Red', settings: { 'text-style': { ...style, color: 'red' } } }],
    ['a mains frequency there is none of', { name: 'Clean', settings: { 'clean-up': { cleanUpHz: 55 } } }],
    ['an entrance from a newer build', { name: 'New', settings: { 'text-style': { ...style, entrance: { kind: 'spin', duration: 1 } } } }],
    ['a size out of range', { name: 'Huge', settings: { 'text-style': { ...style, size: 7 } } }],
  ]

  it.each(bad)('is skipped, and the others still load: %s', (_what, stored) => {
    expect(loadSavedStyles(memory([stored, good]))).toEqual([captions])
  })

  it('a style holding Clean up voice, on or off, is read back whole (#1418)', () => {
    const on = { name: 'Clean', settings: { 'clean-up': { cleanUpHz: 60 as const } } }
    // Off is stored as an empty group: it holds the switch, turned off.
    const off = { name: 'Raw', settings: { 'clean-up': {} } }
    expect(loadSavedStyles(memory([on, off]))).toEqual([on, off])
  })

  it('a style holding an exit is read back whole (#1424)', () => {
    const leaving = { name: 'Off', settings: { 'text-style': { ...style, fadeOut: 0, exit: { kind: 'slide-down' as const, duration: 0.5 } } } }
    expect(loadSavedStyles(memory([leaving]))).toEqual([leaving])
  })

  it('a style holding an entrance is read back whole (#1422)', () => {
    const popping = { name: 'Pop', settings: { 'text-style': { ...style, entrance: { kind: 'pop' as const, duration: 0.5 } } } }
    expect(loadSavedStyles(memory([popping]))).toEqual([popping])
  })

  it('stays stored when another style is saved', () => {
    const newer = bad[4][1]
    const storage = memory([newer])
    expect(saveStyle(captions, false, storage)).toBe('saved')
    expect(storage.stored()).toEqual([newer, good])
  })

  it.each(['not json', '{}', 'null', '7'])('reads a store holding %s as empty, and can still save', (raw) => {
    const storage = memory(raw)
    expect(loadSavedStyles(storage)).toEqual([])
    expect(saveStyle(captions, false, storage)).toBe('saved')
    expect(loadSavedStyles(storage)).toEqual([captions])
  })
})
