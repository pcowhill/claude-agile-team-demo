import { expect, test } from '@playwright/test'
import { withFakeMedia } from './fakeMedia'

/** Throwaway measurement for #1415: when each countdown number shows, and when each assertion of record-pause-countdown.spec.ts:75 returns. */
withFakeMedia(test, ['--auto-select-tab-capture-source-by-title=Browser Video Editor'])

test('countdown probe (#1415)', async ({ page, browserName }) => {
  await page.addInitScript(() => {
    const log: [number, string][] = []
    ;(window as unknown as { countdownLog: typeof log }).countdownLog = log
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="record-countdown"]')?.textContent ?? (document.querySelector('[data-testid="record-elapsed"]') ? 'take' : '-')
      if (log.at(-1)?.[1] !== text) log.push([Date.now(), text])
    }).observe(document, { subtree: true, childList: true, characterData: true })
  })
  await page.goto('./')
  await page.getByRole('button', { name: 'Record' }).click()
  await page.getByRole('menuitem', { name: 'Microphone' }).click()
  const marks: [number, string][] = [[Date.now(), 'clicked']]
  const mark = (name: string) => marks.push([Date.now(), name])
  const dialog = page.getByRole('dialog', { name: 'Recording voice-over' })
  await expect(dialog).toBeVisible()
  mark('dialog')
  const status = dialog.getByRole('status')
  await expect(status).toContainText('Starting in')
  mark('starting-in')
  await expect(status).toHaveAttribute('aria-live', 'assertive')
  mark('aria-live')
  const first = await page.getByTestId('record-countdown').textContent().catch(() => 'gone')
  mark(`first look ${first}`)
  await expect(page.getByTestId('record-elapsed')).toBeVisible({ timeout: 15_000 })
  const log = await page.evaluate(() => (window as unknown as { countdownLog: [number, string][] }).countdownLog)
  const three = log.find(([, text]) => text === '3')?.[0] ?? NaN
  const rel = (list: [number, string][]) => list.filter(([, text]) => text !== '-').map(([at, text]) => `${text}@${at - three}`).join(' ')
  console.log(`[${browserName}] countdown: page ${rel(log)} | test ${rel(marks)}`)
})
