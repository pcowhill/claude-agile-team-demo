import { describe, expect, it } from 'vitest'
import { clipProject, entry, exactly, LIST, shownId, world } from '../../test/walkthroughWorld'
import type { TimelineEntry } from '../timeline'
import { currentStep } from './engine'
import type { Walkthrough, WalkthroughWorld } from './engine'
import {
  DUPLICATE_WALKTHROUGH,
  GAP_WALKTHROUGH,
  PASTE_SETTINGS_WALKTHROUGH,
  PASTE_TO_ALL_WALKTHROUGH,
  RENAME_WALKTHROUGH,
  SELECT_ROW_WALKTHROUGH,
} from './timelineList'

/**
 * The Timeline List page's walkthroughs, step by step. The Row ⋯ sequence
 * is read in `sequences.test.ts`.
 */

describe('timeline list walkthroughs (#1307, batch 8)', () => {
  const clip = entry({ id: 'e1' })
  const other = entry({ id: 'e2', outPoint: 4 })
  const photo = entry({ id: 'p1', clipId: 'photo', name: 'photo.png', kind: 'image' })
  const gap = entry({ id: 'g1', clipId: '', name: 'Gap', kind: 'slate', gap: true, duration: 2, outPoint: 2 })
  const row = (position: string) => `${LIST} [aria-label="More actions for ${position}"]`
  const item = (position: string) => `[role="menu"][aria-label="More actions for ${position}"] [role="menuitem"]`
  const DIALOG = '.paste-settings-dialog'
  /** The step shown, by its id and what it points at. */
  const shown = (walkthrough: Walkthrough, entries: TimelineEntry[], page: string[] = [], acknowledged: string[] = []) => {
    const at = clipProject({ entries }, page, acknowledged)
    const step = currentStep(walkthrough, at)
    return step.kind === 'finish' ? 'finish' : [step.step.id, step.step.target(at)?.selector]
  }

  it('Selecting: the first clip\'s name, past a photo, until any element is selected', () => {
    const at = (selection: WalkthroughWorld['selection']) => world({ ...clipProject({ entries: [photo, clip] }), selection })
    const step = currentStep(SELECT_ROW_WALKTHROUGH, at(null))
    expect(shownId(step)).toBe('select-row')
    if (step.kind !== 'step') throw new Error('expected a step')
    const name = { selector: `${LIST} .timeline-entry-main > .timeline-name`, text: 'clip.webm' }
    expect(step.step.target({ ...at(null), present: exactly([name.selector]) })).toEqual(name)
    expect(shownId(currentStep(SELECT_ROW_WALKTHROUGH, at({ kind: 'text', id: 't' })))).toBe('finish')
  })

  it('Duplicate: done once two entries side by side show the same part of the same clip', () => {
    expect(shown(DUPLICATE_WALKTHROUGH, [clip])).toEqual(['open-row-menu', row('clip.webm at position 1')])
    // The same clip trimmed otherwise, and two copies apart, are not a duplicate.
    expect(shown(DUPLICATE_WALKTHROUGH, [clip, other])[0]).toBe('open-row-menu')
    expect(shown(DUPLICATE_WALKTHROUGH, [clip, photo, entry({ id: 'e3' })])[0]).toBe('open-row-menu')
    expect(shown(DUPLICATE_WALKTHROUGH, [clip, entry({ id: 'e3' })])).toBe('finish')
  })

  it('Rename: the menu, the name\'s field, and done once a clip has a name the library does not', () => {
    const FIELD = `${LIST} .timeline-entry-main > .clip-name-field`
    expect(shown(RENAME_WALKTHROUGH, [clip])[0]).toBe('open-row-menu')
    expect(shown(RENAME_WALKTHROUGH, [clip], [FIELD])).toEqual(['type-name', FIELD])
    expect(shown(RENAME_WALKTHROUGH, [entry({ id: 'e1', name: 'Opening' })])).toBe('finish')
    // A photo's name is not a renamed clip.
    expect(shown(RENAME_WALKTHROUGH, [photo, clip])[0]).toBe('open-row-menu')
  })

  it('Rename: a clip renamed only in the library is not renamed on the timeline (#1354)', () => {
    const at = (name: string) =>
      shownId(
        currentStep(RENAME_WALKTHROUGH, {
          ...clipProject({ entries: [entry({ id: 'e1', name })] }),
          library: [{ kind: 'video', name: 'Interview', fileName: 'clip.webm' }],
        }),
      )
    // Added before the library's rename, and after it.
    expect(at('clip.webm')).toBe('open-row-menu')
    expect(at('Interview')).toBe('open-row-menu')
    expect(at('Opening')).toBe('finish')
  })

  it('Copy and paste settings: two rows that hold settings, the first one\'s Copy, the next one\'s Paste, then its dialog', () => {
    const at = (entries: TimelineEntry[], page: string[] = [], acknowledged: string[] = []) =>
      shown(PASTE_SETTINGS_WALKTHROUGH, entries, page, acknowledged)
    // A gap holds no settings, so it is not a second row, and is passed over.
    expect(at([clip, gap])[0]).toBe('add-second-clip')
    expect(at([clip, gap, photo])).toEqual(['copy-settings', row('clip.webm at position 1')])
    expect(at([clip, other], [item('clip.webm at position 1')])).toEqual(['copy-settings', item('clip.webm at position 1')])
    expect(at([clip, gap, photo], [], ['copy-settings@'])).toEqual(['paste-settings', row('photo.png at position 3')])
    expect(at([clip, other], [DIALOG], ['copy-settings@'])).toEqual(['paste-settings', DIALOG])
    // Passed, a row removed brings nothing back.
    expect(at([clip], [], ['copy-settings@', 'paste-settings@'])).toBe('finish')
  })

  it('Paste settings to all: pasted from the row it was copied from', () => {
    expect(shown(PASTE_TO_ALL_WALKTHROUGH, [clip, other], [], ['copy-settings@'])).toEqual(['paste-to-all', row('clip.webm at position 1')])
    expect(shown(PASTE_TO_ALL_WALKTHROUGH, [clip, other], [], ['copy-settings@', 'paste-to-all@'])).toBe('finish')
  })

  it('Gaps: Add ▾ › Gap, then how long it lasts; another gap is asked about afresh', () => {
    expect(shown(GAP_WALKTHROUGH, [clip])[0]).toBe('open-add-menu')
    expect(shown(GAP_WALKTHROUGH, [clip, gap])).toEqual(['gap-length', `${LIST} [aria-label="Duration of Gap at position 2 in seconds"]`])
    expect(shown(GAP_WALKTHROUGH, [clip, gap], [], ['gap-length@g1'])).toBe('finish')
    expect(shown(GAP_WALKTHROUGH, [clip, { ...gap, id: 'g2' }], [], ['gap-length@g1'])[0]).toBe('gap-length')
  })
})
