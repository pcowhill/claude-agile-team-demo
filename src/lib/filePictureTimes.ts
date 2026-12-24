import { blobSource, boxAt, child, mp4Children, u32 } from './containerInfo'
import type { Box, ByteSource } from './containerInfo'
import { readHeader } from './webmCues'

/**
 * When each picture of a video file begins, read from the file itself
 * (#1496), for a browser that does not say which picture an element shows.
 * Firefox does not, and its `requestVideoFrameCallback` gives the moment
 * sought after a seek, not the picture's time (measured in #1496). What
 * holds there: the picture on show is the last one that begins at or before
 * the element's clock.
 *
 * Only element and box headers are read, and the bytes between are stepped
 * over. Nothing is decoded.
 *
 * Formats read: WebM/Matroska, and MP4/MOV, fragmented ones too. For
 * anything else, and for a file that is malformed, the answer is null.
 */

/** Read at a time. Headers lie close together, so most of them are in the last read. */
const CHUNK = 256 * 1024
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

/**
 * The times (seconds, ascending) at which the file's pictures begin, on the
 * clock of the element that plays it: zero is where its first picture or its
 * first sound is, whichever comes first.
 */
export async function readPictureTimes(source: ByteSource): Promise<number[] | null> {
  const head = await source.read(0, 8)
  if (head.length < 8) return null
  const tracks = u32(head, 0) === EBML.Header ? await matroskaTimes(source) : await mp4Times(source)
  if (tracks === null || tracks.pictures.length === 0) return null
  const pictures = tracks.pictures.sort((a, b) => a - b)
  const start = Math.min(pictures[0], tracks.sound ?? Infinity)
  return pictures.map((time) => time - start)
}

interface TrackTimes {
  /** When each picture begins, in the file's own time. */
  pictures: number[]
  /** When the sound begins, or null without any. */
  sound: number | null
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
  Cluster: 0x1f43b675,
  Timecode: 0xe7,
  SimpleBlock: 0xa3,
  BlockGroup: 0xa0,
  Block: 0xa1,
} as const
/** Elements whose children are read in turn, as if they stood beside it. A live recording's have no size. */
const ENTERED = new Set<number>([EBML.Segment, EBML.Info, EBML.Tracks, EBML.TrackEntry, EBML.Cluster, EBML.BlockGroup])

async function matroskaTimes(source: ByteSource): Promise<TrackTimes | null> {
  const read = chunked(source)
  const pictures: number[] = []
  let sound: number | null = null
  let scale = 1_000_000
  let cluster = 0
  /** The numbers of the first track of each type: 1 is video, 2 is audio. */
  const numbers = new Map<number, number>()
  let entry: { number?: number; type?: number } = {}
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
      if (entry.number !== undefined && entry.type !== undefined && !numbers.has(entry.type)) numbers.set(entry.type, entry.number)
    } else if (id === EBML.SimpleBlock || id === EBML.Block) {
      // The track's number, as a size is written, and 16 signed bits of time.
      const wide = Math.clz32(bytes[header.data]) - 23
      if (wide > 2 || header.data + wide + 2 > bytes.length) return null
      const track = wide === 1 ? bytes[header.data] & 0x7f : ((bytes[header.data] & 0x3f) << 8) + bytes[header.data + 1]
      const at = header.data + wide
      const relative = ((bytes[at] << 24) >> 16) + bytes[at + 1]
      const time = ((cluster + relative) * scale) / 1e9
      if (track === numbers.get(1)) pictures.push(time)
      else if (track === numbers.get(2)) sound = Math.min(sound ?? Infinity, time)
    }
    pos += header.data + size
  }
  return { pictures, sound }
}

/** One track of an MP4, as its samples are timed. */
interface Mp4Track {
  id: number
  kind: string
  timescale: number
  /** Seconds that the edit list moves its samples by. */
  shift: number
  /** A sample's duration where a fragment does not say (`trex`). */
  defaultDuration: number
  /** Where the next fragment's samples begin, if it does not say. */
  next: number
  times: number[]
}

