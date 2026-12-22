import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { chooseFromFileMenu } from './fileMenu'
import { sineWav } from './sineWav'
import { rowMenu, rowMenuTrigger } from './timelineRowMenu'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectStep, importClip, startWalkthrough, undo } from './walkthrough'

/**
 * The rest of the Audio page's walkthroughs (#1307, batch 16): a sound
 * fitted to the video or the photos to it, a volume change, and a video's
 * sound extracted. They are the Clip, Sound, **Row ⋯** and **Library ⋯**
 * sequences, tested elsewhere, plus their own steps, so each runs here from
 * a set-up project to its last bubble. Fit photos starts from an empty one:
 * its opening is the first to point at Sample media's **Images**.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const list = (page: Page): Locator => page.getByRole('region', { name: 'Timeline List', exact: true })
const track = (name: string, position = 1) => `audio track ${name} at position ${position}`
const field = (page: Page, label: string): Locator => list(page).getByLabel(label, { exact: true })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

const importSound = (page: Page, name: string, seconds: number) =>
  page.getByTestId('clip-file-input').setInputFiles([{ name, mimeType: 'audio/wav', buffer: sineWav(seconds) }])

/** Imports a sound `seconds` long, and presses its Add. */
async function addSound(page: Page, name: string, seconds: number) {
  await importSound(page, name, seconds)
  await page.getByRole('button', { name: `Add ${name} to timeline`, exact: true }).click()
}

/** The 6 s clip on the timeline. */
async function addClip(page: Page) {
  await importClip(page)
  await page.getByRole('button', { name: `Add ${CLIP} to timeline`, exact: true }).click()
}

/** The step `id`, every one of `controls` in its outline and off the bubble. */
async function expectPointsAt(page: Page, id: string, controls: readonly Locator[]) {
  await expectStep(page, id)
  await expectAllShown(page, controls, id)
  await expectBubbleClear(page, id)
}

/** Passes the layout step to the Timeline List, behind the Timeline in a new browser. */
async function showList(page: Page) {
  await expectStep(page, 'show-panel:timeline')
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
}

/** `item` chosen in the ⋯ of the row `position`, the bubble pointing at each on the way. */
async function chooseInRow(page: Page, position: string, item: string) {
  const more = rowMenuTrigger(page, position)
  await expectPointsAt(page, 'open-row-menu', [more])
  await more.click()
  const choice = rowMenu(page, position).getByRole('menuitem', { name: item, exact: true })
  await expectPointsAt(page, 'choose-row-item', [choice])
  await choice.click()
}

async function expectFinish(page: Page, text: string) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
}

test.use({ storageState: FRESH_PROFILE })

