/**
 * The export's Size limit (#726, from the approved suggestion #693): a file
 * size the export aims under, by giving the browser's recorder a bitrate
 * worked out from the limit and the exported duration. `MediaRecorder` with
 * only a `mimeType` picks its own bitrate, and a screen recording then comes
 * out far larger than its content needs. Most places a tutorial is sent cap
 * uploads, at about 25 MB for e-mail.
 *
 * Everything here is arithmetic, so the export dialog's estimate line and
 * the export itself compute the same numbers from the same function.
 */

/** A megabyte as upload limits count it, and as the dialog states sizes. */
export const BYTES_PER_MB = 1_000_000

/** The limits the dialog offers besides No limit and Custom…, in MB. */
export const SIZE_LIMIT_PRESETS_MB = [10, 25, 100] as const

/**
 * The share of the limit the export does **not** aim at. A recorder treats
 * its bitrate as a target, not a ceiling: it encodes at a variable rate, and
 * the container adds its own bytes. The value was set from the overshoot
 * measured in Chromium and Firefox for #726 (the PR states the runs). What
 * they write over at a low rate is more than that, and `recorderOvershoot`
 * has it; see `docs/guide/export.md`, which tells the user the limit is aimed
 * at, not guaranteed.
 */
export const SIZE_LIMIT_MARGIN = 0.1

/**
 * The bitrate kept for the sound in a video export that carries sound, in
 * bits per second. It is passed to the recorder as `audioBitsPerSecond`, so
 * the reservation is what the recorder is asked for rather than a guess at
 * its default. 128 kbit/s Opus is transparent for speech and comfortably
 * good for music.
 */
export const RESERVED_AUDIO_BITRATE = 128_000

/**
 * The most an audio-only export is asked for. Opus tops out at 510 kbit/s,
 * so a generous limit on a short soundtrack is capped rather than sent to
 * the recorder as a rate it cannot use.
 */
export const MAX_AUDIO_ONLY_BITRATE = 510_000

/**
 * The least an audio-only export may be asked for: Opus's own floor. Below
 * it there is no recording to make, so the limit is refused as too small.
 */
export const MIN_AUDIO_ONLY_BITRATE = 6_000

/**
 * Bits per pixel per frame below which screen text blurs (the estimate
 * line's warning). 0.03 is about 830 kbit/s at 1280×720 and 30 fps. A
 * browser's recorder is a real-time encoder, tuned for speed over
 * efficiency, and screen text is the detail it loses first: its edges are
 * one or two pixels wide. Mostly still screen content stays sharp well
 * below the rates camera footage needs (around 0.1), so the line sits at
 * the low end of what keeps text readable while the picture changes. It
 * is a reading for the user, not a guarantee: the actual file is the
 * evidence, and the dialog states its size.
 */
export const BLUR_BITS_PER_PIXEL = 0.03

/**
 * How much more than it is asked for Firefox's recorder can write for the
 * picture, in bits per pixel per frame (#955). Measured in CI on 4 to 90 s of
 * scrolling text at 640×360, 1280×720 and 1920×1080, asked for 0.005 to 0.03
 * bits per pixel. Up to 0.02 it came out over by 0.002 to 0.006 in the
 * median, whatever it was asked for, and by 0.011 at the most. So a low rate
 * was doubled, and a high one hardly noticed. The margin does not cover that
 * at a low rate, unless the sound is silent and leaves its reserve unused.
 */
export const FIREFOX_OVERSHOOT_BITS_PER_PIXEL = 0.01

/**
 * The same for Chromium's recorder with VP8, which is what a WebM under a
 * limit is recorded with (#1667), at 1280×720. Measured in CI on scrolling
 * text with a sound that takes all of its rate, at 15, 30 and 60 frames a
 * second, asked for 0.005 to 0.06 bits per pixel. At 1280×720 it wrote over
 * by up to 0.005, the file around it included, whatever it was asked for up
 * to some 0.016. From there it falls, and is gone at 0.025.
 *
 * All three go by the size of the frame, as its cube root: 0.0068 and some
 * 0.04 at 640×360, and 0.0037 and 0.02 at 1920×1080. So the last of these
 * three is where the margin has room for what is left, and no rate of
 * `BLUR_BITS_PER_PIXEL` or more is lowered from 640×360 up.
 *
 * H.264, which an MP4 is recorded with in Chrome, needs none. It writes less
 * than it is asked for from 0.016 on, and below that its file gets no smaller
 * however little it is asked for.
 */
