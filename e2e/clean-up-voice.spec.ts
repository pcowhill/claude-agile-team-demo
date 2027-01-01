import { readFile } from 'node:fs/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { chooseClipAction } from './clipMenu'
import { tapLevels, tapPreviewSound, tonesWav, tonesWebm } from './previewSound'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { expectNoHorizontalScroll, expectNoWrap, expectWithin } from './layout'
import { ADD_SLATE, ADD_TEXT, chooseFromAddMenu } from './timelineMenu'
import { showTimelineList } from './timelineListTab'
import { chooseRowAction } from './timelineRowMenu'

/**
 * Clean up voice (#1417, step 1 of the approved #1295): a sound passes
 * through a low cut and notches at the mains frequency, in the export and
 * in the preview (`src/lib/cleanUpVoice.ts`). The tests of the sound came
 * before the switch, so each saves its project, writes `cleanUpHz` into the
 * file as the switch stores it, and opens it again. The last tests are of
 * the switch itself (#1418): where it is drawn, in the row and the Inspector.
 *
 * Every measurement is of two tones played together, one at the mains
 * frequency and one at 1 kHz, standing for the hum and the voice. Each
 * tone's level is read by correlating the sound with that frequency, over
 * a whole number of its periods.
 */

const VOICE_HZ = 1000
/** Each tone's peak. The two together stay well clear of full scale. */
const AMPLITUDE = 0.25

/** A WAV and a WebM of the hum and the voice together. */
const humAndVoiceWav = (hum: number, seconds: number) => tonesWav([hum, VOICE_HZ], AMPLITUDE, seconds)
const humAndVoiceWebm = (page: Page, hum: number, durationMs: number) =>
  tonesWebm(page, [hum, VOICE_HZ], AMPLITUDE, durationMs)

/** The hum's and the voice's levels in dB of full scale. */
interface Levels {
  hum: number
  voice: number
}

/** The two tones' levels in a decoded file, over `seconds` from each of `starts`. */
async function levelsIn(page: Page, media: Buffer, hum: number, starts: number[], seconds: number): Promise<Levels[]> {
  return await page.evaluate(
    async ({ base64, frequencies, starts, seconds }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const context = new AudioContext()
      try {
        const buffer = await context.decodeAudioData(bytes.buffer)
        const samples = buffer.getChannelData(0)
        const rate = buffer.sampleRate
        return starts.map((start) => {
          const from = Math.round(start * rate)
          const count = Math.round(seconds * rate)
          if (from + count > samples.length) throw new Error(`the file ends at ${samples.length / rate} s`)
          const [hum, voice] = frequencies.map((frequency) => {
            let re = 0
            let im = 0
            for (let index = 0; index < count; index++) {
              const at = (2 * Math.PI * frequency * index) / rate
              re += samples[from + index] * Math.cos(at)
              im += samples[from + index] * Math.sin(at)
            }
            return 20 * Math.log10((2 * Math.hypot(re, im)) / count + 1e-9)
          })
          return { hum, voice }
        })
      } finally {
        await context.close()
      }
    },
    { base64: media.toString('base64'), frequencies: [hum, VOICE_HZ], starts, seconds },
  )
}

type StoredElement = { cleanUpHz?: number; remaps?: { id: string; kind: string; start: number; end: number; factor: number }[] }
type StoredTimeline = { entries: StoredElement[]; audioTracks: StoredElement[]; videoOverlays: StoredElement[] }

/** Saves the project with its media, lets `change` edit the stored timeline, and opens the result. */
async function reopenWith(page: Page, change: (timeline: StoredTimeline) => void) {
  await chooseFromFileMenu(page, 'Save As…')
  const modeDialog = page.getByRole('dialog', { name: 'Save project' })
  await modeDialog.getByRole('radio', { name: 'Embed media in the project file' }).check()
  const downloadPromise = page.waitForEvent('download')
  await modeDialog.getByRole('button', { name: 'Save…' }).click()
  const saved = await readFile((await (await downloadPromise).path())!)
  const document = JSON.parse(gunzipSync(saved).toString('utf8'))
  change(document.timeline)
  document.schemaVersion = 42
  // The name shows in the header once the project is open: what to wait for.
  document.timeline.title = 'Cleaned up'
  await page.getByTestId('project-file-input').setInputFiles([
    {
      name: 'cleaned.bvep',
      mimeType: 'application/gzip',
      buffer: gzipSync(Buffer.from(JSON.stringify(document), 'utf8')),
    },
  ])
  await expect(page).toHaveTitle(/Cleaned up/)
}

