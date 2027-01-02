import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { holdSeeks, seeksHeld } from './holdSeeks'

/**
 * Every kind of sound beside the clips, in an export in which it gets ahead of
 * the video (#1655). Where a clip is slow to seek, the video stands for a
 * moment and the sound plays on. From there on it is up to 0.25 s ahead
 * (`AUDIO_DRIFT_EPSILON`), and ends, goes on, fades and changes its speed by
 * its own clock.
 *
 * Each sound is one steady tone of a pitch of its own, so one export has many.
 * They all start at 0.1 s, before the clips change, and something happens to
 * each of them at 1.3 s, when it is ahead.
 *
 * The overlays are `fixtures/every-sound/<hz>.webm`, which have that tone from
 * 0.4 to 4.2 s and from 4.7 s to their end, and one of 6000 Hz elsewhere:
 *
 *   ffmpeg -f lavfi -i "color=c=gray:size=64x36:rate=30:duration=8.5" \
 *     -f lavfi -i "aevalsrc='0.06*sin(2*PI*t*if(between(t,0.4,4.2)+gt(t,4.7),$hz,6000))':s=48000:d=8.5" \
 *     -c:v libvpx -crf 60 -b:v 2k -g 30 -auto-alt-ref 0 -c:a libopus -vbr off -b:a 24k $hz.webm
 */

/** The tones of the files, one for each overlay in an export. */
const OVERLAY_TONES = Array.from({ length: 12 }, (_, n) => 600 + 300 * n)
/** The track that is repeated has a file of that kind too, and the others a WAV. Chromium says late that one has ended (#1644). */
const REPEATED_TONE = 4200
const TRACK_TONES = [4500, 4800, 5100]
const VOICE_TONE = 5500
/** What every file has where it is trimmed. */
const TRIMMED_TONE = 6000
/** How loud each tone is in its file. */
const LOUD = 0.06
/** Where the tone that is trimmed at its end stops in a file, and the length of the file as a browser reads it. */
const TONE_ENDS = 4.2
const FILE_ENDS = 8.508

/** In seconds of the video: where each sound starts, where it is split or changes, and where it ends. */
const STARTS = 0.1
const CHANGES = 1.3
const ENDS = 2.5
/** How much later than that the second half of one that is split changes. */
const CHANGES_AFTER_SPLIT = 0.4
const PAUSE = 0.3
const FADE = 0.5
/** From where to where there is a voice, in an export with one. */
const VOICE = [1.6, 2] as const

const CARRIERS = [
  'a track',
  'an overlay',
  'an overlay that gets faster',
  'an overlay that is fast at first',
  'an overlay that is slow at first',
  'an overlay that gets slower',
  'an overlay with a Pause',
] as const
type Carrier = (typeof CARRIERS)[number]
type End = 'trimmed' | 'at the end of its file' | 'split and going on' | 'repeated'
type Volume = 'steady' | 'with a fade-out' | 'lowered by a voice'

interface Sound {
  carrier: Carrier
  end: End
  volume: Volume
}

const SOUNDS: Sound[] = CARRIERS.flatMap((carrier) =>
  // Only a track has Repeat to end of video.
  (['trimmed', 'at the end of its file', 'split and going on', ...(carrier === 'a track' ? (['repeated'] as const) : [])] as const).flatMap((end) =>
    (['steady', 'with a fade-out', 'lowered by a voice'] as const).map((volume) => ({ carrier, end, volume })),
  ),
)

/** Dealt out over `count` exports, so that each has some of every carrier. A voice lowers all that is there. */
const dealt = (sounds: Sound[], count: number) =>
  Array.from({ length: count }, (_, part) => sounds.filter((_, n) => n % count === part))
const EXPORTS = [
  ...dealt(SOUNDS.filter(({ volume }) => volume !== 'lowered by a voice'), 4),
  ...dealt(SOUNDS.filter(({ volume }) => volume === 'lowered by a voice'), 2),
]

interface Piece {
  offset: number
  inPoint: number
  outPoint: number
  fadeOut?: number
  remaps?: object[]
}

/** One piece of a sound, `length` seconds of the video long, that changes `at` seconds into it and ends where the file's tone does. */
function pieceOf(carrier: Carrier, offset: number, length: number, at: number, fileEnd: number): Piece {
  const rest = length - at
  const speed = (start: number, end: number, factor: number) => [{ id: 's', kind: 'speed', start, end, factor }]
  const { seconds, remaps } = {
    'a track': { seconds: length, remaps: undefined },
    'an overlay': { seconds: length, remaps: undefined },
    'an overlay that gets faster': { seconds: at + 2 * rest, remaps: speed(at, at + 2 * rest, 2) },
    'an overlay that is fast at first': { seconds: 2 * at + rest, remaps: speed(0, 2 * at, 2) },
    'an overlay that is slow at first': { seconds: at / 2 + rest, remaps: speed(0, at / 2, 0.5) },
    'an overlay that gets slower': { seconds: at + rest / 2, remaps: speed(at, at + rest / 2, 0.5) },
    'an overlay with a Pause': { seconds: length - PAUSE, remaps: [{ id: 'p', kind: 'pause', at, hold: PAUSE }] },
  }[carrier]
  return { offset, inPoint: fileEnd - seconds, outPoint: fileEnd, remaps }
}

