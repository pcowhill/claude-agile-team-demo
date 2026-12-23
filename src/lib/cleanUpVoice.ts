/**
 * Clean up voice (#1417, from the customer's approval of #1295): a sound
 * passes through fixed filters before it joins the mix, removing what a
 * home recording picks up below and beside a voice.
 *
 * - **A low cut** at `LOW_CUT_HZ` for rumble: desk bumps, a fan, traffic.
 *   It is a fourth-order Butterworth, two second-order sections, rather
 *   than one section: it falls twice as steeply below the corner (24 dB per
 *   octave) and is flatter above it, so it takes 0.7 dB from a voice at
 *   100 Hz where a single section would take 1.5 dB.
 * - **Notches** at the mains frequency and its harmonics up to
 *   `HUM_HARMONICS`, for the steady buzz of a cheap microphone or a USB
 *   hub. Each is `NOTCH_Q` narrow: a twentieth of its frequency, 2.5 Hz at
 *   50 Hz and 10 Hz at 200 Hz. That is wide enough to hold a mains supply
 *   that wanders by a tenth of a hertz or two, and too narrow for a moving
 *   voice to lose more than an instant to.
 *
 * It is a filter, not a de-noiser: hiss, echo and other voices sit where the
 * voice does, and pass. Nothing about the sound's timing changes.
 *
 * An element holds the mains frequency alone (`cleanUpHz`), absent when it
 * is not cleaned up, so there is no second field that could disagree with
 * it. The export's audio graph (`createAudioCapture`) and the preview's
 * (`previewBoostRoute`, `previewOwnFileRoute`) both take a sound in through `connectSound`, so the
 * two play the same filters by construction.
 */

/** A mains frequency: 50 Hz in Europe and most of the world, 60 Hz in the Americas. */
export type MainsHz = 50 | 60

/** Both mains frequencies, in the order a choice offers them. */
export const MAINS_FREQUENCIES: readonly MainsHz[] = [50, 60]

export function isMainsHz(value: unknown): value is MainsHz {
  return value === 50 || value === 60
}

/** The low cut's corner, below nearly every speaking voice's fundamental. */
export const LOW_CUT_HZ = 80

/** How many multiples of the mains frequency are notched, the frequency itself included. */
export const HUM_HARMONICS = 5

/** How narrow each notch is: its centre frequency divided by its −3 dB width. */
export const NOTCH_Q = 20

/**
 * The Q of a fourth-order Butterworth filter's two sections. Web Audio's
 * `highpass` takes its Q in dB (a `notch` takes it plain), so they are
 * converted here once.
 */
const LOW_CUT_SECTIONS_DB = [0.541196, 1.306563].map((q) => 20 * Math.log10(q))

/** One `BiquadFilterNode`'s settings, with `Q` in the unit its type takes. */
export interface CleanUpFilter {
  type: 'highpass' | 'notch'
  frequency: number
  Q: number
}

/** The filters a sound cleaned up at `mains` passes through, in order. */
export function cleanUpFilters(mains: MainsHz): CleanUpFilter[] {
  return [
    ...LOW_CUT_SECTIONS_DB.map((Q) => ({ type: 'highpass' as const, frequency: LOW_CUT_HZ, Q })),
    ...Array.from({ length: HUM_HARMONICS }, (_, index) => ({
      type: 'notch' as const,
      frequency: mains * (index + 1),
      Q: NOTCH_Q,
    })),
  ]
}

/** A media element's way into an audio graph, as `connectSound` made it. */
export interface SoundRoute {
  /** The boost's gain (#692): the part of the element's gain above 1. */
  readonly gain: { value: number }
  /** Filters the sound at a mains frequency, or stops filtering it. */
  setCleanUp(mains: MainsHz | undefined): void
}

/**
 * Takes a media element's sound into `context`: element, filters while it
 * is cleaned up, boost, `destination`. Unfiltered, the element feeds the
 * boost directly, with no filter node in the graph at all, so a sound that
 * is not cleaned up is the one it always was.
 *
 * The filters are made afresh each time they are needed. An element can
 * play one entry after another, and a filter kept from the last one would
 * still hold the end of its sound.
 */
export function connectSound(
  context: BaseAudioContext & Pick<AudioContext, 'createMediaElementSource'>,
  element: HTMLMediaElement,
  destination: AudioNode,
): SoundRoute {
  const boost = context.createGain()
  const source = context.createMediaElementSource(element)
  source.connect(boost)
  boost.connect(destination)
  let filters: BiquadFilterNode[] = []
  let current: MainsHz | undefined
  return {
    gain: boost.gain,
    setCleanUp: (mains) => {
      if (mains === current) return
      current = mains
      source.disconnect()
      for (const filter of filters) filter.disconnect()
      filters = (mains === undefined ? [] : cleanUpFilters(mains)).map(({ type, frequency, Q }) => {
        const filter = context.createBiquadFilter()
        filter.type = type
        filter.frequency.value = frequency
        filter.Q.value = Q
        return filter
      })
      let last: AudioNode = source
      for (const filter of filters) {
        last.connect(filter)
        last = filter
      }
      last.connect(boost)
    },
  }
}
