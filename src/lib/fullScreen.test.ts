import { describe, expect, it } from 'vitest'
import { fullScreenRefusal } from './fullScreen'

describe('fullScreenRefusal (#958)', () => {
  it('allows full screen only with a browser that allows it, a sequence, and no source preview', () => {
    expect(fullScreenRefusal({ enabled: true, empty: false, sourceMode: false })).toBeNull()
    expect(fullScreenRefusal({ enabled: false, empty: false, sourceMode: false })).toMatch(/does not allow/)
    expect(fullScreenRefusal({ enabled: true, empty: true, sourceMode: false })).toMatch(/Add clips/)
    expect(fullScreenRefusal({ enabled: true, empty: false, sourceMode: true })).toMatch(/back to the sequence/)
  })
})
