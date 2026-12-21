import manifest from './samples/manifest.json'

/**
 * The Sample media set (#1305): the manifest that `tools/samples/
 * generateSamples.ts` writes, joined to each file's URL. This module is
 * part of the plugin's lazy chunk, so enabling the plugin downloads the
 * manifest and the URLs, **never the samples**. Each file is a separate
 * static asset, fetched only when it is added.
 *
 * `?url&no-inline` keeps every file an asset: Vite would otherwise inline
 * a file under its 4 kB limit into the chunk as a data URL.
 */
const URLS = import.meta.glob<string>(['./samples/*.webm', './samples/*.png'], {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
})

export interface Sample {
  id: string
  /** What the dialog lists, and the library clip's name before its extension. */
  name: string
  /** A clip (**Clips**) or a still (**Images**). */
  kind: 'video' | 'image'
  /** A clip's length in seconds, as ffprobe measured the encoded file. Stills have none. */
  duration?: number
  /** Pixel size, as ffprobe measured it. */
  width: number
  height: number
  /** Whether a clip has a sound track (the countdown's tones). */
  hasAudio?: boolean
  /** An SPDX id; every file is `CC0-1.0`. */
  licence: string
  source: string
  /** The file's extension, which the added clip's name keeps: `webm` or `png`. */
  extension: string
  /** The file's URL. Nothing fetches it until Add. */
  url: string
}

/** Every sample with a file, in manifest order: the clips, then the stills. */
export const SAMPLES: readonly Sample[] = manifest.samples.flatMap((sample) => {
  const url = URLS[`./samples/${sample.file}`]
  if (url === undefined) return []
  const { file, ...rest } = sample
  return [{ ...rest, kind: sample.kind === 'image' ? 'image' : 'video', extension: file.slice(file.lastIndexOf('.') + 1), url }]
})

/** The file name an added sample is imported under: its name, with its file's extension. */
export const sampleFileName = (sample: Pick<Sample, 'name' | 'extension'>) => `${sample.name}.${sample.extension}`

/** The MIME type an added sample's file carries, which decides how the library probes it. */
export const sampleMimeType = (sample: Pick<Sample, 'kind'>) => (sample.kind === 'image' ? 'image/png' : 'video/webm')

/**
 * What a row says about its sample, after the name: a clip's length to the
 * second, with "with sound" when it has a sound track, and a still's
 * pixel size. "20 s, with sound", "1920 × 1080".
 */
export function sampleDetails(sample: Pick<Sample, 'kind' | 'duration' | 'width' | 'height' | 'hasAudio'>): string {
  if (sample.kind === 'image') return `${sample.width} × ${sample.height}`
  const seconds = `${Math.round(sample.duration ?? 0)} s`
  return sample.hasAudio === true ? `${seconds}, with sound` : seconds
}