test.describe('audio walkthroughs: fitting, volume changes and extracting (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test("End with video: a sound that stops first, a longer one asked for, then that one's ⋯", async ({ page }, testInfo) => {
    await addClip(page)
    await addSound(page, 'short.wav', 2)
    await startWalkthrough(page, 'audio/end-with-video', 'End with video')
    await expectPointsAt(page, 'needs-longer-sound', [page.getByRole('button', { name: 'Import clips', exact: true })])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-needs-longer-sound.png') })
    await importSound(page, 'long.wav', 12)
    const add = page.getByRole('button', { name: 'Add long.wav to timeline', exact: true })
    await expect(add).toBeVisible()
    await expectPointsAt(page, 'needs-longer-sound', [add])
    await add.click()
    await showList(page)
    await chooseInRow(page, track('long.wav', 2), 'End with video')
    await expectFinish(page, 'fades out before it')
    await expect(field(page, `Fade-out of ${track('long.wav', 2)} in seconds`)).toHaveValue('3')
  })

  test('Repeat to end of video: a sound that runs past it, its Out set, then its ⋯; Undo goes back', async ({ page }, testInfo) => {
    await addClip(page)
    await addSound(page, 'song.wav', 12)
    await startWalkthrough(page, 'audio/repeat-to-end-of-video', 'Repeat to end of video')
    await showList(page)
    const out = field(page, `Trim out point of ${track('song.wav')} in seconds`)
    await expectPointsAt(page, 'needs-shorter-sound', [out])
    await page.screenshot({ path: testInfo.outputPath('walkthrough-needs-shorter-sound.png') })
    await out.fill('2')
    await out.press('Enter')
    await chooseInRow(page, track('song.wav'), 'Repeat to end of video')
    await expectFinish(page, 'its last copy fades out')
    const rows = page.getByRole('list', { name: 'Audio tracks' }).getByRole('listitem')
    await expect(rows).toHaveCount(4)
    await undo(page)
    await expect(rows).toHaveCount(1)
    await expectStep(page, 'open-row-menu')
  })

  test("Fit photos to this track, from an empty project: a sample image, its Add, a sound, then the sound's ⋯", async ({ page }) => {
    await startWalkthrough(page, 'audio/fit-photos-to-this-track', 'Fit photos to this track')
    expect(await expectStep(page, 'enable-sample-media')).toContain('photos')
    await chooseFromFileMenu(page, 'Plugins…')
    const plugins = page.getByRole('dialog', { name: 'Plugins' })
    await plugins.getByRole('button', { name: 'Enable Sample media' }).click()
    await expectStep(page, 'close-plugins')
    await plugins.getByRole('button', { name: 'Close', exact: true }).click()
    await expectStep(page, 'add-clip')
    await page.getByRole('button', { name: 'Free media…', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Free media' })
    const images = dialog.getByRole('region', { name: 'Images' }).getByRole('button', { name: /^Add .* to the library$/ })
    await expect(images).toHaveCount(2)
    await expectPointsAt(page, 'add-clip', [images.nth(0), images.nth(1)])
    await images.first().click()
    await expectStep(page, 'close-free-media')
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    const add = page.getByRole('button', { name: /^Add .*\.png to timeline$/ })
    await expectPointsAt(page, 'add-photo-to-timeline', [add])
    await add.click()
    await expectStep(page, 'enable-sound-library')
    await addSound(page, 'song.wav', 12)
    await showList(page)
    await chooseInRow(page, track('song.wav'), 'Fit photos to this track')
    await expectFinish(page, 'the video ends with the sound')
    await expect(page.getByTestId('timeline-total')).toHaveText('0:12')
  })

  test('Volume change: + Effect ▾ on the row, its item, when and how long, then how loud', async ({ page }, testInfo) => {
    await addSound(page, 'song.wav', 12)
    await startWalkthrough(page, 'audio/volume-change', 'Volume change')
    await showList(page)
    const effect = field(page, `+ Effect on ${track('song.wav')}`)
    await expectPointsAt(page, 'open-track-effect-menu', [effect])
    await effect.click()
    const item = page.getByRole('menuitem', { name: 'Volume change', exact: true })
    await expectPointsAt(page, 'choose-volume-change', [item])
    await item.click()
    await expectPointsAt(
      page,
      'volume-change-time',
      ['start', 'length'].map((part) => field(page, `Volume change 1 ${part} of ${track('song.wav')} in seconds`)),
    )
    await page.screenshot({ path: testInfo.outputPath('walkthrough-volume-change.png') })
    await next(page)
    const level = field(page, `Volume change 1 level of ${track('song.wav')} (0 to 4)`)
    await expectPointsAt(page, 'volume-change-level', [level])
    await level.fill('0.2')
    await level.press('Enter')
    await next(page)
    await expectFinish(page, 'slides to that level')
  })

  test("Extract audio: a video's ⋯, its item, and the sound beside it in the library", async ({ page }) => {
    await importClip(page)
    await startWalkthrough(page, 'audio/extract-audio', 'Extract audio')
    const more = page.getByRole('button', { name: `More actions for ${CLIP}`, exact: true })
    await expectPointsAt(page, 'open-library-menu', [more])
    await more.click()
    const item = page.getByRole('menuitem', { name: 'Extract audio', exact: true })
    await expectPointsAt(page, 'choose-library-item', [item])
    await item.click()
    await expect(page.getByRole('button', { name: `Add ${CLIP} (audio) to timeline`, exact: true })).toBeVisible()
    await expectFinish(page, 'a clip of its own')
  })
})
