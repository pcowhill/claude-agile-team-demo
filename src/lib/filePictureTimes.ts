import { blobSource, boxAt, child, mp4Children, u32 } from './containerInfo'
import type { Box, ByteSource } from './containerInfo'
import { readHeader } from './webmCues'

/**
 * When each picture of a video file begins, read from the file itself
 * (#1496), for a browser that does not say which picture an element shows.
 * Firefox does not, and its `requestVideoFrameCallback` gives the moment
 * sought after a seek, not the picture's time (measured in #1496). What
 * holds there: the picture on show is the last one that begins at or before
 * the element's clock, or one or two past it while it plays.
 *
 * Only element and box headers are read, and the bytes between are stepped
 * over. Nothing is decoded.
 *
 * Formats read: WebM/Matroska, and MP4/MOV, fragmented ones too. For
 * anything else, and for a file that is malformed, the answer is null.
 */

/**
 * Read at a time. Headers lie close together, so most of them are in the last
 * read. Fetched 256 KB at a time, a 1 GB recording took over 5 s, not 4.
 */
const CHUNK = 4 * 1024 * 1024
/** No header read here is longer. */
const LONGEST_HEADER = 32

/** Reads small stretches of a file in order, from the last chunk where it can. */
function chunked(source: ByteSource): (offset: number, length?: number) => Promise<Uint8Array> {
  let from = 0
  let bytes: Uint8Array = new Uint8Array(0)
  return async (offset, length = LONGEST_HEADER) => {
    const end = Math.min(source.size, offset + length)
    if (offset < from || end > from + bytes.length) {
      bytes = await source.read(offset, Math.max(CHUNK, length))
      from = offset
    }
    return bytes.subarray(offset - from, Math.max(offset, end) - from)
  }
}

/** When a file's pictures begin, in seconds, ascending. */
export interface PictureTimes {
  /** Of those that are shown. */
  shown: number[]
  /**
   * Of those that never are, and only help to decode the ones after them, as
   * a VP8 file made in two passes can hold. From such a time on, Firefox can
   * show the picture after it already, before its own (#1509).
   */
  hidden: number[]
  /** When its last piece of sound begins, some 0.02 s before the sound ends; left out without any. */
  lastSound?: number
}

/**
 * The times at which the file's pictures begin, on the clock of the element
 * that plays it: zero is where its first shown picture or its first sound is,
 * whichever comes first. That is Firefox's clock, measured in #1496 for sound
 * or pictures that start late, and for its own recordings.
 *
 * More than one answer where browsers read the file differently, which they do
 * an MP4's edit list (`mp4Times`).
 */
export async function readPictureTimes(source: ByteSource): Promise<PictureTimes[] | null> {
  const head = await source.read(0, 8)
  if (head.length < 8) return null
  const readings = u32(head, 0) === EBML.Header ? await matroskaTimes(source) : await mp4Times(source)
  if (readings === null || readings.some(({ pictures }) => pictures.length === 0)) return null
  const answers = readings.map(({ pictures, hidden = [], sound, lastSound }) => {
    const [shown, unseen] = [pictures, hidden].map((times) => [...times].sort((a, b) => a - b))
    const start = Math.min(shown[0], sound ?? Infinity)
    return {
      shown: shown.map((time) => time - start),
      hidden: unseen.map((time) => time - start),
      ...(lastSound === null ? {} : { lastSound: lastSound - start }),
    }
  })
  const [first, ...others] = answers
  const same = ({ shown }: PictureTimes) =>
    shown.length === first.shown.length && shown.every((time, index) => Math.abs(time - first.shown[index]) < 0.001)
  return [first, ...others.filter((answer) => !same(answer))]
}

interface TrackTimes {
  /** When each picture that is shown begins, in the file's own time. */
  pictures: number[]
  /** The same of those that are not (`PictureTimes`). */
  hidden?: number[]
  /** When the sound begins, or null without any. */
  sound: number | null
  /** When its last piece does. */
  lastSound: number | null
}

const EBML = {
  Header: 0x1a45dfa3,
  Segment: 0x18538067,
  Info: 0x1549a966,
  TimecodeScale: 0x2ad7b1,
  Tracks: 0x1654ae6b,
  TrackEntry: 0xae,
  TrackNumber: 0xd7,
  TrackType: 0x83,
  CodecID: 0x86,
  Cluster: 0x1f43b675,
  Timecode: 0xe7,
  SimpleBlock: 0xa3,
  BlockGroup: 0xa0,
  Block: 0xa1,
} as const
/** Elements whose children are read in turn, as if they stood beside it. A live recording's have no size. */
const ENTERED = new Set<number>([EBML.Segment, EBML.Info, EBML.Tracks, EBML.TrackEntry, EBML.Cluster, EBML.BlockGroup])

