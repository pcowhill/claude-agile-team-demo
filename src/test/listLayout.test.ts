import { describe, expect, it } from 'vitest'
import { PANEL_LAYOUT_KEY, defaultArrangement, isPanelShowing, loadPanelLayout, parsePanelArrangement } from '../lib/panelLayout'
import { FRESH_PROFILE, LIST_LAYOUT, LIST_LAYOUT_KEY, freshProfile, listLayoutStorageState } from './listLayout'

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

  it('is not the default since #1143, which shows the graphical Timeline in front of the List', () => {
    expect(parsePanelArrangement(LIST_LAYOUT)).not.toEqual(defaultArrangement(false))
    expect(isPanelShowing(defaultArrangement(false), 'timeline')).toBe(false)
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