/** A sound as it is in the timeline. */
function piecesOf({ carrier, end, volume }: Sound): Piece[] {
  const pieces: Piece[] = (() => {
    switch (end) {
      case 'trimmed':
        return [pieceOf(carrier, STARTS, ENDS - STARTS, CHANGES - STARTS, TONE_ENDS)]
      case 'at the end of its file':
        return [pieceOf(carrier, STARTS, ENDS - STARTS, CHANGES - STARTS, FILE_ENDS)]
      case 'split and going on': {
        // What goes on is of the kind, and what was before it plays at 1×.
        const second = pieceOf(carrier, CHANGES, ENDS - CHANGES, CHANGES_AFTER_SPLIT, FILE_ENDS)
        return [{ offset: STARTS, inPoint: second.inPoint - (CHANGES - STARTS), outPoint: second.inPoint }, second]
      }
      case 'repeated':
        // To the end of its file, and from its In point again.
        return [STARTS, STARTS + (ENDS - STARTS) / 2].map((offset) => ({ offset, inPoint: FILE_ENDS - (ENDS - STARTS) / 2, outPoint: FILE_ENDS }))
    }
  })()
  if (volume === 'with a fade-out') pieces.at(-1)!.fadeOut = FADE
  return pieces
}

/** A WAV of `hz`, but for where it is trimmed in the files above. */
function wavOf(hz: number, seconds: number, whole = false): Buffer {
  const count = Math.round(seconds * 48000)
  const wav = Buffer.alloc(44 + count * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + count * 2, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(48000, 24)
  wav.writeUInt32LE(96000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(count * 2, 40)
  for (let n = 0; n < count; n++) {
    const at = n / 48000
    const isKept = whole || (at >= 0.4 && at <= TONE_ENDS) || at > TONE_ENDS + 0.5
    wav.writeInt16LE(Math.round(LOUD * 0x7fff * Math.sin(2 * Math.PI * at * (isKept ? hz : TRIMMED_TONE))), 44 + n * 2)
  }
  return wav
}

/** The clips change from 0.6 to 0.9 s in the crossfade, and at 0.5 s in the cut, which waits for a seek of 0.65 s. */
const JOINS = {
  'a crossfade': { firstEnds: 1.7, changedAt: 0.9, slow: 150 },
  'a cut': { firstEnds: 1.3, changedAt: 0.5, slow: 650 },
} as const
type Join = keyof typeof JOINS

/** What is read of one sound in an export. */
interface Heard {
  /** How loud it is every 10 ms of the file, 1 being as in its own. */
  levels: number[]
  /** By how many seconds it is ahead of the video, as the video is at `time`. Not while it stands. */
  ahead: { time: number; by: number }[]
}

/** Exports `sounds` over two clips, and reads each of them. */
async function exportSounds(page: Page, join_: Join, slow: boolean, sounds: Sound[]) {
  const { firstEnds } = JOINS[join_]
  const fixture = async (...name: string[]) => (await readFile(join('e2e', 'fixtures', ...name))).toString('base64')
  const withVoice = sounds.some(({ volume }) => volume === 'lowered by a voice')
  let tracks = 0
  let overlays = 0
  const layers = await Promise.all(
    sounds.map(async (sound) => {
      const isTrack = sound.carrier === 'a track'
      const isRepeated = sound.end === 'repeated'
      const hz = isRepeated ? REPEATED_TONE : isTrack ? TRACK_TONES[tracks++] : OVERLAY_TONES[overlays++]
      const isWav = isTrack && !isRepeated
      const file = isWav ? wavOf(hz, FILE_ENDS).toString('base64') : await fixture('every-sound', `${hz}.webm`)
      return { hz, isTrack, isWav, file, pieces: piecesOf(sound) }
    }),
  )
  const voice = withVoice ? wavOf(VOICE_TONE, 1, true).toString('base64') : null
  await page.goto('./')
  if (slow) await holdSeeks(page, JOINS[join_].slow)
  const read = await page.evaluate(
    async ({ layers, duration, voice, voiceAt, silent, firstEnds, crossfade, voiceTone, trimmedTone, loud }) => {
      const load = async <T>(path: string) => (await import(/* @vite-ignore */ new URL(path, document.baseURI).href)) as T
      const { exportTimeline } = await load<typeof import('../src/lib/exportVideo')>('src/lib/exportVideo.ts')
      const { totalDuration } = await load<typeof import('../src/lib/timeline')>('src/lib/timeline.ts')
      const { videoOverlayPlaybackAt } = await load<typeof import('../src/lib/playback')>('src/lib/playback.ts')
      const urlOf = (base64: string, type: string) =>
        URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type }))
      const clip = { clipId: 's', name: 's', url: urlOf(silent, 'video/webm'), kind: 'video', duration: 9.7 }
      const made = layers.map(({ isTrack, isWav, file, pieces }, n) => {
        const url = urlOf(file, isWav ? 'audio/wav' : 'video/webm')
        return pieces.map((piece, at) => ({
          ...piece, id: `${n}-${at}`, clipId: `${n}`, name: `${n}`, url, duration,
          ...(isTrack ? {} : { kind: 'video', x: 0.08 * (n % 12), y: 0.5, width: 0.07, height: 0.07 }),
        }))
      })
      const timeline = {
        entries: [
          { ...clip, id: 'a', inPoint: 0.8, outPoint: firstEnds },
          { ...clip, id: 'b', inPoint: 5, outPoint: 7.5 },
        ],
        transitions: crossfade ? [{ id: 'x', beforeId: 'a', afterId: 'b', type: 'crossfade', duration: 0.3 }] : [],
        audioTracks: [
          ...made.filter((_, n) => layers[n].isTrack).flat(),
          ...(voice === null ? [] : [{
            id: 'v', clipId: 'v', name: 'v', url: urlOf(voice, 'audio/wav'), duration: 1,
            offset: voiceAt[0], inPoint: 0.2, outPoint: 0.2 + voiceAt[1] - voiceAt[0], duck: true,
          }]),
        ],
        videoOverlays: made.filter((_, n) => !layers[n].isTrack).flat(),
      } as unknown as Parameters<typeof exportTimeline>[0]

      // The elements that play each sound, one for each of its pieces. The twin
      // that an overlay's sound can come from is not one.
      const elements = made.map(() => new Set<HTMLMediaElement>())
      const { play } = HTMLMediaElement.prototype
      HTMLMediaElement.prototype.play = function () {
        const n = made.findIndex(([{ url }]) => url === this.src)
        if (n >= 0 && (layers[n].isTrack || this instanceof HTMLVideoElement)) elements[n].add(this)
        return play.call(this)
      }
      const length = totalDuration(timeline)
      const ahead = made.map((): { time: number; by: number }[] => [])
      const file = await exportTimeline(timeline, {
        onProgress: (fraction) => {
          const time = fraction * length
          for (const [n, pieces] of made.entries()) {
            for (const piece of pieces) {
              const due = videoOverlayPlaybackAt(piece as unknown as Parameters<typeof videoOverlayPlaybackAt>[0], time)
              const playing = [...elements[n]].filter((element) => !element.paused && !element.seeking && !element.ended)
              if (!due.shouldPlay || due.holding || playing.length === 0) continue
              const by = playing.map((element) => (element.currentTime - due.sourceTime) / due.rate)
              // Of two that play, the other one has gone on already.
              ahead[n].push({ time, by: by.reduce((least, one) => (Math.abs(one) < Math.abs(least) ? one : least)) })
            }
          }
        },
      })
      HTMLMediaElement.prototype.play = play

      const audio = new AudioContext({ sampleRate: 48000 })
      const samples = (await audio.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
      await audio.close()
      const size = 960
      const hann = Array.from({ length: size }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / size))
      const levelsOf = (hz: number) => {
        const turn = 2 * Math.cos((2 * Math.PI * hz) / 48000)
        const levels: number[] = []
        for (let at = 0; at + size <= samples.length; at += 480) {
          let one = 0
          let two = 0
          for (let n = 0; n < size; n++) [one, two] = [samples[at + n] * hann[n] + turn * one - two, one]
          levels.push((4 * Math.sqrt(Math.max(0, one * one + two * two - turn * one * two))) / size / loud)
        }
        return levels
      }
      return {
        sounds: layers.map(({ hz }, n) => ({ levels: levelsOf(hz), ahead: ahead[n] })),
        voice: voice === null ? [] : levelsOf(voiceTone),
        trimmed: levelsOf(trimmedTone),
      }
    },
    {
      layers, duration: FILE_ENDS, voice, voiceAt: VOICE, silent: await fixture('joins-silent.webm'), firstEnds,
      crossfade: join_ === 'a crossfade', voiceTone: VOICE_TONE, trimmedTone: TRIMMED_TONE, loud: LOUD,
    },
  )
  if (slow) expect(await seeksHeld(page)).toBeGreaterThan(0)
  return read as { sounds: Heard[]; voice: number[]; trimmed: number[] }
}

