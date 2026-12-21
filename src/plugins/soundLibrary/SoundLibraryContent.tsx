import { useEffect, useRef, useState } from 'react'
import type { LibraryHeaderContentProps } from '../../lib/libraryHeader'
import { formatSoundLength, MUSIC_CATEGORY, SOUNDS, soundFileName } from './sounds'
import type { LibrarySound } from './sounds'
import './SoundLibraryContent.css'

interface SoundLibraryContentProps extends LibraryHeaderContentProps {
  /** Injectable for tests. */
  sounds?: readonly LibrarySound[]
  /** Injectable for tests: jsdom has no network. */
  fetchSound?: (url: string) => Promise<Response>
  /** Injectable for tests: jsdom's media elements cannot play. */
  createAudio?: () => HTMLAudioElement
}

/**
 * The Sound library's sections in Media Library › **Free media…** (#1304;
 * the set is #861's, the music beds #869's): **Sounds**, the effects grouped
 * by category, and **Music**, the beds with their moods. Each row has its
 * length, ▶ preview and Add. Add downloads that one file and hands it to the
 * library's import path. The dialog stays open, so several sounds can be
 * added in a row. ▶ streams the one file, and one preview plays at a time
 * across both sections: starting another stops the first, and closing the
 * dialog, which unmounts this, stops it.
 */
export function SoundLibraryContent({
  onImportFiles,
  onStatus,
  sounds = SOUNDS,
  fetchSound = (url) => fetch(url),
  createAudio = () => new Audio(),
}: SoundLibraryContentProps) {
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [adding, setAdding] = useState<ReadonlySet<string>>(new Set())
  const audioRef = useRef<HTMLAudioElement | null>(null)
  // The downloads in flight, read by `add` itself: the state above can lag
  // a fast second press by a render.
  const addingRef = useRef(new Set<string>())

  // Closing the dialog, or disabling the plugin while it is open, stops the
  // preview and lets the element drop the file.
  useEffect(
    () => () => {
      const audio = audioRef.current
      if (audio === null) return
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    },
    [],
  )

  const stopPreview = () => {
    audioRef.current?.pause()
    setPlayingId(null)
  }

  const togglePreview = (sound: LibrarySound) => {
    if (playingId === sound.id) {
      stopPreview()
      return
    }
    audioRef.current ??= createAudio()
    const audio = audioRef.current
    audio.pause()
    audio.onended = () => setPlayingId(null)
    audio.src = sound.url
    setPlayingId(sound.id)
    audio.play().catch(() => {
      // A refused play (or a file that would not load) ends the preview.
      setPlayingId((current) => (current === sound.id ? null : current))
    })
  }

  const add = async (sound: LibrarySound) => {
    if (addingRef.current.has(sound.id)) return
    addingRef.current.add(sound.id)
    setAdding((current) => new Set(current).add(sound.id))
    onStatus(`Adding ${sound.name}…`)
    try {
      const response = await fetchSound(sound.url)
      if (!response.ok) throw new Error(`the server answered ${response.status}`)
      const bytes = await response.arrayBuffer()
      onImportFiles([new File([bytes], soundFileName(sound), { type: 'audio/webm' })])
      onStatus(`Added ${sound.name} to the library.`)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'the download failed'
      onStatus(`${sound.name} could not be downloaded: ${reason}.`)
    } finally {
      addingRef.current.delete(sound.id)
      setAdding((current) => {
        const next = new Set(current)
        next.delete(sound.id)
        return next
      })
    }
  }

  const row = (sound: LibrarySound) => {
    const playing = playingId === sound.id
    return (
      <li key={sound.id} className={`sound-library-row${sound.mood === undefined ? '' : ' sound-library-row-music'}`}>
        <span className="sound-library-name">{sound.name}</span>
        {sound.mood !== undefined && <span className="sound-library-mood">{sound.mood}</span>}
        <span className="sound-library-length">{formatSoundLength(sound.duration)}</span>
        <button
          type="button"
          className="sound-library-play"
          aria-label={`${playing ? 'Stop' : 'Play'} ${sound.name}`}
          aria-pressed={playing}
          onClick={() => togglePreview(sound)}
        >
          {playing ? '■' : '▶'}
        </button>
        {/* aria-disabled, not disabled: disabling the focused button would
            drop focus to the page while the sound downloads. `add` ignores a
            press while its download is in flight. */}
        <button
          type="button"
          aria-label={`Add ${sound.name} to the library`}
          aria-disabled={adding.has(sound.id) || undefined}
          onClick={() => void add(sound)}
        >
          Add
        </button>
      </li>
    )
  }

  const effects = sounds.filter((sound) => sound.category !== MUSIC_CATEGORY)
  const music = sounds.filter((sound) => sound.category === MUSIC_CATEGORY)
  const categories = [...new Set(effects.map((sound) => sound.category))]

  return (
    <>
      <p className="sound-library-licence">
        Free to use in your videos, with no credit needed (CC0). A sound or a track downloads only when you play
        or add it.
      </p>
      {effects.length > 0 && (
        <section className="free-media-section" aria-label="Sounds">
          <h4>Sounds</h4>
          {categories.map((category) => (
            <div key={category} role="group" aria-label={category} className="sound-library-category">
              <h5>{category}</h5>
              <ul>{effects.filter((sound) => sound.category === category).map(row)}</ul>
            </div>
          ))}
        </section>
      )}
      {music.length > 0 && (
        <section className="free-media-section" aria-label="Music">
          <h4>Music</h4>
          <ul>{music.map(row)}</ul>
        </section>
      )}
    </>
  )
}
