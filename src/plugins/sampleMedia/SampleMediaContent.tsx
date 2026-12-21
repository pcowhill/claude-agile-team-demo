import { useRef, useState } from 'react'
import type { LibraryHeaderContentProps } from '../../lib/libraryHeader'
import { sampleDetails, sampleFileName, sampleMimeType, SAMPLES } from './samples'
import type { Sample } from './samples'
import './SampleMediaContent.css'

interface SampleMediaContentProps extends LibraryHeaderContentProps {
  /** Injectable for tests. */
  samples?: readonly Sample[]
  /** Injectable for tests: jsdom has no network. */
  fetchSample?: (url: string) => Promise<Response>
}

/**
 * The Sample media sections in Media Library › **Free media…** (#1305):
 * **Clips** and **Images**. Each row has the sample's name, its length or
 * size, and Add. Add downloads that one file and hands it to the library's
 * import path, so the sample arrives as an ordinary clip or image. The
 * dialog stays open, so several can be added in a row.
 */
export function SampleMediaContent({
  onImportFiles,
  onStatus,
  samples = SAMPLES,
  fetchSample = (url) => fetch(url),
}: SampleMediaContentProps) {
  const [adding, setAdding] = useState<ReadonlySet<string>>(new Set())
  // The downloads in flight, read by `add` itself: the state above can lag
  // a fast second press by a render.
  const addingRef = useRef(new Set<string>())

  const add = async (sample: Sample) => {
    if (addingRef.current.has(sample.id)) return
    addingRef.current.add(sample.id)
    setAdding((current) => new Set(current).add(sample.id))
    onStatus(`Adding ${sample.name}…`)
    try {
      const response = await fetchSample(sample.url)
      if (!response.ok) throw new Error(`the server answered ${response.status}`)
      const bytes = await response.arrayBuffer()
      onImportFiles([new File([bytes], sampleFileName(sample), { type: sampleMimeType(sample) })])
      onStatus(`Added ${sample.name} to the library.`)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'the download failed'
      onStatus(`${sample.name} could not be downloaded: ${reason}.`)
    } finally {
      addingRef.current.delete(sample.id)
      setAdding((current) => {
        const next = new Set(current)
        next.delete(sample.id)
        return next
      })
    }
  }

  const row = (sample: Sample) => (
    <li key={sample.id} className="sample-media-row">
      <span className="sample-media-name">{sample.name}</span>
      <span className="sample-media-details">{sampleDetails(sample)}</span>
      {/* aria-disabled, not disabled: disabling the focused button would
          drop focus to the page while the sample downloads. `add` ignores a
          press while its download is in flight. */}
      <button
        type="button"
        aria-label={`Add ${sample.name} to the library`}
        aria-disabled={adding.has(sample.id) || undefined}
        onClick={() => void add(sample)}
      >
        Add
      </button>
    </li>
  )

  const clips = samples.filter((sample) => sample.kind === 'video')
  const images = samples.filter((sample) => sample.kind === 'image')

  return (
    <>
      <p className="sample-media-licence">
        Sample clips and images to try the editor with, free to use with no credit needed (CC0). Each downloads only
        when you add it.
      </p>
      {clips.length > 0 && (
        <section className="free-media-section" aria-label="Clips">
          <h4>Clips</h4>
          <ul>{clips.map(row)}</ul>
        </section>
      )}
      {images.length > 0 && (
        <section className="free-media-section" aria-label="Images">
          <h4>Images</h4>
          <ul>{images.map(row)}</ul>
        </section>
      )}
    </>
  )
}