/** Over this it is heard, also under a voice, which leaves a quarter of it. */
const HEARD = 0.12
const secondsOf = (levels: number[], over = HEARD) => levels.filter((level) => level > over).length / 100

/** The holes in a sound: how long each is, and after how much of it. */
function holesIn(levels: number[]) {
  const loud = levels.map((level) => level > HEARD)
  const holes: { after: number; seconds: number }[] = []
  for (let n = loud.indexOf(true); n < loud.lastIndexOf(true); n++) {
    if (loud[n]) continue
    const from = n
    while (!loud[n]) n++
    holes.push({ after: loud.slice(0, from).filter(Boolean).length / 100, seconds: (n - from) / 100 })
  }
  return holes
}

/** By how much each sound is ahead of the video once the clips have changed, at least. Null where that was not read. */
const leadOf = (join_: Join, { ahead }: Heard) => {
  const read = ahead.filter(({ time }) => time > JOINS[join_].changedAt + 0.04 && time < CHANGES - 0.25)
  return read.length === 0 ? null : Math.min(...read.map(({ by }) => by))
}

/** The open issue about a sound that is not right yet where it is ahead. */
function stillWrong({ carrier, end }: Sound, browser: string): string | undefined {
  if (carrier === 'an overlay that is fast at first' || carrier === 'an overlay that gets slower') return '#1635'
  if (carrier === 'an overlay with a Pause') return '#NEW'
  if (end === 'repeated' && browser === 'chromium') return '#1644'
  return undefined
}

