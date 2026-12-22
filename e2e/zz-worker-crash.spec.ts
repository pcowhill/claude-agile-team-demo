import { expect, test } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'
import { ADD_SLATE, chooseFromAddMenu } from './timelineMenu'

// Measurement only (#1390), never to merge.
const SOURCE = `let t = null
onmessage = (e) => {
  if (e.data === 'close') return close()
  clearTimeout(t)
}`

for (const lazy of [false, true]) {
  test(`exports of one frame, 60 GIFs, worker ${lazy ? 'only when hidden' : 'per export'}`, async ({ page }) => {
    test.setTimeout(240_000)
    let done = 0
    page.on('crash', () => console.log(`CRASHED export lazy=${lazy} after ${done}`))
    if (lazy) await page.addInitScript(() => Object.assign(globalThis, { __lazyTimer: true }))
    await page.goto('./')
    await chooseFromAddMenu(page, ADD_SLATE)
    await chooseFromFileMenu(page, 'Plugins…')
    await page.getByRole('button', { name: 'Enable GIF export' }).click()
    await expect(page.getByRole('button', { name: 'Disable GIF export' })).toBeVisible()
    await page.getByRole('dialog', { name: 'Plugins' }).getByRole('button', { name: 'Close' }).click()
    for (; done < 60; done++) {
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Export Project…' }).click()
      await page.getByRole('radio', { name: 'Animated GIF' }).check()
      await page.getByTestId('export-range-start').fill('2.09')
      await page.getByTestId('export-range-end').fill('2.11')
      await page.getByRole('button', { name: 'Export', exact: true }).click()
      await download
    }
    console.log(`MEASURED export lazy=${lazy} ${done} done`)
  })
}

for (const end of ['terminate, revoke', 'terminate', 'close'] as const) {
  for (const after of [0, 5, 20, 60, 200]) {
    test(`a worker made and ended by ${end} after ${after} ms, 200 times`, async ({ page }) => {
      test.setTimeout(120_000)
      page.on('crash', () => console.log(`CRASHED worker ${end} ${after}`))
      await page.goto('./')
      await page.evaluate(
        async ({ source, end, after }) => {
          for (let i = 0; i < 200; i++) {
            const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
            const worker = new Worker(url)
            await new Promise((resolve) => setTimeout(resolve, after))
            if (end === 'close') worker.postMessage('close')
            else worker.terminate()
            if (end === 'terminate, revoke') URL.revokeObjectURL(url)
          }
        },
        { source: SOURCE, end, after },
      )
      console.log(`MEASURED worker ${end} ${after} survived`)
    })
  }
}
