import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { holdSeeks, recordedFor } from './holdSeeks'
import { heardIn, tonesWav, tonesWebm } from './previewSound'
import { chooseEffect } from './timelineRowMenu'

/**
 * What is heard of a track and an overlay in an export that waits for its
 * next clip (#1543). The picture stands still in such a wait, and they must
 * neither be heard twice for it nor from past their Out points.
 *
 * Each of them has tones of its own, so all are read from one file. The music
 * and the overlay go up a tone every quarter of a second, so a tone says
 * which part of them is playing.
 */

const STEP = 0.25
const STEPS = 24
const MUSIC = Array.from({ length: STEPS }, (_, index) => 400 + 150 * index)
const OVERLAY = Array.from({ length: STEPS }, (_, index) => 6000 + 200 * index)
/** The one tone of the track that is trimmed. */
const VOICE = 4600
/** The clips' own sound, which nothing here asks about. */
const CLIPS = 5300

/** A WAV that plays `tones` one after another, STEP seconds each. */
function steppedWav(tones: readonly number[]): Buffer {
  const parts = tones.map((hz) => tonesWav([hz], 0.2, STEP))
  const sound = Buffer.concat(parts.map((part) => part.subarray(44)))
  const header = Buffer.from(parts[0].subarray(0, 44))
  header.writeUInt32LE(36 + sound.length, 4)
  header.writeUInt32LE(sound.length, 40)
  return Buffer.concat([header, sound])
}

/** A video whose sound is the same steps. */
async function steppedWebm(page: Page, tones: readonly number[]): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ tones, step }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const ctx = canvas.getContext('2d')!
      const stream = canvas.captureStream(30)
      const audio = new AudioContext()
      if (audio.state === 'suspended') await audio.resume()
      const destination = audio.createMediaStreamDestination()
      const gain = audio.createGain()
      gain.gain.value = 0.2
      gain.connect(destination)
      const oscillator = audio.createOscillator()
      oscillator.connect(gain)
      stream.addTrack(destination.stream.getAudioTracks()[0])
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' })
      const chunks: Blob[] = []
      recorder.ondataavailable = (event) => chunks.push(event.data)
      const stopped = new Promise((resolve) => (recorder.onstop = resolve))
      recorder.start()
      const from = audio.currentTime
      tones.forEach((hz, index) => oscillator.frequency.setValueAtTime(hz, from + index * step))
      oscillator.start(from)
      const start = performance.now()
      await new Promise<void>((resolve) => {
        const draw = () => {
          ctx.fillStyle = `hsl(${((performance.now() - start) / 5) % 360}, 70%, 50%)`
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          if (performance.now() - start > tones.length * step * 1000) resolve()
          else requestAnimationFrame(draw)
        }
        draw()
      })
      recorder.stop()
      await stopped
      await audio.close()
      const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer())
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      return btoa(binary)
    },
    { tones, step: STEP },
  )
  return Buffer.from(base64, 'base64')
}

/** The steps as they are heard one after another, silences and moments under 30 ms left out. */
const order = (heard: number[]) => {
  const runs: { step: number; windows: number }[] = []
  for (const step of heard) {
    if (runs.at(-1)?.step === step) runs.at(-1)!.windows++
    else runs.push({ step, windows: 1 })
  }
  return runs.filter(({ step, windows }) => step >= 0 && windows >= 3).map(({ step }) => step)
}

/** How long the step heard longest is on, in seconds. */
const longest = (heard: number[]) => Math.max(...Array.from({ length: STEPS }, (_, step) => heard.filter((at) => at === step).length)) * 0.01

const setField = async (page: Page, name: string, value: string) => {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await field.fill(value)
  await field.blur()
  await expect(field).toHaveValue(value)
}

const add = (page: Page, name: string) => page.getByRole('button', { name: `Add ${name} to timeline` }).click()

async function exportFile(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  return await readFile(await (await downloadPromise).path())
}