/** The largest box read whole: the tables of an hour at 60 pictures a second are a few MB. */
const MAX_TABLES = 64 * 1024 * 1024

async function mp4Times(source: ByteSource): Promise<TrackTimes | null> {
  const read = chunked(source)
  let tracks: Mp4Track[] | null = null
  for (let pos = 0; pos + 8 <= source.size; ) {
    const box = boxAt(await read(pos), 0, source.size - pos)
    if (box === null) return null
    if (box.type === 'moov' || box.type === 'moof') {
      if (box.end > MAX_TABLES) return null
      const bytes = await read(pos, box.end)
      if (bytes.length < box.end) return null
      if (box.type === 'moov') tracks = movieTracks(bytes, box)
      else if (tracks !== null) readFragment(bytes, box, tracks)
    } else if (pos === 0 && !['ftyp', 'mdat', 'wide', 'free', 'skip'].includes(box.type)) return null
    pos += box.end
  }
  const first = (kind: string) => tracks?.find((track) => track.kind === kind)
  const video = first('vide')
  if (video === undefined) return null
  const sound = first('soun')?.times.reduce((least, time) => Math.min(least, time), Infinity)
  // An edit list can cut the start of a track away. The picture on show at
  // zero is then the last one from before it.
  const pictures = video.times.filter((time) => time > 0)
  if (pictures.length < video.times.length) pictures.push(0)
  return { pictures, sound: sound === undefined || sound === Infinity ? null : Math.max(0, sound) }
}

function movieTracks(bytes: Uint8Array, moov: Box): Mp4Track[] {
  const movieHeader = child(bytes, moov, 'mvhd')
  const movieScale = movieHeader === undefined ? 0 : u32(bytes, movieHeader.data + (bytes[movieHeader.data] === 1 ? 20 : 12))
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
      shift: editShift(bytes, child(bytes, child(bytes, trak, 'edts'), 'elst'), movieScale, timescale),
      defaultDuration: defaults.get(id) ?? 0, next: 0, times: [],
    }
    readSampleTable(bytes, child(bytes, child(bytes, mdia, 'minf'), 'stbl'), track)
    tracks.push(track)
  }
  return tracks
}

const i32 = (bytes: Uint8Array, at: number) => u32(bytes, at) | 0
const u64 = (bytes: Uint8Array, at: number) => u32(bytes, at) * 2 ** 32 + u32(bytes, at + 4)

/** An edit list's empty edits delay a track, and its first other one says where in the track to begin. */
function editShift(bytes: Uint8Array, elst: Box | undefined, movieScale: number, timescale: number): number {
  if (elst === undefined || movieScale === 0) return 0
  const wide = bytes[elst.data] === 1
  let delay = 0
  for (let k = 0; k < u32(bytes, elst.data + 4); k++) {
    const at = elst.data + 8 + k * (wide ? 20 : 12)
    if (at + 12 > elst.end) break
    const duration = wide ? u64(bytes, at) : u32(bytes, at)
    const empty = wide ? i32(bytes, at + 8) === -1 : i32(bytes, at + 4) === -1
    if (!empty) return delay - (wide ? u64(bytes, at + 8) : u32(bytes, at + 4)) / timescale
    delay += duration / movieScale
  }
  return delay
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
      track.times.push((track.next + offset) / track.timescale + track.shift)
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
        track.times.push((track.next + offset) / track.timescale + track.shift)
        track.next += duration
      }
    }
  }
}

/** The picture times of the file behind an object URL, or null when they cannot be read. */
export async function readUrlPictureTimes(url: string): Promise<number[] | null> {
  try {
    const response = await fetch(url)
    return response.ok ? await readPictureTimes(blobSource(await response.blob())) : null
  } catch {
    return null
  }
}
