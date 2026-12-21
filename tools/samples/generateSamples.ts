/**
 * Regenerates the Sample media plugin's files (#1305):
 *
 *   node tools/samples/generateSamples.ts
 *
 * Draws every clip and still in `scenes.ts`, frame by frame, and hands the
 * frames to FFmpeg: the clips as VP9 in WebM (the countdown with its tones
 * as Opus), which both browsers the app supports import, and the stills as
 * PNG. It measures each file with ffprobe and writes `manifest.json` beside
 * the files. FFmpeg and ffprobe must be on the PATH. Nothing here runs in
 * the app or in CI; the outputs are committed.
 *
 * The output is meant to repeat byte for byte: the drawing is arithmetic,
 * and FFmpeg is asked for bit-exact output on one thread with no metadata,
 * so a rerun that changes a file means a scene changed.
 */
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Raster } from './raster.ts'
import { CLIP_HEIGHT, CLIP_WIDTH, CLIPS, FPS, IMAGES } from './scenes.ts'
import type { SampleClip } from './scenes.ts'
import { wavBytes } from '../sounds/recipes.ts'

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../src/plugins/sampleMedia/samples')
const LICENCE = 'CC0-1.0'
const SOURCE = "Drawn by tools/samples/scenes.ts (the team's own work)"
const BITEXACT = ['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact']

/** Runs FFmpeg with `args`, writing each of `frames` to its standard input in turn. */
function ffmpeg(args: readonly string[], frames: Iterable<Uint8Array>): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
      stdio: ['pipe', 'inherit', 'inherit'],
    })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`))))
    const iterator = frames[Symbol.iterator]()
    const pump = () => {
      for (;;) {
        const next = iterator.next()
        if (next.done === true) {
          child.stdin.end()
          return
        }
        if (!child.stdin.write(next.value)) {
          child.stdin.once('drain', pump)
          return
        }
      }
    }
    pump()
  })
}

function* clipFrames(clip: SampleClip): Generator<Uint8Array> {
  const frame = new Raster(CLIP_WIDTH, CLIP_HEIGHT)
  const count = Math.round(clip.seconds * FPS)
  for (let index = 0; index < count; index++) {
    clip.draw(frame, index / FPS)
    yield frame.rgb()
  }
}

function probe(file: string): { duration: number; width: number; height: number } {
  const [width, height] = execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file,
  ])
    .toString()
    .trim()
    .split(',')
    .map(Number)
  const duration = Number.parseFloat(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString(),
  )
  return { duration: Number.isFinite(duration) ? Math.round(duration * 1000) / 1000 : 0, width, height }
}

const scratch = mkdtempSync(join(tmpdir(), 'samples-'))
try {
  const clips = []
  for (const clip of CLIPS) {
    const file = `${clip.id}.webm`
    const audioInput: string[] = []
    const audioOutput: string[] = ['-an']
    if (clip.audio !== undefined) {
      const wav = join(scratch, `${clip.id}.wav`)
      writeFileSync(wav, wavBytes(clip.audio()))
      audioInput.push('-i', wav)
      audioOutput.splice(0, 1, '-c:a', 'libopus', '-b:a', '64k', '-ac', '1')
    }
    await ffmpeg(
      [
        '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${CLIP_WIDTH}x${CLIP_HEIGHT}`, '-r', String(FPS), '-i', '-',
        ...audioInput,
        '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '0', '-crf', '38', '-deadline', 'good', '-cpu-used', '2',
        '-row-mt', '0', '-threads', '1', '-g', String(FPS * 2),
        ...audioOutput,
        ...BITEXACT,
        join(OUT_DIR, file),
      ],
      clipFrames(clip),
    )
    const { duration, width, height } = probe(join(OUT_DIR, file))
    clips.push({
      id: clip.id,
      name: clip.name,
      kind: 'video',
      file,
      duration,
      width,
      height,
      hasAudio: clip.audio !== undefined,
      licence: LICENCE,
      source: `${SOURCE}, clip "${clip.id}"`,
    })
  }
  const images = []
  for (const image of IMAGES) {
    const file = `${image.id}.png`
    const raster = image.render()
    await ffmpeg(
      [
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${raster.width}x${raster.height}`, '-i', '-',
        '-frames:v', '1', '-c:v', 'png', '-pred', 'mixed', '-compression_level', '9',
        ...BITEXACT,
        join(OUT_DIR, file),
      ],
      [new Uint8Array(raster.pixels.buffer)],
    )
    const { width, height } = probe(join(OUT_DIR, file))
    images.push({
      id: image.id,
      name: image.name,
      kind: 'image',
      file,
      width,
      height,
      licence: LICENCE,
      source: `${SOURCE}, image "${image.id}"`,
    })
  }
  const samples = [...clips, ...images]
  writeFileSync(join(OUT_DIR, 'manifest.json'), `${JSON.stringify({ samples }, null, 2)}\n`)
  let total = 0
  for (const sample of samples) {
    const bytes = statSync(join(OUT_DIR, sample.file)).size
    total += bytes
    console.log(`${sample.file}\t${'duration' in sample ? `${sample.duration} s\t` : ''}${sample.width}×${sample.height}\t${bytes} B`)
  }
  console.log(`total\t${total} B`)
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
