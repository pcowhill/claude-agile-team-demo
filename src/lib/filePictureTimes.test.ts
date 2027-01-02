import { afterEach, describe, expect, it, vi } from 'vitest'
import cuelessClustersBase64 from './fixtures/cueless-clusters.webm.base64?raw'
import { bytesSource } from './containerInfo'
import { readPictureTimes, readUrlPictureTimes } from './filePictureTimes'

// Files built byte by byte, so that each case says what the file holds. That
// Firefox shows the pictures by these times was measured in #1496.

const be = (value: number, width: number) =>
  Array.from({ length: width }, (_, index) => Math.floor(value / 256 ** (width - 1 - index)) % 256)
const signed = (value: number, width: number) => be(value < 0 ? value + 256 ** width : value, width)
const ascii = (text: string) => [...text].map((letter) => letter.charCodeAt(0))
const readAll = async (...bytes: number[][]) =>
  (await readPictureTimes(bytesSource(Uint8Array.from(bytes.flat()))))?.map(({ shown, hidden }) =>
    ({ shown: shown.map((time) => Number(time.toFixed(4))), hidden: hidden.map((time) => Number(time.toFixed(4))) })) ?? null
/** The pictures that are shown, as they all are in most files. */
const read = async (...bytes: number[][]) => (await readAll(...bytes))?.map(({ shown }) => shown) ?? null

describe('readPictureTimes of a WebM (#1496)', () => {
  const UNKNOWN = [0x01, ...Array.from({ length: 7 }, () => 0xff)]
  const id = (value: number) => be(value, value > 0xffffff ? 4 : value > 0xffff ? 3 : value > 0xff ? 2 : 1)
  const el = (name: number, ...payload: number[][]) => [...id(name), 0x01, ...be(payload.flat().length, 7), ...payload.flat()]
  const unsized = (name: number, ...payload: number[][]) => [...id(name), ...UNKNOWN, ...payload.flat()]
  const ebml = el(0x1a45dfa3, el(0x4282, ascii('webm')))
  const info = (scale = 1_000_000) => el(0x1549a966, el(0x2ad7b1, be(scale, 4)))
  const track = (number: number, type: number, codec = type === 1 ? 'V_VP8' : 'A_OPUS') =>
    el(0xae, el(0xd7, be(number, 1)), el(0x83, be(type, 1)), el(0x86, ascii(codec)))
  const tracks = el(0x1654ae6b, track(1, 2), track(2, 1), track(3, 1))
  /** A picture's first byte, of a VP8 one that is shown. */
  const SHOWN = 0x10
  const block = (number: number, time: number, first = SHOWN) => el(0xa3, [0x80 | number, ...signed(time, 2), 0x80, first, 2, 3])
  const group = (number: number, time: number, first = SHOWN) =>
    el(0xa0, el(0xa1, [0x80 | number, ...signed(time, 2), 0, first, 2]), el(0x9b, be(40, 1)))
  const cluster = (time: number, ...blocks: number[][]) => [el(0xe7, be(time, 3)), ...blocks]

  it('reads the first video track’s blocks, in groups too, in order', async () => {
    const file = [ebml, el(0x18538067, info(), tracks,
      el(0x1f43b675, ...cluster(0, block(1, 0), block(2, 0), block(3, 7), block(2, 400), block(2, 100))),
      el(0x1f43b675, ...cluster(1000, group(2, -50), block(1, 0), block(2, 900))))]
    expect(await read(...file)).toEqual([[0, 0.1, 0.4, 0.95, 1.9]])
  })

  it('reads a live recording, whose segment and clusters have no size, and any time scale', async () => {
    const file = [ebml, unsized(0x18538067, info(500_000), tracks,
      unsized(0x1f43b675, ...cluster(0, block(2, 0), block(2, 200))),
      unsized(0x1f43b675, ...cluster(2000, block(2, 0))))]
    expect(await read(...file)).toEqual([[0, 0.1, 1]])
  })

  it('counts from the first picture or the first sound', async () => {
    const file = (...blocks: number[][]) => [ebml, el(0x18538067, info(), tracks, el(0x1f43b675, ...cluster(1500, ...blocks)))]
    expect(await read(...file(block(1, 0), block(2, 700), block(2, 800)))).toEqual([[0.7, 0.8]])
    expect(await read(...file(block(2, 700), block(2, 800), block(1, 750)))).toEqual([[0, 0.1]])
  })

  it('tells when the last piece of sound begins (#1552)', async () => {
    const lastSound = async (...blocks: number[][]) => (await readPictureTimes(bytesSource(Uint8Array.from(
      [ebml, el(0x18538067, info(), tracks, el(0x1f43b675, ...cluster(1500, ...blocks)))].flat()))))!.map((times) => times.lastSound?.toFixed(3))
    expect(await lastSound(block(1, 100), block(2, 100), block(1, 900), block(1, 880), block(2, 2000))).toEqual(['0.800'])
    expect(await lastSound(block(2, 100), block(2, 200))).toEqual([undefined])
  })

  it('reads a file that is longer than what it reads at a time', async () => {
    const long = (time: number) => el(0xa3, [0x82, ...signed(time, 2), 0x80], Array.from({ length: 700_000 }, () => 0x17))
    const file = [ebml, el(0x18538067, info(), tracks, el(0x1f43b675, ...cluster(0, ...Array.from({ length: 9 }, (_, k) => long(k * 100)))))]
    expect(await read(...file)).toEqual([[0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]])
  })

  it('reads a recorded file', async () => {
    const [{ shown: times, hidden }] = (await readPictureTimes(bytesSource(
      Uint8Array.from(atob(cuelessClustersBase64.replace(/\s+/g, '')), (char) => char.charCodeAt(0)))))!
    expect(times).toHaveLength(180)
    expect(hidden).toEqual([])
    for (const [index, time] of times.entries()) expect(Math.abs(time - index / 30)).toBeLessThan(0.001)
  })

  it('tells the pictures of a VP8 file that are never shown from the others (#1509)', async () => {
    const file = (codec: string, ...blocks: number[][]) =>
      [ebml, el(0x18538067, info(), el(0x1654ae6b, track(1, 2), track(2, 1, codec)), el(0x1f43b675, ...cluster(0, ...blocks)))]
    // The other bits of that byte say other things: 0 is a key frame's, and the last one is the size's.
    const blocks = [block(1, 0, 0), block(2, 0), block(2, 100, 0x31), block(2, 133, 0x01), group(2, 166, 0xe7), block(2, 400, 0xff)]
    expect(await readAll(...file('V_VP8', ...blocks))).toEqual([{ shown: [0, 0.1, 0.4], hidden: [0.133, 0.166] }])
    // What a picture of another kind begins with says something else, and an empty one nothing.
    expect(await readAll(...file('V_VP9', ...blocks))).toEqual([{ shown: [0, 0.1, 0.133, 0.166, 0.4], hidden: [] }])
    const empty = el(0xa3, [0x82, ...signed(500, 2), 0x80])
    expect(await readAll(...file('V_VP8', block(2, 0), empty))).toEqual([{ shown: [0, 0.5], hidden: [] }])
    expect(await readAll(...file('V_VP8', block(2, 0, 1)))).toBeNull()
  })

  it('gives nothing for a file without pictures, a malformed one, and one that it does not read', async () => {
    expect(await read(ebml, el(0x18538067, info(), tracks, el(0x1f43b675, ...cluster(0, block(1, 0)))))).toBeNull()
    expect(await read(ebml, el(0x18538067, info(), tracks), [0, 0, 0, 0])).toBeNull()
    expect(await read(ascii('OggS and more of it'))).toBeNull()
    expect(await read([1, 2])).toBeNull()
  })
})

