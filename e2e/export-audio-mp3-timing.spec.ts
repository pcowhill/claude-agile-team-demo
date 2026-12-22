import { readFile } from 'node:fs/promises'
import { Mp3Encoder } from '@breezystack/lamejs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { sineWav } from './sineWav'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

/**
 * The MP3 export's soundtrack starts and ends where the exported window does
 * (#908). The tap used to keep every buffer from the moment the mix graph
 * existed, before the pipeline had started playback, so the file opened on
 * 0.1–0.15 s of silence the timeline does not have and ran that much long.
 *
 * The arrangement is #908's: a 3 s slate with a 2 s 440 Hz tone at offset 0.
 * The tone's onset in the export is compared with its onset in a reference
 * MP3 that this spec encodes itself, with the same LAME encoder and settings
 * the app uses, from samples whose tone starts at exactly 0. Both files are
 * decoded by the same browser and measured by the same threshold, so the
 * encoder's delay and the threshold's own lag cancel out, and what remains
 * is the export's offset.
 */

const SECONDS = 3
const TONE_SECONDS = 2
const TONE_HZ = 440
/** The track's Volume. sineWav's amplitude is 0x4000 / 0x8000, so the mix peaks at 0.4. */
const VOLUME = 0.8
const AMPLITUDE = 0.5 * VOLUME
/** First sample above this counts as the tone's onset. Well above MP3's noise, well below the tone. */
const ONSET_THRESHOLD = 0.05
/** The app's MP3 bitrate (`src/lib/mp3Bitrate.ts`). */
const MP3_KBPS = 192

/**
 * How late the tone may start, after the encoder's delay, per browser.
 * Chromium's start latency comes in discrete modes too (#1118): 375
 * untrimmed exports in CI read 0.0 ms ×273, then 4.4, 7.3, 10.2, 11.7, 13.1
 * and 16.0 ms, and 23.3 ms once. 23.3 ms is also what failed #908's 20 ms
 * criterion as a flaky retry on main. So Chromium gets 30 ms: above every
 * mode seen, and below the 40 ms the head-trim defect reads at the fast
 * 0 ms mode, so the second test still catches it (shown failing locally
 * with the tracks' up-front cue removed, #1118), as does the pre-#908
 * 107-147 ms.
 *
 * Firefox's start latency has more modes, and later ones. #917 read 3.9-4.0
 * and 21.3-24.3 ms, and once 44.5 ms, which it took for the head-trim
 * defect (40 ms + the fast mode) and set 35 ms to catch. 600 untrimmed
 * exports in CI (#1108) read 4.0-4.1, 15.6-30.1 ms, and 41.7-44.8 ms in
 * 12 of them, with no head trim at all. In the 300 of them run with the
 * tone stepped in level, every export opened on the source's first
 * sample, the 6 late ones included, with its later steps exactly 20 ms
 * apart: the track starts late, with nothing lost from its head. So
 * 44.5 ms is latency. 150 head-trim exports then read up to 64.8 ms, with
 * the tone's level at the onset (run 50932352375). Firefox gets 90 ms:
 * above every reading seen, and below #908's 107-147 ms, which the first
 * test's duration check catches too. Its bound no longer sits between
 * latency and the head-trim defect, so the head-trim test catches that
 * defect by level, which latency cannot change (`QUIET_HEAD`, below).
 */
const ONSET_BOUND: Record<string, number> = { chromium: 0.03, firefox: 0.09 }
const onsetBound = (browserName: string) => ONSET_BOUND[browserName] ?? 0.02

/** The reference: SECONDS of stereo at `sampleRate`, the tone from sample 0 for TONE_SECONDS, as LAME encodes it. */
function referenceMp3(sampleRate: number): Buffer {
  const frames = SECONDS * sampleRate
  const pcm = new Int16Array(frames)
  const toneFrames = TONE_SECONDS * sampleRate
  for (let index = 0; index < toneFrames; index++) {
    pcm[index] = Math.round(Math.sin((2 * Math.PI * TONE_HZ * index) / sampleRate) * AMPLITUDE * 0x7fff)
  }
  const encoder = new Mp3Encoder(2, sampleRate, MP3_KBPS)
  const parts: Buffer[] = []
  for (let offset = 0; offset < frames; offset += 1152) {
    const block = pcm.subarray(offset, offset + 1152)
    parts.push(Buffer.from(encoder.encodeBuffer(block, block)))
  }
  parts.push(Buffer.from(encoder.flush()))
  return Buffer.concat(parts)
}

interface Decoded {
  duration: number
  sampleRate: number
  onset: number
  /** The last sample above the threshold, in seconds. */
  offset: number
  /** The peak level 3-15 ms after the onset. */
  level: number
  /** MEASUREMENT ONLY (#1334): when each 100 ms level step is first heard, in ms after the onset. */
  arrivals: string[]
}