async function importFiles(page: Page) {
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: 'first.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [CLIPS], 0.1, 2200) },
    { name: 'second.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [CLIPS], 0.1, 3500) },
    { name: 'over.webm', mimeType: 'video/webm', buffer: await steppedWebm(page, OVERLAY) },
    { name: 'music.wav', mimeType: 'audio/wav', buffer: steppedWav(MUSIC) },
    { name: 'voice.wav', mimeType: 'audio/wav', buffer: tonesWav([VOICE], 0.2, 6) },
  ])
}

for (const [where, transition, segment] of [
  ['at a cut', false, false],
  ['after a transition', true, false],
  // In Firefox, that has the overlay's sound come through a twin (#700).
  ['at a cut, with a speed segment in the overlay', false, true],
] as const) {
  test(`while the next clip is waited for ${where}, no track or overlay is heard twice, or past its Out point (#1543)`, async ({ page }) => {
    test.setTimeout(120_000)
    await importFiles(page)
    await add(page, 'first.webm')
    await add(page, 'second.webm')
    await setField(page, 'Trim out point of first.webm at position 1 in seconds', '1.9')
    await setField(page, 'Trim in point of second.webm at position 2 in seconds', '1')
    if (transition) await page.getByRole('button', { name: 'Add transition between position 1 and 2' }).click()
    await add(page, 'music.wav')
    await add(page, 'voice.wav')
    await setField(page, 'Trim out point of audio track voice.wav at position 2 in seconds', '1.95')
    await chooseClipAction(page, 'over.webm', 'Add as overlay')
    if (segment) {
      // Past the end of the video, where it changes nothing else.
      const row = 'overlay over.webm at position 1'
      await chooseEffect(page, row, 'Speed segment')
      await setField(page, `Speed segment 1 factor of ${row}`, '2')
      await setField(page, `Speed segment 1 end of ${row} in seconds`, '5.5')
      await setField(page, `Speed segment 1 start of ${row} in seconds`, '5')
    }
    const total = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
    // The cut is at 1.9 s, and its clip is cued as the export begins (#1575).
    await holdSeeks(page, transition ? 1300 : 3000)
    const [music, voice, overlay] = await heardIn(page, await exportFile(page), [MUSIC, [VOICE], OVERLAY])
    // Some 0.7 s after the transition, and 1.2 s at the cut. Over 0.25 s the
    // tracks and overlays have to stand too.
    expect((await recordedFor(page)) - total, 'seconds that the next clip was waited for').toBeGreaterThan(0.3)
    for (const [name, heard] of [['the music', music], ['the overlay', overlay]] as const) {
      const steps = order(heard)
      // To 3.4 s of the sequence at least, and no step after a later one.
      expect(steps.at(-1), name).toBeGreaterThan(transition ? 9 : 12)
      expect(steps, name).toEqual([...steps].sort((a, b) => a - b))
      // A step that the wait falls in is heard in two parts, each up to 0.04 s longer to a window.
      expect(longest(heard), name).toBeLessThan(STEP + 0.1)
    }
    const spoken = voice.filter((at) => at === 0).length * 0.01
    // 1.95 s, up to 0.04 s for the windows, and up to 0.03 s by which a track
    // is stopped late (#1546). One that stopped only for being ahead would be
    // on to 2.15 s.
    expect(spoken).toBeGreaterThan(1.85)
    expect(spoken).toBeLessThan(2.05)
  })
}