/** Forces the anchor-download save path, and gives the page the activation an AudioContext needs. */
async function openEditor(page: Page) {
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await page.goto('./')
  await page.getByRole('heading', { name: 'Browser Video Editor' }).click()
}

/** An open editor holding one slate of `seconds`. */
async function slateOf(page: Page, seconds: number) {
  await openEditor(page)
  await chooseFromAddMenu(page, ADD_SLATE)
  const duration = page.getByRole('spinbutton', { name: 'Duration of Color slate at position 1 in seconds' })
  await duration.fill(String(seconds))
  await duration.blur()
}

/** The slate with the hum and the voice under it, on an audio track that outlasts it. */
async function slateOverVoice(page: Page, hum: number, seconds: number) {
  await slateOf(page, seconds)
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'voice.wav', mimeType: 'audio/wav', buffer: humAndVoiceWav(hum, seconds + 1) }])
  await page.getByRole('button', { name: 'Add voice.wav to timeline' }).click()
}

/** The slate with a video overlay over it whose own sound is the hum and the voice. */
async function slateUnderTalk(page: Page, hum: number, seconds: number) {
  await slateOf(page, seconds)
  const buffer = await humAndVoiceWebm(page, hum, seconds * 1000)
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'talk.webm', mimeType: 'video/webm', buffer }])
  await chooseClipAction(page, 'talk.webm', 'Add as overlay')
}

async function exportAudio(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Project…' }).click()
  await page.getByRole('radio', { name: 'Audio only (WebM/Opus)' }).check()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  return await readFile((await (await downloadPromise).path())!)
}

const shown = ({ hum, voice }: Levels) => `hum ${hum.toFixed(1)} dB, voice ${voice.toFixed(1)} dB`

for (const mains of [50, 60]) {
  test(`an exported track cleaned up at ${mains} Hz loses its hum and keeps its voice (#1417)`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(90_000)
    await slateOverVoice(page, mains, 3)
    // Clear of the recorder's first and last moments and of the filters
    // settling, over whole periods of both mains frequencies.
    const [before] = await levelsIn(page, await exportAudio(page), mains, [1], 1)
    await reopenWith(page, ({ audioTracks }) => {
      audioTracks[0].cleanUpHz = mains
    })
    const [after] = await levelsIn(page, await exportAudio(page), mains, [1], 1)
    console.log(`[${browserName}] export, ${mains} Hz: before ${shown(before)}; cleaned up ${shown(after)}`)
    // The hum was really there to remove.
    expect(before.hum).toBeGreaterThan(-20)
    expect(before.hum - after.hum, 'how far the hum fell').toBeGreaterThanOrEqual(20)
    expect(Math.abs(after.voice - before.voice), 'how far the voice moved').toBeLessThan(1)
  })
}

test('a clip is cleaned up only while it plays, across a cut and a transition (#1417)', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  await openEditor(page)
  const webm = await humAndVoiceWebm(page, 50, 2500)
  await page.getByTestId('clip-file-input').setInputFiles([{ name: 'talk.webm', mimeType: 'video/webm', buffer: webm }])
  const add = page.getByRole('button', { name: 'Add talk.webm to timeline' })
  await add.click()
  await add.click()
  await add.click()
  await expect(page.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(3)
  // Three 2 s entries of the one clip: cleaned up, as recorded, cleaned up.
  // The first two meet in a cut, so one element plays both. The last two
  // meet in a 0.5 s crossfade, where one element hands over to another.
  await reopenWith(page, (timeline) => {
    const stored = timeline as StoredTimeline & {
      entries: { id: string; inPoint: number; outPoint: number }[]
      transitions: unknown[]
    }
    for (const entry of stored.entries) Object.assign(entry, { inPoint: 0.2, outPoint: 2.2 })
    stored.entries[0].cleanUpHz = 50
    stored.entries[2].cleanUpHz = 50
    stored.transitions = [
      { beforeId: stored.entries[1].id, afterId: stored.entries[2].id, type: 'crossfade', duration: 0.5 },
    ]
  })
  // The entries play over 0 to 2 s, 2 to 4 s and 3.5 to 5.5 s.
  const [first, second, third] = await levelsIn(page, await exportAudio(page), 50, [0.8, 2.6, 4.3], 0.8)
  console.log(`[${browserName}] cut and crossfade: ${[first, second, third].map(shown).join('; ')}`)
  expect(second.hum, 'the hum of the entry left as recorded').toBeGreaterThan(-20)
  expect(second.hum - first.hum, 'the first entry, cleaned up').toBeGreaterThanOrEqual(20)
  expect(second.hum - third.hum, 'the third entry, cleaned up').toBeGreaterThanOrEqual(20)
  for (const cleaned of [first, third]) {
    expect(Math.abs(cleaned.voice - second.voice), 'how far the voice moved').toBeLessThan(1.5)
  }
})