interface MatroskaTrack {
  number?: number
  type?: number
  isVp8?: boolean
}

async function matroskaTimes(source: ByteSource): Promise<TrackTimes[] | null> {
  const read = chunked(source)
  const pictures: number[] = []
  const hidden: number[] = []
  let sound: number | null = null
  let lastSound: number | null = null
  let scale = 1_000_000
  let cluster = 0
  /** The first track of each type: 1 is video, 2 is audio. */
  const tracks = new Map<number, MatroskaTrack>()
  let entry: MatroskaTrack = {}
  for (let pos = 0; pos < source.size; ) {
    const bytes = await read(pos)
    const header = readHeader(bytes, 0)
    if (header === null) return null
    const { id, size } = header
    if (ENTERED.has(id)) {
      if (id === EBML.TrackEntry) entry = {}
      pos += header.data
      continue
    }
    if (size === null) return null
    const uint = () => bytes.subarray(header.data, header.data + size).reduce((value, byte) => value * 256 + byte, 0)
    if (id === EBML.TimecodeScale) scale = uint()
    else if (id === EBML.Timecode) cluster = uint()
    else if (id === EBML.TrackNumber || id === EBML.TrackType) {
      entry[id === EBML.TrackNumber ? 'number' : 'type'] = uint()
      if (entry.number !== undefined && entry.type !== undefined && !tracks.has(entry.type)) tracks.set(entry.type, entry)
    } else if (id === EBML.CodecID) {
      entry.isVp8 = String.fromCharCode(...bytes.subarray(header.data, header.data + size)).startsWith('V_VP8')
    } else if (id === EBML.SimpleBlock || id === EBML.Block) {
      // The track's number, as a size is written, and 16 signed bits of time.
      const wide = Math.clz32(bytes[header.data]) - 23
      if (wide > 2 || header.data + wide + 2 > bytes.length) return null
      const track = wide === 1 ? bytes[header.data] & 0x7f : ((bytes[header.data] & 0x3f) << 8) + bytes[header.data + 1]
      const at = header.data + wide
      const relative = ((bytes[at] << 24) >> 16) + bytes[at + 1]
      const time = ((cluster + relative) * scale) / 1e9
      const video = tracks.get(1)
      // After the time comes a byte of flags, and then the picture. The fifth
      // bit of a VP8 one says whether it is shown (RFC 6386, 9.1).
      const isHidden = video?.isVp8 === true && size > wide + 3 && (bytes[at + 3] & 0x10) === 0
      if (track === video?.number) (isHidden ? hidden : pictures).push(time)
      else if (track === tracks.get(2)?.number) {
        sound = Math.min(sound ?? Infinity, time)
        lastSound = Math.max(lastSound ?? -Infinity, time)
      }
    }
    pos += header.data + size
  }
  return [{ pictures, hidden, sound, lastSound }]
}

/** One track of an MP4, as its samples are timed. */
interface Mp4Track {
  id: number
  kind: string
  timescale: number
  /** The edit list: how long the track waits, in the movie's time scale, and where in itself it then begins, in its own. */
  wait: number
  begin: number
  /** A sample's duration where a fragment does not say (`trex`). */
  defaultDuration: number
  /** Where the next fragment's samples begin, if it does not say. */
  next: number
  /** When its samples are shown, in seconds, before the edit list. */
  times: number[]
}

/** The largest box read whole: the tables of an hour at 60 pictures a second are a few MB. */
const MAX_TABLES = 64 * 1024 * 1024

/** An AAC frame. The first is the encoder's run-up, which an edit list skips. */
const AAC_FRAME = 1024

/**
 * An MP4 is timed in two ways, which differ only by its edit list:
 *
 * - **As the format says**: a track waits for as long as its empty edits
 *   last, and what lies before the place it begins at is not shown.
 * - **As Firefox does** (measured in #1496, CI run 51670723319): it shows
 *   what lies before too, and starts the clock there. And it takes the wait,
 *   which is in the movie's time scale, to be in the track's.
 *
 * Both are given, so that a redaction holds in either, and still does when
 * Firefox comes to follow the format.
 */