test('at ordinary cuts with a speed segment in the video, no muted part is heard, and a clip starts with its sound cued (#1540)', async ({ page }) => {
  test.setTimeout(120_000)
  // How often a sound element is sought in the very moment in which it is
  // started: the seek then keeps it silent for longer than the cut takes.
  await page.addInitScript(() => {
    const counts = { late: 0 }
    Object.assign(window, { counts })
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    const { play } = HTMLMediaElement.prototype
    const sought = new WeakMap<HTMLMediaElement, number>()
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time,
      set(value: number) {
        sought.set(this, performance.now())
        time.set!.call(this, value)
      },
    })
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLAudioElement && this.played.length > 0 && performance.now() - (sought.get(this) ?? -Infinity) < 2) counts.late++
      return play.call(this)
    }
  })
  await importFiles(page)
  // Four parts that a clip was split in, the last of them muted, and two from elsewhere in it.
  const parts = [['0', '0.5'], ['0.5', '1'], ['1', '1.3'], ['1.3', '2.25'], ['3.5', '4.2'], ['2.75', '3.8']]
  for (const [index, [from, to]] of parts.entries()) {
    await add(page, 'over.webm')
    await setField(page, `Trim out point of over.webm at position ${index + 1} in seconds`, to)
    await setField(page, `Trim in point of over.webm at position ${index + 1} in seconds`, from)
  }
  await page.getByRole('checkbox', { name: 'Mute over.webm at position 4' }).check()
  // In Firefox, that has the clips' sound come through twins (#611).
  const row = 'over.webm at position 6'
  await chooseEffect(page, row, 'Speed segment')
  await setField(page, `Speed segment 1 factor of ${row}`, '2')
  await setField(page, `Speed segment 1 end of ${row} in seconds`, '0.9')
  await setField(page, `Speed segment 1 start of ${row} in seconds`, '0.6')
  const [heard] = await heardIn(page, await exportFile(page), [OVERLAY])
  // The muted part ends with step 8 and begins 0.2 s before step 6, as Firefox
  // could stop a clip's sound up to some 0.1 s late (#1546). The others are from 10 on.
  const steps = order(heard)
  expect([...new Set(steps)].slice(0, 5)).toEqual([0, 1, 2, 3, 4])
  expect(heard.filter((step) => step >= 6 && step <= 8)).toEqual([])
  expect(steps.at(-1)).toBeGreaterThan(13)
  // Of the two cuts to elsewhere, a busy machine can be late at one.
  const late = await page.evaluate(() => (window as unknown as { counts: { late: number } }).counts.late)
  expect(late).toBeLessThan(2)
})

/**
 * An overlay that an export has stopped while it waits for a clip goes on from
 * there, and without a seek: its picture stands for as long as one takes. In
 * Firefox one that had no sound left was ahead by as long as it had stood, and
 * was sought back (#1552). `sound-ends-first.webm` (`export-transitions.spec.ts`
 * says how it was made) has sound up to 1.01 s.
 *
 * Stopped with a seek, one whose own file is slow to seek was behind after the
 * wait, and was sought again and stood for that long. One without sound needs
 * no seek, since it is not in the audio graph (#1672).
 *
 * One that has sound left loses none of it, however slow its own file is to
 * seek. Stopped with a seek, it was behind after the wait and was sought again,
 * and 3.2 s of 5.3 were lost. `joins-sound-ends-first.webm` is made in
 * `export-every-join.spec.ts`, which has its tones. It is sought back once its
 * sound has ended (#1674).
 */
