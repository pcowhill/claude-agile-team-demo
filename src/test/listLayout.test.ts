import { describe, expect, it } from 'vitest'
import { PANEL_LAYOUT_KEY, defaultArrangement, isPanelShowing, loadPanelLayout, parsePanelArrangement } from '../lib/panelLayout'
import type { PanelSplit } from '../lib/panelLayout'
import { FRESH_PROFILE, LIST_LAYOUT, LIST_LAYOUT_KEY, LIST_NARROW_LAYOUT, freshProfile, listLayoutStorageState } from './listLayout'

describe('the Timeline List layout every test starts from (#1143, step 1)', () => {
  it("is stored under the app's own layout key, and the unit setup has written it before each test", () => {
    expect(LIST_LAYOUT_KEY).toBe(PANEL_LAYOUT_KEY)
    expect(loadPanelLayout()).toEqual(parsePanelArrangement(LIST_LAYOUT))
  })

  it('parses as an arrangement with the Timeline List showing, and the graphical Timeline and the Inspector closed', () => {
    const arrangement = parsePanelArrangement(LIST_LAYOUT)
    expect(arrangement).not.toBeNull()
    expect(isPanelShowing(arrangement!, 'timeline')).toBe(true)
    expect(isPanelShowing(arrangement!, 'tracks')).toBe(false)
    expect(isPanelShowing(arrangement!, 'inspector')).toBe(false)
  })

  it("is the desktop default before #1143 changes it, so seeding it changes nothing yet (step 2b drops this test)", () => {
    expect(parsePanelArrangement(LIST_LAYOUT)).toEqual(defaultArrangement(false))
  })

  it('has a narrow twin for unit tests on a narrow window, with the List showing (step 2a)', () => {
    const narrow = parsePanelArrangement(LIST_NARROW_LAYOUT)
    expect(narrow).not.toBeNull()
    expect(isPanelShowing(narrow!, 'timeline')).toBe(true)
    expect(narrow!.root).toMatchObject({ kind: 'split', direction: 'column' })
    // The narrow default before #1143 changes it (step 2b drops this line).
    // (Parsing normalises the shares, so they are compared to 12 places.)
    const want = defaultArrangement(true).root as PanelSplit
    const got = narrow!.root as PanelSplit
    expect(got.children).toEqual(want.children)
    got.sizes.forEach((share, index) => expect(share).toBeCloseTo(want.sizes[index], 12))
  })

  it('freshProfile() leaves nothing stored, so the default for the window applies', () => {
    freshProfile()
    expect(loadPanelLayout()).toBeNull()
  })

  it("seeds Playwright's browser for the base URL's origin, and a fresh profile seeds nothing", () => {
    const state = listLayoutStorageState('http://localhost:4173/claude-agile-team-demo/')
    expect(state.origins).toEqual([
      { origin: 'http://localhost:4173', localStorage: [{ name: LIST_LAYOUT_KEY, value: JSON.stringify(LIST_LAYOUT) }] },
    ])
    expect(FRESH_PROFILE.origins).toEqual([])
  })
})
