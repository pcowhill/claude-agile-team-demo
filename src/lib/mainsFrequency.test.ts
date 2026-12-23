import { afterEach, describe, expect, it, vi } from 'vitest'
import { localMainsHz, mainsHzOfTimeZone } from './mainsFrequency'

describe('the mains frequency a time zone starts from (#1418)', () => {
  it.each([
    ['America/New_York', 60],
    ['America/Sao_Paulo', 60],
    ['Pacific/Honolulu', 60],
    ['Europe/Berlin', 50],
    ['Asia/Kolkata', 50],
    ['Australia/Sydney', 50],
    // Countries that differ from their neighbours.
    ['America/Jamaica', 50],
    ['America/Argentina/Salta', 50],
    ['America/Buenos_Aires', 50],
    ['America/Nuuk', 50],
    ['Asia/Manila', 60],
    ['Asia/Seoul', 60],
    // Names that place it nowhere.
    ['UTC', 50],
    ['Mars/Olympus_Mons', 50],
    ['', 50],
  ])('%s: %i Hz', (zone, mains) => expect(mainsHzOfTimeZone(zone)).toBe(mains))

  afterEach(() => vi.restoreAllMocks())

  it("is asked of the browser's own time zone", () => {
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    for (const [timeZone, mains] of [['America/Chicago', 60], ['Europe/Paris', 50], [undefined, 50]] as const) {
      zone.mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions)
      expect(localMainsHz()).toBe(mains)
    }
  })
})