describe('readUrlPictureTimes (#1515)', () => {
  const file = Uint8Array.from(atob(cuelessClustersBase64.replace(/\s+/g, '')), (char) => char.charCodeAt(0))
  afterEach(() => void vi.unstubAllGlobals())

  it('fetches a stretch at a time, so that a long recording is not copied', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (_url: string, { headers }: { headers: { Range: string } }) => {
      asked.push(headers.Range)
      const [from, to] = /(\d+)-(\d+)/.exec(headers.Range)!.slice(1).map(Number)
      const part = file.slice(from, to + 1)
      return new Response(part, {
        status: 206,
        headers: { 'Content-Range': `bytes ${from}-${from + part.length - 1}/${file.length}` },
      })
    })
    expect((await readUrlPictureTimes('blob:a'))![0].shown).toHaveLength(180)
    expect(asked[0]).toBe('bytes=0-0')
    expect(asked.length).toBeGreaterThan(1)
  })

  it('reads the whole file where the browser gives that', async () => {
    vi.stubGlobal('fetch', async () => new Response(file, { status: 200 }))
    expect((await readUrlPictureTimes('blob:a'))![0].shown).toHaveLength(180)
  })

  it('gives nothing for a file that cannot be fetched', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }))
    expect(await readUrlPictureTimes('blob:a')).toBeNull()
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
    expect(await readUrlPictureTimes('blob:a')).toBeNull()
  })
})