for (const { what, tones, file, lasts = 3.5, sound, slow = false, held = 3000 } of [
  { what: 'with sound to its end goes on after the wait for a clip without a seek', tones: [CLIPS] },
  { what: 'without sound goes on after the wait for a clip without a seek', tones: [] },
  { what: 'without sound, and which takes 3 s to seek, goes on after the wait for a clip without a seek', tones: [], slow: true },
  { what: 'without sound, and which takes 2.2 s to seek, goes on after the wait for a clip without a seek', tones: [], slow: true, held: 2200 },
  { what: 'PROBE over 3', file: 'sound-ends-first.webm', slow: true },
  { what: 'PROBE over 2.2', file: 'sound-ends-first.webm', slow: true, held: 2200 },
  { what: 'whose sound is over goes on after the wait for a clip without a seek', file: 'sound-ends-first.webm', sound: 1 },
  { what: 'whose sound ends later, and which is slow to seek, keeps its sound in the wait for a clip', file: 'joins-sound-ends-first.webm', lasts: 9.7, sound: 5.3, slow: true },
] as { what: string; tones?: number[]; file?: string; lasts?: number; sound?: number; slow?: boolean; held?: number }[]) {
  test(`an overlay ${what} (#1552)`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('./')
    await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: 'first.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [CLIPS], 0.1, 2200) },
      { name: 'second.webm', mimeType: 'video/webm', buffer: await tonesWebm(page, [CLIPS], 0.1, 5000) },
      {
        name: 'over.webm', mimeType: 'video/webm',
        buffer: file === undefined
          ? await tonesWebm(page, tones!, 0.1, 3500)
          : await readFile(join('e2e', 'fixtures', file)),
      },
    ])
    await add(page, 'first.webm')
    await add(page, 'second.webm')
    await setField(page, 'Trim out point of first.webm at position 1 in seconds', '1.9')
    await setField(page, 'Trim in point of second.webm at position 2 in seconds', '1')
    await chooseClipAction(page, 'over.webm', 'Add as overlay')
    const total = Number(await page.getByRole('slider', { name: 'Seek within sequence' }).getAttribute('max'))
    const seek = await page.evaluateHandle(() => Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!)
    await holdSeeks(page, held)
    // The clips are slow to seek, and the overlay only if it is to be.
    await seek.evaluate((seek, { lasts, slow }) => {
      const overlay = { stops: [] as number[], seeks: [] as string[] }
      Object.assign(window, { overlay })
      const proto = HTMLMediaElement.prototype
      const held = Object.getOwnPropertyDescriptor(proto, 'currentTime')!
      const { pause } = proto
      const isOverlay = (element: HTMLMediaElement) => !element.isConnected && Math.abs(element.duration - lasts) < 0.4
      Object.defineProperty(proto, 'currentTime', { ...held,
        set(value: number) {
          if (!isOverlay(this)) return held.set!.call(this, value)
          if (!this.paused) overlay.seeks.push(`from ${this.currentTime} to ${value}`)
          ;(slow ? held : seek).set!.call(this, value)
        },
      })
      proto.pause = function () {
        if (isOverlay(this) && !this.paused) overlay.stops.push(this.currentTime)
        pause.call(this)
      }
    }, { lasts, slow })
    const [tone] = await heardIn(page, await exportFile(page), [[440, 500, 900, 1300, 2600]])
    expect((await recordedFor(page)) - total, 'seconds that the next clip was waited for').toBeGreaterThan(held / 1000 - 1.9)
    const { stops, seeks } = await page.evaluate(() => (window as unknown as { overlay: { stops: number[]; seeks: string[] } }).overlay)
    console.log(`@@ ${what} stops ${stops.map((at) => at.toFixed(2))} seeks ${seeks.join('; ') || '-'}`)
    // It is as far ahead of the cut by then as it may be.
    expect(stops[0]).toBeGreaterThan(2)
    expect(stops[0]).toBeLessThan(2.3)
    if (!(slow && sound)) expect(seeks, 'seeks as it plays').toEqual([])
    if (sound === undefined) return
    // In one part or in two, each up to 0.04 s longer to a window.
    const heard = tone.filter((at) => at >= 0).length * 0.01
    expect(heard, 'seconds of its sound').toBeGreaterThan(sound - 0.05)
    expect(heard, 'seconds of its sound').toBeLessThan(sound + 0.12)
  })
}

/**
 * In Firefox an overlay without sound is not in the audio graph of an export
 * with cuts (#1672). In it, it skipped as much as its Pause had lasted unless
 * it was sought as it stopped, and played on at 1x in a speed segment.
 */
