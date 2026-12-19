import { describe, expect, it } from 'vitest'
import { canDropOn, dropStart, mediaDropAction, sequenceDropIndex, sequenceDropTime } from './libraryDrop'
import type { LibraryClip } from './mediaLibrary'
import type { TrackBlock } from './trackLayout'

const clip = (id: string, kind: LibraryClip['kind'], duration = 10): LibraryClip => ({
  id,
  name: `${id}.${kind === 'audio' ? 'wav' : kind === 'image' ? 'png' : 'webm'}`,
  duration,
  kind,
  url: `blob:${id}`,
})

const block = (id: string, start: number, end: number): TrackBlock => ({ id, kind: 'video', name: id, start, end })

/** Three clips, 0–10, 10–20 and 20–30. */
const lane = [block('a', 0, 10), block('b', 10, 20), block('c', 20, 30)]

let ids = 0
const options = { stillDuration: 5, newId: () => `n${++ids}` }

describe('dropping library clips on the Timeline (#1144)', () => {
  it('the Video and Overlays tracks take pictures, the Audio track sound, and only when every clip fits', () => {
    expect(canDropOn('video', [clip('v', 'video'), clip('i', 'image')])).toBe(true)
    expect(canDropOn('overlays', [clip('v', 'video'), clip('i', 'image')])).toBe(true)
    expect(canDropOn('audio', [clip('m', 'audio')])).toBe(true)
    expect(canDropOn('video', [clip('m', 'audio')])).toBe(false)
    expect(canDropOn('video', [clip('v', 'video'), clip('m', 'audio')])).toBe(false)
    expect(canDropOn('audio', [clip('v', 'video')])).toBe(false)
    expect(canDropOn('text', [clip('v', 'video')])).toBe(false)
    expect(canDropOn('shapes', [clip('i', 'image')])).toBe(false)
    expect(canDropOn('video', [])).toBe(false)
  })

  it('on the Video track, the boundary nearest the drop: before every block whose middle is after it', () => {
    expect(sequenceDropIndex(lane, 0)).toBe(0)
    expect(sequenceDropIndex(lane, 4.9)).toBe(0)
    expect(sequenceDropIndex(lane, 5.1)).toBe(1)
    expect(sequenceDropIndex(lane, 16)).toBe(2)
    expect(sequenceDropIndex(lane, 99)).toBe(3)
    expect(sequenceDropIndex([], 4)).toBe(0)
    // The marker: the first block's start, or the end of the block before.
    expect([0, 1, 2, 3].map((at) => sequenceDropTime(lane, at))).toEqual([0, 10, 20, 30])
    expect(sequenceDropTime([], 0)).toBe(0)
  })

  it('on the other tracks, the drop time, never before 0, to the millisecond', () => {
    expect(dropStart(4.00049)).toBe(4)
    expect(dropStart(4.0006)).toBe(4.001)
    expect(dropStart(-2)).toBe(0)
    expect(dropStart(Number.NaN)).toBe(0)
  })

  it('makes one clips-added: entries at the index on the Video track, in the order given', () => {
    const action = mediaDropAction([clip('v', 'video'), clip('i', 'image')], { track: 'video', at: 2 }, options)
    expect(action?.type).toBe('clips-added')
    expect(action?.at).toBe(2)
    expect(action?.entries.map(({ clipId, duration }) => [clipId, duration])).toEqual([
      ['v', 10],
      ['i', 5],
    ])
    expect(action?.audioTracks).toEqual([])
    expect(action?.videoOverlays).toBeUndefined()
  })

  it('on the Overlays and Audio tracks, the first at the drop time and each after the one before', () => {
    const overlays = mediaDropAction([clip('v', 'video', 4), clip('i', 'image')], { track: 'overlays', start: 3 }, options)
    expect(overlays?.videoOverlays?.map(({ clipId, offset }) => [clipId, offset])).toEqual([
      ['v', 3],
      ['i', 7],
    ])
    expect(overlays?.entries).toEqual([])
    expect(overlays?.at).toBeUndefined()
    const tracks = mediaDropAction([clip('m1', 'audio', 2.5), clip('m2', 'audio')], { track: 'audio', start: 4 }, options)
    expect(tracks?.audioTracks.map(({ clipId, offset }) => [clipId, offset])).toEqual([
      ['m1', 4],
      ['m2', 6.5],
    ])
  })

  it('makes nothing where the track does not take the clips', () => {
    expect(mediaDropAction([clip('m', 'audio')], { track: 'video', at: 0 }, options)).toBeNull()
    expect(mediaDropAction([clip('v', 'video'), clip('m', 'audio')], { track: 'audio', start: 0 }, options)).toBeNull()
    expect(mediaDropAction([], { track: 'overlays', start: 0 }, options)).toBeNull()
  })
})
