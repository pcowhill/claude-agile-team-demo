import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, CLIP, expectAllShown, expectBubbleClear, expectOutlined, expectStep, importClip, setUp, startWalkthrough, timeline, undo } from './walkthrough'

/**
 * The transitions and fades walkthroughs (#1307, batch 2): Editing video ›
 * Transitions and Fade in from black and fade out to black. Each runs here
 * from a set-up project to its last bubble. The new shared sequence, **Two
 * clips**, also runs from an empty project and goes backwards once. Both
 * walkthroughs work in the Timeline List, which a new browser stacks behind
 * the Timeline, so each run passes its tab's layout step too.
 *
 * As in `walkthrough.spec.ts`, every action is the test's own, as a user's
 * would be: the walkthrough only points.
 */

const TRANSITIONS = ['editing-video/transitions-crossfade-slides-wipes-pushes-fades-irises-and-cross-zoom', 'Transitions: crossfade, slides, wipes, pushes, fades, irises and cross-zoom'] as const
const FADES = ['editing-video/fade-in-from-black-and-fade-out-to-black', 'Fade in from black and fade out to black'] as const
const BOUNDARY = 'between position 1 and 2'

const list = (page: Page): Locator => page.getByRole('region', { name: 'Timeline List', exact: true })
/** The Timeline List's Sequence rows, one per entry. */
const sequenceRows = (page: Page): Locator => list(page).getByRole('list', { name: 'Sequence', exact: true }).locator('> li')
const next = (page: Page) => bubble(page).getByRole('button', { name: 'Next', exact: true }).click()

/** The layout step in front of the Timeline List's first step: its tab, behind the Timeline. */
async function showList(page: Page) {
  expect(await expectStep(page, 'show-panel:timeline')).toContain('Timeline List')
  await page.getByRole('tab', { name: 'Timeline List', exact: true }).click()
}

/**
 * Folds with `Collapse <what>`, which hides `field`, and checks the bubble
 * still shows `step`, now around `Expand <what>` (#1344); then unfolds, and
 * checks the outline is back around `field`.
 */
async function foldAndUnfold(page: Page, step: string, what: string, field: Locator) {
  await list(page).getByRole('button', { name: `Collapse ${what}`, exact: true }).click()
  await expect(field).toHaveCount(0)
  await expectStep(page, step)
  const expand = list(page).getByRole('button', { name: `Expand ${what}`, exact: true })
  await expectOutlined(expand, `Expand ${what}`)
  await expectBubbleClear(page, `Expand ${what}`)
  await expand.click()
  await expectStep(page, step)
  await expectOutlined(field, step)
}

/** The Two clips step: the bubble on the clip's Add, pressed a second time. */
async function addSecondClip(page: Page) {
  expect(await expectStep(page, 'add-second-clip')).toContain('Add')
  await expectBubbleClear(page, 'the clip\'s Add')
  await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
  await expect(timeline(page).locator('.tt-block')).toHaveCount(2)
}

test.use({ storageState: FRESH_PROFILE })