export const CHROMIUM_VP8_OVERSHOOT = { most: 0.0055, fullTo: 0.015, noneFrom: 0.022 }

/**
 * The share of the limit that is left for the file around the picture and
 * the sound, where the overshoot has been allowed for by itself. Measured
 * in Firefox at 2.4 % at most, for a 0.3 MB file, and less for larger ones.
 */
const CONTAINER_SHARE = 0.02

/**
 * How much more than it is asked for a recorder can write for a picture, in
 * bits per second: `most` up to an asked rate of `fullTo`, falling evenly to
 * nothing at `noneFrom`.
 */
export interface RecorderOvershoot {
  most: number
  fullTo: number
  noneFrom: number
}

const NO_OVERSHOOT: RecorderOvershoot = { most: 0, fullTo: Infinity, noneFrom: Infinity }

/**
 * What this browser's recorder can write over what it is asked for, for a
 * picture of these settings recorded as `mimeType` (#955, #1667). In Firefox
 * it was no more at 60 frames a second than at 30. In Chromium it goes by
 * the frame at 60 too. `mozCaptureStream` is Firefox's marker, as in
 * `mediaGain.ts`.
 */
export function recorderOvershoot(
  { width, height, frameRate }: { width: number; height: number; frameRate: number },
  mimeType: string | null,
  inFirefox = typeof HTMLMediaElement !== 'undefined' && 'mozCaptureStream' in HTMLMediaElement.prototype,
): RecorderOvershoot {
  if (inFirefox) {
    const most = width * height * Math.min(frameRate, 30) * FIREFOX_OVERSHOOT_BITS_PER_PIXEL
    return { ...NO_OVERSHOOT, most }
  }
  if (mimeType === null || !/codecs=vp8/i.test(mimeType)) return NO_OVERSHOOT
  const { most, fullTo, noneFrom } = CHROMIUM_VP8_OVERSHOOT
  const scale = width * height * frameRate * Math.cbrt((1280 * 720) / (width * height))
  return { most: most * scale, fullTo: fullTo * scale, noneFrom: noneFrom * scale }
}

/** The rate to ask for so that, with what is written over it, it comes to `room`. */
function rateToFill(room: number, { most, fullTo, noneFrom }: RecorderOvershoot): number {
  if (room <= fullTo + most) return room - most
  if (room >= noneFrom) return room
  return noneFrom - ((noneFrom - room) * (noneFrom - fullTo)) / (noneFrom - fullTo - most)
}

/** What the recorder is given for a limit: both rates in bits per second. */
export interface SizeLimitBitrates {
  /** Absent for an audio-only export, which records no video track. */
  videoBitsPerSecond?: number
  /** Absent for a video export that carries no sound. */
  audioBitsPerSecond?: number
}

export type SizeLimitResult =
  | { ok: true; bitrates: SizeLimitBitrates }
  | { ok: false; error: string }

/**
 * The bitrates that aim an export under `limitBytes` (#726).
 *
 * The budget is the limit less `SIZE_LIMIT_MARGIN`, spread over the
 * exported duration:
 * - **a video export with sound** reserves `RESERVED_AUDIO_BITRATE` for the
 *   sound, and the video gets the rest;
 * - **a video export without sound** gives the video all of it;
 * - **an audio-only export** gives the sound all of it, within Opus's range.
 *
 * Where the recorder overshoots by more than the margin holds, the picture is
 * asked for that much less, but for no less than half: below that the file
 * hardly gets smaller.
 *
 * A limit too small to leave any video bitrate after the sound's reserve
 * (or, for sound alone, less than Opus's floor) is refused with a message.
 * It is never sent to the recorder as a zero or negative rate.
 */