/** Decodes the file in the page and finds where the tone starts and stops on channel 0. */
async function decode(page: Page, bytes: Buffer): Promise<Decoded> {
  return await page.evaluate(
    async ({ base64, threshold, bounds }) => {
      const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const context = new AudioContext()
      try {
        const buffer = await context.decodeAudioData(data.buffer)
        const samples = buffer.getChannelData(0)
        let first = -1
        let last = -1
        for (let index = 0; index < samples.length; index++) {
          if (Math.abs(samples[index]) > threshold) {
            if (first === -1) first = index
            last = index
          }
        }
        // The peak 3-15 ms after the onset: what the export opens on (#1108).
        let level = 0
        const to = Math.min(samples.length, first + Math.round(0.015 * buffer.sampleRate))
        for (let index = first + Math.round(0.003 * buffer.sampleRate); index < to; index++) {
          level = Math.max(level, Math.abs(samples[index]))
        }
        // MEASUREMENT ONLY (#1334): the stepped tone rises through STEP_LEVELS
        // every 100 ms; step k is first heard where a sample passes the
        // midpoint between levels k-1 and k.
        const arrivals = bounds.map((bound) => {
          for (let index = first; index < samples.length; index++) {
            if (Math.abs(samples[index]) > bound) return (((index - first) / buffer.sampleRate) * 1000).toFixed(1)
          }
          return 'none'
        })
        // And any silence inside the tone: a run below the threshold longer
        // than 3 ms (a 440 Hz sine dips below it for well under 1 ms).
        const gaps: string[] = []
        let quietFrom = -1
        for (let index = first; index <= last; index++) {
          if (Math.abs(samples[index]) > threshold) {
            if (quietFrom !== -1 && index - quietFrom > 0.003 * buffer.sampleRate) {
              gaps.push(
                `${(((quietFrom - first) / buffer.sampleRate) * 1000).toFixed(1)}+${(((index - quietFrom) / buffer.sampleRate) * 1000).toFixed(1)}`,
              )
            }
            quietFrom = -1
          } else if (quietFrom === -1) quietFrom = index
        }
        arrivals.push(`gaps=${gaps.join(';') || '-'}`)
        // The loudest sample more than 2005 ms after the onset, past the tone's end.
        let tail = 0
        for (let index = first + Math.round(2.005 * buffer.sampleRate); index < samples.length; index++) {
          tail = Math.max(tail, Math.abs(samples[index]))
        }
        arrivals.push(`tailpeak=${tail.toFixed(3)}`)
        return {
          arrivals,
          duration: buffer.duration,
          sampleRate: buffer.sampleRate,
          onset: first / buffer.sampleRate,
          offset: last / buffer.sampleRate,
          level,
        }
      } finally {
        await context.close()
      }
    },
    { base64: bytes.toString('base64'), threshold: ONSET_THRESHOLD, bounds: STEP_BOUNDS },
  )
}

/** MEASUREMENT ONLY (#1334): 20 levels, 0.25 to 1 of full, one per 100 ms. */
const STEP_LEVELS = Array.from({ length: 20 }, (_, step) => 0.25 + (0.75 * step) / 19)
/**
 * The midpoints between consecutive levels, after Volume, at the 0.97 of
 * full that the decoded tone peaks at (the opening level reads 0.388 of
 * 0.4): where steps 1-19 are heard.
 */
const STEP_BOUNDS = STEP_LEVELS.slice(1).map((level, step) => (0.97 * AMPLITUDE * (level + STEP_LEVELS[step])) / 2)

/** MEASUREMENT ONLY (#1334): sineWav's tone, its amplitude rising a step every 100 ms. */
function steppedTone(): Buffer {
  const sampleRate = 8000
  const wav = sineWav(TONE_SECONDS, sampleRate)
  const stepFrames = Math.round(0.1 * sampleRate)
  for (let index = 0; index < TONE_SECONDS * sampleRate; index++) {
    const scale = STEP_LEVELS[Math.floor(index / stepFrames)]
    wav.writeInt16LE(Math.round(wav.readInt16LE(44 + index * 2) * scale), 44 + index * 2)
  }
  return wav
}

/**
 * The trimmed-off head's level against the tone's (#1108): a quarter. After
 * Volume that is 0.1, above ONSET_THRESHOLD, so a head that plays is heard
 * as the onset, and well below the tone's 0.4.
 */
const QUIET_HEAD = 0.25
/**
 * Least level just after the onset that counts as the tone (0.4 after
 * Volume) and not the quiet head (0.1).
 */
const TONE_LEVEL = 0.25

/**
 * `sineWav`'s tone with `head` seconds of the same tone at QUIET_HEAD in
 * front of it, so a track trimmed by exactly that much starts on the full
 * tone. Played from 0 instead of its in-point, the export opens on the
 * quiet head, at whatever start latency (#1108). With silence there
 * instead, as before #1108, the defect read only as lateness, which
 * Firefox's latency can match.
 */
