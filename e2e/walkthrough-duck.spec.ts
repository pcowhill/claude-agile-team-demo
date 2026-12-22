import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectBubbleClear, expectStep, importClip, setUp, startWalkthrough, undo } from './walkthrough'

/**
 * The duck walkthroughs (#1307, batch 4): Audio › Duck others and The duck
 * level. Each opens with a clip (the Clip opening, tested in
 * `walkthrough.spec.ts`), then the new shared sequence **Sound**: a sound
 * on the timeline. Sound runs here from a project with no sound, through
 * the Sound library plugin from off, and goes backwards once (Undo of the
 * track). Each walkthrough also runs from a set-up project to its last
 * bubble. The duck steps work in the Timeline List, which a new browser
 * stacks behind the Timeline, so each run passes its tab's layout step.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const DUCK = ['audio/duck-others', 'Duck others'] as const
const LEVEL = ['audio/the-duck-level', 'The duck level'] as const
const SOUND = 'tone.ogg'

const list = (page: Page): Locator => page.getByRole('region', { name: 'Timeline List', exact: true })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
const duckBox = (page: Page, position: string) => list(page).getByRole('checkbox', { name: `Duck other audio while ${position} plays`, exact: true })

/** Whether the outline is around `control`: its centre inside the highlight, in one page read. */
async function expectOutlined(control: Locator, what: string) {
  await expect
    .poll(
      () =>
        control.evaluate((element) => {
          const box = element.getBoundingClientRect()
          const outline = document.querySelector('[data-testid="walkthrough-highlight"]')!.getBoundingClientRect()
          const x = box.left + box.width / 2
          const y = box.top + box.height / 2
          return outline.width > 0 && x > outline.left && x < outline.right && y > outline.top && y < outline.bottom
        }),
      { message: `the outline around ${what}` },
    )
    .toBe(true)
}

/** The layout step in front of the Timeline List's first step: its tab, behind the Timeline. */
async function showList(page: Page) {
  expect(await expectStep(page, 'show-panel:timeline')).toContain('Timeline List')
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
}

/** A set-up project: the clip on the timeline, and a sound of one's own on it too. */
async function setUpWithSound(page: Page) {
  await setUp(page)
  await page.getByTestId('clip-file-input').setInputFiles([
    { name: SOUND, mimeType: 'audio/ogg', buffer: await readFile(join('e2e', 'fixtures', SOUND)) },
  ])
  await page.getByRole('button', { name: `Add ${SOUND} to timeline` }).click()
}

test.use({ storageState: FRESH_PROFILE })

test.describe('duck walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Duck others, from an empty project: a clip, then Sound through the Sound library from off; Undo of the track goes back', async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000)
    const music = 'Still water'
    const position = `audio track ${music}.webm at position 1`
    await startWalkthrough(page, ...DUCK)
    // The Clip opening first. Importing one's own clip skips to its Add.
    await expectStep(page, 'enable-sample-media')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()

    // Sound: the Sound library is off in a new browser.
    const text = await expectStep(page, 'enable-sound-library')
    expect(text).toContain('Sound library')
    expect(text).toContain('Import clips')
    const fileButton = page.getByRole('button', { name: 'File', exact: true })
    await expectOutlined(fileButton, 'File ▾')
    await fileButton.click()
    await page.getByRole('menu', { name: 'File menu' }).getByRole('menuitem', { name: 'Plugins…', exact: true }).click()
    const enable = page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Enable Sound library' })
    await expectOutlined(enable, 'Enable Sound library')
    await expectBubbleClear(page, 'Enable Sound library')
    await enable.click()

    await expectStep(page, 'close-plugins-sound')
    await page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close', exact: true }).click()

    expect(await expectStep(page, 'add-sound')).toContain('Free media…')
    const freeMedia = page.getByRole('button', { name: 'Free media…' })
    await expectOutlined(freeMedia, 'Free media…')
    await freeMedia.click()
    const dialog = page.getByRole('dialog', { name: 'Free media' })
    // The outline is around the Music section, and the bubble keeps off it.
    const musicSection = dialog.getByRole('group', { name: 'Sound library' }).getByRole('region', { name: 'Music' })
    await expectOutlined(musicSection, "Sound library's Music")
    await expectBubbleClear(page, "Sound library's Music")
    await page.screenshot({ path: testInfo.outputPath('walkthrough-add-sound.png') })
    await musicSection.getByRole('button', { name: `Add ${music} to the library` }).click()
    await expect(dialog.getByRole('status')).toHaveText(`Added ${music} to the library.`)

    await expectStep(page, 'close-free-media-sound')
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()

    expect(await expectStep(page, 'add-sound-to-timeline')).toContain('Audio')
    const addSound = page.getByRole('button', { name: `Add ${music}.webm to timeline` })
    await expectOutlined(addSound, "the sound's Add")
    await addSound.click()

    await showList(page)
    expect(await expectStep(page, 'duck-on')).toContain('Duck others')
    await expectOutlined(duckBox(page, position), 'Duck others')
    await expectBubbleClear(page, 'Duck others')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-duck-on.png') })

    // Backwards: Undo of the track brings its Add back.
    await undo(page)
    await expectStep(page, 'add-sound-to-timeline')
    await addSound.click()
    await expectStep(page, 'duck-on')
    await duckBox(page, position).check()
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('every other sound drops')
  })

  test('Duck others, from a set-up project: a folded Audio section is unfolded first, and unticking goes back', async ({ page }) => {
    const position = `audio track ${SOUND} at position 1`
    await setUpWithSound(page)
    await startWalkthrough(page, ...DUCK)
    await showList(page)
    await expectStep(page, 'duck-on')

    // The Audio section folded hides the box: the bubble points at its ▸.
    await list(page).getByRole('button', { name: 'Collapse Audio section', exact: true }).click()
    await expect(duckBox(page, position)).toHaveCount(0)
    await expectStep(page, 'duck-on')
    const expand = list(page).getByRole('button', { name: 'Expand Audio section', exact: true })
    await expectOutlined(expand, 'Expand Audio section')
    await expand.click()
    await expectStep(page, 'duck-on')
    await expectBubbleClear(page, 'Duck others, unfolded')

    await duckBox(page, position).check()
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await duckBox(page, position).uncheck()
    await expectStep(page, 'duck-on')
    await duckBox(page, position).check()
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  })

  test('The duck level, from a set-up project: Duck others, then the level with Next', async ({ page }) => {
    const position = `audio track ${SOUND} at position 1`
    await setUpWithSound(page)
    await startWalkthrough(page, ...LEVEL)
    await showList(page)
    expect(await expectStep(page, 'duck-on')).toContain('duck level')
    await duckBox(page, position).check()

    expect(await expectStep(page, 'duck-level')).toContain('how far the other sound drops')
    const level = list(page).getByLabel(`Duck level of ${position} (0 to 1)`, { exact: true })
    await expectOutlined(level, 'the duck level')
    await expectBubbleClear(page, 'the duck level')
    await level.fill('0.5')
    await level.press('Enter')
    await expect(level).toHaveValue('0.5')
    await next(page)

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('drops to that level')
  })
})
