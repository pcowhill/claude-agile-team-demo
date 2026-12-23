import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, expectAllShown, expectBubbleClear, expectOutlined, expectStep, startWalkthrough } from './walkthrough'

/**
 * The audio track walkthroughs (#1307, batch 6): Audio › Audio tracks,
 * Volume and mute, Clean up voice (#1418), Match levels, and Fade-in and
 * fade-out. All are the
 * Sound sequence, tested in `walkthrough-duck.spec.ts`, plus their own
 * steps, so each runs here from a set-up project to its last bubble. That
 * project is one sound and no clip, which is all they need.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

/** About half a second long, so the fades and the trim below are shorter still. */
const SOUND = 'tone.ogg'
const POSITION = `audio track ${SOUND} at position 1`

const list = (page: Page): Locator => page.getByRole('region', { name: 'Timeline List', exact: true })
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

/** Starts the walkthrough, and passes the layout step to the Timeline List, behind the Timeline in a new browser. */
async function start(page: Page, hash: string, heading: string) {
  await startWalkthrough(page, `audio/${hash}`, heading)
  expect(await expectStep(page, 'show-panel:timeline')).toContain('Timeline List')
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
}

/** The settings step `id`: its bubble on the field `label`, and `others` it names showing too (#1375), a value typed, then Next. */
async function setField(page: Page, id: string, label: string, value: string, others: readonly string[] = []) {
  await expectStep(page, id)
  const field = list(page).getByLabel(label, { exact: true })
  await expectOutlined(field, label)
  await expectBubbleClear(page, label)
  await expectAllShown(page, [label, ...others].map((name) => list(page).getByLabel(name, { exact: true })), id)
  await field.fill(value)
  await field.press('Enter')
  await expect(field).toHaveValue(value)
  await next(page)
}

async function expectFinish(page: Page, text: string) {
  await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  await expect(bubble(page)).toContainText(text)
}

test.use({ storageState: FRESH_PROFILE })

test.describe('audio track walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await page.getByTestId('clip-file-input').setInputFiles([
      { name: SOUND, mimeType: 'audio/ogg', buffer: await readFile(join('e2e', 'fixtures', SOUND)) },
    ])
    await page.getByRole('button', { name: `Add ${SOUND} to timeline` }).click()
  })

  test('Audio tracks: Starts at, then In', async ({ page }) => {
    await start(page, 'audio-tracks', 'Audio tracks')
    await setField(page, 'track-start', `Start time of ${POSITION} in seconds`, '1')
    await setField(page, 'track-trim', `Trim in point of ${POSITION} in seconds`, '0.1', [
      `Trim out point of ${POSITION} in seconds`,
      `Trim ${POSITION} in the Trim window`,
    ])
    await expectFinish(page, 'plays from that second')
  })

  test('Volume and mute: Volume', async ({ page }) => {
    await start(page, 'volume-and-mute', 'Volume and mute')
    await setField(page, 'track-volume', `Volume of ${POSITION} (0 to 4)`, '0.5')
    await expectFinish(page, 'plays that loud')
  })

  test('Fade-in and fade-out: Fade in, then out', async ({ page }) => {
    await start(page, 'fade-in-and-fade-out', 'Fade-in and fade-out')
    await setField(page, 'track-fade-in', `Fade-in of ${POSITION} in seconds`, '0.2')
    await setField(page, 'track-fade-out', `Fade-out of ${POSITION} in seconds`, '0.1')
    await expectFinish(page, 'fades in and out')
  })

  test('Clean up voice: ticked, then Mains', async ({ page }) => {
    await start(page, 'clean-up-voice', 'Clean up voice')
    await expectStep(page, 'clean-up-on')
    const box = list(page).getByRole('checkbox', { name: `Clean up voice of ${POSITION}`, exact: true })
    await expectOutlined(box, 'Clean up voice')
    await expectBubbleClear(page, 'Clean up voice')
    await box.check()

    await expectStep(page, 'clean-up-mains')
    const mains = list(page).getByRole('combobox', { name: `Mains frequency of ${POSITION}`, exact: true })
    await expectOutlined(mains, 'Mains')
    await expectBubbleClear(page, 'Mains')
    await next(page)
    await expectFinish(page, 'low rumble and mains hum are gone')
  })

  test('Match levels: pressed, its report read; dismissing the report afterwards goes back to nothing', async ({ page }, testInfo) => {
    await start(page, 'match-levels', 'Match levels')
    await expectStep(page, 'press-match-levels')
    const button = list(page).getByRole('button', { name: 'Match levels', exact: true })
    await expectOutlined(button, 'Match levels')
    await expectBubbleClear(page, 'Match levels')
    await button.click()

    await expectStep(page, 'match-report')
    const report = list(page).getByRole('status', { name: 'Match levels report' })
    await expect(report).toContainText('1 of 1 element')
    await expectOutlined(report, 'the report')
    await expectBubbleClear(page, 'the report')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-match-report.png') })
    await next(page)
    await expectFinish(page, 'the same loudness')
    await report.getByRole('button', { name: 'Dismiss the Match levels report' }).click()
    await expect(report).toHaveCount(0)
    await expectFinish(page, 'the same loudness')
  })
})
