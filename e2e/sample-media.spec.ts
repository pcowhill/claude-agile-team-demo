import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { chooseClipAction } from './clipMenu'
import { chooseFromFileMenu } from './fileMenu'

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

/**
 * The Sample media plugin (#1305): three clips and two stills, drawn by the
 * team in code (`tools/samples/`), as the **Clips** and **Images** sections
 * of the Media Library header's Free media… (#1304). Add imports one as an
 * ordinary library clip.
 *
 * Exercised through the real chain: the manager loads the lazy chunk, Add
 * downloads exactly one file through the dev server, the app's own import
 * path probes it, and Properties… (#804) reads it back as the user would.
 */

interface ManifestSample {
  id: string
  name: string
  kind: 'video' | 'image'
  file: string
  duration?: number
  width: number
  height: number
  hasAudio?: boolean
}

const MANIFEST = JSON.parse(
  readFileSync(new URL('../src/plugins/sampleMedia/samples/manifest.json', import.meta.url), 'utf8'),
) as { samples: ManifestSample[] }

/**
 * The set as #1305 lists it: each clip's length in seconds ("as listed,
 * within 0.5 s") and the frame sizes it names. The logo's size is the
 * generator's choice, so it is read from the manifest.
 */
const LISTED: Record<string, { kind: 'Video' | 'Image'; seconds?: number; size: string; sound?: boolean }> = {
  'Screen demo': { kind: 'Video', seconds: 20, size: '1280 × 720 px', sound: false },
  'Moving shapes': { kind: 'Video', seconds: 15, size: '1280 × 720 px', sound: false },
  Countdown: { kind: 'Video', seconds: 10, size: '1280 × 720 px', sound: true },
  Logo: { kind: 'Image', size: (() => {
    const logo = MANIFEST.samples.find((sample) => sample.id === 'logo')!
    return `${logo.width} × ${logo.height} px`
  })() },
  Backdrop: { kind: 'Image', size: '1920 × 1080 px' },
}

/**
 * A request for one of the plugin's files. The dev server also serves each
 * `?url` import as a tiny JavaScript module that only exports the file's
 * path; those are the plugin's code, not its samples, and do not exist in
 * the build, so they are not counted (as in `sound-library.spec.ts`).
 */
const isSampleFile = (request: import('@playwright/test').Request) =>
  request.resourceType() !== 'script' && /\/sampleMedia\/samples\/[^/?]+\.(webm|png)(\?|$)/.test(request.url())

async function enableSampleMedia(page: Page) {
  await chooseFromFileMenu(page, 'Plugins…')
  const dialog = page.getByRole('dialog', { name: 'Plugins' })
  await expect(dialog).toBeVisible()
  await page.getByRole('button', { name: 'Enable Sample media' }).click()
  // The toggle flips only once the chunk has loaded and activate ran.
  await expect(page.getByRole('button', { name: 'Disable Sample media' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
}

async function openFreeMedia(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Free media…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Free media' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** The value beside `label` in an open Properties… dialog. */
const property = (dialog: Locator, label: string): Locator =>
  dialog.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]')

test('Free media… lists the Clips and Images, and each file downloads only when its Add is pressed', async ({ page }) => {
  const fetched: string[] = []
  page.on('request', (request) => {
    if (isSampleFile(request)) fetched.push(request.url())
  })
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Free media…' })).toHaveCount(0)
  await enableSampleMedia(page)
  const dialog = await openFreeMedia(page)
  const source = dialog.getByRole('group', { name: 'Sample media' })
  await expect(source.getByRole('region')).toHaveText([/^Clips/, /^Images/])
  await expect(source.getByRole('region', { name: 'Clips' }).getByRole('listitem')).toHaveCount(3)
  await expect(source.getByRole('region', { name: 'Images' }).getByRole('listitem')).toHaveCount(2)
  // Enabling the plugin and opening the list fetched no sample.
  expect(fetched).toEqual([])

  // Each Add fetches its one file, and nothing else.
  for (const sample of MANIFEST.samples) {
    await dialog.getByRole('button', { name: `Add ${sample.name} to the library` }).click()
    await expect(dialog.getByRole('status')).toHaveText(`Added ${sample.name} to the library.`)
    expect(fetched.map((url) => new URL(url).pathname.split('/').pop())).toEqual(
      MANIFEST.samples.slice(0, MANIFEST.samples.indexOf(sample) + 1).map((added) => added.file),
    )
  }
  await expect(page.getByRole('list', { name: 'Imported clips' }).getByRole('listitem')).toHaveCount(MANIFEST.samples.length)
})

test('each sample, once added, is an ordinary clip of its kind, at its listed length and size', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./')
  await enableSampleMedia(page)
  const dialog = await openFreeMedia(page)
  for (const sample of MANIFEST.samples) {
    await dialog.getByRole('button', { name: `Add ${sample.name} to the library` }).click()
    await expect(dialog.getByRole('status')).toHaveText(`Added ${sample.name} to the library.`)
  }
  await dialog.getByRole('button', { name: 'Close' }).click()
  expect(Object.keys(LISTED)).toEqual(MANIFEST.samples.map((sample) => sample.name))

  for (const sample of MANIFEST.samples) {
    const listed = LISTED[sample.name]
    const fileName = `${sample.name}.${sample.kind === 'image' ? 'png' : 'webm'}`
    await chooseClipAction(page, fileName, 'Properties…')
    const properties = page.getByRole('dialog', { name: `Properties of ${fileName}` })
    await expect(properties).toBeVisible()
    await expect(property(properties, 'Kind'), fileName).toHaveText(listed.kind)
    await expect(property(properties, 'Dimensions'), fileName).toHaveText(listed.size)
    if (listed.seconds !== undefined) {
      // "0:20 (20.00 s)": the seconds in brackets are the probed length.
      const length = (await property(properties, 'Length').textContent()) ?? ''
      const seconds = Number(/\(([\d.]+) s\)/.exec(length)?.[1])
      expect(Math.abs(seconds - listed.seconds), `${fileName}: ${length}`).toBeLessThanOrEqual(0.5)
      await expect(property(properties, 'Has sound'), fileName).toHaveText(
        listed.sound === true ? 'Yes' : 'No (none this browser can decode)',
      )
    }
    await properties.getByRole('button', { name: 'Close' }).click()
    await expect(properties).toHaveCount(0)
  }

  // And a clip goes on the timeline like any import, its length the file's.
  await page.getByRole('button', { name: 'Add Countdown.webm to timeline' }).click()
  const outPoint = page.getByRole('spinbutton', { name: 'Trim out point of Countdown.webm at position 1 in seconds' })
  await expect(outPoint).toBeVisible()
  await expect.poll(async () => Math.abs(Number(await outPoint.inputValue()) - 10)).toBeLessThanOrEqual(0.5)
})