export function sizeLimitBitrates({
  limitBytes,
  durationSeconds,
  audio,
  audioOnly = false,
  overshoot = NO_OVERSHOOT,
}: {
  limitBytes: number
  durationSeconds: number
  /** Whether the recording carries a sound track. */
  audio: boolean
  /** Whether it records sound alone (#245). */
  audioOnly?: boolean
  /** The picture's `recorderOvershoot`. */
  overshoot?: RecorderOvershoot
}): SizeLimitResult {
  if (!(limitBytes > 0) || !Number.isFinite(limitBytes)) {
    return { ok: false, error: 'The size limit must be a number of MB above 0.' }
  }
  if (!(durationSeconds > 0) || !Number.isFinite(durationSeconds)) {
    return { ok: false, error: 'There is nothing to export.' }
  }
  const budget = Math.floor((limitBytes * 8 * (1 - SIZE_LIMIT_MARGIN)) / durationSeconds)
  const limit = formatMegabytes(limitBytes)
  const length = formatSeconds(durationSeconds)
  if (audioOnly) {
    if (budget < MIN_AUDIO_ONLY_BITRATE) {
      return {
        ok: false,
        error: `A ${limit} limit is too small for ${length} of sound. Choose a larger limit or a shorter range.`,
      }
    }
    return { ok: true, bitrates: { audioBitsPerSecond: Math.min(budget, MAX_AUDIO_ONLY_BITRATE) } }
  }
  const video = audio ? budget - RESERVED_AUDIO_BITRATE : budget
  if (video <= 0) {
    return {
      ok: false,
      error: audio
        ? `A ${limit} limit leaves no room for the picture over ${length} once the sound has its ${formatBitrate(RESERVED_AUDIO_BITRATE)}. Choose a larger limit or a shorter range.`
        : `A ${limit} limit is too small for ${length} of video. Choose a larger limit or a shorter range.`,
    }
  }
  const room = (limitBytes * 8 * (1 - CONTAINER_SHARE)) / durationSeconds - (audio ? RESERVED_AUDIO_BITRATE : 0)
  const asked = Math.ceil(Math.min(video, Math.max(video / 2, rateToFill(room, overshoot))))
  return {
    ok: true,
    bitrates: audio
      ? { videoBitsPerSecond: asked, audioBitsPerSecond: RESERVED_AUDIO_BITRATE }
      : { videoBitsPerSecond: asked },
  }
}

/**
 * The rates for **Export again smaller** (#727): a size-limited export came
 * out over its limit, so the same export runs again with each rate it was
 * given scaled by how far over it came (`limit / actual`) and by the
 * margin again (`1 - SIZE_LIMIT_MARGIN`). The step comes from the measured
 * overshoot rather than a fixed one, so a file 2 % over is not halved and
 * one twice over is not trimmed by 10 %.
 *
 * What is scaled is the rate the recorder was asked for and overshot:
 * the picture's in a video export, whose sound keeps its reserve (Opus
 * holds its rate; the picture is what overshoots), and the sound's in an
 * audio-only one. The new rate is always below the first: the scale is
 * under `1 - SIZE_LIMIT_MARGIN` whenever the file was over, and a file
 * that was not over is refused rather than re-run at the same rate. A
 * rate that would fall below what a recording can use (1 bit/s of
 * picture, or Opus's floor for sound alone) is refused with a message.
 */
export function smallerBitrates({
  previous,
  limitBytes,
  actualBytes,
}: {
  /** What the over-limit export's recorder was given. */
  previous: SizeLimitBitrates
  limitBytes: number
  /** The over-limit file's actual size. */
  actualBytes: number
}): SizeLimitResult {
  if (!(actualBytes > limitBytes) || !(limitBytes > 0)) {
    return { ok: false, error: 'The file is not over its limit.' }
  }
  const scale = (limitBytes / actualBytes) * (1 - SIZE_LIMIT_MARGIN)
  const tooSmall = `The file cannot be made smaller than this under a ${formatMegabytes(limitBytes)} limit. Choose a larger limit or a shorter range.`
  if (previous.videoBitsPerSecond === undefined) {
    if (previous.audioBitsPerSecond === undefined) return { ok: false, error: tooSmall }
    const audio = Math.floor(previous.audioBitsPerSecond * scale)
    if (audio < MIN_AUDIO_ONLY_BITRATE) return { ok: false, error: tooSmall }
    return { ok: true, bitrates: { audioBitsPerSecond: audio } }
  }
  const video = Math.floor(previous.videoBitsPerSecond * scale)
  if (video < 1) return { ok: false, error: tooSmall }
  return {
    ok: true,
    bitrates:
      previous.audioBitsPerSecond === undefined
        ? { videoBitsPerSecond: video }
        : { videoBitsPerSecond: video, audioBitsPerSecond: previous.audioBitsPerSecond },
  }
}

/**
 * The recorder MIME candidates for a size-limited export: VP8 ahead of VP9,
 * everything else in its place. Measured for #726 in Chromium on a 60 s,
 * 1280×720 screen-like export: asked for a 5 MB limit, VP9 wrote 9.7 MB
 * (193 % of the limit) and VP8 4.0 MB (81 %); at 8 MB, 10.5 MB against
 * 5.7 MB. Chromium's VP9 recorder all but ignores `videoBitsPerSecond` on
 * this content, and VP8 holds it. VP9 stays first without a limit, where it
 * makes the smaller file for the same picture. Firefox records VP8 either
 * way; an MP4 list (H.264) is unaffected.
 */