describe('readPictureTimes of an MP4 (#1496)', () => {
  const box = (type: string, ...payload: number[][]): number[] => [...be(payload.flat().length + 8, 4), ...ascii(type), ...payload.flat()]
  const full = (type: string, flags: number, ...payload: number[][]) => box(type, be(flags, 4), ...payload)
  const table = (type: string, ...rows: number[][]) => full(type, 0, be(rows.length, 4), ...rows.map((row) => row.flatMap((value) => signed(value, 4))))
  const trak = (id: number, kind: string, timescale: number, options: { stts?: number[][]; ctts?: number[][]; elst?: number[][] }) =>
    box('trak',
      full('tkhd', 0, be(0, 8), be(id, 4)),
      ...(options.elst === undefined ? [] : [box('edts', table('elst', ...options.elst.map(([duration, begin]) => [duration, begin, 65536])))]),
      box('mdia',
        full('mdhd', 0, be(0, 8), be(timescale, 4), be(0, 8)),
        full('hdlr', 0, be(0, 4), ascii(kind)),
        box('minf', box('stbl', table('stts', ...(options.stts ?? [])), ...(options.ctts === undefined ? [] : [table('ctts', ...options.ctts)])))))
  const mvhd = full('mvhd', 0, be(0, 8), be(1000, 4))
  const ftyp = box('ftyp', ascii('isom'))
  const sound = (elst: number[][]) => trak(2, 'soun', 48_000, { stts: [[200, 1024]], elst })

  it('reads the sample table, with pictures that are stored out of order', async () => {
    const video = trak(1, 'vide', 1000, { stts: [[3, 100], [1, 400]], ctts: [[1, 100], [1, 200], [2, 0]], elst: [[700, 100]] })
    // Decoded at 0, 0.1, 0.2 and 0.3 s, and shown at 0.1, 0.3, 0.2 and 0.3.
    expect(await read(ftyp, box('mdat', be(0, 64)), box('moov', mvhd, video, sound([[4000, 1024]])))).toEqual([[0, 0.1, 0.2, 0.2]])
  })

  it('gives both readings of an edit list that starts inside the track', async () => {
    const video = trak(1, 'vide', 1000, { stts: [[6, 100]], elst: [[350, 250]] })
    // As the format says: 0.2 s of the track is on show at zero, and 0.3 s comes on at 0.05. As Firefox does: all of it.
    expect(await read(ftyp, box('moov', mvhd, video))).toEqual([[0, 0.05, 0.15, 0.25], [0, 0.1, 0.2, 0.3, 0.4, 0.5]])
  })

  it('gives both readings of an edit list that makes a track wait', async () => {
    const video = trak(1, 'vide', 10_000, { stts: [[3, 1000]], elst: [[500, -1], [300, 0]] })
    // 500 is in the movie's scale, of 1000 a second. Firefox takes it to be in the track's.
    expect(await read(ftyp, box('moov', mvhd, video, sound([[4000, 1024]])))).toEqual([[0.5, 0.6, 0.7], [0.05, 0.15, 0.25]])
  })

  it('tells when the last piece of sound begins, in both readings (#1552)', async () => {
    const lastSound = async (...bytes: number[][]) =>
      (await readPictureTimes(bytesSource(Uint8Array.from(bytes.flat()))))!.map((times) => times.lastSound?.toFixed(3))
    const video = trak(1, 'vide', 1000, { stts: [[60, 100]], elst: [[5750, 250]] })
    // 200 pieces of 1024, of which the first is skipped. Firefox shows the 0.25 s of pictures that are to be skipped too.
    expect(await lastSound(ftyp, box('moov', mvhd, video, sound([[4000, 1024]])))).toEqual(['4.224', '4.474'])
    expect(await lastSound(ftyp, box('moov', mvhd, video))).toEqual([undefined, undefined])
  })

  it('reads fragments, by what each of them says of its samples', async () => {
    const moov = box('moov', mvhd, trak(1, 'vide', 1000, {}), trak(2, 'soun', 48_000, {}),
      box('mvex', full('trex', 0, be(1, 4), be(1, 4), be(40, 4), be(0, 8))))
    const traf = (id: number, tfhd: number[], tfdt: number[][], ...truns: number[][]) =>
      box('moof', full('mfhd', 0, be(1, 4)), box('traf', full('tfhd', tfhd[0], be(id, 4), ...tfhd.slice(1).map((value) => be(value, 4))),
        ...tfdt.map((time) => full('tfdt', 0, time)), ...truns))
    expect(await read(ftyp, moov,
      // The track's own duration.
      traf(1, [0], [be(0, 4)], full('trun', 0x1, be(2, 4), be(0, 4))),
      traf(2, [0x8, 1024], [be(0, 4)], full('trun', 0, be(5, 4))),
      box('mdat', be(0, 40)),
      // The fragment's, on from where the last one ended.
      traf(1, [0x8, 100], [], full('trun', 0, be(2, 4))),
      // Each sample's own, with sizes and offsets.
      traf(1, [0], [be(1000, 4)], full('trun', 0xb00, be(2, 4), be(300, 4), be(9, 4), be(50, 4), be(1, 4), be(9, 4), signed(-20, 4))),
    )).toEqual([[0, 0.04, 0.08, 0.18, 1.05, 1.28]])
  })

  it('gives nothing without a video track, and for a table that is cut off', async () => {
    expect(await read(ftyp, box('moov', mvhd, sound([[4000, 1024]])))).toBeNull()
    expect(await read(ftyp, box('moov', mvhd, trak(1, 'vide', 1000, { stts: [[3, 100]] })).slice(0, -40))).toBeNull()
  })
})