function toneAfterQuietHead(head: number): Buffer {
  const sampleRate = 8000
  const wav = sineWav(TONE_SECONDS + head, sampleRate)
  // 16-bit mono after a 44-byte header: scale the samples before the tone.
  for (let index = 0; index < Math.round(head * sampleRate); index++) {
    wav.writeInt16LE(Math.round(wav.readInt16LE(44 + index * 2) * QUIET_HEAD), 44 + index * 2)
  }
  return wav
}

/**
 * #908's arrangement — a SECONDS slate and a TONE_SECONDS tone at offset 0,
 * Volume VOLUME — exported as MP3 and compared with the reference. With
 * `headTrim`, the track's source carries that much silence first and its
 * in-point trims it off, so the tone is still the track's first sound.
 */
async function exportAgainstReference(page: Page, browserName: string, headTrim = 0) {
  // MEASUREMENT ONLY (#1334): the app's PROBE1334 lines, deduplicated in order.
  const appLines: string[] = []
  page.on('console', (message) => {
    const text = message.text()
    if (!text.startsWith('PROBE1334')) return
    const short = text.slice(10)
    if (appLines[appLines.length - 1] !== short) appLines.push(short)
  })
  await page.goto('./')
  // A click first gives the page the user activation an AudioContext needs.
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()

  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', { name: 'Duration of Color slate at position 1 in seconds' })
  await duration.fill(String(SECONDS))
  await duration.blur()
  await page.getByTestId('clip-file-input').setInputFiles([
    {
      name: 'tone.wav',
      mimeType: 'audio/wav',
      buffer: headTrim === 0 ? steppedTone() : toneAfterQuietHead(headTrim),
    },
  ])
  await page.getByRole('button', { name: 'Add tone.wav to timeline' }).click()
  const volume = page.getByRole('spinbutton', { name: 'Volume of audio track tone.wav at position 1 (0 to 4)' })
  await volume.fill(String(VOLUME))
  await volume.blur()
  if (headTrim !== 0) {
    const inPoint = page.getByRole('spinbutton', { name: 'Trim in point of audio track tone.wav at position 1 in seconds' })
    await inPoint.fill(String(headTrim))
    await inPoint.blur()
    await expect(inPoint).toHaveValue(String(headTrim))
  }

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('radio', { name: 'Audio only (MP3)' }).check()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('sequence-export.mp3')
  const exported = await decode(page, await readFile((await download.path()) as string))
  // The export is encoded at the mix's rate, which is the page's Web Audio rate.
  const reference = await decode(page, referenceMp3(exported.sampleRate))
  const lag = exported.onset - reference.onset
  console.log(
    `[${browserName}] head trim ${headTrim} s. ${exported.sampleRate} Hz. Export: ` +
      `${exported.duration.toFixed(4)} s, tone ${exported.onset.toFixed(4)}–${exported.offset.toFixed(4)} s. ` +
      `Reference: ${reference.duration.toFixed(4)} s, tone ${reference.onset.toFixed(4)}–` +
      `${reference.offset.toFixed(4)} s. Export lag ${(lag * 1000).toFixed(1)} ms, opening level ${exported.level.toFixed(3)}. ` +
      `PROBE1334 ${browserName} trim=${headTrim} lag=${(lag * 1000).toFixed(1)} ` +
      `span=${((exported.offset - exported.onset) * 1000).toFixed(1)} up=${exported.arrivals.join(',')} app=[${appLines.join(' | ')}]`,
  )
  return { exported, lag }
}

test('the MP3 export starts on the window\'s first sample and lasts the window (#908)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  const { exported, lag } = await exportAgainstReference(page, browserName)
  // The tone starts with the window, once the encoder's delay is taken out.
  expect(Math.abs(lag), `the tone starts ${(lag * 1000).toFixed(1)} ms late`).toBeLessThanOrEqual(
    onsetBound(browserName),
  )
  // The file lasts the window.
  expect(
    Math.abs(exported.duration - SECONDS),
    `the export lasts ${exported.duration} s against the window's ${SECONDS} s`,
  ).toBeLessThanOrEqual(0.05)
})

test('a track trimmed by less than a seek\'s threshold starts at its in-point (#908 review)', async ({
  page,
  browserName,
}) => {
  // A paused track starts without a seek when it is within 50 ms of where it
  // should be (START_SEEK_EPSILON), so it must be cued to its in-point up
  // front. Left at 0, a 40 ms head trim plays the 40 ms it cut: here a
  // quiet copy of the tone, so the export opens on it, at any latency.
  test.setTimeout(120_000)
  const { exported, lag } = await exportAgainstReference(page, browserName, 0.04)
  expect(
    exported.level,
    `the export opens at level ${exported.level.toFixed(3)}, the trimmed-off head's, not the tone's`,
  ).toBeGreaterThanOrEqual(TONE_LEVEL)
  expect(Math.abs(lag), `the tone starts ${(lag * 1000).toFixed(1)} ms late`).toBeLessThanOrEqual(
    onsetBound(browserName),
  )
})