async function mp4Times(source: ByteSource): Promise<TrackTimes[] | null> {
  const read = chunked(source)
  let movie: { scale: number; tracks: Mp4Track[] } | null = null
  for (let pos = 0; pos + 8 <= source.size; ) {
    const box = boxAt(await read(pos), 0, source.size - pos)
    if (box === null) return null
    if (box.type === 'moov' || box.type === 'moof') {
      if (box.end > MAX_TABLES) return null
      const bytes = await read(pos, box.end)
      if (bytes.length < box.end) return null
      if (box.type === 'moov') movie = readMovie(bytes, box)
      else if (movie !== null) readFragment(bytes, box, movie.tracks)
    } else if (pos === 0 && !['ftyp', 'mdat', 'wide', 'free', 'skip'].includes(box.type)) return null
    pos += box.end
  }
  const video = movie?.tracks.find(({ kind }) => kind === 'vide')
  if (movie === null || video === undefined) return null
  const sound = movie.tracks.find(({ kind, times }) => kind === 'soun' && times.length > 0)
  const { scale } = movie
  const shifted = ({ times, wait, begin, timescale }: Mp4Track, waitScale: number) => {
    const shift = (wait === 0 ? 0 : wait / waitScale) - begin / timescale
    return times.map((time) => time + shift)
  }
  const first = (times: readonly number[]) => times.reduce((least, time) => Math.min(least, time), Infinity)
  const last = (times: readonly number[]) => times.reduce((most, time) => Math.max(most, time), -Infinity)
  const all = shifted(video, scale)
  // The picture on show at zero is the last one from before it.
  const pictures = all.filter((time) => time > 0)
  if (pictures.length < all.length) pictures.push(0)
  return [
    {
      pictures,
      sound: sound === undefined ? null : Math.max(0, first(shifted(sound, scale))),
      lastSound: sound === undefined ? null : last(shifted(sound, scale)),
    },
    {
      pictures: shifted(video, video.timescale),
      sound: sound === undefined ? null
        : first(shifted(sound, sound.timescale)) + Math.min(AAC_FRAME, sound.begin) / sound.timescale,
      lastSound: sound === undefined ? null : last(shifted(sound, sound.timescale)),
    },
  ]
}

function readMovie(bytes: Uint8Array, moov: Box): { scale: number; tracks: Mp4Track[] } {
  const movieHeader = child(bytes, moov, 'mvhd')
  const scale = movieHeader === undefined ? 1 : u32(bytes, movieHeader.data + (bytes[movieHeader.data] === 1 ? 20 : 12))
  const defaults = new Map<number, number>()
  const extended = child(bytes, moov, 'mvex')
  for (const box of extended === undefined ? [] : mp4Children(bytes, extended.data, extended.end)) {
    if (box.type === 'trex') defaults.set(u32(bytes, box.data + 4), u32(bytes, box.data + 12))
  }
  const tracks: Mp4Track[] = []
  for (const trak of mp4Children(bytes, moov.data, moov.end)) {
    if (trak.type !== 'trak') continue
    const mdia = child(bytes, trak, 'mdia')
    const tkhd = child(bytes, trak, 'tkhd')
    const mdhd = child(bytes, mdia, 'mdhd')
    const hdlr = child(bytes, mdia, 'hdlr')
    if (tkhd === undefined || mdhd === undefined || hdlr === undefined) continue
    const id = u32(bytes, tkhd.data + (bytes[tkhd.data] === 1 ? 20 : 12))
    const timescale = u32(bytes, mdhd.data + (bytes[mdhd.data] === 1 ? 20 : 12))
    if (timescale === 0) continue
    const track: Mp4Track = {
      id, timescale, kind: String.fromCharCode(...bytes.subarray(hdlr.data + 8, hdlr.data + 12)),
      ...readEdits(bytes, child(bytes, child(bytes, trak, 'edts'), 'elst')),
      defaultDuration: defaults.get(id) ?? 0, next: 0, times: [],
    }
    readSampleTable(bytes, child(bytes, child(bytes, mdia, 'minf'), 'stbl'), track)
    tracks.push(track)
  }
  return { scale, tracks }
}

const i32 = (bytes: Uint8Array, at: number) => u32(bytes, at) | 0
const u64 = (bytes: Uint8Array, at: number) => u32(bytes, at) * 2 ** 32 + u32(bytes, at + 4)

/** An edit list's empty edits make a track wait, and its first other one says where in the track to begin. */
function readEdits(bytes: Uint8Array, elst: Box | undefined): { wait: number; begin: number } {
  let wait = 0
  if (elst === undefined) return { wait, begin: 0 }
  const wide = bytes[elst.data] === 1
  for (let at = elst.data + 8, k = u32(bytes, elst.data + 4); k > 0 && at + (wide ? 20 : 12) <= elst.end; k--) {
    const begin = wide ? u64(bytes, at + 8) : u32(bytes, at + 4)
    // An empty edit begins at -1.
    if (begin < (wide ? 2 ** 63 : 2 ** 31)) return { wait, begin }
    wait += wide ? u64(bytes, at) : u32(bytes, at)
    at += wide ? 20 : 12
  }
  return { wait, begin: 0 }
}