for (const [what, add, testId, lane] of [
  ['an audio track', slateOverVoice, 'preview-audio-0', 'audioTracks'],
  ['a video overlay', slateUnderTalk, 'preview-overlay-0', 'videoOverlays'],
  // Another element carries its sound in Firefox (#1549), from the start on.
  ['a video overlay with a speed segment', slateUnderTalk, 'preview-overlay-0', 'videoOverlays'],
] as const) {
  test(`the preview plays the same filters on ${what} (#1417, #1428)`, async ({ page, browserName }) => {
    test.setTimeout(60_000)
    await tapPreviewSound(page)
    await add(page, 50, 6)
    /** How far the hum stands above the voice in the last 0.7 s; null before there is a voice. */
    const humOverVoice = async () => {
      const levels = await tapLevels(page, [50, VOICE_HZ])
      return levels === null || levels[1] < -30 ? null : levels[0] - levels[1]
    }
    const play = page.getByRole('button', { name: 'Play preview' })
    const element = page.getByTestId(testId)
    const playing = () => element.evaluate((media: HTMLMediaElement) => !media.paused && media.currentTime > 0.2)

    // Not cleaned up, the sound never enters a graph.
    await play.click()
    await expect.poll(playing).toBe(true)
    expect(await humOverVoice()).toBeNull()
    await page.getByRole('button', { name: 'Pause preview' }).click()

    await reopenWith(page, (timeline) => {
      timeline[lane][0].cleanUpHz = 50
      if (what === 'a video overlay with a speed segment') {
        timeline[lane][0].remaps = [{ id: 'fast', kind: 'speed', start: 4, end: 5, factor: 2 }]
      }
    })
    await play.click()
    await expect.poll(playing).toBe(true)
    // The two tones are equally loud as recorded, so this is what the filters took.
    await expect
      .poll(async () => (await humOverVoice()) ?? 0, { message: 'the hum against the voice, in dB' })
      .toBeLessThanOrEqual(-20)
    console.log(`[${browserName}] preview, ${what}: the hum is ${(await humOverVoice())?.toFixed(1)} dB against the voice`)
  })
}

const TALK = 'interview-with-the-neighbour.webm'
const VOICE = 'voice-over-take-one.wav'

/**
 * A slate, the clip as an entry and as an overlay, the sound on a track, and
 * a text: a row of each kind that has the switch, among rows that do not.
 * The names are long enough to be cut short at 360 px.
 */
async function everyKindOfSound(page: Page) {
  await openEditor(page)
  await showTimelineList(page)
  const webm = await humAndVoiceWebm(page, 50, 1500)
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: TALK, mimeType: 'video/webm', buffer: webm },
    { name: VOICE, mimeType: 'audio/wav', buffer: humAndVoiceWav(50, 2) },
  ])
  await page.getByRole('button', { name: `Add ${TALK} to timeline`, exact: true }).click()
  await chooseClipAction(page, TALK, 'Add as overlay')
  await page.getByRole('button', { name: `Add ${VOICE} to timeline`, exact: true }).click()
  await chooseFromAddMenu(page, ADD_SLATE)
  await chooseFromAddMenu(page, ADD_TEXT)
}

/** The switch and its Mains choice for `who`, on one line each and inside `scope`, with nothing scrolling sideways. */
async function expectSwitchInside(page: Page, scope: Locator, who: string, what: string) {
  const box = scope.getByRole('checkbox', { name: `Clean up voice of ${who}`, exact: true })
  const mains = scope.getByRole('combobox', { name: `Mains frequency of ${who}`, exact: true })
  await expect(mains).toBeVisible()
  const label = box.locator('xpath=ancestor::label')
  const mainsLabel = mains.locator('xpath=ancestor::*[contains(@class, "timeline-labelled")]')
  await expectWithin(label, scope, { axis: 'x', what: `${what}: Clean up voice` })
  await expectWithin(mainsLabel, scope, { axis: 'x', what: `${what}: Mains` })
  await expectWithin(mains, mainsLabel, { what: `${what}: the choice in its label` })
  await expectNoWrap(label, `${what}: the label`)
  await expectNoHorizontalScroll(page, what)
}

