import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FRESH_PROFILE } from '../src/test/listLayout'
import { bubble, expectStep, importClip, inspector, POSITION, startWalkthrough, timeline } from './walkthrough'

test.use({ storageState: FRESH_PROFILE })

async function log(page: Page) {
  await page.evaluate(() => {
    const out: string[] = []
    ;(window as unknown as { __log: string[] }).__log = out
    const t0 = performance.now()
    const name = (e: EventTarget | null) =>
      e instanceof Element ? `${e.tagName.toLowerCase()}.${e.className}${e.tagName === 'BUTTON' ? `(${e.textContent})` : ''}` : String(e)
    const state = () => {
      const b = document.querySelector<HTMLElement>('[data-testid="walkthrough"]')
      const n = document.querySelector('.walkthrough-next')?.getBoundingClientRect()
      const i = document.querySelector('.inspector-identity')?.getBoundingClientRect()
      return `step=${b?.dataset.step} side=${b?.dataset.side} settling=${b?.dataset.settling !== undefined} next=${n ? [n.left, n.top, n.right, n.bottom].map((v) => v.toFixed(1)).join(',') : '-'} identity=${i ? [i.left, i.top, i.right, i.bottom].map((v) => v.toFixed(1)).join(',') : '-'} active=${name(document.activeElement)}`
    }
    for (const type of ['pointerdown', 'mousedown', 'focusin', 'focusout', 'change', 'pointerup', 'mouseup', 'click', 'keydown', 'dblclick'])
      window.addEventListener(type, (e) => {
        const m = e as MouseEvent
        out.push(`${(performance.now() - t0).toFixed(1)} ${type} on ${name(e.target)} at ${m.clientX},${m.clientY} ${state()}`)
      }, true)
    let last = ''
    const frame = () => {
      const now = state()
      if (now !== last) out.push(`${(performance.now() - t0).toFixed(1)}   frame ${now}`)
      last = now
      requestAnimationFrame(frame)
    }
    frame()
  })
}

for (const mode of ['as-is', 'wait-1s', 'unchanged-name', 'enter-first']) {
  test(`name then Next: ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('./')
    await importClip(page)
    await page.getByRole('button', { name: 'Add trim-clip.webm to timeline', exact: true }).click()
    const block = timeline(page).locator('.tt-block').first()
    await expect(block).toBeVisible()
    await startWalkthrough(page, 'inspector/the-name-and-content-fields', 'The Name and Content fields')
    await expectStep(page, 'inspect-element')
    await log(page)
    await block.dblclick()
    const name = inspector(page).getByRole('textbox', { name: `Name of ${POSITION}`, exact: true })
    await name.fill(mode === 'unchanged-name' ? 'trim-clip.webm' : 'Opening shot')
    if (mode === 'wait-1s') await page.waitForTimeout(1000)
    if (mode === 'enter-first') await name.press('Enter')
    await bubble(page).getByRole('button', { name: 'Next', exact: true }).click()
    await page.waitForTimeout(1500)
    const step = await bubble(page).getAttribute('data-step')
    const lines = await page.evaluate(() => (window as unknown as { __log: string[] }).__log)
    console.log(`MEASURE ${test.info().project.name} ${mode}: ends on ${step}\n${lines.map((l) => `  ML ${l}`).join('\n')}`)
  })
}
