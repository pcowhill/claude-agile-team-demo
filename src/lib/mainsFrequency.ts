import type { MainsHz } from './cleanUpVoice'

/**
 * The mains frequency to start from when *Clean up voice* is ticked (#1418):
 * the one of the country the browser's time zone names. It is a first guess,
 * since a recording may come from elsewhere, and the choice beside the
 * switch corrects it.
 *
 * 60 Hz is the Americas, less the countries in `AMERICAS_AT_50`, and the
 * zones in `ELSEWHERE_AT_60`; everywhere else is 50 Hz. Japan has both, 50 in
 * the east and 60 in the west, under one zone: it starts from Tokyo's 50.
 * From Wikipedia's *Mains electricity by country*, read on 2026-12-23. The
 * zone names are the ones browsers report, older spellings included
 * (`America/Buenos_Aires`, `America/Godthab`).
 */
const AMERICAS_AT_50 = new Set(
  [
    // Argentina, whose other zones are America/Argentina/…
    'Buenos_Aires', 'Catamarca', 'Cordoba', 'Jujuy', 'Mendoza', 'Rosario',
    // Bolivia, Chile, French Guiana, Paraguay, Uruguay
    'La_Paz', 'Coyhaique', 'Punta_Arenas', 'Santiago', 'Cayenne', 'Asuncion', 'Montevideo',
    // The Caribbean's islands at 50 Hz
    'Barbados', 'Curacao', 'Dominica', 'Grenada', 'Guadeloupe', 'Jamaica', 'Kralendijk', 'Martinique', 'St_Lucia', 'St_Vincent',
    // Greenland, and Saint Pierre and Miquelon
    'Danmarkshavn', 'Godthab', 'Nuuk', 'Scoresbysund', 'Thule', 'Miquelon',
  ].map((city) => `America/${city}`),
)

const ELSEWHERE_AT_60 = new Set([
  // North and South Korea, the Philippines, Saudi Arabia, Taiwan
  'Asia/Seoul', 'Asia/Pyongyang', 'Asia/Manila', 'Asia/Riyadh', 'Asia/Taipei',
  'Atlantic/Bermuda',
  // Ecuador's islands, Hawaii, and the Pacific's American and once American islands
  'Pacific/Galapagos', 'Pacific/Honolulu', 'Pacific/Guam', 'Pacific/Midway', 'Pacific/Pago_Pago', 'Pacific/Saipan', 'Pacific/Wake',
  'Pacific/Chuuk', 'Pacific/Kosrae', 'Pacific/Kwajalein', 'Pacific/Majuro', 'Pacific/Palau', 'Pacific/Pohnpei', 'Pacific/Ponape', 'Pacific/Truk',
])

export function mainsHzOfTimeZone(timeZone: string): MainsHz {
  if (timeZone.startsWith('America/')) {
    return timeZone.startsWith('America/Argentina/') || AMERICAS_AT_50.has(timeZone) ? 50 : 60
  }
  return ELSEWHERE_AT_60.has(timeZone) ? 60 : 50
}

/** The mains frequency where this browser says it is. */
export function localMainsHz(): MainsHz {
  return mainsHzOfTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone ?? '')
}