test('an overlay without sound goes through its Pause and its speed segment, and skips nothing (#1672)', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  const { played, seeks } = await page.evaluate(async (silent) => {
    const { exportTimeline } = (await import(
      /* @vite-ignore */ new URL('src/lib/exportVideo.ts', document.baseURI).href
    )) as typeof import('../src/lib/exportVideo')
    const urlOf = () =>
      URL.createObjectURL(new Blob([Uint8Array.from(atob(silent), (char) => char.charCodeAt(0))], { type: 'video/webm' }))
    const clip = (id: string, inPoint: number) => ({ id, clipId: 'c', name: id, url, kind: 'video', duration: 9.7, inPoint, outPoint: inPoint + 2, muted: true })
    const overlay = (id: string, remaps: object[]) => ({
      id, clipId: id, name: id, url: urlOf(), duration: 9.7, offset: 0, inPoint: 1, outPoint: 7,
      x: 0, y: 0, width: 0.3, height: 0.3, remaps,
    })
    const url = urlOf()
    const overlays = [
      overlay('with a Pause', [{ id: 'p', kind: 'pause', at: 1, hold: 0.9 }]),
      overlay('with a speed segment', [{ id: 's', kind: 'speed', start: 1, end: 3, factor: 2 }]),
    ]
    const at: Record<string, number[]> = {}
    const seeks: string[] = []
    const nameOf = (element: HTMLMediaElement) =>
      element instanceof HTMLVideoElement ? overlays.find((overlay) => overlay.url === element.src)?.id : undefined
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () {
      const name = nameOf(this)
      if (name !== undefined && !(name in at)) {
        at[name] = []
        const timer = setInterval(() => (this.src === '' ? clearInterval(timer) : at[name].push(this.currentTime)), 20)
      }
      return play.call(this)
    }
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time,
      set(this: HTMLMediaElement, to: number) {
        const name = nameOf(this)
        if (name !== undefined && !this.paused) seeks.push(`${name}: from ${this.currentTime} to ${to}`)
        time.set!.call(this, to)
      },
    })
    await exportTimeline({ entries: [clip('a', 0), clip('b', 4)], videoOverlays: overlays } as unknown as Parameters<typeof exportTimeline>[0])
    return {
      seeks,
      played: overlays.map(({ id }) => ({
        id, until: Math.max(...at[id]), step: Math.max(...at[id].slice(1).map((now, index) => now - at[id][index])),
      })),
    }
  }, (await readFile(join('e2e', 'fixtures', 'joins-silent.webm'))).toString('base64'))
  expect(seeks, 'seeks as it plays').toEqual([])
  // Of its file from 1 s on: 4 s less the Pause, and 2 s in one and 3 in the
  // other three. It may be a quarter of a second off.
  expect(played[0].until).toBeCloseTo(4.1, 0)
  expect(played[1].until).toBeCloseTo(6, 0)
  for (const { id, step } of played) expect(step, `the longest step of the one ${id}, in seconds`).toBeLessThan(0.4)
})

test('music plays on over cuts between clips that are quick to seek (#1543)', async ({ page }) => {
  test.setTimeout(120_000)
  // How long after a clip was stopped the music was, in milliseconds. It is
  // stopped with the last clip too, as the export ends.
  await page.addInitScript(() => {
    const stops: number[] = []
    Object.assign(window, { stops })
    const { pause } = HTMLMediaElement.prototype
    let clip = -Infinity
    HTMLMediaElement.prototype.pause = function () {
      if (this instanceof HTMLVideoElement && !this.paused) clip = performance.now()
      if (this instanceof HTMLAudioElement && !this.paused) stops.push(performance.now() - clip)
      pause.call(this)
    }
  })
  await importFiles(page)
  for (let position = 1; position <= 3; position++) {
    const name = position % 2 === 1 ? 'first.webm' : 'second.webm'
    await add(page, name)
    await setField(page, `Trim out point of ${name} at position ${position} in seconds`, '1.4')
    await setField(page, `Trim in point of ${name} at position ${position} in seconds`, '0.7')
  }
  await add(page, 'music.wav')
  const [music] = await heardIn(page, await exportFile(page), [MUSIC])
  const steps = music.slice(music.findIndex((step) => step >= 0), music.findLastIndex((step) => step >= 0) + 1)
  expect(steps.length).toBeGreaterThan(180)
  // No silence after which it goes on from where it was. After many more cuts
  // than these the music jumps back a step or more with a short silence, which
  // is another fault (#1562).
  const gaps = steps.flatMap((step, at) => {
    if (step >= 0 || steps[at - 1] < 0) return []
    const next = steps.slice(at).find((later) => later >= 0)!
    return next >= steps[at - 1] ? [`after ${steps[at - 1]}, then ${next}`] : []
  })
  const stops = await page.evaluate(() => (window as unknown as { stops: number[] }).stops)
  // On a busy machine a cut can take longer than the 0.25 s for which the
  // music plays on, and then it does stop.
  const waited = stops.slice(0, -1)
  expect(waited.filter((ms) => ms < 240)).toEqual([])
  expect(gaps.length, gaps.join('; ')).toBeLessThanOrEqual(waited.length)
})