test.describe('transitions and fades walkthroughs (#1307)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
  })

  test('Transitions, from an empty project: a clip, a second clip, + Transition, its type and duration', async ({
    page,
  }, testInfo) => {
    await startWalkthrough(page, ...TRANSITIONS)
    await expectStep(page, 'enable-sample-media')
    await importClip(page)
    await expectStep(page, 'add-to-timeline')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await addSecondClip(page)

    await showList(page)
    await expectStep(page, 'add-transition')
    await expectBubbleClear(page, '+ Transition')
    await list(page).getByRole('button', { name: `Add transition ${BOUNDARY}`, exact: true }).click()

    expect(await expectStep(page, 'transition-type')).toContain('Crossfade')
    await expectBubbleClear(page, 'the type menu')
    await page.screenshot({ path: testInfo.outputPath('walkthrough-transition-type.png') })
    const type = list(page).getByLabel(`Transition type ${BOUNDARY}`)
    await type.selectOption({ label: 'Wipe from left' })
    await next(page)
    await expectStep(page, 'transition-duration')
    await expectBubbleClear(page, 'the duration field')
    await next(page)

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('Done: the first clip now blends into the second')
    await expect(type).toHaveValue('wipe-from-left')
  })

  test('Transitions, from a set-up project, going backwards: Undo of the second clip, then of the transition', async ({
    page,
  }) => {
    await setUp(page)
    await startWalkthrough(page, ...TRANSITIONS)
    await addSecondClip(page)
    await showList(page)
    await expectStep(page, 'add-transition')

    // The second clip taken away again: Two clips' step comes back.
    await undo(page)
    await expect(sequenceRows(page)).toHaveCount(1)
    await expectStep(page, 'add-second-clip')
    await page.getByRole('button', { name: `Add ${CLIP} to timeline` }).click()
    await expectStep(page, 'add-transition')

    await list(page).getByRole('button', { name: `Add transition ${BOUNDARY}`, exact: true }).click()
    await expectStep(page, 'transition-type')
    // Undo of the transition: back to + Transition.
    await undo(page)
    await expectStep(page, 'add-transition')
    await list(page).getByRole('button', { name: `Add transition ${BOUNDARY}`, exact: true }).click()
    await expectStep(page, 'transition-type')
    // The Sequence section or the row folded away: the bubble points at its ▸.
    await foldAndUnfold(page, 'transition-type', 'Sequence section', list(page).getByLabel(`Transition type ${BOUNDARY}`))
    await next(page)
    await expectStep(page, 'transition-duration')
    await foldAndUnfold(page, 'transition-duration', `${CLIP} at position 1`, list(page).getByLabel(`Transition duration ${BOUNDARY} in seconds`))
    await next(page)
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  })

  test('Fades, from a set-up project: + Fade in from black, its length, + Fade out to black, its length; ✕ goes back', async ({
    page,
  }) => {
    await setUp(page)
    await startWalkthrough(page, ...FADES)
    await showList(page)

    expect(await expectStep(page, 'add-fade-in')).toContain('Fade in from black')
    // The Sequence folded away hides the button: the bubble points at the
    // section's ▸ instead, and back at the button once it is unfolded.
    await list(page).getByRole('button', { name: 'Collapse Sequence section', exact: true }).click()
    await expect(list(page).getByRole('button', { name: '+ Fade in from black', exact: true })).toHaveCount(0)
    await expectStep(page, 'add-fade-in')
    await expectOutlined(list(page).getByRole('button', { name: 'Expand Sequence section', exact: true }), 'Expand Sequence section')
    await list(page).getByRole('button', { name: 'Expand Sequence section', exact: true }).click()
    await expectStep(page, 'add-fade-in')
    await expectBubbleClear(page, '+ Fade in from black')
    await list(page).getByRole('button', { name: '+ Fade in from black', exact: true }).click()
    expect(await expectStep(page, 'fade-in-length')).toContain('With sound')
    await expectBubbleClear(page, 'the fade-in\'s length')
    const inLength = list(page).getByLabel('Fade in from black duration in seconds')
    await foldAndUnfold(page, 'fade-in-length', 'Sequence section', inLength)
    await expectAllShown(page, [inLength, list(page).getByLabel('Fade in from black with sound', { exact: true })], 'fade-in-length')
    await inLength.fill('2')
    await inLength.press('Enter')
    await expect(inLength).toHaveValue('2')
    await next(page)

    expect(await expectStep(page, 'add-fade-out')).toContain('Fade out to black')
    await expectBubbleClear(page, '+ Fade out to black')
    await list(page).getByRole('button', { name: '+ Fade out to black', exact: true }).click()
    await expectStep(page, 'fade-out-length')
    await expectBubbleClear(page, 'the fade-out\'s length')
    await expectAllShown(
      page,
      ['duration in seconds', 'with sound'].map((field) => list(page).getByLabel(`Fade out to black ${field}`, { exact: true })),
      'fade-out-length',
    )
    await list(page).getByRole('checkbox', { name: 'Fade out to black with sound', exact: true }).check()
    await next(page)

    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
    await expect(bubble(page)).toContainText('Done: your video fades in from black and out to black')

    // The fade-in's ✕: its + Fade in from black comes back.
    await list(page).getByRole('button', { name: 'Remove fade in from black', exact: true }).click()
    await expectStep(page, 'add-fade-in')
    await list(page).getByRole('button', { name: '+ Fade in from black', exact: true }).click()
    await expect(bubble(page)).toHaveAttribute('data-step', 'finish')
  })
})