export function rateControlledCandidates(candidates: readonly string[]): string[] {
  const codec = (type: string) => (/codecs=vp8/i.test(type) ? 0 : /codecs=vp9/i.test(type) ? 1 : -1)
  const ordered = [...candidates]
  const slots = ordered.flatMap((type, index) => (codec(type) === -1 ? [] : [index]))
  const vp = slots.map((index) => ordered[index]).sort((a, b) => codec(a) - codec(b))
  slots.forEach((index, i) => {
    ordered[index] = vp[i]
  })
  return ordered
}

/**
 * The options the export's `MediaRecorder` is created with. With no limit it
 * is the MIME type alone, exactly as before #726, so the browser keeps
 * choosing the bitrate. With one, the limit's rates join it.
 */
export function recorderOptions(
  mimeType: string,
  bitrates: SizeLimitBitrates | null,
): MediaRecorderOptions {
  return bitrates === null ? { mimeType } : { mimeType, ...bitrates }
}

/**
 * How the estimate line reads a video bitrate at an output size: the rate
 * ("about 1.4 Mbit/s") and what it means for screen text there.
 */
export function videoBitrateReading({
  videoBitsPerSecond,
  width,
  height,
  frameRate,
}: {
  videoBitsPerSecond: number
  width: number
  height: number
  frameRate: number
}): { blurry: boolean; rate: string; reading: string } {
  const bitsPerPixel = videoBitsPerSecond / (width * height * frameRate)
  const blurry = bitsPerPixel < BLUR_BITS_PER_PIXEL
  return {
    blurry,
    rate: `about ${formatBitrate(videoBitsPerSecond)}`,
    reading: blurry
      ? `text will be blurry at ${width}×${height}; consider a larger limit or a smaller output size`
      : `fine for screen text at ${width}×${height}`,
  }
}

/** "1.4 Mbit/s", "830 kbit/s". */
export function formatBitrate(bitsPerSecond: number): string {
  if (bitsPerSecond >= 1_000_000) {
    const mbit = bitsPerSecond / 1_000_000
    return `${mbit >= 10 ? Math.round(mbit) : mbit.toFixed(1)} Mbit/s`
  }
  return `${Math.round(bitsPerSecond / 1000)} kbit/s`
}

/** "23.1 MB", "0.4 MB", "25 MB": one decimal, dropped when it is zero. */
export function formatMegabytes(bytes: number, decimals = 1): string {
  const scale = 10 ** decimals
  const mb = Math.round((bytes / BYTES_PER_MB) * scale) / scale
  return `${Number.isInteger(mb) ? mb.toFixed(0) : String(mb)} MB`
}

/**
 * How many decimals the dialog states a file's size and its limit to: one,
 * or as many more as it takes for a file over the limit not to read as the
 * limit itself. The limit is stated to the same precision (#905), so the
 * two figures can be told apart; at one decimal alone, a 0.76 MB limit
 * read "0.8 MB" beside a 0.78 MB file over it.
 */
export function sizeAgainstLimitDecimals(bytes: number, limitBytes: number): number {
  let decimals = 1
  while (
    bytes > limitBytes &&
    decimals < 6 &&
    formatMegabytes(bytes, decimals) === formatMegabytes(limitBytes, decimals)
  ) {
    decimals++
  }
  return decimals
}

/**
 * A file's size against its limit, as the dialog states it: one decimal,
 * or as many more as it takes for a file over the limit not to read as
 * the limit itself ("25.04 MB", never "25 MB — over the 25 MB limit").
 */
export function formatSizeAgainstLimit(bytes: number, limitBytes: number): string {
  return formatMegabytes(bytes, sizeAgainstLimitDecimals(bytes, limitBytes))
}

/**
 * The limit beside a file's size, to the size's precision (#905): "0.76 MB"
 * against a 0.78 MB file, never "0.8 MB". Trailing zeros drop, as in every
 * size the dialog states, so a round limit still reads "10 MB" beside a
 * 10.04 MB file. Under the limit both are one decimal, as before.
 */
export function formatLimitAgainstSize(limitBytes: number, bytes: number): string {
  return formatMegabytes(limitBytes, sizeAgainstLimitDecimals(bytes, limitBytes))
}

/** "1:05", "0:12": minutes and whole seconds, for messages. */
function formatSeconds(seconds: number): string {
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