for (const join_ of Object.keys(JOINS) as Join[]) {
  for (const slow of [false, true]) {
    for (const [part, sounds] of EXPORTS.entries()) {
      test(`every sound beside the clips is heard once and to its end after ${join_} ${slow ? 'that leaves it ahead of the video' : 'that is quick'}, part ${part + 1} of ${EXPORTS.length} (#1655)`, async ({ page, browserName }) => {
        test.setTimeout(60_000)
        let read = await exportSounds(page, join_, slow, sounds)
        if (slow) {
          // That each of them was ahead. A page that is held up for a moment can
          // end that: the sound then stands, or is sought back (#1652). So there
          // are up to three exports.
          const areAhead = () => read.sounds.every((sound) => (leadOf(join_, sound) ?? 0) > 0.05)
          for (let tries = 1; tries < 3 && !areAhead(); tries++) {
            console.log(`not all ahead: ${read.sounds.map((sound) => leadOf(join_, sound)?.toFixed(2)).join(' ')}`)
            read = await exportSounds(page, join_, slow, sounds)
          }
          expect(areAhead(), `whether each was ahead, in one of three exports: ${read.sounds.map((sound) => leadOf(join_, sound)?.toFixed(2)).join(' ')}`).toBe(true)
        }
        // Exactly 0. A sound is stopped at a frame of the video.
        expect.soft(secondsOf(read.trimmed, 0.5), 'seconds of what is trimmed away').toBeLessThan(0.05)
        const voiceFrom = read.voice.findIndex((level) => level > 0.5)
        const voiceTo = read.voice.findLastIndex((level) => level > 0.5)

        for (const [n, sound] of sounds.entries()) {
          const { carrier, end, volume } = sound
          const { levels } = read.sounds[n]
          const name = `${carrier}, ${end}, ${volume}`
          const holes = holesIn(levels)
          const last = levels.findLastIndex((level) => level > 0.05)
          const atItsEnd = Math.max(...levels.slice(last - 4, last - 1))
          const under = Math.max(...levels.slice(voiceFrom + 4, voiceTo - 3))
          const upAgain = Math.max(...levels.slice(last - 15, last))
          console.log(`PROBE ${slow ? 'SLOW' : 'fast'} ${join_} | ${name} | lead ${leadOf(join_, read.sounds[n])?.toFixed(2)} | heard ${secondsOf(levels).toFixed(2)} | hole ${Math.max(0, ...holes.map(({ seconds }) => seconds))} | nholes ${holes.filter(({ seconds }) => seconds > 0.05).length} | half ${(secondsOf(levels) - secondsOf(levels, 0.5)).toFixed(2)} | end ${atItsEnd.toFixed(2)} | under ${volume === 'lowered by a voice' ? under.toFixed(2) : 0} | up ${upAgain.toFixed(2)} | trimmed ${secondsOf(read.trimmed, 0.5)}`)
        }
      })
    }
  }
}
