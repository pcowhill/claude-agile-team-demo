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
      const frames: { time: number; at: number }[] = []
      const trace = made.map((): string[] => [])
      const file = await exportTimeline(timeline, {
        onProgress: (fraction) => {
          const time = fraction * length
          frames.push({ time, at: performance.now() / 1000 })
          for (const [n, pieces] of made.entries()) {
            trace[n].push(`${time.toFixed(2)}:${[...elements[n]].map((e) => `${e.paused ? 'P' : ''}${e.seeking ? 'S' : ''}${e.ended ? 'E' : ''}${e.readyState}@${e.currentTime.toFixed(2)}`).join('/')}`)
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
        sounds: layers.map(({ hz }, n) => ({ levels: levelsOf(hz), ahead: ahead[n], trace: trace[n] })),
        voice: voice === null ? [] : levelsOf(voiceTone),
        trimmed: levelsOf(trimmedTone),
        frames,
      }
    },
    {
      layers, duration: FILE_ENDS, voice, voiceAt: VOICE, silent: await fixture('joins-silent.webm'), firstEnds,
      crossfade: join_ === 'a crossfade', voiceTone: VOICE_TONE, trimmedTone: TRIMMED_TONE, loud: LOUD,
    },
  )
  if (slow) expect(await seeksHeld(page)).toBeGreaterThan(0)
  return read as { sounds: Heard[]; voice: number[]; trimmed: number[]; frames: { time: number; at: number }[] }
}

/** Over this it is heard, also under a voice, which leaves a quarter of it. */
const HEARD = 0.12

/** Where a tone is louder than `over`, less what is shorter than 0.03 s: another tone that stops at once clicks for a moment at every pitch. */
function soundsAt(levels: number[], over = HEARD): boolean[] {
  const loud = levels.map((level) => level > over)
  for (let n = 0; n < loud.length; n++) {
    if (!loud[n]) continue
    const from = n
    while (loud[n]) n++
    if (n - from < 3) loud.fill(false, from, n)
  }
  return loud
}

const secondsOf = (levels: number[], over = HEARD) => soundsAt(levels, over).filter(Boolean).length / 100