function readSampleTable(bytes: Uint8Array, stbl: Box | undefined, track: Mp4Track) {
  const stts = child(bytes, stbl, 'stts')
  const ctts = child(bytes, stbl, 'ctts')
  if (stts === undefined) return
  const offsets = runs(bytes, ctts, i32)
  let left = 0
  let offset = 0
  for (const [count, duration] of runs(bytes, stts, u32)) {
    for (let k = 0; k < count; k++) {
      if (left === 0) [left, offset] = offsets.next().value ?? [Infinity, 0]
      left--
      track.times.push((track.next + offset) / track.timescale)
      track.next += duration
    }
  }
}

/** The (count, value) pairs of an stts or ctts box. */
function* runs(bytes: Uint8Array, box: Box | undefined, value: (bytes: Uint8Array, at: number) => number): Generator<[number, number], undefined> {
  if (box === undefined) return
  for (let at = box.data + 8, k = u32(bytes, box.data + 4); k > 0 && at + 8 <= box.end; at += 8, k--) {
    const count = u32(bytes, at)
    if (count > 0) yield [count, value(bytes, at + 4)]
  }
}

function readFragment(bytes: Uint8Array, moof: Box, tracks: Mp4Track[]) {
  for (const traf of mp4Children(bytes, moof.data, moof.end)) {
    const tfhd = traf.type === 'traf' ? child(bytes, traf, 'tfhd') : undefined
    if (tfhd === undefined) continue
    const track = tracks.find(({ id }) => id === u32(bytes, tfhd.data + 4))
    if (track === undefined) continue
    const flags = u32(bytes, tfhd.data) & 0xffffff
    // Before the default duration: a data offset (8 bytes) and a description index (4).
    const usual = flags & 0x8 ? u32(bytes, tfhd.data + 8 + (flags & 0x1 ? 8 : 0) + (flags & 0x2 ? 4 : 0)) : track.defaultDuration
    const tfdt = child(bytes, traf, 'tfdt')
    if (tfdt !== undefined) track.next = bytes[tfdt.data] === 1 ? u64(bytes, tfdt.data + 4) : u32(bytes, tfdt.data + 4)
    for (const trun of mp4Children(bytes, traf.data, traf.end)) {
      if (trun.type !== 'trun') continue
      const has = u32(bytes, trun.data) & 0xffffff
      let at = trun.data + 8 + (has & 0x1 ? 4 : 0) + (has & 0x4 ? 4 : 0)
      for (let k = u32(bytes, trun.data + 4); k > 0 && at <= trun.end; k--) {
        let duration = usual
        if (has & 0x100) { duration = u32(bytes, at); at += 4 }
        if (has & 0x200) at += 4
        if (has & 0x400) at += 4
        let offset = 0
        if (has & 0x800) { offset = i32(bytes, at); at += 4 }
        track.times.push((track.next + offset) / track.timescale)
        track.next += duration
      }
    }
  }
}

/**
 * The file behind an object URL, fetched a stretch at a time. Fetched whole
 * it is a copy, and Chromium had no room for a second one of 1 GB (#1515). A
 * browser that does not give a stretch gives the whole file, and then that is
 * read.
 */
async function urlSource(url: string): Promise<ByteSource | null> {
  const stretch = (from: number, length: number) =>
    fetch(url, { headers: { Range: `bytes=${from}-${from + length - 1}` } })
  const first = await stretch(0, 1)
  if (!first.ok) return null
  const size = /^bytes 0-0\/(\d+)$/.exec(first.headers.get('Content-Range') ?? '')?.[1]
  if (first.status !== 206 || size === undefined) return blobSource(await first.blob())
  return {
    size: Number(size),
    read: async (offset, length) => {
      const response = await stretch(offset, length)
      if (response.status !== 206) throw new Error(`The file could not be read (${response.status}).`)
      return new Uint8Array(await response.arrayBuffer())
    },
  }
}

/** The picture times of the file behind an object URL, or null when they cannot be read. */
export async function readUrlPictureTimes(url: string): Promise<PictureTimes[] | null> {
  try {
    const source = await urlSource(url)
    return source === null ? null : await readPictureTimes(source)
  } catch {
    return null
  }
}