for (const width of [1280, 360]) {
  test(`Clean up voice and its Mains stay inside their row and the Inspector at ${width}px (#1418)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await everyKindOfSound(page)
    const list = page.getByRole('region', { name: 'Timeline List', exact: true })
    await expect(list.getByRole('checkbox', { name: /^Clean up voice/ })).toHaveCount(3)
    const inspector = page.getByRole('region', { name: 'Inspector', exact: true })

    for (const [section, who] of [
      ['Sequence', `${TALK} at position 1`],
      ['Audio tracks', `audio track ${VOICE} at position 1`],
      ['Overlay layers', `overlay ${TALK} at position 1`],
    ]) {
      // At 360px the Inspector is a tab in front of the List.
      await showTimelineList(page)
      const row = list.getByRole('list', { name: section, exact: true }).locator(':scope > li').first()
      await row.getByRole('checkbox', { name: `Clean up voice of ${who}`, exact: true }).check()
      await expectSwitchInside(page, row, who, `${section} row at ${width}px`)
      await row.scrollIntoViewIfNeeded()
      await page.screenshot({ path: testInfo.outputPath(`${section.toLowerCase().replaceAll(' ', '-')}-row-${width}.png`) })

      await chooseRowAction(page, who, 'Properties')
      await expect(inspector).toBeVisible()
      await expectSwitchInside(page, inspector, who, `Inspector, ${section}, at ${width}px`)
      await inspector.getByRole('checkbox', { name: /^Clean up voice/ }).scrollIntoViewIfNeeded()
      await page.screenshot({ path: testInfo.outputPath(`${section.toLowerCase().replaceAll(' ', '-')}-inspector-${width}.png`) })
    }
  })
}

test.describe('with several selected (#1418)', () => {
  // The Timeline and the Inspector, both in the default arrangement.
  // A time zone of 50 Hz, whatever the machine's own.
  test.use({ storageState: FRESH_PROFILE, timezoneId: 'Europe/Berlin' })

  test('the Inspector cleans up a clip, a track and an overlay as one edit, and leaves a Mains already chosen', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await everyKindOfSound(page)
    await page.getByRole('tab', { name: 'Timeline', exact: true }).click()
    const timeline = page.getByRole('region', { name: 'Timeline', exact: true })
    const inspector = page.getByRole('region', { name: 'Inspector', exact: true })
    const block = (track: string) => timeline.locator(`ol[aria-label^="${track}"] > .tt-block`).first()

    // The track is cleaned up first, on its own, at 60 Hz.
    const track = `audio track ${VOICE} at position 1`
    await block('Audio track').click()
    await inspector.getByRole('checkbox', { name: `Clean up voice of ${track}` }).check()
    await inspector.getByRole('combobox', { name: `Mains frequency of ${track}` }).selectOption('60 Hz')

    await block('Video track').click()
    for (const other of ['Audio track', 'Overlays track']) await block(other).click({ modifiers: ['ControlOrMeta'] })
    await expect(inspector.getByRole('heading', { name: '3 elements' })).toBeVisible()
    const who = 'the 3 selected elements'
    const box = inspector.getByRole('checkbox', { name: `Clean up voice of ${who}` })
    const mains = inspector.getByRole('combobox', { name: `Mains frequency of ${who}` })
    // One of the three has it: neither ticked nor clear, and no Mains yet.
    await expect(box).toHaveJSProperty('indeterminate', true)
    await expect(mains).toHaveCount(0)

    // The other two start at Berlin's 50 Hz; the track keeps its 60.
    await box.click()
    await expect(box).toBeChecked()
    await expect(mains.locator('option:checked')).toHaveText('Mixed')
    await expectSwitchInside(page, inspector, who, 'the Inspector with 3 selected')
    await page.screenshot({ path: testInfo.outputPath('several-mixed.png') })

    await mains.selectOption('50 Hz')
    await expect(mains).toHaveValue('50')
    await expect(mains.locator('option')).toHaveText(['50 Hz', '60 Hz'])
    await box.uncheck()
    await expect(mains).toHaveCount(0)

    // Each was one edit: undone one at a time, back to the track's own 60 Hz.
    await inspector.getByRole('heading', { name: '3 elements' }).click()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(mains).toHaveValue('50')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(mains.locator('option:checked')).toHaveText('Mixed')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(box).toHaveJSProperty('indeterminate', true)
    await block('Audio track').click()
    await expect(inspector.getByRole('combobox', { name: `Mains frequency of ${track}` })).toHaveValue('60')
  })
})