/** The holes in a sound: how long each is, and after how much of it. */
function holesIn(levels: number[]) {
  const loud = soundsAt(levels)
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
  if (end !== 'split and going on' && (carrier === 'an overlay that is fast at first' || carrier === 'an overlay that gets slower')) return '#1635'
  if (carrier === 'an overlay with a Pause') return '#1658'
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
          for (const [n, sound] of read.sounds.entries()) if (leadOf(join_, sound) === null || n < 2) console.log(`TRACE ${join_} ${Object.values(sounds[n]).join(', ')}: ${(sound as unknown as { trace: string[] }).trace.filter((_, k) => k % 3 === 0).slice(0, 30).join(' ')}`)
          const areAhead = () => read.sounds.every((sound) => (leadOf(join_, sound) ?? 0) > 0.05)
          for (let tries = 1; tries < 3 && !areAhead(); tries++) {
            console.log(`not all ahead: ${read.sounds.map((sound) => leadOf(join_, sound)?.toFixed(2)).join(' ')}`)
            read = await exportSounds(page, join_, slow, sounds)
          }
          expect(areAhead(), `whether each was ahead, in one of three exports: ${read.sounds.map((sound) => leadOf(join_, sound)?.toFixed(2)).join(' ')}`).toBe(true)
        }
        {
          const on = read.trimmed.flatMap((level, n) => (level > 0.5 ? [n] : []))
          const loudEnd = Math.max(...read.sounds.map(({ levels }) => levels.findLastIndex((level) => level > 0.5)))
          const gaps = read.frames.slice(1).map(({ time, at }, n) => ({ time, gap: at - read.frames[n].at }))
          const near = gaps.filter(({ time }) => Math.abs(time - ENDS) < 0.15)
          console.log(`TRIM ${browserName} ${slow} ${join_} part ${part}: ${on.join(',')} of ${read.trimmed.length}, loud to ${loudEnd}; frames ${near.map(({ time, gap }) => `${time.toFixed(3)}+${(gap * 1000).toFixed(0)}`).join(' ')}; mean ${(gaps.reduce((sum, { gap }) => sum + gap, 0) / gaps.length * 1000).toFixed(0)} max ${Math.max(...gaps.map(({ gap }) => gap * 1000)).toFixed(0)}`)
        }
        // Exactly 0. A sound is stopped at a frame of the video.
        expect.soft(read.trimmed.filter((level) => level > 0.5).length / 100, 'seconds of what is trimmed away').toBeLessThan(0.05)
        const voiceFrom = read.voice.findIndex((level) => level > 0.5)
        const voiceTo = read.voice.findLastIndex((level) => level > 0.5)

        for (const [n, sound] of sounds.entries()) {
          const { carrier, end, volume } = sound
          const { levels } = read.sounds[n]
          const last = soundsAt(levels, 0.05).lastIndexOf(true)
          const read_ = levels.map((level) => level.toFixed(1)).join(' ')
          const expectIt = (value: number, what: string) => expect.soft(value, `${carrier}, ${end}, ${volume}: ${what}\n${read_}`)

          if (volume === 'lowered by a voice') {
            // Exactly 0.25 all through the voice. It is read from 0.04 s within
            // each end, as the two can be a frame or two apart in the file.
            expectIt(Math.max(...levels.slice(voiceFrom + 4, voiceTo - 3)), 'how loud it is under the voice').toBeLessThan(0.4)
          }
          if (slow && stillWrong(sound, browserName) !== undefined) continue

          const hasPause = carrier === 'an overlay with a Pause'
          // For the same reason as #1635, these start with the video where they go on from another.
          const waits = slow && (carrier === 'an overlay that is fast at first' || carrier === 'an overlay that gets slower')
          // A fade is over a moment before it is at 0.
          const lasts = ENDS - STARTS - (hasPause ? PAUSE : 0) - (volume === 'with a fade-out' ? FADE * HEARD : 0)
          // It changes its speed as the video gets there (#1635), and goes on
          // slowly until then. So it lasts up to half as long more as it is ahead.
          const longer = slow && (carrier === 'an overlay that gets faster' || carrier === 'an overlay that is slow at first') ? 0.125 : 0
          expectIt(secondsOf(levels), `for how many seconds it is heard, and not ${lasts.toFixed(2)}`).toBeGreaterThan(lasts - 0.1)
          expectIt(secondsOf(levels), `for how many seconds it is heard, and not ${lasts.toFixed(2)}`).toBeLessThan(lasts + 0.06 + longer)
          // None, but for a Pause.
          const holes = holesIn(levels).filter(({ seconds, after }) =>
            seconds > (waits && Math.abs(after - (CHANGES - STARTS)) < 0.06 ? 0.3 : 0.05))
          expectIt(holes.length, `its holes, ${JSON.stringify(holes)}`).toBe(hasPause ? 1 : 0)
          if (hasPause) expectIt(Math.abs(holes[0]?.seconds - PAUSE), 'by how much its Pause is off').toBeLessThan(0.08)
          // No step down in it, but for the two halves of a second in which it fades, or a voice lowers it.
          if (volume === 'steady') expectIt(secondsOf(levels) - secondsOf(levels, 0.5), 'for how many seconds it is lower').toBeLessThan(0.1)
          if (volume === 'lowered by a voice') expectIt(Math.max(...levels.slice(last - 15, last)), 'how loud it is after the voice').toBeGreaterThan(0.7)
          if (volume === 'with a fade-out') {
            // Some 0.13, as it is read 0.02 to 0.04 s before it is heard for the
            // last time. Chromium leaves out the last 0.05 s of a file that it
            // plays at half the speed, whether it is ahead or not: 0.25 to 0.33.
            const isCut = carrier === 'an overlay that gets slower' && end !== 'trimmed'
            expectIt(Math.max(...levels.slice(last - 4, last - 1)), 'how loud it is as its fade-out ends').toBeLessThan(isCut ? 0.45 : 0.25)
          }
        }
      })
    }
  }
}
